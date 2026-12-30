// The read of a log still being written (D465, BL612) all the way through the serial monitor: SerialClient, messages,
// SerialCore, LogHost. The read itself, its slices and its ends are the shared engine's (lib/logging/worker/client.test.ts).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';

import { MemDir } from '../../logging/fakefs';
import type { JournalEntry } from '../../logging/journal';
import { SerialClient, type WorkerLike } from '../client';
import { SerialCore } from './core';
import type { Command } from './protocol';

const cleanups: (() => unknown)[] = [];
after(async () => {
  for (const f of cleanups.splice(0)) await Promise.resolve(f()).catch(() => {});
});

async function until(what: string, ok: () => boolean, ms = 5000): Promise<void> {
  const t0 = Date.now();
  while (!ok()) {
    if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`);
    await new Promise((r) => setTimeout(r, 5));
  }
}

test('open log: read while the worker waits for a batch’s acknowledgement, and cut off by a restart', { timeout: 30_000 }, async () => {
  const root = new MemDir('serial');
  let acks = true;
  let reads = true;
  const spawn = (): WorkerLike => {
    const ch = new MessageChannel();
    const core = new SerialCore({ post: (m, t) => ch.port2.postMessage(m, t ?? []), serial: null, local: false, root: async () => root });
    ch.port2.onmessage = (e) => core.handle(e.data as Command);
    const w: WorkerLike = {
      onmessage: null,
      onerror: null,
      postMessage(m, t) {
        const { type } = m as Command;
        if ((acks || type !== 'ack') && (reads || type !== 'readOpen')) ch.port1.postMessage(m, t ?? []);
      },
      terminate() {
        core.handle({ type: 'dispose', req: -1 });
        ch.port1.close();
        ch.port2.close();
      },
    };
    ch.port1.onmessage = (e) => w.onmessage?.(e);
    return w;
  };
  const c = await SerialClient.open({ spawn, loadCore: () => Promise.reject(new Error('no page core here')) });
  cleanups.push(() => c.dispose());
  assert.equal(c.canReadOpen, true);
  let entry: JournalEntry | undefined;
  c.on('storage', (e) => {
    if (e.type === 'open') entry = e.entry;
  });
  await c.addLogger({ name: 'notes', format: 'text', clockLine: false, time: 'none' });
  const m = await c.openSource('w', { kind: 'device', device: 'weather-station' });
  await until('the file and a line', () => entry !== undefined && m.size >= 1);

  acks = false;
  const { batches } = c.recv;
  c.note('w', 'one');
  await until('the batch that is not acknowledged', () => c.recv.batches > batches);
  c.note('w', 'two');
  const seen: [number, number][] = [];
  const got = await c.readOpen(entry!.id, (done, of) => seen.push([done, of]));
  const text = await got.blob.text();
  assert.equal(got.open, true);
  assert.match(text, /temp=.*\n(.*\n)*.*two/, 'every line up to the question, also those not in a batch yet');
  assert.deepEqual(seen, [[got.blob.size, got.blob.size]]);

  acks = true;
  reads = false;
  const cut = assert.rejects(c.readOpen(entry!.id, () => assert.fail('nothing came')), { name: 'AbortError' });
  await c.restart();
  await cut;
  assert.equal(c.canReadOpen, true);
  await c.dispose();
  assert.equal(c.canReadOpen, false);
});

test('open log: on the page core the read is refused at once', { timeout: 30_000 }, async () => {
  const c = await SerialClient.open({ spawn: null, loadCore: async () => SerialCore, journal: false });
  cleanups.push(() => c.dispose());
  assert.equal(c.canReadOpen, false);
  await assert.rejects(c.readOpen('j000001', () => undefined), { message: 'no worker to read an open log' });
});
