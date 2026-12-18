// BL566a (D-S5): a meter on SENSOR in the log files: the HMC header's set-up lines and unit, SENSOR? as `Invalid`,
// plain CSV, and the readers (combine.ts, the plotter's HMC reader) of both the old and the new form.
import test from 'node:test';
import assert from 'node:assert/strict';

import { fixedZone } from '../../serial/logger/format';
import type { LogFile } from '../../serial/logger/sink';
import { parseHmcLog } from '../../waveforms/hmcLog';
import { SENSOR_TEXT } from '../drivers/hmc8012sensor';
import { dataHead } from './combine';
import { csvMeterHeader } from './csvFormat';
import { LocalTime, logTime, meterColumn, meterHeader } from './hmcFormat';
import { bench, dataRows, meterRig } from './testrig';

const local = (): LocalTime => {
  const l = new LocalTime(logTime({ stamp: 0, wall: Date.UTC(2026, 11, 18, 8, 30, 0, 123) }, fixedZone(60)));
  l.at(0);
  return l;
};
const ENC = new TextEncoder();
const SENS = { serial: '029781787', firmware: '01.207', func: 'SENS', range: null, autoRange: null, rate: 'SLOW', nullOn: false, nullValue: 0, trigMode: 'AUTO' };

test('BL566a (D-S5): the HMC header of a meter on SENS names sensor, connection and unit, and the column and null carry the unit', () => {
  const text = meterHeader({ ...SENS, sensor: { pt: 'PT100', wires: 2, unit: 'F' }, intervalS: 0 }, local());
  assert.ok(text.includes('#ADC Rate;Slow\r\n#Function;TEMP\r\n#Sensor;PT100\r\n#Connection;2W\r\n#Unit;degF\r\n#Null;Off\r\n#Null Value[degF];0.000E+00\r\n#Trigger Mode;AUTO\r\n'), text);
  assert.ok(text.endsWith('"TEMP[degF];Flag;Timestamp";\r\n'));
  const four = meterHeader({ ...SENS, nullOn: true, nullValue: 1.5, sensor: { pt: 'PT1000', wires: 4, unit: 'K' }, intervalS: 0 }, local());
  assert.ok(four.includes('#Sensor;PT1000\r\n#Connection;4W\r\n#Unit;K\r\n#Null;On\r\n#Null Value[K];1.500E+00\r\n'));
  assert.ok(four.endsWith('"TEMP[K];Flag;Timestamp";\r\n'));
  assert.deepEqual(meterColumn('SENS', { pt: 'PT100', wires: 2, unit: 'C' }), { name: 'TEMP', unit: 'degC' });
  // Without a set-up (an older state): the column as before; another function ignores one.
  assert.deepEqual(meterColumn('SENS'), { name: 'TEMP', unit: '' });
  assert.deepEqual(meterColumn('VOLT', { pt: 'PT100', wires: 2, unit: 'C' }), { name: 'DCV', unit: 'V' });
});

test('BL566a (D-S5): plain CSV names the set-up and the temperature column\'s unit; combine.ts reads both forms of both formats', () => {
  const csv = csvMeterHeader({ ...SENS, sensor: { pt: 'PT100', wires: 4, unit: 'C' } }, { kind: 'every' }, local());
  assert.match(csv, /^# Rohde&Schwarz HMC8012; serial 029781787; firmware 01\.207\r\n# Function: TEMP; sensor: PT100; connection: 4W; unit: degC; ADC rate: Slow; null: off; null value \[degC\]: 0; trigger: AUTO\r\n/);
  assert.ok(csv.endsWith('Time,TEMP [degC]\r\n'));
  const h = dataHead('HMC8012_029781787_1.CSV', ENC.encode(csv));
  assert.deepEqual([h.quantity, h.unit, h.format], ['TEMP', 'degC', 'csv']);
  const hmc = dataHead('HMC8012_029781787_2.CSV', ENC.encode(meterHeader({ ...SENS, sensor: { pt: 'PT100', wires: 2, unit: 'F' }, intervalS: 0 }, local())));
  assert.deepEqual([hmc.quantity, hmc.unit, hmc.format], ['TEMP', 'degF', 'hmc']);
  // The form before BL566a: no unit.
  const old = dataHead('HMC8012_029781787_3.CSV', ENC.encode(meterHeader({ ...SENS, nullOn: null, nullValue: null, intervalS: 0 }, local())));
  assert.deepEqual([old.quantity, old.unit], ['TEMP', '']);
});

test('BL566a (D-S4, D-S5): a meter on SENS in °F through the driver to its file: the header, SENSOR? rows flagged Invalid, a new file when 2W is set, the plotter reads it in °F', async () => {
  const b = await bench('2026-12-18T09:30:00.000+01:00');
  const r = meterRig(b);
  r.sim.input = () => 22.8;
  r.sim.set({ func: 'SENS', unit: 'F', wires: 4 });
  await b.clock.advance(1000);
  await b.clock.run(r.meter.start());
  await b.clock.advance(5000);
  const first = r.log.file as LogFile;
  // The visitor sets 2W at the panel: a new set-up, a new file.
  r.sim.set({ wires: 2 });
  await b.clock.advance(15_000);
  await b.clock.run(r.meter.stop());
  await b.idle();
  const second = r.log.file as LogFile;
  assert.notEqual(first.name, second.name);
  const a = b.text(first);
  assert.ok(a.includes('#Function;TEMP\r\n#Sensor;PT100\r\n#Connection;4W\r\n#Unit;degF\r\n'));
  const rows = dataRows(a);
  const invalid = rows.filter((l) => l.startsWith(';Invalid;'));
  assert.ok(invalid.length > 15, `${invalid.length} invalid rows`);
  // The rows before the count said so are a plain 32 °F, every later one Invalid.
  const at = rows.findIndex((l) => l.startsWith(';Invalid;'));
  assert.ok(rows.slice(0, at).every((l) => l.startsWith('3.20000000E+01;;')));
  // Then valid again from 2W on (in this file until the state poll sees the new set-up, as any change at the panel).
  const back = rows.findIndex((l, i) => i > at && !l.startsWith(';Invalid;'));
  assert.ok(rows.slice(at, back).every((l) => l.startsWith(';Invalid;')));
  assert.ok(rows.slice(back).every((l) => l.startsWith('7.30400009E+01;;')), rows.slice(back).find((l) => !l.startsWith('7.30400009E+01;;')) ?? '');
  assert.ok(r.readings.some((x) => x.text === SENSOR_TEXT));
  const c = b.text(second);
  assert.ok(c.includes('#Connection;2W\r\n#Unit;degF\r\n'));
  assert.ok(dataRows(c).every((l) => l.startsWith('7.30400009E+01;;')));
  const ds = parseHmcLog(c, second.name);
  assert.deepEqual([ds.channels[0].name, ds.channels[0].unit], ['TEMP', '°F']);
  const dsa = parseHmcLog(a, first.name);
  assert.equal(dsa.channels[0].unit, '°F');
  assert.ok(Number.isNaN((dsa.channels[0].values as Float64Array)[at]));
  // The events file: the state line names the set-up, SENSOR? began and ended once.
  const ev = b.eventsText();
  assert.match(ev, /\tstate\tfunc=SENS; conf=TEMP, PT100, FRTD; sensor=PT100; wires=4; unit=F; /);
  assert.equal(ev.split('\tsensor\tinvalid=yes; reading=3.20000000E+01; count=').length, 2);
  assert.equal(ev.split('\tsensor\tinvalid=no; ').length, 2);
  await b.end();
});
