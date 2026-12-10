// Step T1a: Figure allan against arch.ts `allanCurve` on `allanGrid` (the analyser's Averaging chart): the curves
// drawn, white noise along 1/√τ with a batch-means ratio near 1, the slow noise's minimum inside the grid.
import assert from 'node:assert/strict';
import test from 'node:test';
import { allanCurve, allanGrid, resolution } from '../arch';
import type { LinearityTable } from '../linearityTypes';
import { figProblems } from './figCheck';
import { ALLAN_SPEC, allanFig, allanInput, resolutionFig, RESOLUTION_SPEC } from './noiseFig';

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

// Step T1b: Figure resolution against arch.ts `resolution` on a span of 6.25 V and σ = 30 µV at every code.
test('resolution: the effective and noise-free bits are arch.ts resolution\'s', () => {
  const f = resolutionFig();
  const s = RESOLUTION_SPEC;
  const table = { levels: [{ code: 0, value: 0, u: NaN }, { code: 1, value: s.spanV, u: NaN }] } as unknown as LinearityTable;
  const r = resolution(table, [0, 1], [0, s.spanV], [s.sigmaUv * 1e-6, s.sigmaUv * 1e-6]);
  assert.ok(Math.abs(f.values.bits.v - r.bits) <= 1e-12, `${f.values.bits.v} against ${r.bits}`);
  assert.ok(Math.abs(f.values.nfBits.v - r.noiseFreeBits) <= 1e-12, `${f.values.nfBits.v} against ${r.noiseFreeBits}`);
  assert.equal(f.values.bits.v.toFixed(1), '17.7');
  assert.equal(f.values.nfBits.v.toFixed(1), '14.9');
  assert.deepEqual(figProblems(f), []);
});
