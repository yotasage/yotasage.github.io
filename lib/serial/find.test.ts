import test from 'node:test';
import assert from 'node:assert/strict';

import { fireHoseLine } from './devices/fireHose';
import { createRandom } from './devices/random';
import { TIMERS } from '../logging/worker/guard';
import { compileQuery, LineList, matchesLine, ROWS_BASE, type Matcher, type Query } from './find';
import { LineSplitter } from './lines';
import { FilterView, findNearest, runSliced, Search, type Filter, type Progress } from './scan';
import { BLOCK_LINES, LineStore } from './store';
import { Queries } from './worker/queries';

const enc = new TextEncoder();

/** Lines like the devices': fire hose lines, lab board lines, non-ASCII text, marks, empty lines. */
function makeLines(seed: number, count: number): string[] {
  const r = createRandom(seed);
  const out: string[] = [];
  for (let n = 0; n < count; n++) {
    const k = r.next();
    if (k < 0.45) out.push(fireHoseLine(r.int(0, 999999)));
    else if (k < 0.65) out.push(`T1 ${(15 + r.next() * 15).toFixed(2)} C`);
    else if (k < 0.75) out.push(`temp ${(r.next() * 40).toFixed(1)} °C Ø ø Ω ${r.next() < 0.3 ? '😀' : ''}`);
    else if (k < 0.8) out.push('');
    else if (k < 0.85) out.push(`ERROR code ${r.int(0, 99)}  `);
    else if (k < 0.9) out.push('bad \x00 byte \xff end');
    else out.push(`${'abc '.repeat(r.int(0, 29))}warn`);
  }
  return out;
}

/** UTF-8 of a line and its LF, with '\xff' as the raw byte 0xFF (not valid UTF-8: a mark). */
function bytesOf(line: string): Uint8Array {
  const out: number[] = [];
  line.split('\xff').forEach((p, k) => {
    if (k > 0) out.push(0xff);
    for (const b of enc.encode(p)) out.push(b);
  });
  out.push(0x0a);
  return Uint8Array.from(out);
}

function makeStore(lines: string[], limit = 1e9): LineStore {
  const store = new LineStore({ lines: limit });
  const s = new LineSplitter(store);
  for (let i = 0; i < lines.length; i++) s.push(bytesOf(lines[i]), i);
  return store;
}

const QUERIES: Query[] = [
  { text: 'ABC' },
  { text: 'abc', caseSensitive: false },
  { text: '°C' },
  { text: 'ø', caseSensitive: false },
  { text: '0000001' },
  { text: ' ' },
  { text: 'zzzz' },
  { text: 'error', caseSensitive: false },
  { text: '^0+1\\d', regex: true },
  { text: 'C$', regex: true },
  { text: '\\d{3}\\s', regex: true },
  { text: '\\s+$', regex: true },
  { text: '^$', regex: true },
  { text: 'x*', regex: true },
  { text: '[^a]{60,}', regex: true },
  { text: '(?<=T1 )2\\d', regex: true },
  { text: 'c(?=\\s)', regex: true },
  { text: '(?<!\\S)abc', regex: true },
  { text: '\\n', regex: true },
  { text: 'C\\s+\\S', regex: true },
  { text: '😀', regex: true },
  { text: '[\\s\\S]{5}$', regex: true },
  { text: 'warn|ERROR', regex: true, caseSensitive: false },
  { text: '␀' },
];

const compile = (q: Query): Matcher => {
  const c = compileQuery(q);
  assert.ok(c.matcher, c.error ?? "");
  return c.matcher;
};

function brute(store: LineStore, m: Matcher, from = store.first, to = store.end): number[] {
  const out: number[] = [];
  for (let n = Math.max(from, store.first); n < to; n++) if (matchesLine(m, store.text(n))) out.push(n);
  return out;
}

test('find: every query over a whole store equals a line-by-line scan', () => {
  const store = makeStore(makeLines(1, 30_000));
  for (const q of QUERIES) {
    const m = compile(q);
    const s = new Search(store, m);
    const p = s.step();
    assert.equal(p.done, true);
    const want = brute(store, m);
    assert.deepEqual(s.matches.toArray(), want, JSON.stringify(q));
    assert.equal(p.matches, want.length);
  }
});

test('find: plain text is literal and case folds as a regex with the i flag', () => {
  const m = compile({ text: 'a.c(', caseSensitive: false });
  assert.equal(matchesLine(m, 'xA.C(y'), true);
  assert.equal(matchesLine(m, 'abc('), false);
  assert.ok(compileQuery({ text: '(', regex: true }).error);
  assert.ok(compileQuery({ text: '' }).error);
});

test('find: a growing search matches new lines as they arrive and drops what the store drops', () => {
  const lines = makeLines(2, 40_000);
  const rnd = createRandom(3);
  for (const q of [QUERIES[1], QUERIES[9], QUERIES[15]]) {
    const m = compile(q);
    const store = new LineStore({ lines: 25_000 });
    const sp = new LineSplitter(store);
    const search = new Search(store, m);
    for (let i = 0; i < lines.length; ) {
      const n = 1 + rnd.int(0, 2999);
      for (const l of lines.slice(i, i + n)) sp.push(bytesOf(l), i);
      i += n;
      search.step(Infinity, rnd.int(0, 4999));
      assert.deepEqual(search.matches.toArray(), brute(store, m, search.scannedFrom, search.scannedTo), JSON.stringify(q));
    }
    search.step();
    assert.deepEqual(search.matches.toArray(), brute(store, m));
  }
});

test('find: nearest forward and backward, from the list and from unscanned lines', () => {
  const store = makeStore(makeLines(4, 20_000));
  const rnd = createRandom(9);
  for (const q of [QUERIES[4], QUERIES[7], QUERIES[16], QUERIES[6]]) {
    const m = compile(q);
    const all = brute(store, m);
    const search = new Search(store, m);
    search.step(Infinity, 7000);
    for (let k = 0; k < 40; k++) {
      const from = rnd.int(0, store.end + 10 - 1) - 5;
      const fwd = all.find((n) => n >= from) ?? -1;
      const back = [...all].reverse().find((n) => n <= from) ?? -1;
      assert.equal(search.nearest(from, 1), fwd, `${q.text} ${from} fwd`);
      assert.equal(search.nearest(from, -1), back, `${q.text} ${from} back`);
      assert.equal(findNearest(store, m, from, 1).line, fwd);
      assert.equal(findNearest(store, m, from, -1).line, back);
      // going back past the scanned lines adds them to the search
      assert.deepEqual(search.matches.toArray(), brute(store, m, search.scannedFrom, search.scannedTo));
    }
    // A deadline in the past gives up after one block and says where to go on.
    if (all.length === 0) {
      const r = findNearest(store, m, 0, 1, 0);
      assert.equal(r.line, -1);
      assert.ok(r.next > 0 && r.next < store.end);
    }
  }
});

test('find: filters show and hide lines as a line-by-line scan does, and keep up with new lines', () => {
  const lines = makeLines(5, 25_000);
  const sets: [Query, Filter['mode']][][] = [
    [],
    [[QUERIES[8], 'show']],
    [[QUERIES[7], 'hide']],
    [[QUERIES[1], 'show'], [QUERIES[5], 'show']],
    [[QUERIES[9], 'show'], [QUERIES[12], 'hide'], [QUERIES[15], 'hide']],
  ];
  for (const set of sets) {
    const filters = set.map(([q, mode]) => ({ matcher: compile(q), mode }));
    const store = new LineStore({ lines: 20_000 });
    const sp = new LineSplitter(store);
    const view = new FilterView(store, filters);
    const rnd = createRandom(set.length);
    for (let i = 0; i < lines.length; ) {
      const n = 1 + rnd.int(0, 3999);
      for (const l of lines.slice(i, i + n)) sp.push(bytesOf(l), i);
      i += n;
      view.step(Infinity, rnd.int(0, 5999));
    }
    view.step();
    const want: number[] = [];
    for (let n = store.first; n < store.end; n++) {
      const t = store.text(n);
      if (filters.every((f) => matchesLine(f.matcher, t) === (f.mode === 'show'))) want.push(n);
    }
    assert.deepEqual(view.visible.toArray(), want);
    assert.equal(view.hidden, store.size - want.length);
  }
});

test('find: runSliced reports progress in slices and finishes', async () => {
  const store = makeStore(makeLines(6, 50_000));
  const m = compile(QUERIES[10]);
  const search = new Search(store, m);
  const seen: Progress[] = [];
  let pauses = 0;
  const p = await runSliced({ step: (deadline: number) => search.step(deadline, 4096) }, {
    sliceMs: 0,
    onProgress: (x) => seen.push(x),
    pause: async () => {
      pauses++;
    },
  });
  assert.equal(p.done, true);
  assert.ok(seen.length >= 12, `${seen.length} slices`);
  assert.equal(pauses, seen.length - 1);
  for (let k = 1; k < seen.length; k++) assert.ok(seen[k].scanned > seen[k - 1].scanned);
  assert.deepEqual(search.matches.toArray(), brute(store, m));
  const stop = { aborted: true };
  const r = await runSliced(new Search(store, m), { sliceMs: 0, signal: stop });
  assert.equal(r.done, false);
});

test('find: LineList keeps order, drops its front and grows', () => {
  const l = new LineList();
  for (let n = 0; n < 5000; n++) l.push(n * 3 + 2 ** 33);
  l.dropBefore(2 ** 33 + 3000);
  assert.equal(l.at(0), 2 ** 33 + 3000);
  assert.equal(l.length, 4000);
  for (let n = 5000; n < 9000; n++) l.push(n * 3 + 2 ** 33);
  assert.equal(l.length, 8000);
  assert.equal(l.lowerBound(2 ** 33 + 3001), 1);
  assert.equal(l.at(l.length - 1), 8999 * 3 + 2 ** 33);
});

test('find: LineList puts entries in front, every entry keeping its row', () => {
  const l = new LineList(ROWS_BASE);
  for (let n = 900_000; n < 900_100; n++) l.push(n);
  const rowOf = (x: number): number => l.dropped + l.lowerBound(x);
  const r0 = rowOf(900_050);
  for (let k = 1; k <= 300; k++) {
    const hi = 900_000 - (k - 1) * 3000;
    const add = Float64Array.from({ length: 1000 }, (_, i) => hi - 3000 + i * 3);
    l.prepend(add);
    assert.equal(rowOf(900_050), r0);
    if (k % 50 === 0) l.push(900_100 + k);
  }
  const a = l.toArray();
  assert.equal(a.length, 100 + 300_000 + 6);
  for (let i = 1; i < a.length; i++) assert.ok(a[i] > a[i - 1]);
  assert.ok(l.dropped > 0);
  l.dropBefore(900_000);
  assert.equal(rowOf(900_050), r0);
  assert.equal(l.at(0), 900_000);
});

test('find: search and filter scan the newest lines first, then back, as lines arrive and go', () => {
  const lines = makeLines(11, 60_000);
  const rnd = createRandom(12);
  const sets: [Query, Filter['mode']][][] = [[[QUERIES[8], 'show']], [[QUERIES[1], 'show'], [QUERIES[12], 'hide']]];
  for (const set of sets) {
    const filters = set.map(([q, mode]) => ({ matcher: compile(q), mode }));
    const m = filters[0].matcher;
    const store = new LineStore({ lines: 30_000 });
    const sp = new LineSplitter(store);
    let i = 0;
    for (; i < 20_000; i++) sp.push(bytesOf(lines[i]), i);
    const search = new Search(store, m);
    const view = new FilterView(store, filters);
    const visible = (from: number, to: number): number[] => {
      const out: number[] = [];
      for (let n = from; n < to; n++) {
        const t = store.text(n);
        if (filters.every((f) => matchesLine(f.matcher, t) === (f.mode === 'show'))) out.push(n);
      }
      return out;
    };
    // the first stretch is the newest lines
    view.step(Infinity, 100);
    search.step(Infinity, 100);
    assert.equal(view.scannedTo, store.end);
    assert.equal(view.scannedFrom, store.end - 100);
    assert.deepEqual(search.matches.toArray(), brute(store, m, store.end - 100, store.end));
    while (i < lines.length) {
      const n = 1 + rnd.int(0, 2999);
      for (const l of lines.slice(i, i + n)) sp.push(bytesOf(l), i);
      i += n;
      view.step(Infinity, rnd.int(0, 5999));
      search.step(Infinity, rnd.int(0, 5999));
      assert.ok(view.scannedFrom <= view.scannedTo);
      assert.deepEqual(view.visible.toArray(), visible(view.scannedFrom, view.scannedTo));
      assert.equal(view.hidden, view.scannedTo - view.scannedFrom - view.visible.length);
      assert.deepEqual(search.matches.toArray(), brute(store, m, search.scannedFrom, search.scannedTo));
    }
    view.step();
    search.step();
    assert.ok(view.done && search.done);
    assert.deepEqual(view.visible.toArray(), visible(store.first, store.end));
    assert.deepEqual(search.matches.toArray(), brute(store, m));
  }
});

test('find: a filter started at the top line of a view lists that line first', () => {
  const store = makeStore(makeLines(13, 30_000));
  const filters = [{ matcher: compile(QUERIES[8]), mode: 'show' as const }];
  const from = 12_345;
  const view = new FilterView(store, filters, from);
  view.step(Infinity, 10);
  assert.equal(view.scannedFrom, from);
  assert.equal(view.scannedTo, from + 10);
  view.step();
  assert.equal(view.scannedFrom, store.first);
  const want = brute(store, filters[0].matcher);
  assert.deepEqual(view.visible.toArray(), want);
});

// a pattern scanned here, and one that could run away, which PatternSearch scans (here itself, as the test gives it no worker)
for (const query of [{ text: '^0{3,9}1\\d', regex: true }, QUERIES[8]]) test(`queries: the deltas of ${query.text}, applied as the page does in any order of arrival, give the brute-force list`, async () => {
  const lines = makeLines(14, 3 * BLOCK_LINES * 8);
  const store = new LineStore({ lines: 9 * BLOCK_LINES });
  const sp = new LineSplitter(store);
  let i = 0;
  for (; i < 6 * BLOCK_LINES; i++) sp.push(bytesOf(lines[i]), i);
  // a clock far behind performance.now(): every slice's deadline has passed, so each step scans one stretch
  // (PatternSearch's own clock passes its deadline with each look at it, so it too does one stretch a turn on any computer)
  let looks = 0;
  const qs = new Queries(() => {}, () => -1e9, null, { ...TIMERS, now: () => (looks += 7) });
  let pres = 0;
  const m = compile(query);
  try {
    qs.filter(1, 's', store, [{ query, mode: 'show' }]);
    qs.find(2, 's', store, query);
    const pages = new Map([[1, new LineList(ROWS_BASE)], [2, new LineList(ROWS_BASE)]]);
    const rows = new Map<number, number>();
    const done = new Map<number, boolean>();
    const rnd = createRandom(15);
    for (let round = 0; round < 3000; round++) {
      await new Promise<void>((resolve) => setTimeout(resolve, 1));
      const push = i < lines.length && rnd.next() < 0.5;
      if (push) {
        const n = 1 + rnd.int(0, 999);
        for (const l of lines.slice(i, i + n)) sp.push(bytesOf(l), i);
        i += n;
        qs.grew('s');
      }
      const us = qs.updates() ?? [];
      for (const u of us) {
        const page = pages.get(u.qid)!;
        done.set(u.qid, u.done);
        if (u.pre) {
          pres++;
          if (page.length) assert.ok(u.pre[u.pre.length - 1] < page.at(0));
          page.prepend(u.pre);
        }
        page.dropBefore(u.first);
        if (u.add.length && page.length) assert.ok(u.add[0] > page.at(page.length - 1));
        for (const x of u.add) page.push(x);
        if (u.qid === 1) {
          // a line keeps its row while the list grows in front and loses its front
          for (const [x, row] of rows) if (x >= store.first) assert.equal(page.dropped + page.lowerBound(x), row);
          if (rnd.next() < 0.2 && page.length) {
            const x = page.at(rnd.int(0, page.length - 1));
            rows.set(x, page.dropped + page.lowerBound(x));
          }
        }
        assert.ok(page.dropped >= 0);
      }
      // (lines pushed this round reach the page once the slice they kick has run)
      if (i >= lines.length && !push && us.length === 0 && done.get(1) && done.get(2)) break;
    }
    assert.ok(i >= lines.length && done.get(1) && done.get(2));
    assert.ok(pres >= 4, `${pres} updates in front`);
    for (const page of pages.values()) assert.deepEqual(page.toArray(), brute(store, m));
  } finally {
    qs.dispose();
  }
});
