/**
 * The joint drift model of the INL & DNL analyser (step L12a of docs/inl-dnl/milestones.md; research-methods.md §5.5):
 *
 *   level(code, t) = L(code) + o(t) + g(t)·(code − c0)
 *
 * fitted by weighted least squares on every visit of the included runs (a visit's mean and its SE). o and g are
 * polynomials in s = (t − tRef)/halfSpan without a constant term, so o(tRef) = g(tRef) = 0: the model is fixed at the
 * middle of the visits' time span and L(code) is the transfer at that time. That removes the degeneracy of L's own
 * offset and gain with o and g; the INL and DNL of L do not depend on it (a line is taken out of L).
 *
 * L(code) are fixed effects: each column of the drift part and the visit means are centred per code (weighted), the
 * small system is solved by Cholesky, then L(code) is the code's weighted mean of the corrected visits. A visit's weight
 * is 1/(se² + τ²), τ² the run-to-run variance per visit left by the model (method of moments on an equal-weight first
 * pass: Σr²/(N − K) − mean se²). The degrees are chosen by leave-one-visit-out cross-validation (PRESS of the
 * equal-weight fit, r/(1 − h)): the smallest PRESS wins unless a model with fewer terms is within 1 % of it. A model
 * whose matrix is singular (o or g not separable from the INL, as when every run visits the codes in the same order at
 * the same pace) is skipped and listed. The corrected visits (each visit's mean less o(t) + g(t)·(code − c0)) go through
 * `linearityOfRecords` like the pooled ones, so the table and its D23 bars come from the same code; BL291 (K6b) adds the
 * uncertainty of the model's coefficients to those bars (linearityModel.ts: each corrected level's mean model row a_k
 * as the pooled path weighs its visits, the coefficients' covariance and the fit's residual degrees of freedom), unless
 * the covariance is not finite or a level's part of it exceeds the levels' span (a near-singular fit: left out, noted).
 *
 * K24a (BL292): with `runChange` a change of the offset and of every bit weight per run is fitted too (driftRuns.ts), as
 * further columns of the same design. Runs all in one direction at one pace make a line in time an offset and a gain per
 * run: powers of time that follow from the changes are then left out of o and g (`independent`) and the rest of the
 * model is kept. With `runChange: 'none'` nothing here differs from L12a and K6b. K31: `auto` is the default.
 *
 * K31 (BL834): with `auto` a change per run is kept, from three runs on, only when it also predicts the visits better
 * than a drift that bends at the runs' starts and middles (`bendsPress`); else the best model without it is taken.
 *
 * K4 (BL248): `analyseDriftJob` is the same computation sliced (work.ts), a yield after every `CHUNK` records of each
 * pass; `analyseDrift` runs it in one call.
 */

import { ALIAS_WARN, driftAliasJob, type DriftAlias } from './driftAlias';
import { ALIAS, runPress, sliceOf } from './driftPress';
import { runTermModel, runTermResult, runTerms, termRow, termSize, type RunChange, type RunTerm, type RunChangeLeft, type RunTermResult } from './driftRuns';
import { includeFn, linearityOfRecordsJob, type RunMeta } from './linearity';
import type { ModelTerm } from './linearityModel';
import type { LinearityRecord, LinearityResult, LinearitySettings } from './linearityTypes';
import { CHUNK, drain, part, type Work } from './work';

export interface DriftSettings {
  /** Degree of o(t) and g(t) in time (0: none); `auto` picks by cross-validation up to the maxima. */
  offsetDegree: 'auto' | number;
  gainDegree: 'auto' | number;
  maxOffsetDegree: number;
  maxGainDegree: number;
  /** K24a (BL292): fit a change of the levels per run with o(t) and g(t); K31: `auto` when absent. */
  runChange?: RunChange;
}

export const DEFAULT_DRIFT_SETTINGS: Readonly<DriftSettings> = Object.freeze({ offsetDegree: 'auto', gainDegree: 'auto', maxOffsetDegree: 4, maxGainDegree: 2, runChange: 'auto' });

/** A linearity record with its visit's middle time (ms, on the log's own clock). */
export interface DriftRecord extends LinearityRecord {
  tMs: number;
}

export interface DriftModel {
  offsetDegree: number;
  gainDegree: number;
  /** Coefficients fitted: both degrees, and with a change per run its columns less the powers of time it holds. */
  params: number;
  /** Leave-one-visit-out sum of squares (V²) of the equal-weight fit; NaN when the model is singular. */
  press: number;
  singular: boolean;
  /** K24a: the model holds a change per run. */
  runChange?: true;
}

export interface DriftCurve {
  tMs: Float64Array;
  /** o(t) (V) and g(t) (V per code) with their standard uncertainties from the coefficients' covariance. */
  o: Float64Array;
  oU: Float64Array;
  g: Float64Array;
  gU: Float64Array;
}

export interface DriftLevel {
  code: number;
  /** L(code) (V) with its standard uncertainty: within-fit 1/Σw plus the model's part (`uModel`). */
  value: number;
  u: number;
  uModel: number;
  visits: number;
}

/** Run-to-run spread over the codes in two or more included runs (SD per code): largest and RMS, V. */
export interface SpreadSummary {
  maxV: number;
  rmsV: number;
  codes: number;
}

export interface DriftResult {
  settings: DriftSettings;
  offsetDegree: number;
  gainDegree: number;
  models: DriftModel[];
  c0: number;
  tRefMs: number;
  halfSpanMs: number;
  /** Coefficients: o's s¹…s^do (V), then g's s¹…s^dg (V per code), then with `runTerm` its changes of every run but the
   *  last (V, run by run); their covariance, row-major. A power of time the changes hold has 0 in both. */
  coef: number[];
  cov: number[];
  /** Run-to-run SD per visit left by the model and by no model (the same rule on the pooled fit), V. */
  tauV: number;
  tauNoneV: number;
  residualRmsV: number;
  records: number;
  levels: DriftLevel[];
  curve: DriftCurve;
  /** Largest |o| and |g| over the visits' span, V and V per code. */
  oRangeV: [number, number];
  gRangeV: [number, number];
  /** The corrected visits through the pooled path (D23 bars), and the spread per code before and after. */
  linearity: LinearityResult;
  before: SpreadSummary;
  after: SpreadSummary;
  notes: string[];
  ms: number;
  /** K24a (BL292): the changes per run, when the chosen model holds them. */
  runTerm?: RunTermResult;
  /** K30 (BL816): what a bend of the drift could hide in the INL (driftAlias.ts); `note`, the words' key, when that is worth a warning. */
  alias?: DriftAlias & { note?: 'inl.drift.alias' };
  /** K24b: asked for and not possible for this log, or (K31) picked and then left out for a drift that bends. */
  runLeft?: RunChangeLeft;
  /** K31 (BL834): with `auto`, the PRESS (V²) of a drift that bends at the runs' starts and middles, when a change per run was picked. */
  bendsPress?: number;
}

/** The inputs of the fit after the unique-visit and run filter, for the numpy check (`ref.py drift`). */
export interface DriftTable {
  code: number[];
  tMs: number[];
  mean: number[];
  se: number[];
  /** The visit's run (−1 outside every run). */
  run: number[];
}

const CURVE_POINTS = 64;
const PRESS_SLACK = 0.01;

/** Records the fit uses: each (visit, code) once, of the included runs. */
export function driftTable(records: ReadonlyArray<DriftRecord>, include: (run: number) => boolean): DriftTable {
  return drain(driftTableJob(records, include));
}

function* driftTableJob(records: ReadonlyArray<DriftRecord>, include: (run: number) => boolean): Work<DriftTable> {
  const seen = new Set<string>();
  const t: DriftTable = { code: [], tMs: [], mean: [], se: [], run: [] };
  const N = records.length;
  for (let i = 0; i < N; i++) {
    const r = records[i];
    if ((i & (CHUNK - 1)) === CHUNK - 1) yield i / N;
    if (!include(r.run) || !Number.isFinite(r.tMs)) continue;
    const k = `${r.visit}\u0000${r.code}`;
    if (seen.has(k)) continue;
    seen.add(k);
    t.code.push(r.code);
    t.tMs.push(r.tMs);
    t.mean.push(r.mean);
    t.se.push(r.se);
    t.run.push(r.run);
  }
  return t;
}

/** In-place Cholesky of a p×p row-major matrix; false when a pivot falls below 1e-12 of the largest diagonal. */
function cholesky(a: Float64Array, p: number): boolean {
  let dmax = 0;
  for (let i = 0; i < p; i++) dmax = Math.max(dmax, a[i * p + i]);
  for (let j = 0; j < p; j++) {
    let d = a[j * p + j];
    for (let k = 0; k < j; k++) d -= a[j * p + k] ** 2;
    if (!(d > 1e-12 * dmax)) return false;
    const l = Math.sqrt(d);
    a[j * p + j] = l;
    for (let i = j + 1; i < p; i++) {
      let s = a[i * p + j];
      for (let k = 0; k < j; k++) s -= a[i * p + k] * a[j * p + k];
      a[i * p + j] = s / l;
    }
  }
  return true;
}

function cholSolve(l: Float64Array, p: number, b: Float64Array): Float64Array {
  const y = Float64Array.from(b);
  for (let i = 0; i < p; i++) {
    for (let k = 0; k < i; k++) y[i] -= l[i * p + k] * y[k];
    y[i] /= l[i * p + i];
  }
  for (let i = p - 1; i >= 0; i--) {
    for (let k = i + 1; k < p; k++) y[i] -= l[k * p + i] * y[k];
    y[i] /= l[i * p + i];
  }
  return y;
}

interface Design {
  n: number;
  p: number;
  /** Row-major n×p drift columns. */
  x: Float64Array;
  /** Code group per record (dense index) and the number of groups. */
  grp: Int32Array;
  groups: number;
}

/** A model to fit: the degrees of o and g, and the change per run (null: none). */
interface Candidate {
  dO: number;
  dG: number;
  term: RunTerm | null;
  p: number;
  /** K31 (BL834): in place of the degrees, straight lines in time that bend at these times (s), for `bendsPress`. */
  bends?: number[];
}

function* design(t: DriftTable, c0: number, tRef: number, half: number, { dO, dG, term, p, bends }: Candidate): Work<Design> {
  const n = t.code.length;
  const x = new Float64Array(n * p);
  const idx = new Map<number, number>();
  const grp = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    if ((i & (CHUNK - 1)) === CHUNK - 1) yield i / n;
    const s = (t.tMs[i] - tRef) / half;
    if (bends) {
      for (let j = 0; j <= bends.length; j++) {
        const v = j ? Math.max(0, s - bends[j - 1]) : s;
        x[i * p + 2 * j] = v;
        x[i * p + 2 * j + 1] = v * (t.code[i] - c0);
      }
    }
    let sj = 1;
    for (let j = 0; j < Math.max(dO, dG); j++) {
      sj *= s;
      if (j < dO) x[i * p + j] = sj;
      if (j < dG) x[i * p + dO + j] = sj * (t.code[i] - c0);
    }
    if (term) termRow(term, t.code[i], t.run[i], x, i * p + dO + dG);
    let gI = idx.get(t.code[i]);
    if (gI === undefined) idx.set(t.code[i], (gI = idx.size));
    grp[i] = gI;
  }
  return { n, p, x, grp, groups: idx.size };
}

interface Fit {
  ok: boolean;
  theta: Float64Array;
  /** Cholesky factor of X̃ᵀWX̃ and the centred columns. */
  chol: Float64Array;
  xc: Float64Array;
  resid: Float64Array;
  /** Per group: Σw, weighted mean of y and of each column. */
  W: Float64Array;
  ybar: Float64Array;
  xbar: Float64Array;
}

/** Fixed-effects weighted least squares: centre per code, solve the drift part. */
function* solve(d: Design, y: ArrayLike<number>, w: ArrayLike<number>): Work<Fit> {
  const { n, p, x, grp, groups } = d;
  const every = sliceOf(p);
  const W = new Float64Array(groups);
  const ybar = new Float64Array(groups);
  const xbar = new Float64Array(groups * p);
  for (let i = 0; i < n; i++) {
    if ((i & (every - 1)) === every - 1) yield (0.3 * i) / n;
    const g = grp[i];
    W[g] += w[i];
    ybar[g] += w[i] * y[i];
    for (let j = 0; j < p; j++) xbar[g * p + j] += w[i] * x[i * p + j];
  }
  for (let g = 0; g < groups; g++) {
    ybar[g] /= W[g];
    for (let j = 0; j < p; j++) xbar[g * p + j] /= W[g];
  }
  const xc = new Float64Array(n * p);
  const a = new Float64Array(p * p);
  const b = new Float64Array(p);
  for (let i = 0; i < n; i++) {
    if ((i & (every - 1)) === every - 1) yield 0.3 + (0.5 * i) / n;
    const g = grp[i];
    const yc = y[i] - ybar[g];
    for (let j = 0; j < p; j++) xc[i * p + j] = x[i * p + j] - xbar[g * p + j];
    for (let j = 0; j < p; j++) {
      const v = w[i] * xc[i * p + j];
      b[j] += v * yc;
      for (let k = 0; k <= j; k++) a[j * p + k] += v * xc[i * p + k];
    }
  }
  for (let j = 0; j < p; j++) for (let k = 0; k < j; k++) a[k * p + j] = a[j * p + k];
  const ok = p === 0 || cholesky(a, p);
  const theta = ok && p ? cholSolve(a, p, b) : new Float64Array(p);
  const resid = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if ((i & (every - 1)) === every - 1) yield 0.8 + (0.2 * i) / n;
    let r = y[i] - ybar[grp[i]];
    for (let j = 0; j < p; j++) r -= xc[i * p + j] * theta[j];
    resid[i] = r;
  }
  return { ok, theta, chol: a, xc, resid, W, ybar, xbar };
}

/** Leave-one-out leverage of record i in an equal-weight fit: 1/n_code + x̃ᵢᵀ(X̃ᵀX̃)⁻¹x̃ᵢ. */
function leverage(f: Fit, d: Design, i: number, w: number): number {
  const p = d.p;
  let h = w / f.W[d.grp[i]];
  if (p) {
    const xi = f.xc.subarray(i * p, i * p + p);
    const z = cholSolve(f.chol, p, xi);
    let q = 0;
    for (let j = 0; j < p; j++) q += xi[j] * z[j];
    h += w * q;
  }
  return h;
}

function tauSq(f: Fit, t: DriftTable, d: Design): number {
  const dof = d.n - d.groups - d.p;
  if (dof <= 0) return 0;
  let rr = 0;
  let ss = 0;
  for (let i = 0; i < d.n; i++) {
    rr += f.resid[i] ** 2;
    ss += t.se[i] ** 2;
  }
  return Math.max(0, rr / dof - ss / d.n);
}

/** The two passes of a model: equal weights (PRESS, τ²), then w = 1/(se² + τ²). */
type ModelFit = { d: Design; f: Fit; press: number; tau2: number; w: Float64Array; kept: number[] };

/** K24a: the columns to fit with a change per run: every column of the change, then the powers of time (the first `time`
 *  columns) of which more than `ALIAS` of the square is left after the columns kept before them and the codes. */
function* independent(d: Design, time: number): Work<number[]> {
  const { n, p, x, grp, groups } = d;
  const every = sliceOf(p);
  const count = new Float64Array(groups);
  const mean = new Float64Array(groups * p);
  for (let i = 0; i < n; i++) {
    if ((i & (every - 1)) === every - 1) yield (0.2 * i) / n;
    count[grp[i]]++;
    for (let j = 0; j < p; j++) mean[grp[i] * p + j] += x[i * p + j];
  }
  const a = new Float64Array(p * p);
  const c = new Float64Array(p);
  for (let i = 0; i < n; i++) {
    if ((i & (every - 1)) === every - 1) yield 0.2 + (0.7 * i) / n;
    const g = grp[i];
    for (let j = 0; j < p; j++) c[j] = x[i * p + j] - mean[g * p + j] / count[g];
    for (let j = 0; j < p; j++) if (c[j]) for (let k = 0; k < p; k++) a[j * p + k] += c[j] * c[k];
  }
  const own = Float64Array.from({ length: p }, (_, j) => a[j * p + j]);
  const kept: number[] = [];
  for (let o = 0; o < p; o++) {
    const j = (o + time) % p;
    const v = a[j * p + j];
    if (!(v > ALIAS * own[j])) continue;
    kept.push(j);
    const row = a.slice(j * p, j * p + p);
    for (let r = 0; r < p; r++) {
      const f = row[r] / v;
      if (f) for (let k = 0; k < p; k++) a[r * p + k] -= f * row[k];
    }
  }
  return kept.sort((j, k) => j - k);
}

function columnsOf(d: Design, kept: number[]): Design {
  const q = kept.length;
  const x = new Float64Array(d.n * q);
  for (let i = 0; i < d.n; i++) for (let j = 0; j < q; j++) x[i * q + j] = d.x[i * d.p + kept[j]];
  return { ...d, p: q, x };
}

/** `known`: the PRESS when it is known already (driftPress.ts), so that the leverages are not computed again. */
function* fitModel(t: DriftTable, c0: number, tRef: number, half: number, c: Candidate, known?: number): Work<ModelFit> {
  let d = yield* part(design(t, c0, tRef, half, c), 0, c.term ? 0.05 : 0.1);
  let kept = Array.from({ length: c.p }, (_, j) => j);
  if (c.term || c.bends) {
    kept = yield* part(independent(d, c.dO + c.dG), 0.05, 0.1);
    if (kept.length < c.p) d = columnsOf(d, kept);
  }
  const every = sliceOf(d.p);
  const ones = new Float64Array(d.n).fill(1);
  const f1 = yield* part(solve(d, t.mean, ones), 0.1, 0.35);
  if (!f1.ok) return { d, f: f1, press: NaN, tau2: NaN, w: ones, kept };
  let press = known ?? 0;
  for (let i = 0; known === undefined && i < d.n; i++) {
    if ((i & (every - 1)) === every - 1) yield 0.35 + (0.4 * i) / d.n;
    const h = leverage(f1, d, i, 1);
    if (h < 1 - 1e-9) press += (f1.resid[i] / (1 - h)) ** 2;
  }
  const tau2 = tauSq(f1, t, d);
  const w = new Float64Array(d.n);
  for (let i = 0; i < d.n; i++) w[i] = 1 / Math.max(t.se[i] ** 2 + tau2, 1e-30);
  return { d, f: yield* part(solve(d, t.mean, w), 0.75, 1), press, tau2, w, kept };
}

function spreadOf(res: LinearityResult): SpreadSummary {
  let mx = 0;
  let s2 = 0;
  let n = 0;
  for (const s of res.spread) {
    if (s.runs < 2 || !Number.isFinite(s.sd)) continue;
    mx = Math.max(mx, s.sd);
    s2 += s.sd * s.sd;
    n++;
  }
  return { maxV: n ? mx : NaN, rmsV: n ? Math.sqrt(s2 / n) : NaN, codes: n };
}

/**
 * K31 (BL834): a drift that takes a new slope with each run leaves every run an offset and a gain of its own, which
 * a change per run follows better than the polynomials do, and then the changes and the narrow bars that come with them
 * are wrong. So a change per run that the cross-validation picks must also predict the visits better than o(t) and g(t)
 * of straight lines that bend at the runs' starts, alone or also halfway to the next start (for drifts that curve), the
 * better of the two. That model is a witness only: it is never the result (as a drift model it bends the INL where a bit
 * weight moved, notes-K24a.md). null: no such model to compare with. With two runs a bend at the second one's start is an
 * offset and a gain change of that run, so there is nothing to tell apart: from three runs on.
 */
function* bendsPress(t: DriftTable, c0: number, tRef: number, half: number, runs: number[]): Work<number | null> {
  const from = new Map<number, number>();
  for (let i = 0; i < t.code.length; i++) if (t.run[i] >= 0) from.set(t.run[i], Math.min(from.get(t.run[i]) ?? Infinity, (t.tMs[i] - tRef) / half));
  const starts = runs.map((r) => from.get(r)!).sort((a, b) => a - b);
  const free = t.code.length - new Set(t.code).size;
  let press: number | null = null;
  if (runs.length < 3) return null;
  for (const bends of [starts.slice(1), starts.flatMap((v, i) => [v, (v + (starts[i + 1] ?? 1)) / 2]).slice(1)]) {
    const p = 2 * (bends.length + 1);
    if (free - p < 2) break;
    const m = yield* fitModel(t, c0, tRef, half, { dO: 0, dG: 0, term: null, p, bends });
    if (m.f.ok && Number.isFinite(m.press) && (press === null || m.press < press)) press = m.press;
  }
  return press;
}

/** The candidate models, fewest terms first: every pair of degrees with every change per run. */
function candidates(set: DriftSettings, terms: Array<RunTerm | null>): Candidate[] {
  const os = set.offsetDegree === 'auto' ? Array.from({ length: set.maxOffsetDegree + 1 }, (_, i) => i) : [set.offsetDegree];
  const gs = set.gainDegree === 'auto' ? Array.from({ length: set.maxGainDegree + 1 }, (_, i) => i) : [set.gainDegree];
  const out: Candidate[] = [];
  for (const term of terms) for (const dO of os) for (const dG of gs) out.push({ dO, dG, term, p: dO + dG + termSize(term) });
  return out.sort((a, b) => a.p - b.p || a.dG - b.dG);
}

/**
 * The drift model on the records of one log (or a pair's differential): `records` as the pooled path's, each with its
 * visit's middle time. `pooled` is the pooled path's result on the same records and settings (for the spread before).
 */
export function analyseDrift(
  records: ReadonlyArray<DriftRecord>, runs: ReadonlyArray<RunMeta>, lin: Partial<LinearitySettings>, pooled: LinearityResult,
  settings: Partial<DriftSettings> = {}, codeStep = 1,
): DriftResult {
  return drain(analyseDriftJob(records, runs, lin, pooled, settings, codeStep));
}

/** `analyseDrift` sliced (K4). */
export function* analyseDriftJob(
  records: ReadonlyArray<DriftRecord>, runs: ReadonlyArray<RunMeta>, lin: Partial<LinearitySettings>, pooled: LinearityResult,
  settings: Partial<DriftSettings> = {}, codeStep = 1,
): Work<DriftResult> {
  const t0 = performance.now();
  const set: DriftSettings = { ...DEFAULT_DRIFT_SETTINGS, ...settings };
  const notes: string[] = [];
  const t = yield* part(driftTableJob(records, includeFn(runs, lin.runs ?? pooled.settings.runs)), 0, 0.03);
  const n = t.code.length;
  let cMin = Infinity;
  let cMax = -Infinity;
  let tMin = Infinity;
  let tMax = -Infinity;
  for (let i = 0; i < n; i++) {
    cMin = Math.min(cMin, t.code[i]);
    cMax = Math.max(cMax, t.code[i]);
    tMin = Math.min(tMin, t.tMs[i]);
    tMax = Math.max(tMax, t.tMs[i]);
  }
  const c0 = n ? (cMin + cMax) / 2 : 0;
  const tRef = n ? (tMin + tMax) / 2 : 0;
  const half = n && tMax > tMin ? (tMax - tMin) / 2 : 1;
  const groups = new Set(t.code).size;

  type Picked = { c: Candidate; press: number; fit: ModelFit | null };
  let models: DriftModel[] = [];
  let best: Picked | null = null;
  let none: ModelFit | null = null;
  let bestPlain: Picked | null = null;
  let bends: number | null = null;
  const plain: Candidate = { dO: 0, dG: 0, term: null, p: 0 };
  let runLeft: RunChangeLeft | undefined;
  const cands = candidates(set, runTerms(set.runChange ?? 'auto', t, lin.bitModel ?? pooled.settings.bitModel ?? {}, notes, (why) => (runLeft = why)));
  const fits = (c: Candidate): boolean => c.p === 0 || n - groups - c.p >= 2;
  // K31: the models with a change per run are compared at once (driftPress.ts) and only the best one is fitted; each is
  // fitted on its own when that one turns out singular, which is rare.
  const wide = cands.filter((c) => c.term && fits(c));
  let at = 0.03;
  for (let quick = wide.length > 0; ; quick = false) {
    models = [];
    best = none = bestPlain = null;
    const press = new Map<Candidate, { params: number; press: number }>();
    if (quick) (yield* part(runPress(t, c0, tRef, half, wide[0].term!, wide), at, at + 0.3)).forEach((v, i) => press.set(wide[i], v));
    if (quick) at += 0.3;
    // Progress by the work: a model's passes cost its columns squared.
    const cost = cands.map((c) => (press.has(c) ? 0 : 1 + c.p + c.p * c.p * 0.25));
    const total = cost.reduce((a, b) => a + b, 0) || 1;
    const to = quick ? 0.55 : 0.75;
    let done = 0;
    for (let k = 0; k < cands.length; k++) {
      const c = cands[k];
      const about = { offsetDegree: c.dO, gainDegree: c.dG, ...(c.term ? { runChange: true as const } : {}) };
      const from = at + ((to - at) * done) / total;
      done += cost[k];
      if (!fits(c)) {
        models.push({ ...about, params: c.p, press: NaN, singular: true });
        continue;
      }
      const v = press.get(c);
      const m: ModelFit | null = v ? null : yield* part(fitModel(t, c0, tRef, half, c), from, at + ((to - at) * done) / total);
      if (!c.p) none = m;
      const singular = m ? !m.f.ok : false;
      const q = m ? m.press : v!.press;
      models.push({ ...about, params: m ? m.d.p : v!.params, press: q, singular });
      if (singular || !Number.isFinite(q)) continue;
      if (!best || q < best.press * (1 - PRESS_SLACK)) best = { c, press: q, fit: m };
      if (!c.term && (!bestPlain || q < bestPlain.press * (1 - PRESS_SLACK))) bestPlain = { c, press: q, fit: m };
    }
    if (!best?.c.term || best.fit) break;
    at = to;
    best.fit = yield* part(fitModel(t, c0, tRef, half, best.c, best.press), at, 0.75);
    if (best.fit.f.ok) break;
  }
  if (!best) best = { c: plain, press: NaN, fit: null };
  if (best.c.term && set.runChange === 'auto') {
    bends = yield* part(bendsPress(t, c0, tRef, half, best.c.term.runs), 0.75, 0.75);
    if (bends !== null && bends < best.press && bestPlain) {
      runLeft = { why: 'bends', runs: best.c.term.runs.length, visits: n };
      notes.push("The change per run is left out of the drift model: a drift that bends with the runs predicts the visits better.");
      best = bestPlain;
    }
  }
  const skipped = models.filter((m) => m.singular && m.params > 0).length;
  if (skipped) notes.push(`${skipped} model(s) left out: their drift cannot be told apart from the INL with these visits (or too few repeated visits).`);
  const { dO, dG, term, p } = best.c;
  const chosen = best.fit ?? (yield* part(fitModel(t, c0, tRef, half, best.c), 0.75, 0.75));
  none ??= yield* part(fitModel(t, c0, tRef, half, plain), 0.75, 0.75);
  // The fit's q columns, `kept` of the model's p (all of them without a change per run).
  const { d, f, kept } = chosen;
  const q = d.p;
  const theta = new Float64Array(p);
  for (let j = 0; j < q; j++) theta[kept[j]] = f.theta[j];

  // Covariance (X̃ᵀWX̃)⁻¹ and the final τ from the weighted fit's residuals (same rule).
  const cov = new Float64Array(p * p);
  for (let j = 0; j < q; j++) {
    const e = new Float64Array(q);
    e[j] = 1;
    const col = cholSolve(f.chol, q, e);
    for (let k = 0; k < q; k++) cov[kept[k] * p + kept[j]] = col[k];
  }
  const tau2 = tauSq(f, t, d);
  let rr = 0;
  for (let i = 0; i < n; i++) rr += f.resid[i] ** 2;

  // o(t) and g(t) with their uncertainties on a grid over the span.
  const basis = (s: number, which: 'o' | 'g'): Float64Array => {
    const v = new Float64Array(p);
    let sj = 1;
    const deg = which === 'o' ? dO : dG;
    const off = which === 'o' ? 0 : dO;
    for (let j = 0; j < deg; j++) {
      sj *= s;
      v[off + j] = sj;
    }
    return v;
  };
  const quad = (v: Float64Array): [number, number] => {
    let m = 0;
    let q = 0;
    for (let j = 0; j < p; j++) {
      m += v[j] * theta[j];
      for (let k = 0; k < p; k++) q += v[j] * cov[j * p + k] * v[k];
    }
    return [m, Math.sqrt(Math.max(0, q))];
  };
  const curve: DriftCurve = { tMs: new Float64Array(CURVE_POINTS), o: new Float64Array(CURVE_POINTS), oU: new Float64Array(CURVE_POINTS), g: new Float64Array(CURVE_POINTS), gU: new Float64Array(CURVE_POINTS) };
  const oR: [number, number] = [0, 0];
  const gR: [number, number] = [0, 0];
  for (let k = 0; k < CURVE_POINTS; k++) {
    const s = -1 + (2 * k) / (CURVE_POINTS - 1);
    curve.tMs[k] = tRef + s * half;
    [curve.o[k], curve.oU[k]] = quad(basis(s, 'o'));
    [curve.g[k], curve.gU[k]] = quad(basis(s, 'g'));
    oR[0] = Math.min(oR[0], curve.o[k]);
    oR[1] = Math.max(oR[1], curve.o[k]);
    gR[0] = Math.min(gR[0], curve.g[k]);
    gR[1] = Math.max(gR[1], curve.g[k]);
  }

  // L(code): the code's weighted mean of the corrected visits; u from 1/Σw and the model's part a_cᵀ Cov a_c.
  const levels: DriftLevel[] = [];
  const codeOf = new Map<number, number>();
  for (let i = 0; i < n; i++) if (!codeOf.has(d.grp[i])) codeOf.set(d.grp[i], t.code[i]);
  const counts = new Int32Array(d.groups);
  for (let i = 0; i < n; i++) counts[d.grp[i]]++;
  for (let g = 0; g < d.groups; g++) {
    let corr = 0;
    let v = 0;
    for (let j = 0; j < q; j++) {
      corr += f.xbar[g * q + j] * f.theta[j];
      for (let k = 0; k < q; k++) v += f.xbar[g * q + j] * cov[kept[j] * p + kept[k]] * f.xbar[g * q + k];
    }
    const uModel = Math.sqrt(Math.max(0, v));
    levels.push({ code: codeOf.get(g)!, value: f.ybar[g] - corr, u: Math.sqrt(1 / f.W[g] + uModel * uModel), uModel, visits: counts[g] });
  }
  levels.sort((a, b) => a.code - b.code);

  // The corrected visits through the pooled path, and (BL291) each code's mean model row as that path weighs its visits.
  const lset = { ...pooled.settings, ...lin };
  const inc = includeFn(runs, lset.runs);
  const sumW = new Map<number, number>();
  const sumX = new Map<number, Float64Array>();
  const seen = new Map<number, Set<number>>();
  const xr = new Float64Array(p);
  const corrected: LinearityRecord[] = [];
  for (let i = 0; i < records.length; i++) {
    if ((i & (CHUNK - 1)) === CHUNK - 1) yield 0.75 + (0.03 * i) / records.length;
    const r = records[i];
    const s = (r.tMs - tRef) / half;
    let c = 0;
    let sj = 1;
    for (let j = 0; j < Math.max(dO, dG); j++) {
      sj *= s;
      if (j < dO) c += theta[j] * (xr[j] = sj);
      if (j < dG) {
        c += theta[dO + j] * sj * (r.code - c0);
        xr[dO + j] = sj * (r.code - c0);
      }
    }
    if (term) {
      termRow(term, r.code, r.run, xr, dO + dG);
      for (let j = dO + dG; j < p; j++) c += theta[j] * xr[j];
    }
    const fin = Number.isFinite(c);
    corrected.push({ row: r.row, code: r.code, visit: r.visit, run: r.run, n: r.n, mean: fin ? r.mean - c : r.mean, se: r.se });
    if (!p || !inc(r.run)) continue;
    let sv = seen.get(r.code);
    if (!sv) seen.set(r.code, (sv = new Set()));
    if (sv.has(r.visit)) continue;
    sv.add(r.visit);
    const w = lset.weights === 'readings' ? r.n : 1;
    let x = sumX.get(r.code);
    if (!x) sumX.set(r.code, (x = new Float64Array(p)));
    sumW.set(r.code, (sumW.get(r.code) ?? 0) + w);
    if (fin) for (let j = 0; j < p; j++) x[j] += w * xr[j];
  }
  let model: ModelTerm | null = null;
  if (p) {
    const rows = new Map<number, Float64Array>();
    for (const [code, x] of sumX) rows.set(code, x.map((v) => v / sumW.get(code)!));
    model = { rows, cov, p, df: n - d.groups - q };
    let lo = Infinity;
    let hi = -Infinity;
    for (const l of levels) {
      lo = Math.min(lo, l.value);
      hi = Math.max(hi, l.value);
    }
    for (const a of rows.values()) {
      let q = 0;
      for (let j = 0; j < p; j++) for (let k = 0; k < p; k++) q += a[j] * cov[j * p + k] * a[k];
      if (!(Math.sqrt(Math.max(0, q)) <= hi - lo) || !(model.df > 0)) model = null;
      if (!model) break;
    }
    if (!model) notes.push("The drift model's coefficients are too poorly fixed to carry into the error bars; the corrected bars leave them out.");
  }
  let runTerm: RunTermResult | undefined;
  if (term) {
    const held = (from: number, deg: number) => Array.from({ length: deg }, (_, j) => j + 1).filter((j) => !kept.includes(from + j - 1));
    runTerm = { ...runTermResult(term, theta, cov, p), heldOffset: held(0, dO), heldGain: held(dO, dG) };
    model = { ...(model ?? { rows: new Map(), cov: new Float64Array(p * p), p, df: Infinity }), runs: runTermModel(term, runTerm.sigma, levels.map((l) => l.code)) };
  }
  const linearity = yield* part(linearityOfRecordsJob(corrected, runs, lset, codeStep, pooled.idealUsed, model, dO + dG ? Math.max(dO, dG + 1) : 0), 0.78, 0.97);
  let alias: DriftResult['alias'];
  const T = linearity.table.terminal;
  if (T && q && n - groups - q > 0) {
    // What the model takes off each visit about its code's mean level, with the uncertainty of the coefficients. K31: the
    // drift alone where the changes per run were found to predict the visits better than a drift that bends.
    const seen = kept.map((j) => bends === null || j < dO + dG);
    const correction = new Float64Array(n);
    const correctionU = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      if ((i & (CHUNK - 1)) === CHUNK - 1) yield 0.97;
      let v = 0;
      for (let j = 0; j < q; j++) {
        if (!seen[j]) continue;
        const xj = d.x[i * q + j];
        correction[i] += xj * f.theta[j];
        for (let k = 0; k < q; k++) if (seen[k]) v += xj * cov[kept[j] * p + kept[k]] * d.x[i * q + k];
      }
      correctionU[i] = Math.sqrt(Math.max(0, v));
    }
    const a = yield* part(driftAliasJob({
      code: t.code, tMs: t.tMs, run: t.run, x: d.x, q, w: chosen.w, resid: f.resid, df: n - groups - q, correction, correctionU, c0, tRef, half, offsetDegree: dO, gainDegree: dG,
      codes: linearity.table.levels.map((l) => l.code), barsV: Array.from(T.inlU, (v, i) => v * T.inlK[i] * Math.abs(T.lsb)),
    }), 0.97, 1);
    alias = { ...a, ...(a.ratio >= ALIAS_WARN ? { note: 'inl.drift.alias' as const } : {}) };
  }
  if (p === 0) notes.push('No drift term is supported by the repeated visits: the model equals the pooled levels.');
  return {
    settings: set, offsetDegree: dO, gainDegree: dG, models, c0, tRefMs: tRef, halfSpanMs: half, coef: Array.from(theta), cov: Array.from(cov),
    tauV: Math.sqrt(tau2), tauNoneV: Math.sqrt(none.f.ok ? tauSq(none.f, t, none.d) : NaN), residualRmsV: n ? Math.sqrt(rr / n) : NaN, records: n,
    levels, curve, oRangeV: oR, gRangeV: gR, linearity, before: spreadOf(pooled), after: spreadOf(linearity), notes, ms: performance.now() - t0,
    ...(runTerm ? { runTerm } : {}), ...(alias ? { alias } : {}), ...(runLeft ? { runLeft } : {}), ...(bends !== null ? { bendsPress: bends } : {}),
  };
}

/** Records of a log with their visit's middle time (`levelRecords` plus `steps.visits[visit]`). */
export function withTimes(records: ReadonlyArray<LinearityRecord>, timeOf: (visit: number) => number): DriftRecord[] {
  return drain(withTimesJob(records, timeOf));
}

/** `withTimes` sliced (K4). */
export function* withTimesJob(records: ReadonlyArray<LinearityRecord>, timeOf: (visit: number) => number): Work<DriftRecord[]> {
  const out: DriftRecord[] = [];
  for (let i = 0; i < records.length; i++) {
    if ((i & (CHUNK - 1)) === CHUNK - 1) yield i / records.length;
    const r = records[i];
    out.push({ ...r, tMs: timeOf(r.visit) });
  }
  return out;
}
