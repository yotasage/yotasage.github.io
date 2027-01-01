// Three tools' logs in one browser (L6, D36): the serial monitor's, Instrument control's (a folder of its own, its locks
// under the serial monitor's prefix) and a tool with everything of its own, as the Log hub will have. Looking, pruning,
// counting, clearing and the kept folder of one leave the others byte for byte, and no live session is touched.
import test from 'node:test';
import assert from 'node:assert/strict';

import { bytesOf, withBrowser, type FakeBrowser } from '../fakebrowser';
import { lines, logFile, settle, type MemDir } from '../fakefs';
import { openRoot } from '../files';
import { Journal } from '../journal';
import { scanRoot } from '../recover';
import { SERIAL_ROOT, type LogRoot } from '../root';
import { loadFolder, pickFolder, saveFolder } from './folder';
import { keptHook, setKeptHook, type KeptHook } from './keptHook';
import { keptStore } from './keptStore';
import { logRows } from './logs';
import { lateRows, offerRows } from './recoverOffer';

const BENCH: LogRoot = { opfs: 'bench', lockPrefix: 'serial-journal:', idbName: 'yotasage_bench_v1', pickerId: 'bench-logs' };
const HUB: LogRoot = { opfs: 'log-hub', lockPrefix: 'log-hub-journal:', idbName: 'log_hub_v1', pickerId: 'log-hub-logs' };
const ROOTS = [SERIAL_ROOT, BENCH, HUB];

const t = (k: string, v?: object): string => `${k.replace('serialFilesStore.store.', '')}${v ? JSON.stringify(v) : ''}`;
const storeOf = (root: LogRoot) =>
  keptStore({
    root, id: `${root.opfs}-logs`, title: `${root.opfs}.title`, keysTitle: `${root.opfs}.keys`, keyPrefix: `${root.opfs}.`,
    keyMeaning: (k) => (k.endsWith('.known') ? 'word' : null),
  });

interface Filled {
  /** A session whose tab died: a log saved days ago, one saved nowhere else, one open when it died. */
  dead: string;
  /** Live sessions of three tabs: one writes, one has only a closed log, one has none yet (what a prune takes first). */
  writing: Journal;
  idle: Journal;
  live: string[];
  open: ReturnType<typeof logFile>;
}

async function fill(b: FakeBrowser, root: LogRoot, n: number): Promise<Filled> {
  const dir = await openRoot(root);
  const o = { lockPrefix: root.lockPrefix, timer: () => 0 };
  const put = async (j: Journal, name: string, close = true) => {
    const f = logFile(`${name}-${root.opfs}.txt`);
    j.open(f);
    await settle();
    f.bytes = n * 67;
    f.records = n;
    j.write(f, lines(0, n));
    if (close) j.close(f, 'stop');
    j.flush();
    await settle();
    return f;
  };
  const d = await Journal.start(dir, { ...o, wall: () => Date.now() - 3 * 86_400_000 });
  await put(d, 'saved');
  d.markDone(d.entries[0]);
  await put(d, 'closed');
  await put(d, 'cut', false);
  b.held.delete(root.lockPrefix + d.session);
  folderOf(b, root).crash();
  const writing = await Journal.start(dir, o);
  const open = await put(writing, 'running', false);
  const idle = await Journal.start(dir, o);
  await put(idle, 'done');
  // open since yesterday, so it comes before the others: the browser refuses to take away files they hold open, and a prune ends there
  const fresh = await Journal.start(dir, { ...o, wall: () => Date.now() - 86_400_000 });
  return { dead: d.session, writing, idle, open, live: [writing, idle, fresh].map((j) => j.session).sort() };
}

const folderOf = (b: FakeBrowser, root: LogRoot): MemDir => b.opfs.items.get(root.opfs) as MemDir;
const sessionBytes = (b: FakeBrowser, root: LogRoot, s: string) => bytesOf(folderOf(b, root).items.get(s) as MemDir);
const sizeOf = (x: Record<string, string>): number => Object.values(x).reduce((a, s) => a + s.length, 0);

/** Every root filled with logs of its own size, and `run` for each in turn: whatever it does, the others stay as they were. */
async function each(run: (b: FakeBrowser, root: LogRoot, f: Filled) => Promise<void>): Promise<void> {
  for (const root of ROOTS) {
    await withBrowser(async (b) => {
      const filled = new Map<LogRoot, Filled>();
      for (const [i, r] of ROOTS.entries()) {
        filled.set(r, await fill(b, r, 10 * (i + 1)));
        await saveFolder(r, { kind: 'directory', name: `${r.opfs}-folder` } as FileSystemDirectoryHandle);
      }
      const others = ROOTS.filter((r) => r !== root);
      const before = others.map((r) => bytesOf(folderOf(b, r)));
      assert.ok(before.every((x) => sizeOf(x) > 1000));
      await run(b, root, filled.get(root) as Filled);
      for (const [i, r] of others.entries()) {
        assert.deepEqual(bytesOf(folderOf(b, r)), before[i], `${r.opfs} changed by ${root.opfs}`);
        assert.equal((await loadFolder(r))?.name, `${r.opfs}-folder`);
      }
    });
  }
}

test('a look at one root finds and prunes its dead session only, leaves its live ones, and never sees another tool\'s', async () => {
  await each(async (b, root, f) => {
    const before = f.live.map((s) => sessionBytes(b, root, s));
    const pruned = { current: false };
    const found = await scanRoot(root, () => null, pruned);
    assert.ok(pruned.current);
    assert.deepEqual(
      found.logs.map((l) => [l.session, l.entry.name, l.status]),
      [[f.dead, `closed-${root.opfs}.txt`, 'browser'], [f.dead, `cut-${root.opfs}.txt`, 'interrupted']],
      'the log saved days ago is pruned',
    );
    assert.deepEqual(found.others, f.live);
    assert.deepEqual(f.live.map((s) => sessionBytes(b, root, s)), before, 'live sessions as they were');
    assert.deepEqual((await scanRoot(root, () => f.idle.session, pruned)).others, f.live.filter((s) => s !== f.idle.session), 'this tab is not another');
    // the lock of the tab that writes is freed late (BL841): its log is offered then, by its own tool alone
    b.held.delete(root.lockPrefix + f.writing.session);
    for (const r of ROOTS) {
      const again = await scanRoot(r, () => null, { current: true });
      const rows = lateRows(logRows([], null, again.logs), found.others, again.others, new Set());
      assert.deepEqual(rows.map((x) => x.entry.name), r === root ? [`running-${root.opfs}.txt`] : []);
    }
  });
});

test('a page that looks a second time prunes nothing, and its own session is alive to it also without a lock', async () => {
  await each(async (b, root, f) => {
    b.held.delete(root.lockPrefix + f.idle.session);
    const before = bytesOf(folderOf(b, root));
    const found = await scanRoot(root, () => f.idle.session, { current: true });
    assert.deepEqual(bytesOf(folderOf(b, root)), before);
    assert.ok(found.logs.length === 3 && found.logs.every((l) => l.session === f.dead), 'this tab\'s logs are not an earlier visit\'s');
    assert.deepEqual(offerRows(logRows([], null, found.logs), new Set()).map((r) => r.entry.name), [`cut-${root.opfs}.txt`]);
  });
});

test('a session that begins while the locks are asked for is this tab\'s, not a dead one to prune', async () => {
  await withBrowser(async (b) => {
    const j = await Journal.start(await openRoot(HUB), { lockPrefix: HUB.lockPrefix, timer: () => 0 });
    b.held.clear(); // the answer about the locks came before its lock was there
    let own: string | null = null;
    const { query } = navigator.locks;
    navigator.locks.query = async () => {
      const r = await query();
      own = j.session;
      return r;
    };
    await scanRoot(HUB, () => own, { current: false });
    assert.deepEqual(folderOf(b, HUB).names(), [j.session]);
  });
});

test('the storage manager gives each root its own size, counts, keys and folder', async () => {
  await each(async (b, root) => {
    const kept = Object.fromEntries(ROOTS.flatMap((r) => [[`${r.opfs}.known`, 'x'], [`${r.opfs}.new`, 'yy']]));
    const names = Object.keys(kept);
    const storage = { length: names.length, key: (i: number) => names[i], getItem: (k: string) => kept[k], setItem: () => assert.fail('written'), removeItem: () => assert.fail('removed') };
    const before = bytesOf(folderOf(b, root));
    const v = await storeOf(root).view(t, storage);
    assert.equal(v.bytes, sizeOf(before), 'every file of the root, and no other');
    assert.match(v.detail, /^detail.*"sessions":4/);
    assert.deepEqual(v.notes, ['onlyHere{"n":3}', `folder{"name":"${root.opfs}-folder"}`]);
    assert.deepEqual([v.id, v.title, v.keysTitle], [`${root.opfs}-logs`, `${root.opfs}.title`, `${root.opfs}.keys`]);
    assert.deepEqual(v.keys.map((k) => [k.key, k.meaning]), [[`${root.opfs}.known`, 'word'], [`${root.opfs}.new`, '']]);
    assert.deepEqual(bytesOf(folderOf(b, root)), before, 'looking changes nothing');
  });
});

test('"Clear logs" of one root is refused for its own running logger only, then clears its dead session and folder only', async () => {
  await each(async (b, root, f) => {
    const store = storeOf(root);
    const before = bytesOf(folderOf(b, root));
    assert.deepEqual(await store.clear(t), { ok: false, message: 'refused{"names":"running"}' });
    assert.deepEqual(bytesOf(folderOf(b, root)), before);
    assert.equal((await loadFolder(root))?.name, `${root.opfs}-folder`);
    f.writing.close(f.open, 'stop');
    f.writing.flush();
    await settle();
    const kept = f.live.map((s) => sessionBytes(b, root, s));
    const r = await store.clear(t); // while the other tools' loggers write
    assert.ok(r.ok && r.message.startsWith('cleared') && r.message.includes('keptOther'), r.message);
    assert.deepEqual(folderOf(b, root).names(), f.live, 'the sessions of other tabs stay');
    assert.deepEqual(f.live.map((s) => sessionBytes(b, root, s)), kept);
    assert.equal((await store.view(t, null)).bytes, kept.reduce((a, x) => a + sizeOf(x), 0));
    assert.equal(await loadFolder(root), null);
  });
});

test('"Clear logs" asks the page of its own tool, and a page that closes takes only its own hook away', async () => {
  await withBrowser(async (b) => {
    const mine = await fill(b, HUB, 5);
    const other = await fill(b, SERIAL_ROOT, 5);
    for (const x of [mine, other]) {
      x.writing.close(x.open, 'stop');
      x.writing.flush();
    }
    await settle();
    const calls: string[] = [];
    const hook = (name: string, session: string, running: string[]): KeptHook => ({
      session: () => session,
      running: () => running,
      forget: async () => {
        calls.push(`${name} forget`);
        return { bytes: 0, files: 0 };
      },
      dropFolder: () => void calls.push(`${name} drop`),
    });
    setKeptHook(SERIAL_ROOT, hook('serial', other.idle.session, ['serial logger']));
    setKeptHook(HUB, hook('hub', mine.idle.session, []));
    try {
      const serial = bytesOf(folderOf(b, SERIAL_ROOT));
      assert.equal((await storeOf(SERIAL_ROOT).clear(t)).message, 'refused{"names":"serial logger"}');
      assert.ok((await storeOf(HUB).clear(t)).ok, 'the serial monitor\'s logger is not in its way');
      assert.deepEqual(calls, ['hub forget', 'hub drop']);
      assert.deepEqual(bytesOf(folderOf(b, SERIAL_ROOT)), serial);
      setKeptHook(HUB, null);
      assert.equal(keptHook(HUB), null);
      assert.ok(keptHook(SERIAL_ROOT), 'still there');
    } finally {
      for (const r of ROOTS) setKeptHook(r, null);
    }
  });
});

test('nothing is made by looking or clearing where nothing is kept; each tool has its own picker id and database', async () => {
  await withBrowser(async (b) => {
    const v = await storeOf(HUB).view(t, null);
    assert.deepEqual([v.bytes, v.canClear, v.detail], [0, false, 'none']);
    assert.ok((await storeOf(HUB).clear(t)).ok);
    assert.deepEqual(b.opfs.names(), []);
    for (const r of ROOTS) assert.equal(((await pickFolder(r)) as { why: string }).why, 'cancel');
    assert.deepEqual(b.picked, ['serial-logs', 'bench-logs', 'log-hub-logs']);
    b.dbs.clear();
    await saveFolder(SERIAL_ROOT, { kind: 'directory', name: 'x' } as FileSystemDirectoryHandle);
    assert.deepEqual([...b.dbs.keys()], ['yotasage_serial_v1']);
    assert.deepEqual(b.dbs.get('yotasage_serial_v1')?.get('handles')?.get('folder'), { kind: 'directory', name: 'x' }, 'store and key as released versions wrote them');
  });
});

test('pruning and clearing leave what is no session folder (Instrument control keeps names and its debug log beside them)', async () => {
  await withBrowser(async (b) => {
    const dir = await openRoot(HUB);
    await dir.getFileHandle('names.json', { create: true });
    await dir.getDirectoryHandle('debug', { create: true });
    await fill(b, HUB, 3);
    b.held.clear();
    folderOf(b, HUB).crash();
    await scanRoot(HUB, () => null, { current: false });
    assert.equal(folderOf(b, HUB).names().length, 5, 'three sessions with logs and the two');
    assert.ok((await storeOf(HUB).clear(t)).ok);
    assert.deepEqual(folderOf(b, HUB).names(), ['debug', 'names.json']);
  });
});

test('clear: a browser that cannot say which sessions are live clears nothing', async () => {
  await each(async (b, root) => {
    const before = bytesOf(folderOf(b, root));
    const locks = (navigator as unknown as { locks: { query(): Promise<unknown> } }).locks;
    locks.query = () => Promise.reject(new Error('no locks now'));
    const r = await storeOf(root).clear(t);
    assert.deepEqual(r, { ok: false, message: 'failed{"message":"no locks now"}' });
    assert.deepEqual(bytesOf(folderOf(b, root)), before);
    assert.equal((await loadFolder(root))?.name, `${root.opfs}-folder`);
  });
});
