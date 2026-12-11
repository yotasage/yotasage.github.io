/**
 * The overview's data (step L6b, D12, architecture.md §3 "overview"): a log's readings over a time span as one min/max
 * pair per pixel column, read from the min/max pyramid of the plotter (`lib/plotter/data/pyramid.ts`, built once per
 * values array and kept while it lives), or as the readings themselves when the span holds few enough of them to draw
 * one by one. Times are on the reference clock (D19): a paired log's own times are moved by its clock before they are
 * compared, so P and N line up on one axis. Also the log's time gaps, part boundaries and flagged readings per column.
 */

import { getPyramid, rangeMinMax, type MinMax } from '../plotter/data/pyramid';
import type { LogClock, LogView } from './types';

/** A span with at most this many readings per column is sent as the readings themselves. */
export const POINTS_PER_COLUMN = 2;
/** A time step longer than this many median intervals is a gap (the steps stage's default `gapFactor`). */
export const GAP_FACTOR = 5;
/** At most this many gaps per log are listed (the longest first are not chosen: the first in time are). */
export const MAX_GAPS = 4096;

/** The overview of one log over one span. */
export interface OverviewLane {
  log: string;
  /** The span on the reference clock (ms) and the columns it is cut into. */
  fromMs: number;
  toMs: number;
  width: number;
  /** `envelope`: `min`/`max` per column (NaN where no reading falls); `points`: `t`/`v` the readings in the span. */
  kind: 'envelope' | 'points';
  min: Float32Array;
  max: Float32Array;
  /** Flagged readings per column (envelope), or per reading 1/0 (points). */
  flagged: Uint32Array;
  t: Float64Array;
  v: Float64Array;
  /** The whole log's first and last reading on the reference clock, and its smallest and largest value. */
  startMs: number;
  endMs: number;
  lo: number;
  hi: number;
  /** Gaps as [from, to] pairs and part starts (after the first), on the reference clock. */
  gaps: Float64Array;
  parts: Float64Array;
  /** Readings in the span. */
  readings: number;
}

/** A log's own time of the reference time `t` (inverse of `correctedTimes` in pairs.ts; null clock: the same). */
export function ownTime(t: number, clock: LogClock | null, firstMs: number): number {
  if (!clock) return t;
  const ref = clock.refMs ?? firstMs;
  return ref + (t - clock.offsetMs - ref) / (1 + clock.ratePpm * 1e-6);
}

/** The reference time of the log's own time `t` (as `correctedTimes` in pairs.ts). */
export function refTime(t: number, clock: LogClock | null, firstMs: number): number {
  if (!clock) return t;
  const ref = clock.refMs ?? firstMs;
  return t + clock.offsetMs + clock.ratePpm * 1e-6 * (t - ref);
}

/** The first index whose time is at least `t` (times in order; a step back is kept as it is by the reader). */
export function lowerBound(times: ArrayLike<number>, n: number, t: number): number {
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (times[mid] < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

interface ViewExtras {
  /** Indices of flagged readings, in order. */
  flagged: Int32Array;
  /** Own-clock gaps as [from, to] pairs. */
  gaps: Float64Array;
  lo: number;
  hi: number;
}

const extras = new WeakMap<LogView, ViewExtras>();

/** The flagged indices, gaps and value range of a view, found once per view. */
function extrasOf(view: LogView): ViewExtras {
  let e = extras.get(view);
  if (e) return e;
  const n = view.n;
  const f = view.flags;
  let count = 0;
  for (let i = 0; i < n; i++) if (f[i]) count++;
  const flagged = new Int32Array(count);
  for (let i = 0, k = 0; i < n; i++) if (f[i]) flagged[k++] = i;
  const t = view.tMs;
  const limit = GAP_FACTOR * (view.intervalMs > 0 ? view.intervalMs : Infinity);
  const gaps: number[] = [];
  for (let i = 1; i < n && gaps.length < 2 * MAX_GAPS; i++) if (t[i] - t[i - 1] > limit) gaps.push(t[i - 1], t[i]);
  const p = n ? getPyramid(view.values) : null;
  const mm: MinMax = { min: NaN, max: NaN };
  if (p) rangeMinMax(p, view.values, 0, n - 1, mm);
  e = { flagged, gaps: Float64Array.from(gaps), lo: mm.min, hi: mm.max };
  extras.set(view, e);
  return e;
}

/**
 * The overview of `view` over [fromMs, toMs) on the reference clock in `width` columns. `clock` moves the log's own
 * times onto the reference clock (null: they are on it already).
 */
export function overviewLane(view: LogView, clock: LogClock | null, fromMs: number, toMs: number, width: number): OverviewLane {
  const n = view.n;
  const t = view.tMs;
  const first = n ? t[0] : 0;
  const ex = extrasOf(view);
  const w = Math.max(1, Math.floor(width));
  const span = toMs > fromMs ? toMs - fromMs : 1;
  const ia = lowerBound(t, n, ownTime(fromMs, clock, first));
  const ib = lowerBound(t, n, ownTime(toMs, clock, first));
  const readings = Math.max(0, ib - ia);
  const toRef = (x: number) => refTime(x, clock, first);
  const gaps = new Float64Array(ex.gaps.length);
  for (let k = 0; k < gaps.length; k++) gaps[k] = toRef(ex.gaps[k]);
  const ps = view.partStarts;
  const parts = new Float64Array(Math.max(0, ps.length - 1));
  for (let k = 1; k < ps.length; k++) parts[k - 1] = toRef(ps[k] < n ? t[ps[k]] : NaN);
  const base = {
    log: view.log, fromMs, toMs, width: w, startMs: n ? toRef(t[0]) : NaN, endMs: n ? toRef(t[n - 1]) : NaN, lo: ex.lo, hi: ex.hi, gaps, parts, readings,
  };
  const fl = ex.flagged;
  if (readings <= POINTS_PER_COLUMN * w) {
    // One reading before and after the span, so a line drawn through them reaches the edges.
    const a = Math.max(0, ia - 1);
    const b = Math.min(n, ib + 1);
    const tt = new Float64Array(b - a);
    const vv = new Float64Array(b - a);
    const ff = new Uint32Array(b - a);
    for (let i = a; i < b; i++) {
      tt[i - a] = toRef(t[i]);
      vv[i - a] = view.values[i];
      ff[i - a] = view.flags[i] ? 1 : 0;
    }
    return { ...base, kind: 'points', min: new Float32Array(0), max: new Float32Array(0), flagged: ff, t: tt, v: vv };
  }
  const p = getPyramid(view.values);
  const min = new Float32Array(w);
  const max = new Float32Array(w);
  const flagged = new Uint32Array(w);
  const mm: MinMax = { min: NaN, max: NaN };
  let i0 = ia;
  let f0 = lowerBound(fl, fl.length, i0);
  for (let c = 0; c < w; c++) {
    const i1 = c === w - 1 ? ib : Math.max(i0, lowerBound(t, n, ownTime(fromMs + ((c + 1) * span) / w, clock, first)));
    if (i1 > i0) {
      rangeMinMax(p, view.values, i0, i1 - 1, mm);
      min[c] = mm.min;
      max[c] = mm.max;
      let f1 = f0;
      while (f1 < fl.length && fl[f1] < i1) f1++;
      flagged[c] = f1 - f0;
      f0 = f1;
    } else {
      min[c] = NaN;
      max[c] = NaN;
    }
    i0 = i1;
  }
  return { ...base, kind: 'envelope', min, max, flagged, t: new Float64Array(0), v: new Float64Array(0) };
}
