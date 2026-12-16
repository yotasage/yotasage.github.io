// Step L6b of docs/inl-dnl/milestones.md: the overview's min/max per column, readings, gaps, parts and flags.
import assert from 'node:assert/strict';
import test from 'node:test';
import { lowerBound, ownTime, refTime } from './overview';
import { overviewLane } from './overviewLane';
import { rng } from './synth';
import type { LogClock, LogView } from './types';

/** A view of `n` readings every 100 ms from t0, with a 60 s gap after reading `gapAt`, flags at every 37th reading. */
function view(n: number, gapAt: number, seed = 1): LogView {
  const r = rng(seed);
  const t0 = Date.UTC(2026, 11, 1, 9);
  const values = Float64Array.from({ length: n }, (_, i) => Math.floor(i / 50) * 0.1 + (r() - 0.5) * 0.01);
  values[17] = NaN;
  const tMs = Float64Array.from({ length: n }, (_, i) => t0 + i * 100 + (i > gapAt ? 60000 : 0));
  const flags = Uint8Array.from({ length: n }, (_, i) => (i % 37 === 5 ? 1 : 0));
  return { log: 'log:T', n, values, tMs, timed: true, flags, flagNames: ['Overrange'], partStarts: Int32Array.of(0, 600), partIds: ['a', 'b'], intervalMs: 100 };
}

/** The same columns by brute force. */
function brute(v: LogView, clock: LogClock | null, from: number, to: number, w: number) {
  const min = new Array<number>(w).fill(Infinity);
  const max = new Array<number>(w).fill(-Infinity);
  const flagged = new Array<number>(w).fill(0);
  const first = v.tMs[0];
  for (let i = 0; i < v.n; i++) {
    if (!(v.tMs[i] >= ownTime(from, clock, first) && v.tMs[i] < ownTime(to, clock, first))) continue;
    // The column by the same boundaries as the lane (own time of each boundary, compared on the own clock).
    let c = 0;
    while (c < w - 1 && v.tMs[i] >= ownTime(from + ((c + 1) * (to - from)) / w, clock, first)) c++;
    const x = v.values[i];
    if (x === x) {
      min[c] = Math.min(min[c], x);
      max[c] = Math.max(max[c], x);
    }
    if (v.flags[i]) flagged[c]++;
  }
  return { min, max, flagged };
}

test('the envelope equals the min and max of every column, NaN where no reading falls', () => {
  const v = view(5000, 2500);
  const from = v.tMs[0] + 1234;
  const to = v.tMs[v.n - 1] - 777;
  for (const w of [1, 7, 100, 1000]) {
    const lane = overviewLane(v, null, from, to, w);
    assert.equal(lane.kind, w * 2 >= lane.readings ? 'points' : 'envelope');
    if (lane.kind !== 'envelope') continue;
    const b = brute(v, null, from, to, w);
    for (let c = 0; c < w; c++) {
      if (b.min[c] === Infinity) {
        assert.ok(Number.isNaN(lane.min[c]) && Number.isNaN(lane.max[c]), `w ${w} column ${c} empty`);
        continue;
      }
      assert.equal(lane.min[c], Math.fround(b.min[c]), `w ${w} column ${c} min`);
      assert.equal(lane.max[c], Math.fround(b.max[c]), `w ${w} column ${c} max`);
      assert.equal(lane.flagged[c], b.flagged[c], `w ${w} column ${c} flagged`);
    }
  }
});

test('a span of few readings comes as the readings, with one more at each side', () => {
  const v = view(5000, 2500);
  const lane = overviewLane(v, null, v.tMs[100], v.tMs[150], 400);
  assert.equal(lane.kind, 'points');
  assert.equal(lane.readings, 50);
  assert.equal(lane.t.length, 52);
  assert.equal(lane.t[0], v.tMs[99]);
  assert.equal(lane.v[51], v.values[150]);
  assert.equal(lane.flagged[1 + 116 - 100], 1, 'reading 116 is flagged (116 % 37 = 5)');
});

test('the gap, the part start and the whole log on the reference clock', () => {
  const v = view(5000, 2500);
  const clock: LogClock = { offsetMs: -28973000, ratePpm: 12, refMs: null, auto: true };
  const a = refTime(v.tMs[0], clock, v.tMs[0]);
  const z = refTime(v.tMs[v.n - 1], clock, v.tMs[0]);
  const lane = overviewLane(v, clock, a - 1, z + 1, 300);
  assert.equal(lane.startMs, a);
  assert.equal(lane.endMs, z);
  assert.equal(lane.readings, v.n);
  assert.equal(lane.gaps.length, 2);
  assert.ok(Math.abs(lane.gaps[1] - lane.gaps[0] - 60100 * (1 + 12e-6)) < 1e-3, 'the gap in reference ms');
  assert.ok(Math.abs(lane.parts[0] - refTime(v.tMs[600], clock, v.tMs[0])) < 1e-6);
  const b = brute(v, clock, a - 1, z + 1, 300);
  for (let c = 0; c < 300; c++) if (b.min[c] !== Infinity) assert.equal(lane.max[c], Math.fround(b.max[c]), `column ${c}`);
  assert.equal(lane.lo, Math.min(...Array.from(v.values).filter((x) => x === x)));
  for (const t of [a, (a + z) / 2, z]) assert.ok(Math.abs(refTime(ownTime(t, clock, v.tMs[0]), clock, v.tMs[0]) - t) < 1e-3, 'ownTime inverts refTime');
});

test('lowerBound', () => {
  const t = Float64Array.of(1, 2, 2, 5);
  assert.deepEqual([0, 1, 2, 3, 5, 6].map((x) => lowerBound(t, 4, x)), [0, 0, 1, 3, 3, 4]);
});
