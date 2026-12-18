// M1 (D70, D71): the mean per interval and plain CSV, against the every-reading HMC file of the same readings (the
// simulators' known readings), read back by the plotter's own reader (`parseDelimitedText`).

import test from 'node:test';
import assert from 'node:assert/strict';

import { MemDir } from '../../serial/logger/fakefs';
import type { LogFile } from '../../serial/logger/sink';
import { isoLocal } from '../../serial/logger/format';
import { parseHmcLog } from '../../waveforms/hmcLog';
import { parseDelimitedText } from '../../waveforms/loaders';
import type { WaveformDataset } from '../../waveforms/types';
import { Hmc8012, HMC8012_POLICY } from '../drivers/hmc8012';
import { Hmc8042, HMC8042_POLICY, type SupplyReading } from '../drivers/hmc8042';
import { ScpiSession } from '../scpi/session';
import { SimHmc8012 } from '../sim/hmc8012';
import { SimHmc8042 } from '../sim/hmc8042';
import { measuredLatency, SimTransport } from '../transport/sim';
import { meanText } from './average';
import { CsvRowWriter } from './csvFormat';
import { LocalTime } from './hmcFormat';
import { MeterLog, SupplyLog } from './instrumentLog';
import { dataKind, parseDataName } from './names';
import { meanChars, type LogPlan, type MeanInterval } from './plan';
import { bench, dsTimes, noisy, reading, STATE, type Bench } from './testrig';

const ID = { model: 'HMC8012', serial: '029970603', firmware: '01.207' };
const SID = { model: 'HMC8042', serial: '029979958', firmware: '01.303-02.420-03.720' };
const every = (format: 'hmc' | 'csv'): LogPlan => ({ rate: { kind: 'every' }, format });
const mean = (intervalS: MeanInterval): LogPlan => ({ rate: { kind: 'mean', intervalS }, format: 'csv' });

/** One simulated meter behind its driver, feeding several logs at once (the same readings to each). */
function meterLogs(b: Bench, plans: LogPlan[], rate = 'FAST'): { sim: SimHmc8012; meter: Hmc8012; logs: MeterLog[] } {
  const sim = new SimHmc8012(b.clock, { rate, input: noisy, serial: ID.serial });
  const link = new SimTransport(b.clock, sim, { latency: measuredLatency, seed: 7, split: 0.03 });
  const session = new ScpiSession(link, { clock: b.clock, policy: HMC8012_POLICY });
  const logs = plans.map((plan) => new MeterLog(b.store, b.events, ID, { plan }));
  const meter = new Hmc8012(session, {
    clock: b.clock,
    onReading: (x) => {
      for (const l of logs) l.reading(x);
    },
    onEvent: (e) => {
      for (const l of logs) l.event(e);
    },
  });
  return { sim, meter, logs };
}

function supplyLogs(b: Bench, plans: LogPlan[]): { sim: SimHmc8042; supply: Hmc8042; logs: SupplyLog[]; readings: SupplyReading[] } {
  const sim = new SimHmc8042(b.clock, { serial: SID.serial });
  const link = new SimTransport(b.clock, sim, { latency: measuredLatency, seed: 3, split: 0.05 });
  const session = new ScpiSession(link, { clock: b.clock, policy: HMC8042_POLICY });
  const logs = plans.map((plan) => new SupplyLog(b.store, b.events, SID, { plan }));
  const readings: SupplyReading[] = [];
  const supply = new Hmc8042(session, {
    clock: b.clock,
    onReading: (x) => {
      readings.push(x);
      for (const l of logs) l.reading(x);
    },
    onEvent: (e) => {
      for (const l of logs) l.event(e);
    },
  });
  return { sim, supply, logs, readings };
}

const csv = (b: Bench, f: LogFile): WaveformDataset => parseDelimitedText(b.text(f), f.name);
const col = (ds: WaveformDataset, name: string): number[] => {
  const c = ds.channels.find((x) => x.name === name);
  assert.ok(c, `a column ${name} in ${ds.channels.map((x) => x.name).join(', ')}`);
  return Array.from(c.values as ArrayLike<number>);
};
const close = (a: number, b: number, rel: number): boolean => Math.abs(a - b) <= rel * Math.abs(b) + 1e-300;
/** A file of the session by its name, also one closed already. */
const byName = (b: Bench, name: string): string => {
  const f = b.store.list().find((x) => x.name === name);
  assert.ok(f, `a file ${name} in ${b.store.list().map((x) => x.name).join(', ')}`);
  return new TextDecoder().decode((b.root.items.get(b.store.session) as MemDir).file(f.id).bytes());
};
/** The stamp of the first whole interval of the PC's clock after now. */
const nextSlot = (b: Bench, ms: number): number => Math.ceil((b.clock.now() + b.time.offsetMs) / ms) * ms - b.time.offsetMs + ms;

test('D70 a mean over 10 s (and 1 s) of a simulated meter equals the mean, min, max and count of the every-reading HMC rows of the same interval; plain CSV of every reading holds the same rows', async () => {
  const b = await bench('2026-12-15T09:30:00.000+01:00');
  const r = meterLogs(b, [every('hmc'), mean(10), mean(1), every('csv')]);
  await b.clock.run(r.meter.start());
  await b.clock.advance(125_000);
  await b.clock.run(r.meter.stop());
  const [hmc, m10, m1, all] = r.logs.map((l) => l.file as LogFile);
  for (const l of r.logs) l.stop(b.clock.now());
  await b.idle();
  assert.deepEqual([hmc.name, m10.name, m1.name, all.name], ['HMC8012_029970603_1.CSV', 'HMC8012_029970603_4_avg10s.csv', 'HMC8012_029970603_3_avg1s.csv', 'HMC8012_029970603_2.csv']);
  const ref = parseHmcLog(b.text(hmc), hmc.name);
  const tRef = dsTimes(ref);
  const vRef = Array.from(ref.channels[0].values as ArrayLike<number>);
  assert.ok(vRef.length > 1200, `${vRef.length} readings`);
  // Every reading as plain CSV: the same times and values.
  const dAll = csv(b, all);
  assert.deepEqual(dAll.channels.map((c) => `${c.name} [${c.unit}]`), ['DCV [V]']);
  assert.deepEqual(dsTimes(dAll), tRef);
  assert.deepEqual(Array.from(dAll.channels[0].values as ArrayLike<number>), vRef);
  for (const [f, s] of [[m10, 10], [m1, 1]] as const) {
    const ds = csv(b, f);
    assert.deepEqual(ds.channels.map((c) => `${c.name} [${c.unit}]`), ['DCV mean [V]', 'DCV min [V]', 'DCV max [V]', 'count []']);
    const times = dsTimes(ds);
    const [mu, lo, hi, n] = [col(ds, 'DCV mean'), col(ds, 'DCV min'), col(ds, 'DCV max'), col(ds, 'count')];
    let total = 0;
    for (let k = 0; k < times.length; k++) {
      const w0 = times[k];
      assert.equal(w0 % (s * 1000), 0, 'stamped at the start of a whole interval of the PC clock');
      const v = vRef.filter((_, j) => tRef[j] >= w0 && tRef[j] < w0 + s * 1000);
      assert.equal(n[k], v.length, `count at ${w0}`);
      assert.equal(lo[k], Math.min(...v));
      assert.equal(hi[k], Math.max(...v));
      const m = v.reduce((a, x) => a + x, 0) / v.length;
      assert.ok(close(mu[k], m, 1e-10), `mean ${mu[k]} vs ${m}`);
      total += v.length;
      if (k > 0) assert.equal(w0 - times[k - 1], s * 1000, 'no interval is left out while readings come');
    }
    assert.equal(total, vRef.length, 'every reading is in one interval');
  }
  await b.end();
});

test('D70 an interval without a reading writes no row; a reading that is no number stays out of the mean, an interval of only such has blanks and a count of 0', async () => {
  const b = await bench('2026-12-15T09:30:00.000+01:00');
  const log = new MeterLog(b.store, b.events, ID, { plan: mean(10) });
  log.setState(STATE);
  const t0 = nextSlot(b, 10_000);
  const w = (t: number): number => b.wall(t);
  assert.equal(w(t0) % 10_000, 0);
  log.reading(reading(t0 + 100, '1.00000000E+00'));
  log.reading(reading(t0 + 5000, '3.00000000E+00'));
  log.reading(reading(t0 + 9999, '9.9E+37'));
  // nothing for 35 s, then one interval of over range only, then one of two readings
  log.reading(reading(t0 + 45_000, '9.9E+37'));
  log.reading(reading(t0 + 52_000, '2.00000000E+00'));
  log.reading(reading(t0 + 59_000, '-2.00000000E+00'));
  assert.equal(log.stats.rows, 2, 'a row is written when a reading of a later interval comes');
  log.stop(t0 + 60_000);
  await b.idle();
  const text = byName(b, 'HMC8012_029970603_1_avg10s.csv');
  const rows = text.split('\r\n').filter((l) => /^\d{4}-/.test(l));
  assert.deepEqual(rows, [
    `${isoLocal(w(t0), b.time.zone)},2.0000000000E+00,1.00000000E+00,3.00000000E+00,2`,
    `${isoLocal(w(t0 + 40_000), b.time.zone)},,,,0`,
    `${isoLocal(w(t0 + 50_000), b.time.zone)},0.0000000000E+00,-2.00000000E+00,2.00000000E+00,2`,
  ]);
  await b.end();
});

test('D70 D52 a supply mean: an off channel is blank, never 0; a channel on for part of an interval has the mean of its readings; nothing while every output is off', async () => {
  const b = await bench('2026-12-15T09:30:00.000+01:00');
  const r = supplyLogs(b, [every('hmc'), mean(5), every('csv')]);
  await b.clock.run(r.supply.start());
  await b.clock.advance(3000);
  r.sim.setMaster(true);
  await b.clock.advance(62_000);
  await b.clock.run(r.supply.stop());
  const [hmc, m5, all] = r.logs.map((l) => l.file as LogFile);
  for (const l of r.logs) l.stop(b.clock.now());
  await b.idle();
  const ref = parseHmcLog(b.text(hmc), hmc.name);
  const tRef = dsTimes(ref);
  const u1 = Array.from(ref.channels[0].values as ArrayLike<number>);
  const i1 = Array.from(ref.channels[1].values as ArrayLike<number>);
  assert.ok(u1.length >= 55);
  const dAll = csv(b, all);
  assert.deepEqual(dAll.channels.map((c) => c.name), ['U1', 'I1', 'U2', 'I2']);
  assert.deepEqual(dsTimes(dAll), tRef);
  assert.deepEqual(Array.from(dAll.channels[0].values as ArrayLike<number>), u1);
  assert.ok(Array.from(dAll.channels[2].values as ArrayLike<number>).every((v) => v !== v), 'CH2 is off: blank');
  assert.match(b.text(all), /\r\n\d{4}-\d\d-\d\dT[\d:.]+\+01:00,[\d.E+-]+,[\d.E+-]+,,\r\n/);
  const ds = csv(b, m5);
  const times = dsTimes(ds);
  const n = col(ds, 'count');
  for (let k = 0; k < times.length; k++) {
    const sel = (a: number[]): number[] => a.filter((_, j) => tRef[j] >= times[k] && tRef[j] < times[k] + 5000);
    const [u, i] = [sel(u1), sel(i1)];
    assert.equal(n[k], u.length);
    // Two digits more than the supply's own (mV and 0.1 mA): within half of the last one written.
    assert.ok(close(col(ds, 'U1 mean')[k], u.reduce((a, x) => a + x, 0) / u.length, 1e-6));
    assert.equal(col(ds, 'U1 min')[k], Math.min(...u));
    assert.equal(col(ds, 'I1 max')[k], Math.max(...i));
    for (const name of ['U2 mean', 'U2 min', 'U2 max', 'I2 mean', 'I2 min', 'I2 max']) assert.ok(Number.isNaN(col(ds, name)[k]), `${name} blank`);
  }
  assert.equal(n.reduce((a, x) => a + x, 0), u1.length);
  assert.match(b.text(m5), /,,,,,,,\d+\r\n$/, 'the off channel\'s six fields are empty');
  // By hand: CH2 comes on in the middle of an interval; then every output goes off and no row comes.
  const log = new SupplyLog(b.store, b.events, SID, { plan: mean(10) });
  const t0 = nextSlot(b, 10_000);
  const sr = (t: number, text: (string | null)[], anyLive = true): SupplyReading => ({ t, v: [null, null], i: [null, null], text: text as SupplyReading['text'], anyLive });
  log.reading(sr(t0 + 1000, ['5.000E+00', '1.0000E-01', null, null]));
  log.reading(sr(t0 + 2000, ['5.002E+00', '1.0002E-01', '1.2000E+01', '5.0000E-02']));
  log.reading(sr(t0 + 3000, ['5.001E+00', '1.0001E-01', '1.2002E+01', '5.0002E-02']));
  log.reading(sr(t0 + 11_000, [null, null, null, null], false));
  log.reading(sr(t0 + 25_000, [null, null, null, null], false));
  assert.equal(log.file, null, 'nothing written before the interval is');
  log.stop(t0 + 30_000);
  await b.idle();
  const text = byName(b, 'HMC8042_029979958_4_avg10s.csv');
  const rows = text.split('\r\n').filter((l) => /^\d{4}-/.test(l));
  assert.deepEqual(rows, [`${isoLocal(b.wall(t0), b.time.zone)},5.00100E+00,5.000E+00,5.002E+00,1.000100E-01,1.0000E-01,1.0002E-01,1.200100E+01,1.2000E+01,1.2002E+01,5.000100E-02,5.0000E-02,5.0002E-02,3`]);
  await b.end();
});

test('D71 the plain CSV headers: # lines the readers skip, names with units, local ISO times; a settings change writes the interval gathered under the old header first', async () => {
  const b = await bench('2026-12-15T09:30:00.000+01:00');
  const log = new MeterLog(b.store, b.events, ID, { plan: mean(2) });
  log.setState(STATE);
  const t0 = nextSlot(b, 2000);
  log.reading(reading(t0 + 100, '1.00000000E+00'));
  log.reading(reading(t0 + 600, '2.00000000E+00'));
  const first = log.file;
  assert.equal(first, null, 'a file opens with its first row');
  log.setState({ ...STATE, func: 'CURR', conf: 'CURR,1.0000000E-01', range: 0.1, settingsKey: 'CURR|0.1|SLOW' });
  assert.equal(log.stats.rows, 1, 'written at once, under the old settings');
  const f1 = log.file as LogFile;
  log.reading(reading(t0 + 900, '5.00000000E-03'));
  log.reading(reading(t0 + 4100, '6.00000000E-03'));
  log.stop(t0 + 5000);
  await b.idle();
  const files = b.store.list().filter((x) => x.kind === 'data');
  assert.deepEqual(files.map((f) => f.name), [f1.name, 'HMC8012_029970603_2_avg2s.csv'], 'listed as data files');
  assert.equal(f1.name, 'HMC8012_029970603_1_avg2s.csv');
  const texts = files.map((f) => byName(b, f.name));
  const head = texts[0].split('\r\n');
  assert.deepEqual(head.slice(0, 5), [
    '# Rohde&Schwarz HMC8012; serial 029970603; firmware 01.207',
    '# Function: DCV; range [V]: 40; auto range: off; ADC rate: Slow; null: on; null value [V]: 0.000393; trigger: AUTO',
    '# Rows: the mean min and max of the readings in each 2 s of the PC clock and their count; stamped at the start of the interval; none for an interval without a reading',
    `# Logged by Instrument control (FETC? polled; PC clock); started 2026-12-15 ${isoLocal(b.wall(t0), b.time.zone).slice(11, 19)} UTC+01:00`,
    'Time,DCV mean [V],DCV min [V],DCV max [V],count',
  ]);
  assert.equal(head[5], `${isoLocal(b.wall(t0), b.time.zone)},1.5000000000E+00,1.00000000E+00,2.00000000E+00,2`);
  assert.match(texts[1], /\r\nTime,DCI mean \[A\],DCI min \[A\],DCI max \[A\],count\r\n/);
  const ds = parseDelimitedText(texts[1], files[1].name);
  assert.deepEqual(ds.channels.map((c) => [c.name, c.unit]), [['DCI mean', 'A'], ['DCI min', 'A'], ['DCI max', 'A'], ['count', '']]);
  assert.deepEqual(Array.from(ds.channels[3].values as ArrayLike<number>), [1, 1]);
  assert.deepEqual(dsTimes(ds), [b.wall(t0), b.wall(t0 + 4000)]);
  // Names: the same counter as the HMC files; the store lists them as data files.
  assert.deepEqual(parseDataName('HMC8012_029970603_2_avg2s.csv'), { stem: 'HMC8012_029970603', model: 'HMC8012', serial: '029970603', n: 2 });
  assert.deepEqual([dataKind('HMC8012_029970603_7.CSV'), dataKind('HMC8012_029970603_7.csv'), dataKind('HMC8042_029979958_8_avg60s.csv'), dataKind('x.txt')], [
    { format: 'hmc', avgS: 0, everyS: 0 }, { format: 'csv', avgS: 0, everyS: 0 }, { format: 'csv', avgS: 60, everyS: 0 }, null,
  ]);
  await b.end();
});

test('M1 a plan given while a file is open applies at the next stop; the time column is the events file\'s isoLocal, across midnight and a daylight saving change', async () => {
  const b = await bench('2026-12-15T09:30:00.000+01:00');
  const log = new MeterLog(b.store, b.events, ID);
  log.setState(STATE);
  const t0 = b.clock.now();
  log.reading(reading(t0, '1.00000000E+00'));
  assert.equal(log.setPlan(mean(10)), false, 'the open file keeps its plan');
  assert.deepEqual(log.plan, every('hmc'));
  log.reading(reading(t0 + 100, '1.00000000E+00'));
  log.stop(t0 + 200);
  assert.deepEqual(log.plan, mean(10), 'taken at the stop');
  assert.equal(log.setPlan(every('hmc')), true, 'no file and nothing gathered: at once');
  assert.equal(log.setPlan(mean(30)), true);
  log.reading(reading(t0 + 40_000, '1.00000000E+00'));
  assert.equal(log.setPlan(every('csv')), false, 'readings gathered: at the next stop');
  log.stop(t0 + 41_000);
  assert.deepEqual(log.plan, every('csv'));
  // The row time writer against isoLocal: whole days, midnight, both sides of a change of the UTC offset.
  const w = new CsvRowWriter();
  const local = new LocalTime(b.time);
  const dec = new TextDecoder();
  const base = Date.parse('2026-03-29T00:59:59.000Z') - b.time.offsetMs; // 01:59:59 local, then 03:00 summer time
  for (const dt of [0, 999, 1000, 1001, 3_600_000, 86_400_000 - 1, Date.parse('2026-12-31T22:59:59.999Z') - Date.parse('2026-03-29T00:59:59.000Z'), 0.4, 0.6]) {
    local.at(base + dt);
    const n = w.time(local);
    assert.equal(dec.decode(w.bytes.subarray(0, n)), isoLocal(base + dt + b.time.offsetMs, b.time.zone));
  }
  await b.end();
});

test('D70 the mean is written with two more digits than the readings, and plan.ts knows its length', () => {
  for (const [m, s, want] of [
    [1.234567891234, '1.23456789E+00', '1.2345678912E+00'],
    [-5.770119, '-5.77011919E+00', '-5.7701190000E+00'],
    [0.1000123, '+1.0000E-01', '+1.000123E-01'],
    [5.00012, '5.0001', '5.000120'],
    [12, '12', '12.00'],
    [-0.5, '+1.5', '-0.500'],
  ] as const) {
    assert.equal(meanText(m, s), want);
    // The same sign as the sample: the length plan.ts reckons with.
    if (s.startsWith('-') === want.startsWith('-')) assert.equal(meanChars(s), want.length, s);
  }
});
