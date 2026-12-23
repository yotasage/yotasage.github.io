// Spectrum normalization (decision D5), Welch/Bartlett periodogram averaging,
// and unit conversions (dBFS, dBV, dBm, ASD, NSD).

import type { ResolvedWindowKind, SpectrumView, WindowMetrics, WindowParams } from '../types';
import { fftReal, realFft, realFftPlan, type RealFftPlan } from '../../dsp/fft';
import { welchLayout } from '../../dsp/welch';
import { generateWindow } from '../../dsp/windows';
import { analysisCounted, drain, reportAnalysis } from './progress';
import { computeWindowMetrics } from './windowMetrics';

export const EPS_POWER = 1e-300;

export interface RawSpectrum {
  freqs: Float64Array;
  power: Float64Array; // P[k] in unit^2 (rms), one-sided
  df: number;
  nyquist: number;
  timeDomainMeanSq: number;
  parsevalRelError: number;
  windowMetrics: WindowMetrics;
  segmentsUsed: number;
  /** The window the transform used (length N, or the Welch segment length): kept so nothing makes it twice. */
  window?: Float64Array;
  /** Welch only: segment length and hop; segments start at 0, hop, 2 hop, ... while they fit in the record. */
  welch?: { segLen: number; hop: number };
  /** DFT records over SPAN_MAX_POINTS: per bucket the sample indices of the min and max of x and of x·w. */
  spanExtremes?: SpanExtremes;
}

/** Points of the decimated time overlays of the window (as AnalysisResult.timePlot). */
export const SPAN_MAX_POINTS = 1800;

/**
 * Min-max decimation found in the windowing loop, so the time overlay needs no second pass over the record: the
 * record is cut into `buckets` equal runs ([floor(b n / B), floor((b + 1) n / B))), and for each run x and xw hold
 * the two sample indices of its minimum and maximum, in time order.
 */
export interface SpanExtremes {
  buckets: number;
  x: Int32Array;
  xw: Int32Array;
}

/** Windows with their metrics made last (P1a, D4): a setting that keeps the window does not make it again. */
const windowCache = new Map<string, { w: Float64Array; windowMetrics: WindowMetrics }>();
/** Bytes of windows kept (two 2^20-point windows). */
const WINDOW_CACHE_BYTES = 16 << 20;

function windowWithMetrics(kind: ResolvedWindowKind, n: number, p: WindowParams): { w: Float64Array; windowMetrics: WindowMetrics } {
  const key = `${kind}|${n}|${p.kaiserBeta}|${p.chebyshevDb}|${p.gaussianSigma}|${p.tukeyAlpha}`;
  const hit = windowCache.get(key);
  if (hit) {
    windowCache.delete(key);
    windowCache.set(key, hit);
    return hit;
  }
  const w = generateWindow(kind, n, p);
  const made = { w, windowMetrics: computeWindowMetrics(kind, n, p, w) };
  windowCache.set(key, made);
  let bytes = 0;
  for (const e of windowCache.values()) bytes += e.w.byteLength;
  for (const [k, e] of windowCache) {
    if (bytes <= WINDOW_CACHE_BYTES || windowCache.size <= 1) break;
    windowCache.delete(k);
    bytes -= e.w.byteLength;
  }
  return made;
}

/**
 * Computes the one-sided per-bin power spectrum P[k]:
 *   P[k] = 2 |X[k]|^2 / (N * S2)   for 0 < k < N/2
 *   P[0] = |X[0]|^2 / (N * S2)
 *   P[N/2] = |X[N/2]|^2 / (N * S2) (when N is even)
 * where S2 = sum(w[n]^2).
 */
export function computeWindowedSpectrum(
  samples: Float64Array,
  fs: number,
  windowKind: ResolvedWindowKind,
  windowParams: WindowParams,
  /** Also find the time overlay's min-max indices (spanExtremes) in the windowing loop. */
  trackExtremes = false,
): RawSpectrum {
  const n = samples.length;
  const { w, windowMetrics } = windowWithMetrics(windowKind, n, windowParams);

  const windowed = new Float64Array(n);
  let weightedSumSq = 0;
  let spanExtremes: SpanExtremes | undefined;
  if (trackExtremes && n > SPAN_MAX_POINTS) {
    const buckets = SPAN_MAX_POINTS >> 1;
    const xIdx = new Int32Array(2 * buckets);
    const pIdx = new Int32Array(2 * buckets);
    for (let b = 0; b < buckets; b++) {
      const lo = Math.floor((b * n) / buckets);
      const hi = Math.floor(((b + 1) * n) / buckets);
      let xMinI = lo;
      let xMaxI = lo;
      let pMinI = lo;
      let pMaxI = lo;
      let xMin = samples[lo];
      let xMax = xMin;
      let pMin = xMin * w[lo];
      let pMax = pMin;
      for (let i = lo; i < hi; i++) {
        const x = samples[i];
        const v = x * w[i];
        windowed[i] = v;
        weightedSumSq += v * v;
        if (x < xMin) {
          xMin = x;
          xMinI = i;
        } else if (x > xMax) {
          xMax = x;
          xMaxI = i;
        }
        if (v < pMin) {
          pMin = v;
          pMinI = i;
        } else if (v > pMax) {
          pMax = v;
          pMaxI = i;
        }
      }
      xIdx[2 * b] = Math.min(xMinI, xMaxI);
      xIdx[2 * b + 1] = Math.max(xMinI, xMaxI);
      pIdx[2 * b] = Math.min(pMinI, pMaxI);
      pIdx[2 * b + 1] = Math.max(pMinI, pMaxI);
    }
    spanExtremes = { buckets, x: xIdx, xw: pIdx };
  } else {
    for (let i = 0; i < n; i++) {
      const v = samples[i] * w[i];
      windowed[i] = v;
      weightedSumSq += v * v;
    }
  }

  const { re, im } = fftReal(windowed);
  const bins = re.length;
  const freqs = new Float64Array(bins);
  const power = new Float64Array(bins);
  const df = fs / n;
  const denom = n * (windowMetrics.s2 || 1);
  const isEven = n % 2 === 0;

  let powerSum = 0;
  for (let k = 0; k < bins; k++) {
    freqs[k] = k * df;
    const magSq = re[k] * re[k] + im[k] * im[k];
    const factor = k === 0 || (isEven && k === bins - 1) ? 1 : 2;
    const pk = (factor * magSq) / denom;
    power[k] = pk;
    powerSum += pk;
  }

  // Exact Parseval check: sum(P[k]) == sum((x[n]*w[n])^2) / S2
  const expectedSum = windowMetrics.s2 > 0 ? weightedSumSq / windowMetrics.s2 : 0;
  const parsevalRelError =
    expectedSum > 1e-30 ? Math.abs(powerSum - expectedSum) / expectedSum : 0;

  return {
    freqs,
    power,
    df,
    nyquist: fs / 2,
    timeDomainMeanSq: expectedSum,
    parsevalRelError,
    windowMetrics,
    segmentsUsed: 1,
    window: w,
    spanExtremes,
  };
}

/**
 * Welch / Bartlett averaged periodogram estimator.
 * Splits record into overlapping segments, optionally detrends each segment,
 * computes per-bin P[k] with identical D5 normalization, and averages power linearly.
 */
export function computeWelchSpectrum(
  samples: Float64Array,
  fs: number,
  windowKind: ResolvedWindowKind,
  windowParams: WindowParams,
  numSegments: number,
  overlapFraction: number,
  detrend: 'none' | 'mean' | 'linear',
): RawSpectrum {
  return drain(computeWelchSpectrumSteps(samples, fs, windowKind, windowParams, numSegments, overlapFraction, detrend));
}

/**
 * One Welch segment from `start`: detrended, windowed into `segBuf`, transformed and added to `avgPower`; returns the
 * windowed segment's energy. P2 (B-OPEN-WAV): a plain function, which V8 optimises fully (the same loops in the
 * generator ran slower); the energy is summed in the loop that makes the segment (the same sums in the same order as a
 * pass of its own), and the end bins are out of the accumulation loop.
 */
function welchSegment(
  samples: Float64Array,
  start: number,
  segLen: number,
  w: Float64Array,
  detrend: 'none' | 'mean' | 'linear',
  segBuf: Float64Array,
  plan: RealFftPlan,
  spec: { re: Float64Array; im: Float64Array },
  avgPower: Float64Array,
  denom: number,
  isEven: boolean,
): number {
  let wSq = 0;
  if (detrend === 'mean') {
    let mean = 0;
    for (let i = 0; i < segLen; i++) mean += samples[start + i];
    mean /= segLen;
    for (let i = 0; i < segLen; i++) {
      const v = (samples[start + i] - mean) * w[i];
      segBuf[i] = v;
      wSq += v * v;
    }
  } else if (detrend === 'linear') {
    let sumX = 0;
    let sumY = 0;
    let sumXX = 0;
    let sumXY = 0;
    for (let i = 0; i < segLen; i++) {
      const y = samples[start + i];
      sumX += i;
      sumY += y;
      sumXX += i * i;
      sumXY += i * y;
    }
    const d = segLen * sumXX - sumX * sumX;
    const slope = d !== 0 ? (segLen * sumXY - sumX * sumY) / d : 0;
    const intercept = (sumY - slope * sumX) / segLen;
    for (let i = 0; i < segLen; i++) {
      const v = (samples[start + i] - (intercept + slope * i)) * w[i];
      segBuf[i] = v;
      wSq += v * v;
    }
  } else {
    for (let i = 0; i < segLen; i++) {
      const v = samples[start + i] * w[i];
      segBuf[i] = v;
      wSq += v * v;
    }
  }
  const { re, im } = realFft(plan, segBuf, spec);
  const bins = avgPower.length;
  const last = isEven ? bins - 1 : bins;
  avgPower[0] += (re[0] * re[0] + im[0] * im[0]) / denom;
  for (let k = 1; k < last; k++) avgPower[k] += (2 * (re[k] * re[k] + im[k] * im[k])) / denom;
  if (isEven && bins > 1) avgPower[bins - 1] += (re[bins - 1] * re[bins - 1] + im[bins - 1] * im[bins - 1]) / denom;
  return wSq;
}

/**
 * `computeWelchSpectrum` in slices (P1a, E34): yields after every segment, so a job can stop between them. With
 * `maxSegments` under the layout's count (D46, Auto's probe), only that many segments are averaged, evenly spaced from
 * the first to the last (segment j·(count − 1)/(max − 1), rounded); `welch.hop` is then their smallest spacing.
 */
export function* computeWelchSpectrumSteps(
  samples: Float64Array,
  fs: number,
  windowKind: ResolvedWindowKind,
  windowParams: WindowParams,
  numSegments: number,
  overlapFraction: number,
  detrend: 'none' | 'mean' | 'linear',
  maxSegments = Infinity,
): Generator<void, RawSpectrum> {
  const nTotal = samples.length;
  const layout = welchLayout(nTotal, numSegments, overlapFraction);
  const { segLen, count } = layout;
  const subset = count > maxSegments && maxSegments >= 2;
  const totalSegments = subset ? maxSegments : count;
  const hop = subset ? layout.hop * Math.floor((count - 1) / (maxSegments - 1)) : layout.hop;

  const { w, windowMetrics } = windowWithMetrics(windowKind, segLen, windowParams);

  const bins = Math.floor(segLen / 2) + 1;
  const avgPower = new Float64Array(bins);
  const segBuf = new Float64Array(segLen);
  const denom = segLen * (windowMetrics.s2 || 1);
  const isEven = segLen % 2 === 0;
  const plan = realFftPlan(segLen);
  const spec = { re: new Float64Array(bins), im: new Float64Array(bins) };

  let actualSegments = 0;
  let expectedSumAvg = 0;
  // O3c: segments done of the total, for a counted analysis (progress.ts).
  const counted = analysisCounted();

  for (let seg = 0; seg < totalSegments; seg++) {
    const start = (subset ? Math.round((seg * (count - 1)) / (maxSegments - 1)) : seg) * layout.hop;
    const wSq = welchSegment(samples, start, segLen, w, detrend, segBuf, plan, spec, avgPower, denom, isEven);
    expectedSumAvg += windowMetrics.s2 > 0 ? wSq / windowMetrics.s2 : 0;
    actualSegments++;
    if (counted) reportAnalysis(actualSegments / totalSegments, { n: actualSegments, of: totalSegments, unit: 'segments' });    yield;
  }

  if (actualSegments > 0) {
    const inv = 1 / actualSegments;
    expectedSumAvg *= inv;
    for (let k = 0; k < bins; k++) avgPower[k] *= inv;
  }

  const freqs = new Float64Array(bins);
  const df = fs / segLen;
  let powerSum = 0;
  for (let k = 0; k < bins; k++) {
    freqs[k] = k * df;
    powerSum += avgPower[k];
  }

  const parsevalRelError =
    expectedSumAvg > 1e-30 ? Math.abs(powerSum - expectedSumAvg) / expectedSumAvg : 0;

  return {
    freqs,
    power: avgPower,
    df,
    nyquist: fs / 2,
    timeDomainMeanSq: expectedSumAvg,
    parsevalRelError,
    windowMetrics,
    segmentsUsed: actualSegments,
    window: w,
    welch: { segLen, hop },
  };
}

/** The plotted Y units of a noise-calibrated per-bin power P[k] (DFT, Welch or CZT points; D6, notes-A2a §6). */
export interface UnitSeries {
  /** Amplitude (tone) scale, P·ENBW: a tone's peak bin reads its level at δ = 0 whatever the window. dB re the full
   * scale's A²/2, or re 1 unit² without one (E7). */
  dbfs: Float64Array;
  dbv: Float64Array;
  dbm: Float64Array;
  /** Noise scale (ENBW corrected): unit/√Hz and dB(FS)/Hz. */
  asd: Float64Array;
  nsdDbfsHz: Float64Array;
}

/**
 * 10·log10 of `power` (P[k] = 2|X|²/(N·S2), unit²) in every Y unit. `pfs` the full scale's A²/2 (null: re 1 unit²),
 * `toneDb` = 10·log10(ENBW bins), added for the amplitude scale; `df` the transform's bin width fs/N.
 */
export function unitSeries(power: ArrayLike<number>, df: number, pfs: number | null, rRef: number, gainSq: number, toneDb: number): UnitSeries {
  const bins = power.length;
  const dbfs = new Float64Array(bins);
  const dbv = new Float64Array(bins);
  const dbm = new Float64Array(bins);
  const asd = new Float64Array(bins);
  const nsdDbfsHz = new Float64Array(bins);
  const pfsDb = pfs !== null ? 10 * Math.log10(pfs) : 0;
  const dfDb = 10 * Math.log10(Math.max(1e-30, df));
  const rDb = 10 * Math.log10(rRef) - 30;
  const asdScale = 1 / Math.sqrt(Math.max(1e-30, df) * gainSq);
  for (let k = 0; k < bins; k++) {
    const p = Math.max(EPS_POWER, power[k]);
    const pDb = 10 * Math.log10(p);
    dbv[k] = pDb + toneDb;
    dbfs[k] = pDb - pfsDb + toneDb;
    // dBm: 10*log10((V_rms^2 / R) / 1mW) = 10*log10(P / R) + 30
    dbm[k] = pDb - rDb + toneDb;
    asd[k] = Math.sqrt(p) * asdScale;
    nsdDbfsHz[k] = pDb - pfsDb - dfDb;
  }
  return { dbfs, dbv, dbm, asd, nsdDbfsHz };
}

/**
 * The arrays of a SpectrumView that are derived from its power on request (P1a, D13, E33): a result carries one power
 * array; the frequencies, every Y unit and the cumulative noise are made the first time they are read and kept.
 */
export const DERIVED_SPECTRUM_ARRAYS = ['freqs', 'dbfs', 'dbv', 'dbm', 'asd', 'nsdDbfsHz', 'cumulativeNoiseRms'] as const;
export type DerivedSpectrumArray = (typeof DERIVED_SPECTRUM_ARRAYS)[number];

/** What a spectrum is made of: the power per bin, the noise mask and the scalars (posted with the power transferred). */
export interface SpectrumWire {
  power: Float64Array;
  /** 1 for the bins counted as noise (the cumulative noise curve), 2 for the bins of a counted harmonic or product
   * (SINAD takes them at their own power, D48), 0 for the other claimed bins and those outside the band. */
  noiseMask: Uint8Array;
  df: number;
  nyquist: number;
  pfs: number | null;
  enbwBins: number;
  toneDb: number;
  idealFloorDbfs: number | null;
  meanNoiseBinDbfs: number | null;
  meanNoiseBinDbv: number;
  logMeanBiasDb: number;
  /** The dBm reference impedance (Ω) and the input gain squared (ASD and the cumulative noise are input-referred). */
  rRef: number;
  gainSq: number;
}

/** A per-bin power P (unit², noise-calibrated) as `unit` (the arrays of SpectrumView; dBFS, dBV, dBm on the tone scale). */
export function unitLevel(w: Pick<SpectrumWire, 'df' | 'pfs' | 'rRef' | 'gainSq' | 'toneDb'>, unit: 'dbfs' | 'dbv' | 'dbm' | 'asd' | 'nsdDbfsHz'): (p: number) => number {
  const pfsDb = w.pfs !== null ? 10 * Math.log10(w.pfs) : 0;
  const dfDb = 10 * Math.log10(Math.max(1e-30, w.df));
  const rDb = 10 * Math.log10(w.rRef) - 30;
  const toneDb = w.toneDb;
  const db = (p: number) => 10 * Math.log10(Math.max(EPS_POWER, p));
  switch (unit) {
    case 'dbv':
      return (p) => db(p) + toneDb;
    case 'dbfs':
      return (p) => db(p) - pfsDb + toneDb;
    case 'dbm':
      return (p) => db(p) - rDb + toneDb;
    case 'nsdDbfsHz':
      return (p) => db(p) - pfsDb - dfDb;
    case 'asd': {
      const s = 1 / Math.sqrt(Math.max(1e-30, w.df) * w.gainSq);
      return (p) => Math.sqrt(Math.max(EPS_POWER, p)) * s;
    }
  }
}

function deriveArray(w: SpectrumWire, name: DerivedSpectrumArray): Float64Array {
  const { power, df } = w;
  const bins = power.length;
  const out = new Float64Array(bins);
  if (name === 'freqs') {
    for (let k = 0; k < bins; k++) out[k] = k * df;
  } else if (name === 'cumulativeNoiseRms') {
    const mask = w.noiseMask;
    const g = w.gainSq;
    let run = 0;
    for (let k = 0; k < bins; k++) {
      if (mask[k] === 1) run += power[k] / g;
      out[k] = Math.sqrt(Math.max(0, run));
    }
  } else {
    const f = unitLevel(w, name);
    for (let k = 0; k < bins; k++) out[k] = f(power[k]);
  }
  return out;
}

/** A SpectrumView over `w` whose derived arrays are made when first read (and may be set, as a plain field). */
export function spectrumFromWire(w: SpectrumWire): SpectrumView {
  const view = { ...w } as unknown as SpectrumView;
  for (const name of DERIVED_SPECTRUM_ARRAYS) {
    const settle = (value: Float64Array) => {
      Object.defineProperty(view, name, { value, enumerable: true, writable: true, configurable: true });
      return value;
    };
    Object.defineProperty(view, name, {
      enumerable: true,
      configurable: true,
      get: () => settle(deriveArray(w, name)),
      set: (v: Float64Array) => settle(v),
    });
  }
  return view;
}

/** The wire form of a view: its power (copied when `copyPower`, so the cached spectrum keeps its own), mask and scalars. */
export function spectrumWire(v: SpectrumView, copyPower: boolean): SpectrumWire {
  return {
    power: copyPower ? v.power.slice() : v.power,
    noiseMask: v.noiseMask,
    df: v.df,
    nyquist: v.nyquist,
    pfs: v.pfs,
    enbwBins: v.enbwBins,
    toneDb: v.toneDb,
    idealFloorDbfs: v.idealFloorDbfs,
    meanNoiseBinDbfs: v.meanNoiseBinDbfs,
    meanNoiseBinDbv: v.meanNoiseBinDbv,
    logMeanBiasDb: v.logMeanBiasDb,
    rRef: v.rRef,
    gainSq: v.gainSq,
  };
}

/**
 * Per-bin power P[k] as every display scale (dBFS, dBV, dBm on the amplitude scale; ASD, NSD on the noise scale; D6)
 * and the cumulative integrated noise (DC, signal and harmonics left out), made on request from the power (P1a): only
 * the floors' scalars are computed here.
 */
export function buildSpectrumView(
  raw: RawSpectrum,
  fullScale: number | null,
  bits: number | null,
  refImpedanceOhm: number,
  noiseMask: Uint8Array,
  inputGain: number,
): SpectrumView {
  const { power, df, nyquist } = raw;
  const bins = power.length;
  const pfs = fullScale !== null && fullScale > 0 ? (fullScale * fullScale) / 8 : null;
  const rRef = refImpedanceOhm > 0 ? refImpedanceOhm : 50;
  const gainSq = inputGain > 0 ? inputGain * inputGain : 1;
  const enbwBins = raw.windowMetrics.enbwBins > 0 ? raw.windowMetrics.enbwBins : 1;
  const toneDb = 10 * Math.log10(enbwBins);

  let noisePowerSum = 0;
  let noiseLogSum = 0;
  let noiseCount = 0;
  for (let k = 0; k < bins; k++) {
    if (noiseMask[k] === 1) {
      noisePowerSum += power[k];
      noiseLogSum += 10 * Math.log10(Math.max(EPS_POWER, power[k]));
      noiseCount++;
    }
  }

  const meanNoisePow = noiseCount > 0 ? Math.max(EPS_POWER, noisePowerSum / noiseCount) : EPS_POWER;
  const meanNoiseBinDbv = 10 * Math.log10(meanNoisePow);
  const meanNoiseBinDbfs = pfs !== null ? 10 * Math.log10(meanNoisePow / pfs) : null;
  const meanOfLogDb = noiseCount > 0 ? noiseLogSum / noiseCount : meanNoiseBinDbv;
  const logMeanBiasDb = meanNoiseBinDbv - meanOfLogDb;

  // Ideal N-bit quantiser floor per FFT bin: -(6.02*bits + 1.76) - 10*log10(N/2)
  const nBinsEff = Math.max(2, bins - 1);
  const idealFloorDbfs =
    bits !== null && bits > 0
      ? -(6.020599913279624 * bits + 1.7609125905568124) - 10 * Math.log10(nBinsEff)
      : null;

  return spectrumFromWire({
    power,
    noiseMask,
    df,
    nyquist,
    pfs,
    enbwBins,
    toneDb,
    idealFloorDbfs,
    meanNoiseBinDbfs,
    meanNoiseBinDbv,
    logMeanBiasDb,
    rRef,
    gainSq,
  });
}

/**
 * The plotted level of a per-bin power P (as lib/fft/plot/spectrumY.ts plots it): dBFS, dBV and dBm on the tone scale
 * (or the noise scale, `toneDb` lower), ASD in dB of unit/√Hz, NSD in dBFS/Hz. For the worker's reduced series and
 * queries (P1a), without making the unit's array.
 */
export function plotLevel(w: Pick<SpectrumWire, 'df' | 'pfs' | 'rRef' | 'gainSq' | 'toneDb'>, yUnit: 'dBFS' | 'dBV' | 'dBm' | 'asd' | 'nsd', scale: 'tone' | 'noise'): (p: number) => number {
  if (yUnit === 'asd') {
    const asd = unitLevel(w, 'asd');
    return (p) => 20 * Math.log10(Math.max(asd(p), 1e-18));
  }
  if (yUnit === 'nsd') return unitLevel(w, 'nsdDbfsHz');
  const f = unitLevel(w, yUnit === 'dBV' ? 'dbv' : yUnit === 'dBm' ? 'dbm' : 'dbfs');
  if (scale !== 'noise') return f;
  const d = w.toneDb;
  return (p) => f(p) - d;
}
