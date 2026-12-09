// Find and filter over a line store (S2, B-FIND, D37). Framework-free; runs in the worker (S4).
//
// A query (plain text or a regex, case on or off) matches a LINE when it matches the line's text on its own; find
// counts and steps through matching lines, filters show or hide them. The store keeps each block's lines as UTF-8
// with a '\n' after each, so a stretch of lines decodes to one string and the query runs over the whole stretch with
// one global regex, the lines told apart by their offsets: a match that does not cross a '\n' is a match of its line
// (the 'm' flag makes ^ and $ the line's ends). A match that crosses one is checked on its line alone. Patterns with
// lookaround, which could see past a line's end, are tested line by line. Plain text is a regex of the escaped text
// (V8 searches a literal with its string search). Results are sorted line-number lists that grow as lines arrive and
// lose their front as the store drops old lines. Work is done in slices with a deadline and progress: a search or a
// filter scans the lines that arrive first, then the older ones from where it started backwards (the newest by default,
// where a following view looks), so its scanned lines are one stretch [scannedFrom, scannedTo) and its list grows at
// both ends (S4d, D135).

import { BLOCK_LINES, type Block, type LineStore } from './store';

export interface Query {
  text: string;
  /** The text is a JavaScript regex (else plain text). */
  regex?: boolean;
  /** Upper and lower case differ (default true). */
  caseSensitive?: boolean;
}

export interface Matcher {
  readonly query: Query;
  /** Global, multiline: runs over stretches of lines. */
  readonly global: RegExp;
  /** For one line's text. */
  readonly line: RegExp;
  /** The global regex over joined lines gives exactly the per-line answer (no lookaround). */
  readonly lineSafe: boolean;
}

export type Compiled = { matcher: Matcher; error?: undefined } | { matcher?: undefined; error: string };

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

export function compileQuery(query: Query): Compiled {
  if (query.text === '') return { error: 'The search text is empty.' };
  const source = query.regex ? query.text : escapeRegExp(query.text);
  const flags = query.caseSensitive === false ? 'i' : '';
  try {
    const global = new RegExp(source, `${flags}gm`);
    const line = new RegExp(source, `${flags}m`);
    const lineSafe = !(query.regex && /\(\?<?[=!]/.test(source));
    return { matcher: { query, global, line, lineSafe } };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

/** Does the matcher match this one line? (The brute-force answer.) */
export function matchesLine(m: Matcher, text: string): boolean {
  return m.line.test(text);
}

// --- sorted line lists -----------------------------------------------------------------------------------------------

/** The page's query lists start their running index here, so entries added in front never take it below 0 (D136). */
export const ROWS_BASE = 2 ** 40;

/** A growing sorted list of line numbers (Float64, so numbers past 2³² stay exact) with a movable front. */
export class LineList {
  /** A running index: entry i is row `dropped + i` of a filtered view. Entries dropped from the front add to it and
   * entries added in front take from it, so every entry keeps its row (S5b, D136). */
  dropped: number;
  private a = new Float64Array(1024);
  private h = 0;
  private n = 0;

  constructor(dropped = 0) {
    this.dropped = dropped;
  }

  get length(): number {
    return this.n - this.h;
  }

  at(i: number): number {
    return this.a[this.h + i];
  }

  push(x: number): void {
    if (this.n === this.a.length) {
      const live = this.n - this.h;
      if (live * 2 > this.a.length) {
        const b = new Float64Array(this.a.length * 2);
        b.set(this.a.subarray(this.h, this.n));
        this.a = b;
      } else this.a.copyWithin(0, this.h, this.n);
      this.n = live;
      this.h = 0;
    }
    this.a[this.n++] = x;
  }

  /** Puts sorted entries, all below the first one, in front. */
  prepend(src: Float64Array): void {
    const k = src.length;
    if (k === 0) return;
    if (this.h < k) {
      const live = this.n - this.h;
      const room = Math.max(k + live, 1024);
      const b = new Float64Array(room + 2 * live + 1024);
      b.set(this.a.subarray(this.h, this.n), room);
      this.a = b;
      this.h = room;
      this.n = room + live;
    }
    this.h -= k;
    this.a.set(src, this.h);
    this.dropped -= k;
  }

  /** The entries (a view: valid until the list changes). */
  view(): Float64Array {
    return this.a.subarray(this.h, this.n);
  }

  /** Index of the first entry ≥ x (length when none). */
  lowerBound(x: number): number {
    let lo = this.h, hi = this.n;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.a[mid] < x) lo = mid + 1;
      else hi = mid;
    }
    return lo - this.h;
  }

  /** Drops the entries below `first`. */
  dropBefore(first: number): void {
    if (this.n > this.h && this.a[this.h] < first) {
      const k = this.lowerBound(first);
      this.h += k;
      this.dropped += k;
    }
  }

  clear(): void {
    this.dropped += this.n - this.h;
    this.h = 0;
    this.n = 0;
  }

  toArray(): number[] {
    return Array.from(this.a.subarray(this.h, this.n));
  }
}

// --- scanning --------------------------------------------------------------------------------------------------------

const utf8 = new TextDecoder('utf-8');
/** UTF-16 offsets of the lines of a stretch within its decoded string (+ one past the last line). */
const offsets = new Uint32Array(BLOCK_LINES + 1);

function scanBlock(b: Block, i0: number, i1: number, m: Matcher, out: LineList): void {
  const st = b.start;
  const s = utf8.decode(b.text.subarray(st[i0], st[i1]));
  const L = i1 - i0;
  const offs = offsets;
  if (b.wide === 0) {
    const base = st[i0];
    for (let k = 0; k <= L; k++) offs[k] = st[i0 + k] - base;
  } else {
    const t = b.text;
    let u = 0;
    for (let k = 0; k < L; k++) {
      offs[k] = u;
      for (let p = st[i0 + k], e = st[i0 + k + 1]; p < e; p++) {
        const c = t[p];
        if ((c & 0xc0) !== 0x80) u += c >= 0xf0 ? 2 : 1;
      }
    }
    offs[L] = u;
  }
  const lineNo = b.base + i0;
  if (!m.lineSafe) {
    const re = m.line;
    for (let k = 0; k < L; k++) if (re.test(s.substring(offs[k], offs[k + 1] - 1))) out.push(lineNo + k);
    return;
  }
  const re = m.global;
  const end = offs[L];
  let k = 0;
  while (k < L) {
    re.lastIndex = offs[k];
    const mt = re.exec(s);
    if (mt === null) break;
    const p = mt.index;
    if (p >= end) break;
    // The line holding p: the last k' ≥ k with offs[k'] ≤ p.
    if (offs[k + 1] <= p) {
      let lo = k + 1, hi = L - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >>> 1;
        if (offs[mid] <= p) lo = mid;
        else hi = mid - 1;
      }
      k = lo;
    }
    const lineEnd = offs[k + 1] - 1;
    if (p + mt[0].length <= lineEnd || m.line.test(s.substring(offs[k], lineEnd))) out.push(lineNo + k);
    k++;
  }
}

/** Scans lines [from, to) (clipped to the kept lines), pushing matching line numbers in order to `out`. */
export function scanLines(store: LineStore, m: Matcher, from: number, to: number, out: LineList): void {
  to = Math.min(to, store.end);
  for (let n = Math.max(from, store.first); n < to; ) {
    const b = store.blockOf(n);
    const i1 = Math.min(b.count, to - b.base);
    scanBlock(b, n - b.base, i1, m, out);
    n = b.base + i1;
  }
}

const now = (): number => performance.now();
const scratch = new LineList();

/**
 * The matching line nearest to `from` (itself included) in direction `dir`, not going past `stop` (exclusive; default
 * the store's end or its oldest line). `line` is −1 when none was found; when the deadline came first, `next` is where
 * to go on (else NaN).
 */
export function findNearest(store: LineStore, m: Matcher, from: number, dir: 1 | -1, deadline = Infinity,
  stop = dir > 0 ? store.end : store.first - 1): { line: number; next: number } {
  if (dir > 0) {
    const to = Math.min(stop, store.end);
    for (let n = Math.max(from, store.first); n < to; ) {
      const b = store.blockOf(n);
      const e = Math.min(b.base + b.count, to);
      scratch.clear();
      scanBlock(b, n - b.base, e - b.base, m, scratch);
      if (scratch.length > 0) return { line: scratch.at(0), next: NaN };
      n = e;
      if (n < to && now() > deadline) return { line: -1, next: n };
    }
  } else {
    const lo = Math.max(stop + 1, store.first);
    for (let n = Math.min(from, store.end - 1); n >= lo; ) {
      const b = store.blockOf(n);
      const s = Math.max(b.base, lo);
      scratch.clear();
      scanBlock(b, s - b.base, n + 1 - b.base, m, scratch);
      if (scratch.length > 0) return { line: scratch.at(scratch.length - 1), next: NaN };
      n = s - 1;
      if (n >= lo && now() > deadline) return { line: -1, next: n };
    }
  }
  return { line: -1, next: NaN };
}

export interface Progress {
  /** Kept lines scanned so far. */
  scanned: number;
  /** Kept lines in the store now. */
  total: number;
  /** Matching lines (find) or visible lines (filter). */
  matches: number;
  done: boolean;
}

/** One stretch of at most a block, from `n`, ending before `end` and within `budget` lines. */
const stretchEnd = (n: number, end: number, budget: number): number =>
  Math.min(end, (Math.floor(n / BLOCK_LINES) + 1) * BLOCK_LINES, n + budget);
/** One stretch of at most a block ending at `n` (exclusive), from `first` on and within `budget` lines. */
const stretchStart = (n: number, first: number, budget: number): number =>
  Math.max(first, Math.floor((n - 1) / BLOCK_LINES) * BLOCK_LINES, n - budget);

/**
 * A scan that keeps up with new lines (D135): its scanned lines are one stretch [lo, hi), started at `from` (default
 * the store's end). Each step first scans the lines past `hi` (those that arrived, or below a view's top), then goes
 * backwards from `lo`, so a following view gets its rows first; `list` stays sorted and grows at both ends.
 */
abstract class Scan {
  protected lo: number;
  protected hi: number;
  private readonly tmp = new LineList();

  constructor(readonly store: LineStore, from = store.end) {
    this.lo = this.hi = Math.min(Math.max(from, store.first), store.end);
  }

  protected abstract get list(): LineList;
  /** Pushes the listed lines of [a, b) (within one block) to `out` in order. */
  protected abstract scan(a: number, b: number, out: LineList): void;

  /** The first kept line scanned. */
  get scannedFrom(): number {
    return Math.max(this.lo, this.store.first);
  }

  /** Every kept line from `scannedFrom` up to this has been scanned. */
  get scannedTo(): number {
    return Math.max(this.hi, this.store.first);
  }

  get done(): boolean {
    return this.lo <= this.store.first && this.hi >= this.store.end;
  }

  protected clamp(): void {
    const first = this.store.first;
    this.list.dropBefore(first);
    if (this.hi < first) this.hi = first;
    if (this.lo < first) this.lo = first;
  }

  /** Scans one stretch below `lo` (at most `budget` lines), puts what it lists in front; returns the count. */
  protected back(budget: number): number {
    const a = stretchStart(this.lo, this.store.first, budget), tmp = this.tmp;
    tmp.clear();
    this.scan(a, this.lo, tmp);
    this.list.prepend(tmp.view());
    this.lo = a;
    return tmp.length;
  }

  /** Scans until the deadline (performance.now() ms) or `maxLines` lines, whichever first: new lines, then older. */
  step(deadline = Infinity, maxLines = Infinity): Progress {
    const store = this.store, list = this.list;
    this.clamp();
    let budget = maxLines, late = false;
    while (this.hi < store.end && budget > 0 && !late) {
      const to = stretchEnd(this.hi, store.end, budget);
      this.scan(this.hi, to, list);
      budget -= to - this.hi;
      this.hi = to;
      late = now() > deadline;
    }
    while (this.lo > store.first && budget > 0 && !late) {
      const a = this.lo;
      this.back(budget);
      budget -= a - this.lo;
      late = now() > deadline;
    }
    return this.progress();
  }

  progress(): Progress {
    const s = this.store;
    return { scanned: this.scannedTo - this.scannedFrom, total: s.size, matches: this.list.length, done: this.done };
  }
}

/** A find over the whole store that keeps up with new lines: call `step` until done, and again as lines arrive. */
export class Search extends Scan {
  readonly matches = new LineList();

  constructor(store: LineStore, readonly matcher: Matcher, from?: number) {
    super(store, from);
  }

  protected get list(): LineList {
    return this.matches;
  }

  protected scan(a: number, b: number, out: LineList): void {
    const blk = this.store.blockOf(a);
    scanBlock(blk, a - blk.base, b - blk.base, this.matcher, out);
  }

  /** The matching line nearest to `from` in direction `dir` (−1 if none), scanning what is not scanned yet; going
   * back past the scanned lines adds what it scans to the search, which would scan them next anyway. */
  nearest(from: number, dir: 1 | -1): number {
    this.clamp();
    const store = this.store, m = this.matcher, list = this.matches, lo = this.lo, hi = this.hi;
    if (dir > 0) {
      if (from < lo) {
        const r = findNearest(store, m, from, 1, Infinity, lo);
        if (r.line >= 0) return r.line;
      }
      const i = list.lowerBound(from);
      if (i < list.length) return list.at(i);
      return findNearest(store, m, Math.max(from, hi), 1).line;
    }
    if (from < lo) return findNearest(store, m, from, -1).line;
    if (from >= hi) {
      const r = findNearest(store, m, from, -1, Infinity, hi - 1);
      if (r.line >= 0) return r.line;
    }
    const i = list.lowerBound(Math.min(from, hi - 1) + 1) - 1;
    if (i >= 0) return list.at(i);
    while (this.lo > store.first) if (this.back(Infinity) > 0) return list.at(0);
    return -1;
  }
}

export type FilterMode = 'show' | 'hide';

export interface Filter {
  matcher: Matcher;
  /** 'show': only lines that match; 'hide': lines that match are hidden. */
  mode: FilterMode;
}

/** The lines left visible by a set of filters (every 'show' filter matches and no 'hide' filter does), kept up to
 * date like a Search. With no filters every line is visible. */
export class FilterView extends Scan {
  readonly visible = new LineList();
  private readonly lists: LineList[];
  private readonly ptr: Int32Array;

  /** `from`: the line to start at (a view's top line; default the newest, D135). */
  constructor(store: LineStore, readonly filters: readonly Filter[], from?: number) {
    super(store, from);
    this.lists = filters.map(() => new LineList());
    this.ptr = new Int32Array(filters.length);
  }

  protected get list(): LineList {
    return this.visible;
  }

  /** Scanned lines that are hidden. */
  get hidden(): number {
    return this.scannedTo - this.scannedFrom - this.visible.length;
  }

  protected scan(a: number, to: number, out: LineList): void {
    const store = this.store, fs = this.filters, lists = this.lists, nf = fs.length, ptr = this.ptr;
    for (let f = 0; f < nf; f++) {
      lists[f].clear();
      scanLines(store, fs[f].matcher, a, to, lists[f]);
      ptr[f] = 0;
    }
    for (let n = a; n < to; n++) {
      let show = true;
      for (let f = 0; f < nf; f++) {
        const l = lists[f];
        let p = ptr[f];
        while (p < l.length && l.at(p) < n) p++;
        ptr[f] = p;
        const hit = p < l.length && l.at(p) === n;
        if (hit === (fs[f].mode === 'hide')) {
          show = false;
          break;
        }
      }
      if (show) out.push(n);
    }
  }
}

export interface SliceOptions {
  /** Work per slice in ms (default 8). */
  sliceMs?: number;
  onProgress?: (p: Progress) => void;
  /** Lets other work run between slices (default: a zero timeout). */
  pause?: () => Promise<void>;
  signal?: { readonly aborted: boolean };
}

/** Runs a Search or FilterView to the end of the store in slices, reporting progress after each. */
export async function runSliced(task: { step(deadline: number): Progress }, options: SliceOptions = {}): Promise<Progress> {
  const sliceMs = options.sliceMs ?? 8;
  const pause = options.pause ?? (() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  for (;;) {
    const p = task.step(now() + sliceMs);
    options.onProgress?.(p);
    if (p.done || options.signal?.aborted) return p;
    await pause();
  }
}
