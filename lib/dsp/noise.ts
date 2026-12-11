// Noise-floor statistics of one-sided power spectra (docs/fft/notes-A2a.md §2 and §5, D11): the χ² median factor,
// Welch's degrees of freedom, medians by selection and the spur rule's false-alarm threshold. Framework-free: the FFT
// tool's metrics (lib/dsp/metrics.ts) and later the plotter call these with plain arrays.

/** Bins of the spur rule's local floor window (D11). */
export const SPUR_WINDOW = 513;
/** False alarms of the spur rule: probability of one false spur per record (D11). */
export const SPUR_FALSE_ALARM = 1e-3;

/**
 * c(ν): the median of χ²_ν / ν, so that median / c(ν) estimates the mean of a bin. ln 2 for one periodogram (ν = 2);
 * Wilson–Hilferty's (1 − 2/(9ν))³ above (notes-A2a §2: within 0.02 dB of the measured ratio at K = 4…64).
 */
export function medianFactor(nu: number): number {
  if (!(nu > 2)) return Math.LN2;
  const a = 1 - 2 / (9 * nu);
  return a * a * a;
}

/** Σ w[n] w[n + s] / Σ w[n]² (Harris eq. 19 at a shift of s samples). */
export function shiftCorrelation(w: ArrayLike<number>, shift: number): number {
  const m = w.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < m; i++) {
    const v = w[i];
    den += v * v;
    if (i + shift < m) num += v * w[i + shift];
  }
  return den > 0 ? num / den : 0;
}

/**
 * Degrees of freedom of a bin of a Welch average: ν = 2·K_eff with K_eff = K / (1 + 2 Σ_{j=1}^{K−1} (1 − j/K) ρ(j)²),
 * ρ(j) the window's correlation at a shift of j hops (notes-A2a §2). One segment: ν = 2.
 */
export function welchDof(w: ArrayLike<number>, segments: number, hop: number): number {
  const k = Math.max(1, Math.floor(segments));
  if (k <= 1 || !(hop > 0)) return 2;
  let s = 0;
  for (let j = 1; j < k; j++) {
    const shift = j * hop;
    if (shift >= w.length) break;
    const r = shiftCorrelation(w, shift);
    s += (1 - j / k) * r * r;
  }
  return (2 * k) / (1 + 2 * s);
}

/** The k-th smallest (0-based) of a[0 … len) by Hoare's selection; reorders a in place. */
export function selectInPlace(a: Float64Array, len: number, k: number): number {
  let lo = 0;
  let hi = len - 1;
  while (hi > lo) {
    // Median of three as the pivot keeps sorted runs fast.
    const mid = (lo + hi) >> 1;
    let x = a[lo];
    let y = a[mid];
    let z = a[hi];
    if (x > y) [x, y] = [y, x];
    if (y > z) [y, z] = [z, y];
    if (x > y) [x, y] = [y, x];
    const pivot = y;
    let i = lo;
    let j = hi;
    while (i <= j) {
      while (a[i] < pivot) i++;
      while (a[j] > pivot) j--;
      if (i <= j) {
        const t = a[i];
        a[i] = a[j];
        a[j] = t;
        i++;
        j--;
      }
    }
    if (k <= j) hi = j;
    else if (k >= i) lo = i;
    else return a[k];
  }
  return a[k];
}

/** Median of a[0 … len) (the mean of the two middle values for an even count); reorders a in place. */
export function medianInPlace(a: Float64Array, len: number): number {
  if (len <= 0) return NaN;
  const k = len >> 1;
  const upper = selectInPlace(a, len, k);
  if (len & 1) return upper;
  let lower = -Infinity;
  for (let i = 0; i < k; i++) if (a[i] > lower) lower = a[i];
  return 0.5 * (lower + upper);
}

/** P(χ²_ν > x) for an even ν: Σ_{j<ν/2} e^{−x/2} (x/2)^j / j!. */
export function chi2SurvivalEven(x: number, nu: number): number {
  if (!(x > 0)) return 1;
  const half = x / 2;
  const terms = Math.max(1, Math.round(nu / 2));
  let term = Math.exp(-half);
  let sum = term;
  for (let j = 1; j < terms; j++) {
    term *= half / j;
    sum += term;
  }
  return Math.min(1, sum);
}

/** The x with P(χ²_ν > x) = p, ν rounded to an even number ≥ 2, by bisection. */
export function chi2InverseSurvival(p: number, nu: number): number {
  const nuE = Math.max(2, 2 * Math.round(nu / 2));
  if (nuE === 2) return -2 * Math.log(Math.max(1e-300, p));
  let lo = 0;
  let hi = nuE;
  while (chi2SurvivalEven(hi, nuE) > p) hi *= 2;
  for (let i = 0; i < 200 && hi - lo > 1e-12 * hi; i++) {
    const mid = 0.5 * (lo + hi);
    if (chi2SurvivalEven(mid, nuE) > p) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/**
 * The spur rule's factor q (D11): a bin is a spur candidate when P > q·floor_loc. q = t·(1 + 3·1.44·√(ENBW/513)) with
 * t the χ²_ν/ν level exceeded with probability p = 0.001/M_U (−ln p for ν = 2); the second factor covers the local
 * floor's own error.
 */
export function spurThreshold(nu: number, unclaimedBins: number, enbwBins: number, windowBins = SPUR_WINDOW): number {
  const p = SPUR_FALSE_ALARM / Math.max(1, unclaimedBins);
  const nuE = Math.max(2, 2 * Math.round(nu / 2));
  const t = chi2InverseSurvival(p, nuE) / nuE;
  return t * (1 + 3 * 1.44 * Math.sqrt(Math.max(1, enbwBins) / Math.max(1, windowBins)));
}
