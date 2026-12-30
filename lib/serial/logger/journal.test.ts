import test from 'node:test';
import assert from 'node:assert/strict';

import { fireHoseLine } from '../devices/fireHose';
import { LineSplitter } from '../lines';
import { LineStore } from '../store';
import { lines, logFile, rig, settle } from '../../logging/fakefs';
import { MANIFEST_SLOTS, type JournalEvent } from '../../logging/journal';
import { LoggerSet } from '../../logging/logger';
import { readManifest } from '../../logging/recover';
import { MemorySink, type LogFile, type LogSink } from '../../logging/sink';
import { BASE, euZone } from '../../logging/testbase';

test('journal: four loggers write the same bytes as MemorySink, across rotations, with the manifest up to date', async () => {
  const { time, j, dir } = await rig();
  const mem = new MemorySink();
  const tee: LogSink = {
    open: (f) => (mem.open(f), j.open(f)),
    write: (f, d) => (mem.write(f, d), j.write(f, d)),
    close: (f, r) => (mem.close(f, r), j.close(f, r)),
  };
  const store = new LineStore();
  const sp = new LineSplitter(store, {});
  const set = new LoggerSet({ sink: tee, zone: euZone(), clock: () => ({ stamp: time.now, wall: BASE + time.now }) });
  set.add({ name: 'raw', format: 'raw', rotate: { size: 300_000 } });
  set.add({ name: 'seq', format: 'csv', capture: { kind: 'regex', pattern: String.raw`^(?<n>\d+) (?<w>\S+)` }, columns: ['n', 'w'], rotate: { size: 250_000 } });
  set.add({ name: 'text', format: 'text' });
  set.add({ name: 'json', format: 'json', capture: { kind: 'regex', pattern: String.raw`^(?<n>\d+)` }, rotate: { size: 400_000 } });
  for (let k = 0; k < 200; k++) {
    const bytes = lines(k * 150, 150);
    set.bytes(bytes, time.now);
    const n0 = store.end;
    sp.push(bytes, time.now);
    set.lines(store, n0, store.end);
    time.advance(10);
    if (k % 9 === 0) await settle(); // spares refill only now and then: some files start on a pending handle
  }
  set.stopAll();
  await settle();
  time.advance(200);
  assert.ok(mem.files.length >= 12, `${mem.files.length} files`);
  assert.equal(j.entries.length, mem.files.length);
  for (const f of mem.files) {
    const e = j.entries.find((x) => x.name === f.name && x.logger === f.logger);
    assert.ok(e, f.name);
    assert.deepEqual(dir.file(e.id).bytes(), mem.bytes(f), f.name);
    assert.equal(e.bytes, mem.bytes(f).length);
    assert.equal(e.state, 'closed');
    assert.ok(!dir.file(e.id).locked, 'handles are closed after the close');
  }
  const m = await readManifest(dir);
  assert.ok(m);
  assert.equal(m.entries.length, mem.files.length);
  for (const e of m.entries) {
    const f = mem.files.find((x) => x.name === e.name && x.logger === e.logger) as LogFile;
    assert.deepEqual([e.state, e.bytes, e.records, e.pair, e.format], ['closed', mem.bytes(f).length, f.records, f.pair, f.format]);
  }
  assert.ok(j.writes.n > 0 && j.flushes.n > 0);
});

test('journal: flushes at most every 100 ms and never inside a write; byte counts reach the manifest at most every second', async () => {
  const { time, j, dir } = await rig();
  const f = logFile('a-2026-03-28-120000.txt');
  j.open(f);
  const file = dir.file(j.entries[0].id);
  const m0 = j.manifests;
  let seq = 0;
  for (let t = 0; t < 2000; t += 5) {
    const before = file.flushes;
    j.write(f, lines(seq, 3));
    seq += 3;
    assert.equal(file.flushes, before, 'no flush inside write');
    time.advance(5);
  }
  time.advance(100);
  assert.ok(file.flushes >= 19 && file.flushes <= 21, `${file.flushes} flushes in 2 s`);
  assert.ok(j.manifests - m0 <= 3, `${j.manifests - m0} manifest writes for byte counts in 2 s`);
  assert.equal((await readManifest(dir))?.entries[0].bytes, seq * 67);
  // idle: no timers left running
  time.advance(5000);
  assert.equal(time.pending, 0);
});

test('journal: a file opened while no spare is ready keeps its writes until the handle comes, in order', async () => {
  const { time, j, dir } = await rig();
  const a = logFile('a-2026-03-28-120000.txt');
  const b = logFile('b-2026-03-28-120000.txt');
  j.open(a); // takes the spare
  j.open(b); // no spare yet: pending
  j.write(b, lines(0, 10));
  j.write(a, lines(0, 5));
  j.write(b, lines(10, 10));
  assert.equal(j.readable(j.entries[1]), 0);
  await settle();
  j.write(b, lines(20, 10));
  time.advance(100);
  assert.deepEqual(dir.file(j.entries[1].id).bytes(), lines(0, 30));
  assert.deepEqual(dir.file(j.entries[0].id).bytes(), lines(0, 5));
  assert.equal(j.readable(j.entries[1]), 30 * 67);
});

test('journal: a full disk stops that file with an error; the other files go on', async () => {
  const { time, j, dir } = await rig();
  const events: JournalEvent[] = [];
  j.listen((e) => events.push(e));
  const a = logFile('a-2026-03-28-120000.txt');
  const b = logFile('b-2026-03-28-120000.txt');
  j.open(a);
  await settle();
  j.open(b);
  await settle();
  dir.file(j.entries[0].id).writesLeft = 2;
  for (let i = 0; i < 5; i++) {
    j.write(a, lines(i * 2, 2));
    j.write(b, lines(i * 2, 2));
  }
  time.advance(100);
  assert.match(j.entries[0].error ?? '', /QuotaExceededError/);
  assert.equal(j.lost, 3 * 2 * 67);
  assert.deepEqual(dir.file(j.entries[0].id).bytes(), lines(0, 4));
  assert.deepEqual(dir.file(j.entries[1].id).bytes(), lines(0, 10));
  assert.ok(events.some((e) => e.type === 'error' && e.entry === j.entries[0]));
  assert.match((await readManifest(dir))?.entries[0].error ?? '', /QuotaExceededError/);
});

test('journal: a manifest slot cut by a crash leaves the other; dispose closes every handle and keeps open files open', async () => {
  const { j, dir } = await rig();
  const a = logFile('a-2026-03-28-120000.txt');
  j.open(a);
  j.write(a, lines(0, 4));
  j.writeManifest();
  const newest = (await readManifest(dir))?.seq ?? 0;
  const slot = dir.file(MANIFEST_SLOTS[newest & 1]);
  slot.size = Math.floor(slot.size / 2);
  assert.equal((await readManifest(dir))?.seq, newest - 1);
  j.dispose();
  const m = await readManifest(dir);
  assert.equal(m?.entries[0].state, 'open');
  assert.equal(m?.entries[0].bytes, 4 * 67);
  for (const it of dir.items.values()) assert.ok(!('locked' in it) || !it.locked, `${it.name} unlocked`);
  await settle();
  assert.deepEqual(dir.names(), [j.entries[0].id, ...MANIFEST_SLOTS].sort(), 'the spare file is removed');
});

test('journal: the storage tests\' lines are the fire hose\'s, byte for byte', () => {
  for (const from of [0, 55, 9_990, 1_234_567_800]) {
    assert.equal(new TextDecoder().decode(lines(from, 130)), Array.from({ length: 130 }, (_, i) => `${fireHoseLine(from + i)}\n`).join(''));
  }
});
