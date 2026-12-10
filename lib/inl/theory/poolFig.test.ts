// Step T1a: Figures visits and runTerm against the engine on the same readings: each visit's mean and batch-means SE
// as the steps stage measures it (steps.ts `visitMeasurer`), each code's pooled level, its uncertainty, degrees of
// freedom and 95 % factors as linearity.ts `poolLevel` gives them; the narrow bar misses and the wide bar covers the
// truth on every drawn code.
import assert from 'node:assert/strict';
import test from 'node:test';
import { poolLevel, visitDf as engineVisitDf } from '../linearity';
import { studentT975 } from '../robust';
import { visitMeasurer } from '../steps';
import type { LogView, SampleMask } from '../types';
import { figProblems } from './figCheck';
import { fitBitWeights } from '../bitweights';
import { runInl } from '../chart/compareData';
import type { PooledLevel } from '../linearityTypes';
import {
  blocksFig, blocksInput, BLOCKS_SPEC, normaliseFig, normaliseInput, NORMALISE_SPEC, pool, runTermFig, runTermInput, RUN_TERM_SPEC, topBitFig, topBitInput, TOP_BIT_SPEC, visitDf, visitsFig,
  visitsInput, VISITS_SPEC,
} from './poolFig';

const near = (a: number, b: number, what: string, tol = 1e-12) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: ${a} against ${b}`);

test('visitDf is linearity.ts\'s', () => {
  for (let n = 1; n < 400; n++) assert.equal(visitDf(n), engineVisitDf(n));
});

test('visits: every visit\'s mean and SE are the steps stage\'s; code 2 pooled as poolLevel pools it', () => {
  const inp = visitsInput();
  const n = inp.y.length;
  const view: LogView = {
    log: 'fig', n, values: inp.y, tMs: Float64Array.from(inp.t, (t) => 1000 * t), timed: false, flags: new Uint8Array(n), flagNames: [],
    partStarts: Int32Array.from([0]), partIds: ['fig'], intervalMs: 1000,
  };
  const mask: SampleMask = { n, starts: Int32Array.from([0]), ends: Int32Array.from([n]), kept: n, dropped: { nan: 0, range: 0, excluded: 0, flagged: 0 } };
  const measure = visitMeasurer(view, mask);
  assert.equal(inp.visits.length, 11);
  for (const v of inp.visits) {
    const e = measure({ start: v.start, end: v.end, kind: 'visit', visit: 0 }, VISITS_SPEC.settling, 0, 8, true, true, 0);
    assert.equal(e.n, v.n, 'no settled reading is clipped');
    assert.equal(e.settledStart, v.settledStart);
    near(v.mean, e.mean, 'visit mean');
    near(v.se, e.se, 'visit SE');
  }
  const f = visitsFig();
  const mine = inp.visits.filter((v) => v.code === VISITS_SPEC.code);
  assert.equal(mine.length, 3);
  const e = poolLevel(VISITS_SPEC.code, mine.map((v, i) => ({ visit: i, run: v.run, n: v.n, mean: v.mean, se: v.se })), 'readings');
  near(f.values.pooled.v, e.value, 'pooled level');
  near(f.values.pooledU.v, e.u, 'pooled u');
  near(f.values.pooledK.v, e.k95, 'pooled k95');
  near(f.values.halfWidth.v, e.k95 * e.u, 'band half width');
  assert.equal(f.values.readings.v, e.readings);
  mine.forEach((v, j) => {
    near(f.series.means[j], v.mean, 'drawn mean');
    near(f.series.k[j], studentT975(engineVisitDf(v.n)), 'visit bar factor');
  });
  // Every reading drawn: settled ones in a visit's statistics, the first three of each visit left out.
  assert.equal(f.series.y.length, 11 * VISITS_SPEC.perVisit);
  assert.deepEqual(figProblems(f), []);
});

test('runTerm: pooled levels, bars and factors are poolLevel\'s; the narrow bar misses and the wide bar covers the truth on every code', () => {
  const codes = runTermInput();
  assert.equal(codes.length, RUN_TERM_SPEC.truth.length);
  for (const c of codes) {
    const e = poolLevel(c.code, c.obs.map((o, r) => ({ visit: r, run: r, ...o })), 'readings');
    near(c.pooled.value, e.value, `code ${c.code} value`);
    near(c.pooled.u, e.u, `code ${c.code} u`);
    near(c.pooled.df, e.df, `code ${c.code} df`);
    near(c.pooled.k95, e.k95, `code ${c.code} k95`);
    near(c.pooled.seWithin, e.seWithin, `code ${c.code} within SE`);
    near(c.pooled.dfWithin, e.dfWithin, `code ${c.code} within df`);
    near(c.pooled.k95Within, studentT975(e.dfWithin), `code ${c.code} within factor`);
    assert.equal(e.uFrom, 'between', 'the run-to-run term comes from the code\'s own visits');
    const miss = Math.abs(c.truth - e.value);
    assert.ok(miss > c.pooled.k95Within * e.seWithin, `code ${c.code}: the narrow bar misses the truth`);
    assert.ok(miss <= e.k95 * e.u, `code ${c.code}: the wide bar covers the truth`);
  }
  const f = runTermFig();
  assert.equal(f.values.narrowCovers.v, 0);
  assert.equal(f.values.wideCovers.v, codes.length);
  assert.deepEqual(figProblems(f), []);
  // Pooling one visit: no run-to-run term, the within-visit part alone.
  const one = pool([{ n: 100, mean: 1, se: 1e-3 }]);
  const e1 = poolLevel(0, [{ visit: 0, run: 0, n: 100, mean: 1, se: 1e-3 }], 'readings');
  near(one.u, e1.u, 'one visit u');
  near(one.k95, e1.k95, 'one visit k95');
  // A negative own estimate (visits closer than their SEs) gives no run-to-run term, as the engine.
  const close = [{ n: 50, mean: 1, se: 0.01 }, { n: 80, mean: 1.0001, se: 0.012 }, { n: 60, mean: 0.9999, se: 0.009 }];
  const e2 = poolLevel(0, close.map((o, r) => ({ visit: r, run: r, ...o })), 'readings');
  near(pool(close).u, e2.u, 'no own term: u');
  near(pool(close).k95, e2.k95, 'no own term: k95');
});

// Step T1b: Figures blocks, normalise and topBit.
const viewOf = (y: Float64Array): { view: LogView; mask: SampleMask } => {
  const n = y.length;
  return {
    view: { log: 'fig', n, values: y, tMs: Float64Array.from(y, (_, i) => 1000 * i), timed: false, flags: new Uint8Array(n), flagNames: [], partStarts: Int32Array.from([0]), partIds: ['fig'], intervalMs: 1000 },
    mask: { n, starts: Int32Array.from([0]), ends: Int32Array.from([n]), kept: n, dropped: { nan: 0, range: 0, excluded: 0, flagged: 0 } },
  };
};

test('blocks: each row\'s batch-means SE is the steps stage\'s; blocks of 16, ratios 1.0 and 1.6 as the caption says', () => {
  const f = blocksFig();
  const { white, slow } = blocksInput();
  assert.equal(f.values.b.v, 16);
  assert.equal(f.values.blocks.v, 15);
  for (const r of [white, slow]) {
    assert.equal(r.y.length, BLOCKS_SPEC.n);
    const { view, mask } = viewOf(r.y);
    const e = visitMeasurer(view, mask)({ start: 0, end: r.y.length, kind: 'visit', visit: 0 }, 0, 0, 8, true, true, 0);
    assert.equal(e.n, r.y.length, 'no reading clipped');
    near(r.se, e.se, 'batch-means SE');
    r.means.forEach((m, q) => {
      let s = 0;
      for (let i = 16 * q; i < 16 * (q + 1); i++) s += r.y[i];
      near(m, s / 16, `block ${q} mean`);
    });
    near(r.ratio, r.se / (r.sigma / Math.sqrt(r.y.length)), 'ratio');
  }
  assert.equal(f.values.ratioW.v.toFixed(1), '1.0');
  assert.equal(f.values.ratioS.v.toFixed(1), '1.6');
  assert.deepEqual(figProblems(f), []);
});

test('normalise: before, each run less the pooled level slopes; after, runInl\'s per-run fit leaves both near 0', () => {
  const f = normaliseFig();
  const inp = normaliseInput();
  const m = NORMALISE_SPEC.e.length;
  const codes = Float64Array.from({ length: m }, (_, k) => k);
  const pooled = { codes, levels: inp.pooled, inl: inp.inl, lsb: inp.lsb } as unknown as Parameters<typeof runInl>[0];
  for (let r = 0; r < 2; r++) {
    const run = { table: { levels: Array.from(inp.runs[r], (value, code) => ({ code, value })) } } as unknown as Parameters<typeof runInl>[1];
    const ri = runInl(pooled, run);
    for (let k = 0; k < m; k++) {
      near(inp.norm[r][k], ri[k] - inp.inl[k], `run ${r + 1} code ${k} normalised`);
      near(inp.diff[r][k], (inp.runs[r][k] - inp.pooled[k]) / inp.lsb, `run ${r + 1} code ${k} pooled`);
    }
  }
  // Run 2 − run 1 grows with the code (offset and gain), and normalising takes all but the noise away.
  assert.ok(inp.diff[1][m - 1] - inp.diff[1][0] > 0.1 && inp.diff[0][m - 1] - inp.diff[0][0] < -0.1);
  assert.ok(f.values.maxA.v > 0.2 && f.values.maxB.v < 0.05);
  assert.deepEqual(figProblems(f), []);
});

const lvl1 = (code: number, value: number): PooledLevel => ({
  code, value, u: 1e-3, uFrom: 'within', df: 10, k95: 2.228, uShape: 1e-3, shapeFrom: 'within', dfShape: 10, k95Shape: 2.228, seWithin: 1e-3, dfWithin: 10,
  seBetween: NaN, dfBetween: 0, runToRun: NaN, visits: 1, readings: 100, runs: 1,
});

test('topBit: fitBitWeights on each run finds the top bit\'s change as the figure\'s fit of the difference; the line is least squares', () => {
  const f = topBitFig();
  const inp = topBitInput();
  const fits = inp.runs.map((r) => fitBitWeights(Array.from(r, (v, k) => lvl1(k, v)), { lsb: 1, offsetV: 0 }).fit!);
  for (let i = 0; i < TOP_BIT_SPEC.bits; i++) {
    const w1 = fits[0].weights.find((w) => w.kind === 'bit' && w.index === i)!;
    const w2 = fits[1].weights.find((w) => w.kind === 'bit' && w.index === i)!;
    near(inp.dw[i], w2.weightV - w1.weightV, `bit ${i}'s change`, 1e-9);
  }
  near(fits[1].offsetV - fits[0].offsetV, inp.c0, 'the constant', 1e-9);
  assert.equal(f.values.top.v.toFixed(2), TOP_BIT_SPEC.change.toFixed(2));
  assert.ok(f.values.others.v < 0.03, 'the other bits did not move');
  // The model less the line fits what is left within the noise; the line's residuals sum to 0 and are orthogonal to k.
  let s0 = 0;
  let s1 = 0;
  inp.rest.forEach((r, k) => ((s0 += r), (s1 += r * k)));
  near(s0, 0, 'residuals sum', 1e-9);
  near(s1, 0, 'residuals · k', 1e-9);
  let worst = 0;
  inp.rest.forEach((r, k) => (worst = Math.max(worst, Math.abs(r - inp.model[k]))));
  assert.ok(worst < 4 * TOP_BIT_SPEC.noise * Math.SQRT2, `bit-weight fit within the noise (${worst})`);
  assert.deepEqual(figProblems(f), []);
});
