// M4 (D74, D75): the instruments' clocks on bare sessions to simulated instruments whose clocks have a known offset
// and drift. Measuring finds each true offset within its stated uncertainty; setting brings every ticked clock
// within ±10 ms of the PC with exactly the lines D75 names; a meter whose own log runs gets only the question; the
// set never crosses a midnight; and the gate refuses every set line outside a set.

import test from 'node:test';
import assert from 'node:assert/strict';

import { euZone } from '../../serial/logger/testbase';
import { FakeClock, prng, settle } from '../clock';
import { ScpiError, ScpiSession } from '../scpi/session';
import { SimHmc8012 } from '../sim/hmc8012';
import { SimHmc8042 } from '../sim/hmc8042';
import type { SimRtcOptions } from '../sim/rtc';
import { measuredLatency, SimTransport } from '../transport/sim';
import { localToUnix, measureClock, setClocks, Stop, type ClockEnv, type SetTarget } from './clock';
import { HMC8012_POLICY } from './hmc8012';
import { HMC8042_POLICY } from './hmc8042';

const ZONE = euZone();
const START = 1_000_000.25;

/** A bench of bare sessions: the PC's Unix ms of stamp `t` is `t + wallOffset`, local time `iso` at the start. */
function bench(iso: string, clocks: { offsetMs: number; ppm: number; supply?: boolean }[], seed = 1, latency: number | ((r: () => number) => number) = measuredLatency) {
  const clock = new FakeClock(START);
  const wallOffset = Date.parse(iso) + 0.37 - START;
  const env: ClockEnv = { clock, wallOffset, zone: ZONE, stop: new Stop() };
  const devs = clocks.map((c, k) => {
    const rtc: SimRtcOptions = { wall: (t) => t + wallOffset, zone: ZONE, offsetMs: c.offsetMs, ppm: c.ppm };
    const sim = c.supply === true ? new SimHmc8042(clock, { serial: `S${k}`, rtc }) : new SimHmc8012(clock, { serial: `M${k}`, rtc });
    const link = new SimTransport(clock, sim, { latency, seed: seed + 7 * k, split: 0.03 });
    const session = new ScpiSession(link, { clock, policy: c.supply === true ? HMC8042_POLICY : HMC8012_POLICY });
    return { sim, link, session, meter: c.supply !== true };
  });
  return { clock, env, devs, wallOffset };
}

const localText = (unix: number): string => new Date(unix + ZONE.offset(unix) * 60_000).toISOString().slice(0, 23);

test('M4 a measured offset is within its stated uncertainty of the true one: offsets, drifts and sub-second phases', async () => {
  const rand = prng(4242);
  const cases: { offsetMs: number; ppm: number }[] = [
    { offsetMs: -6_116, ppm: -25 }, { offsetMs: 15_716, ppm: 76 }, { offsetMs: -7_642, ppm: -33 }, { offsetMs: -8_995, ppm: -14 },
    { offsetMs: 0, ppm: 0 }, { offsetMs: 0.4, ppm: 2 }, { offsetMs: -999.6, ppm: -100 }, { offsetMs: 3_600_123.4, ppm: 40 }, { offsetMs: -86_400_500, ppm: 0 },
  ];
  let worst = 0;
  let n = 0;
  for (let k = 0; k < 36; k++) {
    const c = cases[k % cases.length];
    // A different sub-second phase each time: the start moves by a random fraction of a second.
    const iso = new Date(Date.parse('2026-12-15T09:30:00.000+01:00') + Math.floor(rand() * 1000) + rand()).toISOString();
    const b = bench(iso, [c], 100 + k);
    const { sim, session } = b.devs[0];
    const t0 = b.clock.now();
    const r = await b.clock.run(measureClock(session, b.env), 1);
    const truth = sim.rtc.offsetAt(r.t);
    const err = Math.abs(r.offsetMs - truth);
    assert.ok(err <= r.uncMs + 1e-6, `case ${k}: ${r.offsetMs.toFixed(2)} ms against ${truth.toFixed(2)} ms, ± ${r.uncMs.toFixed(2)}`);
    assert.ok(r.uncMs <= 25, `case ${k}: ± ${r.uncMs} ms`);
    assert.ok(b.clock.now() - t0 <= 2600, `case ${k}: ${b.clock.now() - t0} ms`);
    // Queries only: SYST:TIME? until the tick, SYST:DATE? once at the end; about 35 of them at most.
    const log = sim.log;
    assert.deepEqual(log.slice(0, -1), log.slice(0, -1).map(() => 'SYST:TIME?'), `case ${k}`);
    assert.equal(log.at(-1), 'SYST:DATE?');
    assert.equal(r.queries, log.length);
    assert.ok(log.length <= 60, `case ${k}: ${log.length} queries`);
    assert.deepEqual(sim.rtc.sets, []);
    worst = Math.max(worst, r.uncMs);
    if (r.uncMs <= 5) n++;
    await b.clock.run(session.close());
  }
  assert.ok(n >= 30, `${n} of 36 within ± 5 ms (worst ± ${worst.toFixed(1)} ms)`);
});

test('M4 a measurement takes the date of the tick across the instrument\'s midnight, and fails plainly on a clock that does not tick', async () => {
  // The instrument's local midnight comes during the measurement.
  const b = bench('2026-12-15T23:59:58.400+01:00', [{ offsetMs: 900, ppm: 0 }], 5);
  const { sim, session } = b.devs[0];
  const r = await b.clock.run(measureClock(session, b.env), 1);
  assert.ok(Math.abs(r.offsetMs - sim.rtc.offsetAt(r.t)) <= r.uncMs);
  // An instrument whose SYST:TIME? stays the same: no tick in 2.5 s, a plain reason, nothing else sent.
  const c = bench('2026-12-15T10:00:00.000+01:00', [{ offsetMs: 0, ppm: 0 }], 6);
  const frozen = c.devs[0].sim;
  frozen.rtc.truth(0, -1e6); // it stands still
  await assert.rejects(c.clock.run(measureClock(c.devs[0].session, c.env), 1), /did not tick over within 2.5 s/);
  assert.ok(frozen.log.every((l) => l === 'SYST:TIME?'));
  assert.equal(localText(localToUnix(Date.UTC(2026, 6, 1, 12), ZONE)), '2026-07-01T12:00:00.000');
});

test('M4 a set brings every clock within ±10 ms of the PC with exactly the lines of D75, timed to the whole second', async () => {
  for (const [seed, iso] of [[1, '2026-12-15T09:30:00.000+01:00'], [2, '2026-06-20T14:07:31.517+02:00'], [3, '2026-12-15T09:30:00.731+01:00']] as const) {
    const b = bench(iso, [{ offsetMs: 15_716, ppm: 76 }, { offsetMs: -6_116, ppm: -25 }, { offsetMs: -7_642, ppm: -33, supply: true }, { offsetMs: -8_995, ppm: -14, supply: true }], seed);
    const targets: SetTarget[] = b.devs.map((d, k) => ({ key: `I${k}`, session: d.session, meter: d.meter, offsetMs: d.sim.rtc.offsetAt(b.clock.now()) }));
    const done: string[] = [];
    const out = await b.clock.run(setClocks(targets, b.env, (o) => done.push(o.key)), 1);
    assert.deepEqual(done.slice().sort(), ['I0', 'I1', 'I2', 'I3']);
    for (const [k, d] of b.devs.entries()) {
      const o = out[k];
      assert.equal(o.result, 'set', `${o.key}: ${o.reason}`);
      assert.deepEqual(o.errors, []);
      assert.equal(o.tries, 1);
      assert.ok(o.lateMs !== null && Math.abs(o.lateMs + 2) <= 5, `${o.key}: ${o.lateMs} ms`);
      // Where it landed, against the truth.
      const after = d.sim.rtc.offsetAt(b.clock.now());
      assert.ok(Math.abs(after) <= 10, `${o.key}: ${after.toFixed(2)} ms after the set`);
      // The lines, exactly: the date of the target second, the time of it, and nothing else.
      const want = [...(d.meter ? ['DATA:LOG:STAT?'] : []), o.date, '*OPC?', o.time, '*OPC?', 'SYST:ERR?', 'SYST:LOC'];
      assert.deepEqual(d.sim.log, want, o.key);
      assert.match(o.date, /^SYST:DATE 20\d\d,\d{1,2},\d{1,2}$/);
      assert.match(o.time, /^SYST:TIME \d{1,2},\d{1,2},\d{1,2}$/);
      assert.deepEqual(d.sim.rtc.sets.map((s) => s.line), [o.date, o.time]);
      // The date line names the date of the second the time line names, in local time.
      const set = d.sim.rtc.sets[1];
      const wallAtSet = set.t + b.wallOffset;
      const target = Math.round(wallAtSet / 1000) * 1000;
      const local = new Date(target + ZONE.offset(target) * 60_000);
      assert.equal(o.date, `SYST:DATE ${local.getUTCFullYear()},${local.getUTCMonth() + 1},${local.getUTCDate()}`);
      assert.equal(o.time, `SYST:TIME ${local.getUTCHours()},${local.getUTCMinutes()},${local.getUTCSeconds()}`);
      assert.ok(Math.abs(wallAtSet - (target - 2)) < 0.01, `${o.key}: handed over ${(wallAtSet - target).toFixed(3)} ms from the second`);
      // The gate is closed again: a set line now is refused and not sent.
      await assert.rejects(d.session.action('clock-set', o.time), (e: unknown) => e instanceof ScpiError && /visitor's own request/.test(e.message));
      await b.clock.run(d.session.close());
    }
  }
});

test('M4 a meter whose own log runs gets only the question and keeps its time; the others are still set', async () => {
  const b = bench('2026-12-15T09:30:00.000+01:00', [{ offsetMs: 2_500, ppm: 10 }, { offsetMs: -1_250, ppm: 0 }], 9);
  const logging = b.devs[0].sim as SimHmc8012;
  logging.set({ logging: true });
  const targets: SetTarget[] = b.devs.map((d, k) => ({ key: `M${k}`, session: d.session, meter: true, offsetMs: d.sim.rtc.offsetAt(b.clock.now()) }));
  const out = await b.clock.run(setClocks(targets, b.env), 1);
  assert.deepEqual([out[0].result, out[0].date, out[0].time], ['refused', '', '']);
  assert.match(out[0].reason, /own log runs/);
  assert.deepEqual(logging.log, ['DATA:LOG:STAT?']);
  assert.deepEqual(logging.rtc.sets, []);
  assert.ok(Math.abs(logging.rtc.offsetAt(b.clock.now()) - 2_500) < 1);
  assert.equal(out[1].result, 'set');
  assert.ok(Math.abs(b.devs[1].sim.rtc.offsetAt(b.clock.now())) <= 10);
  // A meter that does not answer the question is not set either.
  const c = bench('2026-12-15T09:30:00.000+01:00', [{ offsetMs: 2_500, ppm: 10 }], 10);
  c.devs[0].link.mute(true);
  const silent = await c.clock.run(setClocks([{ key: 'M', session: c.devs[0].session, meter: true, offsetMs: 2500 }], c.env), 1);
  assert.equal(silent[0].result, 'refused');
  assert.match(silent[0].reason, /did not say whether its own log runs/);
  assert.ok(!c.devs[0].sim.log.some((l) => /^SYST:(DATE|TIME) /.test(l)));
});

test('M4 never across a midnight: the set waits until 2 s past it and the date is the target second\'s', async () => {
  // The PC's midnight 1.7 s ahead; one instrument 4 s behind (its midnight 5.7 s ahead), one 3 s ahead (past it).
  const b = bench('2026-12-31T23:59:58.300+01:00', [{ offsetMs: -4_000, ppm: 0 }, { offsetMs: 3_000, ppm: 0, supply: true }], 11);
  const targets: SetTarget[] = b.devs.map((d, k) => ({ key: `I${k}`, session: d.session, meter: d.meter, offsetMs: d.sim.rtc.offsetAt(b.clock.now()) }));
  const out = await b.clock.run(setClocks(targets, b.env), 1);
  for (const [k, d] of b.devs.entries()) {
    assert.equal(out[k].result, 'set');
    assert.equal(out[k].date, 'SYST:DATE 2027,1,1');
    assert.ok(Math.abs(d.sim.rtc.offsetAt(b.clock.now())) <= 10, `${k}: ${d.sim.rtc.offsetAt(b.clock.now())}`);
    // Its date and time lines came after its own midnight and the PC's.
    const first = d.sim.rtc.sets[0];
    assert.ok(first.t + b.wallOffset >= Date.parse('2027-01-01T00:00:00+01:00') + 2000 - 1);
    assert.ok(d.sim.rtc.local(first.t - 1) >= Date.UTC(2027, 0, 1), 'its own day was already the new one');
  }
});

test('M4 a time line held up behind a poll is sent again for the next second; the clock still lands within ±10 ms', async () => {
  const b = bench('2026-12-15T09:30:00.000+01:00', [{ offsetMs: 700, ppm: 0 }], 12, 2);
  const d = b.devs[0];
  // Just before the time line is due, a query the meter does not answer for 30 ms holds the link.
  const due = Math.ceil((b.clock.now() + b.wallOffset + 600 + 8) / 1000) * 1000 - 2 - b.wallOffset;
  b.clock.timer(due - 3 - b.clock.now(), () => {
    d.link.mute(true);
    void d.session.ask('SYST:TIME?', { timeoutMs: 30, priority: true }).catch(() => {});
    b.clock.timer(10, () => d.link.mute(false));
  });
  const out = await b.clock.run(setClocks([{ key: 'M', session: d.session, meter: true, offsetMs: 700 }], b.env), 1);
  assert.equal(out[0].result, 'set', out[0].reason);
  assert.equal(out[0].tries, 2, `late ${out[0].lateMs} ms`);
  assert.ok(Math.abs(d.sim.rtc.offsetAt(b.clock.now())) <= 10);
  assert.equal(d.sim.log.filter((l) => l.startsWith('SYST:TIME ')).length, 2);
  assert.equal(d.sim.log.filter((l) => l.startsWith('SYST:DATE ')).length, 1);
});

test('M4 the gate: no SYST:DATE or SYST:TIME line outside a set, by any path', async () => {
  const b = bench('2026-12-15T09:30:00.000+01:00', [{ offsetMs: 0, ppm: 0 }, { offsetMs: 0, ppm: 0, supply: true }], 13, 2);
  for (const d of b.devs) {
    for (const line of ['SYST:TIME 9,30,5', 'SYST:DATE 2026,12,15']) {
      await assert.rejects(d.session.action('clock-set', line), /visitor's own request/);
      await assert.rejects(d.session.queryOnly(line), /not a query/);
      await assert.rejects(d.session.write(line), /not on the list/);
    }
    await assert.rejects(d.session.action('stream-stop', 'SYST:TIME 9,30,5'), /not allowed on this link/);
    // Opened and closed again by a set that is stopped at once: closed after it too.
    const stop = new Stop();
    stop.stop();
    await assert.rejects(b.clock.run(setClocks([{ key: 'x', session: d.session, meter: false, offsetMs: 0 }], { ...b.env, stop }), 1), /Stopped/);
    await assert.rejects(d.session.action('clock-set', 'SYST:TIME 9,30,5'), /visitor's own request/);
    await settle();
    assert.deepEqual(d.sim.log, [], 'nothing was sent');
  }
});
