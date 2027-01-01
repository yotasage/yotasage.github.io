import test, { after } from 'node:test';
import assert from 'node:assert/strict';

import { fireHoseLine } from '../devices/fireHose';
import { GAP, LineStore, NOTE, SENT } from '../store';
import { LineSplitter } from '../lines';
import { LoggerSet } from '../../logging/logger';
import { SerialClient, type WorkerLike } from '../client';
import type { SourceMirror } from '../mirror';
import { SerialCore } from './core';
import { TAIL_ROWS, type Batch, type Command, type WorkerEvent } from './protocol';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Run after every test, passed or failed, so no device or port keeps the process alive. */
const cleanups: (() => unknown)[] = [];
after(async () => {
  for (const f of cleanups.splice(0)) await Promise.resolve(f()).catch(() => {});
});
async function opened(c: Promise<SerialClient>): Promise<SerialClient> {
  const x = await c;
  cleanups.push(() => x.dispose());
  return x;
}

async function until(what: string, ok: () => boolean, ms = 5000): Promise<void> {
  const t0 = Date.now();
  while (!ok()) {
    if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`);
    await sleep(5);
  }
}

/** A worker stand-in: the core behind a MessageChannel; `frozen` drops every message both ways (a stalled worker). */
function fakeWorker(made: { n: number }): WorkerLike & { frozen: boolean } {
  made.n++;
  const ch = new MessageChannel();
  const core = new SerialCore({ post: (m, t) => ch.port2.postMessage(m, t ?? []), serial: null, local: false });
  ch.port2.onmessage = (e) => core.handle(e.data as Command);
  unref(ch.port1);
  unref(ch.port2);
  const w: WorkerLike & { frozen: boolean } = {
    frozen: false,
    onmessage: null,
    onerror: null,
    postMessage(m, t) {
      if (!w.frozen) ch.port1.postMessage(m, t ?? []);
    },
    terminate() {
      core.handle({ type: 'dispose', req: -1 });
      unref(setTimeout(() => {
        ch.port1.close();
        ch.port2.close();
      }, 50));
    },
  };
  ch.port1.onmessage = (e) => {
    if (!w.frozen) w.onmessage?.(e);
  };
  return w;
}

function unref(x: unknown): void {
  (x as { unref?: () => void }).unref?.();
}

const noCore = () => Promise.reject(new Error('no page core in this test'));

/** Every row of the mirror, fetched with want() where it is not held; returns their texts. */
async function allRows(m: SourceMirror): Promise<string[]> {
  m.want(m.first, m.end);
  await until('rows', () => {
    for (let n = m.first; n < m.end; n++) if (!m.has(n)) return false;
    return true;
  });
  const out: string[] = [];
  for (let n = m.first; n < m.end; n++) out.push(m.text(n));
  return out;
}

test('core: one batch until the ack, then everything since (rows of the newest lines, flags of the rest)', { timeout: 30_000 }, async () => {
  const posts: WorkerEvent[] = [];
  const core = new SerialCore({ post: (m) => posts.push(m), serial: null, local: false });
  cleanups.push(() => core.handle({ type: 'dispose', req: 99 }));
  core.handle({ type: 'init', journal: false });
  await until('ready', () => posts.some((p) => p.type === 'ready'));
  core.handle({ type: 'open', req: 1, id: 'h', spec: { kind: 'device', device: 'fire-hose' } });
  await until('first batch', () => posts.some((p) => p.type === 'batch'));
  await sleep(400);
  const batches = () => posts.filter((p): p is Batch => p.type === 'batch');
  assert.equal(batches().length, 1, 'no second batch before the ack');
  const b1 = batches()[0].sources[0];
  core.handle({ type: 'ack', seq: 1 });
  await until('second batch', () => batches().length === 2);
  const b2 = batches()[1].sources[0];
  assert.ok(b2.end - b1.end > TAIL_ROWS, `${b2.end - b1.end} new lines`);
  assert.equal(b2.rows!.base + b2.rows!.count, b2.end);
  assert.equal(b2.rows!.count, TAIL_ROWS);
  assert.equal(b2.flags!.from, b1.end);
  assert.equal(b2.flags!.from + b2.flags!.data.length, b2.rows!.base);
  core.handle({ type: 'dispose', req: 2 });
  await until('disposed', () => posts.some((p) => p.type === 'reply' && p.req === 2));
});

test('core: DTR, RTS and a break on a silent source each reach the page in a batch at once (D124)', { timeout: 30_000 }, async () => {
  const posts: WorkerEvent[] = [];
  const core = new SerialCore({
    post: (m) => {
      posts.push(m);
      // the page acks every batch as soon as it has it
      if (m.type === 'batch') queueMicrotask(() => core.handle({ type: 'ack', seq: m.seq }));
    },
    serial: null,
    local: false,
  });
  cleanups.push(() => core.handle({ type: 'dispose', req: 99 }));
  core.handle({ type: 'init', journal: false });
  await until('ready', () => posts.some((p) => p.type === 'ready'));
  const lab = () => posts.flatMap((p) => (p.type === 'batch' ? p.sources.filter((x) => x.id === 'lab') : []));
  const replied = (req: number) => posts.some((p) => p.type === 'reply' && p.req === req);
  core.handle({ type: 'open', req: 1, id: 'lab', spec: { kind: 'device', device: 'lab-board' } });
  await until('open', () => replied(1));
  await until('help text', () => lab().some((b) => b.end > 0));
  assert.equal(lab().at(-1)!.counters.dtr, true);

  // DTR off: the lab board writes nothing more, yet the page hears DTR off at once
  // (T2: how soon, in ms, is in core.timing.test.ts. Here each wait is for the batch itself, and its limit only ends
  // the test when none comes: on a silent source a change that waited for the next data would never arrive.)
  let n = lab().length;
  core.handle({ type: 'signals', req: 2, id: 'lab', dtr: false });
  await until('DTR off in a batch', () => lab().slice(n).some((b) => b.counters.dtr === false));
  await until('reply', () => replied(2));
  await sleep(1300);
  const end = lab().at(-1)!.end;
  n = lab().length;
  await sleep(1200);
  assert.equal(lab().length, n, 'the source is silent: no batch without a change');
  assert.equal(lab().at(-1)!.end, end);

  // RTS off on the silent source
  core.handle({ type: 'signals', req: 3, id: 'lab', rts: false });
  await until('RTS off in a batch', () => lab().slice(n).some((b) => b.counters.rts === false && b.counters.dtr === false));
  await until('reply', () => replied(3));

  // a break of 200 ms: on, then off, each in a batch, with no new data
  n = lab().length;
  core.handle({ type: 'break', req: 4, id: 'lab', ms: 200 });
  await until('break on in a batch', () => lab().slice(n).some((b) => b.counters.brk === true));
  await until('break done', () => replied(4));
  await until('break off in a batch', () => lab().at(-1)!.counters.brk === false);
  assert.equal(lab().at(-1)!.end, end, 'no new line');

  core.handle({ type: 'dispose', req: 5 });
  await until('disposed', () => replied(5));
});

test('client: the first 12 000 lines of the fire hose arrive whole, find and values follow it', { timeout: 30_000 }, async () => {
  const made = { n: 0 };
  const c = await opened(SerialClient.open({ spawn: () => fakeWorker(made), loadCore: noCore, journal: false }));
  assert.equal(c.kind, 'worker');
  assert.equal(c.storage, 'off');
  const key = await c.addLogger({ name: 'seq', format: 'csv', captures: [{ kind: 'regex', pattern: String.raw`^(?<seq>\d+) ` }], columns: ['seq'] });
  const m = await c.openSource('h', { kind: 'device', device: 'fire-hose' });
  const q = c.find('h', { text: String.raw`^\d{9}[05] `, regex: true });
  // Waits for the lines and the batches themselves, not for 1.2 s (T2: what the hose gives in 1.2 s, and how long
  // the page takes over a batch, are in core.timing.test.ts).
  // (the find has batches of its own, so the values are waited for too)
  await until('over 12 000 lines in over 20 batches, and 10 values', () => m.size > 12_000 && c.recv.batches > 20 && (c.values.get(key)?.count ?? 0) > 10, 20_000);
  await c.closeSource('h');
  await until('closed', () => m.state.kind === 'closed');
  const texts = await allRows(m);
  assert.ok(texts.length > 12_000, `${texts.length} lines`);
  for (let n = 0; n < texts.length; n++) if (texts[n] !== fireHoseLine(n)) assert.fail(`line ${n}: ${texts[n]}`);
  await until('find done', () => q.done && q.total === m.size);
  const want: number[] = [];
  for (let n = 0; n < texts.length; n++) if (n % 5 === 0) want.push(n);
  assert.deepEqual(q.list.toArray(), want);
  assert.equal(await c.nearest(q, 7, 1), 10);
  assert.equal(await c.nearest(q, 7, -1), 5);
  const v = c.values.get(key)!;
  assert.ok(v && v.count > 10, 'a value per batch');
  assert.equal(v.nums[0], texts.length - 1, 'the latest value is the last line');
  // BL624: each column's own newest text and its time come with the batch
  assert.deepEqual([v.last, v.lastTimes], [[v.texts[0]], [v.time]]);
  const info = c.loggers.find((l) => l.key === key)!;
  assert.equal(info.records, texts.length);
  assert.ok(c.recv.batches > 20, `${c.recv.batches} batches`);
  await c.dispose();
});

test('client: send with echo, notes, bookmarks and a filter on the command console', { timeout: 30_000 }, async () => {
  const made = { n: 0 };
  const c = await opened(SerialClient.open({ spawn: () => fakeWorker(made), loadCore: noCore, journal: false }));
  const m = await c.openSource('c', { kind: 'device', device: 'command-console' });
  await c.send('c', 'echo hello there\n');
  await until('reply', () => m.size >= 2 && m.has(1));
  assert.equal(m.text(0), 'echo hello there');
  assert.ok(m.flags(0) & SENT);
  assert.equal(m.text(1), 'hello there');
  c.note('c', 'a note');
  await until('note', () => m.size >= 3 && m.has(2));
  assert.ok(m.flags(2) & NOTE);
  c.setFlag('c', 1, 1, true);
  assert.equal(m.findFlag(0, 1, 1), 1);
  const f = c.filter('c', [{ query: { text: 'hello' }, mode: 'show' }]);
  await until('filter', () => f.done && f.version > 0);
  assert.deepEqual(f.list.toArray(), [0, 1]);
  await assert.rejects(c.addLogger({ name: 'bad', format: 'csv', captures: [{ kind: 'regex', pattern: '(' }] }), SyntaxError);
  await c.dispose();
});

test('watchdog: a silent worker is called stalled; restart brings sources, loggers and a gap line back', { timeout: 30_000 }, async () => {
  const made = { n: 0 };
  let current: (WorkerLike & { frozen: boolean }) | null = null;
  const c = await opened(SerialClient.open({
    spawn: () => (current = fakeWorker(made)), loadCore: noCore, journal: false, pingMs: 50, watchdogMs: 300,
  }));
  const raw = await c.addLogger({ name: 'raw', format: 'raw' });
  const rx = await c.addLogger({ name: 'temp', format: 'csv', captures: [{ kind: 'regex', pattern: String.raw`T1 (?<t>[\d.]+) C` }] });
  // BL666: label=value pairs that read only the lines a regex takes; and plain pairs
  const lines = await c.addLogger({ name: 'lines', format: 'csv', captures: [{ kind: 'values', names: ['a'], lines: [{ kind: 'include', text: 'a=\\d', regex: true }] }] });
  const pairs = await c.addLogger({ name: 'pairs', format: 'csv', captures: [{ kind: 'values', names: ['a'] }] });
  const m = await c.openSource('lab', { kind: 'device', device: 'lab-board' });
  await until('help text', () => m.size > 5);
  // BL857 (D734): this worker can make no other, so a pattern that could run away runs in it
  const risky = c.find('lab', { text: 'T1 \\d+', regex: true }), plain = c.find('lab', { text: 'T1' });
  await until('both searched', () => risky.here && risky.done && plain.done);
  assert.equal(plain.here, false);
  let stalledAfter = -1;
  c.on('stall', () => (stalledAfter = Date.now() - t0));
  const t0 = Date.now();
  current!.frozen = true;
  // How soon (within 2 s) is in core.timing.test.ts (T2); here the wait is for the stall itself.
  await until('stall', () => stalledAfter >= 0, 20_000);
  let restarted = -1;
  c.on('restart', (ms) => (restarted = ms));
  await c.restart();
  assert.equal(made.n, 2);
  assert.ok(restarted >= 300);
  await until('lines again', () => m.size > 3 && m.has(0));
  assert.match(m.text(0), /^No lines were read for [\d.]+ s: the worker stopped answering and was restarted\.$/);
  assert.equal(m.flags(0) & (NOTE | GAP), NOTE | GAP);
  await until('logger infos', () => c.loggers.find((l) => l.key === rx)?.pause?.kind === 'restart');
  const byKey = new Map(c.loggers.map((l) => [l.key, l]));
  assert.equal(byKey.get(raw)!.state, 'running');
  assert.equal(byKey.get(rx)!.state, 'paused');
  assert.equal(byKey.get(rx)!.pause!.kind, 'restart');
  assert.deepEqual([byKey.get(lines)!.state, byKey.get(pairs)!.state], ['paused', 'running'], 'held when a regex of its own may have stopped the worker');
  assert.deepEqual([risky.stuck?.n, risky.stuck?.line, risky.stuck?.ms, plain.stuck], [-1, '', restarted, null], 'the find that may have done it is held, the plain one is not');
  await until('the plain find again', () => plain.list.length > 0);
  assert.equal(risky.list.length, 0);
  const again = c.find('lab', { text: 'T1 \\d+', regex: true });
  await until('turned on again', () => again.list.length > 0 && again.stuck === null);
  await c.dispose();
});

test('page core: without a worker the same core runs on the page', { timeout: 30_000 }, async () => {
  const c = await opened(SerialClient.open({ spawn: () => { throw new Error('no workers here'); }, loadCore: async () => SerialCore, journal: false }));
  assert.equal(c.kind, 'local');
  const m = await c.openSource('w', { kind: 'device', device: 'weather-station' });
  await until('a line', () => m.size >= 1 && m.has(0), 4000);
  assert.match(m.text(0), /temp=/);
  await c.dispose();
});

test('core: a slow journal write does not pause a logger (D45 times the rule, not the sink)', { timeout: 30_000 }, () => {
  // T2: the time checks read a clock that only the sink moves (60 ms a write), so nothing here depends on how long
  // real work takes: were the sink's time counted as the rule's, the logger would be paused (the limit is 50 ms).
  let c = 0;
  const sink = { open() {}, write() { c += 60; }, close() {} };
  const set = new LoggerSet({ sink, cpu: () => c });
  const lg = set.add({ name: 'slow', format: 'text' });
  const store = new LineStore();
  const sp = new LineSplitter(store, { lineEnd: 'lf' });
  const enc = new TextEncoder();
  for (let i = 0; i < 12; i++) {
    const n0 = store.end;
    sp.push(enc.encode(`line ${i}\n`), 1000 + i * 100);
    set.lines(store, n0, store.end);
  }
  assert.equal(lg.state, 'running', JSON.stringify(lg.pause));
  assert.equal(lg.lines, 12);
  assert.ok(c >= 12 * 60, `the sink was written ${c / 60} times`);
});
