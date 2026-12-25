// L3a: the time finding the levels of a 16-bit DAC takes, run by `npm run test:timing` on a quiet PC and never by
// `npm test` or CI (T2, docs/testing/guide.md). Moved here when main was merged on 2026-12-25.
import assert from 'node:assert/strict';
import test from 'node:test';
import { findLevels } from './levels';
import { defaultSelection, selectionMask } from './selection';
import { detectSteps } from './steps';
import { synthLog, synthView } from './synth';

test('the levels of one run of a 16-bit DAC are found in under 2 s', (t) => {
  const { truth } = synthLog({
    name: 'S', seed: 11, startMs: Date.UTC(2026, 11, 1), intervalMs: 10, noise: { whiteV: 1e-6, ppm: 0, flickerV: 0 }, settleTauS: 0.0005,
    dac: { codes: 65_536, zeroV: 0, lsbV: 1e-4, randomLsb: 0.05, seed: 12 }, steps: [{ kind: 'run', dir: 1, dwell: 8 }],
  });
  const view = synthView(truth);
  const lv = findLevels(detectSteps(view, selectionMask(view, defaultSelection())), {});
  assert.equal(lv.levels.length, 65_536);
  t.diagnostic(`levels of 65 536 codes: ${lv.ms.toFixed(0)} ms`);
  assert.ok(lv.ms < 2000, `${lv.ms} ms`);
});
