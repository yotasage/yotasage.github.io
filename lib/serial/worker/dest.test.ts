// S5e1: each logger's destination in the worker (the journal's destOf), a change of it on an open file, the folder
// copy of only the folder loggers, and the page's settling of journal files (done after a download, forget on Delete).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';

import { MemDir } from '../../logging/fakefs';
import type { JournalEntry } from '../../logging/journal';
import { SerialCore } from './core';
import type { Command, StorageEvent, WorkerEvent } from './protocol';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const cleanups: (() => unknown)[] = [];
after(async () => {
  for (const f of cleanups.splice(0)) await Promise.resolve(f()).catch(() => {});
});

async function until(what: string, ok: () => boolean, ms = 5000): Promise<void> {
  const t0 = Date.now();
  while (!ok()) {
    if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`);
    await sleep(5);
  }
}

function rig() {
  const root = new MemDir('serial');
  const events: StorageEvent[] = [];
  const replies = new Map<number, { ok: boolean; value?: unknown; message?: string }>();
  let ready = false;
  let req = 0;
  // eslint-disable-next-line prefer-const
  let core!: SerialCore;
  const post = (m: WorkerEvent) => {
    if (m.type === 'ready') ready = true;
    else if (m.type === 'reply') replies.set(m.req, m.ok === true ? { ok: true, value: m.value } : { ok: false, message: (m as { message: string }).message });
    else if (m.type === 'batch') {
      if (m.storage) events.push(...m.storage);
      queueMicrotask(() => core.handle({ type: 'ack', seq: m.seq }));
    }
  };
  core = new SerialCore({ post, serial: null, local: false, root: async () => root });
  const call = async (cmd: Command & { req: number }): Promise<unknown> => {
    core.handle(cmd);
    await until(`reply ${cmd.type}`, () => replies.has(cmd.req));
    const r = replies.get(cmd.req)!;
    if (!r.ok) throw new Error(r.message);
    return r.value;
  };
  cleanups.push(() => call({ type: 'dispose', req: ++req }).catch(() => undefined));
  return { root, events, core, call, next: () => ++req, isReady: () => ready };
}

const last = (events: StorageEvent[], type: StorageEvent['type'], logger: string): JournalEntry | undefined => {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.type === type && 'entry' in e && e.entry && e.entry.logger === logger) return e.entry;
  }
  return undefined;
};

test('destinations: per logger, changed on an open file, the folder copy takes only folder files, done and forget', { timeout: 30_000 }, async () => {
  const r = rig();
  r.core.handle({ type: 'init', journal: true });
  await until('ready', r.isReady);
  await r.call({ type: 'open', req: r.next(), id: 'h', spec: { kind: 'device', device: 'lab-board' } });
  await r.call({ type: 'logger', req: r.next(), op: 'add', key: 1, spec: { name: 'a', format: 'text' }, dest: 'browser' });
  await r.call({ type: 'logger', req: r.next(), op: 'add', key: 2, spec: { name: 'b', format: 'text' }, dest: 'download' });
  await r.call({ type: 'logger', req: r.next(), op: 'add', key: 3, spec: { name: 'c', format: 'text' }, dest: 'folder' });
  await until('three files open', () => !!last(r.events, 'open', 'a') && !!last(r.events, 'open', 'b') && !!last(r.events, 'open', 'c'));
  assert.equal(last(r.events, 'open', 'a')!.dest, 'browser');
  assert.equal(last(r.events, 'open', 'b')!.dest, 'download');
  assert.equal(last(r.events, 'open', 'c')!.dest, 'folder');

  // The folder: only c is copied; a's open file follows its change to the folder (no parts yet).
  const folder = new MemDir('picked');
  await r.call({ type: 'folder', req: r.next(), handle: folder as unknown as FileSystemDirectoryHandle });
  r.core.handle({ type: 'loggerDest', key: 1, dest: 'folder' });
  const names = () => [...folder.items.keys()].sort();
  // the lab board sends a line a second (not the fire hose: its CPU load would starve the other test files' D45 time
  // checks); a copy is asked for until both folder files have a part
  const t0 = Date.now();
  while (names().filter((n) => n.endsWith('.parts')).length < 2) {
    if (Date.now() - t0 > 8000) throw new Error(`timed out: parts of a and c (${names().join(' ')})`);
    await r.call({ type: 'folderResume', req: r.next() });
    await sleep(250);
  }
  assert.ok(names().every((n) => n.startsWith('a-') || n.startsWith('c-')), names().join(' '));

  // Back to the browser: a's open file has parts, so it ends in the folder; its next file stays in the browser.
  r.core.handle({ type: 'loggerDest', key: 1, dest: 'browser' });
  await r.call({ type: 'logger', req: r.next(), op: 'stop', key: 1 });
  await r.call({ type: 'logger', req: r.next(), op: 'stop', key: 2 });
  await r.call({ type: 'logger', req: r.next(), op: 'stop', key: 3 });
  await until('a and c joined', () => r.events.filter((e) => e.type === 'joined').length === 2);
  assert.equal(names().filter((n) => n.endsWith('.parts')).length, 0, names().join(' '));
  await r.call({ type: 'logger', req: r.next(), op: 'arm', key: 1 });
  await until('a\'s second file', () => r.events.some((e) => e.type === 'open' && e.entry.logger === 'a' && e.entry.index > 0));
  const a2 = r.events.find((e) => e.type === 'open' && e.entry.logger === 'a' && e.entry.index > 0) as { entry: JournalEntry };
  assert.equal(a2.entry.dest, 'browser');

  // b (downloads): released, then the page says it is done; then Delete forgets it and its file.
  await until('b released', () => !!last(r.events, 'released', 'b'));
  const b = last(r.events, 'released', 'b')!;
  assert.equal(await r.call({ type: 'entry', req: r.next(), op: 'done', id: b.id, target: 'b.txt' }), true);
  const session = [...r.root.items.values()].find((x) => x instanceof MemDir) as MemDir;
  assert.ok(session.items.has(b.id));
  assert.equal(await r.call({ type: 'entry', req: r.next(), op: 'forget', id: b.id }), true);
  assert.ok(!session.items.has(b.id), 'the journal file is gone');
  // an open file cannot be forgotten; an unknown id is false
  assert.equal(await r.call({ type: 'entry', req: r.next(), op: 'forget', id: a2.entry.id }), false);
  assert.equal(await r.call({ type: 'entry', req: r.next(), op: 'done', id: 'j999999' }), false);
  await r.call({ type: 'close', req: r.next(), id: 'h' });
});
