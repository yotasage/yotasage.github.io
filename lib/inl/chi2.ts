/**
 * K7 (BL286): the chi-squared distribution for the Allan deviation's confidence intervals, framework-free: the log of
 * the gamma function (Lanczos, g = 7, nine terms: about 1e-15 relative), the regularised lower incomplete gamma P(a, x)
 * (its series below x = a + 1, Lentz's continued fraction for Q = 1 − P above), and the quantile `chi2Ppf(p, df)` for any
 * real df > 0 (Newton steps on P inside a bisection bracket, from the Wilson–Hilferty start). Checked against scipy's
 * `chi2.ppf` (scripts/harness/inl/ref_k7.py) to 1e-9 relative.
 */

const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905,
  -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
];

/** ln Γ(x) for x > 0. */
export function lnGamma(x: number): number {
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lnGamma(1 - x);
  const z = x - 1;
  let a = LANCZOS[0];
  const t = z + 7.5;
  for (let i = 1; i < 9; i++) a += LANCZOS[i] / (z + i);
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(a);
}

const EPS = 1e-16;
const TINY = 1e-300;

/** Regularised lower incomplete gamma P(a, x), a > 0, x ≥ 0. */
export function gammaP(a: number, x: number): number {
  if (!(x > 0)) return 0;
  if (x === Infinity) return 1;
  const front = Math.exp(-x + a * Math.log(x) - lnGamma(a));
  if (x < a + 1) {
    let ap = a;
    let del = 1 / a;
    let sum = del;
    for (let n = 0; n < 100000; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * EPS) break;
    }
    return Math.min(1, sum * front);
  }
  let b = x + 1 - a;
  let c = 1 / TINY;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 100000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < TINY) d = TINY;
    c = b + an / c;
    if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return Math.max(0, 1 - front * h);
}

/** The chi-squared CDF with df degrees of freedom. */
export function chi2Cdf(x: number, df: number): number {
  return gammaP(df / 2, x / 2);
}

/** The standard normal quantile (Acklam's rational approximation, about 1e-9; only a start here). */
function normalPpf(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  if (p < lo) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - lo) return -normalPpf(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/** The p quantile of chi-squared with df > 0 degrees of freedom (NaN outside 0 < p < 1 or for df ≤ 0). */
export function chi2Ppf(p: number, df: number): number {
  if (!(p > 0 && p < 1) || !(df > 0) || !Number.isFinite(df)) return NaN;
  const a = df / 2;
  const lg = lnGamma(a);
  // Wilson–Hilferty start, kept positive.
  const z = normalPpf(p);
  const h = 2 / (9 * df);
  let x = df * Math.pow(Math.max(1e-3, 1 - h + z * Math.sqrt(h)), 3);
  let lo = 0;
  let hi = Infinity;
  for (let it = 0; it < 200; it++) {
    const f = chi2Cdf(x, df) - p;
    if (f === 0) return x;
    if (f < 0) lo = x;
    else hi = x;
    // The density of chi-squared at x.
    const pdf = Math.exp((a - 1) * Math.log(x / 2) - x / 2 - lg) / 2;
    let nx = pdf > 0 && Number.isFinite(pdf) ? x - f / pdf : NaN;
    if (Math.abs(nx - x) <= 1e-14 * x) return nx;
    if (!(nx > lo && nx < hi)) nx = hi === Infinity ? Math.max(2 * x, lo + 1) : (lo + hi) / 2;
    x = nx;
    if (hi - lo <= 1e-15 * x) return x;
  }
  return x;
}
