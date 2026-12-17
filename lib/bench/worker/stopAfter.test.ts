// M1 (D25, D69): "Stop after" and "Stop at" on the worker's own clock. The run stops exactly as the page's Stop does
// (the same lines and files as `stopLog` at that time), after a `scheduled-stop` line; a page that gets no message
// (throttled, hidden) does not delay it; a time ends with the run and with the worker.

import test from 'node:test';
import assert from 'node:assert/strict';

import { parseHmcLog } from '../../waveforms/hmcLog';
import { dsTimes } from '../log/testrig';
import { nextClockTime, STOP_AHEAD_MAX_MS } from '../log/plan';
import type { WorkerLike } from './client';
import type { FileView, Snapshot } from './protocol';
import { connected, M1, M2, makeRig, S1, S2, type Rig } from './testrig';

/** The PC clock's Unix ms now, from the last snapshot the page got and the time since. */
function wallNow(r: Rig): number {
  for (let k = r.messages.length - 1; k >= 0; k--) {
    const { t, m } = r.messages[k];
    if (m.type === 'state') return m.state.t + (r.clock.now() - t);
  }
  throw new Error('no snapshot');
}

const tail = (r: Rig, from: string): string[] => {
  const ev = r.events();
  const at = ev.findIndex((f) => f[2] === from);
  return ev.slice(at).map((f) => `${f[1]} ${f[2]}`);
};

/** A run of the four simulated instruments, stopped at `stop` ms after the start by Stop (`by` 'hand') or by a stop
 * time set 10 s after the start. */
async function run(by: 'hand' | 'time', stopMs: number): Promise<{ r: Rig; at: number }> {
  const r = await connected();
  await r.run(r.client.startLog());
  const start = wallNow(r);
  const at = start + stopMs;
  await r.clock.advance(10_000);
  if (by === 'time') {
    await r.run(r.client.stopAfter(at));
    assert.equal(r.state().stopAt, at);
    await r.clock.advance(at - wallNow(r) - 1);
    assert.equal(r.core.snapshot().logging, true, 'still logging a millisecond before');
    await r.clock.advance(2);
  } else {
    await r.clock.advance(at - wallNow(r));
    await r.run(r.client.stopLog());
  }
  await r.clock.advance(1500);
  return { r, at };
}

test('D69 a run stops at its time exactly as Stop does: the same lines and closed files, a scheduled-stop line first, the last row no later than the time', async () => {
  const a = await run('time', 75_000);
  const b = await run('hand', 75_000);
  const s = a.r.state();
  assert.equal(s.logging, false);
  assert.equal(s.stopAt, null, 'the time is gone with the run');
  assert.ok(s.instruments.every((i) => !i.logging && i.stopAt === null));
  const lines = a.r.events();
  const sched = lines.filter((f) => f[2] === 'scheduled-stop');
  assert.equal(sched.length, 1);
  assert.equal(sched[0][1], 'session');
  assert.match(sched[0][3], /^at=2026-12-15T09:31:\d\d\.\d{3}\+01:00; stopped=(HMC80\d2:\d+ ?){4}$/);
  assert.deepEqual(sched[0][3].split('stopped=')[1].split(' ').sort(), [M1, M2, S1, S2].sort());
  const set = lines.filter((f) => f[2] === 'stop-after');
  assert.equal(set.length, 1);
  assert.equal(set[0][3], sched[0][3].split(';')[0], 'the stop-after line names the same time');
  // From the scheduled stop on, the same as a Stop by hand at that time.
  assert.deepEqual(tail(a.r, 'scheduled-stop').slice(1), tail(b.r, 'file-closed'));
  assert.deepEqual(tail(a.r, 'scheduled-stop').slice(1).map((x) => x.split(' ')[1]), ['file-closed', 'file-closed', 'file-closed', 'file-closed', 'stop']);
  for (const r of [a.r, b.r]) {
    assert.ok(r.files().every((f) => f.state === 'ready'), 'every file closed and released, the events file too');
  }
  assert.deepEqual(a.r.files('data').map((f) => `${f.name} ${f.rows}`), b.r.files('data').map((f) => `${f.name} ${f.rows}`), 'the same rows as Stop at that time');
  const m = a.r.files('data').find((f) => f.name.startsWith('HMC8012')) as FileView;
  const times = dsTimes(parseHmcLog(a.r.text(m), m.name));
  assert.ok(times[times.length - 1] <= a.at && times[times.length - 1] > a.at - 400, `the last row ${a.at - times[times.length - 1]} ms before the time`);
  await a.r.end();
  await b.r.end();
});

test('D69 "Stop at hh:mm" and a page that gets no message: the worker stops the run at 09:40 on its own clock', async () => {
  const r = await connected();
  await r.run(r.client.startLog());
  const at = nextClockTime(9, 40, wallNow(r));
  assert.equal(at, Date.parse('2026-12-15T09:40:00.000+01:00'));
  await r.run(r.client.stopAfter(at));
  // The page is throttled or hidden: it gets nothing and sends nothing until long after the time.
  const worker = (r.client as unknown as { worker: WorkerLike }).worker;
  const take = worker.onmessage;
  worker.onmessage = null;
  const seq = r.state().seq;
  await r.clock.advance(at - wallNow(r) + 20 * 60_000);
  assert.equal(r.state().seq, seq, 'the page saw nothing meanwhile');
  const s: Snapshot = r.core.snapshot();
  assert.equal(s.logging, false, 'stopped all the same');
  assert.equal(s.stopAt, null);
  worker.onmessage = take;
  await r.run(r.client.note('back'));
  assert.equal(r.state().logging, false);
  const sched = r.events().filter((f) => f[2] === 'scheduled-stop');
  assert.equal(sched.length, 1);
  assert.match(sched[0][3], /^at=2026-12-15T09:40:00\.000\+01:00; stopped=/);
  assert.match(sched[0][0], /^2026-12-15T09:40:00\.\d{3}\+01:00$/, 'written at its time, not when the page came back');
  for (const f of r.files('data')) {
    const times = dsTimes(parseHmcLog(r.text(f), f.name));
    assert.ok(times[times.length - 1] <= at && times[times.length - 1] > at - 1500, `${f.name}: last row ${at - times[times.length - 1]} ms before`);
  }
  await r.end();
});

test('D69 one instrument\'s time stops only its log, as its own Stop does; Cancel leaves a run going; refused times change nothing', async () => {
  const r = await connected();
  await assert.rejects(r.run(r.client.stopAfter(wallNow(r) + 60_000)), /Nothing is logging/);
  await r.run(r.client.startLog());
  const now = wallNow(r);
  await assert.rejects(r.run(r.client.stopAfter(now - 1000)), /passed/);
  await assert.rejects(r.run(r.client.stopAfter(now + STOP_AHEAD_MAX_MS + 60_000)), /more than 7 days/);
  await assert.rejects(r.run(r.client.stopAfter(now + 60_000, ['HMC8012:nope'])), /No instrument/);
  await assert.rejects(r.run(r.client.stopAfter(now + 60_000, [])), /Name the instruments/);
  assert.equal(r.events().filter((f) => f[2] === 'stop-after').length, 0, 'nothing written for a refused time');
  assert.equal(r.state().stopAt, null);
  // Cancel: the run goes on past the time.
  await r.run(r.client.stopAfter(now + 30_000));
  await r.run(r.client.stopAfter(null));
  await r.run(r.client.stopAfter(null)); // nothing set: nothing written
  assert.equal(r.state().stopAt, null);
  await r.clock.advance(60_000);
  assert.equal(r.state().logging, true);
  assert.deepEqual(r.events().filter((f) => f[2] === 'stop-after').map((f) => f[3].replace(/T.*$/, '')), ['at=2026-12-15', 'at=none']);
  // One meter's own time.
  const at = wallNow(r) + 30_000;
  await r.run(r.client.stopAfter(at, [M1]));
  assert.equal(r.inst(M1).stopAt, at);
  assert.equal(r.inst(M2).stopAt, null);
  assert.equal(r.state().stopAt, null);
  await r.clock.advance(31_000);
  assert.deepEqual([M1, M2, S1, S2].map((k) => r.inst(k).logging), [false, true, true, true]);
  assert.equal(r.inst(M1).stopAt, null);
  const sched = r.events().filter((f) => f[2] === 'scheduled-stop');
  assert.deepEqual(sched.map((f) => [f[1], f[3].split('; ')[1]]), [[M1, `stopped=${M1}`]]);
  assert.equal(r.files('data').find((f) => f.serial === M1.split(':')[1])?.state, 'ready');
  await assert.rejects(r.run(r.client.stopAfter(wallNow(r) + 60_000, [M1])), /is not logging/);
  await r.run(r.client.stopLog());
  await r.end();
});

test('D69 a time ends with the run and the instrument\'s log: a new start does not stop at the old time; a reload has none', async () => {
  const r = await connected();
  await r.run(r.client.startLog());
  const at = wallNow(r) + 120_000;
  await r.run(r.client.stopAfter(at));
  await r.run(r.client.stopAfter(at, [M2]));
  assert.equal(r.inst(M2).stopAt, at);
  await r.clock.advance(10_000);
  await r.run(r.client.stopLog([M2]));
  assert.equal(r.inst(M2).stopAt, null, 'its own time went with its log');
  assert.equal(r.state().stopAt, at, 'the run goes on, and so does its time');
  await r.run(r.client.stopLog());
  assert.equal(r.state().stopAt, null, 'gone with the run');
  await r.run(r.client.startLog());
  await r.clock.advance(at - wallNow(r) + 30_000);
  assert.equal(r.state().logging, true, 'the new run goes on past the old time');
  assert.equal(r.events().filter((f) => f[2] === 'scheduled-stop').length, 0);
  await r.run(r.client.stopAfter(wallNow(r) + 3_600_000));
  await r.end();
  assert.equal(r.clock.live, 0, 'no timer left after the shutdown');
  // A reload: a new worker on the same storage knows no time.
  const again = makeRig({ root: r.root });
  await again.run(again.client.start());
  assert.equal(again.state().stopAt, null);
  await again.end();
});
