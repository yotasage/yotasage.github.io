// The tone stage of an analysis (architecture.md §8; notes-A2a §3–§5): the spectrum's facts for lib/dsp/estimate.ts
// (peak, fitToneBin, floor, coherence D7, the 4-parameter sine fit D10, the typed f0 only as the start, E12) and the
// Auto window (D8). The plotter's harmonic table runs the same lib/dsp functions (E44).

import { estimateTone as estimateOn, type SpectrumFacts, type ToneEstimate as DspToneEstimate } from '../../dsp/estimate';
import { KAISER_BETA } from '../../dsp/limits';
import { welchDof } from '../../dsp/noise';
import { kaiserBetaForSidelobe, kaiserEnbw } from '../../dsp/tone';
import { computeWindowFacts, factsPrototype } from '../../dsp/windowFacts';
import type { RawSpectrum } from '../dsp/spectrum';
import type { ResolvedWindowKind, Setup, WindowParams, WindowReason } from '../types';

export interface ToneEstimate extends DspToneEstimate {
  /** The tone's frequency (Hz) the metrics use. */
  f0Hz: number;
}

/** Transform length of a spectrum: the record (DFT) or the Welch segment. */
export function transformLength(raw: RawSpectrum): number {
  return raw.window?.length ?? Math.round((2 * raw.nyquist) / raw.df);
}

/** Degrees of freedom of a bin of `raw` (notes-A2a §2). */
export function spectrumDof(raw: RawSpectrum): number {
  if (!raw.welch || !raw.window || raw.segmentsUsed <= 1) return 2;
  return welchDof(raw.window, raw.segmentsUsed, raw.welch.hop);
}

/** The band's first and last bin of a spectrum. */
export function bandBins(setup: Setup, raw: RawSpectrum): [number, number] {
  const last = raw.power.length - 1;
  const lo = setup.band && setup.band[0] > 0 ? Math.max(0, Math.min(last, Math.floor(setup.band[0] / raw.df))) : 0;
  const hi = setup.band && setup.band[1] > 0 ? Math.max(lo + 1, Math.min(last, Math.ceil(setup.band[1] / raw.df))) : last;
  return [lo, hi];
}

/** What lib/dsp/estimate.ts needs of a spectrum made with window `kind`. */
export function spectrumFacts(raw: RawSpectrum, kind: ResolvedWindowKind, params: WindowParams, setup: Setup): SpectrumFacts {
  const n = transformLength(raw);
  const w = raw.window as Float64Array;
  const wm = raw.windowMetrics;
  const facts = computeWindowFacts(kind, params, n, w, { s1: wm.s1, s2: wm.s2 });
  return {
    power: raw.power,
    window: w,
    s1: wm.s1,
    s2: wm.s2,
    enbwBins: wm.enbwBins,
    firstNullBins: facts.firstNullBins,
    lobeFallback: wm.mainLobeHalfWidth,
    proto: factsPrototype(kind, params, n, w),
    nu: spectrumDof(raw),
    band: bandBins(setup, raw),
    rect: kind === 'rectangular',
  };
}

/**
 * Pass 1 (notes-A2a §3–§5) on `pass1` (Kaiser β 30 for Auto, else the analysed spectrum): the tone, D7's coherence and
 * the 4-parameter fit on `record` (its first 2^20 samples in Welch mode).
 */
export function estimateTone(pass1: RawSpectrum, kind: ResolvedWindowKind, params: WindowParams, setup: Setup, fs: number, record: Float64Array): ToneEstimate {
  const hint = setup.f0Hint && setup.f0Hint > 0 && setup.f0Hint < fs / 2 ? Math.round(setup.f0Hint / pass1.df) : null;
  const est = estimateOn(spectrumFacts(pass1, kind, params, setup), record, hint);
  return { ...est, f0Hz: est.f0Bins * pass1.df };
}

/**
 * The Auto window (D8): rectangular when the tone is coherent, else Kaiser with the β whose highest sidelobe is
 * 10 dB under the noise floor (Kaiser and Schafer's formula, three rounds since ENBW depends on β, clamped 0…30).
 */
export function autoWindow(est: ToneEstimate, base: WindowParams): { kind: ResolvedWindowKind; params: WindowParams; reason: WindowReason } {
  if (est.coherent) {
    const leak = est.signalPower * 10 ** (est.leakageDbc / 10);
    return {
      kind: 'rectangular',
      params: base,
      reason: { id: 'auto-coherent', leakageDbc: est.leakageDbc, marginDb: leak > 0 ? 10 * Math.log10(est.noisePower / leak) : Infinity },
    };
  }
  let beta = KAISER_BETA.max;
  let sl = 0;
  for (let round = 0; round < 3; round++) {
    sl = 10 * Math.log10(est.signalPower / (kaiserEnbw(beta) * est.floor)) + 10;
    beta = kaiserBetaForSidelobe(sl);
  }
  beta = Math.round(beta * 100) / 100;
  return { kind: 'kaiser', params: { ...base, kaiserBeta: beta }, reason: { id: 'auto-kaiser', sidelobeDb: -sl } };
}
