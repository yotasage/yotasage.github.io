// X2a: the time limit of the dataset fingerprint (./fingerprint.ts), run by `npm run test:timing` on a quiet PC and
// never by `npm test` or CI (T2, docs/testing/guide.md): at most 5 ms on 10 M samples (the best of five). That it
// reads a fixed number of samples, whatever the rows, is counted in fingerprint.test.ts.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { fingerprint } from './fingerprint';

describe('dataset fingerprint (X2a): time', () => {
  it('costs at most 5 ms on 10 M samples', () => {
    const n = 10_000_000;
    const c = new Float64Array(n);
    for (let i = 0; i < n; i += 997) c[i] = i;
    fingerprint([c], n);
    let best = Infinity;
    for (let r = 0; r < 5; r++) {
      const t0 = performance.now();
      fingerprint([c], n);
      best = Math.min(best, performance.now() - t0);
    }
    assert.ok(best <= 5, `${best.toFixed(3)} ms`);
    console.log(`fingerprint of 10 M samples: ${best.toFixed(3)} ms (best of 5)`);
  });
});
