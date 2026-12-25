// The time limits of the plotter's pyramid builder (F52), run by `npm run test:timing` on a quiet PC and never by
// `npm test` or CI (T2, docs/testing/guide.md): on 20M samples the constructor is an allocation (under 2 ms), and each
// step of the worker's build (2^19 samples or 2 ms, `advanceUntil`) stays under 3 ms, also the first one while the
// code is cold. What a step builds, counted in samples, is in ticks.test.ts.
import assert from 'node:assert/strict';
import test from 'node:test';
import { PyramidBuilder } from './data/pyramid';
import { timedMessage, timedRetry } from './worker/timingTest';

test('F52: on 20M samples a new pyramid builder takes under 2 ms and no build step 3 ms', async (t) => {
  for (const T of [Float64Array, Float32Array]) {
    const big = new T(20_000_000);
    for (let i = 0; i < big.length; i += 4096) big[i] = i;
    // Up to three builds (U4b, F55: a step that another file's work or a GC pause delays once is not the builder's; a
    // slow builder is slow every time).
    const r = await timedRetry(
      () => {
        let worst = 0;
        const t0 = performance.now();
        const bb = new PyramidBuilder(big);
        const ctor = performance.now() - t0;
        while (!bb.complete) {
          const s = performance.now();
          bb.advanceUntil(bb.pyramid.built + (1 << 19), s + 2);
          worst = Math.max(worst, performance.now() - s);
        }
        return { ctor, worst };
      },
      ({ ctor, worst }) => [ctor >= 2 && `constructor ${ctor.toFixed(2)} ms`, worst >= 3 && `worst step ${worst.toFixed(2)} ms`]
    );
    assert.deepEqual(r.problems, [], timedMessage(T.name, r));
    t.diagnostic(`F52: 20M samples (${T.name}), new PyramidBuilder ${r.value.ctor.toFixed(2)} ms, worst step ${r.value.worst.toFixed(2)} ms${r.runs > 1 ? ` (${r.report})` : ''}`);
  }
});
