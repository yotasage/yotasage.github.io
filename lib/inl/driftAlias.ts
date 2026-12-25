/**
 * K30 (BL816): whether the runs can tell drift from INL. The drift model knows drift only by the codes' visits at
 * different times. With two runs one way, what a drift that bends does within a run falls on the same codes in both, so
 * it reads as INL: the fit cannot see it and its bars do not know (docs/inl-dnl/notes-K24a.md: they hold 53 to 67 % of
 * the codes). This asks, from the visits' codes, times and runs and the drift found: if the drift also bent, by as much
 * as the drift seen, how much of the bend would the visits leave open, and what would that do to the INL?
 *
 * The bends: o and g with a square of time (those the model lacks), and with a new slope from each run's start on. Each
 * of the two kinds has a size σ of its own, one of 0, ¼, ½, ¾ and 1 times A, A the drift seen: half the range of the
 * corrections, 0 when it is within its own noise. With X the model's columns, E the bends' (both less their mean per
 * code, weights W) and r what the model leaves of the visits, the visits say of the bends
 *   S = EᵀWE − EᵀWX (XᵀWX)⁻¹ XᵀWE,  h = EᵀWr,  C = v (S + v D⁻¹)⁻¹,  D = diag(σ²),  v = rᵀWr/df,
 * and a pair of sizes is as likely as |I + D S/v|^(−½) exp(½ hᵀC h/v²): sizes the visits contradict drop out, sizes they
 * cannot see stay. M is the mean of C over the pairs with those weights: what stays open, not what the visits do show of
 * a bend (with six runs a bit weight that moves between runs shows as bends, and the bars hold). A bend b moves the levels, after the
 * refit of the model's own terms, by Z b, Z(code) = ē − x̄ (XᵀWX)⁻¹XᵀWE. The figure is the rms over the codes of
 * √(z M zᵀ), z the terminal INL's row of Z, over the rms of the INL's own bars.
 * Framework-free.
 */
import { CHUNK, type Work } from './work';

/** The figure from which the result says so. */
export const ALIAS_WARN = 0.25;
/** More runs than this: a new slope at each start is not tried (their mean averages it out, and the fit would be large). */
const MAX_KINKS = 7;
/** The sizes tried, as parts of the drift seen. */
const SIZES = [0, 0.25, 0.5, 0.75, 1];

export interface AliasInput {
  code: ArrayLike<number>;
  tMs: ArrayLike<number>;
  run: ArrayLike<number>;
  /** The chosen model: its columns (n × q, row-major), weights, and what it takes off each visit (V) with the standard
   *  uncertainty of that. */
  x: Float64Array;
  q: number;
  w: ArrayLike<number>;
  /** What the model leaves of each visit (V), and the fit's degrees of freedom. */
  resid: ArrayLike<number>;
  df: number;
  correction: Float64Array;
  correctionU: Float64Array;
  c0: number;
  tRef: number;
  half: number;
  offsetDegree: number;
  gainDegree: number;
  /** Per table level its code, and the terminal INL's half width (k·u) in V. */
  codes: ArrayLike<number>;
  barsV: ArrayLike<number>;
}

export interface DriftAlias {
  /** The INL a bend of the drift, up to its own size, could hide, over the bars (rms over the codes); 0 without a drift. */
  ratio: number;
  /** The same in V (rms), and the largest size the bends were given. */
  hiddenV: number;
  sizeV: number;
}

/** Solves a·x = b for each column of b (p × m), a symmetric positive definite p × p; pivots below 1e-12 of the largest are held at 0. */
function solveSpd(a: Float64Array, p: number, b: Float64Array, m: number): Float64Array {
  const l = a.slice();
  let top = 0;
  for (let i = 0; i < p; i++) top = Math.max(top, a[i * p + i]);
  for (let j = 0; j < p; j++) {
    for (let i = j; i < p; i++) {
      let s = l[i * p + j];
      for (let k = 0; k < j; k++) s -= l[i * p + k] * l[j * p + k];
      l[i * p + j] = s;
    }
    const d = l[j * p + j];
    const f = d > 1e-12 * top ? 1 / Math.sqrt(d) : 0;
    for (let i = j; i < p; i++) l[i * p + j] *= f;
  }
  const x = b.slice();
  for (let c = 0; c < m; c++) {
    for (let i = 0; i < p; i++) {
      let s = x[i * m + c];
      for (let k = 0; k < i; k++) s -= l[i * p + k] * x[k * m + c];
      x[i * m + c] = l[i * p + i] > 0 ? s / l[i * p + i] : 0;
    }
    for (let i = p - 1; i >= 0; i--) {
      let s = x[i * m + c];
      for (let k = i + 1; k < p; k++) s -= l[k * p + i] * x[k * m + c];
      x[i * m + c] = l[i * p + i] > 0 ? s / l[i * p + i] : 0;
    }
  }
  return x;
}

/** M above: `s` (e × e) and `h` as there, the first `plain` bends of the one kind and the rest of the other. */
function openPart(s: Float64Array, h: Float64Array, e: number, plain: number, size: number, v: number): Float64Array {
  const out = new Float64Array(e * e);
  const found: Array<{ ln: number; m: Float64Array }> = [];
  for (const a of plain ? SIZES : [0]) {
    for (const b of plain < e ? SIZES : [0]) {
      // With T = D^½: C = T (I + T S T/v)⁻¹ T, which also holds for a size of 0.
      const t = Float64Array.from({ length: e }, (_, j) => size * (j < plain ? a : b));
      const k = new Float64Array(e * e);
      for (let i = 0; i < e; i++) for (let j = 0; j < e; j++) k[i * e + j] = (i === j ? 1 : 0) + (t[i] * s[i * e + j] * t[j]) / v;
      const c = solveSpd(k, e, Float64Array.from({ length: e * e }, (_, i) => (i % (e + 1) ? 0 : 1)), e);
      for (let i = 0; i < e; i++) for (let j = 0; j < e; j++) c[i * e + j] *= t[i] * t[j];
      let ln = -0.5 * logDet(k, e);
      for (let i = 0; i < e; i++) for (let j = 0; j < e; j++) ln += (0.5 * h[i] * c[i * e + j] * h[j]) / (v * v);
      found.push({ ln, m: c });
    }
  }
  const top = Math.max(...found.map((f) => f.ln));
  let sum = 0;
  for (const f of found) {
    const w = Math.exp(f.ln - top);
    sum += w;
    for (let i = 0; i < out.length; i++) out[i] += w * f.m[i];
  }
  return out.map((x) => x / sum);
}

/** ln|a| of a symmetric positive definite p × p. */
function logDet(a: Float64Array, p: number): number {
  const l = a.slice();
  let ln = 0;
  for (let j = 0; j < p; j++) {
    const d = l[j * p + j];
    ln += Math.log(d);
    for (let i = j + 1; i < p; i++) for (let k = j + 1; k <= i; k++) l[i * p + k] -= (l[i * p + j] * l[k * p + j]) / d;
  }
  return ln;
}

export function* driftAliasJob(d: AliasInput): Work<DriftAlias> {
  const n = d.code.length;
  const none: DriftAlias = { ratio: 0, hiddenV: 0, sizeV: 0 };
  // The size of the drift seen: half the range of the corrections, less what their own uncertainty makes of nothing.
  let lo = 0;
  let hi = 0;
  for (let i = 1; i < n; i++) {
    if (d.correction[i] < d.correction[lo]) lo = i;
    if (d.correction[i] > d.correction[hi]) hi = i;
  }
  const range = n ? d.correction[hi] - d.correction[lo] : 0;
  const u2 = n ? d.correctionU[hi] ** 2 + d.correctionU[lo] ** 2 : 0;
  if (!(range * range > 9 * u2)) return none;
  const size = range / 2;

  // The bends' columns, each at most 1.
  let cHalf = 0;
  const starts = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    cHalf = Math.max(cHalf, Math.abs(d.code[i] - d.c0));
    if (d.run[i] >= 0) starts.set(d.run[i], Math.min(starts.get(d.run[i]) ?? Infinity, (d.tMs[i] - d.tRef) / d.half));
  }
  if (!(cHalf > 0)) return none;
  const kinks = [...starts.values()].sort((a, b) => a - b).slice(1);
  if (kinks.length > MAX_KINKS) kinks.length = 0;
  const bends: Array<(s: number, c: number) => number> = [];
  for (const [deg, gain] of [[d.offsetDegree, false], [d.gainDegree, true]] as const) {
    for (let j = deg + 1; j <= 2; j++) bends.push((s, c) => s ** j * (gain ? c : 1));
  }
  const plain = bends.length;
  for (const k of kinks) for (const gain of [false, true]) bends.push((s, c) => (s > k ? (s - k) / (1 - k) : 0) * (gain ? c : 1));
  const e = bends.length;
  const { q } = d;
  const p = q + e;
  if (!e) return none;

  const at = new Map<number, number>();
  const grp = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    let g = at.get(d.code[i]);
    if (g === undefined) at.set(d.code[i], (g = at.size));
    grp[i] = g;
  }
  const G = at.size;
  const W = new Float64Array(G);
  const mean = new Float64Array(G * p);
  const row = new Float64Array(p);
  const fill = (i: number) => {
    for (let j = 0; j < q; j++) row[j] = d.x[i * q + j];
    const s = (d.tMs[i] - d.tRef) / d.half;
    const c = (d.code[i] - d.c0) / cHalf;
    for (let j = 0; j < e; j++) row[q + j] = bends[j](s, c);
  };
  for (let i = 0; i < n; i++) {
    if ((i & (CHUNK - 1)) === CHUNK - 1) yield (0.4 * i) / n;
    fill(i);
    const g = grp[i];
    W[g] += d.w[i];
    for (let j = 0; j < p; j++) mean[g * p + j] += d.w[i] * row[j];
  }
  for (let g = 0; g < G; g++) for (let j = 0; j < p; j++) mean[g * p + j] /= W[g];
  const xx = new Float64Array(q * q);
  const xe = new Float64Array(q * e);
  const ee = new Float64Array(e * e);
  const er = new Float64Array(e);
  let rr = 0;
  for (let i = 0; i < n; i++) {
    if ((i & (CHUNK - 1)) === CHUNK - 1) yield 0.4 + (0.5 * i) / n;
    fill(i);
    const g = grp[i];
    for (let j = 0; j < p; j++) row[j] -= mean[g * p + j];
    for (let j = 0; j < q; j++) {
      const v = d.w[i] * row[j];
      for (let k = 0; k < q; k++) xx[j * q + k] += v * row[k];
      for (let k = 0; k < e; k++) xe[j * e + k] += v * row[q + k];
    }
    rr += d.w[i] * d.resid[i] ** 2;
    for (let j = 0; j < e; j++) {
      const v = d.w[i] * row[q + j];
      er[j] += v * d.resid[i];
      for (let k = 0; k < e; k++) ee[j * e + k] += v * row[q + k];
    }
  }
  // How the model's own terms follow a bend, what is left of it at the visits, and what they leave open of it.
  const b = solveSpd(xx, q, xe, e);
  const s = ee.slice();
  for (let j = 0; j < e; j++) for (let k = 0; k < e; k++) for (let i = 0; i < q; i++) s[j * e + k] -= xe[i * e + j] * b[i * e + k];
  const M = openPart(s, er, e, plain, size, Math.max(rr / d.df, 1e-300));
  const L = d.codes.length;
  const z = new Float64Array(L * e);
  for (let l = 0; l < L; l++) {
    const g = at.get(d.codes[l]);
    for (let j = 0; j < e; j++) {
      let v = g === undefined ? NaN : mean[g * p + q + j];
      if (g !== undefined) for (let i = 0; i < q; i++) v -= mean[g * p + i] * b[i * e + j];
      z[l * e + j] = v;
    }
  }
  const [c1, c2] = [d.codes[0], d.codes[L - 1]];
  const zt = new Float64Array(e);
  let hidden = 0;
  let bars = 0;
  let m = 0;
  for (let l = 1; l < L - 1; l++) {
    const f = (d.codes[l] - c1) / (c2 - c1);
    for (let j = 0; j < e; j++) zt[j] = z[l * e + j] - (1 - f) * z[j] - f * z[(L - 1) * e + j];
    let v = 0;
    for (let j = 0; j < e; j++) for (let k = 0; k < e; k++) v += zt[j] * M[j * e + k] * zt[k];
    if (!(v >= 0) || !(d.barsV[l] > 0)) continue;
    hidden += v;
    bars += d.barsV[l] ** 2;
    m++;
  }
  return m ? { ratio: Math.sqrt(hidden / bars), hiddenV: Math.sqrt(hidden / m), sizeV: size } : none;
}
