/**
 * Robust statistics on scratch arrays for the INL & DNL analyser's engine (docs/inl-dnl/research-steps.md §3–5).
 * Framework-free; every function works in place on the first `n` entries of a caller's scratch array, so the detector
 * allocates nothing per sample.
 */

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

/** ln Γ(x) for x > 0: shifted up to 15 or more, then Stirling's series to x⁻¹¹ (about 1e-15 relative). */
export function lnGamma(x: number): number {
  let shift = 0;
  let z = x;
  while (z < 15) {
    shift += Math.log(z);
    z += 1;
  }
  const r = 1 / z;
  const r2 = r * r;
  const series = r * (1 / 12 - r2 * (1 / 360 - r2 * (1 / 1260 - r2 * (1 / 1680 - r2 * (1 / 1188 - r2 * (691 / 360360))))));
  return (z - 0.5) * Math.log(z) - z + 0.5 * Math.log(2 * Math.PI) + series - shift;
}

/** Regularised incomplete beta I_x(a, b) by its continued fraction (modified Lentz). */
export function betaInc(a: number, b: number, x: number): number {
  return betaIncL(a, b, x, lnGamma(a + b) - lnGamma(a) - lnGamma(b), lnGamma(b + a) - lnGamma(b) - lnGamma(a));
}

/** betaInc with ln Γ(a+b) − ln Γ(a) − ln Γ(b) given in both orders (`lab`, then `lba` for the swapped call), so a
 *  root search on x with a and b fixed computes them once, with the same bits as betaInc. */
function betaIncL(a: number, b: number, x: number, lab: number, lba: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(lab + a * Math.log(x) + b * Math.log1p(-x));
  if (x > (a + 1) / (a + b + 2)) return 1 - betaIncL(b, a, 1 - x, lba, lab);
  const tiny = 1e-300;
  let f = 1;
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  d = Math.abs(d) < tiny ? 1 / tiny : 1 / d;
  f = d;
  for (let m = 1; m <= 500; m++) {
    for (let half = 0; half < 2; half++) {
      const num = half === 0 ? (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m)) : -((a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
      d = 1 + num * d;
      d = Math.abs(d) < tiny ? 1 / tiny : 1 / d;
      c = 1 + num / c;
      if (Math.abs(c) < tiny) c = tiny;
      f *= c * d;
      if (half === 1 && Math.abs(c * d - 1) < 1e-16) return (front * f) / a;
    }
  }
  return (front * f) / a;
}

/** P(|T| > t) for Student's t with `df` degrees of freedom. */
export function studentTwoSided(t: number, df: number): number {
  return betaInc(df / 2, 0.5, df / (df + t * t));
}

const T975_NORMAL = 1.959963984540054;

/** The 97.5 % point of Student's t (the 95 % two-sided coverage factor) for df ≥ 1 (non-integer allowed); the normal
 *  value above 1e9 degrees of freedom. Cornish–Fisher from 1000 on, below that safeguarded Newton from it; about
 *  1e-13 relative. Remembered per df (an exact key, so the same bits): the tables of a few thousand runs ask for the
 *  same few df values again and again. */
export function studentT975(df: number): number {
  let t = t975Seen.get(df);
  if (t === undefined) {
    if (t975Seen.size >= 4096) t975Seen.clear();
    t975Seen.set(df, (t = t975(df)));
  }
  return t;
}
const t975Seen = new Map<number, number>();

function t975(df: number): number {
  if (!(df < 1e9)) return T975_NORMAL;
  const nu = Math.max(1, df);
  if (nu === 1) return 12.706204736174705;
  const z = T975_NORMAL;
  const z2 = z * z;
  const z3 = z2 * z;
  const z5 = z3 * z2;
  const z7 = z5 * z2;
  const z9 = z7 * z2;
  // Cornish–Fisher to ν⁻⁴: below 1e-15 relative from 1000 degrees of freedom on, the start of Newton's method below.
  let t = z + (z3 + z) / (4 * nu) + (5 * z5 + 16 * z3 + 3 * z) / (96 * nu ** 2) + (3 * z7 + 19 * z5 + 17 * z3 - 15 * z) / (384 * nu ** 3) +
    (79 * z9 + 776 * z7 + 1482 * z5 - 1920 * z3 - 945 * z) / (92160 * nu ** 4);
  if (nu >= 1000) return t;
  let lo = z;
  let hi = 12.706204736174705;
  if (!(t > lo && t < hi)) t = (lo + hi) / 2;
  // studentTwoSided(t, nu) = betaInc(nu / 2, 0.5, …), its ln Γ terms once (the same bits).
  const ha = nu / 2;
  const gh = lnGamma(ha);
  const g5 = lnGamma(ha + 0.5);
  const gq = lnGamma(0.5);
  const lnc = lnGamma((nu + 1) / 2) - gh - 0.5 * Math.log(nu * Math.PI);
  const lab = g5 - gh - gq;
  const lba = g5 - gq - gh;
  for (let it = 0; it < 100; it++) {
    const g = betaIncL(ha, 0.5, nu / (nu + t * t), lab, lba) - 0.05;
    if (g > 0) lo = t;
    else hi = t;
    const pdf = Math.exp(lnc - ((nu + 1) / 2) * Math.log1p((t * t) / nu));
    let next = t + g / (2 * pdf);
    if (!(next > lo && next < hi)) next = (lo + hi) / 2;
    if (Math.abs(next - t) <= 1e-15 * t) return next;
    t = next;
  }
  return t;
}
