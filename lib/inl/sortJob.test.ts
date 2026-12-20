// Unit tests of the sliced stable sort (lib/inl/sortJob.ts; K25b, BL248): the order is exactly that of Array.prototype.sort
// with the same comparator, ties (many equal keys, −0 and 0) in their first order, at every length around the chunk.
import assert from 'node:assert/strict';
import test from 'node:test';
import { sortByKeyJob } from './sortJob';
import { CHUNK, drain } from './work';

function keys(n: number, seed: number, distinct: number): Float64Array {
  let s = seed >>> 0;
  const k = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    k[i] = (s % distinct) - distinct / 2;
    if (k[i] === 0 && i % 2) k[i] = -0;
  }
  return k;
}

test('sortByKeyJob: the same order as a stable sort, ties kept in their first order', () => {
  for (const n of [0, 1, 2, CHUNK - 1, CHUNK, CHUNK + 1, 3 * CHUNK + 17, 9 * CHUNK + 5]) {
    for (const distinct of [3, 1000, 1 << 30]) {
      const key = keys(n, n + distinct, distinct);
      // Indices in a shuffled first order, as the levels stage's long visits are a subset in time order.
      const idx = Array.from({ length: n }, (_, i) => (i * 7919) % Math.max(1, n));
      const want = idx.slice().sort((a, b) => key[a] - key[b]);
      const got = drain(sortByKeyJob(idx.slice(), key));
      assert.deepEqual(got, want, `n ${n}, ${distinct} distinct keys`);
    }
  }
});

test('sortByKeyJob: yields between pieces, its share rising to at most 1', () => {
  const n = 5 * CHUNK + 3;
  const key = keys(n, 7, 1 << 20);
  const job = sortByKeyJob(Array.from({ length: n }, (_, i) => i), key);
  let yields = 0;
  let last = 0;
  for (;;) {
    const r = job.next();
    if (r.done) break;
    yields++;
    const share = r.value as number;
    assert.ok(share >= last - 1e-12 && share <= 1 + 1e-12, `share ${share} after ${last}`);
    last = share;
  }
  assert.ok(yields >= 10, `${yields} yields`);
});
