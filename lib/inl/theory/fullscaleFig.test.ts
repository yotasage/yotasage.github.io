// Step T1b: Figures bit0 and lsbDef. bit0 against fullscale.ts `guessFullScale` (Q₀ the median of the bit-0 steps, the
// raw and snapped full scale) recomputed from the levels; lsbDef's two LSBs from their definitions.
import assert from 'node:assert/strict';
import test from 'node:test';
import { guessFullScale } from '../fullscale';
import { dacLevels } from '../synth';
import { figProblems } from './figCheck';
import { bit0Data, bit0Fig, BIT0_SPEC, lsbDefFig } from './fullscaleFig';

test('bit0: Q₀ is the median of the even → odd steps, 2⁶·Q₀ snapped to 6.25 V, as guessFullScale gives them', () => {
  const f = bit0Fig();
  const d = bit0Data();
  const v = dacLevels(BIT0_SPEC);
  assert.deepEqual(Array.from(d.levels), Array.from(v));
  const g = guessFullScale(Array.from(v, (value, code) => ({ code, value })))!;
  assert.equal(g.reason.key, 'levels');
  if (g.reason.key !== 'levels') return;
  const even = d.steps.filter((_, i) => d.bit0[i]).sort((a, b) => a - b);
  assert.equal(even.length, 32);
  assert.equal(g.reason.bit0Steps, 32);
  const med = (even[15] + even[16]) / 2;
  assert.ok(Math.abs(med - 1000 * g.reason.lsbV) <= 1e-9, 'Q₀ is the median of the bit-0 steps');
  assert.ok(Math.abs(f.values.q0.v - 1000 * g.reason.lsbV) <= 1e-12);
  assert.ok(Math.abs(f.values.raw.v - 64 * g.reason.lsbV) <= 1e-12);
  assert.equal(g.reason.fsFrom, 'snapped');
  assert.equal(f.values.fs.v, 6.25);
  assert.equal(g.fullScaleV, 6.25);
  assert.equal(f.values.q0.v.toFixed(1), '97.8');
  assert.equal(f.values.raw.v.toFixed(2), '6.26');
  assert.ok(f.values.pct.v < 0.5);
  assert.deepEqual(figProblems(f), []);
});

test('lsbDef: Q = FSR/2^N with the last level 1 LSB below FSR, and Q = FSR/(2^N − 1) with levels at both ends', () => {
  const f = lsbDefFig();
  assert.equal(f.values.qA.v, 1 / 4);
  assert.equal(f.values.qB.v, 1 / 3);
  const [a, b] = f.panels;
  // The Y ticks are the levels and FSR: A ends 1 LSB below FSR, B's last level is FSR.
  assert.deepEqual(a.plots[0].y.ticks.map((t) => t.v), [0, 0.25, 0.5, 0.75, 1]);
  assert.deepEqual(b.plots[0].y.ticks.map((t) => t.v), [0, 1 / 3, 2 / 3, 1]);
  assert.deepEqual(figProblems(f), []);
});
