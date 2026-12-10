/**
 * O3c, P1a (E49): the phases of one FFT analysis (`runAnalysisSteps`) and the share of the whole each takes, from a
 * cost model measured per stage (notes-P1a.md): the record's two passes, each FFT by its radix stages, Welch's
 * windowing, the tone estimate with its sine fit (D10), the measurement by the component rules per bin, the window
 * view and the time plot over every row. Every stage the analysis has is counted, and the ones found in the record's
 * cache (P1a, E48) cost nothing, so the first estimate of the time left holds (within a factor of two, the `waits`
 * area). Inside a phase Welch counts its segments and the FFTs their stages (dsp/progress.ts). `analysisCostNs` is
 * the same model as one number: the client chooses the page or the worker by it (E35).
 */
import { cztShape, realFftShape } from '../../dsp/fft';
import { welchLayout } from '../../dsp/welch';
import { analysisPhase, countStages } from '../dsp/progress';

export type AnalysisPhaseName = 'resample' | 'stats' | 'probe' | 'tone' | 'spectrum' | 'metrics' | 'czt' | 'timeplot';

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
  /** The window as set ('auto' or a kind). */
  window?: string;
  twoTone?: boolean;
  interleave?: boolean;
  /** Phases whose work is in the record's cache (P1a): they cost nothing. */
  cached?: ReadonlySet<AnalysisPhaseName>;
}

export interface PlannedPhase {
  from: number;
  to: number;
  /** Radix-2 stages counted in this phase (fft.ts), 0: none, of FFTs of `points` complex points. */
  stages: number;
  points: number;
}

// Nanoseconds, measured per stage in Node on the workstation (notes-P1a.md §3; Edge takes about 1.1–1.6 × as long in
// every stage, so the shares hold).
/** The statistics pass and the clipping pass together, per sample. */
const NS_SAMPLE_STATS = 8;
const NS_SAMPLE_RESAMPLE = 20;
/** A radix stage of the FFT per complex point. */
const NS_POINT_STAGE = 1.0;
/** Welch per segment sample: detrend, windowing, the real FFT's packing and the power sum. */
const NS_SAMPLE_WELCH = 21;
/** One FFT (DFT, CZT) per sample: the window made and its metrics, the windowing and the overlay's extremes. */
const NS_SAMPLE_DFT = 35;
/** The tone estimate: the 4-parameter sine fit per fitted sample (its iterations included) and the peak search per bin. */
const NS_SAMPLE_FIT = 20;
const NS_BIN_TONE = 20;
/** The sine fit's samples: the record, at most 2^20 (lib/dsp/estimate.ts). */
const FIT_MAX = 1 << 20;
/** The measurement (component rules, the floor's medians, spurs, harmonics) and the report, per bin: Welch's floor
 * uses its degrees of freedom and costs more. */
const NS_BIN_METRICS_DFT = 260;
const NS_BIN_METRICS_WELCH = 800;
const NS_BIN_TWO_TONE = 40;
/** The time plot's min-max envelope per row, and the window view per transform point (both in the 'timeplot' phase). */
const NS_SAMPLE_PLOT = 1.8;
const NS_POINT_VIEW = 3;
/** A fixed cost per analysis (allocation, the result, the checks). */
const NS_FIXED = 2e6;
/**
 * Auto's second pass runs unless pass 1's Kaiser β 30 is kept, which is not known before pass 1: it is counted at half
 * its cost, so the first estimate is within a factor of 1.5 either way (notes-P1a.md §3).
 */
const AUTO_SECOND_PASS = 0.5;
/**
 * D46: in Welch mode Auto's probe averages at most this many segments, evenly spaced over the record; with more in the
 * layout the analysed pass (all of them) always runs, β 30 included.
 */
export const AUTO_PROBE_SEGMENTS = 8;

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

type Part = [AnalysisPhaseName, number, number, number];

function parts(p: AnalysisPlanInput): Part[] {
  const out: Part[] = [];
  const add = (name: AnalysisPhaseName, cost: number, stages = 0, points = 0) => {
    out.push([name, p.cached?.has(name) ? 0 : cost, stages, points]);
  };
  if (p.resample) add('resample', NS_SAMPLE_RESAMPLE * p.rows);
  add('stats', NS_SAMPLE_STATS * p.n);
  let bins: number;
  let transform: number;
  let spectrumCost: number;
  let probeCost: number;
  let secondPass = AUTO_SECOND_PASS;
  let fftStages = 0;
  let fftPoints = 0;
  if (p.estimator === 'welch') {
    const w = welchLayout(p.n, p.welchSegments, p.welchOverlap);
    const seg = realFft(w.segLen);
    spectrumCost = w.count * (seg.cost + NS_SAMPLE_WELCH * w.segLen);
    probeCost = spectrumCost;
    if (w.count > AUTO_PROBE_SEGMENTS) {
      probeCost = (spectrumCost * AUTO_PROBE_SEGMENTS) / w.count;
      secondPass = 1;
    }
    bins = w.segLen / 2;
    transform = w.segLen;
  } else {
    const dft = realFft(p.n);
    spectrumCost = dft.cost + NS_SAMPLE_DFT * p.n;
    probeCost = spectrumCost;
    fftStages = dft.stages;
    fftPoints = dft.points;
    bins = p.n / 2;
    transform = p.n;
  }
  const welch = p.estimator === 'welch';
  // Auto: the first pass with Kaiser β 30, then (unless β 30 is kept) the analysed spectrum.
  if (p.probe) add('probe', probeCost, fftStages, fftPoints);
  add('tone', NS_SAMPLE_FIT * Math.min(p.n, FIT_MAX) + NS_BIN_TONE * bins);
  add('spectrum', (p.probe ? secondPass : 1) * spectrumCost, fftStages, fftPoints);
  const perBin = (welch ? NS_BIN_METRICS_WELCH : NS_BIN_METRICS_DFT) + (p.twoTone ? NS_BIN_TWO_TONE : 0) + (p.interleave ? NS_BIN_TWO_TONE : 0);
  add('metrics', perBin * bins + NS_FIXED);
  if (p.estimator === 'czt') {
    const c = cztFft(p.n, p.cztPoints);
    add('czt', c.cost + NS_SAMPLE_DFT * p.n, c.stages, c.points);
  }
  add('timeplot', NS_SAMPLE_PLOT * p.rows + NS_POINT_VIEW * Math.min(transform, FIT_MAX));
  return out;
}

/** The model's time for the whole analysis (ns): the client runs analyses under its page budget on the page (E35). */
export function analysisCostNs(p: AnalysisPlanInput): number {
  return parts(p).reduce((s, x) => s + x[1], 0);
}

/** The phases in order with their shares (summing to 1) and the stages each counts. */
export function analysisPlan(p: AnalysisPlanInput): Map<AnalysisPhaseName, PlannedPhase> {
  const list = parts(p);
  const total = list.reduce((s, x) => s + x[1], 0) || 1;
  const out = new Map<AnalysisPhaseName, PlannedPhase>();
  let at = 0;
  for (const [name, cost, stages, points] of list) {
    const to = Math.min(1, at + cost / total);
    out.set(name, { from: at, to, stages, points });
    at = to;
  }
  return out;
}

/** Called at every phase entered (the harness's per-stage timing; null in the tool). */
export const phaseProbe: { on: ((name: AnalysisPhaseName) => void) | null } = { on: null };

/** Enters phase `name` of `plan` (nothing when the plan is null or lacks it): its share range and its stage count. */
export function enterPhase(plan: Map<AnalysisPhaseName, PlannedPhase> | null, name: AnalysisPhaseName): void {
  phaseProbe.on?.(name);
  const ph = plan?.get(name);
  if (!ph) return;
  analysisPhase(ph.from, ph.to);
  if (ph.stages > 0) countStages(ph.stages, ph.points);
}
