/**
 * K30 (BL814): made pairs of logs for the study of the clock fit's chance matches (scripts/harness/inl/study-k30-pairs.mjs)
 * and its unit test: a schedule of edges as two meters see it, or two schedules that have nothing to do with each other.
 * Only what the fit reads is made: the edges in time, their signed steps, and the reading interval. Framework-free.
 */
import { normal, rng } from './synthBase';
import type { LogView, StepsResult } from './types';

export interface MadeEdge {
  /** True time (readings from the start) and signed step (in steps of one code). */
  t: number;
  s: number;
}
export interface Schedule {
  edges: MadeEdge[];
  end: number;
}
export interface MadeLog {
  view: LogView;
  steps: StepsResult;
}

export const K30_IV = 1000;
const START = Date.UTC(2026, 11, 1, 8);

export type Shape = 'saw' | 'triangle' | 'random';

/** `runs` runs of `codes` codes, `dwell` readings a code; `jitter` a dwell's largest change either way (share of it). */
export function schedule(o: { codes: number; dwell: number; runs: number; shape: Shape; jitter?: number; seed: number }): Schedule {
  const r = rng(o.seed);
  const edges: MadeEdge[] = [];
  let t = o.dwell * (0.5 + r());
  const next = () => (t += o.dwell * (1 + (o.jitter ?? 0) * (2 * r() - 1)));
  let code = 0;
  for (let q = 0; q < o.runs; q++) {
    for (let k = 1; k < o.codes; k++) {
      let s = o.shape === 'triangle' && q % 2 ? -1 : 1;
      if (o.shape === 'random') {
        const to = Math.floor(r() * (o.codes - 1));
        s = (to >= code ? to + 1 : to) - code;
        code += s;
      }
      edges.push({ t, s: s * (0.95 + 0.1 * r()) });
      next();
    }
    if (o.shape === 'saw' && q < o.runs - 1) edges.push({ t, s: -(o.codes - 1) });
    next();
  }
  return { edges, end: t };
}

export interface Meter {
  aheadMs: number;
  ppm: number;
  /** Where in a reading interval the meter reads, and the part of the schedule logged (readings). */
  phase: number;
  sign: 1 | -1;
  from: number;
  to: number;
  /** Share of the edges not found, of edges found a reading early or late, and of edges that are only noise. */
  miss?: number;
  late?: number;
  extra?: number;
  /** Edges the log has of its own before the staircase (setting up), and a range its steps were looked for in (readings of
   *  the schedule); its view stays the whole log. */
  own?: number;
  range?: [number, number];
}

/** What a meter's steps stage gives of the schedule. */
export function meterLog(sc: Schedule, m: Meter, seed: number): MadeLog {
  const r = rng(seed);
  const g = normal(r);
  const stamp = (i: number) => START + Math.round(m.aheadMs + (1 + m.ppm * 1e-6) * (m.from + m.phase + i) * K30_IV);
  const n = Math.max(2, Math.floor(m.to - m.from));
  const tMs = new Float64Array(n);
  for (let i = 0; i < n; i++) tMs[i] = stamp(i);
  const at = new Map<number, number>();
  const put = (k: number, s: number) => k > 0 && k < n && at.set(k, s);
  for (const e of sc.edges) {
    if (e.t <= m.from + 1 || e.t >= m.to - 2 || r() < (m.miss ?? 0)) continue;
    put(Math.ceil(e.t - m.from - m.phase) + (r() < (m.late ?? 0) ? (r() < 0.5 ? -1 : 1) : 0), m.sign * e.s);
  }
  const extra = Math.round((m.extra ?? 0) * at.size);
  for (let q = 0; q < extra; q++) put(1 + Math.floor(r() * (n - 1)), 0.7 * g());
  const first = sc.edges[0].t;
  for (let q = 0; q < (m.own ?? 0); q++) put(1 + Math.floor(r() * (first - m.from - 2)), (r() < 0.5 ? -1 : 1) * (0.5 + 5 * r()));
  if (m.range) for (const k of [...at.keys()]) if (k + m.from <= m.range[0] + 1 || k + m.from >= m.range[1] - 1) at.delete(k);
  const domains = m.range ? { domains: [{ start: Math.max(0, Math.ceil(m.range[0] - m.from)), end: Math.min(n, Math.floor(m.range[1] - m.from)), after: null }] } : {};
  const edges = [...at].sort((x, y) => x[0] - y[0]).map(([k, s]) => ({ at: k, tMs: tMs[k], stepV: s, strength: 10, flagged: false, placed: false, schedule: 'none' }));
  return { view: { n, tMs, intervalMs: K30_IV * (1 + m.ppm * 1e-6) } as unknown as LogView, steps: { edges, ...domains } as unknown as StepsResult };
}

/** One made pair, the clock its logs truly have (null: they share nothing), and the schedule's repeat in readings. */
export interface MadePair {
  a: MadeLog;
  b: MadeLog;
  truth: { aheadMs: number; ppm: number } | null;
  period: number;
  triangle?: boolean;
  what: string;
}

export const UNRELATED = ['any', 'near-dwell', 'multiple', 'same-dwell', 'random-codes', 'no-staircase'] as const;
export const RELATED = ['whole', 'whole-noisy', 'partial', 'partial-noisy', 'few-edges', 'long-dwell', 'uneven', 'range', 'setup'] as const;
export type Family = (typeof UNRELATED)[number] | (typeof RELATED)[number];

/** Pair number `seed` of a family. */
export function madePair(family: Family, seed: number): MadePair {
  const r = rng(seed * 7919 + family.length * 104729);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
  const between = (lo: number, hi: number) => lo + r() * (hi - lo);
  const shape = () => pick(['saw', 'triangle'] as const);
  const codes = () => pick([8, 16, 32, 64]);
  const runs = () => pick([1, 2, 3, 5, 10]);
  const ahead = () => (r() - 0.5) * pick([2e4, 2e6, 6e7]);
  const all = (sc: Schedule): Pick<Meter, 'from' | 'to'> => ({ from: 0, to: sc.end + 5 });
  const meter = (sc: Schedule): Meter => ({ aheadMs: 0, ppm: 0, phase: r(), sign: 1, ...all(sc) });
  const done = (x: Schedule, y: Schedule, mx: Meter, my: Meter, truth: MadePair['truth'], period: number, what: string): MadePair => ({
    a: meterLog(x, mx, seed * 2 + 1), b: meterLog(y, my, seed * 2 + 2), truth, period, what,
  });

  if ((UNRELATED as readonly string[]).includes(family)) {
    const dwell = between(5, 20);
    let p = { codes: codes(), dwell, runs: runs(), shape: shape() as Shape, jitter: pick([0, 0, 0.1]), seed: seed + 1 };
    let q = { codes: codes(), dwell: between(5, 60), runs: runs(), shape: shape() as Shape, jitter: pick([0, 0, 0.1]), seed: seed + 100_000 };
    // Dwells 3 to 15 % apart: a rate no two clocks have (at most 2 % is looked for).
    if (family === 'near-dwell') q = { ...q, dwell: dwell * (1 + pick([-1, 1]) * between(0.03, 0.15)) };
    if (family === 'multiple') q = { ...q, dwell: dwell * pick([2, 3, 1.5]) };
    // One pace, but runs of another length, long enough to hold a reset or turn each.
    if (family === 'same-dwell') {
      const [c1, c2] = pick([[8, 16], [16, 32], [32, 64], [16, 64], [8, 32], [10, 16]] as const);
      const n = pick([2, 3, 5]);
      const s = shape();
      p = { ...p, codes: c1, runs: Math.round((n * c2) / c1), shape: s, jitter: 0 };
      q = { ...q, codes: c2, runs: n, shape: s, jitter: 0, dwell };
      if (r() < 0.5) [p, q] = [q, p];
    }
    if (family === 'random-codes') {
      p = { ...p, shape: 'random' };
      q = { ...q, shape: 'random', dwell: dwell * between(0.7, 1.4) };
    }
    const x = schedule(p);
    let y = schedule(q);
    if (family === 'no-staircase') {
      const m = Math.max(8, Math.round(x.edges.length * between(0.5, 2)));
      y = { end: x.end, edges: Array.from({ length: m }, () => ({ t: r() * x.end, s: r() < 0.5 ? 1 : -1 })).sort((e, f) => e.t - f.t) };
    }
    return done(x, y, meter(x), { ...meter(y), aheadMs: ahead(), sign: pick([1, -1]) }, null, 0, `${JSON.stringify(p)} / ${JSON.stringify(q)}`);
  }

  const long = family === 'long-dwell';
  const o = { codes: codes(), dwell: long ? between(60, 300) : between(5, 20), runs: long ? pick([1, 2, 3]) : runs(), shape: shape() as Shape, jitter: 0, seed: seed + 1 };
  if (family === 'few-edges') Object.assign(o, { codes: pick([5, 6, 8]), runs: 1, dwell: between(8, 60) });
  // One log's own range, of a staircase whose runs differ a little (K24c's fixture), or a stretch of disturbances before it.
  if (family === 'range') Object.assign(o, { codes: pick([16, 32]), dwell: between(8, 60), runs: pick([3, 5]), jitter: 0.05 });
  if (family === 'setup') Object.assign(o, { codes: pick([16, 32, 64]), dwell: between(20, 200), runs: pick([1, 2, 3]) });
  if (family === 'uneven') Object.assign(o, { jitter: pick([0.1, 0.3]), shape: pick(['saw', 'triangle', 'random'] as const) });
  const partial = family.startsWith('partial') || (family === 'uneven' && r() < 0.5);
  const noisy = family.endsWith('noisy');
  const sc = schedule(o);
  if (family === 'setup') {
    // Up to 200 readings of setting up go before the first step.
    const lead = between(60, 200);
    for (const e of sc.edges) e.t += lead;
    sc.end += lead;
  }
  // The rate moves the logs at most four readings apart, and is at most 200 ppm.
  const ppm = (2 * r() - 1) * Math.min(200, (4e6 / sc.end) * 0.9);
  const truth = { aheadMs: ahead(), ppm };
  // A partial pair: one log lacks its start, the other its end, at most 40 % each.
  const [c1, c2] = partial ? [between(0, 0.4), between(0, 0.4)] : [0, 0];
  const bad = noisy ? { miss: between(0, 0.2), late: between(0, 0.3), extra: between(0, 0.15) } : {};
  const mx: Meter = { ...meter(sc), ...bad, from: c1 * sc.end };
  const my: Meter = { ...meter(sc), ...bad, ...truth, sign: pick([1, -1]), to: (1 - c2) * sc.end + (c2 ? 0 : 5) };
  if (family === 'setup') [mx.own, my.own] = [Math.floor(between(0, 20)), Math.floor(between(0, 20))];
  if (family === 'range') {
    const from = between(0, 0.6);
    my.range = [from * sc.end, (from + between(0.3, 0.4)) * sc.end];
  }
  const flip = r() < 0.5;
  if (flip) [mx.from, mx.to, my.from, my.to] = [my.from, my.to, mx.from, mx.to];
  if (flip) [mx.own, my.own, mx.range, my.range] = [my.own, mx.own, my.range, mx.range];
  return { ...done(sc, sc, mx, my, truth, (o.shape === 'triangle' ? 2 : 1) * o.codes * o.dwell, `${JSON.stringify(o)} cut ${c1.toFixed(2)} ${c2.toFixed(2)}${flip ? ' flipped' : ''} ${JSON.stringify(bad)}`), triangle: o.shape === 'triangle' };
}

/** The largest gap in readings between a clock put on log b's edges and the truth. */
export function clockOff(p: MadePair, c: { offsetMs: number; ratePpm: number; refMs: number | null }): number {
  const es = p.b.steps.edges;
  let worst = 0;
  for (const t of [es[0].tMs, es[es.length - 1].tMs]) {
    const truth = START + (t - START - p.truth!.aheadMs) / (1 + p.truth!.ppm * 1e-6);
    worst = Math.max(worst, Math.abs(t + c.offsetMs + c.ratePpm * 1e-6 * (t - (c.refMs ?? p.b.view.tMs[0])) - truth) / K30_IV);
  }
  return worst;
}
