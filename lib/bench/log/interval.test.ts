// L1 (owner, 2026-12-17): the log plan as a mode (every reading, one reading every x s, the mean over x s) with
// "only when it changes" as an option of every mode and the format its own choice. Plans stored before L1 load
// unchanged; an interval plan reads the instrument once an interval (counted at the simulators); interval and mean on
// change; the headers and the combined file; the size an hour.

import test from 'node:test';
import assert from 'node:assert/strict';

import type { LogFile } from '../../serial/logger/sink';
import { combineFiles, dataHead, type CombineSource } from './combine';
import { MeterLog, SupplyLog } from './instrumentLog';
import { dataKind } from './names';
import { DEFAULT_PLAN, estimateBytesPerHour, KEEP_ROW_MS, type LogPlan, dataTail, planOf, planRefusal, planText, samePlan } from './plan';
import { planFromValue, planValue, PLAN_VALUES, sizeOf, upperBound } from '../view/logPlan';
import { DEFAULT_SETTINGS, instrumentScope, modelScope, parseSettings, planLevels, resolve, serializeSettings, setView } from '../view/settings';
import { bench, dataRows, ENC, meterRig, reading, STATE, supplyRig, ZONE, type Bench } from './testrig';

const ID = { model: 'HMC8012', serial: '029970603', firmware: '01.207' };
const SID = { model: 'HMC8042', serial: '029979958', firmware: '01.303-02.420-03.720' };
const every = (s: number, format: 'hmc' | 'csv' = 'hmc', changes = false): LogPlan => (changes ? { rate: { kind: 'interval', intervalS: s }, format, changes } : { rate: { kind: 'interval', intervalS: s }, format });
const mean = (s: 1 | 2 | 5 | 10 | 30 | 60, changes = false): LogPlan => (changes ? { rate: { kind: 'mean', intervalS: s }, format: 'csv', changes } : { rate: { kind: 'mean', intervalS: s }, format: 'csv' });
const A = '-5.77011919E+00';
const B = '-5.76960134E+00';

/** The rows' times of an HMC meter file, in ms after its first row. */
const rowTimes = (b: Bench, f: LogFile): number[] => {
  const tod = (s: string): number => {
    const [h, m, sec, ms] = s.split(':').map(Number);
    return ((h * 60 + m) * 60 + sec) * 1000 + ms;
  };
  const rows = dataRows(b.text(f)).map((r) => tod(r.split(';').at(-1) as string));
  return rows.map((x) => x - rows[0]);
};
/** Plain CSV rows (no `#` lines, no names line). */
const csvRows = (text: string): string[][] => text.split('\r\n').filter((l) => /^\d{4}-/.test(l)).map((l) => l.split(','));

test('L1 plans stored before L1 load unchanged in meaning; the new interval plans are checked, named and written in words', () => {
  const old: [string, LogPlan, string][] = [
    ['every-hmc', DEFAULT_PLAN, 'rate=every; format=hmc'],
    ['every-csv', { rate: { kind: 'every' }, format: 'csv' }, 'rate=every; format=csv'],
    ['every-hmc-chg', { rate: { kind: 'every' }, format: 'hmc', changes: true }, 'rate=every on change (a row at least every 60 s); format=hmc'],
    ['every-csv-chg', { rate: { kind: 'every' }, format: 'csv', changes: true }, 'rate=every on change (a row at least every 60 s); format=csv'],
    ['mean-10', mean(10), 'rate=mean 10 s; format=csv'],
    ['mean-60', mean(60), 'rate=mean 60 s; format=csv'],
  ];
  for (const [value, plan, text] of old) {
    assert.equal(planRefusal(plan), '', value);
    assert.deepEqual(planOf(plan), plan, value);
    assert.equal(planValue(plan), value);
    assert.deepEqual(planFromValue(value), plan, value);
    assert.equal(planText(plan), text, 'the events file words as before');
    // Stored settings, at every level, come back as the same plan.
    const s = setView(setView(setView(DEFAULT_SETTINGS, instrumentScope('HMC8012:X'), 'plan', plan), modelScope('HMC8042'), 'plan', plan), 'tool', 'plan', plan);
    const back = parseSettings(serializeSettings(s));
    assert.deepEqual(resolve(back, 'plan', [instrumentScope('HMC8012:X')]).value, plan, value);
    assert.deepEqual(planLevels(back), { tool: plan, models: { HMC8042: plan }, keys: { 'HMC8012:X': plan } });
  }
  // The JSON as an older page stored it.
  const json = parseSettings(JSON.stringify({ v: 1, tool: { plan: { rate: { kind: 'mean', intervalS: 30 }, format: 'csv' } } }));
  assert.deepEqual(json.tool.plan, mean(30));
  assert.deepEqual(PLAN_VALUES.slice(0, 4), ['every-hmc', 'every-hmc-chg', 'every-csv', 'every-csv-chg'], 'the list offered is unchanged until L2');
  // New: an interval in either format, on change or not; a mean on change.
  for (const p of [every(0.5), every(1, 'csv'), every(10, 'hmc', true), every(3600, 'csv', true), mean(10, true)]) {
    assert.equal(planRefusal(p), '', planText(p));
    assert.deepEqual(planFromValue(planValue(p)), p);
    const s = setView(DEFAULT_SETTINGS, 'tool', 'plan', p);
    assert.deepEqual(parseSettings(serializeSettings(s)).tool.plan, p);
  }
  for (const s of [0, 0.4, 0.7, 3600.5, 7200, Number.NaN, '10']) assert.match(planRefusal({ rate: { kind: 'interval', intervalS: s }, format: 'hmc' }), /every 0\.5 to 3600 s/, String(s));
  assert.equal(planValue(every(0.5, 'csv', true)), 'interval-0.5-csv-chg');
  assert.equal(planValue(mean(10, true)), 'mean-10-chg');
  assert.equal(planText(every(10)), 'rate=every 10 s; format=hmc');
  assert.equal(planText(every(10, 'csv', true)), 'rate=every 10 s on change (a row at least every 60 s); format=csv');
  assert.equal(planText(mean(10, true)), 'rate=mean 10 s on change (a row at least every 60 s); format=csv');
  assert.ok(!samePlan(every(10), every(5)) && !samePlan(every(10), mean(10)) && samePlan(every(10), planOf(every(10))));
  assert.deepEqual([dataTail(every(10)), dataTail(every(10, 'csv')), dataTail(every(0.5, 'csv'))], ['.CSV', '_every10s.csv', '_every0.5s.csv']);
  assert.deepEqual(dataKind('HMC8012_029970603_4_every0.5s.csv'), { format: 'csv', avgS: 0, everyS: 0.5 });
  assert.ok(upperBound(every(10, 'hmc', true)) && upperBound(mean(10, true)) && !upperBound(every(10)));
});

test('L1 an interval reads the simulated meter once every x s: queries a minute before and after, the rows and the HMC header', async (t) => {
  const b = await bench('2026-12-15T10:00:00.000+01:00');
  const r = meterRig(b);
  await b.clock.run(r.meter.start());
  await b.clock.advance(10_000);
  const lines = (): number => r.sim.log.length;
  let n0 = lines();
  await b.clock.advance(60_000);
  const before = lines() - n0;
  r.log.stop(b.clock.now());
  assert.ok(r.log.setPlan(every(10)));
  r.meter.setEvery(10_000);
  const t0 = b.clock.now();
  await b.clock.advance(5_000);
  n0 = lines();
  await b.clock.advance(60_000);
  const after = lines() - n0;
  const sent = r.sim.log.slice(n0);
  await b.clock.advance(55_000);
  await b.clock.run(r.meter.stop());
  const f = r.log.file as LogFile;
  const text = b.text(f);
  t.diagnostic(`meter lines a minute: every conversion ${before}, every 10 s ${after} (${sent.filter((l) => l === 'FETC?').length} FETC?)`);
  assert.ok(before > 2300, `every conversion: ${before} lines a minute`);
  assert.ok(after >= 40 && after <= 45, `one reading every 10 s with the state every 10 s and the meter's own logging: ${after} lines a minute (${sent.join(' | ')})`);
  assert.equal(sent.filter((l) => l === 'FETC?').length, 6);
  const times = rowTimes(b, f);
  assert.equal(times.length, 12, 'a row every 10 s for 120 s');
  for (let k = 1; k < times.length; k++) assert.ok(Math.abs(times[k] - times[k - 1] - 10_000) < 100, `${times[k] - times[k - 1]} ms apart`);
  assert.ok(Math.abs(r.readings.at(-12)!.t - t0) < 100, 'the first reading comes at once');
  assert.match(text, /#Logging Interval\[s\];10\.000\r\n#Logged By;Instrument control, FETC\? every 10 s, PC clock\r\n/);
  const head = dataHead(f.name, ENC.encode(text));
  assert.deepEqual([head.periodMs, head.keepMs, head.periodText], [10_000, 0, 'read every 10 s']);
  // Back to every conversion.
  await b.clock.run(r.meter.start());
  r.meter.setEvery(0);
  n0 = lines();
  await b.clock.advance(10_000);
  assert.ok(lines() - n0 > 380, 'every conversion again');
  await b.clock.run(r.meter.stop());
  await b.end();
});

test('L1 an interval reads the simulated supply once every x s: queries a minute before and after, the rows and both headers', async (t) => {
  const b = await bench('2026-12-15T10:00:00.000+01:00');
  const r = supplyRig(b);
  r.sim.setMaster(true);
  await b.clock.run(r.supply.start());
  await b.clock.advance(10_000);
  const lines = (): number => r.sim.log.length;
  let n0 = lines();
  await b.clock.advance(60_000);
  const before = lines() - n0;
  r.log.stop(b.clock.now());
  assert.ok(r.log.setPlan(every(10, 'csv')));
  r.supply.setEvery(10_000);
  await b.clock.advance(5_000);
  n0 = lines();
  await b.clock.advance(60_000);
  const after = lines() - n0;
  await b.clock.advance(55_000);
  await b.clock.run(r.supply.stop());
  const f = r.log.file as LogFile;
  const text = b.text(f);
  t.diagnostic(`supply lines a minute: polled every second ${before}, every 10 s ${after}`);
  assert.ok(after * 5 < before, `polled every 10 s: ${after} lines a minute against ${before}`);
  const rows = csvRows(text);
  assert.ok(rows.length >= 11 && rows.length <= 12, `a row every 10 s: ${rows.length}`);
  for (let k = 1; k < rows.length; k++) assert.ok(Math.abs(Date.parse(rows[k][0]) - Date.parse(rows[k - 1][0]) - 10_000) < 200);
  assert.match(f.name, /_every10s\.csv$/);
  assert.match(text, /# Polled every 10 s;.*\r\n# Rows: one reading as sent every 10 s \(the instrument is asked once an interval: an instantaneous reading and not a mean\)\r\n# Logged by Instrument control \(MEAS every 10 s; PC clock\)/);
  assert.deepEqual([dataHead(f.name, ENC.encode(text)).periodMs, dataHead(f.name, ENC.encode(text)).keepMs], [10_000, 0]);
  // The HMC header of a supply's interval.
  const h = new SupplyLog(b.store, b.events, SID, { plan: every(5, 'hmc', true) });
  h.reading({ t: b.clock.now(), v: [5, null], i: [0.1, null], text: ['5.000E+00', '1.0000E-01', null, null], anyLive: true });
  const ht = b.text(h.file as LogFile);
  assert.match(ht, /#Logging Interval\[s\];5\.000\r\n#Logged By;Instrument control, MEAS every 5 s, PC clock, a row only when the reading changes and at least every 60 s\r\n/);
  assert.deepEqual([dataHead('x.CSV', ENC.encode(ht)).periodMs, dataHead('x.CSV', ENC.encode(ht)).keepMs], [5000, KEEP_ROW_MS]);
  h.stop(b.clock.now());
  await b.end();
});

test('L1 an interval on change: a row when it differs, a keep-alive row about every minute, the held reading closes the file; a minute or more writes every reading; readings faster than the plan are thinned', async () => {
  const b = await bench('2026-12-15T10:00:00.000+01:00');
  const log = new MeterLog(b.store, b.events, ID, { plan: every(10, 'hmc', true) });
  log.setState(STATE);
  const t0 = b.clock.now();
  for (let k = 0; k < 15; k++) log.reading(reading(t0 + k * 10_000 + (k % 2) * 30, A)); // 0 … 140 s, with jitter
  log.reading(reading(t0 + 150_000, B));
  log.reading(reading(t0 + 150_200, A)); // the driver read early: thinned
  log.reading(reading(t0 + 160_000, B));
  const f = log.file as LogFile;
  log.stop(t0 + 165_000);
  assert.deepEqual(rowTimes(b, f), [0, 60_000, 120_000, 150_000, 160_000], 'the first, a keep-alive row each minute, the change, and the held reading at the stop');
  assert.equal(log.stats.thinned, 1);
  assert.match(b.text(f), /#Logged By;Instrument control, FETC\? every 10 s, PC clock, a row only when the reading changes and at least every 60 s/);
  const head = dataHead(f.name, ENC.encode(b.text(f)));
  assert.deepEqual([head.periodMs, head.keepMs], [10_000, KEEP_ROW_MS]);
  // A minute or more: every reading is a row.
  const slow = new MeterLog(b.store, b.events, ID, { plan: every(60, 'hmc', true) });
  slow.setState(STATE);
  for (let k = 0; k < 4; k++) slow.reading(reading(t0 + k * 60_000 - (k % 2) * 20, A));
  assert.equal(slow.stats.fileRows, 4);
  slow.stop(t0 + 300_000);
  await b.end();
});

test('L1 a mean on change: a row only when its mean, min and max differ, a keep-alive row each minute, the held row closes the file', async () => {
  const b = await bench('2026-12-15T10:00:00.000+01:00');
  const log = new MeterLog(b.store, b.events, ID, { plan: mean(10, true) });
  log.setState(STATE);
  const now = b.clock.now();
  const t0 = now + 10_000 - (b.wall(now) % 10_000); // on a whole interval of the PC clock
  for (let t = t0; t < t0 + 100_000; t += 200) log.reading(reading(t, A));
  for (let t = t0 + 100_000; t < t0 + 130_000; t += 200) log.reading(reading(t, B));
  const f = log.file as LogFile;
  log.stop(t0 + 130_000);
  const rows = csvRows(b.text(f));
  const at = rows.map((x) => Math.round((Date.parse(x[0]) - b.wall(t0)) / 1000));
  assert.deepEqual(at, [0, 60, 100, 110, 120], 'the first, the keep-alive at 60 s (90 s left out: it stood), the change at 100 s, and at the stop the held row (110 s) and the interval gathered (120 s)');
  assert.deepEqual(rows.map((x) => x[4]), ['50', '50', '50', '50', '50']);
  assert.match(b.text(f), /# Rows: the mean min and max .*; only when the mean min and max differ from the row before; one at least every 60 s while they stay the same; a value stands until the next row\r\n/);
  assert.equal(log.stats.unchanged, 13 - 5);
  await b.end();
});

test('L1 the combined file: a row of an interval file stands 1.5 intervals, and the keep-alive minute more on change', async () => {
  const b = await bench('2026-12-15T10:00:00.000+01:00');
  const log = new MeterLog(b.store, b.events, ID, { plan: every(10, 'csv') });
  log.setState(STATE);
  const now = b.clock.now();
  const t0 = now + 1000 - (b.wall(now) % 1000);
  for (let k = 0; k <= 6; k++) log.reading(reading(t0 + k * 10_000, k < 3 ? A : B));
  log.linkEnded(); // nothing from 60 s to 200 s
  log.reading(reading(t0 + 200_000, A));
  const f = log.file as LogFile;
  log.stop(t0 + 201_000);
  const text = b.text(f);
  assert.match(f.name, /_every10s\.csv$/);
  const head = dataHead(f.name, ENC.encode(text));
  assert.deepEqual([head.periodMs, head.keepMs, head.quantity], [10_000, 0, 'DCV']);
  const src: CombineSource = { name: f.name, blob: new Blob([text]), rows: 8 };
  const chunks: string[] = [];
  await combineFiles([src], { rateMs: 1000, zone: ZONE, write: (bytes) => chunks.push(new TextDecoder().decode(bytes)) });
  const got = new Map(csvRows(chunks.join('')).map((row) => [Math.round((Date.parse(row[0]) - b.wall(t0)) / 1000), row[1]]));
  for (let s = 0; s < 30; s++) assert.equal(got.get(s), A, `${s} s`);
  for (let s = 30; s <= 75; s++) assert.equal(got.get(s), B, `${s} s: the row at 60 s stands 15 s`);
  for (let s = 76; s < 200; s++) assert.equal(got.has(s), false, `${s} s: blank`);
  assert.equal(got.get(200), A);
  assert.match(chunks.join(''), /read every 10 s \(a reading every 10 s\)/);
  await b.end();
});

test('L1 the size an hour: an interval writes one row an interval whatever the instrument\'s rate; on change and a mean on change are upper bounds', () => {
  const m = estimateBytesPerHour('HMC8012', { kind: 'every' }, 'hmc', 5, A);
  assert.equal(estimateBytesPerHour('HMC8012', { kind: 'interval', intervalS: 10 }, 'hmc', 5, A), m / 50);
  assert.equal(estimateBytesPerHour('HMC8012', { kind: 'interval', intervalS: 10 }, 'csv', 5, A), estimateBytesPerHour('HMC8012', { kind: 'every' }, 'csv', 0.1, A));
  assert.equal(estimateBytesPerHour('HMC8042', { kind: 'interval', intervalS: 0.5 }, 'hmc', 1), estimateBytesPerHour('HMC8042', { kind: 'every' }, 'hmc', 2));
  assert.equal(estimateBytesPerHour('HMC8012', { kind: 'interval', intervalS: 10 }, 'hmc', 0), 0, 'nothing known yet');
  const inst = { model: 'HMC8012', plan: DEFAULT_PLAN, estimateBytesPerHour: m, meter: { rate: 'SLOW' }, supply: null };
  assert.ok(Math.abs(sizeOf(inst, every(10)) - m / 50) < 1e-6);
  assert.ok(Math.abs(sizeOf(inst, every(10, 'hmc', true)) - m / 50) < 1e-6, 'on change: at most the same');
  assert.equal(sizeOf(inst, mean(10, true)), sizeOf(inst, mean(10)));
  const supply = { model: 'HMC8042', plan: every(60, 'csv'), estimateBytesPerHour: 3000, meter: null, supply: { anyLive: true } };
  assert.ok(Math.abs(sizeOf(supply, { rate: { kind: 'every' }, format: 'csv' }) - 180_000) < 1e-6, 'a supply polled once a second writes 60 times as much');
});
