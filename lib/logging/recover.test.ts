import test from 'node:test';
import assert from 'node:assert/strict';

import { DiskCopy, saveKept } from './copy';
import { downloadName, keptLength, logBlob, MIME } from './download';
import { lines, logFile, MemDir, rig, settle } from './fakefs';
import { logFile as journalFileOf, prune, readManifest, recoverable, scanLogs, settle as settleLog } from './recover';

const enc = new TextEncoder();
const NAME = 'temp-2026-03-28-120000.csv';
const bytesOf = async (b: Blob): Promise<Uint8Array> => new Uint8Array(await b.arrayBuffer());

test('recover: a dead session\'s open file is offered with what was kept, cut after its last whole line', async () => {
  const { root, j } = await rig();
  const f = logFile(NAME, 'csv');
  j.open(f);
  await settle();
  j.write(f, lines(0, 50));
  j.write(f, enc.encode('00000050 cut by a cra')); // a write cut by the crash
  // the tab dies here: no close, no flush, no dispose; its locks go with it
  root.crash();
  assert.deepEqual(await scanLogs(root, () => true), [], 'a live session is left alone');
  const [log, ...rest] = await recoverable(root, (s) => s !== j.session);
  assert.equal(rest.length, 0);
  assert.deepEqual([log.status, log.entry.name, log.size, log.keep], ['interrupted', NAME, 50 * 67 + 21, 50 * 67]);
  assert.deepEqual(log.entry.pair, f.pair, 'the clock pair is in the manifest');
  assert.deepEqual(await bytesOf(logBlob(await journalFileOf(log), 'csv', log.keep)), lines(0, 50));
});

test('recover: "save what was kept" joins the parts and the rest of the journal; settled logs are pruned after a day', async () => {
  const { root, j } = await rig({ dest: 'folder' });
  const folder = new MemDir('picked');
  const copy = new DiskCopy(j, folder);
  const f = logFile(NAME, 'csv');
  j.open(f);
  await settle();
  j.write(f, lines(0, 30));
  await copy.copyNow();
  j.write(f, lines(30, 30));
  await copy.copyNow();
  j.write(f, lines(60, 15));
  // crash; the next visit
  root.crash();
  const [log] = await recoverable(root, () => false);
  assert.equal(log.entry.parts, 2);
  const steps: number[] = [];
  const r = await saveKept(folder, log.entry, await journalFileOf(log), log.keep, (d) => steps.push(d));
  assert.equal(r.fromParts, true);
  assert.deepEqual(folder.names(), [NAME]);
  assert.deepEqual(folder.file(NAME).bytes(), lines(0, 75));
  assert.equal(steps[steps.length - 1], 75 * 67);
  await settleLog(log, 'done', 0);
  const [after] = await scanLogs(root, () => false);
  assert.deepEqual([after.status, after.entry.state, after.entry.done], ['saved', 'closed', true]);
  assert.deepEqual(await recoverable(root, () => false), []);
  assert.deepEqual(await prune(root, () => false, 1000), { files: 1, sessions: 0 }, 'the spare is an orphan; the saved log stays for a day');
  assert.deepEqual(await prune(root, () => false, 2 * 86_400_000), { files: 0, sessions: 1 });
  assert.deepEqual([...root.items.keys()], []);
});

test('recover: closed files: browser-only ones are listed for Logs, folder ones not joined yet are unsaved; discard deletes', async () => {
  const { root, j, time } = await rig();
  const a = logFile('a-2026-03-28-120000.txt');
  const b = logFile('b-2026-03-28-120000.csv', 'csv');
  j.open(a);
  await settle();
  j.open(b);
  await settle();
  j.setDest(j.entries[1], 'folder');
  j.write(a, lines(0, 3));
  j.write(b, lines(0, 4));
  j.close(a, 'stop');
  j.close(b, 'rotate');
  time.advance(100);
  root.crash();
  const logs = await scanLogs(root, () => false);
  assert.deepEqual(logs.map((l) => [l.entry.name, l.status, l.keep]), [['a-2026-03-28-120000.txt', 'browser', 3 * 67], ['b-2026-03-28-120000.csv', 'unsaved', 4 * 67]]);
  await settleLog(logs[1], 'discard');
  const m = await readManifest(logs[1].dir);
  assert.deepEqual(m?.entries.map((e) => e.name), ['a-2026-03-28-120000.txt']);
  assert.equal((logs[1].dir as MemDir).items.has(logs[1].entry.id), false);
});

test('download: the blob is the journal up to its last whole record, typed for its format', async () => {
  const text = enc.encode('a,b\r\n1,2\r\n3,');
  const blob = new Blob([text]);
  assert.equal(await keptLength(blob, 'csv', 4), 10);
  assert.equal(await keptLength(blob, 'csv'), 10);
  assert.equal(await keptLength(blob, 'raw'), text.length);
  assert.equal(await keptLength(new Blob([enc.encode('no line end')]), 'text', 3), 0);
  assert.equal(await keptLength(new Blob([]), 'json'), 0);
  const out = logBlob(blob, 'csv', 10);
  assert.equal(out.type, MIME.csv);
  assert.deepEqual(await bytesOf(out), text.subarray(0, 10));
  assert.equal(logBlob(blob, 'json').size, text.length);
  assert.equal(downloadName({ name: NAME, format: 'csv' }), NAME);
  assert.equal(downloadName({ name: 'log', format: 'json' }), 'log.jsonl');
});
