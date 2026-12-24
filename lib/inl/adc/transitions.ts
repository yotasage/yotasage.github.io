/**
 * Step L11a: transition levels → DNL and INL on the terminal and the best-fit line (research-methods.md §2, IEEE 1241
 * eq. 37–45), with the uncertainty of the levels carried through exactly for the covariance shapes the tests give:
 *
 * - `cumulative` (code density): T[k] = f(Hc[k]) with Hc a cumulative count, so Cov(T_i, T_j) = g_i·g_j·c·F_i·(1 − F_j)
 *   for i ≤ j (multinomial counts: c the number of trials, F_k = Hc[k]/c, g_k = dT/dHc). Every product with this matrix
 *   is two running sums, so the best fit's residual variances are O(M).
 * - `independent` (stepped input): a variance per level.
 * - `banded` (stepped input, K21: levelCov.ts): Cov(T_i, T_i+d) for d up to `bw` at c[i·(bw + 1) + d]; O(M·bw).
 *
 * The INL of a transition is (T[k] − line(k))/lsb; its variance is that of the residual (the line's own estimate
 * included), divided by lsb² (the lsb's own uncertainty is second order). The DNL of code k is (T[k + 1] − T[k])/lsb − 1.
 */

import { adcGain, adcOffset, NO_IDEAL, type AdcIdeal } from './gain';
import type { AdcExtreme, AdcLine, AdcTransitions } from './types';

export { AdcError } from './error';

export type LevelCov =
  | { kind: 'cumulative'; F: Float64Array; g: Float64Array; c: number }
  | { kind: 'independent'; u: Float64Array }
  | { kind: 'banded'; bw: number; c: Float64Array };

/** IEEE 1241 eq. 44: a code is missing when its DNL is at most −0.9 LSB. */
export const MISSING_DNL = -0.9;

/** Cov(T_i, T_j). */
export function covEntry(cov: LevelCov, i: number, j: number): number {
  if (cov.kind === 'independent') return i === j ? cov.u[i] * cov.u[i] : 0;
  const [a, b] = i <= j ? [i, j] : [j, i];
  if (cov.kind === 'banded') return b - a <= cov.bw ? cov.c[a * (cov.bw + 1) + b - a] : 0;
  return cov.g[a] * cov.g[b] * cov.c * cov.F[a] * (1 - cov.F[b]);
}

/** Σ·v over the indices `idx` (ascending): out[p] = Σ_q Cov(T_idx[p], T_idx[q])·v[q]. */
function sigmaTimes(cov: LevelCov, idx: Int32Array, v: Float64Array): Float64Array {
  const n = idx.length;
  const out = new Float64Array(n);
  if (cov.kind === 'independent') {
    for (let p = 0; p < n; p++) out[p] = cov.u[idx[p]] ** 2 * v[p];
    return out;
  }
  if (cov.kind === 'banded') {
    for (let p = 0; p < n; p++) {
      const row = idx[p] * (cov.bw + 1) - idx[p];
      out[p] += cov.c[row + idx[p]] * v[p];
      for (let q = p + 1; q < n && idx[q] - idx[p] <= cov.bw; q++) {
        const e = cov.c[row + idx[q]];
        out[p] += e * v[q];
        out[q] += e * v[p];
      }
    }
    return out;
  }
  const { F, g, c } = cov;
  // Below: Σ_{q≤p} g_q F_q v_q; above: Σ_{q>p} g_q (1 − F_q) v_q.
  let above = 0;
  for (let q = 0; q < n; q++) above += g[idx[q]] * (1 - F[idx[q]]) * v[q];
  let below = 0;
  for (let p = 0; p < n; p++) {
    const k = idx[p];
    below += g[k] * F[k] * v[p];
    above -= g[k] * (1 - F[k]) * v[p];
    out[p] = g[k] * c * ((1 - F[k]) * below + F[k] * above);
  }
  return out;
}

function extreme(v: Float64Array, u: Float64Array, codeMin: number): AdcExtreme | null {
  let best = -1;
  for (let k = 0; k < v.length; k++) if (v[k] === v[k] && (best < 0 || Math.abs(v[k]) > Math.abs(v[best]))) best = k;
  return best < 0 ? null : { k: best, code: codeMin + best, value: v[best], u: u[best] };
}

function dnlOf(t: Float64Array, cov: LevelCov, lsb: number): { dnl: Float64Array; dnlU: Float64Array } {
  const m = t.length;
  const dnl = new Float64Array(m).fill(NaN);
  const dnlU = new Float64Array(m).fill(NaN);
  for (let k = 1; k < m - 1; k++) {
    if (!(t[k] === t[k] && t[k + 1] === t[k + 1])) continue;
    dnl[k] = (t[k + 1] - t[k]) / lsb - 1;
    // A missing code's two levels are one and the same: what is left of their variances is rounding (K31), so 0.
    const own = covEntry(cov, k + 1, k + 1) + covEntry(cov, k, k);
    const v = own - 2 * covEntry(cov, k, k + 1);
    dnlU[k] = v > 1e-12 * own ? Math.sqrt(v) / Math.abs(lsb) : 0;
  }
  return { dnl, dnlU };
}

/** The line at the first transition: its value, variance and covariance with the slope. */
type AtFirst = Pick<AdcLine, 'first' | 'firstU' | 'firstLsbCov'>;
const NO_FIRST: AtFirst = { first: NaN, firstU: NaN, firstLsbCov: NaN };

function finishLine(kind: AdcLine['kind'], lsb: number, lsbU: number, offset: number, at: AtFirst, t: Float64Array, cov: LevelCov, inl: Float64Array, inlU: Float64Array, codeMin: number): AdcLine {
  const { dnl, dnlU } = dnlOf(t, cov, lsb);
  let s2 = 0;
  let n = 0;
  for (let k = 0; k < dnl.length; k++) if (dnl[k] === dnl[k]) {
    s2 += dnl[k] * dnl[k];
    n++;
  }
  return { kind, lsb, lsbU, offset, ...at, dnl, dnlU, inl, inlU, maxDnl: extreme(dnl, dnlU, codeMin), maxInl: extreme(inl, inlU, codeMin), rmsDnl: n ? Math.sqrt(s2 / n) : NaN };
}

/** The line through the first and last level found (T[1] and T[M − 1] when both are there). */
export function terminalLine(t: Float64Array, cov: LevelCov, codeMin: number): AdcLine {
  const m = t.length;
  const inl = new Float64Array(m).fill(NaN);
  const inlU = new Float64Array(m).fill(NaN);
  let a = -1;
  let b = -1;
  for (let k = 1; k < m; k++) if (t[k] === t[k]) {
    if (a < 0) a = k;
    b = k;
  }
  if (a < 0 || b === a) return finishLine('terminal', NaN, NaN, NaN, NO_FIRST, t, cov, inl, inlU, codeMin);
  const lsb = (t[b] - t[a]) / (b - a);
  const offset = t[a] - a * lsb;
  const eaa = covEntry(cov, a, a);
  const ebb = covEntry(cov, b, b);
  const eab = covEntry(cov, a, b);
  for (let k = 1; k < m; k++) {
    if (t[k] !== t[k]) continue;
    inl[k] = (t[k] - offset - k * lsb) / lsb;
    const w = (k - a) / (b - a);
    const v = covEntry(cov, k, k) + (1 - w) ** 2 * eaa + w * w * ebb - 2 * (1 - w) * covEntry(cov, k, a) - 2 * w * covEntry(cov, k, b) + 2 * w * (1 - w) * eab;
    inlU[k] = Math.sqrt(Math.max(0, v)) / Math.abs(lsb);
  }
  // H1b: Var(lsb) = Var(T_b − T_a)/(b − a)².
  const lsbU = Math.sqrt(Math.max(0, eaa + ebb - 2 * eab)) / (b - a);
  // K21: the line at k = 1 is (1 − w)·T_a + w·T_b (T[1] itself when it was found).
  const w1 = (1 - a) / (b - a);
  const at: AtFirst = {
    first: a === 1 ? t[1] : offset + lsb,
    firstU: Math.sqrt(Math.max(0, (1 - w1) ** 2 * eaa + w1 * w1 * ebb + 2 * w1 * (1 - w1) * eab)),
    firstLsbCov: ((1 - w1) * (eab - eaa) + w1 * (ebb - eab)) / (b - a),
  };
  return finishLine('terminal', lsb, lsbU, offset, at, t, cov, inl, inlU, codeMin);
}

/** The least-squares line T ≈ a + b·k over the levels found (IEEE 1241's independently based line). */
export function bestFitLine(t: Float64Array, cov: LevelCov, codeMin: number): AdcLine {
  const m = t.length;
  const inl = new Float64Array(m).fill(NaN);
  const inlU = new Float64Array(m).fill(NaN);
  const list: number[] = [];
  for (let k = 1; k < m; k++) if (t[k] === t[k]) list.push(k);
  const n = list.length;
  if (n < 2) return finishLine('best-fit', NaN, NaN, NaN, NO_FIRST, t, cov, inl, inlU, codeMin);
  const idx = Int32Array.from(list);
  // Centred abscissa for a well-conditioned fit: x = k − x̄.
  let xm = 0;
  for (const k of list) xm += k;
  xm /= n;
  let sxx = 0;
  let sxy = 0;
  let ym = 0;
  for (const k of list) ym += t[k];
  ym /= n;
  for (const k of list) {
    sxx += (k - xm) ** 2;
    sxy += (k - xm) * (t[k] - ym);
  }
  const b = sxy / sxx;
  const lsb = b;
  const offset = ym - b * xm;
  // β = (ȳ-part, slope) with rows r0 = 1/n, r1 = (x − x̄)/Sxx (orthogonal columns).
  const ones = new Float64Array(n).fill(1);
  const xs = new Float64Array(n);
  for (let p = 0; p < n; p++) xs[p] = idx[p] - xm;
  const s1 = sigmaTimes(cov, idx, ones);
  const sx = sigmaTimes(cov, idx, xs);
  let a11 = 0;
  let a1x = 0;
  let axx = 0;
  for (let p = 0; p < n; p++) {
    a11 += s1[p];
    a1x += xs[p] * s1[p];
    axx += xs[p] * sx[p];
  }
  // Cov of (level at x̄, slope): [[a11/n², a1x/(n·Sxx)], [·, axx/Sxx²]].
  const c00 = a11 / (n * n);
  const c01 = a1x / (n * sxx);
  const c11 = axx / (sxx * sxx);
  for (let p = 0; p < n; p++) {
    const k = idx[p];
    const x = xs[p];
    inl[k] = (t[k] - offset - k * lsb) / lsb;
    // Cov(T_k, fit at k) = s1[p]/n + x·sx[p]/Sxx; Var(fit at k) = c00 + 2x·c01 + x²·c11.
    const cross = s1[p] / n + (x * sx[p]) / sxx;
    const v = covEntry(cov, k, k) - 2 * cross + c00 + 2 * x * c01 + x * x * c11;
    inlU[k] = Math.sqrt(Math.max(0, v)) / Math.abs(lsb);
  }
  const x1 = 1 - xm;
  const at: AtFirst = { first: ym + b * x1, firstU: Math.sqrt(Math.max(0, c00 + 2 * x1 * c01 + x1 * x1 * c11)), firstLsbCov: c01 + x1 * c11 };
  return finishLine('best-fit', lsb, Math.sqrt(Math.max(0, c11)), offset, at, t, cov, inl, inlU, codeMin);
}

/** Both lines, the missing codes and the monotonicity of a set of transition levels. */
export function transitionsResult(t: Float64Array, cov: LevelCov, bits: number, codeMin: number, unit: AdcTransitions['unit'], stepped: boolean, ideal: AdcIdeal = NO_IDEAL): AdcTransitions {
  const m = t.length;
  const terminal = terminalLine(t, cov, codeMin);
  const bestFit = bestFitLine(t, cov, codeMin);
  const missing: number[] = [];
  for (let k = 1; k < m - 1; k++) if (terminal.dnl[k] <= MISSING_DNL) missing.push(codeMin + k);
  const notFound: number[] = [];
  for (let k = 1; k < m; k++) if (t[k] !== t[k]) notFound.push(codeMin + k);
  let nonMonotonic: number[] | null = null;
  if (stepped) {
    nonMonotonic = [];
    const up = terminal.lsb >= 0 || terminal.lsb !== terminal.lsb;
    for (let k = 1; k < m - 1; k++) if (t[k] === t[k] && t[k + 1] === t[k + 1] && (up ? t[k + 1] < t[k] : t[k + 1] > t[k])) nonMonotonic.push(codeMin + k);
  }
  const tU = new Float64Array(m).fill(NaN);
  for (let k = 1; k < m; k++) if (t[k] === t[k]) tU[k] = Math.sqrt(Math.max(0, covEntry(cov, k, k)));
  const gain = adcGain(m, codeMin, stepped, notFound, terminal, bestFit, ideal);
  return { bits, codeMin, m, unit, t, tU, terminal, bestFit, missing, nonMonotonic, notFound, gain, offset: adcOffset(m, gain, terminal, bestFit, ideal) };
}
