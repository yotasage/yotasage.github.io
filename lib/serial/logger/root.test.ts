import test from 'node:test';
import assert from 'node:assert/strict';

import { MemDir, rig } from './fakefs';
import { serialRoot, openRoot } from './files';
import { Journal, sessionLock } from './journal';
import { heldSessions } from './recover';
import { SERIAL_ROOT, type LogRoot } from './root';

const OTHER: LogRoot = { opfs: 'other', lockPrefix: 'other-journal:', idbName: 'other_v1', pickerId: 'other-logs' };

/** `navigator` with Web Locks (never contended) and a private storage, for as long as `run` takes. */
async function withBrowser(run: (held: Set<string>, opfs: MemDir) => Promise<void>): Promise<void> {
  const held = new Set<string>();
  const opfs = new MemDir('');
  const locks = {
    request: async (name: string, fn: () => Promise<void>): Promise<void> => {
      held.add(name);
      await fn();
      held.delete(name);
    },
    query: async () => ({ held: [...held].map((name) => ({ name, mode: 'exclusive' })), pending: [] }),
  };
  const before = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks, storage: { getDirectory: async () => opfs } } });
  try {
    await run(held, opfs);
  } finally {
    if (before) Object.defineProperty(globalThis, 'navigator', before);
    else delete (globalThis as { navigator?: unknown }).navigator;
  }
}

test('root: the serial monitor\'s names are the ones released versions wrote', () => {
  assert.deepEqual(SERIAL_ROOT, { opfs: 'serial', lockPrefix: 'serial-journal:', idbName: 'yotasage_serial_v1', pickerId: 'serial-logs' });
  assert.equal(sessionLock('s-abc'), 'serial-journal:s-abc');
  assert.equal(sessionLock('s-abc', OTHER.lockPrefix), 'other-journal:s-abc');
});

test('root: a journal locks its session under its own prefix, and each prefix lists only its own sessions', async () => {
  await withBrowser(async (held, opfs) => {
    const serial = await Journal.start(await serialRoot());
    const other = await Journal.start(await openRoot(OTHER), { lockPrefix: OTHER.lockPrefix });
    assert.deepEqual(opfs.names(), ['other', 'serial']);
    assert.deepEqual([...held].sort(), [`other-journal:${other.session}`, `serial-journal:${serial.session}`]);
    assert.deepEqual([...(await heldSessions())], [serial.session]);
    assert.deepEqual([...(await heldSessions(OTHER.lockPrefix))], [other.session]);
    serial.dispose();
    other.dispose();
    await new Promise((r) => setImmediate(r));
    assert.deepEqual([...held], [], 'the locks go with the journals');
  });
});

test('root: a journal\'s manifest is still version 1', async () => {
  const { j, dir } = await rig();
  const text = new TextDecoder().decode(dir.file('manifest-1.json').bytes());
  assert.ok(text.startsWith(`{"v":1,"session":"${j.session}","seq":1,`), text);
});
