// The stores the Data tab really loads (L6): each tool's folder is counted and cleared by one of them at most, and Instrument
// control's logs, which have no store and share the serial monitor's lock prefix, by none.
import test from 'node:test';
import assert from 'node:assert/strict';

import { FakeClock } from '../bench/clock';
import { logTime } from '../bench/log/hmcFormat';
import { BenchStore, benchRoot } from '../bench/log/store';
import { bytesOf, withBrowser, type FakeBrowser } from '../logging/fakebrowser';
import { lines, logFile, settle, type MemDir } from '../logging/fakefs';
import { openRoot } from '../logging/files';
import { Journal } from '../logging/journal';
import { SERIAL_ROOT } from '../logging/root';
import { store as serialStore } from '../serial/page/logStore'; // so it is compiled: storageExtras.ts loads it by import()
import { translate } from './i18nCore';
import { EXTRA_STORES } from './storageExtras';

const t = (k: string, v?: Record<string, string | number>): string => translate('en', k, v);
const folder = (b: FakeBrowser, name: string): MemDir => b.opfs.items.get(name) as MemDir;
const size = (x: Record<string, string>): number => Object.values(x).reduce((a, s) => a + s.length, 0);

/** A dead and a live session of Instrument control, by its own storage code, each with a closed file. */
async function benchLogs(b: FakeBrowser): Promise<void> {
  const clock = new FakeClock(1000);
  for (const dead of [true, false]) {
    const time = logTime({ stamp: clock.now(), wall: Date.UTC(2026, 11, 15, 8) }, { offset: () => 60 });
    const s = await BenchStore.open(await benchRoot(), { clock, time });
    const f = s.create('HMC8012_1_2026-12-15_0900.csv', 'HMC8012:1', 'csv', clock.now());
    await settle();
    f.records = 20;
    s.write(f, lines(0, 20));
    s.close(f);
    s.flush();
    await settle();
    assert.ok(b.held.has(`serial-journal:${s.session}`), 'its lock has the serial monitor\'s prefix');
    if (dead) b.held.delete(`serial-journal:${s.session}`);
  }
}

/** A dead session of the serial monitor with a closed file. */
async function serialLogs(b: FakeBrowser): Promise<void> {
  const j = await Journal.start(await openRoot(SERIAL_ROOT), { timer: () => 0 });
  const f = logFile('temp-2026-12-15-090000.txt');
  j.open(f);
  await settle();
  j.write(f, lines(0, 10));
  j.close(f, 'stop');
  j.flush();
  await settle();
  b.held.delete(`serial-journal:${j.session}`);
}

test('the Data tab: one store for the serial monitor\'s logs, none that counts or clears Instrument control\'s', async () => {
  await withBrowser(async (b) => {
    const stores = await Promise.all(EXTRA_STORES.map((load) => load()));
    assert.equal(new Set(stores.map((s) => s.id)).size, stores.length, 'every store has an id of its own');
    assert.ok(stores.some((s) => s.id === serialStore.id) && serialStore.id === 'serial-logs');
    const counted = async () => (await Promise.all(stores.map((s) => s.view(t, null)))).map((v) => v.bytes).filter((n) => n > 0);

    await benchLogs(b);
    const bench = bytesOf(folder(b, 'bench'));
    assert.ok(size(bench) > 2 * 20 * 67);
    assert.deepEqual(await counted(), [], 'no store counts Instrument control\'s logs');

    await serialLogs(b);
    assert.deepEqual(await counted(), [size(bytesOf(folder(b, 'serial')))], 'one store, and the folder\'s size');

    const v = await serialStore.view(t, null);
    assert.equal(v.title, 'Serial monitor: logs kept in this browser');
    assert.match(v.detail, /^\d+ files in 1 sessions · /);
    for (const s of stores) assert.ok((await s.clear(t)).ok);
    assert.deepEqual(folder(b, 'serial').names(), []);
    assert.deepEqual(bytesOf(folder(b, 'bench')), bench, 'byte for byte as they were');
  });
});
