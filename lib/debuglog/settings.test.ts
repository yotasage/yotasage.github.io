// G9a: the debug log's settings shape (settings.ts): the parser on what earlier pages saved and on odd values, the
// defaults, the engine's options from it; and the rate meter (rates.ts) on a fake clock.

import test from 'node:test';
import assert from 'node:assert/strict';

import { CaptureEngine } from './capture';
import { drive, MemCaptureSink } from './captureTestKit';
import { EPISODE_DEFAULTS } from './episode';
import { FakeDebugClock } from './fakes';
import type { TraceTuple } from './tuple';
import { holdsMs, RateMeter } from './rates';
import { captureConfig, debugSettings, readDebugSettings, settingsDetails, WINDOW_DEFAULTS, writeDebugSettings } from './settings';
import { CAPTURES_CAP_BYTES, EVENTS_CAP_BYTES, MB, TRACE_CAP_BYTES } from './sink';

const HOUR = 3_600_000;

test('G9a settings: the defaults, and nothing or junk reads as them', () => {
  const d = debugSettings();
  assert.deepEqual(d, {
    trace: 'folded', caps: { events: EVENTS_CAP_BYTES, trace: TRACE_CAP_BYTES, captures: CAPTURES_CAP_BYTES }, triggers: {},
    windows: { beforeMs: 30_000, afterMs: 30_000, markMs: 300_000, maxMs: 600_000 }, episodes: { ...EPISODE_DEFAULTS },
  });
  assert.equal(d.caps.events, 1024 * MB);
  for (const x of [undefined, null, 42, 'folded', [], [1, 2], true]) assert.deepEqual(readDebugSettings(x), d, JSON.stringify(x));
  // A new object each time.
  debugSettings().caps.events = 1;
  assert.equal(debugSettings().caps.events, EVENTS_CAP_BYTES);
});

test('G9a settings: what an earlier page saved reads with the defaults for what it lacks', () => {
  // A page of G7/G8's time would have kept only the trigger table's changes and some episode timings.
  const old = { triggers: { 'worker-late': { threshold: 500 }, port: { on: false } }, episodes: { openingMs: 120_000, quietMs: 30_000 } };
  const s = readDebugSettings(old);
  assert.equal(s.trace, 'folded');
  assert.deepEqual(s.caps, debugSettings().caps);
  assert.deepEqual(s.windows, WINDOW_DEFAULTS);
  assert.deepEqual(s.triggers, { 'worker-late': { threshold: 500 }, port: { on: false } });
  assert.deepEqual(s.episodes, { ...EPISODE_DEFAULTS, openingMs: 120_000, quietMs: 30_000 });
  // Only a trace mode, and a whole shape of this version (with fields a later page may add) read back as written.
  assert.equal(readDebugSettings({ trace: 'every' }).trace, 'every');
  const full = { ...debugSettings(), trace: 'faults' as const, caps: { events: 2048 * MB, trace: 50 * MB, captures: 100 * MB }, windows: { beforeMs: 10_000, afterMs: 20_000, markMs: 60_000, maxMs: 120_000 } };
  const saved = JSON.parse(JSON.stringify({ ...writeDebugSettings(full), later: { x: 1 } }));
  assert.equal(saved.v, 1);
  assert.deepEqual(readDebugSettings(saved), full);
});

test('G9a settings: odd values are dropped one by one, the rest kept', () => {
  const s = readDebugSettings({
    trace: 'sometimes',
    caps: { events: -5, trace: 1.5 * MB + 0.5, captures: '500', extra: 7 },
    triggers: { 'worker-late': { threshold: -1, on: 'yes', severity: 9 }, 'link-fault': { threshold: 100, on: false }, nonsense: { on: false }, error: null },
    windows: { beforeMs: 500, afterMs: 45_000, markMs: 2 * HOUR, maxMs: NaN },
    episodes: { on: 'no', openingMs: 999, quietMs: 90_000, closingMs: 2 * HOUR, changeMs: 20_000, riseFactor: 0.5, sampleEveryMs: 1e12 },
  });
  assert.equal(s.trace, 'folded', 'an unknown mode');
  assert.deepEqual(s.caps, { events: EVENTS_CAP_BYTES, trace: TRACE_CAP_BYTES, captures: CAPTURES_CAP_BYTES }, 'negative, not whole, a string');
  // link-fault has no threshold (an event of its own): only its tick is kept; worker-late's fields are all wrong.
  assert.deepEqual(s.triggers, { 'link-fault': { on: false } });
  assert.deepEqual(s.windows, { ...WINDOW_DEFAULTS, afterMs: 45_000 }, 'under 1 s, a Mark now over the ring, NaN');
  assert.deepEqual(s.episodes, { ...EPISODE_DEFAULTS, quietMs: 90_000, changeMs: 20_000 }, 'a closing ring longer than the ring keeps, too short an opening');
  assert.deepEqual(readDebugSettings({ caps: { events: 512 * 1024 } }).caps.events, EVENTS_CAP_BYTES, 'under 1 MB');
});

test('G9a settings: the capture engine\'s options and the settings line', () => {
  const d = debugSettings();
  assert.deepEqual(captureConfig(d), { beforeMs: 30_000, afterMs: 30_000, markMs: 300_000, maxWindowMs: 600_000, capBytes: CAPTURES_CAP_BYTES, episodes: { ...EPISODE_DEFAULTS }, triggers: {} });
  const s = readDebugSettings({ windows: { maxMs: 90_000 }, episodes: { openingMs: 120_000 } });
  assert.equal(captureConfig(s).maxWindowMs, 120_000, 'with episodes the opening is the limit');
  const off = readDebugSettings({ windows: { maxMs: 90_000 }, episodes: { on: false } });
  assert.deepEqual([captureConfig(off).maxWindowMs, captureConfig(off).episodes], [90_000, false]);
  const line = settingsDetails(readDebugSettings({ triggers: { 'worker-late': { threshold: 400 }, port: { on: false } } }));
  assert.equal(line.triggers, 'worker-late:on@400 port:off');
  assert.deepEqual([line.events_cap_mb, line.trace_cap_mb, line.captures_cap_mb, line.episodes, line.opening_s], [1024, 200, 500, 'on', 600]);
  assert.equal(settingsDetails(off).opening_s, undefined);
});

test('G9a rates: stored bytes an hour over the last hour, and how long a cap holds', () => {
  const m = new RateMeter();
  let t = 0;
  let total = 0;
  assert.equal(m.perHour(), null);
  // 87 MB an hour of plain trace for 30 s: not a minute yet.
  const step = (ms: number, perHour: number): void => {
    for (let k = 0; k < ms; k += 1000) {
      t += 1000;
      total += perHour / 3600;
      m.sample(t, total);
    }
  };
  step(30_000, 87 * MB);
  assert.equal(m.perHour(), null);
  step(60_000, 87 * MB);
  assert.ok(Math.abs(m.perHour()! - 87 * MB) < 0.001 * MB, `${m.perHour()! / MB}`);
  // Compression catches up: a part of 10 MB becomes 0.7 MB; then 6 MB/h stored for two hours: the last hour reads 6 MB/h.
  total -= 9.3 * MB;
  m.sample(t, total);
  step(2 * HOUR, 6 * MB);
  assert.ok(Math.abs(m.perHour()! - 6 * MB) < 0.01 * MB, `${m.perHour()! / MB}`);
  assert.ok(Math.abs(m.spanNow() - HOUR) <= 10_000, `${m.spanNow()}`);
  // 200 MB at 6 MB/h: 33.3 h.
  assert.ok(Math.abs(holdsMs(200 * MB, m.perHour())! / HOUR - 200 / 6) < 0.1);
  // Nothing written for an hour: about 0 (the span reaches back to its sample at or before an hour ago: 10 s of the
  // 6 MB/h), and no "holds" at 0.
  step(HOUR, 0);
  assert.ok(m.perHour()! < 0.02 * MB, `${m.perHour()}`);
  assert.equal(holdsMs(200 * MB, 0), null);
  assert.equal(holdsMs(200 * MB, null), null);
  // A total that fell (the whole span compressed) reads as 0; frequent calls keep few samples.
  const f = new RateMeter({ everyMs: 10_000 });
  f.sample(0, 100);
  for (let k = 1; k <= 1000; k++) f.sample(k * 100, 100 - k / 100);
  assert.equal(f.perHour(), 0);
  assert.ok((f as unknown as { ts: number[] }).ts.length <= 11);
});

test('G9a CaptureEngine.configure while on: a long episode\'s fold period changes at once, episodes off end it still going, a lower cap evicts', async () => {
  const clock = new FakeDebugClock();
  const sink = new MemCaptureSink();
  const events: { kind: string; d: Record<string, unknown> }[] = [];
  const engine = new CaptureEngine({ clock, sink, timeText: (t) => new Date(t).toISOString(), events: (_t, kind, d) => events.push({ kind, d: { ...d } }), episodes: { openingMs: 5000, quietMs: 20_000 } });
  engine.start();
  const log: TraceTuple[] = [];
  const timeouts = async (seconds: number): Promise<void> => {
    for (let k = 0; k < seconds; k++) {
      engine.observe({ trigger: 'link-timeout', source: 'M1', t: clock.now(), details: { ms: 1000 } });
      await drive(engine, clock, 1000, {}, log);
    }
  };
  await timeouts(70);
  assert.deepEqual([engine.stats().episodeOpen, events.filter((e) => e.kind === 'episode-minute').length], [true, 1]);
  // The fold period to 10 s: the open fold is written now, then a line every 10 s.
  engine.configure({ episodes: { ...EPISODE_DEFAULTS, openingMs: 5000, quietMs: 20_000, foldMs: 10_000 } });
  const minutes = events.filter((e) => e.kind === 'episode-minute').length;
  assert.equal(minutes, 2, 'the open fold written at the change');
  await timeouts(30);
  assert.equal(events.filter((e) => e.kind === 'episode-minute').length, minutes + 3);
  // A threshold for a trigger that has one, while on: a late worker of 300 ms no longer triggers at 500.
  engine.configure({ triggers: { 'worker-late': { threshold: 500 } } });
  assert.equal(engine.triggers.row('worker-late').threshold, 500);
  assert.equal(engine.triggers.check({ trigger: 'worker-late', source: 'worker', t: clock.now(), value: 300 }), null);
  engine.configure({ triggers: {} });
  assert.equal(engine.triggers.row('worker-late').threshold, 250, 'back to the default');
  // Episodes off while one is long: it ends now, still going, with its closing capture; later hits are windows.
  engine.configure({ episodes: false });
  const end = events.find((e) => e.kind === 'episode-end')!;
  assert.equal(end.d.still_going, true);
  assert.equal(engine.episodes, null);
  await timeouts(2);
  await engine.settle();
  assert.ok(sink.names().some((n) => n.endsWith('-episode-close')) && sink.names().some((n) => /-link-timeout$/.test(n)), sink.names().join(', '));
  // The cap down to 1 byte: every capture but the first of each kind and source goes now.
  await drive(engine, clock, 40_000, {}, log);
  await engine.settle();
  const kept = engine.list().length;
  engine.setCap(1);
  await engine.settle();
  assert.ok(engine.list().length < kept && engine.list().every((c) => c.first), `${kept} → ${engine.list().map((c) => c.name).join(', ')}`);
  assert.equal(engine.capBytes, 1);
  await engine.stop();
});
