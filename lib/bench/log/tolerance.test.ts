// BL557: the tolerance of "only when it changes", absolute and relative, by numpy's isclose rule (|new − last row| <=
// abs + rel × |last row| is the same). Both 0 (and every older plan) compares the text as sent exactly, as BL553 did; a
// flag or an output state that changes always counts; a supply compares U1, I1, U2, I2 each, a mean its mean, min and
// max. The reading held back is written as it was taken; the headers and the combined file say the tolerance.

import test from 'node:test';
import assert from 'node:assert/strict';

import type { LogFile } from '../../serial/logger/sink';
import type { SupplyReading } from '../drivers/hmc8042';
import { combineFiles, dataHead, type CombineSource } from './combine';
import { MeterLog, SupplyLog } from './instrumentLog';
import { DEFAULT_PLAN, type LogPlan, planOf, planRefusal, planText, samePlan, sameValue, type Tolerance, toleranceOf, withinTolerance } from './plan';
import { planFromValue, planValue, sizeOf, upperBound } from '../view/logPlan';
import { parseTolAbs, parseTolRel, planSummary, tolOf, withChanges, withMode, withTolerance } from '../view/planMode';
import { DEFAULT_SETTINGS, instrumentScope, parseSettings, resolve, serializeSettings, setView } from '../view/settings';
import * as b2 from '../../ui/i18n/benchB2';
import * as words from '../../ui/i18n/benchPlan';
import { bench, dataRows, ENC, reading, STATE, ZONE } from './testrig';

const ID = { model: 'HMC8012', serial: '029970603', firmware: '01.207' };
const SID = { model: 'HMC8042', serial: '029979958', firmware: '01.303-02.420-03.720' };
const tolPlan = (abs: number, relPct: number, format: 'hmc' | 'csv' = 'hmc'): LogPlan => ({ rate: { kind: 'every' }, format, changes: true, tolerance: { abs, relPct } });
const OVER = '9.90000000E+37';

const say = (table: Record<string, string>) => (key: string, vars: Record<string, string> = {}): string => {
  const w = table[key];
  assert.ok(w !== undefined, `no word ${key}`);
  return w.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? `{${k}}`);
};

test('BL557 the rule is numpy\'s isclose: within the absolute, the relative, and their sum; exactly at the tolerance is the same', () => {
  const abs: Tolerance = { abs: 0.005, relPct: 0 };
  assert.ok(withinTolerance(5.004, 5, abs) && withinTolerance(4.996, 5, abs));
  assert.ok(!withinTolerance(5.006, 5, abs) && !withinTolerance(4.994, 5, abs));
  assert.ok(withinTolerance(1.5, 1, { abs: 0.5, relPct: 0 }), 'at the tolerance (exact in binary) is the same');
  const rel: Tolerance = { abs: 0, relPct: 0.1 }; // 0.1 % of the last row: 0.005 of 5
  assert.ok(withinTolerance(5.004, 5, rel) && !withinTolerance(5.006, 5, rel));
  assert.ok(withinTolerance(-5.004, -5, rel) && !withinTolerance(-5.006, -5, rel), 'of |last row|');
  assert.ok(!withinTolerance(0.0001, 0, rel), 'nothing is relatively close to 0 but 0');
  const both: Tolerance = { abs: 0.003, relPct: 0.04 }; // 0.003 + 0.002 at 5
  assert.ok(withinTolerance(5.0049, 5, both), 'beyond each part alone, within their sum');
  assert.ok(!withinTolerance(5.0051, 5, both));
  // As text: 0 and 0 (null) is the exact compare of BL553; a number with no number never.
  assert.ok(!sameValue('1.0', '1.00', null) && sameValue('1.0', '1.0', null));
  assert.ok(sameValue('1.0', '1.00', { abs: 0, relPct: 1e-9 }));
  assert.ok(!sameValue('', '5.0', abs) && !sameValue(null, '5.0', abs) && sameValue(null, null, abs) && sameValue('', '', abs));
  assert.ok(!sameValue(OVER, '5.0', { abs: 1e9, relPct: 100 }), 'an over range is no number, even within any tolerance');
});

test('BL557 plans: the tolerance is checked, kept only with "only when it changes" and above 0, named, said, and stored; older plans load as before', () => {
  assert.equal(planRefusal(tolPlan(0.001, 0.1)), '');
  assert.match(planRefusal(tolPlan(-1, 0)), /absolute tolerance/);
  assert.match(planRefusal(tolPlan(Number.NaN, 0)), /absolute tolerance/);
  assert.match(planRefusal(tolPlan(0, 101)), /relative tolerance/);
  assert.match(planRefusal({ rate: { kind: 'every' }, format: 'hmc', changes: true, tolerance: 5 }), /absolute and a relative/);
  assert.deepEqual(planOf(tolPlan(0.001, 0.1)), tolPlan(0.001, 0.1));
  assert.deepEqual(planOf(tolPlan(0, 0)), { rate: { kind: 'every' }, format: 'hmc', changes: true }, 'both 0: the exact compare, the field left out');
  assert.deepEqual(planOf({ rate: { kind: 'every' }, format: 'hmc', tolerance: { abs: 1, relPct: 0 } }), DEFAULT_PLAN, 'no tolerance without "only when it changes"');
  assert.equal(toleranceOf(tolPlan(0, 0)), null);
  assert.ok(samePlan(tolPlan(0, 0), { rate: { kind: 'every' }, format: 'hmc', changes: true }));
  assert.ok(!samePlan(tolPlan(0.001, 0), tolPlan(0.002, 0)) && !samePlan(tolPlan(0, 0.1), tolPlan(0, 0.2)) && samePlan(tolPlan(1, 2), tolPlan(1, 2)));
  assert.equal(planText(tolPlan(0.001, 0.1)), 'rate=every on change (tolerance 0.001 in the reading\'s unit + 0.1 % of the last row) (a row at least every 60 s); format=hmc');
  assert.equal(planText({ rate: { kind: 'every' }, format: 'hmc', changes: true }), 'rate=every on change (a row at least every 60 s); format=hmc', 'unchanged without one');
  assert.equal(planValue(tolPlan(0.001, 0.1)), 'every-hmc-chg-tol0.001_0.1');
  for (const p of [tolPlan(0.001, 0.1), tolPlan(1e-7, 0, 'csv'), tolPlan(0, 2.5), { ...tolPlan(0.01, 0), rate: { kind: 'mean', intervalS: 10 }, format: 'csv' } as LogPlan]) {
    assert.deepEqual(planFromValue(planValue(p)), p, planValue(p));
  }
  assert.equal(planFromValue('every-hmc-chg-tol0_0'), undefined);
  assert.equal(planFromValue('every-hmc-tol0.1_0'), undefined, 'only after -chg');
  assert.deepEqual(planFromValue('every-hmc-chg'), { rate: { kind: 'every' }, format: 'hmc', changes: true });
  // Stored settings keep it; a plan stored before BL557 loads unchanged.
  const s = setView(DEFAULT_SETTINGS, instrumentScope('HMC8012:X'), 'plan', tolPlan(0.001, 0.1));
  assert.deepEqual(resolve(parseSettings(serializeSettings(s)), 'plan', [instrumentScope('HMC8012:X')]).value, tolPlan(0.001, 0.1));
  const old = parseSettings(JSON.stringify({ v: 1, tool: { plan: { rate: { kind: 'every' }, format: 'csv', changes: true } } }));
  assert.deepEqual(old.tool.plan, { rate: { kind: 'every' }, format: 'csv', changes: true });
  assert.ok(upperBound(tolPlan(0.001, 0)));
  const inst = { model: 'HMC8012', plan: DEFAULT_PLAN, estimateBytesPerHour: 1e6, meter: { rate: 'SLOW' }, supply: null };
  assert.equal(sizeOf(inst, tolPlan(0.001, 0)), 1e6, 'an upper bound, as every reading');
});

test('BL557 the page: the tolerance fields, kept through a mode change, dropped with the box; typed numbers; the line in words', () => {
  const chg: LogPlan = { rate: { kind: 'every' }, format: 'hmc', changes: true };
  assert.deepEqual(withTolerance(chg, { abs: 0.001 }), tolPlan(0.001, 0));
  assert.deepEqual(withTolerance(withTolerance(chg, { abs: 0.001 }), { relPct: 0.1 }), tolPlan(0.001, 0.1));
  assert.deepEqual(withTolerance(tolPlan(0.001, 0), { abs: 0 }), chg, 'both 0: the field left out');
  assert.deepEqual(withTolerance(DEFAULT_PLAN, { abs: 1 }), DEFAULT_PLAN, 'only with the box');
  assert.deepEqual(tolOf(chg), { abs: 0, relPct: 0 });
  assert.deepEqual(withMode(tolPlan(0.001, 0.1), 'interval'), { rate: { kind: 'interval', intervalS: 10 }, format: 'hmc', changes: true, tolerance: { abs: 0.001, relPct: 0.1 } });
  assert.deepEqual(withChanges(tolPlan(0.001, 0.1), false), DEFAULT_PLAN);
  assert.deepEqual(withChanges(tolPlan(0.001, 0.1), true), tolPlan(0.001, 0.1));
  assert.equal(parseTolAbs('0.001'), 0.001);
  assert.equal(parseTolAbs('0,001'), 0.001);
  assert.equal(parseTolAbs(' 1e-3 '), 0.001);
  assert.equal(parseTolAbs(''), 0);
  assert.equal(parseTolAbs('-1'), null);
  assert.equal(parseTolAbs('abc'), null);
  assert.equal(parseTolAbs('.'), null);
  assert.equal(parseTolAbs('1 V'), null);
  assert.equal(parseTolRel('0.1 %'), 0.1);
  assert.equal(parseTolRel('2,5'), 2.5);
  assert.equal(parseTolRel('101'), null);
  const t = say({ ...b2.en, ...words.en });
  const nb = say({ ...b2.nb, ...words.nb });
  assert.equal(planSummary(tolPlan(0.001, 0.1), t, 'V'), 'Every reading, HMC format, only when it changes by more than 0.001\u00a0V + 0.1\u00a0%');
  assert.equal(planSummary(tolPlan(0.001, 0), t), 'Every reading, HMC format, only when it changes by more than 0.001');
  assert.equal(planSummary(tolPlan(0, 0.5), nb), 'Hver måling, HMC-format, bare når den endrer seg med mer enn 0,5\u00a0%');
  assert.equal(planSummary(chg, t), 'Every reading, HMC format, only when it changes');
});

test('BL557 a meter: within the tolerance is held, beyond it a row; an over range always counts; the held reading closes the file as it was taken', async () => {
  const b = await bench('2026-12-15T10:00:00.000+01:00');
  const log = new MeterLog(b.store, b.events, ID, { plan: tolPlan(0.001, 0) });
  log.setState(STATE);
  const t0 = b.clock.now();
  const texts = ['-5.77011919E+00', '-5.77061919E+00', '-5.76901919E+00', OVER, OVER, '-5.76901919E+00', '-5.76951919E+00'];
  texts.forEach((x, k) => log.reading(reading(t0 + k * 200, x)));
  const f = log.file as LogFile;
  log.stop(t0 + 1400);
  const rows = dataRows(b.text(f)).map((r) => r.split(';').slice(0, 2).join(';'));
  assert.deepEqual(rows, ['-5.77011919E+00;', '-5.76901919E+00;', ';Overrange', '-5.76901919E+00;', '-5.76951919E+00;'], '0.5 mV held, 1.1 mV a row, the over range a row (its repeat held), back a row, the held one closes');
  assert.equal(log.stats.unchanged, 2);
  assert.match(b.text(f), /\r\n#Logged By;Instrument control, FETC\? polled, PC clock, a row only when the reading changes \(tolerance 0\.001 in the reading's unit \+ 0 % of the last row\) and at least every 60 s\r\n/);
  assert.match(b.eventsText(), /reason=start; rate=every on change \(tolerance 0\.001 in the reading's unit \+ 0 % of the last row\) \(a row at least every 60 s\); format=hmc\n/);
  await b.end();
});

test('BL557 a meter: relative, both (their sum), zero (the exact text) and the keep-alive row while it drifts within', async () => {
  const b = await bench('2026-12-15T10:00:00.000+01:00');
  const t0 = b.clock.now();
  const rowsOf = async (plan: LogPlan, texts: readonly string[], serial: string): Promise<string[]> => {
    await b.idle(); // the journal attaches one file at a time
    const log = new MeterLog(b.store, b.events, { ...ID, serial }, { plan });
    log.setState(STATE);
    texts.forEach((x, k) => log.reading(reading(t0 + k * 200, x)));
    const f = log.file as LogFile;
    log.stop(t0 + texts.length * 200);
    await b.idle();
    return dataRows(b.text(f)).map((r) => r.split(';')[0]);
  };
  // 0.5 mV and then 0.7 mV from the first row, at 5.77 V.
  const drift = ['-5.77011919E+00', '-5.77061919E+00', '-5.77081919E+00'];
  assert.deepEqual(await rowsOf(tolPlan(0, 0.01), drift, 'r'), ['-5.77011919E+00', '-5.77081919E+00'], '0.01 % is 0.577 mV');
  assert.deepEqual(await rowsOf(tolPlan(0.0003, 0.005), drift, 'b'), ['-5.77011919E+00', '-5.77081919E+00'], '0.3 mV + 0.289 mV: 0.5 mV within, beyond each alone');
  assert.deepEqual(await rowsOf(tolPlan(0.0003, 0), drift, 'a'), drift, '0.3 mV alone: each is a row');
  assert.deepEqual(await rowsOf({ rate: { kind: 'every' }, format: 'hmc', changes: true }, ['-5.77011919E+00', '-5.7701191900E+00', '-5.77011919E+00'], 'z'),
    ['-5.77011919E+00', '-5.7701191900E+00', '-5.77011919E+00'], 'no tolerance: the text as sent, as BL553');
  // A slow drift within the tolerance: one row a minute (the reading of that moment), as for a steady value.
  await b.idle();
  const log = new MeterLog(b.store, b.events, { ...ID, serial: 'k' }, { plan: tolPlan(0.001, 0) });
  log.setState(STATE);
  for (let k = 0; k < 650; k++) log.reading(reading(t0 + k * 200, `-5.770${String(k % 10)}0000E+00`));
  const f = log.file as LogFile;
  assert.equal(f.records, 3, 'the first, then at 60 s and 120 s');
  await b.end();
});

test('BL557 a supply: each of U1, I1, U2, I2 within the tolerance; an output on or off always counts; the held reading closes as taken', async () => {
  const b = await bench('2026-12-15T10:00:00.000+01:00');
  const log = new SupplyLog(b.store, b.events, SID, { plan: tolPlan(0.01, 0) });
  const t0 = b.clock.now();
  const r = (t: number, text: (string | null)[], anyLive = true): SupplyReading => ({ t, v: [null, null], i: [null, null], text: text as SupplyReading['text'], anyLive });
  log.reading(r(t0, ['5.000E+00', '1.0000E-01', null, null]));
  log.reading(r(t0 + 1000, ['5.005E+00', '1.0400E-01', null, null])); // within 10 mV and 10 mA: held
  log.reading(r(t0 + 2000, ['5.005E+00', '1.1200E-01', null, null])); // I1 12 mA from the row: a row
  log.reading(r(t0 + 3000, ['5.005E+00', '1.1200E-01', '0.000E+00', '0.0000E+00'])); // channel 2 on: a row
  log.reading(r(t0 + 4000, ['5.009E+00', '1.1300E-01', '0.004E+00', '0.0000E+00'])); // within: held
  log.reading(r(t0 + 5000, [null, null, null, null], false)); // all off: the held one written as taken
  const rows = dataRows(b.text(log.file as LogFile)).map((x) => x.split(';').slice(0, 4).join(';'));
  assert.deepEqual(rows, ['5.000E+00;1.0000E-01;;', '5.005E+00;1.1200E-01;;', '5.005E+00;1.1200E-01;0.000E+00;0.0000E+00', '5.009E+00;1.1300E-01;0.004E+00;0.0000E+00']);
  assert.match(b.text(log.file as LogFile), /#Logged By;Instrument control, MEAS polled, PC clock, a row only when the reading changes \(tolerance 0\.01 in the reading's unit \+ 0 % of the last row\) and at least every 60 s\r\n/);
  await b.end();
});

test('BL557 a mean on change: its mean, min and max each within the tolerance is held; the CSV header says it', async () => {
  const b = await bench('2026-12-15T10:00:00.000+01:00');
  const plan: LogPlan = { rate: { kind: 'mean', intervalS: 10 }, format: 'csv', changes: true, tolerance: { abs: 0.001, relPct: 0 } };
  const log = new MeterLog(b.store, b.events, ID, { plan });
  log.setState(STATE);
  const now = b.clock.now();
  const t0 = now + 10_000 - (b.wall(now) % 10_000);
  const A = '-5.77011919E+00';
  const A2 = '-5.77061919E+00'; // 0.5 mV
  const C = '-5.76801919E+00'; // 2.1 mV
  const C2 = '-5.76601919E+00'; // 2 mV above C: in the max of one interval only
  for (let t = t0; t < t0 + 10_000; t += 200) log.reading(reading(t, A));
  for (let t = t0 + 10_000; t < t0 + 20_000; t += 200) log.reading(reading(t, A2));
  for (let t = t0 + 20_000; t < t0 + 30_000; t += 200) log.reading(reading(t, C));
  for (let t = t0 + 30_000; t < t0 + 40_000; t += 200) log.reading(reading(t, t === t0 + 30_000 ? C2 : C));
  for (let t = t0 + 40_000; t < t0 + 50_000; t += 200) log.reading(reading(t, C));
  for (let t = t0 + 50_000; t < t0 + 60_000; t += 200) log.reading(reading(t, C));
  const f = log.file as LogFile;
  log.stop(t0 + 60_000);
  const lines = b.text(f).split('\r\n');
  const at = lines.filter((l) => /^\d{4}-/.test(l)).map((l) => Math.round((Date.parse(l.split(',')[0]) - b.wall(t0)) / 1000));
  assert.deepEqual(at, [0, 20, 30, 40, 50], '10 s within (held, then dropped by the change at 20 s); 30 s its max beyond; 40 s back; 50 s gathered at the stop');
  assert.ok(lines.some((l) => /^# Rows: the mean min and max .*; only when the mean min and max differ from the row before \(tolerance 0\.001 in the reading's unit \+ 0 % of the last row\); one at least every 60 s/.test(l)));
  await b.end();
});

test('BL557 the combined file reads the tolerance from the header and says it; its bounds are those of BL553', async () => {
  const b = await bench('2026-12-15T10:00:00.000+01:00');
  for (const format of ['hmc', 'csv'] as const) {
    await b.idle();
    const log = new MeterLog(b.store, b.events, { ...ID, serial: format }, { plan: tolPlan(0.001, 0.1, format) });
    log.setState(STATE);
    const t0 = b.clock.now();
    for (let k = 0; k < 20; k++) log.reading(reading(t0 + k * 200, '-5.77011919E+00'));
    const f = log.file as LogFile;
    log.stop(t0 + 4000);
    const text = b.text(f);
    const head = dataHead(f.name, ENC.encode(text));
    assert.equal(head.keepMs, 60_000, format);
    assert.equal(head.tol, '0.001 in the column\'s unit + 0.1 %', format);
    const chunks: string[] = [];
    const src: CombineSource = { name: f.name, blob: new Blob([text]), rows: f.records };
    await combineFiles([src], { rateMs: 1000, zone: ZONE, write: (bytes) => chunks.push(new TextDecoder().decode(bytes)) });
    assert.match(chunks.join(''), /a row only when it changed by more than 0\.001 in the column's unit \+ 0\.1 % of the last row and at least every 60 s so a row stands 60 s more/, format);
  }
  // A file without one has none.
  await b.idle();
  const plain = new MeterLog(b.store, b.events, { ...ID, serial: 'p' }, { plan: { rate: { kind: 'every' }, format: 'hmc', changes: true } });
  plain.setState(STATE);
  plain.reading(reading(b.clock.now(), '-5.77011919E+00'));
  assert.equal(dataHead((plain.file as LogFile).name, ENC.encode(b.text(plain.file as LogFile))).tol, undefined);
  await b.end();
});
