// M1: the HMC files of every-reading logs (the default) stay byte for byte as they were before averaging and plain
// CSV came (D40, D50): the INL & DNL analyser and the plotter read them. The expected texts and hashes below were
// written by the code of commit 3b669846, before M1 changed instrumentLog.ts; a change to them is a change to the
// format and needs the owner.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import type { SupplyReading } from '../drivers/hmc8042';
import type { LogFile } from '../../serial/logger/sink';
import { MeterLog, SupplyLog } from './instrumentLog';
import { bench, feed, meterRig, reading, STATE, supplyRig } from './testrig';

const sha = (s: string): string => createHash('sha256').update(s).digest('hex');

const METER =
  '"Rohde&Schwarz HMC8012 -Log-File"\r\n"Date:"; 2026-12-15\r\n"Start Time:"; 09:30:00\r\n\r\n"Measurement Settings:"\r\n#ADC Rate;Slow\r\n#Function;DCV\r\n' +
  '#Range[V];40\r\n#Auto Range;Off\r\n#Null;On\r\n#Null Value[V];3.930E-04\r\n#Trigger Mode;AUTO\r\n#Serial No.;029970603\r\n#Version;01.207\r\n\r\n' +
  '"Logging Settings:"\r\n#Mode;Unlimited\r\n#Logging Interval[s];0.000\r\n#Logged By;Instrument control, FETC? polled, PC clock\r\n#UTC Offset;+01:00\r\n\r\n' +
  '"DCV[V];Flag;Timestamp";\r\n-5.77011919E+00;;09:30:00:000\r\n-5.76999999E+00;;09:30:00:100\r\n4.00000000E-06;;09:30:00:200\r\n1.23456789E+01;;09:30:00:300\r\n' +
  '-5.76960134E+00;;09:30:00:400\r\n-5.77000001E+00;;09:30:00:500\r\n-3.06651900E+00;;09:30:00:600\r\n-5.77011919E+00;;09:30:00:700\r\n-5.76999999E+00;;09:30:00:800\r\n' +
  ';Overrange;09:30:00:950\r\n;Invalid;09:30:01:050\r\n;Overrange;09:30:01:150\r\n';

const SUPPLY =
  '#Device;HMC8042\r\n#Format;LOG\r\n#Date;2026-12-15\r\n#Version;01.303-02.420-03.720\r\n#Serial No.;029979958\r\n\r\n#Mode;Unlimited\r\n' +
  '#Logging Interval[s];1.000\r\n#Logged By;Instrument control, MEAS polled, PC clock\r\n#UTC Offset;+01:00\r\n\r\n#Start Time;09:30:01\r\n\r\n' +
  'U1[V];I1[A];U2[V];I2[A];Timestamp\r\n5.0001;0.1002;;;09:30:01:000\r\n5.0002;0.1003;12.000;0.0005;09:30:02:000\r\n4.9999;0.0999;12.001;0.0004;09:30:04:000\r\n';

const sr = (t: number, text: (string | null)[], anyLive = true): SupplyReading => ({ t, v: [null, null], i: [null, null], text: text as SupplyReading['text'], anyLive });

test('M1 pin: an every-reading HMC meter and supply file fed by hand are byte for byte as before M1 (the default)', async () => {
  const b = await bench('2026-12-15T09:30:00.000+01:00');
  const log = new MeterLog(b.store, b.events, { model: 'HMC8012', serial: '029970603', firmware: '01.207' });
  assert.deepEqual([log.rate, log.format], [{ kind: 'every' }, 'hmc'], 'every reading in the HMC format is the default');
  log.setState(STATE);
  const t0 = b.clock.now();
  feed(log, t0, 9, 100);
  log.reading(reading(t0 + 950, '9.9E+37'));
  log.reading(reading(t0 + 1050, 'junk'));
  log.reading(reading(t0 + 1150, '1.5E+38'));
  const mf = log.file as LogFile;
  const sup = new SupplyLog(b.store, b.events, { model: 'HMC8042', serial: '029979958', firmware: '01.303-02.420-03.720' });
  sup.reading(sr(t0, ['5.000', '0.100', null, null], false));
  sup.reading(sr(t0 + 1000, ['5.0001', '0.1002', null, null]));
  sup.reading(sr(t0 + 2000, ['5.0002', '0.1003', '12.000', '0.0005']));
  sup.reading(sr(t0 + 3000, [null, null, null, null]));
  sup.reading(sr(t0 + 4000, ['4.9999', '0.0999', '12.001', '0.0004']));
  const sf = sup.file as LogFile;
  await b.idle();
  assert.equal(mf.name, 'HMC8012_029970603_1.CSV');
  assert.equal(sf.name, 'HMC8042_029979958_1.CSV');
  assert.equal(b.text(mf), METER);
  assert.equal(b.text(sf), SUPPLY);
  await b.end();
});

test('M1 pin: three minutes of a meter across midnight and two of a supply through the drivers hash as before M1', async () => {
  const b = await bench('2026-12-15T23:58:00.000+01:00');
  const m = meterRig(b, { rate: 'FAST' });
  await b.clock.run(m.meter.start());
  await b.clock.advance(180_000);
  await b.clock.run(m.meter.stop());
  const s = supplyRig(b);
  await b.clock.run(s.supply.start());
  s.sim.setMaster(true);
  await b.clock.advance(120_000);
  await b.clock.run(s.supply.stop());
  await b.idle();
  assert.deepEqual([m.log.stats.rows, s.log.stats.rows], [1856, 118]);
  assert.equal(sha(b.text(m.log.file as LogFile)), 'e05259e7a580185f21a309a68b756813e400e8d382ade1ab83d6bf9514715858');
  assert.equal(sha(b.text(s.log.file as LogFile)), '5802fbba4b51ad5b26ca903aaede7ab47fc83088aef0f27c5e18c2d768a7b93d');
  await b.end();
});
