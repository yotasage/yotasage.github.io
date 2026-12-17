// Step L4b of docs/inl-dnl/milestones.md: bit weights (research-methods.md §6) on hand-made levels with known weights,
// a segmented DAC, codes that cannot tell a bit apart, and a synthetic log whose top bit moves between runs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { analyseBitWeights, fitBitWeights } from './bitweights';
import { findLevels } from './levels';
import { analyseLinearity } from './linearity';
import type { PooledLevel } from './linearityTypes';
import { defaultSelection, selectionMask } from './selection';
import { detectSteps } from './steps';
import { ownerPairSpec, synthPair, synthView } from './synth';

const lvl = (code: number, value: number, u = 1e-6): PooledLevel => ({
  code, value, u, uFrom: 'within', df: 50, k95: 2.009, uShape: u, shapeFrom: 'within', dfShape: 50, k95Shape: 2.009, seWithin: u, dfWithin: 50,
  seBetween: NaN, dfBetween: 0, runToRun: NaN, visits: 1, readings: 100, runs: 1,
});

/** Levels of a DAC from its weights (binary bits, then segments of 2^B codes), with a residual per code. */
function dac(codes: number, B: number, w: number[], seg: number[], v0: number, extra: (k: number) => number = () => 0): PooledLevel[] {
  return Array.from({ length: codes }, (_, k) => {
    let v = v0 + extra(k);
    for (let i = 0; i < B; i++) if ((k >> i) & 1) v += w[i];
    for (let j = 1; j <= Math.floor(k / 2 ** B); j++) v += seg[j - 1];
    return lvl(k, v);
  });
}

test('binary weights: recovered exactly, errors in the line\'s LSB, the residual of a non-superposing code', () => {
  const Q = 0.1;
  const err = [0.01, -0.02, 0.03, 0.0, -0.05];
  const w = err.map((e, i) => (2 ** i + e) * Q);
  const lv = dac(32, 5, w, [], -1.5);
  const line = { lsb: (lv[31].value - lv[0].value) / 31, offsetV: lv[0].value };
  const { fit } = fitBitWeights(lv, line);
  assert.ok(fit && fit.bits === 5 && fit.weights.length === 5);
  fit.weights.forEach((x, i) => assert.ok(Math.abs(x.weightV - w[i]) < 1e-12, `w${i} ${x.weightV}`));
  fit.weights.forEach((x, i) => assert.ok(Math.abs(x.errorLsb - (w[i] / line.lsb - 2 ** i)) < 1e-10, `e${i}`));
  assert.ok(fit.rmsResidualLsb < 1e-10 && Math.abs(fit.explained - 1) < 1e-9);
  // One code off superposition by 1 mV: the residual holds most of it at that code.
  const odd = dac(32, 5, w, [], -1.5, (k) => (k === 13 ? 1e-3 : 0));
  const f2 = fitBitWeights(odd, line).fit!;
  assert.equal(f2.maxResidual.code, 13);
  assert.ok(f2.maxResidual.lsb > 0.005 && f2.explained < 1);
  // An inverting output: the same errors in its own (negative) LSB.
  const inv = lv.map((l) => lvl(l.code, -l.value));
  const fi = fitBitWeights(inv, { lsb: -line.lsb, offsetV: -line.offsetV }).fit!;
  fi.weights.forEach((x, i) => assert.ok(Math.abs(x.errorLsb - fit.weights[i].errorLsb) < 1e-10, `inverting e${i}`));
  // Uncertainty from the levels: 1 µV per level.
  assert.ok(fit.weights.every((x) => x.uLevelsV > 1e-7 && x.uLevelsV < 1e-6));
});

test('segmented (typed thermometer MSBs) and codes that cannot tell a bit apart', () => {
  const Q = 0.01;
  const w = [1.002, 1.995, 4.01].map((x) => x * Q);
  const seg = [8.03, 7.96, 8.0].map((x) => x * Q);
  const lv = dac(32, 3, w, seg, 0.2);
  const line = { lsb: (lv[31].value - lv[0].value) / 31, offsetV: lv[0].value };
  const fit = fitBitWeights(lv, line, { bits: 5, thermometerMsbs: 2 }).fit!;
  assert.equal(fit.weights.length, 3 + 3);
  [...w, ...seg].forEach((x, i) => assert.ok(Math.abs(fit.weights[i].weightV - x) < 1e-12, `${fit.weights[i].kind} ${fit.weights[i].index}`));
  assert.deepEqual(fit.weights.map((x) => x.nominalLsb), [1, 2, 4, 8, 8, 8]);
  assert.ok(fit.rmsResidualLsb < 1e-9);
  // Even codes only: bit 0 never changes.
  const even = lv.filter((l) => l.code % 2 === 0);
  const r = fitBitWeights(even, line, { bits: 5 });
  assert.equal(r.fit, null);
  assert.match(r.reason!, /bit 0/);
});

test('a synthetic log whose top bit moves 0.85 mV between runs: the run fits find it, the combined fit explains the INL', () => {
  const spec = ownerPairSpec({ codes: 64, dwell: 60, runs: 2, filesPerLog: 1 });
  spec.p.drift = undefined;
  const view = synthView(synthPair(spec).p.truth);
  const steps = detectSteps(view, selectionMask(view, defaultSelection()));
  const res = analyseLinearity(steps, findLevels(steps));
  const bw = analyseBitWeights(res);
  const c = bw.combined!;
  assert.ok(c && c.bits === 6, bw.reason ?? '');
  assert.ok(c.weights[5].errorLsb < -0.04 && c.explained > 0.9, `top bit ${c.weights[5].errorLsb}, explained ${c.explained}`);
  assert.equal(bw.runs.filter((r) => r.fit).length, 2);
  assert.equal(bw.changes.length, 1);
  const ch = bw.changes[0];
  assert.ok(ch.largest!.kind === 'bit' && ch.largest!.index === 5, JSON.stringify(ch.largest));
  assert.ok(Math.abs(ch.largest!.deltaV - 0.85e-3) < 0.1e-3, `moved ${ch.largest!.deltaV}`);
  // The fixture leaves the offset about 0.10 mV short of the bit's 0.85 mV, and which readings the trims keep moves it
  // by ±0.008 mV around that (0.740 to 0.756 mV over trims of 1/0, 1/1, 2/0 and 2/2), so the bar stands clear of it.
  assert.ok(Math.abs(ch.offsetDeltaV + 0.85e-3) < 0.11e-3, `offset ${ch.offsetDeltaV}`);
  // The runs' spread is in the combined top bit's uncertainty.
  assert.ok(c.weights[5].uRunsV > 0.3e-3 && c.weights[5].uV === c.weights[5].uRunsV);
});
