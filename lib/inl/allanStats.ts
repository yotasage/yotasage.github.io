/**
 * K7 (BL286): the Allan deviation's uncertainty and the steps stage's clipping on a series, framework-free.
 *
 * - **Clipping** (`allanClip`): the steps stage's rule for a visit's mean (steps.ts) on the series itself: two rounds
 *   of median ± clipSigma·σ_r (σ_r = 1.4826·MAD, lib/inl/robust.ts `medianSigma`), the second on the readings the
 *   first kept. Readings beyond it are counted (`beyond`); left out only when asked (`clip`), as gaps.
 * - **Gaps** (`allanCurveKept`): a reading left out is a gap; the overlapping Allan variance takes only the terms whose
 *   2m readings hold no gap (as Stable32 does with gaps), divided by their count; the batch means only the batches of
 *   m without a gap; σ over the kept readings. With no gap it is lib/inl/allanCore.ts `allanCurve` to the last bit.
 * - **Noise type** (`allanNoiseId`): per averaging factor m the power-law exponent α of the readings' spectrum
 *   (S(f) ∝ f^α: 2 and 1 for noise like white and flicker phase, 0 white, −1 flicker, −2 random walk), by the lag-1
 *   autocorrelation of the non-overlapping m-averages (Riley and Greenhall 2004, frequency data; dmax 2): r1 of the
 *   averages (mean removed), δ = r1/(1 + r1); while δ ≥ 0.25 and d < 2 the averages are differenced (d + 1);
 *   α = −round(2δ) − 2d, held to [−2, 2]. It needs `NOISE_ID_MIN` averages; larger m take the α of the largest m
 *   identified (white when none is).
 * - **Degrees of freedom** (`allanEdf`): the overlapping Allan variance's equivalent degrees of freedom by noise type,
 *   NIST SP 1065 (Riley 2008) Table 5, with N the phase points (readings + 1) and m the averaging factor.
 * - **Bounds**: the Allan variance times edf over the chi-squared quantiles: σ·√(edf/χ²(1 − (1 − p)/2)) …
 *   σ·√(edf/χ²((1 − p)/2)), p = 0.95 (lib/inl/chi2.ts).
 * Sources not in references.bib (K7 notes): NIST SP 1065 (Riley 2008), Riley and Greenhall 2004 (PTTI).
 */
import { chi2Ppf } from './chi2';
import { medianSigma } from './robust';

/** Averages needed to identify the noise type at an averaging factor. */
export const NOISE_ID_MIN = 32;

/** Which readings of y the steps stage's clipping keeps (1) and how many it would leave out. */
export function allanClip(y: ArrayLike<number>, clipSigma: number): { keep: Uint8Array; beyond: number } {
  const n = y.length;
  const keep = new Uint8Array(n).fill(1);
  if (!(clipSigma > 0) || n < 3) return { keep, beyond: 0 };
  const work = new Float64Array(n);
  for (let i = 0; i < n; i++) work[i] = y[i];
  const r1 = medianSigma(work, n);
  let k = 0;
  for (let i = 0; i < n; i++) if (Math.abs(y[i] - r1.median) <= clipSigma * r1.sigma) work[k++] = y[i];
  const r2 = k ? medianSigma(work, k) : r1;
  const lim = clipSigma * r2.sigma;
  let beyond = 0;
  for (let i = 0; i < n; i++) {
    if (!(Math.abs(y[i] - r2.median) <= lim)) {
      keep[i] = 0;
      beyond++;
    }
  }
  return { keep, beyond };
}

export interface AllanKept {
  sigma: number;
  adev: Float64Array;
  bmSe: Float64Array;
  bmRatio: Float64Array;
  /** Allan terms used per m (N − 2m + 1 without gaps) and the kept readings. */
  terms: Float64Array;
  kept: number;
}

/** The overlapping Allan deviation and batch means of y without the readings `keep` leaves out (see the header). */
export function allanCurveKept(y: ArrayLike<number>, keep: Uint8Array | null, ms: ArrayLike<number>): AllanKept {
  const n = y.length;
  let mean = 0;
  let kept = 0;
  for (let i = 0; i < n; i++) {
    if (keep && !keep[i]) continue;
    mean += y[i];
    kept++;
  }
  mean /= kept;
  const x = new Float64Array(n + 1);
  const g = new Int32Array(n + 1);
  let ss = 0;
  for (let i = 0; i < n; i++) {
    const out = keep !== null && !keep[i];
    const d = out ? 0 : y[i] - mean;
    x[i + 1] = x[i] + d;
    g[i + 1] = g[i] + (out ? 1 : 0);
    ss += d * d;
  }
  const sigma = Math.sqrt(ss / (kept - 1));
  const white = sigma / Math.sqrt(kept);
  const adev = new Float64Array(ms.length);
  const bmSe = new Float64Array(ms.length);
  const bmRatio = new Float64Array(ms.length);
  const terms = new Float64Array(ms.length);
  for (let q = 0; q < ms.length; q++) {
    const m = ms[q];
    let acc = 0;
    let count = 0;
    for (let j = 0; j + 2 * m <= n; j++) {
      if (g[j + 2 * m] !== g[j]) continue;
      const d = x[j + 2 * m] - 2 * x[j + m] + x[j];
      acc += d * d;
      count++;
    }
    terms[q] = count;
    adev[q] = count ? Math.sqrt(acc / (2 * m * m * count)) : NaN;
    const nb = Math.floor(n / m);
    let b = 0;
    let s1 = 0;
    for (let j = 0; j < nb; j++) {
      if (g[(j + 1) * m] !== g[j * m]) continue;
      s1 += (x[(j + 1) * m] - x[j * m]) / m;
      b++;
    }
    if (b >= 2) {
      const bm = s1 / b;
      let s2 = 0;
      for (let j = 0; j < nb; j++) if (g[(j + 1) * m] === g[j * m]) s2 += ((x[(j + 1) * m] - x[j * m]) / m - bm) ** 2;
      bmSe[q] = Math.sqrt(s2 / (b - 1) / b);
      bmRatio[q] = bmSe[q] / white;
    } else {
      bmSe[q] = NaN;
      bmRatio[q] = NaN;
    }
  }
  return { sigma, adev, bmSe, bmRatio, terms, kept };
}

/** Lag-1 autocorrelation of a[0..n) about its mean. */
function lag1(a: Float64Array, n: number): number {
  let mu = 0;
  for (let i = 0; i < n; i++) mu += a[i];
  mu /= n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    const d = a[i] - mu;
    den += d * d;
    if (i + 1 < n) num += d * (a[i + 1] - mu);
  }
  return den > 0 ? num / den : 0;
}

/** α for one set of averages (Riley and Greenhall's loop for frequency data, dmax 2), or NaN with too few. */
export function noiseAlphaOf(avg: Float64Array, n: number): number {
  if (n < NOISE_ID_MIN) return NaN;
  const a = avg.slice(0, n);
  let len = n;
  for (let d = 0; ; d++) {
    const r1 = lag1(a, len);
    const delta = r1 / (1 + r1);
    if (delta < 0.25 || d >= 2 || len < 4) {
      const alpha = -Math.round(2 * delta) - 2 * d;
      return Math.max(-2, Math.min(2, alpha)) || 0;
    }
    for (let i = 0; i + 1 < len; i++) a[i] = a[i + 1] - a[i];
    len--;
  }
}

/** The noise type α per m (see the header); gaps (`keep` 0) leave their averages out. */
export function allanNoiseId(y: ArrayLike<number>, keep: Uint8Array | null, ms: ArrayLike<number>): Int8Array {
  const n = y.length;
  const x = new Float64Array(n + 1);
  const g = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) {
    const out = keep !== null && !keep[i];
    x[i + 1] = x[i] + (out ? 0 : y[i]);
    g[i + 1] = g[i] + (out ? 1 : 0);
  }
  const alpha = new Int8Array(ms.length);
  let last = 0;
  const avg = new Float64Array(n);
  for (let q = 0; q < ms.length; q++) {
    const m = ms[q];
    let k = 0;
    for (let j = 0; (j + 1) * m <= n; j++) if (g[(j + 1) * m] === g[j * m]) avg[k++] = (x[(j + 1) * m] - x[j * m]) / m;
    const a = noiseAlphaOf(avg, k);
    if (Number.isFinite(a)) last = a;
    alpha[q] = last;
  }
  return alpha;
}

/** Equivalent degrees of freedom of the overlapping Allan variance (NIST SP 1065 Table 5); N phase points. */
export function allanEdf(N: number, m: number, alpha: number): number {
  let edf: number;
  switch (alpha) {
    case 2:
      edf = ((N + 1) * (N - 2 * m)) / (2 * (N - m));
      break;
    case 1:
      edf = Math.exp(Math.sqrt(Math.log((N - 1) / (2 * m)) * Math.log(((2 * m + 1) * (N - 1)) / 4)));
      break;
    case 0:
      edf = ((3 * (N - 1)) / (2 * m) - (2 * (N - 2)) / N) * ((4 * m * m) / (4 * m * m + 5));
      break;
    case -1:
      edf = m === 1 ? (2 * (N - 2) ** 2) / (2.3 * N - 4.9) : (5 * N * N) / (4 * m * (N + 3 * m));
      break;
    default:
      edf = ((N - 2) / (m * (N - 3) ** 2)) * ((N - 1) ** 2 - 3 * m * (N - 1) + 4 * m * m);
  }
  return edf > 0 && Number.isFinite(edf) ? edf : NaN;
}

export interface AllanCi {
  /** Noise type per m (α of S(f) ∝ f^α), the equivalent degrees of freedom and the bounds of the Allan deviation (V). */
  alpha: Int8Array;
  edf: Float64Array;
  lo: Float64Array;
  hi: Float64Array;
  /** The bounds' coverage (0.95). */
  level: number;
  /** Readings beyond the steps stage's clipping on the series, and whether they were left out (`clipSigma` used). */
  beyond: number;
  clipped: boolean;
  clipSigma: number;
}

/** The bounds of `adev` at the factors `ms` with the noise types `alpha`; `terms` the Allan terms used per m. */
export function allanBounds(adev: ArrayLike<number>, ms: ArrayLike<number>, alpha: Int8Array, terms: ArrayLike<number>, level = 0.95): { edf: Float64Array; lo: Float64Array; hi: Float64Array } {
  const k = ms.length;
  const edf = new Float64Array(k);
  const lo = new Float64Array(k);
  const hi = new Float64Array(k);
  const tail = (1 - level) / 2;
  for (let q = 0; q < k; q++) {
    const m = ms[q];
    // Phase points: the terms plus 2m (N + 1 for a series of N readings without gaps).
    const e = allanEdf(terms[q] + 2 * m, m, alpha[q]);
    edf[q] = e;
    lo[q] = adev[q] * Math.sqrt(e / chi2Ppf(1 - tail, e));
    hi[q] = adev[q] * Math.sqrt(e / chi2Ppf(tail, e));
  }
  return { edf, lo, hi };
}
