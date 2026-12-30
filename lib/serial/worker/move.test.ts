// U2a (R14, R15, D364–D366) in the worker: a logger made for the lab board while it is closed waits; it starts with
// a new journal file when the port opens; moved to the weather station it closes that file with reason `move` and goes
// on in a new file there. The page's plan (lib/logging/page/loggers.ts) gives the commands, as useLoggers does.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';

import { MemDir } from '../../logging/fakefs';
import type { JournalEntry } from '../../logging/journal';
import { csvRows } from '../../logging/testbase';
import { moveLogger, newEntry, planLoggers, placedSpec, type LoggerEntry, type Placed } from '../../logging/page/loggers';
import { waitingFor } from '../page/modelPlan';
import { SerialCore } from './core';
import type { Command, StorageEvent, WorkerEvent } from './protocol';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const cleanups: (() => unknown)[] = [];
after(async () => {
  for (const f of cleanups.splice(0)) await Promise.resolve(f()).catch(() => {});
});

async function until(what: string, ok: () => boolean, ms = 6000): Promise<void> {
  const t0 = Date.now();
  while (!ok()) {
    if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`);
    await sleep(10);
  }
}

function rig() {
  const root = new MemDir('serial');
  const events: StorageEvent[] = [];
  const replies = new Map<number, { ok: boolean; message?: string }>();
  let ready = false;
  let req = 0;
  // eslint-disable-next-line prefer-const
  let core!: SerialCore;
  const post = (m: WorkerEvent) => {
    if (m.type === 'ready') ready = true;
    else if (m.type === 'reply') replies.set(m.req, m.ok === true ? { ok: true } : { ok: false, message: (m as { message: string }).message });
    else if (m.type === 'batch') {
      if (m.storage) events.push(...m.storage);
      queueMicrotask(() => core.handle({ type: 'ack', seq: m.seq }));
    }
  };
  core = new SerialCore({ post, serial: null, local: false, root: async () => root });
  const call = async (cmd: Command & { req: number }): Promise<void> => {
    core.handle(cmd);
    await until(`reply ${cmd.type}`, () => replies.has(cmd.req));
    const r = replies.get(cmd.req)!;
    if (!r.ok) throw new Error(r.message);
  };
  cleanups.push(() => call({ type: 'dispose', req: ++req }).catch(() => undefined));
  return { root, events, core, call, next: () => ++req, isReady: () => ready };
}

const LAB = { key: 'device:lab-board', name: 'Lab board' };
const WX = { key: 'device:weather-station', name: 'Weather station' };

test('a logger made before its port opens waits, starts when it opens, and moves to another port in a new file', { timeout: 30_000 }, async () => {
  const r = rig();
  r.core.handle({ type: 'init', journal: true });
  await until('ready', r.isReady);
  const open = new Map<string, string>();
  const sourceOf = (k: string) => open.get(k) ?? null;
  const placed = new Map<string, Placed>();
  let key = 0;
  const reconcile = async (entries: readonly LoggerEntry[]) => {
    const ops = planLoggers(entries, placed, sourceOf, new Set());
    for (const op of ops) {
      if (op.op === 'remove') {
        placed.delete(op.id);
        await r.call({ type: 'logger', req: r.next(), op: 'remove', key: op.key, ...(op.reason ? { reason: op.reason } : {}) });
      } else if (op.op === 'add') {
        const e = entries.find((x) => x.id === op.id)!;
        await r.call({ type: 'logger', req: r.next(), op: 'add', key: ++key, spec: op.spec, dest: op.dest });
        placed.set(op.id, { key, source: op.source, spec: placedSpec(e, op.source), on: true, dest: op.dest, port: e.port });
      }
    }
    return ops;
  };
  const files = (type: 'open' | 'close') => r.events.filter((e): e is { type: 'open' | 'close'; entry: JournalEntry } => e.type === type && e.entry.logger === 'both');

  // The weather station is open; the logger is made for the lab board, which is not.
  await r.call({ type: 'open', req: r.next(), id: 'wx', spec: { kind: 'device', device: 'weather-station' } });
  open.set(WX.key, 'wx');
  const spec = {
    name: 'both', format: 'csv' as const, columns: ['temp', 'hum'],
    captures: [{ kind: 'regex' as const, pattern: String.raw`T1 (?<temp>-?\d+(?:\.\d+)?) C` }, { kind: 'regex' as const, pattern: String.raw`hum=(?<hum>-?\d+(?:\.\d+)?)` }],
  };
  const list = [newEntry([], LAB, spec, '#0072b2')];
  assert.deepEqual(await reconcile(list), []);
  assert.equal(waitingFor(list[0], sourceOf), 'SCOM1');
  await sleep(300);
  assert.equal(files('open').length, 0, 'no file while it waits');

  // The lab board opens: the logger starts in a new file and logs its temperature.
  await r.call({ type: 'open', req: r.next(), id: 'lab', spec: { kind: 'device', device: 'lab-board' } });
  open.set(LAB.key, 'lab');
  assert.deepEqual((await reconcile(list)).map((o) => o.op), ['add']);
  await until('the first file opens', () => files('open').length === 1);
  await sleep(2200);

  // Moved to the weather station: its file closes as moved, a new one opens there.
  const moved = moveLogger(list, list[0].id, WX)!;
  assert.deepEqual((await reconcile(moved)).map((o) => [o.op, o.op === 'remove' ? o.reason : '']), [['remove', 'move'], ['add', '']]);
  await until('closed as moved', () => files('close').length === 1);
  const first = files('close')[0].entry;
  assert.equal(first.reason, 'move');
  await until('the second file opens', () => files('open').length === 2);
  await until('a humidity row', () => (r.core as unknown as { loggers: Map<number, { records: number }> }).loggers.get(key)!.records > 0, 8000);
  await r.call({ type: 'logger', req: r.next(), op: 'stop', key });
  await until('the second file closes', () => files('close').length === 2);
  assert.equal(files('close')[1].entry.reason, 'stop');

  const session = [...r.root.items.values()].find((x) => x instanceof MemDir) as MemDir;
  const text = (e: JournalEntry) => new TextDecoder().decode((session.items.get(e.id) as unknown as { bytes(): Uint8Array }).bytes());
  const rows1 = csvRows(text(first)).slice(1);
  const rows2 = csvRows(text(files('close')[1].entry)).slice(1);
  assert.ok(rows1.length >= 1 && rows1.every((row) => /^\d+\.\d+$/.test(row[0]) && row[1] === ''), JSON.stringify(rows1));
  assert.ok(rows2.length >= 1 && rows2.every((row) => row[0] === '' && /^\d+\.\d+$/.test(row[1])), JSON.stringify(rows2));
  await r.call({ type: 'close', req: r.next(), id: 'lab' });
  await r.call({ type: 'close', req: r.next(), id: 'wx' });
});

// W2 (R37, D660): the page gives each source its port name in the source options (a simulated device's SCOMn, a real
// port's label) and again when it is renamed; a text logger's {port} writes it. Options for a source not yet open are
// dropped without harm (the open carries the name).
test('{port} in the worker: the name from the open options, then a rename', { timeout: 30_000 }, async () => {
  const r = rig();
  r.core.handle({ type: 'init', journal: true });
  await until('ready', r.isReady);
  r.core.handle({ type: 'options', id: 'dev-lab-board', options: { name: 'early' } });
  await r.call({ type: 'open', req: r.next(), id: 'dev-lab-board', spec: { kind: 'device', device: 'lab-board' }, options: { name: 'SCOM1' } });
  await r.call({ type: 'logger', req: r.next(), op: 'add', key: 1, spec: { name: 'tpl', format: 'text', template: '{port}: {line}', rule: { sources: ['dev-lab-board'] } }, dest: 'browser' });
  const logger = () => (r.core as unknown as { loggers: Map<number, { records: number }> }).loggers.get(1)!;
  await until('a row', () => logger().records > 0, 8000);
  r.core.handle({ type: 'options', id: 'dev-lab-board', options: { name: 'Renamed' } });
  const n = logger().records;
  await until('a row after the rename', () => logger().records > n + 1, 8000);
  await r.call({ type: 'logger', req: r.next(), op: 'stop', key: 1 });
  const closed = () => r.events.filter((e): e is { type: 'close'; entry: JournalEntry } => e.type === 'close' && e.entry.logger === 'tpl');
  await until('the file closes', () => closed().length === 1);
  const session = [...r.root.items.values()].find((x) => x instanceof MemDir) as MemDir;
  const text = new TextDecoder().decode((session.items.get(closed()[0].entry.id) as unknown as { bytes(): Uint8Array }).bytes());
  const rows = text.split('\n').filter((l) => l && !l.startsWith('#'));
  assert.ok(rows.length >= 2, text);
  assert.ok(rows.every((l) => /^(SCOM1|Renamed): /.test(l)), text);
  assert.ok(rows[0].startsWith('SCOM1: ') && rows[rows.length - 1].startsWith('Renamed: '), text);
  await r.call({ type: 'close', req: r.next(), id: 'dev-lab-board' });
});
