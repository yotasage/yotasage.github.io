/**
 * Step T1a (notes-T0.md §2, topic 2): the data of Figures `visits` and `runTerm`, seeded synthetic readings (synth.ts
 * `rng`, `normal`). A visit's mean and standard error are the steps stage's (the settled readings' mean; batch means
 * with b = ⌈√n⌉), a code's level is pooled as linearity.ts `poolLevel` pools it (D8, D23: weights by readings, the
 * run-to-run term from the code's own visits, Welch–Satterthwaite degrees of freedom, Student t 95 % factors); the tests
 * compare both with the engine on the same readings. Error bars are 95 % intervals, as the analyser draws them.
 */

import { studentT975 } from '../robust';
import { normal, rng } from '../synthBase';
import {
  circle, codeAxis, errPath, keysOf, linAxis, linePath, n2, PLOT, pathItem, polyPath, text, val, xScale, yScale, crossPath, barsPath,
  type FigData, type FigValue, type Item, type Panel, type Plot,
} from './frame';

// ---- Pooling as the engine does it ----

/** Degrees of freedom of a visit's SE (linearityPool.ts `visitDf`): m − 1 from four batches up, else n − 1. */
export function visitDf(n: number): number {
  const b = Math.ceil(Math.sqrt(n));
  const m = Math.floor(n / b);
  return m >= 4 ? m - 1 : Math.max(1, n - 1);
}

/** The steps stage's visit statistics of settled readings y[from … to): mean, σ and the SE, batch means (b = ⌈√n⌉) from four batches up, else σ/√n. */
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
  if (nb >= 4) {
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
  // T6: the label goes under the top grid line when that line would strike through it (High Contrast draws it bright).
  const yAxisB = linAxis(by, true, 'level');
  const topTick = Math.min(...yAxisB.ticks.map((t) => t.at));
  const pooledY = topTick > PLOT.y + 2 && topTick < PLOT.y + 18 ? topTick + 14 : PLOT.y + 14;
  b.push(text(PLOT.x + 6, pooledY, 'start', 'num', { key: 'pooled' }, { tone: 'accent' }));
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
    { id: 'b', key: 'titleB', plots: [{ rect: PLOT, x: codeAxis(bx, 1, mine.length, 1, 'visitAxis'), y: yAxisB }], items: b },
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
  // K20 (BL480): Y ticks every 0.2 LSB, so no tick word reaches the rotated axis word ("−0.25" of the 0.25 step did).
  const yAxis = linAxis(sy, true, 'errorAxis');
  yAxis.ticks = [];
  yAxis.minor = [];
  for (let i = Math.ceil(Math.min(sy.lo, sy.hi) * 5); i <= Math.floor(Math.max(sy.lo, sy.hi) * 5); i++) yAxis.ticks.push({ v: i / 5, at: sy.at(i / 5), d: i === 0 ? 0 : 1 });
  const panels: Panel[] = [{ id: 'a', plots: [{ rect: PLOT, x: codeAxis(sx, 0, codes.length - 1, 1, 'code'), y: yAxis, zeroAt: sy.at(0) }], items }];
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

// ---- Figure 8: blocks (T1b) ----

/** Two rows of 240 readings (µV): white noise of σ 10 µV, and white noise plus a random walk (slow noise). Blocks of
 *  b = ⌈√240⌉ = 16 readings, as the steps stage cuts a visit (`visitStats`). Seed searched so the ratios read 1.0 and 1.6. */
export const BLOCKS_SPEC = Object.freeze({ n: 240, sigmaUv: 10, walkUv: 0.9, seed: 103 });

export interface BlocksRow {
  y: Float64Array;
  /** Block means, σ, the batch-means SE and its ratio to σ/√n. */
  means: number[];
  sigma: number;
  se: number;
  ratio: number;
}

const blocksRow = (y: Float64Array): BlocksRow => {
  const n = y.length;
  const st = visitStats(y, 0, n);
  const b = Math.ceil(Math.sqrt(n));
  const means: number[] = [];
  for (let q = 0; (q + 1) * b <= n; q++) {
    let s = 0;
    for (let i = q * b; i < (q + 1) * b; i++) s += y[i];
    means.push(s / b);
  }
  return { y, means, sigma: st.sigma, se: st.se, ratio: st.se / (st.sigma / Math.sqrt(n)) };
};

const blocksMemo = new Map<number, { white: BlocksRow; slow: BlocksRow }>();

/** The two rows of readings and their block statistics. */
export function blocksInput(seed: number = BLOCKS_SPEC.seed): { white: BlocksRow; slow: BlocksRow } {
  const hit = blocksMemo.get(seed);
  if (hit) return hit;
  const s = BLOCKS_SPEC;
  const g = normal(rng(seed));
  const white = new Float64Array(s.n);
  const slow = new Float64Array(s.n);
  let walk = 0;
  for (let i = 0; i < s.n; i++) {
    white[i] = s.sigmaUv * g();
    walk += s.walkUv * g();
    slow[i] = s.sigmaUv * g() + walk;
  }
  const out = { white: blocksRow(white), slow: blocksRow(slow) };
  blocksMemo.set(seed, out);
  return out;
}

const BLOCKS_TOP = { x: 48, y: 22, w: 282, h: 62 };
const BLOCKS_BOT = { x: 48, y: 116, w: 282, h: 62 };

let blocksFigMemo: FigData | null = null;

/** Each row's readings as a line, its blocks' means as short bars in the accent over each block, the row's mean as a
 *  guide; above each row its name (left) and its ratio (right), in the free strip between the rows. */
export function blocksFig(): FigData {
  if (blocksFigMemo) return blocksFigMemo;
  const { white, slow } = blocksInput();
  const n = BLOCKS_SPEC.n;
  const b = Math.ceil(Math.sqrt(n));
  let lim = 0;
  for (const r of [white, slow]) for (const v of r.y) lim = Math.max(lim, Math.abs(v));
  lim *= 1.05;
  const sx = xScale(-0.5, n - 0.5, BLOCKS_TOP);
  const items: Item[] = [];
  const plots: Plot[] = [];
  for (const [r, rect, c, name, ratio] of [[white, BLOCKS_TOP, 0, 'white', 'ratioW'], [slow, BLOCKS_BOT, 1, 'slow', 'ratioS']] as const) {
    const sy = yScale(-lim, lim, rect);
    const xs = Array.from({ length: n }, (_, i) => sx.at(i));
    let mean = 0;
    for (const v of r.y) mean += v / n;
    items.push(pathItem(linePath(rect.x, sy.at(mean), rect.x + rect.w, sy.at(mean)), 'guide'));
    items.push(pathItem(polyPath(xs, Array.from(r.y, (v) => sy.at(v))), 'line', { c }));
    let d = '';
    r.means.forEach((m, q) => (d += `M${n2(sx.at(q * b - 0.5) + 1)} ${n2(sy.at(m))}H${n2(sx.at((q + 1) * b - 0.5) - 1)}`));
    items.push(pathItem(d, 'line', { tone: 'accent' }));
    items.push(text(rect.x, rect.y - 6, 'start', 'text', { key: name }, { size: 10 }), text(rect.x + rect.w, rect.y - 6, 'end', 'num', { key: ratio }, { size: 10 }));
    plots.push({ rect, x: rect === BLOCKS_BOT ? linAxis(sx, false, 'reading') : null, y: linAxis(sy, true, 'uv') });
  }
  const panels: Panel[] = [{ id: 'a', plots, items }];
  blocksFigMemo = {
    id: 'blocks', panels,
    series: { white: Array.from(white.y), slow: Array.from(slow.y), meansW: white.means, meansS: slow.means, se: [white.se, slow.se], sigma: [white.sigma, slow.sigma] },
    values: { n: val(n, 0), b: val(b, 0), blocks: val(white.means.length, 0), ratioW: val(white.ratio, 1), ratioS: val(slow.ratio, 1) },
    keys: keysOf(panels),
  };
  return blocksFigMemo;
}

// ---- Figure 10: normalise (T1b) ----

/** Two runs of 8 codes (LSB): run 1 the DAC's levels k + e_k plus a little noise, run 2 the same DAC with +0.3 LSB
 *  offset and +4 % gain plus its own noise. Pooled level: the mean of the two runs per code. */
export const NORMALISE_SPEC = Object.freeze({ e: [0, 0.1, 0.25, 0.15, 0.3, 0.2, 0.1, 0] as readonly number[], offset: 0.3, gain: 0.04, noise: 0.025, seed: 2 });

export interface NormaliseInput {
  runs: [Float64Array, Float64Array];
  pooled: Float64Array;
  /** The pooled levels' end-point LSB and INL. */
  lsb: number;
  inl: Float64Array;
  /** Per run: its level − the pooled level, before and after its own fit v ≈ a + b·P (LSB), and that fit. */
  diff: [Float64Array, Float64Array];
  norm: [Float64Array, Float64Array];
  fit: Array<{ a: number; b: number }>;
}

let normaliseMemo: NormaliseInput | null = null;

export function normaliseInput(): NormaliseInput {
  if (normaliseMemo) return normaliseMemo;
  const s = NORMALISE_SPEC;
  const g = normal(rng(s.seed));
  const m = s.e.length;
  const r1 = Float64Array.from(s.e, (e, k) => k + e + s.noise * g());
  const r2 = Float64Array.from(s.e, (e, k) => s.offset + (1 + s.gain) * (k + e) + s.noise * g());
  const P = Float64Array.from(r1, (v, k) => (v + r2[k]) / 2);
  const lsb = (P[m - 1] - P[0]) / (m - 1);
  const inl = Float64Array.from(P, (p, k) => (p - (P[0] + k * lsb)) / lsb);
  const fit: Array<{ a: number; b: number }> = [];
  const diff: Float64Array[] = [];
  const norm: Float64Array[] = [];
  for (const v of [r1, r2]) {
    // runInl's rule (chart/compareData.ts): least squares v ≈ a + b·P over the shared codes, z = (v − a)/b.
    let mp = 0;
    let mv = 0;
    for (let k = 0; k < m; k++) (mp += P[k] / m), (mv += v[k] / m);
    let spp = 0;
    let spv = 0;
    for (let k = 0; k < m; k++) (spp += (P[k] - mp) ** 2), (spv += (P[k] - mp) * (v[k] - mv));
    const b = spv / spp;
    const a = mv - b * mp;
    fit.push({ a, b });
    diff.push(Float64Array.from(v, (x, k) => (x - P[k]) / lsb));
    norm.push(Float64Array.from(v, (x, k) => ((x - a) / b - P[k]) / lsb));
  }
  normaliseMemo = { runs: [r1, r2], pooled: P, lsb, inl, diff: [diff[0], diff[1]], norm: [norm[0], norm[1]], fit };
  return normaliseMemo;
}

const maxAbsOf = (...as: ArrayLike<number>[]): number => {
  let m = 0;
  for (const a of as) for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i]));
  return m;
};

let normaliseFigMemo: FigData | null = null;

/** Panel A "pooled": each run's level − the pooled level (two sloped lines, run 2 above); panel B "normalised per run":
 *  the same after each run's own offset and gain are fitted away (both near 0). One Y scale for both, so the change shows. */
export function normaliseFig(): FigData {
  if (normaliseFigMemo) return normaliseFigMemo;
  const inp = normaliseInput();
  const m = inp.pooled.length;
  const sx = xScale(-0.5, m - 0.5);
  // T5: ±0.4 LSB, so the ticks step by 0.2 and their words (−0.4) stay clear of the axis word.
  const lim = Math.ceil(maxAbsOf(...inp.diff) * 10 + 0.5) / 10;
  const sy = yScale(-lim, lim);
  const xs = Array.from({ length: m }, (_, k) => sx.at(k));
  const lines = (rows: Float64Array[]): Item[] => {
    const out: Item[] = [];
    rows.forEach((r, c) => {
      out.push(pathItem(polyPath(xs, Array.from(r, (y) => sy.at(y))), 'line', { c }));
      for (let k = 0; k < m; k++) out.push(circle(xs[k], sy.at(r[k]), 2.4, 'dot', { c }));
    });
    return out;
  };
  // Legend: run 2 lies above zero and run 1 below it, furthest apart on the right (±0.29 LSB at code 7, about 48 units),
  // so both swatches go below the zero line there, clear of it and of run 1.
  const y0 = sy.at(0);
  const lx = sx.at(4.5);
  const legend: Item[] = [
    pathItem(linePath(lx, y0 + 10.5, lx + 18, y0 + 10.5), 'line', { c: 1 }), circle(lx + 9, y0 + 10.5, 2.4, 'dot', { c: 1 }), text(lx + 23, y0 + 14, 'start', 'text', { key: 'run', vals: { r: val(2, 0) } }, { size: 10 }),
    pathItem(linePath(lx, y0 + 23.5, lx + 18, y0 + 23.5), 'line', { c: 0 }), circle(lx + 9, y0 + 23.5, 2.4, 'dot', { c: 0 }), text(lx + 23, y0 + 27, 'start', 'text', { key: 'run', vals: { r: val(1, 0) } }, { size: 10 }),
  ];
  const a: Item[] = [...lines(inp.diff), ...legend, text(PLOT.x + PLOT.w - 4, PLOT.y + 12, 'end', 'num', { key: 'maxA' }, { size: 10 })];
  // Panel B: the lines lie within ±0.05 LSB, so the top strip is free for its number and the legend.
  const b: Item[] = [...lines(inp.norm), text(PLOT.x + PLOT.w - 4, PLOT.y + 12, 'end', 'num', { key: 'maxB' }, { size: 10 })];
  b.push(pathItem(linePath(54, PLOT.y + 8.5, 72, PLOT.y + 8.5), 'line', { c: 0 }), text(77, PLOT.y + 12, 'start', 'text', { key: 'run', vals: { r: val(1, 0) } }, { size: 10 }));
  b.push(pathItem(linePath(54, PLOT.y + 22.5, 72, PLOT.y + 22.5), 'line', { c: 1 }), text(77, PLOT.y + 26, 'start', 'text', { key: 'run', vals: { r: val(2, 0) } }, { size: 10 }));
  const panels: Panel[] = [
    { id: 'a', key: 'titleA', plots: [{ rect: PLOT, x: codeAxis(sx, 0, m - 1, 1, 'code'), y: linAxis(sy, true, 'diffAxis'), zeroAt: y0 }], items: a },
    { id: 'b', key: 'titleB', plots: [{ rect: PLOT, x: codeAxis(sx, 0, m - 1, 1, 'code'), y: linAxis(sy, true, 'diffAxis'), zeroAt: y0 }], items: b },
  ];
  normaliseFigMemo = {
    id: 'normalise', panels,
    series: { run1: Array.from(inp.runs[0]), run2: Array.from(inp.runs[1]), pooled: Array.from(inp.pooled), diff1: Array.from(inp.diff[0]), diff2: Array.from(inp.diff[1]), norm1: Array.from(inp.norm[0]), norm2: Array.from(inp.norm[1]) },
    values: {
      offset: val(NORMALISE_SPEC.offset, 1), gain: val(100 * NORMALISE_SPEC.gain, 0), maxA: val(maxAbsOf(...inp.diff), 2), maxB: val(maxAbsOf(...inp.norm), 2),
    },
    keys: keysOf(panels),
  };
  return normaliseFigMemo;
}

// ---- Figure 11: topBit (T1b) ----

/** A 6-bit DAC measured twice (LSB): run 2's top bit 0.85 LSB heavier; each run's levels carry their own measurement
 *  noise. Seed searched so the fitted top bit reads +0.85. */
export const TOP_BIT_SPEC = Object.freeze({ bits: 6, bitErrors: [0.05, -0.08, 0.1, -0.12, 0.15, -0.3] as readonly number[], change: 0.85, noise: 0.02, seed: 1 });

export interface TopBitInput {
  runs: [Float64Array, Float64Array];
  /** run 2 − run 1 per code, its least-squares straight line (a + b·k), what is left after it. */
  d: Float64Array;
  line: { a: number; b: number };
  rest: Float64Array;
  /** The bit-weight fit of d: the constant and each bit's change (LSB), and its model less the line. */
  c0: number;
  dw: number[];
  model: Float64Array;
}

const topBitMemo = new Map<number, TopBitInput>();

export function topBitInput(seed: number = TOP_BIT_SPEC.seed): TopBitInput {
  const hit = topBitMemo.get(seed);
  if (hit) return hit;
  const s = TOP_BIT_SPEC;
  const m = 2 ** s.bits;
  const g = normal(rng(seed));
  const run = (top: number): Float64Array => Float64Array.from({ length: m }, (_, k) => {
    let v = k;
    for (let i = 0; i < s.bits; i++) if ((k >> i) & 1) v += s.bitErrors[i] + (i === s.bits - 1 ? top : 0);
    return v + s.noise * g();
  });
  const r1 = run(0);
  const r2 = run(s.change);
  const d = Float64Array.from(r2, (v, k) => v - r1[k]);
  let mk = 0;
  let md = 0;
  for (let k = 0; k < m; k++) (mk += k / m), (md += d[k] / m);
  let skk = 0;
  let skd = 0;
  for (let k = 0; k < m; k++) (skk += (k - mk) ** 2), (skd += (k - mk) * (d[k] - md));
  const lb = skd / skk;
  const line = { a: md - lb * mk, b: lb };
  // Every code of a full binary range is measured, so the least-squares bit weights of d are each bit's mean of d with
  // the bit on less its mean with it off (a balanced two-level design), and the constant the mean less half their sum.
  const dw: number[] = [];
  for (let i = 0; i < s.bits; i++) {
    let on = 0;
    let off = 0;
    for (let k = 0; k < m; k++) if ((k >> i) & 1) on += d[k];
    else off += d[k];
    dw.push((on - off) / (m / 2));
  }
  const c0 = md - dw.reduce((p, w) => p + w, 0) / 2;
  const model = Float64Array.from({ length: m }, (_, k) => {
    let v = c0;
    for (let i = 0; i < s.bits; i++) if ((k >> i) & 1) v += dw[i];
    return v - (line.a + line.b * k);
  });
  const out: TopBitInput = { runs: [r1, r2], d, line, rest: Float64Array.from(d, (v, k) => v - (line.a + line.b * k)), c0, dw, model };
  topBitMemo.set(seed, out);
  return out;
}

let topBitFigMemo: FigData | null = null;

/** Panel A: run 2 − run 1 per code, a jump at code 32, with the best straight line (what normalising per run removes)
 *  dashed; panel B: what is left after that line, with the bit-weight fit of the difference drawn over it. */
export function topBitFig(): FigData {
  if (topBitFigMemo) return topBitFigMemo;
  const inp = topBitInput();
  const m = inp.d.length;
  const half = m / 2;
  const sx = xScale(-1, m);
  const sa = yScale(-0.35, 1.2);
  const xs = Array.from({ length: m }, (_, k) => sx.at(k));
  const dots = (sy: ReturnType<typeof yScale>, y: ArrayLike<number>, c: number): Item[] => Array.from({ length: m }, (_, k) => circle(xs[k], sy.at(y[k]), 1.7, 'dot', { c }));
  const at = (sy: ReturnType<typeof yScale>, k: number) => sy.at(inp.line.a + inp.line.b * k);
  const a: Item[] = [pathItem(linePath(sx.at(sx.lo), at(sa, sx.lo), sx.at(sx.hi), at(sa, sx.hi)), 'dash', { tone: 'muted' }), ...dots(sa, inp.d, 0)];
  // Words: the jump's in the empty upper left (codes below 32 lie near 0), the line's legend in the empty lower right.
  a.push(text(54, sa.at(1.04), 'start', 'num', { key: 'jump' }));
  const ly = sa.at(-0.25);
  a.push(pathItem(linePath(sx.at(half + 2), ly - 3.5, sx.at(half + 2) + 18, ly - 3.5), 'dash', { tone: 'muted' }), text(sx.at(half + 2) + 23, ly, 'start', 'text', { key: 'lineLeg' }, { size: 10 }));
  const sb = yScale(-0.62, 0.8);
  const b: Item[] = [pathItem(polyPath(xs, Array.from(inp.model, (y) => sb.at(y))), 'line', { tone: 'accent' }), ...dots(sb, inp.rest, 0)];
  b.push(text(54, sb.at(0.7), 'start', 'num', { key: 'top' }), text(54, sb.at(0.7) + 14, 'start', 'num', { key: 'others' }));
  const by = sb.at(-0.42);
  b.push(circle(sx.at(half + 2) + 9, by - 3.5, 1.7, 'dot', { c: 0 }), text(sx.at(half + 2) + 23, by, 'start', 'text', { key: 'restLeg' }, { size: 10 }));
  b.push(pathItem(linePath(sx.at(half + 2), by + 9.5, sx.at(half + 2) + 18, by + 9.5), 'line', { tone: 'accent' }), text(sx.at(half + 2) + 23, by + 13, 'start', 'text', { key: 'fitLeg' }, { size: 10 }));
  const panels: Panel[] = [
    { id: 'a', key: 'titleA', plots: [{ rect: PLOT, x: codeAxis(sx, 0, m - 1, 16, 'code'), y: linAxis(sa, true, 'diffAxis'), zeroAt: sa.at(0) }], items: a },
    { id: 'b', key: 'titleB', plots: [{ rect: PLOT, x: codeAxis(sx, 0, m - 1, 16, 'code'), y: linAxis(sb, true, 'restAxis'), zeroAt: sb.at(0) }], items: b },
  ];
  let others = 0;
  for (let i = 0; i < inp.dw.length - 1; i++) others = Math.max(others, Math.abs(inp.dw[i]));
  topBitFigMemo = {
    id: 'topBit', panels,
    series: { run1: Array.from(inp.runs[0]), run2: Array.from(inp.runs[1]), d: Array.from(inp.d), rest: Array.from(inp.rest), dw: inp.dw, line: [inp.line.a, inp.line.b] },
    values: {
      at: val(half, 0), jump: val(inp.dw[inp.dw.length - 1], 2, { plus: true }), top: val(inp.dw[inp.dw.length - 1], 2, { plus: true }), others: val(others, 2),
      bit: val(inp.dw.length - 1, 0), slope: val(inp.line.b * (m - 1), 2, { plus: true }),
    },
    keys: keysOf(panels),
  };
  return topBitFigMemo;
}
