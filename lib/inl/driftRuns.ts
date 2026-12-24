// The per-run change of the drift model (step K24a, BL292; docs/inl-dnl/notes-K24a.md has the study behind it):
//
//   level(code, t) = L(code) + o(t) + g(t)·(code − c0) + x(code)·β_run
//
// x(code) the design of the bit-weight fit (bitweights.ts `activeColumns`: 0 the offset, then the binary bits, then the
// thermometer segments), β_run each run's change of the offset and of every weight. A polynomial in time cannot hold
// such a change (the owner's logs: bit 5 moved between runs) and bends to follow it. β sums to 0 over the runs, so
// L(code) is the levels averaged over the runs, each run counted once, also at codes a partial run did not reach.
//
// The changes are fitted as fixed effects, so the corrected visits hold none of them and the run model of the corrected
// table (runModel.ts), which otherwise shows the same changes in its Σβ, finds only what is left. What the bars still
// need is that the runs' mean change is not 0 about the levels the runs scatter about: Var(β̄) = Σβ/R, Σβ the sample
// covariance of the fitted changes on R − 1 degrees of freedom. It joins every bar through the drift model's term
// (linearityModel.ts, `ModelTerm.runs`), once. Framework-free.
import { activeColumns } from './bitweights';
import type { ModelTerm } from './linearityModel';
import type { RunModelBits } from './runModel';

/** `none`; `bits`: always; `auto`: cross-validation decides, with the degrees of o(t) and g(t). */
export type RunChange = 'none' | 'auto' | 'bits';

export interface RunTerm {
  /** Runs that hold visits in the fit, ascending; the last one's change is minus the sum of the others'. */
  runs: number[];
  /** Binary bits and thermometer MSBs of the design, and its columns q: 1 + bits + segments. */
  binary: number;
  thermometerMsbs: number;
  q: number;
}

export interface RunTermResult {
  binary: number;
  thermometerMsbs: number;
  runs: number[];
  /** Per run its change (V) of the offset, of each binary bit's weight from the lowest and of each segment's, with the
   *  fit's standard uncertainty; the changes sum to 0 over the runs. */
  beta: number[][];
  u: number[][];
  /** Sample covariance of the changes, q × q row-major (V²), on runs − 1 degrees of freedom. */
  sigma: number[];
  /** Powers of time left out of o(t) and g(t) because the changes per run already hold them. */
  heldOffset: number[];
  heldGain: number[];
}

/** K24b: why the change per run is not in the model, for the page's words (the note says it in English); `bends` (K31): a
 *  drift that bends with the runs predicts the visits better. */
export interface RunChangeLeft {
  why: 'runs' | 'codes' | 'size' | 'bends';
  runs: number;
  visits: number;
}

/** The largest fit: visits × columns², one pass of one candidate (four passes, 15 candidates). */
export const MAX_RUN_WORK = 1e8;
const MAX_COLUMNS = 200;

export const termSize = (t: RunTerm | null): number => (t ? (t.runs.length - 1) * t.q : 0);

/** The changes per run to try beside no change (null), and a note when they cannot be fitted. */
export function runTerms(change: RunChange, t: { code: number[]; run: number[] }, bits: Partial<RunModelBits>, notes: string[], left?: (why: RunChangeLeft) => void): Array<RunTerm | null> {
  if (change === 'none') return [null];
  const runs = [...new Set(t.run)].filter((r) => r >= 0).sort((a, b) => a - b);
  let max = 0;
  let whole = true;
  for (const c of t.code) {
    max = Math.max(max, c);
    if (!Number.isInteger(c) || c < 0) whole = false;
  }
  const n = bits.bits ?? Math.max(1, Math.ceil(Math.log2(max + 1)));
  const thermometerMsbs = Math.max(0, Math.min(Math.floor(bits.thermometerMsbs ?? 0), 8, n));
  const binary = n - thermometerMsbs;
  const term: RunTerm = { runs, binary, thermometerMsbs, q: binary + 2 ** thermometerMsbs };
  const p = termSize(term);
  const cause: RunChangeLeft['why'] | null = runs.length < 2 ? 'runs' : !whole || max >= 2 ** n ? 'codes' : p > MAX_COLUMNS || t.code.length * p * p > MAX_RUN_WORK ? 'size' : null;
  // K31: `auto` is the default, and a log of one run has nothing to say about it.
  if (cause === 'runs' && change === 'auto') return [null];
  if (cause) left?.({ why: cause, runs: runs.length, visits: t.code.length });
  const why = cause === 'runs' ? 'it needs two runs or more'
    : cause === 'codes' ? 'it needs codes that are whole numbers from 0 within the bit model'
    : cause === 'size' ? `${runs.length} runs of ${t.code.length} visits are too large a fit${runs.length > 8 ? ', and so many runs average the change out' : ''}`
    : null;
  if (why) notes.push(`The change per run is left out of the drift model: ${why}.`);
  return why ? [null] : change === 'auto' ? [null, term] : [term];
}

const act: number[] = [];

/** A visit's columns of the changes, run by run, into out[off …]. */
export function termRow(t: RunTerm, code: number, run: number, out: Float64Array, off: number): void {
  const last = t.runs.length - 1;
  out.fill(0, off, off + last * t.q);
  const r = t.runs.indexOf(run);
  if (r < 0) return;
  const n = activeColumns(code, t.binary, t.thermometerMsbs, act);
  for (let a = 0; a < n; a++) {
    if (r < last) out[off + r * t.q + act[a]] = 1;
    else for (let i = 0; i < last; i++) out[off + i * t.q + act[a]] = -1;
  }
}

/** The changes per run out of the fit's coefficients (its last columns) and their covariance (p × p). */
export function runTermResult(t: RunTerm, theta: ArrayLike<number>, cov: ArrayLike<number>, p: number): Omit<RunTermResult, 'heldOffset' | 'heldGain'> {
  const { q } = t;
  const last = t.runs.length - 1;
  const off = p - last * q;
  const beta = t.runs.map(() => new Array<number>(q).fill(0));
  const u = t.runs.map(() => new Array<number>(q).fill(0));
  for (let c = 0; c < q; c++) {
    let v = 0;
    for (let i = 0; i < last; i++) {
      const at = off + i * q + c;
      beta[i][c] = theta[at];
      beta[last][c] -= theta[at];
      u[i][c] = Math.sqrt(Math.max(0, cov[at * p + at]));
      for (let k = 0; k < last; k++) v += cov[at * p + off + k * q + c];
    }
    u[last][c] = Math.sqrt(Math.max(0, v));
  }
  const sigma = new Array<number>(q * q).fill(0);
  for (const b of beta) for (let i = 0; i < q; i++) for (let j = 0; j < q; j++) sigma[i * q + j] += (b[i] * b[j]) / last;
  return { binary: t.binary, thermometerMsbs: t.thermometerMsbs, runs: t.runs.slice(), beta, u, sigma };
}

/** The bars' part: each code's active columns, Σβ/R, runs − 1 degrees of freedom. */
export function runTermModel(t: RunTerm, sigma: ReadonlyArray<number>, codes: ReadonlyArray<number>): ModelTerm {
  const rows = new Map<number, Float64Array>();
  for (const code of codes) {
    const x = new Float64Array(t.q);
    const n = activeColumns(code, t.binary, t.thermometerMsbs, act);
    for (let a = 0; a < n; a++) x[act[a]] = 1;
    rows.set(code, x);
  }
  return { rows, cov: Float64Array.from(sigma, (v) => v / t.runs.length), p: t.q, df: t.runs.length - 1 };
}
