/**
 * Robust statistics on scratch arrays for the INL & DNL analyser's engine (docs/inl-dnl/research-steps.md §3–5).
 * Framework-free; every function works in place on the first `n` entries of a caller's scratch array, so the detector
 * allocates nothing per sample.
 */

import { t975Table } from './t975';

/** The `k`-th smallest of `a[0 … n)` (0-based), by quickselect; reorders `a[0 … n)`. NaN-free input. */
export function select(a: Float64Array, n: number, k: number): number {
  let lo = 0;
  let hi = n - 1;
  while (hi > lo) {
    // Median of three as the pivot.
    const mid = (lo + hi) >> 1;
    let p0 = a[lo];
    let p1 = a[mid];
    let p2 = a[hi];
    if (p0 > p1) { const t = p0; p0 = p1; p1 = t; }
    if (p1 > p2) { p1 = p2; }
    if (p0 > p1) { p1 = p0; }
    const pivot = p1;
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

/** Math.min/Math.max over a list of any length (a spread of a few hundred thousand values overflows the stack); NaN if
 *  any value is NaN, ±Infinity for an empty list, as Math.min/max. */
export function minOf(a: ArrayLike<number>): number {
  let m = Infinity;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== a[i]) return NaN;
    if (a[i] < m) m = a[i];
  }
  return m;
}
export function maxOf(a: ArrayLike<number>): number {
  let m = -Infinity;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== a[i]) return NaN;
    if (a[i] > m) m = a[i];
  }
  return m;
}

/** Median of `a[0 … n)` (mean of the two middle values for even n); reorders `a`. NaN for n = 0. */
export function median(a: Float64Array, n: number): number {
  if (n <= 0) return NaN;
  const h = n >> 1;
  const upper = select(a, n, h);
  if (n & 1) return upper;
  // The lower middle is the largest of a[0 … h) after the selection.
  let lower = a[0];
  for (let i = 1; i < h; i++) if (a[i] > lower) lower = a[i];
  return (lower + upper) / 2;
}

/** The `q`-quantile (0…1) of `a[0 … n)` by the nearest rank; reorders `a`. */
export function quantile(a: Float64Array, n: number, q: number): number {
  if (n <= 0) return NaN;
  return select(a, n, Math.min(n - 1, Math.max(0, Math.round(q * (n - 1)))));
}

/** Median of `x[from … to)` through `scratch` (length ≥ to − from). */
export function medianOfRange(x: ArrayLike<number>, from: number, to: number, scratch: Float64Array): number {
  const n = to - from;
  for (let i = 0; i < n; i++) scratch[i] = x[from + i];
  return median(scratch, n);
}

/**
 * Median and robust σ (1.4826 · MAD) of `a[0 … n)`; `a` is overwritten with the absolute deviations. When the MAD is
 * zero (readings quantised coarser than their noise), σ falls back to 1.2533 · the mean absolute deviation.
 */
export function medianSigma(a: Float64Array, n: number): { median: number; sigma: number } {
  const m = median(a, n);
  let sumAbs = 0;
  for (let i = 0; i < n; i++) {
    const d = Math.abs(a[i] - m);
    a[i] = d;
    sumAbs += d;
  }
  let s = 1.4826 * median(a, n);
  if (!(s > 0) && n > 0) s = (1.2533 * sumAbs) / n;
  return { median: m, sigma: s };
}

// ── Student t (D23: 95 % coverage factors with few degrees of freedom) ──────────────────────────────────────────────

const T975_NORMAL = 1.959963984540054;
const T975_DF1 = 12.706204736174705;

/** The 97.5 % point of Student's t (the 95 % two-sided coverage factor) for df ≥ 1 (non-integer allowed; below 1 as 1);
 *  the normal value from 1e9 degrees of freedom on and for NaN. Piecewise polynomials in 1/df (lib/inl/t975.ts, BL513):
 *  within 5e-16 relative (3 ulp) of a 50-digit reference, decreasing in df, about 11 ns a call. */
export function studentT975(df: number): number {
  if (!(df < 1e9)) return T975_NORMAL;
  if (df <= 1) return T975_DF1;
  return t975Table(df);
}
