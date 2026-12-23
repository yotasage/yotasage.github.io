// The serial monitor's core and client against the real clock, run by `npm run test:timing` on a quiet PC and never
// by `npm test` or CI (T2, docs/testing/guide.md): a signal change on a silent source reaches the page within 500 ms
// (a break's start within 150 ms, its end within 200 ms of its reply); the fire hose gives over 12 000 lines in 1.2 s
// and the page applies no batch for 50 ms; a silent worker is called stalled within 2 s. What reaches the page, in
// which order, with waits that only end the test when nothing comes, is in core.test.ts.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';

import { SerialClient, type WorkerLike } from '../client';
import type { SourceMirror } from '../mirror';
import { SerialCore } from './core';
import type { Command, WorkerEvent } from './protocol';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Run after every test, passed or failed, so no device or port keeps the process alive. */
const cleanups: (() => unknown)[] = [];
after(async () => {
  for (const f of cleanups.splice(0)) await Promise.resolve(f()).catch(() => {});
});
async function opened(c: Promise<SerialClient>): Promise<SerialClient> {
  const x = await c;
  cleanups.push(() => x.dispose());
  return x;
}

async function until(what: string, ok: () => boolean, ms = 5000): Promise<void> {
  const t0 = Date.now();
  while (!ok()) {
    if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`);
    await sleep(5);
  }
}

/** A worker stand-in: the core behind a MessageChannel; `frozen` drops every message both ways (a stalled worker). */
function fakeWorker(made: { n: number }): WorkerLike & { frozen: boolean } {
  made.n++;
  const ch = new MessageChannel();
  const core = new SerialCore({ post: (m, t) => ch.port2.postMessage(m, t ?? []), serial: null, local: false });
  ch.port2.onmessage = (e) => core.handle(e.data as Command);
  unref(ch.port1);
  unref(ch.port2);
  const w: WorkerLike & { frozen: boolean } = {
    frozen: false,
    onmessage: null,
    onerror: null,
    postMessage(m, t) {
      if (!w.frozen) ch.port1.postMessage(m, t ?? []);
    },
    terminate() {
      core.handle({ type: 'dispose', req: -1 });
      unref(setTimeout(() => {
        ch.port1.close();
        ch.port2.close();
      }, 50));
    },
  };
  ch.port1.onmessage = (e) => {
    if (!w.frozen) w.onmessage?.(e);
  };
  return w;
}

function unref(x: unknown): void {
  (x as { unref?: () => void }).unref?.();
}

const noCore = () => Promise.reject(new Error('no page core in this test'));

/** Every row of the mirror, fetched with want() where it is not held; returns their texts. */
async function allRows(m: SourceMirror): Promise<string[]> {
  m.want(m.first, m.end);
  await until('rows', () => {
    for (let n = m.first; n < m.end; n++) if (!m.has(n)) return false;
    return true;
  });
  const out: string[] = [];
  for (let n = m.first; n < m.end; n++) out.push(m.text(n));
  return out;
}

test('core: DTR, RTS and a break on a silent source each reach the page within 500 ms (D124)', { timeout: 30_000 }, async () => {
  const posts: WorkerEvent[] = [];
  const core = new SerialCore({
    post: (m) => {
      posts.push(m);
      // the page acks every batch as soon as it has it
      if (m.type === 'batch') queueMicrotask(() => core.handle({ type: 'ack', seq: m.seq }));
    },
    serial: null,
    local: false,
  });
  cleanups.push(() => core.handle({ type: 'dispose', req: 99 }));
  core.handle({ type: 'init', journal: false });
  await until('ready', () => posts.some((p) => p.type === 'ready'));
  const lab = () => posts.flatMap((p) => (p.type === 'batch' ? p.sources.filter((x) => x.id === 'lab') : []));
  const replied = (req: number) => posts.some((p) => p.type === 'reply' && p.req === req);
  core.handle({ type: 'open', req: 1, id: 'lab', spec: { kind: 'device', device: 'lab-board' } });
  await until('open', () => replied(1));
  await until('help text', () => lab().some((b) => b.end > 0));
  assert.equal(lab().at(-1)!.counters.dtr, true);

  // DTR off: the lab board writes nothing more, yet the page hears DTR off at once
  let n = lab().length;
  const t0 = Date.now();
  core.handle({ type: 'signals', req: 2, id: 'lab', dtr: false });
  await until('DTR off in a batch', () => lab().slice(n).some((b) => b.counters.dtr === false), 500);
  const dtrMs = Date.now() - t0;
  assert.ok(dtrMs < 500, `${dtrMs} ms`);
  await until('reply', () => replied(2));
  await sleep(1300);
  const end = lab().at(-1)!.end;
  n = lab().length;
  await sleep(1200);
  assert.equal(lab().length, n, 'the source is silent: no batch without a change');
  assert.equal(lab().at(-1)!.end, end);

  // RTS off on the silent source
  core.handle({ type: 'signals', req: 3, id: 'lab', rts: false });
  await until('RTS off in a batch', () => lab().slice(n).some((b) => b.counters.rts === false && b.counters.dtr === false), 500);
  await until('reply', () => replied(3));

  // a break of 200 ms: on, then off, each in a batch, with no new data
  n = lab().length;
  core.handle({ type: 'break', req: 4, id: 'lab', ms: 200 });
  await until('break on in a batch', () => lab().slice(n).some((b) => b.counters.brk === true), 150);
  await until('break done', () => replied(4), 1000);
  await until('break off in a batch', () => lab().at(-1)!.counters.brk === false, 200);
  assert.equal(lab().at(-1)!.end, end, 'no new line');

  core.handle({ type: 'dispose', req: 5 });
  await until('disposed', () => replied(5));
});

test('client: the fire hose gives over 12 000 lines in 1.2 s, and the page applies no batch for 50 ms', { timeout: 30_000 }, async () => {
  const made = { n: 0 };
  const c = await opened(SerialClient.open({ spawn: () => fakeWorker(made), loadCore: noCore, journal: false }));
  assert.equal(c.kind, 'worker');
  assert.equal(c.storage, 'off');
  await c.addLogger({ name: 'seq', format: 'csv', captures: [{ kind: 'regex', pattern: String.raw`^(?<seq>\d+) ` }], columns: ['seq'] });
  const m = await c.openSource('h', { kind: 'device', device: 'fire-hose' });
  c.find('h', { text: String.raw`^\d{9}[05] `, regex: true });
  await sleep(1200);
  await c.closeSource('h');
  await until('closed', () => m.state.kind === 'closed');
  const texts = await allRows(m);
  assert.ok(texts.length > 12_000, `${texts.length} lines`);
  assert.ok(c.recv.batches > 20 && c.recv.max < 50, `${c.recv.batches} batches, longest apply ${c.recv.max.toFixed(2)} ms`);
  await c.dispose();
});

test('watchdog: a silent worker is stalled within 2 s', { timeout: 30_000 }, async () => {
  const made = { n: 0 };
  let current: (WorkerLike & { frozen: boolean }) | null = null;
  const c = await opened(SerialClient.open({
    spawn: () => (current = fakeWorker(made)), loadCore: noCore, journal: false, pingMs: 50, watchdogMs: 300,
  }));
  await c.addLogger({ name: 'raw', format: 'raw' });
  await c.addLogger({ name: 'temp', format: 'csv', captures: [{ kind: 'regex', pattern: String.raw`T1 (?<t>[\d.]+) C` }] });
  const m = await c.openSource('lab', { kind: 'device', device: 'lab-board' });
  await until('help text', () => m.size > 5);
  let stalledAfter = -1;
  c.on('stall', () => (stalledAfter = Date.now() - t0));
  const t0 = Date.now();
  current!.frozen = true;
  await until('stall', () => stalledAfter >= 0, 3000);
  assert.ok(stalledAfter < 2000, `stalled after ${stalledAfter} ms`);
  await c.dispose();
});
