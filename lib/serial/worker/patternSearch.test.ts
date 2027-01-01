// Find and filters with a pattern that could run away, searched in a worker of their own (BL857, patternSearch.ts), with a
// counted clock and workers that answer when a test says so: no limit on real time anywhere.
import test from 'node:test';
import assert from 'node:assert/strict';

import { GRACE_MS, LOCAL_LINE_MS, STALE_MS } from '../../logging/worker/guard';
import { Clock, fakeWorkers } from '../../logging/worker/guardFixture';
import { TRIAL_TIMEOUT_MS as LIMIT } from '../../logging/worker/trial';
import { compileQuery, matchesLine, type Query } from '../find';
import { LineSplitter } from '../lines';
import { FilterView, Search, type Filter } from '../scan';
import { BLOCK_LINES, LineStore } from '../store';
import { PatternSearch, searchServer, type Found, type PatternQuery, type QueryFilter, type SearchRequest } from './patternSearch';

const OVER = LIMIT + GRACE_MS;
const BAD = 'x aaaa';
const enc = new TextEncoder(), dec = new TextDecoder();
const re = (text: string, caseSensitive = true): Query => ({ text, regex: true, caseSensitive });
const ONES = re('1+$'), LETTERS = re('[a-z]+');

const textOf = (r: SearchRequest, k: number) => dec.decode(r.text.subarray(r.start[k], r.start[k + 1] - 1));
/** `joined`: the worker also stops on joined lines that hold this text, though no line alone does it. */
function bench(o: { spawn?: null; joined?: string; blocks?: number } = {}) {
  const clock = new Clock();
  const f = fakeWorkers<SearchRequest, Found>(searchServer, (r) => {
    const n = r.start.length - 1, parts = (JSON.parse(r.key) as QueryFilter[]).length, evil = r.key.includes('EVIL');
    for (let k = 0; evil && k < n; k++) if (textOf(r, k) === BAD) return k * parts + parts - 1;
    return o.joined && !r.lines && !r.named && dec.decode(r.text).includes(o.joined) ? 0 : -1;
  });
  const store = new LineStore({ lines: (o.blocks ?? 3) * BLOCK_LINES });
  const sp = new LineSplitter(store);
  let changes = 0, qid = 0;
  const ps = new PatternSearch(o.spawn === null ? null : f.spawn, () => void changes++, clock);
  const push = (lines: readonly string[]) => {
    for (const l of lines) sp.push(enc.encode(`${l}\n`), clock.t);
    ps.pump();
  };
  const query = (filters: QueryFilter[], find = false): PatternQuery => {
    const fs: Filter[] = filters.map((x) => ({ matcher: compileQuery(x.query).matcher!, mode: x.mode }));
    const q: PatternQuery = { qid: ++qid, store, task: find ? new Search(store, fs[0].matcher) : new FilterView(store, fs), key: JSON.stringify(filters), parts: fs.length, lines: false, most: BLOCK_LINES, changed: false, stuck: null, here: false };
    ps.add(q);
    return q;
  };
  /** Serves until nothing is asked any more. */
  const all = () => {
    for (let more = true; more; ) {
      more = false;
      for (const w of [...f.workers]) {
        if (!w.ended) w.ready();
        if (w.serve()) more = true;
      }
    }
  };
  const listOf = (q: PatternQuery) => (q.task instanceof Search ? q.task.matches : (q.task as FilterView).visible).toArray();
  const brute = (...filters: QueryFilter[]) => {
    const ms = filters.map((x) => compileQuery(x.query).matcher!), out: number[] = [];
    for (let n = store.first; n < store.end; n++) if (filters.every((x, i) => matchesLine(ms[i], store.text(n)) === (x.mode === 'show'))) out.push(n);
    return out;
  };
  return { clock, store, ps, push, query, all, listOf, brute, changes: () => changes, ...f };
}
const show = (query: Query): QueryFilter => ({ query, mode: 'show' });
const hide = (query: Query): QueryFilter => ({ query, mode: 'hide' });
const lines = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => (i % 7 === 3 ? `ab ø ${a + i}` : `${a + i}`));
const EVIL = re('EVIL+');

test('pattern search: a find and a filter give what a line-by-line scan gives, while lines come and go', () => {
  const b = bench();
  b.push(lines(0, 5000));
  const find = b.query([show(ONES)], true), filter = b.query([show(ONES), hide(LETTERS)]);
  b.last().ready();
  let at = 5000;
  while (at < 4 * BLOCK_LINES) {
    b.push(lines(at, at + 700));
    at += 700;
    b.last().serve();
    assert.ok(b.last().got.length <= at, 'one stretch at a time');
  }
  b.all();
  assert.ok(b.store.first > 0, 'the store dropped lines meanwhile');
  for (const [q, want] of [[find, b.brute(show(ONES))], [filter, b.brute(show(ONES), hide(LETTERS))]] as const) {
    assert.ok(q.task.done);
    assert.deepEqual(b.listOf(q).filter((n) => n >= b.store.first), want);
    assert.ok(want.length > 100);
  }
  assert.equal(b.workers.length, 1, 'one worker for all');
  const n = b.last().got.length;
  b.ps.pump();
  assert.equal(b.last().got.length, n, 'nothing new, nothing sent');
});

test('pattern search: the nearest match comes first and is that of the find the tool’s worker makes itself', () => {
  for (const [from, dir] of [[9000, 1], [9000, -1], [20, 1], [20, -1], [12000, -1], [0, -1], [5, 1]] as const) {
    const b = bench();
    b.push(lines(0, 10000));
    const q = b.query([show(re('00+$'))], true), got: number[] = [];
    b.ps.nearest(q, from, dir, (n) => void got.push(n));
    b.all();
    const all = b.brute(show(re('00+$'))), want = (dir > 0 ? all.find((n) => n >= from) : all.filter((n) => n <= from).at(-1)) ?? -1;
    assert.deepEqual(got, [want], `${from} ${dir}`);
    assert.equal(new Search(b.store, compileQuery(re('00+$')).matcher!).nearest(from, dir), want, `${from} ${dir}, in the tool’s worker`);
    b.ps.nearest(q, from, dir, (n) => void got.push(n));
    assert.equal(got[1], got[0], 'at once once the lines are scanned');
  }
});

test('pattern search: a line that runs away after acceptance stops its query, named with its filter; the other goes on', () => {
  const b = bench();
  b.push(['a1', 'b']);
  const evil = b.query([hide(LETTERS), show(EVIL)]), find = b.query([show(EVIL)], true), good = b.query([show(ONES)]);
  b.all();
  const got: number[] = [];
  b.push(['11', BAD, '21']);
  b.ps.nearest(find, 4, -1, (n) => void got.push(n));
  // each of the two meets the line: a second try each, and then both are over
  for (let i = 0; i < 20 && !(evil.stuck && find.stuck); i++) {
    b.all();
    b.clock.go(OVER);
    b.push([`1${i}1`]); // the lines go on all the while
  }
  b.all();
  assert.deepEqual([evil.stuck?.line, evil.stuck?.n, evil.stuck?.part], [BAD, 3, 1]);
  assert.deepEqual([find.stuck?.line, find.stuck?.n, find.stuck?.part, got], [BAD, 3, 0, [-1]]);
  assert.ok(evil.stuck!.ms >= LIMIT);
  assert.deepEqual(b.listOf(good), b.brute(show(ONES)));
  const n = b.workers.length;
  b.push([BAD, 'more']);
  b.all();
  b.clock.go(5 * OVER);
  assert.equal(b.workers.length, n, 'a query that was stopped is not run again');
  b.ps.nearest(find, 0, 1, (x) => void got.push(x));
  assert.deepEqual(got, [-1, -1]);
});

test('pattern search: joined lines that stop it, though none alone does, are searched one by one from then on', () => {
  const b = bench({ joined: '5\n6' });
  b.push(lines(0, 9000));
  const q = b.query([show(ONES)]);
  for (let i = 0; i < 20 && !q.task.done; i++) {
    b.all();
    b.clock.go(OVER);
  }
  assert.equal(q.stuck, null);
  assert.ok(q.lines);
  assert.deepEqual(b.listOf(q), b.brute(show(ONES)));
  assert.equal(b.workers.length, 2, 'one try was lost');
  assert.equal(q.most, 64, 'short stretches first');
  b.push(lines(9000, 10000));
  b.all();
  assert.equal(b.workers.length, 2, 'not joined any more');
  assert.ok(q.most > 64, 'quick stretches grow again');
  assert.deepEqual(b.listOf(q), b.brute(show(ONES)));
});

test('pattern search: long stretches are halved between two workers; a line that runs away in either is found, and one that dies costs nothing', () => {
  const big = (o: { blocks: number }) => {
    const b = bench(o);
    b.push(lines(0, 15 * BLOCK_LINES + 99));
    return b;
  };
  const b = big({ blocks: 20 }), first = b.query([show(ONES)]), got: number[] = [];
  b.all();
  assert.equal(b.workers.length, 2, 'the second is made for the first long stretch');
  const top = re('^0$'), q = b.query([show(top)], true);
  b.ps.nearest(q, b.store.end - 1, -1, (n) => void got.push(n));
  b.all();
  assert.deepEqual([b.listOf(first), b.listOf(q), got], [b.brute(show(ONES)), [0], [0]]);
  assert.ok(b.workers[1].got.length > 0, 'the second had its halves');
  const n = b.workers[1].got.length;
  b.push(lines(0, 50));
  b.all();
  assert.equal(b.workers[1].got.length, n, 'not for a few lines');
  // both are warm now: the next search of it all, with a line that runs away far up, is halved from its third stretch on
  for (const at of [3, 2 * BLOCK_LINES + 1, 5 * BLOCK_LINES, 9 * BLOCK_LINES + 7]) {
    const c = bench({ blocks: 20 });
    c.push(lines(0, at));
    c.push([BAD]);
    c.push(lines(at + 1, 15 * BLOCK_LINES));
    const warm = c.query([show(ONES)]);
    c.all();
    const evil = c.query([hide(ONES), show(EVIL)]), good = c.query([show(LETTERS)]);
    for (let i = 0; i < 20 && !(evil.stuck && good.task.done); i++) {
      c.all();
      c.clock.go(OVER);
    }
    assert.deepEqual([evil.stuck?.n, evil.stuck?.line, evil.stuck?.part], [at, BAD, 1], `line ${at}`);
    assert.deepEqual([c.listOf(good), c.listOf(warm)], [c.brute(show(LETTERS)), c.brute(show(ONES))]);
  }
  // one dies with its half: the whole stretch is searched again
  const d = big({ blocks: 20 });
  d.query([show(ONES)]);
  d.all();
  const again = d.query([show(LETTERS)]);
  for (let i = 0; i < 40 && d.workers[1].got.length < n; i++) for (const w of d.workers) w.serve();
  d.workers[1].die();
  for (let i = 0; i < 20 && !again.task.done; i++) {
    d.all();
    d.clock.go(OVER);
  }
  assert.deepEqual([d.listOf(again), again.stuck], [d.brute(show(LETTERS)), null]);
});

test('pattern search: changed while it is searched, the worker is ended only when it holds on', () => {
  const b = bench();
  b.push(['a', BAD]);
  const evil = b.query([show(EVIL)], true), got: number[] = [];
  b.last().ready();
  b.ps.nearest(evil, 1, -1, (n) => void got.push(n));
  b.last().serve();
  b.ps.remove(evil.qid);
  assert.deepEqual(got, [-1], 'who waits is answered');
  const q = b.query([show(LETTERS)]);
  b.clock.go(STALE_MS);
  assert.deepEqual([b.workers.length, b.workers[0].ended], [2, true]);
  b.all();
  assert.deepEqual(b.listOf(q), [0, 1]);
  assert.equal(evil.stuck, null);
  b.ps.remove(q.qid);
  const c = b.query([show(ONES)]);
  b.all();
  assert.ok(c.task.done);
  assert.equal(b.workers.length, 2);
});

test('pattern search: a worker that dies is replaced; twice in a row the query is stopped', () => {
  const b = bench();
  b.push(['1', '2']);
  const q = b.query([show(ONES)]);
  b.last().ready();
  b.last().die();
  b.all();
  assert.deepEqual(b.listOf(q), [0]);
  b.push(['11']);
  b.last().die();
  b.last().ready();
  b.last().die();
  assert.equal(q.stuck?.line, '11');
});

test('pattern search: without another worker it runs here, line by line, until a line takes too long', () => {
  const b = bench({ spawn: null });
  b.push(lines(0, 5000));
  const q = b.query([show(ONES)]);
  assert.equal(q.task.done, false, 'never in the call itself');
  while (b.clock.waiting) b.clock.go(1);
  assert.ok(q.task.done && q.here);
  assert.deepEqual(b.listOf(q), b.brute(show(ONES)));
  b.clock.now = () => (b.clock.t += LOCAL_LINE_MS + 1);
  b.push(['77', '78']);
  b.clock.go(1);
  assert.equal(q.stuck?.line, '77');
  assert.equal(b.workers.length, 0);
});

test('pattern search: closed meanwhile, its worker ends and who waits is answered', () => {
  const b = bench();
  b.push([BAD]);
  const q = b.query([show(EVIL)], true), got: number[] = [];
  b.last().ready();
  b.ps.nearest(q, 0, 1, (n) => void got.push(n));
  b.last().serve();
  const n = b.changes();
  b.ps.dispose();
  b.clock.go(10 * LIMIT);
  assert.deepEqual([got, b.last().ended, b.workers.length, b.clock.waiting, b.changes()], [[-1], true, 1, 0, n]);
});
