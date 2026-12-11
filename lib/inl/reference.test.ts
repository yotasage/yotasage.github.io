// Step L12a of docs/inl-dnl/milestones.md: a reference log by clock time, the auxiliary column and the code log
// (lib/inl/reference.ts, lib/inl/codelog.ts).
import assert from 'node:assert/strict';
import test from 'node:test';
import { applyCodeLog } from './codelog';
import { findLevels } from './levels';
import { auxiliaryFit, applyReference, ReferenceError } from './reference';
import { defaultSelection, selectionMask } from './selection';
import { detectSteps } from './steps';
import { synthLog, synthView } from './synth';
import type { LogView, SampleMask } from './types';

function view(log: string, tMs: ArrayLike<number>, values: ArrayLike<number>): LogView {
  const n = values.length;
  return { log, n, values: Float64Array.from(values), tMs: Float64Array.from(tMs), timed: true, flags: new Uint8Array(n), flagNames: [], partStarts: Int32Array.of(0), partIds: [log], intervalMs: 1000 };
}
const all = (n: number): SampleMask => ({ n, starts: Int32Array.of(0), ends: Int32Array.of(n), kept: n, dropped: { nan: 0, range: 0, excluded: 0, flagged: 0 } });
const T0 = Date.UTC(2026, 11, 1, 9);

test('reference: ratio and difference by interpolation and nearest, on a shifted clock', () => {
  const v = view('V', [0, 1000, 2000, 3000].map((t) => T0 + t), [2, 4, 6, 8]);
  // The reference's meter is 500 ms ahead: clock offset −500 ms puts it on V's clock.
  const r = view('R', [0, 1000, 2000, 3000, 4000].map((t) => T0 + 500 + t - 1000), [1, 2, 3, 4, 5]);
  const clock = { offsetMs: -500, ratePpm: 0, refMs: null, auto: false };
  const a = applyReference(v, all(4), r, { log: 'R', mode: 'ratio', match: 'interpolate', clock, maxGapS: 'auto' });
  assert.deepEqual(Array.from(a.view.values), [2 / 2, 4 / 3, 6 / 4, 8 / 5]);
  assert.equal(a.report.matched, 4);
  const d = applyReference(v, all(4), r, { log: 'R', mode: 'difference', match: 'nearest', clock: null, maxGapS: 'auto' });
  // Same clock: V at 0 s sits between R's −500 ms (1) and +500 ms (2), nearest ties to the earlier.
  assert.deepEqual(Array.from(d.view.values), [2 - 1, 4 - 2, 6 - 3, 8 - 4]);
});

test('reference: kept readings outside the reference or in a long gap are an error, left-out ones are not', () => {
  const v = view('V', [0, 1000, 2000, 3000, 5000].map((t) => T0 + t), [1, 1, 1, 1, 1]);
  const r = view('R', [0, 1000, 2000, 3000, 8000, 10000].map((t) => T0 + t), [1, 1, 1, 1, 1, 1]);
  assert.throws(() => applyReference(v, all(5), r, { log: 'R', mode: 'ratio', match: 'interpolate', clock: null, maxGapS: 'auto' }), (e: unknown) => e instanceof ReferenceError && e.uncovered === 1);
  const four: SampleMask = { ...all(5), ends: Int32Array.of(4), kept: 4 };
  assert.equal(applyReference(v, four, r, { log: 'R', mode: 'ratio', match: 'interpolate', clock: null, maxGapS: 'auto' }).report.matched, 4);
  assert.equal(applyReference(v, all(5), r, { log: 'R', mode: 'ratio', match: 'interpolate', clock: null, maxGapS: 6 }).report.matched, 5);
});

test('auxiliary: level against temperature per code and shared', () => {
  // Two codes, three visits each at 20, 25, 30 °C: code 0 moves 10 µV/K, code 1 moves 30 µV/K.
  const temps = view('T', [0, 10, 20, 30, 40, 50].map((s) => T0 + s * 1000), [20, 25, 30, 20, 25, 30]);
  const visits = [0, 1, 2, 3, 4, 5].map((i) => ({ code: i < 3 ? 0 : 1, fromMs: T0 + i * 10000 - 2000, toMs: T0 + i * 10000 + 2000, mean: (i < 3 ? 1 : 2) + (i < 3 ? 1e-5 : 3e-5) * ([20, 25, 30][i % 3] - 20) }));
  const r = auxiliaryFit(visits, temps, { log: 'T', clock: null }, '°C');
  assert.equal(r.codes.length, 2);
  assert.ok(Math.abs(r.codes[0].slope - 1e-5) < 1e-12 && Math.abs(r.codes[1].slope - 3e-5) < 1e-12);
  assert.ok(Math.abs(r.slope - 2e-5) < 1e-12);
  assert.ok(r.slopeU > 0 && r.df === 3);
});

test('code log: codes from a time → code file override the inferred ones, conflicts are reported', () => {
  const s = synthLog({
    name: 'C', seed: 3, startMs: T0, intervalMs: 1000, dac: { codes: 8, zeroV: 0, lsbV: 0.1 },
    steps: [{ kind: 'run', dir: 1, dwell: 20 }], noise: { whiteV: 1e-6, ppm: 0, flickerV: 0 },
  });
  const v = synthView(s.truth);
  const steps = detectSteps(v, selectionMask(v, defaultSelection()));
  const levels = findLevels(steps);
  // The test wrote codes 100…107 (its own numbering), one entry per visit at its first reading.
  const starts = s.truth.visits.map((x) => s.truth.tMeterMs[x.start]);
  const cl = view('codes', starts, s.truth.visits.map((x) => 100 + x.code));
  const { levels: out, report } = applyCodeLog(steps, levels, cl, { log: 'codes', clock: null }, (i) => v.tMs[i]);
  assert.deepEqual(out.levels.filter((l) => l.measured).map((l) => l.code), [100, 101, 102, 103, 104, 105, 106, 107]);
  assert.equal(report.changed, 8);
  assert.equal(report.conflicts.length, 0);
  // A code log that says 3 twice: the level at code 4 has visits voting 3 → majority, a duplicate is reported.
  const bad = view('codes', starts, s.truth.visits.map((x) => (x.code === 4 ? 3 : x.code)));
  const r2 = applyCodeLog(steps, levels, bad, { log: 'codes', clock: null }, (i) => v.tMs[i]).report;
  assert.equal(r2.duplicates.length, 1);
});
