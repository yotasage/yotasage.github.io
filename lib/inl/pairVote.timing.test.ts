// K1 (BL243): the time of the clock fit's vote, run by `npm run test:timing` on a quiet PC and never by
// `npm test` or CI (T2, docs/testing/guide.md). Moved here when main was merged on 2026-12-25.
import assert from 'node:assert/strict';
import test from 'node:test';
import { voteJob, voteRows, type EdgeList } from './pairVote';

/** A sawtooth's edges with jittered times and sizes (a step a second, `codes` a run), `shiftMs` later. */
function saw(edges: number, codes: number, shiftMs: number, sign: number, seed: number): EdgeList {
  let x = seed;
  const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
  const t = new Float64Array(edges);
  const s = new Float64Array(edges);
  for (let k = 0; k < edges; k++) {
    t[k] = k * 1000 + shiftMs + (rnd() - 0.5) * 400;
    s[k] = sign * (k % codes === codes - 1 ? -(codes - 1) : 0.8 + 0.4 * rnd());
  }
  return { t, s };
}

test('the vote of 65 536 edges a log takes under 3 s and at most 8 times that of 16 384', (t) => {
  const time = (edges: number) => {
    const a = saw(edges, 64, 0, 1, 3);
    const b = saw(edges, 64, 19_038, -1, 4);
    const rows = voteRows(edges, 512);
    let best = Infinity;
    for (let k = 0; k < 3; k++) {
      const t0 = performance.now();
      const job = voteJob(a, b, rows, 200, 8, { rows: 0, work: 0 });
      while (!job.next().done);
      best = Math.min(best, performance.now() - t0);
    }
    return best;
  };
  time(4096);
  const small = time(16_384);
  const big = time(65_536);
  t.diagnostic(`16 384 edges ${small.toFixed(0)} ms, 65 536 edges ${big.toFixed(0)} ms`);
  assert.ok(big / small < 8, `${(big / small).toFixed(1)} times as long`);
  assert.ok(big < 3000, `${big.toFixed(0)} ms`);
});
