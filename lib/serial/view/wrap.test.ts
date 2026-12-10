import test from 'node:test';
import assert from 'node:assert/strict';

import { cellAt, colsFor, LineCells, lineCells, partOf, RowMap, rowsOf, UNKNOWN } from './wrap';
import { ViewWindow } from './window';

/** The brute-force reference: the first visual row of each base row in [lo, hi] from k. */
function ref(k: (b: number) => number, lo: number, hi: number, v0: number): number[] {
  const out = [v0];
  for (let b = lo; b < hi; b++) out.push(out[out.length - 1] + k(b));
  return out;
}

function rng(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

test('rowsOf, colsFor, cellAt and partOf', () => {
  assert.equal(rowsOf(0, 40), 1);
  assert.equal(rowsOf(40, 40), 1);
  assert.equal(rowsOf(41, 40), 2);
  assert.equal(rowsOf(120, 40), 3);
  assert.equal(rowsOf(5000, 0), 1);
  assert.equal(colsFor(312, 7.8), 40);
  assert.equal(colsFor(311.9, 7.8), 39);
  assert.equal(colsFor(10, 7.8), 8);
  // a press right of a part's end is that part's end, never the next part's text
  assert.equal(cellAt(0, 55, 40), 40);
  assert.equal(cellAt(2, 3.4, 40), 83.4);
  assert.equal(cellAt(1, -2, 40), 40);
  assert.equal(cellAt(0, 99, 0), 99);
  assert.equal(partOf(40, 40), 0);
  assert.equal(partOf(41, 40), 1);
  assert.equal(partOf(0, 40), 0);
  assert.equal(partOf(77, 0), 0);
});

test('lineCells counts wide characters as two cells and the cut mark', () => {
  assert.equal(lineCells('T1 25.14 C', false), 10);
  assert.equal(lineCells('温度 25', true), 7);
  assert.equal(lineCells('abc', false, true), 5);
});

test('LineCells keeps widths by line number, unknown until set, and reuses dropped room', () => {
  const c = new LineCells();
  assert.equal(c.get(5), UNKNOWN);
  c.set(1000, 80);
  c.set(1003, 0);
  c.set(1000 + 9000, 70000);
  assert.equal(c.get(1000), 80);
  assert.equal(c.get(1001), UNKNOWN);
  assert.equal(c.get(1003), 0);
  assert.equal(c.get(10000), 0xfffe);
  c.drop(8000);
  assert.equal(c.get(10000), 0xfffe);
  c.set(9999, 12);
  assert.equal(c.get(9999), 12);
  c.clear();
  assert.equal(c.get(9999), UNKNOWN);
});

test('RowMap matches the reference through appends, drops, inserts in front and changed rows', () => {
  const r = rng(11);
  const ks = new Map<number, number>();
  const k = (b: number) => {
    let v = ks.get(b);
    if (v === undefined) ks.set(b, (v = 1 + Math.floor(r() * 4)));
    return v;
  };
  const m = new RowMap(k);
  let lo = 100, hi = 100;
  m.sync(lo, hi);
  let v0 = m.v(lo);
  for (let step = 0; step < 400; step++) {
    const x = r();
    const before = new Map<number, number>();
    for (let b = lo; b <= hi; b++) before.set(b, m.v(b));
    let changed = Infinity;
    if (x < 0.5) hi += 1 + Math.floor(r() * 300);
    else if (x < 0.75) lo = Math.min(hi, lo + Math.floor(r() * 200));
    else if (x < 0.85) lo = Math.max(0, lo - Math.floor(r() * 50));
    else if (hi > lo) {
      changed = lo + Math.floor(r() * (hi - lo));
      ks.set(changed, 1 + Math.floor(r() * 6));
      m.invalidate(changed);
    }
    m.sync(lo, hi);
    // rows kept before the changed one keep their visual numbers
    for (const [b, v] of before) if (b >= lo && b <= Math.min(hi, changed)) assert.equal(m.v(b), v, `step ${step} row ${b}`);
    v0 = m.v(lo);
    const want = ref(k, lo, hi, v0);
    for (let b = lo; b <= hi; b++) assert.equal(m.v(b), want[b - lo], `step ${step}: v(${b})`);
    for (let b = lo; b < hi; b++) {
      assert.equal(m.rows(b), k(b));
      for (let j = 0; j < k(b); j++) assert.equal(m.base(want[b - lo] + j), b);
    }
    if (hi > lo) {
      // rows dropped at the top may still be laid out (the view clamps to its own range)
      assert.ok(m.base(v0 - 5) <= lo);
      assert.equal(m.base(want[hi - lo] + 5), hi - 1);
    }
  }
  assert.ok(Number.isFinite(v0));
});

test('RowMap: a long session compacts its front and goes on numbering', () => {
  const m = new RowMap((b) => (b % 3 === 0 ? 2 : 1));
  m.sync(0, 50_000);
  const v = m.v(40_000);
  m.sync(30_000, 60_000);
  assert.equal(m.v(40_000), v);
  assert.equal(m.base(v), 40_000);
  m.invalidateAll();
  m.sync(30_000, 60_000);
  assert.equal(m.v(40_000), v);
  m.sync(90_000, 90_010);
  assert.equal(m.v(90_010) - m.v(90_000), 14);
});

test('ViewWindow.reframe keeps a given top row and following stays at the end', () => {
  const w = new ViewWindow({ rowHeight: 18, viewport: 180 });
  w.sync(0, 100);
  w.scrollToRow(40, 'start');
  assert.equal(w.following, false);
  w.reframe(0, 250, 97.5);
  assert.equal(w.topRow, 97.5);
  w.follow();
  w.reframe(10, 400, 20);
  assert.equal(w.topRow, 390);
});
