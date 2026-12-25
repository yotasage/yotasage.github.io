// Step K24a (BL292, docs/inl-dnl/notes-K24a.md): the drift model's change of the offset and bit weights per run on
// synthetic logs with known changes, its part of the bars against explicit matrices (counted once), and its refusals.
import assert from 'node:assert/strict';
import test from 'node:test';
import { analyseDrift, withTimes, type DriftRecord, type DriftResult } from './drift';
import { runTerms, type RunChange } from './driftRuns';
import { findLevels } from './levels';
import { analyseLinearity, levelRecords, runMeta } from './linearity';
import { denWith, modelVariances } from './linearityModel';
import { defaultSelection, selectionMask } from './selection';
import { detectSteps } from './steps';
import { synthLog, synthView, type LevelShift, type SynthLogSpec, type SynthStep } from './synth';

const up: SynthStep = { kind: 'run', dir: 1, dwell: 40 };
const partial: SynthStep = { kind: 'run', dir: 1, dwell: 40, stopAfter: 21 * 40 };
const top = (offsetV: number, v: number): LevelShift => ({ offsetV, bitsV: [0, 0, 0, 0, v] });

function analyse(steps: SynthStep[], runShifts?: LevelShift[], runChange?: RunChange, drift?: SynthLogSpec['drift']) {
  const log = synthLog({
    name: 'D', seed: 4, startMs: Date.UTC(2026, 11, 1, 8), intervalMs: 1000, noText: true,
    dac: { codes: 32, zeroV: 0.1, lsbV: 0.02, bitErrorsV: [0.0004, -0.0003, 0.0006, -0.0005, 0.0012] },
    steps, runShifts, noise: { whiteV: 3e-6, ppm: 0, flickerV: 0 }, drift, settleTauS: 0.05,
  });
  const view = synthView(log.truth);
  const st = detectSteps(view, selectionMask(view, defaultSelection()));
  const levels = findLevels(st);
  const lin = { runs: 'all' as const };
  const pooled = analyseLinearity(st, levels, lin);
  const recs: DriftRecord[] = withTimes(levelRecords(st, levels), (v) => (st.visits[v].startMs + st.visits[v].endMs) / 2);
  const fit = (change?: RunChange): DriftResult => analyseDrift(recs, runMeta(levels), lin, pooled, change ? { runChange: change } : {}, 1);
  return { log, pooled, recs, runs: runMeta(levels), fit, d: fit(runChange) };
}

/** Largest error of the terminal INL against the DAC's own levels, LSB. */
const inlError = (d: DriftResult, truth: ArrayLike<number>) => Math.max(...Array.from(d.linearity.table.terminal!.inl, (v, i) => Math.abs(v - truth[i])));

test('K24a: a bit weight that moves between runs, the last run partial, is found with the changes and the levels come back', () => {
  // The changes sum to 0, so the levels averaged over the runs are the DAC's own.
  const shifts = [top(60e-6, -90e-6), top(-20e-6, 50e-6), top(-40e-6, 40e-6)];
  const { log, fit, d } = analyse([up, up, partial], shifts, 'auto');
  const t = d.runTerm!;
  assert.ok(t, 'cross-validation takes the changes');
  assert.deepEqual([t.binary, t.thermometerMsbs, t.runs], [5, 0, [0, 1, 2]]);
  shifts.forEach((s, r) => [s.offsetV!, ...s.bitsV!].forEach((want, c) => assert.ok(Math.abs(t.beta[r][c] - want) < 5 * t.u[r][c], `run ${r}, column ${c}: ${t.beta[r][c]} ± ${t.u[r][c]}, want ${want}`)));
  for (let c = 0; c < 6; c++) assert.ok(Math.abs(t.beta[0][c] + t.beta[1][c] + t.beta[2][c]) < 1e-18, 'they sum to 0');
  const before = fit('none');
  assert.equal(before.runTerm, undefined);
  assert.ok(inlError(d, log.truth.linearity.inl) < inlError(before, log.truth.linearity.inl) / 5, `INL error ${inlError(before, log.truth.linearity.inl)} → ${inlError(d, log.truth.linearity.inl)}`);
  assert.ok(d.after.rmsV < before.after.rmsV / 5, 'what is left between the runs');
});

test('K24a, K31: the default is auto, and auto without a change gives the model without one to the last bit', () => {
  const { fit } = analyse([up, { kind: 'run', dir: -1, dwell: 40, from: 30, to: 0 }, { kind: 'run', dir: 1, dwell: 40, from: 1, to: 31 }], undefined, undefined, { codePoly: { offsetV: [2e-3, -6e-4], gainV: [8e-6], c0: 15.5 } });
  const a = fit('none');
  const b = fit('auto');
  assert.equal(fit().settings.runChange, 'auto', 'the default');
  assert.deepEqual(fit().models, b.models);
  assert.equal(b.runTerm, undefined, 'smooth drift alone needs none');
  assert.ok(b.models.length === 2 * a.models.length && b.models.some((m) => m.runChange), 'the models with changes were tried');
  assert.ok(a.models.every((m) => !('runChange' in m)));
  const strip = ({ settings, models, ms, notes, linearity: { ms: _, ...linearity }, ...rest }: DriftResult) => ({ ...rest, linearity });
  assert.deepEqual(strip(b), strip(a));
});

test('K24a: the runs’ scatter is in the bars once: as wide as the pooled path’s, and gone from the run model', () => {
  const { pooled, d } = analyse([up, up, up], [top(0, 90e-6), top(0, -60e-6), top(0, -30e-6)], 'bits');
  assert.ok(d.runTerm);
  const P = pooled.table.terminal!;
  const T = d.linearity.table.terminal!;
  const half = (l: typeof P, i: number) => l.inlK![i] * l.inlU[i];
  for (const i of [15, 16]) assert.ok(Math.abs(half(T, i) / half(P, i) - 1) < 0.1, `code ${i}: ±${half(T, i)} against ±${half(P, i)}`);
  const sd = (t: typeof pooled.table) => Math.max(...t.runToRun.runModel!.columnSdV);
  assert.ok(sd(d.linearity.table) < 0.02 * sd(pooled.table), `the corrected table's run model: ${sd(d.linearity.table)} of ${sd(pooled.table)}`);
});

test('K24a: the runs’ part of a table’s variances is that of Σβ/R on the codes’ bits, joined with the model’s', () => {
  const codes = [0, 1, 2, 3];
  // Offset, bit 0, bit 1; the top bit alone scatters: variance 9 over 3 runs.
  const rows = new Map(codes.map((c) => [c, Float64Array.from([1, c & 1, c >> 1])]));
  const cov = Float64Array.from([0, 0, 0, 0, 0, 0, 0, 0, 3]);
  const none = { rows: new Map<number, Float64Array>(), cov: new Float64Array(1), p: 1, df: 20 };
  const m = modelVariances(codes, { ...none, runs: { rows, cov, p: 3, df: 2 } });
  assert.deepEqual(Array.from(m.level), [0, 0, 3, 3]);
  // DNL: only the step onto bit 1; terminal INL: code 1 has −1/3 and code 2 has 1 − 2/3 of the change.
  assert.deepEqual(Array.from(m.dnl), [0, 3, 0]);
  assert.ok(Math.abs(m.terminal[1] - 3 / 9) < 1e-12 && Math.abs(m.terminal[2] - 3 / 9) < 1e-12);
  assert.equal(m.dnlDf[1], 2);
  assert.equal(m.gain, 3);
  // The larger part's few degrees of freedom hold for the whole bar; a smaller one joins by Welch–Satterthwaite.
  assert.ok(Math.abs(denWith(1, 0.01, 3, 2, true) - 8) < 1e-12);
  assert.ok(Math.abs(denWith(1, 0.01, 0.5, 2, true) - Math.max(0.01 + 0.125, 0.01 * 2.25)) < 1e-12);
});

test('K24a: powers of time that the changes hold are left out, the rest of the model is fitted', () => {
  // Three runs up at one pace: a line in time is an offset and a gain per run; the gain's bend is not.
  const { d } = analyse([up, up, up], [top(0, 90e-6), top(0, -60e-6), top(0, -30e-6)], 'bits', { codePoly: { offsetV: [0], gainV: [0, 40e-6], c0: 15.5 } });
  const t = d.runTerm!;
  assert.equal(d.gainDegree, 2);
  assert.deepEqual([t.heldOffset, t.heldGain], [[], [1]]);
  assert.equal(d.coef[0], 0);
  assert.ok(d.coef[1] !== 0 && d.models.every((m) => !m.singular));
});

test('K24a: what cannot be fitted is left out with a note, and the default model stands', () => {
  const notes: string[] = [];
  assert.deepEqual(runTerms('auto', { code: [0, 1, 2], run: [0, 0, 0] }, {}, notes), [null]);
  assert.equal(notes.length, 0, 'the default says nothing about a single run');
  assert.deepEqual(runTerms('bits', { code: [0, 1, 2], run: [0, 0, 0] }, {}, notes), [null]);
  assert.deepEqual(runTerms('bits', { code: [-1, 1, -1, 1], run: [0, 0, 1, 1] }, {}, notes), [null]);
  assert.deepEqual(runTerms('bits', { code: [0, 9, 0, 9], run: [0, 0, 1, 1] }, { bits: 3 }, notes), [null]);
  const many = Array.from({ length: 400 }, (_, i) => i);
  assert.deepEqual(runTerms('auto', { code: many.map((i) => i % 4), run: many.map((i) => i >> 2) }, {}, notes), [null]);
  assert.equal(notes.length, 4);
  assert.match(notes[0], /two runs or more/);
  assert.match(notes[2], /within the bit model/);
  assert.match(notes[3], /so many runs average/);
  assert.equal(runTerms('auto', { code: [0, 1, 0, 1], run: [0, 0, 1, 1] }, {}, notes).length, 2);
  const one = analyse([up], undefined, 'bits').d;
  assert.ok(!one.runTerm && one.notes.some((n) => /two runs or more/.test(n)));
});

test('K31 (BL834): a drift that bends at the runs’ starts is not taken for a change per run; a bit weight that moves still is', () => {
  // A new slope of the offset and of the gain from each run's start (V and V per code over the whole log).
  const slopes = [[2e-3, 5e-5], [-1.5e-3, -6e-5], [1e-3, 7e-5], [-2.5e-3, -3e-5]];
  const { recs, runs, fit, pooled } = analyse([up, up, up, up]);
  const from = [0, 1, 2, 3].map((r) => Math.min(...recs.filter((x) => x.run === r).map((x) => x.tMs)));
  const span = Math.max(...recs.map((x) => x.tMs)) - from[0];
  const bent = recs.map((x) => ({
    ...x, mean: x.mean + slopes.reduce((v, [o, g], r) => v + (Math.max(0, Math.min(x.tMs, from[r + 1] ?? Infinity) - from[r]) / span) * (o + g * (x.code - 15.5)), 0),
  }));
  const of = (runChange: RunChange) => analyseDrift(bent, runs, { runs: 'all' }, pooled, { runChange }, 1);
  const auto = of('auto');
  assert.equal(auto.runTerm, undefined);
  assert.equal(auto.runLeft?.why, 'bends');
  assert.ok(auto.models.some((m) => m.runChange && m.press > auto.bendsPress!), 'the changes were tried and predict worse');
  const none = of('none');
  assert.deepEqual([auto.offsetDegree, auto.gainDegree, auto.coef], [none.offsetDegree, none.gainDegree, none.coef], 'the model without the changes, to the last bit');
  assert.ok(of('bits').runTerm, 'asked for, they are fitted');
  assert.equal(fit('auto').bendsPress, undefined, 'nothing picked, nothing to compare');
  const moved = analyse([up, up, up, up], [top(0, 90e-6), top(0, -60e-6), top(0, 20e-6), top(0, -50e-6)], 'auto').d;
  assert.ok(moved.runTerm && !moved.runLeft && moved.bendsPress! > Math.min(...moved.models.filter((m) => m.runChange).map((m) => m.press)));
  // Two runs: a bend at the second one's start is an offset and a gain change of it, so there is nothing to compare with.
  const two = analyse([up, { kind: 'run', dir: -1, from: 30, to: 0, dwell: 30 }], [top(0, 90e-6), top(300e-6, -60e-6)], 'auto').d;
  assert.ok(two.runTerm && !two.runLeft && two.bendsPress === undefined);
});
