// Scanning a line store for find and filters (S2, B-FIND, D37; apart from find.ts since BL856, as the page needs only the
// queries and the lists). Framework-free; runs in the worker (S4).
//
// The store keeps each block's lines as UTF-8 with a '\n' after each, so a stretch of lines decodes to one string and the
// query runs over the whole stretch with one global regex, the lines told apart by their offsets: a match that does not
// cross a '\n' is a match of its line (the 'm' flag makes ^ and $ the line's ends). A match that crosses one is checked on
// its line alone. Patterns with lookaround, which could see past a line's end, are tested line by line. Results are sorted
// line-number lists that grow as lines arrive and lose their front as the store drops old lines. Work is done in slices
// with a deadline and progress: a search or a filter scans the lines that arrive first, then the older ones from where it
// started backwards (the newest by default, where a following view looks), so its scanned lines are one stretch
// [scannedFrom, scannedTo) and its list grows at both ends (S4d, D135).
//
// A regex that could run away on a line (not `bounded`) is not run here in the tool's worker but in one of its own (BL857,
// worker/patternSearch.ts): it takes the stretches `Scan.next` gives and brings back what it found (`took`).

import { LineList, type FilterMode, type Matcher } from './find';
import { BLOCK_LINES, type Block, type LineStore } from './store';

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

/** The same over as many blocks as `budget` holds (at least the one begun). */
export const upTo = (n: number, end: number, budget: number): number =>
  Math.min(end, (Math.floor(n / BLOCK_LINES) + Math.ceil(budget / BLOCK_LINES)) * BLOCK_LINES, n + budget);
export const downTo = (n: number, first: number, budget: number): number =>
  Math.max(first, (Math.floor((n - 1) / BLOCK_LINES) + 1 - Math.ceil(budget / BLOCK_LINES)) * BLOCK_LINES, n - budget);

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

  /** The next stretch [a, b) to scan, as `step` would: new lines, then older ones; null when all are scanned. At most
   * `maxLines` lines, to a block's edge. */
  next(maxLines: number): [number, number] | null {
    this.clamp();
    if (this.hi < this.store.end) return [this.hi, upTo(this.hi, this.store.end, maxLines)];
    return this.lo > this.store.first ? [downTo(this.lo, this.store.first, maxLines), this.lo] : null;
  }

  /** What another scanned: the listed lines of [a, b), in order. Left out when it does not join the scanned lines (the
   * store dropped some meanwhile), and then given by `next` again as far as it is kept. */
  took(a: number, b: number, found: Float64Array): void {
    this.clamp();
    if (a === this.hi) {
      for (let i = 0; i < found.length; i++) this.list.push(found[i]);
      this.hi = b;
    } else if (b === this.lo) {
      this.list.prepend(found);
      this.lo = a;
    } else return;
    this.clamp();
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
    while (this.lo > store.first) {
      const k = this.back(Infinity);
      if (k > 0) return list.at(k - 1); // the last of those it put in front
    }
    return -1;
  }
}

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
