// Unit tests of the clock fit's vote (lib/inl/pairVote.ts; K1, BL243): the peaks of the windowed typed-array vote are
// those of the Map it replaced, in one window or many, and the vote is linear in the edges (timed at 65 536 a log).
import assert from 'node:assert/strict';
import test from 'node:test';
import { voteJob, voteRows, type EdgeList, type VotePeak } from './pairVote';

/** The vote as it was before K1 (a Map in first-seen order, the ranking of pairs.ts), for comparison. */
function oldVote(a: EdgeList, b: EdgeList, rows: Int32Array, iv: number, candidates: number): { picked: VotePeak[]; next: number } {
  const map = new Map<number, number>();
  for (const i of rows) {
    const sa = a.s[i] > 0;
    for (let j = 0; j < b.t.length; j++) {
      const key = Math.floor((b.t[j] - a.t[i]) / iv) * 2 + ((b.s[j] > 0) === sa ? 0 : 1);
      map.set(key, (map.get(key) ?? 0) + 1);
    }
  }
  const count = (k: number) => map.get(k) ?? 0;
  const K = candidates * 3;
  const top: VotePeak[] = [];
  for (const key of map.keys()) {
    const rel = ((key % 2) + 2) % 2;
    const bin = (key - rel) / 2;
    const merged = count(key) + Math.max(count((bin - 1) * 2 + rel), count((bin + 1) * 2 + rel));
    if (top.length === K && merged <= top[K - 1].merged) continue;
    let at = top.length;
    while (at > 0 && top[at - 1].merged < merged) at--;
    top.splice(at, 0, { merged, bin, rel });
    if (top.length > K) top.pop();
  }
  const picked: VotePeak[] = [];
  for (const e of top) {
    if (picked.length >= candidates) break;
    if (picked.some((p) => p.rel === e.rel && Math.abs(p.bin - e.bin) <= 1)) continue;
    picked.push(e);
  }
  return { picked, next: top.find((e) => picked.length && Math.abs(e.bin - picked[0].bin) > 1)?.merged ?? 0 };
}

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

function run(a: EdgeList, b: EdgeList, rows: Int32Array, window?: number) {
  const at = { rows: 0, work: 0 };
  const job = voteJob(a, b, rows, 200, 8, at, window);
  let yields = 0;
  for (let r = job.next(); ; r = job.next()) {
    if (r.done) return { v: r.value, at, yields };
    yields++;
  }
}

test('K1, BL243: the vote finds the peaks the Map did, in one window or in many', () => {
  const a = saw(3000, 16, 0, 1, 1);
  const b = saw(2900, 16, 37_300, -1, 2);
  const rows = voteRows(a.t.length, 512);
  const old = oldVote(a, b, rows, 200, 8);
  const one = run(a, b, rows);
  assert.deepEqual(one.v.picked, old.picked);
  assert.equal(one.v.next, old.next);
  assert.equal(one.at.rows, rows.length);
  assert.equal(one.at.work - 2 * one.v.keys, rows.length * b.t.length, 'every pair of edges compared once');
  for (const w of [64, 1000, 4096]) {
    const many = run(a, b, rows, w);
    assert.deepEqual(many.v.picked, old.picked, `windows of ${w} keys`);
    assert.equal(many.v.next, old.next);
    assert.equal(many.v.keys, one.v.keys);
  }
  // The merged count at a peak, counted again from the edges.
  for (const p of old.picked) assert.equal(one.v.votesAt(p.bin, p.rel), p.merged);
  assert.ok(Math.abs(old.picked[0].bin * 200 + 100 - 37_300) < 400, `peak at ${old.picked[0].bin * 200} ms`);
});

test('K1, BL243: the vote is linear in the edges: 65 536 a log (a 16-bit DAC in one run) against 16 384', () => {
  const time = (edges: number) => {
    const a = saw(edges, 64, 0, 1, 3);
    const b = saw(edges, 64, 19_038, -1, 4);
    const rows = voteRows(edges, 512);
    let best = Infinity;
    let peak = 0;
    for (let k = 0; k < 3; k++) {
      const t0 = performance.now();
      const r = run(a, b, rows);
      best = Math.min(best, performance.now() - t0);
      peak = r.v.picked[0].bin;
    }
    return { ms: best, peak };
  };
  time(4096);
  const small = time(16_384);
  const big = time(65_536);
  console.log(`# vote: 16 384 edges ${small.ms.toFixed(0)} ms, 65 536 edges ${big.ms.toFixed(0)} ms (512 × 65 536 = 33.6 M comparisons)`);
  // A step a second: every offset whole steps from the truth gets a vote from each row; the peak is one of them (the
  // fit's refinement tells them apart, not the vote).
  const off = (((big.peak * 200 + 100 - 19_038) % 1000) + 1000) % 1000;
  assert.ok(Math.min(off, 1000 - off) <= 300, `peak at ${big.peak * 200} ms`);
  // Four times the edges: four times the work (a quadratic vote would take sixteen); loose for a busy machine.
  assert.ok(big.ms / small.ms < 8, `65 536 edges took ${(big.ms / small.ms).toFixed(1)} times as long as 16 384`);
  assert.ok(big.ms < 3000, `65 536 edges took ${big.ms.toFixed(0)} ms`);
});
