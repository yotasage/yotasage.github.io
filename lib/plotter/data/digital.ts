/**
 * Digital lanes (F13, step P2b): the transitions a lane draws for the visible X range, found by bisection instead of
 * a loop over every transition (`engine.ts` digital lanes today).
 *
 * Transition i holds its value over [times[i], times[i + 1]) (the last one to the window's right edge). The engine
 * skips a segment when `t1 < xMin || t0 > xMax`, with `t1 = times[i + 1]` (or `xMax` for the last). Both tests are
 * monotone in i for non-decreasing times, so the drawn segments are one index range `[start, end)`.
 */
import type { IndexWindow } from './timeAxis';

function firstAtLeast(times: Float64Array, t: number, xOffset: number): number {
  let lo = 0;
  let hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (times[mid] + xOffset < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function firstAbove(times: Float64Array, t: number, xOffset: number): number {
  let lo = 0;
  let hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (times[mid] + xOffset <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * The transitions whose segment the engine draws for [xMin, xMax], as `[start, end)`; times shifted by `xOffset`
 * (0 today: digital lanes have no X offset yet). Empty when `xMax < xMin` or there are no transitions. O(log n).
 */
export function visibleTransitions(times: Float64Array, xMin: number, xMax: number, xOffset = 0): IndexWindow {
  const n = times.length;
  if (n === 0 || !(xMin <= xMax)) return { start: 0, end: 0 };
  // Segment i is kept when times[i + 1] ≥ xMin (always for the last one) and times[i] ≤ xMax.
  const j = firstAtLeast(times, xMin, xOffset);
  const start = j === 0 ? 0 : j - 1;
  const end = firstAbove(times, xMax, xOffset);
  return end > start ? { start, end } : { start, end: start };
}
