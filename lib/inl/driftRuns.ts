// The per-run change of the drift model (step K24a, BL292): which bit weights moved between runs, fitted together with
// o(t) and g(t), and its part of the error bars.
//
// The changes β_run are fitted as fixed effects that sum to 0 over the runs (driftBasis.ts), so the corrected visits hold
// none of them and the run model of the corrected table (runModel.ts), which would otherwise show the same changes in
// Σβ, finds only what is left. What the bars still need is that the runs' mean change is not 0 about the levels the DAC
// scatters about: Var(β̄) = Σβ/R with Σβ the sample covariance of the fitted changes on R − 1 degrees of freedom. It
// joins every bar through the drift model's term (linearityModel.ts, `ModelTerm.runs`), once. Framework-free.
import type { RunTerm } from './driftBasis';
import { termColumns } from './driftBasis';
import type { ModelTerm } from './linearityModel';
import type { RunModelBits } from './runModel';

/** none; `offset` a step per run; `bits` every weight; `auto` cross-validation among none, the offset, the offset with one
 *  bit (or segment) and all; or the design columns to fit (0 the offset, 1 + b bit b, then the segments). */
export type RunChange = 'none' | 'offset' | 'bits' | 'auto' | number[];

export interface RunTermResult {
  columns: number[];
  binary: number;
  segments: number;
  runs: number[];
  /** Per run its change of every column (V) and the fit's standard uncertainty; the changes sum to 0 over the runs. */
  beta: number[][];
  u: number[][];
  /** Sample covariance of the changes, columns × columns row-major (V²), on runs − 1 degrees of freedom. */
  sigma: number[];
}

/** Most columns the changes may take ((runs − 1) × columns): beyond, the runs' mean already averages them out. */
export const MAX_TERM = 96;

export function runTermCandidates(change: RunChange, t: { code: number[]; run: number[] }, bits: Partial<RunModelBits>, notes: string[]): Array<RunTerm | null> {
  if (change === 'none' || (Array.isArray(change) && !change.length)) return [null];
  const runs = [...new Set(t.run)].filter((r) => r >= 0).sort((a, b) => a - b);
  let max = 0;
  let whole = true;
  for (const c of t.code) {
    max = Math.max(max, c);
    if (!Number.isInteger(c) || c < 0) whole = false;
  }
  const n = bits.bits ?? Math.max(1, Math.ceil(Math.log2(max + 1)));
  if (runs.length < 2 || !whole || max >= 2 ** n) {
    notes.push(runs.length < 2 ? 'The change per run needs two runs or more; it is left out.' : 'The change per run needs codes that are whole numbers from 0 within the bit model; it is left out.');
    return [null];
  }
  const segments = Math.max(0, Math.min(Math.floor(bits.thermometerMsbs ?? 0), 8, n));
  const binary = n - segments;
  const P = 1 + binary + 2 ** segments - 1;
  const all = Array.from({ length: P }, (_, i) => i);
  const lists = (change as string) === 'auto2' ? [all] : change === 'auto' ? [[0], ...all.slice(1).map((c) => [0, c]), all] : change === 'offset' ? [[0]] : change === 'bits' ? [all] : [change.filter((c) => c < P)];
  const fit = lists.filter((l) => l.length && (runs.length - 1) * l.length <= MAX_TERM);
  if (fit.length < lists.length) notes.push(`The change per run is not fitted for ${runs.length} runs with every bit: so many runs average it out.`);
  const out: Array<RunTerm | null> = fit.map((columns) => ({ columns, runs, binary, segments }));
  return change === 'auto' || (change as string) === 'auto2' || !out.length ? [null, ...out] : out;
}

/** The changes per run out of the fit's coefficients (its last columns) and their covariance (p × p). */
export function runTermResult(t: RunTerm, theta: ArrayLike<number>, cov: ArrayLike<number>, p: number): RunTermResult {
  const q = t.columns.length;
  const R = t.runs.length;
  const off = p - (R - 1) * q;
  const beta = t.runs.map((_, r) => t.columns.map((_, c) => {
    if (r < R - 1) return theta[off + r * q + c];
    let s = 0;
    for (let i = 0; i < R - 1; i++) s -= theta[off + i * q + c];
    return s;
  }));
  const u = t.runs.map((_, r) => t.columns.map((_, c) => {
    let v = 0;
    if (r < R - 1) v = cov[(off + r * q + c) * (p + 1)];
    else for (let i = 0; i < R - 1; i++) for (let k = 0; k < R - 1; k++) v += cov[(off + i * q + c) * p + off + k * q + c];
    return Math.sqrt(Math.max(0, v));
  }));
  const sigma = new Array<number>(q * q).fill(0);
  for (const b of beta) for (let i = 0; i < q; i++) for (let j = 0; j < q; j++) sigma[i * q + j] += (b[i] * b[j]) / (R - 1);
  return { columns: t.columns.slice(), binary: t.binary, segments: t.segments, runs: t.runs.slice(), beta, u, sigma };
}

/** The bars' part: each code's active columns, Σβ/R, runs − 1 degrees of freedom. */
export function runTermModel(t: RunTerm, r: RunTermResult, codes: ReadonlyArray<number>): ModelTerm {
  const q = t.columns.length;
  const R = t.runs.length;
  const rows = new Map<number, Float64Array>();
  for (const code of codes) {
    const x = new Float64Array(q);
    termColumns(t, code, x);
    rows.set(code, x);
  }
  return { rows, cov: Float64Array.from(r.sigma, (v) => v / R), p: q, df: R - 1 };
}
