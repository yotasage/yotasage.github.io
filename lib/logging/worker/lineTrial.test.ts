// The capture builder's lines tried in a worker (BL854, lineTrialClient.ts), with a counted clock and a worker that
// answers when a test says so: no limit on real time anywhere.
import test from 'node:test';
import assert from 'node:assert/strict';

import { capturesOf, createCapture } from '../capture';
import { lineRunner, markerOf } from '../page/captureBuild';
import { regexColumns, type ListCapture } from '../page/captureList';
import { MARK_CHARS, markLines } from '../page/loggerPreview';
import { lineServer, type LineAnswer, type LineReply, type LineRequest } from './lineTrial';
import { GRACE_MS, LineTrial, LOCAL_LINE_MS, SLOW_MS, STALE_MS, START_MS, type TrialTimers } from './lineTrialClient';
import type { TrialWorkerLike } from './trialClient';

const LIMIT = 1000;

class Clock implements TrialTimers {
  t = 0;
  private id = 0;
  private readonly list = new Map<number, { at: number; fn: () => void }>();
  now = (): number => this.t;
  set = (fn: () => void, ms: number): number => {
    this.list.set(++this.id, { at: this.t + ms, fn });
    return this.id;
  };
  clear = (h: unknown): void => void this.list.delete(h as number);
  get waiting(): number {
    return this.list.size;
  }
  /** Goes on `ms`, running what falls due in order. */
  go(ms: number): void {
    const end = this.t + ms;
    for (;;) {
      const next = [...this.list].filter(([, x]) => x.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (!next) break;
      this.list.delete(next[0]);
      this.t = Math.max(this.t, next[1].at);
      next[1].fn();
    }
    this.t = Math.max(this.t, end);
  }
}

interface Fake extends TrialWorkerLike {
  ended: boolean;
  got: LineRequest[];
  /** Serves the oldest request; on a line `hangs` names it stops for good, as a runaway exec does. */
  serve(): void;
  ready(): void;
}

function bench(o: { hangs?: (text: string) => boolean } = {}) {
  const clock = new Clock();
  const workers: Fake[] = [];
  const spawn = (): Fake => {
    const queue: LineRequest[] = [];
    let hung = false;
    const say = (m: LineReply): void => {
      if (!w.ended) w.onmessage?.({ data: m } as MessageEvent);
    };
    let out: LineReply[] = [];
    const server = lineServer((m) => void out.push(m));
    const w: Fake = {
      ended: false, got: [], onmessage: null, onerror: null,
      postMessage: (m) => {
        w.got.push(m as LineRequest);
        queue.push(m as LineRequest);
      },
      terminate: () => void (w.ended = true),
      ready: () => say({ type: 'ready' }),
      serve: () => {
        const r = queue.shift();
        if (!r || hung || w.ended) return;
        const all = [...r.marks, ...r.lines], at = all.findIndex((x) => o.hangs?.(x));
        out = [];
        if (at < 0) server(r);
        else {
          hung = true;
          if (r.named) for (let i = 0; i <= at; i++) out.push(i);
        }
        out.forEach(say);
      },
    };
    workers.push(w);
    return w;
  };
  const lt = new LineTrial<{ n: number; text: string }>(spawn, clock, LIMIT);
  const seen: { by: ReadonlyMap<string, LineAnswer>; ns: number[] }[] = [];
  const stuck: [string, number][] = [];
  const slow: boolean[] = [];
  let changes = 0;
  lt.onlines = (by, lines) => void seen.push({ by, ns: lines.map((l) => l.n) });
  lt.onstuck = (line, ms) => void stuck.push([line, ms]);
  lt.onslow = (on) => void slow.push(on);
  lt.onchange = () => void changes++;
  return { lt, clock, workers, seen, stuck, slow, last: () => workers[workers.length - 1], changes: () => changes };
}

const regex = (pattern: string): ListCapture => ({ id: 'c1', kind: 'regex', pattern });
const X = regex('T=(?<t>\\d+)');
const L = (...texts: string[]) => texts.map((text, n) => ({ n, text }));
const BAD = 'x aaaa';
const hangs = (x: string) => x === BAD;

test('line trial: values, places, steps and marks are those the builder’s own code gives', () => {
  const list: ListCapture[] = [
    X,
    { id: 'c2', kind: 'steps', name: 'v', unit: 'C', steps: [{ kind: 'after', text: 'T=' }, { kind: 'number', n: 1 }], mods: [{ kind: 'scale', factor: 2 }] },
    { id: 'c3', kind: 'pairs', values: [{ name: 't', label: 'T' }], lines: [{ kind: 'exclude', text: 'no', regex: true }] },
    { id: 'c4', kind: 'steps', name: '', steps: [] },
  ];
  const lines = ['T=21 H=4', 'nothing', 'T=7', ''];
  for (const c of list) {
    const b = bench();
    b.lt.set(c, 'k');
    b.last().ready();
    b.lt.want(lines);
    b.lt.tryLines(L(...lines), 'T=99 no');
    while (b.last().got.length < 3 && b.seen.length === 0) b.last().serve();
    const run = lineRunner(c), find = markerOf(c);
    for (const x of [...lines, 'T=99 no']) {
      const { steps, ...v } = b.seen[0].by.get(x) as LineAnswer;
      assert.deepEqual(v, run?.run(x) ?? { ok: false, values: [], spans: [] }, `${c.id} ${x}`);
      assert.equal(steps !== null, c.kind === 'steps');
    }
    for (const x of lines) assert.deepEqual(b.lt.at(x), find?.(x) ?? null);
  }
});

test('line trial: a line that runs away after acceptance ends the capture, named, within two limits', () => {
  const b = bench({ hangs });
  b.lt.set(X, 'k', true);
  b.last().ready();
  b.lt.tryLines(L('T=1', 'T=2'));
  b.last().serve();
  assert.deepEqual([...b.seen[0].by].map(([t, a]) => [t, a.values[0].text]), [['T=1', '1'], ['T=2', '2']]);
  b.lt.want(['T=2', 'T=3']);
  b.last().serve();
  assert.deepEqual(b.lt.at('T=3'), [2, 3]);

  b.lt.tryLines(L('T=2', BAD, 'T=4'));
  assert.equal(b.last().got.at(-1)?.named, false, 'a later line costs no message of its own');
  b.last().serve();
  b.clock.go(SLOW_MS);
  assert.deepEqual(b.slow, [true], 'the wait is told');
  b.clock.go(LIMIT - SLOW_MS + GRACE_MS);
  assert.equal(b.workers.length, 2);
  assert.ok(b.workers[0].ended);
  assert.deepEqual(b.stuck, [], 'once more first, with the lines named');
  assert.deepEqual([b.last().got[0].named, b.last().got[0].lines], [true, [BAD, 'T=4']]);
  assert.deepEqual(b.last().got[0].capture, X, 'a new worker gets the capture');
  b.last().ready();
  b.last().serve();
  b.clock.go(LIMIT + GRACE_MS);
  assert.deepEqual(b.stuck, [[BAD, LIMIT + GRACE_MS]]);
  assert.ok(b.workers[1].ended);
  assert.equal(b.slow.at(-1), false);

  // nothing runs any more, and there are no marks
  const n = b.changes();
  assert.equal(b.lt.ready, false);
  assert.equal(b.lt.at('T=3'), null);
  assert.equal(b.lt.was('T=3'), null);
  b.lt.tryLines(L('T=5'));
  b.lt.want(['T=5']);
  b.clock.go(10 * LIMIT);
  assert.deepEqual([b.workers.length, b.seen.length, b.changes(), b.clock.waiting], [2, 1, n, 0]);
  // a new unit is no new try; another pattern is
  b.lt.set({ ...X, columns: [{ name: 't', unit: 'V' }] } as ListCapture, 'k');
  assert.equal(b.lt.ready, false);
  b.lt.set(regex('T=(?<t>.)'), 'k2', true);
  b.lt.tryLines(L('T=5'));
  b.last().ready();
  b.last().serve();
  assert.equal(b.seen.at(-1)?.by.get('T=5')?.values[0].text, '5');
});

test('line trial: a typed pattern that runs away on its first lines is named after one limit', () => {
  const b = bench({ hangs });
  b.lt.set(X, 'k', true);
  b.last().ready();
  b.lt.tryLines(L('T=1', BAD));
  b.last().serve();
  b.clock.go(LIMIT + GRACE_MS);
  assert.deepEqual(b.stuck, [[BAD, LIMIT + GRACE_MS]]);
  assert.equal(b.workers.length, 1);
});

test('line trial: an answer that is there when the page wakes up is taken, and a hiccup condemns nothing', () => {
  const b = bench();
  b.lt.set(X, 'k');
  b.last().ready();
  b.lt.tryLines(L('T=1'));
  b.clock.go(LIMIT + GRACE_MS - 1); // the limit has passed while the page stood still; then the message comes
  b.last().serve();
  assert.equal(b.seen.length, 1);
  b.lt.tryLines(L('T=2'));
  b.clock.go(LIMIT + GRACE_MS);
  b.last().ready();
  b.last().serve(); // the second try gets through
  assert.equal(b.seen.at(-1)?.by.get('T=2')?.values[0].text, '2');
  assert.deepEqual(b.stuck, []);
});

test('line trial: a pattern changed while lines are tried drops the old answers and ends only a worker that holds on', () => {
  const b = bench({ hangs });
  b.lt.set(X, 'k');
  b.last().ready();
  b.lt.want(['T=12']);
  b.last().serve();
  b.lt.tryLines(L('T=12'));
  b.lt.set(regex('T=\\d(?<t>\\d)'), 'k2');
  b.lt.tryLines(L('T=12'));
  assert.equal(b.lt.at('T=12'), undefined);
  assert.deepEqual(b.lt.was('T=12'), [2, 4], 'the old marks are there to draw meanwhile');
  b.last().serve(); // the old pattern's answer
  assert.equal(b.seen.length, 0);
  b.last().serve();
  assert.equal(b.seen[0].by.get('T=12')?.values[0].text, '2');
  assert.equal(b.workers.length, 1);

  // a typed pattern takes no marks over; and one that holds the worker is ended soon
  b.lt.want(['T=12']);
  b.last().serve();
  b.lt.tryLines(L(BAD));
  b.last().serve();
  b.lt.set(X, 'k3', true);
  assert.equal(b.lt.was('T=12'), null);
  b.lt.tryLines(L('T=3'));
  b.clock.go(STALE_MS);
  assert.ok(b.workers[0].ended);
  b.last().ready();
  b.last().serve();
  assert.equal(b.seen.at(-1)?.by.get('T=3')?.values[0].text, '3');
  assert.deepEqual(b.stuck, []);
  // the same pattern with another unit keeps the marks it has
  b.lt.want(['T=3']);
  b.last().serve();
  b.lt.set({ ...X, columns: [{ name: 't', unit: 'V' }] } as ListCapture, 'k3', true);
  assert.deepEqual(b.lt.at('T=3'), [2, 3]);
});

test('line trial: lines that arrive faster than they are tried are left out, not queued, and none is sent twice', () => {
  const b = bench();
  b.lt.set(X, 'k');
  b.last().ready();
  b.lt.want(['T=0']);
  for (let i = 1; i <= 100; i++) b.lt.want([`T=${i}`, `T=${i + 1}`, 'T=7', 'T=7']);
  b.lt.tryLines(L('T=7', 'T=8'));
  b.lt.tryLines(L('T=8', 'T=9'));
  assert.equal(b.last().got.length, 1, 'one request at a time');
  b.last().serve();
  assert.deepEqual([b.last().got[1].marks, b.last().got[1].lines], [['T=100', 'T=101', 'T=7'], ['T=8', 'T=9']]);
  b.last().serve();
  assert.deepEqual(b.seen.map((s) => s.ns), [[0, 1]]);
  assert.equal(b.lt.sent, 6);
  b.lt.want(['T=100', 'T=7']);
  b.lt.tryLines(L('T=8', 'T=9'));
  assert.equal(b.last().got.length, 2, 'known lines are not sent');
  assert.equal(b.seen.length, 2);
  b.lt.tryLines(L('T=9', 'T=10'));
  assert.deepEqual(b.last().got[2].lines, ['T=10']);
  b.last().serve();
  assert.deepEqual([...(b.seen.at(-1)?.by.keys() ?? [])], ['T=9', 'T=10'], 'lines gone by are let go');
  // the marks kept stay bounded, and those in use stay
  for (let i = 0; i < 3000; i += 50) {
    b.lt.want(Array.from({ length: 50 }, (_, k) => `T=1${i + k}`));
    b.last().serve();
    assert.notEqual(b.lt.at('T=100'), undefined);
  }
  assert.equal(b.lt.at('T=10'), undefined);
});

test('line trial: a worker that dies is replaced once; the second time in a row its lines are given up', () => {
  const b = bench();
  const die = () => b.last().onerror?.({ message: 'gone', preventDefault() {} } as ErrorEvent);
  b.lt.set(X, 'k');
  b.last().ready();
  b.lt.tryLines(L('T=1'));
  die();
  assert.equal(b.workers.length, 2);
  b.last().ready();
  b.last().serve();
  assert.equal(b.seen.length, 1);
  b.lt.tryLines(L('T=2'));
  die();
  b.last().ready();
  die();
  assert.equal(b.lt.broken, null, 'the page does not take over what ends workers');
  assert.deepEqual(b.stuck.map(([l]) => l), ['T=2']);
});

test('line trial: without a worker the lines run on the page in short turns, and the first slow one ends it', () => {
  for (const how of ['none', 'throws', 'fails', 'silent']) {
    const clock = new Clock();
    let w: TrialWorkerLike | null = null;
    const spawn = how === 'none' ? null : (): TrialWorkerLike => {
      if (how === 'throws') throw new Error('blocked');
      return (w = { postMessage: () => undefined, terminate: () => undefined, onmessage: null, onerror: null });
    };
    // each look at the clock takes 5 ms; after `slowFrom` one line takes longer than a line may
    let slowFrom = Infinity;
    const tm: TrialTimers = { set: clock.set, clear: clock.clear, now: () => (clock.t += clock.t > slowFrom ? LOCAL_LINE_MS + 1 : 5) };
    const lt = new LineTrial(spawn, tm, LIMIT);
    const seen: ReadonlyMap<string, LineAnswer>[] = [], stuck: string[] = [];
    lt.onlines = (by) => void seen.push(by);
    lt.onstuck = (line) => void stuck.push(line);
    lt.set(X, 'k', true);
    lt.tryLines(L(...Array.from({ length: 9 }, (_, i) => `T=${i}`)));
    assert.equal(seen.length, 0, 'never in the call itself');
    if (how === 'fails') (w as unknown as TrialWorkerLike).onerror?.({ message: 'no script', preventDefault() {} } as ErrorEvent);
    if (how === 'silent') clock.go(START_MS);
    let turns = 0;
    while (seen.length === 0 && turns < 20) {
      clock.go(1);
      turns++;
    }
    assert.ok(lt.broken, how);
    assert.ok(turns > 1, `${how}: more than one turn`);
    assert.equal(seen[0].get('T=8')?.values[0].text, '8');
    lt.want(['T=1', 'T=2']);
    clock.go(20);
    assert.deepEqual(lt.at('T=2'), [2, 3]);
    slowFrom = 0;
    lt.tryLines(L('T=77', 'T=78'));
    clock.go(500);
    assert.deepEqual(stuck, ['T=77'], how);
    assert.equal(lt.ready, false);
    lt.dispose();
  }
});

test('line trial: a builder closed meanwhile ends its worker and hears nothing more', () => {
  const b = bench({ hangs });
  b.lt.set(X, 'k');
  b.last().ready();
  b.lt.tryLines(L('T=1'));
  const w = b.last();
  b.lt.dispose();
  w.serve();
  b.clock.go(5 * LIMIT);
  assert.ok(w.ended);
  assert.deepEqual([b.seen.length, b.stuck.length, b.workers.length, b.clock.waiting], [0, 0, 1, 0]);
  b.lt.set(X, 'k2');
  b.lt.tryLines(L('T=1'));
  assert.equal(b.workers.length, 1);

  // hidden and shown again: a new worker, and what is known stays
  const c = bench();
  c.lt.set(X, 'k');
  c.last().ready();
  c.lt.want(['T=1']);
  c.last().serve();
  c.lt.rest();
  assert.ok(c.workers[0].ended);
  assert.deepEqual(c.lt.at('T=1'), [2, 3]);
  c.lt.tryLines(L('T=2'));
  c.last().ready();
  c.last().serve();
  assert.deepEqual([c.workers.length, c.seen.length], [2, 1]);
});

test('a pattern is never run on an empty text to count its groups (BL854)', () => {
  // run on no text at all, this takes 2^40 steps: with that the test never ends
  const pattern = '(?<v>a*|b*){40}c(d)';
  assert.deepEqual(regexColumns(pattern).map((x) => [x.name, x.group]), [['v', 1]]);
  assert.deepEqual(createCapture({ kind: 'regex', pattern }).columns.map((x) => x.name), ['v']);
});

test('the logger preview marks a long line by searching all of it, as it was tried (BL854)', () => {
  const spec = { name: 'm', format: 'csv' as const, captures: [{ kind: 'regex' as const, pattern: 'x(?<n>.*)(?<end>~)' }, { kind: 'regex' as const, pattern: '(?<late>~)' }] };
  assert.equal(capturesOf(spec).length, 2);
  const text = `x${'a'.repeat(400)}~`;
  const [m] = markLines(spec, [{ text, time: 0, flags: 0 }]);
  assert.equal(m.text.length, MARK_CHARS);
  assert.deepEqual(m.match, [0, MARK_CHARS], 'it matches, though its end is past what is shown');
  assert.deepEqual(m.groups, [{ name: 'n', start: 1, end: MARK_CHARS }]);
});
