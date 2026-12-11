import test from 'node:test';
import assert from 'node:assert/strict';

import { LineList } from '../find';
import { CLEAR, GAP, LineStore, NOTE, SENT } from '../store';
import { packRows } from '../worker/rows';
import { copyRange, RangeCopy } from './copy';
import { copyLong, HeldRows } from './copyLong';
import { ExpandedRows } from './expand';
import { pickOf, Selection } from './select';
import type { RowSource } from './source';
import { TimeFormatter } from './time';

let seed = 11;
const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
const ri = (n: number) => Math.floor(rnd() * n);

function store(lines: number): LineStore {
  const s = new LineStore({ lines: 1e9, bytes: 1e12 });
  const words = ['', 'abc', 'ünï cödé ✓', 'T1 31.25 C', 'a😀b', 'x'.repeat(70)];
  for (let i = 0; i < lines; i++) {
    const f = ri(40) === 0 ? GAP : ri(60) === 0 ? CLEAR : ri(20) === 0 ? SENT : ri(25) === 0 ? NOTE : 0;
    s.appendText(`${i} ${words[ri(words.length)]}`, 1000 + i * 3.25, f);
  }
  return s;
}

/** A page mirror over the store that holds only the blocks in `held` (rows of other lines are "not loaded"). */
function partial(s: LineStore, held: (n: number) => boolean): RowSource {
  return {
    get size() { return s.size; },
    get dropped() { return s.dropped; },
    has: (n) => s.has(n) && held(n), text: (n) => s.text(n), time: (n) => s.time(n), endTime: (n) => s.endTime(n),
    deviceTime: (n) => s.deviceTime(n), flags: (n) => s.flags(n), runs: (n) => s.runs(n), oldestTime: () => s.oldestTime(),
    findFlag: (a, m, d) => s.findFlag(a, m, d),
  };
}

const opts = () => ({
  time: new TimeFormatter({ form: 'delta', decimals: 3 }), direction: true, clearText: '--- cleared ---',
  gapText: (ms: number) => `--- gap ${ms.toFixed(1)} ---`,
});
const noPause = { pause: () => Promise.resolve(), slice: 0 };

test('RangeCopy in steps gives copyRange\'s text', () => {
  const s = store(20000);
  for (let k = 0; k < 60; k++) {
    let a = ri(20000), b = ri(20000);
    if (a > b) [a, b] = [b, a];
    const r = { sLine: a, sCol: ri(8), eLine: b, eCol: ri(40) };
    if (a === b && r.eCol < r.sCol) r.eCol = r.sCol;
    const o = k % 2 ? opts() : {};
    const want = copyRange(s, r, k % 2 ? opts() : {});
    const job = new RangeCopy(s, r, o);
    for (let n = job.nextLine(); n >= 0; n = job.nextLine()) job.step(n + ri(5000));
    assert.equal(job.result().text, want.text);
    assert.equal(job.done, b - a + 1);
  }
});

test('copyLong over a mirror holding a few blocks equals copyRange over the store, with and without times', async () => {
  const s = store(60000);
  const m = partial(s, (n) => Math.floor(n / 4096) % 3 === 1);
  let asked = 0;
  const fetch = async (from: number, to: number) => {
    asked++;
    return packRows(s, from, to);
  };
  for (let k = 0; k < 12; k++) {
    let a = ri(60000), b = ri(60000);
    if (a > b) [a, b] = [b, a];
    const r = { sLine: a, sCol: ri(6), eLine: b, eCol: ri(30) };
    if (a === b && r.eCol < r.sCol) r.eCol = r.sCol;
    for (const o of [{}, opts()]) {
      const want = copyRange(s, r, k % 2 ? { ...o } : o);
      const got = await copyLong(m, r, o, undefined, fetch, noPause);
      assert.ok(got);
      assert.equal(got.text, want.text);
      assert.equal(got.missing, 0);
      assert.equal(got.lost, 0);
    }
  }
  assert.ok(asked > 0);
  // 10 000 lines: exactly those lines.
  const r = { sLine: 20000, sCol: 0, eLine: 29999, eCol: 0x7fffffff };
  const got = await copyLong(m, r, {}, undefined, fetch, noPause);
  const lines = got!.text.split('\n');
  assert.equal(lines.length, 10000);
  for (let i = 0; i < lines.length; i++) assert.equal(lines[i], s.text(20000 + i));
});

test('copyLong over a filtered view fetches only blocks it shows and writes only those lines', async () => {
  const s = store(50000);
  const list = new LineList(1e6);
  for (let n = 0; n < 50000; n++) if (n % 997 === 0 || (n >= 30000 && n < 30100)) list.push(n);
  const m = partial(s, () => false);
  const blocks = new Set<number>();
  const fetch = async (from: number, to: number) => {
    blocks.add(Math.floor(from / 4096));
    return packRows(s, from, to);
  };
  const r = { sLine: 0, sCol: 0, eLine: 49999, eCol: 0x7fffffff };
  const want = copyRange(s, r, opts(), list);
  const got = await copyLong(m, r, opts(), list, fetch, noPause);
  assert.equal(got!.text, want.text);
  const expect = new Set(list.toArray().map((n) => Math.floor(n / 4096)));
  assert.deepEqual([...blocks].sort((a, b) => a - b), [...expect].sort((a, b) => a - b));
});

test('copyLong: lines dropped meanwhile are lost, a cancel resolves null, a failed fetch counts missing', async () => {
  const s = store(30000);
  const m = partial(s, () => false);
  const r = { sLine: 0, sCol: 0, eLine: 29999, eCol: 0x7fffffff };
  let calls = 0;
  const dropping = async (from: number, to: number) => {
    if (++calls === 2) s.setLimits({ lines: 18000 });
    return packRows(s, from, to);
  };
  const got = await copyLong(m, r, {}, undefined, dropping, noPause);
  assert.ok(got!.lost > 0);
  assert.equal(got!.missing, 0);
  const lines = got!.text.split('\n');
  assert.equal(lines[lines.length - 1], s.text(29999));
  let n = 0;
  assert.equal(await copyLong(m, r, {}, undefined, async (a, b) => packRows(s, a, b), { ...noPause, cancelled: () => ++n > 2 }), null);
  const failed = await copyLong(m, { sLine: 12000, sCol: 0, eLine: 20000, eCol: 0 }, {}, undefined, () => Promise.reject(new Error('x')), noPause);
  assert.equal(failed!.missing, 8001);
});

test('HeldRows reads fetched rows as the store does', () => {
  const s = store(9000);
  const h = new HeldRows(partial(s, () => false));
  h.put(1, packRows(s, 4096, 8192));
  for (let n = 4096; n < 8192; n += 37) {
    assert.ok(h.has(n));
    assert.equal(h.text(n), s.text(n));
    assert.equal(h.time(n), s.time(n));
    assert.equal(h.endTime(n), s.endTime(n));
    assert.equal(h.flags(n), s.flags(n));
  }
  assert.equal(h.has(100), false);
  h.forget(1);
  assert.equal(h.has(5000), false);
});

test('ExpandedRows: opened stretches merge into the running index; drops keep every row', () => {
  const list = new LineList(1000);
  for (const n of [5, 20, 21, 40, 90]) list.push(n);
  const x = new ExpandedRows(list);
  assert.equal(x.open(0, 5), false, 'not above the first entry');
  assert.equal(x.open(91, 95), false, 'not below the last');
  assert.equal(x.open(6, 20), true);
  assert.equal(x.open(30, 35), true);
  assert.equal(x.open(35, 40), true, 'joins the stretch before');
  assert.equal(x.stretches, 2);
  const all = [5, ...Array.from({ length: 14 }, (_, i) => 6 + i), 20, 21, ...Array.from({ length: 10 }, (_, i) => 30 + i), 40, 90];
  assert.equal(x.length, all.length);
  for (let i = 0; i < all.length; i++) assert.equal(x.at(i), all[i]);
  for (let v = 0; v < 100; v++) assert.equal(x.lowerBound(v), all.filter((n) => n < v).length, `lowerBound(${v})`);
  const rowOf = (line: number) => x.dropped + x.lowerBound(line);
  const r40 = rowOf(40), r90 = rowOf(90);
  list.push(120);
  assert.equal(x.at(all.length), 120);
  // the store drops lines below 10: the list loses 5, the stretch loses 6–9
  list.dropBefore(10);
  x.dropBefore(10);
  assert.equal(rowOf(40), r40);
  assert.equal(rowOf(90), r90);
  assert.equal(x.at(0), 10);
});

test('pickOf: a value within one line, trimmed; across lines none', () => {
  const s = new LineStore();
  s.appendText('Internal, clock locked, T1 31.25 C', 0);
  s.appendText('next', 1);
  const sel = new Selection();
  const t = s.text(0);
  sel.click(s, 0, t.indexOf('31.25') + 2, 'word');
  assert.deepEqual(pickOf(s, sel), { line: 0, text: t, start: t.indexOf('31.25'), end: t.indexOf('31.25') + 5 });
  sel.click(s, 0, t.indexOf('T1') - 1);
  sel.extend(s, 0, t.indexOf(' C') + 1);
  assert.deepEqual(pickOf(s, sel), { line: 0, text: t, start: t.indexOf('T1'), end: t.indexOf(' C') });
  sel.click(s, 0, 0, 'line');
  assert.equal(pickOf(s, sel)!.end, t.length);
  sel.click(s, 0, 3);
  sel.extend(s, 1, 2);
  assert.equal(pickOf(s, sel), null);
  sel.click(s, 0, 4);
  sel.extend(s, 1, 0);
  assert.equal(pickOf(s, sel)!.end, t.length);
  sel.click(s, 0, 9);
  sel.extend(s, 0, 10);
  assert.equal(pickOf(s, sel), null, 'white space only');
});
