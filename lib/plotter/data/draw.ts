/**
 * Transforms at draw time (architecture §6, D5, step P2b): a trace is drawn from its channel's untransformed values
 * and time axis plus `x' = t + xOffset`, `y' = y · gain + offset` (offset includes the waterfall rank × step), so no
 * transformed copy of a channel is ever made for drawing. Every query here equals the same query on a materialised
 * copy (`x'[i] = timeAt(axis, i) + xOffset`, `y'[i] = values[i] · gain + offset`): window edges are found with the
 * transformed times themselves, and min/max are mapped from the pyramid's raw min/max (the map is monotone).
 *
 * The drawing series (F8) is written into a reusable `SeriesBuffer` of Float64Arrays: the samples themselves when the
 * window holds at most two per column, otherwise per pixel column its min and max at the column's centre (about two
 * points per column), ordered so the line travels least, plus the neighbour sample outside each edge. On a log X
 * axis (`DrawWindow.logX`, U2a-1 of the FFT plan) the columns are equal in log10 X instead, so every decade gets its
 * share of the pixels; a column there with at most two samples keeps them at their own X.
 */
import { mapMinMax, minPositive, rangeMinMax, type MinMax, type Pyramid } from './pyramid';
import { axisLength, axisRange, axisSorted, lowerBound, timeAt, upperBound, type TimeAxis, type Values } from './timeAxis';

/** A trace's affine transform (D5). */
export interface Transform {
  xOffset: number;
  gain: number;
  offset: number;
}

export const IDENTITY_TRANSFORM: Readonly<Transform> = { xOffset: 0, gain: 1, offset: 0 };

const finiteOr = (v: number | undefined, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/**
 * The transform of a trace config, as `TraceResolver` applies it today (P1a): X offset, Y gain, Y offset plus
 * `rank × waterfallOffset` for visible analog traces (rank counts the visible analog traces before it). Non-finite
 * fields count as unset.
 */
export function traceTransform(
  cfg: { xOffset?: number; yGain?: number; yOffset?: number; visible: boolean },
  rank: number,
  waterfallOffset: number | undefined
): Transform {
  const wf = finiteOr(waterfallOffset, 0);
  return {
    xOffset: finiteOr(cfg.xOffset, 0),
    gain: finiteOr(cfg.yGain, 1),
    offset: finiteOr(cfg.yOffset, 0) + (cfg.visible ? rank * wf : 0),
  };
}

export function isIdentity(t: Transform): boolean {
  return t.xOffset === 0 && t.gain === 1 && t.offset === 0;
}

// ---- Windows on transformed time -------------------------------------------------------------------------

function below(axis: TimeAxis, i: number, xOffset: number, edge: number, strict: boolean): boolean {
  const x = timeAt(axis, i) + xOffset;
  return strict ? x <= edge : x < edge;
}

/**
 * First index whose transformed time `timeAt(i) + xOffset` is ≥ `edge` (> `edge` when `strict`), in [0, n], for a
 * sorted axis: a guess from the raw axis, then a galloping search with the transformed times (a few steps at most,
 * O(log n) even when a large offset makes many samples round to the same time).
 */
export function shiftedBound(axis: TimeAxis, edge: number, xOffset: number, strict: boolean): number {
  if (xOffset === 0) return strict ? upperBound(axis, edge) : lowerBound(axis, edge);
  const n = axisLength(axis);
  if (!(edge === edge)) return n;
  const k = strict ? upperBound(axis, edge - xOffset) : lowerBound(axis, edge - xOffset);
  let lo: number;
  let hi: number;
  if (k < n && below(axis, k, xOffset, edge, strict)) {
    lo = k + 1;
    let step = 1;
    let probe = k + 1;
    while (probe < n && below(axis, probe, xOffset, edge, strict)) {
      lo = probe + 1;
      step *= 2;
      probe = k + step;
    }
    hi = Math.min(probe, n);
  } else if (k > 0 && !below(axis, k - 1, xOffset, edge, strict)) {
    hi = k - 1;
    let step = 1;
    let probe = k - 2;
    while (probe >= 0 && !below(axis, probe, xOffset, edge, strict)) {
      hi = probe;
      step *= 2;
      probe = k - 1 - step;
    }
    lo = Math.max(0, probe + 1);
  } else return k;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (below(axis, mid, xOffset, edge, strict)) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Transformed X range of the axis: the raw range plus the offset (the first and last time when sorted). */
export function transformedXRange(axis: TimeAxis, xOffset: number): MinMax {
  const r = axisRange(axis);
  return { min: r.min + xOffset, max: r.max + xOffset };
}

/** Min and max of every transformed value (NaN when none is finite): the transformed raw bounds. */
export function transformedBounds(p: Pyramid, values: Values, t: Transform): MinMax {
  return mapMinMax(rangeMinMax(p, values, 0, p.n - 1), t);
}

/**
 * Min and max (or, with `positiveOnly`, the smallest positive value and the max when it is positive) of the
 * transformed values whose transformed time lies in [xMin, xMax]: zoomed auto-Y (F7) without copies. An unsorted
 * axis (XY data) is scanned.
 */
export function windowMinMax(
  p: Pyramid,
  values: Values,
  axis: TimeAxis,
  t: Transform,
  xMin: number,
  xMax: number,
  positiveOnly = false,
  out: MinMax = { min: NaN, max: NaN }
): MinMax {
  if (!axisSorted(axis)) return scanWindow(values, axis, t, xMin, xMax, positiveOnly, out);
  const a = shiftedBound(axis, xMin, t.xOffset, false);
  const b = shiftedBound(axis, xMax, t.xOffset, true) - 1;
  rangeMinMax(p, values, a, b, out);
  if (!(out.min === out.min)) return out;
  mapMinMax(out, t);
  if (positiveOnly) {
    if (out.max > 0) out.min = windowMinPositive(p, values, a, b, t);
    else out.min = out.max = NaN;
  }
  return out;
}

const POS_WINDOWS = new WeakMap<Pyramid, Map<string, number>>();

/**
 * `minPositive` of a window, remembered per complete pyramid for the last 16 (window, gain, offset) when the map can
 * open buckets (offset ≠ 0 or gain < 0: zoomed log auto-Y with an offset, P2c's leftover). The data worker answers
 * that auto-Y in the frame's layout; a repeated frame of the same view (hover redraws, resizes) does not scan again.
 */
function windowMinPositive(p: Pyramid, values: Values, a: number, b: number, t: Transform): number {
  if ((t.gain > 0 && t.offset === 0) || p.built !== p.n) return minPositive(p, values, a, b, t);
  let m = POS_WINDOWS.get(p);
  if (!m) POS_WINDOWS.set(p, (m = new Map()));
  const key = `${a}|${b}|${t.gain}|${t.offset}`;
  const hit = m.get(key);
  if (hit !== undefined) return hit;
  const r = minPositive(p, values, a, b, t);
  if (m.size >= 16) m.clear();
  m.set(key, r);
  return r;
}

function scanWindow(values: Values, axis: TimeAxis, t: Transform, xMin: number, xMax: number, positiveOnly: boolean, out: MinMax): MinMax {
  let lo = Infinity;
  let hi = -Infinity;
  const n = Math.min(values.length, axisLength(axis));
  for (let i = 0; i < n; i++) {
    const x = timeAt(axis, i) + t.xOffset;
    if (!(x >= xMin && x <= xMax)) continue;
    const r = values[i];
    if (r - r !== 0) continue;
    const y = r * t.gain + t.offset;
    if (positiveOnly && !(y > 0)) continue;
    if (y < lo) lo = y;
    if (y > hi) hi = y;
  }
  out.min = lo <= hi ? lo : NaN;
  out.max = lo <= hi ? hi : NaN;
  return out;
}

// ---- Columns and the drawing series --------------------------------------------------------------------------

/** Left edge of column `c` of `columns` over [xMin, xMax]: `xMin + c · (xMax − xMin) / columns`. */
export function columnEdge(xMin: number, xMax: number, columns: number, c: number): number {
  return xMin + c * ((xMax - xMin) / columns);
}

/** The ratio of one log column to the next over [xMin, xMax] (0 < xMin < xMax): `(xMax / xMin)^(1 / columns)`. */
export function logColumnRatio(xMin: number, xMax: number, columns: number): number {
  return Math.pow(xMax / xMin, 1 / columns);
}

/** Left edge of column `c` of `columns` equal in log10 X over [xMin, xMax] (0 < xMin < xMax): `xMin · ratio^c`. */
export function columnEdgeLog(xMin: number, xMax: number, columns: number, c: number): number {
  return c <= 0 ? xMin : c >= columns ? xMax : xMin * Math.pow(xMax / xMin, c / columns);
}

const LOG_EDGES = { xMin: NaN, xMax: NaN, columns: 0, at: new Float64Array(0) };
/** `columnEdgeLog` of every column, kept for the last window: a family draws each of its runs over the same one (BL753). */
function logEdges(xMin: number, xMax: number, columns: number): Float64Array {
  const e = LOG_EDGES;
  if (e.xMin !== xMin || e.xMax !== xMax || e.columns !== columns) {
    if (e.at.length < columns) e.at = new Float64Array(columns);
    for (let c = 0; c < columns; c++) e.at[c] = columnEdgeLog(xMin, xMax, columns, c);
    e.xMin = xMin;
    e.xMax = xMax;
    e.columns = columns;
  }
  return e.at;
}

/** Whether a window draws log columns: asked for, and a positive, finite, non-empty X range. */
export function usesLogColumns(xMin: number, xMax: number, logX: boolean | undefined): boolean {
  return !!logX && xMin > 0 && xMax > xMin && xMax < Infinity;
}

/**
 * Sample index ranges of the columns into `starts` (length ≥ columns + 1): column c holds the samples with
 * `edge(c) ≤ x' < edge(c + 1)`, the last one `edge(columns − 1) ≤ x' ≤ xMax`; column c is `[starts[c], starts[c+1])`.
 * Sorted axes only. With `logX` (and 0 < xMin < xMax) the edges are `columnEdgeLog`'s.
 */
export function columnStarts(
  axis: TimeAxis,
  xOffset: number,
  xMin: number,
  xMax: number,
  columns: number,
  starts: Int32Array,
  logX = false
): void {
  const end = shiftedBound(axis, xMax, xOffset, true);
  starts[columns] = end;
  if (usesLogColumns(xMin, xMax, logX)) {
    const edges = logEdges(xMin, xMax, columns);
    for (let c = 0; c < columns; c++) {
      const s = shiftedBound(axis, edges[c], xOffset, false);
      starts[c] = s < end ? s : end;
    }
    return;
  }
  for (let c = 0; c < columns; c++) {
    const s = shiftedBound(axis, columnEdge(xMin, xMax, columns, c), xOffset, false);
    starts[c] = s < end ? s : end;
  }
}

/** Reusable output of `drawSeries`: transformed points in `xs`/`ys[0, length)`, grown by doubling, never shrunk. */
export class SeriesBuffer {
  xs = new Float64Array(256);
  ys = new Float64Array(256);
  length = 0;
  starts = new Int32Array(0);
  colMin = new Float64Array(0);
  colMax = new Float64Array(0);

  ensure(n: number): void {
    if (n <= this.xs.length) return;
    let cap = this.xs.length;
    while (cap < n) cap *= 2;
    const xs = new Float64Array(cap);
    const ys = new Float64Array(cap);
    xs.set(this.xs.subarray(0, this.length));
    ys.set(this.ys.subarray(0, this.length));
    this.xs = xs;
    this.ys = ys;
  }

  ensureColumns(columns: number): void {
    if (this.starts.length < columns + 1) {
      this.starts = new Int32Array(columns + 1);
      this.colMin = new Float64Array(columns);
      this.colMax = new Float64Array(columns);
    }
  }

  push(x: number, y: number): void {
    if (this.length === this.xs.length) this.ensure(this.length + 1);
    this.xs[this.length] = x;
    this.ys[this.length] = y;
    this.length++;
  }
}

/**
 * Per column, the min and max of the transformed values in it into `buf.colMin` / `buf.colMax` (NaN for a column
 * without finite values; with `positiveOnly` the min is the smallest positive value and the column is NaN when its
 * max is not positive). Sorted axes; `buf.starts` holds the columns' sample ranges afterwards. `positiveOnly` is cheap
 * for gain > 0 with offset 0 (the stored smallest positive values); otherwise a column whose values cross 0 after the
 * map is opened down to its samples (about 1.4 ns per sample in Node). `logX`: columns equal in log10 X
 * (`columnStarts`).
 */
export function columnMinMax(
  p: Pyramid,
  values: Values,
  axis: TimeAxis,
  t: Transform,
  xMin: number,
  xMax: number,
  columns: number,
  buf: SeriesBuffer,
  positiveOnly = false,
  logX = false
): void {
  buf.ensureColumns(columns);
  const { starts, colMin, colMax } = buf;
  columnStarts(axis, t.xOffset, xMin, xMax, columns, starts, logX);
  const { gain, offset } = t;
  const levels = p.levels;
  const built = Math.min(p.built, values.length);
  for (let c = 0; c < columns; c++) {
    const a = starts[c];
    const b = Math.min(starts[c + 1], built); // exclusive
    let lo = Infinity;
    let hi = -Infinity;
    if (b > a) {
      // One level per column, the one with the fewest reads: span / size buckets plus about size samples at the
      // ragged ends (a full descent per column costs more in calls than it saves in reads).
      const span = b - a;
      let L = -1;
      let cost = span;
      for (let k = 0; k < levels.length; k++) {
        const sz = levels[k].size;
        const ck = span / sz + sz;
        if (ck >= cost) break;
        cost = ck;
        L = k;
      }
      let rawTo = b; // [a, rawTo) is read sample by sample
      if (L >= 0) {
        const lv = levels[L];
        const sz = lv.size;
        const kA = Math.ceil(a / sz);
        const kB = Math.floor(b / sz);
        if (kB > kA) {
          const mn = lv.min;
          const mx = lv.max;
          for (let k = kA; k < kB; k++) {
            const x = mn[k];
            const y = mx[k];
            if (x < lo) lo = x;
            if (y > hi) hi = y;
          }
          for (let i = kB * sz; i < b; i++) {
            const x = values[i];
            if (x < lo && x > -Infinity) lo = x;
            if (x > hi && x < Infinity) hi = x;
          }
          rawTo = kA * sz;
        }
      }
      for (let i = a; i < rawTo; i++) {
        const x = values[i];
        if (x < lo && x > -Infinity) lo = x;
        if (x > hi && x < Infinity) hi = x;
      }
    }
    if (!(lo <= hi)) {
      colMin[c] = colMax[c] = NaN;
      continue;
    }
    const tl = lo * gain + offset;
    const th = hi * gain + offset;
    const cMin = gain >= 0 ? tl : th;
    const cMax = gain >= 0 ? th : tl;
    if (positiveOnly) {
      if (cMax > 0) {
        colMin[c] = cMin > 0 ? cMin : minPositive(p, values, a, b - 1, t);
        colMax[c] = cMax;
      } else colMin[c] = colMax[c] = NaN;
    } else {
      colMin[c] = cMin;
      colMax[c] = cMax;
    }
  }
}

export interface DrawWindow {
  xMin: number;
  xMax: number;
  /** Pixel columns (device pixels) across [xMin, xMax]. */
  columns: number;
  /**
   * A log X axis: the columns are equal in log10 X (each column's index range by binary search, its min and max from
   * the pyramid, at the column's geometric centre), and a column with at most two samples keeps them at their own X.
   * Ignored unless 0 < xMin < xMax.
   */
  logX?: boolean;
}

/**
 * Fills `buf` with the points to draw for [xMin, xMax] and returns how: `raw` (every finite sample in the window
 * plus the neighbour outside each edge, transformed) when the window holds at most 2 samples per column (or the
 * axis is unsorted), else `columns` (the neighbour before, then per non-empty column its min and max at the column's
 * centre, ordered to continue from the column's first sample to its last, then the neighbour after). The points are
 * those of a materialised copy, non-positive ones included: on a log axis the renderer clamps them as it does today
 * (a column's smallest positive value can cost a scan when an offset moves the data across 0, so drawing never asks).
 * With `w.logX` the columns are equal in log10 X (`DrawWindow.logX`); peaks are kept either way.
 */
export function drawSeries(p: Pyramid, values: Values, axis: TimeAxis, t: Transform, w: DrawWindow, buf: SeriesBuffer): 'raw' | 'columns' {
  buf.length = 0;
  const n = Math.min(values.length, axisLength(axis), p.built);
  const columns = Math.max(1, Math.floor(w.columns));
  const { gain, offset, xOffset } = t;
  if (!axisSorted(axis)) {
    buf.ensure(n);
    for (let i = 0; i < n; i++) pushRaw(buf, values, axis, t, i);
    return 'raw';
  }
  const start = shiftedBound(axis, w.xMin, xOffset, false);
  const end = Math.min(n, shiftedBound(axis, w.xMax, xOffset, true));
  const from = Math.max(0, start - 1);
  const to = Math.min(n, end + 1);
  if (end - start <= 2 * columns) {
    buf.ensure(to - from);
    for (let i = from; i < to; i++) pushRaw(buf, values, axis, t, i);
    return 'raw';
  }
  const logX = usesLogColumns(w.xMin, w.xMax, w.logX);
  columnMinMax(p, values, axis, t, w.xMin, w.xMax, columns, buf, false, logX);
  buf.ensure(2 * columns + 2);
  const { starts, colMin, colMax, xs, ys } = buf;
  let k = 0;
  if (start > 0) {
    const r = values[start - 1];
    if (r - r === 0) {
      xs[k] = timeAt(axis, start - 1) + xOffset;
      ys[k++] = r * gain + offset;
    }
  }
  if (logX) k = logColumns(values, axis, t, w.xMin, w.xMax, columns, buf, k);
  const width = (w.xMax - w.xMin) / columns;
  for (let c = 0; c < columns && !logX; c++) {
    const lo = colMin[c];
    const hi = colMax[c];
    if (!(lo === lo)) continue;
    const xc = w.xMin + (c + 0.5) * width;
    if (lo === hi) {
      xs[k] = xc;
      ys[k++] = lo;
      continue;
    }
    // Order the pair so the line goes first → A → B → last with the least vertical travel.
    const f = values[starts[c]] * gain + offset;
    const l = values[starts[c + 1] - 1] * gain + offset;
    const minFirst = !(Math.abs(f - hi) + Math.abs(lo - l) < Math.abs(f - lo) + Math.abs(hi - l));
    xs[k] = xc;
    ys[k++] = minFirst ? lo : hi;
    xs[k] = xc;
    ys[k++] = minFirst ? hi : lo;
  }
  if (end < n) {
    const r = values[end];
    if (r - r === 0) {
      xs[k] = timeAt(axis, end) + xOffset;
      ys[k++] = r * gain + offset;
    }
  }
  buf.length = k;
  return 'columns';
}

/** `drawSeries`'s columns on a log X axis from point `k` on; returns the next free point. */
function logColumns(values: Values, axis: TimeAxis, t: Transform, xMin: number, xMax: number, columns: number, buf: SeriesBuffer, k: number): number {
  const { starts, colMin, colMax, xs, ys } = buf;
  const { gain, offset, xOffset } = t;
  const ratio = logColumnRatio(xMin, xMax, columns);
  let xc = xMin * Math.sqrt(ratio);
  for (let c = 0; c < columns; c++, xc *= ratio) {
    const lo = colMin[c];
    const hi = colMax[c];
    if (!(lo === lo)) continue;
    const a = starts[c];
    const b = starts[c + 1];
    if (b - a <= 2) {
      // Few samples (the low decades of a spectrum): each at its own X, as the raw series draws them.
      for (let i = a; i < b; i++) {
        const r = values[i];
        if (r - r !== 0) continue;
        xs[k] = timeAt(axis, i) + xOffset;
        ys[k++] = r * gain + offset;
      }
      continue;
    }
    if (lo === hi) {
      xs[k] = xc;
      ys[k++] = lo;
      continue;
    }
    const f = values[a] * gain + offset;
    const l = values[b - 1] * gain + offset;
    const minFirst = !(Math.abs(f - hi) + Math.abs(lo - l) < Math.abs(f - lo) + Math.abs(hi - l));
    xs[k] = xc;
    ys[k++] = minFirst ? lo : hi;
    xs[k] = xc;
    ys[k++] = minFirst ? hi : lo;
  }
  return k;
}

function pushRaw(buf: SeriesBuffer, values: Values, axis: TimeAxis, t: Transform, i: number): void {
  const r = values[i];
  if (r - r !== 0) return;
  const x = timeAt(axis, i) + t.xOffset;
  if (x - x !== 0) return;
  buf.xs[buf.length] = x;
  buf.ys[buf.length] = r * t.gain + t.offset;
  buf.length++;
}
