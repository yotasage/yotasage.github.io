/**
 * Step L11a: the code density (histogram) test of IEEE 1241 6.3 (ramp, eq. 20) and 6.4 (sine, eq. 27), research-
 * methods.md §3. The end bins are left out of the ramp's ideal count and give the sine's amplitude and offset:
 *
 * - ramp: T[k] = C + A·Hc[k − 1] with A = 1/H_ideal, H_ideal = (S − H[0] − H[M − 1])/(M − 2), C = 0.5 − H[0]/H_ideal,
 *   so T[1] = 0.5 and T[M − 1] = M − 1.5 LSB; DNL[k] = H[k]/H_ideal − 1.
 * - sine: T'[k] = −cos(π·Hc[k − 1]/S) on the unit sine, mapped onto the code scale by the end transitions: amplitude
 *   A = (M − 2)/(T'[M − 1] − T'[1]) LSB and centre C = 0.5 − A·T'[1] (both from H[0] and H[M − 1] alone), so again
 *   T[1] = 0.5 and T[M − 1] = M − 1.5. A and C only move the line, never the DNL or INL (IEEE 1241 6.4).
 *
 * The counts are multinomial: the ramp's levels are cumulative counts of the inner bins (given their total), the
 * sine's cumulative counts of all samples through the cosine, so both carry a `cumulative` covariance (transitions.ts).
 * A test needs both end bins filled (the input overdrives the ADC); when one is empty the result says so.
 */

import { AdcError, transitionsResult, type LevelCov } from './transitions';
import type { AdcDropped, AdcHistogram, AdcInput, AdcReason, AdcResult, AdcSettings, AdcSine, AdcTransitions } from './types';

/** Two-sided 99 % normal quantile (Doernberg, Lee and Hodges 1984, eq. 2.8). */
export const Z99 = 2.5758293035489004;
/** Most bits an ADC test takes (2^24 bins). */
export const MAX_ADC_BITS = 24;
/** A whole number within this of its rounding counts as a code. */
export const CODE_TOL = 1e-6;

/** Kept sample ranges [starts[i], ends[i]) (a `SampleMask`); null: every sample. */
export type Ranges = { starts: Int32Array; ends: Int32Array } | null;

export function forRanges(n: number, ranges: Ranges, f: (i: number) => void): void {
  if (!ranges) {
    for (let i = 0; i < n; i++) f(i);
    return;
  }
  for (let r = 0; r < ranges.starts.length; r++) for (let i = ranges.starts[r]; i < ranges.ends[r]; i++) f(i);
}

const bitsFor = (count: number): number => Math.max(2, Math.ceil(Math.log2(Math.max(2, count))));

/** The bits and lowest code: typed values first, else the fewest bits that hold [lo, hi] from 0 or symmetric about 0. */
export function resolveCodes(lo: number, hi: number, bits: number | null, codeMin: number | null): { bits: number; codeMin: number } {
  if (!(lo <= hi)) throw new AdcError('No whole-number codes in the data.');
  let n = bits;
  let c0 = codeMin;
  if (n === null) {
    if (c0 !== null) n = bitsFor(hi - c0 + 1);
    else if (lo >= 0) n = bitsFor(hi + 1);
    else {
      n = 2;
      while (-(2 ** (n - 1)) > lo || 2 ** (n - 1) - 1 < hi) n++;
    }
  }
  if (c0 === null) c0 = lo >= 0 ? 0 : -(2 ** (n - 1));
  if (n > MAX_ADC_BITS) throw new AdcError(`The codes span more than ${MAX_ADC_BITS} bits.`);
  return { bits: n, codeMin: c0 };
}

export interface CodeScan {
  lo: number;
  hi: number;
  whole: number;
  nonInteger: number;
}

/** The lowest and highest whole value, and the counts of whole and other finite values. */
export function scanCodes(values: ArrayLike<number>, ranges: Ranges): CodeScan {
  let lo = Infinity;
  let hi = -Infinity;
  let whole = 0;
  let nonInteger = 0;
  forRanges(values.length, ranges, (i) => {
    const v = values[i];
    if (v !== v || !Number.isFinite(v)) return;
    const r = Math.round(v);
    if (Math.abs(v - r) > CODE_TOL) {
      nonInteger++;
      return;
    }
    whole++;
    if (r < lo) lo = r;
    if (r > hi) hi = r;
  });
  return { lo, hi, whole, nonInteger };
}

/** Counts per code − codeMin over M = 2^bits bins; whole values outside are counted as `outside`. */
export function codeHistogram(values: ArrayLike<number>, ranges: Ranges, codeMin: number, m: number): { counts: Float64Array; outside: number } {
  const counts = new Float64Array(m);
  let outside = 0;
  forRanges(values.length, ranges, (i) => {
    const v = values[i];
    if (v !== v) return;
    const r = Math.round(v);
    if (Math.abs(v - r) > CODE_TOL) return;
    const k = r - codeMin;
    if (k >= 0 && k < m) counts[k]++;
    else outside++;
  });
  return { counts, outside };
}

/** IEEE 1241 eq. 20 (ramp): the levels in LSB and their covariance given the inner total. */
export function rampLevels(h: Float64Array): { t: Float64Array; cov: LevelCov; hIdeal: number; inner: number } {
  const m = h.length;
  let inner = 0;
  for (let k = 1; k < m - 1; k++) inner += h[k];
  if (m < 3 || !(inner > 0)) throw new AdcError('No samples in the inner codes: a ramp histogram needs codes 1 … M − 2.');
  const hIdeal = inner / (m - 2);
  const t = new Float64Array(m).fill(NaN);
  const F = new Float64Array(m);
  const g = new Float64Array(m).fill(1 / hIdeal);
  let cum = 0;
  for (let k = 1; k < m; k++) {
    t[k] = 0.5 + cum / hIdeal;
    F[k] = cum / inner;
    cum += k < m - 1 ? h[k] : 0;
  }
  return { t, cov: { kind: 'cumulative', F, g, c: inner }, hIdeal, inner };
}

/** IEEE 1241 eq. 27 (sine): the levels in LSB on the end transitions' scale, their covariance, and the sine itself. */
export function sineLevels(h: Float64Array): { t: Float64Array; cov: LevelCov; sine: AdcSine } {
  const m = h.length;
  let s = 0;
  for (let k = 0; k < m; k++) s += h[k];
  const tp = new Float64Array(m).fill(NaN);
  const F = new Float64Array(m);
  const gp = new Float64Array(m);
  let cum = 0;
  for (let k = 1; k < m; k++) {
    cum += h[k - 1];
    F[k] = cum / s;
    tp[k] = -Math.cos(Math.PI * F[k]);
    gp[k] = (Math.PI * Math.sin(Math.PI * F[k])) / s;
  }
  const d = tp[m - 1] - tp[1];
  if (m < 3 || !(d > 0)) throw new AdcError('The samples fall in one code: a sine histogram needs codes 1 … M − 2.');
  const a = (m - 2) / d;
  const c = 0.5 - a * tp[1];
  const t = new Float64Array(m).fill(NaN);
  const g = new Float64Array(m);
  for (let k = 1; k < m; k++) {
    t[k] = c + a * tp[k];
    g[k] = a * gp[k];
  }
  // The amplitude and centre from T'[1] (H[0]) and T'[M − 1] (H[M − 1]): first-order propagation.
  const v11 = gp[1] * gp[1] * s * F[1] * (1 - F[1]);
  const vmm = gp[m - 1] * gp[m - 1] * s * F[m - 1] * (1 - F[m - 1]);
  const v1m = gp[1] * gp[m - 1] * s * F[1] * (1 - F[m - 1]);
  const dA1 = (m - 2) / (d * d);
  const dAm = -dA1;
  const dC1 = -a - tp[1] * dA1;
  const dCm = -tp[1] * dAm;
  const q = (x1: number, xm: number) => Math.sqrt(Math.max(0, x1 * x1 * v11 + xm * xm * vmm + 2 * x1 * xm * v1m));
  const sine: AdcSine = {
    amplitudeLsb: a, amplitudeU: q(dA1, dAm), centreLsb: c, offsetLsb: c - (m - 1) / 2, offsetU: q(dC1, dCm),
    overdriveLowLsb: a * (1 + tp[1]), overdriveHighLsb: a * (1 - tp[m - 1]),
  };
  return { t, cov: { kind: 'cumulative', F, g, c: s }, sine };
}

function levelsFor(h: Float64Array, input: AdcInput, bits: number, codeMin: number): { tr: AdcTransitions; hIdeal: number; inner: number; sine: AdcSine | null } {
  if (input === 'ramp') {
    const r = rampLevels(h);
    return { tr: transitionsResult(r.t, r.cov, bits, codeMin, 'lsb', false), hIdeal: r.hIdeal, inner: r.inner, sine: null };
  }
  const r = sineLevels(h);
  let inner = 0;
  for (let k = 1; k < h.length - 1; k++) inner += h[k];
  return { tr: transitionsResult(r.t, r.cov, bits, codeMin, 'lsb', false), hIdeal: inner / (h.length - 2), inner, sine: r.sine };
}

const sig3 = (x: number): number => (Number.isFinite(x) ? Number(x.toPrecision(3)) : x);

/** The input the histogram fits better: the model whose terminal INL has the smaller RMS (a sine read as a ramp bows). */
export function guessInput(h: Float64Array, bits: number, codeMin: number): { input: AdcInput; reason: AdcReason<'input-sine' | 'input-ramp' | 'input-few-codes'> } {
  if (h.length < 10) return { input: 'ramp', reason: { key: 'input-few-codes', params: { codes: h.length } } };
  const rms = (input: AdcInput): number => {
    try {
      const inl = levelsFor(h, input, bits, codeMin).tr.terminal.inl;
      let s = 0;
      let n = 0;
      for (const v of inl) if (v === v) {
        s += v * v;
        n++;
      }
      return n ? Math.sqrt(s / n) : Infinity;
    } catch {
      return Infinity;
    }
  };
  const ramp = rms('ramp');
  const sine = rms('sine');
  const params = { rampInlLsb: sig3(ramp), sineInlLsb: sig3(sine) };
  return sine < ramp ? { input: 'sine', reason: { key: 'input-sine', params } } : { input: 'ramp', reason: { key: 'input-ramp', params } };
}

/** The whole code density test of a column of codes. */
export function analyseHistogram(values: ArrayLike<number>, ranges: Ranges, settings: AdcSettings): AdcResult {
  const scan = scanCodes(values, ranges);
  const { bits, codeMin } = resolveCodes(scan.lo, scan.hi, settings.bits, settings.codeMin);
  const m = 2 ** bits;
  const { counts, outside } = codeHistogram(values, ranges, codeMin, m);
  const guess = guessInput(counts, bits, codeMin);
  const input = settings.input === 'auto' ? guess.input : settings.input;
  const { tr, hIdeal, inner, sine } = levelsFor(counts, input, bits, codeMin);
  let total = 0;
  let lowestSeen = Infinity;
  let highestSeen = -Infinity;
  for (let k = 0; k < m; k++) if (counts[k] > 0) {
    total += counts[k];
    lowestSeen = Math.min(lowestSeen, codeMin + k);
    highestSeen = Math.max(highestSeen, codeMin + k);
  }
  const clipped = { low: counts[0] > 0, high: counts[m - 1] > 0 };
  const beta99Lsb = input === 'sine' ? Z99 * Math.sqrt((Math.PI * 2 ** (bits - 1)) / total) : Z99 / Math.sqrt(hIdeal);
  const histogram: AdcHistogram = {
    input, inputFrom: settings.input === 'auto' ? 'assumed' : 'typed', inputReason: guess.reason, counts, total, inner, hIdeal,
    lowestSeen, highestSeen, clipped, sine,
    ramp: input === 'ramp' ? { fromLsb: 0.5 - counts[0] / hIdeal, toLsb: m - 1.5 + counts[m - 1] / hIdeal } : null,
    beta99Lsb,
  };
  const dropped: AdcDropped = { nonInteger: scan.nonInteger, outside };
  const notes: AdcReason[] = [];
  if (!clipped.low || !clipped.high) notes.push({ key: 'adc-not-clipped', params: { low: clipped.low ? 0 : 1, high: clipped.high ? 0 : 1, lowest: lowestSeen, highest: highestSeen, codeMin, codeMax: codeMin + m - 1 } });
  if (beta99Lsb > 0.5) notes.push({ key: 'adc-few-samples', params: { beta99Lsb: sig3(beta99Lsb), samples: total } });
  if (tr.missing.length) notes.push({ key: 'adc-missing', params: { count: tr.missing.length } });
  if (scan.nonInteger || outside) notes.push({ key: 'adc-dropped', params: { nonInteger: scan.nonInteger, outside } });
  return { mode: 'histogram', settings: { ...settings, mode: 'histogram', input, bits, codeMin }, histogram, stepped: null, transitions: tr, dropped, notes };
}
