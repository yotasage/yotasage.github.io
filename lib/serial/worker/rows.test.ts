import test from 'node:test';
import assert from 'node:assert/strict';

import { createRandom } from '../devices/random';
import { LineSplitter } from '../lines';
import { BOOKMARK, LineStore } from '../store';
import { ValueTrack } from '../../logging/valueTrack';
import { SourceMirror } from '../mirror';
import { appendRows, emptyRows, mergeRows, packRows } from './rows';
import type { SourceBatch, SourceCounters } from './protocol';

const enc = new TextEncoder();
const counters = {} as SourceCounters;

/** A store of `count` random lines: plain, coloured (ANSI), non-ASCII, empty, some with device times. */
function makeStore(count: number, seed = 1, limits = {}): LineStore {
  const r = createRandom(seed);
  const store = new LineStore(limits);
  const sp = new LineSplitter(store, { lineEnd: 'lf' });
  let t = 1000;
  for (let n = 0; n < count; n++) {
    const k = r.next();
    const s = k < 0.2 ? `\x1b[3${r.int(0, 8 - 1)}mred ${n}\x1b[0m tail` : k < 0.3 ? `ø æ ✓ ${n} 𝄞` : k < 0.35 ? '' : `${n} ${'x'.repeat(r.int(0, 90 - 1))}`;
    t += r.range(0, 2);
    sp.push(enc.encode(`${s}\n`), t);
    if (k > 0.9) store.setDeviceTime(store.end - 1, t * 2);
  }
  return store;
}

function sameRow(m: SourceMirror, s: LineStore, n: number): void {
  assert.ok(m.has(n), `row ${n} held`);
  assert.equal(m.text(n), s.text(n), `text ${n}`);
  assert.equal(m.time(n), s.time(n));
  assert.equal(m.endTime(n), s.endTime(n));
  assert.equal(m.flags(n), s.flags(n));
  const a = m.deviceTime(n), b = s.deviceTime(n);
  assert.ok(a === b || (a !== a && b !== b), `deviceTime ${n}`);
  const ra = m.runs(n), rb = s.runs(n);
  assert.deepEqual([...ra.at], [...rb.at]);
  assert.deepEqual([...ra.style], [...rb.style]);
}

function batch(s: LineStore, from: number, to: number, prevEnd: number): SourceBatch {
  const rows = packRows(s, from, to);
  const fl = from > prevEnd ? { from: prevEnd, data: packRows(s, prevEnd, from).flags } : null;
  const sty = s.styles;
  return { id: 'a', first: s.first, end: s.end, oldest: s.oldestTime(), rows, flags: fl, styles: { from: 1, fg: sty.fg.slice(1, sty.size), bg: sty.bg.slice(1, sty.size), attrs: sty.attrs.slice(1, sty.size) }, counters };
}

test('rows: packRows keeps text, times, flags, runs and device times across blocks', () => {
  const s = makeStore(10_000);
  const r = createRandom(5);
  for (let k = 0; k < 40; k++) {
    const a = r.int(0, 9000 - 1), b = a + 1 + r.int(0, 5000 - 1);
    const p = packRows(s, a, b);
    assert.equal(p.base, a);
    assert.equal(p.count, Math.min(b, s.end) - a);
    const m = new SourceMirror('a', { maxBlocks: Infinity });
    m.apply({ id: 'a', first: 0, end: s.end, oldest: 0, rows: p, flags: null, styles: null, counters });
    for (let n = a; n < a + p.count; n += 1 + r.int(0, 7 - 1)) sameRow(m, s, n);
  }
});

test('rows: mergeRows appends, merges both ways and keeps the newest when apart', () => {
  const s = makeStore(4096, 2);
  const all = packRows(s, 0, 4096);
  const check = (rows: ReturnType<typeof packRows>, lo: number, hi: number) => {
    assert.equal(rows.base, lo);
    assert.equal(rows.count, hi - lo);
    const m = new SourceMirror('a', { maxBlocks: Infinity });
    m.apply({ id: 'a', first: 0, end: 4096, oldest: 0, rows: null, flags: null, styles: null, counters });
    m.applyRows(lo, rows, 0);
    for (let n = lo; n < hi; n++) assert.equal(m.text(n), s.text(n));
  };
  let c = mergeRows(null, all, 100, 200, 4096);
  check(c, 100, 200);
  c = mergeRows(c, all, 200, 300, 4096);
  check(c, 100, 300);
  c = mergeRows(c, all, 50, 150, 4096);
  check(c, 50, 300);
  c = mergeRows(c, all, 250, 400, 4096);
  check(c, 50, 400);
  c = mergeRows(c, all, 0, 4096, 4096);
  check(c, 0, 4096);
  c = mergeRows(mergeRows(null, all, 10, 20, 4096), all, 30, 40, 4096);
  check(c, 30, 40);
  const e = emptyRows(0, 4096);
  appendRows(e, all, 7, 9);
  assert.throws(() => appendRows(e, all, 10, 11), /contiguous/);
});

test('mirror: tail batches, want() round trips, eviction, flags and findFlag', () => {
  const s = makeStore(30_000, 3);
  for (const n of [5, 4097, 12_000, 29_999]) s.setFlags(n, BOOKMARK, true);
  const asked: [number, number][] = [];
  const m = new SourceMirror('a', { maxBlocks: 2, request: (a, b) => asked.push([a, b]) });
  // The page fell behind: the batch brings the newest 4096 rows and the flags of the rest.
  m.apply(batch(s, s.end - 4096, s.end, 0));
  assert.equal(m.size, 30_000);
  assert.ok(!m.has(100) && m.has(29_000));
  sameRow(m, s, 29_999);
  assert.equal(m.findFlag(0, BOOKMARK, 1), 5);
  assert.equal(m.findFlag(6, BOOKMARK, 1), 4097);
  assert.equal(m.findFlag(29_998, BOOKMARK, -1), 12_000);
  assert.equal(m.findFlag(30_000, BOOKMARK, -1), 29_999);
  m.want(90, 140);
  m.want(100, 120);
  assert.deepEqual(asked, [[0, 4096]], 'one block-aligned request, not repeated while pending');
  for (const [a, b] of asked.splice(0)) m.applyRows(a, packRows(s, a, b), s.first);
  for (let n = 0; n < 4096; n += 17) sameRow(m, s, n);
  m.want(8200, 8300);
  m.want(16_400, 16_500);
  for (const [a, b] of asked.splice(0)) m.applyRows(a, packRows(s, a, b), s.first);
  assert.ok(m.cachedBlocks <= 3, `cache ${m.cachedBlocks} blocks (2 + the tail)`);
  assert.ok(m.has(29_999), 'the tail block is kept');
  sameRow(m, s, 16_450);
  m.setFlags(7, BOOKMARK, true);
  assert.equal(m.findFlag(6, BOOKMARK, 1), 7);
  const v = m.version;
  m.reset();
  assert.ok(m.version > v);
  assert.equal(m.size, 0);
  assert.equal(m.generation, 1);
});

test('mirror: follows dropped lines (store limits) and keeps numbering', () => {
  const s = makeStore(20_000, 4, { lines: 10_000 });
  const m = new SourceMirror('a', { maxBlocks: 64 });
  m.apply(batch(s, s.end - 4096, s.end, s.first));
  assert.equal(m.dropped, s.first);
  assert.equal(m.size, s.size);
  assert.ok(!m.has(s.first - 1));
  assert.equal(m.oldestTime(), s.oldestTime());
  sameRow(m, s, s.end - 1);
});

test('mirror: ValueTrack keeps the latest values and a ring of history per column', () => {
  const v = new ValueTrack(4);
  for (let i = 0; i < 6; i++) v.push(i * 10, ['a', 'b'], [`${i}`, `${-i}`], [i, -i]);
  assert.equal(v.count, 4);
  assert.deepEqual(v.nums, [5, -5]);
  const [t, a] = v.series(0);
  assert.deepEqual([...t], [20, 30, 40, 50]);
  assert.deepEqual([...a], [2, 3, 4, 5]);
  assert.deepEqual([...v.series(1)[1]], [-2, -3, -4, -5]);
  v.push(70, ['c'], ['x'], [9]);
  assert.equal(v.count, 1);
});
