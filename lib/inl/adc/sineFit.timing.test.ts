// K21 (BL402): the time the sine fit of a long record takes, run by `npm run test:timing` on a quiet PC and never by
// `npm test` or CI (T2, docs/testing/guide.md). Moved here when main was merged on 2026-12-25.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fitCodeSine, FIT_MAX } from './sineFit';
import { adcLevels, quantise } from './synth';
import { normal, rng } from '../synthBase';

test('the sine fit of a long record takes under 5 s', (t) => {
  const levels = adcLevels({ bits: 10, seed: 3, dnlSigma: 0.05 });
  const z = normal(rng(5));
  const x = Float64Array.from({ length: FIT_MAX + 50_000 }, (_, i) => quantise(levels, 511.5 + 516 * Math.sin(2 * Math.PI * 0.01234567 * i) + 0.3 * z()));
  const t0 = performance.now();
  const g = fitCodeSine(x, null, 0, 1024);
  const ms = performance.now() - t0;
  assert.equal(g.kind, 'fit');
  t.diagnostic(`sine fit of ${FIT_MAX} readings: ${ms.toFixed(0)} ms`);
  assert.ok(ms < 5000, `${ms} ms`);
});
