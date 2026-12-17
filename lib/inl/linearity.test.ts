// Steps L4a and L4b of docs/inl-dnl/milestones.md: the linearity stage (D8, D9, D10, D18, D22, D23) on hand-made
// tables and on synthetic logs with a known INL and DNL.
import assert from 'node:assert/strict';
import test from 'node:test';
import { findLevels } from './levels';
import { analyseLinearity, analysePairLinearity, linearityTable, poolLevel } from './linearity';
import { visitDf } from './linearityPool';
import type { LinearityTable, PooledLevel } from './linearityTypes';
import { analysePair } from './pairs';
import type { PairSide } from './pairTypes';
import { defaultSelection, selectionMask } from './selection';
import { detectSteps } from './steps';
import { linearityTruth, ownerPairSpec, synthPair, synthView, type LinearityTruth, type SynthLogTruth, type SynthPairSpec } from './synth';

function side(truth: SynthLogTruth): PairSide {
  const view = synthView(truth);
  const mask = selectionMask(view, defaultSelection());
  const steps = detectSteps(view, mask);
  return { view, steps, levels: findLevels(steps), mask };
}

/** A small owner-like pair without drift (no temperature, no run shifts) unless `shifts` says otherwise. */
function pairSpec(shiftP?: SynthPairSpec['p']['runShifts']): SynthPairSpec {
  const spec = ownerPairSpec({ codes: 16, dwell: 120, runs: 3, filesPerLog: 1 });
  spec.p.drift = undefined;
  spec.p.runShifts = shiftP;
  spec.n.runShifts = undefined;
  return spec;
}

/** Share of codes whose terminal and best-fit INL and DNL lie within 3 SE of the truth, and the worst z. */
function within3(t: LinearityTable, truth: LinearityTruth): { share: number; worst: number } {
  const zs: number[] = [];
  const T = t.terminal!;
  const B = t.best!;
  t.levels.forEach((l, i) => {
    if (T.inlU[i] > 0) zs.push(Math.abs(T.inl[i] - truth.inl[l.code]) / T.inlU[i]);
    zs.push(Math.abs(B.inl[i] - truth.inlBest[l.code]) / B.inlU[i]);
  });
  t.steps.forEach((s, i) => zs.push(Math.abs(T.dnl[i] - truth.dnl[s.code]) / T.dnlU[i]));
  return { share: zs.filter((z) => z <= 3).length / zs.length, worst: Math.max(...zs) };
}

const lvl = (code: number, value: number, u: number): PooledLevel => ({
  code, value, u, uFrom: 'within', df: 10, k95: 2.228, uShape: u, shapeFrom: 'within', dfShape: 10, k95Shape: 2.228, seWithin: u, dfWithin: 10,
  seBetween: NaN, dfBetween: 0, runToRun: NaN, visits: 1, readings: 100, runs: 1,
});

test('pooling (D8, D23): weights, within-visit noise, the run-to-run term from two or more visits, t factors', () => {
  const one = poolLevel(3, [{ visit: 0, run: 0, n: 100, mean: 1, se: 1e-3 }], 'readings');
  assert.equal(one.value, 1);
  assert.equal(one.u, 1e-3);
  assert.equal(one.uFrom, 'within', 'one visit and nothing to borrow: within-visit noise only');
  assert.equal(one.df, 9, "the visit's batch-means df");
  assert.ok(Math.abs(one.k95 - 2.262157162798205) < 1e-12, 't(0.975, 9)');
  assert.ok(Number.isNaN(one.seBetween) && Number.isNaN(one.runToRun));
  const two = poolLevel(3, [{ visit: 0, run: 0, n: 300, mean: 1, se: 1e-3 }, { visit: 1, run: 1, n: 100, mean: 1.1, se: 1e-3 }], 'readings');
  assert.ok(Math.abs(two.value - 1.025) < 1e-12);
  assert.ok(Math.abs(two.runToRun - 0.05) < 1e-12, 'half the difference');
  assert.equal(two.uFrom, 'between', 'two visits: the run-to-run term is in the bar');
  const seW = Math.sqrt(300 ** 2 + 100 ** 2) * 1e-3 / 400;
  assert.ok(Math.abs(two.seWithin - seW) < 1e-15);
  // τ² = sample variance − mean SE² = 0.005 − 1e-6, reaching the weighted mean with Σw²/(Σw)² = 0.625.
  assert.ok(Math.abs(two.u - Math.sqrt(seW ** 2 + (0.005 - 1e-6) * 0.625)) < 1e-15);
  assert.ok(two.df > 1 && two.df < 1.01 && two.k95 > 12.6, `df ${two.df}, k ${two.k95}`);
  const three = poolLevel(3, [1, 1.1, 1.2].map((mean, i) => ({ visit: i, run: i, n: 100, mean, se: 1e-3 })), 'visits');
  assert.equal(three.uFrom, 'between');
  assert.ok(Math.abs(three.u - 0.1 / Math.sqrt(3)) < 1e-12, 'SD of the visit means / √v');
  assert.ok(Math.abs(three.df - 2) < 0.01);
});

const T0 = (t: LinearityTable) => t.terminal!;

test('a visit\'s degrees of freedom follow the steps stage\'s SE: n − 1 below four batches (σ/√n), m − 1 from four up', () => {
  // The steps stage takes batch means (b = ⌈√n⌉) from four batches up and σ/√n below (the owner's A3: 4 settled
  // readings, b 2, m 2). Factors are scipy's t.ppf(0.975, df).
  const cases: Array<[n: number, df: number, k95: number]> = [[4, 3, 3.182446305284263], [9, 8, 2.306004135033371], [16, 3, 3.182446305284263]];
  for (const [n, df, k95] of cases) {
    assert.equal(visitDf(n), df, `visitDf(${n})`);
    const one = poolLevel(0, [{ visit: 0, run: 0, n, mean: 1, se: 1e-3 }], 'readings');
    assert.equal(one.df, df, `one visit of ${n} readings: df`);
    assert.ok(Math.abs(one.k95 - k95) < 1e-9, `one visit of ${n} readings: k95 ${one.k95} against ${k95}`);
  }
});

test('D23: codes measured once borrow the pooled run-to-run term; the step terms and the drift term', () => {
  // A log whose second run moves the top half by 1 mV: codes held by one run only take the pooled estimate.
  const spec = ownerPairSpec({ codes: 16, dwell: 120, runs: 2, filesPerLog: 1 });
  spec.p.drift = undefined;
  spec.p.runShifts = [undefined, undefined, { offsetV: -1e-3, bitsV: [0, 0, 0, 1e-3] }];
  spec.n.runShifts = undefined;
  const sp = side(synthPair(spec).p.truth);
  const r = analyseLinearity(sp.steps, sp.levels);
  const t = r.table;
  assert.ok(t.runToRun.shapeDf > 0 && t.runToRun.codesWithinOnly === 0, JSON.stringify(t.runToRun));
  assert.ok(t.levels.some((l) => l.visits === 1) && t.levels.some((l) => l.visits === 2));
  assert.ok(T0(t).dnlDrift !== null && t.runToRun.driftTerm, 'pooled runs holding different codes carry the drift term');
  for (const l of t.levels) {
    assert.ok(l.uShape >= l.seWithin * (1 - 1e-12), `code ${l.code}: the bar is at least the within part`);
    if (l.visits === 1) assert.equal(l.shapeFrom, 'pooled', `code ${l.code}: one visit borrows the pooled term`);
  }
  const T = t.terminal!;
  T.dnlK.forEach((k) => assert.ok(k >= 1.959 && k <= 12.71, `k ${k}`));
  T.inlK.forEach((k) => assert.ok(k >= 1.959 && k <= 12.71, `k ${k}`));
  // Without drift and one run, there is no run-to-run information.
  const solo = pairSpec();
  solo.p.steps = solo.p.steps.filter((st) => st.kind !== 'run' || st.dwell !== 120).concat([{ kind: 'run', dir: -1, dwell: 120 }]);
  const s1 = side(synthPair(solo).p.truth);
  const one = analyseLinearity(s1.steps, s1.levels);
  assert.equal(one.table.runToRun.codesWithinOnly, one.table.levels.length);
  assert.ok(one.notes.some((n) => n.includes('within-visit noise only')), one.notes.join(' | '));
});

test('lines, DNL and INL on a hand-made table: terminal, best fit with its hat-matrix uncertainty, ideal, gaps', () => {
  const vs = [0, 1.02, 1.98, 3.05, 4.0, 6.03, 7.0];
  const codes = [0, 1, 2, 3, 4, 6, 7];
  const us = [1e-3, 2e-3, 1e-3, 3e-3, 1e-3, 2e-3, 1e-3];
  const t = linearityTable(codes.map((c, i) => lvl(c, vs[i], us[i])), { line: 'terminal', ideal: { bits: 3, fullScaleV: 8, divisor: 'codes', zeroV: 0.01, sign: null } });
  const T = t.terminal!;
  assert.equal(T.lsb, 1);
  assert.equal(T.inl[0], 0);
  assert.equal(T.inl[6], 0, 'the terminal line passes through the end codes exactly');
  // INL is the running sum of DNL (spread over the gap at 4 → 6, 2 codes).
  let sum = 0;
  t.steps.forEach((s, i) => {
    sum += s.span * T.dnl[i];
    assert.ok(Math.abs(T.inl[i + 1] - sum) < 1e-12, `INL at ${s.code}`);
  });
  assert.deepEqual(t.steps.filter((s) => s.gap).map((s) => [s.prevCode, s.code]), [[4, 6]]);
  assert.ok(Math.abs(T.dnl[4] - (2.03 / 2 - 1)) < 1e-12);
  assert.ok(Math.abs(T.rmsDnl - Math.sqrt(t.steps.reduce((s, st, i) => s + st.span * T.dnl[i] ** 2, 0) / 7)) < 1e-15);
  // Best fit: its INL uncertainty against the full hat matrix.
  const n = codes.length;
  const mc = codes.reduce((a, b) => a + b, 0) / n;
  const sxx = codes.reduce((a, c) => a + (c - mc) ** 2, 0);
  const B = t.best!;
  for (let k = 0; k < n; k++) {
    let v = 0;
    for (let j = 0; j < n; j++) v += ((k === j ? 1 : 0) - (1 / n + ((codes[k] - mc) * (codes[j] - mc)) / sxx)) ** 2 * us[j] ** 2;
    assert.ok(Math.abs(B.inlU[k] - Math.sqrt(v) / Math.abs(B.lsb)) < 1e-12, `best-fit INL u at ${codes[k]}`);
  }
  // Ideal: Q₀ = 1 V, nominal 0.01 V at code 0.
  const e = t.idealErrors!;
  assert.ok(Math.abs(e.offsetV + 0.01) < 1e-12 && Math.abs(e.gainV) < 1e-12 && Math.abs(e.offsetLsb + 0.01) < 1e-12);
  assert.equal(t.monotonic, 'monotonic');
  const inv = linearityTable(codes.map((c, i) => lvl(c, -vs[i], us[i])), { line: 'terminal', ideal: null });
  assert.equal(inv.monotonic, 'monotonic-inverting');
  assert.ok(Math.abs(inv.terminal!.dnl[4] - T.dnl[4]) < 1e-12, 'an inverting output has the same DNL in its own (negative) LSB');
  const bad = linearityTable([0, 1, 0.95, 3].map((v, c) => lvl(c, v, 1e-3)), { line: 'terminal', ideal: null });
  assert.equal(bad.monotonic, 'non-monotonic');
  assert.deepEqual(bad.nonMonotonicAt, [2]);
});

test('a synthetic log without drift: INL and DNL within 3 SE of the truth, levels as the levels stage pools them', () => {
  const { p } = synthPair(pairSpec());
  const s = side(p.truth);
  const r = analyseLinearity(s.steps, s.levels);
  assert.equal(r.table.levels.length, 16);
  const w = within3(r.table, p.truth.linearity);
  assert.ok(w.share >= 0.95 && w.worst < 5, `within 3 SE: ${w.share}, worst z ${w.worst}`);
  for (const l of r.table.levels) {
    const lv = s.levels.levels.find((x) => x.code === l.code)!;
    assert.ok(Math.abs(l.value - lv.value) < 1e-12 && Math.abs(l.seWithin - lv.se) < 1e-15, `code ${l.code}: as findLevels pools it`);
  }
  assert.ok(r.runs.length >= 3 && r.differences.length >= 1, `${r.runs.length} runs`);
  assert.equal(r.table.monotonic, 'monotonic');
});

test('D9 normalised per run: a run shifted by 2 mV is fitted back onto the pooled levels', () => {
  const { p } = synthPair(pairSpec([undefined, undefined, { offsetV: 0.002 }, undefined]));
  const s = side(p.truth);
  const pooled = analyseLinearity(s.steps, s.levels);
  const norm = analyseLinearity(s.steps, s.levels, { combine: 'normalised' });
  assert.ok(pooled.maxSpreadV > 0.0015, `spread ${pooled.maxSpreadV}`);
  const fitted = norm.runs.filter((r) => r.included && r.fit.fitted);
  const as = fitted.map((r) => r.fit.a).sort((a, b) => a - b);
  assert.ok(as[as.length - 1] - as[0] > 0.0015 && fitted.every((r) => Math.abs(r.fit.b - 1) < 1e-3), JSON.stringify(fitted.map((r) => r.fit)));
  const w = within3(norm.table, p.truth.linearity);
  assert.ok(w.share >= 0.95 && w.worst < 5, `normalised within 3 SE: ${w.share}, worst z ${w.worst}`);
});

test('a pair (D18, D22): the matched differential within 3 SE of the truth, N inverting on P\'s codes, the common mode', () => {
  const spec = pairSpec();
  const { p, n } = synthPair(spec);
  const sp = side(p.truth);
  const sn = side(n.truth);
  const pr = analysePair(sp, sn);
  const r = analysePairLinearity(sp, sn, pr);
  const truth = linearityTruth(Float64Array.from(p.truth.levels, (v, k) => v - (2 * spec.cmV - n.truth.levels[k])));
  const w = within3(r.matched!.table, truth);
  assert.ok(w.share >= 0.95 && w.worst < 5, `differential within 3 SE: ${w.share}, worst z ${w.worst}`);
  assert.equal(r.differential, r.matched!.table, 'matched in time is the default');
  assert.equal(r.nOnP.monotonic, 'monotonic-inverting');
  assert.equal(r.p.table.monotonic, 'monotonic');
  const T = r.matched!.table.terminal!;
  const P = r.pooled!.terminal!;
  T.inl.forEach((x, i) => assert.ok(Math.abs(x - P.inl[i]) <= 3 * Math.hypot(T.inlU[i], P.inlU[i]) + 1e-12, `matched against pooled at ${i}`));
  assert.ok(Math.abs(r.commonMode!.median - spec.cmV) < 2e-3, `common mode ${r.commonMode!.median}`);
  const pooledDiff = analysePairLinearity(sp, sn, pr, { differential: 'pooled' });
  assert.equal(pooledDiff.differential, pooledDiff.pooled);
});
