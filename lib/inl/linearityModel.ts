/**
 * BL291 (step K6b, docs/inl-dnl/notes-K6a.md "BL291"): the drift model's coefficient uncertainty in the bars of the
 * drift-corrected table. The corrected level of code k is the pooled mean of its visits each less x_i·θ̂ (lib/inl/drift.ts),
 * so its model error is a_k·(θ̂ − θ) with a_k the pooled mean of the visits' model rows x_i, weighted as the pooled path
 * weighs them (readings or visits, over the included runs' unique visits). θ̂ is uncorrelated with the per-code means
 * (the fit centres its columns per code), so the term adds to D23's: for any linear combination g = Σ c_k·a_k of the
 * levels its variance is gᵀ·Cov·g, with the fit's residual degrees of freedom. Per line: the terminal INL takes
 * a_i − (1 − f)·a_0 − f·a_{L−1}, the best-fit INL a_i − ā − d_i·Σ_j d_j·a_j/Sxx (d the code less its mean), DNL
 * a_i − a_{i−1}, a level and the ideal line a_i, the gain error a_{L−1} − a_0. O(L·p²), p ≤ 6.
 */

/** Welch–Satterthwaite's Σ v²/df of a variance `v` (its sum `den`) once the model's `m` (df `df`) is added, never below
 *  what keeps the degrees of freedom of `v` alone: adding a well-known term raises Welch–Satterthwaite's df, and with a
 *  run-to-run term on 1 or 2 df the 95 % interval could narrow although u grew. So the coverage factor is the larger of
 *  the bar's without and with the term, and adding the term never narrows an interval. */
export function denWith(v: number, den: number, m: number, df: number, runs = false): number {
  if (!(m > 0)) return den;
  // BL292: with the runs' changes in the term, its few degrees of freedom hold for the whole bar once it is the larger
  // part, as in the run model (runModel.ts rule 5); Welch–Satterthwaite covers too little there.
  const plain = runs && m >= v ? Math.max(den, ((v + m) * (v + m)) / df) : den + (df < Infinity ? (m * m) / df : 0);
  return v > 0 && den > 0 ? Math.max(plain, (den * (v + m) * (v + m)) / (v * v)) : plain;
}

/** What `linearityTable` needs of the drift model (`TableExtra.model`). */
export interface ModelTerm {
  /** Per code: a_k, the pooled level's mean of its visits' model rows (p values). */
  rows: Map<number, Float64Array>;
  /** Covariance of the model's coefficients (p × p, row-major), V² per unit of the columns, and its degrees of freedom. */
  cov: Float64Array;
  p: number;
  df: number;
  /** BL292: a second, independent part: the levels' change per run, taken out of the visits, about the levels the runs
   *  scatter about (driftRuns.ts), with its own few degrees of freedom. */
  runs?: ModelTerm;
}

/** The term's variances (V²) on a table's codes (ascending): per level, per line's INL, per step, and of the gain error. */
export interface ModelVariances {
  level: Float64Array;
  terminal: Float64Array;
  best: Float64Array;
  dnl: Float64Array;
  gain: number;
  /** The degrees of freedom of each variance (the fit's residual df; per entry so that a later estimate may differ). */
  levelDf: Float64Array;
  terminalDf: Float64Array;
  bestDf: Float64Array;
  dnlDf: Float64Array;
}

export function modelVariances(codes: ReadonlyArray<number>, m: ModelTerm): ModelVariances {
  if (!m.runs) return ownVariances(codes, m);
  const a = ownVariances(codes, m);
  const b = ownVariances(codes, m.runs);
  // The runs' own t when their part is the larger (runModel.ts rule 5), else Welch–Satterthwaite.
  const join = (v: Float64Array, df: Float64Array, w: Float64Array, wdf: Float64Array) => {
    for (let i = 0; i < v.length; i++) {
      const s = v[i] + w[i];
      if (w[i] > 0) df[i] = w[i] >= v[i] ? wdf[i] : (s * s) / ((v[i] * v[i]) / df[i] + (w[i] * w[i]) / wdf[i]);
      v[i] = s;
    }
  };
  join(a.level, a.levelDf, b.level, b.levelDf);
  join(a.terminal, a.terminalDf, b.terminal, b.terminalDf);
  join(a.best, a.bestDf, b.best, b.bestDf);
  join(a.dnl, a.dnlDf, b.dnl, b.dnlDf);
  a.gain += b.gain;
  return a;
}

function ownVariances(codes: ReadonlyArray<number>, m: ModelTerm): ModelVariances {
  const L = codes.length;
  const p = m.p;
  const A = new Float64Array(L * p);
  for (let i = 0; i < L; i++) {
    const r = m.rows.get(codes[i]);
    if (r) for (let j = 0; j < p; j++) A[i * p + j] = r[j];
  }
  const g = new Float64Array(p);
  const form = (c: Float64Array): number => {
    let q = 0;
    for (let j = 0; j < p; j++) {
      let s = 0;
      for (let k = 0; k < p; k++) s += c[j * p + k] * g[k];
      q += g[j] * s;
    }
    return Math.max(0, q);
  };
  const df = m.df;
  const quad = (): number => form(m.cov);
  const z = () => new Float64Array(L);
  const out: ModelVariances = {
    level: z(), terminal: z(), best: z(), dnl: new Float64Array(Math.max(0, L - 1)), gain: 0,
    levelDf: z().fill(Infinity), terminalDf: z().fill(Infinity), bestDf: z().fill(Infinity), dnlDf: new Float64Array(Math.max(0, L - 1)).fill(Infinity),
  };
  if (!L || !p) return out;
  const c0 = codes[0];
  const span = codes[L - 1] - c0;
  let mc = 0;
  const abar = new Float64Array(p);
  for (let i = 0; i < L; i++) {
    mc += codes[i] / L;
    for (let j = 0; j < p; j++) abar[j] += A[i * p + j] / L;
  }
  let sxx = 0;
  const sda = new Float64Array(p);
  for (let i = 0; i < L; i++) {
    const d = codes[i] - mc;
    sxx += d * d;
    for (let j = 0; j < p; j++) sda[j] += d * A[i * p + j];
  }
  for (let i = 0; i < L; i++) {
    for (let j = 0; j < p; j++) g[j] = A[i * p + j];
    out.level[i] = quad();
    out.levelDf[i] = df;
    if (i > 0 && i < L - 1 && span) {
      const f = (codes[i] - c0) / span;
      for (let j = 0; j < p; j++) g[j] = A[i * p + j] - (1 - f) * A[j] - f * A[(L - 1) * p + j];
      out.terminal[i] = quad();
      out.terminalDf[i] = df;
    }
    const d = codes[i] - mc;
    for (let j = 0; j < p; j++) g[j] = A[i * p + j] - abar[j] - (sxx > 0 ? (d * sda[j]) / sxx : 0);
    out.best[i] = quad();
    out.bestDf[i] = df;
    if (i) {
      for (let j = 0; j < p; j++) g[j] = A[i * p + j] - A[(i - 1) * p + j];
      out.dnl[i - 1] = quad();
      out.dnlDf[i - 1] = df;
    }
  }
  for (let j = 0; j < p; j++) g[j] = A[(L - 1) * p + j] - A[j];
  out.gain = quad();
  return out;
}
