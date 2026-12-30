// The LogClient by itself, against a real LogHost on an in-memory OPFS and a virtual clock. `Tool` stands for what a
// tool has around the two: numbered calls with their answers, messages that arrive later and as copies, batches when
// the test asks for one, and a worker that can be replaced. The serial monitor's own client and core are not run here;
// their tests (lib/serial/worker/core.test.ts) go through the same class.

import test, { after } from 'node:test';
import assert from 'node:assert/strict';

import { ArraySource } from '../arraySource';
import { FakeTime, MemDir, settle } from '../fakefs';
import type { JournalEntry } from '../journal';
import type { LoggerSpec } from '../logger';
import type { LogRoot } from '../root';
import { BASE, euZone } from '../testbase';
import { LogClient } from './client';
import { LogHost } from './host';
import { OPEN_READ_SLICE } from './openRead';
import { errorOf, type LogBatch, type LogCommand, type StorageEvent } from './protocol';

const ROOT: LogRoot = { opfs: 'client-test', lockPrefix: 'client-test:', idbName: 'client-test', pickerId: 'client-test' };
const hosts: LogHost[] = [];
after(() => {
  for (const h of hosts) h.dispose();
});

const asHandle = (d: MemDir): FileSystemDirectoryHandle => d as unknown as FileSystemDirectoryHandle;
const decode = (b: Uint8Array): string => new TextDecoder().decode(b);

class Tool {
  readonly root = new MemDir('client-test');
  readonly picked = new MemDir('picked');
  readonly time = new FakeTime();
  readonly source = new ArraySource();
  /** The commands as they were posted and their answers as they came, in order. */
  readonly wire: string[] = [];
  /** What the client told, with what it held at that moment. */
  readonly told: string[] = [];
  readonly events: StorageEvent[] = [];
  /** Loggers by name that the next worker refuses, and whether it has a storage. */
  readonly refuse = new Set<string>();
  storage = true;
  /** Runs in the worker after each slice of a read, before the read goes on. */
  onSlice: (() => void) | null = null;
  host!: LogHost;
  private req = 0;
  private readonly calls = new Map<number, { resolve(v: unknown): void; reject(e: Error): void }>();

  readonly client: LogClient = new LogClient({
    next: () => ++this.req,
    post: (cmd) => this.post(cmd),
    call: <T>(cmd: LogCommand & { req: number }) =>
      new Promise<T>((resolve, reject) => {
        this.calls.set(cmd.req, { resolve: resolve as (v: unknown) => void, reject });
        this.post(cmd);
      }),
    loggers: (l) => this.told.push(`loggers ${l.map((x) => `${x.key} ${x.state}`).join(', ')}${this.client.loggers === l ? '' : ' (not held yet)'}`),
    values: (key, t) => this.told.push(`values ${key} ${t.texts.join(' ')}${this.client.values.get(key) === t ? '' : ' (not held yet)'}`),
    storage: (e) => {
      this.told.push(`storage ${e.type}`);
      this.events.push(e);
    },
  });

  static async started(): Promise<Tool> {
    const t = new Tool();
    t.time.now = 1000;
    await t.start();
    return t;
  }

  /** A new worker; the one before is heard no more. */
  async start(): Promise<void> {
    const { time } = this;
    const heard = (f: () => void) => setImmediate(() => {
      if (this.host === host) f();
    });
    const answer = (req: number, f: (c: { resolve(v: unknown): void; reject(e: Error): void }) => void) => heard(() => {
      if (req < 0) return; // a command the test gave the host itself
      const c = this.calls.get(req);
      assert.ok(c, `an answer to ${req}, which nobody asked or which was answered`);
      this.calls.delete(req);
      this.wire.push(`answer ${req}`);
      f(c);
    });
    const fail = (req: number, e: unknown) => answer(req, (c) => c.reject(Object.assign(new Error(errorOf(e).message), { name: errorOf(e).name })));
    this.fail = fail;
    const host = new LogHost({
      root: ROOT,
      open: async () => {
        if (!this.storage) throw new Error('no storage');
        return this.root;
      },
      changed: () => undefined,
      reply: (req, value) => answer(req, (c) => c.resolve(structuredClone(value))),
      fail,
      progress: (req, done, of) => {
        heard(() => this.client.progress({ type: 'readProgress', req, done, of }));
        this.onSlice?.();
      },
      time: { stamp: time.clock, wall: () => BASE + time.now, cpu: () => 0, timer: time.timer, clear: time.clear, zone: euZone() },
    });
    hosts.push(host);
    this.host = host;
    await host.start();
  }

  private fail!: (req: number, e: unknown) => void;

  /** Hands a command over as a worker's core does; a folder handle cannot be copied in Node. */
  private post(cmd: LogCommand): void {
    this.wire.push([cmd.type, 'op' in cmd ? cmd.op : '', 'key' in cmd ? cmd.key : ''].filter((x) => x !== '').join(' '));
    const c = cmd.type === 'folder' ? cmd : structuredClone(cmd);
    const { host } = this;
    setImmediate(() => {
      if (this.host !== host) return;
      try {
        if (c.type === 'logger' && c.op === 'add' && this.refuse.has(c.spec.name)) throw new TypeError(`${c.spec.name} is refused`);
        host.run(c);
      } catch (e) {
        if ('req' in c) this.fail(c.req, e);
      }
    });
  }

  /** What a tool's client does when its worker is taken for stalled: every call is cut off, then a new worker. */
  async restart(ms: number): Promise<string[]> {
    const old = this.host;
    for (const c of this.calls.values()) c.reject(Object.assign(new Error('The worker was restarted.'), { name: 'AbortError' }));
    this.calls.clear();
    await this.start();
    old.dispose();
    this.wire.length = 0;
    return this.client.restore(ms);
  }

  feed(...texts: string[]): void {
    const from = this.source.end;
    for (const t of texts) this.source.add(t, this.time.now, 0);
    if (this.host.active) this.host.lines(this.source, from, this.source.end, 'a');
  }

  /** The news so far, as one batch. */
  batch(): void {
    const b: LogBatch = {};
    this.host.fill(b);
    this.client.apply(structuredClone(b));
  }

  /** Lets handles and copies end (a closed file is let go at the next flush, 100 ms on). */
  async pass(ms: number): Promise<void> {
    for (let left = ms; left > 0; left -= 1000) {
      this.time.advance(Math.min(1000, left));
      await settle();
    }
  }

  /** The host's own entry of a logger's newest file. */
  entry(logger: string): JournalEntry {
    const e = this.host.journal!.entries.filter((x) => x.logger === logger).pop();
    if (!e) throw new Error(`no file of ${logger}`);
    return e;
  }

  states(): [string, string, unknown][] {
    this.batch();
    return this.client.loggers.map((l) => [l.name, l.state, l.pause]);
  }
}

const spec = (name: string, more: Partial<LoggerSpec> = {}): LoggerSpec => ({ name, format: 'text', clockLine: false, time: 'none', ...more });
const temp = (name: string, more: Partial<LoggerSpec> = {}): LoggerSpec =>
  spec(name, { format: 'csv', captures: [{ kind: 'regex', pattern: String.raw`T (?<t>\d+)`, columns: [{ name: 't' }] }], columns: ['t'], ...more });
/** Bytes that differ from slice to slice, so that a slice missing or out of place shows. */
const noise = (n: number, seed = 1): Uint8Array => {
  const b = new Uint8Array(n);
  for (let i = 0, x = seed; i < n; i++) b[i] = (x = (x * 1103515245 + 12345) >>> 0) >>> 16;
  return b;
};
const same = async (b: Blob, want: Uint8Array, what: string) => {
  assert.equal(b.size, want.length, `${what}: size`);
  assert.equal(Buffer.compare(new Uint8Array(await b.arrayBuffer()), want), 0, what);
};

test('log client: loggers get keys of their own, a refused one is not kept, and news is held before it is told', async () => {
  const t = await Tool.started();
  const { client: c } = t;
  await assert.rejects(c.addLogger(temp('bad', { captures: [{ kind: 'regex', pattern: '(', columns: [{ name: 't' }] }] })), { name: 'SyntaxError' });
  const [a, b] = [await c.addLogger(temp('a')), await c.addLogger(temp('b', { start: { kind: 'manual' } }))];
  assert.deepEqual([a, b], [2, 3], 'a key is not given twice, also when its logger was refused');
  t.batch();
  assert.deepEqual(t.told.splice(0), ['loggers 2 running, 3 stopped', 'storage open']);
  t.batch();
  assert.deepEqual(t.told, [], 'a batch without logging news tells nothing');

  t.feed('T 20', 'T 21');
  t.batch();
  assert.deepEqual(t.told.splice(0), ['loggers 2 running, 3 stopped', 'values 2 21']);
  const track = c.values.get(a)!;
  assert.deepEqual([track.time, track.nums, track.last, track.count], [1000, [21], ['21'], 1]);
  t.time.advance(5);
  t.feed('T 22');
  t.batch();
  assert.equal(c.values.get(a), track, 'the same track goes on');
  assert.deepEqual([...track.series(0)[1]], [21, 22]);

  t.told.length = 0;
  await c.logger(b, 'start');
  await c.logger(a, 'stop');
  assert.deepEqual(t.states().map((s) => s[1]), ['stopped', 'running']);
  await assert.rejects(c.logger(9, 'stop'), /There is no logger 9/);
  assert.equal(t.told[0], 'loggers 2 stopped, 3 running');
});

test('log client: a removed logger is gone with its values, and its file has the reason', async () => {
  const t = await Tool.started();
  const { client: c } = t;
  const [a, b] = [await c.addLogger(temp('a')), await c.addLogger(temp('b'))];
  t.feed('T 1');
  t.batch();
  await c.logger(a, 'remove', 'move');
  await c.logger(b, 'remove');
  assert.deepEqual([t.entry('a').reason, t.entry('b').reason], ['move', 'stop']);
  assert.equal(c.values.size, 0);
  assert.deepEqual(t.states(), []);
  assert.deepEqual(await t.restart(10), []);
  assert.deepEqual(t.wire, [], 'and a new worker is not given it');
});

test('log client: destinations, the folder, and a journal file settled or forgotten', async () => {
  const t = await Tool.started();
  const { client: c } = t;
  c.setDest('download');
  const a = await c.addLogger(spec('a'));
  await c.addLogger(spec('b'), 'browser');
  assert.deepEqual([t.entry('a').dest, t.entry('b').dest], ['download', 'browser']);
  await assert.rejects(c.resumeFolder(), /No folder is set/);
  await c.setFolder(asHandle(t.picked));
  c.loggerDest(a, 'folder');
  t.feed('one');
  await c.logger(a, 'stop');
  await t.pass(1000);
  await c.resumeFolder();
  const e = t.entry('a');
  assert.deepEqual([e.dest, e.done], ['folder', true]);
  assert.equal(decode(t.picked.file(e.name).bytes()), 'one\n');
  t.batch();
  assert.ok(t.events.some((x) => x.type === 'joined' && x.target === e.name));

  const b = t.entry('b');
  assert.equal(await c.forgetEntry(b.id), false, 'it is open');
  assert.equal(await c.entryDone('j999999'), false);
  assert.equal(await c.entryDone(b.id, 'mine.txt'), true);
  assert.deepEqual([b.done, b.target], [true, 'mine.txt']);
  await c.logger(2, 'stop');
  await t.pass(1000);
  assert.equal(await c.forgetEntry(b.id), true);
});

test('log client: a new worker gets the loggers one after another, those with a regex held, and then the folder', async () => {
  const t = await Tool.started();
  const { client: c } = t;
  await assert.rejects(c.addLogger(spec('never', { format: 'csv', columns: ['no'] })), /no column/);
  await c.addLogger(spec('plain'), 'browser');
  await c.addLogger(temp('running'));
  await c.addLogger(temp('stopped', { start: { kind: 'manual' } }));
  await c.addLogger(spec('rule', { rule: { steps: [{ kind: 'include', text: 'x', regex: true }] } }));
  await c.addLogger(spec('gone'));
  await c.setFolder(asHandle(t.picked));
  t.batch();
  t.refuse.add('gone');
  assert.deepEqual(await t.restart(1234), ['logger gone: TypeError: gone is refused']);
  assert.deepEqual(t.wire.map((x) => x.replace(/^answer .*/, 'answer')), [
    'logger add 2', 'answer', 'logger add 3', 'answer', 'logger add 4', 'answer', 'logger add 5', 'answer', 'logger add 6', 'answer', 'folder', 'answer',
  ]);
  const held = { kind: 'restart', ms: 1234 };
  assert.deepEqual(t.states(), [['plain', 'running', null], ['running', 'paused', held], ['stopped', 'stopped', null], ['rule', 'paused', held]]);
  assert.equal(t.entry('plain').dest, 'browser', 'its destination came along');

  // once more: the paused ones stay held, a new destination counts, and without storage the folder's failure is told too
  t.refuse.clear();
  c.loggerDest(2, 'folder');
  assert.deepEqual(await t.restart(50), []);
  assert.equal(t.entry('plain').dest, 'folder');
  assert.deepEqual(t.states().map((s) => s[1]), ['running', 'paused', 'stopped', 'paused', 'running']);
  t.storage = false;
  assert.deepEqual(await t.restart(50), ['folder: Error: The browser storage is not available, so there is nothing to copy.']);
  t.storage = true;
  await assert.rejects(c.setFolder(null), /not available/);
  assert.deepEqual(await t.restart(50), []);
  assert.equal(t.wire.filter((x) => x === 'folder').length, 1, 'a folder that could not be taken away is kept');
  await c.setFolder(null);
  await t.restart(50);
  assert.ok(!t.wire.includes('folder'), 'one taken away is not given again');
});

/** While `f` runs, a timer gives up its turn for ten rounds of the event loop, enough for a command and its answer.
 * Node may run a chain of short timers in one go when each step is slow; a worker's messages do get in between them. */
async function turns(f: () => Promise<void>): Promise<void> {
  const real = globalThis.setTimeout;
  const later = (fn: () => void, n = 10): unknown => setImmediate(() => (n > 1 ? later(fn, n - 1) : fn()));
  globalThis.setTimeout = ((fn: () => void) => later(fn)) as unknown as typeof setTimeout;
  try {
    await f();
  } finally {
    globalThis.setTimeout = real;
  }
}

test('log client: an open log is read slice by slice while its logger goes on', () => turns(async () => {
  const t = await Tool.started();
  const { client: c } = t;
  const key = await c.addLogger(spec('raw', { format: 'raw' }));
  const other = await c.addLogger(spec('other'));
  const e = t.entry('raw');
  await settle();
  const empty = await c.readOpen(e.id, () => assert.fail('nothing to tell'));
  assert.deepEqual([empty.blob.size, empty.open], [0, true]);

  const size = 3 * OPEN_READ_SLICE + 1000, data = noise(size);
  t.host.bytes(data, t.time.now, 'a');
  const seen: [number, number][] = [];
  const order: string[] = [];
  const got = await c.readOpen(e.id, (done, of) => {
    seen.push([done, of]);
    order.push(`slice ${seen.length}`);
    // more comes while it is read, and another command has its answer before the read ends
    t.host.bytes(noise(500, 7), t.time.now, 'a');
    if (seen.length === 1) void c.logger(other, 'stop').then(() => order.push('stopped'));
  });
  order.push('read');
  assert.deepEqual(seen, [[OPEN_READ_SLICE, size], [2 * OPEN_READ_SLICE, size], [3 * OPEN_READ_SLICE, size], [size, size]]);
  assert.ok(order.indexOf('stopped') > 0 && order.indexOf('stopped') < order.indexOf('slice 2'), order.join(', '));
  assert.equal(got.open, true);
  await same(got.blob, data, 'the bytes up to the question');
  assert.equal(e.state, 'open');
  assert.equal(t.host.journal!.readable(e), size + 2000, 'nothing the logger wrote meanwhile is lost');

  // two at a time: each gets its own progress and bytes
  const [one, two] = [[] as number[], [] as number[]];
  const both = await Promise.all([c.readOpen(e.id, (d) => one.push(d)), c.readOpen(e.id, (d) => two.push(d))]);
  assert.deepEqual([one.length, two.length], [4, 4]);
  assert.deepEqual(both.map((b) => b.blob.size), [size + 2000, size + 2000]);
  await c.logger(key, 'stop');
}));

test('log client: a log that closes while it is read gives what was asked for, and a closed one all it has', async () => {
  const t = await Tool.started();
  const { client: c } = t;
  const key = await c.addLogger(spec('raw', { format: 'raw' }));
  await settle();
  const e = t.entry('raw');
  const size = OPEN_READ_SLICE + 1000, data = noise(size);
  t.host.bytes(data, t.time.now, 'a');
  let slices = 0;
  t.onSlice = () => {
    slices++;
    t.host.bytes(noise(500, 7), t.time.now, 'a');
    t.host.run({ type: 'logger', req: -1, op: 'stop', key });
    t.time.advance(1000); // the journal closes the file's handle
  };
  const got = await c.readOpen(e.id, () => undefined);
  t.onSlice = null;
  assert.equal(slices, 1, 'the second slice found it closed');
  assert.equal(got.open, false);
  await same(got.blob, data, 'cut where it was asked for');

  await t.pass(1000);
  const all = await c.readOpen(e.id, () => assert.fail('a closed file is handed over at once'));
  assert.deepEqual([all.open, all.blob.size], [false, size + 500]);

  // stopped just now: its handle still locks the file, so the answer waits until it is let go
  const late = await c.addLogger(spec('late', { format: 'raw' }));
  await settle();
  t.host.bytes(noise(10), t.time.now, 'a');
  await c.logger(late, 'stop');
  let answered = false;
  const q = c.readOpen(t.entry('late').id, () => undefined).finally(() => (answered = true));
  await settle();
  assert.equal(answered, false);
  await t.pass(1000);
  assert.equal((await q).blob.size, 10);
  await assert.rejects(c.readOpen('j999999', () => undefined), { message: `j999999 is not in this visit's journal` });
});

test('log client: a restart cuts a read off, and it can be asked for again', async () => {
  const t = await Tool.started();
  const { client: c } = t;
  await c.addLogger(spec('raw', { format: 'raw' }));
  await settle();
  t.host.bytes(noise(3 * OPEN_READ_SLICE), t.time.now, 'a');
  const seen: number[] = [];
  let first!: () => void;
  const begun = new Promise<void>((r) => (first = r));
  const p = c.readOpen(t.entry('raw').id, (d) => {
    seen.push(d);
    first();
  });
  const cut = assert.rejects(p, { name: 'AbortError', message: 'The worker was restarted.' });
  await begun;
  await t.restart(20);
  await cut;
  await settle();
  assert.deepEqual(seen, [OPEN_READ_SLICE], 'the old worker is not heard again');
  for (let req = 0; req < 20; req++) c.progress({ type: 'readProgress', req, done: 1, of: 1 });
  assert.equal(seen.length, 1, 'and its read is forgotten');

  const data = noise(3000, 3);
  t.host.bytes(data, t.time.now, 'a');
  await same((await c.readOpen(t.entry('raw').id, () => undefined)).blob, data, 'the new worker’s file');
  t.storage = false;
  await t.restart(20);
  await assert.rejects(c.readOpen('j000001', () => undefined), { message: 'no journal in this worker' });
});
