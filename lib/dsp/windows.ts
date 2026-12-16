// Periodic (DFT-even) windows equal to scipy.signal.get_window(..., fftbins=True) (D4; E1, E9). Framework-free.
// A periodic window of length N is scipy's symmetric window of N + 1 points without its last point. Windows are kept
// by kind, parameter and length, so a caller gets the same array again: never write into it.

import { CHEBYSHEV_DB, GAUSSIAN_SIGMA, KAISER_BETA, TUKEY_ALPHA, clampTo } from './limits';
import { fftComplex } from './fft';

const TWO_PI = 2 * Math.PI;

/** The windows the engine makes. */
export type WindowKind =
  | 'rectangular'
  | 'hann'
  | 'hamming'
  | 'blackman'
  | 'blackman-harris'
  | 'nuttall'
  | 'flattop'
  | 'kaiser'
  | 'chebyshev'
  | 'gaussian'
  | 'tukey'
  | 'bartlett'
  | 'welch';

export interface WindowParams {
  kaiserBeta: number;
  chebyshevDb: number;
  gaussianSigma: number;
  tukeyAlpha: number;
}

export const DEFAULT_WINDOW_PARAMS: WindowParams = {
  kaiserBeta: 14,
  chebyshevDb: 100,
  gaussianSigma: 0.4,
  tukeyAlpha: 0.5,
};

export const WINDOW_CATALOGUE: readonly { id: WindowKind; label: string }[] = [
  { id: 'rectangular', label: 'Rectangular (Dirichlet)' },
  { id: 'hann', label: 'Hann' },
  { id: 'hamming', label: 'Hamming' },
  { id: 'blackman', label: 'Blackman' },
  { id: 'blackman-harris', label: '4-term Blackman–Harris' },
  { id: 'nuttall', label: '4-term Nuttall' },
  { id: 'flattop', label: 'Flat-Top (ISO 18431)' },
  { id: 'kaiser', label: 'Kaiser (β)' },
  { id: 'chebyshev', label: 'Dolph–Chebyshev (dB)' },
  { id: 'gaussian', label: 'Gaussian (σ)' },
  { id: 'tukey', label: 'Tukey (α)' },
  { id: 'bartlett', label: 'Bartlett (Triangular)' },
  { id: 'welch', label: 'Welch (Parabolic)' },
];

export const WINDOW_OPTIONS: readonly WindowKind[] = WINDOW_CATALOGUE.map((w) => w.id);

/**
 * Modified Bessel function of the first kind, order 0, by its power series Σ ((x/2)^k / k!)²: every term is positive,
 * so the sum is exact to a few units in the last place for the |x| ≤ 30 the Kaiser window uses (E9).
 */
export function besselI0(x: number): number {
  const q = (x * x) / 4;
  let term = 1;
  let sum = 1;
  for (let k = 1; k < 1000; k++) {
    term *= q / (k * k);
    sum += term;
    if (term < sum * 1e-17) break;
  }
  return sum;
}

/** scipy's symmetric Dolph–Chebyshev window of m points (signal.windows.chebwin(m, at, sym=True)). */
function chebwinSymmetric(m: number, at: number): Float64Array {
  const order = m - 1;
  const beta = Math.cosh(Math.acosh(Math.pow(10, Math.abs(at) / 20)) / order);
  const pRe = new Float64Array(m);
  const pIm = new Float64Array(m);
  const sign = m % 2 === 1 ? 1 : -1;
  for (let k = 0; k < m; k++) {
    const x = beta * Math.cos((Math.PI * k) / m);
    let p: number;
    if (x > 1) p = Math.cosh(order * Math.acosh(x));
    else if (x < -1) p = sign * Math.cosh(order * Math.acosh(-x));
    else p = Math.cos(order * Math.acos(x));
    if (m % 2 === 1) pRe[k] = p;
    else {
      const a = (Math.PI * k) / m;
      pRe[k] = p * Math.cos(a);
      pIm[k] = p * Math.sin(a);
    }
  }
  const t = fftComplex(pRe, pIm, false).re;
  const w = new Float64Array(m);
  if (m % 2 === 1) {
    // [t[n−1], ..., t[1], t[0], ..., t[n−1]], n = (m + 1) / 2
    const n = (m + 1) / 2;
    for (let i = 0; i < n - 1; i++) w[i] = t[n - 1 - i];
    for (let j = 0; j < n; j++) w[n - 1 + j] = t[j];
  } else {
    // [t[n−1], ..., t[1], t[1], ..., t[n−1]], n = m / 2 + 1
    const n = m / 2 + 1;
    for (let i = 0; i < n - 1; i++) w[i] = t[n - 1 - i];
    for (let j = 1; j < n; j++) w[n - 2 + j] = t[j];
  }
  let max = -Infinity;
  for (let i = 0; i < m; i++) if (w[i] > max) max = w[i];
  for (let i = 0; i < m; i++) w[i] /= max;
  return w;
}

/**
 * The coefficients a₀ … a_m of each made periodic cosine-sum window, w[i] = Σ (−1)^k a_k cos(2πki/N) (P1b): its DFT is
 * N·a₀ at bin 0 and (−1)^k N·a_k/2 at bins ±k, which lib/dsp/metrics.ts takes instead of an FFT of the window.
 */
const cosineTerms = new WeakMap<Float64Array, readonly number[]>();

/** The cosine-sum coefficients of a window this module made (hann, hamming, blackman, blackman-harris, nuttall, flattop), else null. */
export function cosineSumTerms(w: Float64Array): readonly number[] | null {
  return cosineTerms.get(w) ?? null;
}

function cosineSum(w: Float64Array, a: readonly number[]): void {
  cosineTerms.set(w, a);
  // P1b: one cosine a sample, its multiples by the Chebyshev recurrence cos kp = 2 cos p cos (k−1)p − cos (k−2)p
  // (within a few ulp for k ≤ 4), and the periodic window's symmetry w[n − i] = w[i]: a 2^20 Blackman–Harris in
  // 4 ms instead of 45.
  const n = w.length;
  const m = a.length;
  const half = n >> 1;
  for (let i = 0; i <= half; i++) {
    const c = Math.cos((TWO_PI * i) / n);
    const c2 = 2 * c;
    let prev = 1;
    let cur = c;
    let v = a[0];
    let sign = -1;
    for (let k = 1; k < m; k++, sign = -sign) {
      v += sign * a[k] * cur;
      const next = c2 * cur - prev;
      prev = cur;
      cur = next;
    }
    w[i] = v;
    if (i > 0) w[n - i] = v;
  }
}

function makeWindow(kind: WindowKind, n: number, params: WindowParams): Float64Array {
  const w = new Float64Array(n);
  if (n <= 0) return w;
  if (n === 1) {
    w[0] = 1;
    return w;
  }
  switch (kind) {
    case 'rectangular':
      w.fill(1);
      return w;
    case 'hann':
      for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((TWO_PI * i) / n);
      cosineTerms.set(w, [0.5, 0.5]);
      return w;
    case 'hamming':
      for (let i = 0; i < n; i++) w[i] = 0.54 - 0.46 * Math.cos((TWO_PI * i) / n);
      cosineTerms.set(w, [0.54, 0.46]);
      return w;
    case 'blackman':
      for (let i = 0; i < n; i++) {
        const p = (TWO_PI * i) / n;
        w[i] = 0.42 - 0.5 * Math.cos(p) + 0.08 * Math.cos(2 * p);
      }
      cosineTerms.set(w, [0.42, 0.5, 0.08]);
      return w;
    case 'blackman-harris':
      // 4-term minimum Blackman–Harris (Harris 1978, −92 dB sidelobes)
      cosineSum(w, [0.35875, 0.48829, 0.14128, 0.01168]);
      return w;
    case 'nuttall':
      // 4-term Nuttall (−98 dB sidelobes; scipy's nuttall)
      cosineSum(w, [0.3635819, 0.4891775, 0.1365995, 0.0106411]);
      return w;
    case 'flattop':
      // ISO 18431-2 / scipy 5-term flat-top window (< 0.01 dB scalloping loss)
      cosineSum(w, [0.21557895, 0.41663158, 0.277263158, 0.083578947, 0.006947368]);
      return w;
    case 'kaiser': {
      const beta = clampTo(params.kaiserBeta, KAISER_BETA);
      const denom = besselI0(beta);
      const half = n / 2;
      for (let i = 0; i < n; i++) {
        const r = (i - half) / half;
        w[i] = besselI0(beta * Math.sqrt(Math.max(0, 1 - r * r))) / denom;
      }
      return w;
    }
    case 'chebyshev':
      // E1: scipy builds the periodic window as the symmetric one of N + 1 points without its last point.
      w.set(chebwinSymmetric(n + 1, clampTo(params.chebyshevDb, CHEBYSHEV_DB)).subarray(0, n));
      return w;
    case 'gaussian': {
      const sigma = clampTo(params.gaussianSigma, GAUSSIAN_SIGMA);
      const half = n / 2;
      for (let i = 0; i < n; i++) {
        const r = (i - half) / (sigma * half);
        w[i] = Math.exp(-0.5 * r * r);
      }
      return w;
    }
    case 'tukey': {
      const alpha = clampTo(params.tukeyAlpha, TUKEY_ALPHA);
      if (alpha <= 0) {
        w.fill(1);
        return w;
      }
      const edge = (alpha * n) / 2;
      for (let i = 0; i < n; i++) {
        if (i < edge) w[i] = 0.5 * (1 - Math.cos((Math.PI * i) / edge));
        else if (i > n - edge) w[i] = 0.5 * (1 - Math.cos((Math.PI * (n - i)) / edge));
        else w[i] = 1;
      }
      return w;
    }
    case 'bartlett': {
      const half = n / 2;
      for (let i = 0; i < n; i++) w[i] = 1 - Math.abs((i - half) / half);
      return w;
    }
    case 'welch': {
      const half = n / 2;
      for (let i = 0; i < n; i++) {
        const r = (i - half) / half;
        w[i] = 1 - r * r;
      }
      return w;
    }
  }
}

/** The one parameter a kind reads (as a key part). */
/** The one parameter that shapes a window of `kind` (clamped as it is made), or empty for the fixed windows. */
export function paramOf(kind: WindowKind, p: WindowParams): number | string {
  if (kind === 'kaiser') return clampTo(p.kaiserBeta, KAISER_BETA);
  if (kind === 'chebyshev') return clampTo(p.chebyshevDb, CHEBYSHEV_DB);
  if (kind === 'gaussian') return clampTo(p.gaussianSigma, GAUSSIAN_SIGMA);
  if (kind === 'tukey') return clampTo(p.tukeyAlpha, TUKEY_ALPHA);
  return '';
}

/** Windows kept: the last 8, each at most 2^21 points (16 MB). */
const CACHE_MAX = 8;
const CACHE_LEN_MAX = 1 << 21;
const cache = new Map<string, Float64Array>();

/**
 * The periodic (DFT-even) window of length n, equal to scipy.signal.get_window(..., n, fftbins=True). The array is
 * shared with later callers asking for the same window: read it, never write into it.
 */
export function generateWindow(kind: WindowKind, n: number, params: WindowParams = DEFAULT_WINDOW_PARAMS): Float64Array {
  if (n > CACHE_LEN_MAX) return makeWindow(kind, n, params);
  const key = `${kind}|${paramOf(kind, params)}|${n}`;
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const w = makeWindow(kind, n, params);
  cache.set(key, w);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
  return w;
}
