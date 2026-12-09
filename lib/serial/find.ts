// Find and filter over a line store (S2, B-FIND, D37). Framework-free; runs in the worker (S4).
//
// A query (plain text or a regex, case on or off) matches a LINE when it matches the line's text on its own; find
// counts and steps through matching lines, filters show or hide them. The store keeps each block's lines as UTF-8
// with a '\n' after each, so a stretch of lines decodes to one string and the query runs over the whole stretch with
// one global regex, the lines told apart by their offsets: a match that does not cross a '\n' is a match of its line
// (the 'm' flag makes ^ and $ the line's ends). A match that crosses one is checked on its line alone. Patterns with
// lookaround, which could see past a line's end, are tested line by line. Plain text is a regex of the escaped text
// (V8 searches a literal with its string search). Results are sorted line-number lists that grow as lines arrive and
// lose their front as the store drops old lines. Work is done in slices with a deadline and progress.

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

/** A growing sorted list of line numbers (Float64, so numbers past 2³² stay exact) with a movable front. */
export class LineList {
  private a = new Float64Array(1024);
  private h = 0;
  private n = 0;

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
    if (this.n > this.h && this.a[this.h] < first) this.h += this.lowerBound(first);
  }

  clear(): void {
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

/** A find over the whole store that keeps up with new lines: call `step` until done, and again as lines arrive. */
export class Search {
  readonly matches = new LineList();
  private next: number;

  constructor(readonly store: LineStore, readonly matcher: Matcher) {
    this.next = store.first;
  }

  /** Every kept line before this has been scanned. */
  get scannedTo(): number {
    return Math.max(this.next, this.store.first);
  }

  get done(): boolean {
    return this.scannedTo >= this.store.end;
  }

  /** Scans until the deadline (performance.now() ms) or `maxLines` lines, whichever first. */
  step(deadline = Infinity, maxLines = Infinity): Progress {
    const store = this.store;
    this.matches.dropBefore(store.first);
    if (this.next < store.first) this.next = store.first;
    let budget = maxLines;
    while (this.next < store.end && budget > 0) {
      const to = stretchEnd(this.next, store.end, budget);
      scanLines(store, this.matcher, this.next, to, this.matches);
      budget -= to - this.next;
      this.next = to;
      if (now() > deadline) break;
    }
    return this.progress();
  }

  progress(): Progress {
    const s = this.store;
    return { scanned: this.scannedTo - s.first, total: s.size, matches: this.matches.length, done: this.done };
  }

  /** The matching line nearest to `from` in direction `dir` (−1 if none), scanning what is not scanned yet. */
  nearest(from: number, dir: 1 | -1): number {
    this.matches.dropBefore(this.store.first);
    const list = this.matches;
    const next = this.scannedTo;
    if (dir > 0) {
      const i = list.lowerBound(from);
      if (i < list.length) return list.at(i);
      return findNearest(this.store, this.matcher, Math.max(from, next), 1).line;
    }
    if (from >= next) {
      const r = findNearest(this.store, this.matcher, from, -1, Infinity, next - 1);
      if (r.line >= 0) return r.line;
    }
    const i = list.lowerBound(Math.min(from, next - 1) + 1) - 1;
    return i >= 0 ? list.at(i) : -1;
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
export class FilterView {
  readonly visible = new LineList();
  private next: number;
  private readonly lists: LineList[];

  constructor(readonly store: LineStore, readonly filters: readonly Filter[]) {
    this.next = store.first;
    this.lists = filters.map(() => new LineList());
  }

  get scannedTo(): number {
    return Math.max(this.next, this.store.first);
  }

  get done(): boolean {
    return this.scannedTo >= this.store.end;
  }

  /** Scanned lines that are hidden. */
  get hidden(): number {
    return this.scannedTo - this.store.first - this.visible.length;
  }

  step(deadline = Infinity, maxLines = Infinity): Progress {
    const store = this.store;
    this.visible.dropBefore(store.first);
    if (this.next < store.first) this.next = store.first;
    const fs = this.filters, lists = this.lists, nf = fs.length;
    const ptr = new Int32Array(nf);
    let budget = maxLines;
    while (this.next < store.end && budget > 0) {
      const a = this.next;
      const to = stretchEnd(a, store.end, budget);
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
        if (show) this.visible.push(n);
      }
      budget -= to - a;
      this.next = to;
      if (now() > deadline) break;
    }
    const s = this.store;
    return { scanned: this.scannedTo - s.first, total: s.size, matches: this.visible.length, done: this.done };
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
