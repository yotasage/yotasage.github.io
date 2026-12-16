/**
 * The overview's data (step L6b, D12, architecture.md §3 "overview"): a log's readings over a time span as one min/max
 * pair per pixel column, read from the min/max pyramid of the plotter (`lib/plotter/data/pyramid.ts`, built once per
 * values array and kept while it lives), or as the readings themselves when the span holds few enough of them to draw
 * one by one. Times are on the reference clock (D19): a paired log's own times are moved by its clock before they are
 * compared, so P and N line up on one axis. Also the log's time gaps, part boundaries and flagged readings per column.
 * E7a: the lane itself is made by overviewLane.ts (the worker's, with the pyramid); this file holds the lane's type and
 * the clock maths the page uses, so the page's first load carries no pyramid.
 */

import type { LogClock } from './types';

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
