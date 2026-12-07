// The linearity stage of the INL & DNL analyser (step L4a of docs/inl-dnl/milestones.md; D8, D9, D10, D18, D22 of
// decisions.md; research-methods.md §2 and §4): per code the pooled level and its uncertainty, the terminal-based,
// independently based and ideal lines, LSB, offset and gain error, DNL and INL with uncertainties, monotonicity, the
// combination of runs (pooled or normalised per run), per-run results, run differences and the spread per code; for a
// pair the same for P, N and the differential (matched in time or pooled separately) and the common mode against code.
// Framework-free; one call, O(codes + visits).
import type {
  CodeSpread, CommonMode, Extreme, IdealErrors, LineResult, LinearityRecord, LinearityResult, LinearitySettings, LinearityTable,
  PairLinearity, PairLinearitySettings, PooledLevel, RunDifference, RunLinearity, StepInfo,
} from './linearityTypes';
import type { LevelsResult } from './levelTypes';
import type { PairResult } from './pairTypes';
import type { StepsResult } from './types';

export const DEFAULT_LINEARITY_SETTINGS: Readonly<LinearitySettings> = Object.freeze({
  combine: 'pooled', weights: 'readings', runs: 'dominant', line: 'terminal', ideal: null,
});

export const DEFAULT_PAIR_LINEARITY_SETTINGS: Readonly<PairLinearitySettings> = Object.freeze({
  ...DEFAULT_LINEARITY_SETTINGS, differential: 'matched', diffIdeal: null,
});

export const UNCERTAINTY_MODEL =
  'A level\'s error bar is the within-visit batch-means standard error combined over its visits, or, with three or more ' +
  'visits, the standard error of the visit means when that is larger; with two visits half their difference is shown ' +
  'as run to run and is not in the bar (D8). DNL carries both levels\' uncertainties (independent); INL the level\'s and ' +
  'the line\'s (the end points, or the least-squares fit, to first order; the LSB\'s own uncertainty is left out). Not ' +
  'included: covariance between codes measured in the same run (drift common to a run), which the per-run results and ' +
  'run differences show instead.';

/** What the stage needs of a run: its dwell class and whether that class is dominant (D20), whether it is full, when it starts. */
export interface RunMeta {
  dwellClass: number;
  dominant: boolean;
  full: boolean;
  startMs: number;
}

/** Degrees of freedom of a visit's batch-means SE: m − 1 for m = ⌊n/⌈√n⌉⌋ batches, n − 1 with fewer than two. */
export function visitDf(n: number): number {
  const b = Math.ceil(Math.sqrt(n));
  const m = Math.floor(n / b);
  return m >= 2 ? m - 1 : Math.max(1, n - 1);
}

interface Obs { visit: number; run: number; n: number; mean: number; se: number }

/** D8: a code's level from its visits (weights by readings or per visit) with the within and between uncertainties. */
export function poolLevel(code: number, obs: ReadonlyArray<Obs>, weights: 'readings' | 'visits'): PooledLevel {
  let W = 0;
  let sx = 0;
  let readings = 0;
  for (const o of obs) {
    const w = weights === 'readings' ? o.n : 1;
    W += w;
    sx += w * o.mean;
    readings += o.n;
  }
  const value = sx / W;
  let c = 0;
  let c2df = 0;
  let b2 = 0;
  const runs = new Set<number>();
  for (const o of obs) {
    const w = weights === 'readings' ? o.n : 1;
    const ci = w * w * o.se * o.se;
    c += ci;
    c2df += (ci * ci) / visitDf(o.n);
    b2 += w * w * (o.mean - value) ** 2;
    runs.add(o.run);
  }
  const v = obs.length;
  const seWithin = Math.sqrt(c) / W;
  const dfWithin = c2df > 0 ? (c * c) / c2df : obs.reduce((s, o) => s + visitDf(o.n), 0);
  const seBetween = v >= 2 ? Math.sqrt((v / (v - 1)) * b2) / W : NaN;
  const between = v >= 3 && seBetween > seWithin;
  return {
    code, value, u: between ? seBetween : seWithin, uFrom: between ? 'between' : 'within', df: between ? v - 1 : dfWithin,
    seWithin, dfWithin, seBetween, dfBetween: v >= 2 ? v - 1 : 0, runToRun: v === 2 ? Math.abs(obs[0].mean - obs[1].mean) / 2 : NaN,
    visits: v, readings, runs: runs.size,
  };
}

/** Records of one log: a visit's mean at each code its level holds, once per run that holds the visit (D9). */
export function levelRecords(steps: StepsResult, levels: LevelsResult, codeOf?: (level: number) => number): LinearityRecord[] {
  const runsOf = new Map<number, number[]>();
  levels.runs.forEach((r, ri) => {
    for (const m of r.members) {
      const list = runsOf.get(m);
      if (!list) runsOf.set(m, [ri]);
      else if (!list.includes(ri)) list.push(ri);
    }
  });
  const out: LinearityRecord[] = [];
  levels.levels.forEach((lv, row) => {
    if (!lv.measured) return;
    const code = codeOf ? codeOf(row) : lv.code;
    if (!Number.isFinite(code)) return;
    for (const i of lv.visits) {
      const v = steps.visits[i];
      if (!v || !(v.n > 0) || !Number.isFinite(v.mean) || !Number.isFinite(v.se)) continue;
      for (const run of runsOf.get(i) ?? [-1]) out.push({ row, code, visit: i, run, n: v.n, mean: v.mean, se: v.se });
    }
  });
  return out;
}

/** The runs of a levels result as the stage needs them. */
export function runMeta(levels: LevelsResult): RunMeta[] {
  return levels.runs.map((r) => ({ dwellClass: r.dwellClass, dominant: !!levels.runClasses[r.dwellClass]?.dominant, full: r.full, startMs: r.startMs }));
}

const signOf = (x: number): 1 | -1 => (x < 0 ? -1 : 1);

function extremeOf(values: Float64Array, us: Float64Array, code: (i: number) => number, prev: (i: number) => number): Extreme | null {
  let best = -1;
  for (let i = 0; i < values.length; i++) if (Number.isFinite(values[i]) && (best < 0 || Math.abs(values[i]) > Math.abs(values[best]))) best = i;
  return best < 0 ? null : { code: code(best), prevCode: prev(best), value: values[best], u: us[best] };
}

/** INL and DNL of `lv` against a line given by its LSB, its value at code 0 and the INL variance (V²) per level;
 *  `exact` lists levels the line passes through by construction (the terminal line's end codes: INL exactly 0). */
function lineResult(kind: LineResult['kind'], lv: PooledLevel[], steps: StepInfo[], lsb: number, offsetV: number, inlVar: (i: number) => number, fullScaleV: number, exact: number[] = []): LineResult {
  const q = Math.abs(lsb);
  const dnl = new Float64Array(steps.length);
  const dnlU = new Float64Array(steps.length);
  let s2 = 0;
  let sw = 0;
  for (let i = 0; i < steps.length; i++) {
    const st = steps[i];
    dnl[i] = st.deltaV / (st.span * lsb) - 1;
    dnlU[i] = Math.hypot(lv[i + 1].u, lv[i].u) / (st.span * q);
    s2 += st.span * dnl[i] * dnl[i];
    sw += st.span;
  }
  const inl = new Float64Array(lv.length);
  const inlU = new Float64Array(lv.length);
  const inlPctFs = new Float64Array(lv.length);
  for (let i = 0; i < lv.length; i++) {
    inl[i] = exact.includes(i) ? 0 : (lv[i].value - (offsetV + lv[i].code * lsb)) / lsb;
    inlU[i] = Math.sqrt(Math.max(0, inlVar(i))) / q;
    inlPctFs[i] = (100 * inl[i] * q) / fullScaleV;
  }
  return {
    kind, lsb, offsetV, dnl, dnlU, inl, inlU, inlPctFs,
    maxDnl: extremeOf(dnl, dnlU, (i) => steps[i].code, (i) => steps[i].prevCode),
    maxInl: extremeOf(inl, inlU, (i) => lv[i].code, (i) => lv[i].code),
    rmsDnl: sw > 0 ? Math.sqrt(s2 / sw) : NaN,
  };
}

/** D10: the lines, LSBs, DNL, INL, offset and gain error and monotonicity of a table of pooled levels. */
export function linearityTable(levelsIn: ReadonlyArray<PooledLevel>, settings: Pick<LinearitySettings, 'line' | 'ideal'>, codeStep = 1): LinearityTable {
  const lv = levelsIn.filter((l) => Number.isFinite(l.value)).sort((a, b) => a.code - b.code);
  const step = Math.max(1, Math.abs(codeStep));
  const steps: StepInfo[] = [];
  for (let i = 1; i < lv.length; i++) {
    const span = lv[i].code - lv[i - 1].code;
    steps.push({ code: lv[i].code, prevCode: lv[i - 1].code, span, gap: span > step, deltaV: lv[i].value - lv[i - 1].value });
  }
  const ideal = settings.ideal;
  const L = lv.length;
  const empty: LinearityTable = {
    levels: lv, steps, fullScaleV: NaN, fullScaleFrom: 'measured', terminal: null, best: null, ideal: null, chosen: null, idealErrors: null,
    monotonic: 'monotonic', nonMonotonicAt: [],
  };
  if (L < 2) return empty;
  const first = lv[0];
  const last = lv[L - 1];
  const fullScaleV = ideal ? Math.abs(ideal.fullScaleV) : Math.abs(last.value - first.value);
  const fullScaleFrom = ideal ? 'typed' : 'measured';

  // Terminal based (end-point): through the end codes exactly.
  const cSpan = last.code - first.code;
  const qT = (last.value - first.value) / cSpan;
  const terminal = lineResult('terminal', lv, steps, qT, first.value - first.code * qT, (i) => {
    if (i === 0 || i === L - 1) return 0;
    const f = (lv[i].code - first.code) / cSpan;
    return lv[i].u ** 2 + (1 - f) ** 2 * first.u ** 2 + f * f * last.u ** 2;
  }, fullScaleV, [0, L - 1]);

  // Independently based (least squares, unweighted as IEEE 1241 7.4): its INL variance from the hat matrix in O(L).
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
  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  for (const l of lv) {
    const d = l.code - mc;
    sxx += d * d;
    sxy += d * (l.value - mv);
    const u2 = l.u * l.u;
    s0 += u2;
    s1 += d * u2;
    s2 += d * d * u2;
  }
  const qI = sxy / sxx;
  const best = lineResult('best', lv, steps, qI, mv - qI * mc, (i) => {
    const d = lv[i].code - mc;
    const hkk = 1 / L + (d * d) / sxx;
    return lv[i].u ** 2 * (1 - 2 * hkk) + s0 / (L * L) + (2 * d * s1) / (L * sxx) + (d * d * s2) / (sxx * sxx);
  }, fullScaleV);

  // Ideal: typed bits and full scale.
  let idealLine: LineResult | null = null;
  let idealErrors: IdealErrors | null = null;
  if (ideal) {
    const m = 2 ** ideal.bits;
    const sign = ideal.sign ?? signOf(qT);
    const q0 = (sign * Math.abs(ideal.fullScaleV)) / (ideal.divisor === 'codes' ? m : m - 1);
    idealLine = lineResult('ideal', lv, steps, q0, ideal.zeroV, (i) => lv[i].u ** 2, fullScaleV);
    const offsetV = first.value - (ideal.zeroV + first.code * q0);
    // Signed so that a span smaller than nominal is negative whichever way the output runs.
    const gainV = sign * ((last.value - first.value) - cSpan * q0);
    const q = Math.abs(q0);
    idealErrors = {
      atCode: first.code, offsetV, offsetLsb: offsetV / q, offsetPctFs: (100 * offsetV) / fullScaleV, offsetU: first.u,
      gainV, gainLsb: gainV / q, gainPctFs: (100 * gainV) / fullScaleV, gainU: Math.hypot(first.u, last.u),
    };
  }

  const dir = signOf(qT);
  const nonMonotonicAt = steps.filter((s) => s.deltaV * dir <= 0).map((s) => s.code);
  const chosen = settings.line === 'ideal' && idealLine ? idealLine : settings.line === 'best' ? best : terminal;
  return {
    levels: lv, steps, fullScaleV, fullScaleFrom, terminal, best, ideal: idealLine, chosen, idealErrors,
    monotonic: nonMonotonicAt.length ? 'non-monotonic' : dir > 0 ? 'monotonic' : 'monotonic-inverting', nonMonotonicAt,
  };
}

/** Each (visit, code) once, from its first included run; `fit` maps a run's means onto the pooled levels (D9 normalised). */
function grouped(records: ReadonlyArray<LinearityRecord>, include: (run: number) => boolean, fit?: (run: number) => { a: number; b: number }): Map<number, Obs[]> {
  const byCode = new Map<number, Obs[]>();
  const seen = new Map<number, Set<number>>();
  for (const r of records) {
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

const poolAll = (byCode: Map<number, Obs[]>, weights: LinearitySettings['weights']): PooledLevel[] =>
  [...byCode.entries()].sort((a, b) => a[0] - b[0]).map(([code, obs]) => poolLevel(code, obs, weights));

function includeFn(runs: ReadonlyArray<RunMeta>, sel: LinearitySettings['runs']): (run: number) => boolean {
  if (sel === 'all') return () => true;
  if (Array.isArray(sel)) {
    const set = new Set(sel);
    return (r) => r < 0 || set.has(r);
  }
  return (r) => r < 0 || !!runs[r]?.dominant;
}

/** The whole stage on a list of records (a log, N on P's codes, or the matched differential). */
export function linearityOfRecords(records: ReadonlyArray<LinearityRecord>, runs: ReadonlyArray<RunMeta>, settings: Partial<LinearitySettings> = {}, codeStep = 1): LinearityResult {
  const t0 = performance.now();
  const set: LinearitySettings = { ...DEFAULT_LINEARITY_SETTINGS, ...settings };
  const include = includeFn(runs, set.runs);
  const notes: string[] = [];
  const pooledLevels = poolAll(grouped(records, include), set.weights);
  const allCodes = new Set(records.map((r) => r.code));
  const left = allCodes.size - pooledLevels.length;
  if (left > 0) notes.push(`${left} code${left === 1 ? ' is' : 's are'} visited only by runs left out of the result.`);

  // Per run: every run on its own codes (raw means), and its fit onto the pooled levels.
  const pooledAt = new Map(pooledLevels.map((l) => [l.code, l.value]));
  const runResults: RunLinearity[] = runs.map((meta, run) => {
    const lv = poolAll(grouped(records, (r) => r === run), set.weights);
    let fit = { a: 0, b: 1, codes: 0, fitted: false };
    const xs: number[] = [];
    const ys: number[] = [];
    for (const l of lv) {
      const x = pooledAt.get(l.code);
      if (x !== undefined) {
        xs.push(x);
        ys.push(l.value);
      }
    }
    if (xs.length >= 3) {
      const mx = xs.reduce((s, x) => s + x, 0) / xs.length;
      const my = ys.reduce((s, y) => s + y, 0) / ys.length;
      let sxx = 0;
      let sxy = 0;
      for (let i = 0; i < xs.length; i++) {
        sxx += (xs[i] - mx) ** 2;
        sxy += (xs[i] - mx) * (ys[i] - my);
      }
      if (sxx > 0) fit = { a: my - (sxy / sxx) * mx, b: sxy / sxx, codes: xs.length, fitted: true };
    } else fit.codes = xs.length;
    return { run, included: include(run), full: meta.full, dwellClass: meta.dwellClass, table: linearityTable(lv, set, codeStep), fit };
  });

  let levels = pooledLevels;
  if (set.combine === 'normalised') {
    const fits = runResults.map((r) => r.fit);
    const unfitted = runResults.filter((r) => r.included && !r.fit.fitted).length;
    if (unfitted) notes.push(`${unfitted} included run${unfitted === 1 ? '' : 's'} share${unfitted === 1 ? 's' : ''} fewer than 3 codes with the pooled levels and ${unfitted === 1 ? 'is' : 'are'} not normalised.`);
    levels = poolAll(grouped(records, include, (run) => (run >= 0 && fits[run]?.fitted ? fits[run] : { a: 0, b: 1 })), set.weights);
  }
  const table = linearityTable(levels, set, codeStep);
  const qT = table.terminal ? Math.abs(table.terminal.lsb) : NaN;

  // Run differences (each included run against the included run before it in time) and the spread per code.
  const order = runResults.filter((r) => r.included).sort((a, b) => runs[a.run].startMs - runs[b.run].startMs);
  const differences: RunDifference[] = [];
  for (let i = 1; i < order.length; i++) {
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
  for (const r of order) for (const l of r.table.levels) {
    const list = perRun.get(l.code);
    if (list) list.push(l.value);
    else perRun.set(l.code, [l.value]);
  }
  const spread: CodeSpread[] = [...perRun.entries()].sort((a, b) => a[0] - b[0]).map(([code, xs]) => {
    const m = xs.reduce((s, x) => s + x, 0) / xs.length;
    const sd = xs.length >= 2 ? Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1)) : NaN;
    return { code, runs: xs.length, sd, range: Math.max(...xs) - Math.min(...xs) };
  });
  let maxSpreadV = 0;
  for (const s of spread) if (s.runs >= 2) maxSpreadV = Math.max(maxSpreadV, s.range);
  if (table.monotonic === 'non-monotonic') notes.push(`Non-monotonic at code${table.nonMonotonicAt.length === 1 ? '' : 's'} ${table.nonMonotonicAt.join(', ')}.`);
  return {
    settings: set, table, runs: runResults, differences, spread, maxSpreadV, maxSpreadLsb: maxSpreadV / qT, uncertainty: UNCERTAINTY_MODEL, notes,
    ms: performance.now() - t0,
  };
}

/** One log: its codes from the levels stage (D6). */
export function analyseLinearity(steps: StepsResult, levels: LevelsResult, settings: Partial<LinearitySettings> = {}): LinearityResult {
  return linearityOfRecords(levelRecords(steps, levels), runMeta(levels), settings, levels.settings.codeStep);
}

/** Records of a pair's paired visits (D18): the differential or the common mode per paired visit, on P's codes (D22). */
export function pairRecords(pair: PairResult, pLevels: LevelsResult, what: 'diff' | 'cm'): LinearityRecord[] {
  const out: LinearityRecord[] = [];
  pair.pairs.forEach((q, i) => {
    if (!q.consistent || q.pLevel < 0 || !(q.count > 0)) return;
    const mean = what === 'diff' ? q.diff : q.cm;
    const se = what === 'diff' ? q.diffSe : q.cmSe;
    if (!Number.isFinite(mean) || !Number.isFinite(se)) return;
    out.push({ row: q.pLevel, code: pLevels.levels[q.pLevel].code, visit: i, run: q.pRun, n: q.count, mean, se });
  });
  return out;
}

/** Two tables subtracted code by code (P − N pooled separately), their uncertainties added in quadrature. */
function subtractLevels(a: ReadonlyArray<PooledLevel>, b: ReadonlyArray<PooledLevel>): PooledLevel[] {
  const at = new Map(b.map((l) => [l.code, l]));
  const out: PooledLevel[] = [];
  for (const p of a) {
    const n = at.get(p.code);
    if (!n) continue;
    const u2p = p.u * p.u;
    const u2n = n.u * n.u;
    const df = u2p + u2n > 0 ? (u2p + u2n) ** 2 / (u2p * u2p / p.df + u2n * u2n / n.df) : p.df + n.df;
    out.push({
      code: p.code, value: p.value - n.value, u: Math.sqrt(u2p + u2n), uFrom: p.uFrom === 'between' || n.uFrom === 'between' ? 'between' : 'within', df,
      seWithin: Math.hypot(p.seWithin, n.seWithin), dfWithin: Math.min(p.dfWithin, n.dfWithin), seBetween: Math.hypot(p.seBetween, n.seBetween),
      dfBetween: Math.min(p.dfBetween, n.dfBetween), runToRun: NaN, visits: Math.min(p.visits, n.visits), readings: Math.min(p.readings, n.readings),
      runs: Math.min(p.runs, n.runs),
    });
  }
  return out;
}

/** A pair (D18, D22): P and N on their own codes, N on P's codes, the differential matched and pooled separately, the common mode. */
export function analysePairLinearity(
  p: { steps: StepsResult; levels: LevelsResult }, n: { steps: StepsResult; levels: LevelsResult }, pair: PairResult,
  settings: Partial<PairLinearitySettings> = {},
): PairLinearity {
  const t0 = performance.now();
  const set: PairLinearitySettings = { ...DEFAULT_PAIR_LINEARITY_SETTINGS, ...settings };
  const notes: string[] = [];
  const codeStep = p.levels.settings.codeStep;
  const pRes = analyseLinearity(p.steps, p.levels, set);
  const nRes = analyseLinearity(n.steps, n.levels, set);
  // N on P's codes (D22): through the level relation the pair stage found.
  const nCode = new Map<number, number>();
  for (const c of pair.codes) if (c.nLevel >= 0) nCode.set(c.nLevel, c.code);
  const nOnP = linearityOfRecords(levelRecords(n.steps, n.levels, (j) => nCode.get(j) ?? NaN), runMeta(n.levels), { ...set, ideal: null }, codeStep).table;

  const pRuns = runMeta(p.levels);
  const diffRecords = pairRecords(pair, p.levels, 'diff');
  const matched = diffRecords.length ? linearityOfRecords(diffRecords, pRuns, { ...set, ideal: set.diffIdeal }, codeStep) : null;
  if (!matched) notes.push('No paired visits: the differential is pooled separately.');
  const pooledLevels = subtractLevels(pRes.table.levels, nOnP.levels);
  const pooled = pooledLevels.length >= 2 ? linearityTable(pooledLevels, { line: set.line, ideal: set.diffIdeal }, codeStep) : null;
  if (set.combine === 'normalised') notes.push('Pooled separately subtracts each side\'s normalised levels.');

  let commonMode: CommonMode | null = null;
  const cmRecords = pairRecords(pair, p.levels, 'cm');
  if (cmRecords.length) {
    const include = includeFn(pRuns, set.runs);
    const lv = poolAll(grouped(cmRecords, include), set.weights);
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
  return { settings: set, p: pRes, n: nRes, nOnP, matched, pooled, differential, commonMode, notes, ms: performance.now() - t0 };
}
