// G7b (docs/debug-log/plan.md, "Keeping faults on long runs"): Instrument control's capture windows on the worker
// test rig (simulated instruments on "test" ports, a fake clock, the fake OPFS), through the protocol as the page uses
// it. With only the SCPI trace ticked, each trigger kind of the bench's own probes (the drivers' held-up and link
// faults, the trace's timeouts, receive errors, a slow journal flush, a USB port added) gives a capture file of its
// own in the session's debug folder with the 30 s before and after, and its begin and end lines in the events; the
// capture is compressed as the closed parts are, found again after a crash and deleted with the session; off makes
// none; Mark now through the client writes the last 5 minutes in slices while the polls go on, none of them held more
// than a slice. The shared probes' triggers are in lib/debuglog/captureLog.test.ts.

import test from 'node:test';
import assert from 'node:assert/strict';

import { TRIGGERS, type TriggerSettings } from '../../debuglog';
import { FakeTarget } from '../../debuglog/fakes';
import { MemDir, MemFile } from '../../serial/logger/fakefs';
import { DEC } from '../log/testrig';
import type { Compressor } from './compress';
import { DEBUG_DIR, type BenchDebug, type DebugEnv } from './debuglog';
import type { PortHandle } from './ports';
import type { FileView } from './protocol';
import type { BenchTools } from './tools';
import { connected, M1, makeRig, type Rig } from './testrig';

const MB = 1024 * 1024;
const tools = (r: Rig): BenchTools => (r.core as unknown as { tools: BenchTools }).tools;
const dbg = (r: Rig): BenchDebug => tools(r).debug;
const debugFiles = (r: Rig): FileView[] => r.state().files.filter((f) => f.kind === 'debug');

/** Every trigger off but these (so a scenario's capture is its own). */
function only(...ids: string[]): TriggerSettings {
  const out: Record<string, { on: boolean }> = {};
  for (const d of TRIGGERS) if (!ids.includes(d.id)) out[d.id] = { on: false };
  return out as TriggerSettings;
}

function env(o: Omit<DebugEnv, 'serial'> = {}): DebugEnv & { serial: FakeTarget } {
  return { storage: { estimate: async () => ({ usage: 5 * MB, quota: 1000 * MB }), persisted: async () => true }, ...o, serial: new FakeTarget() };
}

/** The session folders of the debug log in the root. */
function folders(root: MemDir): MemDir[] {
  const top = root.items.get(DEBUG_DIR);
  return top instanceof MemDir ? [...top.items.values()].filter((d): d is MemDir => d instanceof MemDir) : [];
}

/** The capture files in the root's debug folders (plain or .gz), by name. */
function captureFiles(root: MemDir): Map<string, MemFile> {
  const out = new Map<string, MemFile>();
  for (const d of folders(root)) for (const f of d.items.values()) if (f instanceof MemFile && f.name.includes('_capture-')) out.set(f.name, f);
  return out;
}

/** The events file's text (its parts joined). */
function eventsText(root: MemDir): string {
  const [d] = folders(root);
  const parts = [...d.items.values()].filter((f): f is MemFile => f instanceof MemFile && /_part-\d+\.txt$/.test(f.name));
  parts.sort((a, b) => Number(/(\d+)\.txt$/.exec(a.name)![1]) - Number(/(\d+)\.txt$/.exec(b.name)![1]));
  return parts.map((f) => DEC.decode(f.bytes())).join('');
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
const ofKind = (text: string, kind: string, source?: string): Record<string, string>[] =>
  rows(text).filter((f) => f[2] === kind && (source === undefined || f[1] === source)).map((f) => kv(f[3] ?? ''));

/** A rig with only the SCPI trace ticked and these triggers, 35 s of polls in the ring. */
async function ticked(e: DebugEnv): Promise<Rig> {
  const r = await connected({ debug: e });
  await r.run(r.client.debugStart(['scpi']));
  await r.clock.advance(35_000);
  return r;
}

/** After the trigger: the window closes, the log stops; the one capture file, its begin and end, the events. */
async function oneCapture(r: Rig, trigger: string): Promise<{ text: string; begin: Record<string, string>; end: Record<string, string>; events: string }> {
  await r.clock.advance(40_000);
  await r.run(r.client.debugStop());
  const files = captureFiles(r.root);
  const session = r.state().session!;
  const name = `${session}_capture-0001-${trigger}.txt`;
  assert.deepEqual([...files.keys()], [name], 'one capture file, named for its order and reason');
  const text = DEC.decode(files.get(name)!.bytes());
  const all = rows(text);
  const begin = kv(all.find((f) => f[2] === 'capture-begin')![3]);
  const end = kv(all.find((f) => f[2] === 'capture-end')![3]);
  assert.deepEqual([begin.reason, begin.before_s, begin.after_s, end.span_s], [trigger, '30', '30', '60'], `${JSON.stringify(begin)} ${JSON.stringify(end)}`);
  assert.ok(text.startsWith('# Instrument control debug log, format 2, capture\n'), text.slice(0, 60));
  const replies = all.filter((f) => f[2] === 'reply' || f[2] === 'timeout');
  assert.ok(replies.length > 100, `${replies.length} exchanges`);
  const t0 = Date.parse(all.find((f) => f[2] === 'capture-begin')![0]);
  const t1 = Date.parse(all.find((f) => f[2] === 'capture-end')![0]);
  assert.equal(t1 - t0, 60_000);
  for (const f of replies) assert.ok(Date.parse(f[0]) >= t0 && Date.parse(f[0]) <= t1, `${f.join(' ')} outside the window`);
  assert.ok(Date.parse(replies[0][0]) - t0 < 500 && t1 - Date.parse(replies[replies.length - 1][0]) < 500, 'the exchanges fill the window');
  const events = eventsText(r.root);
  assert.deepEqual(ofKind(events, 'capture-begin', 'capture').map((d) => [d.name, d.reason]), [[`capture-0001-${trigger}`, trigger]]);
  assert.deepEqual(ofKind(events, 'capture-end', 'capture').map((d) => d.name), [`capture-0001-${trigger}`]);
  const v = r.state().debug;
  assert.deepEqual([v.captures, v.capturesOpen, v.capturesDropped], [1, 0, 0]);
  assert.equal(v.capturesStored, files.get(name)!.bytes().length);
  return { text, begin, end, events };
}

/** Advances in 50 ms steps until a capture is open (at most 20 s); then the meter may answer again. */
async function untilOpen(r: Rig): Promise<void> {
  const t0 = r.clock.now();
  while ((dbg(r)['last']?.captureStats()?.open ?? 0) === 0 && r.clock.now() - t0 < 20_000) await r.clock.advance(50);
  assert.equal(dbg(r)['last']?.captureStats()?.open, 1, 'a capture opened');
}

test('G7b the drivers\' held-up fault: a capture of its own, with lag not ticked (the line seen, not written)', async () => {
  const r = await ticked(env({ triggers: only('worker-held') }));
  await r.clock.stall(4300);
  const c = await oneCapture(r, 'worker-held');
  assert.match(c.end.reasons, /worker-held HMC8012:\d+ x1/);
  assert.equal(ofKind(c.events, 'held-up').length, 0, 'lag not ticked');
  await r.end();
});

test('G7b a meter that stops answering: its timeouts (the trace\'s own) and its link fault, each a capture', async () => {
  const t = await ticked(env({ triggers: only('link-timeout') }));
  t.sim.ports[0].transport!.mute();
  await untilOpen(t);
  t.sim.ports[0].transport!.mute(false);
  const a = await oneCapture(t, 'link-timeout');
  assert.equal(a.begin.source, M1);
  assert.ok(rows(a.text).some((f) => f[2] === 'timeout' && f[1] === M1), 'the timeouts are in it');
  await t.end();

  const f = await ticked(env({ triggers: only('link-fault') }));
  f.sim.ports[0].transport!.mute();
  await untilOpen(f);
  f.sim.ports[0].transport!.mute(false);
  const b = await oneCapture(f, 'link-fault');
  assert.equal(b.begin.source, M1);
  assert.equal(ofKind(b.events, 'fault').length, 0, 'links not ticked');
  await f.end();
});

test('G7b a receive error on a port, a slow journal flush and a USB port added: a capture each', async () => {
  const x = await ticked(env({ triggers: only('link-receive') }));
  const hook = (x.sim.ports[0] as PortHandle).rxErrors!;
  hook({ name: 'BreakError', t: x.clock.now(), message: 'BreakError on the line' });
  const a = await oneCapture(x, 'link-receive');
  assert.equal(a.begin.source, M1);
  await x.end();

  const s = await connected({ debug: env({ triggers: only('storage-slow') }) });
  await s.run(s.client.startLog([M1]));
  await s.run(s.client.debugStart(['scpi']));
  await s.clock.advance(35_000);
  const data = s.files('data').find((f) => f.state === 'writing')!;
  const dir = s.root.items.get(s.state().session!) as MemDir;
  let slow = 1;
  dir.onFlush = (f) => {
    if (slow > 0 && f.name === data.id) {
      slow--;
      s.clock.move(300);
    }
  };
  const b = await oneCapture(s, 'storage-slow');
  assert.equal(b.begin.source, 'worker');
  assert.equal(ofKind(b.events, 'slow-flush').length, 0, 'storage not ticked');
  await s.end();

  const e = env({ triggers: only('port') });
  const p = await ticked(e);
  e.serial.dispatch('connect', { target: { getInfo: () => ({ usbVendorId: 0x0aad, usbProductId: 0x0118 }) } });
  await oneCapture(p, 'port');
  await p.end();
});

test('G7b a capture is compressed when finished, found again after a crash, and deleted with its session', async () => {
  const root = new MemDir('bench');
  const e = env({ triggers: only('port') });
  const a = await connected({ root, debug: e });
  await a.run(a.client.debugStart(['links', 'scpi']));
  await a.clock.advance(35_000);
  e.serial.dispatch('connect', { target: {} });
  await a.clock.advance(40_000);
  const session = a.state().session!;
  const plainName = `${session}_capture-0001-port.txt`;
  const plain = captureFiles(root).get(plainName)!.bytes().length;
  assert.ok(plain > 10_000);
  let v = a.state().debug;
  assert.deepEqual([v.captures, v.capturesStored], [1, plain]);
  const row = debugFiles(a).find((f) => f.id === v.file!.id)!;
  assert.equal(row.size, v.files[0].bytes + plain, 'the events row counts its captures');
  // "When finished": compressed as the closed parts are, its stored size handed to the budget.
  await a.run(a.client.compress(true));
  const c = tools(a).compress as Compressor;
  for (let n = -1; n !== c.done.length; ) {
    n = c.done.length;
    c.kick();
    await c.idle();
  }
  await a.clock.advance(100);
  assert.deepEqual([...captureFiles(root).keys()], [`${plainName}.gz`]);
  const gz = captureFiles(root).get(`${plainName}.gz`)!.bytes().length;
  assert.ok(gz < plain / 3, `${gz} of ${plain}`);
  v = a.state().debug;
  assert.equal(v.capturesStored, gz);
  assert.equal(dbg(a)['last']?.captures?.list()[0].stored, gz, 'the budget counts its stored size');
  await a.run(a.client.compress(false));
  root.crash(); // the tab reloads without a stop

  const b = makeRig({ root, start: 2_000_000.25, debug: env() });
  await b.run(b.client.start());
  await b.clock.advance(300);
  const found = debugFiles(b);
  assert.equal(found.length, 2, 'events and trace found');
  const ev = found.find((f) => !f.name.includes('_trace'))!;
  const evParts = [...folders(root)[0].items.values()].filter((f): f is MemFile => f instanceof MemFile && f.name.includes('_part-'));
  const partsPlain = evParts.reduce((n, f) => n + f.bytes().length, 0);
  assert.deepEqual([ev.state, ev.size, ev.stored], ['interrupted', partsPlain + plain, partsPlain + gz], 'the found events row counts the capture, plain and stored');
  // Deleted with the session: the events file takes its captures, the trace the folder.
  await b.run(b.client.remove(ev.session, ev.id));
  assert.equal(captureFiles(root).size, 0, 'the capture went with the events file');
  await b.run(b.client.remove(ev.session, found.find((f) => f.name.includes('_trace'))!.id));
  assert.deepEqual(folders(root), [], 'the folder is gone');
  await b.end();
});

test('G7b off: no capture without the SCPI trace or with its mode off, and Mark now answers none', async () => {
  for (const [cats, mode] of [[['links', 'lag'], undefined], [['scpi', 'links'], 'off']] as const) {
    const e = env();
    const r = await connected({ debug: e });
    assert.equal(await r.run(r.client.debugMark()), null, 'off: none');
    await r.run(r.client.debugStart([...cats], undefined, mode));
    await r.clock.advance(35_000);
    e.serial.dispatch('connect', { target: {} });
    await r.clock.stall(4300);
    assert.equal(await r.run(r.client.debugMark()), null, 'no captures: none');
    await r.clock.advance(40_000);
    await r.run(r.client.debugStop());
    assert.equal(captureFiles(r.root).size, 0);
    assert.equal(ofKind(eventsText(r.root), 'capture-begin').length, 0);
    assert.deepEqual([r.state().debug.captures, r.state().debug.capturesStored], [0, 0]);
    await r.end();
  }
});

test('G7b Mark now through the client: the last 5 minutes in slices while the polls go on, no poll held more than a slice', async () => {
  // Each slice's real time is added to the fake clock (as the worker's one thread would be held), so a timer due
  // meanwhile fires late by it; every timer's lateness is measured.
  let holdMax = 0;
  let slices = 0;
  let clockRef: Rig['clock'] | null = null;
  const schedule = (fn: () => void): void => {
    clockRef!.timer(0, () => {
      const t0 = performance.now();
      fn();
      const ms = performance.now() - t0;
      slices++;
      if (ms > holdMax) holdMax = ms;
      clockRef!.move(ms);
    });
  };
  const r = makeRig({ debug: env({ captures: { schedule } }), sim: { rate: 'FAST' } });
  clockRef = r.clock;
  await r.run(r.client.start());
  await r.run(r.client.connect());
  await r.run(r.client.debugStart(['scpi']));
  await r.clock.advance(310_000);
  let lateMax = 0;
  let timers = 0;
  const timer = r.clock.timer.bind(r.clock);
  r.clock.timer = (ms: number, fn: () => void) => {
    const due = r.clock.now() + Math.max(0, ms);
    return timer(ms, () => {
      const late = r.clock.now() - due;
      timers++;
      if (late > lateMax) lateMax = late;
      fn();
    });
  };
  let replies = 0;
  const off = dbg(r).traceBus.listen((u) => {
    if (u.kind === 'reply') replies++;
  });
  slices = 0;
  holdMax = 0;
  const mark = await r.run(r.client.debugMark());
  assert.ok(mark !== null && mark.name === 'capture-0001-mark', JSON.stringify(mark));
  const n0 = replies;
  for (let i = 0; i < 40 && r.state().debug.captures === 0; i++) await r.clock.advance(100);
  off();
  const st = dbg(r)['last']!.captureStats()!;
  assert.equal(r.state().debug.captures, 1, 'written');
  const file = DEC.decode(captureFiles(r.root).get(`${r.state().session}_capture-0001-mark.txt`)!.bytes());
  const lines = rows(file).filter((f) => f[2] === 'reply');
  const span = Date.parse(lines[lines.length - 1][0]) - Date.parse(lines[0][0]);
  assert.ok(span > 299_000 && span <= 300_000, `${span} ms of trace`);
  assert.ok(lines.length > 2000 * 3, `${lines.length} exchanges`);
  assert.ok(st.slices >= 3, `${st.slices} slices`);
  assert.ok(replies > n0, 'the polls went on while it was written');
  console.log(`# mark: ${lines.length} exchanges, ${st.slices} slices, slowest slice ${holdMax.toFixed(2)} ms (engine ${st.sliceHoldMsMax.toFixed(2)} ms), latest of ${timers} timers ${lateMax.toFixed(2)} ms, ${replies - n0} replies meanwhile`);
  assert.ok(lateMax <= holdMax + 2, `a timer ${lateMax.toFixed(2)} ms late; the slowest slice ${holdMax.toFixed(2)} ms`);
  // The slice's own time is a diagnostic (a few ms alone, more under a loaded machine's pauses); the check is that no
  // timer waits longer than one slice, as each slice is a task of its own.
  await r.end();
});
