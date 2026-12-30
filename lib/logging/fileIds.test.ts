// A file's own id (`JournalEntry.fid`): only for a root that asks, and the same through a crash, a settled log and copies.
import test from 'node:test';
import assert from 'node:assert/strict';

import { DiskCopy } from './copy';
import { lines, logFile, MemDir, rig, settle } from './fakefs';
import { scanLogs, readManifest, settle as settleLog } from './recover';
import { SERIAL_ROOT, type LogRoot } from './root';
import { LogHost } from './worker/host';

const ID = /^[0-9a-f]{32}$/;

test('file ids: none unless asked for, in memory and in the manifest', async () => {
  const { j, dir } = await rig();
  j.open(logFile('a-1.txt'));
  await settle();
  assert.equal('fid' in j.entries[0], false);
  assert.equal(new TextDecoder().decode(dir.file('manifest-1.json').bytes()).includes('fid'), false);
  assert.equal(SERIAL_ROOT.fileIds, undefined, 'the serial monitor writes what it wrote');
});

test('file ids: one per file, never the same, in every session', async () => {
  const seen = new Set<string>();
  for (let s = 0; s < 3; s++) {
    const { j } = await rig({ fileIds: true });
    // the first file waits for its handle, the later ones take the spare
    for (let i = 0; i < 4; i++) {
      j.open(logFile(`a-${i}.txt`));
      if (i) await settle();
    }
    assert.deepEqual(j.entries.map((e) => e.id).sort(), [...new Set(j.entries.map((e) => e.id))].sort());
    for (const e of j.entries) {
      assert.match(e.fid ?? '', ID);
      seen.add(e.fid!);
    }
  }
  assert.equal(seen.size, 12);
});

test('file ids: kept through copies, a crash and a settled log', async () => {
  const { root, j } = await rig({ fileIds: true, dest: 'folder' });
  const copy = new DiskCopy(j, new MemDir('picked'));
  const f = logFile('a-1.csv', 'csv');
  j.open(f);
  await settle();
  const fid = j.entries[0].fid;
  assert.match(fid ?? '', ID);
  j.write(f, lines(0, 30));
  await copy.copyNow();
  assert.equal(j.entries[0].fid, fid);
  root.crash();
  const [log] = await scanLogs(root, () => false);
  assert.deepEqual([log.status, log.entry.fid], ['interrupted', fid]);
  await settleLog(log, 'keep', 0);
  const m = await readManifest(root.items.get(j.session) as MemDir);
  assert.deepEqual([m?.v, m?.entries[0].state, m?.entries[0].fid], [1, 'closed', fid]);
});

test('file ids: a host asks for them when its root does', async () => {
  for (const fileIds of [true, undefined]) {
    const root: LogRoot = { opfs: 'ids', lockPrefix: 'ids:', idbName: 'ids', pickerId: 'ids', fileIds };
    const h = new LogHost({ root, open: async () => new MemDir('ids'), changed() {}, reply() {}, fail(_, e) { throw e; } });
    assert.equal(await h.start(), null);
    h.run({ type: 'logger', req: 1, op: 'add', key: 1, spec: { name: 'a', format: 'text' } });
    h.run({ type: 'logger', req: 2, op: 'start', key: 1 });
    assert.equal(h.journal!.entries.length, 1);
    if (fileIds) assert.match(h.journal!.entries[0].fid ?? '', ID);
    else assert.equal('fid' in h.journal!.entries[0], false);
    h.dispose();
  }
});
