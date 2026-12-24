// K31: the cross-validation of the drift model's candidates with a change per run (drift.ts, driftRuns.ts), at a cost near
// one of them instead of all. Every candidate holds the same wide block of columns, the changes, and up to six powers of
// time. So the block is centred per code and made orthonormal once (B̃ = Z·Lᵀ), the powers and the visits' means are
// freed of it, and a candidate is then a fit of a few columns on what is left: the same residuals and the same leverage
//
//   h_i = 1/n_code + |z_i|² + |L_T⁻¹ t_i|²
//
// as the whole fit (equal weights), and so the same PRESS = Σ(r/(1 − h))². The columns left out for following from others
// are found by the same rule and order as `independent` in drift.ts: the changes first, then the powers of time.
// Framework-free.
import { termRow, termSize, type RunTerm } from './driftRuns';
import { CHUNK, type Work } from './work';

/** Records between two yields: fewer for the wide models of a change per run (a power of two). */
export const sliceOf = (p: number): number => (p <= 8 ? CHUNK : Math.max(32, 2 ** Math.floor(Math.log2((CHUNK * 64) / (p * p)))));

/** Runs of the same pace start a reading or so apart, so a held power of time has about 1e-8 of its square left. */
export const ALIAS = 1e-6;

/** Row-wise Cholesky of a symmetric m × m matrix over the columns `use`, leaving out those with no more than `ALIAS` of
 *  their own square left: the kept columns and their factor (row-major, kept × kept). */
function factor(a: Float64Array, m: number, own: ArrayLike<number>, use: ReadonlyArray<number>): { kept: number[]; l: Float64Array } {
  const kept: number[] = [];
  const rows: Float64Array[] = [];
  for (const j of use) {
    const r = new Float64Array(kept.length + 1);
    let v = a[j * m + j];
    for (let k = 0; k < kept.length; k++) {
      let s = a[j * m + kept[k]];
      const lk = rows[k];
      for (let i = 0; i < k; i++) s -= r[i] * lk[i];
      r[k] = s / lk[k];
      v -= r[k] * r[k];
    }
    if (!(v > ALIAS * own[j])) continue;
    r[kept.length] = Math.sqrt(v);
    kept.push(j);
    rows.push(r);
  }
  const q = kept.length;
  const l = new Float64Array(q * q);
  rows.forEach((r, i) => l.set(r, i * q));
  return { kept, l };
}

/** Per candidate (degrees `dO`, `dG` beside `term`) its columns and its PRESS (V²), in their order. */
export function* runPress(
  t: { code: number[]; tMs: number[]; mean: number[]; run: number[] }, c0: number, tRef: number, half: number, term: RunTerm, cands: ReadonlyArray<{ dO: number; dG: number }>,
): Work<Array<{ params: number; press: number }>> {
  const n = t.code.length;
  const p = termSize(term);
  const every = sliceOf(p);
  const mO = Math.max(0, ...cands.map((c) => c.dO));
  const m = mO + Math.max(0, ...cands.map((c) => c.dG));
  // The powers of o, those of g, and the visits' means as the last column.
  const mm = m + 1;
  const b = new Float64Array(n * p);
  const x = new Float64Array(n * mm);
  const idx = new Map<number, number>();
  const grp = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    if ((i & (every - 1)) === every - 1) yield (0.05 * i) / n;
    let g = idx.get(t.code[i]);
    if (g === undefined) idx.set(t.code[i], (g = idx.size));
    grp[i] = g;
    termRow(term, t.code[i], t.run[i], b, i * p);
    const s = (t.tMs[i] - tRef) / half;
    let sj = 1;
    for (let j = 0; j < Math.max(mO, m - mO); j++) {
      sj *= s;
      if (j < mO) x[i * mm + j] = sj;
      if (mO + j < m) x[i * mm + mO + j] = sj * (t.code[i] - c0);
    }
    x[i * mm + m] = t.mean[i];
  }
  const count = new Float64Array(idx.size);
  const bm = new Float64Array(idx.size * p);
  const xm = new Float64Array(idx.size * mm);
  for (let i = 0; i < n; i++) {
    const g = grp[i];
    count[g]++;
    for (let j = 0; j < p; j++) bm[g * p + j] += b[i * p + j];
    for (let j = 0; j < mm; j++) xm[g * mm + j] += x[i * mm + j];
  }
  const a = new Float64Array(p * p);
  const own = new Float64Array(mm);
  for (let i = 0; i < n; i++) {
    if ((i & (every - 1)) === every - 1) yield 0.05 + (0.35 * i) / n;
    const g = grp[i];
    const at = i * p;
    for (let j = 0; j < p; j++) b[at + j] -= bm[g * p + j] / count[g];
    for (let j = 0; j < p; j++) {
      const v = b[at + j];
      if (v) for (let k = 0; k <= j; k++) a[j * p + k] += v * b[at + k];
    }
    for (let j = 0; j < mm; j++) own[j] += (x[i * mm + j] -= xm[g * mm + j] / count[g]) ** 2;
  }
  const { kept, l } = factor(a, p, Float64Array.from({ length: p }, (_, j) => a[j * p + j]), Array.from({ length: p }, (_, j) => j));
  const q = kept.length;
  // Each row of the changes to its orthonormal one, in place, with its part of the leverage.
  const h0 = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if ((i & (every - 1)) === every - 1) yield 0.4 + (0.3 * i) / n;
    const at = i * p;
    let h = 1 / count[grp[i]];
    for (let j = 0; j < q; j++) {
      let v = b[at + kept[j]];
      for (let k = 0; k < j; k++) v -= l[j * q + k] * b[at + k];
      b[at + j] = v /= l[j * q + j];
      h += v * v;
    }
    h0[i] = h;
  }
  // What the changes hold is taken out of the powers and the means, twice for the rounding.
  for (let round = 0; round < 2; round++) {
    const zx = new Float64Array(q * mm);
    for (let i = 0; i < n; i++) {
      if ((i & (every - 1)) === every - 1) yield 0.7 + 0.05 * (round + i / n);
      for (let j = 0; j < q; j++) for (let k = 0; k < mm; k++) zx[j * mm + k] += b[i * p + j] * x[i * mm + k];
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < q; j++) for (let k = 0; k < mm; k++) x[i * mm + k] -= b[i * p + j] * zx[j * mm + k];
  }
  const c = new Float64Array(mm * mm);
  for (let i = 0; i < n; i++) for (let j = 0; j < mm; j++) for (let k = 0; k < mm; k++) c[j * mm + k] += x[i * mm + j] * x[i * mm + k];
  const out: Array<{ params: number; press: number }> = [];
  for (const { dO, dG } of cands) {
    yield 0.8 + (0.2 * out.length) / cands.length;
    const use = [...Array.from({ length: dO }, (_, j) => j), ...Array.from({ length: dG }, (_, j) => mO + j)];
    const f = factor(c, mm, own, use);
    const k = f.kept.length;
    // L⁻¹Tᵀy, so that the fit's residual is y − Σ u_j (L⁻¹t)_j.
    const u = new Float64Array(k);
    for (let j = 0; j < k; j++) {
      let v = c[f.kept[j] * mm + m];
      for (let r = 0; r < j; r++) v -= f.l[j * k + r] * u[r];
      u[j] = v / f.l[j * k + j];
    }
    const z = new Float64Array(k);
    let press = 0;
    for (let i = 0; i < n; i++) {
      let h = h0[i];
      let r = x[i * mm + m];
      for (let j = 0; j < k; j++) {
        let v = x[i * mm + f.kept[j]];
        for (let e = 0; e < j; e++) v -= f.l[j * k + e] * z[e];
        z[j] = v /= f.l[j * k + j];
        h += v * v;
        r -= u[j] * v;
      }
      if (h < 1 - 1e-9) press += (r / (1 - h)) ** 2;
    }
    out.push({ params: q + k, press });
  }
  return out;
}
