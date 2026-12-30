// The LogHost by itself: loggers, storage, folder copy and messages on an in-memory OPFS and a virtual clock, fed from an
// array of lines. No tool's code runs here; the serial monitor's own tests of the same parts go through its worker core
// (lib/serial/worker/{core,dest,move}.test.ts).

import test, { after } from 'node:test';
import assert from 'node:assert/strict';

import { ArraySource } from '../arraySource';
import { DeviceTimeRule } from '../deviceTime';
import { FakeTime, MemDir, settle } from '../fakefs';
import type { JournalEntry } from '../journal';
import type { LoggerSpec } from '../logger';
import type { LogRoot } from '../root';
import { BASE, euZone } from '../testbase';
import { LogHost } from './host';
import type { LogBatch, LogCommand, StorageEvent } from './protocol';

const ROOT: LogRoot = { opfs: 'host-test', lockPrefix: 'host-test:', idbName: 'host-test', pickerId: 'host-test' };
const hosts: LogHost[] = [];
after(() => {
  for (const h of hosts) h.dispose();
});

/** A folder the visitor picked, whose permission can be taken away. */
class Picked extends MemDir {
  denied = false;

  private ask(): void {
    if (this.denied) throw new DOMException('no permission', 'NotAllowedError');
  }

  override async getFileHandle(name: string, o: { create?: boolean } = {}) {
    this.ask();
    return super.getFileHandle(name, o);
  }

  override async getDirectoryHandle(name: string, o: { create?: boolean } = {}) {
    this.ask();
    return super.getDirectoryHandle(name, o);
  }
}

const asHandle = (d: MemDir): FileSystemDirectoryHandle => d as unknown as FileSystemDirectoryHandle;

/** A host with its surroundings: what a tool's worker core does, and nothing more. */
class Rig {
  readonly root = new MemDir('host-test');
  readonly folder = new Picked('picked');
  readonly time = new FakeTime();
  readonly source = new ArraySource();
  /** Each call of `changed`, each answer, and every storage event taken from the batches, in order. */
  readonly changes: string[] = [];
  readonly answers: { req: number; value?: unknown; error?: string }[] = [];
  readonly events: StorageEvent[] = [];
  readonly host: LogHost;
  private req = 0;

  constructor(open?: () => Promise<MemDir>) {
    const { time } = this;
    time.now = 1000;
    this.host = new LogHost({
      root: ROOT,
      open: open ?? (async () => this.root),
      changed: (what) => this.changes.push(what),
      reply: (req, value) => this.answers.push({ req, value }),
      fail: (req, e) => this.answers.push({ req, error: String(e) }),
      time: { stamp: time.clock, wall: () => BASE + time.now, cpu: () => 0, timer: time.timer, clear: time.clear, zone: euZone() },
    });
    hosts.push(this.host);
  }

  static async started(): Promise<Rig> {
    const r = new Rig();
    assert.equal(await r.host.start(), null);
    return r;
  }

  /** One command and its answer's value. */
  async call(cmd: LogCommand & { req: number }): Promise<unknown> {
    this.host.run(cmd);
    await settle();
    const a = this.answers.filter((x) => x.req === cmd.req);
    assert.equal(a.length, 1, `${cmd.type} got ${a.length} answers`);
    if (a[0].error !== undefined) throw new Error(a[0].error);
    return a[0].value;
  }

  next(): number {
    return ++this.req;
  }

  async add(key: number, spec: LoggerSpec, more: { dest?: JournalEntry['dest']; held?: number } = {}): Promise<void> {
    await this.call({ type: 'logger', req: this.next(), op: 'add', key, spec: { clockLine: false, time: 'none', ...spec }, ...more });
  }

  async op(key: number, op: 'remove' | 'arm' | 'start' | 'stop' | 'resume', reason?: 'move'): Promise<void> {
    await this.call({ type: 'logger', req: this.next(), op, key, reason });
  }

  /** New lines now, handed over as a core does it. */
  feed(...texts: string[]): void {
    const from = this.source.end;
    for (const t of texts) this.source.add(t, this.time.now, 0);
    if (this.host.active) this.host.lines(this.source, from, this.source.end, 'a');
  }

  /** Moves the clock on, a second at a time, and lets handles and copies end (a closed file is let go at the next
   * flush, 100 ms on). */
  async pass(ms: number): Promise<void> {
    for (let left = ms; left > 0; left -= 1000) {
      this.time.advance(Math.min(1000, left));
      await settle();
    }
  }

  batch(): LogBatch {
    const b: LogBatch = {};
    this.host.fill(b);
    if (b.storage) this.events.push(...b.storage);
    assert.equal(this.host.due, false, 'fill takes everything');
    return b;
  }

  /** The newest entry that opened for a logger. */
  entry(logger: string): JournalEntry {
    this.batch();
    const e = this.events.filter((x) => x.type === 'open' && x.entry.logger === logger).pop();
    if (!e || !e.entry) throw new Error(`no file of ${logger}`);
    return e.entry;
  }

  get session(): MemDir {
    return this.root.items.get(this.host.session!) as MemDir;
  }

  /** A journal file's text. */
  text(e: JournalEntry): string {
    return decode(this.session.file(e.id).bytes());
  }

  copied(path: string): string {
    return decode(this.folder.file(path).bytes());
  }
}

const decode = (b: Uint8Array): string => new TextDecoder().decode(b);

const TEMP: LoggerSpec = { name: 'temp', format: 'csv', captures: [{ kind: 'regex', pattern: String.raw`T (?<t>\d+)`, columns: [{ name: 't' }] }], columns: ['t'] };

test('host: a logger is added, writes its lines, starts a new file by time without lines, and stops', async () => {
  const r = await Rig.started();
  assert.equal(r.host.active, false);
  assert.equal(r.host.due, false);
  r.feed('before');
  assert.equal(r.host.due, false, 'no logger, no work');

  await r.add(7, { name: 'all', format: 'text', start: { kind: 'manual' }, rotate: { every: 60 } });
  assert.equal(r.host.active, true);
  assert.equal(r.batch().loggers![0].state, 'stopped');
  r.feed('not yet');
  await r.op(7, 'start');
  assert.deepEqual(r.changes.splice(0), ['loggers', 'storage', 'loggers'], 'the add, the file, the start');
  r.feed('one', 'two');
  assert.equal(r.changes.length, 0, 'lines alone ask for no batch: the core has one due');
  const b = r.batch();
  assert.deepEqual(b.loggers!.map((l) => [l.key, l.name, l.state, l.lines, l.records, l.files]), [[7, 'all', 'running', 2, 2, 1]]);
  assert.equal(b.loggers![0].file, 'all-2026-03-28-120001.txt');
  assert.equal(b.values, undefined);
  const first = r.entry('all');
  assert.equal(r.text(first), 'one\ntwo\n');

  await r.pass(59_000);
  assert.equal(first.state, 'open');
  await r.pass(1000);
  assert.equal(first.state, 'closed');
  assert.equal(first.reason, 'rotate');
  assert.ok(r.changes.includes('loggers'), 'the timer asks for a batch');
  const second = r.entry('all');
  assert.equal(second.index, 1);
  r.feed('three');
  await r.op(7, 'stop');
  assert.equal(second.reason, 'stop');
  assert.equal(r.text(second), 'three\n');
  r.feed('after');
  assert.equal(r.batch().loggers![0].state, 'stopped');
  await r.pass(1000);
  r.batch();
  assert.deepEqual(r.events.map((e) => `${e.type} ${e.entry!.index}`), ['open 0', 'close 0', 'open 1', 'released 0', 'close 1', 'released 1']);
});

test('host: a start hours ahead comes in time, though the timer is looked at every hour', async () => {
  const r = await Rig.started();
  await r.add(1, { name: 'late', format: 'text', start: { kind: 'after', seconds: 3 * 3600 } });
  r.time.advance(3 * 3_600_000 - 1);
  assert.equal(r.batch().loggers![0].state, 'armed');
  r.time.advance(1);
  assert.equal(r.batch().loggers![0].state, 'running');
});

test('host: raw bytes with and without the sent ones, device times, the source’s name, a logger held at its start', async () => {
  const r = await Rig.started();
  await r.add(1, { name: 'raw', format: 'raw' });
  await r.add(2, { name: 'got', format: 'raw', sent: false });
  await r.add(3, { name: 'rows', format: 'csv', columns: ['source', 'deviceTime', 'line'] });
  await r.add(4, { name: 'held', format: 'text' }, { held: 1234 });
  r.host.sourceName('a', 'Lab');
  r.host.deviceTime('a', new DeviceTimeRule(String.raw`^(?<devtime>\d+)`));
  r.host.bytes(new Uint8Array([1, 2]), r.time.now, 'a');
  r.host.bytes(new Uint8Array([3]), r.time.now, 'a', true);
  r.feed('5 up');
  r.host.sourceName('a', null);
  r.host.deviceTime('a', null);
  r.feed('6 up');
  await settle();
  assert.deepEqual([...r.session.file(r.entry('raw').id).bytes()], [1, 2, 3]);
  assert.deepEqual([...r.session.file(r.entry('got').id).bytes()], [1, 2]);
  assert.equal(r.text(r.entry('rows')), 'source,device_time,line\r\nLab,5,5 up\r\na,,6 up\r\n');
  r.feed('7');
  const held = r.batch().loggers![3];
  assert.deepEqual([held.state, held.pause, held.records], ['paused', { kind: 'restart', ms: 1234 }, 0]);
  await r.op(4, 'resume');
  r.feed('8');
  assert.equal(r.batch().loggers![3].records, 1);
});

test('host: values are told once per change', async () => {
  const r = await Rig.started();
  await r.add(1, TEMP);
  await r.add(2, { ...TEMP, name: 'other', captures: [{ kind: 'regex', pattern: String.raw`U (?<t>\d+)`, columns: [{ name: 't' }] }] });
  assert.equal(r.batch().values, undefined);
  r.feed('T 20', 'T 21');
  const v = r.batch().values!;
  assert.deepEqual(v, [{ key: 1, time: 1000, columns: ['t'], texts: ['21'], nums: [21], last: ['21'], lastTimes: [1000] }]);
  r.time.advance(10);
  r.feed('nothing');
  const b = r.batch();
  assert.equal(b.values, undefined, 'no new value');
  assert.equal(b.loggers!.length, 2);
  r.feed('U 3', 'T 21');
  assert.deepEqual(r.batch().values!.map((x) => [x.key, x.time, x.texts[0]]), [[1, 1010, '21'], [2, 1010, '3']]);
  assert.deepEqual(v[0].texts, ['21'], 'a copy, not the logger’s own array');
});

test('host: a removed logger’s file closes with the reason, and its key is free again', async () => {
  const r = await Rig.started();
  await r.add(1, { name: 'moved', format: 'text' });
  await r.add(2, { name: 'gone', format: 'text' });
  assert.throws(() => r.host.run({ type: 'logger', req: 90, op: 'add', key: 1, spec: { name: 'x', format: 'text' } }), /Logger 1 exists/);
  assert.throws(() => r.host.run({ type: 'logger', req: 91, op: 'add', key: 3, spec: { name: 'x', format: 'csv', columns: ['no'] } }), /no column/);
  assert.throws(() => r.host.run({ type: 'logger', req: 92, op: 'stop', key: 3 }), /There is no logger 3/);
  assert.throws(() => r.host.run({ type: 'loggerDest', key: 3, dest: 'folder' }), /There is no logger 3/);
  assert.ok(!r.answers.some((a) => a.req >= 90), 'what throws is the core’s to answer');
  const [moved, gone] = [r.entry('moved'), r.entry('gone')];
  await r.op(1, 'remove', 'move');
  await r.op(2, 'remove');
  assert.deepEqual([moved.reason, gone.reason], ['move', 'stop']);
  assert.equal(r.host.active, false);
  assert.deepEqual(r.batch().loggers, []);
  await r.add(1, { name: 'again', format: 'text' });
  assert.equal(r.entry('again').state, 'open');
});

test('host: a new destination takes the open file along, unless it has parts in the folder', async () => {
  const r = await Rig.started();
  await r.add(1, { name: 'a', format: 'text' }, { dest: 'browser' });
  await r.add(2, { name: 'b', format: 'text' }, { dest: 'folder' });
  await r.call({ type: 'folder', req: r.next(), handle: asHandle(r.folder) });
  const [a, b] = [r.entry('a'), r.entry('b')];
  assert.deepEqual([a.dest, b.dest], ['browser', 'folder'], 'a file opened inside add() has its destination already');
  r.feed('one');
  await r.pass(10_000);
  assert.deepEqual([a.parts, b.parts], [0, 1]);

  // without parts: the open file follows, and its first part is made at once
  r.host.run({ type: 'loggerDest', key: 1, dest: 'folder' });
  await settle();
  assert.deepEqual([a.dest, a.parts], ['folder', 1]);
  assert.equal(r.copied(`${a.name.slice(0, -4)}.parts/000001.txt`), 'one\n');
  // with parts: it ends in the folder, and the next file goes where it was told
  r.host.run({ type: 'loggerDest', key: 2, dest: 'browser' });
  await settle();
  assert.equal(b.dest, 'folder');
  r.feed('two');
  await r.op(2, 'stop');
  await r.pass(1000);
  assert.equal(r.copied(b.name), 'one\ntwo\n');
  assert.ok(b.done);
  await r.op(2, 'start');
  assert.equal(r.entry('b').dest, 'browser');
  r.batch();
  assert.ok(r.events.some((e) => e.type === 'joined' && e.target === b.name));
  assert.ok(r.events.some((e) => e.type === 'progress' && e.phase === 'join' && e.entry === b));
});

test('host: a folder set without destinations takes every file, and cleared it takes no more', async () => {
  const r = await Rig.started();
  await r.add(1, { name: 'a', format: 'text' });
  const first = r.entry('a');
  r.feed('one');
  await r.call({ type: 'folder', req: r.next(), handle: asHandle(r.folder) });
  assert.deepEqual([first.dest, first.parts], ['folder', 1]);
  await r.call({ type: 'folder', req: r.next(), handle: null });
  r.feed('two');
  await r.pass(20_000);
  assert.equal(first.parts, 1, 'the copy has stopped');
  await r.add(2, { name: 'b', format: 'text' });
  assert.equal(r.entry('b').dest, 'browser');
  r.host.run({ type: 'dest', dest: 'download' });
  await r.add(3, { name: 'c', format: 'text' });
  assert.equal(r.entry('c').dest, 'download');
  assert.throws(() => r.host.run({ type: 'folderResume', req: 99 }), /No folder is set/);
});

test('host: a folder without permission is told, and resumed the file is joined', async () => {
  const r = await Rig.started();
  r.folder.denied = true;
  await r.call({ type: 'folder', req: r.next(), handle: asHandle(r.folder) });
  await r.add(1, { name: 'a', format: 'text' });
  r.feed('one');
  await r.op(1, 'stop');
  await r.pass(1000);
  const e = r.entry('a');
  const err = r.events.find((x) => x.type === 'copyError');
  assert.ok(err?.type === 'copyError' && err.name === 'NotAllowedError' && err.entry === e);
  assert.equal(e.done, false);
  r.folder.denied = false;
  await r.call({ type: 'folderResume', req: r.next() });
  assert.equal(e.done, true);
  assert.equal(r.copied(e.name), 'one\n');
});

test('host: a journal file is settled as done, or forgotten once it is closed', async () => {
  const r = await Rig.started();
  await r.add(1, { name: 'a', format: 'text' });
  const e = r.entry('a');
  const entry = (op: 'done' | 'forget', id: string, target?: string) => r.call({ type: 'entry', req: r.next(), op, id, target });
  assert.equal(await entry('forget', e.id), false, 'it is open');
  assert.equal(await entry('done', 'j999999'), false);
  await r.op(1, 'stop');
  assert.equal(await entry('done', e.id, 'mine.txt'), true);
  assert.deepEqual([e.done, e.target], [true, 'mine.txt']);
  assert.ok(r.session.items.has(e.id));
  assert.equal(await entry('forget', e.id), false, 'its handle is not closed yet');
  await r.pass(1000);
  assert.equal(await entry('forget', e.id), true);
  assert.ok(!r.session.items.has(e.id));
  assert.equal(await entry('done', e.id), false);
});

test('host: without storage it says why, and the loggers still give values', async () => {
  const r = new Rig(async () => {
    throw new DOMException('no space here', 'QuotaExceededError');
  });
  assert.equal(await r.host.start(), 'no space here');
  assert.equal(r.host.session, null);
  await r.add(1, TEMP);
  r.feed('T 5');
  const b = r.batch();
  assert.equal(b.values![0].nums[0], 5);
  assert.equal(b.loggers![0].records, 1);
  assert.equal(b.storage, undefined);
  assert.equal(await r.call({ type: 'entry', req: r.next(), op: 'done', id: 'j000001' }), false);
  r.host.run({ type: 'dest', dest: 'folder' });
  r.host.run({ type: 'loggerDest', key: 1, dest: 'folder' });
  assert.throws(() => r.host.run({ type: 'folder', req: 9, handle: asHandle(r.folder) }), /browser storage is not available/);
  assert.equal(r.host.stats().writes, 0);
});

test('host: dispose closes the files with every line and lets go of the storage', async () => {
  const r = await Rig.started();
  await r.call({ type: 'folder', req: r.next(), handle: asHandle(r.folder) });
  await r.add(1, { name: 'a', format: 'text' }, { dest: 'browser' });
  r.feed('one');
  r.feed('two');
  const e = r.entry('a');
  const { session } = r;
  assert.ok(r.host.stats().writes >= 2);
  assert.ok(session.file(e.id).locked);
  r.host.dispose();
  await settle();
  assert.deepEqual([e.state, e.reason], ['closed', 'stop']);
  assert.equal(decode(session.file(e.id).bytes()), 'one\ntwo\n');
  assert.ok(session.file(e.id).flushes > 0);
  for (const f of session.items.values()) assert.ok(!(f as { locked?: boolean }).locked, `${f.name} is let go`);
});

const locks = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { locks?: LockManager }).locks;
test('host: the session’s lock is under the tool’s own prefix', { skip: locks ? false : 'this Node has no Web Locks' }, async () => {
  const r = await Rig.started();
  const held = async () => ((await locks!.query()).held ?? []).map((l) => l.name);
  assert.ok((await held()).includes(`host-test:${r.host.session}`));
  r.host.dispose();
  await settle();
  assert.ok(!(await held()).includes(`host-test:${r.host.session}`));
});
