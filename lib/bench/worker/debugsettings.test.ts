// G9a (docs/debug-log/plan.md "Keeping faults on long runs", step G9's engine half): the debug log's settings reach the
// worker (`debugStart`'s `settings`, at a start and while on), the retention view gives each store's rate and how long
// its cap holds, and the events file downloads as one text with a contents block and its captures (the trace as its
// own .gz), read back equal to what was written; a session found on load downloads the same. On the worker rig
// (simulated instruments on "test" ports, a fake clock, the fake OPFS), through the protocol as the page uses it.

import test from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';

import { debugSettings, TRIGGERS, type DebugSettings, type TriggerSettings } from '../../debuglog';
import { FakeTarget } from '../../debuglog/fakes';
import { MemDir, MemFile } from '../../serial/logger/fakefs';
import { DEC } from '../log/testrig';
import type { Compressor } from './compress';
import { readDownload } from './debugdownload';
import { DEBUG_DIR, type BenchDebug, type DebugEnv } from './debuglog';
import type { FileView } from './protocol';
import type { BenchTools } from './tools';
import { connected, M1, makeRig, type Rig } from './testrig';

const MB = 1024 * 1024;
const HOUR = 3_600_000;
const tools = (r: Rig): BenchTools => (r.core as unknown as { tools: BenchTools }).tools;
const dbg = (r: Rig): BenchDebug => tools(r).debug;
const debugFiles = (r: Rig): FileView[] => r.state().files.filter((f) => f.kind === 'debug');

function env(o: Omit<DebugEnv, 'serial'> = {}): DebugEnv & { serial: FakeTarget } {
  return { storage: { estimate: async () => ({ usage: 5 * MB, quota: 1000 * MB }), persisted: async () => true }, ...o, serial: new FakeTarget() };
}

/** Every trigger off but these. */
function only(...ids: string[]): TriggerSettings {
  const out: Record<string, { on: boolean }> = {};
  for (const d of TRIGGERS) if (!ids.includes(d.id)) out[d.id] = { on: false };
  return out as TriggerSettings;
}

const settings = (o: Partial<DebugSettings> = {}): DebugSettings => ({ ...debugSettings(), ...o });

function folder(root: MemDir): MemDir {
  const top = root.items.get(DEBUG_DIR) as MemDir;
  const ds = [...top.items.values()].filter((d): d is MemDir => d instanceof MemDir);
  assert.equal(ds.length, 1);
  return ds[0];
}

/** The plain bytes of a part or capture as stored (its .gz unpacked). */
function plainOf(d: MemDir, name: string): string {
  const f = d.items.get(name) ?? d.items.get(`${name}.gz`);
  assert.ok(f instanceof MemFile, `${name} is there`);
  return f.name.endsWith('.gz') ? DEC.decode(gunzipSync(f.bytes())) : DEC.decode(f.bytes());
}

/** A file's parts as stored, joined in their order (plain or unpacked). */
function joined(d: MemDir, re: RegExp): string {
  const names = [...new Set(d.names().map((n) => n.replace(/\.gz$/, '')).filter((n) => re.test(n)))];
  names.sort((a, b) => Number(re.exec(a)![1]) - Number(re.exec(b)![1]));
  return names.map((n) => plainOf(d, n)).join('');
}

const rows = (text: string): string[][] => text.split('\n').filter((l) => l !== '' && !l.startsWith('#')).map((l) => l.split('\t'));
const ofKind = (text: string, kind: string): string[][] => rows(text).filter((f) => f[2] === kind);

async function drain(r: Rig): Promise<void> {
  const c = tools(r).compress as Compressor;
  for (let n = -1; n !== c.done.length; ) {
    n = c.done.length;
    c.kick();
    await c.idle();
  }
}

test('G9a settings reach the engine: the trace mode, the windows, a trigger\'s threshold and the caps, at a start and while on', async () => {
  const s0 = settings({ trace: 'faults', triggers: only('worker-late'), windows: { beforeMs: 10_000, afterMs: 12_000, markMs: 60_000, maxMs: 600_000 }, caps: { events: 9 * MB, trace: 7 * MB, captures: 5 * MB } });
  const r = await connected({ debug: env() });
  await r.run(r.client.debugStart(['scpi'], undefined, undefined, s0));
  await r.clock.advance(20_000);
  let v = r.state().debug;
  assert.equal(v.traceMode, 'faults', 'the mode from the settings');
  const ret = v.retention!;
  assert.deepEqual(ret.files.map((f) => [f.which, f.capBytes, f.wantedCap]), [['events', 9 * MB, 9 * MB], ['trace', 7 * MB, 7 * MB], ['captures', 5 * MB, 5 * MB]]);
  assert.deepEqual(ret.settings.windows, s0.windows);
  assert.equal(ret.quota?.scaled, false, '21 MB is within a quarter of the free quota');
  // A stall of 400 ms: the worker 300 ms or more late, over the 250 ms threshold: a capture of 10 s before, 12 s after.
  await r.clock.stall(400);
  await r.clock.advance(80_000);
  const caps1 = r.state().debug.captures;
  assert.equal(caps1, 1, 'one capture');
  const ev1 = dbg(r)['last']!.captures!.list()[0];
  assert.equal(Math.round((ev1.until - ev1.from) / 1000), 22, 'before 10 s and after 12 s');
  // While on: the threshold to 1000 ms; the same stall triggers nothing, one of 1.5 s does.
  await r.run(r.client.debugStart(['scpi'], undefined, undefined, settings({ ...s0, triggers: { ...only('worker-late'), 'worker-late': { threshold: 1000 } } })));
  await r.clock.stall(400);
  await r.clock.advance(80_000);
  assert.equal(r.state().debug.captures, 1, 'under the new threshold: none');
  await r.clock.stall(1500);
  await r.clock.advance(80_000);
  assert.equal(r.state().debug.captures, 2, 'over it: one');
  // The caps while on: each store's cap in force and the engine's; the captures' 1 MB evicts the second (the first of
  // its kind and source stays).
  await r.run(r.client.debugStart(['scpi'], undefined, undefined, settings({ ...s0, caps: { events: 4 * MB, trace: 3 * MB, captures: 1 * MB } })));
  v = r.state().debug;
  assert.deepEqual(v.retention!.files.map((f) => f.capBytes), [4 * MB, 3 * MB, 1 * MB]);
  assert.equal(dbg(r)['last']!.captures!.capBytes, 1 * MB);
  assert.equal(dbg(r).guard!.caps.events, 4 * MB);
  // Episodes off and a 30 s Mark now while on: the window lengths of the next capture.
  await r.run(r.client.debugStart(['scpi'], undefined, 'folded', settings({ ...s0, windows: { ...s0.windows, markMs: 30_000 }, episodes: { ...s0.episodes, on: false } })));
  assert.equal(r.state().debug.traceMode, 'folded', 'trace wins over settings.trace');
  assert.equal(dbg(r)['last']!.captures!.episodes, null);
  const mark = await r.run(r.client.debugMark());
  await r.clock.advance(5000);
  const m = dbg(r)['last']!.captures!.list().find((c) => c.id === mark!.id)!;
  assert.equal(Math.round((m.until - m.from) / 1000), 30);
  await r.run(r.client.debugStop());
  const ev = readDownload(await (await r.run(r.client.download(v.file!.session, v.file!.id))).blob.text()).events!;
  const lines = ofKind(ev, 'settings');
  assert.equal(lines.length, 4, 'a settings line at the start and at each of the three changes');
  assert.match(lines[0][3], /trace=faults; events_cap_mb=9; trace_cap_mb=7; captures_cap_mb=5; before_s=10; after_s=12; mark_s=60/);
  assert.match(lines[1][3], /triggers=worker-held:off .*worker-late:on@1000/);
  assert.match(lines[3][3], /episodes=off/);
  await r.end();
});

test('G9a the retention view: rates on the fake clock, how long each cap holds, what is kept, the episode, the quota', async () => {
  // A small trace cap so its oldest parts go: "trace: last …".
  const e = env({ capBytes: 256 * 1024, partBytes: 64 * 1024 });
  const r = await connected({ debug: e });
  await r.run(r.client.debugStart(['lag', 'links', 'scpi'], undefined, undefined, settings({ triggers: only('link-timeout'), episodes: { ...debugSettings().episodes, openingMs: 5000, quietMs: 20_000 } })));
  const t0 = r.clock.now();
  await r.clock.advance(30_000);
  let ret = dbg(r).view().retention!;
  assert.equal(ret.files[1].perHour, null, 'no rate in the first minute');
  for (let k = 0; k < 15; k++) await r.clock.advance(10_000);
  ret = dbg(r).view().retention!;
  const [evr, trr, car] = ret.files;
  // Nothing compressed, nothing dropped yet on the events: its rate is its stored bytes over the span (both from 0 at
  // the start, sampled at the start's own view).
  assert.ok(Math.abs(evr.rateSpanMs - (r.clock.now() - t0)) < 1, `${evr.rateSpanMs}`);
  assert.ok(Math.abs(evr.perHour! - (evr.stored * HOUR) / evr.rateSpanMs) < 1, `${evr.perHour} ${evr.stored}`);
  assert.ok(Math.abs(evr.holdsMs! - (evr.capBytes / evr.perHour!) * HOUR) < 1);
  assert.deepEqual([evr.whole, evr.keptFrom], [true, r.state().debug.since]);
  // The trace at 256 kB: parts dropped, kept from the last line removed, its rate counts what was dropped.
  const tv = r.state().debug.files.find((f) => f.which === 'trace')!;
  assert.ok(trr.dropped > 0 && !trr.whole, `${trr.dropped}`);
  assert.equal(trr.keptFrom, trr.droppedSpan!.to);
  const sink = dbg(r)['curTrace']!.sink!;
  assert.ok(Math.abs(trr.perHour! - ((sink.storedBytes + sink.droppedStoredBytes) * HOUR) / trr.rateSpanMs) < 1e-6 * trr.perHour!);
  assert.ok(trr.holdsMs! > 0 && trr.holdsMs! < HOUR, `256 kB of a full trace: ${trr.holdsMs! / 60_000} min`);
  assert.equal(tv.capBytes, trr.capBytes);
  assert.deepEqual([car.stored, car.perHour, car.holdsMs], [0, 0, null], 'no captures: 0 an hour, no "holds"');
  assert.deepEqual(ret.episode, { episodes: 0, open: false, long: false, since: null, faults: [], folded: 0 });
  assert.equal(ret.quota!.scaled, true, '1.2 GB of caps is over a quarter of the free 995 MB: scaled');
  assert.ok(ret.quota!.caps.events < 1024 * MB && ret.files[0].capBytes === ret.quota!.caps.events);
  // A meter that stops answering for 40 s (its timeouts on the trace's bus, one a second): an episode, long after its
  // 5 s opening, with its faults and start.
  const before = r.clock.now();
  for (let k = 0; k < 40; k++) {
    dbg(r).traceBus.add({ t: r.clock.now(), key: M1, kind: 'timeout', cmd: 'FETC?', text: '', ms: 1000 });
    await r.clock.advance(1000);
  }
  ret = dbg(r).view().retention!;
  const ep = ret.episode;
  assert.deepEqual([ep.open, ep.long, ep.episodes], [true, true, 1]);
  assert.deepEqual(ep.faults.map((f) => [f.trigger, f.source, f.n]), [['link-timeout', M1, 40]]);
  assert.equal(ep.folded, 35, 'the hits after the 5 s opening');
  const wallOf = (t: number): number => t - r.clock.now() + dbg(r).clock.wall();
  assert.ok(Math.abs(ep.since! - wallOf(before)) <= 1, `${ep.since} ${wallOf(before)}`);
  await r.clock.advance(60_000);
  ret = dbg(r).view().retention!;
  assert.deepEqual([ret.episode.open, ret.episode.episodes], [false, 1]);
  assert.ok(ret.captures.kept >= 2 && ret.files[2].stored > 0 && ret.files[2].perHour! > 0, JSON.stringify(ret.captures));
  await r.run(r.client.debugStop());
  // After the stop the last log's numbers stay; the rate no longer moves.
  const after = dbg(r).view().retention!;
  await r.clock.advance(60_000);
  assert.deepEqual(dbg(r).view().retention!.files.map((f) => f.perHour), after.files.map((f) => f.perHour));
  await r.end();
});

test('G9a the download: a contents block, the events and each capture read back byte for byte, the trace as its own .gz; the same after a reload', async () => {
  const root = new MemDir('bench');
  const e = env({ eventsPartBytes: 16 * 1024, partBytes: 64 * 1024, capBytes: 512 * 1024 });
  const a = await connected({ root, debug: e });
  await a.run(a.client.debugStart(['lag', 'links', 'storage', 'scpi'], undefined, undefined, settings({ triggers: only('port', 'link-timeout') })));
  await a.clock.advance(35_000);
  e.serial.dispatch('connect', { target: { getInfo: () => ({ usbVendorId: 0x0aad, usbProductId: 0x0118 }) } });
  await a.clock.advance(40_000);
  a.sim.ports[0].transport!.mute();
  await a.clock.advance(5_000);
  a.sim.ports[0].transport!.mute(false);
  await a.clock.advance(40_000);
  // Some parts and a capture kept compressed, the rest plain.
  dbg(a).roll();
  await a.clock.advance(4000);
  await a.run(a.client.compress(true));
  await drain(a);
  await a.run(a.client.compress(false));
  await a.clock.advance(200_000);
  await a.run(a.client.debugStop());
  const d = folder(root);
  assert.ok(d.names().some((n) => /_part-\d+\.txt\.gz$/.test(n)) && d.names().some((n) => /_part-\d+\.txt$/.test(n)), d.names().join(', '));
  assert.ok(d.names().some((n) => /_capture-0001-port\.txt\.gz$/.test(n)), 'the port capture compressed');
  const v = a.state().debug;
  const evFile = debugFiles(a).find((f) => f.id === v.file!.id)!;
  const trFile = debugFiles(a).find((f) => f.name.endsWith('_trace.txt'))!;
  assert.ok(v.retention!.files[1].dropped > 0, 'the trace cap dropped parts');

  const wantEvents = joined(d, /_part-(\d+)\.txt$/);
  const wantTrace = joined(d, /_trace-(\d+)\.txt$/);
  const capNames = [...new Set(d.names().filter((n) => n.includes('_capture-')).map((n) => n.replace(/\.gz$/, '')))].sort();
  assert.ok(capNames.length >= 2, capNames.join(', '));

  async function check(r: Rig, label: string): Promise<string[]> {
    const got = await r.run(r.client.download(evFile.session, evFile.id));
    assert.equal(got.name, evFile.name);
    const text = await got.blob.text();
    assert.ok(text.startsWith('# Instrument control debug log, format 2, download\n'), label);
    const dl = readDownload(text);
    assert.equal(dl.eventsName, evFile.name);
    assert.equal(dl.events, wantEvents, `${label}: the events section is the events file`);
    assert.deepEqual([...dl.captures.keys()].sort(), capNames, `${label}: every capture`);
    for (const n of capNames) assert.equal(dl.captures.get(n), plainOf(d, n), `${label}: ${n}`);
    // gzip of the same.
    const gz = await r.run(r.client.download(evFile.session, evFile.id, true));
    assert.equal(gz.name, `${evFile.name}.gz`);
    const unstamped = (x: string): string => x.replace(/^# contents: written=\S+;/m, '# contents: written=…;');
    assert.equal(unstamped(DEC.decode(gunzipSync(new Uint8Array(await gz.blob.arrayBuffer())))), unstamped(text), `${label}: .gz (made a moment later)`);
    // The trace as its own .gz.
    const tr = await r.run(r.client.download(trFile.session, trFile.id, true));
    assert.equal(tr.name, `${trFile.name}.gz`);
    assert.equal(DEC.decode(gunzipSync(new Uint8Array(await tr.blob.arrayBuffer()))), wantTrace, `${label}: the trace`);
    // The contents block: the session, both files, the capture list with reasons.
    const c = dl.contents;
    assert.ok(c.some((l) => l.startsWith(`contents: written=`) && l.includes(`session=${evFile.session}`)), label);
    assert.ok(c.some((l) => l.startsWith(`contents: events file=${evFile.name}; parts=`)), label);
    assert.ok(c.some((l) => l.startsWith(`contents: trace file=${trFile.name}.gz (a file of its own)`)), label);
    assert.ok(c.some((l) => /^contents: trace dropped parts=2/.test(l)), `${label}: ${c.join('\n')}`);
    assert.ok(c.some((l) => /^contents: capture capture-0001-port; .*reason=port; .*reasons=port \S+ x1; .*bytes=\d+/.test(l)), `${label}: ${c.join('\n')}`);
    assert.ok(c.some((l) => /^contents: capture capture-0002-link-timeout; .*reasons=link-timeout HMC8012:\d+ x\d+/.test(l)), label);
    assert.equal(c[c.length - 1], 'contents: end');
    return c;
  }
  const c1 = await check(a, 'this worker');
  assert.ok(c1.some((l) => /^contents: captures kept=\d+; dropped=0; dropped_bytes=0; limited=\d+/.test(l)), c1.join('\n'));
  assert.ok(c1.some((l) => /^contents: trace dropped parts=2[–\d]*; from=\S+; to=\S+; bytes=\d+; why=cap/.test(l)), c1.join('\n'));
  await a.end();
  // A reload: the session found on load downloads the same events, captures and trace.
  const b = makeRig({ root, start: 2_000_000.25, debug: env() });
  await b.run(b.client.start());
  await b.clock.advance(300);
  const c2 = await check(b, 'found on load');
  assert.ok(c2.some((l) => /^contents: captures kept=\d+; dropped=0; limited=\?/.test(l)), c2.join('\n'));
  await b.end();
});
