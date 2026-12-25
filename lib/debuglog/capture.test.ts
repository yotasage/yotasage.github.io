// G7 (docs/debug-log/plan.md, "Keeping faults on long runs"): the capture windows' ring, trigger table and windows
// on the fake clock. Every trigger kind opens a capture of exactly the 30 s before and the 30 s after it; a hidden
// page's lateness does not; a trigger inside an open window extends it; Mark now writes the last 5 minutes.
// The budget, the storm and the slices' speed are in captureBudget.test.ts.

import test from 'node:test';
import assert from 'node:assert/strict';

import { CaptureEngine, type CaptureOptions } from './capture';
import { TupleRing } from './captureRing';
import { MemCaptureSink, drive, kv, pushTimeout, rows } from './captureTestKit';
import { TRIGGERS, TRIGGER_IDS, TriggerTable, readTriggerSettings, type Observation, type TriggerId } from './captureTriggers';
import { FakeDebugClock } from './fakes';
import { expand } from './trace2';
import type { TraceTuple } from './tuple';

function rig(opts: Partial<CaptureOptions> = {}): { clock: FakeDebugClock; sink: MemCaptureSink; engine: CaptureEngine; events: string[][] } {
  const clock = new FakeDebugClock();
  const sink = new MemCaptureSink();
  const events: string[][] = [];
  const engine = new CaptureEngine({
    clock, sink, timeText: (t) => String(t), events: (t, kind, d) => events.push([String(t), kind, JSON.stringify(d)]), ...opts,
  });
  engine.start();
  return { clock, sink, engine, events };
}

/** An observation that passes its trigger's default threshold. */
function obsFor(id: TriggerId, t: number, source = 'src'): Observation {
  const def = TRIGGERS.find((d) => d.id === id)!;
  const o: Observation = { trigger: id, source, t };
  if (def.threshold !== undefined) o.value = def.compare === 'abs-gt' ? -(def.threshold + 1) : def.threshold + 1;
  return o;
}

/** The replies and timeouts of a capture's text against those pushed inside [from, until]. */
function assertWindow(text: string, pushed: readonly TraceTuple[], from: number, until: number): void {
  const read = expand(text, Number);
  const id = (u: TraceTuple): string => `${u.key} ${u.kind} ${u.t} ${u.text}`;
  const got = read.tuples.filter((u) => u.kind !== 'send').map(id);
  const want = pushed.filter((u) => u.kind !== 'send' && u.t >= from && u.t <= until).map(id);
  assert.ok(want.length > 0);
  assert.deepEqual(got, want);
  assert.equal(read.unplaced, 0);
  assert.equal(read.other, 2, 'capture-begin and capture-end');
  // Each send inside the window is there: as its reply's (time − ms), or on a line of its own.
  const sends = new Set(read.tuples.filter((u) => u.kind === 'send').map((u) => `${u.key} ${Math.round(u.t)}`));
  for (const u of pushed) if (u.kind === 'send' && u.t >= from && u.t <= until) assert.ok(sends.has(`${u.key} ${u.t}`), `send ${u.t}`);
}

test('the trigger table: defaults as the brief lists them, thresholds, off, settings', () => {
  const table = new TriggerTable();
  assert.equal(table.rows().length, TRIGGER_IDS.length);
  const th = Object.fromEntries(TRIGGERS.filter((d) => d.threshold !== undefined).map((d) => [d.id, d.threshold]));
  assert.deepEqual(th, { 'worker-late': 250, 'storage-slow': 200, 'log-slow': 200, 'clock-jump': 1000, 'page-late': 1000 });
  assert.ok(TRIGGERS.every((d) => d.on));
  // 250 ms or more late; over 200 ms; over 1 s either way.
  assert.notEqual(table.check({ trigger: 'worker-late', source: 'worker', t: 0, value: 250 }), null);
  assert.equal(table.check({ trigger: 'worker-late', source: 'worker', t: 0, value: 249 }), null);
  assert.equal(table.check({ trigger: 'storage-slow', source: 'storage', t: 0, value: 200 }), null);
  assert.notEqual(table.check({ trigger: 'storage-slow', source: 'storage', t: 0, value: 200.5 }), null);
  assert.notEqual(table.check({ trigger: 'clock-jump', source: 'page', t: 0, value: -1500 }), null);
  assert.equal(table.check({ trigger: 'clock-jump', source: 'page', t: 0, value: 900 }), null);
  assert.equal(table.check({ trigger: 'clock-jump', source: 'page', t: 0 }), null, 'a threshold row needs a value');
  assert.equal(table.check({ trigger: 'link-timeout', source: 'M1', t: 5 })?.severity, 2);
  // Settings: off, a threshold, a severity; only changes are stored, and junk is left out on reading.
  table.set({ 'link-timeout': { on: false }, 'worker-late': { threshold: 500, severity: 3 } });
  assert.equal(table.check({ trigger: 'link-timeout', source: 'M1', t: 5 }), null);
  assert.equal(table.check({ trigger: 'worker-late', source: 'worker', t: 0, value: 400 }), null);
  assert.equal(table.check({ trigger: 'worker-late', source: 'worker', t: 0, value: 500 })?.severity, 3);
  assert.deepEqual(table.settings(), { 'link-timeout': { on: false }, 'worker-late': { threshold: 500, severity: 3 } });
  const back = readTriggerSettings(JSON.parse(JSON.stringify({ ...table.settings(), nope: { on: true }, error: { threshold: 5, severity: 9, on: 'yes' } })));
  assert.deepEqual(back, { 'link-timeout': { on: false }, 'worker-late': { threshold: 500, severity: 3 }, error: {} });
  table.reset();
  assert.deepEqual(table.settings(), {});
});

test("a hidden page's lateness is no trigger; a visible page's is", async () => {
  const { clock, sink, engine } = rig();
  await drive(engine, clock, 40_000);
  assert.equal(engine.observe({ trigger: 'page-late', source: 'page', t: clock.now(), value: 5000, hidden: true }), null);
  assert.equal(engine.observe({ trigger: 'page-late', source: 'page', t: clock.now(), value: 900 }), null);
  await drive(engine, clock, 40_000);
  assert.equal(sink.files.size, 0);
  assert.equal(engine.observe({ trigger: 'page-late', source: 'page', t: clock.now(), value: 1500, hidden: false }), 'opened');
  // The worker has no visibility: its lateness triggers whatever the page's.
  assert.equal(engine.observe({ trigger: 'worker-late', source: 'worker', t: clock.now(), value: 300, hidden: true }), 'joined');
  await engine.stop();
});

test('every trigger kind opens a capture of exactly the 30 s before and the 30 s after', async () => {
  for (const id of TRIGGER_IDS) {
    const { clock, sink, engine, events } = rig();
    const pushed = await drive(engine, clock, 60_000);
    const t = clock.now();
    assert.equal(engine.observe(obsFor(id, t, `src-${id}`)), 'opened', id);
    await drive(engine, clock, 40_000, {}, pushed);
    await engine.settle();
    assert.deepEqual(sink.names(), [`capture-0001-${id}`]);
    const text = sink.text(`capture-0001-${id}`);
    assert.ok(sink.files.get(`capture-0001-${id}`)!.ended);
    assertWindow(text, pushed, t - 30_000, t + 30_000);
    const r = rows(text);
    assert.deepEqual(r[0].slice(0, 3), [String(t - 30_000), 'capture', 'capture-begin']);
    assert.equal(kv(r[0][3]).reason, id);
    assert.equal(kv(r[0][3]).source, `src-${id}`);
    assert.deepEqual(r[r.length - 1].slice(0, 3), [String(t + 30_000), 'capture', 'capture-end']);
    const end = kv(r[r.length - 1][3]);
    assert.equal(end.reasons, `${id} src-${id} x1`);
    assert.equal(end.span_s, '60');
    assert.deepEqual(events.map((e) => e[1]).filter((k) => k !== 'capture-slow'), ['capture-begin', 'capture-end']);
    assert.equal(engine.list()[0].first, true);
    await engine.stop();
  }
});

test('a trigger inside an open window extends it and its reasons grow', async () => {
  const { clock, sink, engine } = rig();
  const pushed = await drive(engine, clock, 40_000);
  const t1 = clock.now();
  assert.equal(engine.observe(obsFor('worker-late', t1, 'worker')), 'opened');
  await drive(engine, clock, 20_000, {}, pushed);
  // Another kind joins, a timeout of the trace itself; then the first kind again, 20 s later, extends.
  const to = pushTimeout(engine, clock, 'M1', 500, pushed);
  assert.equal(engine.observe({ trigger: 'link-timeout', source: 'M1', t: to.t }), 'joined');
  await drive(engine, clock, 20_000, {}, pushed);
  const t3 = clock.now();
  assert.equal(engine.observe(obsFor('worker-late', t3, 'worker')), 'extended');
  await drive(engine, clock, 25_000, {}, pushed);
  assert.equal(sink.files.get('capture-0001-worker-late')!.ended, false, 'still open at t3 + 25 s');
  await drive(engine, clock, 10_000, {}, pushed);
  await engine.settle();
  assert.equal(sink.files.size, 1);
  const text = sink.text('capture-0001-worker-late');
  assertWindow(text, pushed, t1 - 30_000, t3 + 30_000);
  assert.ok(expand(text, Number).tuples.some((u) => u.kind === 'timeout' && u.t === to.t));
  const end = kv(rows(text).at(-1)![3]);
  assert.equal(end.reasons, 'worker-late worker x2, link-timeout M1 x1');
  assert.equal(end.triggers, '3');
  assert.equal(end.span_s, String((t3 + 30_000 - (t1 - 30_000)) / 1000));
  await engine.stop();
});

test('a window is extended at most 10 minutes past its first trigger; the next trigger opens a new one', async () => {
  // Episodes off (G8): with them the hits after 10 minutes are an episode's folded middle (episode.test.ts).
  const { clock, sink, engine } = rig({ perHour: 100, episodes: false });
  await drive(engine, clock, 31_000, { periodMs: 500 });
  const t0 = clock.now();
  engine.observe(obsFor('link-timeout', t0, 'M1'));
  const results: string[] = [];
  for (let i = 0; i < 26; i++) {
    await drive(engine, clock, 25_000, { periodMs: 500 });
    results.push(String(engine.observe(obsFor('link-timeout', clock.now(), 'M1'))));
  }
  await engine.settle();
  // Extended up to t0 + 600 s; the trigger at t0 + 625 s opens capture 2.
  assert.deepEqual(results.slice(0, 24), Array(24).fill('extended'));
  assert.equal(results[24], 'opened');
  const first = engine.list()[0];
  assert.equal(first.until, t0 + 600_000);
  assert.equal(engine.list().length, 1);
  assert.equal(sink.files.size, 2);
  await engine.stop();
  assert.equal(engine.list()[1].stopped, true);
});

test('Mark now writes the last 5 minutes, beside an open trigger window', async () => {
  const { clock, sink, engine, events } = rig();
  const pushed = await drive(engine, clock, 7 * 60_000, { keys: ['A', 'B'] });
  engine.observe(obsFor('port', clock.now() - 10_000, 'usb'));
  const t = clock.now();
  assert.equal(engine.mark(), 2);
  await drive(engine, clock, 25_000, { keys: ['A', 'B'] }, pushed);
  await engine.settle();
  const mark = sink.text('capture-0002-mark');
  assertWindow(mark, pushed, t - 300_000, t);
  const begin = kv(rows(mark)[0][3]);
  assert.equal(begin.reason, 'mark');
  assert.equal(begin.severity, 'mark');
  assert.equal(begin.before_s, '300');
  assert.equal(sink.files.get('capture-0001-port')!.ended, true);
  assertWindow(sink.text('capture-0001-port'), pushed, t - 40_000, t + 20_000);
  assert.ok(events.some((e) => e[1] === 'capture-end' && JSON.parse(e[2]).name === 'capture-0002-mark'));
  await engine.stop();
});

test('stop ends an open window there, marked stopped; off records nothing', async () => {
  const { clock, sink, engine } = rig();
  const pushed = await drive(engine, clock, 35_000);
  const t = clock.now();
  engine.observe(obsFor('error', t, 'page'));
  await drive(engine, clock, 10_000, {}, pushed);
  await engine.stop();
  const text = sink.text('capture-0001-error');
  assertWindow(text, pushed, t - 30_000, t + 10_000);
  assert.equal(kv(rows(text).at(-1)![3]).stopped, 'yes');
  assert.equal(engine.observe(obsFor('error', clock.now(), 'page')), null);
  assert.equal(engine.mark(), null);
  const off = new CaptureEngine({ clock, sink: new MemCaptureSink() });
  off.push({ t: 1, key: 'k', kind: 'send', cmd: 'x', text: '', ms: NaN });
  assert.equal(off.ring.size, 0);
  assert.equal(off.observe(obsFor('error', 1)), null);
});

test('the ring grows while its oldest tuple is needed, then overwrites; seqAt bisects', () => {
  const ring = new TupleRing({ keepMs: 1000, initial: 4, maxTuples: 16 });
  const u = (t: number, text = 'x'): TraceTuple => ({ t, key: 'k', kind: 'reply', cmd: 'FETC?', text, ms: 1 });
  for (let t = 0; t < 12; t++) ring.push(u(t * 10));
  assert.equal(ring.capacity, 16, 'grew: all within keepMs');
  for (let t = 12; t < 40; t++) ring.push(u(t * 10));
  assert.equal(ring.capacity, 16);
  assert.equal(ring.size, 16);
  assert.equal(ring.first, 24);
  assert.equal(ring.overwritten, 24, 'at maxTuples, tuples within keepMs are overwritten and counted');
  for (let t = 0; t < 16; t++) ring.push(u(10_000 + t * 100));
  assert.equal(ring.overwritten, 24, 'tuples older than keepMs go uncounted');
  assert.equal(ring.seqAt(10_300), 43);
  assert.equal(ring.seqAt(10_350), 44);
  assert.equal(ring.seqAt(1e9), ring.end);
  const into: TraceTuple = { t: 0, key: '', kind: 'send', cmd: '', text: '', ms: 0 };
  assert.deepEqual(ring.read(43, into), u(10_300));
  // A repeated reply text is kept as the key's last string.
  const a = `+1.${'2'}E+00`;
  const b = `+1.${'2'}E+00`;
  ring.push(u(5000, a));
  ring.push(u(5100, b));
  assert.equal(ring.read(ring.end - 1, into).text, a);
});
