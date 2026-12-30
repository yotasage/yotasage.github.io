import test from 'node:test';
import assert from 'node:assert/strict';

import { nameParts } from '../../inl/logs';
import { fixedZone } from '../../serial/logger/format';
import { euZone } from '../../serial/logger/testbase';
import { hmcTimeMs, isHmcLog } from '../../waveforms/hmcLog';
import { prng } from '../clock';
import { bytesPerHour, LocalTime, logTime, METER_ROW_BYTES, meterColumn, meterHeader, nanRow, RowWriter, supplyHeader } from './hmcFormat';
import { dataName, eventsName, instrumentStem, isEventsName, NameCounter, parseDataName } from './names';

const DEC = new TextDecoder();
const rowText = (w: RowWriter, n: number): string => DEC.decode(w.bytes.subarray(0, n));

test('LocalTime: stamp to local date and time of day, rounded to the millisecond, in the injected zone', () => {
  // The stamp clock reads 5000.25 when the PC's clock reads 2026-12-15 08:30:00.000 UTC.
  const time = logTime({ stamp: 5000.25, wall: Date.UTC(2026, 11, 15, 8, 30) }, fixedZone(60));
  const local = new LocalTime(time);
  assert.equal(local.at(5000.25), (9 * 60 + 30) * 60_000);
  assert.deepEqual([local.wall, local.date(), local.clock(), local.offset()], [Date.UTC(2026, 11, 15, 8, 30), '2026-12-15', '09:30:00', '+01:00']);
  assert.equal(local.at(5000.25 + 123.4), (9 * 60 + 30) * 60_000 + 123);
  assert.equal(local.at(5000.25 + 123.5), (9 * 60 + 30) * 60_000 + 124);
  // 14 h 29 min 59.999 s later it is 23:59:59.999; one ms more is the next day.
  const late = 5000.25 + (14 * 60 + 30) * 60_000 - 1;
  assert.equal(local.at(late), 86_400_000 - 1);
  assert.equal(local.date(), '2026-12-15');
  assert.equal(local.at(late + 1), 0);
  assert.deepEqual([local.date(), local.clock()], ['2026-12-16', '00:00:00']);
  // West of UTC, a half-hour zone.
  const west = new LocalTime(logTime({ stamp: 0, wall: Date.UTC(2026, 0, 1, 1, 0, 0) }, fixedZone(-210)));
  assert.equal(west.at(0), (21 * 60 + 30) * 60_000);
  assert.deepEqual([west.date(), west.clock(), west.offset()], ['2025-12-31', '21:30:00', '-03:30']);
});

test('LocalTime: the UTC offset follows the zone across the change to summer time', () => {
  const start = Date.UTC(2026, 2, 29, 0, 59, 59, 900); // 01:59:59.900 at +01:00, 100 ms before the change
  const local = new LocalTime(logTime({ stamp: 0, wall: start }, euZone()));
  assert.equal(local.at(0), (1 * 3600 + 59 * 60 + 59) * 1000 + 900);
  assert.equal(local.zoneMin, 60);
  assert.equal(local.at(100), 3 * 3_600_000);
  assert.deepEqual([local.zoneMin, local.clock(), local.offset()], [120, '03:00:00', '+02:00']);
});

test('the meter header is the shape of notes-B1a-R0.md section 3, every settings line behind a #', () => {
  const local = new LocalTime(logTime({ stamp: 0, wall: Date.UTC(2026, 11, 15, 8, 30, 0, 123) }, fixedZone(60)));
  local.at(0);
  const text = meterHeader({ serial: '029970603', firmware: '01.207', func: 'VOLT', range: 40, autoRange: false, rate: 'SLOW', nullOn: true, nullValue: 3.93e-4, trigMode: 'AUTO', intervalS: 0 }, local);
  assert.equal(text, [
    '"Rohde&Schwarz HMC8012 -Log-File"',
    '"Date:"; 2026-12-15',
    '"Start Time:"; 09:30:00',
    '',
    '"Measurement Settings:"',
    '#ADC Rate;Slow',
    '#Function;DCV',
    '#Range[V];40',
    '#Auto Range;Off',
    '#Null;On',
    '#Null Value[V];3.930E-04',
    '#Trigger Mode;AUTO',
    '#Serial No.;029970603',
    '#Version;01.207',
    '',
    '"Logging Settings:"',
    '#Mode;Unlimited',
    '#Logging Interval[s];0.000',
    '#Logged By;Instrument control, FETC? polled, PC clock',
    '#UTC Offset;+01:00',
    '',
    '"DCV[V];Flag;Timestamp";',
    '',
  ].join('\r\n'));
  assert.ok(isHmcLog(text));
  // A function whose range and null are not known: those lines are left out; a ; in a value cannot split a line.
  const ac = meterHeader({ serial: '1;2', firmware: 'x\ny', func: 'CURR:AC', range: null, autoRange: null, rate: 'FAST', nullOn: null, nullValue: null, trigMode: 'SING', intervalS: 0 }, local);
  assert.ok(ac.includes('#ADC Rate;Fast\r\n#Function;ACI\r\n#Trigger Mode;SING\r\n#Serial No.;1 2\r\n#Version;x y\r\n'));
  assert.ok(ac.endsWith('"ACI[A];Flag;Timestamp";\r\n'));
  for (const line of ac.split('\r\n').slice(1, -2)) assert.ok(line === '' || line[0] === '#' || /^"[^;]*"$/.test(line) || /^"[^"]*"; \d/.test(line), line);
});

test('column names per function start with a letter and hold no separator', () => {
  assert.deepEqual(meterColumn('VOLT'), { name: 'DCV', unit: 'V' });
  assert.deepEqual(meterColumn('VOLT:AC'), { name: 'ACV', unit: 'V' });
  assert.deepEqual(meterColumn('CURR'), { name: 'DCI', unit: 'A' });
  assert.deepEqual(meterColumn('RES'), { name: 'RES', unit: 'Ohm' });
  assert.deepEqual(meterColumn('SENS'), { name: 'TEMP', unit: '' });
  assert.deepEqual(meterColumn('new:thing 2'), { name: 'NEWTHING2', unit: '' });
  assert.deepEqual(meterColumn('2w'), { name: 'F2W', unit: '' });
});

test('the supply header starts with #Device and #Format and ends with the column line', () => {
  const local = new LocalTime(logTime({ stamp: 0, wall: Date.UTC(2026, 11, 15, 8, 30) }, fixedZone(60)));
  local.at(0);
  const text = supplyHeader({ model: 'HMC8042', serial: '029979958', firmware: '01.303-02.420-03.720', intervalS: 1 }, local);
  assert.equal(text, [
    '#Device;HMC8042',
    '#Format;LOG',
    '#Date;2026-12-15',
    '#Version;01.303-02.420-03.720',
    '#Serial No.;029979958',
    '',
    '#Mode;Unlimited',
    '#Logging Interval[s];1.000',
    '#Logged By;Instrument control, MEAS polled, PC clock',
    '#UTC Offset;+01:00',
    '',
    '#Start Time;09:30:00',
    '',
    'U1[V];I1[A];U2[V];I2[A];Timestamp',
    '',
  ].join('\r\n'));
  assert.ok(isHmcLog(text));
});

test('rows: the value as sent, the flag, hh:mm:ss:mmm with three digits, CR LF; the reader parses every time back', () => {
  const w = new RowWriter();
  assert.equal(rowText(w, w.meter('-5.77011919E+00', '', (9 * 3600 + 30 * 60) * 1000 + 123)), '-5.77011919E+00;;09:30:00:123\r\n');
  assert.equal(w.meter('-5.77011919E+00', '', 0), METER_ROW_BYTES);
  assert.equal(rowText(w, w.meter('1.2E+00', 'Overrange', 86_399_999)), '1.2E+00;Overrange;23:59:59:999\r\n');
  assert.equal(rowText(w, w.meter('', 'Invalid', 7 * 1000 + 5)), ';Invalid;00:00:07:005\r\n');
  assert.equal(rowText(w, w.meter('1;2\r\nå', '', 0)), '1?2???;;00:00:00:000\r\n');
  assert.equal(rowText(w, w.supply(['6.000E+00', '1.07E-02', null, null], 34_200_412)), '6.000E+00;1.07E-02;;;09:30:00:412\r\n');
  assert.equal(rowText(w, w.supply([null, null, '7.00E-01', '5.0E-04'], 1)), ';;7.00E-01;5.0E-04;00:00:00:001\r\n');
  assert.equal(w.meter('x'.repeat(500), 'y'.repeat(500), 0), 40 + 1 + 40 + 15, 'a field is cut at 40 characters');
  const rand = prng(11);
  for (let i = 0; i < 5000; i++) {
    const tod = Math.floor(rand() * 86_400_000);
    const row = rowText(w, w.meter('1', '', tod));
    assert.equal(hmcTimeMs(row.slice(3, 15)), tod, row);
  }
  assert.equal(bytesPerHour(METER_ROW_BYTES, 5), 558_000);
});

test('a reading that is no number: blank with a flag, or the text with Overrange', () => {
  assert.deepEqual(nanRow('9.90000000E+37'), { value: '', flag: 'Overrange' });
  assert.deepEqual(nanRow('-9.9E+37'), { value: '', flag: 'Overrange' });
  assert.deepEqual(nanRow(' 4.98000000E+01 '), { value: '4.98000000E+01', flag: 'Overrange' });
  assert.deepEqual(nanRow('garbage'), { value: '', flag: 'Invalid' });
  assert.deepEqual(nanRow(''), { value: '', flag: 'Invalid' });
});

test('D50 names: HMC8012_<serial>_<n>.CSV, which the INL analyser splits into a stem and a number', () => {
  assert.equal(dataName('HMC8012', '029970603', 3), 'HMC8012_029970603_3.CSV');
  assert.equal(instrumentStem('hmc 8042', '02-99/79958'), 'HMC8042_029979958');
  assert.deepEqual(nameParts('HMC8012_029970603_12.CSV'), { base: 'HMC8012_029970603_12', stem: 'HMC8012_029970603_', index: 12 });
  assert.deepEqual(parseDataName('HMC8012_029970603_12.CSV'), { stem: 'HMC8012_029970603', model: 'HMC8012', serial: '029970603', n: 12 });
  assert.equal(parseDataName('HMC8012_029970603.CSV'), null);
  const ev = eventsName(new Date(Date.UTC(2026, 11, 15, 9, 30, 5)));
  assert.equal(ev, 'InstrumentControl_events_2026-12-15_093005.txt');
  assert.equal(parseDataName(ev), null);
  assert.ok(isEventsName(ev));
  assert.ok(!/\d{4}-\d\d-\d\d/.test(dataName('HMC8012', '029970603', 1)), 'no date in a data file name');
});

test('D50 the counter: one past the highest seen or saved, per instrument', () => {
  const c = new NameCounter();
  let changes = 0;
  c.onChange = () => changes++;
  assert.equal(c.next('HMC8012', '029970603'), 'HMC8012_029970603_1.CSV');
  assert.equal(c.next('HMC8012', '029970603'), 'HMC8012_029970603_2.CSV');
  assert.equal(c.next('HMC8012', '029645241'), 'HMC8012_029645241_1.CSV');
  c.seen('HMC8012_029970603_7.CSV');
  c.seen('HMC8012_029970603_4.CSV');
  c.seen('InstrumentControl_events_2026-12-15_093005.txt');
  assert.equal(c.peek('HMC8012', '029970603'), 8);
  assert.equal(c.next('HMC8012', '029970603'), 'HMC8012_029970603_8.CSV');
  assert.equal(changes, 4);
  const again = new NameCounter();
  again.load(JSON.parse(JSON.stringify(c)));
  again.load({ HMC8042_029979958: 3, bad: 'x', worse: -1.5 });
  again.load(null);
  assert.equal(again.next('HMC8012', '029970603'), 'HMC8012_029970603_9.CSV');
  assert.equal(again.next('HMC8042', '029979958'), 'HMC8042_029979958_4.CSV');
  assert.equal(again.next('HMC8012', '029645241'), 'HMC8012_029645241_2.CSV');
});
