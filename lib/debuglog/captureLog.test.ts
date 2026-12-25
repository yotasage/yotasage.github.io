// G7b (docs/debug-log/plan.md, "Keeping faults on long runs"): the capture windows wired to the debug log. On the
// fake clock, each trigger kind of the shared probes (the worker's lag, clocks, errors, the log's own writes, and the
// page's lag, freeze and discard relayed through a DebugRelay) is fed through its real probe and gives a capture of
// the 30 s before and after it, with its begin and end lines in the events, while only the SCPI trace is ticked (the
// probes run for the triggers, their lines are not written); a hidden page's lateness gives none; a storm keeps the
// first capture of each kind and source and counts the rest; Mark now; a slow slice's line; off makes nothing.
// The bench's own probes (storage, links, the drivers' faults, ports) are checked on the worker rig
// (lib/bench/worker/debugcaptures.test.ts).

import test from 'node:test';
import assert from 'node:assert/strict';

import { TraceBus } from './bus';
import type { CategoryId } from './categories';
import type { CaptureEngine } from './capture';
import { captureWatch, CAPTURE_CATEGORIES } from './captureLog';
import { kv, MemCaptureSink, rows } from './captureTestKit';
import type { DebugCaptureOptions } from './captureLog';
import { FakeDebugClock, FakeTarget, MemoryDir, T0 } from './fakes';
import { ClocksProbe } from './probes/clocks';
import { ErrorsProbe } from './probes/errors';
import { LagProbe } from './probes/lag';
import { PageProbe, type DocumentLike } from './probes/page';
import type { DebugProbe } from './host';
import { DebugLog } from './record';
import { DebugRelay } from './relay';
import { PartsSink, type LineSpan } from './sink';
import type { TraceMode } from './bus';
import { fixedZone } from '../serial/logger/format';

const KB = 1024;

/** The events sink, with a write that fails once when asked. */
class FlakySink extends PartsSink {
  failNext = false;
  override async write(bytes: Uint8Array, span?: LineSpan): Promise<void> {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('disk full');
    }
    return super.write(bytes, span);
  }
}

interface Rig {
  clock: FakeDebugClock;
  bus: TraceBus;
  dir: MemoryDir;
  events: FlakySink;
  caps: MemCaptureSink;
  log: DebugLog;
  relay: DebugRelay;
}

function rig(probes: DebugProbe[], page: DebugProbe[] = [], captures: Partial<DebugCaptureOptions> = {}, mode?: TraceMode): Rig {
  const clock = new FakeDebugClock();
  const bus = new TraceBus();
  const dir = new MemoryDir(clock);
  const events = new FlakySink(dir, { capBytes: 64 * 1024 * KB, prefix: 'events-', suffix: '.txt' });
  const caps = new MemCaptureSink();
  const log = new DebugLog({ tool: 'Test tool', clock, sink: events, zone: fixedZone(60), trace: { bus, sink: new PartsSink(new MemoryDir(clock), { prefix: 'trace-', suffix: '.txt' }), mode, captures: { sink: caps, ...captures } } });
  log.add(...probes);
  const relay = new DebugRelay({ clock, post: (b) => log.take(b) });
  relay.add(...page);
  return { clock, bus, dir, events, caps, log, relay };
}

/** Starts the log (and the page's relay with the watch the page computes) with these ticks. */
function start(r: Rig, cats: CategoryId[], mode: TraceMode = 'folded'): void {
  r.log.start(cats);
  r.relay.start(cats, captureWatch(cats, mode));
}

/** A meter polled every 100 ms on the bus (send, reply 4 ms later) while the clock moves on `ms`. */
async function poll(r: Rig, ms: number): Promise<void> {
  const end = r.clock.now() + ms;
  while (r.clock.now() < end) {
    const t = r.clock.now();
    if (r.bus.on) {
      r.bus.add({ t, key: 'M1', kind: 'send', cmd: 'FETC?', text: '', ms: NaN });
      r.bus.add({ t: t + 4, key: 'M1', kind: 'reply', cmd: 'FETC?', text: `+1.${Math.floor(t / 200) % 1000}E+00`, ms: 4 });
    }
    await r.clock.advance(100);
  }
}

const engine = (r: Rig): CaptureEngine => {
  assert.ok(r.log.captures !== null, 'captures run');
  return r.log.captures;
};

async function done(r: Rig): Promise<{ events: string }> {
  await r.log.stop();
  r.relay.stop();
  return { events: r.dir.all() };
}

/** The capture's text, its begin and end lines' details, and its exchanges' times (ms from T0). */
function capture(r: Rig, name: string): { text: string; begin: Record<string, string>; end: Record<string, string>; times: number[] } {
  const text = r.caps.text(name);
  assert.ok(text !== '', `${name} written; have ${r.caps.names().join(', ')}`);
  const all = rows(text);
  const begin = all.find((f) => f[2] === 'capture-begin');
  const end = all.find((f) => f[2] === 'capture-end');
  assert.ok(begin !== undefined && end !== undefined, `${name}: begin and end lines`);
  const times = all.filter((f) => f[2] === 'reply').map((f) => Date.parse(f[0]) - T0);
  return { text, begin: kv(begin[3]), end: kv(end[3]), times };
}

/** The events' lines of a kind and source as details. */
const ofKind = (text: string, kind: string, source?: string): Record<string, string>[] =>
  rows(text).filter((f) => f[2] === kind && (source === undefined || f[1] === source)).map((f) => kv(f[3] ?? ''));

/** One capture named `capture-0001-<trigger>` around `at` (ms from T0): 30 s each side, exchanges filling it, its
 * reason, and its begin and end lines in the events. */
function window1(r: Rig, events: string, trigger: string, at: number, source?: string, shift = 0): void {
  assert.deepEqual(r.caps.names(), [`capture-0001-${trigger}`], 'one capture');
  at -= T0;
  const c = capture(r, `capture-0001-${trigger}`);
  assert.deepEqual([c.begin.reason, c.begin.before_s, c.begin.after_s], [trigger, '30', '30'], JSON.stringify(c.begin));
  if (source !== undefined) assert.equal(c.begin.source, source);
  assert.ok(c.times.length > 500, `${c.times.length} exchanges`);
  assert.ok(Math.abs(c.times[0] - (at - 30_000)) <= 110, `first exchange ${c.times[0]} at ${at} − 30 s`);
  assert.ok(Math.abs(c.times[c.times.length - 1] - (at + 30_000 + shift)) <= 110, `last exchange ${c.times[c.times.length - 1]} at ${at} + 30 s`);
  const begin = ofKind(events, 'capture-begin', 'capture');
  const end = ofKind(events, 'capture-end', 'capture');
  assert.deepEqual(begin.map((d) => [d.name, d.reason]), [[`capture-0001-${trigger}`, trigger]]);
  assert.deepEqual(end.map((d) => d.name), [`capture-0001-${trigger}`]);
  assert.match(end[0].reasons, new RegExp(`^${trigger} `));
}

test('G7b the triggers need the probes of lag, links, storage, clocks, errors and page; the page watches them only with the SCPI trace on and its mode not off', () => {
  assert.deepEqual([...CAPTURE_CATEGORIES].sort(), ['clocks', 'errors', 'lag', 'links', 'page', 'storage']);
  assert.deepEqual(captureWatch(['lag', 'scpi'], 'folded'), CAPTURE_CATEGORIES.slice());
  assert.deepEqual(captureWatch(['lag', 'scpi'], 'faults'), CAPTURE_CATEGORIES.slice());
  assert.deepEqual(captureWatch(['lag', 'scpi'], 'every'), CAPTURE_CATEGORIES.slice());
  assert.deepEqual(captureWatch(['lag', 'scpi'], 'off'), []);
  assert.deepEqual(captureWatch(['lag', 'links'], 'folded'), []);
});

test('G7b worker lateness (the lag probe, lag not ticked): a capture of 30 s each side; the late line seen, not written', async () => {
  const r = rig([new LagProbe({ source: 'worker' })]);
  start(r, ['scpi']);
  await poll(r, 60_000);
  const at = r.clock.now() + 100; // the next tick's due time
  await r.clock.stall(400);
  await poll(r, 40_000);
  const { events } = await done(r);
  window1(r, events, 'worker-late', at, 'worker');
  assert.equal(ofKind(events, 'late').length, 0, 'lag not ticked: no late line');
  // Under the threshold (249 ms) nothing.
  const q = rig([new LagProbe({ source: 'worker' })]);
  start(q, ['scpi']);
  await poll(q, 40_000);
  await q.clock.stall(340); // 240 ms late at most
  await poll(q, 40_000);
  await done(q);
  assert.deepEqual(q.caps.names(), []);
});

test('G7b a clock jump (the clocks probe), an uncaught error and a rejected promise (the errors probe): a capture each', async () => {
  const c = rig([new ClocksProbe({ source: 'worker' })]);
  start(c, ['scpi']);
  await poll(c, 45_000);
  c.clock.shiftWall(5000);
  const at = c.clock.now() + 1000; // the probe's next tick
  await poll(c, 45_000);
  // Each line has the PC's time it had: those after the jump are 5 s on.
  window1(c, (await done(c)).events, 'clock-jump', at, 'worker', 5000);

  for (const kind of ['error', 'unhandledrejection']) {
    const target = new FakeTarget();
    const e = rig([new ErrorsProbe({ source: 'worker', target })]);
    start(e, ['scpi']);
    await poll(e, 45_000);
    const t = e.clock.now();
    target.dispatch(kind, kind === 'error' ? { message: 'boom' } : { reason: new Error('nope') });
    await poll(e, 45_000);
    window1(e, (await done(e)).events, 'error', t, 'worker');
  }
});

test("G7b the log's own write over 200 ms, and one that failed: a capture each", async () => {
  const s = rig([]);
  start(s, ['scpi']);
  await poll(s, 44_000);
  s.log.line(s.clock.now(), 'test', 'log', 'note', { what: 'an events line to write' });
  s.dir.slowMs = 300;
  await s.log.flush();
  s.dir.slowMs = 0;
  const at = s.clock.now() - 300;
  await poll(s, 45_000);
  const ev = (await done(s)).events;
  window1(s, ev, 'log-slow', at, 'log-events');
  const f = rig([]);
  start(f, ['scpi']);
  await poll(f, 44_000);
  f.log.line(f.clock.now(), 'test', 'log', 'note', { what: 'an events line to write' });
  f.events.failNext = true;
  const t = f.clock.now();
  await f.log.flush();
  await poll(f, 45_000);
  window1(f, (await done(f)).events, 'log-failed', t, 'log-events');
});

test("G7b the page's probes through the relay: late over 1 s while visible, frozen, discarded at load; a hidden page's lateness gives none", async () => {
  let hidden = false;
  const p = rig([], [new LagProbe({ source: 'page', hidden: () => hidden })]);
  start(p, ['scpi']);
  await poll(p, 45_000);
  const at = p.clock.now() + 100;
  await p.clock.stall(1600);
  await poll(p, 45_000);
  const ev = (await done(p)).events;
  window1(p, ev, 'page-late', at, 'page');
  assert.equal(ofKind(ev, 'late').length, 0, 'lag not ticked: no late line written');

  hidden = true;
  const h = rig([], [new LagProbe({ source: 'page', hidden: () => hidden })]);
  start(h, ['scpi', 'lag']);
  await poll(h, 45_000);
  await h.clock.stall(5000);
  await poll(h, 45_000);
  const hev = (await done(h)).events;
  assert.ok(ofKind(hev, 'late', 'page').some((d) => d.hidden === 'yes' && Number(d.late_ms) > 4000), 'the hidden page\'s late line is written (lag ticked)');
  assert.deepEqual(h.caps.names(), [], 'no capture');
  assert.equal(ofKind(hev, 'capture-begin').length, 0);

  const doc = Object.assign(new FakeTarget(), { visibilityState: 'visible' }) as FakeTarget & DocumentLike;
  const fz = rig([], [new PageProbe({ source: 'page', doc, win: new FakeTarget() })]);
  start(fz, ['scpi']);
  await poll(fz, 45_000);
  const t = fz.clock.now();
  doc.dispatch('freeze');
  await poll(fz, 45_000);
  window1(fz, (await done(fz)).events, 'page-frozen', t, 'page');

  const gone = Object.assign(new FakeTarget(), { visibilityState: 'visible', wasDiscarded: true }) as FakeTarget & DocumentLike;
  const d = rig([], []);
  d.log.start(['scpi']);
  await poll(d, 45_000);
  // The page's relay starts later (the page loaded again after its discard), its first line says so.
  d.relay.add(new PageProbe({ source: 'page', doc: gone, win: new FakeTarget() }));
  const t2 = d.clock.now();
  d.relay.start(['scpi'], captureWatch(['scpi'], 'folded'));
  await poll(d, 45_000);
  window1(d, (await done(d)).events, 'page-discarded', t2, 'page');
});

test('G7b a storm: errors every 40 s for two hours and one clock jump; 4 captures an hour of each kind and source, the rest counted, the first of each kept under a tiny cap', async () => {
  const target = new FakeTarget();
  // Episodes off (G8): errors every 40 s are otherwise one episode of two hours (the test after this one).
  const r = rig([new ErrorsProbe({ source: 'worker', target }), new ClocksProbe({ source: 'worker' })], [], { engine: { capBytes: 1, episodes: false } });
  start(r, ['scpi']);
  await poll(r, 35_000);
  r.clock.shiftWall(3000);
  await poll(r, 40_000);
  // Errors from 75 s on, every 40 s: 89 in the first hour, 90 in the second, 1 in the third.
  for (let i = 0; i < 180; i++) {
    target.dispatch('error', { message: `boom ${i}` });
    await poll(r, 40_000);
  }
  const ev = (await done(r)).events;
  const e = engine(r);
  const begins = ofKind(ev, 'capture-begin', 'capture');
  assert.equal(begins.filter((d) => d.reason === 'error').length, 9, '4 an hour for two hours, 1 in the third');
  assert.equal(begins.filter((d) => d.reason === 'clock-jump').length, 1);
  const limited = ofKind(ev, 'captures-limited', 'capture');
  assert.ok(limited.length === 2 && limited.every((d) => d.trigger === 'error' && d.source === 'worker' && d.per_hour === '4'), JSON.stringify(limited));
  const counted = limited.reduce((n, d) => n + Number(d.counted), 0);
  assert.equal(counted + 9, 180, 'every error a capture or counted');
  assert.equal(e.stats().counted, counted);
  // The cap of 1 byte keeps only the first of each kind and source.
  const kept = e.list().map((c) => c.name);
  assert.deepEqual(kept.map((n) => n.replace(/^capture-\d+-/, '')).sort(), ['clock-jump', 'error']);
  assert.ok(e.list().every((c) => c.first));
  assert.equal(ofKind(ev, 'capture-dropped', 'capture').length, 8);
  assert.equal(r.caps.names().length, 2, 'the dropped files removed');
});

test('G8 an episode through the log: a meter timing out every second for 12 minutes, then Stop; the episode lines in the events', async () => {
  const r = rig([]);
  start(r, ['scpi']);
  await poll(r, 35_000);
  const end = r.clock.now() + 12 * 60_000;
  let sent = NaN;
  while (r.clock.now() < end) {
    const t = r.clock.now();
    if (t % 1000 === 0) {
      if (!Number.isNaN(sent)) r.bus.add({ t, key: 'M2', kind: 'timeout', cmd: 'FETC?', text: '', ms: t - sent });
      sent = t;
      r.bus.add({ t, key: 'M2', kind: 'send', cmd: 'FETC?', text: '', ms: NaN });
    }
    await poll(r, 100);
  }
  const ev = (await done(r)).events;
  assert.deepEqual(r.caps.names(), ['capture-0001-link-timeout', 'capture-0002-episode-close']);
  const begin = ofKind(ev, 'episode-begin', 'capture');
  const minutes = ofKind(ev, 'episode-minute', 'capture');
  const fin = ofKind(ev, 'episode-end', 'capture');
  assert.deepEqual([begin.length, fin.length], [1, 1]);
  assert.equal(minutes.length, 2, 'one full minute and the part at Stop');
  assert.deepEqual([minutes[0].trigger, minutes[0].source, minutes[0].n, minutes[0].every_s, minutes[0].min_ms, minutes[0].max_ms], ['link-timeout', 'M2', '60', '1', '1000', '1000']);
  assert.deepEqual([fin[0].still_going, fin[0].captures, fin[0].capture], ['yes', '2', 'capture-0002-episode-close']);
  assert.match(fin[0].faults, /^link-timeout M2 x719$/);
  const close = capture(r, 'capture-0002-episode-close');
  assert.equal(close.end.span_s, '120');
  assert.equal(close.times.length, 1200, '2 minutes of 10 polls a second');
  assert.equal(engine(r).stats().episodes, 1);
});

test('G7b Mark now writes the last 5 minutes; a slice over the limit says so in the events; the summary line at stop', async () => {
  const r = rig([], [], { engine: { slowSliceMs: 0, sliceLines: 500 } });
  start(r, ['scpi']);
  await poll(r, 400_000);
  const t = r.clock.now();
  const m = r.log.mark();
  assert.ok(m !== null && m.name === 'capture-0001-mark', JSON.stringify(m));
  await poll(r, 5000);
  const ev = (await done(r)).events;
  const c = capture(r, 'capture-0001-mark');
  assert.ok(Math.abs(c.times[0] - (t - T0 - 300_000)) <= 110, `first ${c.times[0]}`);
  assert.ok(Math.abs(c.times[c.times.length - 1] - (t - T0)) <= 110);
  assert.equal(c.times.length, 3000, '5 minutes of 10 polls a second');
  const slow = ofKind(ev, 'capture-slow', 'capture');
  assert.ok(slow.length >= 6 && slow.every((d) => d.name === 'capture-0001-mark' && d.limit_ms === '0'), `${slow.length} slow-slice lines`);
  assert.equal(ofKind(ev, 'mark', 'capture').length, 1);
  const sum = ofKind(ev, 'captures', 'capture');
  assert.deepEqual([sum.length, sum[0].kept, sum[0].dropped], [1, '1', '0']);
});

test('G7b off: no captures, no ring, no listener, no watched probe without the SCPI trace or with its mode off; and nothing before start', async () => {
  for (const [cats, mode] of [[['links', 'errors'], 'folded'], [['scpi'], 'off']] as [CategoryId[], TraceMode][]) {
    const target = new FakeTarget();
    const r = rig([new ErrorsProbe({ source: 'worker', target }), new LagProbe({ source: 'worker' })], [], {}, mode);
    start(r, cats, mode);
    assert.equal(r.bus.on, false, 'nobody listens to the trace');
    await poll(r, 10_000);
    target.dispatch('error', { message: 'boom' });
    await r.clock.stall(2000);
    await poll(r, 40_000);
    assert.equal(r.log.capturing, false);
    assert.equal(r.log.mark(), null, 'Mark now does nothing');
    const ev = (await done(r)).events;
    assert.equal(r.log.captures, null, 'no engine made');
    assert.deepEqual(r.caps.names(), []);
    assert.equal(ofKind(ev, 'capture-begin').length + ofKind(ev, 'captures').length, 0);
    assert.equal(ofKind(ev, 'late').length, 0, 'the lag probe did not run (lag neither ticked nor watched)');
    assert.equal(r.clock.live, 0);
  }
  const idle = rig([new LagProbe({ source: 'worker' })]);
  await idle.clock.advance(60_000);
  assert.equal(idle.clock.live, 0);
  assert.equal(idle.bus.on, false);
  assert.equal(idle.log.mark(), null);
  assert.deepEqual(idle.dir.calls, []);
});
