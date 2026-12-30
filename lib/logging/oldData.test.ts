// Logs that released code left in a visitor's browser (oldDataFixture.ts, two sessions with every state a log can be in)
// are found, settled and tidied by today's code exactly as by the code that wrote them: the statuses, the sizes, which
// files stay and every byte of them, the manifests too. A step that changes what is stored must still pass this.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

import { MemDir } from './fakefs';
import { OLD_BENCH, OLD_SERIAL, type OldBytes, type OldData, type OldLog, type OldPruned, type OldTree } from './oldDataFixture';
import { prune, scanLogs, settle, type FoundLog } from './recover';

const DAY = 86_400_000;
const none = (): boolean => false;
const bytesOf = (d: OldBytes): Uint8Array => (typeof d === 'string' ? new TextEncoder().encode(d) : new Uint8Array(Buffer.from(d.b64, 'base64')));

async function unpack(name: string, files: Record<string, OldBytes>): Promise<MemDir> {
  const root = new MemDir(name);
  for (const [path, data] of Object.entries(files)) {
    const [session, file] = path.split('/');
    const w = await (await (await root.getDirectoryHandle(session, { create: true })).getFileHandle(file, { create: true })).createWritable();
    await w.write(bytesOf(data));
    await w.close();
  }
  return root;
}

/** As make-old-data.mjs has it: the names of every file, and a hash of their names and bytes. */
function tree(root: MemDir): OldTree {
  const files = [...root.items.values()].flatMap((d) => (d instanceof MemDir ? d.names().map((n): [string, Uint8Array] => [n, d.file(n).bytes()]) : [])).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const session = [...root.items.keys()][0];
  const h = createHash('sha256');
  for (const [n, b] of files) h.update(`${session}/${n} ${b.length}\n`).update(b);
  return { left: files.map(([n]) => n).join(' '), hash: h.digest('hex').slice(0, 16) };
}

const list = (logs: FoundLog[]): OldLog[] => logs.map((l) => [l.entry.id, l.entry.name, l.status, l.size, l.keep]);

for (const [what, old] of [['the serial monitor', OLD_SERIAL], ['Instrument control', OLD_BENCH]] as [string, OldData][]) {
  const load = (): Promise<MemDir> => unpack(old.root, old.files);
  const pruned = async (root: MemDir, days: number): Promise<OldPruned> => ({ ...(await prune(root, none, old.wall + days * DAY)), ...tree(root) });

  test(`old data: ${what}'s logs from ${old.commit} are listed as that code listed them`, async () => {
    assert.deepEqual(list(await scanLogs(await load(), none)), old.old.scan);
    assert.deepEqual(await scanLogs(await load(), () => true), [], 'a live session is left alone');
    const [older, newest] = Object.keys(old.files).filter((p) => p.includes('/manifest-')).sort((a, b) => JSON.parse(old.files[a] as string).seq - JSON.parse(old.files[b] as string).seq);
    assert.ok(older && newest, 'both manifest slots');
    const cut = await unpack(old.root, { ...old.files, [newest]: (old.files[newest] as string).slice(0, 200) });
    assert.deepEqual(list(await scanLogs(cut, none)), old.old.scanNewestSlotCut, 'the newest manifest cut by a crash: the other slot counts');
  });

  test(`old data: ${what}'s logs from ${old.commit} are settled and pruned byte for byte as by that code`, async () => {
    for (const how of ['done', 'keep', 'discard'] as const) {
      const want = old.old.settle[how];
      const root = await load();
      for (const log of await scanLogs(root, none)) await settle(log, how, old.wall);
      assert.deepEqual(list(await scanLogs(root, none)), want.scan, how);
      assert.deepEqual(tree(root), { left: want.left, hash: want.hash }, how);
      assert.deepEqual(await pruned(root, 0.5), want.sameDay, `${how}, half a day later`);
      assert.deepEqual(await pruned(root, 2), want.twoDays, `${how}, two days later`);
    }
    assert.deepEqual(await pruned(await load(), 0.5), old.old.prune.sameDay, 'nothing settled');
    assert.deepEqual(await pruned(await load(), 2), old.old.prune.twoDays, 'nothing settled, two days later');
  });
}

test('old data: the fixtures hold every state, format and kind of file they are there for', async () => {
  assert.deepEqual(OLD_SERIAL.old.scan.map((l) => l[2]).sort(), ['browser', 'interrupted', 'saved', 'unsaved']);
  const { manifest } = (await scanLogs(await unpack('serial', OLD_SERIAL.files), none))[0];
  assert.deepEqual(manifest.entries.map((e) => e.format).sort(), ['csv', 'json', 'raw', 'text']);
  // Instrument control's: two files with a plain rest, one wholly in members, one compressed after it was closed.
  const root = await unpack('bench', OLD_BENCH.files);
  const m = (await scanLogs(root, none))[0].manifest;
  const dir = root.items.get(m.session) as MemDir;
  assert.deepEqual(m.entries.map((e) => [e.members, e.plain]), [[2, 'j000001.p2'], [2, 'j000002.p2'], [3, ''], [undefined, undefined]]);
  assert.equal(dir.names().filter((n) => ['j000001.3.gz', 'j000001.p3', 'j000005'].includes(n)).length, 3, 'files no manifest lists');
  for (const e of m.entries) {
    const parts = e.members ? Array.from({ length: e.members }, (_, k) => `${e.id}.${k + 1}.gz`) : [`${e.id}.gz`];
    const plain = Buffer.concat([...parts.map((n) => gunzipSync(dir.file(n).bytes())), ...(e.plain ? [dir.file(e.plain).bytes()] : [])]).toString();
    assert.equal(plain.slice(0, e.bytes).split('\r\n').length - 1, e.records, e.name);
  }
});
