/**
 * O3c: how far an FFT analysis is (the owner, 2026-12-07: every wait says what runs, how far it is and about how long
 * is left). The analysis is one synchronous call (in the FFT tool's worker for long records), so it reports its share
 * to a sink that the worker sets for the call and that posts to the page (messages reach the page while the worker
 * computes). Without a sink every report is a cheap no-op, so the page's small analyses and the tests pay nothing.
 *
 * `runAnalysis` (metrics/analyze.ts) divides the call into phases (`analysisPhase(from, to)`, shares of the whole that
 * follow its measured time on long records); inside a phase Welch reports its segments done of the total and one FFT
 * its passes (`countStages`; lib/dsp/fft.ts calls `stageDone` through its stage hook, set here).
 */

import { setFftStageHook } from '../../dsp/fft';

/** What a share counted: Welch segments, FFT stages or samples (a resampling, the time plot). */
export interface AnalysisCount {
  n: number;
  of: number;
  unit: 'segments' | 'stages' | 'samples';
}

export type AnalysisSink = (done: number, count?: AnalysisCount) => void;

let sink: AnalysisSink | null = null;
let lo = 0;
let hi = 1;
let stages: { done: number; of: number; points: number } | null = null;

/** Sets where the shares go (null: nowhere) and starts at phase 0–1; returns the previous sink. */
export function setAnalysisSink(fn: AnalysisSink | null): AnalysisSink | null {
  const prev = sink;
  sink = fn;
  lo = 0;
  hi = 1;
  stages = null;
  return prev;
}

/** Whether a sink listens (a phase may skip counting work when nobody listens). */
export function analysisCounted(): boolean {
  return sink !== null;
}

/** The next part of the call runs from share `from` to `to` of the whole (reported at `from`). */
export function analysisPhase(from: number, to: number): void {
  lo = from;
  hi = to;
  stages = null;
  if (sink) sink(from);
}

/** `f` (0–1) of the current phase is done, with what was counted. */
export function reportAnalysis(f: number, count?: AnalysisCount): void {
  if (!sink) return;
  const c = f < 0 ? 0 : f > 1 ? 1 : f;
  sink(lo + (hi - lo) * c, count);
}

/**
 * The current phase is `of` FFT passes of `points` points (lib/dsp/fft.ts `realFftShape`, `cztShape`; it reports each
 * with `stageDone`); smaller FFTs in the phase are not counted.
 */
export function countStages(of: number, points: number): void {
  stages = sink && of > 0 ? { done: 0, of, points } : null;
}

/** One pass of an FFT of `points` points done (lib/dsp/fft.ts; nothing unless `countStages` is on). */
export function stageDone(points: number): void {
  if (!stages || points < stages.points) return;
  stages.done++;
  reportAnalysis(Math.min(1, stages.done / stages.of), { n: Math.min(stages.done, stages.of), of: stages.of, unit: 'stages' });
}

setFftStageHook(stageDone);

/** Runs a sliced step generator (P1a) to its end at once: the page's short analyses and the tests. */
export function drain<T>(g: Generator<unknown, T>): T {
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
}

/** The sink and the phase it is in (P1a: a sliced job's own, put back for each of its slices). */
export interface AnalysisState {
  sink: AnalysisSink | null;
  lo: number;
  hi: number;
  stages: { done: number; of: number; points: number } | null;
}

/** The current sink and phase. */
export function analysisState(): AnalysisState {
  return { sink, lo, hi, stages: stages ? { ...stages } : null };
}

/** Puts back a state taken by `analysisState` (null: no sink). */
export function restoreAnalysisState(s: AnalysisState | null): void {
  sink = s ? s.sink : null;
  lo = s ? s.lo : 0;
  hi = s ? s.hi : 1;
  stages = s && s.stages ? { ...s.stages } : null;
}
