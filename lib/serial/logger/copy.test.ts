import test from 'node:test';
import assert from 'node:assert/strict';

import { DiskCopy, partName, partsDirName, type CopyProgress } from './copy';
import { lines, logFile, MemDir, rig, settle, type MemFile } from './fakefs';
import type { DirLike } from './files';

const NAME = 'temp-2026-03-28-120000.csv';

/** Steps the virtual clock in 100 ms batches, letting the copy's promises run. */
async function run(time: { advance(ms: number): void }, ms: number, each?: () => void): Promise<void> {
  for (let t = 0; t < ms; t += 100) {
    each?.();
    time.advance(100);
    await settle();
  }
}

test('copy: a part every interval on line ends, then the join equals the journal byte for byte and the parts go', async () => {
  const { time, j, dir } = await rig({ dest: 'folder' });
  const folder = new MemDir('picked');
  const progress: CopyProgress[] = [];
  const copy = new DiskCopy(j, folder, { interval: 1000, timer: time.timer, clear: time.clear, mono: time.clock, onProgress: (p) => progress.push(p) });
  copy.start();
  const f = logFile(NAME, 'csv');
  j.open(f);
  let seq = 0;
  await run(time, 5000, () => {
    j.write(f, lines(seq, 7));
    seq += 7;
  });
  const parts = folder.items.get(partsDirName(NAME)) as MemDir;
  assert.ok(parts, 'parts folder');
  const e = j.entries[0];
  assert.ok(e.parts >= 5 && e.parts <= 6, `${e.parts} parts (one at start, one a second)`);
  let joined: number[] = [];
  for (let i = 1; i <= e.parts; i++) {
    const p = parts.file(partName(i, 'csv')).bytes();
    assert.equal(p[p.length - 1], 10, 'a part ends on a line end');
    joined = joined.concat([...p]);
  }
  assert.equal(joined.length, e.copied);
  assert.deepEqual(new Uint8Array(joined), dir.file(e.id).bytes().subarray(0, e.copied));
  j.write(f, lines(seq, 5));
  seq += 5;
  j.close(f, 'stop');
  time.advance(100);
  await copy.idle();
  await settle();
  assert.deepEqual(folder.names(), [NAME]);
  assert.deepEqual(folder.file(NAME).bytes(), lines(0, seq));
  assert.equal(e.done, true);
  assert.equal(copy.joins[0].fromParts, true);
  const last = progress.filter((p) => p.phase === 'join').pop();
  assert.deepEqual([last?.done, last?.total], [seq * 67, seq * 67]);
  copy.stop();
  assert.equal(time.pending > 0, true); // the journal's own timers may remain; the copy's is cleared
});

test('copy: a part larger than maxPart is cut at the last line end; a name in use gets -2', async () => {
  const { j } = await rig({ dest: 'folder' });
  const folder = new MemDir('picked');
  await folder.getFileHandle(NAME, { create: true });
  const copy = new DiskCopy(j, folder, { maxPart: 1000 });
  const f = logFile(NAME, 'csv');
  j.open(f);
  await settle();
  j.write(f, lines(0, 60));
  await copy.copyNow();
  const e = j.entries[0];
  assert.equal(e.target, 'temp-2026-03-28-120000-2.csv');
  const parts = folder.items.get('temp-2026-03-28-120000-2.parts') as MemDir;
  let total = 0;
  for (const p of parts.items.values()) {
    const b = (p as MemFile).bytes();
    assert.ok(b.length <= 1000 && b[b.length - 1] === 10);
    total += b.length;
  }
  assert.equal(total, 60 * 67);
  assert.equal(e.parts, Math.ceil(60 / Math.floor(1000 / 67)));
});

test('copy: parts that do not add up are replaced by the journal at the join', async () => {
  const { time, j } = await rig({ dest: 'folder' });
  const folder = new MemDir('picked');
  const copy = new DiskCopy(j, folder, { timer: time.timer, clear: time.clear });
  copy.start();
  const f = logFile(NAME, 'csv');
  j.open(f);
  await settle();
  j.write(f, lines(0, 10));
  await copy.copyNow();
  j.write(f, lines(10, 10));
  await copy.copyNow();
  await (folder.items.get(partsDirName(NAME)) as MemDir).removeEntry(partName(1, 'csv'));
  j.close(f, 'rotate');
  time.advance(100);
  await copy.idle();
  await settle();
  assert.deepEqual(folder.file(NAME).bytes(), lines(0, 20));
  assert.equal(copy.joins[0].fromParts, false);
  assert.deepEqual(folder.names(), [NAME]);
  copy.stop();
});

test('copy: a folder without permission reports the error and the next copy catches up in one part', async () => {
  const { j, dir } = await rig({ dest: 'folder' });
  const inner = new MemDir('picked');
  let allowed = false;
  const deny = (): never => {
    throw new DOMException('no permission', 'NotAllowedError');
  };
  const folder: DirLike = {
    kind: 'directory', name: 'picked',
    getFileHandle: (n, o) => (allowed ? inner.getFileHandle(n, o) : Promise.reject(deny())),
    getDirectoryHandle: (n, o) => (allowed ? inner.getDirectoryHandle(n, o) : Promise.reject(deny())),
    removeEntry: (n, o) => inner.removeEntry(n, o),
    values: () => inner.values(),
  };
  const errors: unknown[] = [];
  const copy = new DiskCopy(j, folder, { onError: (_e, err) => errors.push(err) });
  const f = logFile(NAME, 'csv');
  j.open(f);
  await settle();
  j.write(f, lines(0, 10));
  await copy.copyNow().catch(() => undefined);
  j.write(f, lines(10, 10));
  assert.equal((errors[0] as DOMException).name, 'NotAllowedError');
  allowed = true;
  await copy.copyNow();
  const e = j.entries[0];
  assert.deepEqual([e.parts, e.copied], [1, 20 * 67]);
  assert.deepEqual((inner.items.get(partsDirName(NAME)) as MemDir).file(partName(1, 'csv')).bytes(), dir.file(e.id).bytes());
});
