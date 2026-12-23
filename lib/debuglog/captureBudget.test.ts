// G7 (docs/debug-log/plan.md, "Keeping faults on long runs"): the capture windows' budget and cost on the fake clock.
// A storm (1 000 timeouts from one meter and 50 lag events) keeps the first capture of each kind and source and counts
// the rest; under the cap the lowest severity goes first, oldest first, never a first of its kind and source; a
// 5-minute Mark now of four meters polled 38 times a second is formatted in slices of 2 000 lines, one a task (each
// slice's time is judged in captureBudget.timing.test.ts). The ring's memory for 5 minutes of that trace is measured too.

import test from 'node:test';
import assert from 'node:assert/strict';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

import { CaptureEngine, type CaptureOptions } from './capture';
import { TupleRing } from './captureRing';
import { MemCaptureSink, drive, kv, pushTimeout, rows } from './captureTestKit';
import { FakeDebugClock } from './fakes';
import type { TraceTuple } from './tuple';

function rig(opts: Partial<CaptureOptions> = {}): { clock: FakeDebugClock; sink: MemCaptureSink; engine: CaptureEngine; events: [string, Record<string, unknown>][] } {
  const clock = new FakeDebugClock();
  const sink = new MemCaptureSink();
  const events: [string, Record<string, unknown>][] = [];
  const engine = new CaptureEngine({ clock, sink, timeText: (t) => String(t), events: (_t, kind, d) => events.push([kind, { ...d }]), ...opts });
  engine.start();
  return { clock, sink, engine, events };
}

test('a storm of 1 000 timeouts and 50 lag events: 4 captures an hour each, the rest counted, the first kept', async () => {
  // Episodes off (G8): a timeout every 3 s for 50 minutes is otherwise one episode (episode.test.ts).
  const { clock, sink, engine, events } = rig({ capBytes: 1, episodes: false });
  const log: TraceTuple[] = [];
  const results = { timeout: new Map<string, number>(), lag: new Map<string, number>() };
  const tally = (m: Map<string, number>, r: string | null): void => void m.set(String(r), (m.get(String(r)) ?? 0) + 1);
  for (let i = 0; i < 1000; i++) {
    await drive(engine, clock, 3000, { keys: ['M2'], periodMs: 200, stepMs: 1000 }, log);
    const to = pushTimeout(engine, clock, 'M1', 1000, log);
    tally(results.timeout, engine.observe({ trigger: 'link-timeout', source: 'M1', t: to.t }));
    if (i % 20 === 10) tally(results.lag, engine.observe({ trigger: 'worker-late', source: 'worker', t: clock.now(), value: 300 }));
  }
  await drive(engine, clock, 40_000, { keys: ['M2'], periodMs: 200, stepMs: 1000 }, log);
  await engine.stop();
  // Windows of up to 10 minutes one after another: 4 within the hour, then only counted.
  assert.equal(results.timeout.get('opened'), 4);
  assert.equal(results.lag.get('joined'), 4);
  const counted = (results.timeout.get('counted') ?? 0) + (results.lag.get('counted') ?? 0);
  assert.equal(engine.stats().counted, counted);
  assert.ok((results.timeout.get('counted') ?? 0) > 150);
  // Every trigger is in a capture's reasons or counted.
  const written = [...sink.files.keys(), ...sink.removed];
  assert.equal(written.length, 4);
  const limited = events.filter((e) => e[0] === 'captures-limited').map((e) => e[1]);
  assert.deepEqual(limited.map((d) => `${d.trigger} ${d.source} ${d.captures}`).sort(), ['link-timeout M1 4', 'worker-late worker 4']);
  let inTimeout = 0;
  let inLag = 0;
  for (const e of events.filter((x) => x[0] === 'capture-end')) {
    for (const part of String(e[1].reasons).split(', ')) {
      const [trig, , n] = part.split(' ');
      if (trig === 'link-timeout') inTimeout += Number(n.slice(1));
      if (trig === 'worker-late') inLag += Number(n.slice(1));
    }
  }
  assert.equal(inTimeout + Number(limited.find((d) => d.trigger === 'link-timeout')!.counted), 1000);
  assert.equal(inLag + Number(limited.find((d) => d.trigger === 'worker-late')!.counted), 50);
  // Under a cap of 1 byte only the first capture of each kind and source stays: the first, which holds both.
  assert.deepEqual(engine.list().map((c) => c.name), ['capture-0001-link-timeout']);
  assert.deepEqual(sink.names(), ['capture-0001-link-timeout']);
  assert.equal(engine.stats().dropped, 3);
  assert.equal(events.filter((e) => e[0] === 'capture-dropped').length, 3);
  // The kept capture holds the storm's first timeout with its 30 s before.
  const first = rows(sink.text('capture-0001-link-timeout'));
  assert.equal(kv(first[0][3]).before_s, '30');
  assert.ok(first.some((r) => r[1] === 'M1' && r[2] === 'timeout'));
});

test('under the cap the lowest severity goes first, oldest first, never a first of its kind and source', async () => {
  const { clock, sink, engine, events } = rig({ capBytes: 4000, perHour: 100 });
  sink.storedOf = () => 1000;
  await drive(engine, clock, 40_000);
  const one = async (fire: () => void): Promise<void> => {
    fire();
    await drive(engine, clock, 32_000);
    await engine.settle();
  };
  const jump = (): void => void engine.observe({ trigger: 'clock-jump', source: 'pc', t: clock.now(), value: 5000 });
  const timeout = (): void => void engine.observe({ trigger: 'link-timeout', source: 'M1', t: clock.now() });
  const kept = (): number[] => engine.list().map((c) => c.id);
  await one(jump); // 1: note, first
  await one(timeout); // 2: warning, first
  await one(jump); // 3
  await one(timeout); // 4
  assert.deepEqual(kept(), [1, 2, 3, 4]);
  await one(jump); // 5: over the cap, 3 goes (a note, the oldest not first)
  assert.deepEqual(kept(), [1, 2, 4, 5]);
  await one(timeout); // 6: 5 goes (the only note not first)
  assert.deepEqual(kept(), [1, 2, 4, 6]);
  await one(() => void engine.observe({ trigger: 'link-fault', source: 'M1', t: clock.now() })); // 7: fault, first
  assert.deepEqual(kept(), [1, 2, 6, 7]);
  await one(timeout); // 8: 6 goes (the oldest warning not first)
  assert.deepEqual(kept(), [1, 2, 7, 8]);
  await one(() => void engine.mark()); // 9: the visitor's mark; 8 goes
  assert.deepEqual(kept(), [1, 2, 7, 9]);
  assert.deepEqual(engine.list().map((c) => c.first), [true, true, true, true]);
  // A capture stored smaller (compressed) frees its room: the next note fits, but a later one goes again.
  engine.stored('capture-0007-link-fault', 100);
  await engine.settle();
  assert.equal(engine.stats().storedBytes, 3100);
  await one(jump); // 10: 4 100 > 4 000, and it is the only one that may go
  assert.deepEqual(kept(), [1, 2, 7, 9]);
  assert.deepEqual(sink.removed, ['capture-0003-clock-jump', 'capture-0005-clock-jump', 'capture-0004-link-timeout', 'capture-0006-link-timeout', 'capture-0008-link-timeout', 'capture-0010-clock-jump']);
  const st = engine.stats();
  assert.equal(st.dropped, 6);
  assert.equal(st.droppedBytes, 6000);
  const dropped = events.filter((e) => e[0] === 'capture-dropped').map((e) => `${e[1].name} ${e[1].severity}`);
  assert.deepEqual(dropped.slice(0, 3), ['capture-0003-clock-jump note', 'capture-0005-clock-jump note', 'capture-0004-link-timeout warning']);
  await engine.stop();
});

test('a 5-minute Mark now of four meters at 38 polls a second is formatted in slices of 2 000 lines, one a task', async (t) => {
  let tasks = 0;
  const clock = new FakeDebugClock();
  const sink = new MemCaptureSink();
  const engine = new CaptureEngine({ clock, sink, schedule: (fn) => { tasks++; clock.timer(0, fn); } });
  engine.start();
  await drive(engine, clock, 5 * 60_000 + 2000, { keys: ['HMC8012:1', 'HMC8012:2', 'HMC8012:3', 'HMC8012:4'], periodMs: 26, stepMs: 100 });
  engine.mark();
  await clock.advance(2000);
  const f = sink.files.get('capture-0001-mark')!;
  assert.ok(f.ended, 'written by the scheduled slices alone');
  const lines = f.slices.map((s) => s.split('\n').length - 1);
  const st = engine.stats();
  assert.ok(lines.length >= 23, `${lines.length} slices`);
  assert.ok(lines.every((n) => n <= 2005), `lines a slice: ${lines.join(', ')}`);
  assert.ok(tasks >= lines.length, 'one slice a task');
  assert.ok(Math.abs(engine.list()[0].tuples - (2 * 4 * 300_000) / 26) <= 8, 'every exchange of the 5 minutes');
  const total = lines.reduce((a, b) => a + b, 0);
  t.diagnostic(`slices ${st.slices}, lines ${total}, chars ${engine.list()[0].chars}, slowest ${st.sliceMsMax.toFixed(2)} ms, mean ${st.sliceMsMean.toFixed(2)} ms a slice of 2 000 lines`);
  // How long a slice takes (a mean under 15 ms) is in captureBudget.timing.test.ts (`npm run test:timing`; T2); the
  // slice is bounded here in lines, counted above.
  await engine.stop();
});

test("the ring's memory for 5 minutes of four meters at 38 polls a second (diagnostic)", (t) => {
  setFlagsFromString('--expose-gc');
  const gc = runInNewContext('gc') as () => void;
  const fill = (push: (u: TraceTuple) => void): void => {
    for (let ms = 0; ms < 300_000; ms += 26) {
      for (let k = 0; k < 4; k++) {
        const key = `HMC8012:${k}`;
        push({ t: ms + k, key, kind: 'send', cmd: 'FETC?', text: '', ms: NaN });
        push({ t: ms + k + 4, key, kind: 'reply', cmd: 'FETC?', text: `+1.${Math.floor(ms / 200) % 100000}E+00`, ms: 4.2 });
      }
    }
  };
  const heap = (): number => {
    gc();
    gc();
    return process.memoryUsage().heapUsed;
  };
  const h0 = heap();
  const ring = new TupleRing();
  fill((u) => ring.push(u));
  const h1 = heap();
  const objects: TraceTuple[] = [];
  fill((u) => objects.push(u));
  const h2 = heap();
  t.diagnostic(`tuples ${ring.size}, ring capacity ${ring.capacity}: struct of arrays ${((h1 - h0) / 1048576).toFixed(1)} MB (arrays ${(ring.arrayBytes() / 1048576).toFixed(1)} MB), tuple objects ${((h2 - h1) / 1048576).toFixed(1)} MB`);
  assert.equal(ring.size, 2 * 4 * Math.ceil(300_000 / 26));
  assert.equal(ring.capacity, 1 << 17);
  assert.ok(objects.length === ring.size);
});
