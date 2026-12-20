// G10 (docs/debug-log/plan.md "Keeping faults on long runs"): the debug log on long runs, on the worker test rig
// (simulated instruments on "test" ports, a fake clock, the fake OPFS), through the protocol as the page uses it.
// - The quota guard: the caps held within a quarter of a small fake quota and back with room; a full disk (a stand-in
//   storage that throws QuotaExceededError past a limit) drops the trace first, then captures, never the events, and
//   the events say so.
// - The copy to the visitor's folder: closed parts and captures only, compressed as set, read back byte for byte.
// - The index file: written as parts close and at stop, used by a load (the parts it opens are counted), rebuilt when
//   missing, stale or after a crash.

import test from 'node:test';
import assert from 'node:assert/strict';

import { MemDir, MemFile } from '../../serial/logger/fakefs';
import type { DirLike, SyncHandle } from '../../serial/logger/files';
import { DEFAULT_POLICY, setMode, type FolderMode } from '../log/compressPolicy';
import { compressFile, GZ, gunzipBlob, openPlain } from '../log/gzip';
import { DEC } from '../log/testrig';
import type { Compressor } from './compress';
import { CAPTURE_RE } from './debugcaptures';
import { DEBUG_DIR, type BenchDebug, type DebugEnv } from './debuglog';
import { INDEX_SUFFIX, parseIndex, PART_RE, type DebugIndex } from './debugindex';
import { QUOTA_SHARE } from './debugquota';
import type { FileView } from './protocol';
import type { BenchTools } from './tools';
import { connected, makeRig, type Rig } from './testrig';

const KB = 1024;
const MB = 1024 * KB;
const tools = (r: Rig): BenchTools => (r.core as unknown as { tools: BenchTools }).tools;
const dbg = (r: Rig): BenchDebug => tools(r).debug;
const debugFiles = (r: Rig): FileView[] => r.state().files.filter((f) => f.kind === 'debug');
const asHandle = (d: DirLike): FileSystemDirectoryHandle => d as unknown as FileSystemDirectoryHandle;
const small = { partBytes: 64 * KB, eventsPartBytes: 64 * KB };

function env(o: DebugEnv = {}): DebugEnv {
  return { storage: null, serial: null, ...o };
}

/** The session folders of the debug log in the root. */
function folders(root: MemDir): MemDir[] {
  const top = root.items.get(DEBUG_DIR);
  return top instanceof MemDir ? [...top.items.values()].filter((d): d is MemDir => d instanceof MemDir) : [];
}

const rows = (text: string): string[][] => text.split('\n').filter((l) => l !== '' && !l.startsWith('#')).map((l) => l.split('\t'));
function kv(details: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of details.split('; ')) {
    const at = p.indexOf('=');
    if (at > 0) out[p.slice(0, at)] = p.slice(at + 1).replace(/^"(.*)"$/, '$1');
  }
  return out;
}
const partNo = (name: string): number => Number(PART_RE.exec(name.replace(/\.gz$/, ''))![3]);

/** The events file's text from its plain parts in order. */
function eventsText(d: MemDir): string {
  const parts = [...d.items.values()].filter((f): f is MemFile => f instanceof MemFile && /_part-\d+\.txt$/.test(f.name));
  parts.sort((a, b) => partNo(a.name) - partNo(b.name));
  return parts.map((f) => DEC.decode(f.bytes())).join('');
}
const quotaLines = (text: string): Record<string, string>[] => rows(text).filter((f) => f[2] === 'quota').map((f) => kv(f[3] ?? ''));

async function readIndex(d: MemDir): Promise<DebugIndex | null> {
  const f = [...d.items.values()].find((x): x is MemFile => x instanceof MemFile && x.name.endsWith(INDEX_SUFFIX));
  return f === undefined ? null : parseIndex(DEC.decode(f.bytes()));
}

/** Counts the part and capture files a load opens in `d` (getFileHandle by name). */
function watch(d: MemDir): Set<string> {
  const seen = new Set<string>();
  const orig = MemDir.prototype.getFileHandle;
  d.getFileHandle = function (name: string, o?: { create?: boolean }) {
    const plain = name.endsWith(GZ) ? name.slice(0, -GZ.length) : name;
    if (PART_RE.test(plain) || CAPTURE_RE.test(name)) seen.add(plain);
    return orig.call(this, name, o);
  };
  return seen;
}

/** A new worker on the same storage (a reload) until its debug files are listed. */
async function reload(root: MemDir, start: number, n: number): Promise<Rig> {
  const b = makeRig({ root, start, debug: env() });
  await b.run(b.client.start());
  await b.clock.advance(300);
  for (let k = 0; k < 400 && debugFiles(b).length < n; k++) {
    await new Promise((done) => setTimeout(done, 5));
    await b.clock.advance(100);
  }
  return b;
}

async function drain(r: Rig, c: Compressor = tools(r).compress): Promise<void> {
  for (let n = -1; n !== c.done.length; ) {
    n = c.done.length;
    c.kick();
    await c.idle();
  }
  await r.clock.advance(100);
}

// --- the quota guard -----------------------------------------------------------------------------------------------

test('G10 quota: the caps are held within a quarter of a small free quota (the events above what they hold), with a line; with room again they go back to what was asked', async () => {
  let est = { usage: 4 * MB, quota: 40 * MB };
  const r = await connected({ debug: env({ storage: { estimate: async () => est, persisted: async () => true }, quotaCheckMs: 60_000 }) });
  await r.run(r.client.debugStart(['scpi', 'lag'], undefined, 'folded'));
  await r.clock.advance(4000);
  const g = dbg(r).guard!;
  assert.ok(g.last !== null && g.last.scaled);
  const view = r.state().debug;
  const events = view.files.find((f) => f.which === 'events')!.capBytes;
  const trace = dbg(r).guard!.caps.trace;
  const captures = (dbg(r) as unknown as { last: { captures: { capBytes: number } } }).last.captures.capBytes;
  const budget = g.last.budget;
  assert.ok(g.last.budget >= QUOTA_SHARE * 36 * MB && g.last.budget < QUOTA_SHARE * 37 * MB, `budget ${g.last.budget}`);
  assert.ok(events + trace + captures <= budget * 1.001, `caps ${events} + ${trace} + ${captures} within ${budget}`);
  assert.ok(Math.abs(events / (events + trace + captures) - 1024 / 1724) < 0.01, 'scaled by one factor');
  const ev = folders(r.root)[0];
  let lines = quotaLines(eventsText(ev));
  assert.deepEqual([lines.length, lines[0].action, lines[0].scaled, lines[0].share], [1, 'caps', 'yes', '0.25']);
  // A bigger disk: the next check restores the caps asked for.
  est = { usage: 4 * MB, quota: 100_000 * MB };
  await r.clock.advance(61_000);
  assert.deepEqual([g.caps.events, g.caps.trace, g.caps.captures], [1024 * MB, 200 * MB, 500 * MB]);
  assert.equal(r.state().debug.files.find((f) => f.which === 'events')!.capBytes, 1024 * MB);
  await r.run(r.client.debugStop());
  lines = quotaLines(eventsText(ev));
  assert.deepEqual(lines.map((l) => [l.action, l.scaled]), [['caps', 'yes'], ['caps', 'no']]);
  assert.equal(dbg(r).clock.live, 0, 'the check timer goes with the stop');
  await r.end();
});

/** A storage stand-in whose `debug/` folder throws QuotaExceededError on a sync write past `limit` bytes in it. */
class QuotaFile extends MemFile {
  constructor(name: string, dir: MemDir, private readonly q: { limit: number; used: () => number }) {
    super(name, dir);
  }
  override async createSyncAccessHandle(): Promise<SyncHandle> {
    const h = await super.createSyncAccessHandle();
    return {
      ...h,
      write: (buf, o) => {
        if (this.q.used() + Math.max(0, o.at + buf.length - this.size) > this.q.limit) throw new DOMException('the disk is full', 'QuotaExceededError');
        return h.write(buf, o);
      },
    };
  }
}
class QuotaDir extends MemDir {
  constructor(name: string, parent: MemDir | null, private readonly q: { limit: number; used: () => number }) {
    super(name, parent);
  }
  override async getFileHandle(name: string, o: { create?: boolean } = {}): Promise<MemFile> {
    if (!this.items.has(name) && o.create) this.items.set(name, new QuotaFile(name, this, this.q));
    return super.getFileHandle(name, o);
  }
  override async getDirectoryHandle(name: string, o: { create?: boolean } = {}): Promise<MemDir> {
    if (!this.items.has(name) && o.create) this.items.set(name, new QuotaDir(name, this, this.q));
    return super.getDirectoryHandle(name, o);
  }
}
function sizeOf(d: MemDir): number {
  let n = 0;
  for (const it of d.items.values()) n += it instanceof MemDir ? sizeOf(it) : it.size;
  return n;
}

test('G10 a full disk: the trace goes first, then captures, never the events; each step a quota line in the events, which go on', async () => {
  const root = new MemDir('bench');
  const q = { limit: Infinity, used: (): number => 0 };
  const top = new QuotaDir(DEBUG_DIR, root, q);
  root.items.set(DEBUG_DIR, top);
  q.used = () => sizeOf(top);
  const r = await connected({ root, debug: env({ ...small, capBytes: 8 * MB, eventsCapBytes: 8 * MB }) });
  await r.run(r.client.debugStart(['scpi', 'lag', 'links'], undefined, 'every'));
  await r.clock.advance(60_000);
  for (let i = 0; i < 3; i++) {
    assert.ok((await r.run(r.client.debugMark())) !== null);
    await r.clock.advance(20_000);
  }
  await r.clock.advance(5000);
  const log = (dbg(r) as unknown as { last: { captures: { list(): { first: boolean }[]; settle(): Promise<void> } } }).last;
  await r.run(log.captures.settle());
  assert.equal(log.captures.list().length, 3);
  const d = folders(root)[0];
  const traceParts = (): string[] => d.names().filter((n) => /_trace-\d+\.txt/.test(n));
  const eventParts = (): string[] => d.names().filter((n) => /_part-\d+\.txt/.test(n));
  const before = traceParts().length;
  const events0 = eventParts();
  assert.ok(before > 6, `trace parts ${before}`);
  // The disk fills up now, and again whenever something was freed, until the captures go too.
  let acts: string[] = [];
  let lines: Record<string, string>[] = [];
  for (let k = 0; k < 60 && !acts.includes('dropped-captures'); k++) {
    q.limit = q.used() + 8 * KB;
    await r.clock.advance(10_000);
    lines = quotaLines(eventsText(d));
    acts = lines.map((l) => l.action);
  }
  // No events batch was lost while something else could go.
  const failed = rows(eventsText(d)).filter((f) => f[2] === 'write-failed' && kv(f[3]).file === 'events');
  assert.equal(failed.length, 0, failed.map((f) => f[3]).join(' | '));
  assert.equal(acts[0], 'dropped-trace', acts.join(','));
  const firstCaps = acts.indexOf('dropped-captures');
  assert.ok(firstCaps > 0, `captures dropped after the trace: ${acts.join(',')}`);
  assert.ok(lines.every((l) => l.why !== undefined && /trace goes first|never dropped/.test(l.why)));
  assert.ok(traceParts().length < before, 'trace parts removed');
  assert.ok(log.captures.list().length < 3 && log.captures.list().some((c) => c.first), 'a capture dropped, the first kept');
  // Never the events: every part written before is still there, none dropped.
  for (const n of events0) assert.ok(d.items.has(n), `events part ${n} kept`);
  assert.ok(!rows(eventsText(d)).some((f) => f[2] === 'dropped' && kv(f[3]).file === 'events'));
  assert.ok(dbg(r).guard!.drops.trace > 0 && dbg(r).guard!.drops.captures > 0);
  // Room again: the log goes on and stops whole.
  q.limit = Infinity;
  await r.clock.advance(10_000);
  await r.run(r.client.debugStop());
  const text = eventsText(d);
  assert.ok(text.includes('\tdebuglog\tstop\t'), 'the stop line is written');
  await r.end();
});

// --- the folder copy -----------------------------------------------------------------------------------------------

for (const mode of ['gz', 'parts'] as FolderMode[]) {
  test(`G10 folder copy (${mode}): closed parts and captures only, as set; every one reads back byte for byte`, async () => {
    const root = new MemDir('bench');
    const picked = new MemDir('picked');
    const r = await connected({ root, debug: env(small) });
    await r.run(r.client.compress(true, false, undefined, setMode(DEFAULT_POLICY, 'debug', 'folder', mode)));
    await r.run(r.client.folder(asHandle(picked)));
    await r.run(r.client.debugStart(['scpi', 'lag', 'links'], undefined, 'every'));
    await r.clock.advance(70_000);
    assert.ok((await r.run(r.client.debugMark())) !== null);
    await r.clock.advance(200_000);
    await drain(r);
    const copy = tools(r).folder.debugCopy!;
    copy.kick();
    await copy.idle();
    const d = folders(root)[0];
    const sub = picked.items.get(d.name) as MemDir;
    assert.ok(sub instanceof MemDir && sub.items.size > 4, `copied: ${sub?.names().join(', ')}`);
    // Never a part being written: the last part of each file is not in the folder.
    const lasts = ['_part-', '_trace-'].map((k) => d.names().filter((n) => n.includes(k)).sort((a, b) => partNo(a) - partNo(b)).slice(-1)[0].replace(/\.gz$/, ''));
    for (const n of lasts) assert.ok(!sub.items.has(n) && !sub.items.has(n + GZ), `${n} is being written and not copied`);
    assert.ok(debugFiles(r).every((f) => f.toFolder && f.target === d.name && f.copied > 0 && !f.saved));
    await r.run(r.client.debugStop());
    await r.clock.advance(3000);
    await drain(r);
    copy.kick();
    await copy.idle();
    await r.clock.advance(200);
    let raw = 0;
    const names = new Set(d.names().map((n) => n.replace(/\.gz$/, '')).filter((n) => PART_RE.test(n) || CAPTURE_RE.test(n)));
    assert.ok([...names].some((n) => CAPTURE_RE.test(n)), 'a capture');
    for (const n of names) {
      const plain = new Uint8Array(await (await openPlain(d, n)).arrayBuffer());
      const target = sub.items.get(mode === 'gz' ? n + GZ : n);
      assert.ok(target instanceof MemFile, `${n} is in the folder`);
      const got = mode === 'gz' ? new Uint8Array(await (await gunzipBlob(new Blob([target.bytes()]))).arrayBuffer()) : target.bytes();
      assert.deepEqual(got, plain, `${n} reads back byte for byte`);
      const packed = d.items.get(n + GZ);
      if (mode === 'gz' && packed instanceof MemFile && Buffer.compare(packed.bytes(), target.bytes()) === 0) raw++;
    }
    assert.equal(sub.names().length, names.size, 'nothing else in the folder');
    if (mode === 'gz') assert.ok(raw > 0, 'parts compressed in the browser are copied as their own .gz');
    assert.ok(debugFiles(r).every((f) => f.saved), 'saved once every part is there');
    await r.end();
  });
}

test('G10 folder copy (gz) at the worker\'s end: the last parts are copied too, without waiting for the browser\'s compress', async () => {
  const root = new MemDir('bench');
  const picked = new MemDir('picked');
  const r = await connected({ root, debug: env(small) });
  await r.run(r.client.compress(true, false, undefined, setMode(DEFAULT_POLICY, 'debug', 'folder', 'gz')));
  await r.run(r.client.folder(asHandle(picked)));
  await r.run(r.client.debugStart(['scpi', 'lag'], undefined, 'every'));
  await r.clock.advance(30_000);
  await r.end();
  const d = folders(root)[0];
  const sub = picked.items.get(d.name) as MemDir;
  const names = d.names().map((n) => n.replace(/\.gz$/, '')).filter((n) => PART_RE.test(n));
  assert.deepEqual(sub.names(), names.map((n) => n + GZ).sort());
  for (const n of names) {
    const back = new Uint8Array(await (await gunzipBlob(new Blob([(sub.items.get(n + GZ) as MemFile).bytes()]))).arrayBuffer());
    assert.deepEqual(back, new Uint8Array(await (await openPlain(d, n)).arrayBuffer()), n);
  }
});

test('G10 folder copy: none (the default) copies nothing and arms no timer', async () => {
  const picked = new MemDir('picked');
  const r = await connected({ debug: env(small) });
  await r.run(r.client.compress(true));
  await r.run(r.client.folder(asHandle(picked)));
  await r.run(r.client.debugStart(['scpi'], undefined, 'every'));
  await r.clock.advance(60_000);
  await r.run(r.client.debugStop());
  await r.clock.advance(1000);
  assert.equal(picked.items.size, 0);
  assert.ok(debugFiles(r).every((f) => !f.toFolder));
  await r.end();
});

// --- the index file ------------------------------------------------------------------------------------------------

test('G10 index: written as parts close and at stop; a load opens no part; stale or missing, the parts are read and it is written again', async () => {
  const root = new MemDir('bench');
  const a = await connected({ root, debug: env(small) });
  await a.run(a.client.compress(true));
  await a.run(a.client.debugStart(['scpi', 'lag', 'links'], undefined, 'every'));
  await a.clock.advance(70_000);
  await a.run(a.client.debugMark());
  await a.clock.advance(60_000);
  await drain(a);
  await dbg(a).index.idle();
  const d = folders(root)[0];
  let idx = (await readIndex(d))!;
  assert.ok(idx !== null && !idx.whole && !idx.stopped, 'written while the log runs');
  const live = (which: string): string[] => d.names().filter((n) => n.includes(which)).map((n) => n.replace(/\.gz$/, '')).sort((x, y) => partNo(x) - partNo(y));
  assert.deepEqual(idx.trace.map((p) => p.name), live('_trace-').slice(0, -1), 'every closed trace part, not the one being written');
  assert.ok(idx.trace.some((p) => p.stored !== null && p.first !== null && p.last !== null && p.first <= p.last));
  await a.run(a.client.debugStop());
  await a.clock.advance(3000);
  await drain(a);
  await dbg(a).index.idle();
  idx = (await readIndex(d))!;
  assert.ok(idx.whole && idx.stopped && idx.traceEnded);
  assert.deepEqual([idx.events.map((p) => p.name), idx.trace.map((p) => p.name)], [live('_part-'), live('_trace-')]);
  assert.equal(idx.captures.length, 1);
  const was = debugFiles(a).map((f) => [f.name, f.state, f.size, f.stored]);
  await a.end();

  let seen = watch(d);
  const b = await reload(root, 2_000_000.25, 2);
  assert.deepEqual(debugFiles(b).map((f) => [f.name, f.state, f.size, f.stored]), was);
  assert.equal(seen.size, 0, `a load with a whole index opens no part: ${[...seen].join(', ')}`);
  await b.end();

  // Stale: a part compressed (or left plain) after the index was written is read, alone.
  const part = live('_trace-')[2];
  if (d.items.has(part + GZ)) {
    const back = new Uint8Array(await (await gunzipBlob(new Blob([(d.items.get(part + GZ) as MemFile).bytes()]))).arrayBuffer());
    const f = await d.getFileHandle(part, { create: true });
    const w = await f.createWritable();
    await w.write(back);
    await w.close();
    await d.removeEntry(part + GZ);
  } else await compressFile(d, part);
  seen = watch(d);
  const c = await reload(root, 3_000_000.25, 2);
  assert.deepEqual([...seen], [part], 'only the part the index has in another state');
  assert.deepEqual(debugFiles(c).map((f) => [f.name, f.state, f.size]), was.map((x) => x.slice(0, 3)));
  await c.end();
  seen = watch(d);
  const c2 = await reload(root, 3_500_000.25, 2);
  assert.equal(seen.size, 0, 'written again: the next load opens none');
  await c2.end();

  // Missing: every part is read, and the index written again.
  await d.removeEntry((await readIndex(d))!.session + INDEX_SUFFIX);
  seen = watch(d);
  const e = await reload(root, 4_000_000.25, 2);
  assert.equal(seen.size, live('_part-').length + live('_trace-').length + 1, 'every part and the capture');
  assert.deepEqual(debugFiles(e).map((f) => [f.name, f.state, f.size]), was.map((x) => x.slice(0, 3)));
  const re = (await readIndex(d))!;
  assert.ok(re.whole && re.stopped && re.events.length === live('_part-').length && re.captures.length === 1);
  await e.end();
});

test('G10 index after a crash: a load reads only the parts the index lacks and the last ones (to see whether it stopped), lists it interrupted, and rebuilds the index', async () => {
  const root = new MemDir('bench');
  const a = await connected({ root, debug: env(small) });
  await a.run(a.client.debugStart(['scpi', 'lag'], undefined, 'every'));
  await a.clock.advance(120_000);
  await dbg(a).index.idle();
  const d = folders(root)[0];
  const sizes = new Map(debugFiles(a).map((f) => [f.name, f.size]));
  root.crash(); // the worker is gone without a stop
  const lasts = ['_part-', '_trace-'].map((k) => d.names().filter((n) => n.includes(k)).sort((x, y) => partNo(x) - partNo(y)).slice(-1)[0]);
  const all = d.names().filter((n) => PART_RE.test(n)).length;
  let seen = watch(d);
  const b = await reload(root, 2_000_000.25, 2);
  const found = debugFiles(b);
  assert.deepEqual(found.map((f) => f.state), ['interrupted', 'interrupted']);
  // What reached the disk: the sizes on disk (the last batch may be more than the view had counted).
  for (const f of found) assert.ok(f.size >= (sizes.get(f.name) ?? 0));
  assert.deepEqual([...seen].sort(), lasts.sort(), `only the parts written after the index (of ${all})`);
  const idx = (await readIndex(d))!;
  assert.ok(idx.whole && !idx.stopped, 'rebuilt whole, not stopped');
  await b.end();
  seen = watch(d);
  const c = await reload(root, 3_000_000.25, 2);
  assert.deepEqual(debugFiles(c).map((f) => [f.state, f.size]), found.map((f) => [f.state, f.size]));
  assert.equal(seen.size, 0);
  await c.end();
});
