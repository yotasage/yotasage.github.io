// M1 (D22, D69–D71): plans, file name tails, stop times, and the size an hour shown before a start against the bytes
// the logs actually wrote on the simulated meter and supply.

import test from 'node:test';
import assert from 'node:assert/strict';

import { MemDir } from '../../serial/logger/fakefs';
import { parseTimestampMs } from '../../waveforms/timestamp';
import { adcPeriodMs, Hmc8012, HMC8012_POLICY } from '../drivers/hmc8012';
import { Hmc8042, HMC8042_POLICY } from '../drivers/hmc8042';
import { ScpiSession } from '../scpi/session';
import { SimHmc8012 } from '../sim/hmc8012';
import { SimHmc8042 } from '../sim/hmc8042';
import { measuredLatency, SimTransport } from '../transport/sim';
import { METER_ROW_BYTES, SUPPLY_ROW_BYTES } from './hmcFormat';
import { MeterLog, SupplyLog, type InstrumentLogOptions } from './instrumentLog';
import { dataTail, DEFAULT_PLAN, estimateBytesPerHour, nextClockTime, planRefusal, STOP_AHEAD_MAX_MS, stopAtRefusal, type LogPlan, type MeanInterval } from './plan';
import { bench, noisy, type Bench } from './testrig';

const every = (format: 'hmc' | 'csv'): LogPlan => ({ rate: { kind: 'every' }, format });
const mean = (intervalS: MeanInterval): LogPlan => ({ rate: { kind: 'mean', intervalS }, format: 'csv' });

test('M1 plans: what is refused, the file name tails, the default', () => {
  assert.deepEqual(DEFAULT_PLAN, every('hmc'));
  assert.equal(planRefusal(every('hmc')), '');
  assert.equal(planRefusal(every('csv')), '');
  for (const s of [1, 2, 5, 10, 30, 60] as const) assert.equal(planRefusal(mean(s)), '');
  assert.match(planRefusal({ rate: { kind: 'mean', intervalS: 10 }, format: 'hmc' }), /plain CSV/);
  assert.match(planRefusal({ rate: { kind: 'mean', intervalS: 3 }, format: 'csv' }), /1, 2, 5, 10, 30, 60 s, not 3/);
  assert.match(planRefusal({ rate: { kind: 'avg' }, format: 'csv' }), /Unknown log rate/);
  assert.match(planRefusal({ rate: { kind: 'every' }, format: 'xlsx' }), /Unknown log format/);
  assert.notEqual(planRefusal(null), '');
  assert.notEqual(planRefusal({ format: 'csv' }), '');
  assert.deepEqual([every('hmc'), every('csv'), mean(10), mean(60)].map(dataTail), ['.CSV', '.csv', '_avg10s.csv', '_avg60s.csv']);
});

test('D69 stop times: refused in the past and more than 7 days ahead; "Stop at hh:mm" is the next such time of the local clock', () => {
  const now = Date.parse('2026-12-15T09:30:00.000+01:00');
  assert.equal(stopAtRefusal(now + 1, now), '');
  assert.equal(stopAtRefusal(now + STOP_AHEAD_MAX_MS, now), '');
  assert.match(stopAtRefusal(now, now), /passed/);
  assert.match(stopAtRefusal(now - 60_000, now), /passed/);
  assert.match(stopAtRefusal(now + STOP_AHEAD_MAX_MS + 1, now), /more than 7 days/);
  assert.match(stopAtRefusal(Number.NaN, now), /time of the clock/);
  assert.match(stopAtRefusal('10:00', now), /time of the clock/);
  // The runner's zone is Europe/Oslo.
  assert.equal(nextClockTime(10, 0, now), Date.parse('2026-12-15T10:00:00.000+01:00'));
  assert.equal(nextClockTime(9, 30, now), Date.parse('2026-12-16T09:30:00.000+01:00'), 'now itself is past: tomorrow');
  assert.equal(nextClockTime(8, 15, now), Date.parse('2026-12-16T08:15:00.000+01:00'));
  assert.equal(nextClockTime(0, 0, now), Date.parse('2026-12-16T00:00:00.000+01:00'));
  // Across the change to summer time: 07:00 the next morning is 07:00 +02:00, 23 hours on.
  const spring = Date.parse('2026-03-28T08:00:00.000+01:00');
  assert.equal(nextClockTime(7, 0, spring), Date.parse('2026-03-29T07:00:00.000+02:00'));
});

/** Bytes of the rows stamped in [a, b) (Unix ms), with their line ends: the HMC rows by time of day on the header's
 * date (no midnight in these runs), the plain CSV ones by their ISO time. */
function rowBytes(text: string, a: number, b: number): number {
  const lines = text.split('\r\n');
  const csv = lines.includes('Time,') || lines.some((l) => l.startsWith('Time,'));
  let day = 0;
  if (!csv) {
    const d = /(\d{4}-\d\d-\d\d)/.exec(lines.find((l) => /Date/.test(l)) as string) as RegExpExecArray;
    day = parseTimestampMs(`${d[1]} 00:00:00`);
  }
  let n = 0;
  for (const l of lines) {
    let t: number;
    if (csv) {
      if (!/^\d{4}-/.test(l)) continue;
      t = parseTimestampMs(l.slice(0, l.indexOf(',')));
    } else {
      const m = /(\d\d):(\d\d):(\d\d):(\d\d\d)$/.exec(l);
      if (m === null) continue;
      t = day + ((+m[1] * 60 + +m[2]) * 60 + +m[3]) * 1000 + +m[4];
    }
    if (t >= a && t < b) n += l.length + 2;
  }
  return n;
}

const fileText = (b: Bench, name: string): string => {
  const f = b.store.list().find((x) => x.name === name) as { id: string };
  return new TextDecoder().decode((b.root.items.get(b.store.session) as MemDir).file(f.id).bytes());
};

const PLANS: LogPlan[] = [every('hmc'), every('csv'), mean(1), mean(10), mean(60)];

/** Runs a simulated meter (or supply) with a log of every plan for `minutes`, then compares each plan's estimate
 * (from the last reading, as the worker gives it) with the bytes of the rows stamped in the last whole 10 minutes
 * of the PC clock, and with all rows of the file over the run (its first and last interval partly). */
async function sizes(kind: 'meter' | 'supply', rate: string, minutes: number): Promise<{ plan: LogPlan; estimate: number; window: number; whole: number; hours: number }[]> {
  const b = await bench('2026-12-15T09:30:00.000+01:00');
  const options = (plan: LogPlan): InstrumentLogOptions => ({ plan });
  let logs: (MeterLog | SupplyLog)[];
  let stop: () => Promise<void>;
  let sample: () => string | (string | null)[];
  let rps: number;
  if (kind === 'meter') {
    const sim = new SimHmc8012(b.clock, { rate, input: noisy, serial: '029970603' });
    const session = new ScpiSession(new SimTransport(b.clock, sim, { latency: measuredLatency, seed: 7, split: 0.03 }), { clock: b.clock, policy: HMC8012_POLICY });
    const ml = PLANS.map((p) => new MeterLog(b.store, b.events, { model: 'HMC8012', serial: sim.serial, firmware: '01.207' }, options(p)));
    let last = '';
    const drv = new Hmc8012(session, { clock: b.clock, onReading: (x) => { last = x.text; for (const l of ml) l.reading(x); }, onEvent: (e) => { for (const l of ml) l.event(e); } });
    await b.clock.run(drv.start());
    logs = ml;
    stop = () => b.clock.run(drv.stop());
    sample = () => last;
    rps = 1000 / adcPeriodMs(rate);
  } else {
    const sim = new SimHmc8042(b.clock, { serial: '029979958' });
    sim.setMaster(true);
    const session = new ScpiSession(new SimTransport(b.clock, sim, { latency: measuredLatency, seed: 3, split: 0.05 }), { clock: b.clock, policy: HMC8042_POLICY });
    const sl = PLANS.map((p) => new SupplyLog(b.store, b.events, { model: 'HMC8042', serial: sim.serial, firmware: '01.303-02.420-03.720' }, options(p)));
    let last: (string | null)[] = [];
    const drv = new Hmc8042(session, { clock: b.clock, onReading: (x) => { if (x.anyLive) last = x.text.slice(); for (const l of sl) l.reading(x); }, onEvent: (e) => { for (const l of sl) l.event(e); } });
    await b.clock.run(drv.start());
    logs = sl;
    stop = () => b.clock.run(drv.stop());
    sample = () => last;
    rps = 1;
  }
  const start = b.wall(b.clock.now());
  await b.clock.advance(minutes * 60_000);
  const end = b.wall(b.clock.now());
  await stop();
  const names = logs.map((l) => (l.file as { name: string }).name);
  for (const l of logs) l.stop(b.clock.now());
  await b.idle();
  const bEnd = Math.floor(end / 60_000) * 60_000 - 60_000;
  const out = logs.map((l, k) => {
    const text = fileText(b, names[k]);
    return {
      plan: PLANS[k],
      estimate: estimateBytesPerHour(kind === 'meter' ? 'HMC8012' : 'HMC8042', PLANS[k].rate, PLANS[k].format, rps, sample()),
      window: (rowBytes(text, bEnd - 600_000, bEnd) * 3_600_000) / 600_000,
      // Every row of the file: the header (a few hundred bytes once a file) is not part of the size an hour.
      whole: rowBytes(text, -Infinity, Infinity),
      hours: (end - start) / 3_600_000,
    };
  });
  await b.end();
  return out;
}

const pct = (a: number, b: number): number => (100 * Math.abs(a - b)) / b;

test('D22 D70 the size an hour of every plan is within 2 % of the rows a simulated meter wrote over 10 minutes, at FAST and SLOW; an hour\'s rows within 10 %', async () => {
  for (const [rate, minutes] of [['FAST', 12], ['SLOW', 62]] as const) {
    for (const r of await sizes('meter', rate, minutes)) {
      const what = `${rate} ${JSON.stringify(r.plan)}: estimate ${r.estimate.toFixed(0)} B/h, written ${r.window.toFixed(0)} B/h`;
      assert.ok(pct(r.estimate, r.window) < 2, what);
      if (minutes > 60) assert.ok(pct(r.estimate * r.hours, r.whole) < 10, `${what}, rows ${r.whole} B in ${r.hours.toFixed(3)} h`);
    }
  }
});

test('D22 D70 the size an hour of every plan is within 2 % of the rows a simulated supply wrote over 10 minutes; an hour\'s rows within 10 %', async () => {
  for (const r of await sizes('supply', '', 62)) {
    const what = `${JSON.stringify(r.plan)}: estimate ${r.estimate.toFixed(0)} B/h, written ${r.window.toFixed(0)} B/h`;
    assert.ok(pct(r.estimate, r.window) < 2, what);
    assert.ok(pct(r.estimate * r.hours, r.whole) < 10, `${what}, rows ${r.whole} B in ${r.hours.toFixed(3)} h`);
  }
});

test('D22 without a reading the HMC size keeps B1a\'s figures; a mean writes no more rows than readings come', () => {
  assert.equal(estimateBytesPerHour('HMC8012', { kind: 'every' }, 'hmc', 5), METER_ROW_BYTES * 5 * 3600);
  assert.equal(estimateBytesPerHour('HMC8042', { kind: 'every' }, 'hmc', 1), SUPPLY_ROW_BYTES * 3600);
  assert.equal(estimateBytesPerHour('HMC8012', { kind: 'every' }, 'hmc', 5, '-5.77011919E+00'), 31 * 5 * 3600);
  assert.equal(estimateBytesPerHour('X', { kind: 'every' }, 'hmc', 5), 0);
  assert.equal(estimateBytesPerHour('HMC8012', { kind: 'every' }, 'hmc', 0), 0);
  // One reading a minute with a mean over 10 s: a row a minute, not six.
  const slow = estimateBytesPerHour('HMC8012', { kind: 'mean', intervalS: 10 }, 'csv', 1 / 60, '1.00000000E+00');
  const per = estimateBytesPerHour('HMC8012', { kind: 'mean', intervalS: 60 }, 'csv', 1 / 60, '1.00000000E+00');
  assert.equal(slow, per);
  assert.equal(slow, 60 * '2026-12-15T09:30:00.000+01:00,1.0000000000E+00,1.00000000E+00,1.00000000E+00,1\r\n'.length);
});
