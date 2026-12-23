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
 * K4 (BL248): `analyseDriftJob` is the same computation sliced (work.ts), a yield after every `CHUNK` records of each
 * pass; `analyseDrift` runs it in one call.
 */

import { driftSpec, knotPart, modelRow, NO_PART, partColumns, polyPart, type DriftBasis, type DriftSpec, type RunTerm, type TimePart } from './driftBasis';
import { runTermCandidates, runTermModel, runTermResult, type RunChange, type RunTermResult } from './driftRuns';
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
  /** BL292: the time basis of o(t) and g(t); absent is `poly`. With `linear` the degrees are segments between knots at
   *  runs' starts (0 none, 1 a line). `auto` also tries the piecewise-linear ones beside the polynomials. */
  basis?: 'poly' | 'linear' | 'spline' | 'auto';
  /** BL292: a change of the levels from run to run fitted with o(t) and g(t); absent is `none` (driftRuns.ts). */
  runChange?: RunChange;
}

export const DEFAULT_DRIFT_SETTINGS: Readonly<DriftSettings> = Object.freeze({ offsetDegree: 'auto', gainDegree: 'auto', maxOffsetDegree: 4, maxGainDegree: 2 });

/** A linearity record with its visit's middle time (ms, on the log's own clock). */
export interface DriftRecord extends LinearityRecord {
  tMs: number;
}

export interface DriftModel {
  offsetDegree: number;
  gainDegree: number;
  params: number;
  /** Leave-one-visit-out sum of squares (V²) of the equal-weight fit; NaN when the model is singular. */
  press: number;
  singular: boolean;
  /** BL292, on models other than the polynomials: the basis of o and g, and the per-run change's design columns. */
  basis?: DriftBasis;
  runColumns?: number[];
}

/** BL292: o(t) and g(t) at the knots of a piecewise model. */
export interface DriftKnots extends DriftCurve {
  basis: DriftBasis;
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
  /** Coefficients: o's s¹…s^do (V), then g's s¹…s^dg (V per code); their covariance, row-major. */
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
  /** BL292: the basis of the chosen o and g when it is not the polynomials, with the values at its knots. */
  basis?: DriftBasis;
  oKnots?: DriftKnots;
  gKnots?: DriftKnots;
  /** BL292: the change per run, when the chosen model holds one. */
  runTerm?: RunTermResult;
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

const isPoly = (m: DriftSpec): boolean => m.o.basis === 'poly' && m.g.basis === 'poly' && !m.term;

function* design(t: DriftTable, c0: number, tRef: number, half: number, m: DriftSpec): Work<Design> {
  const n = t.code.length;
  const p = m.p;
  const dO = m.o.n;
  const dG = m.g.n;
  const poly = isPoly(m);
  const x = new Float64Array(n * p);
  const idx = new Map<number, number>();
  const grp = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    if ((i & (CHUNK - 1)) === CHUNK - 1) yield i / n;
    const s = (t.tMs[i] - tRef) / half;
    if (poly) {
      let sj = 1;
      for (let j = 0; j < Math.max(dO, dG); j++) {
        sj *= s;
        if (j < dO) x[i * p + j] = sj;
        if (j < dG) x[i * p + dO + j] = sj * (t.code[i] - c0);
      }
    } else modelRow(m, s, t.code[i], c0, t.run[i], x.subarray(i * p, i * p + p));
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
  const W = new Float64Array(groups);
  const ybar = new Float64Array(groups);
  const xbar = new Float64Array(groups * p);
  for (let i = 0; i < n; i++) {
    if ((i & (CHUNK - 1)) === CHUNK - 1) yield (0.3 * i) / n;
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
    if ((i & (CHUNK - 1)) === CHUNK - 1) yield 0.3 + (0.5 * i) / n;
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
    if ((i & (CHUNK - 1)) === CHUNK - 1) yield 0.8 + (0.2 * i) / n;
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

/** BL292: with a change per run in the model, columns of o(t) and g(t) that follow from it (runs all in one direction
 *  at one pace: a line in time is an offset and a gain per run) are left out, their coefficients 0, in place of the
 *  whole model: what is left over, as a bend of the gain within the runs, is still fitted. The term's own columns come
 *  first; a column is kept when more than `ALIAS` of its square is left after the kept ones and the codes. */
function* independent(d: Design, from: number): Work<number[]> {
  const { n, p, x, grp, groups } = d;
  const cnt = new Float64Array(groups);
  const bar = new Float64Array(groups * p);
  for (let i = 0; i < n; i++) {
    if ((i & (CHUNK - 1)) === CHUNK - 1) yield (0.3 * i) / n;
    cnt[grp[i]]++;
    for (let j = 0; j < p; j++) bar[grp[i] * p + j] += x[i * p + j];
  }
  const a = new Float64Array(p * p);
  const c = new Float64Array(p);
  for (let i = 0; i < n; i++) {
    if ((i & (CHUNK - 1)) === CHUNK - 1) yield 0.3 + (0.7 * i) / n;
    const g = grp[i];
    for (let j = 0; j < p; j++) c[j] = x[i * p + j] - bar[g * p + j] / cnt[g];
    for (let j = 0; j < p; j++) if (c[j]) for (let k = 0; k < p; k++) a[j * p + k] += c[j] * c[k];
  }
  const order = [...Array.from({ length: p - from }, (_, j) => from + j), ...Array.from({ length: from }, (_, j) => j)];
  const own = Float64Array.from({ length: p }, (_, j) => a[j * p + j]);
  const kept: number[] = [];
  for (const j of order) {
    const v = a[j * p + j];
    if (!(v > ALIAS * own[j])) continue;
    kept.push(j);
    const row = a.slice(j * p, j * p + p);
    for (let r = 0; r < p; r++) {
      const q = row[r] / v;
      if (q) for (let k = 0; k < p; k++) a[r * p + k] -= q * row[k];
    }
  }
  return kept.sort((q, r) => q - r);
}

const ALIAS = 1e-6;

function columnsOf(d: Design, kept: number[]): Design {
  const q = kept.length;
  const x = new Float64Array(d.n * q);
  for (let i = 0; i < d.n; i++) for (let j = 0; j < q; j++) x[i * q + j] = d.x[i * d.p + kept[j]];
  return { ...d, p: q, x };
}

function* fitModel(t: DriftTable, c0: number, tRef: number, half: number, m: DriftSpec): Work<ModelFit> {
  const full = yield* part(design(t, c0, tRef, half, m), 0, 0.1);
  const kept = m.term ? yield* part(independent(full, m.o.n + m.g.n), 0.1, 0.1) : Array.from({ length: m.p }, (_, j) => j);
  const d = m.term && kept.length < m.p ? columnsOf(full, kept) : full;
  const ones = new Float64Array(d.n).fill(1);
  const f1 = yield* part(solve(d, t.mean, ones), 0.1, 0.35);
  if (!f1.ok) return { d, f: f1, press: NaN, tau2: NaN, w: ones, kept };
  let press = 0;
  for (let i = 0; i < d.n; i++) {
    if ((i & (CHUNK - 1)) === CHUNK - 1) yield 0.35 + (0.4 * i) / d.n;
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

/** The candidate models, fewest columns first: every pair of degrees, the piecewise pairs of `linear`, `spline` or `auto`
 *  (up to `MAX_SEGMENTS`, with more runs than that every second, fourth … start), each with every per-run change. */
function candidates(set: DriftSettings, starts: number[], terms: Array<RunTerm | null>): DriftSpec[] {
  const upTo = (v: 'auto' | number, max: number) => (v === 'auto' ? Array.from({ length: max + 1 }, (_, i) => i) : [v]);
  const basis = set.basis ?? 'poly';
  const pairs: Array<[TimePart, TimePart]> = [];
  if (basis === 'poly' || basis === 'auto') {
    for (const o of upTo(set.offsetDegree, set.maxOffsetDegree)) for (const g of upTo(set.gainDegree, set.maxGainDegree)) pairs.push([polyPart(o), polyPart(g)]);
  }
  const most = Math.min(starts.length + 1, MAX_SEGMENTS);
  const segments = [0, 1, 2, 3, 4, 6, 8].filter((k) => k <= most);
  for (const kind of basis === 'auto' ? (['linear'] as const) : basis === 'poly' ? [] : [basis]) {
    for (const o of set.offsetDegree === 'auto' ? segments : [Math.min(set.offsetDegree, most)]) {
      for (const g of set.gainDegree === 'auto' ? segments : [Math.min(set.gainDegree, most)]) {
        // `auto` has the lines among the polynomials.
        if (basis === 'auto' && o < 2 && g < 2) continue;
        pairs.push([knotPart(kind, starts, o), knotPart(kind, starts, g)]);
      }
    }
  }
  const out: DriftSpec[] = [];
  for (const [o, g] of pairs) for (const term of terms) out.push(driftSpec(o, g, term));
  return out.sort((a, b) => a.p - b.p || a.g.n - b.g.n);
}

const MAX_SEGMENTS = 8;

const basisOf = (m: DriftSpec): DriftBasis => (m.o.basis !== 'poly' ? m.o.basis : m.g.basis);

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

  const models: DriftModel[] = [];
  let best: { m: DriftSpec; press: number; fit: ModelFit | null } | null = null;
  let none: ModelFit | null = null;
  // BL292: the later runs' first visits (knots), and the per-run changes to try.
  const starts = set.basis && set.basis !== 'poly' ? runStarts(t).map((x) => (x - tRef) / half) : [];
  const bitModel = lin.bitModel ?? pooled.settings.bitModel ?? {};
  const terms = runTermCandidates(set.runChange ?? 'none', t, bitModel, notes);
  const cands = candidates(set, starts, terms);
  const fitShare = (k: number) => 0.03 + (0.72 * k) / cands.length;
  for (let k = 0; k < cands.length; k++) {
    const c = cands[k];
    const params = c.p;
    const about = {
      offsetDegree: c.o.n, gainDegree: c.g.n, params,
      ...(basisOf(c) !== 'poly' ? { basis: basisOf(c) } : {}), ...(c.term ? { runColumns: c.term.columns.slice() } : {}),
    };
    if (n - groups - params < 2 && params > 0) {
      models.push({ ...about, press: NaN, singular: true });
      continue;
    }
    const m = yield* part(fitModel(t, c0, tRef, half, c), fitShare(k), fitShare(k + 1));
    if (!params) none = m;
    const singular = !m.f.ok;
    if (c.term) about.params = m.d.p;
    models.push({ ...about, press: m.press, singular });
    if (singular || !Number.isFinite(m.press)) continue;
    if (!best || m.press < best.press * (1 - PRESS_SLACK)) best = { m: c, press: m.press, fit: m };
  }
  if (!best) best = { m: driftSpec(NO_PART, NO_PART), press: NaN, fit: null };
  const skipped = models.filter((m) => m.singular && m.params > 0).length;
  if (skipped) notes.push(`${skipped} model(s) left out: their drift cannot be told apart from the INL with these visits (or too few repeated visits).`);
  const spec = best.m;
  const dO = spec.o.n;
  const dG = spec.g.n;
  const chosen = best.fit ?? (yield* part(fitModel(t, c0, tRef, half, spec), 0.75, 0.75));
  if (!none) none = yield* part(fitModel(t, c0, tRef, half, driftSpec(NO_PART, NO_PART)), 0.75, 0.75);
  const { d, f, kept } = chosen;
  const p = spec.p;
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
    if (which === 'o') partColumns(spec.o, s, v, 0);
    else partColumns(spec.g, s, v, dO);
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
  const curveOf = (at: ArrayLike<number>): DriftCurve => {
    const K = at.length;
    const c: DriftCurve = { tMs: new Float64Array(K), o: new Float64Array(K), oU: new Float64Array(K), g: new Float64Array(K), gU: new Float64Array(K) };
    for (let k = 0; k < K; k++) {
      c.tMs[k] = tRef + at[k] * half;
      [c.o[k], c.oU[k]] = quad(basis(at[k], 'o'));
      [c.g[k], c.gU[k]] = quad(basis(at[k], 'g'));
    }
    return c;
  };
  // A piecewise curve also has its knots among the points, so a line drawn through them shows the bends.
  const grid = Array.from({ length: CURVE_POINTS }, (_, k) => -1 + (2 * k) / (CURVE_POINTS - 1));
  const curve = curveOf(isPoly(spec) || basisOf(spec) === 'poly' ? grid : [...new Set([...grid, ...spec.o.knots, ...spec.g.knots])].sort((a, b) => a - b));
  const oR: [number, number] = [0, 0];
  const gR: [number, number] = [0, 0];
  for (let k = 0; k < curve.tMs.length; k++) {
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
  const poly = isPoly(spec);
  const corrected: LinearityRecord[] = [];
  for (let i = 0; i < records.length; i++) {
    if ((i & (CHUNK - 1)) === CHUNK - 1) yield 0.75 + (0.03 * i) / records.length;
    const r = records[i];
    const s = (r.tMs - tRef) / half;
    let c = 0;
    if (poly) {
      let sj = 1;
      for (let j = 0; j < Math.max(dO, dG); j++) {
        sj *= s;
        if (j < dO) c += theta[j] * (xr[j] = sj);
        if (j < dG) {
          c += theta[dO + j] * sj * (r.code - c0);
          xr[dO + j] = sj * (r.code - c0);
        }
      }
    } else {
      modelRow(spec, s, r.code, c0, r.run, xr);
      for (let j = 0; j < p; j++) c += theta[j] * xr[j];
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
  // BL292: the change per run is out of the corrected visits, so the run model below no longer sees it; its scatter about
  // the levels it was drawn from joins the bars here, once (driftRuns.ts).
  const term = spec.term ? runTermResult(spec.term, theta, cov, p) : null;
  if (spec.term && term) model = { ...(model ?? { rows: new Map(), cov: new Float64Array(p * p), p, df: Infinity }), runs: runTermModel(spec.term, term, levels.map((l) => l.code)) };
  const smooth = !dO && !dG ? 0 : Math.max(withinRun(spec.o), withinRun(spec.g) + 1);
  const linearity = yield* part(linearityOfRecordsJob(corrected, runs, lset, codeStep, pooled.idealUsed, model, smooth), 0.78, 1);
  if (p === 0) notes.push('No drift term is supported by the repeated visits: the model equals the pooled levels.');
  return {
    settings: set, offsetDegree: dO, gainDegree: dG, models, c0, tRefMs: tRef, halfSpanMs: half, coef: Array.from(theta), cov: Array.from(cov),
    tauV: Math.sqrt(tau2), tauNoneV: Math.sqrt(none.f.ok ? tauSq(none.f, t, none.d) : NaN), residualRmsV: n ? Math.sqrt(rr / n) : NaN, records: n,
    levels, curve, oRangeV: oR, gRangeV: gR, linearity, before: spreadOf(pooled), after: spreadOf(linearity), notes, ms: performance.now() - t0,
    ...(basisOf(spec) !== 'poly' ? {
      basis: basisOf(spec), oKnots: { basis: spec.o.basis, ...curveOf(spec.o.knots) }, gKnots: { basis: spec.g.basis, ...curveOf(spec.g.knots) },
    } : {}),
    ...(term ? { runTerm: term } : {}),
  };
}

/** Degree in time a part has within one run: a piecewise-linear one bends at runs' starts only. */
const withinRun = (t: TimePart): number => (t.basis === 'poly' ? t.n : t.basis === 'linear' ? 1 : 3);

/** The first visit's time of every run in the table but the first run, ascending (ms). */
function runStarts(t: DriftTable): number[] {
  const at = new Map<number, number>();
  for (let i = 0; i < t.code.length; i++) if (t.run[i] >= 0) at.set(t.run[i], Math.min(at.get(t.run[i]) ?? Infinity, t.tMs[i]));
  return [...at.values()].sort((a, b) => a - b).slice(1);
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
