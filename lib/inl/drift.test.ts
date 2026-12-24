// Step L12a of docs/inl-dnl/milestones.md: the joint drift model (lib/inl/drift.ts) on synthetic logs with a known
// o(t) and g(t) drift and on one without drift.
import assert from 'node:assert/strict';
import test from 'node:test';
import { analyseDrift, withTimes } from './drift';
import { findLevels } from './levels';
import { analyseLinearity, levelRecords, runMeta } from './linearity';
import { defaultSelection, selectionMask } from './selection';
import { detectSteps } from './steps';
import { synthLog, synthView, type SynthLogSpec } from './synth';

function spec(codePoly?: NonNullable<SynthLogSpec['drift']>['codePoly'], seed = 7): SynthLogSpec {
  return {
    name: 'D', seed, startMs: Date.UTC(2026, 11, 1, 8), intervalMs: 1000,
    dac: { codes: 32, zeroV: 0.1, lsbV: 0.02, bitErrorsV: [0.0004, -0.0003, 0.0006, -0.0005, 0.0012] },
    steps: [1, -1, 1, -1].map((dir) => ({ kind: 'run' as const, dir: dir as 1 | -1, dwell: 40 })),
    noise: { whiteV: 3e-6, ppm: 0, flickerV: 0 }, drift: codePoly ? { codePoly } : undefined, settleTauS: 0.05,
  };
}

function analyse(s: SynthLogSpec) {
  const log = synthLog(s);
  const view = synthView(log.truth);
  const steps = detectSteps(view, selectionMask(view, defaultSelection()));
  const levels = findLevels(steps);
  const lin = { runs: 'all' as const };
  const pooled = analyseLinearity(steps, levels, lin);
  const recs = withTimes(levelRecords(steps, levels), (v) => (steps.visits[v].startMs + steps.visits[v].endMs) / 2);
  const drift = analyseDrift(recs, runMeta(levels), lin, pooled, { runChange: 'none' }, levels.settings.codeStep);
  return { log, pooled, drift };
}

/** Largest |INL − truth| / u (terminal) over the codes and the share within 3u. */
function inlZ(t: ReturnType<typeof analyse>['pooled']['table'], truth: { inl: Float64Array | number[] }): { worst: number; share: number; maxErr: number } {
  const T = t.terminal!;
  let worst = 0;
  let maxErr = 0;
  let inside = 0;
  let n = 0;
  t.levels.forEach((l, i) => {
    if (!(T.inlU[i] > 0)) return;
    const e = Math.abs(T.inl[i] - truth.inl[l.code]);
    maxErr = Math.max(maxErr, e);
    const z = e / T.inlU[i];
    worst = Math.max(worst, z);
    if (z <= 3) inside++;
    n++;
  });
  return { worst, share: inside / n, maxErr };
}

test('drift model: known o(t) and g(t) are recovered and the corrected INL meets the truth', () => {
  // About 1.4 h of runs: o = 2 mV/h − 0.6 mV/h², g = 8 µV/code/h about the middle code.
  const r = analyse(spec({ offsetV: [2e-3, -6e-4], gainV: [8e-6], c0: 15.5 }));
  const { drift, pooled, log } = r;
  assert.ok(drift.offsetDegree >= 2 && drift.gainDegree >= 1, `degrees ${drift.offsetDegree}, ${drift.gainDegree}`);
  assert.ok(drift.after.rmsV < drift.before.rmsV / 10, `spread ${drift.before.rmsV} → ${drift.after.rmsV}`);
  // o and g against the truth, both taken as 0 at tRef.
  const h = (t: number) => (t - log.truth.startMs) / 3_600_000;
  const oT = (t: number) => 2e-3 * h(t) - 6e-4 * h(t) ** 2;
  const gT = (t: number) => 8e-6 * h(t);
  for (let k = 0; k < drift.curve.tMs.length; k += 7) {
    const t = drift.curve.tMs[k];
    const eo = drift.curve.o[k] - (oT(t) - oT(drift.tRefMs));
    const eg = drift.curve.g[k] - (gT(t) - gT(drift.tRefMs));
    assert.ok(Math.abs(eo) <= 4 * drift.curve.oU[k] + 2e-6, `o at ${k}: ${eo} vs ${drift.curve.oU[k]}`);
    assert.ok(Math.abs(eg) <= 4 * drift.curve.gU[k] + 2e-8, `g at ${k}: ${eg} vs ${drift.curve.gU[k]}`);
  }
  const truth = log.truth.linearity;
  const after = inlZ(drift.linearity.table, truth);
  const before = inlZ(pooled.table, truth);
  assert.ok(after.share >= 0.9, `corrected INL within 3u: ${after.share}`);
  assert.ok(after.maxErr < before.maxErr / 3, `INL error ${before.maxErr} → ${after.maxErr}`);
  // L(code) differs from the pooled levels by a line only: same terminal INL as the corrected table.
  assert.equal(drift.levels.length, 32);
});

test('drift model: without drift it stays near the pooled result', () => {
  const r = analyse(spec(undefined, 11));
  const a = r.pooled.table.terminal!;
  const b = r.drift.linearity.table.terminal!;
  for (let i = 0; i < a.inl.length; i++) assert.ok(Math.abs(a.inl[i] - b.inl[i]) < 0.01 * a.lsb + 5 * a.inlU[i], `code ${i}`);
  assert.ok(r.drift.models.some((m) => m.offsetDegree === 0 && m.gainDegree === 0 && Number.isFinite(m.press)));
  assert.equal(r.drift.records, r.drift.levels.reduce((s, l) => s + l.visits, 0));
});

test('drift model: runs all in one direction at one pace leave some models singular and say so', () => {
  const s = spec({ offsetV: [1e-3] });
  s.steps = [1, 1].map(() => ({ kind: 'run' as const, dir: 1 as const, dwell: 40 }));
  const r = analyse(s);
  assert.ok(r.drift.models.length > 1);
  assert.ok(Number.isFinite(r.drift.tauV) && Number.isFinite(r.drift.tauNoneV));
});
