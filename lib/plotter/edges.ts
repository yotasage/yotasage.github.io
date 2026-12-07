/**
 * O2a: the edge and period counter, and the eye's unit interval taken from it. Framework-free; the data worker runs
 * `edgesSl` as the `edges` analysis job (analysis.ts) in steps of `sliceStep()` samples, and `countEdges` is the
 * same generator drained in one call, so both give the same numbers bit for bit (`sliced.test.ts`).
 *
 * Edge definition (docs/plotter/notes-O2.md): with a low level L, a high level H (L ≤ H) and the mid level M:
 * - a sample is at high when y ≥ H and at low when y < L;
 * - the state starts unknown; the first sample at high or at low only arms it (no edge is counted, since the state
 *   before the record or a gap is not known);
 * - from low, the first sample at high counts a rising edge; from high, the first sample at low counts a falling edge;
 * - the edge's time is the last crossing of M in the edge's direction before that sample (linear interpolation
 *   between the two samples around it), so a noisy edge that wanders around M gives one time;
 * - a sample whose time or value is not finite, or whose time is outside [xMin, xMax], is a gap: the state becomes
 *   unknown again and no period or crossing spans it.
 * A period is the time between two rising edges of one gap-free run; its high time runs from the first rising edge
 * to the falling edge between them. The duty cycle is the sum of the high times over the sum of those periods.
 */

import type { Samples, Times } from './measurements';
import { drain, progressed, quantilesSl, reportProgress, sliceStep, type Sl } from './worker/sliced';

/**
 * How the counter's levels are chosen.
 * - `single`: one threshold `level` with a hysteresis band of total width `margin` centred on it: the low level is
 *   `level − margin / 2` and the high level `level + margin / 2` (margin 0: a plain comparator at `level`, which
 *   counts every wiggle of noise around it).
 * - `schmitt`: the high and low levels given (swapped when high < low); the mid level is their mean.
 * - `auto`: the 5 % and 95 % quantiles (p5, p95) of the finite samples in the range, the mid level their mean, and a
 *   band of 10 % of p95 − p5 centred on it (low = mid − 0.05·(p95 − p5), high = mid + 0.05·(p95 − p5)).
 */
export type EdgeThreshold = { kind: 'single'; level: number; margin: number } | { kind: 'schmitt'; high: number; low: number } | { kind: 'auto' };

/** The levels actually used; `p5` and `p95` only for `auto`. */
export interface EdgeLevels {
  low: number;
  mid: number;
  high: number;
  p5: number | null;
  p95: number | null;
}

export interface EdgeOptions {
  threshold: EdgeThreshold;
  /** The range read (inclusive); absent: open on that side. */
  xMin?: number;
  xMax?: number;
  /** Most edge times of each direction returned (`EDGE_TIMES_CAP` when absent); the counts and statistics use all. */
  cap?: number;
}

/** Statistics of the complete periods (rising edge to rising edge), in the trace's X unit. `sd` divides by n − 1 (0 for one period). */
export interface PeriodStats {
  mean: number;
  median: number;
  min: number;
  max: number;
  sd: number;
}

/** What `edgesSl` / `countEdges` return: plain numbers and typed arrays only, so it can be posted (structured clone). */
export interface EdgeResult {
  /** The levels used; `null` when the range holds no finite sample or a given level is not finite (then no edges). */
  levels: EdgeLevels | null;
  /** Finite samples read in the range. */
  samples: number;
  rising: number;
  falling: number;
  /** Complete periods: rising-to-rising pairs within one gap-free run. */
  periods: number;
  period: PeriodStats | null;
  /** 1 / mean period. */
  frequency: number | null;
  /** 100 · Σ high time / Σ period over the complete periods. */
  dutyCyclePct: number | null;
  /** The first `cap` rising and falling edge times, in order. */
  risingTimes: Float64Array;
  fallingTimes: Float64Array;
  /** True when `rising` or `falling` exceeds `cap` (the lists hold only the first `cap`). */
  timesCapped: boolean;
  cap: number;
  /** The trace's first sample time (index 0, whatever the range): the eye fold's origin (`eyeUiFromEdges`). */
  firstTime: number | null;
}

export const EDGE_TIMES_CAP = 100_000;
/** The auto levels: quantiles and the band as a fraction of p95 − p5. */
export const AUTO_LOW_QUANTILE = 0.05;
export const AUTO_HIGH_QUANTILE = 0.95;
export const AUTO_HYSTERESIS = 0.1;

/** A growable list of numbers in a Float64Array. */
class Grow {
  a = new Float64Array(256);
  n = 0;
  push(v: number): void {
    if (this.n === this.a.length) {
      const b = new Float64Array(this.a.length * 2);
      b.set(this.a);
      this.a = b;
    }
    this.a[this.n++] = v;
  }
}

/** The index range [i0, i1) that can hold samples in [xMin, xMax] (a uniform axis only; one sample of slack each side). */
function indexRange(x: Times, n: number, xMin: number | undefined, xMax: number | undefined): [number, number] {
  if (x instanceof Float64Array || !(x.dt > 0) || !Number.isFinite(x.dt)) return [0, n];
  const base = x.t0 + x.off;
  let i0 = 0;
  let i1 = n;
  if (xMin !== undefined && Number.isFinite(xMin)) i0 = Math.max(0, Math.min(n, Math.floor((xMin - base) / x.dt) - 1));
  if (xMax !== undefined && Number.isFinite(xMax)) i1 = Math.max(i0, Math.min(n, Math.ceil((xMax - base) / x.dt) + 2));
  return [i0, i1];
}

function emptyResult(levels: EdgeLevels | null, samples: number, cap: number, firstTime: number | null): EdgeResult {
  return { levels, samples, rising: 0, falling: 0, periods: 0, period: null, frequency: null, dutyCyclePct: null, risingTimes: new Float64Array(0), fallingTimes: new Float64Array(0), timesCapped: false, cap, firstTime };
}

/** The edge counter as a resumable computation (about `sliceStep()` samples per step). */
export function* edgesSl(x: Times, y: Samples, opts: EdgeOptions): Sl<EdgeResult> {
  const n = Math.min(x.length, y.length);
  const st = sliceStep();
  const cap = Math.max(0, Math.floor(opts.cap ?? EDGE_TIMES_CAP));
  const xMin = opts.xMin ?? -Infinity;
  const xMax = opts.xMax ?? Infinity;
  const uni = !(x instanceof Float64Array);
  const xa = x instanceof Float64Array ? x : null;
  const ux = x instanceof Float64Array ? null : x;
  const t0 = ux ? ux.t0 : 0;
  const dt = ux ? ux.dt : 0;
  const off = ux ? ux.off : 0;
  const firstTime = n > 0 ? (xa ? xa[0] : t0 + off) : null;
  const [i0, i1] = indexRange(x, n, opts.xMin, opts.xMax);

  // The levels. O2b: progress (`reportProgress`, for the page's busy note) by the steps each part takes on 10M samples
  // (notes-O2.md): auto spends about 15 % copying, 70 % selecting the quantiles, 15 % scanning; the other modes scan.
  const th = opts.threshold;
  const auto = th.kind === 'auto';
  const scanFrom = auto ? 0.85 : 0;
  const scanSpan = 0.99 - scanFrom;
  const nIdx = Math.max(1, i1 - i0);
  let low: number;
  let high: number;
  let mid: number;
  let p5: number | null = null;
  let p95: number | null = null;
  if (th.kind === 'auto') {
    const vals = new Float64Array(Math.max(0, i1 - i0));
    let k = 0;
    for (let s = i0; s < i1; s += st) {
      const e = Math.min(i1, s + st);
      for (let i = s; i < e; i++) {
        const t = uni ? t0 + i * dt + off : (xa as Float64Array)[i];
        const v = y[i];
        if (!Number.isFinite(t) || !Number.isFinite(v) || t < xMin || t > xMax) continue;
        vals[k++] = v;
      }
      if (e < i1) {
        reportProgress((0.15 * (e - i0)) / nIdx);
        yield;
      }
    }
    if (k === 0) return emptyResult(null, 0, cap, firstTime);
    // The selection of two order-statistic pairs takes about 5 · k / step steps (measured, O2a).
    const q = yield* progressed(quantilesSl(vals.subarray(0, k), [AUTO_LOW_QUANTILE, AUTO_HIGH_QUANTILE]), 0.15, 0.85, (5 * k) / st);
    p5 = q[0];
    p95 = q[1];
    mid = 0.5 * (p5 + p95);
    const half = 0.5 * AUTO_HYSTERESIS * (p95 - p5);
    low = mid - half;
    high = mid + half;
  } else if (th.kind === 'single') {
    const half = 0.5 * Math.abs(th.margin);
    mid = th.level;
    low = th.level - half;
    high = th.level + half;
  } else {
    low = Math.min(th.low, th.high);
    high = Math.max(th.low, th.high);
    mid = 0.5 * (low + high);
  }
  if (!Number.isFinite(low) || !Number.isFinite(high) || !Number.isFinite(mid)) return emptyResult(null, 0, cap, firstTime);
  const levels: EdgeLevels = { low, mid, high, p5, p95 };

  // The scan: state 0 unknown, −1 low, 1 high; the carried locals make the result independent of the step size.
  const riseT = new Grow();
  const fallT = new Grow();
  const periods = new Grow();
  let rising = 0;
  let falling = 0;
  let samples = 0;
  let state = 0;
  let havePrev = false;
  let prevT = 0;
  let prevY = 0;
  let lastUp = NaN;
  let lastDown = NaN;
  let lastRise = NaN;
  let pendingHigh = NaN;
  let sumHigh = 0;
  let sumHighPeriod = 0;
  for (let s = i0; s < i1; s += st) {
    const e = Math.min(i1, s + st);
    for (let i = s; i < e; i++) {
      const t = uni ? t0 + i * dt + off : (xa as Float64Array)[i];
      const v = y[i];
      if (!Number.isFinite(t) || !Number.isFinite(v) || t < xMin || t > xMax) {
        state = 0;
        havePrev = false;
        lastRise = NaN;
        pendingHigh = NaN;
        continue;
      }
      samples++;
      if (havePrev) {
        if (prevY < mid && v >= mid) lastUp = prevT + ((mid - prevY) / (v - prevY)) * (t - prevT);
        else if (prevY >= mid && v < mid) lastDown = prevT + ((mid - prevY) / (v - prevY)) * (t - prevT);
      }
      if (state === -1) {
        if (v >= high) {
          state = 1;
          const te = lastUp;
          if (rising < cap) riseT.push(te);
          rising++;
          if (lastRise === lastRise) {
            const p = te - lastRise;
            periods.push(p);
            if (pendingHigh === pendingHigh) {
              sumHigh += pendingHigh;
              sumHighPeriod += p;
            }
          }
          lastRise = te;
          pendingHigh = NaN;
        }
      } else if (state === 1) {
        if (v < low) {
          state = -1;
          const te = lastDown;
          if (falling < cap) fallT.push(te);
          falling++;
          if (lastRise === lastRise) pendingHigh = te - lastRise;
        }
      } else if (v >= high) state = 1;
      else if (v < low) state = -1;
      prevT = t;
      prevY = v;
      havePrev = true;
    }
    if (e < i1) {
      reportProgress(scanFrom + (scanSpan * (e - i0)) / nIdx);
      yield;
    }
  }

  // The period statistics (sum in order, then the squared deviations from the mean, then the median by selection).
  const np = periods.n;
  let period: PeriodStats | null = null;
  if (np > 0) {
    const pa = periods.a;
    let sum = 0;
    let min = Infinity;
    let max = -Infinity;
    for (let s = 0; s < np; s += st) {
      const e = Math.min(np, s + st);
      for (let i = s; i < e; i++) {
        const p = pa[i];
        sum += p;
        if (p < min) min = p;
        if (p > max) max = p;
      }
      if (e < np) yield;
    }
    const mean = sum / np;
    let ss = 0;
    for (let s = 0; s < np; s += st) {
      const e = Math.min(np, s + st);
      for (let i = s; i < e; i++) {
        const d = pa[i] - mean;
        ss += d * d;
      }
      if (e < np) yield;
    }
    const sd = np > 1 ? Math.sqrt(ss / (np - 1)) : 0;
    const [median] = yield* quantilesSl(pa.slice(0, np), [0.5]);
    period = { mean, median, min, max, sd };
  }
  return {
    levels,
    samples,
    rising,
    falling,
    periods: np,
    period,
    frequency: period && period.mean > 0 ? 1 / period.mean : null,
    dutyCyclePct: sumHighPeriod > 0 ? (100 * sumHigh) / sumHighPeriod : null,
    risingTimes: riseT.a.slice(0, riseT.n),
    fallingTimes: fallT.a.slice(0, fallT.n),
    timesCapped: rising > cap || falling > cap,
    cap,
    firstTime,
  };
}

/** `edgesSl` in one call. */
export function countEdges(x: Times, y: Samples, opts: EdgeOptions): EdgeResult {
  return drain(edgesSl(x, y, opts));
}

// ---- The eye's unit interval (O2c calls these) ----------------------------------------------------------------

/** The eye settings `eyeUiFromEdges` proposes (the fields of `EyeConfig` it sets). */
export interface EyeUi {
  uiPeriod: number;
  triggerOffset: number;
  uiSpan: number;
}

/**
 * The eye's UI from a counted trace: the median rising-edge period (`half`: half of it, for clock-like signals, so
 * rising and falling halves overlay), and the trigger offset that puts the first counted rising edge at `phase` UI
 * of the fold ("Align to an edge"). The fold (`eyeDiagramSl`) cuts windows of `uiSpan` UI one after the other, so a
 * half-period fold overlays the two halves only with an odd span: `uiSpan` (default 1 for `half`, else 2) is rounded
 * down to an odd number for `half`. `phase` defaults to 0 for `half` (crossings at the window's ends, the opening in
 * the middle) and 0.5 otherwise. `null` when there is no complete period or no rising edge.
 */
export function eyeUiFromEdges(edges: EdgeResult, opts: { half?: boolean; phase?: number; uiSpan?: number } = {}): EyeUi | null {
  const half = opts.half === true;
  const p = edges.period?.median;
  if (p === undefined || !(p > 0) || edges.risingTimes.length === 0 || edges.firstTime === null || !Number.isFinite(edges.firstTime)) return null;
  const ui = half ? 0.5 * p : p;
  let span = Math.max(1, Math.round(opts.uiSpan ?? (half ? 1 : 2)));
  if (half && span % 2 === 0) span -= 1;
  const phase = opts.phase ?? (half ? 0 : 0.5);
  const w = span * ui;
  const raw = edges.risingTimes[0] - edges.firstTime - phase * ui;
  return { uiPeriod: ui, triggerOffset: ((raw % w) + w) % w, uiSpan: span };
}

/** How well a UI fits the edges: their phases in the fold, mod UI. */
export interface EyeUiFit {
  /** Edge times used. */
  edges: number;
  /** Mean resultant length of the phases (1: all at one phase, near 0: smeared over the UI). */
  coherence: number;
  /** Circular standard deviation, sqrt(−2 ln R) · UI / 2π, in the X unit. */
  spreadRms: number;
  /** Peak-to-peak spread of the phases around their circular mean, in the X unit (at most one UI). */
  spreadPP: number;
  /** The phase (mod UI) of the edges' circular mean, from the fold's start. */
  meanPhase: number;
  /** `spreadRms ≤ UI_FIT_RMS · UI`: the edges land at one phase; else the page says the UI does not match. */
  matches: boolean;
}

/** The largest circular spread of the edges (fraction of the UI) for which a UI still matches. */
export const UI_FIT_RMS = 0.05;

/**
 * Whether `ui` (with the fold's `triggerOffset` from the trace's first sample `firstTime`) fits the edges: their
 * phases mod `ui` pile up at one phase when it does and smear across the UI when it does not (a UI off by 0.1 % over
 * 400 periods walks the edges 0.4 UI). Pass the rising times for a full-period UI and both lists for a half-period
 * UI (the falling edges then land at the rising edges' phase). `null` without edges or a positive UI.
 */
export function eyeUiFit(lists: ArrayLike<number>[], ui: number, triggerOffset: number, firstTime: number): EyeUiFit | null {
  if (!(ui > 0) || !Number.isFinite(firstTime)) return null;
  const start = firstTime + triggerOffset;
  let n = 0;
  let sx = 0;
  let sy = 0;
  const k = (2 * Math.PI) / ui;
  for (const l of lists) {
    for (let i = 0; i < l.length; i++) {
      const t = l[i];
      if (!Number.isFinite(t)) continue;
      const ph = (((t - start) % ui) + ui) % ui;
      sx += Math.cos(k * ph);
      sy += Math.sin(k * ph);
      n++;
    }
  }
  if (n === 0) return null;
  const r = Math.min(1, Math.hypot(sx, sy) / n);
  const meanPhase = (((Math.atan2(sy, sx) / k) % ui) + ui) % ui;
  let lo = 0;
  let hi = 0;
  for (const l of lists) {
    for (let i = 0; i < l.length; i++) {
      const t = l[i];
      if (!Number.isFinite(t)) continue;
      let d = (((t - start - meanPhase) % ui) + ui) % ui;
      if (d >= 0.5 * ui) d -= ui;
      if (d < lo) lo = d;
      if (d > hi) hi = d;
    }
  }
  const spreadRms = r > 0 ? (Math.sqrt(-2 * Math.log(r)) * ui) / (2 * Math.PI) : Infinity;
  return { edges: n, coherence: r, spreadRms, spreadPP: hi - lo, meanPhase, matches: spreadRms <= UI_FIT_RMS * ui };
}
