/**
 * A resolved trace's samples without copies (P2c): its time axis, its values at their stored precision and its
 * draw-time transform (architecture §6). Drawing, bounds, hover and readouts read through these helpers; code that
 * truly needs arrays reads `tr.x` / `tr.y`, which materialise a transformed float64 copy once per (channel,
 * transform) and keep it in `materialX` / `materialY`'s caches (shared by every trace object of that channel).
 *
 * Traces built by hand (tests, exports of derived data, the FFT view) have only `x` and `y`: they get a sampled
 * axis over `x` and the identity transform, so every helper works on both.
 */
import { MinMax, Pyramid, getPyramid, minPositiveAll } from './data/pyramid';
import { IDENTITY_TRANSFORM, SeriesBuffer, Transform, drawSeries, shiftedBound, transformedBounds, transformedXRange, windowMinMax } from './data/draw';
import { TimeAxis, Values, axisLength, axisSorted, isNonDecreasing, timeAt } from './data/timeAxis';
import type { DigitalTrack } from '../waveforms/types';
import type { SweepInfo } from '../waveforms/spiceSweep';
import type { Samples, Times } from './measurements';
import type { ResolvedTrace, TraceConfig } from './types';

// ---- Materialised copies (analyses only) ---------------------------------------------------------------------

const MAX_COPIES = 4;
const X_COPIES = new WeakMap<TimeAxis, Map<number, Float64Array>>();
const Y_COPIES = new WeakMap<Values, Map<string, Float64Array>>();

/** Every time of `axis` plus `xOffset` as float64, cached per (axis, offset); the axis' own array when it can be. */
export function materialX(axis: TimeAxis, xOffset: number): Float64Array {
  if (axis.kind === 'samples' && xOffset === 0) return axis.values;
  let m = X_COPIES.get(axis);
  if (!m) X_COPIES.set(axis, (m = new Map()));
  const hit = m.get(xOffset);
  if (hit) return hit;
  const n = axisLength(axis);
  const out = new Float64Array(n);
  if (axis.kind === 'uniform') for (let i = 0; i < n; i++) out[i] = axis.t0 + i * axis.dt + xOffset;
  else for (let i = 0; i < n; i++) out[i] = axis.values[i] + xOffset;
  if (m.size >= MAX_COPIES) m.clear();
  m.set(xOffset, out);
  return out;
}

/** `values · gain + offset` as float64 (the order P1a's copies used), cached per (values, gain, offset). */
export function materialY(values: Values, gain: number, offset: number): Float64Array {
  if (gain === 1 && offset === 0 && values instanceof Float64Array) return values;
  let m = Y_COPIES.get(values);
  if (!m) Y_COPIES.set(values, (m = new Map()));
  const key = `${gain}|${offset}`;
  const hit = m.get(key);
  if (hit) return hit;
  const out = new Float64Array(values.length);
  if (gain === 1 && offset === 0) out.set(values);
  else for (let i = 0; i < values.length; i++) out[i] = values[i] * gain + offset;
  if (m.size >= MAX_COPIES) m.clear();
  m.set(key, out);
  return out;
}

/**
 * The cached copy `materialX` / `materialY` would return, or `undefined` when it would have to make one (P3b2: the
 * data worker's analysis jobs then make it in slices and hand it over with `keepMaterialX` / `keepMaterialY`).
 */
export function cachedMaterialX(axis: TimeAxis, xOffset: number): Float64Array | undefined {
  if (axis.kind === 'samples' && xOffset === 0) return axis.values;
  return X_COPIES.get(axis)?.get(xOffset);
}

export function cachedMaterialY(values: Values, gain: number, offset: number): Float64Array | undefined {
  if (gain === 1 && offset === 0 && values instanceof Float64Array) return values;
  return Y_COPIES.get(values)?.get(`${gain}|${offset}`);
}

/** Keeps a copy made elsewhere (element for element what `materialX` makes) as the cached one. */
export function keepMaterialX(axis: TimeAxis, xOffset: number, out: Float64Array): void {
  let m = X_COPIES.get(axis);
  if (!m) X_COPIES.set(axis, (m = new Map()));
  if (m.size >= MAX_COPIES) m.clear();
  m.set(xOffset, out);
}

export function keepMaterialY(values: Values, gain: number, offset: number, out: Float64Array): void {
  let m = Y_COPIES.get(values);
  if (!m) Y_COPIES.set(values, (m = new Map()));
  if (m.size >= MAX_COPIES) m.clear();
  m.set(`${gain}|${offset}`, out);
}

/** A trace over a channel: `x` and `y` are getters that materialise only when read (and are cached). */
export function makeTrace(
  config: TraceConfig,
  axis: TimeAxis,
  values: Values,
  transform: Transform,
  kind: 'analog' | 'digital',
  digital: DigitalTrack | undefined,
  runLabel: string,
  sweep?: SweepInfo
): ResolvedTrace {
  return {
    ...(sweep ? { sweep } : {}),
    config,
    axis,
    values,
    transform,
    kind,
    digital,
    runLabel,
    get x(): Float64Array {
      return materialX(axis, transform.xOffset);
    },
    get y(): Float64Array {
      return materialY(values, transform.gain, transform.offset);
    },
  };
}

// ---- Access ---------------------------------------------------------------------------------------------------

const ARRAY_AXES = new WeakMap<Float64Array, TimeAxis>();

/** A sampled axis over a bare array (cached per array). */
export function arrayAxis(x: Float64Array): TimeAxis {
  let a = ARRAY_AXES.get(x);
  if (!a) ARRAY_AXES.set(x, (a = { kind: 'samples', values: x, ascending: isNonDecreasing(x) }));
  return a;
}

export const traceAxis = (tr: ResolvedTrace): TimeAxis => tr.axis ?? arrayAxis(tr.x);
export const traceValues = (tr: ResolvedTrace): Values => tr.values ?? tr.y;
export const traceXf = (tr: ResolvedTrace): Transform => tr.transform ?? IDENTITY_TRANSFORM;
export const tracePyramid = (tr: ResolvedTrace): Pyramid => getPyramid(traceValues(tr));

/** Samples of the trace (the shorter of its axis and values). */
export function traceLength(tr: ResolvedTrace): number {
  return Math.min(axisLength(traceAxis(tr)), traceValues(tr).length);
}

/** Transformed time of sample `i`. */
export function traceTimeAt(tr: ResolvedTrace, i: number): number {
  return timeAt(traceAxis(tr), i) + traceXf(tr).xOffset;
}

/** Transformed value of sample `i`. */
export function traceValueAt(tr: ResolvedTrace, i: number): number {
  const t = traceXf(tr);
  return traceValues(tr)[i] * t.gain + t.offset;
}

/** Index of the sample nearest to transformed time `x` (the lower one on a tie); -1 when empty. */
export function traceNearestIndex(tr: ResolvedTrace, x: number): number {
  const axis = traceAxis(tr);
  const n = traceLength(tr);
  if (n === 0) return -1;
  if (n === 1) return 0;
  const off = traceXf(tr).xOffset;
  if (axisSorted(axis)) {
    const hi = shiftedBound(axis, x, off, false);
    if (hi <= 0) return 0;
    if (hi >= n) return n - 1;
    const lo = hi - 1;
    return Math.abs(timeAt(axis, lo) + off - x) <= Math.abs(timeAt(axis, hi) + off - x) ? lo : hi;
  }
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < n; i++) {
    const d = Math.abs(timeAt(axis, i) + off - x);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}

/** The trace's value at transformed time `x`, interpolated linearly (as `sampleAtX` on the materialised copy). */
export function traceSampleAt(tr: ResolvedTrace, x: number): number {
  const axis = traceAxis(tr);
  const n = traceLength(tr);
  if (n === 0) return Number.NaN;
  const off = traceXf(tr).xOffset;
  if (!axisSorted(axis)) {
    // Unsorted X: the materialised arrays' own search (as before P2c).
    const xs = tr.x;
    const ys = tr.y;
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (xs[mid] <= x) lo = mid;
      else hi = mid;
    }
    const a = xs[lo];
    const b = xs[hi];
    return a === b ? ys[lo] : ys[lo] + (ys[hi] - ys[lo]) * ((x - a) / (b - a));
  }
  if (x <= timeAt(axis, 0) + off) return traceValueAt(tr, 0);
  if (x >= timeAt(axis, n - 1) + off) return traceValueAt(tr, n - 1);
  const hi = Math.min(n - 1, Math.max(1, shiftedBound(axis, x, off, true)));
  const lo = hi - 1;
  const x0 = timeAt(axis, lo) + off;
  const x1 = timeAt(axis, hi) + off;
  const y0 = traceValueAt(tr, lo);
  if (x1 === x0) return y0;
  return y0 + (traceValueAt(tr, hi) - y0) * ((x - x0) / (x1 - x0));
}

/** The trace's times for a measurement without a copy: a uniform axis as start, step and offset. */
export function traceTimes(tr: ResolvedTrace): Times {
  const axis = tr.axis;
  if (!axis) return tr.x;
  const off = traceXf(tr).xOffset;
  if (axis.kind === 'uniform') return { t0: axis.t0, dt: axis.dt, off, length: axis.n };
  return materialX(axis, off);
}

/** The trace's values for a measurement: the stored array when the transform leaves Y as it is, else the copy. */
export function traceSamples(tr: ResolvedTrace): Samples {
  const t = traceXf(tr);
  return tr.values && t.gain === 1 && t.offset === 0 ? tr.values : tr.y;
}

// ---- Bounds ---------------------------------------------------------------------------------------------------

/** Transformed X range; with `positiveOnly` the smallest positive time instead of the minimum (log X). */
export function traceXRange(tr: ResolvedTrace, positiveOnly: boolean): MinMax {
  const axis = traceAxis(tr);
  const off = traceXf(tr).xOffset;
  const r = transformedXRange(axis, off);
  if (!positiveOnly || r.min > 0) return r;
  const n = axisLength(axis);
  if (axisSorted(axis)) {
    const i = shiftedBound(axis, 0, off, true);
    return { min: i < n ? timeAt(axis, i) + off : Number.NaN, max: r.max };
  }
  let pos = Infinity;
  for (let i = 0; i < n; i++) {
    const v = timeAt(axis, i) + off;
    if (v > 0 && v < pos) pos = v;
  }
  return { min: pos < Infinity ? pos : Number.NaN, max: r.max };
}

/** Transformed Y range of every sample; with `positiveOnly` the smallest positive value as the minimum (log Y). */
export function traceYRange(tr: ResolvedTrace, positiveOnly: boolean): MinMax {
  const values = traceValues(tr);
  const p = getPyramid(values);
  const t = traceXf(tr);
  const r = transformedBounds(p, values, t);
  if (!positiveOnly || r.min > 0) return r;
  return { min: minPositiveAll(p, values, t), max: r.max };
}

/** Transformed Y range of the samples whose transformed time lies in [xMin, xMax] (zoomed auto-Y, F7). */
export function traceWindowY(tr: ResolvedTrace, xMin: number, xMax: number, positiveOnly: boolean): MinMax {
  const values = traceValues(tr);
  return windowMinMax(getPyramid(values), values, traceAxis(tr), traceXf(tr), xMin, xMax, positiveOnly);
}

// ---- Drawing series -------------------------------------------------------------------------------------------

const BUFFERS = new WeakMap<object, SeriesBuffer[]>();

/**
 * The points to draw for [xMin, xMax] across `columns` device-pixel columns (`drawSeries`): views into a buffer
 * kept per (trace, slot) and overwritten by the next call with the same slot, so use them before asking again.
 */
export function traceSeries(
  tr: ResolvedTrace,
  xMin: number,
  xMax: number,
  columns: number,
  slot = 0
): { xs: Float64Array; ys: Float64Array; mode: 'raw' | 'columns' } {
  let bufs = BUFFERS.get(tr);
  if (!bufs) BUFFERS.set(tr, (bufs = []));
  const buf = bufs[slot] ?? (bufs[slot] = new SeriesBuffer());
  const values = traceValues(tr);
  const mode = drawSeries(getPyramid(values), values, traceAxis(tr), traceXf(tr), { xMin, xMax, columns: Math.max(1, Math.round(columns)) }, buf);
  return { xs: buf.xs.subarray(0, buf.length), ys: buf.ys.subarray(0, buf.length), mode };
}

interface RunView {
  sweep: SweepInfo;
  axis: TimeAxis;
  values: Values;
}
const RUN_VIEWS = new WeakMap<object, Map<number, RunView>>();

/**
 * N2b: run `k` of a stepped trace as an axis and values of its own (views into the record, kept per channel array and
 * run, so each run has its own pyramid): the run's X is ascending within it even though the record's goes back at
 * every run start. Null without such a run.
 */
export function traceRunView(tr: ResolvedTrace, k: number): { axis: TimeAxis; values: Values } | null {
  const sw = tr.sweep;
  const r = sw?.runs[k];
  if (!sw || !r) return null;
  const values = traceValues(tr);
  const axis = traceAxis(tr);
  let m = RUN_VIEWS.get(values);
  if (!m) RUN_VIEWS.set(values, (m = new Map()));
  const hit = m.get(k);
  if (hit && hit.sweep === sw) return hit;
  const n = Math.min(values.length, axisLength(axis));
  const s = Math.max(0, Math.min(n, r.start));
  const e = Math.max(s, Math.min(n, r.start + r.count));
  let sub: TimeAxis;
  if (axis.kind === 'uniform') sub = { kind: 'uniform', t0: axis.t0 + s * axis.dt, dt: axis.dt, n: e - s, maxError: axis.maxError };
  else {
    const xv = axis.values.subarray(s, e);
    let finite = true;
    for (let i = 0; i < xv.length && finite; i++) finite = xv[i] - xv[i] === 0;
    sub = { kind: 'samples', values: xv, ascending: finite && isNonDecreasing(xv) };
  }
  const v: RunView = { sweep: sw, axis: sub, values: values.subarray(s, e) };
  m.set(k, v);
  return v;
}

/** N2b: `traceSeries` of run `k` of a stepped trace alone (never joined to the next run); empty without the run. `logX`: columns equal in log10 X. */
export function traceRunSeries(
  tr: ResolvedTrace,
  k: number,
  xMin: number,
  xMax: number,
  columns: number,
  slot = 0,
  logX = false
): { xs: Float64Array; ys: Float64Array; mode: 'raw' | 'columns' } {
  const v = traceRunView(tr, k);
  let bufs = BUFFERS.get(tr);
  if (!bufs) BUFFERS.set(tr, (bufs = []));
  const buf = bufs[slot] ?? (bufs[slot] = new SeriesBuffer());
  if (!v) {
    buf.length = 0;
    return { xs: buf.xs.subarray(0, 0), ys: buf.ys.subarray(0, 0), mode: 'raw' };
  }
  const mode = drawSeries(getPyramid(v.values), v.values, v.axis, traceXf(tr), { xMin, xMax, columns: Math.max(1, Math.round(columns)), logX }, buf);
  return { xs: buf.xs.subarray(0, buf.length), ys: buf.ys.subarray(0, buf.length), mode };
}

/** `traceSeries` for bare arrays (identity transform), copied out: derived data such as the FFT view. */
export function arraySeries(x: Float64Array, y: Float64Array, xMin: number, xMax: number, columns: number): { xs: Float64Array; ys: Float64Array } {
  const buf = new SeriesBuffer();
  const n = Math.min(x.length, y.length);
  const xv = n === x.length ? x : x.subarray(0, n);
  const yv = n === y.length ? y : y.subarray(0, n);
  drawSeries(getPyramid(yv), yv, arrayAxis(xv), IDENTITY_TRANSFORM, { xMin, xMax, columns: Math.max(1, Math.round(columns)) }, buf);
  return { xs: buf.xs.slice(0, buf.length), ys: buf.ys.slice(0, buf.length) };
}

/** Device pixels per CSS pixel of a canvas context (1 when it cannot tell). */
export function contextScale(ctx: { getTransform?: () => { a: number } }): number {
  const a = typeof ctx.getTransform === 'function' ? ctx.getTransform().a : 1;
  return Number.isFinite(a) && a > 0 ? a : 1;
}
