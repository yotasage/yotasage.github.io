// The table of the INL & DNL analyser's linearity stage (moved out of linearity.ts unchanged in step K6c of
// docs/inl-dnl/backlog-sweep.md): from a table of pooled levels the terminal-based, independently based and ideal
// lines, LSBs, DNL and INL with their uncertainties and 95 % coverage factors (D10, D23), offset and gain error and
// monotonicity. linearity.ts re-exports linearityTable and TableExtra.
import type {
  Extreme, IdealErrors, LineResult, LinearitySettings, LinearityTable, PooledLevel, RunModelSummary, RunToRunFrom, RunToRunSummary, StepInfo,
} from './linearityTypes';
import type { IdealFrom } from './fullscale';
import { denWith, modelVariances, type ModelTerm } from './linearityModel';
import { over, wsDf, type LevelParts, type StepRunTerm } from './linearityPool';
import { studentT975 } from './robust';
import { runModelLines, type RunModel, type RunModelLines } from './runModel';
import { drain, type Work } from './work';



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
  /** K31 (BL587): per step its 95 % half-width (V) where the runs give one (stepBars.ts), else NaN: Welch–Satterthwaite. */
  dnlHalf?: Float64Array;
}

/** K6c: the coverage factor when the pooled-minus-normalised difference `d` (the offset and gain of runs holding
 *  different codes, as this pool shows it) joins the run model's variance `a`: their 95 % half-widths add in
 *  quadrature, t(df of a)·√a and 1.96·|d|, so the run model keeps its own t factor (Welch–Satterthwaite over the two
 *  would give `d`'s infinite degrees of freedom to the run model's few). */
function kJoin(a: number, d: number, den: number): number {
  const t = studentT975(wsDf(a, den));
  const u2 = Math.max(0, a) + d * d;
  return u2 > 0 && d ? Math.sqrt(t * t * Math.max(0, a) + K_INF * K_INF * d * d) / Math.sqrt(u2) : t;
}
const K_INF = studentT975(Infinity);

/** INL and DNL of `lv` against a line given by its LSB and its value at code 0, with their uncertainties (`v`); `exact`
 *  lists levels the line passes through by construction (the terminal line's end codes: INL exactly 0); `against`, a
 *  line of the same kind whose INL and DNL are subtracted as a further term of the bars (D23's drift term). */
function lineResult(kind: LineResult['kind'], lv: PooledLevel[], steps: StepInfo[], lsb: number, offsetV: number, v: LineVar, fullScaleV: number, exact: number[] = [], against: LineResult | null = null, againstTable: LinearityTable | null = null, linear = false): LineResult {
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
    // K31: the interval of the runs' own analysis, the drift term d in quadrature as kJoin does it.
    const h = (v.dnlHalf?.[i] ?? NaN) / sq;
    dnlK[i] = h > 0 && dnlU[i] > 0 ? Math.sqrt(h * h + K_INF * K_INF * d * d) / dnlU[i] : linear ? kJoin(a, d, v.dnlDen[i] / (sq * sq * sq * sq)) : studentT975(wsDf(a + d * d, v.dnlDen[i] / (sq * sq * sq * sq)));
  }
  const inlU = new Float64Array(lv.length);
  const inlK = new Float64Array(lv.length);
  const inlPctFs = new Float64Array(lv.length);
  for (let i = 0; i < lv.length; i++) {
    const a = Math.max(0, v.inl[i]) / (q * q);
    const d = inlDrift ? inlDrift[i] : 0;
    inlU[i] = Math.sqrt(a + d * d);
    inlK[i] = linear ? kJoin(a, d, v.inlDen[i] / (q * q * q * q)) : studentT975(wsDf(a + d * d, v.inlDen[i] / (q * q * q * q)));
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
  /** K6c (BL247, BL244): the run model of these levels (runModel.ts): the measured lines' INL bars take it in place
   *  of D23's, which stay in `inlUD23` and `inlKD23`. */
  runModel?: RunModel | null;
  /** Its INL variances computed beforehand (sliced, linearity.ts), used when their codes are the table's. */
  runLines?: RunModelLines | null;
  sd?: Pick<RunToRunSummary, 'levelSdV' | 'levelDf' | 'shapeSdV' | 'shapeDf' | 'stepSdV' | 'stepDf'>;
}

const NO_SD = { levelSdV: NaN, levelDf: 0, shapeSdV: NaN, shapeDf: 0, stepSdV: NaN, stepDf: 0 };

/** D10 and D23: the lines, LSBs, DNL, INL, offset and gain error and monotonicity of a table of pooled levels. */
export function linearityTable(levelsIn: ReadonlyArray<PooledLevel>, settings: Pick<LinearitySettings, 'line' | 'ideal'> & { idealFrom?: IdealFrom | null }, codeStep = 1, extra: TableExtra = {}): LinearityTable {
  return drain(linearityTableJob(levelsIn, settings, codeStep, extra));
}

/** `linearityTable` as a sliced job (K25b, BL248): a yield after the steps and after each line (terminal, best, ideal),
 *  each a few passes over the levels (25–35 ms for a run of 4 096 codes in one call). */
export function* linearityTableJob(levelsIn: ReadonlyArray<PooledLevel>, settings: Pick<LinearitySettings, 'line' | 'ideal'> & { idealFrom?: IdealFrom | null }, codeStep = 1, extra: TableExtra = {}): Work<LinearityTable> {
  const lv = levelsIn.filter((l) => Number.isFinite(l.value)).sort((a, b) => a.code - b.code);
  const step = Math.max(1, Math.abs(codeStep));
  const steps: StepInfo[] = [];
  for (let i = 1; i < lv.length; i++) {
    const span = lv[i].code - lv[i - 1].code;
    steps.push({ code: lv[i].code, prevCode: lv[i - 1].code, span, gap: span > step, deltaV: lv[i].value - lv[i - 1].value });
  }
  yield 0.2;
  const ideal = settings.ideal;
  const L = lv.length;
  const count = (f: RunToRunFrom) => lv.filter((l) => l.shapeFrom === f).length;
  const lvCodes = lv.map((l) => l.code);
  const pre = extra.runLines && extra.runLines.codes.length === lvCodes.length && extra.runLines.codes.every((c, i) => c === lvCodes[i]) ? extra.runLines : null;
  const rml = extra.runModel ? pre ?? runModelLines(extra.runModel, lvCodes) : null;
  const runToRun: RunToRunSummary = {
    ...(extra.sd ?? NO_SD), codesOwn: count('between'), codesPooled: count('pooled'), codesWithinOnly: count('within'), driftTerm: !!extra.against,
    ...(extra.model ? { modelTerm: true } : {}),
    ...(rml && extra.runModel ? { runModel: runModelSummary(extra.runModel) } : {}),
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
  const dnlHalf = new Float64Array(L - 1).fill(NaN);
  for (let i = 1; i < L; i++) {
    const r = extra.stepRun?.(lv[i - 1].code, lv[i].code) ?? null;
    const pa = extra.parts?.get(lv[i].code);
    const pb = extra.parts?.get(lv[i - 1].code);
    if (r && pa && pb) {
      dnlHalf[i - 1] = r.half ?? NaN;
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
  const byRuns = !!extra.model?.runs;
  const ub = lv.map((l) => l.u);
  const udf = lv.map((l) => l.df);
  if (mvar) {
    for (let i = 0; i < L - 1; i++) {
      dnlDen[i] = denWith(dnlVar[i], dnlDen[i], mvar.dnl[i], mvar.dnlDf[i], byRuns);
      dnlVar[i] += mvar.dnl[i];
      // K31: an independent error of its own, so its 95 % half-width joins the step's in quadrature.
      dnlHalf[i] = Math.sqrt(dnlHalf[i] ** 2 + studentT975(mvar.dnlDf[i]) ** 2 * mvar.dnl[i]);
    }
    for (let i = 0; i < L; i++) {
      const u2 = ub[i] ** 2 + mvar.level[i];
      const df = wsDf(u2, denWith(ub[i] ** 2, over(ub[i] ** 2, udf[i]), mvar.level[i], mvar.levelDf[i], byRuns));
      lv[i] = { ...lv[i], u: Math.sqrt(u2), df, k95: studentT975(df) };
    }
  }
  const addModel = (v: LineVar, m: Float64Array, df: Float64Array) => {
    for (let i = 0; i < L; i++) {
      v.inlDen[i] = denWith(v.inl[i], v.inlDen[i], m[i], df[i], byRuns);
      v.inl[i] += m[i];
    }
  };
  // K6c: the run model's INL (both measured lines), with the drift model's part added as to D23's; D23's INL bars are
  // kept beside them. DNL keeps D23's variance: each step's run-to-run term is already measured run by run
  // (stepTerms), the run model's own covariance for a step, and the coverage study found it as good (notes-K6c.md).
  // The run model works after each run's own line; the offset and gain of runs that hold different codes reach the
  // pool as the pooled-minus-normalised difference, joined to the INL and DNL intervals by kJoin.
  const byRunModel = (d23: LineResult, inl: { v: Float64Array; den: Float64Array }, m: Float64Array | null, mdf: Float64Array | null, make: (v: LineVar, linear: boolean) => LineResult): LineResult => {
    const v: LineVar = { inl: Float64Array.from(inl.v), inlDen: Float64Array.from(inl.den), dnl: dnlVar, dnlDen, dnlHalf };
    if (m && mdf) addModel(v, m, mdf);
    const r = make(v, true);
    return { ...r, inlUD23: d23.inlU, inlKD23: d23.inlK, dnlKD23: d23.dnlK };
  };

  // Terminal based (end-point): through the end codes exactly.
  const cSpan = last.code - first.code;
  const qT = (last.value - first.value) / cSpan;
  const vT: LineVar = { inl: new Float64Array(L), inlDen: new Float64Array(L), dnl: dnlVar, dnlDen, dnlHalf };
  for (let i = 1; i < L - 1; i++) {
    const f = (lv[i].code - first.code) / cSpan;
    const c0 = (1 - f) ** 2;
    const c1 = f * f;
    vT.inl[i] = T[i] + c0 * T[0] + c1 * T[L - 1];
    vT.inlDen[i] = A[i] + c0 * c0 * A[0] + c1 * c1 * A[L - 1] + pooledDen(P[i] + c0 * P[0] + c1 * P[L - 1]);
  }
  if (mvar) addModel(vT, mvar.terminal, mvar.terminalDf);
  const againstT = extra.against?.terminal ?? null;
  const terminalOf = (v: LineVar, linear = false) => lineResult('terminal', lv, steps, qT, first.value - first.code * qT, v, fullScaleV, [0, L - 1], againstT, extra.against ?? null, linear);
  let terminal = terminalOf(vT);
  if (rml) terminal = byRunModel(terminal, rml.terminal, mvar?.terminal ?? null, mvar?.terminalDf ?? null, terminalOf);
  yield 0.5;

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
  const vB: LineVar = { inl: new Float64Array(L), inlDen: new Float64Array(L), dnl: dnlVar, dnlDen, dnlHalf };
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
  const bestOf = (v: LineVar, linear = false) => lineResult('best', lv, steps, qI, mv - qI * mc, v, fullScaleV, [], extra.against?.best ?? null, extra.against ?? null, linear);
  let best = bestOf(vB);
  if (rml) best = byRunModel(best, rml.best, mvar?.best ?? null, mvar?.bestDf ?? null, bestOf);
  yield 0.8;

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
      dnlDen: Float64Array.from(steps, (_, i) => denWith(ub[i + 1] ** 2 + ub[i] ** 2, over(ub[i + 1] ** 2, udf[i + 1]) + over(ub[i] ** 2, udf[i]), mvar ? mvar.dnl[i] : 0, mvar ? mvar.dnlDf[i] : Infinity, byRuns)),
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

/** K6c: the run model in numbers for the result (the bit weights' bars are added by linearity.ts). */
export function runModelSummary(m: RunModel): RunModelSummary {
  return {
    runs: m.runs, df: m.df, bits: m.bits, thermometerMsbs: m.thermometerMsbs, columns: m.columns.slice(),
    columnSdV: m.columns.map((_, i) => Math.sqrt(Math.max(0, m.sigma[i * m.p + i]))), psiSdV: Math.sqrt(m.psi), dfPsi: m.dfPsi, weights: null,
  };
}
