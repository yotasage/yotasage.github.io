/**
 * O3c: how far an FFT analysis is (the owner, 2026-12-07: every wait says what runs, how far it is and about how long
 * is left). The analysis is one synchronous call (in the FFT tool's worker for long records), so it reports its share
 * to a sink that the worker sets for the call and that posts to the page (messages reach the page while the worker
 * computes). Without a sink every report is a cheap no-op, so the page's small analyses and the tests pay nothing.
 *
 * `runAnalysis` (metrics/analyze.ts) divides the call into phases (`analysisPhase(from, to)`, shares of the whole that
 * follow its measured time on long records); inside a phase Welch reports its segments done of the total and one FFT
 * its radix-2 stages (`countStages`, `stageDone` from fft.ts).
 */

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
 * The current phase is `of` radix-2 FFT stages of `points` complex points (fft.ts reports each with `stageDone`);
 * smaller FFTs in the phase (the window's 4096-point figures) are not counted.
 */
export function countStages(of: number, points: number): void {
  stages = sink && of > 0 ? { done: 0, of, points } : null;
}

/** One radix-2 stage of an FFT of `points` complex points done (fft.ts; nothing unless `countStages` is on). */
export function stageDone(points: number): void {
  if (!stages || points < stages.points) return;
  stages.done++;
  reportAnalysis(Math.min(1, stages.done / stages.of), { n: Math.min(stages.done, stages.of), of: stages.of, unit: 'stages' });
}

/**
 * The radix-2 FFT `fftReal` runs for `n` real samples (fft.ts): a power of two from 4 on packs them into n/2 complex
 * points (log2(n/2) stages), 2 is one stage of 2, any other length Bluestein's three FFTs of the next power of two
 * ≥ 2n − 1.
 */
export function realFftShape(n: number): { stages: number; points: number } {
  if (n < 2) return { stages: 0, points: 0 };
  if ((n & (n - 1)) === 0) return n >= 4 ? { stages: Math.log2(n / 2), points: n / 2 } : { stages: 1, points: 2 };
  let m = 1;
  while (m < 2 * n - 1) m <<= 1;
  return { stages: 3 * Math.log2(m), points: m };
}

/** The radix-2 stages of `realFftShape(n)`. */
export function realFftStages(n: number): number {
  return realFftShape(n).stages;
}
