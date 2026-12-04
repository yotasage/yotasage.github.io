/**
 * Time axes of the plotter's datasets (docs/plotter/architecture.md §5, D8). An evenly sampled axis is stored as start
 * and step (`uniform`), so it costs no memory and finding a time is arithmetic; any other axis keeps its samples
 * (`samples`), searched by bisection when ascending and by a linear scan only when unsorted (XY data). Framework-free
 * and allocation-free on the query paths, so the data worker (P3b) and the page can both use it.
 */

/** Sample values of a channel at the dataset's precision (D9). */
export type Values = Float64Array | Float32Array;

/** `t(i) = t0 + i·dt` for `0 ≤ i < n`; `maxError` is the largest |stored − reconstructed| time of the file. */
export interface UniformAxis {
  kind: 'uniform';
  t0: number;
  dt: number;
  n: number;
  maxError: number;
}

/**
 * The stored times; `ascending` when every time is finite and every step is ≥ 0 (non-decreasing: repeated times, as
 * simulators write at breakpoints, count as sorted since P3b2, so bisection and windows apply to them too).
 */
export interface SampledAxis {
  kind: 'samples';
  values: Float64Array;
  ascending: boolean;
}

export type TimeAxis = UniformAxis | SampledAxis;

/**
 * Largest |stored − reconstructed| time, as a fraction of the step, for an axis to be stored as uniform (the P2a
 * spike, docs/plotter/notes-P2.md): the evenly sampled fixtures reach at most 9.1e-5 (time stored as float32), 1.4e-9
 * otherwise; SPICE transients and the jittered generated files at least 0.19. 1 % of a step is invisible when drawn
 * and lets text times with about 9 significant digits on 1M samples count as uniform.
 */
export const UNIFORM_TOLERANCE = 1e-2;

/** How evenly an axis is spaced; what the spike records for every fixture. */
export interface SpacingStats {
  n: number;
  /** Every value is finite. */
  finite: boolean;
  /** Every step is > 0. */
  ascending: boolean;
  /** (last − first) / (n − 1). */
  meanStep: number;
  /** max |step − meanStep| / meanStep. */
  maxStepDeviation: number;
  /** max |x[i] − (x[0] + i·meanStep)|. */
  maxError: number;
  /** maxError / meanStep. */
  maxErrorSteps: number;
}

/** One full pass over `x` (no early exit): the numbers the uniform detection decides on. */
export function measureSpacing(x: ArrayLike<number>): SpacingStats {
  const n = x.length;
  const out: SpacingStats = { n, finite: true, ascending: true, meanStep: NaN, maxStepDeviation: NaN, maxError: NaN, maxErrorSteps: NaN };
  if (n === 0) return out;
  const t0 = x[0];
  const dt = n > 1 ? (x[n - 1] - t0) / (n - 1) : NaN;
  let finite = Number.isFinite(t0);
  let ascending = true;
  let maxDev = 0;
  let maxErr = 0;
  let prev = t0;
  for (let i = 1; i < n; i++) {
    const v = x[i];
    if (!(v - v === 0)) finite = false;
    const step = v - prev;
    if (!(step > 0)) ascending = false;
    const dev = Math.abs(step - dt);
    if (dev > maxDev) maxDev = dev;
    const err = Math.abs(v - (t0 + i * dt));
    if (err > maxErr) maxErr = err;
    prev = v;
  }
  out.finite = finite;
  out.ascending = ascending && finite;
  out.meanStep = dt;
  out.maxStepDeviation = n > 1 ? maxDev / Math.abs(dt) : 0;
  out.maxError = maxErr;
  out.maxErrorSteps = n > 1 ? maxErr / Math.abs(dt) : 0;
  return out;
}

/** True when every value is finite and every step is > 0. */
export function isStrictlyAscending(x: ArrayLike<number>): boolean {
  const n = x.length;
  if (n === 0) return true;
  let prev = x[0];
  if (!(prev - prev === 0)) return false;
  for (let i = 1; i < n; i++) {
    const v = x[i];
    if (!(v > prev) || !(v - v === 0)) return false;
    prev = v;
  }
  return true;
}

/** True when every value is finite and every step is ≥ 0 (repeated times allowed): the axis is sorted. */
export function isNonDecreasing(x: ArrayLike<number>): boolean {
  const n = x.length;
  if (n === 0) return true;
  let prev = x[0];
  if (!(prev - prev === 0)) return false;
  for (let i = 1; i < n; i++) {
    const v = x[i];
    if (!(v >= prev) || !(v - v === 0)) return false;
    prev = v;
  }
  return true;
}

/**
 * The axis for the samples `x`: `uniform` when there are at least two, every step is > 0 and every time is within
 * `tolerance × dt` of `x[0] + i·dt` with `dt = (x[n−1] − x[0]) / (n − 1)`; otherwise `samples` (sharing `x`, not a
 * copy). The pass stops at the first time out of tolerance, so non-uniform files cost a few samples.
 */
export function detectTimeAxis(x: Float64Array, tolerance: number = UNIFORM_TOLERANCE): TimeAxis {
  const n = x.length;
  if (n >= 2) {
    const t0 = x[0];
    const dt = (x[n - 1] - t0) / (n - 1);
    if (dt > 0 && Number.isFinite(dt) && Number.isFinite(t0)) {
      const limit = tolerance * dt;
      let maxErr = 0;
      let prev = t0;
      let i = 1;
      for (; i < n; i++) {
        const v = x[i];
        if (!(v > prev)) break;
        const err = Math.abs(v - (t0 + i * dt));
        if (!(err <= limit)) break;
        if (err > maxErr) maxErr = err;
        prev = v;
      }
      if (i === n) return { kind: 'uniform', t0, dt, n, maxError: maxErr };
    }
  }
  return { kind: 'samples', values: x, ascending: isNonDecreasing(x) };
}

/** A uniform axis made from a known start and step (WAV, generated data): no detection pass. */
export function uniformAxis(t0: number, dt: number, n: number): UniformAxis {
  return { kind: 'uniform', t0, dt, n, maxError: 0 };
}

export function axisLength(axis: TimeAxis): number {
  return axis.kind === 'uniform' ? axis.n : axis.values.length;
}

/** True when indices and times rise together (uniform, or ascending samples): bisection and windows apply. */
export function axisSorted(axis: TimeAxis): boolean {
  return axis.kind === 'uniform' || axis.ascending;
}

/** The time of sample `i` (reconstructed for a uniform axis). */
export function timeAt(axis: TimeAxis, i: number): number {
  return axis.kind === 'uniform' ? axis.t0 + i * axis.dt : axis.values[i];
}

/** Every time as a new `Float64Array` (exports write reconstructed times for uniform axes). */
export function axisTimes(axis: TimeAxis): Float64Array {
  if (axis.kind === 'samples') return axis.values;
  const out = new Float64Array(axis.n);
  const { t0, dt } = axis;
  for (let i = 0; i < out.length; i++) out[i] = t0 + i * dt;
  return out;
}

/** Bytes the axis holds (0 for uniform). */
export function axisBytes(axis: TimeAxis): number {
  return axis.kind === 'uniform' ? 0 : axis.values.byteLength;
}

/** The first and last time (min and max for an unsorted axis); NaN for an empty axis. */
export function axisRange(axis: TimeAxis): { min: number; max: number } {
  const n = axisLength(axis);
  if (n === 0) return { min: NaN, max: NaN };
  if (axisSorted(axis)) return { min: timeAt(axis, 0), max: timeAt(axis, n - 1) };
  const v = (axis as SampledAxis).values;
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < v.length; i++) {
    const x = v[i];
    if (x < min) min = x;
    if (x > max) max = x;
  }
  return { min, max };
}

/**
 * Index of the first sample whose time is ≥ `t` (or > `t` when `strict`), in [0, n]; for a sorted axis only.
 * Uniform axes guess arithmetically and then step to the exact answer against the reconstructed times.
 */
function bound(axis: TimeAxis, t: number, strict: boolean): number {
  if (!(t === t)) return axisLength(axis); // NaN: no time compares ≥ or > it
  if (axis.kind === 'uniform') {
    const { t0, dt, n } = axis;
    if (n === 0) return 0;
    const g = (t - t0) / dt;
    let k = g <= 0 ? 0 : g >= n ? n : Math.ceil(g);
    // Two-sided correction: at most a step or two, since `g` is exact up to rounding.
    if (strict) {
      while (k > 0 && !(t0 + (k - 1) * dt <= t)) k--;
      while (k < n && t0 + k * dt <= t) k++;
    } else {
      while (k > 0 && !(t0 + (k - 1) * dt < t)) k--;
      while (k < n && t0 + k * dt < t) k++;
    }
    return k;
  }
  const v = axis.values;
  let lo = 0;
  let hi = v.length;
  if (strict) {
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (v[mid] <= t) lo = mid + 1;
      else hi = mid;
    }
  } else {
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (v[mid] < t) lo = mid + 1;
      else hi = mid;
    }
  }
  return lo;
}

/** First index with time ≥ `t`, in [0, n]. Sorted axes: arithmetic or bisection; unsorted: the first such sample. */
export function lowerBound(axis: TimeAxis, t: number): number {
  if (axisSorted(axis)) return bound(axis, t, false);
  const v = (axis as SampledAxis).values;
  for (let i = 0; i < v.length; i++) if (v[i] >= t) return i;
  return v.length;
}

/** First index with time > `t`, in [0, n]. Sorted axes: arithmetic or bisection; unsorted: the first such sample. */
export function upperBound(axis: TimeAxis, t: number): number {
  if (axisSorted(axis)) return bound(axis, t, true);
  const v = (axis as SampledAxis).values;
  for (let i = 0; i < v.length; i++) if (v[i] > t) return i;
  return v.length;
}

/**
 * Index of the sample whose time is closest to `t` (the lower index on a tie), or -1 for an empty axis or a NaN `t`.
 * Sorted axes: O(1) or O(log n); unsorted: a linear scan.
 */
export function nearestIndex(axis: TimeAxis, t: number): number {
  const n = axisLength(axis);
  if (n === 0 || !(t === t)) return -1;
  if (axisSorted(axis)) {
    const k = bound(axis, t, false);
    if (k === 0) return 0;
    if (k === n) return n - 1;
    return t - timeAt(axis, k - 1) <= timeAt(axis, k) - t ? k - 1 : k;
  }
  const v = (axis as SampledAxis).values;
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < n; i++) {
    const d = Math.abs(v[i] - t);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/** A half-open index range `[start, end)`. */
export interface IndexWindow {
  start: number;
  end: number;
}

/**
 * The samples with `tMin ≤ time ≤ tMax`, widened by `pad` samples on each side (a line drawn to the plot's edge needs
 * the neighbour outside), clamped to [0, n]. An unsorted axis returns every sample: any of them may be inside.
 */
export function indexWindow(axis: TimeAxis, tMin: number, tMax: number, pad = 0): IndexWindow {
  const n = axisLength(axis);
  if (!axisSorted(axis)) return { start: 0, end: n };
  if (!(tMin <= tMax)) return { start: 0, end: 0 };
  let start = bound(axis, tMin, false);
  let end = bound(axis, tMax, true);
  if (start >= end) {
    if (pad <= 0) return { start, end: start };
    // Nothing inside: keep the neighbours on each side so a line still crosses the window.
    end = start;
  }
  start = Math.max(0, start - pad);
  end = Math.min(n, end + pad);
  return { start, end };
}
