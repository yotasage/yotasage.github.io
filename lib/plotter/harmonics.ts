/**
 * N7a: the harmonic and peak table of a spectrum: the fundamental (the largest peak above the DC bins, or the peak
 * within ±2 bins of a given f0), harmonics 2…H folded into the first Nyquist zone, THD (dB and %), THD+N, SINAD, SNR,
 * SFDR with its spur and ENOB, by the FFT tool's definitions and bin summation (lib/fft/metrics/analyze.ts
 * `runAnalysis` with its default conventions, one tone, the whole band): every tone is the sum of its main lobe's bins
 * (± the window's main-lobe half width, `computeWindowMetrics`), a harmonic's bins that belong to DC, the fundamental
 * or an earlier harmonic are not counted again, the noise is every other bin, THD+N and SINAD count harmonics and
 * noise, SNR the noise alone, SFDR is against the largest local maximum outside DC and the fundamental summed over its
 * own main lobe, and ENOB = (SINAD − 1.76 dB + 20·log10(FS / (2·A))) / 6.02 when a full scale is given. The same
 * spectrum gives the same numbers in both tools (harmonics.test.ts compares them).
 *
 * The spectrum is the FFT tool's P[k] (one-sided, unit² rms per bin, normalised by S2 = Σw², so a tone's main lobe
 * sums to its mean square). `harmonicsSl` makes it from a trace's samples over a range: the first N of them, N the
 * largest power of two up to `maxPoints` (2^16), windowed (Blackman-Harris by default, as the FFT tool's auto window
 * for a record that is not coherent) and transformed in steps.
 */

import { DEFAULT_WINDOW_PARAMS, generateWindow } from '../dsp/windows';
import { computeWindowMetrics } from '../fft/dsp/windowMetrics';
import type { ResolvedWindowKind } from '../fft/types';
import type { Samples, Times } from './measurements';
import { SPEC_WINDOWS } from './specConfig';
import { fftPlan, fftPow2, indexRange, timeAt } from './spectrogram';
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

export function foldFreq(f: number, fs: number): { folded: number; zone: number } {
  if (fs <= 0) return { folded: 0, zone: 1 };
  const af = Math.abs(f);
  const nyq = fs / 2;
  const zone = Math.floor(af / nyq) + 1;
  const rem = af % fs;
  return { folded: rem <= nyq ? rem : fs - rem, zone };
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

function refineLog(power: Float64Array, k: number): number {
  if (k <= 1 || k >= power.length - 2) return k;
  const y0 = Math.log(Math.max(EPS_POWER, power[k - 1]));
  const y1 = Math.log(Math.max(EPS_POWER, power[k]));
  const y2 = Math.log(Math.max(EPS_POWER, power[k + 1]));
  const den = y0 - 2 * y1 + y2;
  if (Math.abs(den) < 1e-15) return k;
  const d = 0.5 * ((y0 - y2) / den);
  return !Number.isFinite(d) || Math.abs(d) > 0.55 ? k : k + d;
}

/** Grandke's two-bin interpolation for the periodic Hann window (the FFT tool's, also for a rectangular record). */
function refineHann(power: Float64Array, k: number): number {
  if (k <= 1 || k >= power.length - 2) return k;
  const m0 = Math.sqrt(Math.max(EPS_POWER, power[k]));
  const mp = Math.sqrt(Math.max(EPS_POWER, power[k - 1]));
  const mn = Math.sqrt(Math.max(EPS_POWER, power[k + 1]));
  if (m0 <= 0) return k;
  const d = mn >= mp ? (2 * (mn / m0) - 1) / (mn / m0 + 1) : -(2 * (mp / m0) - 1) / (mp / m0 + 1);
  return !Number.isFinite(d) || Math.abs(d) > 0.55 ? k : k + d;
}

/**
 * The table of a one-sided power spectrum `power` (P[k], unit² per bin, k = 0 … n/2) of `n` samples at rate `fs`,
 * windowed by `window` with main-lobe half width `halfWidth` bins.
 */
export function harmonicTable(power: Float64Array, fs: number, n: number, window: ResolvedWindowKind | null, halfWidth: number, opts: HarmonicOptions): HarmonicTable {
  const bins = power.length;
  const df = fs / n;
  const pfs = opts.fullScale !== null && opts.fullScale > 0 ? (opts.fullScale * opts.fullScale) / 8 : null;
  const end = bins - 1;
  let k0 = halfWidth + 1;
  if (opts.f0 !== null && opts.f0 > 0 && opts.f0 < fs / 2) {
    const hint = Math.round(opts.f0 / df);
    let best = Math.max(1, Math.min(end, hint));
    let bv = power[best];
    for (let k = Math.max(1, hint - 2); k <= Math.min(end, hint + 2); k++) {
      if (power[k] > bv) {
        bv = power[k];
        best = k;
      }
    }
    k0 = best;
  } else {
    let bv = -1;
    for (let k = halfWidth + 1; k <= end; k++) {
      if (power[k] > bv) {
        bv = power[k];
        k0 = k;
      }
    }
  }
  const refined = window === 'hann' || window === 'rectangular' ? refineHann(power, k0) : refineLog(power, k0);
  const mr = Math.round(refined);
  const coherent = mr >= 1 && Math.abs(refined - mr) <= 1e-3 && gcd(mr, n) === 1;
  const sigHalf = window === 'rectangular' && coherent ? 0 : halfWidth;
  const dcEnd = sigHalf;
  const sum = (a: number, b: number): number => {
    let s = 0;
    for (let k = Math.max(0, a); k <= Math.min(end, b); k++) s += power[k];
    return s;
  };
  const sigStart = Math.max(1, k0 - sigHalf);
  const sigEnd = Math.min(end, k0 + sigHalf);
  const pSig = Math.max(EPS_POWER, sum(sigStart, sigEnd));
  const f0 = opts.f0 !== null && opts.f0 > 0 ? opts.f0 : refined * df;
  const cls = new Uint8Array(bins).fill(1);
  for (let k = 0; k <= Math.min(dcEnd, end); k++) cls[k] = 2;
  for (let k = sigStart; k <= sigEnd; k++) cls[k] = 3;

  const count = Math.max(2, Math.min(50, Math.floor(opts.harmonics)));
  const harmonics: HarmonicRow[] = [];
  let pThd = 0;
  for (let h = 2; h <= count; h++) {
    const { folded, zone } = foldFreq(h * f0, fs);
    const hb = Math.max(0, Math.min(end, Math.round(folded / df)));
    let overlapped: HarmonicRow['overlapped'] = null;
    let hp = 0;
    for (let k = Math.max(0, hb - sigHalf); k <= Math.min(end, hb + sigHalf); k++) {
      const c = cls[k];
      if (c === 2) overlapped = overlapped ?? 'dc';
      else if (c === 3) overlapped = overlapped ?? 'fundamental';
      else if (c === 4) overlapped = overlapped ?? 'harmonic';
      else if (c === 1) {
        hp += power[k];
        cls[k] = 4;
      }
    }
    pThd += hp;
    const safe = Math.max(EPS_POWER, hp);
    harmonics.push({
      order: h,
      freq: h * f0,
      folded,
      zone,
      bin: hb,
      power: hp,
      dbc: 10 * Math.log10(safe / pSig),
      db: 10 * Math.log10(safe),
      dbfs: pfs !== null ? 10 * Math.log10(safe / pfs) : null,
      overlapped,
    });
  }

  let pNoise = 0;
  for (let k = 0; k <= end; k++) if (cls[k] === 1) pNoise += power[k];
  const pN = Math.max(EPS_POWER, pNoise);
  const pND = Math.max(EPS_POWER, pN + pThd);
  const snrDb = 10 * Math.log10(pSig / pN);
  const sinadDb = 10 * Math.log10(pSig / pND);
  const amplitude = Math.sqrt(2 * pSig);
  const fsCorr = pfs !== null && opts.fullScale !== null && amplitude > 0 ? 20 * Math.log10(opts.fullScale / (2 * amplitude)) : 0;

  // Spurs: local maxima outside DC and the fundamental, each summed over its own main lobe (harmonic bins included).
  const harmonicAt = new Map<number, number>();
  for (const h of harmonics) for (let k = Math.max(0, h.bin - sigHalf); k <= Math.min(end, h.bin + sigHalf); k++) if (!harmonicAt.has(k)) harmonicAt.set(k, h.order);
  let spur: HarmonicTable['spur'] = null;
  let spurPower = -1;
  for (let k = Math.max(dcEnd + 1, 1); k <= end - 1; k++) {
    if (cls[k] === 2 || cls[k] === 3) continue;
    if (power[k] >= power[k - 1] && power[k] >= power[k + 1]) {
      let sp = 0;
      for (let j = Math.max(dcEnd + 1, k - sigHalf); j <= Math.min(end, k + sigHalf); j++) if (cls[j] !== 2 && cls[j] !== 3) sp += power[j];
      if (sp > spurPower) {
        spurPower = sp;
        const safe = Math.max(EPS_POWER, sp);
        spur = { bin: k, freq: k * df, dbc: 10 * Math.log10(safe / pSig), dbfs: pfs !== null ? 10 * Math.log10(safe / pfs) : null, order: harmonicAt.get(k) ?? null };
      }
    }
  }

  return {
    fs,
    n,
    df,
    window,
    halfWidth: sigHalf,
    fundamental: { bin: k0, freq: f0, power: pSig, db: 10 * Math.log10(pSig), dbfs: pfs !== null ? 10 * Math.log10(pSig / pfs) : null, amplitude },
    harmonics,
    thdDb: 10 * Math.log10(Math.max(EPS_POWER, pThd) / pSig),
    thdPercent: 100 * Math.sqrt(Math.max(0, pThd) / pSig),
    thdnDb: 10 * Math.log10(pND / pSig),
    sinadDb,
    snrDb,
    sfdrDbc: spur ? 10 * Math.log10(pSig / Math.max(EPS_POWER, spurPower)) : 0,
    sfdrDbfs: spur && pfs !== null ? 10 * Math.log10(pfs / Math.max(EPS_POWER, spurPower)) : null,
    spur,
    enob: (sinadDb - 1.7609125905568124 + fsCorr) / 6.020599913279624,
    noisePower: pNoise,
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
  const st = sliceStep();
  for (let s = 0; s < N; s += st) {
    const e = Math.min(N, s + st);
    for (let i = s; i < e; i++) {
      const v = y[i0 + i];
      buf[i] = (Number.isFinite(v) ? v : 0) * w[i];
    }
    if (e < N) {
      reportProgress(0.15 + 0.15 * (e / N));
      yield;
    }
  }
  reportProgress(0.3);
  yield;
  // The FFT on kept tables (spectrogram.ts; made in a step of their own), so no step passes about 3 ms on 2^16 points.
  const plan = fftPlan(N);
  reportProgress(0.4);
  yield;
  const re = buf;
  const im = new Float64Array(N);
  fftPow2(re, im, plan);
  reportProgress(0.8);
  yield;
  const bins = (N >>> 1) + 1;
  const power = new Float64Array(bins);
  const denom = N * (metrics.s2 || 1);
  for (let k = 0; k < bins; k++) power[k] = ((k === 0 || k === bins - 1 ? 1 : 2) * (re[k] * re[k] + im[k] * im[k])) / denom;
  return harmonicTable(power, fs, N, p.window, metrics.mainLobeHalfWidth, p);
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
