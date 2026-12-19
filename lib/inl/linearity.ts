// The linearity stage of the INL & DNL analyser (steps L4a and L4b of docs/inl-dnl/milestones.md; D8, D9, D10, D18,
// D22, D23 of decisions.md; research-methods.md §2 and §4): per code the pooled level and its uncertainty, the
// terminal-based, independently based and ideal lines, LSB, offset and gain error, DNL and INL with uncertainties and
// 95 % coverage factors, monotonicity, the combination of runs (pooled or normalised per run), per-run results, run
// differences and the spread per code; for a pair the same for P, N and the differential (matched in time or pooled
// separately) and the common mode against code. Framework-free; O(codes + visits), as one call or sliced (`…Job`,
// K4: work.ts). The per-code pooling (visitDf, buildLevels, poolLevel) and the run-to-run terms of the steps
// (stepTerms) are in linearityPool.ts.
import type {
  CodeSpread, CommonMode, Extreme, IdealErrors, LineResult, LinearityRecord, LinearityResult, LinearitySettings, LinearityTable,
  PairLinearity, PairLinearitySettings, PooledLevel, PooledRunLinearity, RunDifference, RunLinearity, RunToRunFrom, RunToRunSummary, StepInfo,
} from './linearityTypes';
import { idealOnCodes, resolveDiffIdeal, resolveIdeal, typedIdeal, type IdealFrom, type ResolvedIdeal } from './fullscale';
import type { LevelsResult } from './levelTypes';
import { denWith, modelVariances, type ModelTerm } from './linearityModel';
import { buildLevelsJob, over, stepTermsJob, wsDf, type LevelParts, type Obs, type StepRunTerm } from './linearityPool';
import { normaliseJob } from './linearityNorm';
import type { PairResult } from './pairTypes';
import { maxOf, minOf, studentT975 } from './robust';
import type { StepsResult } from './types';
import { CHUNK, drain, part, type Work } from './work';

export { buildLevels, poolLevel, visitDf, type BuiltLevels, type LevelParts, type StepRunTerm } from './linearityPool';

export const DEFAULT_LINEARITY_SETTINGS: Readonly<LinearitySettings> = Object.freeze({
  combine: 'pooled', weights: 'readings', runs: 'dominant', line: 'terminal', ideal: null,
});

export const DEFAULT_PAIR_LINEARITY_SETTINGS: Readonly<PairLinearitySettings> = Object.freeze({
  ...DEFAULT_LINEARITY_SETTINGS, differential: 'matched', diffIdeal: null,
});

export const UNCERTAINTY_MODEL =
  'Every bar carries the within-visit noise (batch-means standard errors combined over the visits) and the variation ' +
  'from run to run (D23). The run-to-run variance per visit is measured on the codes two or more visits hold: on the ' +
  'levels themselves for the level bars, the ideal line and the offset and gain errors; after each run\'s own line (each ' +
  'run fitted onto the pooled levels) for INL and DNL against the measured lines, so offset and gain drift between runs ' +
  'leave those bars alone; and run by run on the steps between neighbouring codes for DNL. A code takes its own ' +
  'estimate (v − 1 degrees of freedom) when it is the larger, else the one pooled over the codes, which also covers ' +
  'codes measured once; with one visit per code in the whole table the bar is within-visit noise only. 95 % intervals ' +
  'use Student t with Welch–Satterthwaite degrees of freedom. Pooling runs that hold different codes adds the ' +
  'difference from the normalised combination to the INL and DNL bars. With the drift model, the uncertainty of its ' +
  'fitted o(t) and g(t) is added to the corrected levels, INL and DNL. Not included: the LSB\'s own uncertainty and ' +
  'covariance between codes beyond what the per-run steps show.';

/** What the stage needs of a run: its dwell class and whether that class is dominant (D20), whether it is full, when it starts. */
export interface RunMeta {
  dwellClass: number;
  dominant: boolean;
  full: boolean;
  startMs: number;
}

export function levelRecords(steps: StepsResult, levels: LevelsResult, codeOf?: (level: number) => number): LinearityRecord[] {
  return drain(levelRecordsJob(steps, levels, codeOf));
}

/** `levelRecords` sliced (K4): a yield after every `CHUNK` run members or visits. */
export function* levelRecordsJob(steps: StepsResult, levels: LevelsResult, codeOf?: (level: number) => number): Work<LinearityRecord[]> {
  const runsOf = new Map<number, number[]>();
  let work = 0;
  const R = levels.runs.length;
  for (let ri = 0; ri < R; ri++) {
    const members = levels.runs[ri].members;
    for (const m of members) {
      const list = runsOf.get(m);
      if (!list) runsOf.set(m, [ri]);
      else if (!list.includes(ri)) list.push(ri);
    }
    work += members.length;
    if (work >= CHUNK) {
      work = 0;
      yield (0.5 * ri) / R;
    }
  }
  const out: LinearityRecord[] = [];
  const L = levels.levels.length;
  for (let row = 0; row < L; row++) {
    const lv = levels.levels[row];
    if (!lv.measured) continue;
    const code = codeOf ? codeOf(row) : lv.code;
    if (!Number.isFinite(code)) continue;
    for (const i of lv.visits) {
      const v = steps.visits[i];
      if (++work >= CHUNK) {
        work = 0;
        yield 0.5 + (0.5 * row) / L;
      }
      if (!v || !(v.n > 0) || !Number.isFinite(v.mean) || !Number.isFinite(v.se)) continue;
      for (const run of runsOf.get(i) ?? [-1]) out.push({ row, code, visit: i, run, n: v.n, mean: v.mean, se: v.se });
    }
  }
  return out;
}

/** The runs of a levels result as the stage needs them. */
export function runMeta(levels: LevelsResult): RunMeta[] {
  return levels.runs.map((r) => ({ dwellClass: r.dwellClass, dominant: !!levels.runClasses[r.dwellClass]?.dominant, full: r.full, startMs: r.startMs }));
}


const signOf = (x: number): 1 | -1 => (x < 0 ? -1 : 1);

function extremeOf(values: Float64Array, us: Float64Array, ks: Float64Array, code: (i: number) => number, prev: (i: number) => number): Extreme | null {
  let best = -1;
  for (let i = 0; i < values.length; i++) if (Number.isFinite(values[i]) && (best < 0 || Math.abs(values[i]) > Math.abs(values[best]))) best = i;
  return best < 0 ? null : { code: code(best), prevCode: prev(best), value: values[best], u: us[best], k: ks[best] };
}

/** Variances (V²) of a line's INL per level and DNL per step, with Σ var²/df of their terms (Welch–Satterthwaite). */
interface LineVar {
  inl: Float64Array;
  inlDen: Float64Array;
  dnl: Float64Array;
  dnlDen: Float64Array;
}

/** INL and DNL of `lv` against a line given by its LSB and its value at code 0, with their uncertainties (`v`); `exact`
 *  lists levels the line passes through by construction (the terminal line's end codes: INL exactly 0); `against`, a
 *  line of the same kind whose INL and DNL are subtracted as a further term of the bars (D23's drift term). */
function lineResult(kind: LineResult['kind'], lv: PooledLevel[], steps: StepInfo[], lsb: number, offsetV: number, v: LineVar, fullScaleV: number, exact: number[] = [], against: LineResult | null = null, againstTable: LinearityTable | null = null): LineResult {
  const q = Math.abs(lsb);
  const dnl = new Float64Array(steps.length);
  const dnlU = new Float64Array(steps.length);
  const dnlK = new Float64Array(steps.length);
  let s2 = 0;
  let sw = 0;
  const inl = new Float64Array(lv.length);
  for (let i = 0; i < lv.length; i++) inl[i] = exact.includes(i) ? 0 : (lv[i].value - (offsetV + lv[i].code * lsb)) / lsb;
  for (let i = 0; i < steps.length; i++) {
    const st = steps[i];
    dnl[i] = st.deltaV / (st.span * lsb) - 1;
    s2 += st.span * dnl[i] * dnl[i];
    sw += st.span;
  }
  let dnlDrift: Float64Array | null = null;
  let inlDrift: Float64Array | null = null;
  if (against && againstTable) {
    const inlAt = new Map(againstTable.levels.map((l, i) => [l.code, against.inl[i]]));
    const dnlAt = new Map(againstTable.steps.map((s, i) => [`${s.prevCode}:${s.code}`, against.dnl[i]]));
    inlDrift = Float64Array.from(lv, (l, i) => inl[i] - (inlAt.get(l.code) ?? inl[i]));
    dnlDrift = Float64Array.from(steps, (s, i) => dnl[i] - (dnlAt.get(`${s.prevCode}:${s.code}`) ?? dnl[i]));
  }
  for (let i = 0; i < steps.length; i++) {
    const sq = steps[i].span * q;
    const a = v.dnl[i] / (sq * sq);
    const d = dnlDrift ? dnlDrift[i] : 0;
    dnlU[i] = Math.sqrt(Math.max(0, a + d * d));
    dnlK[i] = studentT975(wsDf(a + d * d, v.dnlDen[i] / (sq * sq * sq * sq)));
  }
  const inlU = new Float64Array(lv.length);
  const inlK = new Float64Array(lv.length);
  const inlPctFs = new Float64Array(lv.length);
  for (let i = 0; i < lv.length; i++) {
    const a = Math.max(0, v.inl[i]) / (q * q);
    const d = inlDrift ? inlDrift[i] : 0;
    inlU[i] = Math.sqrt(a + d * d);
    inlK[i] = studentT975(wsDf(a + d * d, v.inlDen[i] / (q * q * q * q)));
    inlPctFs[i] = (100 * inl[i] * q) / fullScaleV;
  }
  return {
    kind, lsb, offsetV, dnl, dnlU, inl, inlU, inlPctFs, dnlK, inlK, dnlDrift, inlDrift,
    maxDnl: extremeOf(dnl, dnlU, dnlK, (i) => steps[i].code, (i) => steps[i].prevCode),
    maxInl: extremeOf(inl, inlU, inlK, (i) => lv[i].code, (i) => lv[i].code),
    rmsDnl: sw > 0 ? Math.sqrt(s2 / sw) : NaN,
  };
}

/** What `linearityTable` needs beyond the levels for D23's bars (all optional: without them every level's `uShape` is
 *  one term with `dfShape`, steps take both levels' terms, and there is no drift term). */
export interface TableExtra {
  parts?: Map<number, LevelParts>;
  /** Degrees of freedom of the pooled run-to-run estimate the `p` parts share. */
  poolDf?: number;
  /** The run-to-run term of the step from `prevCode` to `code` measured run by run, or null to take the levels'. */
  stepRun?: (prevCode: number, code: number) => StepRunTerm | null;
  /** The normalised combination's table: its INL and DNL are subtracted as the drift term (pooled runs, D23). */
  against?: LinearityTable | null;
  /** BL291: the drift model's coefficients, whose uncertainty the corrected levels carry (linearityModel.ts). */
  model?: ModelTerm | null;
  sd?: Pick<RunToRunSummary, 'levelSdV' | 'levelDf' | 'shapeSdV' | 'shapeDf' | 'stepSdV' | 'stepDf'>;
}

const NO_SD = { levelSdV: NaN, levelDf: 0, shapeSdV: NaN, shapeDf: 0, stepSdV: NaN, stepDf: 0 };

/** D10 and D23: the lines, LSBs, DNL, INL, offset and gain error and monotonicity of a table of pooled levels. */
export function linearityTable(levelsIn: ReadonlyArray<PooledLevel>, settings: Pick<LinearitySettings, 'line' | 'ideal'> & { idealFrom?: IdealFrom | null }, codeStep = 1, extra: TableExtra = {}): LinearityTable {
  const lv = levelsIn.filter((l) => Number.isFinite(l.value)).sort((a, b) => a.code - b.code);
  const step = Math.max(1, Math.abs(codeStep));
  const steps: StepInfo[] = [];
  for (let i = 1; i < lv.length; i++) {
    const span = lv[i].code - lv[i - 1].code;
    steps.push({ code: lv[i].code, prevCode: lv[i - 1].code, span, gap: span > step, deltaV: lv[i].value - lv[i - 1].value });
  }
  const ideal = settings.ideal;
  const L = lv.length;
  const count = (f: RunToRunFrom) => lv.filter((l) => l.shapeFrom === f).length;
  const runToRun: RunToRunSummary = {
    ...(extra.sd ?? NO_SD), codesOwn: count('between'), codesPooled: count('pooled'), codesWithinOnly: count('within'), driftTerm: !!extra.against,
    ...(extra.model ? { modelTerm: true } : {}),
  };
  const empty: LinearityTable = {
    levels: lv, steps, fullScaleV: NaN, fullScaleFrom: 'measured', idealFrom: null, terminal: null, best: null, ideal: null, chosen: null, idealErrors: null,
    monotonic: 'monotonic', nonMonotonicAt: [], runToRun,
  };
  if (L < 2) return empty;
  const first = lv[0];
  const last = lv[L - 1];
  const fullScaleV = ideal ? Math.abs(ideal.fullScaleV) : Math.abs(last.value - first.value);
  const idealFrom: IdealFrom | null = ideal ? settings.idealFrom ?? { bits: 'typed', fullScaleV: 'typed', zeroV: 'typed', divisor: 'typed' } : null;
  const fullScaleFrom = idealFrom ? idealFrom.fullScaleV : 'measured';

  // Variance parts per level (V²): within (w), own run-to-run (o), pooled run-to-run (p, one shared estimate).
  const poolDf = extra.poolDf ?? Infinity;
  const W = new Float64Array(L);
  const A = new Float64Array(L);
  const P = new Float64Array(L);
  const T = new Float64Array(L);
  for (let i = 0; i < L; i++) {
    const pt = extra.parts?.get(lv[i].code);
    if (pt) {
      W[i] = pt.w + pt.o;
      A[i] = over(pt.w, pt.wDf) + over(pt.o, pt.oDf);
      P[i] = pt.p;
    } else {
      W[i] = lv[i].uShape ** 2;
      A[i] = over(W[i], lv[i].dfShape);
      P[i] = 0;
    }
    T[i] = W[i] + P[i];
  }
  const pooledDen = (x: number) => (x > 0 && poolDf > 0 && poolDf < Infinity ? (x * x) / poolDf : 0);
  // DNL: both levels' within parts and the step's own run-to-run term, or both levels' terms.
  const dnlVar = new Float64Array(L - 1);
  const dnlDen = new Float64Array(L - 1);
  for (let i = 1; i < L; i++) {
    const r = extra.stepRun?.(lv[i - 1].code, lv[i].code) ?? null;
    const pa = extra.parts?.get(lv[i].code);
    const pb = extra.parts?.get(lv[i - 1].code);
    if (r && pa && pb) {
      dnlVar[i - 1] = pa.w + pb.w + r.variance;
      dnlDen[i - 1] = over(pa.w, pa.wDf) + over(pb.w, pb.wDf) + over(r.variance, r.df);
    } else {
      dnlVar[i - 1] = T[i] + T[i - 1];
      dnlDen[i - 1] = A[i] + A[i - 1] + pooledDen(P[i] + P[i - 1]);
    }
  }
  // BL291: the drift model's part (V²) on top of every bar, with the fit's residual degrees of freedom; the levels' own
  // u then carries it too (ub, udf: without it, for the ideal line's DNL and the gain error).
  const mvar = extra.model ? modelVariances(lv.map((l) => l.code), extra.model) : null;
  const ub = lv.map((l) => l.u);
  const udf = lv.map((l) => l.df);
  if (mvar) {
    for (let i = 0; i < L - 1; i++) {
      dnlDen[i] = denWith(dnlVar[i], dnlDen[i], mvar.dnl[i], mvar.dnlDf[i]);
      dnlVar[i] += mvar.dnl[i];
    }
    for (let i = 0; i < L; i++) {
      const u2 = ub[i] ** 2 + mvar.level[i];
      const df = wsDf(u2, denWith(ub[i] ** 2, over(ub[i] ** 2, udf[i]), mvar.level[i], mvar.levelDf[i]));
      lv[i] = { ...lv[i], u: Math.sqrt(u2), df, k95: studentT975(df) };
    }
  }
  const addModel = (v: LineVar, m: Float64Array, df: Float64Array) => {
    for (let i = 0; i < L; i++) {
      v.inlDen[i] = denWith(v.inl[i], v.inlDen[i], m[i], df[i]);
      v.inl[i] += m[i];
    }
  };

  // Terminal based (end-point): through the end codes exactly.
  const cSpan = last.code - first.code;
  const qT = (last.value - first.value) / cSpan;
  const vT: LineVar = { inl: new Float64Array(L), inlDen: new Float64Array(L), dnl: dnlVar, dnlDen };
  for (let i = 1; i < L - 1; i++) {
    const f = (lv[i].code - first.code) / cSpan;
    const c0 = (1 - f) ** 2;
    const c1 = f * f;
    vT.inl[i] = T[i] + c0 * T[0] + c1 * T[L - 1];
    vT.inlDen[i] = A[i] + c0 * c0 * A[0] + c1 * c1 * A[L - 1] + pooledDen(P[i] + c0 * P[0] + c1 * P[L - 1]);
  }
  if (mvar) addModel(vT, mvar.terminal, mvar.terminalDf);
  const againstT = extra.against?.terminal ?? null;
  const terminal = lineResult('terminal', lv, steps, qT, first.value - first.code * qT, vT, fullScaleV, [0, L - 1], againstT, extra.against ?? null);

  // Independently based (least squares, unweighted as IEEE 1241 7.4): its INL variance Σ_i R_ki²·var_i from the hat
  // matrix R = I − H in O(L), with h_i(k) = α + β·d_i (α = 1/L, β = d_k/Sxx); Σ_i R_ki⁴·a_i from the moments of a.
  let mc = 0;
  let mv = 0;
  for (const l of lv) {
    mc += l.code;
    mv += l.value;
  }
  mc /= L;
  mv /= L;
  let sxx = 0;
  let sxy = 0;
  const s = [0, 0, 0];
  const sp = [0, 0, 0];
  const G = [0, 0, 0, 0, 0];
  for (let i = 0; i < L; i++) {
    const d = lv[i].code - mc;
    sxx += d * d;
    sxy += d * (lv[i].value - mv);
    let dp = 1;
    for (let p = 0; p < 5; p++) {
      if (p < 3) {
        s[p] += dp * T[i];
        sp[p] += dp * P[i];
      }
      G[p] += dp * A[i];
      dp *= d;
    }
  }
  const qI = sxy / sxx;
  const vB: LineVar = { inl: new Float64Array(L), inlDen: new Float64Array(L), dnl: dnlVar, dnlDen };
  for (let i = 0; i < L; i++) {
    const d = lv[i].code - mc;
    const al = 1 / L;
    const be = d / sxx;
    const hkk = al + be * d;
    const quad = (x: number[], self: number) => self * (1 - 2 * hkk) + x[0] * al * al + 2 * al * be * x[1] + be * be * x[2];
    vB.inl[i] = quad(s, T[i]);
    const a4 = al ** 4 * G[0] + 4 * al ** 3 * be * G[1] + 6 * al * al * be * be * G[2] + 4 * al * be ** 3 * G[3] + be ** 4 * G[4];
    vB.inlDen[i] = a4 - hkk ** 4 * A[i] + (1 - hkk) ** 4 * A[i] + pooledDen(quad(sp, P[i]));
  }
  if (mvar) addModel(vB, mvar.best, mvar.bestDf);
  const best = lineResult('best', lv, steps, qI, mv - qI * mc, vB, fullScaleV, [], extra.against?.best ?? null, extra.against ?? null);

  // Ideal: typed bits and full scale; the levels as measured (`u`, offset and gain drift included).
  let idealLine: LineResult | null = null;
  let idealErrors: IdealErrors | null = null;
  if (ideal) {
    const m = 2 ** ideal.bits;
    const sign = ideal.sign ?? signOf(qT);
    const q0 = (sign * Math.abs(ideal.fullScaleV)) / (ideal.divisor === 'codes' ? m : m - 1);
    const vI: LineVar = {
      inl: Float64Array.from(lv, (l) => l.u * l.u), inlDen: Float64Array.from(lv, (l) => over(l.u * l.u, l.df)),
      dnl: Float64Array.from(steps, (_, i) => ub[i + 1] ** 2 + ub[i] ** 2 + (mvar ? mvar.dnl[i] : 0)),
      dnlDen: Float64Array.from(steps, (_, i) => denWith(ub[i + 1] ** 2 + ub[i] ** 2, over(ub[i + 1] ** 2, udf[i + 1]) + over(ub[i] ** 2, udf[i]), mvar ? mvar.dnl[i] : 0, mvar ? mvar.dnlDf[i] : Infinity)),
    };
    idealLine = lineResult('ideal', lv, steps, q0, ideal.zeroV, vI, fullScaleV);
    const offsetV = first.value - (ideal.zeroV + first.code * q0);
    // Signed so that a span smaller than nominal is negative whichever way the output runs.
    const gainV = sign * ((last.value - first.value) - cSpan * q0);
    const q = Math.abs(q0);
    idealErrors = {
      atCode: first.code, offsetV, offsetLsb: offsetV / q, offsetPctFs: (100 * offsetV) / fullScaleV, offsetU: lv[0].u,
      gainV, gainLsb: gainV / q, gainPctFs: (100 * gainV) / fullScaleV, gainU: mvar ? Math.sqrt(ub[0] ** 2 + ub[L - 1] ** 2 + mvar.gain) : Math.hypot(first.u, last.u),
    };
  }

  const dir = signOf(qT);
  const nonMonotonicAt = steps.filter((st) => st.deltaV * dir <= 0).map((st) => st.code);
  const chosen = settings.line === 'ideal' && idealLine ? idealLine : settings.line === 'best' ? best : terminal;
  return {
    levels: lv, steps, fullScaleV, fullScaleFrom, idealFrom, terminal, best, ideal: idealLine, chosen, idealErrors,
    monotonic: nonMonotonicAt.length ? 'non-monotonic' : dir > 0 ? 'monotonic' : 'monotonic-inverting', nonMonotonicAt, runToRun,
  };
}

/** Each (visit, code) once, from its first included run; `fit` maps a run's means onto the pooled levels (D9 normalised). */
function grouped(records: ReadonlyArray<LinearityRecord>, include: (run: number) => boolean, fit?: (run: number) => { a: number; b: number }): Map<number, Obs[]> {
  return drain(groupedJob(records, include, fit));
}

function* groupedJob(records: ReadonlyArray<LinearityRecord>, include: (run: number) => boolean, fit?: (run: number) => { a: number; b: number }): Work<Map<number, Obs[]>> {
  const byCode = new Map<number, Obs[]>();
  const seen = new Map<number, Set<number>>();
  const N = records.length;
  for (let i = 0; i < N; i++) {
    const r = records[i];
    if ((i & (CHUNK - 1)) === CHUNK - 1) yield i / N;
    if (!include(r.run)) continue;
    let s = seen.get(r.code);
    if (!s) seen.set(r.code, (s = new Set()));
    if (s.has(r.visit)) continue;
    s.add(r.visit);
    const f = fit?.(r.run);
    const o: Obs = f ? { visit: r.visit, run: r.run, n: r.n, mean: (r.mean - f.a) / f.b, se: r.se / Math.abs(f.b) } : { visit: r.visit, run: r.run, n: r.n, mean: r.mean, se: r.se };
    const list = byCode.get(r.code);
    if (list) list.push(o);
    else byCode.set(r.code, [o]);
  }
  return byCode;
}

export function includeFn(runs: ReadonlyArray<RunMeta>, sel: LinearitySettings['runs']): (run: number) => boolean {
  if (sel === 'all') return () => true;
  if (Array.isArray(sel)) {
    const set = new Set(sel);
    return (r) => r < 0 || set.has(r);
  }
  return (r) => r < 0 || !!runs[r]?.dominant;
}

/** Levels and table extras of one set of observations (a run alone, or the included runs). */
function* tableOf(byCode: Map<number, Obs[]>, byCodeShape: Map<number, Obs[]>, set: LinearitySettings & { idealFrom?: IdealFrom | null }, codeStep: number, more: TableExtra = {}): Work<LinearityTable> {
  const b = yield* buildLevelsJob(byCode, byCodeShape, set.weights);
  return linearityTable(b.levels, set, codeStep, {
    parts: b.parts, poolDf: b.shape.df,
    sd: { levelSdV: b.level.df ? Math.sqrt(b.level.tau2) : NaN, levelDf: b.level.df, shapeSdV: b.shape.df ? Math.sqrt(b.shape.tau2) : NaN, shapeDf: b.shape.df, stepSdV: NaN, stepDf: 0 },
    ...more,
  });
}

/** The whole stage on a list of records (a log, N on P's codes, or the matched differential). */
export function linearityOfRecords(
  records: ReadonlyArray<LinearityRecord>, runs: ReadonlyArray<RunMeta>, settings: Partial<LinearitySettings> = {}, codeStep = 1, fixed?: ResolvedIdeal | null,
  model?: ModelTerm | null,
): LinearityResult {
  return drain(linearityOfRecordsJob(records, runs, settings, codeStep, fixed, model));
}

/** `linearityOfRecords` sliced (K4): yields inside the passes over the records, after every run's table and between
 *  the pooled pieces. `ms` counts the time between the job's first and last piece. `model` (BL291): the drift model
 *  whose corrected visits these are, for the combined table's bars. */
export function* linearityOfRecordsJob(
  records: ReadonlyArray<LinearityRecord>, runs: ReadonlyArray<RunMeta>, settings: Partial<LinearitySettings> = {}, codeStep = 1, fixed?: ResolvedIdeal | null,
  model?: ModelTerm | null,
): Work<LinearityResult> {
  const t0 = performance.now();
  const set0: LinearitySettings = { ...DEFAULT_LINEARITY_SETTINGS, ...settings };
  const include = includeFn(runs, set0.runs);
  const notes: string[] = [];
  const byCode = yield* part(groupedJob(records, include), 0, 0.05);
  const pooledAt = new Map<number, number>();
  for (const [code, obs] of byCode) {
    let W = 0;
    let sx = 0;
    for (const o of obs) {
      const w = set0.weights === 'readings' ? o.n : 1;
      W += w;
      sx += w * o.mean;
    }
    pooledAt.set(code, sx / W);
  }
  // L13c (D25): the ideal line given (`fixed`, a pair's differential or the drift model's), typed whole, or assumed
  // from the pooled levels with the typed values in place.
  const idealUsed: ResolvedIdeal | null = fixed !== undefined ? fixed : set0.ideal ? typedIdeal(set0.ideal)
    : set0.assume ? resolveIdeal([...pooledAt].map(([code, value]) => ({ code, value })), codeStep, set0.typed ?? {}) : null;
  const set: LinearitySettings & { idealFrom: IdealFrom | null } = { ...set0, ideal: idealUsed?.spec ?? null, idealFrom: idealUsed?.from ?? null };
  const allCodes = new Set(records.map((r) => r.code));
  const left = allCodes.size - byCode.size;
  if (left > 0) notes.push(`${left} code${left === 1 ? ' is' : 's are'} visited only by runs left out of the result.`);

  // Per run: every run on its own codes (raw means, its own visits only), and its fit onto the pooled levels.
  const byRun = new Map<number, LinearityRecord[]>();
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    byRun.get(r.run)?.push(r) ?? byRun.set(r.run, [r]);
    if ((i & (CHUNK - 1)) === CHUNK - 1) yield 0.05 + (0.02 * i) / records.length;
  }
  const runResults: RunLinearity[] = [];
  for (let run = 0; run < runs.length; run++) {
    const meta = runs[run];
    const own = grouped(byRun.get(run) ?? [], () => true);
    const table = yield* part(tableOf(own, own, set, codeStep), 0.07 + (0.5 * run) / runs.length, 0.07 + (0.5 * (run + 1)) / runs.length);
    runResults.push({ run, included: include(run), full: meta.full, dwellClass: meta.dwellClass, table, fit: { a: 0, b: 1, codes: 0, fitted: false } });
    yield 0.07 + (0.5 * (run + 1)) / runs.length;
  }
  // D9 (BL270): each run fitted onto the pooled levels, alternated with the pool until it settles.
  const norm = yield* part(normaliseJob(byCode, runResults.map((r) => r.table.levels), set.weights), 0.57, 0.6);
  for (const r of runResults) r.fit = norm.fits[r.run];
  if (!norm.settled) notes.push(`The normalisation of the runs did not settle in ${norm.passes} passes (the last pass moved a level by ${(norm.lastV * 1e6).toPrecision(3)} µV).`);

  // D9 and D23: the observations after each run's own line make the normalised combination and the shape terms.
  const fitOf = (run: number) => (run >= 0 && runResults[run]?.fit.fitted ? runResults[run].fit : { a: 0, b: 1 });
  const byCodeZ = yield* part(groupedJob(records, include, fitOf), 0.6, 0.62);
  const unfitted = runResults.filter((r) => r.included && r.table.levels.length && !r.fit.fitted).length;
  if (set.combine === 'normalised' && unfitted) notes.push(`${unfitted} included run${unfitted === 1 ? '' : 's'} share${unfitted === 1 ? 's' : ''} fewer than 3 codes with the pooled levels and ${unfitted === 1 ? 'is' : 'are'} not normalised.`);
  const built = yield* part(buildLevelsJob(set.combine === 'normalised' ? byCodeZ : byCode, byCodeZ, set.weights), 0.62, 0.72);
  const inRuns = runResults.filter((r) => r.included && r.table.levels.length);
  const runLevels: Array<Map<number, { z: number; s2: number }>> = [];
  let work = 0;
  for (const r of inRuns) {
    const f = fitOf(r.run);
    runLevels.push(new Map(r.table.levels.map((l) => [l.code, { z: (l.value - f.a) / f.b, s2: (l.seWithin / f.b) ** 2 }])));
    if ((work += r.table.levels.length) >= CHUNK) {
      work = 0;
      yield 0.72;
    }
  }
  const steps = yield* part(stepTermsJob(built.levels.map((l) => l.code), runLevels, built.parts, codeStep), 0.72, 0.8);
  // Pooling runs that hold different codes: offset and gain drift between runs moves some codes and not others.
  const codeSets = inRuns.map((r) => r.table.levels.map((l) => l.code).join(','));
  const drift = set.combine === 'pooled' && inRuns.length >= 2 && inRuns.some((r) => r.fit.fitted) && new Set(codeSets).size > 1;
  const against = drift ? yield* part(tableOf(byCodeZ, byCodeZ, set, codeStep), 0.8, 0.88) : null;
  const table = linearityTable(built.levels, set, codeStep, {
    parts: built.parts, poolDf: built.shape.df, stepRun: steps.term, against, model,
    sd: {
      levelSdV: built.level.df ? Math.sqrt(built.level.tau2) : NaN, levelDf: built.level.df, shapeSdV: built.shape.df ? Math.sqrt(built.shape.tau2) : NaN,
      shapeDf: built.shape.df, stepSdV: steps.pool.df ? Math.sqrt(steps.pool.tau2) : NaN, stepDf: steps.pool.df,
    },
  });
  if (table.runToRun.codesWithinOnly === table.levels.length && table.levels.length) notes.push('Every code has one visit: the error bars are within-visit noise only; a second run would show the variation from run to run.');
  const qT = table.terminal ? Math.abs(table.terminal.lsb) : NaN;

  // Run differences (each included run against the included run before it in time) and the spread per code.
  const order = runResults.filter((r) => r.included).sort((a, b) => runs[a.run].startMs - runs[b.run].startMs);
  const differences: RunDifference[] = [];
  for (let i = 1; i < order.length; i++) {
    if ((work += order[i].table.levels.length) >= CHUNK) {
      work = 0;
      yield 0.9 + (0.08 * i) / order.length;
    }
    const prev = new Map(order[i - 1].table.levels.map((l) => [l.code, l]));
    const perCode: RunDifference['perCode'] = [];
    for (const l of order[i].table.levels) {
      const p = prev.get(l.code);
      if (p) perCode.push({ code: l.code, diffV: l.value - p.value, u: Math.hypot(l.seWithin, p.seWithin) });
    }
    if (!perCode.length) continue;
    const sorted = perCode.map((d) => d.diffV).sort((a, b) => a - b);
    const h = sorted.length >> 1;
    let worst = perCode[0];
    for (const d of perCode) if (Math.abs(d.diffV) > Math.abs(worst.diffV)) worst = d;
    differences.push({
      run: order[i].run, against: order[i - 1].run, codes: perCode.length, medianV: sorted.length % 2 ? sorted[h] : (sorted[h - 1] + sorted[h]) / 2,
      maxAbsV: Math.abs(worst.diffV), maxAbsCode: worst.code, maxAbsLsb: Math.abs(worst.diffV) / qT, perCode,
    });
  }
  const perRun = new Map<number, number[]>();
  for (const r of order) {
    for (const l of r.table.levels) {
      const list = perRun.get(l.code);
      if (list) list.push(l.value);
      else perRun.set(l.code, [l.value]);
    }
    if ((work += r.table.levels.length) >= CHUNK) {
      work = 0;
      yield 0.98;
    }
  }
  const spread: CodeSpread[] = [...perRun.entries()].sort((a, b) => a[0] - b[0]).map(([code, xs]) => {
    const m = xs.reduce((s, x) => s + x, 0) / xs.length;
    const sd = xs.length >= 2 ? Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1)) : NaN;
    return { code, runs: xs.length, sd, range: maxOf(xs) - minOf(xs) };
  });
  let maxSpreadV = 0;
  for (const s of spread) if (s.runs >= 2) maxSpreadV = Math.max(maxSpreadV, s.range);
  if (table.monotonic === 'non-monotonic') notes.push(`Non-monotonic at code${table.nonMonotonicAt.length === 1 ? '' : 's'} ${table.nonMonotonicAt.join(', ')}.`);
  return {
    settings: set0, table, runs: runResults, differences, spread, maxSpreadV, maxSpreadLsb: maxSpreadV / qT, uncertainty: UNCERTAINTY_MODEL, notes,
    ms: performance.now() - t0, idealUsed,
  };
}

/** One log: its codes from the levels stage (D6). */
export function analyseLinearity(steps: StepsResult, levels: LevelsResult, settings: Partial<LinearitySettings> = {}): LinearityResult {
  return drain(analyseLinearityJob(steps, levels, settings));
}

/** `analyseLinearity` sliced (K4). */
export function* analyseLinearityJob(steps: StepsResult, levels: LevelsResult, settings: Partial<LinearitySettings> = {}): Work<LinearityResult> {
  const records = yield* part(levelRecordsJob(steps, levels), 0, 0.1);
  return yield* part(linearityOfRecordsJob(records, runMeta(levels), settings, levels.settings.codeStep), 0.1, 1);
}

/** Records of a pair's paired visits (D18): the differential or the common mode per paired visit, on P's codes (D22). */
export function pairRecords(pair: PairResult, pLevels: LevelsResult, what: 'diff' | 'cm'): LinearityRecord[] {
  return drain(pairRecordsJob(pair, pLevels, what));
}

/** `pairRecords` sliced (K4). */
export function* pairRecordsJob(pair: PairResult, pLevels: LevelsResult, what: 'diff' | 'cm'): Work<LinearityRecord[]> {
  const out: LinearityRecord[] = [];
  const N = pair.pairs.length;
  for (let i = 0; i < N; i++) {
    if ((i & (CHUNK - 1)) === CHUNK - 1) yield i / N;
    const q = pair.pairs[i];
    if (!q.consistent || q.pLevel < 0 || !(q.count > 0)) continue;
    const mean = what === 'diff' ? q.diff : q.cm;
    const se = what === 'diff' ? q.diffSe : q.cmSe;
    if (!Number.isFinite(mean) || !Number.isFinite(se)) continue;
    out.push({ row: q.pLevel, code: pLevels.levels[q.pLevel].code, visit: i, run: q.pRun, n: q.count, mean, se });
  }
  return out;
}

/** Two tables subtracted code by code (P − N pooled separately), their uncertainties added in quadrature. */
function subtractLevels(a: ReadonlyArray<PooledLevel>, b: ReadonlyArray<PooledLevel>): PooledLevel[] {
  const at = new Map(b.map((l) => [l.code, l]));
  const from = (x: RunToRunFrom, y: RunToRunFrom): RunToRunFrom => (x === 'between' || y === 'between' ? 'between' : x === 'pooled' || y === 'pooled' ? 'pooled' : 'within');
  const sum = (up: number, dp: number, un: number, dn: number) => wsDf(up * up + un * un, over(up * up, dp) + over(un * un, dn));
  const out: PooledLevel[] = [];
  for (const p of a) {
    const n = at.get(p.code);
    if (!n) continue;
    const df = sum(p.u, p.df, n.u, n.df);
    const dfShape = sum(p.uShape, p.dfShape, n.uShape, n.dfShape);
    out.push({
      code: p.code, value: p.value - n.value, u: Math.hypot(p.u, n.u), uFrom: from(p.uFrom, n.uFrom), df, k95: studentT975(df),
      uShape: Math.hypot(p.uShape, n.uShape), shapeFrom: from(p.shapeFrom, n.shapeFrom), dfShape, k95Shape: studentT975(dfShape),
      seWithin: Math.hypot(p.seWithin, n.seWithin), dfWithin: Math.min(p.dfWithin, n.dfWithin), seBetween: Math.hypot(p.seBetween, n.seBetween),
      dfBetween: Math.min(p.dfBetween, n.dfBetween), runToRun: NaN, visits: Math.min(p.visits, n.visits), readings: Math.min(p.readings, n.readings),
      runs: Math.min(p.runs, n.runs),
    });
  }
  return out;
}

/**
 * BL245: the differential pooled separately run by run: each P run against the N run paired with it in time (the N run
 * holding most of the N visits the pair stage paired with that P run's visits), both on P's codes, subtracted code by
 * code as the pooled-separately table is.
 */
function* pooledRunsJob(
  pair: PairResult, nLevels: LevelsResult, pRes: LinearityResult, nOnP: LinearityResult, set: LinearitySettings & { idealFrom: IdealFrom | null }, codeStep: number,
): Work<PooledRunLinearity[]> {
  const nRunOf = new Map<number, number>();
  nLevels.runs.forEach((r, ri) => {
    for (const m of r.members) if (!nRunOf.has(m)) nRunOf.set(m, ri);
  });
  const counts = new Map<number, Map<number, number>>();
  for (let i = 0; i < pair.pairs.length; i++) {
    const q = pair.pairs[i];
    const nr = nRunOf.get(q.n);
    if (!q.consistent || q.pRun < 0 || nr === undefined) continue;
    const m = counts.get(q.pRun) ?? counts.set(q.pRun, new Map()).get(q.pRun)!;
    m.set(nr, (m.get(nr) ?? 0) + 1);
    if ((i & (CHUNK - 1)) === CHUNK - 1) yield (0.2 * i) / pair.pairs.length;
  }
  const out: PooledRunLinearity[] = [];
  const pRuns = [...counts.keys()].sort((a, b) => a - b);
  for (let k = 0; k < pRuns.length; k++) {
    const pRun = pRuns[k];
    let nRun = -1;
    let paired = 0;
    for (const [nr, c] of counts.get(pRun)!) if (c > paired || (c === paired && nr < nRun)) [nRun, paired] = [nr, c];
    const pr = pRes.runs[pRun];
    const nr = nOnP.runs[nRun];
    if (!pr || !nr) continue;
    const levels = subtractLevels(pr.table.levels, nr.table.levels);
    if (levels.length < 2) continue;
    out.push({ pRun, nRun, paired, included: pr.included && nr.included, full: pr.full && nr.full, table: linearityTable(levels, set, codeStep) });
    yield 0.2 + (0.8 * (k + 1)) / pRuns.length;
  }
  return out;
}

/** A pair (D18, D22): P and N on their own codes, N on P's codes, the differential matched and pooled separately, the common mode. */
export function analysePairLinearity(
  p: { steps: StepsResult; levels: LevelsResult }, n: { steps: StepsResult; levels: LevelsResult }, pair: PairResult,
  settings: Partial<PairLinearitySettings> = {},
): PairLinearity {
  return drain(analysePairLinearityJob(p, n, pair, settings));
}

/** `analysePairLinearity` sliced (K4). */
export function* analysePairLinearityJob(
  p: { steps: StepsResult; levels: LevelsResult }, n: { steps: StepsResult; levels: LevelsResult }, pair: PairResult,
  settings: Partial<PairLinearitySettings> = {},
): Work<PairLinearity> {
  const t0 = performance.now();
  const set: PairLinearitySettings = { ...DEFAULT_PAIR_LINEARITY_SETTINGS, ...settings };
  const notes: string[] = [];
  const codeStep = p.levels.settings.codeStep;
  const pRes = yield* part(analyseLinearityJob(p.steps, p.levels, set), 0, 0.25);
  // BL299: N's own typed values when given (`nTyped`), else the ones P's use.
  const nRes = yield* part(analyseLinearityJob(n.steps, n.levels, { ...set, typed: set.nTyped ?? set.typed }), 0.25, 0.5);
  // N on P's codes (D22): through the level relation the pair stage found; N's own code = K + s·P's code (K the median
  // over the paired codes, in each side's own codes).
  const nCode = new Map<number, number>();
  for (const c of pair.codes) if (c.nLevel >= 0) nCode.set(c.nLevel, c.code);
  const sRel = pair.relation.kind === 'mirror' ? -1 : 1;
  const ks: number[] = [];
  for (const c of pair.codes) {
    const nl = c.nLevel >= 0 ? n.levels.levels[c.nLevel] : undefined;
    if (nl && Number.isFinite(c.code)) ks.push(nl.code - sRel * c.code);
  }
  ks.sort((a, b) => a - b);
  const K = ks.length ? ks[ks.length >> 1] : pair.relation.constant;
  const nRecords = yield* part(levelRecordsJob(n.steps, n.levels, (j) => nCode.get(j) ?? NaN), 0.5, 0.52);
  // BL245: N's ideal line carried onto P's codes, so N on P's codes has its offset, gain and % FS as N has.
  const nOnPIdeal = nRes.idealUsed ? idealOnCodes(nRes.idealUsed, sRel, K) : null;
  const nOnPRes = yield* part(linearityOfRecordsJob(nRecords, runMeta(n.levels), { ...set, ideal: null, assume: false }, codeStep, nOnPIdeal), 0.52, 0.7);
  const nOnP = nOnPRes.table;

  const pRuns = runMeta(p.levels);
  const diffRecords = yield* part(pairRecordsJob(pair, p.levels, 'diff'), 0.7, 0.72);
  const pooledLevels = subtractLevels(pRes.table.levels, nOnP.levels);
  // L13c (D25), BL258: the differential's line from the sides' lines and the level relation (D22), always offered as
  // a suggestion; used when nothing is typed whole and the line is assumed, with the typed P − N values in place.
  const diffIdealSuggested = pRes.idealUsed && nRes.idealUsed ? resolveDiffIdeal(pRes.idealUsed, nRes.idealUsed, { kind: pair.relation.kind, constant: K }, pooledLevels, codeStep) : null;
  let diffIdealUsed: ResolvedIdeal | null = set.diffIdeal ? typedIdeal(set.diffIdeal) : null;
  if (!diffIdealUsed && set.assume && pRes.idealUsed && nRes.idealUsed) {
    diffIdealUsed = set.diffTyped && Object.keys(set.diffTyped).length
      ? resolveDiffIdeal(pRes.idealUsed, nRes.idealUsed, { kind: pair.relation.kind, constant: K }, pooledLevels, codeStep, set.diffTyped)
      : diffIdealSuggested;
  }
  const diffSet = { ...set, ideal: diffIdealUsed?.spec ?? null, idealFrom: diffIdealUsed?.from ?? null };
  const matched = diffRecords.length ? yield* part(linearityOfRecordsJob(diffRecords, pRuns, set, codeStep, diffIdealUsed), 0.72, 0.9) : null;
  if (!matched) notes.push('No paired visits: the differential is pooled separately.');
  const pooled = pooledLevels.length >= 2 ? linearityTable(pooledLevels, diffSet, codeStep) : null;
  if (set.combine === 'normalised') notes.push('Pooled separately subtracts each side\'s normalised levels.');
  const pooledRuns = yield* part(pooledRunsJob(pair, n.levels, pRes, nOnPRes, diffSet, codeStep), 0.9, 0.94);

  let commonMode: CommonMode | null = null;
  const cmRecords = yield* part(pairRecordsJob(pair, p.levels, 'cm'), 0.94, 0.96);
  if (cmRecords.length) {
    const include = includeFn(pRuns, set.runs);
    const cm = yield* part(groupedJob(cmRecords, include), 0.96, 0.98);
    const lv = (yield* part(buildLevelsJob(cm, cm, set.weights), 0.98, 1)).levels;
    if (lv.length) {
      const vs = lv.map((l) => l.value).sort((a, b) => a - b);
      const h = vs.length >> 1;
      const mc = lv.reduce((s, l) => s + l.code, 0) / lv.length;
      const mv = lv.reduce((s, l) => s + l.value, 0) / lv.length;
      let sxx = 0;
      let sxy = 0;
      for (const l of lv) {
        sxx += (l.code - mc) ** 2;
        sxy += (l.code - mc) * (l.value - mv);
      }
      const slope = sxx > 0 ? sxy / sxx : 0;
      commonMode = {
        levels: lv, median: vs.length % 2 ? vs[h] : (vs[h - 1] + vs[h]) / 2, min: vs[0], max: vs[vs.length - 1], slopeVPerCode: slope, interceptV: mv - slope * mc,
      };
    }
  }
  const differential = set.differential === 'matched' && matched ? matched.table : pooled ?? matched?.table ?? null;
  return { settings: set, p: pRes, n: nRes, nOnP, matched, pooled, pooledRuns, differential, commonMode, notes, ms: performance.now() - t0, diffIdealUsed, diffIdealSuggested };
}
