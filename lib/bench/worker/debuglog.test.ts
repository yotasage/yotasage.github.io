// G2 (docs/debug-log/plan.md): Instrument control's debug log in the worker, through the protocol as the page will
// use it, on the worker test rig (simulated instruments on "test" ports, a fake clock, the serial monitor's fake
// OPFS). Off: nothing in storage, no timer, no hook, the run's files as without it. On: the file with its header and
// categories, a 4.3 s hold-up as one worker lag line, a slow journal flush as a storage line, the link lines each
// minute, the SCPI trace only while ticked, the page's relayed lines, the file closed and listed at the stop, and a
// new file after a restart with the old one still listed.

import test from 'node:test';
import assert from 'node:assert/strict';

import { DebugRelay, expand, type CategoryId, type RelayBatch, type TraceMode, type TraceTuple } from '../../debuglog';
import { FakeTarget } from '../../debuglog/fakes';
import { MemDir, MemFile } from '../../serial/logger/fakefs';
import type { BenchStore } from '../log/store';
import { DEC } from '../log/testrig';
import { readDownload } from './debugdownload';
import { DEBUG_DIR, TRACE_SUFFIX, type BenchDebug, type DebugEnv } from './debuglog';
import type { FileView } from './protocol';
import type { Inst } from './state';
import type { BenchTools } from './tools';
import { connected, M1, M2, makeRig, S1, S2, type Rig } from './testrig';

const KEYS = [M1, M2, S1, S2];
const MB = 1024 * 1024;

const dbg = (r: Rig): BenchDebug => (r.core as unknown as { tools: BenchTools }).tools.debug;
const insts = (r: Rig): Map<string, Inst> => (r.core as unknown as { insts: Map<string, Inst> }).insts;
const store = (r: Rig): BenchStore => (r.core as unknown as { store: BenchStore }).store;
const debugFiles = (r: Rig): FileView[] => r.state().files.filter((f) => f.kind === 'debug');

/** A fake `navigator.storage` and `navigator.serial`. */
function env(): DebugEnv & { serial: FakeTarget } {
  return {
    serial: new FakeTarget(),
    storage: { estimate: async () => ({ usage: 5.25 * MB, quota: 1000 * MB }), persisted: async () => true },
  };
}

/** Every part of every debug file in the root, by file (the folder for the events, `<folder>_trace` for the trace:
 * the names without `.txt`), joined in order. */
function debugTexts(root: MemDir): Map<string, string> {
  const out = new Map<string, string>();
  const top = root.items.get(DEBUG_DIR);
  if (!(top instanceof MemDir)) return out;
  for (const [name, d] of top.items) {
    if (!(d instanceof MemDir)) continue;
    for (const [which, file] of [['part', name], ['trace', name + TRACE_SUFFIX]]) {
      const parts = [...d.items.values()].filter((f): f is MemFile => f instanceof MemFile && f.name.includes(`_${which}-`));
      parts.sort((a, b) => Number(/(\d+)\.txt$/.exec(a.name)![1]) - Number(/(\d+)\.txt$/.exec(b.name)![1]));
      if (parts.length > 0) out.set(file, parts.map((f) => DEC.decode(f.bytes())).join(''));
    }
  }
  return out;
}

const onlyText = (r: Rig): string => {
  const all = [...debugTexts(r.root)].filter(([k]) => !k.endsWith(TRACE_SUFFIX));
  assert.equal(all.length, 1, 'one events file');
  return all[0][1];
};
/** G6b: the one trace file ('' when none). */
const traceText = (r: Rig): string => {
  const all = [...debugTexts(r.root)].filter(([k]) => k.endsWith(TRACE_SUFFIX));
  assert.ok(all.length <= 1, 'at most one trace file');
  return all.length === 0 ? '' : all[0][1];
};

/** The lines (not `#`) as [time, source, kind, details]. */
const rows = (text: string): string[][] => text.split('\n').filter((l) => l !== '' && !l.startsWith('#')).map((l) => l.split('\t'));
/** Details as a map (values unquoted). */
function kv(details: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of details.split('; ')) {
    const at = p.indexOf('=');
    if (at > 0) out[p.slice(0, at)] = p.slice(at + 1).replace(/^"(.*)"$/, '$1');
  }
  return out;
}
const ofKind = (text: string, kind: string, source?: string): Record<string, string>[] =>
  rows(text).filter((f) => f[2] === kind && (source === undefined || f[1] === source)).map((f) => kv(f[3] ?? ''));

/** No tap on any session, no journal hook, no timer of the debug log. */
function quiet(r: Rig, what: string): void {
  assert.equal(dbg(r).clock.live, 0, `${what}: no timer of the debug log`);
  assert.equal(store(r).journal.timing, null, `${what}: no journal hook`);
  for (const i of insts(r).values()) if (i.session !== null) assert.equal(i.session.tap, null, `${what}: no tap on ${i.key}`);
}

/** A run of two minutes with M1 and S1 logging; the run's files (not the debug file) by name, session names cut. */
async function run(r: Rig): Promise<Map<string, string>> {
  await r.run(r.client.startLog([M1, S1]));
  await r.clock.advance(120_000);
  await r.run(r.client.stopLog());
  await r.clock.advance(3000);
  const out = new Map<string, string>();
  for (const f of r.state().files) if (f.kind !== 'debug' && f.current) out.set(f.name, r.text(f).replaceAll(f.session, '<session>'));
  return out;
}

test('G2 off: nothing in storage, no timer, hook or tap, nothing in the snapshot; the run\'s files are those of a run with the log on', async () => {
  const off = await connected({ debug: env() });
  quiet(off, 'connected');
  const filesOff = await run(off);
  quiet(off, 'after the run');
  assert.equal(off.root.items.has(DEBUG_DIR), false, 'no debug folder in the storage');
  assert.deepEqual(debugFiles(off), []);
  const v = off.state().debug;
  assert.deepEqual([v.on, v.file, v.bytes, v.lines, v.summary], [false, null, 0, 0, []]);
  await off.end();
  assert.equal(off.root.items.has(DEBUG_DIR), false, 'still none after the shutdown');

  const on = await connected({ debug: env() });
  await on.run(on.client.debugStart(['lag', 'clocks', 'storage', 'links', 'errors', 'scpi']));
  const filesOn = await run(on);
  assert.ok(rows(traceText(on)).some((f) => f[2] === 'reply'), 'the log recorded the run');
  assert.deepEqual([...filesOn.keys()].sort(), [...filesOff.keys()].sort(), 'the same files');
  for (const [name, text] of filesOff) assert.equal(filesOn.get(name), text, `${name} is the same with the debug log on`);
  await on.end();
});

test('G2 started: nothing stored before its first write, then the file with its header, categories and meta, listed as being written', async () => {
  const r = await connected({ debug: env() });
  await r.run(r.client.debugStart(['lag', 'storage', 'links'], { page: '/instruments/main', commit: 'abc1234', settings: 'connectOnLoad=no; rate=hmc' }));
  const v = r.state().debug;
  assert.equal(v.on, true);
  assert.deepEqual(v.categories, ['lag', 'storage', 'links']);
  assert.match(v.file!.name, /^InstrumentControl_debug_2026-12-15_0930\d\d\.txt$/);
  assert.equal(r.root.items.has(DEBUG_DIR), false, 'nothing in storage before the first batch');
  const listed = debugFiles(r);
  assert.deepEqual(listed.map((f) => [f.name, f.state, f.current, f.session]), [[v.file!.name, 'writing', true, r.state().session]]);
  await r.clock.advance(3100);
  const text = onlyText(r);
  const head = text.split('\n').filter((l) => l.startsWith('#'));
  assert.equal(head[0], '# Instrument control debug log, format 2, events');
  assert.ok(head.includes('# categories: lag, storage, links'), head.join('\n'));
  assert.ok(head.includes('# meta: page=/instruments/main'));
  assert.ok(head.includes('# meta: commit=abc1234'));
  assert.ok(head.includes('# meta: settings="connectOnLoad=no; rate=hmc"'));
  assert.ok(head.includes(`# meta: session=${r.state().session}`));
  assert.ok(head.some((l) => l.startsWith('# clock pair: unix_ms=')));
  assert.deepEqual(ofKind(text, 'start', 'debuglog').map((d) => d.categories), ['lag,storage,links']);
  const quota = ofKind(text, 'storage-quota', 'worker');
  assert.deepEqual(quota, [{ usage_mb: '5.3', quota_mb: '1000', persisted: 'yes' }]);
  assert.ok(r.state().debug.bytes > 0 && debugFiles(r)[0].size === r.state().debug.bytes, 'the size the chip shows is the file\'s');
  // A wrong category is refused with nothing changed.
  await assert.rejects(r.run(r.client.debugStart(['lag', 'nope' as CategoryId])), /Unknown debug log category "nope"/);
  await r.end();
});

test('G2 lag: a 4.3 s hold-up of the worker is one worker lag line of about 4300 ms, and the meter\'s own late fault is in the log too', async () => {
  const r = await connected({ debug: env() });
  await r.run(r.client.debugStart(['lag', 'links']));
  await r.clock.advance(1000);
  await r.clock.stall(4300);
  await r.clock.advance(3500);
  const text = onlyText(r);
  const late = ofKind(text, 'late', 'worker');
  assert.equal(late.length, 1, rows(text).filter((f) => f[2] === 'late').join('\n'));
  const ms = Number(late[0].late_ms);
  assert.ok(Math.abs(ms - 4300) <= 100, `late_ms=${ms}`);
  const held = rows(text).filter((f) => f[2] === 'held-up');
  assert.ok(held.some((f) => f[1] === M1) && held.some((f) => f[1] === M2), `the meters' held-up lines: ${held.join(' | ')}`);
  assert.ok(r.state().debug.summary.some((l) => l.startsWith('lag worker: ') && l.includes('over1000=1')), r.state().debug.summary.join('\n'));
  await r.end();
});

test('G2 storage: a journal flush held 300 ms is a storage line with its file, bytes and ms; the minute line counts it', async () => {
  const r = await connected({ debug: env() });
  await r.run(r.client.startLog([M1]));
  await r.clock.advance(2000);
  await r.run(r.client.debugStart(['storage']));
  await r.clock.advance(2000);
  const data = r.files('data').find((f) => f.state === 'writing')!;
  const dir = r.root.items.get(r.state().session!) as MemDir;
  let slow = 1;
  dir.onFlush = (f) => {
    if (slow > 0 && f.name === data.id) {
      slow--;
      r.clock.move(300);
    }
  };
  await r.clock.advance(62_000);
  const text = onlyText(r);
  const lines = ofKind(text, 'slow-flush', 'worker');
  assert.equal(lines.length, 1, rows(text).filter((f) => f[2].startsWith('slow')).join('\n'));
  assert.equal(lines[0].file, data.name);
  assert.equal(lines[0].ms, '300');
  assert.ok(Number(lines[0].bytes) > 0);
  const minute = ofKind(text, 'storage-minute', 'worker');
  assert.ok(minute.length >= 1);
  assert.ok(Number(minute[0].writes) > 100 && Number(minute[0].flushes) > 10, JSON.stringify(minute[0]));
  assert.deepEqual([minute[0].slow, minute[0].worst_ms, minute[0].worst_op, minute[0].worst_file], ['1', '300', 'flush', data.name]);
  assert.ok(r.state().debug.summary.some((l) => l.startsWith('worst storage flush_ms: count=1; worst=300')), r.state().debug.summary.join('\n'));
  await r.end();
});

test('G2 links: a line per instrument each minute, and a line for each port the browser adds or removes', async () => {
  const e = env();
  const r = await connected({ debug: e });
  await r.run(r.client.debugStart(['links']));
  e.serial.dispatch('connect', { target: { getInfo: () => ({ usbVendorId: 0x0aad, usbProductId: 0x0118 }) } });
  e.serial.dispatch('disconnect', { target: {} });
  await r.clock.advance(125_000);
  const text = onlyText(r);
  for (const key of KEYS) {
    const ls = ofKind(text, 'link-minute', key);
    assert.equal(ls.length, 2, `${key}: two minutes`);
    for (const l of ls) {
      assert.ok(Number(l.replies) > 30 && Math.abs(Number(l.sent) - Number(l.replies)) <= 2, `${key} ${JSON.stringify(l)}`);
      assert.ok(Number(l.lat_med_ms) > 0 && Number(l.lat_p95_ms) >= Number(l.lat_med_ms) && Number(l.lat_max_ms) >= Number(l.lat_p95_ms));
      assert.ok(Number(l.bytes_in) > 0 && Number(l.bytes_out) > 0 && Number(l.max_read_gap_ms) > 0);
      assert.deepEqual([l.timeouts, l.open], ['0', 'yes']);
    }
  }
  assert.deepEqual(ofKind(text, 'port-added', 'worker'), [{ usb: '0aad:0118' }]);
  assert.deepEqual(ofKind(text, 'port-removed', 'worker'), [{ usb: '?' }]);
  assert.equal(rows(text).filter((f) => f[2] === 'send' || f[2] === 'reply').length, 0, 'no SCPI trace');
  await r.run(r.client.debugStop());
  quiet(r, 'stopped');
  assert.equal(e.serial.listeners(), 0, 'navigator.serial is not listened to any more');
  await r.end();
});

test('G6b scpi: the trace in a file of its own in format 2, only while ticked and per instrument; none of it in the events; it reads back as the taps\' tuples', async () => {
  const r = await connected({ debug: env() });
  const bus = dbg(r).traceBus;
  await r.run(r.client.debugStart(['links']));
  await r.clock.advance(5000);
  assert.equal(bus.on, false, 'nobody listens while scpi is off');
  assert.equal(traceText(r), '', 'no trace file while scpi is off');
  assert.deepEqual(debugFiles(r).map((f) => f.name), [r.state().debug.file!.name], 'only the events file listed');
  // A listener of the test's own (as G7's ring will be) sees every tuple the taps make while it listens.
  const got: TraceTuple[] = [];
  const off = bus.listen((u) => got.push(u));
  await r.run(r.client.debugStart(['links', 'scpi']));
  assert.equal(r.state().debug.traceMode, 'folded', 'the tick alone: folded');
  await r.clock.advance(2000);
  await r.run(r.client.debugStart(['links']));
  off();
  assert.equal(bus.on, false);
  await r.clock.advance(5000);
  const text = onlyText(r);
  const trace = traceText(r);
  assert.ok(trace.startsWith('# Instrument control debug log, format 2, trace\n'), trace.slice(0, 80));
  const kinds = new Set(['send', 'reply', 'timeout', 'same']);
  assert.equal(rows(text).filter((f) => kinds.has(f[2]) || KEYS.includes(f[1]) && f[2] !== 'link-minute' && f[2] !== 'fault').length, 0, 'no trace line in the events');
  const all = rows(trace);
  assert.ok(all.every((f) => kinds.has(f[2]) && KEYS.includes(f[1])), 'only trace lines in the trace');
  const reply = all.filter((f) => f[2] === 'reply');
  assert.ok(reply.some((f) => f[1] === M1 && kv(f[3]).cmd === 'FETC?'), 'the meter\'s polls');
  for (const key of KEYS) assert.ok(reply.some((f) => f[1] === key), key);
  const r1 = reply.find((f) => f[1] === M1)!;
  assert.ok(Number(kv(r1[3]).ms) > 0 && kv(r1[3]).text !== '' && kv(r1[3]).cmd !== '', r1.join(' '));
  // Every trace line lies within the 2 s it was ticked.
  const cats = rows(text).filter((f) => f[2] === 'categories');
  assert.equal(cats.length, 2);
  for (const f of all) assert.ok(f[0] >= cats[0][0] && f[0] <= cats[1][0], `${f.join(' ')} outside the scpi window`);
  // The trace's tuples are the taps', per instrument in order, but each folded repeat's own latency and time.
  const back = expand(trace);
  assert.deepEqual([back.unplaced, back.other], [0, 0]);
  assert.ok(back.tuples.length > 40 && back.tuples.length <= got.length, `${back.tuples.length} of ${got.length}`);
  for (const key of KEYS) {
    const mine = got.filter((u) => u.key === key);
    const read = back.tuples.filter((u) => u.key === key);
    const same = (i: number): boolean => read.every((u, j) => mine[i + j] !== undefined && mine[i + j].kind === u.kind && mine[i + j].cmd === u.cmd && mine[i + j].text === u.text && (u.folded === true || u.kind === 'send' || Math.round(mine[i + j].ms * 10) / 10 === u.ms));
    let at = -1;
    for (let i = 0; i + read.length <= mine.length && at < 0; i++) if (same(i)) at = i;
    assert.ok(read.length > 0 && at >= 0, `${key}: the trace's ${read.length} tuples are a run of the taps' ${mine.length}`);
  }
  assert.equal(debugFiles(r).length, 2, 'the trace file listed beside the events file');
  assert.ok(r.state().debug.files.some((f) => f.which === 'trace' && f.bytes > 0));
  await r.run(r.client.debugStop());
  quiet(r, 'stopped');
  await r.end();
});

test('G6b the trace mode through debugStart: every exchange in full; around faults only and off write no trace file', async () => {
  for (const mode of ['every', 'faults', 'off'] as const) {
    const r = await connected({ debug: env() });
    await r.run(r.client.debugStart(['links', 'scpi'], undefined, mode));
    assert.equal(r.state().debug.traceMode, mode);
    await r.clock.advance(4000);
    await r.run(r.client.debugStop());
    const trace = traceText(r);
    if (mode === 'every') {
      assert.ok(rows(trace).length > 40 && !rows(trace).some((f) => f[2] === 'same'), 'every exchange, no fold');
      assert.equal(expand(trace).tuples.filter((u) => u.folded).length, 0);
    } else {
      assert.equal(trace, '', `${mode}: no trace file`);
      assert.equal(debugFiles(r).length, 1);
    }
    assert.match(rows(onlyText(r)).find((f) => f[2] === 'start')![3], new RegExp(`trace=${mode}`));
    quiet(r, mode);
    await r.end();
  }
  const r = await connected({ debug: env() });
  await assert.rejects(r.run(r.client.debugStart(['scpi'], undefined, 'loud' as TraceMode)), /Unknown trace mode "loud"/);
  await r.end();
});

test('G2 relay: the page\'s lines reach the worker\'s file', async () => {
  const r = await connected({ debug: env() });
  await r.run(r.client.debugStart(['lag', 'page']));
  const clock = dbg(r).clock;
  const relay = new DebugRelay({ clock, post: (b: RelayBatch) => r.client.debugRelay(b) });
  relay.start(['lag', 'page']);
  relay.line(clock.now(), 'page', 'page', 'visibilitychange', { state: 'hidden' });
  relay.line(clock.now(), 'page', 'lag', 'late', { late_ms: 1250, period_ms: 100, hidden: true });
  relay.lag('page', 1250, clock.now());
  relay.line(clock.now(), 'page', 'idle', 'idle', { user: 'idle' }); // not ticked: not sent
  await r.clock.advance(1100);
  relay.stop();
  await r.clock.advance(3000);
  const text = onlyText(r);
  assert.deepEqual(ofKind(text, 'visibilitychange', 'page'), [{ state: 'hidden' }]);
  assert.deepEqual(ofKind(text, 'late', 'page'), [{ late_ms: '1250', period_ms: '100', hidden: 'yes' }]);
  assert.equal(ofKind(text, 'idle').length, 0);
  assert.ok(r.state().debug.summary.some((l) => l.startsWith('lag page: over50=1; over250=1; over1000=1; worst_ms=1250')), r.state().debug.summary.join('\n'));
  await r.end();
});

test('G2 stop: the summary is written, the file closed and listed with its size for download; nothing runs after it', async () => {
  const r = await connected({ debug: env() });
  await r.run(r.client.debugStart(['lag', 'clocks', 'storage', 'links']));
  await r.clock.advance(10_000);
  await r.run(r.client.debugStop());
  quiet(r, 'stopped');
  const v = r.state().debug;
  assert.equal(v.on, false);
  assert.ok(v.summary[0].startsWith('summary: Instrument control debug log from '), v.summary[0]);
  const [f] = debugFiles(r);
  assert.deepEqual([f.state, f.current, f.name], ['ready', true, v.file!.name]);
  const text = onlyText(r);
  assert.equal(f.size, new TextEncoder().encode(text).length, 'the listed size is the file\'s');
  assert.equal(v.bytes, f.size);
  assert.ok(rows(text).some((x) => x[1] === 'debuglog' && x[2] === 'stop'));
  assert.ok(text.includes('\n# summary: Instrument control debug log from '));
  const got = await r.run(r.client.download(f.session, f.id));
  assert.equal(got.name, f.name);
  // G9a: the events file is the download's events section, byte for byte.
  assert.equal(readDownload(await got.blob.text()).events, text);
  const bytes = text.length;
  await r.clock.advance(120_000);
  assert.equal(onlyText(r).length, bytes, 'nothing is written after the stop');
  // A second start in the same worker is a new file; the first stays listed.
  await r.run(r.client.debugStart(['lag']));
  await r.clock.advance(3100);
  const two = debugFiles(r);
  assert.deepEqual(two.map((x) => [x.state, x.current]), [['ready', true], ['writing', true]]);
  assert.notEqual(two[0].name, two[1].name);
  await assert.rejects(r.run(r.client.download(two[1].session, two[1].id)), /still being written: stop the debug log first/);
  await assert.rejects(r.run(r.client.remove(two[1].session, two[1].id)), /still being written/);
  await r.run(r.client.remove(two[0].session, two[0].id));
  assert.deepEqual(debugFiles(r).map((x) => x.name), [two[1].name]);
  assert.equal(debugTexts(r.root).size, 1, 'its folder is gone');
  await r.end();
  assert.deepEqual(debugFiles(r).map((x) => x.state), ['ready'], 'the shutdown stopped the log and closed its file');
});

test('G2 restart: a new worker on the same storage (a reload) starts a new file and lists the old one, which can be downloaded (G6b: its events and trace files both)', async () => {
  const root = new MemDir('bench');
  const a = await connected({ root, debug: env() });
  await a.run(a.client.debugStart(['lag', 'links', 'scpi']));
  await a.clock.advance(65_000);
  const old = a.state().debug.file!;
  const oldTrace = a.state().debug.files.find((f) => f.which === 'trace')!;
  assert.equal(oldTrace.name, old.name.replace(/\.txt$/, `${TRACE_SUFFIX}.txt`));
  const kept = debugTexts(root).get(old.name.replace(/\.txt$/, ''))!;
  const keptTrace = debugTexts(root).get(oldTrace.name.replace(/\.txt$/, ''))!;
  assert.ok(kept.length > 0 && keptTrace.length > kept.length);
  root.crash(); // the tab reloads: the worker is gone without a stop, its handles with it

  const b = makeRig({ root, start: 2_000_000.25, debug: env() });
  await b.run(b.client.start());
  await b.clock.advance(300);
  const found = debugFiles(b);
  assert.deepEqual(found.map((f) => [f.name, f.state, f.current, f.size, f.session]), [[old.name, 'interrupted', false, kept.length, old.session], [oldTrace.name, 'interrupted', false, keptTrace.length, old.session]]);
  assert.ok(found[0].started > 0 && found[1].started === found[0].started);
  const gotTrace = await b.run(b.client.download(old.session, oldTrace.id));
  assert.equal(gotTrace.name, oldTrace.name);
  assert.equal(await gotTrace.blob.text(), keptTrace);
  assert.equal(expand(keptTrace).unplaced, 0);
  // Deleting the trace alone keeps the events file and its folder.
  await b.run(b.client.remove(old.session, oldTrace.id));
  assert.deepEqual(debugFiles(b).map((f) => f.name), [old.name]);
  assert.ok(debugTexts(root).has(old.name.replace(/\.txt$/, '')) && !debugTexts(root).has(oldTrace.name.replace(/\.txt$/, '')));
  await b.clock.advance(1000); // the same second of the PC's clock as the first file's start
  await b.run(b.client.debugStart(['lag']));
  const now = b.state().debug.file!;
  assert.notEqual(now.name, old.name);
  assert.match(now.name, /-2\.txt$/, 'the same second: another name');
  await b.clock.advance(3100);
  const both = debugFiles(b);
  assert.deepEqual(both.map((f) => [f.name, f.state, f.current]), [[now.name, 'writing', true], [old.name, 'interrupted', false]]);
  const got = await b.run(b.client.download(old.session, old.id));
  assert.equal(readDownload(await got.blob.text()).events, kept);
  await b.run(b.client.debugStop());
  assert.deepEqual(debugFiles(b).map((f) => f.state), ['ready', 'interrupted']);
  await b.end();

  // A third visit: the stopped one is ready, the interrupted one still interrupted.
  const c = makeRig({ root, start: 3_000_000.25, iso: '2026-12-16T10:00:00.000+01:00', debug: env() });
  await c.run(c.client.start());
  await c.clock.advance(300);
  assert.deepEqual(debugFiles(c).map((f) => [f.name, f.state, f.current]).sort(), [[now.name, 'ready', false], [old.name, 'interrupted', false]].sort());
  await c.end();
});
