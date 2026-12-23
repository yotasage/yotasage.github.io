/** K24b (BL295): a code log's codes on single visits, the runs and the missing codes. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyCodeLog } from './codelog';
import { findLevels } from './levels';
import { defaultSelection, selectionMask } from './selection';
import { detectSteps } from './steps';
import { synthLog, synthView } from './synth';
import type { LogView } from './types';

const T0 = Date.UTC(2026, 11, 1, 8);

function bench(codes = 8) {
  const s = synthLog({
    name: 'C', seed: 3, startMs: T0, intervalMs: 1000, dac: { codes, zeroV: 0, lsbV: 0.1 },
    steps: [1, -1, 1].map((dir) => ({ kind: 'run' as const, dir: dir as 1 | -1, dwell: 20 })), noise: { whiteV: 1e-6, ppm: 0, flickerV: 0 },
  });
  const v = synthView(s.truth);
  const steps = detectSteps(v, selectionMask(v, defaultSelection()));
  const levels = findLevels(steps);
  /** The log of what `say` gives for each visit of the truth, one entry at its first reading. */
  const run = (say: (code: number, k: number) => number) => {
    const at = s.truth.visits.map((x) => s.truth.tMeterMs[x.start]);
    const view: LogView = {
      log: 'codes', n: at.length, values: Float64Array.from(s.truth.visits.map((x, k) => say(x.code, k))), tMs: Float64Array.from(at), timed: true,
      flags: new Uint8Array(at.length), flagNames: [], partStarts: Int32Array.of(0), partIds: ['codes'], intervalMs: 20_000,
    };
    return applyCodeLog(steps, levels, view, { log: 'codes', clock: null }, (i) => v.tMs[i]);
  };
  return { steps, levels, run, truth: s.truth };
}

test('a log that only renumbers the codes changes nothing but the codes, the runs’ among them', () => {
  const b = bench();
  const { levels: out, report } = b.run((c) => 100 + 2 * c);
  assert.equal(report.moved, undefined);
  assert.deepEqual(out.levels.map((l) => l.code), [100, 102, 104, 106, 108, 110, 112, 114]);
  assert.deepEqual(out.levels.map((l) => ({ ...l, code: 0 })), b.levels.levels.map((l) => ({ ...l, code: 0 })));
  assert.deepEqual(out.runs.map((r) => [r.firstCode, r.lastCode]), b.levels.runs.map((r) => [100 + 2 * r.firstCode, 100 + 2 * r.lastCode]));
  assert.deepEqual(out.runs.map((r) => r.levels), b.levels.runs.map((r) => r.levels));
  assert.deepEqual([out.missing, out.nonMonotonic, out.levelStepV], [[], [], b.levels.levelStepV]);
  const down = b.run((c) => 50 - c).levels;
  assert.deepEqual(down.levels.map((l) => l.code), [50, 49, 48, 47, 46, 45, 44, 43], 'from the lowest voltage up');
  assert.deepEqual(down.runs.map((r) => [r.firstCode, r.lastCode]), b.levels.runs.map((r) => [50 - r.firstCode, 50 - r.lastCode]));
});

test('one visit the log gives another code moves to that code, both levels made again from their visits', () => {
  const b = bench();
  // The second run's visit of code 5 was code 6 to the log.
  const at = b.truth.visits.findIndex((x, k) => x.code === 5 && k > 8);
  const { levels: out, report } = b.run((c, k) => (k === at ? 6 : c));
  assert.equal(report.moved, 1);
  assert.equal(report.conflicts.length, 1);
  const vi = b.levels.levels[5].visits[1];
  assert.deepEqual(out.levels[5].visits, b.levels.levels[5].visits.filter((x) => x !== vi));
  assert.deepEqual(out.levels[6].visits, [...b.levels.levels[6].visits, vi].sort((x, y) => x - y));
  assert.equal(out.visits[vi].level, 6);
  for (const k of [5, 6]) {
    const vs = out.levels[k].visits.map((i) => b.steps.visits[i]);
    const n = vs.reduce((a, v) => a + v.n, 0);
    assert.ok(Math.abs(out.levels[k].value - vs.reduce((a, v) => a + v.n * v.mean, 0) / n) < 1e-15);
    assert.ok(Math.abs(out.levels[k].se - Math.sqrt(vs.reduce((a, v) => a + (v.n * v.se) ** 2, 0)) / n) < 1e-18);
  }
  assert.deepEqual(out.levels[4], b.levels.levels[4], 'the others keep every number');
});

test('a level the log has two codes for is split, and codes it skips are missing', () => {
  const b = bench();
  // Every code from 4 on is one higher to the log, but one visit at code 3's level was code 4: a level of its own.
  const at = b.truth.visits.findIndex((x, k) => x.code === 3 && k > 8);
  const { levels: out } = b.run((c, k) => (k === at ? 4 : c > 3 ? c + 1 : c));
  assert.deepEqual(out.levels.map((l) => l.code), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(out.levels[4].visits.length, 1);
  assert.ok(Math.abs(out.levels[4].value - out.levels[3].value) < 1e-5);
  assert.deepEqual(out.runs.map((r) => [r.firstCode, r.lastCode]), [[0, 8], [8, 0], [0, 8]]);
  assert.deepEqual(out.missing, []);
  const skip = b.run((c) => (c > 3 ? c + 2 : c)).levels;
  assert.deepEqual(skip.levels.map((l) => l.code), [0, 1, 2, 3, 6, 7, 8, 9]);
  assert.deepEqual(skip.missing.map((m) => [m.kind, m.codes, m.below, m.above]), [['not-measured', [4, 5], 3, 6]]);
  assert.equal(skip.runs[0].lastCode, 9);
});

test('a log that covers nothing leaves the inferred codes', () => {
  const b = bench();
  const late: LogView = { log: 'codes', n: 2, values: Float64Array.of(1, 2), tMs: Float64Array.of(T0 + 1e9, T0 + 2e9), timed: true, flags: new Uint8Array(2), flagNames: [], partStarts: Int32Array.of(0), partIds: ['c'], intervalMs: 1e9 };
  const r = applyCodeLog(b.steps, b.levels, late, { log: 'codes', clock: null }, () => T0);
  assert.equal(r.levels, b.levels);
  assert.equal(r.report.assigned, 0);
});
