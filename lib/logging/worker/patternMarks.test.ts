// The patterns of a find and of the colour rules on the lines a page shows (BL856, BL858, patternMarks.ts), with a counted
// clock and workers that answer when a test says so: no limit on real time anywhere.
import test from 'node:test';
import assert from 'node:assert/strict';

import { GRACE_MS, LOCAL_LINE_MS, SLOW_MS } from './guard';
import { Clock, fakeWorkers } from './guardFixture';
import { lineServer, PatternRunning, RUNAWAY_MS, STALL_MS, type LineDone, type LinePattern, type LineRequest } from './lineTrial';
import { PatternMarks } from './patternMarks';

const LIMIT = 1000, OVER = LIMIT + GRACE_MS;
const BAD = 'x aaaa';
const p = (source: string, whole = false, flags = 'g'): LinePattern => ({ source, flags, whole });
const DIGITS = p('\\d+'), WORDS = p('[a-z]+'), LINE = p('T.*=', true), EVIL = p('x(a+)+~');

/** `evil`: on BAD the pattern EVIL never ends, wherever it is in the list. */
function bench() {
  const clock = new Clock();
  let list: readonly (LinePattern | null)[] = [];
  const f = fakeWorkers<LineRequest, LineDone>(lineServer, (r) => {
    if (r.work?.kind === 'patterns') list = r.work.list;
    const at = r.marks.indexOf(BAD), part = list.findIndex((x) => x?.source === EVIL.source);
    return at < 0 || part < 0 ? -1 : at * list.length + part;
  });
  const pm = new PatternMarks(f.spawn, clock, LIMIT);
  const stuck: [number, string, number][] = [];
  pm.onstuck = (part, line, ms) => void stuck.push([part, line, ms]);
  f.last().ready();
  return { clock, pm, stuck, ...f };
}

test('pattern marks: each pattern’s matches on a line, by the pattern’s place, as the page found them itself', () => {
  const b = bench();
  b.pm.set([DIGITS, null, LINE, p('q*')]);
  const t = b.pm.tap();
  assert.equal(t.at('T 12 = 345'), undefined);
  t.want(['T 12 = 345', 'none', 'T 12 = 345']);
  assert.deepEqual(b.last().got[0].marks, ['T 12 = 345', 'none']);
  b.last().serve();
  assert.deepEqual(t.at('T 12 = 345'), [0, 2, 4, 0, 7, 10, 2, 0, 10], 'empty matches are none');
  assert.equal(t.at('none'), null);
  t.want(['T 12 = 345', 'none']);
  assert.equal(b.last().got.length, 1, 'known lines are not sent again');
});

test('pattern marks: a line that runs away after acceptance names its pattern, and the others go on without it', () => {
  const b = bench();
  b.pm.set([DIGITS, EVIL]);
  const t = b.pm.tap();
  t.want(['a 1']);
  b.last().serve();
  t.want(['a 2', BAD]);
  assert.equal(b.last().got.at(-1)?.named, false);
  b.last().serve();
  b.clock.go(OVER);
  assert.deepEqual([b.workers.length, b.workers[0].ended, b.stuck.length], [2, true, 0], 'once more, named');
  b.last().ready();
  b.last().serve();
  b.pm.onstuck = (part, line, ms) => {
    b.stuck.push([part, line, ms]);
    b.pm.set([DIGITS, null], true); // what the colour rules do
  };
  b.clock.go(OVER);
  assert.deepEqual(b.stuck, [[1, BAD, OVER]]);
  assert.deepEqual(t.was('a 1'), [0, 2, 3], 'the other pattern’s marks stay until the new ones come');
  t.want(['a 1', BAD, 'x 7']);
  b.last().ready();
  b.last().serve();
  assert.deepEqual([t.at('a 1'), t.at(BAD), t.at('x 7')], [[0, 2, 3], null, [0, 2, 3]]);
  assert.equal(b.clock.waiting, 0);
  // the last pattern gone: no worker stays, and nothing is sent
  b.pm.set([null, null]);
  assert.ok(b.last().ended);
  t.want(['y 8']);
  assert.deepEqual([b.workers.length, t.at('y 8')], [3, null]);
});

test('pattern marks: the limit is each line’s, so many slow lines condemn nothing', () => {
  const b = bench();
  b.pm.set([WORDS]);
  const t = b.pm.tap();
  const lines = Array.from({ length: 20 }, (_, i) => `w${i}`);
  t.want(lines);
  const w = b.last();
  for (let i = 0; i < lines.length; i++) {
    w.onmessage?.({ data: i } as MessageEvent);
    b.clock.go(LIMIT - SLOW_MS);
  }
  assert.ok(b.clock.t > 10 * LIMIT);
  assert.deepEqual([b.workers.length, b.stuck.length], [1, 0]);
  w.serve();
  assert.deepEqual(t.at('w3'), [0, 0, 1]);
});

test('pattern marks: patterns changed while they are tried drop the old answers; moved ones take their marks along', () => {
  const b = bench();
  b.pm.set([DIGITS, WORDS]);
  const t = b.pm.tap();
  let heard = 0;
  t.onchange = () => void heard++;
  t.want(['ab 12']);
  b.last().serve();
  assert.equal(heard, 1);
  assert.deepEqual(t.at('ab 12'), [0, 3, 5, 1, 0, 2]);
  b.pm.set([LINE, WORDS, DIGITS]);
  assert.equal(t.at('ab 12'), undefined);
  assert.deepEqual(t.was('ab 12'), [2, 3, 5, 1, 0, 2]);
  t.want(['ab 12']);
  b.pm.set([WORDS]); // before the answer
  assert.equal(t.at('ab 12'), undefined);
  t.want(['ab 12']);
  while (b.last().serve());
  assert.deepEqual(t.at('ab 12'), [0, 0, 2]);
  // the same patterns again change nothing
  const n = b.last().got.length;
  b.pm.set([WORDS]);
  assert.deepEqual([t.at('ab 12'), b.last().got.length], [[0, 0, 2], n]);
  assert.equal(b.workers.length, 1);
});

test('pattern marks: two views ask for their own lines; lines faster than they are tried are left out', () => {
  const b = bench();
  b.pm.set([DIGITS]);
  const a = b.pm.tap(), c = b.pm.tap();
  a.want(['1']);
  for (let i = 2; i < 50; i++) a.want([`${i}`]);
  c.want(['c 1']);
  b.last().serve();
  assert.deepEqual(b.last().got[1].marks, ['49', 'c 1'], 'the newest wish of each');
  b.last().serve();
  assert.deepEqual([a.at('c 1'), c.at('49')], [[0, 2, 3], [0, 0, 2]]);
  a.want(['50']);
  c.end();
  b.last().serve();
  a.want(['51']);
  b.last().serve();
  assert.deepEqual(b.last().got.at(-1)?.marks, ['51'], 'a view that is gone asks for nothing');
  assert.equal(b.last().got.length, 4);
});

test('pattern marks: a worker that dies is replaced; twice in a row its first line’s pattern is given up', () => {
  const b = bench();
  b.pm.set([DIGITS, WORDS]);
  const t = b.pm.tap();
  t.want(['a 1']);
  b.last().die();
  assert.equal(b.workers.length, 2);
  b.last().ready();
  b.last().serve();
  assert.deepEqual(t.at('a 1'), [0, 2, 3, 1, 0, 1]);
  t.want(['a 2']);
  b.last().die();
  b.last().ready();
  b.last().die();
  assert.deepEqual(b.stuck.map((s) => s.slice(0, 2)), [[0, 'a 2']]);
});

test('pattern marks: closed meanwhile, nothing is heard and no worker stays', () => {
  const b = bench();
  b.pm.set([EVIL]);
  const t = b.pm.tap();
  let heard = 0;
  t.onchange = () => void heard++;
  t.want([BAD]);
  b.last().serve();
  b.pm.dispose();
  b.clock.go(10 * LIMIT);
  assert.deepEqual([b.workers.length, b.last().ended, b.stuck.length, heard, b.clock.waiting], [1, true, 0, 0, 0]);
});

test('pattern marks: without workers the lines run on the page in turns, and the pattern that took too long is named', () => {
  const clock = new Clock();
  // the second pattern's search of a line with "slow" in it takes long: the looks at the clock are one at the start, then one before each pattern
  let text = '', looks = 0;
  const tm = { set: clock.set, clear: clock.clear, now: () => (text === 'slow' && ++looks === 4 ? (clock.t += LOCAL_LINE_MS + 1) : clock.t) };
  const pm = new PatternMarks(null, tm, LIMIT);
  const stuck: [number, string][] = [];
  pm.onstuck = (part, line) => void stuck.push([part, line]);
  pm.set([DIGITS, WORDS, LINE]);
  const t = pm.tap();
  t.want(['ab 1', 'cd']);
  assert.equal(t.at('cd'), undefined, 'never in the call itself');
  clock.go(1);
  assert.deepEqual(t.at('ab 1'), [0, 3, 4, 1, 0, 2]);
  t.want([(text = 'slow')]);
  clock.go(1);
  assert.deepEqual(stuck, [[1, 'slow']]);
});

// --- when a slow pattern is given up (D721, D727), on a scripted clock ---------------------------------------------------

/** Reads the clock before and after each search: every search takes the next scripted time (ms), then no time at all. */
function judged(n = 1): { run: PatternRunning; next: (...ms: number[]) => void; off: () => number[] } {
  let c = 0, reads = 0;
  const steps: number[] = [], all: number[] = [];
  const run = new PatternRunning({ kind: 'patterns', list: Array.from({ length: n }, (_, i) => p('xy'[i])), judge: true }, () => (reads++ % 2 === 1 ? (c += steps.shift() ?? 0) : c));
  return { run, next: (...ms) => void steps.push(...ms), off: () => (all.push(...(run.slow() ?? [])), all) };
}
const SLOW = STALL_MS + 5;

test('pattern marks (BL703): slow now and then, never twice on one line and never three times in a row, leaves it on', () => {
  const j = judged();
  for (let i = 0; i <= 300; i++) {
    j.next(i % 3 === 1 ? 0 : SLOW);
    assert.deepEqual(j.run.marks(`x ${i}`), [0, 0, 1], `line ${i}`);
  }
  assert.deepEqual(j.off(), []);
});

test('pattern marks (BL703): slow again on the same line gives it up, with other lines in between', () => {
  const j = judged();
  j.next(SLOW, 0, 0, 0, SLOW);
  for (const x of ['x heavy', 'x a', 'x b', 'x c']) j.run.marks(x);
  assert.deepEqual(j.off(), []);
  assert.deepEqual(j.run.marks('x heavy'), [0, 0, 1], 'what it found counts');
  assert.deepEqual(j.off(), [0, SLOW]);
  assert.equal(j.run.marks('x a'), null);
  // a quick search of that line in between shows the line was not the reason: the next slow one counts as a first
  const k = judged();
  k.next(SLOW, 0, SLOW, 0);
  for (let i = 0; i < 4; i++) k.run.marks('x heavy');
  assert.deepEqual(k.off(), []);
});

test('pattern marks (BL703): slow three times in a row gives it up, twice does not', () => {
  const j = judged();
  j.next(SLOW, SLOW, 0, SLOW, SLOW);
  for (let i = 0; i < 5; i++) j.run.marks(`x ${i}`);
  assert.deepEqual(j.off(), []);
  j.next(SLOW);
  j.run.marks('x 5');
  assert.deepEqual(j.off(), [0, SLOW]);
});

test('pattern marks (BL703): one search far over gives it up at once, and only that pattern; the page hears it once', () => {
  const j = judged(2);
  j.next(RUNAWAY_MS + 1, 0);
  assert.deepEqual(j.run.marks('xy'), [0, 0, 1, 1, 1, 2]);
  assert.deepEqual(j.off(), [0, RUNAWAY_MS + 1]);
  assert.deepEqual(j.run.marks('xy'), [1, 1, 2]);
  assert.equal(j.run.slow(), undefined);

  const b = bench();
  const slow: number[][] = [];
  b.pm.onslow = (...a) => void slow.push(a);
  b.pm.set([DIGITS, WORDS], true);
  const t = b.pm.tap();
  t.want(['a 1']);
  const id = b.last().got[0].id;
  b.last().onmessage?.({ data: { type: 'done', id, marks: [[0, 2, 3]], lines: [], slow: [1, 260] } } as MessageEvent);
  assert.deepEqual([slow, t.at('a 1')], [[[1, 260]], [0, 2, 3]]);
});
