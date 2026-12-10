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
import { pool, runTermFig, runTermInput, RUN_TERM_SPEC, visitDf, visitsFig, visitsInput, VISITS_SPEC } from './poolFig';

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
