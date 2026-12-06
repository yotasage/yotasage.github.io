/**
 * How a time axis is spaced (O1a item 2): a uniform axis by its step, a sampled one by its average step and the
 * smallest and largest step between neighbours. The scan of a sampled axis runs in steps of `TIMING_CHUNK` times (a
 * generator for the data core's job queue, so 10M times never make a task over a few ms) and is kept per array, so
 * every trace on the same axis and every later ask reuses it. Framework-free; the data core's `timing` analysis.
 */

import type { AxisTiming } from './fitY';
import type { TimeAxis } from './data/timeAxis';

/** Times per step of the scan, as COPY_CHUNK (10M times on the workstation: 77 steps, 44 ms in all, the longest 1.8 ms). */
export const TIMING_CHUNK = 1 << 17;

const CACHE = new WeakMap<Float64Array, AxisTiming>();

/** The timing of `axis`, resumable: one `yield` per `TIMING_CHUNK` times of a sampled axis. */
export function* axisTimingSl(axis: TimeAxis, chunk = TIMING_CHUNK): Generator<void, AxisTiming, void> {
  if (axis.kind === 'uniform') {
    const step = axis.n > 1 ? axis.dt : Number.NaN;
    return { n: axis.n, uniform: true, step, minStep: step, maxStep: step };
  }
  const v = axis.values;
  const hit = CACHE.get(v);
  if (hit) return hit;
  const n = v.length;
  let minStep = Infinity;
  let maxStep = -Infinity;
  let first = Number.NaN;
  let last = Number.NaN;
  let firstAt = -1;
  let lastAt = -1;
  let prev = Number.NaN;
  for (let s = 0; s < n; s += chunk) {
    const e = Math.min(n, s + chunk);
    for (let i = s; i < e; i++) {
      const t = v[i];
      if (t - t !== 0) continue; // NaN or ±Infinity: not a time
      if (firstAt < 0) {
        first = t;
        firstAt = i;
      } else {
        const d = t - prev;
        if (d < minStep) minStep = d;
        if (d > maxStep) maxStep = d;
      }
      prev = t;
      last = t;
      lastAt = i;
    }
    if (e < n) yield;
  }
  const steps = lastAt > firstAt ? lastAt - firstAt : 0;
  const out: AxisTiming =
    steps > 0
      ? { n, uniform: false, step: (last - first) / steps, minStep, maxStep }
      : { n, uniform: false, step: Number.NaN, minStep: Number.NaN, maxStep: Number.NaN };
  CACHE.set(v, out);
  return out;
}

/** The timing in one go (tests, small axes). */
export function axisTiming(axis: TimeAxis): AxisTiming {
  const g = axisTimingSl(axis);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}
