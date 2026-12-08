// The spectrum stage of an analysis (architecture.md §8): the first pass (Kaiser β 30 for Auto, notes-A2a §4), the
// window Auto picks from it (D8), the analysed spectrum (DFT or Welch) and the CZT zoom.

import { czt } from '../../dsp/fft';
import { CZT_POINTS, KAISER_BETA, clampTo } from '../../dsp/limits';
import { generateWindow } from '../../dsp/windows';
import { computeWelchSpectrumSteps, computeWindowedSpectrum, unitSeries, type RawSpectrum } from '../dsp/spectrum';
import { drain } from '../dsp/progress';
import type { StageCache } from './stageCache';
import type { CztView, ResolvedWindowKind, Setup, WindowParams, WindowReason } from '../types';
import { enterPhase, type AnalysisPhaseName, type PlannedPhase } from './analysisPlan';
import { autoWindow, estimateTone, type ToneEstimate } from './tone';

type Plan = Map<AnalysisPhaseName, PlannedPhase> | null;

/** P1a (E48): what a cached spectrum is found by: the record's slice, fs, the estimator's settings and the window. */
export function spectrumKey(at: string, fs: number, setup: Setup, kind: ResolvedWindowKind, p: WindowParams): string {
  const w = `${kind}|${p.kaiserBeta}|${p.chebyshevDb}|${p.gaussianSigma}|${p.tukeyAlpha}`;
  const est = setup.estimator === 'welch' ? `welch|${setup.welchSegments}|${setup.welchOverlap}|${setup.welchDetrend}` : 'dft';
  return `raw|${at}|${fs}|${est}|${w}`;
}

/** Bytes a raw spectrum holds (power, freqs, window, the overlay's indices). */
function rawBytes(r: RawSpectrum): number {
  return r.power.byteLength + r.freqs.byteLength + (r.window?.byteLength ?? 0) + (r.spanExtremes ? r.spanExtremes.x.byteLength * 2 : 0);
}

/** How many spectra were transformed (not found in a cache): the unit tests count them (E48). */
export const spectrumCounter = { transforms: 0 };

/** The DFT (also under the CZT's zoom) or the Welch average of `record` with a window, sliced by Welch segment. */
function* spectrumOfSteps(record: Float64Array, fs: number, setup: Setup, kind: ResolvedWindowKind, params: WindowParams, ctx: SpectrumContext | null): Generator<void, RawSpectrum> {
  const key = ctx ? spectrumKey(ctx.at, fs, setup, kind, params) : '';
  const hit = ctx?.cache.get<RawSpectrum>(key);
  if (hit) return hit;
  spectrumCounter.transforms++;
  let raw: RawSpectrum;
  if (setup.estimator === 'welch') {
    raw = yield* computeWelchSpectrumSteps(record, fs, kind, params, setup.welchSegments, setup.welchOverlap, setup.welchDetrend);
  } else {
    yield;
    raw = computeWindowedSpectrum(record, fs, kind, params, true);
    yield;
  }
  ctx?.cache.set(key, raw, rawBytes(raw));
  return raw;
}

/** Where spectra are kept (one record's cache) and the slice they belong to (`start|n`). */
export interface SpectrumContext {
  cache: StageCache;
  at: string;
}

export interface SpectrumStage {
  raw: RawSpectrum;
  kind: ResolvedWindowKind;
  params: WindowParams;
  reason: WindowReason;
  est: ToneEstimate;
}

/** `spectrumStageSteps` at once. */
export function spectrumStage(record: Float64Array, fs: number, setup: Setup, plan: Plan): SpectrumStage {
  return drain(spectrumStageSteps(record, fs, setup, plan, null));
}

/**
 * Pass 1, the tone estimate and the analysed spectrum. Auto: pass 1 with Kaiser β 30, then rectangular when the tone
 * is coherent (D7) or the Kaiser β its noise needs (D8), pass 1 kept when that is β 30. A typed window: pass 1 is the
 * analysed spectrum itself. P1a: sliced, and each spectrum taken from `ctx` when the settings that shape it are the
 * same (a band, a convention or the harmonics count change only the tone estimate and what follows).
 */
export function* spectrumStageSteps(record: Float64Array, fs: number, setup: Setup, plan: Plan, ctx: SpectrumContext | null): Generator<void, SpectrumStage> {
  if (setup.window !== 'auto') {
    enterPhase(plan, 'spectrum');
    const kind = setup.window;
    const raw = yield* spectrumOfSteps(record, fs, setup, kind, setup.windowParams, ctx);
    enterPhase(plan, 'tone');
    yield;
    const est = estimateTone(raw, kind, setup.windowParams, setup, fs, record);
    return { raw, kind, params: setup.windowParams, reason: { id: 'fixed' }, est };
  }
  enterPhase(plan, 'probe');
  const p30: WindowParams = { ...setup.windowParams, kaiserBeta: KAISER_BETA.max };
  const pass1 = yield* spectrumOfSteps(record, fs, setup, 'kaiser', p30, ctx);
  enterPhase(plan, 'tone');
  yield;
  const est = estimateTone(pass1, 'kaiser', p30, setup, fs, record);
  const pick = autoWindow(est, setup.windowParams);
  enterPhase(plan, 'spectrum');
  yield;
  const same = pick.kind === 'kaiser' && pick.params.kaiserBeta === KAISER_BETA.max;
  const raw = same ? pass1 : yield* spectrumOfSteps(record, fs, setup, pick.kind, pick.params, ctx);
  return { raw, kind: pick.kind, params: pick.params, reason: pick.reason, est };
}

/**
 * The CZT zoom around the tone (±25 bins) or the typed range, in every Y unit with the DFT's normalisation (E8).
 * A typed range is checked against fs/2: what lies past it is cut (`cut`, check C13), and a range wholly past it
 * shows the 50 bins under fs/2.
 */
export function cztStage(record: Float64Array, fs: number, setup: Setup, s: SpectrumStage, f0Hz: number, plan: Plan): CztView {
  const df = s.raw.df;
  const n = record.length;
  const nyq = fs / 2;
  const t1 = setup.cztF1 !== null && setup.cztF1 >= 0 ? setup.cztF1 : null;
  let f1 = t1 ?? Math.max(0, f0Hz - 25 * df);
  const t2 = setup.cztF2 !== null && setup.cztF2 > f1 ? setup.cztF2 : null;
  let f2 = t2 ?? f0Hz + 25 * df;
  const cut = (t1 !== null && t1 > nyq) || (t2 !== null && t2 > nyq);
  if (f2 > nyq) f2 = nyq;
  if (f1 >= f2) f1 = Math.max(0, f2 - 50 * df);
  enterPhase(plan, 'czt');
  const w = s.raw.window ?? generateWindow(s.kind, n, s.params);
  const windowed = new Float64Array(n);
  for (let i = 0; i < n; i++) windowed[i] = record[i] * w[i];
  const points = clampTo(Math.floor(setup.cztPoints), CZT_POINTS);
  const zoom = czt(windowed, fs, f1, f2, points);
  const denom = n * (s.raw.windowMetrics.s2 || 1);
  const power = new Float64Array(zoom.freqs.length);
  for (let i = 0; i < zoom.freqs.length; i++) {
    const magSq = zoom.re[i] * zoom.re[i] + zoom.im[i] * zoom.im[i];
    power[i] = (2 * magSq) / denom;
  }
  const pfs = setup.fullScale !== null && setup.fullScale > 0 ? (setup.fullScale * setup.fullScale) / 8 : null;
  const r = setup.conventions.refImpedanceOhm > 0 ? setup.conventions.refImpedanceOhm : 50;
  const g = setup.inputGain > 0 ? setup.inputGain * setup.inputGain : 1;
  const enbw = s.raw.windowMetrics.enbwBins > 0 ? s.raw.windowMetrics.enbwBins : 1;
  return { freqs: zoom.freqs, ...unitSeries(power, df, pfs, r, g, 10 * Math.log10(enbw)), f1, f2, points, cut };
}
