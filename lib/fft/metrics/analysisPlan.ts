/**
 * O3c: the phases of one FFT analysis (`runAnalysis`) and the share of the whole each takes, from a cost model
 * measured on 1–40 M samples in Node (notes-O3.md, O3c): the statistics scan about 12 ns a sample, a radix-2 stage
 * about 5 ns per complex point, Welch's windowing 3 ns a sample, the metrics 220 ns per bin, the time plot 2 ns a
 * sample. Inside a phase Welch counts its segments and the FFTs their stages (dsp/progress.ts), so the share rises
 * with the work and the time left (lib/waits/timeLeft.ts) holds once steady.
 */
import { cztShape, realFftShape } from '../../dsp/fft';
import { welchLayout } from '../../dsp/welch';
import { analysisPhase, countStages } from '../dsp/progress';

export type AnalysisPhaseName = 'resample' | 'stats' | 'probe' | 'spectrum' | 'metrics' | 'czt' | 'timeplot';

export interface AnalysisPlanInput {
  /** Samples before resampling, and whether an uneven time axis is resampled first. */
  rows: number;
  resample: boolean;
  /** The record's samples. */
  n: number;
  estimator: 'dft' | 'welch' | 'czt';
  /** Auto's first pass with Kaiser β 30 (D8). */
  probe: boolean;
  welchSegments: number;
  welchOverlap: number;
  cztPoints: number;
}

export interface PlannedPhase {
  from: number;
  to: number;
  /** Radix-2 stages counted in this phase (fft.ts), 0: none, of FFTs of `points` complex points. */
  stages: number;
  points: number;
}

const NS_SAMPLE_STATS = 12;
const NS_SAMPLE_RESAMPLE = 20;
const NS_POINT_STAGE = 5;
const NS_SAMPLE_WINDOW = 3;
const NS_BIN_METRICS = 220;
const NS_SAMPLE_PLOT = 2;

/** A real FFT of `n` samples: its stages, points and cost (complex points per stage × stages). */
function realFft(n: number): { stages: number; points: number; cost: number } {
  const { stages, points } = realFftShape(n);
  return { stages, points, cost: NS_POINT_STAGE * points * stages };
}

/** The CZT's three FFTs of one smooth length ≥ n + points − 1 (lib/dsp/fft.ts `czt`). */
function cztFft(n: number, points: number): { stages: number; points: number; cost: number } {
  const c = cztShape(n, points);
  return { ...c, cost: NS_POINT_STAGE * c.points * c.stages };
}

/** The phases in order with their shares (summing to 1) and the stages each counts. */
export function analysisPlan(p: AnalysisPlanInput): Map<AnalysisPhaseName, PlannedPhase> {
  const parts: [AnalysisPhaseName, number, number, number][] = [];
  if (p.resample) parts.push(['resample', NS_SAMPLE_RESAMPLE * p.rows, 0, 0]);
  parts.push(['stats', NS_SAMPLE_STATS * p.n, 0, 0]);
  const dft = realFft(p.n);
  // Auto's first pass (Kaiser β 30, notes-A2a §4) is the same transform as the spectrum.
  if (p.estimator !== 'welch' && p.probe) parts.push(['probe', dft.cost, dft.stages, dft.points]);
  let bins: number;
  if (p.estimator === 'welch') {
    const w = welchLayout(p.n, p.welchSegments, p.welchOverlap);
    const seg = realFft(w.segLen);
    const cost = w.count * (seg.cost + NS_SAMPLE_WINDOW * w.segLen);
    if (p.probe) parts.push(['probe', cost, 0, 0]);
    parts.push(['spectrum', cost, 0, 0]);
    bins = w.segLen / 2;
  } else {
    parts.push(['spectrum', dft.cost + NS_SAMPLE_WINDOW * p.n, dft.stages, dft.points]);
    bins = p.n / 2;
  }
  parts.push(['metrics', NS_BIN_METRICS * bins, 0, 0]);
  if (p.estimator === 'czt') {
    const c = cztFft(p.n, p.cztPoints);
    parts.push(['czt', c.cost, c.stages, c.points]);
  }
  parts.push(['timeplot', NS_SAMPLE_PLOT * p.n, 0, 0]);
  const total = parts.reduce((s, x) => s + x[1], 0) || 1;
  const out = new Map<AnalysisPhaseName, PlannedPhase>();
  let at = 0;
  for (const [name, cost, stages, points] of parts) {
    const to = Math.min(1, at + cost / total);
    out.set(name, { from: at, to, stages, points });
    at = to;
  }
  return out;
}

/** Enters phase `name` of `plan` (nothing when the plan is null or lacks it): its share range and its stage count. */
export function enterPhase(plan: Map<AnalysisPhaseName, PlannedPhase> | null, name: AnalysisPhaseName): void {
  const ph = plan?.get(name);
  if (!ph) return;
  analysisPhase(ph.from, ph.to);
  if (ph.stages > 0) countStages(ph.stages, ph.points);
}
