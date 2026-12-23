// K27d, BL704: the pair's clock fit when the two clocks' rates differ by far more than ±5 readings over the logs
// (pairRate.ts): the map found over a range of rates and offsets, and no map where the staircase could be locked a
// whole number of steps off or the logs truly do not match.
import assert from 'node:assert/strict';
import test from 'node:test';
import { pairUnmet, type ResultSource } from '../../components/Inl/resultSources';
import { summaryTiles } from '../../components/Inl/ResultTiles';
import type { TFunc } from '../ui/i18n';
import { en as enHead } from '../ui/i18n/inlHeadView';
import { en as enPage } from '../ui/i18n/inlPage';
import { tileView, type HeadRows } from './headline/view';
import type { ClockFit, PairResult } from './pairTypes';
import { findLevels } from './levels';
import { analysePair, DEFAULT_CLOCK_SETTINGS, fitClock, fitClockJob } from './pairs';
import { defaultSelection, selectionMask } from './selection';
import { detectSteps } from './steps';
import { ownerPairSpec, rng, synthPair, synthView, type SynthLogTruth } from './synth';
import type { LogView, StepsResult } from './types';

const START = Date.UTC(2026, 11, 1, 8);
const IV = 1000;

interface Edge {
  /** True time (ms from the start) and signed step. */
  t: number;
  s: number;
}
type Log = { view: LogView; steps: StepsResult };

/** A meter that reads every second of true time, `aheadMs` ahead with its clock `ppm` fast: an edge is seen at the
 *  first reading after it. `from`, `to`: the part logged (ms). */
function meter(edges: Edge[], o: { aheadMs?: number; ppm?: number; phase?: number; sign?: number; from?: number; to?: number; end: number }): Log {
  const rate = 1 + (o.ppm ?? 0) * 1e-6;
  const from = o.from ?? 0;
  const to = o.to ?? o.end;
  const stamp = (t: number) => START + Math.floor((o.aheadMs ?? 0) + rate * t);
  const n = Math.floor((to - from) / IV);
  const tMs = new Float64Array(n);
  const ph = (o.phase ?? 0) * IV;
  for (let i = 0; i < n; i++) tMs[i] = stamp(from + ph + i * IV);
  const seen = edges.filter((e) => e.t > from + IV && e.t < to - 3 * IV).map((e) => {
    const k = Math.ceil((e.t - from - ph) / IV);
    return { at: k, tMs: tMs[Math.max(0, k)], stepV: (o.sign ?? 1) * e.s, strength: 10, flagged: false, placed: false, schedule: 'none' };
  });
  return { view: { n, tMs, intervalMs: IV * rate } as unknown as LogView, steps: { edges: seen } as unknown as StepsResult };
}

/** Largest gap between the fitted and the true clock over the other log's edges, in readings. */
function clockError(f: ClockFit, other: Log, o: { aheadMs?: number; ppm?: number }): number {
  const c = f.clock;
  let worst = 0;
  const es = other.steps.edges;
  for (const t of [es[0].tMs, es[es.length - 1].tMs]) {
    const truth = START + (t - START - (o.aheadMs ?? 0)) / (1 + (o.ppm ?? 0) * 1e-6);
    worst = Math.max(worst, Math.abs(t + c.offsetMs + c.ratePpm * 1e-6 * (t - (c.refMs ?? other.view.tMs[0])) - truth));
  }
  return worst / IV;
}

/** Runs of `codes` codes at `dwell` s: a sawtooth (each run ends with a reset) or a triangle. */
function staircase(o: { codes: number; dwell: number; runs: number; shape: 'saw' | 'triangle'; jitter?: number; lead?: number; seed?: number }): { edges: Edge[]; end: number } {
  const rnd = rng(o.seed ?? 1);
  const edges: Edge[] = [];
  let t = (o.lead ?? 20) * 1000 + 137;
  for (let r = 0; r < o.runs; r++) {
    for (let k = 1; k < o.codes; k++) {
      edges.push({ t, s: (o.shape === 'triangle' && r % 2 ? -1 : 1) * (0.98 + 0.04 * rnd()) });
      t += (o.dwell + (o.jitter ?? 0) * (rnd() - 0.5)) * 1000;
    }
    if (o.shape === 'saw') edges.push({ t, s: -(o.codes - 1) });
    t += o.dwell * 1000;
  }
  return { edges, end: t + 20_000 };
}

const RATES = [-19_900, -9000, -2342, -500, 500, 2342, 9000, 19_900];

for (const shape of ['saw', 'triangle'] as const) {
  test(`BL704: a ${shape} of 5 runs of 32 codes, 60 readings a code: the clock found at rates of ±500 to ±20 000 ppm and offsets of seconds to hours`, () => {
    const st = staircase({ codes: 32, dwell: 60, runs: 5, shape });
    for (const ppm of RATES) {
      for (const aheadMs of [0, -7400, 28_973_000]) {
        const a = meter(st.edges, { end: st.end });
        const o = { aheadMs, ppm, phase: 0.4, sign: -1, end: st.end };
        const b = meter(st.edges, o);
        const f = fitClock(a, b);
        const label = `${ppm} ppm, ${aheadMs} ms: ${f.notes.join('; ')}`;
        assert.equal(f.method, 'edges', label);
        assert.ok(clockError(f, b, o) <= 1, `${label}: clock off by ${clockError(f, b, o).toFixed(2)} readings`);
        assert.ok(Math.abs(f.rate.ppm - ppm) <= Math.max(5, 4 * f.rate.sePpm), `${label}: rate ${f.rate.ppm} ± ${f.rate.sePpm}`);
        assert.equal(f.relation, 'opposite', label);
        assert.ok(f.edges.share >= 0.99, `${label}: ${f.edges.share}`);
      }
    }
  });
}

/** Largest distance (readings) between the fitted clock and the truth, modulo whole runs of `periodS` s. */
const offRuns = (e: number, periodS: number) => Math.abs(e - Math.round(e / periodS) * periodS);

test('BL704: never locked a step off: over 240 random staircases the fit is right, whole runs off, or not taken', () => {
  const r = rng(27);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
  const seen = { right: 0, runs: 0, none: 0 };
  for (let q = 0; q < 240; q++) {
    const c = { codes: pick([8, 16, 32, 64]), dwell: pick([10, 30, 60, 300]), runs: pick([2, 3, 5, 20]), shape: pick(['saw', 'triangle'] as const), jitter: pick([0, 0, 2]), seed: q + 1 };
    const st = staircase(c);
    // At least 1000 ppm and 20 readings over the logs, on either side.
    const least = Math.max(1000, (20 * 1000 * 1e6) / st.end);
    if (least > 19_000) continue;
    const ppm = (r() < 0.5 ? -1 : 1) * (least + r() * (19_900 - least));
    const part = r() < 0.4;
    const from = () => (part ? r() * 0.25 * st.end : 0);
    const to = () => (part ? (1 - r() * 0.25) * st.end : st.end);
    const o = { aheadMs: (r() - 0.5) * pick([2e3, 2e5, 6e7]), ppm, phase: r(), sign: pick([1, -1]), end: st.end, from: from(), to: to() };
    const a = meter(st.edges, { end: st.end, phase: r(), from: from(), to: to() });
    const b = meter(st.edges, o);
    // Every 200th edge missed by one log, as a steps stage can.
    b.steps.edges = b.steps.edges.filter(() => r() > 0.005);
    const f = fitClock(a, b);
    const label = `${JSON.stringify(c)} ${ppm.toFixed(0)} ppm: ${f.notes.join('; ')}`;
    if (f.method === 'header') {
      seen.none++;
      assert.deepEqual([f.clock.offsetMs, f.clock.ratePpm, f.edges.matched, f.edges.share], [0, 0, 0, 0], label);
      continue;
    }
    const e = clockError(f, b, o);
    const period = (c.shape === 'saw' ? 1 : 2) * c.codes * c.dwell;
    if (e <= 2) seen.right++;
    else {
      assert.ok(part && c.jitter === 0 && offRuns(e, period) <= 2 + 0.025 * e, `${label}: ${e.toFixed(1)} readings off`);
      seen.runs++;
    }
  }
  assert.ok(seen.right > 100, JSON.stringify(seen));
});

test('BL704: a ramp of equal steps, which nothing tells from itself a step later, is not matched at a large rate', () => {
  for (const shape of ['saw', 'triangle'] as const) {
    const st = staircase({ codes: 64, dwell: 60, runs: 1, shape });
    if (shape === 'saw') st.edges.pop();
    const f = fitClock(meter(st.edges, { end: st.end }), meter(st.edges, { end: st.end, ppm: 9000, aheadMs: 5000, phase: 0.3, sign: -1 }));
    assert.equal(f.method, 'header', f.notes.join('; '));
    assert.equal(f.clock.ratePpm, 0);
    assert.ok(f.notes.some((t) => /neither is used/.test(t)), f.notes.join('; '));
  }
});

test('BL704: a triangle of even steps met whole by its mirror image is not taken when the header clocks speak for the part that truly overlaps', () => {
  // Two logs as long, the second begun three runs later: the mirror image matches every edge, the truth a quarter of them.
  const st = staircase({ codes: 64, dwell: 60, runs: 8, shape: 'triangle', lead: 0 });
  const run = 64 * 60_000;
  const a = meter(st.edges, { end: st.end, from: 0.5 * run, to: 4.5 * run });
  const near = fitClock(a, meter(st.edges, { end: st.end, from: 3.5 * run, to: 7.5 * run, ppm: 9000, aheadMs: 2000, sign: -1 }));
  assert.equal(near.method, 'header', near.notes.join('; '));
  assert.ok(near.notes.some((t) => /neither is used/.test(t)), near.notes.join('; '));
});

test('BL704: the dwell alone tells a ramp\'s steps apart when it varies', () => {
  const st = staircase({ codes: 64, dwell: 60, runs: 1, shape: 'triangle', jitter: 12 });
  const o = { end: st.end, ppm: -9000, aheadMs: 3_600_000, phase: 0.3, sign: -1 };
  const b = meter(st.edges, o);
  const f = fitClock(meter(st.edges, { end: st.end }), b);
  assert.equal(f.method, 'edges', f.notes.join('; '));
  assert.ok(clockError(f, b, o) <= 1, `${clockError(f, b, o)}`);
});

test('BL704: staircases that are not the same are not matched at any rate', () => {
  // Same dwell, other codes or shape; other dwell; and edges at random.
  const base = { codes: 32, dwell: 60, runs: 6 } as const;
  const a = staircase({ ...base, shape: 'saw' });
  const A = meter(a.edges, { end: a.end });
  const r = rng(5);
  const others = [
    staircase({ codes: 16, dwell: 60, runs: 12, shape: 'saw' }), staircase({ codes: 64, dwell: 60, runs: 3, shape: 'saw' }),
    staircase({ ...base, shape: 'triangle' }), staircase({ ...base, dwell: 45, shape: 'saw' }), staircase({ ...base, dwell: 60, jitter: 40, shape: 'triangle', seed: 9 }),
    ...[1, 2, 3, 4, 5, 6].map(() => ({ edges: Array.from({ length: 190 }, () => ({ t: r() * a.end, s: r() < 0.5 ? 1 : -1 })).sort((x, y) => x.t - y.t), end: a.end })),
  ];
  for (const [q, b] of others.entries()) {
    for (const ppm of [0, 5000]) {
      const f = fitClock(A, meter(b.edges, { end: b.end, ppm, phase: 0.4 }));
      // At equal rates the fit by one offset takes half the edges (its own rule); the search for a rate takes none.
      assert.ok(!f.notes.some((t) => /found by a search/.test(t)), `pair ${q}, ${ppm} ppm: ${JSON.stringify(f.rate)} ${f.notes.join('; ')}`);
      if (ppm) assert.equal(f.method, 'header', `pair ${q}: ${f.notes.join('; ')}`);
    }
  }
});

test('BL704: a rate that is not wanted is not looked for, and the search runs in slices with progress', () => {
  const st = staircase({ codes: 64, dwell: 60, runs: 20, shape: 'saw' });
  const a = meter(st.edges, { end: st.end });
  const b = meter(st.edges, { end: st.end, ppm: 5000, phase: 0.4 });
  assert.equal(fitClock(a, b, { rate: 'never' }).method, 'header');
  assert.equal(DEFAULT_CLOCK_SETTINGS.rate, 'auto');
  const job = fitClockJob(a, b);
  let n = 0;
  let frac = 0;
  let q = job.next();
  for (; !q.done; q = job.next()) {
    const p = q.value as { frac: number };
    assert.ok(p.frac >= frac && p.frac <= 1);
    frac = p.frac;
    n++;
  }
  assert.equal(frac, 1);
  assert.ok(n > 40, `${n} slices`);
  assert.deepEqual({ ...(q.value as ClockFit), ms: 0 }, { ...fitClock(a, b), ms: 0 });
});

const side = (truth: SynthLogTruth) => {
  const view = synthView(truth);
  const mask = selectionMask(view, defaultSelection());
  const steps = detectSteps(view, mask);
  return { view, steps, levels: findLevels(steps), mask };
};

test('BL704: the example pair with one clock 1.002342 times fast: matched, mirrored and suggested, either way round', () => {
  // The page's example (300 readings a code, 3 runs, 51 000 readings): the rate moves the logs 120 readings apart.
  const spec = ownerPairSpec({ dwell: 300, runs: 3, filesPerLog: 1 });
  const true0 = synthPair(spec);
  spec.n.meter = { aheadMs: 28_973_000, ratePpm: 2342 };
  const { p, n } = synthPair(spec);
  const [ps, ns] = [side(p.truth), side(n.truth)];
  const ref = analysePair(side(true0.p.truth), side(true0.n.truth));
  for (const [r, sign] of [[analysePair(ps, ns), 1], [analysePair(ns, ps), -1]] as const) {
    assert.equal(r.fit.method, 'edges', r.fit.notes.join('; '));
    assert.ok(r.fit.edges.share >= 0.95, `${r.fit.edges.share}`);
    assert.ok(Math.abs(r.fit.rate.ppm - (sign > 0 ? 2342 : (1 / 1.002342 - 1) * 1e6)) <= 4 * r.fit.rate.sePpm, `${r.fit.rate.ppm} ± ${r.fit.rate.sePpm}`);
    assert.deepEqual([r.relation.kind, r.relation.constant], ['mirror', 63]);
    assert.ok(r.suggestion.suggested, r.suggestion.reasons.join('; '));
    assert.ok(Math.abs(r.pairs.filter((q) => q.dominant && q.consistent).length - ref.pairs.filter((q) => q.dominant && q.consistent).length) <= 1);
  }
});

/** A pair result as `pairUnmet` reads it. */
const paired = (o: { method?: 'edges' | 'header'; share?: number; pairs?: number; known?: boolean; typed?: boolean }) => ({
  fit: { method: o.method ?? 'edges', ...(o.known ? { known: 'pc-clock' } : {}) }, relation: { share: o.share ?? 1, pairs: o.pairs ?? 100 }, settings: { useClock: o.typed ? { offsetMs: 0 } : null },
}) as unknown as PairResult;

test('BL704: the pair whose edges do not match says so in its INL and DNL figures', () => {
  assert.equal(pairUnmet(paired({}), true), false);
  assert.equal(pairUnmet(paired({ method: 'header' }), true), true, 'the header clocks');
  assert.equal(pairUnmet(paired({ method: 'header', typed: true }), true), false, 'a typed clock that pairs the codes');
  assert.equal(pairUnmet(paired({ method: 'header', known: true }), true), false, 'the PC clocks that pair the codes');
  assert.equal(pairUnmet(paired({ typed: true, share: 0.4 }), true), true, 'a typed clock that does not');
  assert.equal(pairUnmet(paired({ share: 0.4 }), true), true);
  assert.equal(pairUnmet(paired({ method: 'header', share: 0, pairs: 0 }), false), false, 'pooled separately, no overlap in time');
  assert.equal(pairUnmet(paired({ method: 'header', share: 0.4 }), false), true, 'pooled separately by a relation no visits agree on');

  const e = { value: 30.6, u: 0.1, k: 2, code: 31, prevCode: 30 };
  const line = { kind: 'terminal', lsb: 0.1, offsetV: 0, maxInl: e, maxDnl: e, rmsDnl: 1 };
  const table = { levels: [], steps: [], chosen: line, monotonic: 'monotonic', nonMonotonicAt: [], fullScaleFrom: 'measured' };
  const src = (unmet: boolean) => ({ id: 'pair', log: 'A', name: 'A − B', table, lin: null, runsUsed: null, readings: 2, matched: true, unmet }) as unknown as ResultSource;
  const words = { ...enPage, ...enHead } as Record<string, string>;
  const t = ((k: string, v: Record<string, unknown> = {}) => (words[k] ?? k).replace(/\{(\w+)\}/g, (_, n) => String(v[n] ?? ''))) as unknown as TFunc;
  const sub = (unmet: boolean, k: string) => summaryTiles(t, src(unmet), '95', null, { inl: null, dnl: null }).find((q) => q.k === k)!.sub;
  assert.match(sub(true, 'inl')!, /^edges do not match · at code 31/);
  assert.match(sub(true, 'dnl')!, /^edges do not match · /);
  assert.match(sub(false, 'inl')!, /^at code 31/);
  // The headline words its own sub-lines from the rows.
  const head = (unmet: boolean, fig: 'inl' | 'dnl') => tileView(t, { kind: 'dac', name: 'A − B', limits: { inl: null, dnl: null }, tiles: summaryTiles(t, src(unmet), '95', null, { inl: null, dnl: null }) } as unknown as HeadRows, { fig, unit: 'lsb' }).sub;
  assert.equal(head(true, 'inl'), 'edges do not match · At code 31');
  assert.equal(head(true, 'dnl'), 'edges do not match · At step 30→31');
  assert.equal(head(false, 'inl'), 'At code 31');
});
