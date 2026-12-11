// The tone of a windowed spectrum (docs/fft/notes-A2a.md §3–§5), shared by the FFT tool and the plotter's harmonic
// table (D4, E44): the peak, fitToneBin on the exact response, the floor and the tone's power, coherence by leakage
// (D7), the IEEE 1057 4-parameter sine fit (D10; the typed f0 only picks the starting bin, E12), and the measurement
// of lib/dsp/metrics.ts with the window's responses. Framework-free, plain arrays.

import { quietFft } from './fft';
import { FFT_N } from './limits';
import { measureTone, windowResponse, type ToneMetrics } from './metrics';
import { medianFactor, medianInPlace, spurThreshold } from './noise';
import { sineFit4, type SineFit } from './tone';
import { dtftMag, fitToneBin } from './windowFacts';

/** Bins kept clear of DC and the tone when the first pass's floor is taken (Kaiser 30's first null is 9.6 bins). */
const PASS1_CLEAR = 12;

/** A one-sided spectrum P[k] = 2|X[k]|²/(N·S2) with what the tone rules need of its window. */
export interface SpectrumFacts {
  power: Float64Array;
  /** The window (length N, the transform's length). */
  window: Float64Array;
  s1: number;
  s2: number;
  enbwBins: number;
  /** Distance to the first null (bins; NaN when not found) and the half width used instead then. */
  firstNullBins: number;
  lobeFallback: number;
  /** A window of the same kind of at most 4096 points (windowFacts.ts factsPrototype) for fitToneBin. */
  proto: Float64Array;
  /** Degrees of freedom of a bin. */
  nu: number;
  band: [number, number];
  rect: boolean;
}

export interface ToneEstimate {
  /** Peak bin and fitToneBin's centre. */
  peakBin: number;
  binFit: number;
  /** Floor per bin, the tone's power, the noise (floor·N/2), ν and ENBW of this spectrum. */
  floor: number;
  signalPower: number;
  noisePower: number;
  nu: number;
  enbw: number;
  /** D7: leakage 20 dB under the noise or δ within 3σ, and 1 − sinc²δ ≤ 1 % (U7d), and the peak above the noise (U7e). */
  coherent: boolean;
  coherentBy: 'leakage' | 'offset' | null;
  delta: number;
  sigmaDelta: number;
  /** Total leakage of the rectangular window at this offset, 10·log10(1 − sinc²δ) (dBc). */
  leakageDbc: number;
  /** The tone's centre in this spectrum's bins: the integer bin when coherent, else the sine fit's (or fitToneBin's). */
  f0Bins: number;
  fit: SineFit | null;
  /** Samples the fit read. */
  fitSamples: number;
  estimator: 'sine-fit-4' | 'fit-tone-bin' | 'integer-bin';
  hintStart: boolean;
}

/** Median of the band bins clear of DC and the tone ÷ c(ν) (notes-A2a §2). */
function passFloor(p: Float64Array, band: [number, number], k0: number, clear: number, nu: number): number {
  const vals = new Float64Array(band[1] - band[0] + 1);
  let u = 0;
  for (let k = band[0]; k <= band[1]; k++) if (k > clear && Math.abs(k - k0) > clear) vals[u++] = p[k];
  if (u < 8) {
    u = 0;
    for (let k = band[0]; k <= band[1]; k++) vals[u++] = p[k];
  }
  return medianInPlace(vals, u) / medianFactor(nu);
}

/** P_s of a component from its peak bin k0 and the exact response at its offset: P[k0] = P_s·|W(k0 − f)|²/(N·S2). */
function peakPower(s: SpectrumFacts, k0: number, binFit: number): number {
  const rel = dtftMag(s.proto, k0 - binFit) / Math.max(1e-300, dtftMag(s.proto, 0));
  return (s.power[k0] * s.enbwBins) / Math.max(1e-300, rel * rel);
}

/** D7 for a component with peak bin k0, centre binFit and power signalPower over `floor` (estimateTone's rule). */
function onBin(s: SpectrumFacts, k0: number, binFit: number, signalPower: number, floor: number) {
  const n1 = s.window.length;
  const band = s.band;
  // D7: coherent iff the rectangular window's leakage is 20 dB under the noise or the offset within 3σ, and (U7d) the
  // tone's own one-bin loss 1 − sinc²δ is at most 1 % (|δ| ≤ 0.0551 bin): a tone under the total noise otherwise
  // passed the leakage bound at any δ and was read at the integer bin, from one rectangular bin (BL320, BL321).
  // BL325 (U7e): and only a tone that stands clearly above the noise, its peak bin over the floor by D11's spur factor
  // (one false alarm in 1000 records over the band's bins), so the largest bin of a record with no tone is never called
  // coherent. σ_δ is the averaged spectrum's: a Welch average of ν/2 periodograms knows the offset √(ν/2) times better
  // than one segment (ν = 2 for one DFT: unchanged).
  const pn = (floor * n1) / 2;
  const kr = Math.round(binFit);
  const delta = binFit - kr;
  const snr = signalPower / pn;
  const sigmaDelta = Math.sqrt((3 * s.enbwBins) / (Math.PI * Math.PI * Math.max(1e-300, snr) * n1 * Math.max(1, s.nu / 2)));
  const stands = s.power[k0] > spurThreshold(s.nu, band[1] - band[0] + 1, s.enbwBins) * floor;
  const x = Math.PI * delta;
  const sinc = x === 0 ? 1 : Math.sin(x) / x;
  const leak = Math.max(0, 1 - sinc * sinc);
  const byLeak = signalPower * leak <= 0.01 * pn;
  const byOffset = Math.abs(delta) <= Math.max(3 * sigmaDelta, 1e-9);
  const coherent = (byLeak || byOffset) && leak <= 0.01 && kr >= 1 && stands;
  return { pn, kr, delta, sigmaDelta, leak, byLeak, coherent };
}

/**
 * The tone of `s` (notes-A2a §3–§5): the peak (within ±2 bins of `hintBin` when given, else the largest past the DC
 * lobe), fitToneBin, P_s from the peak bin and the exact response, the floor, D7's coherence and the 4-parameter fit on
 * `record` (its first 2^20 samples; none without a record). The record spans the spectrum's N samples, or more (Welch).
 */
export function estimateTone(s: SpectrumFacts, record: Float64Array | null, hintBin: number | null): ToneEstimate {
  const p = s.power;
  const n1 = s.window.length;
  const last = p.length - 1;
  const band = s.band;
  const lobe = Math.max(1, Math.ceil(Number.isFinite(s.firstNullBins) ? s.firstNullBins : s.lobeFallback));
  const clear = Math.max(PASS1_CLEAR, lobe + 2);
  let k0: number;
  if (hintBin !== null) {
    const hb = Math.max(1, Math.min(last - 1, hintBin));
    k0 = hb;
    for (let j = Math.max(1, hb - 2); j <= Math.min(last - 1, hb + 2); j++) if (p[j] > p[k0]) k0 = j;
  } else {
    const from = Math.max(1, band[0], lobe);
    k0 = from;
    for (let j = from; j <= band[1]; j++) if (p[j] > p[k0]) k0 = j;
  }
  const binFit = fitToneBin(p, k0, s.proto, s.firstNullBins) ?? k0;
  const signalPower = peakPower(s, k0, binFit);
  const floor = Math.max(signalPower * 1e-30, passFloor(p, band, k0, clear, s.nu), 1e-300);
  const { pn, kr, delta, sigmaDelta, leak, byLeak, coherent } = onBin(s, k0, binFit, signalPower, floor);
  const fitRec = record ? (record.length > FFT_N.max ? record.subarray(0, FFT_N.max) : record) : null;
  const fit = fitRec ? sineFit4(fitRec, (binFit * fitRec.length) / n1) : null;
  let f0Bins: number;
  let estimator: ToneEstimate['estimator'];
  if (coherent) {
    f0Bins = kr;
    estimator = 'integer-bin';
  } else if (fit && fit.converged && fitRec) {
    f0Bins = (fit.cycles * n1) / fitRec.length;
    estimator = 'sine-fit-4';
  } else {
    f0Bins = binFit;
    estimator = 'fit-tone-bin';
  }
  return {
    peakBin: k0,
    binFit,
    floor,
    signalPower,
    noisePower: pn,
    nu: s.nu,
    enbw: s.enbwBins,
    coherent,
    coherentBy: coherent ? (byLeak ? 'leakage' : 'offset') : null,
    delta,
    sigmaDelta,
    leakageDbc: 10 * Math.log10(Math.max(1e-300, leak)),
    f0Bins,
    fit,
    fitSamples: fitRec ? fitRec.length : 0,
    estimator,
    hintStart: hintBin !== null,
  };
}

export interface MeasureOptions {
  harmonics: number;
  fill: boolean;
  dcBins?: number | null;
  toneBins?: number | null;
  twoTone?: boolean;
  /** The fit read exactly the spectrum's samples (one DFT): the leakage model takes its amplitude and phase. */
  oneDft: boolean;
  /** The floor for the region rule; the estimate's own when not given (a first pass's for Auto). */
  regionFloor?: number;
}

/**
 * The second tone's centre for the measurement's refineBin (D45, U7h): fitToneBin from its peak bin, and D7 on its own
 * (its power from the peak bin, the first tone's floor), so a coherent f1 with a non-coherent f2 reads f2 where it is.
 */
export function secondToneCentre(s: SpectrumFacts, floor: number, peakBin: number): { centre: number; coherent: boolean } {
  const binFit = fitToneBin(s.power, peakBin, s.proto, s.firstNullBins) ?? peakBin;
  const d = onBin(s, peakBin, binFit, peakPower(s, peakBin, binFit), floor);
  return { centre: d.coherent ? d.kr : binFit, coherent: d.coherent };
}

/** The measurement of lib/dsp/metrics.ts for the tone of `est` on `s`, with the window's responses (one FFT each). */
export function measureSpectrumTone(s: SpectrumFacts, est: ToneEstimate, o: MeasureOptions): ToneMetrics {
  const kc = Math.round(est.f0Bins);
  const frac = est.coherent ? 0 : est.f0Bins - kc;
  const [toneResp, dcResp] = quietFft(() => {
    const t = windowResponse(s.window, frac, s.s1, s.s2, s.rect);
    return [t, frac === 0 ? t : windowResponse(s.window, 0, s.s1, s.s2, s.rect)];
  });
  return measureTone(
    {
      power: s.power,
      window: s.window,
      s1: s.s1,
      s2: s.s2,
      enbwBins: s.enbwBins,
      firstNullBins: Number.isFinite(s.firstNullBins) ? s.firstNullBins : s.lobeFallback,
      nu: s.nu,
      band: s.band,
      f0Bins: est.f0Bins,
      coherent: est.coherent,
      rect: s.rect,
      harmonics: Math.max(2, Math.min(50, Math.floor(o.harmonics))),
      regionFloor: o.regionFloor ?? est.floor,
      fill: o.fill,
      dcBins: o.dcBins ?? null,
      toneBins: o.toneBins ?? null,
      twoTone: o.twoTone ?? false,
      refineBin: o.twoTone ? (k: number) => secondToneCentre(s, est.floor, k) : null,
      fit: o.oneDft && est.fit ? { a: est.fit.a, b: est.fit.b } : null,
    },
    toneResp,
    dcResp,
  );
}
