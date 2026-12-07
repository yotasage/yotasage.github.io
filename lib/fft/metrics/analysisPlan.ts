/**
 * O3c: the phases of one FFT analysis (`runAnalysis`) and the share of the whole each takes, from a cost model
 * measured on 1–40 M samples in Node (notes-O3.md, O3c): the statistics scan about 12 ns a sample, a radix-2 stage
 * about 5 ns per complex point, Welch's windowing 3 ns a sample, the metrics 220 ns per bin, the time plot 2 ns a
 * sample. Inside a phase Welch counts its segments and the FFTs their stages (dsp/progress.ts), so the share rises
 * with the work and the time left (lib/waits/timeLeft.ts) holds once steady.
 */
import { analysisPhase, countStages, realFftShape } from '../dsp/progress';
import { welchLayout } from '../dsp/spectrum';

export type AnalysisPhaseName = 'resample' | 'stats' | 'probe' | 'spectrum' | 'metrics' | 'czt' | 'timeplot';

export interface AnalysisPlanInput {
  /** Samples before resampling, and whether an uneven time axis is resampled first. */
  rows: number;
  resample: boolean;
  /** The record's samples. */
  n: number;
  estimator: 'dft' | 'welch' | 'czt';
  /** The DFT's Hann probe for the Auto window. */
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

const pow2AtLeast = (x: number): number => {
  let m = 1;
  while (m < x) m <<= 1;
  return m;
};

/** A real FFT of `n` samples: its stages, points and cost (complex points per stage × stages). */
function realFft(n: number): { stages: number; points: number; cost: number } {
  const { stages, points } = realFftShape(n);
  return { stages, points, cost: NS_POINT_STAGE * points * stages };
}

/** The CZT's three FFTs of the next power of two ≥ n + points − 1 (fft.ts `zoomFftCzt`). */
function cztFft(n: number, points: number): { stages: number; points: number; cost: number } {
  const m = Math.max(2, Math.min(8192, Math.floor(points)));
  const l = pow2AtLeast(n + m - 1);
  const stages = 3 * Math.log2(l);
  return { stages, points: l, cost: NS_POINT_STAGE * l * stages };
}

/** The phases in order with their shares (summing to 1) and the stages each counts. */
export function analysisPlan(p: AnalysisPlanInput): Map<AnalysisPhaseName, PlannedPhase> {
  const parts: [AnalysisPhaseName, number, number, number][] = [];
  if (p.resample) parts.push(['resample', NS_SAMPLE_RESAMPLE * p.rows, 0, 0]);
  parts.push(['stats', NS_SAMPLE_STATS * p.n, 0, 0]);
  const dft = realFft(p.n);
  if (p.estimator === 'dft' && p.probe) parts.push(['probe', dft.cost, dft.stages, dft.points]);
  let bins: number;
  if (p.estimator === 'welch') {
    const w = welchLayout(p.n, p.welchSegments, p.welchOverlap);
    const seg = realFft(w.segLen);
    parts.push(['spectrum', w.count * (seg.cost + NS_SAMPLE_WINDOW * w.segLen), 0, 0]);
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
