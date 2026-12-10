// Step T1a: Figure allan against arch.ts `allanCurve` on `allanGrid` (the analyser's Averaging chart): the curves
// drawn, white noise along 1/√τ with a batch-means ratio near 1, the slow noise's minimum inside the grid.
import assert from 'node:assert/strict';
import test from 'node:test';
import { allanCurve, allanGrid } from '../arch';
import { figProblems } from './figCheck';
import { ALLAN_SPEC, allanFig, allanInput } from './noiseFig';

test('allan: every point is allanCurve\'s; white noise follows 1/√τ, slow noise has an inner minimum', () => {
  const f = allanFig();
  const inp = allanInput();
  assert.equal(inp.white.length, ALLAN_SPEC.n);
  assert.deepEqual(f.series.m, Array.from(allanGrid(ALLAN_SPEC.n)));
  const w = allanCurve(Array.from(inp.white), allanGrid(ALLAN_SPEC.n));
  const s = allanCurve(Array.from(inp.slow), allanGrid(ALLAN_SPEC.n));
  assert.deepEqual(f.series.white, Array.from(w.adev));
  assert.deepEqual(f.series.slow, Array.from(s.adev));
  assert.deepEqual(f.series.whiteRatio, Array.from(w.bmRatio));
  assert.deepEqual(f.series.slowRatio, Array.from(s.bmRatio));
  assert.equal(f.values.whiteSigma.v, w.sigma);
  const ms = f.series.m;
  // White: within 25 % of σ/√m up to m = N/64, ratio within 0.5 of 1 there.
  for (let q = 0; q < ms.length; q++) {
    if (ms[q] > ALLAN_SPEC.n / 64) break;
    const want = w.sigma / Math.sqrt(ms[q]);
    assert.ok(Math.abs(w.adev[q] / want - 1) < 0.25, `white σ(τ) at m ${ms[q]}`);
    assert.ok(Math.abs(w.bmRatio[q] - 1) < 0.5, `white ratio at m ${ms[q]}`);
  }
  let qMin = 0;
  for (let q = 1; q < ms.length; q++) if (s.adev[q] < s.adev[qMin]) qMin = q;
  assert.equal(f.values.minM.v, ms[qMin]);
  assert.equal(f.values.minAdev.v, s.adev[qMin]);
  assert.ok(qMin > 2 && qMin < ms.length - 2, 'the slow noise\'s minimum is inside the grid');
  assert.ok(s.bmRatio[ms.length - 1] > 3, 'slow noise: batch means scatter far more than white noise gives');
  assert.deepEqual(figProblems(f), []);
});
