import test from 'node:test';
import assert from 'node:assert/strict';

import { VirtualClock } from './clock';
import type { DeviceProgram } from './contract';
import { createRandom } from './random';
import { run } from './run';
import { simulate } from './simulate';

test('contract: the seeded random source repeats and has the stated spread', () => {
  const a = createRandom(42);
  const b = createRandom(42);
  const c = createRandom(43);
  const sa = Array.from({ length: 50 }, () => a.next());
  assert.deepEqual(sa, Array.from({ length: 50 }, () => b.next()));
  assert.notDeepEqual(sa, Array.from({ length: 50 }, () => c.next()));
  const r = createRandom(7);
  let sum = 0;
  let sq = 0;
  let lo = Infinity;
  let hi = -Infinity;
  const n = 200_000;
  for (let i = 0; i < n; i++) {
    const g = r.gauss();
    sum += g;
    sq += g * g;
    if (g < lo) lo = g;
    if (g > hi) hi = g;
    const k = r.int(-3, 5);
    assert.ok(Number.isInteger(k) && k >= -3 && k <= 5);
    const u = r.next();
    assert.ok(u >= 0 && u < 1);
  }
  assert.ok(Math.abs(sum / n) < 0.01, `mean ${sum / n}`);
  assert.ok(Math.abs(Math.sqrt(sq / n) - 1) < 0.01, `sd ${Math.sqrt(sq / n)}`);
  assert.ok(lo >= -3.4642 && hi <= 3.4642);
});

test('contract: the virtual clock fires timers in time order, ties in the order set, and skips cancelled ones', async () => {
  const clock = new VirtualClock();
  const seen: string[] = [];
  clock.timer(2, () => seen.push(`b@${clock.now()}`));
  clock.timer(1, () => seen.push(`a@${clock.now()}`));
  clock.timer(2, () => seen.push(`c@${clock.now()}`));
  const cancel = clock.timer(1.5, () => seen.push('cancelled'));
  clock.timer(Infinity, () => seen.push('never'));
  cancel();
  await clock.advance(1.9);
  assert.deepEqual(seen, ['a@1']);
  assert.equal(clock.now(), 1.9);
  await clock.advanceTo(10);
  assert.deepEqual(seen, ['a@1', 'b@2', 'c@2']);
  assert.equal(clock.now(), 10);
});

test('contract: readLine joins chunks, takes CR, LF and CRLF (also split across chunks) and times out to null', async () => {
  const lines: (string | null)[] = [];
  const times: number[] = [];
  const program: DeviceProgram = async (d) => {
    for (let i = 0; i < 6; i++) {
      lines.push(await d.readLine(1));
      times.push(d.time());
    }
    lines.push(await d.readLine(0));
  };
  const sim = await simulate(program, {
    seconds: 10,
    seed: 1,
    lineEnd: '\n',
    steps: [
      { at: 0.1, input: 'he' },
      { at: 0.2, input: 'llo\r' },
      { at: 0.3, input: '\nwor' },
      { at: 0.4, input: 'ld\nα β\r\n' },
      { at: 0.5, input: 'tail' },
    ],
  });
  assert.equal(sim.result.reason, 'returned');
  assert.deepEqual(lines, ['hello', 'world', 'α β', null, null, null, null]);
  assert.deepEqual(times.map((t) => Math.round(t * 10) / 10), [0.2, 0.4, 0.4, 1.4, 2.4, 3.4]);
});

test('contract: read returns every byte waiting, a CR-ended line drops the following LF, sleep and print keep time', async () => {
  const got: string[] = [];
  const program: DeviceProgram = async (d) => {
    assert.equal(await d.readLine(), 'one');
    const b = await d.read(5);
    got.push(new TextDecoder().decode(b!));
    await d.sleep(0.25);
    d.print(`t=${d.time()}`);
    d.write(new Uint8Array([1, 2, 3]));
  };
  const sim = await simulate(program, { seconds: 2, seed: 1, lineEnd: '\r\n', steps: [{ at: 0.5, input: 'one\r' }, { at: 0.75, input: '\nab' }] });
  assert.deepEqual(got, ['ab']);
  assert.equal(sim.chunks.length, 2);
  assert.equal(sim.chunks[0].at, 1);
  assert.equal(new TextDecoder().decode(sim.chunks[0].bytes), 't=1\r\n');
  assert.deepEqual([...sim.chunks[1].bytes], [1, 2, 3]);
});

test('contract: signals reach handlers only on a change; stop rejects the pending and every later wait', async () => {
  const clock = new VirtualClock();
  const seen: string[] = [];
  let later: unknown = null;
  const device = run(
    async (d) => {
      d.onSignal('dtr', (on) => seen.push(`dtr ${on}`));
      d.onSignal('break', (on) => seen.push(`break ${on}`));
      try {
        await d.readLine();
      } finally {
        later = await d.sleep(1).then(() => 'slept', (e: Error) => e.name);
      }
    },
    { clock, seed: 1, lineEnd: '\n', output: () => {} },
  );
  device.setSignals({ dtr: true, rts: true });
  device.setSignals({ dtr: true, break: true });
  device.setSignals({ break: false, dtr: false });
  assert.deepEqual(seen, ['dtr true', 'break true', 'dtr false', 'break false']);
  assert.deepEqual(device.signals(), { dtr: false, rts: true, break: false });
  await clock.advance(1);
  device.stop();
  const result = await device.done;
  assert.equal(result.reason, 'stopped');
  assert.equal(later, 'DeviceStopped');
  assert.ok(device.stopped);
});

test('contract: a program that throws ends with reason error; unplug reports its events and drops input meanwhile', async () => {
  const failing = await simulate(async () => {
    throw new Error('boom');
  }, { seconds: 1, seed: 1, lineEnd: '\n' });
  assert.equal(failing.result.reason, 'error');
  assert.equal((failing.result.error as Error).message, 'boom');

  const got: (string | null)[] = [];
  const sim = await simulate(
    async (d) => {
      await d.sleep(1);
      d.log('going');
      await d.unplug(3);
      got.push(await d.readLine(0));
      got.push(await d.readLine(10));
    },
    { seconds: 20, seed: 1, lineEnd: '\n', steps: [{ at: 2, input: 'lost\n' }, { at: 5, input: 'kept\n' }] },
  );
  assert.equal(sim.result.reason, 'returned');
  assert.deepEqual(sim.events, [{ kind: 'unplug', seconds: 3, at: 1 }, { kind: 'replug', at: 4 }]);
  assert.deepEqual(sim.notes, [{ at: 1, text: 'going' }]);
  assert.deepEqual(got, [null, 'kept']);
});
