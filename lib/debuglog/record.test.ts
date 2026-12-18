import test from 'node:test';
import assert from 'node:assert/strict';

import { CATEGORY_IDS, DEFAULT_CATEGORIES, SELF } from './categories';
import { FakeDebugClock, FakeTarget, MemoryDir, T0 } from './fakes';
import { detailsText, valueText } from './format';
import { ClocksProbe } from './probes/clocks';
import { ComputerProbe, type PressureObserverLike, type PressureRecordLike } from './probes/computer';
import { EnvironmentProbe } from './probes/environment';
import { ErrorsProbe } from './probes/errors';
import { IdleProbe, type IdleDetectorLike } from './probes/idle';
import { LagProbe } from './probes/lag';
import { OtherTabsProbe } from './probes/otherTabs';
import { PageProbe } from './probes/page';
import { DebugLog } from './record';
import { DebugRelay, type RelayBatch } from './relay';
import { PartsSink, RingSink } from './sink';
import { fixedZone } from '../serial/logger/format';

function setup(capBytes?: number, partBytes?: number) {
  const clock = new FakeDebugClock();
  const dir = new MemoryDir(clock);
  const sink = new PartsSink(dir, { capBytes, partBytes });
  const log = new DebugLog({ tool: 'Test tool', clock, sink, zone: fixedZone(60) });
  return { clock, dir, sink, log };
}

/** The non-comment lines as [time, source, kind, details]. */
function rows(text: string): string[][] {
  return text.split('\n').filter((l) => l !== '' && !l.startsWith('#')).map((l) => l.split('\t'));
}
const kinds = (text: string, kind: string): string[][] => rows(text).filter((r) => r[2] === kind);

/** Every probe with fakes, and what they touched. */
function allProbes(clock: FakeDebugClock) {
  const doc = Object.assign(new FakeTarget(), { visibilityState: 'visible', hasFocus: () => true, wasDiscarded: false });
  const win = new FakeTarget();
  const battery = Object.assign(new FakeTarget(), { charging: true, level: 0.5 });
  const touched = { pressure: 0, observe: 0, disconnect: 0, battery: 0, memory: 0, locks: 0, entropy: 0, idleStart: 0, aborted: 0 };
  class Pressure implements PressureObserverLike {
    constructor(readonly cb: (r: readonly PressureRecordLike[]) => void) {
      touched.pressure++;
    }
    observe(): Promise<void> {
      touched.observe++;
      return Promise.resolve();
    }
    disconnect(): void {
      touched.disconnect++;
    }
  }
  const idle = Object.assign(new FakeTarget(), {
    userState: 'active', screenState: 'unlocked',
    start(o: { signal?: AbortSignal }) {
      touched.idleStart++;
      o.signal?.addEventListener('abort', () => touched.aborted++);
      return Promise.resolve();
    },
  }) as IdleDetectorLike & FakeTarget;
  const probes = [
    new LagProbe({ source: 'page', hidden: () => doc.visibilityState === 'hidden' }),
    new LagProbe({ source: 'worker' }),
    new ClocksProbe({ source: 'worker' }),
    new PageProbe({ doc, win }),
    new ComputerProbe({
      source: 'page', pressure: Pressure,
      getBattery: () => (touched.battery++, Promise.resolve(battery)),
      memory: () => (touched.memory++, { usedJSHeapSize: 50 * 1048576, totalJSHeapSize: 80 * 1048576, jsHeapSizeLimit: 4096 * 1048576 }),
    }),
    new OtherTabsProbe({ source: 'worker', locks: { query: () => (touched.locks++, Promise.resolve({ held: [{ name: 'serial-log' }], pending: [] })) } }),
    new EnvironmentProbe({
      source: 'page', timeZone: 'Europe/Oslo',
      navigator: { userAgent: 'UA', userAgentData: { platform: 'Windows', getHighEntropyValues: () => (touched.entropy++, Promise.resolve({ platformVersion: '19.0.0' })) } },
    }),
    new ErrorsProbe({ source: 'page', target: win }),
    new IdleProbe({ detector: idle }),
  ];
  const listeners = (): number => doc.listeners() + win.listeners() + battery.listeners() + idle.listeners();
  return { probes, doc, win, battery, idle, touched, listeners, clock };
}

test('while off nothing is recorded, written, listened to or timed', async () => {
  const { clock, dir, log } = setup();
  const p = allProbes(clock);
  log.add(...p.probes);
  for (const c of CATEGORY_IDS) assert.equal(log.isOn(c), false);
  assert.equal(log.isOn(SELF), false);
  log.line(clock.now(), 'x', 'lag', 'late', { late_ms: 5 });
  log.lag('x', 500, clock.now());
  log.track('storage', 'flush_ms', 30, clock.now());
  log.clockPair();
  p.doc.dispatch('visibilitychange');
  p.win.dispatch('error', { message: 'boom' });
  await clock.advance(600_000);
  await clock.stall(5000);
  await log.flush();
  await log.stop();
  assert.deepEqual(dir.calls, []);
  assert.equal(clock.live, 0);
  assert.equal(p.listeners(), 0);
  assert.deepEqual(Object.values(p.touched), [0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(log.stats(), { on: false, bytes: 0, pendingChars: 0, storedBytes: 0, plainBytes: 0, droppedBytes: 0, trace: null });
  // A relay that is off does nothing either.
  let posts = 0;
  const relay = new DebugRelay({ clock, post: () => posts++ });
  relay.add(new LagProbe({ source: 'page' }));
  relay.line(clock.now(), 'page', 'page', 'x');
  relay.flush();
  await clock.advance(10_000);
  assert.equal(posts, 0);
  assert.equal(clock.live, 0);
});

test('the header and the line format, with its escaping', async () => {
  const { clock, dir, log } = setup();
  assert.equal(log.start(['lag', 'scpi'], { commit: '5af6946e', settings: 'a; b' }), true);
  assert.equal(log.start(['lag']), false);
  assert.ok(log.isOn('lag') && log.isOn('scpi') && log.isOn(SELF) && !log.isOn('page'));
  await clock.advance(1234);
  log.line(clock.now(), 'HMC8012:029645241', 'scpi', 'tx\tx', {
    text: 'a\tb\nc', ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', q: 'say "hi"', empty: '', none: null, nan: NaN, yes: true, f: 0.1 + 0.2, n: -42,
  });
  log.line(clock.now(), 'worker', 'scpi', 'note', 'free\ttext\r\nhere');
  log.line(clock.now(), 'worker', 'page', 'visibilitychange', {}); // off: not written
  await log.stop();
  assert.equal(clock.live, 0);
  const text = dir.all();
  const lines = text.split('\n');
  assert.deepEqual(lines.slice(0, 6), [
    '# Test tool debug log, format 2',
    '# columns: time\tsource\tkind\tdetails',
    `# clock pair: unix_ms=${T0} stamp_ms=${T0}.000 local=2026-12-15T09:30:00.000+01:00`,
    '# categories: lag, scpi',
    '# meta: commit=5af6946e',
    '# meta: settings="a; b"',
  ]);
  assert.deepEqual(rows(text)[0], ['2026-12-15T09:30:00.000+01:00', 'debuglog', 'start', 'categories=lag,scpi; flush_s=3; cap_mb=200']);
  assert.deepEqual(kinds(text, 'tx x')[0], [
    '2026-12-15T09:30:01.234+01:00', 'HMC8012:029645241', 'tx x',
    'text=a b c; ua="Mozilla/5.0 (Windows NT 10.0; Win64; x64)"; q="say \\"hi\\""; empty=""; none=?; nan=?; yes=yes; f=0.3; n=-42',
  ]);
  assert.deepEqual(kinds(text, 'note')[0].slice(3), ['free text here']);
  assert.equal(kinds(text, 'visibilitychange').length, 0);
  assert.equal(kinds(text, 'stop').length, 1);
  assert.ok(text.includes('# summary: Test tool debug log from 2026-12-15T09:30:00.000+01:00 to 2026-12-15T09:30:01.234+01:00 (1 s)\n'));
  assert.ok(text.includes('# on: lag, scpi\n'));
  assert.ok(text.includes('# lines: log=2; scpi=2\n'), text);
  assert.ok(text.endsWith('\n'));
  // Every row has four fields.
  for (const r of rows(text)) assert.equal(r.length, 4, r.join('|'));
  assert.equal(valueText(' x'), '" x"');
  assert.equal(valueText('a\\b"'), '"a\\\\b\\""');
  assert.equal(detailsText({ a: 1, b: undefined }), 'a=1; b=?');
  // Stopped: no second session on the same log.
  assert.equal(log.start(['lag']), false);
});

test('a 4.3 s hold-up of the event loop is one lag line of about 4300 ms, at the time the tick was due', async () => {
  const { clock, dir, log } = setup();
  log.add(new LagProbe({ source: 'worker' }));
  log.start(['lag']);
  await clock.advance(1000);
  await clock.stall(4300);
  await clock.advance(1000);
  await log.stop();
  const late = kinds(dir.all(), 'late');
  assert.equal(late.length, 1);
  assert.equal(late[0][1], 'worker');
  const ms = Number(/late_ms=(\d+)/.exec(late[0][3])![1]);
  assert.ok(Math.abs(ms - 4300) <= 100, `late_ms=${ms}`);
  assert.equal(late[0][0], '2026-12-15T09:30:01.100+01:00');
  const lag = log.summary().lags;
  assert.deepEqual(lag.map((l) => [l.source, l.over50, l.over250, l.over1000]), [['worker', 1, 1, 1]]);
  assert.equal(lag[0].worstMs, ms);
  assert.equal(clock.live, 0);
});

test('the minute line counts ticks over 50, 250 and 1000 ms and the worst', async () => {
  const { clock, dir, log } = setup();
  log.add(new LagProbe({ source: 'page' }));
  log.start(['lag']);
  await clock.advance(1000);
  await clock.stall(160); // the tick due 100 ms on comes 60 ms late
  await clock.advance(1000);
  await clock.stall(400); // 300 ms
  await clock.advance(1000);
  await clock.stall(1300); // 1200 ms
  await clock.advanceTo(T0 + 60_050);
  await clock.advance(30_000);
  await log.stop();
  const text = dir.all();
  assert.equal(kinds(text, 'late').length, 3);
  const minutes = kinds(text, 'lag-minute');
  assert.equal(minutes.length, 2);
  assert.match(minutes[0][3], /^ticks=\d+; over50=3; over250=2; over1000=1; worst_ms=1200; span_s=60$/);
  assert.match(minutes[1][3], /over50=0; over250=0; over1000=0; worst_ms=0; span_s=30; partial=yes$/);
  assert.ok(text.includes('# lag page: over50=3; over250=2; over1000=1; worst_ms=1200; worst_at=2026-12-15T09:30:03.660+01:00'));
});

test('a hidden page logs late ticks past the browser throttle only, and counts them all', async () => {
  const { clock, dir, log } = setup();
  let hidden = true;
  log.add(new LagProbe({ source: 'page', hidden: () => hidden }));
  log.start(['lag']);
  await clock.stall(900); // 800 ms late, hidden: counted, no line
  await clock.stall(2100); // 2000 ms: a line
  hidden = false;
  await clock.stall(300); // 200 ms, visible: a line
  await clock.advanceTo(T0 + 61_000);
  await log.stop();
  const late = kinds(dir.all(), 'late');
  assert.deepEqual(late.map((r) => /late_ms=(\d+); period_ms=100; hidden=(\w+)/.exec(r[3])!.slice(1)), [['2000', 'yes'], ['200', 'no']]);
  assert.match(kinds(dir.all(), 'lag-minute')[0][3], /over50=3; over250=2; over1000=1; worst_ms=2000/);
});

test('clock jumps between heartbeats are found, a hold-up is not one, and a new clock pair follows', async () => {
  const { clock, dir, log } = setup();
  log.add(new ClocksProbe({ source: 'worker' }));
  log.start(['clocks']);
  await clock.advance(3000);
  clock.shiftWall(5000); // a sleep the monotonic clock did not see
  await clock.advance(1000);
  await clock.stall(4000); // both clocks move: no jump
  clock.shiftWall(-120);
  await clock.advance(1000);
  clock.shiftWall(30); // under 50 ms: no line
  await clock.advanceTo(T0 + 60_000);
  await log.stop();
  const text = dir.all();
  const jumps = kinds(text, 'clock-jump');
  assert.deepEqual(jumps.map((r) => r[3]), ['jump_ms=5000; mono_gap_ms=1000; wall_gap_ms=6000', 'jump_ms=-120; mono_gap_ms=1000; wall_gap_ms=880']);
  // Times after the first jump are read against the new pair: 4 s after the start plus 5 s.
  assert.equal(jumps[0][0], '2026-12-15T09:30:09.000+01:00');
  assert.equal(text.split('\n').filter((l) => l.startsWith('# clock pair')).length, 3);
  const minute = kinds(text, 'clocks');
  assert.deepEqual(minute.map((r) => r[3]), ['diff_ms=0; drift_ms=0', 'diff_ms=4910; drift_ms=4910; jumps=2']);
  assert.ok(text.includes('# worst clocks jump_ms: count=2; worst=5000;'));
});

test('the cap drops the oldest part but the first, and the file says how much', async () => {
  const { clock, dir, sink, log } = setup(256 * 1024, 64 * 1024);
  log.start(['scpi']);
  const payload = 'x'.repeat(90);
  for (let b = 0; b < 30; b++) {
    for (let i = 0; i < 300; i++) log.line(clock.now(), 'HMC8012:1', 'scpi', 'rx', payload);
    await clock.advance(3000);
    assert.ok(sink.storedBytes <= 256 * 1024, `stored ${sink.storedBytes}`);
  }
  await log.stop();
  assert.ok(dir.calls.includes('remove part-2'));
  assert.ok(!dir.calls.includes('remove part-1'));
  assert.ok(dir.files.has('part-1'));
  assert.ok(sink.droppedBytes > 500_000);
  assert.equal(sink.droppedParts[0].name, 'part-2');
  assert.deepEqual(sink.parts().map((p) => p.name), [...dir.files.keys()]);
  const text = dir.all();
  assert.ok(text.startsWith('# Test tool debug log, format 2\n'));
  const dropped = kinds(text, 'dropped');
  assert.ok(dropped.length >= 1);
  const total = dropped.map((r) => Number(/total_bytes=(\d+)/.exec(r[3])![1]));
  assert.equal(total[total.length - 1], sink.droppedBytes);
  assert.match(dropped[0][3], /^bytes=\d+; stored_bytes=\d+; parts=1; from=2026-12-15T09:3\d:\d\d\.\d{3}\+01:00; to=2026-12-15T09:3\d:\d\d\.\d{3}\+01:00; span_s=\d+; total_bytes=\d+; total_from=2026-12-15T09:3\d:\d\d\.\d{3}\+01:00; cap_mb=0; why=the oldest part went to keep the cap, counted in stored bytes$/);
  assert.match(text, /# size: written_mb=[\d.]+; dropped_mb=0\.[5-9]/);
  // Every part is closed.
  for (const p of dir.files.values()) assert.ok(p.closed);
});

test('the ring sink keeps the first batch and the newest within its cap', () => {
  const ring = new RingSink(100);
  const chunk = (c: string): Uint8Array => new TextEncoder().encode(c.repeat(40));
  for (const c of 'habcd') ring.write(chunk(c));
  assert.equal(ring.text(), 'h'.repeat(40) + 'd'.repeat(40));
  assert.equal(ring.droppedBytes, 120);
  assert.equal(ring.storedBytes, 80);
});

test('a slow write and a slow flush of the log itself are recorded in its own category', async () => {
  const clock = new FakeDebugClock();
  const dir = new MemoryDir(clock);
  dir.slowMs = 35;
  let flushMs = 0;
  const parts = new PartsSink(dir);
  const sink = {
    write: (b: Uint8Array) => parts.write(b),
    flush: async () => {
      clock.move(flushMs);
      await parts.flush();
    },
    close: () => parts.close(),
  };
  const log = new DebugLog({ tool: 'Test tool', clock, sink, zone: fixedZone(60) });
  log.start(['lag']);
  await clock.advance(3000);
  dir.slowMs = 5;
  flushMs = 25;
  await clock.advance(3000);
  dir.slowMs = 0;
  flushMs = 0;
  await log.stop();
  const text = dir.all();
  assert.deepEqual(kinds(text, 'slow-write').map((r) => [r[0], r[3]]), [['2026-12-15T09:30:03.000+01:00', 'ms=35; bytes=266']]);
  assert.deepEqual(kinds(text, 'slow-flush').map((r) => r[3]), ['ms=25']);
  const peaks = log.summary().peaks.map((p) => [p.category, p.key, p.count, p.worst]);
  assert.deepEqual(peaks, [['log', 'write_ms', 1, 35], ['log', 'flush_ms', 1, 25]]);
});

test('a failing sink loses its batch, says so, and never throws', async () => {
  const clock = new FakeDebugClock();
  let fail = true;
  const ring = new RingSink();
  const sink = {
    write: (b: Uint8Array) => {
      if (fail) throw new Error('disk full');
      ring.write(b);
    },
    flush: () => {},
  };
  const log = new DebugLog({ tool: 'T', clock, sink, zone: fixedZone(60) });
  log.start(['lag']);
  await clock.advance(3000);
  fail = false;
  await log.stop();
  assert.match(ring.text(), /\tdebuglog\twrite-failed\tbytes=\d+; error=Error: disk full\n/);
  assert.ok(log.summary().failedBytes > 0);
});

test('stop removes every listener and timer of every probe, and nothing is written after it', async () => {
  const { clock, dir, log } = setup();
  const p = allProbes(clock);
  log.add(...p.probes);
  log.start([...CATEGORY_IDS]);
  assert.ok(p.listeners() > 0);
  await clock.advance(120_000);
  assert.ok(clock.live > 0);
  await log.stop();
  assert.equal(clock.live, 0);
  assert.equal(p.listeners(), 0);
  assert.equal(p.touched.disconnect, 1);
  assert.equal(p.touched.aborted, 1);
  const size = dir.all().length;
  p.doc.dispatch('visibilitychange');
  p.win.dispatch('error', { message: 'late' });
  await clock.advance(600_000);
  assert.equal(dir.all().length, size);
  for (const f of dir.files.values()) assert.ok(f.closed);
});

test('categories can change while on: probes start and stop to match', async () => {
  const { clock, dir, log } = setup();
  const p = allProbes(clock);
  log.add(...p.probes);
  log.start(DEFAULT_CATEGORIES);
  assert.ok(!log.isOn('idle') && !log.isOn('scpi'));
  assert.equal(p.touched.idleStart, 0);
  log.setCategories(['lag']);
  assert.equal(p.listeners(), 0);
  assert.equal(p.touched.disconnect, 1);
  log.setCategories(['lag', 'idle']);
  assert.equal(p.touched.idleStart, 1);
  await log.stop();
  assert.equal(clock.live, 0);
  assert.equal(p.listeners(), 0);
  assert.deepEqual(kinds(dir.all(), 'categories').map((r) => r[3]), ['on=lag', 'on=lag,idle']);
});

test("a relay hands the page's lines and lags to the worker's log, page lines at once", async () => {
  const { clock, dir, log } = setup();
  log.start(['lag', 'page']);
  const batches: RelayBatch[] = [];
  const relay = new DebugRelay({ clock, post: (b) => batches.push(b) });
  const doc = Object.assign(new FakeTarget(), { visibilityState: 'visible' });
  relay.add(new LagProbe({ source: 'page', hidden: () => doc.visibilityState === 'hidden' }), new PageProbe({ doc, win: new FakeTarget() }));
  relay.start(['lag', 'page']);
  assert.equal(batches.length, 1); // page-start went at once
  doc.visibilityState = 'hidden';
  doc.dispatch('visibilitychange');
  assert.equal(batches.length, 2);
  await clock.advance(500);
  await clock.stall(700); // 600 ms late, hidden: counted, no line
  await clock.advance(1000);
  relay.stop();
  assert.equal(doc.listeners(), 0);
  for (const b of batches) log.take(b);
  await log.stop();
  assert.equal(clock.live, 0);
  const text = dir.all();
  assert.deepEqual(kinds(text, 'visibilitychange').map((r) => [r[1], r[3]]), [['page', 'visibility=hidden; focus=?']]);
  assert.equal(kinds(text, 'lag-minute').length, 1);
  assert.deepEqual(log.summary().lags.map((l) => [l.source, l.over250, Math.round(l.worstMs)]), [['page', 1, 600]]);
});
