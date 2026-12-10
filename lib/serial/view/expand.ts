// A filtered view's rows with stretches of hidden lines shown again (S5c1, design.md "a thin '12 lines hidden' bar that
// expands", D143). Framework-free.
//
// The filter's LineList (find.ts) is a running index: entry i is row `dropped + i`. `ExpandedRows` merges it with a few
// sorted, disjoint stretches [a, b) of line numbers the visitor opened by a click on a bar; it is a RowList (select.ts)
// with the same running index, so the view, the selection and a copy read it as they read the list. Only stretches
// between two of the list's entries are opened (those never gain entries: a list grows at its ends), so the merge
// holds no line twice. Lines dropped by the store leave the stretches and add to `dropped`, so every row keeps its
// number, as the list's own do.

import type { RowList } from './select';

/** The parts of find.ts's LineList the view reads. */
export interface RunningList extends RowList {
  readonly dropped: number;
}

export class ExpandedRows implements RunningList {
  private a: number[] = [];
  private b: number[] = [];
  /** Lines of the stretches dropped by the store. */
  private gone = 0;
  // Cached per stretch for the list's current shape: the list's entries below it (L) and the stretch lines before it (C).
  private keyD = NaN;
  private keyN = -1;
  private L: number[] = [];
  private C: number[] = [];

  constructor(readonly list: RunningList) {}

  /** Stretches open. */
  get stretches(): number {
    return this.a.length;
  }

  /** Lines shown again. */
  get extra(): number {
    let s = 0;
    for (let k = 0; k < this.a.length; k++) s += this.b[k] - this.a[k];
    return s;
  }

  get dropped(): number {
    return this.list.dropped + this.gone;
  }

  get length(): number {
    return this.list.length + this.extra;
  }

  /**
   * Opens the hidden lines [a, b), which must lie between two entries of the list (false otherwise, or when nothing
   * is hidden there). Touching or overlapping stretches join.
   */
  open(a: number, b: number): boolean {
    const l = this.list;
    if (b <= a || l.length < 2) return false;
    const i = l.lowerBound(a);
    if (i === 0 || i >= l.length || l.at(i) < b) return false;
    let k = 0;
    while (k < this.a.length && this.b[k] < a) k++;
    if (k < this.a.length && this.a[k] <= b) {
      this.a[k] = Math.min(this.a[k], a);
      this.b[k] = Math.max(this.b[k], b);
      while (k + 1 < this.a.length && this.a[k + 1] <= this.b[k]) {
        this.b[k] = Math.max(this.b[k], this.b[k + 1]);
        this.a.splice(k + 1, 1);
        this.b.splice(k + 1, 1);
      }
    } else {
      this.a.splice(k, 0, a);
      this.b.splice(k, 0, b);
    }
    this.keyN = -1;
    return true;
  }

  /** The store dropped the lines below `first`: cuts the stretches. */
  dropBefore(first: number): void {
    while (this.a.length && this.a[0] < first) {
      const cut = Math.min(this.b[0], first) - this.a[0];
      this.gone += cut;
      if (this.b[0] <= first) {
        this.a.shift();
        this.b.shift();
      } else this.a[0] = first;
      this.keyN = -1;
    }
  }

  private shape(): void {
    const l = this.list;
    if (l.dropped === this.keyD && l.length === this.keyN) return;
    this.keyD = l.dropped;
    this.keyN = l.length;
    let c = 0;
    for (let k = 0; k < this.a.length; k++) {
      this.L[k] = l.lowerBound(this.a[k]);
      this.C[k] = c;
      c += this.b[k] - this.a[k];
    }
    this.L.length = this.C.length = this.a.length;
  }

  at(i: number): number {
    const K = this.a.length;
    if (K === 0) return this.list.at(i);
    this.shape();
    // The last stretch starting at or before merged index i.
    let lo = 0, hi = K;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.L[mid] + this.C[mid] <= i) lo = mid + 1;
      else hi = mid;
    }
    const k = lo - 1;
    if (k < 0) return this.list.at(i);
    const off = i - this.L[k] - this.C[k], len = this.b[k] - this.a[k];
    return off < len ? this.a[k] + off : this.list.at(i - this.C[k] - len);
  }

  lowerBound(x: number): number {
    let n = this.list.lowerBound(x);
    for (let k = 0; k < this.a.length; k++) {
      if (this.a[k] >= x) break;
      n += Math.min(x, this.b[k]) - this.a[k];
    }
    return n;
  }
}
