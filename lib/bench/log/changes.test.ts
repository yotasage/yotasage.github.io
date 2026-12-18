// BL553: every reading "only when it changes": a row when the reading as sent differs from the row before, one at
// least every KEEP_ROW_MS while it stays the same, the first after a start or the link's end always, the reading held
// back written when the file closes; the headers say so and the combined file lets a row stand that much longer.

import test from 'node:test';
import assert from 'node:assert/strict';

import type { LogFile } from '../../serial/logger/sink';
import type { SupplyReading } from '../drivers/hmc8042';
import { combineFiles, dataHead, type CombineSource } from './combine';
import { MeterLog, SupplyLog } from './instrumentLog';
import { DEFAULT_PLAN, KEEP_ROW_MS, type LogPlan, planOf, planRefusal, planText, samePlan } from './plan';
import { planFromValue, planValue, PLAN_VALUES, sizeOf, upperBound } from '../view/logPlan';
import { DEFAULT_SETTINGS, instrumentScope, parseSettings, resolve, serializeSettings, setView } from '../view/settings';
import { bench, dataRows, ENC, reading, STATE, ZONE, type Bench } from './testrig';

const ID = { model: 'HMC8012', serial: '029970603', firmware: '01.207' };
const SID = { model: 'HMC8042', serial: '029979958', firmware: '01.303-02.420-03.720' };
const chg = (format: 'hmc' | 'csv'): LogPlan => ({ rate: { kind: 'every' }, format, changes: true });
const A = '-5.77011919E+00';
const B = '-5.76960134E+00';
const OVER = '9.90000000E+37';

/** Readings of `text` every `step` ms in [from, to). */
function run(log: MeterLog, from: number, to: number, text: string, step = 200): void {
  for (let t = from; t < to; t += step) log.reading(reading(t, text));
}

/** The rows' times of an HMC meter file, in ms after its first row. */
const rowTimes = (b: Bench, f: LogFile): number[] => {
  const tod = (s: string): number => {
    const [h, m, sec, ms] = s.split(':').map(Number);
    return ((h * 60 + m) * 60 + sec) * 1000 + ms;
  };
  const rows = dataRows(b.text(f)).map((r) => tod(r.split(';').at(-1) as string));
  return rows.map((x) => x - rows[0]);
};

test('BL553 plans: off by default, kept through planOf, samePlan and the page\'s list (L1: with a mean too)', () => {
  assert.equal(planRefusal(chg('hmc')), '');
  assert.equal(planRefusal(chg('csv')), '');
  assert.equal(planRefusal({ rate: { kind: 'mean', intervalS: 10 }, format: 'csv', changes: true }), '', 'L1: an option of every mode');
  assert.match(planRefusal({ rate: { kind: 'every' }, format: 'csv', changes: 'yes' }), /true or false/);
  assert.equal(planRefusal({ rate: { kind: 'mean', intervalS: 10 }, format: 'csv', changes: false }), '');
  assert.deepEqual(planOf(chg('hmc')), chg('hmc'));
  assert.deepEqual(planOf({ rate: { kind: 'every' }, format: 'hmc', changes: false }), DEFAULT_PLAN, 'an older plan or false is the plan of every reading');
  assert.ok(!samePlan(chg('hmc'), DEFAULT_PLAN));
  assert.ok(samePlan({ rate: { kind: 'every' }, format: 'hmc', changes: false }, DEFAULT_PLAN));
  assert.equal(planText(chg('csv')), 'rate=every on change (a row at least every 60 s); format=csv');
  assert.equal(planText(DEFAULT_PLAN), 'rate=every; format=hmc');
  for (const v of PLAN_VALUES) assert.equal(planValue(planFromValue(v) as LogPlan), v);
  assert.equal(planValue(chg('hmc')), 'every-hmc-chg');
  assert.equal(PLAN_VALUES.length, 10);
  assert.ok(upperBound(chg('csv')) && !upperBound(DEFAULT_PLAN));
  // Stored settings: an on-change plan is kept; an older one (no `changes`) loads as before.
  const s = setView(DEFAULT_SETTINGS, instrumentScope('HMC8042:X'), 'plan', chg('csv'));
  assert.deepEqual(resolve(parseSettings(serializeSettings(s)), 'plan', [instrumentScope('HMC8042:X')]).value, chg('csv'));
  const old = parseSettings(JSON.stringify({ v: 1, tool: { plan: { rate: { kind: 'every' }, format: 'csv' } } }));
  assert.deepEqual(old.tool.plan, { rate: { kind: 'every' }, format: 'csv' });
  const inst = { model: 'HMC8012', plan: DEFAULT_PLAN, estimateBytesPerHour: 1e6, meter: { rate: 'SLOW' }, supply: null };
  assert.equal(sizeOf(inst, chg('hmc')), 1e6, 'the size an hour of every reading, an upper bound');
});

test('BL553 a meter: a steady reading writes one row and a keep-alive row every 60 s; a change, a flag and the link\'s end write at once; the reading held back closes the file', async () => {
  const b = await bench('2026-12-15T10:00:00.000+01:00');
  const log = new MeterLog(b.store, b.events, ID, { plan: chg('hmc') });
  log.setState(STATE);
  const t0 = b.clock.now();
  run(log, t0, t0 + 150_000, A); // 750 readings of one value
  const f = log.file as LogFile;
  assert.deepEqual(rowTimes(b, f), [0, 60_000, 120_000], 'the first, then one a minute');
  assert.equal(log.stats.unchanged, 747);
  run(log, t0 + 150_000, t0 + 151_000, B); // a change: a row at once, then held
  run(log, t0 + 151_000, t0 + 152_000, OVER); // over range: the text (and its flag) differs
  run(log, t0 + 152_000, t0 + 153_000, OVER);
  run(log, t0 + 153_000, t0 + 154_000, B);
  assert.deepEqual(rowTimes(b, f).slice(3), [150_000, 151_000, 153_000]);
  log.linkEnded(); // lost: the held reading (153.8 s) is written, the next is written whatever it is
  run(log, t0 + 200_000, t0 + 201_000, B);
  assert.deepEqual(rowTimes(b, f).slice(6), [153_800, 200_000]);
  log.stop(t0 + 201_000);
  assert.deepEqual(rowTimes(b, f).slice(8), [200_800], 'the reading held back is the closing row');
  const rows = dataRows(b.text(f));
  assert.equal(rows[4], ';Overrange;10:02:31:000');
  assert.match(b.text(f), /\r\n#Logged By;Instrument control, FETC\? polled, PC clock, a row only when the reading changes and at least every 60 s\r\n/);
  assert.match(b.eventsText(), /\tfile\tname=HMC8012_029970603_1\.CSV; reason=start; rate=every on change \(a row at least every 60 s\); format=hmc\n/);
  // A new start writes its first reading although it is the same.
  run(log, t0 + 300_000, t0 + 300_400, B);
  assert.equal((log.file as LogFile).records, 1);
  // A change of settings writes the held reading under the old header, then the new file's first.
  log.setState({ ...STATE, settingsKey: 'VOLT|40|FAST', rate: 'FAST' });
  run(log, t0 + 300_400, t0 + 300_600, B);
  await b.idle();
  const names = b.store.list().filter((x) => x.kind === 'data').map((x) => [x.name, x.rows]);
  assert.deepEqual(names.slice(1), [['HMC8012_029970603_2.CSV', 2], ['HMC8012_029970603_3.CSV', 1]]);
  await b.end();
});

test('BL553 plain CSV: the header says the rule; the plan of every reading is unchanged', async () => {
  const b = await bench('2026-12-15T10:00:00.000+01:00');
  const log = new MeterLog(b.store, b.events, ID, { plan: chg('csv') });
  log.setState(STATE);
  const t0 = b.clock.now();
  run(log, t0, t0 + 61_000, A);
  const text = b.text(log.file as LogFile);
  assert.match(text, /\r\n# Rows: every reading as sent that differs from the row before; one at least every 60 s while it stays the same; a value stands until the next row\r\n/);
  assert.equal(text.split('\r\n').filter((l) => /^\d{4}-/.test(l)).length, 2);
  const every = new MeterLog(b.store, b.events, { ...ID, serial: '1' }, { plan: { rate: { kind: 'every' }, format: 'csv' } });
  every.setState(STATE);
  run(every, t0, t0 + 2000, A);
  await b.idle();
  assert.match(b.text(every.file as LogFile), /\r\n# Rows: every reading as sent\r\n/);
  assert.equal((every.file as LogFile).records, 10);
  await b.end();
});

test('BL553 a supply: any channel\'s value or output state is a change; all off writes the held reading, and on again writes at once', async () => {
  const b = await bench('2026-12-15T10:00:00.000+01:00');
  const log = new SupplyLog(b.store, b.events, SID, { plan: chg('hmc') });
  const t0 = b.clock.now();
  const r = (t: number, text: (string | null)[], anyLive = true): SupplyReading => ({ t, v: [null, null], i: [null, null], text: text as SupplyReading['text'], anyLive });
  const on = ['5.000E+00', '1.0000E-01', null, null];
  for (let k = 0; k < 70; k++) log.reading(r(t0 + k * 1000, on)); // 70 s steady: rows at 0 and 60 s
  log.reading(r(t0 + 70_000, ['5.000E+00', '1.0001E-01', null, null])); // I1 changed
  log.reading(r(t0 + 71_000, ['5.000E+00', '1.0001E-01', '1.200E+01', '5.0000E-02'])); // channel 2 on
  log.reading(r(t0 + 72_000, ['5.000E+00', '1.0001E-01', '1.200E+01', '5.0000E-02']));
  log.reading(r(t0 + 73_000, [null, null, null, null], false)); // all off: the held one (72 s) written
  log.reading(r(t0 + 80_000, ['5.000E+00', '1.0001E-01', '1.200E+01', '5.0000E-02'])); // on again: written
  const rows = dataRows(b.text(log.file as LogFile)).map((x) => x.split(';').slice(0, 4).join(';'));
  assert.deepEqual(rows, [
    '5.000E+00;1.0000E-01;;', '5.000E+00;1.0000E-01;;', '5.000E+00;1.0001E-01;;', '5.000E+00;1.0001E-01;1.200E+01;5.0000E-02',
    '5.000E+00;1.0001E-01;1.200E+01;5.0000E-02', '5.000E+00;1.0001E-01;1.200E+01;5.0000E-02',
  ]);
  assert.equal(log.stats.unchanged, 68);
  assert.match(b.text(log.file as LogFile), /#Logged By;Instrument control, MEAS polled, PC clock, a row only when the reading changes and at least every 60 s\r\n/);
  await b.end();
});

test('BL553 the combined file: a steady value stands between the rows of an on-change file and blanks after a lost link', async () => {
  const b = await bench('2026-12-15T10:00:00.000+01:00');
  const log = new MeterLog(b.store, b.events, ID, { plan: chg('hmc') });
  log.setState(STATE); // SLOW: a reading every 200 ms
  const now = b.clock.now();
  const t0 = now + 1000 - (b.wall(now) % 1000); // on a whole second of the PC clock
  run(log, t0, t0 + 90_000, A);
  run(log, t0 + 90_000, t0 + 100_000, B);
  log.linkEnded(); // lost at 100 s; back at 300 s
  run(log, t0 + 300_000, t0 + 310_000, B);
  const f = log.file as LogFile;
  log.stop(t0 + 310_000);
  assert.deepEqual(rowTimes(b, f), [0, 60_000, 90_000, 99_800, 300_000, 309_800]);
  const text = b.text(f);
  assert.equal(dataHead(f.name, ENC.encode(text)).keepMs, KEEP_ROW_MS);
  const src: CombineSource = { name: f.name, blob: new Blob([text]), rows: 6 };
  const chunks: string[] = [];
  const res = await combineFiles([src], { rateMs: 1000, zone: ZONE, write: (bytes) => chunks.push(new TextDecoder().decode(bytes)) });
  const body = chunks.join('').split('\r\n').filter((l) => /^\d{4}-/.test(l)).map((l) => l.split(','));
  const sec = (row: string[]): number => Math.round((Date.parse(row[0]) - b.wall(t0)) / 1000);
  const got = new Map(body.map((row) => [sec(row), row[1]]));
  for (let s = 0; s < 90; s++) assert.equal(got.get(s), A, `${s} s: A stands between the rows at 0, 60 and 90 s`);
  for (let s = 90; s <= 160; s++) assert.equal(got.get(s), B, `${s} s: B stands up to 60 s + 1.5 periods after its last row (99.8 s)`);
  for (let s = 161; s < 300; s++) assert.equal(got.has(s), false, `${s} s: the lost link is blank (no row)`);
  for (let s = 300; s < 310; s++) assert.equal(got.get(s), B, `${s} s`);
  assert.equal(res.rows, 90 + 71 + 10);
  assert.match(chunks.join(''), /ADC rate Slow \(a reading every 0\.2 s; a row only when it changed and at least every 60 s so a row stands 60 s more\)/);
  // A file of every reading keeps its bound of 1.5 periods.
  const every = text.replace(', a row only when the reading changes and at least every 60 s', '');
  assert.equal(dataHead(f.name, ENC.encode(every)).keepMs, 0);
  await b.end();
});
