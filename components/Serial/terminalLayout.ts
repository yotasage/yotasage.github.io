// The terminal view's visual rows (S6d1, D310–D313): wrapped long lines and the filtered view's bar rows over
// lib/serial/view/wrap.ts. Without wrap and without a filter a source has no map and its rows are its lines, as before
// (the fast path every frame of B-SCROLL and B-LATENCY takes). With one, ViewWindow works in visual rows, RowMap maps
// them to base rows (lines, or the filter's running index), and each base row's element is k rows tall.

import type { SourceMirror } from '../../lib/serial/mirror';
import { CLEAR, CUT, WIDE } from '../../lib/serial/store';
import type { ExpandedRows } from '../../lib/serial/view/expand';
import type { ViewWindow } from '../../lib/serial/view/window';
import { LineCells, lineCells, RowMap, UNKNOWN } from '../../lib/serial/view/wrap';

/** What the layout reads and keeps of a source's view state. */
export interface LayoutState {
  m: SourceMirror;
  win: ViewWindow;
  rows: ExpandedRows | null;
  /** Every line's width in cells (measured while held). */
  cells: LineCells;
  /** Visual rows over base rows, or null (rows are base rows). */
  map: RowMap | null;
}

export class TermLayout {
  /** Cells a wrapped row holds; 0 when lines are not wrapped. */
  cols = 0;

  /** The base row range [lo, hi) of a source: its lines, or its filter's list (and the open line in either). */
  bounds(st: LayoutState): [number, number] {
    const m = st.m, open = m.partial ? 1 : 0, rl = st.rows;
    return rl ? [rl.dropped, rl.dropped + rl.length + open] : [m.first, m.end + open];
  }

  /** A map is kept while lines wrap or a filter's bars take rows of their own. */
  wants(st: LayoutState): boolean {
    return this.cols > 0 || !!st.rows;
  }

  newMap(st: LayoutState): RowMap {
    return new RowMap((b) => this.k(st, b));
  }

  /** A line's width in cells, measured now when it is held and was not yet (UNKNOWN otherwise). */
  cellsOf(st: LayoutState, line: number): number {
    let c = st.cells.get(line);
    const m = st.m;
    if (c === UNKNOWN && m.has(line)) {
      const f = m.flags(line);
      c = f & CLEAR ? 0 : lineCells(m.text(line), (f & WIDE) !== 0, (f & CUT) !== 0);
      st.cells.set(line, c);
    }
    return c;
  }

  /** Base row b has a "N lines hidden" bar above it (a filter hides lines just before it). */
  bar(st: LayoutState, b: number): boolean {
    const rl = st.rows;
    if (!rl) return false;
    const i = b - rl.dropped;
    if (i < 0 || i >= rl.length) return false;
    const prev = i > 0 ? rl.at(i - 1) : st.m.first - 1;
    return rl.at(i) - prev > 1;
  }

  /** Visual rows of stored base row b (the text's rows and its bar's). */
  k(st: LayoutState, b: number): number {
    const rl = st.rows, line = rl ? rl.at(b - rl.dropped) : b;
    let k = 1;
    if (this.cols > 0) {
      const c = this.cellsOf(st, line);
      if (c > this.cols) k = Math.ceil(c / this.cols);
    }
    return this.bar(st, b) ? k + 1 : k;
  }

  /** Visual rows of the open line (no line end yet). */
  openK(st: LayoutState): number {
    const p = st.m.partial;
    if (!p || this.cols <= 0) return 1;
    const c = lineCells(p.text, (p.flags & WIDE) !== 0);
    return c > this.cols ? Math.ceil(c / this.cols) : 1;
  }

  /** The window's row range: base rows, or visual rows laid out by the map. */
  vbounds(st: LayoutState): [number, number] {
    const [lo, hi] = this.bounds(st), map = st.map;
    if (!map) return [lo, hi];
    const open = st.m.partial ? 1 : 0;
    map.sync(lo, hi - open);
    return [map.v(lo), map.v(hi - open) + (open ? this.openK(st) : 0)];
  }

  /** The first visual row of base row b (b itself without a map). */
  toV(st: LayoutState, b: number): number {
    const map = st.map;
    if (!map) return b;
    const e = map.end;
    return b <= e ? map.v(b) : map.v(e) + this.openK(st) + (b - e - 1);
  }

  /** The base row visual row r is part of, within the source's base rows. */
  toBase(st: LayoutState, r: number): number {
    const map = st.map;
    if (!map) return r;
    const [lo, hi] = this.bounds(st);
    const b = r >= map.v(map.end) ? map.end : map.base(r);
    return Math.max(lo, Math.min(b, hi - 1));
  }

  /** Visual rows of base row b as laid out (1 without a map). */
  kAt(st: LayoutState, b: number): number {
    const map = st.map;
    if (!map) return 1;
    return b < map.end ? map.rows(b) : this.openK(st);
  }

  /**
   * Base rows [from, to) about to be drawn whose rows changed (a line measured as its block arrived, a bar opened or
   * gone at the top) are laid out again; true when any was.
   */
  check(st: LayoutState, from: number, to: number): boolean {
    const map = st.map;
    if (!map) return false;
    let changed = false;
    const end = Math.min(to, map.end);
    for (let b = from; b < end; b++) {
      if (this.k(st, b) !== map.rows(b)) {
        map.invalidate(b);
        changed = true;
        break;
      }
    }
    return changed;
  }

  /**
   * Lays a source's rows out again after `change` (wrap on or off, a new width, rows that changed height), keeping the
   * line at the top where it was, part row included; a view that follows stays at the end.
   */
  relayout(st: LayoutState, change: () => void): void {
    const win = st.win, top = win.topRow;
    const b = this.toBase(st, Math.floor(top));
    const frac = Math.min(1, Math.max(0, (top - this.toV(st, b)) / this.kAt(st, b)));
    change();
    const [lo, hi] = this.vbounds(st);
    win.reframe(lo, hi, this.toV(st, b) + frac * this.kAt(st, b));
  }
}
