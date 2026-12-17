// K2 (D43, D68): the live copy to a folder, on the serial monitor's in-memory file system. A part of every file that
// goes to the folder every 10 s, joined at its close into the D50 name byte for byte as the OPFS file; a folder that
// refuses and comes back catches up; files created before the folder was set stay in the browser unless saved;
// Download (D49) is unchanged throughout.

import test from 'node:test';
import assert from 'node:assert/strict';

import { partName, partsDirName } from '../../serial/logger/copy';
import type { DirLike, FileLike } from '../../serial/logger/files';
import { MemDir, MemFile } from '../../serial/logger/fakefs';
import { settle } from '../clock';
import { dataRows, DEC } from '../log/testrig';
import type { FileView } from './protocol';
import { makeRig, M1, M2, S1, S2, SERIALS, type Rig } from './testrig';

const asHandle = (d: DirLike): FileSystemDirectoryHandle => d as unknown as FileSystemDirectoryHandle;
const opfs = (r: Rig, f: FileView): Uint8Array => (r.root.items.get(f.session) as MemDir).file(f.id).bytes();
const dataName = (serial: string, n = 1, model = 'HMC8012'): string => `${model}_${serial}_${n}.CSV`;
const fileOf = (r: Rig, name: string): FileView => {
  const f = r.files().find((x) => x.name === name && x.current);
  if (f === undefined) throw new Error(`no file ${name}`);
  return f;
};
/** The parts of `name` in `folder`, joined, and how many there are. */
function parts(folder: MemDir, name: string): { n: number; bytes: Uint8Array } {
  const d = folder.items.get(partsDirName(name));
  if (!(d instanceof MemDir)) return { n: 0, bytes: new Uint8Array(0) };
  const list = d.names();
  const chunks = list.map((p) => (d.items.get(p) as MemFile).bytes());
  const out = new Uint8Array(chunks.reduce((s, c) => s + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  list.forEach((p, i) => assert.equal(p, partName(i + 1, 'csv'), 'parts numbered from 1 without a gap'));
  return { n: list.length, bytes: out };
}
const prefixOf = (part: Uint8Array, whole: Uint8Array): boolean => part.length <= whole.length && Buffer.from(whole.subarray(0, part.length)).equals(Buffer.from(part));
const same = (a: Uint8Array, b: Uint8Array, what: string): void => assert.ok(Buffer.from(a).equals(Buffer.from(b)), `${what}: ${a.length} and ${b.length} bytes differ`);

/** Lets the copy's awaits run (a join reads Blobs), the fake clock moving 10 ms a turn; fails after 400 turns. */
async function until(r: Rig, ok: () => boolean, what: string): Promise<void> {
  for (let i = 0; i < 400; i++) {
    if (ok()) return;
    await settle();
    await r.clock.advance(10);
  }
  assert.fail(`timed out waiting for ${what}`);
}

interface Gate {
  allowed: boolean;
  /** Each write to a file takes this long on the fake clock (a real disk takes its time: the waits are seen). */
  writeMs: number;
  clock: Rig['clock'];
}

/** A picked folder whose permission can be taken away: every call on it, its sub-folders and its files' writables
 * throws NotAllowedError then, as Chromium's handles do. */
function guarded(inner: MemDir, gate: Gate): DirLike {
  const deny = (): Promise<never> => Promise.reject(new DOMException('The request is not allowed by the user agent', 'NotAllowedError'));
  const slow = async (f: MemFile) => {
    const w = await f.createWritable();
    return { ...w, write: async (d: Uint8Array | Blob) => {
      await new Promise<void>((res) => gate.clock.timer(gate.writeMs, res));
      if (!gate.allowed) throw new DOMException('The request is not allowed by the user agent', 'NotAllowedError');
      return w.write(d);
    } };
  };
  const file = (f: MemFile): FileLike => ({
    kind: 'file', name: f.name,
    getFile: () => (gate.allowed ? f.getFile() : deny()),
    createWritable: () => (gate.allowed ? slow(f) : deny()),
    createSyncAccessHandle: () => deny(),
  }) as unknown as FileLike;
  return {
    kind: 'directory', name: inner.name,
    getFileHandle: async (n, o) => (gate.allowed ? file(await inner.getFileHandle(n, o)) : deny()),
    getDirectoryHandle: async (n, o) => (gate.allowed ? guarded(await inner.getDirectoryHandle(n, o), gate) : deny()),
    removeEntry: (n, o) => (gate.allowed ? inner.removeEntry(n, o) : deny()),
    values: () => inner.values(),
  } as DirLike;
}

test('K2 a 25-minute run: a part every 10 s, joined at stop into the D50 names byte for byte; Download unchanged', async () => {
  const r = makeRig();
  const kinds = new Set<string>();
  r.client.subscribe((v) => v.state?.busy.forEach((b) => kinds.add(b.what)));
  await r.run(r.client.start());
  assert.equal(r.state().folder, null, 'no folder by default');
  const folder = new MemDir('Bench logs');
  await r.run(r.client.folder(asHandle(folder)));
  const t0 = r.clock.now();
  assert.deepEqual(r.state().folder, { name: 'Bench logs', state: 'copying', error: null, since: r.state().t, last: null, files: 0, behind: 0 });
  await r.run(r.client.connect());
  await r.clock.advance(1500);
  await r.run(r.client.startLog());
  await r.clock.advance(1000);
  const names = [dataName(SERIALS[0]), dataName(SERIALS[1]), dataName(SERIALS[2], 1, 'HMC8042'), dataName(SERIALS[3], 1, 'HMC8042')];
  const events = r.files('events')[0];
  for (const f of [...names.map((n) => fileOf(r, n)), events]) assert.equal(f.toFolder, true, `${f.name} goes to the folder`);
  const counts = names.map(() => 0);
  for (let k = 1; k <= 150; k++) {
    await r.clock.advanceTo(t0 + k * 10_000 + 50);
    names.forEach((name, i) => {
      const n = parts(folder, name).n;
      assert.equal(n, counts[i] + 1, `${name}: one part each 10 s (tick ${k})`);
      counts[i] = n;
    });
    if (k % 30 === 0) {
      for (const name of names) {
        const p = parts(folder, name);
        assert.ok(prefixOf(p.bytes, opfs(r, fileOf(r, name))), `${name}: the parts are the file's first bytes (tick ${k})`);
      }
      const fv = r.state().folder;
      assert.equal(fv?.state, 'copying');
      assert.equal(fv?.files, 5);
      assert.ok((fv?.behind ?? Infinity) < 20_000, `behind by ${fv?.behind} bytes`);
      assert.ok((fv?.last ?? 0) >= r.state().t - 10_100, 'a copy within the last 10 s');
    }
  }
  assert.ok(!kinds.has('copy'), 'a part every 10 s is no wait');
  const f1 = fileOf(r, names[0]);
  assert.ok(f1.copied > 0 && f1.copied <= f1.size && f1.target === names[0] && !f1.saved);
  assert.ok(dataRows(DEC.decode(opfs(r, f1))).length > 5000, 'a long file');
  await r.run(r.client.stopLog());
  await r.clock.advance(1500);
  await until(r, () => names.every((n) => fileOf(r, n).saved), 'the joins');
  for (const name of names) {
    const f = fileOf(r, name);
    same((folder.items.get(name) as MemFile).bytes(), opfs(r, f), name);
    assert.deepEqual([f.target, f.copied, f.state], [name, f.size, 'ready']);
    const got = await r.run(r.client.download(f.session, f.id));
    same(new Uint8Array(await got.blob.arrayBuffer()), opfs(r, f), `${name}'s download`);
    assert.equal(got.name, name);
  }
  // The run's events file closed with the run (G1) and is joined too; the shutdown writes the events kept since
  // into a file of their own, joined before the store closes.
  same((folder.items.get(events.name) as MemFile).bytes(), opfs(r, fileOf(r, events.name)), 'the run\'s events file');
  await r.end();
  const next = makeRig({ root: r.root, start: 9_000_000 });
  await next.run(next.client.start());
  const all = next.files();
  assert.equal(all.length, 6);
  for (const f of all) {
    assert.deepEqual([f.saved, f.target, f.toFolder], [true, f.name, true], f.name);
    same((folder.items.get(f.name) as MemFile).bytes(), opfs(next, f), f.name);
  }
  assert.deepEqual(folder.names(), all.map((f) => f.name).sort(), 'only the whole files: every parts folder is gone');
  await next.end();
});

test('K2 a folder that refuses (NotAllowedError) and comes back catches up; a reconnect joins what closed meanwhile', async () => {
  const r = makeRig();
  const busy: { what: string; key: string | null; done: number; total: number }[] = [];
  r.client.subscribe((v) => v.state?.busy.forEach((b) => b.what === 'copy' && busy.push({ ...b })));
  await r.run(r.client.start());
  const inner = new MemDir('picked');
  const gate: Gate = { allowed: true, writeMs: 40, clock: r.clock };
  const folder = guarded(inner, gate);
  await r.run(r.client.folder(asHandle(folder)));
  await r.run(r.client.connect());
  await r.clock.advance(1500);
  await r.run(r.client.startLog([M1, M2]));
  await r.clock.advance(60_000);
  const [n1, n2] = [dataName(SERIALS[0]), dataName(SERIALS[1])];
  assert.ok(parts(inner, n1).n >= 5);

  // The permission goes: the files go on in the browser, one problem line, the state says so.
  gate.allowed = false;
  const before = r.state().problems.length;
  await r.clock.advance(60_000);
  const fv = r.state().folder;
  assert.equal(fv?.state, 'refused');
  assert.match(fv?.error ?? '', /can no longer be written .*reconnect the folder/);
  assert.equal(r.state().problems.length, before + 1, 'one line, not one every 10 s');
  assert.ok((fv?.behind ?? 0) > 2000, `behind by ${fv?.behind}`);
  const stuck = parts(inner, n1).n;
  // M1 stops while refused: its join fails and waits.
  await r.run(r.client.stopLog([M1]));
  await r.clock.advance(30_000);
  assert.equal(fileOf(r, n1).saved, false);
  assert.equal(parts(inner, n1).n, stuck);
  assert.ok(dataRows(DEC.decode(opfs(r, fileOf(r, n2)))).length > 100, 'the browser copy went on');

  // It comes back by itself: the next tick copies what M2 missed, and M1 is joined.
  gate.allowed = true;
  await r.clock.advance(10_000);
  await until(r, () => fileOf(r, n1).saved, 'M1 joined after the folder came back');
  assert.equal(r.state().folder?.state, 'copying');
  same((inner.items.get(n1) as MemFile).bytes(), opfs(r, fileOf(r, n1)), n1);
  const p2 = parts(inner, n2);
  assert.ok(prefixOf(p2.bytes, opfs(r, fileOf(r, n2))) && p2.bytes.length >= opfs(r, fileOf(r, n2)).length - 2000, 'M2 caught up in one part');
  assert.ok(busy.some((b) => b.key === fileOf(r, n1).id && b.done < b.total), 'the join of M1 was a wait with bytes');

  // Refused again, everything stops meanwhile, then "Reconnect folder" (the same folder posted again).
  gate.allowed = false;
  await r.clock.advance(20_000);
  await r.run(r.client.stopLog());
  await r.clock.advance(1500);
  await r.clock.advance(20_000);
  assert.equal(fileOf(r, n2).saved, false);
  assert.equal(r.state().problems.filter((p) => /can no longer be written/.test(p)).length, 2, 'one line per refusal');
  gate.allowed = true;
  await r.run(r.client.folder(asHandle(folder)));
  await until(r, () => fileOf(r, n2).saved, 'M2 joined after the reconnect');
  same((inner.items.get(n2) as MemFile).bytes(), opfs(r, fileOf(r, n2)), n2);
  assert.equal(r.state().folder?.state, 'copying');
  await until(r, () => r.files().every((f) => f.saved), 'every file joined');
  for (const f of r.files()) same((inner.items.get(f.name) as MemFile).bytes(), opfs(r, f), f.name);
  assert.equal(inner.names().filter((n) => n.endsWith('.parts')).length, 0, 'no parts folder left');
  await r.end();
});

test('K2 files created before the folder stay in the browser unless saved; another folder or none; saving needs a finished file', async () => {
  const r = makeRig();
  await r.run(r.client.start());
  await r.run(r.client.connect());
  await r.clock.advance(1500);
  await r.run(r.client.startLog([M1]));
  await r.clock.advance(5000);
  const a = new MemDir('A');
  await assert.rejects(r.run(r.client.folderSave(r.state().session as string, fileOf(r, dataName(SERIALS[0])).id)), /No folder is set/);
  await r.run(r.client.folder(asHandle(a)));
  await r.run(r.client.startLog([M2, S1]));
  await r.clock.advance(30_000);
  const [n1, n2, n3] = [dataName(SERIALS[0]), dataName(SERIALS[1]), dataName(SERIALS[2], 1, 'HMC8042')];
  const events = r.files('events')[0];
  assert.deepEqual([fileOf(r, n1).toFolder, events.toFolder, fileOf(r, n2).toFolder, fileOf(r, n3).toFolder], [false, false, true, true]);
  assert.deepEqual(a.names(), [partsDirName(n2), partsDirName(n3)], 'nothing of the files made before');
  await assert.rejects(r.run(r.client.folderSave(events.session, events.id)), /still being written: stop its log first/);
  await assert.rejects(r.run(r.client.folderSave(events.session, fileOf(r, n2).id)), /is being copied: it is joined in the folder when its log stops/);
  await assert.rejects(r.run(r.client.folderSave(events.session, 'j999999')), /No such file/);

  // Another folder while M2 and S1 log: their parts in A go, and they start again, whole, in B.
  const b = new MemDir('B');
  await r.run(r.client.folder(asHandle(b)));
  assert.deepEqual(a.names(), [], 'the parts left in A are removed');
  assert.equal(r.state().folder?.name, 'B');
  await r.clock.advance(20_000);
  assert.ok(parts(b, n2).n >= 2);
  assert.ok(prefixOf(parts(b, n2).bytes, opfs(r, fileOf(r, n2))), 'from the first byte');

  // M1 (made before any folder) is saved by hand once stopped, whole; again gives a second name.
  await r.run(r.client.stopLog([M1]));
  await r.clock.advance(1500);
  const f1 = fileOf(r, n1);
  await r.run(r.client.folderSave(f1.session, f1.id));
  same((b.items.get(n1) as MemFile).bytes(), opfs(r, f1), n1);
  assert.deepEqual([fileOf(r, n1).saved, fileOf(r, n1).target, fileOf(r, n1).toFolder], [true, n1, false]);
  await r.run(r.client.folderSave(f1.session, f1.id));
  assert.equal(fileOf(r, n1).target, `HMC8012_${SERIALS[0]}_1-2.CSV`, 'pickTarget: a suffix on a clash');
  same((b.items.get(fileOf(r, n1).target) as MemFile).bytes(), opfs(r, f1), 'the second copy');

  // No folder: M2 and S1 stay in the browser from then on (their parts go), and new files too.
  await r.run(r.client.folder(null));
  assert.equal(r.state().folder, null);
  assert.deepEqual(b.names(), [n1, `HMC8012_${SERIALS[0]}_1-2.CSV`].sort());
  assert.deepEqual([fileOf(r, n2).toFolder, fileOf(r, n2).copied, fileOf(r, n2).target], [false, 0, '']);
  await r.run(r.client.startLog([S2]));
  await r.clock.advance(15_000);
  assert.equal(fileOf(r, dataName(SERIALS[3], 1, 'HMC8042')).toFolder, false);
  await r.run(r.client.stopLog());
  await r.clock.advance(1500);
  assert.deepEqual(b.names(), [n1, `HMC8012_${SERIALS[0]}_1-2.CSV`].sort(), 'nothing joined without a folder');
  const f2 = fileOf(r, n2);
  const got = await r.run(r.client.download(f2.session, f2.id));
  same(new Uint8Array(await got.blob.arrayBuffer()), opfs(r, f2), 'Download as before');
  await r.end();
});

test('K2 recovered files: saved to the folder, joined from their parts where they were copied; listed as saved later and never pruned', async () => {
  const first = makeRig();
  await first.run(first.client.start());
  await first.run(first.client.connect());
  await first.clock.advance(1500);
  const folder = new MemDir('Logs');
  await first.run(first.client.folder(asHandle(folder)));
  await first.run(first.client.startLog([M1]));
  await first.clock.advance(35_000);
  const n1 = dataName(SERIALS[0]);
  const copied = parts(folder, n1);
  assert.ok(copied.n >= 3);
  // The tab dies: no stop, no shutdown.
  await first.clock.advance(300);
  first.root.crash();

  const r = makeRig({ root: first.root, start: 50_000_000, iso: '2026-12-15T11:00:00.000+01:00' });
  await r.run(r.client.start());
  const old = r.files().filter((f) => !f.current);
  const d1 = old.find((f) => f.name === n1) as FileView;
  const ev = old.find((f) => f.kind === 'events') as FileView;
  assert.deepEqual([d1.state, d1.toFolder, d1.target, d1.copied, d1.saved], ['interrupted', true, n1, copied.bytes.length, false]);
  assert.deepEqual([ev.state, ev.toFolder, ev.saved], ['interrupted', false, false], 'the events file was made before the folder');
  await assert.rejects(r.run(r.client.folderSave(d1.session, d1.id)), /No folder is set/);
  await r.run(r.client.folder(asHandle(folder)));
  const kept = new Uint8Array(await (await r.run(r.client.download(d1.session, d1.id))).blob.arrayBuffer());
  assert.ok(prefixOf(copied.bytes, kept) && kept.length > copied.bytes.length, 'what was kept goes past the parts');
  await r.run(r.client.folderSave(d1.session, d1.id));
  same((folder.items.get(n1) as MemFile).bytes(), kept, `${n1} from its parts and the rest of its journal file`);
  assert.equal(folder.items.has(partsDirName(n1)), false, 'its parts folder is gone');
  const evKept = new Uint8Array(await (await r.run(r.client.download(ev.session, ev.id))).blob.arrayBuffer());
  await r.run(r.client.folderSave(ev.session, ev.id));
  same((folder.items.get(ev.name) as MemFile).bytes(), evKept, 'the events file, whole');
  const now = r.files().filter((f) => !f.current);
  for (const f of now) if (f.id === d1.id || f.id === ev.id) assert.deepEqual([f.saved, f.state, f.target, f.copied], [true, 'ready', f.name, f.size]);
  await r.end();

  // Two days later: still listed (saved, with their names in the folder) and still downloadable (D49).
  const later = makeRig({ root: first.root, start: 90_000_000, iso: '2026-12-17T12:00:00.000+01:00' });
  await later.run(later.client.start());
  const again = later.files().filter((f) => f.session === d1.session);
  assert.equal(again.length, old.filter((f) => f.session === d1.session).length, 'nothing pruned');
  const l1 = again.find((f) => f.id === d1.id) as FileView;
  assert.deepEqual([l1.saved, l1.target, l1.state], [true, n1, 'ready']);
  same(new Uint8Array(await (await later.run(later.client.download(l1.session, l1.id))).blob.arrayBuffer()), kept, 'Download after two days');
  await later.end();
});

// BL525: Delete of a file is refused while a `copy` wait runs for it (its join would fail, the file gone from the
// browser), and the events file says where the run's files were copied (set, refused, back, a save, reconnected,
// cleared). BL527: the wait carries the file's session with its id.
test('BL525/BL527 Delete waits for the copy; the folder writes its own events lines; a copy wait names its session', async () => {
  const r = makeRig();
  const copies: { key: string | null; session?: string; done: number; total: number }[] = [];
  r.client.subscribe((v) => v.state?.busy.forEach((b) => b.what === 'copy' && copies.push({ ...b })));
  await r.run(r.client.start());
  const inner = new MemDir('picked');
  const gate: Gate = { allowed: true, writeMs: 40, clock: r.clock };
  const folder = guarded(inner, gate);
  await r.run(r.client.folder(asHandle(folder)));
  await r.run(r.client.connect());
  await r.clock.advance(1500);
  await r.run(r.client.startLog([M1, M2]));
  await r.clock.advance(30_000);
  const n1 = dataName(SERIALS[0]);
  const f1 = fileOf(r, n1);
  await r.run(r.client.stopLog([M1]));
  // Its join at the close is a `copy` wait: Delete is refused meanwhile, with the file's name.
  const copying = (): boolean => r.state().busy.some((b) => b.what === 'copy' && b.key === f1.id);
  await until(r, copying, 'the join of M1 as a copy wait');
  await assert.rejects(r.run(r.client.remove(f1.session, f1.id)), new RegExp(`^Error: ${n1.replace('.', '\\.')} is being copied to the folder: delete it once the copy is done\\.$`));
  assert.ok(r.files().some((f) => f.id === f1.id && f.session === f1.session), 'still there');
  const w = copies.find((b) => b.key === f1.id);
  assert.equal(w?.session, f1.session, 'the wait names the session of its file');
  await until(r, () => fileOf(r, n1).saved && !copying(), 'M1 joined');
  // Saved again (another copy beside it): a save line.
  await r.run(r.client.folderSave(f1.session, f1.id));
  // Refused, then back by itself; Reconnect folder; then no folder.
  gate.allowed = false;
  await r.clock.advance(30_000);
  assert.equal(r.state().folder?.state, 'refused');
  gate.allowed = true;
  await r.clock.advance(10_000);
  await until(r, () => r.state().folder?.state === 'copying', 'the folder back');
  await r.run(r.client.folder(asHandle(folder)));
  await r.run(r.client.folder(null));
  // Delete works once no copy runs for the file.
  await r.run(r.client.remove(f1.session, f1.id));
  assert.ok(!r.files().some((f) => f.id === f1.id && f.session === f1.session), 'deleted');
  const lines = r.events().filter((f) => f[1] === 'session' && f[2] === 'folder').map((f) => f[3]);
  assert.deepEqual(lines, [
    'action=set; name=picked',
    `action=save; file=${n1}; target=${n1.replace('.CSV', '-2.CSV')}`,
    'action=refused; name=picked',
    'action=copying; name=picked',
    'action=reconnected; name=picked',
    'action=cleared; name=picked',
  ]);
  await r.run(r.client.stopLog());
  await r.end();
});
