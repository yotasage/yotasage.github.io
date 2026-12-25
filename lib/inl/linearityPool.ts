// The per-code pooling of the linearity stage (moved out of linearity.ts; D8, D23 of decisions.md): a visit's degrees
// of freedom, a code's level from its visits with the run-to-run variance per visit (own or pooled over the codes),
// Welch–Satterthwaite degrees of freedom and t factors, and the run-to-run term of each step between neighbouring codes
// pooled by carry order. Framework-free; linearity.ts re-exports what it exported before.
import type { PooledLevel, RunToRunFrom } from './linearityTypes';
import { CHUNK, drain, type Work } from './work';
import { maxOf, studentT975 } from './robust';
import type { RunModelBits } from './runModel';
import { stepGroups, stepHalfWidth, type StepChanges } from './stepBars';

/** Degrees of freedom of a visit's SE as the steps stage takes it: m − 1 for m = ⌊n/⌈√n⌉⌋ batches from four batches
 *  up (batch means), else n − 1 (σ/√n); at least 1. */
export function visitDf(n: number): number {
  const b = Math.ceil(Math.sqrt(n));
  const m = Math.floor(n / b);
  return m >= 4 ? m - 1 : Math.max(1, n - 1);
}

export interface Obs { visit: number; run: number; n: number; mean: number; se: number }

/** A code's moments over its visits (D8, D23). */
interface CodeStats {
  code: number;
  value: number;
  seW: number;
  dfW: number;
  /** Σw²/(Σw)²: the share of one visit's run-to-run variance that reaches the weighted mean. */
  g: number;
  v: number;
  /** Equal-weight sample variance of the visit means minus their mean squared SE: the run-to-run variance per visit
   *  (method of moments; may be negative; NaN below two visits). */
  own: number;
  seBetween: number;
  runToRun: number;
  readings: number;
  runs: number;
}

function codeStats(code: number, obs: ReadonlyArray<Obs>, weights: 'readings' | 'visits'): CodeStats {
  let W = 0;
  let sx = 0;
  let readings = 0;
  let sumMean = 0;
  for (const o of obs) {
    const w = weights === 'readings' ? o.n : 1;
    W += w;
    sx += w * o.mean;
    readings += o.n;
    sumMean += o.mean;
  }
  const value = sx / W;
  const v = obs.length;
  const me = sumMean / v;
  let c = 0;
  let c2df = 0;
  let b2 = 0;
  let w2 = 0;
  let s2 = 0;
  let m = 0;
  const runs = new Set<number>();
  for (const o of obs) {
    const w = weights === 'readings' ? o.n : 1;
    const ci = w * w * o.se * o.se;
    c += ci;
    c2df += (ci * ci) / visitDf(o.n);
    b2 += w * w * (o.mean - value) ** 2;
    w2 += w * w;
    s2 += (o.mean - me) ** 2;
    m += o.se * o.se;
    runs.add(o.run);
  }
  return {
    code, value, seW: Math.sqrt(c) / W, dfW: c2df > 0 ? (c * c) / c2df : obs.reduce((s, o) => s + visitDf(o.n), 0), g: w2 / (W * W), v,
    own: v >= 2 ? s2 / (v - 1) - m / v : NaN, seBetween: v >= 2 ? Math.sqrt((v / (v - 1)) * b2) / W : NaN,
    runToRun: v === 2 ? Math.abs(obs[0].mean - obs[1].mean) / 2 : NaN, readings, runs: runs.size,
  };
}

/** A run-to-run variance per visit pooled over items with two or more observations; df 0 when there are none. */
export interface Component { tau2: number; df: number }

export function pooledComponent(items: ReadonlyArray<{ v: number; own: number }>): Component {
  let num = 0;
  let den = 0;
  for (const s of items) {
    if (s.v < 2) continue;
    num += (s.v - 1) * s.own;
    den += s.v - 1;
  }
  return den > 0 ? { tau2: Math.max(0, num / den), df: den } : { tau2: 0, df: 0 };
}

export interface RunTerm { tau2: number; df: number; from: RunToRunFrom }

/** D23: the item's own estimate when it is at least the pooled one, else the pooled one, else nothing. */
export function runTerm(v: number, own: number, pool: Component): RunTerm {
  if (v >= 2 && !(own < pool.tau2)) return { tau2: Math.max(0, own), df: v - 1, from: 'between' };
  if (pool.df > 0) return { tau2: pool.tau2, df: pool.df, from: 'pooled' };
  return { tau2: 0, df: Infinity, from: 'within' };
}

/** Welch–Satterthwaite degrees of freedom of a variance from Σ var²/df of its terms. */
export const wsDf = (variance: number, den: number): number => (den > 0 ? (variance * variance) / den : Infinity);
/** t's 97.5 % point without a limit on its degrees of freedom. */
const K_INF = studentT975(Infinity);
export const over = (x: number, df: number): number => (x > 0 && df < Infinity ? (x * x) / df : 0);

/** A level's variance parts for INL and DNL (V²): within, a run-to-run term from its own visits, one from the pooled
 *  estimate (which every code borrowing it shares, so they count as one term in Welch–Satterthwaite). */
export interface LevelParts {
  w: number;
  wDf: number;
  o: number;
  oDf: number;
  p: number;
  /** Σw²/(Σw)² of the code's visits. */
  g: number;
}

export interface BuiltLevels {
  levels: PooledLevel[];
  parts: Map<number, LevelParts>;
  level: Component;
  shape: Component;
}

/** D8 and D23: levels from the combined observations, the run-to-run terms of `u` from them and of `uShape` from the
 *  observations after each run's own line (`byCodeShape`, the same visits; pass `byCode` when there is no such fit). */
export function buildLevels(byCode: Map<number, Obs[]>, byCodeShape: Map<number, Obs[]>, weights: 'readings' | 'visits'): BuiltLevels {
  return drain(buildLevelsJob(byCode, byCodeShape, weights));
}

/** `buildLevels` sliced (K4): a yield after every `CHUNK` observations. */
export function* buildLevelsJob(byCode: Map<number, Obs[]>, byCodeShape: Map<number, Obs[]>, weights: 'readings' | 'visits'): Work<BuiltLevels> {
  const codes = [...byCode.keys()].sort((a, b) => a - b);
  const sx: CodeStats[] = [];
  const sz: CodeStats[] = [];
  let work = 0;
  for (let i = 0; i < codes.length; i++) {
    const c = codes[i];
    const obs = byCode.get(c)!;
    sx.push(codeStats(c, obs, weights));
    work += obs.length;
    if (work >= CHUNK) {
      work = 0;
      yield (0.5 * i) / codes.length;
    }
  }
  for (let i = 0; i < codes.length; i++) {
    const c = codes[i];
    const obs = byCodeShape.get(c) ?? byCode.get(c)!;
    sz.push(codeStats(c, obs, weights));
    work += obs.length;
    if (work >= CHUNK) {
      work = 0;
      yield 0.5 + (0.5 * i) / codes.length;
    }
  }
  const level = pooledComponent(sx);
  const shape = pooledComponent(sz);
  const parts = new Map<number, LevelParts>();
  const levels = sx.map((x, i): PooledLevel => {
    const z = sz[i];
    const tx = runTerm(x.v, x.own, level);
    const tz = runTerm(z.v, z.own, shape);
    const rx = tx.tau2 * x.g;
    const rz = tz.tau2 * z.g;
    const u2 = x.seW * x.seW + rx;
    const s2 = z.seW * z.seW + rz;
    const df = wsDf(u2, over(x.seW * x.seW, x.dfW) + over(rx, tx.df));
    const dfShape = wsDf(s2, over(z.seW * z.seW, z.dfW) + over(rz, tz.df));
    parts.set(x.code, { w: z.seW * z.seW, wDf: z.dfW, o: tz.from === 'between' ? rz : 0, oDf: tz.df, p: tz.from === 'pooled' ? rz : 0, g: z.g });
    return {
      code: x.code, value: x.value, u: Math.sqrt(u2), uFrom: tx.from, df, k95: studentT975(df),
      uShape: Math.sqrt(s2), shapeFrom: tz.from, dfShape, k95Shape: studentT975(dfShape),
      seWithin: x.seW, dfWithin: x.dfW, seBetween: x.seBetween, dfBetween: x.v >= 2 ? x.v - 1 : 0, runToRun: x.runToRun,
      visits: x.v, readings: x.readings, runs: x.runs,
    };
  });
  return { levels, parts, level, shape };
}

/** D8: one code's level from its visits (weights by readings or per visit) with its own run-to-run term. */
export function poolLevel(code: number, obs: Obs[], weights: 'readings' | 'visits'): PooledLevel {
  const m = new Map([[code, obs]]);
  return buildLevels(m, m, weights).levels[0];
}


/** A step's run-to-run term (V², already scaled to the pooled means) and its degrees of freedom; `half` (K31, V): the
 *  95 % half-width of the whole step, both levels' within-visit parts in it (stepBars.ts), where the runs give one. */
export interface StepRunTerm { variance: number; df: number; from: RunToRunFrom; half?: number }

/** Carry order of the step up to `code`: the trailing zero bits of code/codeStep (the bits that flip there, research-
 *  methods.md §6), so steps that switch the same bits share a pooled run-to-run variance; −1 for codes that are not
 *  whole multiples of the code step. */
function carryOrder(code: number, codeStep: number): number {
  const k = code / codeStep;
  if (!Number.isInteger(k) || k <= 0) return -1;
  let j = 0;
  let x = k;
  while (j < 52 && x % 2 === 0) {
    x /= 2;
    j++;
  }
  return j;
}

/** D23, K31 (BL887): the run-to-run term of each step between neighbouring codes from the included runs' own levels after
 *  their fits (the step d_r = z_r(k) − z_r(k′) of every run holding both codes), by the group of steps that switch the
 *  same bits: the steps of its carry order, or with thermometer MSBs (`bits`) those onto its segment (stepBars.ts). A
 *  step whose group no two runs hold takes the other orders' second smallest estimate, a step that no run holds whole
 *  the levels' terms. */
export function stepTerms(codes: number[], runLevels: ReadonlyArray<Map<number, { z: number; s2: number }>>, parts: Map<number, LevelParts>, codeStep: number, bits: Partial<RunModelBits> = {}): StepTerms {
  return drain(stepTermsJob(codes, runLevels, parts, codeStep, bits));
}

export interface StepTerms { term: (a: number, b: number) => StepRunTerm | null; pool: Component }

/** `stepTerms` sliced (K4): a yield after every `CHUNK` run lookups. */
export function* stepTermsJob(codes: number[], runLevels: ReadonlyArray<Map<number, { z: number; s2: number }>>, parts: Map<number, LevelParts>, codeStep: number, bits: Partial<RunModelBits> = {}): Work<StepTerms> {
  const stats = new Map<string, StepChanges & { v: number; own: number; order: number; key: string }>();
  // The segments' unit in codes: 2^(binary bits); 0 without thermometer MSBs.
  const top = maxOf(codes);
  const nBits = bits.bits ?? Math.max(1, Math.ceil(Math.log2(top + 1)));
  const msbs = Math.max(0, Math.min(Math.floor(bits.thermometerMsbs ?? 0), 8, nBits));
  const unit = msbs && top > 0 ? 2 ** (nBits - msbs) : 0;
  let work = 0;
  for (let i = 1; i < codes.length; i++) {
    work += runLevels.length;
    if (work >= CHUNK) {
      work = 0;
      yield i / codes.length;
    }
    const ds: number[] = [];
    let m = 0;
    let set = 0;
    for (let r = 0; r < runLevels.length; r++) {
      const rl = runLevels[r];
      const a = rl.get(codes[i - 1]);
      const b = rl.get(codes[i]);
      if (!a || !b) continue;
      ds.push(b.z - a.z);
      m += a.s2 + b.s2;
      set = (set * 1000003 + r + 1) % 2147483647;
    }
    const v = ds.length;
    let own = NaN;
    if (v >= 2) {
      const md = ds.reduce((x, y) => x + y, 0) / v;
      own = ds.reduce((x, y) => x + (y - md) ** 2, 0) / (v - 1) - m / v;
    }
    const at = Math.max(Math.abs(codes[i]), Math.abs(codes[i - 1]));
    const order = carryOrder(at, Math.max(1, Math.abs(codeStep)));
    stats.set(`${codes[i - 1]}:${codes[i]}`, { v, own, order, key: unit && at % unit === 0 ? `s${at / unit}` : `${order}`, d: ds, runs: set, m: v ? m / v : 0 });
  }
  // The steps of one carry order switch the same bits, so their run-to-run changes are one quantity seen several times:
  // the order's estimate has the degrees of freedom of its runs (the most runs holding one of its steps, less one), not
  // the sum over its steps; the fallback over all steps the sum of the orders'.
  const all = [...stats.values()];
  const byOrder = new Map<number, Component>();
  let groupDf = 0;
  for (const o of new Set(all.map((x) => x.order))) {
    const items = all.filter((x) => x.order === o);
    const c = pooledComponent(items);
    const df = c.df > 0 ? maxOf(items.map((x) => x.v - 1)) : 0;
    byOrder.set(o, { tau2: c.tau2, df });
    groupDf += df;
  }
  const pool = { tau2: pooledComponent(all).tau2, df: groupDf };
  // For a step whose own group no two runs hold: the second smallest of the orders' estimates (one unlucky order cannot
  // pull it down), with the degrees of freedom of the runs it rests on.
  const ests = [...byOrder.values()].filter((c) => c.df > 0).map((c) => c.tau2).sort((x, y) => x - y);
  const floor: Component = ests.length ? { tau2: ests[Math.min(1, ests.length - 1)], df: maxOf([...byOrder.values()].map((c) => c.df)) } : pool;
  const groups = pool.df > 0 ? stepGroups(all) : new Map();
  const terms = new Map<string, StepRunTerm>();
  const last = new Map<string, number>();
  work = 0;
  for (let i = 1; i < codes.length; i++) {
    const [a, b] = [codes[i - 1], codes[i]];
    const st = stats.get(`${a}:${b}`)!;
    if (st.v < 1 || pool.df === 0) continue;
    const pa = parts.get(a);
    const pb = parts.get(b);
    const g = ((pa?.g ?? 1) + (pb?.g ?? 1)) / 2;
    const c = groups.get(st.key);
    if (!c) {
      const group = byOrder.get(st.order);
      const t = runTerm(st.v, st.own, group && group.df > 0 && group.tau2 >= floor.tau2 ? group : floor);
      terms.set(`${a}:${b}`, { variance: t.tau2 * g, df: t.df, from: t.from });
      continue;
    }
    const w = (pa?.w ?? 0) + (pb?.w ?? 0);
    const k = pa && pb ? studentT975(wsDf(w, over(pa.w, pa.wDf) + over(pb.w, pb.wDf))) / K_INF : 1;
    const half = stepHalfWidth(c, w * k * k, g, last.get(st.key));
    last.set(st.key, half);
    terms.set(`${a}:${b}`, { variance: c.tau2 * g, df: c.df, from: 'pooled', half });
    work += c.at.length * 4;
    if (work >= CHUNK * 8) {
      work = 0;
      yield 1;
    }
  }
  return { term: (a, b) => terms.get(`${a}:${b}`) ?? null, pool };
}
