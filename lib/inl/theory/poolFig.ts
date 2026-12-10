/**
 * Step T1a (notes-T0.md §2, topic 2): the data of Figures `visits` and `runTerm`, seeded synthetic readings (synth.ts
 * `rng`, `normal`). A visit's mean and standard error are the steps stage's (the settled readings' mean; batch means
 * with b = ⌈√n⌉), a code's level is pooled as linearity.ts `poolLevel` pools it (D8, D23: weights by readings, the
 * run-to-run term from the code's own visits, Welch–Satterthwaite degrees of freedom, Student t 95 % factors); the tests
 * compare both with the engine on the same readings. Error bars are 95 % intervals, as the analyser draws them.
 */

import { studentT975 } from '../robust';
import { normal, rng } from '../synth';
import {
  circle, codeAxis, errPath, keysOf, linAxis, linePath, n2, PLOT, pathItem, text, val, xScale, yScale, crossPath, barsPath,
  type FigData, type FigValue, type Item, type Panel,
} from './frame';

// ---- Pooling as the engine does it ----

/** Degrees of freedom of a visit's batch-means SE (linearity.ts `visitDf`). */
export function visitDf(n: number): number {
  const b = Math.ceil(Math.sqrt(n));
  const m = Math.floor(n / b);
  return m >= 2 ? m - 1 : Math.max(1, n - 1);
}

/** The steps stage's visit statistics of settled readings y[from … to): mean, σ and the batch-means SE (b = ⌈√n⌉). */
export function visitStats(y: ArrayLike<number>, from: number, to: number): { n: number; mean: number; sigma: number; se: number } {
  const n = to - from;
  let sum = 0;
  for (let i = from; i < to; i++) sum += y[i];
  const mean = sum / n;
  let sxx = 0;
  for (let i = from; i < to; i++) sxx += (y[i] - mean) * (y[i] - mean);
  const sigma = n > 1 ? Math.sqrt(sxx / (n - 1)) : 0;
  const b = Math.ceil(Math.sqrt(n));
  const nb = Math.floor(n / b);
  let se = n > 1 ? sigma / Math.sqrt(n) : 0;
  if (nb >= 2) {
    let s1 = 0;
    let s2 = 0;
    for (let q = 0; q < nb; q++) {
      let bs = 0;
      for (let i = from + q * b; i < from + (q + 1) * b; i++) bs += y[i];
      const bm = bs / b;
      s1 += bm;
      s2 += bm * bm;
    }
    const bmean = s1 / nb;
    se = Math.sqrt(Math.max(0, (s2 - nb * bmean * bmean) / (nb - 1)) / nb);
  }
  return { n, mean, sigma, se };
}

export interface PoolObs {
  n: number;
  mean: number;
  se: number;
}

/** A code's level pooled over its visits as `poolLevel(code, obs, 'readings')` does: the value, its standard
 *  uncertainty with the run-to-run term and 95 % factor, and the within-visit part alone with its own factor. */
export interface Pooled {
  value: number;
  u: number;
  df: number;
  k95: number;
  seWithin: number;
  dfWithin: number;
  k95Within: number;
}

export function pool(obs: readonly PoolObs[]): Pooled {
  let W = 0;
  let sx = 0;
  let sumMean = 0;
  for (const o of obs) {
    W += o.n;
    sx += o.n * o.mean;
    sumMean += o.mean;
  }
  const value = sx / W;
  const v = obs.length;
  const me = sumMean / v;
  let c = 0;
  let c2df = 0;
  let w2 = 0;
  let s2 = 0;
  let m = 0;
  let dfSum = 0;
  for (const o of obs) {
    const ci = o.n * o.n * o.se * o.se;
    c += ci;
    c2df += (ci * ci) / visitDf(o.n);
    w2 += o.n * o.n;
    s2 += (o.mean - me) ** 2;
    m += o.se * o.se;
    dfSum += visitDf(o.n);
  }
  const seW = Math.sqrt(c) / W;
  const dfW = c2df > 0 ? (c * c) / c2df : dfSum;
  const g = w2 / (W * W);
  const own = v >= 2 ? s2 / (v - 1) - m / v : NaN;
  // D23 with one code: its own term when not negative, else the (zero) pooled one.
  const tau2 = v >= 2 && own >= 0 ? own : 0;
  const dfT = v >= 2 ? v - 1 : Infinity;
  const rx = tau2 * g;
  const u2 = seW * seW + rx;
  const over = (x: number, df: number) => (x > 0 && df < Infinity ? (x * x) / df : 0);
  const den = over(seW * seW, dfW) + over(rx, dfT);
  const df = den > 0 ? (u2 * u2) / den : Infinity;
  return { value, u: Math.sqrt(u2), df, k95: studentT975(df), seWithin: seW, dfWithin: dfW, k95Within: studentT975(dfW) };
}

// ---- Figure 7: visits ----

/** The 4-code staircase: true levels (LSB), three runs (1 up, 2 down, 3 up and partial) with a small offset each. */
export const VISITS_SPEC = Object.freeze({
  levels: [0, 1.1, 2.35, 3.2] as readonly number[],
  runs: [{ codes: [0, 1, 2, 3], offset: 0 }, { codes: [3, 2, 1, 0], offset: 0.04 }, { codes: [0, 1, 2], offset: -0.03 }] as ReadonlyArray<{ codes: readonly number[]; offset: number }>,
  perVisit: 12, settling: 3, gap: 6, sigma: 0.05, settleRate: 1.1, seed: 7, code: 2,
});

export interface VisitsVisit {
  code: number;
  run: number;
  /** Readings [start, end) in `y`; the settled ones from start + settling. */
  start: number;
  end: number;
  settledStart: number;
  mean: number;
  se: number;
  n: number;
}

export interface VisitsInput {
  /** Time of each reading in reading intervals (runs apart by `gap`), and its value (LSB). */
  t: Float64Array;
  y: Float64Array;
  visits: VisitsVisit[];
}

let visitsInputMemo: VisitsInput | null = null;

/** The readings: each visit settles exponentially from the level before, with white noise. */
export function visitsInput(): VisitsInput {
  if (visitsInputMemo) return visitsInputMemo;
  const s = VISITS_SPEC;
  const g = normal(rng(s.seed));
  const total = s.runs.reduce((a, r) => a + r.codes.length, 0) * s.perVisit;
  const t = new Float64Array(total);
  const y = new Float64Array(total);
  const visits: VisitsVisit[] = [];
  let i = 0;
  let pos = 0;
  let prev = s.levels[s.runs[0].codes[0]];
  s.runs.forEach((r, run) => {
    if (run) pos += s.gap;
    for (const code of r.codes) {
      const level = s.levels[code] + r.offset;
      const start = i;
      for (let j = 0; j < s.perVisit; j++, i++, pos++) {
        t[i] = pos;
        y[i] = level + (prev - level) * Math.exp(-s.settleRate * (j + 1)) + s.sigma * g();
      }
      prev = level;
      const st = visitStats(y, start + s.settling, i);
      visits.push({ code, run, start, end: i, settledStart: start + s.settling, mean: st.mean, se: st.se, n: st.n });
    }
  });
  visitsInputMemo = { t, y, visits };
  return visitsInputMemo;
}

let visitsMemo: FigData | null = null;

/** Panel A: the readings over time with the run bars, settling readings hollow, code 2's visits in the accent; panel B:
 *  code 2's visit means with 95 % bars and the pooled level with its 95 % band. */
export function visitsFig(): FigData {
  if (visitsMemo) return visitsMemo;
  const s = VISITS_SPEC;
  const inp = visitsInput();
  const last = inp.t[inp.t.length - 1];
  const sx = xScale(-2, last + 2);
  // T3: headroom above code 3 for the legend under the run names.
  const sy = yScale(-0.5, 4.8);
  const a: Item[] = [];
  // Run bars along the top, with their names.
  s.runs.forEach((r, run) => {
    const vs = inp.visits.filter((v) => v.run === run);
    const x0 = sx.at(inp.t[vs[0].start] - 0.4);
    const x1 = sx.at(inp.t[vs[vs.length - 1].end - 1] + 0.4);
    a.push(pathItem(`M${n2(x0)} ${n2(PLOT.y + 3)}H${n2(x1)}V${n2(PLOT.y + 7)}H${n2(x0)}Z`, 'fill', { c: run }));
    const up = r.codes[r.codes.length - 1] > r.codes[0];
    a.push(text((x0 + x1) / 2, PLOT.y + 19, 'middle', 'num', { key: up ? 'runUp' : 'runDown', vals: { n: val(run + 1, 0) } }, { size: 10, c: run }));
  });
  const dots = (hot: boolean, settled: boolean): Item[] => {
    const out: Item[] = [];
    for (const v of inp.visits) {
      if ((v.code === s.code) !== hot) continue;
      const from = settled ? v.settledStart : v.start;
      const to = settled ? v.end : v.settledStart;
      for (let i = from; i < to; i++) out.push(circle(sx.at(inp.t[i]), sy.at(inp.y[i]), 1.7, settled ? 'dot' : 'hollow', hot ? { tone: 'accent' } : { tone: 'ink' }));
    }
    return out;
  };
  a.push(...dots(false, false), ...dots(false, true), ...dots(true, false), ...dots(true, true));
  // T3: the legend in one row under the run names, above every reading (in the middle of the data its words, longer in
  // Norwegian, covered readings).
  const ly = PLOT.y + 33;
  a.push(circle(60, ly - 3.5, 2, 'hollow', { tone: 'ink' }), text(66, ly, 'start', 'text', { key: 'settling' }, { size: 10 }));
  a.push(circle(192, ly - 3.5, 2, 'dot', { tone: 'ink' }), text(198, ly, 'start', 'text', { key: 'settled' }, { size: 10 }));
  // Panel B: code 2's visits.
  const mine = inp.visits.filter((v) => v.code === s.code);
  const p = pool(mine);
  const tv = studentT975(visitDf(mine[0].n));
  let lo = p.value - p.k95 * p.u;
  let hi = p.value + p.k95 * p.u;
  for (const v of mine) {
    lo = Math.min(lo, v.mean - tv * v.se);
    hi = Math.max(hi, v.mean + tv * v.se);
  }
  const pad = 0.12 * (hi - lo);
  const by = yScale(lo - pad, hi + 3 * pad);
  const bx = xScale(0.4, mine.length + 0.6);
  const b: Item[] = [];
  const bl = by.at(p.value - p.k95 * p.u);
  const bh = by.at(p.value + p.k95 * p.u);
  b.push(pathItem(`M${n2(PLOT.x)} ${n2(bh)}H${n2(PLOT.x + PLOT.w)}V${n2(bl)}H${n2(PLOT.x)}Z`, 'band', { tone: 'accent' }));
  b.push(pathItem(linePath(PLOT.x, by.at(p.value), PLOT.x + PLOT.w, by.at(p.value)), 'line', { tone: 'accent' }));
  mine.forEach((v, j) => {
    const x = bx.at(j + 1);
    b.push(pathItem(errPath([x], [by.at(v.mean - tv * v.se)], [by.at(v.mean + tv * v.se)], 3.5), 'errbar', { c: v.run }));
    b.push(circle(x, by.at(v.mean), 3, 'dot', { c: v.run }));
  });
  b.push(text(PLOT.x + 6, PLOT.y + 14, 'start', 'num', { key: 'pooled' }, { tone: 'accent' }));
  const vals: Record<string, FigValue> = {
    pooled: val(p.value, 3), pooledU: val(p.u, 3), pooledK: val(p.k95, 2), halfWidth: val(p.k95 * p.u, 3), readings: val(mine.reduce((x, v) => x + v.n, 0), 0),
    visits: val(mine.length, 0), perVisit: val(s.perVisit, 0), settling: val(s.settling, 0),
  };
  mine.forEach((v, j) => {
    vals[`mean${j + 1}`] = val(v.mean, 3);
    vals[`se${j + 1}`] = val(v.se, 3);
  });
  const panels: Panel[] = [
    { id: 'a', key: 'titleA', plots: [{ rect: PLOT, x: linAxis(sx, false, 'time'), y: linAxis(sy, true, 'reading') }], items: a },
    { id: 'b', key: 'titleB', plots: [{ rect: PLOT, x: codeAxis(bx, 1, mine.length, 1, 'visitAxis'), y: linAxis(by, true, 'level') }], items: b },
  ];
  visitsMemo = {
    id: 'visits', panels, values: vals, keys: keysOf(panels),
    series: { t: Array.from(inp.t), y: Array.from(inp.y), means: mine.map((v) => v.mean), se: mine.map((v) => v.se), k: mine.map(() => tv) },
  };
  return visitsMemo;
}

// ---- Figure 9: runTerm ----

/** Five codes measured in three runs: run means = truth + a run-to-run shift + within-visit noise (100 readings each). */
export const RUN_TERM_SPEC = Object.freeze({
  truth: [0.06, -0.08, 0.14, 0.02, -0.05] as readonly number[],
  runs: 3, readings: 100, runSigma: 0.06, se: 0.008, seed: 4,
});

export interface RunTermCode {
  code: number;
  truth: number;
  obs: PoolObs[];
  pooled: Pooled;
}

const runTermMemo = new Map<number, RunTermCode[]>();

/** The run means per code (values are the level less the ideal k, in LSB). */
export function runTermInput(seed: number = RUN_TERM_SPEC.seed): RunTermCode[] {
  const hit = runTermMemo.get(seed);
  if (hit) return hit;
  const s = RUN_TERM_SPEC;
  const g = normal(rng(seed));
  const out = s.truth.map((truth, code): RunTermCode => {
    const obs: PoolObs[] = [];
    for (let r = 0; r < s.runs; r++) obs.push({ n: s.readings, mean: truth + s.runSigma * g() + s.se * g(), se: s.se });
    return { code, truth, obs, pooled: pool(obs) };
  });
  runTermMemo.set(seed, out);
  return out;
}

let runTermFigMemo: FigData | null = null;

/** Per code the three run means, the truth (×), and the pooled level with the narrow bar (within-visit noise alone)
 *  beside the wide bar (with the run-to-run term), both 95 %. */
export function runTermFig(): FigData {
  if (runTermFigMemo) return runTermFigMemo;
  const codes = runTermInput();
  let lo = Infinity;
  let hi = -Infinity;
  for (const c of codes) {
    const p = c.pooled;
    lo = Math.min(lo, c.truth, p.value - p.k95 * p.u, ...c.obs.map((o) => o.mean));
    hi = Math.max(hi, c.truth, p.value + p.k95 * p.u, ...c.obs.map((o) => o.mean));
  }
  const span = hi - lo;
  const sy = yScale(lo - 0.08 * span, hi + 0.7 * span);
  const sx = xScale(-0.5, codes.length - 0.5);
  const u = sx.k;
  const items: Item[] = [];
  let narrowCovers = 0;
  let wideCovers = 0;
  for (const c of codes) {
    const x = sx.at(c.code);
    c.obs.forEach((o, r) => {
      const xr = x - (0.34 - 0.1 * r) * u;
      items.push(pathItem(errPath([xr], [sy.at(o.mean - 2 * o.se)], [sy.at(o.mean + 2 * o.se)], 1.5), 'errbar', { c: r }));
      items.push(circle(xr, sy.at(o.mean), 2.2, 'dot', { c: r }));
    });
    const p = c.pooled;
    const xn = x + 0.08 * u;
    const xw = x + 0.24 * u;
    const nl = p.value - p.k95Within * p.seWithin;
    const nh = p.value + p.k95Within * p.seWithin;
    const wl = p.value - p.k95 * p.u;
    const wh = p.value + p.k95 * p.u;
    if (c.truth >= nl && c.truth <= nh) narrowCovers++;
    if (c.truth >= wl && c.truth <= wh) wideCovers++;
    items.push(pathItem(errPath([xn], [sy.at(nl)], [sy.at(nh)], 3), 'errbar', { tone: 'muted' }));
    items.push(pathItem(errPath([xw], [sy.at(wl)], [sy.at(wh)], 3), 'errbar', { tone: 'accent' }));
    items.push(circle(xn, sy.at(p.value), 2.4, 'dot', { tone: 'muted' }), circle(xw, sy.at(p.value), 2.4, 'dot', { tone: 'accent' }));
    items.push(pathItem(crossPath([x - 0.08 * u], [sy.at(c.truth)], 3.2), 'cross', { tone: 'ink' }));
  }
  // Legend: two rows across the top.
  const y1 = PLOT.y + 14;
  const y2 = PLOT.y + 28;
  const y3 = PLOT.y + 42;
  for (let r = 0; r < 3; r++) items.push(circle(56 + 6 * r, y1 - 3.5, 2.2, 'dot', { c: r }));
  items.push(text(74, y1, 'start', 'text', { key: 'runMeans' }, { size: 10 }));
  items.push(pathItem(crossPath([200], [y1 - 3.5], 3.2), 'cross', { tone: 'ink' }), text(207, y1, 'start', 'text', { key: 'truth' }, { size: 10 }));
  items.push(pathItem(barsPath([62], y2 - 8, [y2 + 1], 0.8), 'fill', { tone: 'muted' }), text(74, y2, 'start', 'text', { key: 'narrow' }, { size: 10, tone: 'muted' }));
  items.push(pathItem(barsPath([62], y3 - 10, [y3 + 3], 0.8), 'fill', { tone: 'accent' }), text(74, y3, 'start', 'text', { key: 'wide' }, { size: 10, tone: 'accent' }));
  const panels: Panel[] = [{ id: 'a', plots: [{ rect: PLOT, x: codeAxis(sx, 0, codes.length - 1, 1, 'code'), y: linAxis(sy, true, 'errorAxis'), zeroAt: sy.at(0) }], items }];
  runTermFigMemo = {
    id: 'runTerm', panels,
    series: {
      truth: codes.map((c) => c.truth), runMeans: codes.flatMap((c) => c.obs.map((o) => o.mean)), pooled: codes.map((c) => c.pooled.value),
      u: codes.map((c) => c.pooled.u), k95: codes.map((c) => c.pooled.k95), seWithin: codes.map((c) => c.pooled.seWithin), k95Within: codes.map((c) => c.pooled.k95Within),
    },
    values: { codes: val(codes.length, 0), runs: val(RUN_TERM_SPEC.runs, 0), narrowCovers: val(narrowCovers, 0), wideCovers: val(wideCovers, 0) },
    keys: keysOf(panels),
  };
  return runTermFigMemo;
}
