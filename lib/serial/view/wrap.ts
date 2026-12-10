// Wrapped lines and the filtered view's bar rows (S6d1, D310–D313). Framework-free.
//
// The terminal view numbers its rows by "base rows": the lines, or a filter's running index (window.ts). With long
// lines wrapped, a stored line is drawn as k ≥ 1 visual rows of the view's one row height, split every `cols` cells;
// in a filtered view a base row after hidden lines takes one more visual row for its "N lines hidden" bar (D312). The
// view's ViewWindow then works in visual rows. RowMap holds the prefix sums of k over the base rows it was given and
// numbers the visual rows so a row keeps its number while rows are dropped at the top, added at the end or put in
// front: ViewWindow.sync then keeps the view still as it does for lines. A base row whose k changed (a line measured
// when its block arrived, a new width) is laid out again from there on (`invalidate`), and the view keeps its top
// line in place (ViewWindow.reframe).
//
// LineCells holds every line's width in cells, measured once while the line is held (a mirror may drop its text
// later, and a new width lays every line out again without its text).

import { cellOf } from './select';

/** A line whose width is not known yet (its text was never held). */
export const UNKNOWN = -1;
const NONE = 0xffff;

/** Text cells of a line as the view draws it (`wide`: the store's WIDE flag, else a cell a UTF-16 unit); `cut` adds
 * the 2 cells of the " ↩" mark of a line cut at the length limit. */
export function lineCells(text: string, wide: boolean, cut = false): number {
  return (wide ? cellOf(text, text.length) : text.length) + (cut ? 2 : 0);
}

/** Visual rows of a line of `cells` cells at `cols` cells a row (1 when not wrapping, `cols` ≤ 0). */
export function rowsOf(cells: number, cols: number): number {
  return cols > 0 && cells > cols ? Math.ceil(cells / cols) : 1;
}

/** Cells a visual row holds for a text column `width` px wide at `cw` px a cell (at least 8). */
export function colsFor(width: number, cw: number): number {
  return cw > 0 ? Math.max(8, Math.floor((width + 0.01) / cw)) : 8;
}

/** The cell at `x` cells into visual part `part` of a line wrapped at `cols` (x is kept within the part, so a press
 * right of a part's end is its end, never the next part's text); `cols` ≤ 0: not wrapped. */
export function cellAt(part: number, x: number, cols: number): number {
  if (cols <= 0) return Math.max(0, x);
  return part * cols + Math.min(cols, Math.max(0, x));
}

/** The part the cell before cell `c` is drawn in (where a value ending at `c` shows). */
export function partOf(c: number, cols: number): number {
  return cols > 0 ? Math.floor(Math.max(0, c - 1) / cols) : 0;
}

/** Every line's width in cells by line number (2 bytes a line), UNKNOWN until set. */
export class LineCells {
  private a = new Uint16Array(0);
  /** Line of a[0]; −1 before the first line. */
  private o = -1;

  get(line: number): number {
    const i = line - this.o;
    if (this.o < 0 || i < 0 || i >= this.a.length) return UNKNOWN;
    const v = this.a[i];
    return v === NONE ? UNKNOWN : v;
  }

  set(line: number, cells: number): void {
    if (this.o < 0) this.o = line;
    const i = line - this.o;
    if (i < 0) return;
    if (i >= this.a.length) {
      const b = new Uint16Array(Math.max(4096, i + 1, this.a.length * 2)).fill(NONE);
      b.set(this.a);
      this.a = b;
    }
    this.a[i] = Math.min(Math.max(0, cells), NONE - 1);
  }

  /** Lines before `first` are gone: their room is used again once they are half the array. */
  drop(first: number): void {
    const d = first - this.o;
    if (this.o < 0 || d <= 0) return;
    if (d >= this.a.length) {
      this.a.fill(NONE);
      this.o = first;
    } else if (d * 2 > this.a.length) {
      this.a.copyWithin(0, d);
      this.a.fill(NONE, this.a.length - d);
      this.o = first;
    }
  }

  clear(): void {
    this.a = new Uint16Array(0);
    this.o = -1;
  }
}

/** Visual rows over base rows: the prefix sums of k(b) (see above). */
export class RowMap {
  /** pre[i]: visual rows of base rows [o, o + i); valid for i ≤ n. */
  private pre = new Uint32Array(4097);
  private o = 0;
  private n = 0;
  /** The visual row of base row o. */
  private vb = 0;
  private live = false;
  /** The first base row to lay out again. */
  private bad = Infinity;

  /** `k(b)`: the visual rows of base row b (≥ 1). */
  constructor(private readonly k: (b: number) => number) {}

  /** One past the last base row laid out. */
  get end(): number {
    return this.o + this.n;
  }

  /**
   * Lays out base rows [lo, hi). Rows kept keep their visual numbers; rows put in front of `lo` are numbered back
   * from it; rows after a row `invalidate` named are laid out again.
   */
  sync(lo: number, hi: number): void {
    if (hi < lo) hi = lo;
    if (!this.live) {
      this.live = true;
      this.o = lo;
      this.n = 0;
      this.vb = 0;
      this.bad = Infinity;
    }
    if (this.bad < this.o + this.n) this.n = Math.max(0, this.bad - this.o);
    this.bad = Infinity;
    if (lo > this.o + this.n) {
      // nothing kept: go on numbering from the end
      this.vb += this.pre[this.n];
      this.o = lo;
      this.n = 0;
    } else if (lo < this.o) {
      const add = this.o - lo, ks = new Uint32Array(add + 1);
      for (let i = 0; i < add; i++) ks[i + 1] = ks[i] + this.k(lo + i);
      const s = ks[add], next = new Uint32Array(Math.max(this.pre.length, this.n + add + 1));
      next.set(ks);
      for (let i = 1; i <= this.n; i++) next[add + i] = this.pre[i] + s;
      this.pre = next;
      this.vb -= s;
      this.o = lo;
      this.n += add;
    } else if (lo - this.o > 4096 && (lo - this.o) * 2 > this.n) {
      const d = lo - this.o, s = this.pre[d];
      this.pre.copyWithin(0, d, this.n + 1);
      for (let i = 0; i <= this.n - d; i++) this.pre[i] -= s;
      this.vb += s;
      this.o = lo;
      this.n -= d;
    }
    if (hi < this.o + this.n) this.n = Math.max(0, hi - this.o);
    const want = hi - this.o;
    if (want + 1 > this.pre.length) {
      const next = new Uint32Array(Math.max(want + 1, this.pre.length * 2));
      next.set(this.pre.subarray(0, this.n + 1));
      this.pre = next;
    }
    const pre = this.pre, o = this.o;
    for (let i = this.n; i < want; i++) pre[i + 1] = pre[i] + this.k(o + i);
    this.n = Math.max(this.n, want);
  }

  /** Base row b (and every row after it) is laid out again at the next sync. */
  invalidate(b: number): void {
    if (b < this.bad) this.bad = Math.max(b, this.o);
  }

  /** Laid out again from the start at the next sync, keeping the numbering of the first row. */
  invalidateAll(): void {
    this.bad = this.o;
  }

  /** The first visual row of base row b (b clamped to the rows laid out; `end` gives one past the last). */
  v(b: number): number {
    const i = b - this.o;
    return this.vb + this.pre[i < 0 ? 0 : i > this.n ? this.n : i];
  }

  /** Visual rows of base row b (1 outside the rows laid out). */
  rows(b: number): number {
    const i = b - this.o;
    return i >= 0 && i < this.n ? this.pre[i + 1] - this.pre[i] : 1;
  }

  /** The base row that visual row r is part of (clamped to the rows laid out; the first when there are none). */
  base(r: number): number {
    const n = this.n, pre = this.pre, x = r - this.vb;
    if (n === 0 || x <= 0) return this.o;
    if (x >= pre[n]) return this.o + n - 1;
    let a = 0, b = n - 1;
    while (a < b) {
      const mid = (a + b + 1) >> 1;
      if (pre[mid] <= x) a = mid;
      else b = mid - 1;
    }
    return this.o + a;
  }
}
