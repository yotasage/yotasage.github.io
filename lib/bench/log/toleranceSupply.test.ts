// BL557, supplies: a supply's absolute tolerance is set apart for its voltages (`absV`, V) and its currents (`absA`,
// A); either one absent falls back to `abs`, so a plan stored with one absolute (before the per-quantity fields)
// behaves as it did. A meter keeps its one absolute in its reading's unit and ignores a supply's parts. The headers,
// the events file and the combined file say a supply's tolerance in V and A; plan values keep the parts.

import test from 'node:test';
import assert from 'node:assert/strict';

import type { LogFile } from '../../serial/logger/sink';
import type { SupplyReading } from '../drivers/hmc8042';
import { combineFiles, dataHead, type CombineSource } from './combine';
import { MeterLog, SupplyLog } from './instrumentLog';
import { absFor, type LogPlan, planOf, planRefusal, planText, samePlan, type Tolerance, TOLERANCE_RE, tolFor, toleranceOf, toleranceWords } from './plan';
import { planFromValue, planValue } from '../view/logPlan';
import { planSummary, tolOf, withSupplyTolerance, withTolerance } from '../view/planMode';
import * as b2 from '../../ui/i18n/benchB2';
import * as words from '../../ui/i18n/benchPlan';
import { bench, dataRows, ENC, reading, STATE, ZONE } from './testrig';

const ID = { model: 'HMC8012', serial: '029970603', firmware: '01.207' };
const SID = { model: 'HMC8042', serial: '029979958', firmware: '01.303-02.420-03.720' };
const plan = (tolerance: Tolerance, format: 'hmc' | 'csv' = 'hmc'): LogPlan => ({ rate: { kind: 'every' }, format, changes: true, tolerance });
const r = (t: number, text: (string | null)[], anyLive = true): SupplyReading => ({ t, v: [null, null], i: [null, null], text: text as SupplyReading['text'], anyLive });

const say = (table: Record<string, string>) => (key: string, vars: Record<string, string> = {}): string => {
  const w = table[key];
  assert.ok(w !== undefined, `no word ${key}`);
  return w.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? `{${k}}`);
};

/** The rows (U1;I1;U2;I2) a supply log writes for `texts`, one a second, and its file's text. */
async function supplyRows(tol: Tolerance, texts: readonly (string | null)[][], serial: string, format: 'hmc' | 'csv' = 'hmc'): Promise<{ rows: string[]; text: string; events: string; name: string }> {
  const b = await bench('2026-12-15T10:00:00.000+01:00');
  const log = new SupplyLog(b.store, b.events, { ...SID, serial }, { plan: plan(tol, format) });
  const t0 = b.clock.now();
  texts.forEach((x, k) => log.reading(r(t0 + k * 1000, x)));
  const f = log.file as LogFile;
  log.stop(t0 + texts.length * 1000);
  const text = b.text(f);
  const rows = format === 'csv' ? text.split('\r\n').filter((l) => /^\d{4}-/.test(l)).map((x) => x.split(',').slice(1, 5).join(';')) : dataRows(text).map((x) => x.split(';').slice(0, 4).join(';'));
  const events = b.eventsText();
  await b.end();
  return { rows, text, events, name: f.name };
}

test('BL557 supplies: the parts fall back to abs; a meter uses abs only; a quantity with all 0 compares exactly', () => {
  const old: Tolerance = { abs: 0.01, relPct: 0 };
  assert.equal(absFor(old, 'V'), 0.01);
  assert.equal(absFor(old, 'A'), 0.01, 'a plan stored with one absolute: both quantities, as before');
  const both: Tolerance = { abs: 0.5, relPct: 0.1, absV: 0.01, absA: 0.005 };
  assert.deepEqual([absFor(both, ''), absFor(both, 'V'), absFor(both, 'A')], [0.5, 0.01, 0.005]);
  assert.deepEqual(tolFor({ abs: 0, relPct: 0, absV: 0.01 }, ''), null, 'a meter with only a supply\'s parts: exact');
  assert.deepEqual(tolFor({ abs: 0, relPct: 0, absV: 0.01 }, 'A'), null, 'a current with no part: exact');
  assert.deepEqual(tolFor({ abs: 0, relPct: 0, absV: 0.01 }, 'V'), { abs: 0.01, relPct: 0 });
  assert.deepEqual(tolFor({ abs: 0, relPct: 0.2, absA: 0.005 }, 'V'), { abs: 0, relPct: 0.2 }, 'the relative applies to both');
});

test('BL557 supplies: plans check, keep, compare, name and parse a supply\'s parts; older values read as before', () => {
  const p = plan({ abs: 0, relPct: 0.1, absV: 0.01, absA: 0.005 });
  assert.equal(planRefusal(p), '');
  assert.match(planRefusal(plan({ abs: 0, relPct: 0, absV: -1 })), /voltage tolerance/);
  assert.match(planRefusal(plan({ abs: 0, relPct: 0, absA: Number.POSITIVE_INFINITY })), /current tolerance/);
  assert.deepEqual(planOf(p), p);
  assert.deepEqual(planOf(plan({ abs: 0, relPct: 0, absA: 0.005 })), plan({ abs: 0, relPct: 0, absA: 0.005 }), 'one part alone is a tolerance');
  assert.equal(toleranceOf(plan({ abs: 0, relPct: 0, absV: 0, absA: 0 })), null, 'every part 0: none');
  assert.ok(!samePlan(p, plan({ abs: 0, relPct: 0.1, absV: 0.01, absA: 0.006 })));
  assert.ok(!samePlan(plan({ abs: 0.01, relPct: 0 }), plan({ abs: 0.01, relPct: 0, absV: 0.01, absA: 0.01 })), 'explicit parts differ from the fallback in the plan');
  assert.ok(samePlan(p, { ...p, tolerance: { absA: 0.005, absV: 0.01, relPct: 0.1, abs: 0 } }));
  assert.equal(planValue(p), 'every-hmc-chg-tol0_0.1_v0.01_a0.005');
  assert.deepEqual(planFromValue('every-hmc-chg-tol0_0.1_v0.01_a0.005'), p);
  assert.deepEqual(planFromValue('every-csv-chg-tol0_0_a1e-7'), plan({ abs: 0, relPct: 0, absA: 1e-7 }, 'csv'));
  assert.deepEqual(planFromValue('every-hmc-chg-tol0.5_0'), plan({ abs: 0.5, relPct: 0 }), 'a value from before: abs only');
  assert.equal(planFromValue('every-hmc-chg-tol0_0_v0_a0'), undefined, 'every part 0 is no value');
  assert.equal(planFromValue('every-hmc-chg-tol0_0_v-1'), undefined);
  assert.equal(planText(p, true), 'rate=every on change (tolerance 0.01 V and 0.005 A + 0.1 % of the last row) (a row at least every 60 s); format=hmc');
  assert.equal(planText(p), 'rate=every on change (tolerance 0 in the reading\'s unit + 0.1 % of the last row) (a row at least every 60 s); format=hmc', 'a meter: its own part');
  assert.equal(planText(plan({ abs: 0, relPct: 0, absV: 0.01 })), 'rate=every on change (a row at least every 60 s); format=hmc', 'a meter with only a supply\'s parts: exact');
  assert.equal(toleranceWords({ abs: 0.01, relPct: 0 }, true), 'tolerance 0.01 V and 0.01 A + 0 % of the last row', 'an old plan on a supply');
  const m = TOLERANCE_RE.exec('(tolerance 0.01 V and 0.005 A + 0.1 % of the last row)');
  assert.deepEqual(m === null ? null : [m[1], m[2], m[3], m[4]], [undefined, '0.01', '0.005', '0.1']);
  const o = TOLERANCE_RE.exec('(tolerance 0.01 in the reading\'s unit + 0 % of the last row)');
  assert.deepEqual(o === null ? null : [o[1], o[4]], ['0.01', '0'], 'files written before still read');
});

test('BL557 supplies: setting the voltage or current writes both, so neither follows a meter\'s absolute; the words say V and A', () => {
  const chg: LogPlan = { rate: { kind: 'every' }, format: 'hmc', changes: true };
  const old = plan({ abs: 0.01, relPct: 0 });
  assert.deepEqual(withSupplyTolerance(old, 'V', 0.02), plan({ abs: 0.01, relPct: 0, absV: 0.02, absA: 0.01 }));
  assert.deepEqual(withSupplyTolerance(chg, 'A', 0.005), plan({ abs: 0, relPct: 0, absV: 0, absA: 0.005 }));
  assert.deepEqual(withSupplyTolerance(withSupplyTolerance(chg, 'A', 0.005), 'A', 0), chg, 'every part 0: the field left out');
  assert.deepEqual(withTolerance(plan({ abs: 0, relPct: 0, absV: 0.01, absA: 0 }), { abs: 0.5 }), plan({ abs: 0.5, relPct: 0, absV: 0.01, absA: 0 }), 'a meter\'s part keeps the supply\'s');
  assert.deepEqual(tolOf(chg), { abs: 0, relPct: 0 });
  const t = say({ ...b2.en, ...words.en });
  const nb = say({ ...b2.nb, ...words.nb });
  const p = plan({ abs: 0.5, relPct: 0.1, absV: 0.01, absA: 0.005 });
  assert.equal(planSummary(p, t, '', 'supply'), 'Every reading, HMC format, only when it changes by more than 0.01\u00a0V / 0.005\u00a0A + 0.1\u00a0%');
  assert.equal(planSummary(p, nb, '', 'supply'), 'Hver måling, HMC-format, bare når den endrer seg med mer enn 0,01\u00a0V / 0,005\u00a0A + 0,1\u00a0%');
  assert.equal(planSummary(p, t, 'V', 'meter'), 'Every reading, HMC format, only when it changes by more than 0.5\u00a0V + 0.1\u00a0%');
  assert.equal(planSummary(p, t), 'Every reading, HMC format, only when it changes by more than 0.5 for a meter, 0.01\u00a0V / 0.005\u00a0A for a supply + 0.1\u00a0%');
  assert.equal(planSummary(p, nb), 'Hver måling, HMC-format, bare når den endrer seg med mer enn 0,5 for en måler, 0,01\u00a0V / 0,005\u00a0A for en forsyning + 0,1\u00a0%');
  assert.equal(planSummary(plan({ abs: 0.01, relPct: 0 }), t, '', 'supply'), 'Every reading, HMC format, only when it changes by more than 0.01\u00a0V / 0.01\u00a0A', 'an old plan on a supply');
  assert.equal(planSummary(plan({ abs: 0.01, relPct: 0 }), t), 'Every reading, HMC format, only when it changes by more than 0.01', 'an old plan at the tool: as before');
  assert.equal(planSummary(plan({ abs: 0, relPct: 0, absV: 0.01 }), t, 'V', 'meter'), 'Every reading, HMC format, only when it changes', 'a meter with only a supply\'s parts');
  for (const k of ['bench.plan.tol.v', 'bench.plan.tol.a', 'bench.plan.tol.meter', 'bench.plan.tol.supplyV', 'bench.plan.tol.supplyA', 'bench.plan.tol.which']) assert.ok(t(k) && nb(k) && t(k) !== nb(k), k);
});

test('BL557 a supply with absV only: voltages within it are held, any change of a current writes a row', async () => {
  const { rows, text } = await supplyRows({ abs: 0, relPct: 0, absV: 0.01 }, [
    ['5.000E+00', '1.0000E-01', null, null],
    ['5.008E+00', '1.0000E-01', null, null], // U1 within 10 mV: held
    ['5.008E+00', '1.0001E-01', null, null], // I1 0.1 mA: a row (no current tolerance)
    ['5.017E+00', '1.0001E-01', null, null], // U1 9 mV from that row: held, written at the close
  ], 'v');
  assert.deepEqual(rows, ['5.000E+00;1.0000E-01;;', '5.008E+00;1.0001E-01;;', '5.017E+00;1.0001E-01;;']);
  assert.match(text, /a row only when the reading changes \(tolerance 0\.01 V and 0 A \+ 0 % of the last row\) and at least every 60 s\r\n/);
});

test('BL557 a supply with absA only: currents within it are held, any change of a voltage writes a row', async () => {
  const { rows } = await supplyRows({ abs: 0, relPct: 0, absA: 0.005 }, [
    ['5.000E+00', '1.0000E-01', '3.300E+00', '2.0000E-02'],
    ['5.000E+00', '1.0400E-01', '3.300E+00', '1.6000E-02'], // I1 4 mA, I2 4 mA: held
    ['5.001E+00', '1.0400E-01', '3.300E+00', '1.6000E-02'], // U1 1 mV: a row
    ['5.001E+00', '1.0400E-01', '3.300E+00', '2.2000E-02'], // I2 6 mA: a row
  ], 'a');
  assert.deepEqual(rows, ['5.000E+00;1.0000E-01;3.300E+00;2.0000E-02', '5.001E+00;1.0400E-01;3.300E+00;1.6000E-02', '5.001E+00;1.0400E-01;3.300E+00;2.2000E-02']);
});

test('BL557 a supply with both: each quantity its own, not the meter\'s abs; the events file, the CSV header and the combined file say V and A', async () => {
  const tol: Tolerance = { abs: 0.5, relPct: 0, absV: 0.01, absA: 0.005 };
  const texts = [
    ['5.000E+00', '1.0000E-01', null, null],
    ['5.008E+00', '1.0400E-01', null, null], // within 10 mV and 5 mA: held
    ['5.008E+00', '1.0700E-01', null, null], // I1 7 mA (within the meter's 0.5 and an old single 0.01): a row
    ['5.019E+00', '1.0700E-01', null, null], // U1 11 mV: a row
  ];
  const want = ['5.000E+00;1.0000E-01;;', '5.008E+00;1.0700E-01;;', '5.019E+00;1.0700E-01;;'];
  for (const format of ['hmc', 'csv'] as const) {
    const { rows, text, events, name } = await supplyRows(tol, texts, `b${format}`, format);
    assert.deepEqual(rows, want, format);
    assert.match(events, /rate=every on change \(tolerance 0\.01 V and 0\.005 A \+ 0 % of the last row\) \(a row at least every 60 s\); format=/, format);
    const head = dataHead(name, ENC.encode(text));
    assert.equal(head.tol, '0.01 V and 0.005 A + 0 %', format);
    if (format === 'csv') assert.match(text, /# Rows: every reading as sent that differs from the row before \(tolerance 0\.01 V and 0\.005 A \+ 0 % of the last row\)/);
    const chunks: string[] = [];
    const src: CombineSource = { name, blob: new Blob([text]), rows: rows.length };
    await combineFiles([src], { rateMs: 1000, zone: ZONE, write: (bytes) => chunks.push(new TextDecoder().decode(bytes)) });
    assert.match(chunks.join(''), /a row only when it changed by more than 0\.01 V and 0\.005 A \+ 0 % of the last row/, format);
  }
});

test('BL557 a supply\'s plan stored with one absolute behaves as before: U and I each within it', async () => {
  const { rows } = await supplyRows({ abs: 0.01, relPct: 0 }, [
    ['5.000E+00', '1.0000E-01', null, null],
    ['5.009E+00', '1.0900E-01', null, null], // within 10 mV and 10 mA: held
    ['5.009E+00', '1.1100E-01', null, null], // I1 11 mA: a row
  ], 'o');
  assert.deepEqual(rows, ['5.000E+00;1.0000E-01;;', '5.009E+00;1.1100E-01;;']);
});

test('BL557 a supply\'s mean on change: its voltages\' mean, min and max with absV, its currents\' with absA', async () => {
  const b = await bench('2026-12-15T10:00:00.000+01:00');
  const log = new SupplyLog(b.store, b.events, SID, { plan: { rate: { kind: 'mean', intervalS: 10 }, format: 'csv', changes: true, tolerance: { abs: 0, relPct: 0, absV: 0.01 } } });
  const now = b.clock.now();
  const t0 = now + 10_000 - (b.wall(now) % 10_000);
  const run = (from: number, u: string, i: string): void => {
    for (let t = from; t < from + 10_000; t += 500) log.reading(r(t, [u, i, null, null]));
  };
  run(t0, '5.000E+00', '1.0000E-01');
  run(t0 + 10_000, '5.008E+00', '1.0000E-01'); // U1 within 10 mV: held
  run(t0 + 20_000, '5.008E+00', '1.0010E-01'); // I1 1 mA (no current tolerance): a row
  run(t0 + 30_000, '5.009E+00', '1.0010E-01'); // within: held
  run(t0 + 40_000, '5.030E+00', '1.0010E-01'); // U1 22 mV: a row
  run(t0 + 50_000, '5.030E+00', '1.0010E-01'); // gathered at the stop: written as the file closes
  const f = log.file as LogFile;
  log.stop(t0 + 60_000);
  const at = b.text(f).split('\r\n').filter((l) => /^\d{4}-/.test(l)).map((l) => Math.round((Date.parse(l.split(',')[0]) - b.wall(t0)) / 1000));
  assert.deepEqual(at, [0, 20, 40, 50], '10 s and 30 s held, then dropped by the change after them');
  await b.end();
});

test('BL557 a meter ignores a supply\'s parts: only its own absolute, or the exact text when it has none', async () => {
  const b = await bench('2026-12-15T10:00:00.000+01:00');
  const rowsOf = async (tol: Tolerance, serial: string): Promise<string[]> => {
    await b.idle();
    const log = new MeterLog(b.store, b.events, { ...ID, serial }, { plan: plan(tol) });
    log.setState(STATE);
    const t0 = b.clock.now();
    ['-5.77011919E+00', '-5.77061919E+00', '-5.77161919E+00'].forEach((x, k) => log.reading(reading(t0 + k * 200, x)));
    const f = log.file as LogFile;
    log.stop(t0 + 1000);
    const text = b.text(f);
    if (serial === 'x') assert.ok(!/tolerance/.test(text), 'no tolerance in the header of a meter with only a supply\'s parts');
    return dataRows(text).map((x) => x.split(';')[0]);
  };
  assert.deepEqual(await rowsOf({ abs: 0, relPct: 0, absV: 1, absA: 1 }, 'x'), ['-5.77011919E+00', '-5.77061919E+00', '-5.77161919E+00'], 'exact: every change a row');
  assert.deepEqual(await rowsOf({ abs: 0.001, relPct: 0, absV: 1, absA: 1 }, 'y'), ['-5.77011919E+00', '-5.77161919E+00'], 'its 1 mV: the 0.5 mV held and dropped, the 1.5 mV a row');
  await b.end();
});
