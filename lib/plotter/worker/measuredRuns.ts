/**
 * BL765, the worker's part of measuredRun.ts: the run a pair's reference is read in, the run a marker stands on, and the
 * lowest, highest and number of samples over the shown runs of a family; Fit Y's bounds over them (BL769).
 */
import { measuredTrace, runTrace } from '../measuredRun';
import { isFamily, measuredRun, runsMatch, shownRuns } from '../sweepView';
import { traceLength, traceSampleAt, traceTimeAt, traceWindowY, traceYRange } from '../traceData';
import type { ResolvedTrace } from '../types';
import { COPY_CHUNK, copiesOf } from './copies';
import { reportProgress, type Sl } from './sliced';

/** The other trace of a pair (a delay's or an alignment's reference): the same run when both have the same runs, else its own measured one. */
export const measuredBeside = (tr: ResolvedTrace, ref: ResolvedTrace): ResolvedTrace =>
  isFamily(tr.sweep) && runsMatch(tr.sweep, ref.sweep) ? runTrace(ref, measuredRun(tr.sweep, tr.config.sweepView)) : measuredTrace(ref);

/** BL769: Fit Y's bounds over the shown runs, in [lo, hi] when given (the pyramids the runs are drawn with, no pass over the samples). */
export function shownY(tr: ResolvedTrace, lo: number | undefined, hi: number | undefined, positiveOnly: boolean): { min: number; max: number } {
  const one = (t: ResolvedTrace) => (lo === undefined && hi === undefined ? traceYRange(t, positiveOnly) : traceWindowY(t, lo ?? -Infinity, hi ?? Infinity, positiveOnly));
  if (!isFamily(tr.sweep) || !tr.config.sweepView?.hidden?.length) return one(tr);
  const out = { min: Infinity, max: -Infinity };
  for (const k of shownRuns(tr.sweep, tr.config.sweepView)) {
    const b = one(runTrace(tr, k));
    if (b.min < out.min) out.min = b.min;
    if (b.max > out.max) out.max = b.max;
  }
  return out;
}

/** The shown run whose line passes nearest (x, y): the run a marker stands on. The measured one when none reaches x. */
export function runAtPoint(tr: ResolvedTrace, x: number, y: number): ResolvedTrace {
  if (!isFamily(tr.sweep)) return tr;
  let best: ResolvedTrace | null = null;
  let dist = Infinity;
  for (const k of shownRuns(tr.sweep, tr.config.sweepView)) {
    const r = runTrace(tr, k);
    const n = traceLength(r);
    if (n === 0 || x < traceTimeAt(r, 0) || x > traceTimeAt(r, n - 1)) continue;
    const d = Math.abs(traceSampleAt(r, x) - y);
    if (d < dist) {
      dist = d;
      best = r;
    }
  }
  return best ?? measuredTrace(tr);
}

export interface FamilyExtremes {
  /** Runs shown, and their samples in the range. */
  runs: number;
  count: number;
  min: number;
  minX: number;
  max: number;
  maxX: number;
}

/** The lowest and highest sample (the first of equals) and the number of samples of the shown runs in [lo, hi]; null without one. */
export function* familyExtremes(tr: ResolvedTrace, lo: number | undefined, hi: number | undefined): Sl<FamilyExtremes | null> {
  const ks = isFamily(tr.sweep) ? shownRuns(tr.sweep, tr.config.sweepView) : [0];
  const out: FamilyExtremes = { runs: ks.length, count: 0, min: Infinity, minX: 0, max: -Infinity, maxX: 0 };
  let work = 0;
  for (let r = 0; r < ks.length; r++) {
    const { x, y } = yield* copiesOf(runTrace(tr, ks[r]));
    const n = Math.min(x.length, y.length);
    for (let s = 0; s < n; s += COPY_CHUNK) {
      const e = Math.min(n, s + COPY_CHUNK);
      for (let i = s; i < e; i++) {
        const xv = x[i];
        const yv = y[i];
        if (!Number.isFinite(xv) || !Number.isFinite(yv) || (lo !== undefined && xv < lo) || (hi !== undefined && xv > hi)) continue;
        out.count++;
        if (yv < out.min) { out.min = yv; out.minX = xv; }
        if (yv > out.max) { out.max = yv; out.maxX = xv; }
      }
      work += e - s;
      if (work >= COPY_CHUNK) {
        work = 0;
        reportProgress((r + e / n) / ks.length);
        yield;
      }
    }
  }
  return out.count > 0 ? out : null;
}
