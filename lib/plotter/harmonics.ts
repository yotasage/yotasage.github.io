/**
 * N7a: the harmonic and peak table of a spectrum, measured by the FFT tool's own core (D4, E44; since A2b-1):
 * lib/dsp/estimate.ts finds the fundamental (the largest peak past the DC lobe, or the peak within ±2 bins of a given
 * f0, which only picks the start), its exact centre (fitToneBin, then the IEEE 1057 4-parameter sine fit on the
 * samples) and whether it is coherent (D7); lib/dsp/metrics.ts gives every component the bins its exact window
 * response needs (D8), fills the noise under them (D9), folds harmonics 2…H into the first Nyquist zone and leaves out
 * those on DC, the fundamental, an earlier harmonic or Nyquist (E15), finds spurs by a false-alarm threshold (D11), and
 * gives THD (dB and %), THD+N, SINAD, SNR and SFDR over the largest detected component; ENOB = (SINAD − 1.76 dB +
 * 20·log10(FS / (2·A))) / 6.02 when a full scale is given. The same samples give the FFT tool's numbers
 * (spectrogram.test.ts and the FFT harness's A-PLOTTER rows compare them).
 *
 * The spectrum is the FFT tool's P[k] (one-sided, unit² rms per bin, normalised by S2 = Σw², so a tone's main lobe
 * sums to its mean square). `harmonicsSl` makes it from a trace's samples over a range: the first N of them, N the
 * largest power of two up to `maxPoints` (2^16), windowed (Blackman-Harris by default) and transformed in steps.
 */

import { fftPlan, realFft, realFftPlan } from '../dsp/fft';
import { estimateTone, measureSpectrumTone, type SpectrumFacts, type ToneEstimate } from '../dsp/estimate';
import type { HarmonicMeasure, ToneMetrics } from '../dsp/metrics';
import { computeWindowFacts, factsPrototype } from '../dsp/windowFacts';
import { DEFAULT_WINDOW_PARAMS, generateWindow, type WindowKind as ResolvedWindowKind } from '../dsp/windows';
import { computeWindowMetrics } from '../fft/dsp/windowMetrics';
import type { Samples, Times } from './measurements';
import { SPEC_WINDOWS } from './specConfig';
import { indexRange, timeAt } from './spectrogram';
import { drain, reportProgress, sliceStep, type Sl } from './worker/sliced';

const EPS_POWER = 1e-300;
export const HARMONIC_MAX_POINTS = 1 << 16;

export interface HarmonicOptions {
  /** The fundamental (Hz, X units⁻¹), or null: the largest peak. */
  f0: number | null;
  /** The highest harmonic order (2–50; the FFT tool's default 10). */
  harmonics: number;
  /** Full scale peak to peak, for dBFS and ENOB's full-scale correction (null: none). */
  fullScale: number | null;
}

export interface HarmonicParams extends HarmonicOptions {
  window: ResolvedWindowKind;
  /** Most samples transformed (a power of two is used: the largest up to this and the range). */
  maxPoints: number;
}

export const HARMONIC_DEFAULTS: Readonly<HarmonicParams> = Object.freeze({ window: 'blackman-harris', maxPoints: HARMONIC_MAX_POINTS, f0: null, harmonics: 10, fullScale: null });

export interface HarmonicRow {
  order: number;
  /** order · f0 and where it lands after folding (its Nyquist zone, 1: not folded). */
  freq: number;
  folded: number;
  zone: number;
  bin: number;
  /** Mean square summed over its bins (unit²), dBc, dB of the unit (dBV for volts), dBFS (null without a full scale). */
  power: number;
  dbc: number;
  db: number;
  dbfs: number | null;
  /** Its bins overlap DC, the fundamental or an earlier harmonic (those bins are not counted again). */
  overlapped: 'dc' | 'fundamental' | 'harmonic' | null;
}

export interface HarmonicTable {
  fs: number;
  n: number;
  df: number;
  window: ResolvedWindowKind | null;
  /** Bins either side of a tone's peak summed (the window's main-lobe half width; 0 for a coherent rectangular record). */
  halfWidth: number;
  fundamental: { bin: number; freq: number; power: number; db: number; dbfs: number | null; amplitude: number };
  harmonics: HarmonicRow[];
  thdDb: number;
  thdPercent: number;
  thdnDb: number;
  sinadDb: number;
  snrDb: number;
  /** Against the largest spur (harmonic or not); `spur.order` its harmonic order or null. */
  sfdrDbc: number;
  sfdrDbfs: number | null;
  spur: { bin: number; freq: number; dbc: number; dbfs: number | null; order: number | null } | null;
  enob: number;
  noisePower: number;
}

const dbOf = (x: number) => 10 * Math.log10(Math.max(EPS_POWER, x));

/** HarmonicRow.overlapped from lib/dsp/metrics.ts' reason a harmonic is left out. */
function overlapOf(h: HarmonicMeasure): HarmonicRow['overlapped'] {
  if (h.leftOut === 'dc' || h.overlappedWith === 'DC') return 'dc';
  if (h.overlappedWith === 'the fundamental') return 'fundamental';
  return h.leftOut === 'overlap' || h.leftOut === 'nyquist' ? 'harmonic' : null;
}

/**
 * The table of a one-sided power spectrum `power` (P[k], unit² per bin, k = 0 … n/2) of `n` samples at rate `fs`,
 * windowed by `window` (null: rectangular) whose main-lobe half width `halfWidth` stands in when the window's first
 * null is not found. With `record` (the n samples, not windowed) f0 is the 4-parameter sine fit's; without, fitToneBin's.
 */
export function harmonicTable(power: Float64Array, fs: number, n: number, window: ResolvedWindowKind | null, halfWidth: number, opts: HarmonicOptions, record?: Float64Array): HarmonicTable {
  const sf = spectrumFactsOf(power, n, window, halfWidth);
  const est = estimateTone(sf, record ?? null, hintBin(fs, n, opts));
  return tableOf(sf, est, measureOf(sf, est, n, opts, !!record), fs, n, window, opts);
}

/** The typed f0 as a starting bin (E12), or null. */
function hintBin(fs: number, n: number, opts: HarmonicOptions): number | null {
  return opts.f0 !== null && opts.f0 > 0 && opts.f0 < fs / 2 ? Math.round(opts.f0 / (fs / n)) : null;
}

function measureOf(sf: SpectrumFacts, est: ToneEstimate, n: number, opts: HarmonicOptions, fitted: boolean): ToneMetrics {
  return measureSpectrumTone(sf, est, { harmonics: opts.harmonics, fill: true, oneDft: fitted && est.fitSamples === n });
}

/** What lib/dsp/estimate.ts needs of the spectrum: the window (DEFAULT_WINDOW_PARAMS), its sums and first null. */
function spectrumFactsOf(power: Float64Array, n: number, window: ResolvedWindowKind | null, halfWidth: number): SpectrumFacts {
  const kind: ResolvedWindowKind = window ?? 'rectangular';
  const w = generateWindow(kind, n, DEFAULT_WINDOW_PARAMS);
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < n; i++) {
    const v = w[i];
    s1 += v;
    s2 += v * v;
  }
  const facts = computeWindowFacts(kind, DEFAULT_WINDOW_PARAMS, n, w, { s1, s2 });
  return {
    power,
    window: w,
    s1,
    s2,
    enbwBins: s1 !== 0 ? (n * s2) / (s1 * s1) : 1,
    firstNullBins: facts.firstNullBins,
    lobeFallback: halfWidth,
    proto: factsPrototype(kind, DEFAULT_WINDOW_PARAMS, n, w),
    nu: 2,
    band: [0, power.length - 1],
    rect: kind === 'rectangular',
  };
}

/** The table from the measurement. */
function tableOf(sf: SpectrumFacts, est: ToneEstimate, tm: ToneMetrics, fs: number, n: number, window: ResolvedWindowKind | null, opts: HarmonicOptions): HarmonicTable {
  const df = fs / n;
  const pfs = opts.fullScale !== null && opts.fullScale > 0 ? (opts.fullScale * opts.fullScale) / 8 : null;
  const pSig = tm.signalPower;
  const f0 = est.f0Bins * df;
  const harmonics: HarmonicRow[] = tm.harmonics.map((h) => ({
    order: h.order,
    freq: h.order * f0,
    folded: h.centreBins * df,
    zone: h.zone,
    bin: h.peakBin,
    power: h.power,
    dbc: dbOf(h.power / pSig),
    db: dbOf(h.power),
    dbfs: pfs !== null ? dbOf(h.power / pfs) : null,
    overlapped: overlapOf(h),
  }));
  const amplitude = Math.sqrt(2 * pSig);
  const fsCorr = pfs !== null && opts.fullScale !== null && amplitude > 0 ? 20 * Math.log10(opts.fullScale / (2 * amplitude)) : 0;
  const sd = tm.sfdr;
  const spur: HarmonicTable['spur'] = sd.bound
    ? null
    : { bin: sd.peakBin, freq: sd.peakBin * df, dbc: dbOf(sd.power / pSig), dbfs: pfs !== null ? dbOf(sd.power / pfs) : null, order: sd.harmonic };
  return {
    fs,
    n,
    df,
    window,
    halfWidth: Math.max(tm.tone.peakBin - tm.tone.start, tm.tone.end - tm.tone.peakBin),
    fundamental: { bin: tm.tone.peakBin, freq: f0, power: pSig, db: dbOf(pSig), dbfs: pfs !== null ? dbOf(pSig / pfs) : null, amplitude },
    harmonics,
    thdDb: tm.thdDb,
    thdPercent: 100 * Math.sqrt(Math.max(0, tm.harmonicPower) / pSig),
    thdnDb: 10 * Math.log10((tm.noisePower + tm.harmonicPower) / pSig),
    sinadDb: tm.sinadDb,
    snrDb: tm.snrDb,
    sfdrDbc: sd.dbc,
    sfdrDbfs: !sd.bound && pfs !== null ? 10 * Math.log10(pfs / Math.max(EPS_POWER, sd.power)) : null,
    spur,
    enob: (tm.sinadDb - 1.7609125905568124 + fsCorr) / 6.020599913279624,
    noisePower: tm.noisePower,
  };
}

export type HarmonicReason = 'tooShort' | 'noRate';

/** The table of samples `y` at times `x` over [lo, hi], in steps; null with a reason when the range is too short. */
export function* harmonicsSl(x: Times, y: Samples, lo: number | undefined, hi: number | undefined, params: Partial<HarmonicParams>): Sl<HarmonicTable | { reason: HarmonicReason }> {
  const p = { ...HARMONIC_DEFAULTS, ...params };
  const n = Math.min(x.length, y.length);
  const [i0, i1] = indexRange(x, n, lo, hi);
  const m = i1 - i0 + 1;
  let N = 1;
  while (N * 2 <= Math.min(m, Math.max(8, Math.min(HARMONIC_MAX_POINTS, p.maxPoints)))) N *= 2;
  if (m < 16 || N < 16) return { reason: 'tooShort' };
  const dt = (timeAt(x, i0 + N - 1) - timeAt(x, i0)) / (N - 1);
  if (!(dt > 0) || !Number.isFinite(dt)) return { reason: 'noRate' };
  const fs = 1 / dt;
  const w = generateWindow(p.window, N, DEFAULT_WINDOW_PARAMS);
  reportProgress(0.1);
  yield;
  const metrics = computeWindowMetrics(p.window, N, DEFAULT_WINDOW_PARAMS, w);
  reportProgress(0.15);
  yield;
  const buf = new Float64Array(N);
  // The samples themselves too (non-finite as 0, as the FFT tool's record): the sine fit reads them.
  const rec = new Float64Array(N);
  const st = sliceStep();
  for (let s = 0; s < N; s += st) {
    const e = Math.min(N, s + st);
    for (let i = s; i < e; i++) {
      const v = y[i0 + i];
      const c = Number.isFinite(v) ? v : 0;
      rec[i] = c;
      buf[i] = c * w[i];
    }
    if (e < N) {
      reportProgress(0.15 + 0.15 * (e / N));
      yield;
    }
  }
  reportProgress(0.3);
  yield;
  // The real FFT on a kept plan (lib/dsp/fft.ts; made in a step of its own), so no step passes about 3 ms on 2^16 points.
  const plan = realFftPlan(N);
  reportProgress(0.4);
  yield;
  const { re, im } = realFft(plan, buf);
  reportProgress(0.8);
  yield;
  const bins = (N >>> 1) + 1;
  const power = new Float64Array(bins);
  const denom = N * (metrics.s2 || 1);
  for (let k = 0; k < bins; k++) power[k] = ((k === 0 || k === bins - 1 ? 1 : 2) * (re[k] * re[k] + im[k] * im[k])) / denom;
  // The complex plan of the window's response (lib/dsp/metrics.ts windowResponse, kept per length) in a step of its own.
  fftPlan(N);
  reportProgress(0.84);
  yield;
  // harmonicTable in three steps: the tone and its sine fit, the measurement, the table.
  const sf = spectrumFactsOf(power, N, p.window, metrics.mainLobeHalfWidth);
  const est = estimateTone(sf, rec, hintBin(fs, N, p));
  reportProgress(0.9);
  yield;
  const tm = measureOf(sf, est, N, p, true);
  reportProgress(0.97);
  yield;
  return tableOf(sf, est, tm, fs, N, p.window, p);
}

export function harmonics(x: Times, y: Samples, lo: number | undefined, hi: number | undefined, params: Partial<HarmonicParams>): HarmonicTable | { reason: HarmonicReason } {
  return drain(harmonicsSl(x, y, lo, hi, params));
}

/** A request's `params.harmonics` checked (the data core's request check): the fields it may hold, or null. */
export function checkHarmonicParams(v: unknown): Partial<HarmonicParams> | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const out: Partial<HarmonicParams> = {};
  const num = (k: string, nullable: boolean): boolean => o[k] === undefined || (nullable && o[k] === null) || (typeof o[k] === 'number' && Number.isFinite(o[k] as number) && (o[k] as number) > 0);
  if (o.window !== undefined) {
    if (!SPEC_WINDOWS.includes(o.window as ResolvedWindowKind)) return null;
    out.window = o.window as ResolvedWindowKind;
  }
  if (!num('maxPoints', false) || !num('harmonics', false) || !num('f0', true) || !num('fullScale', true)) return null;
  if (o.maxPoints !== undefined) out.maxPoints = Math.min(HARMONIC_MAX_POINTS, o.maxPoints as number);
  if (o.harmonics !== undefined) out.harmonics = o.harmonics as number;
  if (o.f0 !== undefined) out.f0 = o.f0 as number | null;
  if (o.fullScale !== undefined) out.fullScale = o.fullScale as number | null;
  return out;
}
