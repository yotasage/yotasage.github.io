// The run model of the INL & DNL analyser's error bars (step K6c of docs/inl-dnl/backlog-sweep.md; BL247 and BL244;
// the method in docs/inl-dnl/notes-K6a.md): a run's levels, after its own line (the shape observations D23 pools),
// are the DAC's levels plus the run's change of its bit weights plus noise,
//   z_r(k) = μ(k) + x(k)·β_r + η_rk,
// x(k) the design of the bit-weight fit (bitweights.ts: the constant, the binary bits, the thermometer segments), β_r
// drawn afresh for every run with a full covariance Σβ, η_rk independent. Σβ is the sample covariance of the runs' own
// fits to their deviations from the mean over the runs (R − 1 degrees of freedom), ψ = var η the pooled residual. A
// linear function Σ_k c_k·level_k of the pooled levels (an INL, a DNL, a bit weight) then has the variance
//   Var = Σ_r a_rᵀ·Σβ·a_r + Σ_k c_k²·Σ_r W_rk²·η_rk,   a_r = Σ_k c_k·W_rk·x(k),
// W_rk the share of run r in the pooled level of code k, η_rk = ψ or the run's own within-visit variance there when
// larger; its 95 % factor is Student t with R − 1 degrees of freedom when the run term is the larger, else
// Welch–Satterthwaite. This is the covariance of every pair of codes (a run's change is one draw shared by every code
// it moves) without an L × L matrix: `linearVariance` for any c, the O(entries · p) forms of the terminal and
// best-fit INL for the table (`runModelLines`) and the bit weights' (`bitWeightVariances`). Visits outside every run are
// a pseudo-run each. On the drift-corrected path, smooth columns (Legendre polynomials in the code) join the design:
// within a run the code follows time, so the drift model's o(t) and g(t) leave each run a smooth pattern (BL584).
// Framework-free; the fit is sliced (work.ts).
import { activeColumns, cholesky, inverse } from './bitweights';
import type { Obs } from './linearityPool';
import { visitDf } from './linearityPool';
import { CHUNK, drain, type Work } from './work';

export interface RunModelBits {
  /** Bits of the code; null takes the fewest that hold the largest code. */
  bits: number | null;
  /** Thermometer-coded MSBs (segments), 0 for a binary DAC. */
  thermometerMsbs: number;
}

export interface RunModel {
  /** The pooled levels' codes, ascending: index k of every per-code array. */
  codes: number[];
  bits: number;
  thermometerMsbs: number;
  /** Columns of the full design (bitweights.ts `activeColumns`) the shared codes can tell apart, p of them. */
  columns: number[];
  p: number;
  /** Per code its columns among the kept ones (0 … p − 1) and their values: `xAt[xStart[k] … xStart[k + 1])`,
   *  `xVal` alike (1 for the bits and segments, the polynomial's value for a smooth column). */
  xAt: Int32Array;
  xVal: Float64Array;
  xStart: Int32Array;
  /** Highest degree of the smooth columns (Legendre polynomials of degree 2 … `smooth` in the code scaled to −1 … 1
   *  over the codes two or more runs hold, held at ±1 beyond them; 0 for none): the drift-corrected path's per-run
   *  patterns (K6c, BL584). */
  smooth: number;
  /** Σβ, p × p row-major (V²). */
  sigma: Float64Array;
  /** Runs fitted and the degrees of freedom of Σβ (runs − 1). */
  runs: number;
  df: number;
  /** ψ (V²) and its degrees of freedom (0 when the fits leave no residual). */
  psi: number;
  dfPsi: number;
  /** Groups (runs and pseudo-runs) with their entries, codes ascending within a group: code index, share W of the
   *  pooled level, η (V²), its degrees of freedom and whether it is ψ (1) or the group's own within variance (0). */
  gStart: Int32Array;
  gIdx: Int32Array;
  gW: Float64Array;
  gEta: Float64Array;
  gEtaDf: Float64Array;
  gPsi: Uint8Array;
}

/** A variance (V²) with its parts: the run term, ψ's, the within parts with Σ var²/df of theirs. */
export interface ModelVar {
  variance: number;
  structured: number;
  psiPart: number;
  within: number;
  df: number;
}

/** Degrees of freedom of a variance from its parts (rule 5 of notes-K6a.md): t(R − 1) when the run term is the
 *  larger, else Welch–Satterthwaite over the run term, ψ's part and the within parts. */
function dfOf(m: RunModel, vs: number, vp: number, vw: number, denW: number): number {
  const v = vs + vp + vw;
  if (!(v > 0)) return Infinity;
  if (vs >= vp + vw) return m.df;
  const den = (vs * vs) / m.df + (m.dfPsi > 0 ? (vp * vp) / m.dfPsi : 0) + denW;
  return den > 0 ? (v * v) / den : Infinity;
}

export function fitRunModel(byCode: Map<number, Obs[]>, weights: 'readings' | 'visits', bitModel: Partial<RunModelBits> = {}, smooth = 0): RunModel | null {
  return drain(fitRunModelJob(byCode, weights, bitModel, smooth));
}

/** The run model of the observations after each run's own line (`byCode`: the shape observations), sliced: a yield
 *  after every `CHUNK` observations or entries. Null when fewer than two runs can be fitted, or the codes are not
 *  whole numbers from 0 that fit the bit model. */
export function* fitRunModelJob(byCode: Map<number, Obs[]>, weights: 'readings' | 'visits', bitModel: Partial<RunModelBits> = {}, smooth = 0): Work<RunModel | null> {
  const codes = [...byCode.keys()].sort((a, b) => a - b);
  const L = codes.length;
  if (L < 2 || codes.some((c) => !Number.isInteger(c) || c < 0)) return null;
  const maxCode = codes[L - 1];
  const bits = bitModel.bits ?? Math.max(1, Math.ceil(Math.log2(maxCode + 1)));
  if (maxCode >= 2 ** bits) return null;
  const s = Math.max(0, Math.min(Math.floor(bitModel.thermometerMsbs ?? 0), 8, bits));
  const B = bits - s;
  const Pb = 1 + B + (2 ** s - 1);
  const sm = Math.max(0, Math.floor(smooth));
  const P0 = Pb + Math.max(0, sm - 1);
  // The smooth columns span the codes two or more runs hold and are held at their end values beyond them: a run's
  // time pattern is seen only where runs overlap, and a polynomial carried past them would blow up (set below).
  let mid = 0;
  let half = 1;
  // The full design's columns of code k with their values: the bits and segments (1), then P_2 … P_smooth(u).
  const design = (k: number, cols: number[], vals: number[]): number => {
    const n = activeColumns(codes[k], B, s, cols);
    for (let a = 0; a < n; a++) vals[a] = 1;
    if (sm < 2) return n;
    const u = Math.max(-1, Math.min(1, (codes[k] - mid) / half));
    let p0 = 1;
    let p1 = u;
    let m = n;
    for (let d = 1; d < sm; d++) {
      const p2 = ((2 * d + 1) * u * p1 - d * p0) / (d + 1);
      cols[m] = Pb + d - 1;
      vals[m++] = p2;
      p0 = p1;
      p1 = p2;
    }
    return m;
  };

  // Groups: each run, and each visit outside every run; their entries per code (several visits of a run at one code
  // pool into one entry, as the pooled level weighs them).
  const gid = new Map<number, number>();
  const gKey: number[] = [];
  const ent: Array<{ k: number; sw: number; swm: number; c: number; c2df: number; dfs: number }[]> = [];
  const wsum = new Float64Array(L);
  let work = 0;
  for (let k = 0; k < L; k++) {
    const obs = byCode.get(codes[k])!;
    for (const o of obs) {
      const key = o.run >= 0 ? o.run : -1 - o.visit;
      let g = gid.get(key);
      if (g === undefined) {
        g = gKey.length;
        gid.set(key, g);
        gKey.push(key);
        ent.push([]);
      }
      const list = ent[g];
      let e = list.length ? list[list.length - 1] : null;
      if (!e || e.k !== k) list.push((e = { k, sw: 0, swm: 0, c: 0, c2df: 0, dfs: 0 }));
      const w = weights === 'readings' ? o.n : 1;
      const ci = w * w * o.se * o.se;
      const df = visitDf(o.n);
      e.sw += w;
      e.swm += w * o.mean;
      e.c += ci;
      e.c2df += (ci * ci) / df;
      e.dfs += df;
      wsum[k] += w;
    }
    if ((work += obs.length) >= CHUNK) {
      work = 0;
      yield (0.3 * k) / L;
    }
  }
  const G = gKey.length;

  // The runs' deviations from their mean on the codes two or more runs hold.
  const holds = new Int32Array(L);
  const zsum = new Float64Array(L);
  for (let g = 0; g < G; g++) {
    if (gKey[g] < 0) continue;
    for (const e of ent[g]) {
      holds[e.k]++;
      zsum[e.k] += e.swm / e.sw;
    }
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (let k = 0; k < L; k++) {
    if (holds[k] < 2) continue;
    lo = Math.min(lo, codes[k]);
    hi = Math.max(hi, codes[k]);
  }
  if (lo < hi) {
    mid = (lo + hi) / 2;
    half = (hi - lo) / 2;
  }
  const cols = new Array<number>(P0);
  const vals = new Array<number>(P0);
  // The columns the shared codes can tell apart, kept in order (a column that depends on the kept ones is dropped).
  const A0 = new Float64Array(P0 * P0);
  let shared = 0;
  for (let g = 0; g < G; g++) {
    if (gKey[g] < 0) continue;
    for (const e of ent[g]) {
      if (holds[e.k] < 2) continue;
      shared++;
      const n = design(e.k, cols, vals);
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) A0[cols[a] * P0 + cols[b]] += vals[a] * vals[b];
    }
  }
  if (!shared) return null;
  const kept: number[] = [];
  for (let j = 0; j < P0; j++) {
    const t = [...kept, j];
    const q = t.length;
    const sub = new Float64Array(q * q);
    for (let a = 0; a < q; a++) for (let b = 0; b < q; b++) sub[a * q + b] = A0[t[a] * P0 + t[b]];
    if (cholesky(sub, q).l) kept.push(j);
  }
  const p = kept.length;
  const at = new Int32Array(P0).fill(-1);
  kept.forEach((c, i) => (at[c] = i));
  const xStart = new Int32Array(L + 1);
  const xs: number[] = [];
  const xv: number[] = [];
  for (let k = 0; k < L; k++) {
    xStart[k] = xs.length;
    const n = design(k, cols, vals);
    for (let a = 0; a < n; a++) {
      if (at[cols[a]] < 0) continue;
      xs.push(at[cols[a]]);
      xv.push(vals[a]);
    }
  }
  xStart[L] = xs.length;
  const xAt = Int32Array.from(xs);
  const xVal = Float64Array.from(xv);

  // Each run's least squares on its shared codes: β̂_r and its residuals.
  const betas: Float64Array[] = [];
  let ee = 0;
  let ne = 0;
  const Ar = new Float64Array(p * p);
  const br = new Float64Array(p);
  for (let g = 0; g < G; g++) {
    if (gKey[g] < 0) continue;
    Ar.fill(0);
    br.fill(0);
    let n = 0;
    for (const e of ent[g]) {
      if (holds[e.k] < 2) continue;
      n++;
      const d = e.swm / e.sw - zsum[e.k] / holds[e.k];
      for (let a = xStart[e.k]; a < xStart[e.k + 1]; a++) {
        br[xAt[a]] += d * xVal[a];
        for (let b = xStart[e.k]; b < xStart[e.k + 1]; b++) Ar[xAt[a] * p + xAt[b]] += xVal[a] * xVal[b];
      }
    }
    if (n < p) continue;
    const ch = cholesky(Ar, p);
    if (!ch.l) continue;
    const inv = inverse(ch.l, p);
    const beta = new Float64Array(p);
    for (let i = 0; i < p; i++) {
      let x = 0;
      for (let j = 0; j < p; j++) x += inv[i * p + j] * br[j];
      beta[i] = x;
    }
    for (const e of ent[g]) {
      if (holds[e.k] < 2) continue;
      let f = 0;
      for (let a = xStart[e.k]; a < xStart[e.k + 1]; a++) f += beta[xAt[a]] * xVal[a];
      const r = e.swm / e.sw - zsum[e.k] / holds[e.k] - f;
      ee += r * r;
    }
    ne += n;
    betas.push(beta);
    if ((work += n * p) >= CHUNK) {
      work = 0;
      yield 0.3 + (0.6 * g) / G;
    }
  }
  const R = betas.length;
  if (R < 2) return null;
  const mean = new Float64Array(p);
  for (const b of betas) for (let i = 0; i < p; i++) mean[i] += b[i] / R;
  const sigma = new Float64Array(p * p);
  for (const b of betas) for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) sigma[i * p + j] += ((b[i] - mean[i]) * (b[j] - mean[j])) / (R - 1);
  // Deviations about the mean of R runs keep (R − 1)/R of the residual's degrees of freedom.
  const dfRes = ((ne - R * p) * (R - 1)) / R;
  const psi = dfRes > 0 ? ee / dfRes : 0;
  const dfPsi = dfRes > 0 ? dfRes : 0;

  const gStart = new Int32Array(G + 1);
  let nnz = 0;
  for (let g = 0; g < G; g++) {
    gStart[g] = nnz;
    nnz += ent[g].length;
  }
  gStart[G] = nnz;
  const gIdx = new Int32Array(nnz);
  const gW = new Float64Array(nnz);
  const gEta = new Float64Array(nnz);
  const gEtaDf = new Float64Array(nnz);
  const gPsi = new Uint8Array(nnz);
  for (let g = 0; g < G; g++) {
    let i = gStart[g];
    for (const e of ent[g]) {
      const s2 = e.c / (e.sw * e.sw);
      gIdx[i] = e.k;
      gW[i] = e.sw / wsum[e.k];
      if (psi >= s2 || !(s2 > 0)) {
        gEta[i] = psi;
        gEtaDf[i] = dfPsi;
        gPsi[i] = 1;
      } else {
        gEta[i] = s2;
        gEtaDf[i] = e.c2df > 0 ? (e.c * e.c) / e.c2df : e.dfs;
      }
      i++;
    }
  }
  return { codes, bits, thermometerMsbs: s, columns: kept, p, xAt, xVal, xStart, smooth: sm, sigma, runs: R, df: R - 1, psi, dfPsi, gStart, gIdx, gW, gEta, gEtaDf, gPsi };
}

/** aᵀ·Σβ·a. */
function quadForm(m: RunModel, a: Float64Array): number {
  const p = m.p;
  let v = 0;
  for (let i = 0; i < p; i++) {
    if (!a[i]) continue;
    let x = 0;
    for (let j = 0; j < p; j++) x += m.sigma[i * p + j] * a[j];
    v += a[i] * x;
  }
  return v;
}

/** BL244: the variance of Σ_k c_k·level_k over the model's codes (c indexed as `m.codes`), its parts and df. */
export function linearVariance(m: RunModel, c: ArrayLike<number>): ModelVar {
  const a = new Float64Array(m.p);
  let vs = 0;
  let vp = 0;
  let vw = 0;
  let denW = 0;
  for (let g = 0; g + 1 < m.gStart.length; g++) {
    a.fill(0);
    for (let e = m.gStart[g]; e < m.gStart[g + 1]; e++) {
      const k = m.gIdx[e];
      const cw = c[k] * m.gW[e];
      if (!cw) continue;
      for (let x = m.xStart[k]; x < m.xStart[k + 1]; x++) a[m.xAt[x]] += cw * m.xVal[x];
      const t = cw * cw * m.gEta[e];
      if (m.gPsi[e]) vp += t;
      else {
        vw += t;
        denW += (t * t) / m.gEtaDf[e];
      }
    }
    vs += quadForm(m, a);
  }
  vs = Math.max(0, vs);
  return { variance: vs + vp + vw, structured: vs, psiPart: vp, within: vw, df: dfOf(m, vs, vp, vw, denW) };
}

/** Variances (V²) of a line's INL per level or DNL per step, with Σ var²/df of their terms (as linearityTable's). */
export interface ModelLineVar {
  v: Float64Array;
  den: Float64Array;
}

/** The run model's INL variances (terminal and best fit, per level) for a table's levels, in O(entries · p + L · p²);
 *  null when a level's code is not in the model. (A DNL step is `linearVariance` of e_i − e_{i−1}; the table keeps
 *  D23's per-run step terms for it.) */
export function runModelLines(m: RunModel, levelCodes: ReadonlyArray<number>): RunModelLines | null {
  return drain(runModelLinesJob(m, levelCodes));
}

export interface RunModelLines {
  /** The codes the lines are for (ascending), as `linearityTable` checks them against its levels. */
  codes: number[];
  terminal: ModelLineVar;
  best: ModelLineVar;
}

/** `runModelLines` sliced: a yield after every `CHUNK` work units (entries × p, codes × p). */
export function* runModelLinesJob(m: RunModel, levelCodes: ReadonlyArray<number>): Work<RunModelLines | null> {
  const L = levelCodes.length;
  if (L !== m.codes.length || levelCodes.some((c, i) => c !== m.codes[i]) || L < 2) return null;
  const p = m.p;
  const G = m.gStart.length - 1;
  // Per code: Σ_r W², the η parts, the shares with the end codes'; per group W at the ends.
  const S = new Float64Array(L);
  const S0 = new Float64Array(L);
  const SL = new Float64Array(L);
  const Hp = new Float64Array(L);
  const Hw = new Float64Array(L);
  const Dw = new Float64Array(L);
  let S0L = 0;
  // Best fit: m_r = Σ_j W_rj·x_j, n_r = Σ_j d_j·W_rj·x_j, and per code Σ_r W_rk·m_r, Σ_r W_rk·n_r.
  let mc = 0;
  for (const c of levelCodes) mc += c;
  mc /= L;
  let sxx = 0;
  for (const c of levelCodes) sxx += (c - mc) ** 2;
  const Mk = new Float64Array(L * p);
  const Nk = new Float64Array(L * p);
  const mr = new Float64Array(p);
  const nr = new Float64Array(p);
  let smm = 0;
  let snn = 0;
  let smn = 0;
  let work = 0;
  for (let g = 0; g < G; g++) {
    const e0 = m.gStart[g];
    const e1 = m.gStart[g + 1];
    if ((work += (e1 - e0) * p) >= CHUNK) {
      work = 0;
      yield (0.5 * g) / G;
    }
    let w0 = 0;
    let wL = 0;
    mr.fill(0);
    nr.fill(0);
    for (let e = e0; e < e1; e++) {
      const k = m.gIdx[e];
      const w = m.gW[e];
      if (k === 0) w0 = w;
      if (k === L - 1) wL = w;
      const d = levelCodes[k] - mc;
      for (let x = m.xStart[k]; x < m.xStart[k + 1]; x++) {
        mr[m.xAt[x]] += w * m.xVal[x];
        nr[m.xAt[x]] += d * w * m.xVal[x];
      }
    }
    S0L += w0 * wL;
    for (let e = e0; e < e1; e++) {
      const k = m.gIdx[e];
      const w = m.gW[e];
      S[k] += w * w;
      S0[k] += w * w0;
      SL[k] += w * wL;
      const t = w * w * m.gEta[e];
      if (m.gPsi[e]) Hp[k] += t;
      else {
        Hw[k] += t;
        Dw[k] += (t * t) / m.gEtaDf[e];
      }
      for (let i = 0; i < p; i++) {
        Mk[k * p + i] += w * mr[i];
        Nk[k * p + i] += w * nr[i];
      }
    }
    for (let i = 0; i < p; i++) {
      let xm = 0;
      let xn = 0;
      for (let j = 0; j < p; j++) {
        xm += m.sigma[i * p + j] * mr[j];
        xn += m.sigma[i * p + j] * nr[j];
      }
      smm += mr[i] * xm;
      snn += nr[i] * xn;
      smn += mr[i] * xn;
    }
  }
  // x_uᵀ·Σβ·x_v and x_uᵀ·Σβ·y.
  const sx = new Float64Array(L * p);
  for (let k = 0; k < L; k++) {
    for (let x = m.xStart[k]; x < m.xStart[k + 1]; x++) for (let j = 0; j < p; j++) sx[k * p + j] += m.sigma[m.xAt[x] * p + j] * m.xVal[x];
    if ((work += (m.xStart[k + 1] - m.xStart[k]) * p) >= CHUNK) {
      work = 0;
      yield 0.5 + (0.2 * k) / L;
    }
  }
  const Q = (u: number, v: number) => {
    let q = 0;
    for (let x = m.xStart[v]; x < m.xStart[v + 1]; x++) q += sx[u * p + m.xAt[x]] * m.xVal[x];
    return q;
  };
  const Qy = (u: number, y: Float64Array, off: number) => {
    let q = 0;
    for (let j = 0; j < p; j++) q += sx[u * p + j] * y[off + j];
    return q;
  };
  const line = (vs: number, vp: number, vw: number, dw: number, out: ModelLineVar, i: number) => {
    const v = Math.max(0, vs) + vp + vw;
    const df = dfOf(m, Math.max(0, vs), vp, vw, dw);
    out.v[i] = v;
    out.den[i] = df < Infinity && v > 0 ? (v * v) / df : 0;
  };
  const mk = (n: number): ModelLineVar => ({ v: new Float64Array(n), den: new Float64Array(n) });
  const terminal = mk(L);
  const best = mk(L);
  const Q00 = Q(0, 0);
  const QLL = Q(L - 1, L - 1);
  const Q0L = Q(0, L - 1);
  const cSpan = levelCodes[L - 1] - levelCodes[0];
  for (let i = 1; i < L - 1; i++) {
    if ((work += 4 * p) >= CHUNK) {
      work = 0;
      yield 0.7 + (0.15 * i) / L;
    }
    const f = (levelCodes[i] - levelCodes[0]) / cSpan;
    const g0 = 1 - f;
    const vs = S[i] * Q(i, i) + g0 * g0 * S0[0] * Q00 + f * f * SL[L - 1] * QLL - 2 * g0 * S0[i] * Q(i, 0) - 2 * f * SL[i] * Q(i, L - 1) + 2 * f * g0 * S0L * Q0L;
    const c0 = g0 * g0;
    const c1 = f * f;
    line(vs, Hp[i] + c0 * Hp[0] + c1 * Hp[L - 1], Hw[i] + c0 * Hw[0] + c1 * Hw[L - 1], Dw[i] + c0 * c0 * Dw[0] + c1 * c1 * Dw[L - 1], terminal, i);
  }
  // Best fit: Σ_j (δ_ij − h_j(i))²·H_j from the moments of H, as linearityTable's quad.
  const mom = (h: Float64Array, n: number) => {
    const out = new Array<number>(n).fill(0);
    for (let k = 0; k < L; k++) {
      const d = levelCodes[k] - mc;
      let dp = 1;
      for (let j = 0; j < n; j++) {
        out[j] += dp * h[k];
        dp *= d;
      }
    }
    return out;
  };
  const mp = mom(Hp, 3);
  const mw = mom(Hw, 3);
  const md = mom(Dw, 5);
  const al = 1 / L;
  for (let i = 0; i < L; i++) {
    if ((work += 4 * p) >= CHUNK) {
      work = 0;
      yield 0.85 + (0.15 * i) / L;
    }
    const d = levelCodes[i] - mc;
    const be = d / sxx;
    const hkk = al + be * d;
    const quad = (x: number[], self: number) => self * (1 - 2 * hkk) + x[0] * al * al + 2 * al * be * x[1] + be * be * x[2];
    const a4 = al ** 4 * md[0] + 4 * al ** 3 * be * md[1] + 6 * al * al * be * be * md[2] + 4 * al * be ** 3 * md[3] + be ** 4 * md[4];
    const vs = S[i] * Q(i, i) + al * al * smm + be * be * snn + 2 * al * be * smn - 2 * al * Qy(i, Mk, i * p) - 2 * be * Qy(i, Nk, i * p);
    line(vs, quad(mp, Hp[i]), quad(mw, Hw[i]), a4 - hkk ** 4 * Dw[i] + (1 - hkk) ** 4 * Dw[i], best, i);
  }
  return { codes: levelCodes.slice(), terminal, best };
}

/** The bit weights' variances (V²) and df under the run model: the error of design column j's weight against the
 *  terminal line (j ≥ 1, as bitweights.ts fits them on the model's codes with `bits` and `thermometerMsbs`: its
 *  `errorLsb` times the LSB), row j of (XᵀX)⁻¹Xᵀ on the levels less nominal_j times the terminal LSB's row. The line
 *  drops out of it, so the runs' own lines do too, as for INL. Null when the codes cannot tell the columns apart. */
export function bitWeightVariances(m: RunModel, bits: number, thermometerMsbs: number): Array<{ variance: number; df: number }> | null {
  return drain(bitWeightVariancesJob(m, bits, thermometerMsbs));
}

/** `bitWeightVariances` sliced: a yield after every `CHUNK` work units. */
export function* bitWeightVariancesJob(m: RunModel, bits: number, thermometerMsbs: number): Work<Array<{ variance: number; df: number }> | null> {
  const L = m.codes.length;
  if (m.codes[L - 1] >= 2 ** bits) return null;
  const s = Math.max(0, Math.min(Math.floor(thermometerMsbs), 8, bits));
  const B = bits - s;
  const P = 1 + B + (2 ** s - 1);
  if (L < P) return null;
  const cols = new Array<number>(P);
  const xb: number[][] = [];
  const A = new Float64Array(P * P);
  for (let k = 0; k < L; k++) {
    const n = activeColumns(m.codes[k], B, s, cols);
    const xk = cols.slice(0, n);
    xb.push(xk);
    for (const a of xk) for (const b of xk) A[a * P + b] += 1;
  }
  const ch = cholesky(A, P);
  if (!ch.l) return null;
  const inv = inverse(ch.l, P);
  // c_j(k) = Σ_{a ∈ x(k)} inv[j][a] − nominal_j·(δ_{k,L−1} − δ_{k,0})/(code span).
  const ck = new Float64Array(L * P);
  const span = m.codes[L - 1] - m.codes[0];
  let work = 0;
  for (let k = 0; k < L; k++) {
    for (let j = 0; j < P; j++) {
      let x = 0;
      for (const a of xb[k]) x += inv[j * P + a];
      const nominal = j === 0 ? 0 : j <= B ? 2 ** (j - 1) : 2 ** B;
      ck[k * P + j] = x - (k === L - 1 ? nominal / span : k === 0 ? -nominal / span : 0);
    }
    if ((work += P * xb[k].length) >= CHUNK) {
      work = 0;
      yield (0.3 * k) / L;
    }
  }
  const p = m.p;
  const vs = new Float64Array(P);
  const vp = new Float64Array(P);
  const vw = new Float64Array(P);
  const dw = new Float64Array(P);
  const a = new Float64Array(P * p);
  const row = new Float64Array(p);
  const G = m.gStart.length - 1;
  for (let g = 0; g < G; g++) {
    a.fill(0);
    if ((work += (m.gStart[g + 1] - m.gStart[g]) * P * 4 + P * p * p) >= CHUNK) {
      work = 0;
      yield 0.3 + (0.7 * g) / G;
    }
    for (let e = m.gStart[g]; e < m.gStart[g + 1]; e++) {
      const k = m.gIdx[e];
      const w = m.gW[e];
      for (let j = 1; j < P; j++) {
        const cw = ck[k * P + j] * w;
        if (!cw) continue;
        for (let x = m.xStart[k]; x < m.xStart[k + 1]; x++) a[j * p + m.xAt[x]] += cw * m.xVal[x];
        const t = cw * cw * m.gEta[e];
        if (m.gPsi[e]) vp[j] += t;
        else {
          vw[j] += t;
          dw[j] += (t * t) / m.gEtaDf[e];
        }
      }
    }
    for (let j = 1; j < P; j++) {
      for (let i = 0; i < p; i++) row[i] = a[j * p + i];
      vs[j] += quadForm(m, row);
    }
  }
  const out: Array<{ variance: number; df: number }> = [];
  for (let j = 1; j < P; j++) {
    const v = Math.max(0, vs[j]);
    out.push({ variance: v + vp[j] + vw[j], df: dfOf(m, v, vp[j], vw[j], dw[j]) });
  }
  return out;
}
