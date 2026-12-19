// G8 (docs/debug-log/plan.md, "Keeping faults on long runs"; retention.md "Long faults"): long faults as episodes, on
// the fake clock. A meter timing out every second for a week, the other three polled 38 times a second, stays within
// about 4 MB gzip in all (captures and the episode's events lines), with its opening in full, samples at the stated
// times, a line a minute, a capture when a second meter joins, when lag starts and when it rises, and the recovery's 2
// minutes with `episode-end`; a short fault is one capture as before; a fault going at Stop ends there, still going;
// two faults at once share one episode with their own lines, and faults apart are episodes apart; the timings are
// settings. G8b (BL585): a part of the episode that ends inside it (the second meter after its hour, the lag) gets its
// own recovery capture and an `episode-part-end` line; one that ends with the episode, or comes back, does not double.
//
// The week is simulated sparsely: the healthy meters' polls (114 a second) are pushed only where a capture can read
// them (while one is open, which a sample is from its start, 40 s before a planned change and 150 s before the
// recovery); elsewhere only the faults' tuples and observations go in, ten seconds at a time (a stretch ends at the
// next sample), the clock moved on and back so that each hit has its own time. Every second of the faults is fed.

import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';

import { CaptureEngine, type CaptureOptions } from './capture';
import { MemCaptureSink, kv, rows } from './captureTestKit';
import { EPISODE_DEFAULTS, readEpisodeSettings, type EpisodeSettings } from './episode';
import { FakeDebugClock } from './fakes';
import { detailsText, type DetailValue } from './format';
import { expand } from './trace2';

const S = 1000;
const MIN = 60 * S;
const H = 60 * MIN;
const D = 24 * H;
const MB = 1024 * 1024;

interface Ev {
  t: number;
  kind: string;
  d: Record<string, DetailValue>;
}

/** A meter's reading in the HMC8012's form, new every 200 ms, its last six digits noise (as a real one's). */
function reading(k: number, n: number): string {
  const x = Math.imul(n ^ (k * 0x9e3779b1), 0x85ebca6b) >>> 0;
  return `+${k + 1}.234${String(x % 1_000_000).padStart(6, '0')}E-03`;
}

class Sim {
  readonly clock = new FakeDebugClock();
  readonly sink = new MemCaptureSink();
  readonly events: Ev[] = [];
  readonly engine: CaptureEngine;
  /** Keys polled 38 times a second while dense. */
  healthy = ['M1', 'M2', 'M3', 'M4'];
  /** Keys timing out once a second. */
  readonly faulty = new Set<string>();
  /** The worker's lateness reported every 5 s (null: none). */
  lag: number | null = null;
  /** Page lateness reported every 2 s while visible (null: none). */
  pageLag: number | null = null;
  private readonly sent = new Map<string, number>();
  denseSeconds = 0;
  denseMs = 0;
  sparseMs = 0;

  constructor(opts: Partial<CaptureOptions> = {}) {
    this.sink.storedOf = (text) => gzipSync(text).length;
    this.engine = new CaptureEngine({ clock: this.clock, sink: this.sink, timeText: (t) => new Date(t).toISOString(), events: (t, kind, d) => this.events.push({ t, kind, d: { ...d } }), ...opts });
    this.engine.start();
  }

  /** One second from now: the faults' tuples and observations, and the healthy meters' polls when `dense`. */
  private second(dense: boolean): void {
    const s = this.clock.now();
    const n = Math.floor(s / S);
    const e = this.engine;
    if (dense) {
      for (let i = 0; i < 38; i++) {
        for (let k = 0; k < this.healthy.length; k++) {
          const key = this.healthy[k];
          if (this.faulty.has(key)) continue;
          const t = s + Math.floor((i * S) / 38) + k * 3;
          const lat = 4 + ((i + k) % 6);
          e.push({ t, key, kind: 'send', cmd: 'FETC?', text: '', ms: NaN });
          e.push({ t: t + lat, key, kind: 'reply', cmd: 'FETC?', text: reading(k, Math.floor(t / 200)), ms: lat });
        }
      }
    }
    for (const key of this.faulty) {
      const j = (n + key.charCodeAt(1)) % 4;
      const prev = this.sent.get(key);
      const t = s + j;
      if (prev !== undefined) {
        e.push({ t, key, kind: 'timeout', cmd: 'FETC?', text: '', ms: t - prev });
        e.observe({ trigger: 'link-timeout', source: key, t, details: { command: 'FETC?', ms: t - prev } });
      }
      this.sent.set(key, t + 1);
      e.push({ t: t + 1, key, kind: 'send', cmd: 'FETC?', text: '', ms: NaN });
    }
    if (this.lag !== null && n % 5 === 0) e.observe({ trigger: 'worker-late', source: 'worker', t: s + 7, value: this.lag });
    if (this.pageLag !== null && n % 2 === 0) e.observe({ trigger: 'page-late', source: 'page', t: s + 9, value: this.pageLag, hidden: false });
  }

  /** Runs to `until` (whole seconds), dense where `dense(now)` or a capture is open; a sparse stretch ends at the next
   * second before the next sample, so the sample's window is dense from its start. */
  async run(until: number, dense: (now: number) => boolean = () => true): Promise<void> {
    while (this.clock.now() < until) {
      const now = this.clock.now();
      const toSample = (this.engine.episodes?.nextSampleAt ?? Infinity) - now;
      const w0 = performance.now();
      if (dense(now) || toSample <= S || this.engine.stats().open > 0) {
        this.denseSeconds++;
        this.second(true);
        await this.clock.advance(S);
        this.denseMs += performance.now() - w0;
      } else {
        const step = Math.min(10 * S, until - now, Math.floor(toSample / S) * S);
        for (let k = 0; k < step; k += S) {
          this.second(false);
          this.clock.move(S);
        }
        this.clock.move(-step);
        await this.clock.advance(step);
        this.sparseMs += performance.now() - w0;
      }
    }
  }

  fault(key: string, on: boolean): void {
    if (on) this.faulty.add(key);
    else {
      this.faulty.delete(key);
      this.sent.delete(key);
    }
  }

  of(kind: string): Ev[] {
    return this.events.filter((e) => e.kind === kind);
  }

  eventsText(): string {
    return this.events.map((e) => `${new Date(e.t).toISOString()}\tcapture\t${e.kind}\t${detailsText(e.d)}\n`).join('');
  }

  async stop(): Promise<void> {
    await this.engine.stop();
    await this.engine.settle();
  }
}

const capsOf = (sim: Sim, re: RegExp): string[] => sim.sink.names().filter((n) => re.test(n));

test('G8 a week-long timeout of one meter: opening, samples, a line a minute, changes, recovery, within 4 MB gzip', async () => {
  const sim = new Sim();
  const { clock, engine } = sim;
  const f = clock.now() + 40 * S;
  const near = (at: number, before: number, after = 5 * S) => (now: number) => now >= at - before && now <= at + after;
  // G8b: dense also before the second meter's and the lag's recoveries (their part ends, a minute after the last hit).
  const plan = [
    near(f, 40 * S, 11 * MIN), near(f + 3 * H + 5 * MIN, 40 * S), near(f + 4 * H + 5 * MIN, 150 * S, 2 * MIN), near(f + D + 30 * MIN, 40 * S), near(f + D + 45 * MIN, 40 * S),
    near(f + D + 50 * MIN, 150 * S, 2 * MIN), near(f + 7 * D, 150 * S, 2 * MIN),
  ];
  const dense = (now: number): boolean => plan.some((p) => p(now));
  const wall0 = performance.now();

  await sim.run(f, dense);
  sim.fault('M2', true);
  await sim.run(f + 3 * H + 5 * MIN, dense);
  sim.fault('M3', true); // a second meter joins for an hour
  await sim.run(f + 4 * H + 5 * MIN, dense);
  sim.fault('M3', false);
  await sim.run(f + D + 30 * MIN, dense);
  sim.lag = 300; // the worker 300 ms late every 5 s for 20 min, 4 s for 2 of them
  await sim.run(f + D + 45 * MIN, dense);
  sim.lag = 4000;
  await sim.run(f + D + 47 * MIN, dense);
  sim.lag = 300;
  await sim.run(f + D + 50 * MIN, dense);
  sim.lag = null;
  await sim.run(f + 7 * D, dense);
  sim.fault('M2', false); // the meter answers again
  await sim.run(f + 7 * D + 3 * MIN, dense);
  await sim.stop();
  const wallMs = performance.now() - wall0;

  // One long episode: begun when the opening ended, ended 60 s after the last timeout.
  const t1 = engine.list()[0].reasons[0].t; // the first timeout
  assert.ok(t1 > f && t1 < f + 2 * S);
  const begin = sim.of('episode-begin');
  assert.equal(begin.length, 1);
  assert.ok(begin[0].t >= t1 + 10 * MIN && begin[0].t < t1 + 10 * MIN + S, `begun ${begin[0].t - t1}`);
  const end = sim.of('episode-end');
  assert.equal(end.length, 1, JSON.stringify(end));
  const lastTimeout = f + 7 * D - S + 3;
  assert.ok(Math.abs(end[0].t - (lastTimeout + MIN)) <= 3, `ended ${end[0].t - f}`);
  assert.equal(end[0].d.still_going, undefined);
  assert.ok(Math.abs(Number(end[0].d.length_s) - 7 * 86_400) <= 3, String(end[0].d.length_s));
  assert.match(String(end[0].d.faults), /^link-timeout M2 x6047\d\d, link-timeout M3 x3\d{3}, worker-late worker x240$/);

  // The opening in full: 30 s before the first timeout to 10 minutes after it, every exchange.
  const opening = sim.sink.text('capture-0001-link-timeout');
  const ob = kv(rows(opening)[0][3]);
  const oe = kv(rows(opening).at(-1)![3]);
  assert.equal(ob.before_s, '30');
  assert.equal(oe.span_s, String(630));
  assert.ok(expand(opening, Date.parse).tuples.filter((u) => u.kind === 'reply').length > 60_000, 'the other meters in full');

  // Samples of 10 s: every 10 minutes in the first hour (from 20 min, after the opening), then every hour.
  const samples = sim.of('capture-begin').filter((e) => e.d.reason === 'episode-sample').map((e) => e.t - t1);
  const want = [20, 30, 40, 50, 60].map((m) => m * MIN);
  for (let h = 2; h <= 168; h++) want.push(h * H);
  assert.deepEqual(samples, want);
  assert.equal(end[0].d.samples, want.length);
  const sample = sim.sink.text(capsOf(sim, /episode-sample$/)[5]);
  const sr = expand(sample, Date.parse).tuples;
  assert.ok(sr.filter((u) => u.kind === 'reply').length > 1000 && sr.some((u) => u.kind === 'timeout' && u.key === 'M2'), 'a sample has the full trace');

  // One line a minute per kind and source in the middle.
  const minutes = sim.of('episode-minute');
  const m2 = minutes.filter((e) => e.d.source === 'M2');
  assert.ok(Math.abs(m2.length - (7 * 24 * 60 - 10)) <= 1, `${m2.length} minute lines for M2`);
  const full = m2.filter((e) => e.d.n === 60 && e.d.every_s === 1);
  assert.ok(full.length >= m2.length - 2, `${full.length} of ${m2.length} with n=60, every 1 s`);
  assert.ok(m2.every((e) => Number(e.d.min_ms) >= 995 && Number(e.d.max_ms) <= 1005), 'waited about 1000 ms');
  for (let i = 1; i < m2.length - 1; i++) assert.equal(m2[i].t - m2[i - 1].t, MIN);
  assert.ok(m2.at(-1)!.t - m2.at(-2)!.t <= MIN, 'the last, partial minute at the end');
  const m3 = minutes.filter((e) => e.d.source === 'M3').length;
  const lag = minutes.filter((e) => e.d.source === 'worker');
  assert.ok(m3 >= 60 && m3 <= 61, `${m3} minute lines for M3`);
  assert.ok(lag.length >= 20 && lag.length <= 21, `${lag.length} minute lines for the lag`);
  assert.deepEqual([Math.min(...lag.map((e) => Number(e.d.min_ms))), Math.max(...lag.map((e) => Number(e.d.max_ms)))], [300, 4000]);

  // Changes: M3 joins (another source), lag begins (another kind), lag rises from 300 ms to 4 s.
  const changes = sim.of('episode-change').map((e) => [e.t - f, e.d.change, e.d.trigger, e.d.source, e.d.value_ms, e.d.was_ms]);
  assert.deepEqual(changes.map((c) => c.slice(1, 4)), [['source', 'link-timeout', 'M3'], ['kind', 'worker-late', 'worker'], ['rise', 'worker-late', 'worker']]);
  assert.deepEqual(changes[2].slice(4), [4000, 300]);
  for (const e of sim.of('episode-change')) {
    const c = sim.sink.text(String(e.d.capture));
    const b = kv(rows(c)[0][3]);
    assert.equal(b.before_s, '30', `${String(e.d.capture)} 30 s before`);
    assert.equal(kv(rows(c).at(-1)![3]).span_s, '60');
  }

  // The recovery: the last 2 minutes, the meter's timeouts and then its replies again.
  const close = sim.sink.text(String(end[0].d.capture));
  assert.match(String(end[0].d.capture), /episode-close$/);
  assert.equal(kv(rows(close).at(-1)![3]).span_s, '120');
  const ct = expand(close, Date.parse).tuples.filter((u) => u.key === 'M2');
  const firstReply = ct.findIndex((u) => u.kind === 'reply');
  assert.ok(firstReply > 0 && ct.slice(0, firstReply).some((u) => u.kind === 'timeout'), 'timeouts, then replies');

  // G8b (BL585): the second meter's and the lag's recoveries, each the ring's 2 minutes to a minute after its last hit,
  // with its line; M2's own is the episode's closing (no line of its own).
  const parts = sim.of('episode-part-end');
  assert.deepEqual(parts.map((e) => [e.d.trigger, e.d.source, e.d.episode]), [['link-timeout', 'M3', 1], ['worker-late', 'worker', 1]]);
  const m3end = f + 4 * H + 5 * MIN - S + ((Math.floor((f + 4 * H + 5 * MIN - S) / S) + 51) % 4); // its last timeout
  for (const [e, last, name, n] of [[parts[0], m3end, /^capture-\d{4}-episode-close-m3$/, 3600], [parts[1], Math.floor((f + D + 50 * MIN - S) / (5 * S)) * 5 * S + 7, /^capture-\d{4}-episode-close-worker$/, 240]] as const) {
    assert.ok(Math.abs(Date.parse(String(e.d.last)) - last) <= 4, `${String(e.d.source)} last ${Date.parse(String(e.d.last)) - f}`);
    assert.equal(e.t, last + 2 * MIN, 'its capture written a minute after its quiet time ended');
    assert.match(String(e.d.capture), name);
    assert.ok(Math.abs(e.d.n as number - n) <= 1, `${String(e.d.source)} n=${String(e.d.n)}`);
    const c = sim.sink.text(String(e.d.capture));
    const ce = kv(rows(c).at(-1)![3]);
    assert.equal(ce.span_s, '120');
    assert.ok(Math.abs(Date.parse(rows(c).at(-1)![0]) - (last + MIN)) <= 1500, 'ends a minute after the last hit');
  }
  const m3t = expand(sim.sink.text(String(parts[0].d.capture)), Date.parse).tuples.filter((u) => u.key === 'M3');
  const m3reply = m3t.findIndex((u) => u.kind === 'reply');
  assert.ok(m3reply > 0 && m3t.slice(0, m3reply).some((u) => u.kind === 'timeout') && m3t.length - m3reply > 1000, 'M3: timeouts, then its replies');
  assert.equal(capsOf(sim, /episode-close/).length, 3, 'two parts and the closing, nothing twice');

  // Captures: the opening, 172 samples, 3 changes, 2 parts' recoveries and the closing; none dropped, none counted.
  const st = engine.stats();
  assert.equal(st.captures, 1 + want.length + 3 + 2 + 1);
  assert.deepEqual([st.dropped, st.counted, st.episodes, st.episodeOpen], [0, 0, 1, false]);

  // Sizes: each capture gzipped as the bench stores it, and the events' lines gzipped.
  const capBytes = st.storedBytes;
  const ev = sim.eventsText();
  const evBytes = gzipSync(ev).length;
  const sizes = {
    total_MB: Math.round(((capBytes + evBytes) / MB) * 100) / 100,
    captures_MB: Math.round((capBytes / MB) * 100) / 100,
    captures_plain_MB: Math.round((engine.list().reduce((n, c) => n + c.chars, 0) / MB) * 10) / 10,
    opening_MB: Math.round((engine.list()[0].stored / MB) * 100) / 100,
    samples_kB: Math.round(engine.list().filter((c) => c.name.endsWith('episode-sample')).reduce((n, c) => n + c.stored, 0) / 1024),
    parts_kB: Math.round(engine.list().filter((c) => /episode-close-/.test(c.name)).reduce((n, c) => n + c.stored, 0) / 1024),
    events_kB: Math.round(evBytes / 1024),
    events_plain_kB: Math.round(ev.length / 1024),
    eventLines: sim.events.length,
    denseSeconds: sim.denseSeconds,
    denseMs: Math.round(sim.denseMs),
    sparseMs: Math.round(sim.sparseMs),
    wallMs: Math.round(wallMs),
  };
  console.log(`# G8 week: ${JSON.stringify(sizes)}`);
  assert.ok(capBytes + evBytes < 4 * MB, JSON.stringify(sizes));
});

test('G8 a short fault (a few seconds) is one capture as before, with no episode line', async () => {
  const sim = new Sim();
  await sim.run(sim.clock.now() + 40 * S);
  const t0 = sim.clock.now();
  sim.fault('M2', true);
  await sim.run(t0 + 4 * S);
  sim.fault('M2', false);
  await sim.run(t0 + 3 * MIN);
  await sim.stop();
  assert.deepEqual(sim.sink.names(), ['capture-0001-link-timeout']);
  const r = rows(sim.sink.text('capture-0001-link-timeout'));
  const e = kv(r.at(-1)![3]);
  assert.equal(e.reasons, 'link-timeout M2 x3');
  assert.equal(e.span_s, '62', 'from 30 s before the first timeout to 30 s after the last');
  assert.deepEqual([...new Set(sim.events.map((x) => x.kind))].filter((k) => k !== 'capture-slow'), ['capture-begin', 'capture-end']);
  assert.equal(sim.engine.stats().episodes, 0);
  assert.equal(sim.clock.live, 0, 'no timer left');
});

test('G8 a fault going at Stop ends its episode there, the ring written, still going', async () => {
  const sim = new Sim();
  const f = sim.clock.now() + 40 * S;
  await sim.run(f);
  sim.fault('M2', true);
  await sim.run(f + 15 * MIN, (now) => now < f + 11 * MIN || now >= f + 12 * MIN);
  await sim.stop();
  await sim.clock.advance(S); // the engine's last zero-timer task
  const end = sim.of('episode-end');
  assert.equal(end.length, 1);
  assert.equal(end[0].t, f + 15 * MIN);
  assert.equal(end[0].d.still_going, true);
  assert.equal(end[0].d.captures, 2);
  assert.deepEqual(sim.sink.names(), ['capture-0001-link-timeout', 'capture-0002-episode-close']);
  const close = rows(sim.sink.text('capture-0002-episode-close'));
  const ce = kv(close.at(-1)![3]);
  assert.equal(ce.span_s, '120');
  assert.equal(ce.stopped, undefined, 'the closing window ends at Stop itself');
  assert.ok(close.filter((x) => x[2] === 'reply').length > 10_000, 'the other meters in it');
  // The partial minute's line at Stop, then the end.
  const minutes = sim.of('episode-minute');
  assert.equal(minutes.length, 5);
  assert.equal(minutes.at(-1)!.t, f + 15 * MIN);
  assert.equal(sim.engine.stats().episodeOpen, false);
  assert.equal(sim.clock.live, 0, 'no timer left');
});

test('G8 two faults at once are one episode, each folded on its own lines; faults apart are episodes apart', async () => {
  const sim = new Sim();
  const f = sim.clock.now() + 40 * S;
  await sim.run(f);
  sim.fault('M1', true);
  await sim.run(f + 2 * MIN);
  sim.pageLag = 1500; // the page over 1 s late while visible, from 2 minutes in
  await sim.run(f + 15 * MIN);
  sim.fault('M1', false);
  sim.pageLag = null;
  await sim.run(f + 20 * MIN);
  // A second fault, 4 minutes after the first episode ended.
  const g = sim.clock.now();
  sim.fault('M4', true);
  await sim.run(g + 12 * MIN);
  sim.fault('M4', false);
  await sim.run(g + 14 * MIN);
  await sim.stop();

  const begins = sim.of('episode-begin');
  const ends = sim.of('episode-end');
  assert.deepEqual(begins.map((e) => e.d.episode), [1, 2]);
  assert.deepEqual(ends.map((e) => e.d.episode), [1, 2]);
  assert.match(String(ends[0].d.faults), /^link-timeout M1 x\d+, page-late page x\d+$/);
  assert.match(String(ends[1].d.faults), /^link-timeout M4 x\d+$/);
  // The page's lateness began inside the opening: a reason of the opening capture, not a change.
  const opening = kv(rows(sim.sink.text('capture-0001-link-timeout')).at(-1)![3]);
  assert.match(opening.reasons, /^link-timeout M1 x\d+, page-late page x\d+$/);
  assert.equal(sim.of('episode-change').length, 0);
  const lines = sim.of('episode-minute').filter((e) => e.d.episode === 1);
  assert.equal(lines.filter((e) => e.d.source === 'M1').length, 5);
  assert.equal(lines.filter((e) => e.d.source === 'page').length, 5);
  assert.ok(lines.filter((e) => e.d.source === 'page').slice(0, -1).every((e) => e.d.n === 30 && e.d.every_s === 2 && e.d.min_ms === 1500), 'every 2 s, 1500 ms late');
  assert.deepEqual(sim.engine.list().map((c) => c.name.replace(/^capture-\d+-/, '')), ['link-timeout', 'episode-close', 'link-timeout', 'episode-close']);
});

test('G8b a part that ends with the episode is in its closing only; one that comes back gets its recovery then; one that ended in the opening is in the opening', async () => {
  // Two meters going quiet 30 s apart: the first's recovery would be due a minute after its quiet time, but the
  // episode ends before that, so its line names the closing and no capture of its own is made.
  const a = new Sim();
  const f = a.clock.now() + 40 * S;
  await a.run(f);
  a.fault('M1', true);
  a.fault('M4', true);
  await a.run(f + 14 * MIN);
  a.fault('M4', false);
  await a.run(f + 14 * MIN + 30 * S);
  a.fault('M1', false);
  await a.run(f + 18 * MIN);
  await a.stop();
  const end = a.of('episode-end');
  assert.equal(end.length, 1);
  const parts = a.of('episode-part-end');
  assert.deepEqual(parts.map((e) => [e.d.source, e.d.capture, e.t]), [['M4', end[0].d.capture, end[0].t]], 'M4 named in the closing, written with it');
  assert.ok(Math.abs(Number(parts[0].d.n) - 14 * 60) <= 2, String(parts[0].d.n));
  assert.deepEqual(a.engine.list().map((c) => c.name.replace(/^capture-\d+-/, '')), ['link-timeout', 'episode-close']);
  assert.equal(a.clock.live, 0, 'no timer left');

  // The page late from 1 to 3 minutes (inside the opening), M4 quiet from 12 to 13.5 minutes, then both meters
  // until 20 minutes: the page's part is the opening's, M4's recovery is written when it comes back, and at the end
  // the meter whose last timeout came first is in the closing.
  const b = new Sim();
  const g = b.clock.now() + 40 * S;
  await b.run(g);
  b.fault('M1', true);
  b.fault('M4', true);
  await b.run(g + MIN);
  b.pageLag = 1500;
  await b.run(g + 3 * MIN);
  b.pageLag = null;
  await b.run(g + 12 * MIN);
  b.fault('M4', false);
  await b.run(g + 13 * MIN + 30 * S);
  b.fault('M4', true);
  await b.run(g + 20 * MIN);
  b.fault('M4', false);
  b.fault('M1', false);
  await b.run(g + 24 * MIN);
  await b.stop();
  const opening = b.engine.list()[0].name;
  const bp = b.of('episode-part-end');
  const begin = b.of('episode-begin')[0];
  const bend = b.of('episode-end')[0];
  assert.equal(bp.length, 3, JSON.stringify(bp.map((e) => e.d)));
  assert.deepEqual([bp[0].d.source, bp[0].d.capture, bp[0].t], ['page', opening, begin.t], 'the page: ended in the opening, its line when the episode turned long');
  assert.equal(bp[1].d.source, 'M4');
  assert.match(String(bp[1].d.capture), /^capture-\d{4}-episode-close-m4$/);
  assert.ok(Math.abs(bp[1].t - (g + 13 * MIN + 30 * S)) <= 2 * S, 'written when M4 came back');
  const m4 = b.sink.text(String(bp[1].d.capture));
  assert.equal(kv(rows(m4).at(-1)![3]).span_s, '120');
  assert.ok(Math.abs(Date.parse(String(bp[1].d.last)) - (g + 12 * MIN)) <= S, 'its last timeout before the pause');
  assert.equal(bp[2].d.capture, bend.d.capture, 'the meter that went quiet first at the end is in the closing');
  assert.equal(bp[2].t, bend.t);
  assert.deepEqual(b.engine.list().map((c) => c.name.replace(/^capture-\d+-/, '')), ['link-timeout', 'episode-close-m4', 'episode-sample', 'episode-close'], 'the sample at 20 minutes');
  assert.match(String(bend.d.faults), /^link-timeout M1 x\d+, link-timeout M4 x\d+, page-late page x60$/);
  assert.equal(bend.d.captures, 4);
});

test('G8 the timings are settings: read back checked, and a shorter opening, quiet time, ring and sample period kept', async () => {
  assert.deepEqual(readEpisodeSettings({ on: false, quietMs: 30_000, closingMs: 5, sampleMs: 'x', riseFactor: 1, foldMs: 1500.5, extra: 1 }), { on: false, quietMs: 30_000 });
  assert.deepEqual(readEpisodeSettings(null), {});
  const s: Partial<EpisodeSettings> = { openingMs: 2 * MIN, quietMs: 30 * S, closingMs: MIN, sampleMs: 5 * S, sampleEveryMs: MIN, sampleFastMs: 5 * MIN, sampleLaterMs: 10 * MIN };
  const sim = new Sim({ episodes: s });
  assert.equal(sim.engine.episodes!.settings.foldMs, EPISODE_DEFAULTS.foldMs);
  const f = sim.clock.now() + 40 * S;
  await sim.run(f);
  sim.fault('M2', true);
  await sim.run(f + 25 * MIN, (now) => now < f + 3 * MIN);
  sim.fault('M2', false);
  await sim.run(f + 27 * MIN);
  await sim.stop();
  const t1 = sim.engine.list()[0].reasons[0].t;
  const b = sim.of('episode-begin')[0].t - t1;
  assert.ok(b >= 2 * MIN && b < 2 * MIN + S, `begun ${b}`);
  assert.equal(kv(rows(sim.sink.text('capture-0001-link-timeout')).at(-1)![3]).span_s, '150');
  const samples = sim.of('capture-begin').filter((e) => e.d.reason === 'episode-sample').map((e) => (e.t - t1) / MIN);
  assert.deepEqual(samples, [3, 4, 5, 10, 20]);
  const end = sim.of('episode-end')[0];
  assert.ok(Math.abs(end.t - (f + 25 * MIN - S + 30 * S)) <= 3);
  assert.equal(kv(rows(sim.sink.text(String(end.d.capture))).at(-1)![3]).span_s, '60');

  // Off: every hit a trigger window as in G7.
  const off = new Sim({ episodes: { on: false } });
  assert.equal(off.engine.episodes, null);
  await off.stop();
});
