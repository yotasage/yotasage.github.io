/**
 * XY reduction (F13, coordinator decision in findings.md: at every size, step P2b). An XY plot draws `y` against
 * `x` point by point in index order; on a canvas of W × H pixels at most W·H cells can be told apart, so the
 * reduction keeps, in draw order:
 * - every point that falls in a cell no earlier point fell in (so every occupied in-view cell stays occupied);
 * - with `lines`, every point reached by a jump of more than one cell from the point before (the segment may cross
 *   cells no point falls in), and before a kept point whose predecessor was dropped, that predecessor after a pen-up
 *   (index -1), so each drawn segment is one of the original ones.
 * A dropped segment joins two points in the same or neighbouring cells that were both drawn already: at most a pixel.
 * Inputs with at most W·H points are returned whole.
 */
import type { Values } from './timeAxis';

export interface XYGrid {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  /** Cells across and down: the plot's size in device pixels. */
  width: number;
  height: number;
  logX?: boolean;
  logY?: boolean;
}

/** An affine map of one axis, `v · gain + offset` (identity when absent). */
export interface AxisMap {
  gain: number;
  offset: number;
}

/** A stretch of points drawn as a line of its own. */
export interface XYRun {
  start: number;
  count: number;
}

const IDENT: AxisMap = { gain: 1, offset: 0 };

/** Reusable state: the visited-cell map and the output indices (`-1` = pen up). */
export class XYReducer {
  indices = new Int32Array(1024);
  length = 0;
  private visited = new Uint8Array(0);

  private push(i: number): void {
    if (this.length === this.indices.length) {
      const next = new Int32Array(this.indices.length * 2);
      next.set(this.indices);
      this.indices = next;
    }
    this.indices[this.length++] = i;
  }

  /**
   * Reduces the first `n` points (default: the shorter array) and returns how many entries `indices` holds. Points
   * with a non-finite coordinate are skipped and break the line. With `runs` (a family of runs, BL754) only their
   * points are read, each run a line of its own, never joined to the next.
   */
  reduce(x: Values, y: Values, grid: XYGrid, opts: { lines?: boolean; n?: number; xMap?: AxisMap; yMap?: AxisMap; runs?: readonly XYRun[] | null } = {}): number {
    const len = Math.max(0, Math.min(opts.n ?? Infinity, x.length, y.length));
    const runs = opts.runs ?? null;
    let n = len;
    if (runs) {
      n = 0;
      for (const r of runs) n += Math.max(0, Math.min(len, r.start + r.count) - r.start);
    }
    const W = Math.max(1, Math.floor(grid.width));
    const H = Math.max(1, Math.floor(grid.height));
    this.length = 0;
    if (n <= W * H && runs) {
      for (const r of runs) {
        if (this.length > 0) this.push(-1);
        for (let i = r.start, to = Math.min(len, r.start + r.count); i < to; i++) this.push(i);
      }
      return this.length;
    }
    if (n <= W * H) {
      if (this.indices.length < n) this.indices = new Int32Array(n);
      for (let i = 0; i < n; i++) this.indices[i] = i;
      this.length = n;
      return n;
    }
    const lines = opts.lines !== false;
    const xm = opts.xMap ?? IDENT;
    const ym = opts.yMap ?? IDENT;
    const fx = grid.logX ? Math.log10 : (v: number) => v;
    const fy = grid.logY ? Math.log10 : (v: number) => v;
    const x0 = fx(grid.xMin);
    const y0 = fy(grid.yMin);
    const sx = W / (fx(grid.xMax) - x0);
    const sy = H / (fy(grid.yMax) - y0);
    if (this.visited.length < W * H) this.visited = new Uint8Array(W * H);
    else this.visited.fill(0, 0, W * H);
    const visited = this.visited;
    let pcx = 0;
    let pcy = 0;
    let prevOk = false; // the point before was finite
    let prevKept = false;
    let lastOut = -2; // last index written (-1 = pen up, -2 = nothing yet)
    const lineCount = runs ? runs.length : 1;
    for (let r = 0; r < lineCount; r++) {
      const from = runs ? runs[r].start : 0;
      const to = runs ? Math.min(len, from + runs[r].count) : n;
      prevOk = false;
      prevKept = false;
      for (let i = from; i < to; i++) {
        const cxf = (fx(x[i] * xm.gain + xm.offset) - x0) * sx;
        const cyf = (fy(y[i] * ym.gain + ym.offset) - y0) * sy;
        if (!(cxf - cxf === 0 && cyf - cyf === 0)) {
          prevOk = false;
          prevKept = false;
          continue;
        }
        // Cells, clamped one cell beyond the plot on each side (points beyond are all "outside").
        const cx = cxf < -1 ? -2 : cxf >= W + 1 ? W + 1 : Math.floor(cxf);
        const cy = cyf < -1 ? -2 : cyf >= H + 1 ? H + 1 : Math.floor(cyf);
        let keep = false;
        if (cx >= 0 && cx < W && cy >= 0 && cy < H) {
          const cell = cy * W + cx;
          if (visited[cell] === 0) {
            visited[cell] = 1;
            keep = true;
          }
        }
        if (lines && !keep) {
          if (!prevOk) keep = true; // starts a run
          else if (cx - pcx > 1 || pcx - cx > 1 || cy - pcy > 1 || pcy - cy > 1) keep = true;
        }
        if (keep) {
          if (lines && prevOk && !prevKept) {
            if (lastOut !== -2 && lastOut !== -1) this.push(-1);
            this.push(i - 1);
          } else if (lines && !prevOk && lastOut >= 0) this.push(-1);
          this.push(i);
          lastOut = i;
        }
        prevKept = keep;
        prevOk = true;
        pcx = cx;
        pcy = cy;
      }
    }
    return this.length;
  }
}
