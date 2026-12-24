/**
 * The payload Send to FFT hands from the Plotter (/plotter/main) to the FFT / Spectrum Analyzer (/fft/main), and its
 * sliced build in the plotter's data core (O1d-1, milestones-2.md O1 item 7). Every evenly spaced sample in the range
 * is sent as it is stored (a Float32Array or Float64Array, never a JSON list); samples that are not evenly spaced are
 * resampled to a uniform grid of as many points or at `resampleRate` (linear interpolation, O1d-2); `reduceTo` reduces the result by decimation
 * with an anti-alias filter (lib/waveforms/decimate.ts). Several traces (O1e) go as columns on the first trace's time
 * base over their common X range: exact where the axes match, else mapped onto it (`handoffLayout`). The samples never leave the device: they travel by
 * `BroadcastChannel` or IndexedDB (lib/waveforms/fftChannel.ts, handoffStore.ts).
 */


import { decimateSteps, decimationPlan, decimationWork, kaiserLowpass, MACS_PER_SLICE, PASS } from './decimate';
import { HANDOFF_VERSION, MAX_HANDOFF_COLUMNS, MAX_HANDOFF_SAMPLES, MIN_HANDOFF_SAMPLES, secondsPerXUnit, type FftHandoffBuild, type FftHandoffPayload, type HandoffReduction, type HandoffSamples } from './handoffBase';
import { handoffFailed, handoffFault, handoffFaultText, type HandoffFault, type HandoffWhy } from './handoffWhy';

export { HANDOFF_VERSION, MAX_HANDOFF_COLUMNS, MAX_HANDOFF_SAMPLES, MIN_HANDOFF_SAMPLES, secondsPerXUnit } from './handoffBase';
export type { FftHandoffBuild, FftHandoffPayload, FftHandoffResult, HandoffReduction, HandoffSamples } from './handoffBase';

/** The samples of one trace: `values[i0..i1)` at `xAt(i)`, shown as `values · gain + offset`. */
export interface HandoffColumn {
  values: HandoffSamples;
  i0: number;
  i1: number;
  xAt: (i: number) => number;
  /** The axis is stored as start and step (else the samples are resampled to a uniform grid). */
  uniform: boolean;
  /** A uniform axis: the X of sample 0 and the step (X offset included), so equal time bases are found exactly (O1e). */
  start?: number;
  step?: number;
  gain: number;
  offset: number;
  /** The column's name (the first column's is `sourceLabel`). */
  label?: string;
}

/** What to send: the first trace (its grid is the time base) and, O1e, other traces as further columns. */
export interface HandoffSource extends HandoffColumn {
  xUnit: string;
  sourceLabel: string;
  unit: string;
  /** Reduce to at most this many samples by decimation (null or undefined: every sample); every column alike. */
  reduceTo?: number | null;
  /**
   * An uneven axis only: the rate of the uniform grid in samples per X unit (null or undefined: the range's average
   * rate, as many points as samples); see `resampledCount`.
   */
  resampleRate?: number | null;
  /** Further traces, sent as columns on the first trace's grid over the X range all of them cover. */
  others?: HandoffColumn[];
  /** The first two columns are a differential pair (P, N). */
  pair?: boolean;
  /** Clock for `createdAt` (tests). */
  now?: () => number;
}

/**
 * The points of the uniform grid an uneven axis is resampled to (O1d-2): `n` (the range's samples, its average rate)
 * without a rate, else the grid of `rate` samples per X unit over `span`, at least `MIN_HANDOFF_SAMPLES` and at most
 * `MAX_HANDOFF_SAMPLES`. The data core's plan (`planFromSpan`) and the payload use the same count.
 */
export function resampledCount(n: number, span: number, rate: number | null | undefined): number {
  if (!rate || !(rate > 0) || !Number.isFinite(rate) || !(span > 0) || !Number.isFinite(span)) return n;
  const m = Math.round(span * rate) + 1;
  return m >= MAX_HANDOFF_SAMPLES ? MAX_HANDOFF_SAMPLES : m <= MIN_HANDOFF_SAMPLES ? MIN_HANDOFF_SAMPLES : m;
}

/** How a further column reaches the grid: copied from index `q` (the same time base), or mapped from `lo..hi`. */
export interface ColumnLayout {
  exact: boolean;
  q: number;
  lo: number;
  hi: number;
  /** The anti-alias low-pass (in the column's own samples) applied before the mapping; null when its rate is not higher. */
  taps: Float64Array | null;
  f32: boolean;
}

/** Where the samples of a send come from: the first trace's `i0..i1`, its X ends, the grid's `m` points and the others. */
export interface HandoffLayout {
  i0: number;
  i1: number;
  x0: number;
  span: number;
  m: number;
  step: number;
  cols: ColumnLayout[];
}

/** The X tolerance of equal time bases: a ten-thousandth of a sample, and the step agreeing to 1e-6 of a sample over the grid. */
const Q_TOL = 1e-4;
const STEP_TOL = 1e-6;

/** The first index of `c` in `[a, b)` whose X is ≥ `x` (`gt`: > `x`), on a sorted axis. */
function bound(c: HandoffColumn, a: number, b: number, x: number, gt: boolean): number {
  let lo = a;
  let hi = b;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    const v = c.xAt(mid);
    if (gt ? v > x : v >= x) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** The range's ends and its first and last finite X. */
function ends(c: HandoffColumn): { i0: number; i1: number; a: number; b: number } {
  const i0 = Math.max(0, c.i0);
  const i1 = Math.min(c.values.length, c.i1);
  let a = i0;
  let b = i1 - 1;
  while (a < b && !Number.isFinite(c.xAt(a))) a++;
  while (b > a && !Number.isFinite(c.xAt(b))) b--;
  return { i0, i1, a, b };
}

/**
 * The layout of a send (no copy; the data core's plan uses it too). One trace: its range, as O1d. Several (O1e): the
 * X range every trace covers, the first trace's samples in it (its grid: the samples themselves on a uniform axis,
 * else `resampledCount` evenly spaced points), and per further trace whether it is on the same time base (uniform, the
 * same step and a whole-sample offset: copied exactly) or mapped onto the grid by linear interpolation, after a
 * Kaiser low-pass at 0.8 × the grid's Nyquist frequency (stop at it, as decimate.ts) when its rate is higher.
 */
export function handoffLayout(src: HandoffSource): HandoffLayout | string {
  const L = layoutOf(src);
  return 'code' in L ? handoffFaultText(L) : L;
}

function layoutOf(src: HandoffSource): HandoffLayout | HandoffFault {
  const others = src.others ?? [];
  if (others.length + 1 > MAX_HANDOFF_COLUMNS) return handoffFault('tooManyTraces', { max: MAX_HANDOFF_COLUMNS });
  const e = ends(src);
  let { i0, i1, a, b } = e;
  let n = i1 - i0;
  if (n < MIN_HANDOFF_SAMPLES) return n <= 0 ? handoffFault('noSamples') : handoffFault('fewSamples', { n, min: MIN_HANDOFF_SAMPLES });
  if (others.length > 0) {
    let lo = src.xAt(a);
    let hi = src.xAt(b);
    const oe = others.map(ends);
    for (let k = 0; k < others.length; k++) {
      const o = oe[k];
      if (o.i1 - o.i0 < 2) return handoffFault('fewIn', { trace: others[k].label ?? 'A trace' });
      lo = Math.max(lo, others[k].xAt(o.a));
      hi = Math.min(hi, others[k].xAt(o.b));
    }
    if (!(hi > lo)) return handoffFault('noOverlap');
    const tol = (hi - lo) * 1e-12;
    i0 = bound(src, i0, i1, lo - tol, false);
    i1 = bound(src, i0, i1, hi + tol, true);
    n = i1 - i0;
    if (n < MIN_HANDOFF_SAMPLES) return handoffFault('fewShared', { n: Math.max(0, n), min: MIN_HANDOFF_SAMPLES });
    a = i0;
    b = i1 - 1;
    while (a < b && !Number.isFinite(src.xAt(a))) a++;
    while (b > a && !Number.isFinite(src.xAt(b))) b--;
  }
  const x0 = src.xAt(a);
  const span = src.xAt(b) - x0;
  if (!(span > 0)) return handoffFault('noExtent');
  const m = src.uniform ? n : resampledCount(n, span, src.resampleRate);
  const step = src.uniform && src.step && src.step > 0 ? src.step : span / (m - 1);
  const g0 = src.uniform ? src.xAt(i0) : x0;
  const gEnd = g0 + (m - 1) * step;
  const cols: ColumnLayout[] = [];
  for (const c of others) {
    const f32 = c.values instanceof Float32Array;
    if (src.uniform && c.uniform && c.step && c.step > 0 && c.start !== undefined && Math.abs(c.step - step) * m <= STEP_TOL * step) {
      const q = (g0 - c.start) / c.step;
      const qi = Math.round(q);
      if (Math.abs(q - qi) <= Q_TOL && qi >= 0 && qi + m <= c.values.length) {
        cols.push({ exact: true, q: qi, lo: qi, hi: qi + m, taps: null, f32 });
        continue;
      }
    }
    const ce = ends(c);
    let lo = Math.max(ce.i0, bound(c, ce.i0, ce.i1, g0, false) - 1);
    let hi = Math.min(ce.i1, bound(c, ce.i0, ce.i1, gEnd, true) + 1);
    const cs = c.uniform && c.step && c.step > 0 ? c.step : (c.xAt(hi - 1) - c.xAt(lo)) / Math.max(1, hi - 1 - lo);
    const r = step / cs;
    let taps: Float64Array | null = null;
    if (r > 1 + 1e-9 && Number.isFinite(r)) {
      // The grid's Nyquist frequency in cycles per sample of this trace: 0.5 / r.
      taps = kaiserLowpass((PASS * 0.5) / r, Math.min(0.5, 0.5 / r));
      // The filter reads half its length beyond the ends (the record's own samples where there are any).
      const half = (taps.length - 1) / 2;
      lo = Math.max(0, lo - half);
      hi = Math.min(c.values.length, hi + half);
    }
    cols.push({ exact: false, q: 0, lo, hi, taps, f32 });
  }
  return { i0, i1, x0, span, m, step, cols };
}

/** Samples copied (and checked finite) per slice (≈ 1–3 ms). */
const COPY = 1 << 18;

const fail = (code: HandoffWhy, params?: Record<string, string | number>): FftHandoffBuild => handoffFailed(handoffFault(code, params));

/**
 * O3c: the work of a send in one unit, so its share rises with the time it takes (measured in Node on 10 M samples,
 * notes-O3.md O3c): a sample copied and checked costs `W_COPY` folded multiply-adds of the decimation, a sample
 * interpolated onto the grid `W_INTERP`, a filtered sample of a mapped column one per tap.
 */
const W_COPY = 3;
const W_INTERP = 6;

/** The share of a send done, reported to `report` (the data core's `reportProgress`) as the work is ticked. */
class Tally {
  private done = 0;
  constructor(private readonly total: number, private readonly report?: (done: number) => void) {}
  add(work: number): void {
    if (!this.report || !(this.total > 0)) return;
    this.done += work;
    this.report(Math.min(1, this.done / this.total));
  }
}

/** `values[s0..s0+m)` · gain + offset into `out`, non-finite ones held at the last finite value, sliced. */
function* copyHeld(values: HandoffSamples, s0: number, out: HandoffSamples, gain: number, offset: number, tally?: Tally): Generator<void, { filled: number; first: number }> {
  const m = out.length;
  const plain = gain === 1 && offset === 0;
  let filled = 0;
  let held = 0;
  let first = -1;
  for (let o = 0; o < m; o += COPY) {
    const e = Math.min(m, o + COPY);
    if (plain) out.set(values.subarray(s0 + o, s0 + e), o);
    else for (let k = o; k < e; k++) out[k] = values[s0 + k] * gain + offset;
    for (let k = o; k < e; k++) {
      const v = out[k];
      if (v - v === 0) {
        held = v;
        if (first < 0) first = k;
      } else {
        out[k] = held;
        filled++;
      }
    }
    tally?.add((e - o) * W_COPY);
    yield;
  }
  // Gaps before the first finite value take that value.
  if (first > 0) out.fill(out[first], 0, first);
  return { filled, first };
}

/**
 * A further column mapped onto the grid (O1e): its samples `lo..hi` (gaps held), low-pass filtered by `taps` where its
 * rate is higher (evaluated only at the samples the interpolation reads), then linearly interpolated at `gridAt(k)`.
 */
function* mapColumn(c: HandoffColumn, l: ColumnLayout, gridAt: (k: number) => number, m: number, tally?: Tally): Generator<void, { out: Float64Array; filled: number } | null> {
  const len = l.hi - l.lo;
  const tmp = new Float64Array(len);
  const r = yield* copyHeld(c.values, l.lo, tmp, c.gain, c.offset, tally);
  if (r.first < 0) return null;
  const h = l.taps;
  const hl = h ? h.length : 1;
  const half = (hl - 1) >> 1;
  let calls = 0;
  const filt = (i: number): number => {
    if (!h) return tmp[i];
    calls++;
    let s = 0;
    const b = i - half;
    if (b >= 0 && b + hl <= len) for (let k = 0; k < hl; k++) s += h[k] * tmp[b + k];
    else for (let k = 0; k < hl; k++) {
      const j = b + k;
      s += h[k] * tmp[j < 0 ? 0 : j >= len ? len - 1 : j];
    }
    return s;
  };
  const out = new Float64Array(m);
  const lo = l.lo;
  const per = h ? Math.max(256, Math.floor(MACS_PER_SLICE / (2 * hl))) : COPY;
  let j = 0;
  let cj = -2;
  let y0 = 0;
  let y1 = 0;
  for (let s = 0; s < m; s += per) {
    const e = Math.min(m, s + per);
    for (let k = s; k < e; k++) {
      const t = gridAt(k);
      while (j + 1 < len - 1 && c.xAt(lo + j + 1) < t) j++;
      if (j !== cj) {
        if (j === cj + 1) {
          y0 = y1;
          y1 = filt(j + 1 < len ? j + 1 : j);
        } else {
          y0 = filt(j);
          y1 = filt(j + 1 < len ? j + 1 : j);
        }
        cj = j;
      }
      const t0 = c.xAt(lo + j);
      const t1 = j + 1 < len ? c.xAt(lo + j + 1) : t0;
      const al = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
      out[k] = y0 + (y1 - y0) * (al < 0 ? 0 : al > 1 ? 1 : al);
    }
    tally?.add((e - s) * W_INTERP + calls * hl);
    calls = 0;
    yield;
  }
  return { out, filled: r.filled };
}

/**
 * The payload of `src`, sliced (a yield every `COPY` samples or `MACS_PER_SLICE` multiply-adds, so the data core
 * answers frames between slices). Evenly spaced samples keep their array type; non-finite ones are held at the last
 * finite value (counted in `filled`). Further traces (O1e) become further columns, as `handoffLayout` says.
 */
export function* fftHandoffSteps(src: HandoffSource, report?: (done: number) => void): Generator<void, FftHandoffBuild> {
  const L = layoutOf(src);
  if ('code' in L) return handoffFailed(L);
  const { values, xAt, uniform, gain, offset } = src;
  const others = src.others ?? [];
  const { i0, i1, x0, span, m } = L;
  const plan = decimationPlan(m, src.reduceTo);
  const ncol = 1 + others.length;
  if (plan.out * ncol > MAX_HANDOFF_SAMPLES) return ncol > 1 ? fail('tooLongEach', { n: m, traces: ncol, max: MAX_HANDOFF_SAMPLES }) : fail('tooLong', { n: m, max: MAX_HANDOFF_SAMPLES });
  const Out = values instanceof Float32Array ? Float32Array : Float64Array;
  // O3c: the share done for the wait "Preparing C3 for the FFT tool": copies, the grid's interpolation, the decimation.
  let total = m * (uniform ? W_COPY : W_INTERP) + ncol * decimationWork(m, plan);
  for (let k = 0; k < others.length; k++) {
    const l = L.cols[k];
    const len = l.hi - l.lo;
    total += l.exact ? m * W_COPY : len * W_COPY + m * W_INTERP + (l.taps ? len * l.taps.length : 0);
  }
  const tally = report ? new Tally(total, report) : undefined;
  const out: HandoffSamples = new Out(m);
  let filled = 0;
  if (uniform) {
    const r = yield* copyHeld(values, i0, out, gain, offset, tally);
    if (r.first < 0) return fail('noFinite');
    filled = r.filled;
  } else {
    // Linear interpolation onto m evenly spaced points over the same span (the axis is sorted; an unsorted one is
    // walked as it is, as before O1d).
    let j = i0;
    let held = 0;
    let first = -1;
    const step = span / (m - 1);
    for (let s = 0; s < m; s += COPY) {
      const e = Math.min(m, s + COPY);
      for (let k = s; k < e; k++) {
        const t = x0 + k * step;
        while (j + 1 < i1 - 1 && xAt(j + 1) < t) j++;
        const t0 = xAt(j);
        const t1 = xAt(j + 1);
        const y0 = values[j] * gain + offset;
        const y1 = values[j + 1] * gain + offset;
        const al = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
        let v = y0 + (y1 - y0) * (al < 0 ? 0 : al > 1 ? 1 : al);
        if (v - v === 0) {
          held = v;
          if (first < 0) first = k;
        } else {
          v = held;
          filled++;
        }
        out[k] = v;
      }
      tally?.add((e - s) * W_INTERP);
      yield;
    }
    if (first < 0) return fail('noFinite');
    if (first > 0) out.fill(out[first], 0, first);
  }
  // The further columns (O1e) on the first trace's grid.
  const gridAt = uniform ? (k: number) => xAt(i0 + k) : (k: number) => x0 + (k * span) / (m - 1);
  const more: HandoffSamples[] = [];
  let mapped = 0;
  let filtered = false;
  for (let k = 0; k < others.length; k++) {
    const c = others[k];
    const l = L.cols[k];
    if (l.exact) {
      const o: HandoffSamples = new (c.values instanceof Float32Array ? Float32Array : Float64Array)(m);
      const r = yield* copyHeld(c.values, l.q, o, c.gain, c.offset, tally);
      if (r.first < 0) return fail('noFiniteIn', { trace: c.label ?? 'A trace' });
      filled += r.filled;
      more.push(o);
    } else {
      const r = yield* mapColumn(c, l, gridAt, m, tally);
      if (!r) return fail('noFiniteIn', { trace: c.label ?? 'A trace' });
      filled += r.filled;
      mapped++;
      if (l.taps) filtered = true;
      more.push(r.out);
    }
  }
  let samples: HandoffSamples = out;
  if (plan.factor > 1) {
    const tick = tally ? (w: number) => tally.add(w) : undefined;
    samples = yield* decimateSteps(out, plan, tick);
    for (let k = 0; k < more.length; k++) more[k] = yield* decimateSteps(more[k], plan, tick);
  }
  const sec = secondsPerXUnit(src.xUnit) ?? 1;
  const rate = ((m - 1) / span / plan.factor) / sec;
  if (!Number.isFinite(rate) || rate <= 0) return fail('noRate');
  const reduction: HandoffReduction = !uniform ? { kind: 'resampled', factor: plan.factor } : plan.factor > 1 ? { kind: 'decimated', factor: plan.factor } : { kind: 'none' };
  const names = [src.sourceLabel, ...others.map((c, k) => c.label ?? `Trace ${k + 2}`)];
  const pair = !!src.pair && others.length >= 1;
  const payload: FftHandoffPayload = {
    version: HANDOFF_VERSION,
    createdAt: (src.now ?? Date.now)(),
    sourceLabel: others.length === 0 ? src.sourceLabel : pair ? `${names[0]} − ${names[1]}` : names.join(', '),
    unit: src.unit || 'V',
    sampleRateHz: rate,
    samples,
    reduction,
    filled,
    more,
    names,
    pair,
    mapped,
    filtered,
  };
  return { ok: true, count: samples.length, sampleRateHz: rate, payload };
}

/** `fftHandoffSteps` run to the end (tests and the harness). */
export function buildFftHandoff(src: HandoffSource): FftHandoffBuild {
  const g = fftHandoffSteps(src);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}
