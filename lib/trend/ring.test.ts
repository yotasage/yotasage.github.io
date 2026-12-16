// Step C7a: the trend's ring of readings (lib/trend/ring.ts), the buffer under Instrument control's trend lines.

import test from 'node:test';
import assert from 'node:assert/strict';

import { TREND_SPAN_MS, TrendRing } from './ring';

test('C7a a ring keeps readings newest first and skips a repeated or older one', () => {
  const r = new TrendRing(8);
  assert.equal(r.push(0, 1), false, 'no reading yet (t 0) is not kept');
  assert.equal(r.push(1000, 1), true);
  assert.equal(r.push(1000, 2), false, 'the same reading again');
  assert.equal(r.push(900, 2), false, 'an older one');
  assert.equal(r.push(1100, 3), true);
  assert.equal(r.size, 2);
  assert.equal(r.lastT, 1100);
  assert.deepEqual([r.t(0), r.v(0), r.t(1), r.v(1)], [1100, 3, 1000, 1]);
});

test('C7a a full ring drops its oldest reading', () => {
  const r = new TrendRing(4);
  for (let i = 1; i <= 6; i++) r.push(i * 100, i);
  assert.equal(r.size, 4);
  assert.deepEqual([0, 1, 2, 3].map((k) => r.v(k)), [6, 5, 4, 3]);
});

test('C7a the range is of the finite values in the window, and none is NaN', () => {
  const r = new TrendRing();
  const out = new Float64Array(2);
  assert.equal(r.range(0, out), false);
  assert.ok(Number.isNaN(out[0]) && Number.isNaN(out[1]));
  const t0 = 1_700_000_000_000;
  r.push(t0, 100); // out of the window below
  r.push(t0 + 10_000, 2);
  r.push(t0 + 20_000, NaN); // over range: a gap, not a value
  r.push(t0 + 30_000, -1);
  r.push(t0 + 40_000, 5);
  const start = t0 + 40_000 - TREND_SPAN_MS + 45_000; // the last 15 s of the minute that ends at the newest
  assert.equal(r.within(start), 2);
  assert.equal(r.range(start, out), true);
  assert.deepEqual([...out], [-1, 5]);
  assert.equal(r.range(t0 + 1, out), true);
  assert.deepEqual([...out], [-1, 5]);
  assert.equal(r.range(t0, out), true);
  assert.deepEqual([...out], [-1, 100]);
  const off = new TrendRing();
  off.push(t0, NaN);
  assert.equal(off.range(0, out), false, 'only gaps: nothing to draw');
  r.clear();
  assert.equal(r.size, 0);
  assert.equal(r.push(t0, 1), true, 'a cleared ring takes any time again');
});

test('C7b the figures of a window: readings, finite ones, min, max, mean and the rate', () => {
  const r = new TrendRing();
  const out = new Float64Array(6);
  r.stats(0, out);
  assert.deepEqual([...out].map((v) => (Number.isNaN(v) ? 'NaN' : v)), [0, 0, 'NaN', 'NaN', 'NaN', 'NaN']);
  // Ten readings a second for 2 s: 1, 2, 3, ... with one over range (NaN); the window from 1 s on.
  for (let i = 0; i <= 20; i++) r.push(1000 + i * 100, i === 15 ? NaN : i);
  r.stats(2000, out);
  assert.equal(out[0], 11, 'readings at 2.0 … 3.0 s');
  assert.equal(out[1], 10, 'the one over range is not a finite value');
  assert.equal(out[2], 10);
  assert.equal(out[3], 20);
  assert.equal(out[4], (10 + 11 + 12 + 13 + 14 + 16 + 17 + 18 + 19 + 20) / 10);
  assert.ok(Math.abs(out[5] - 10) < 1e-9, `rate ${out[5]}`);
  r.stats(3000, out);
  assert.equal(out[0], 1);
  assert.ok(Number.isNaN(out[5]), 'one reading has no rate');
});
