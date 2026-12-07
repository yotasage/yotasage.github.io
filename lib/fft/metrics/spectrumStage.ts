// The spectrum stage of an analysis (architecture.md §8): the first pass (Kaiser β 30 for Auto, notes-A2a §4), the
// window Auto picks from it (D8), the analysed spectrum (DFT or Welch) and the CZT zoom.

import { czt } from '../../dsp/fft';
import { CZT_POINTS, KAISER_BETA, clampTo } from '../../dsp/limits';
import { generateWindow } from '../../dsp/windows';
import { computeWelchSpectrum, computeWindowedSpectrum, type RawSpectrum } from '../dsp/spectrum';
import type { ResolvedWindowKind, Setup, WindowParams, WindowReason } from '../types';
import { enterPhase, type AnalysisPhaseName, type PlannedPhase } from './analysisPlan';
import { autoWindow, estimateTone, type ToneEstimate } from './tone';

type Plan = Map<AnalysisPhaseName, PlannedPhase> | null;

/** The DFT (also under the CZT's zoom) or the Welch average of `record` with a window. */
function spectrumOf(record: Float64Array, fs: number, setup: Setup, kind: ResolvedWindowKind, params: WindowParams): RawSpectrum {
  if (setup.estimator === 'welch') {
    return computeWelchSpectrum(record, fs, kind, params, setup.welchSegments, setup.welchOverlap, setup.welchDetrend);
  }
  return computeWindowedSpectrum(record, fs, kind, params, true);
}

export interface SpectrumStage {
  raw: RawSpectrum;
  kind: ResolvedWindowKind;
  params: WindowParams;
  reason: WindowReason;
  est: ToneEstimate;
}

/**
 * Pass 1, the tone estimate and the analysed spectrum. Auto: pass 1 with Kaiser β 30, then rectangular when the tone
 * is coherent (D7) or the Kaiser β its noise needs (D8), pass 1 kept when that is β 30. A typed window: pass 1 is the
 * analysed spectrum itself.
 */
export function spectrumStage(record: Float64Array, fs: number, setup: Setup, plan: Plan): SpectrumStage {
  if (setup.window !== 'auto') {
    enterPhase(plan, 'spectrum');
    const kind = setup.window;
    const raw = spectrumOf(record, fs, setup, kind, setup.windowParams);
    const est = estimateTone(raw, kind, setup.windowParams, setup, fs, record);
    return { raw, kind, params: setup.windowParams, reason: { id: 'fixed' }, est };
  }
  enterPhase(plan, 'probe');
  const p30: WindowParams = { ...setup.windowParams, kaiserBeta: KAISER_BETA.max };
  const pass1 = spectrumOf(record, fs, setup, 'kaiser', p30);
  const est = estimateTone(pass1, 'kaiser', p30, setup, fs, record);
  const pick = autoWindow(est, setup.windowParams);
  enterPhase(plan, 'spectrum');
  const same = pick.kind === 'kaiser' && pick.params.kaiserBeta === KAISER_BETA.max;
  const raw = same ? pass1 : spectrumOf(record, fs, setup, pick.kind, pick.params);
  return { raw, kind: pick.kind, params: pick.params, reason: pick.reason, est };
}

/** The CZT zoom around the tone (±25 bins) or the typed range, in dBFS (or dBV without a full scale). */
export function cztStage(record: Float64Array, fs: number, setup: Setup, s: SpectrumStage, f0Hz: number, plan: Plan): { freqs: Float64Array; db: Float64Array } {
  const df = s.raw.df;
  const n = record.length;
  const f1 = setup.cztF1 !== null && setup.cztF1 >= 0 ? setup.cztF1 : Math.max(0, f0Hz - 25 * df);
  const f2 = setup.cztF2 !== null && setup.cztF2 > f1 ? Math.min(fs / 2, setup.cztF2) : Math.min(fs / 2, f0Hz + 25 * df);
  enterPhase(plan, 'czt');
  const w = s.raw.window ?? generateWindow(s.kind, n, s.params);
  const windowed = new Float64Array(n);
  for (let i = 0; i < n; i++) windowed[i] = record[i] * w[i];
  const zoom = czt(windowed, fs, f1, f2, clampTo(setup.cztPoints, CZT_POINTS));
  const denom = n * (s.raw.windowMetrics.s2 || 1);
  const pfs = setup.fullScale !== null && setup.fullScale > 0 ? (setup.fullScale * setup.fullScale) / 8 : null;
  const db = new Float64Array(zoom.freqs.length);
  for (let i = 0; i < zoom.freqs.length; i++) {
    const magSq = zoom.re[i] * zoom.re[i] + zoom.im[i] * zoom.im[i];
    const pk = Math.max(1e-300, (2 * magSq) / denom);
    db[i] = pfs !== null ? 10 * Math.log10(pk / pfs) : 10 * Math.log10(pk);
  }
  return { freqs: zoom.freqs, db };
}
