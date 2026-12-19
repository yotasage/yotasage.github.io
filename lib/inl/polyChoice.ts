/**
 * K7 (BL287): a polynomial INL weighted by each code's INL uncertainty, with its order chosen, framework-free.
 *
 * The chosen line's INL y (LSB) at x = (code − centre)/half ∈ [−1, 1] (arch.ts `polyInl`'s scale) is fitted by weighted
 * least squares, weights 1/u² from each code's standard uncertainty `inlU` (codes with u = 0, the terminal line's ends,
 * hold no information and are left out; the covariance between codes is not used), by Householder QR. Degrees 1 …
 * `maxDegree`; with `endpoints` the polynomial is (x² − 1)·q(x), zero at both end codes as the terminal line is, degree
 * d then having d − 1 coefficients (degree 1 is the zero polynomial). χ²_d = Σ w·r².
 * - **F-test** (the default): from the top degree down, a degree's added coefficient stays when
 *   F = (χ²_{d−1} − χ²_d) / (χ²_d / (n − p_d)) exceeds F(0.95; 1, n − p_d) = t(0.975; n − p_d)² (lib/inl/studentT.ts);
 *   the first that stays is the order (backward elimination, so an odd shape after an even term is kept).
 * - **AICc**: n·ln(χ²_d/n) + 2k + 2k(k + 1)/(n − k − 1), k = p_d + 1 (the scale estimated); the smallest wins.
 * Both are reported per degree. Coefficients are in powers of x (as `PolyFit.coef`), `explained` = 1 − √(χ²_d/χ²_0)
 * with χ²_0 = Σ w·y², and the reduced χ² = χ²_d/(n − p_d) says whether the bars cover the INL's departure from it.
 */
import type { LinearityTable } from './linearityTypes';
import { studentT975 } from './studentT';

export interface PolyChoiceSettings {
  maxDegree: number;
  select: 'ftest' | 'aic';
  endpoints: boolean;
}

export const DEFAULT_POLY_CHOICE: Readonly<PolyChoiceSettings> = Object.freeze({ maxDegree: 5, select: 'ftest', endpoints: false });

export interface PolyDegree {
  degree: number;
  /** Free coefficients, χ², its degrees of freedom n − p, the F statistic against degree − 1 and its 95 % point. */
  p: number;
  chi2: number;
  dof: number;
  f: number;
  fCrit: number;
  aicc: number;
  /** In powers of x, degree + 1 of them. */
  coef: number[];
}

export interface PolyChoice {
  settings: PolyChoiceSettings;
  /** The chosen order and its fit. */
  degree: number;
  coef: number[];
  centre: number;
  half: number;
  /** Codes fitted (u > 0 and finite) and every degree tried. */
  n: number;
  degrees: PolyDegree[];
  reducedChi2: number;
  explained: number;
  /** Residual INL per level (LSB; NaN where not fitted), its RMS over the fitted codes. */
  residual: Float64Array;
  rmsResidual: number;
}

/** Weighted least squares by Householder QR of the n × p matrix a (row-major, already weighted) against b. */
function qrSolve(a: Float64Array, b: Float64Array, n: number, p: number): number[] | null {
  const A = a.slice();
  const y = b.slice();
  for (let k = 0; k < p; k++) {
    let norm = 0;
    for (let i = k; i < n; i++) norm += A[i * p + k] ** 2;
    norm = Math.sqrt(norm);
    if (!(norm > 0)) return null;
    const alpha = A[k * p + k] > 0 ? -norm : norm;
    const v0 = A[k * p + k] - alpha;
    // v = (v0, A[k+1..n-1, k]); H = I − 2vvᵀ/vᵀv.
    let vv = v0 * v0;
    for (let i = k + 1; i < n; i++) vv += A[i * p + k] ** 2;
    const vk = (i: number) => (i === k ? v0 : A[i * p + k]);
    for (let j = k + 1; j < p; j++) {
      let s = 0;
      for (let i = k; i < n; i++) s += vk(i) * A[i * p + j];
      const f = (2 * s) / vv;
      for (let i = k; i < n; i++) A[i * p + j] -= f * vk(i);
    }
    let s = 0;
    for (let i = k; i < n; i++) s += vk(i) * y[i];
    const f = (2 * s) / vv;
    for (let i = k; i < n; i++) y[i] -= f * vk(i);
    A[k * p + k] = alpha;
  }
  for (let k = 0; k < p; k++) if (!(Math.abs(A[k * p + k]) > 1e-13 * Math.abs(A[0]))) return null;
  const c = new Array<number>(p).fill(0);
  for (let i = p - 1; i >= 0; i--) {
    let s = y[i];
    for (let j = i + 1; j < p; j++) s -= A[i * p + j] * c[j];
    c[i] = s / A[i * p + i];
  }
  return c;
}

/** Powers-of-x coefficients of a fit in the basis (endpoints: (x² − 1)·x^j). */
function toPowers(c: number[], degree: number, endpoints: boolean): number[] {
  const out = new Array<number>(degree + 1).fill(0);
  if (!endpoints) {
    for (let j = 0; j < c.length; j++) out[j] = c[j];
    return out;
  }
  for (let j = 0; j < c.length; j++) {
    out[j + 2] += c[j];
    out[j] -= c[j];
  }
  return out;
}

const evalPowers = (coef: number[], x: number) => {
  let f = 0;
  for (let j = coef.length - 1; j >= 0; j--) f = f * x + coef[j];
  return f;
};

/** The weighted polynomial INL of the table's chosen line (see the header); null without enough codes. */
export function polyChoice(table: LinearityTable, settings: Partial<PolyChoiceSettings> = {}): PolyChoice | null {
  const st: PolyChoiceSettings = { ...DEFAULT_POLY_CHOICE, ...settings };
  const line = table.chosen ?? table.terminal;
  if (!line) return null;
  const L = table.levels.length;
  let lo = Infinity;
  let hi = -Infinity;
  for (const l of table.levels) {
    if (l.code < lo) lo = l.code;
    if (l.code > hi) hi = l.code;
  }
  const centre = (lo + hi) / 2;
  const half = (hi - lo) / 2 || 1;
  const xs: number[] = [];
  const ys: number[] = [];
  const ws: number[] = [];
  const at: number[] = [];
  for (let i = 0; i < L; i++) {
    const u = line.inlU[i];
    const y = line.inl[i];
    if (!(u > 0) || !Number.isFinite(u) || !Number.isFinite(y)) continue;
    xs.push((table.levels[i].code - centre) / half);
    ys.push(y);
    ws.push(1 / (u * u));
    at.push(i);
  }
  const n = xs.length;
  let chi0 = 0;
  for (let i = 0; i < n; i++) chi0 += ws[i] * ys[i] * ys[i];
  const degrees: PolyDegree[] = [];
  const sw = ws.map(Math.sqrt);
  const b = Float64Array.from(ys, (y, i) => y * sw[i]);
  for (let d = 1; d <= st.maxDegree; d++) {
    const p = st.endpoints ? d - 1 : d + 1;
    if (n < p + 2) break;
    let c: number[] = [];
    if (p > 0) {
      const a = new Float64Array(n * p);
      for (let i = 0; i < n; i++) {
        const x = xs[i];
        const g = st.endpoints ? x * x - 1 : 1;
        let t = g * sw[i];
        for (let j = 0; j < p; j++) {
          a[i * p + j] = t;
          t *= x;
        }
      }
      const s = qrSolve(a, b, n, p);
      if (!s) break;
      c = s;
    }
    const coef = toPowers(c, d, st.endpoints);
    let chi2 = 0;
    for (let i = 0; i < n; i++) chi2 += ws[i] * (ys[i] - evalPowers(coef, xs[i])) ** 2;
    const dof = n - p;
    const prev = degrees[degrees.length - 1];
    const f = prev ? (prev.chi2 - chi2) / (chi2 / dof) : NaN;
    const k = p + 1;
    const aicc = n * Math.log(chi2 / n) + 2 * k + (2 * k * (k + 1)) / (n - k - 1);
    degrees.push({ degree: d, p, chi2, dof, f, fCrit: prev ? studentT975(dof) ** 2 : NaN, aicc, coef });
  }
  if (!degrees.length) return null;
  let pick = 0;
  if (st.select === 'aic') {
    for (let q = 1; q < degrees.length; q++) if (degrees[q].aicc < degrees[pick].aicc) pick = q;
  } else {
    pick = degrees.length - 1;
    while (pick > 0 && !(degrees[pick].f > degrees[pick].fCrit)) pick--;
  }
  const g = degrees[pick];
  const residual = new Float64Array(L).fill(NaN);
  let r2 = 0;
  for (let i = 0; i < n; i++) {
    const r = ys[i] - evalPowers(g.coef, xs[i]);
    residual[at[i]] = r;
    r2 += r * r;
  }
  return {
    settings: st, degree: g.degree, coef: g.coef, centre, half, n, degrees,
    reducedChi2: g.chi2 / g.dof, explained: chi0 > 0 ? 1 - Math.sqrt(g.chi2 / chi0) : NaN, residual, rmsResidual: Math.sqrt(r2 / n),
  };
}
