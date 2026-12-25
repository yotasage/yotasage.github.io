// Step C7a: the trend's ring of readings (lib/trend/ring.ts), the buffer under Instrument control's trend lines.

import test from 'node:test';
import assert from 'node:assert/strict';

import { TREND_BLOCK, TREND_CAP_MIN, TREND_SPAN_MS, TrendRing } from './ring';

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

test('C7a a ring keeps the length it is given, dropping older readings as new ones come', () => {
  const r = new TrendRing();
  for (let i = 1; i <= 70; i++) r.push(i * 1000, i);
  assert.equal(r.size, 61, 'a minute back from the newest: 10 s … 70 s');
  assert.deepEqual([0, 1, 60].map((k) => r.v(k)), [70, 69, 10]);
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

test('C7c a ring grows by doubling as readings come, up to its most, then drops the oldest', () => {
  const r = new TrendRing(3_600_000, 1024);
  assert.equal(r.capacity, TREND_CAP_MIN);
  for (let i = 1; i <= 600; i++) r.push(i * 200, i);
  assert.equal(r.size, 600, 'two minutes at 5 a second, all within the hour');
  assert.equal(r.capacity, 1024);
  assert.deepEqual([r.v(0), r.v(599), r.t(599)], [600, 1, 200], 'kept in order through the growth');
  for (let i = 601; i <= 1500; i++) r.push(i * 200, i);
  assert.equal(r.size, 1024, 'at its most the oldest go');
  assert.deepEqual([r.v(0), r.v(1023)], [1500, 1500 - 1023]);
  const out = new Float64Array(6);
  r.stats(0, out);
  assert.deepEqual([out[0], out[1], out[2], out[3]], [1024, 1024, 477, 1500], 'the block summaries follow the dropped readings');
  assert.equal(out[4], (477 + 1500) / 2);
});

test('C7c a shorter length drops the older readings at once and gives the room back; a longer one keeps them', () => {
  const r = new TrendRing(24 * 3_600_000);
  for (let i = 1; i <= 18_000; i++) r.push(i * 200, Math.sin(i));
  assert.equal(r.size, 18_000, 'an hour at 5 a second');
  assert.equal(r.capacity, 32_768);
  const big = r.bytes;
  assert.ok(big > 500_000 && big < 600_000, `an hour of one series: ${big} bytes`);
  r.setSpan(60_000);
  assert.equal(r.size, 301, 'the last minute (its first reading at the minute\'s edge)');
  assert.equal(r.capacity, 1024);
  assert.equal(r.t(300), 18_000 * 200 - 60_000);
  assert.equal(r.v(0), Math.sin(18_000));
  r.setSpan(15 * 60_000);
  assert.equal(r.size, 301, 'a longer length keeps what is held, and fills from now on');
  for (let i = 18_001; i <= 18_100; i++) r.push(i * 200, 0);
  assert.equal(r.size, 401);
  r.setSpan(30); // under a minute is a minute
  assert.equal(r.span, 60_000);
  r.clear();
  assert.equal(r.capacity, TREND_CAP_MIN);
});

/** The per-column figures by a plain pass over every reading, to compare with the blocks' answer. */
function naiveColumns(ts: number[], vs: number[], start: number, end: number, cols: number) {
  const w = (end - start) / cols;
  const out: { lo: number; hi: number; first: number; last: number; brk: number }[] = [];
  for (let c = 0; c < cols; c++) out.push({ lo: NaN, hi: NaN, first: NaN, last: NaN, brk: 0 });
  for (let i = 0; i < ts.length; i++) {
    if (ts[i] < start) continue;
    let c = Math.floor((ts[i] - start) / w);
    if (c >= cols) c = cols - 1;
    // Boundaries as the ring's binary search draws them: a reading at a column's start belongs to that column.
    while (c > 0 && ts[i] < start + c * w) c--;
    while (c < cols - 1 && ts[i] >= start + (c + 1) * w) c++;
    const o = out[c];
    const v = vs[i];
    const prevBreak = i > 0 && (ts[i] - ts[i - 1] > 3000 || Number.isNaN(vs[i - 1]));
    if (Number.isNaN(v) || prevBreak) o.brk = 1;
    if (!Number.isNaN(v)) {
      if (Number.isNaN(o.first)) o.first = v;
      o.last = v;
      o.lo = Number.isNaN(o.lo) ? v : Math.min(o.lo, v);
      o.hi = Number.isNaN(o.hi) ? v : Math.max(o.hi, v);
    }
  }
  return out;
}

test('C7c the per-column min–max of a long span matches a plain pass, and a short spike shows', () => {
  const r = new TrendRing(3_600_000);
  const ts: number[] = [];
  const vs: number[] = [];
  let t = 1_700_000_000_000;
  for (let i = 0; i < 18_000; i++) {
    t += i === 9_000 ? 5_000 : 200; // one pause that breaks the line
    const v = i === 4_321 ? 9 : i % 997 === 0 ? NaN : Math.sin(i / 50); // one short spike, a NaN now and then
    ts.push(t);
    vs.push(v);
    r.push(t, v);
  }
  const cols = 300;
  const lo = new Float64Array(cols);
  const hi = new Float64Array(cols);
  const first = new Float64Array(cols);
  const last = new Float64Array(cols);
  const brk = new Uint8Array(cols);
  for (const [start, end] of [[t - 3_600_000, t], [t - 1_800_000, t], [t - 600_000 + 37, t + 5_000]]) {
    const n = r.columns(start, end, cols, lo, hi, first, last, brk);
    assert.equal(n, ts.filter((x) => x >= start).length);
    const want = naiveColumns(ts, vs, start, end, cols);
    for (let c = 0; c < cols; c++) {
      const g = { lo: lo[c], hi: hi[c], first: first[c], last: last[c], brk: brk[c] };
      assert.deepEqual(g, want[c], `column ${c} of ${start}…${end}`);
    }
  }
  r.columns(t - 3_600_000, t, cols, lo, hi, first, last, brk);
  assert.ok([...hi].some((v) => v === 9), 'the one-reading spike is a column\'s max');
  assert.ok(brk.some((b) => b === 1));
  assert.ok(TREND_BLOCK > 1);
});

test('C7c the figures of a long window come from the blocks and match a plain pass', () => {
  const r = new TrendRing(3_600_000);
  let sum = 0;
  let n = 0;
  for (let i = 1; i <= 18_000; i++) {
    const v = i % 500 === 0 ? NaN : (i * 7919) % 1000;
    r.push(i * 200, v);
    if (i * 200 >= 1_000_013 && !Number.isNaN(v)) {
      sum += v;
      n++;
    }
  }
  const out = new Float64Array(6);
  r.stats(1_000_013, out);
  assert.equal(out[1], n);
  assert.ok(Math.abs(out[4] - sum / n) < 1e-9);
  assert.ok(Math.abs(out[5] - 5) < 1e-9, `rate ${out[5]}`);
});

test('BL567 one ring held for the longer window gives a shorter window the same figures, range and columns as a ring of that length', () => {
  // The turned side's 15 minutes keep the ring; the strip under the display draws its last minute from it.
  const long = new TrendRing(15 * 60_000);
  const short = new TrendRing(60_000);
  for (let t = 1000; t <= 15 * 60_000; t += 200) {
    const v = Math.sin(t / 7000) + (t % 9000 === 0 ? 5 : 0);
    long.push(t, v);
    short.push(t, v);
  }
  assert.ok(long.size > 4000 && short.size <= 301, `${long.size} and ${short.size} readings`);
  const start = long.lastT - 50_000; // inside both rings (the short one may drop the reading exactly a minute back)
  const a = new Float64Array(6);
  const b = new Float64Array(6);
  long.stats(start, a);
  short.stats(start, b);
  assert.deepEqual([a[0], a[1], a[2], a[3], a[5]], [b[0], b[1], b[2], b[3], b[5]], 'readings, min, max and rate of the window');
  assert.ok(Math.abs(a[4] - b[4]) < 1e-12, `mean ${a[4]} and ${b[4]} (summed in other blocks)`);
  const ra = [0, 0];
  const rb = [0, 0];
  assert.equal(long.range(start, ra), short.range(start, rb));
  assert.deepEqual(ra, rb);
  const cols = 120;
  const make = () => ({ lo: new Float64Array(cols), hi: new Float64Array(cols), first: new Float64Array(cols), last: new Float64Array(cols), brk: new Uint8Array(cols) });
  const ca = make();
  const cb = make();
  assert.equal(long.columns(start, long.lastT, cols, ca.lo, ca.hi, ca.first, ca.last, ca.brk), short.columns(start, short.lastT, cols, cb.lo, cb.hi, cb.first, cb.last, cb.brk));
  for (const k of ['lo', 'hi', 'first', 'last', 'brk'] as const) assert.deepEqual([...ca[k]], [...cb[k]], k);
  // The whole 15 minutes from the long ring alone.
  long.stats(long.lastT - 15 * 60_000, a);
  assert.ok(a[0] > 4000 && a[3] >= 5, `${a[0]} readings, max ${a[3]}`);
});
