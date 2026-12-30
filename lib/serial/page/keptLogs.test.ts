import test from 'node:test';
import assert from 'node:assert/strict';

import { BASE } from '../../logging/testbase';
import { FakeTime, lines, logFile, MemDir, settle } from '../../logging/fakefs';
import { Journal } from '../../logging/journal';
import { clearKept, keptSize, type ClearResult, type KeptHook } from './keptLogs';

type Cleared = Extract<ClearResult, { bytes: number }>;

async function journal(root: MemDir) {
  const time = new FakeTime();
  time.now = 1000;
  return Journal.start(root, { lock: false, wall: () => BASE + time.now, mono: time.clock, timer: time.timer });
}

/** Two sessions: a dead one with a closed file, and a live one (held) with an open file. */
async function two() {
  const root = new MemDir('serial');
  const dead = await journal(root);
  const a = logFile('old-2026-03-28-120000.txt');
  dead.open(a);
  await settle();
  dead.write(a, lines(0, 30));
  dead.close(a, 'stop');
  dead.flush();
  await settle();
  const live = await journal(root);
  const b = logFile('temp-2026-03-28-130000.txt');
  live.open(b);
  await settle();
  live.write(b, lines(0, 10));
  live.flush();
  await settle();
  return { root, dead, live, b };
}

test('the size of the logs kept in this browser, and a running logger named', async () => {
  const { root, live } = await two();
  const held = new Set([live.session]);
  const k = await keptSize(root, held);
  assert.equal(k.sessions, 2);
  assert.ok(k.bytes >= 40 * 67, `bytes ${k.bytes}`);
  assert.ok(k.files >= 4, 'two journals and their manifests');
  assert.deepEqual(k.running, ['temp']);
  assert.equal(k.onlyHere, 1, 'the dead session\'s closed file was never saved elsewhere');
  const r = await clearKept(root, held, null);
  assert.deepEqual(r, { refused: ['temp'] });
  assert.equal((await keptSize(root, held)).sessions, 2, 'nothing removed');
});

test('clearing removes dead sessions, keeps another live tab\'s files, forgets this tab\'s through its hook', async () => {
  const { root, live, b } = await two();
  live.close(b, 'stop');
  live.flush();
  await settle();
  const held = new Set([live.session]);
  const before = await keptSize(root, held);
  const r = (await clearKept(root, held, null)) as Cleared;
  assert.ok(!('refused' in r && r.refused));
  assert.equal(r.sessions, 1);
  const after = await keptSize(root, held);
  assert.equal(r.bytes, before.bytes - after.bytes, 'freed what it says');
  assert.equal(r.keptBytes, after.bytes, 'another tab\'s files are kept');
  // this tab's own session: its hook forgets the files; a running logger there refuses
  let forgot = 0;
  const hook = (running: string[]): KeptHook => ({
    session: () => live.session, running: () => running, forget: async () => {
      forgot++;
      const d = root.items.get(live.session) as MemDir;
      for (const n of d.names().filter((x) => /^j\d+$/.test(x))) await d.removeEntry(n).catch(() => undefined);
      return { bytes: 0, files: 0 };
    }, dropFolder: () => undefined,
  });
  assert.deepEqual(await clearKept(root, held, hook(['bench'])), { refused: ['bench'] });
  const was = (await keptSize(root, held)).bytes;
  const r2 = (await clearKept(root, held, hook([]))) as Cleared;
  assert.ok(!r2.refused && r2.files === 1 && r2.keptBytes === 0 && forgot === 1);
  assert.equal(r2.bytes, was - (await keptSize(root, held)).bytes, 'this tab’s freed bytes are measured');
  assert.ok(r2.bytes >= 10 * 67);
});
