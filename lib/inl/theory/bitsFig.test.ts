// Step T1a: Figures weights and carry against the engine: bitweights.ts `fitBitWeights` recovers the drawn weights
// exactly, arch.ts `carrySteps` finds the major carry 7 → 8 with the table's largest |DNL| and the quarter carries.
import assert from 'node:assert/strict';
import test from 'node:test';
import { carrySteps } from '../arch';
import { fitBitWeights } from '../bitweights';
import { linearityTable } from '../linearity';
import type { PooledLevel } from '../linearityTypes';
import { dacLevels } from '../synth';
import { figProblems } from './figCheck';
import { CARRY_SPEC, carryFig, WEIGHTS_SPEC, weightsFig } from './bitsFig';

const lvl = (code: number, value: number): PooledLevel => ({
  code, value, u: 1e-3, uFrom: 'within', df: 10, k95: 2.228, uShape: 1e-3, shapeFrom: 'within', dfShape: 10, k95Shape: 2.228, seWithin: 1e-3, dfWithin: 10,
  seBetween: NaN, dfBetween: 0, runToRun: NaN, visits: 1, readings: 100, runs: 1,
});
const near = (a: number, b: number, what: string, tol = 1e-12) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);

test('weights: fitBitWeights recovers w₀ = 1.08, w₁ = 1.94, w₂ = 4.10 LSB exactly from the drawn levels', () => {
  const f = weightsFig();
  const v = dacLevels(WEIGHTS_SPEC);
  f.series.levels.forEach((x, k) => near(x, v[k], `level ${k}`));
  const t = linearityTable(Array.from(v, (x, k) => lvl(k, x)), { line: 'terminal', ideal: null });
  const { fit } = fitBitWeights(t.levels, { lsb: t.terminal!.lsb, offsetV: t.terminal!.offsetV }, { bits: 3 });
  assert.ok(fit);
  assert.equal(fit.weights.length, 3);
  fit.weights.forEach((w, b) => {
    assert.equal(w.kind, 'bit');
    near(w.weightV, f.values[`w${b}`].v, `w${b}`);
    near(w.weightV, [1.08, 1.94, 4.1][b], `w${b} as planned`, 1e-9);
  });
  near(fit.rmsResidualLsb, 0, 'every level is a sum of weights', 1e-12);
  near(fit.offsetV, 0, 'offset');
  assert.deepEqual(figProblems(f), []);
});

test('carry: the DNL is the engine\'s; carrySteps puts the largest |DNL| on the major carry 7 → 8, the quarter carries at 4 and 12', () => {
  const f = carryFig();
  const v = dacLevels(CARRY_SPEC);
  const t = linearityTable(Array.from(v, (x, k) => lvl(k, x)), { line: 'terminal', ideal: null });
  const T = t.terminal!;
  f.series.dnl.slice(1).forEach((d, i) => near(d, T.dnl[i], `DNL[${i + 1}]`));
  const c = carrySteps(t, null, { bits: 4 });
  assert.equal(c.bits, 4);
  const top = c.groups.find((g) => g.kind === 'carry' && g.index === 3)!;
  assert.deepEqual(top.steps.map((s) => [s.prevCode, s.code]), [[7, 8]]);
  near(f.values.dnl8.v, top.steps[0].dnl, 'DNL at 7 → 8');
  const q = c.groups.find((g) => g.kind === 'carry' && g.index === 2)!;
  assert.deepEqual(q.steps.map((s) => s.code), [4, 12]);
  near(f.values.dnl4.v, q.steps[0].dnl, 'DNL at 3 → 4');
  near(f.values.dnl12.v, q.steps[1].dnl, 'DNL at 11 → 12');
  assert.deepEqual(c.maxDnlAt && [c.maxDnlAt.kind, c.maxDnlAt.index, c.maxDnlAt.code], ['carry', 3, 8]);
  assert.equal(f.values.maxDnlAt.v, 8);
  near(f.values.maxDnl.v, Math.abs(T.maxDnl!.value), 'max |DNL|');
  near(f.values.lsb.v, T.lsb, 'end-point LSB');
  assert.deepEqual(figProblems(f), []);
});
