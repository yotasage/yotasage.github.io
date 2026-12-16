// M3 (D73): the combined file from the files of simulated instruments with known readings (two meters, two supplies
// with a channel off, a meter with a gap and a reload into a new file, a run across midnight), every cell checked
// against a computation of its own here from the readings the drivers gave (not from the files, not with the code
// under test), and the output read back by the plotter's reader. Hand-made files for the rules a simulator does not
// reach (a flag, a step back, plain CSV, refusals).

import test from 'node:test';
import assert from 'node:assert/strict';

import { isoLocal } from '../../serial/logger/format';
import type { LogFile } from '../../serial/logger/sink';
import { parseDelimitedText } from '../../waveforms/loaders';
import { Hmc8012, HMC8012_POLICY } from '../drivers/hmc8012';
import { Hmc8042, HMC8042_POLICY } from '../drivers/hmc8042';
import { ScpiSession } from '../scpi/session';
import { SimHmc8012 } from '../sim/hmc8012';
import { SimHmc8042 } from '../sim/hmc8042';
import { measuredLatency, SimTransport } from '../transport/sim';
import { combineFiles, COMBINE_RATES_MS, dataHead, type CombineResult, type CombineSource } from './combine';
import { MeterLog, SupplyLog } from './instrumentLog';
import { bench, dsTimes, noisy, ZONE, type Bench } from './testrig';

/** A row as the drivers gave it: its time on the PC clock, its fields (null: blank) and the file it went into. */
interface Row {
  wall: number;
  fields: (string | null)[];
  file: string;
}

interface Inst {
  key: string;
  /** Ms between readings: the meter's conversion at SLOW 200 ms, at FAST 97 ms (the simulator's), the supply's poll. */
  period: number;
  cols: number;
  rows: Row[];
  stop(): Promise<void>;
}

const isNum = (s: string | null): s is string => s !== null && /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*$/.test(s);

/** Notes a row each time the log's file got one more. */
function tap(rows: Row[], log: { file: LogFile | null }, wall: number, fields: (string | null)[], last: { f: LogFile | null; n: number }): void {
  const f = log.file;
  if (f === null || (f === last.f && f.records === last.n)) return;
  last.f = f;
  last.n = f.records;
  rows.push({ wall, fields, file: f.name });
}

function meter(b: Bench, serial: string, rate: 'SLOW' | 'FAST', seed: number) {
  const sim = new SimHmc8012(b.clock, { rate, input: (t) => noisy(t + seed), serial });
  const link = new SimTransport(b.clock, sim, { latency: measuredLatency, seed, split: 0.03 });
  const id = { model: 'HMC8012', serial, firmware: '01.207' };
  const rows: Row[] = [];
  const last = { f: null as LogFile | null, n: 0 };
  const m = { log: new MeterLog(b.store, b.events, id), driver: null as unknown as Hmc8012, id };
  m.driver = new Hmc8012(new ScpiSession(link, { clock: b.clock, policy: HMC8012_POLICY }), {
    clock: b.clock,
    onReading: (x) => {
      m.log.reading(x);
      tap(rows, m.log, b.wall(x.t), [x.value === x.value ? x.text : null], last);
    },
    onEvent: (e) => m.log.event(e),
  });
  const inst: Inst = { key: `HMC8012:${serial}`, period: rate === 'SLOW' ? 200 : 97, cols: 1, rows, stop: async () => {
    await b.clock.run(m.driver.stop());
    m.log.stop(b.clock.now());
  } };
  return { ...m, m, inst };
}

function supply(b: Bench, serial: string, ch2: boolean, seed: number) {
  const sim = new SimHmc8042(b.clock, { serial });
  sim.channels[1].armed = ch2;
  sim.setMaster(true);
  const link = new SimTransport(b.clock, sim, { latency: measuredLatency, seed, split: 0.05 });
  const log = new SupplyLog(b.store, b.events, { model: 'HMC8042', serial, firmware: '01.303-02.420-03.720' });
  const rows: Row[] = [];
  const last = { f: null as LogFile | null, n: 0 };
  const driver = new Hmc8042(new ScpiSession(link, { clock: b.clock, policy: HMC8042_POLICY }), {
    clock: b.clock,
    onReading: (x) => {
      log.reading(x);
      tap(rows, log, b.wall(x.t), [...x.text], last);
    },
    onEvent: (e) => log.event(e),
  });
  const inst: Inst = { key: `HMC8042:${serial}`, period: 1000, cols: 4, rows, stop: async () => {
    await b.clock.run(driver.stop());
    log.stop(b.clock.now());
  } };
  return { sim, driver, log, inst };
}

/** The rows the combined file must have, computed from the drivers' readings alone. */
function expected(insts: Inst[], rate: number): string[][] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const i of insts) {
    lo = Math.min(lo, i.rows[0].wall);
    hi = Math.max(hi, i.rows[i.rows.length - 1].wall);
  }
  const out: string[][] = [];
  for (let t = Math.ceil(lo / rate) * rate; t <= hi; t += rate) {
    const cells: string[] = [];
    for (const i of insts) {
      // The last row at or before t, by a plain search from the end of those before.
      let k = -1;
      for (let a = 0, z = i.rows.length - 1; a <= z; ) {
        const m = (a + z) >> 1;
        if (i.rows[m].wall <= t) {
          k = m;
          a = m + 1;
        } else z = m - 1;
      }
      const r = k >= 0 ? i.rows[k] : null;
      const lastOfFile = r !== null && (k === i.rows.length - 1 || i.rows[k + 1].file !== r.file);
      const stands = r !== null && !(lastOfFile && t > r.wall) && t - r.wall <= Math.max(rate, 1.5 * i.period);
      for (let c = 0; c < i.cols; c++) {
        const f = stands ? (r as Row).fields[c] : null;
        cells.push(isNum(f) ? f.trim() : '');
      }
    }
    if (cells.some((c) => c !== '')) out.push([isoLocal(t, ZONE), ...cells]);
  }
  return out;
}

async function sourcesOf(b: Bench, nick: Record<string, string> = {}): Promise<CombineSource[]> {
  b.store.flush();
  await b.idle();
  const out: CombineSource[] = [];
  for (const f of b.store.list()) {
    if (f.kind !== 'data') continue;
    const e = b.store.find(f.id);
    assert.ok(e);
    await b.store.released(e);
    out.push({ name: f.name, rows: f.rows, blob: await b.store.blob(e), nickname: nick[`${f.model}:${f.serial}`] ?? '' });
  }
  return out;
}

async function combined(sources: CombineSource[], rate: number): Promise<{ text: string; res: CombineResult; progress: number[][]; pieces: number }> {
  const chunks: Uint8Array[] = [];
  const progress: number[][] = [];
  const res = await combineFiles(sources, {
    rateMs: rate,
    zone: ZONE,
    write: (bytes) => chunks.push(bytes.slice()),
    progress: (done, total) => progress.push([done, total]),
  });
  const all = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  assert.equal(all.length, res.bytes);
  return { text: new TextDecoder().decode(all), res, progress, pieces: chunks.length };
}

const body = (text: string): string[][] => text.split('\r\n').filter((l) => l !== '' && l[0] !== '#').slice(1).map((l) => l.split(','));

test('D73 two meters and two supplies across midnight, a gap, a reload into a new file and an off channel: every cell at 0.2 s, 1 s and 60 s equals the latest reading or is blank exactly where D73 says', async () => {
  const b = await bench('2026-12-15T23:57:30.000+01:00');
  const m1 = meter(b, '029645241', 'SLOW', 0);
  const m2 = meter(b, '029970603', 'FAST', 7);
  const s1 = supply(b, '029979945', true, 3);
  const s2 = supply(b, '029979958', false, 5);
  for (const d of [m1.driver, m2.driver, s1.driver, s2.driver]) await b.clock.run<unknown>(d.start());
  await b.clock.advance(40_000);
  // A gap in M1's file (the front panel, 25 s) and S1 with every output off for 20 s (no rows, D52).
  await b.clock.run(m1.driver.pause());
  s1.sim.setMaster(false);
  await b.clock.advance(20_000);
  s1.sim.setMaster(true);
  await b.clock.advance(5_000);
  await b.clock.run(m1.driver.resume());
  // Past midnight; then M1's page is reloaded: its file closes, a new log starts a new file after 4 s.
  await b.clock.advance(95_000);
  await b.clock.run(m1.driver.pause());
  m1.m.log.stop(b.clock.now());
  await b.clock.advance(4_000);
  m1.m.log = new MeterLog(b.store, b.events, m1.id);
  m1.m.log.setState(await b.clock.run(m1.driver.resume()));
  await b.clock.advance(50_000);
  for (const i of [m1.inst, m2.inst, s1.inst, s2.inst]) await i.stop();
  const insts = [m1.inst, m2.inst, s1.inst, s2.inst];
  assert.deepEqual([...new Set(m1.inst.rows.map((r) => r.file))], ['HMC8012_029645241_1.CSV', 'HMC8012_029645241_2.CSV']);
  assert.ok(m2.inst.rows.length > 1500 && s1.inst.rows.length > 150 && s2.inst.rows.length > 180, 'every instrument wrote rows');
  assert.ok(m2.inst.rows.some((r) => isoLocal(r.wall, ZONE).startsWith('2026-12-15T23:59:59')) && m2.inst.rows.some((r) => isoLocal(r.wall, ZONE).startsWith('2026-12-16T00:00:00')), 'one file across midnight');
  assert.ok(s2.inst.rows.every((r) => r.fields[2] === null && r.fields[3] === null) && s1.inst.rows.every((r) => r.fields[2] !== null), 'S2 has CH2 off, S1 both on');
  const sources = await sourcesOf(b, { [m2.inst.key]: 'Ref, left' });
  assert.equal(sources.length, 5);
  for (const rate of [200, 1000, 60_000]) {
    const { text, res, progress } = await combined(sources, rate);
    const want = expected(insts, rate);
    const got = body(text);
    assert.equal(got.length, want.length, `${rate} ms: rows`);
    for (let k = 0; k < want.length; k++) assert.deepEqual(got[k], want[k], `${rate} ms: row ${k}`);
    assert.equal(res.rows, want.length);
    assert.equal(res.skipped, 0);
    assert.equal(res.inputRows, insts.reduce((a, i) => a + i.rows.length, 0));
    assert.deepEqual(progress[progress.length - 1], [res.inputRows, res.inputRows]);
    assert.deepEqual(res.columns, ['Time', 'HMC8012 029645241 DCV [V]', 'Ref left DCV [V]', ...['U1 [V]', 'I1 [A]', 'U2 [V]', 'I2 [A]'].map((c) => `HMC8042 029979945 ${c}`), ...['U1 [V]', 'I1 [A]', 'U2 [V]', 'I2 [A]'].map((c) => `HMC8042 029979958 ${c}`)]);
    // The plotter's reader: the same times, a NaN for every blank cell.
    const ds = parseDelimitedText(text, 'Combined.csv');
    assert.deepEqual(ds.channels.map((c) => `${c.name} [${c.unit}]`), res.columns.slice(1));
    assert.deepEqual(dsTimes(ds), want.map((r) => Date.parse(r[0])));
    for (let c = 0; c < ds.channels.length; c++) {
      const v = Array.from(ds.channels[c].values as ArrayLike<number>);
      assert.deepEqual(v.map((x) => (x === x ? x : null)), want.map((r) => (r[c + 1] === '' ? null : Number(r[c + 1]))), `${rate} ms: column ${c + 1} as the plotter reads it`);
    }
    // The cases are all there: M1 blank in its gap and between its two files (at 0.2 and 1 s), CH2 of S2 always.
    const at = (iso: string): string[] | undefined => got.find((r) => r[0].startsWith(iso));
    if (rate < 60_000) {
      assert.ok(got.some((r) => r[1] === '' && r[2] !== ''), 'M1 blank while M2 reads');
      assert.ok(got.some((r) => r[3] === '' && r[7] !== ''), 'S1 blank while every output is off');
    }
    assert.ok(got.every((r) => r[9] === '' && r[10] === ''), 'S2 CH2 is off: blank, never 0');
    if (rate === 200) {
      // Between M1's two files (its reload) M1 is blank at every tick; so in its gap past 1.5 × 200 ms.
      const one = m1.inst.rows.filter((r) => r.file.endsWith('_1.CSV'));
      const two = m1.inst.rows.filter((r) => r.file.endsWith('_2.CSV'));
      const between = got.filter((r) => Date.parse(r[0]) > one[one.length - 1].wall && Date.parse(r[0]) < two[0].wall);
      assert.ok(between.length >= 15 && between.every((r) => r[1] === '' && r[2] !== ''), `M1 blank between its files (${between.length} ticks)`);
    }
    assert.ok(at('2026-12-16T00:00:00.000'), 'a row at midnight');
    assert.match(text, /^# Combined by Instrument control: one row every [\d.]+ s of the PC clock from 5 files\r\n/);
    assert.match(text, /\r\n# Ref left DCV: Rohde&Schwarz HMC8012 serial 029970603 nickname Ref left; ADC rate Fast \(a reading every 0\.097 s\); files HMC8012_029970603_\d\.CSV\r\n/);
  }
  await b.end();
});

// --- hand-made files ------------------------------------------------------------------------------------------------

const meterText = (date: string, rows: string[], rate = 'Slow'): string =>
  ['"Rohde&Schwarz HMC8012 -Log-File"', `"Date:"; ${date}`, '"Start Time:"; 23:59:59', '', '"Measurement Settings:"', `#ADC Rate;${rate}`, '#Function;DCV', '#Serial No.;111', '#Version;01.207', '', '"Logging Settings:"', '#Mode;Unlimited', '#Logging Interval[s];0.000', '#Logged By;Instrument control, FETC? polled, PC clock', '#UTC Offset;+01:00', '', '"DCV[V];Flag;Timestamp";', '', ...rows, ''].join('\r\n');
const supplyCsv = (rows: string[], mean = false): string =>
  ['# Rohde&Schwarz HMC8042; serial 222; firmware x', '# Polled every 0.5 s; an off channel is blank; no rows while every output is off', mean ? '# Rows: the mean min and max …' : '# Rows: every reading as sent', '# Logged by Instrument control (MEAS polled; PC clock); started 2026-12-15 23:59:59 UTC+01:00', 'Time,U1 [V],I1 [A],U2 [V],I2 [A]', ...rows, ''].join('\r\n');
const src = (name: string, text: string): CombineSource => ({ name, blob: new Blob([text]), rows: text.split('\r\n').length });

test('D73 by hand: a flagged reading is blank, a time of day falling by over 12 h is the next day, a step back is skipped, plain CSV joins the HMC rows on one clock', async () => {
  const m = src('HMC8012_111_1.CSV', meterText('2026-12-15', [
    '1.0E+00;;23:59:59:000', '2.0E+00;;23:59:59:200', ';Overrange;23:59:59:400', '3.0E+00;;23:59:59:600', '4.0E+00;;23:59:59:800',
    '9.0E+00;;23:59:59:700', '5.0E+00;;00:00:00:000', '6.0E+00;;00:00:00:200', 'garbage', '7.5E+00;;00:00:00:400',
  ]));
  const s = src('HMC8042_222_1.csv', supplyCsv([
    '2026-12-15T23:59:59.100+01:00,5.000E+00,1.0000E-01,,', '2026-12-15T23:59:59.600+01:00,5.001E+00,1.0001E-01,,',
    '2026-12-16T00:00:00.100+01:00,5.002E+00,,1.2E+01,5.0E-02',
  ]));
  const { text, res } = await combined([s, m], 200);
  assert.deepEqual(body(text), [
    ['2026-12-15T23:59:59.000+01:00', '1.0E+00', '', '', '', ''],
    ['2026-12-15T23:59:59.200+01:00', '2.0E+00', '5.000E+00', '1.0000E-01', '', ''],
    ['2026-12-15T23:59:59.400+01:00', '', '5.000E+00', '1.0000E-01', '', ''],
    ['2026-12-15T23:59:59.600+01:00', '3.0E+00', '5.001E+00', '1.0001E-01', '', ''],
    ['2026-12-15T23:59:59.800+01:00', '4.0E+00', '5.001E+00', '1.0001E-01', '', ''],
    ['2026-12-16T00:00:00.000+01:00', '5.0E+00', '5.001E+00', '1.0001E-01', '', ''],
    ['2026-12-16T00:00:00.200+01:00', '6.0E+00', '', '', '', ''],
    ['2026-12-16T00:00:00.400+01:00', '7.5E+00', '', '', '', ''],
  ]);
  assert.equal(res.skipped, 2, 'the step back and the line that is no row');
  assert.deepEqual(res.columns, ['Time', 'HMC8012 111 DCV [V]', 'HMC8042 222 U1 [V]', 'HMC8042 222 I1 [A]', 'HMC8042 222 U2 [V]', 'HMC8042 222 I2 [A]']);
  // The supply's last row (00:00:00.100) would stand at 00:00:00.100 only (its file ends there), which is no tick;
  // the meter's last (00:00:00.400) at its own time only. At 1 s the bound is 1 s, not 0.75 s (1.5 × 0.5 s).
  const one = await combined([m, s], 1000);
  assert.deepEqual(body(one.text), [
    ['2026-12-15T23:59:59.000+01:00', '1.0E+00', '', '', '', ''],
    ['2026-12-16T00:00:00.000+01:00', '5.0E+00', '5.001E+00', '1.0001E-01', '', ''],
  ]);
});

test('D73 refusals: a mean file, an unknown rate, a file that is no data file, two files of one meter that overlap; the files of one meter in any order', async () => {
  await assert.rejects(combined([src('HMC8042_222_2_avg10s.csv', supplyCsv([], true))], 1000), /holds a mean over each interval/);
  for (const r of [0, 300, 1000.5, Number.NaN]) await assert.rejects(combined([src('a', meterText('2026-12-15', []))], r), /one row every 0\.2, 0\.5, 1, 2, 5, 10 or 60 s/);
  assert.deepEqual(COMBINE_RATES_MS, [200, 500, 1000, 2000, 5000, 10_000, 60_000]);
  await assert.rejects(combined([src('x.txt', 'hello\r\nworld\r\n')], 1000), /x\.txt is not a data file of Instrument control/);
  await assert.rejects(combined([], 1000), /at least one/);
  await assert.rejects(combined([src('m.CSV', meterText('2026-12-15', ['1;;10:00:00:000'], 'Odd'))], 1000), /ADC rate/);
  const a = src('HMC8012_111_1.CSV', meterText('2026-12-15', ['1.0E+00;;10:00:00:000', '1.0E+00;;10:00:05:000']));
  const b = src('HMC8012_111_2.CSV', meterText('2026-12-15', ['2.0E+00;;10:00:04:000', '2.0E+00;;10:00:06:000']));
  await assert.rejects(combined([b, a], 1000), /HMC8012_111_1\.CSV and HMC8012_111_2\.CSV of HMC8012:111 overlap in time/);
  const c = src('HMC8012_111_3.CSV', meterText('2026-12-16', ['3.0E+00;;10:00:00:000']));
  const { text } = await combined([c, a], 60_000);
  assert.deepEqual(body(text), [['2026-12-15T10:00:00.000+01:00', '1.0E+00'], ['2026-12-16T10:00:00.000+01:00', '3.0E+00']], 'a day apart: no row for the night between');
  const h = dataHead('HMC8012_111_1.CSV', new TextEncoder().encode(meterText('2026-12-15', [])));
  assert.deepEqual([h.model, h.serial, h.quantity, h.unit, h.periodMs, h.offsetMs, h.supply], ['HMC8012', '111', 'DCV', 'V', 200, 3_600_000, false]);
});
