import test from 'node:test';
import assert from 'node:assert/strict';

import type { MemDir } from '../../serial/logger/fakefs';
import type { LogFile } from '../../serial/logger/sink';
import { PENDING_MAX } from './events';
import { PENDING_FILE, recoverPending } from './pending';
import { recoverFiles, tidy } from './store';
import { bench, type Bench, DEC, eventLines } from './testrig';

const sessionDir = (b: Bench): MemDir => b.root.items.get(b.store.session) as MemDir;
const pendingText = (b: Bench): string | null => {
  const f = sessionDir(b).items.get(PENDING_FILE);
  return f === undefined ? null : DEC.decode((f as { bytes(): Uint8Array }).bytes());
};
/** The text of each events file of the bench's session, by name. */
const eventFiles = (b: Bench): Map<string, string> => {
  const out = new Map<string, string>();
  for (const f of b.store.list()) if (f.kind === 'events') out.set(f.name, DEC.decode(sessionDir(b).file(f.id).bytes()));
  return out;
};
/** `n` events while no events file is open, one per ms. */
async function keep(b: Bench, n: number, from = 0): Promise<string[]> {
  for (let i = 0; i < n; i++) {
    b.events.note(`kept ${from + i}`);
    if (n <= 1000 || i === 0) await b.clock.advance(1);
  }
  return Array.from({ length: n }, (_, i) => `kept ${from + i}`);
}

test('BL524: events kept between two runs survive a tab that dies, and come back as an events file on recovery', async () => {
  const b = await bench('2026-12-15T09:30:00.000+01:00');
  b.events.stop();
  await b.clock.advance(2000);
  assert.equal(pendingText(b), null, 'no file before the first kept line');
  const want = await keep(b, 120);
  const mem = sessionDir(b).file(PENDING_FILE);
  assert.equal(eventLines(pendingText(b) as string).length, 120, 'every kept line is in the file at once');
  const flushes = mem.flushes;
  await b.clock.advance(1000);
  assert.ok(mem.flushes - flushes <= 2, `flushed with the store's cadence, not per line (${mem.flushes - flushes})`);
  // The tab dies before the next run: no stop, no close.
  b.root.crash();
  const b2 = await bench('', b);
  const alive = (s: string): boolean => s === b2.store.session;
  const before = eventFiles(b2).size;
  assert.equal(await recoverPending(b.root, (s) => s === b.store.session, () => true), 0, 'a live session is left alone');
  assert.equal(await recoverPending(b.root, alive, (text, s) => b2.events.adopt(text, s)), 1);
  assert.equal(pendingText(b), null, 'the dead session\'s file is removed');
  const files = eventFiles(b2);
  assert.equal(files.size, before + 1);
  const [name, text] = [...files].at(-1) as [string, string];
  assert.match(name, /^InstrumentControl_events_2026-12-15_\d{6}(-\d)?\.txt$/);
  assert.ok(text.startsWith('# Instrument control events, format 1\n# columns: time\tsource\tkind\tdetails\n'));
  assert.ok(text.includes(`# 120 events kept by session ${b.store.session} while no events file was open`));
  assert.deepEqual(eventLines(text).map((f) => f[3]), want);
  assert.equal(b2.store.list().find((f) => f.name === name)?.rows, 120);
  // A second recovery finds nothing: nothing is written twice; tidy keeps the dead session's own events file.
  assert.equal(await recoverPending(b.root, alive, (text, s) => b2.events.adopt(text, s)), 0);
  assert.equal(eventFiles(b2).size, before + 1);
  assert.equal((await recoverFiles(b.root, alive)).length, 1);
  await tidy(b.root, alive, 0);
  await b2.end();
});

test('BL524: the next run writes the kept events once and cuts the file; it is removed at the end', async () => {
  const b = await bench('2026-12-15T09:30:00.000+01:00');
  b.events.stop();
  const want = await keep(b, 50);
  await b.clock.advance(1000);
  assert.equal(eventLines(pendingText(b) as string).length, 50);
  b.events.start();
  const file = b.events.file as LogFile;
  assert.equal(pendingText(b), '', 'cut to nothing once they are in an events file');
  const run = DEC.decode(sessionDir(b).file(b.store.entry(file).id).bytes());
  assert.deepEqual(eventLines(run).filter((f) => f[2] === 'note').map((f) => f[3]), want);
  // The tab dies during the run: recovery makes no second copy.
  b.root.crash();
  const b2 = await bench('', b);
  const alive = (s: string): boolean => s === b2.store.session;
  const before = eventFiles(b2).size;
  assert.equal(await recoverPending(b.root, alive, (text, s) => b2.events.adopt(text, s)), 0);
  assert.equal(eventFiles(b2).size, before);
  await b2.end();
  // A run that ends well: kept, written, and the empty file gone with the store.
  const b3 = await bench('', b2);
  b3.events.stop();
  await keep(b3, 3);
  b3.events.stop(true);
  assert.equal(pendingText(b3), '');
  await b3.store.shutdown();
  assert.equal(pendingText(b3), null, 'removed at the end');
  const last = [...eventFiles(b3).values()].at(-1) as string;
  assert.deepEqual(eventLines(last).filter((f) => f[2] === 'note').map((f) => f[3]), ['kept 0', 'kept 1', 'kept 2']);
});

test('BL524: past PENDING_MAX the file is appended to and rewritten once it holds twice as many; recovery keeps the last', async () => {
  const b = await bench('2026-12-15T09:30:00.000+01:00');
  b.events.stop();
  await keep(b, 2 * PENDING_MAX + 5000);
  await b.clock.advance(1000);
  const lines = eventLines(pendingText(b) as string);
  assert.equal(lines.length, PENDING_MAX + 5000, 'rewritten once at twice PENDING_MAX, appended to since');
  b.root.crash();
  const b2 = await bench('', b);
  assert.equal(await recoverPending(b.root, (s) => s === b2.store.session, (text, s) => b2.events.adopt(text, s)), 1);
  const text = [...eventFiles(b2).values()].at(-1) as string;
  const got = eventLines(text).map((f) => f[3]);
  assert.equal(got.length, PENDING_MAX);
  assert.equal(got[0], `kept ${PENDING_MAX + 5000}`);
  assert.equal(got.at(-1), `kept ${2 * PENDING_MAX + 4999}`);
  assert.ok(text.includes(`# ${PENDING_MAX + 5000} earlier events of it were not kept`));
  await b2.end();
});
