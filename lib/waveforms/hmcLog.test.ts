// Step N1d-4 of docs/plotter/plan.md: the R&S HMC8012 and HMC804x logging files (hmcLog.ts; layouts in
// docs/plotter/notes-N1d.md §3.5, §3.6). The manuals' examples read with their units, header fields and instrument;
// timestamps as clock time from the header's date, midnight passed, without a date; flagged rows as gaps; the streamed
// and the whole-text reader agree at any chunk size; tolerant forms (tab, comma separator, quotes, extra columns, no
// timestamp); refusals.
import assert from 'node:assert/strict';
import test from 'node:test';
import { hmcTimeMs, isHmcLog, parseHmcLog } from './hmcLog';
import { parseWaveformText } from './loaders';
import { byteSource, streamWaveform } from './stream/index';

const DMM = [
  'Rohde&Schwarz HMC8012 -Log-File',
  'Date: 2016-02-08',
  'Start Time: 00:02:53',
  'Stop Time: 00:03:11',
  'Measurement Settings:',
  '#ADC Rate: Fast',
  '#AC Filter: ------',
  '#Input Imp.: 10M',
  'Logging Settings:',
  '#Mode;Unlimited',
  '#Logging Interval[s];1.000',
  '#Specified Logging Count ------',
  '#Specified Logging Time[s] -----',
  'Actual Count: 3',
  '"DCV[V];ACV[V];Flag;Timestamp"',
  '0,031153;0,004516; ;00:02:53:974',
  '0,031160;0,004520;clipped;00:02:54:975',
  '-0,000012;1,5E-03; ;00:02:55:976',
].join('\r\n');

const PSU = [
  '#Device;R&S\u00aeHMC8043',
  '#Device Name;Device under test HM',
  '#Format;LOG',
  '#Date;2000-01-01',
  '#Version;00.014-02.301-03.651',
  '#Serial No.;NO SERIAL NUMBER',
  '#Mode;Unlimited',
  '#Logging Interval[s];1.000',
  '#Specified Logging Count;-----',
  '#CH1 Voltage Target[V];25.050',
  '#CH1 OVP[V];26.000',
  '#Start Time;23:59:58',
  '#Actual Count; 4',
  'U1[V];I1[A];U2[V];I2[A];U3[V];I3[A];Timestamp',
  '1.000;0.0010;2.000;0.0020;3.000;0.0030;23:59:58:500',
  '1.001;0.0011;2.001;0.0021;3.001;0.0031;23:59:59:500',
  '1.002;0.0012;2.002;0.0022;3.002;0.0032;00:00:00:500',
  '1.003;0.0013;2.003;0.0023;3.003;0.0033;00:00:01:500',
  '',
].join('\n');

const field = (ds: { sourceInfo?: { fields: { key: string; value: string; unit?: string }[] } }, key: string) => ds.sourceInfo?.fields.find((f) => f.key === key);

test('recognition: T4, T5 and near-misses', () => {
  assert.ok(isHmcLog(DMM));
  assert.ok(isHmcLog(PSU));
  assert.ok(isHmcLog(`\ufeff${PSU}`));
  assert.ok(isHmcLog(PSU.replace('\u00ae', '\u00c2\u00ae')), 'the ® as two Latin-1 characters');
  assert.ok(!isHmcLog(PSU.replace('#Format;LOG', '#Format;CSV')));
  assert.ok(!isHmcLog('#Device;R&S RTB2004\n#Format;LOG\n'));
  assert.ok(!isHmcLog('time;U1[V]\n0;1\n'));
  assert.equal(hmcTimeMs('00:02:53:974'), 173974);
  assert.equal(hmcTimeMs('1:02:03.5'), 3723500);
  assert.equal(hmcTimeMs(' 23:59:59:999 '), 86399999);
  assert.ok(Number.isNaN(hmcTimeMs('24:00:00:000')));
  assert.ok(Number.isNaN(hmcTimeMs('00:60:00:000')));
  assert.ok(Number.isNaN(hmcTimeMs('ab:cd:ef:ghi')));
});

test('HMC8012: the manual example with decimal comma, units, flag as a gap, clock time from the date', () => {
  const ds = parseWaveformText(DMM, 'dmm.csv');
  assert.equal(ds.sourceInfo?.reader, 'rsHmcLog');
  assert.deepEqual(ds.sourceInfo?.instrument, { vendor: 'Rohde & Schwarz', model: 'HMC8012' });
  assert.deepEqual(ds.channels.map((c) => [c.name, c.unit]), [['DCV', 'V'], ['ACV', 'V']]);
  assert.deepEqual([...ds.x], [0, 1.001, 2.002]);
  assert.equal(ds.channels[0].values[0], 0.031153);
  assert.ok(Number.isNaN(ds.channels[0].values[1]) && Number.isNaN(ds.channels[1].values[1]), 'clipped row is a gap');
  assert.equal(ds.channels[1].values[2], 1.5e-3);
  assert.equal(ds.timeOrigin, new Date(2016, 1, 8, 0, 2, 53, 974).getTime() / 1000);
  assert.equal(field(ds, 'Decimal mark')?.value, 'comma');
  assert.deepEqual(field(ds, 'Logging Interval'), { key: 'Logging Interval', value: '1.000', unit: 's' });
  assert.equal(field(ds, 'Specified Logging Time')?.value, '-----');
  assert.equal(field(ds, 'ADC Rate')?.value, 'Fast');
  assert.equal(field(ds, 'Functions')?.value, 'DCV, ACV');
  assert.match(field(ds, 'Flagged rows (gaps)')?.value ?? '', /^1 \(clipped\)$/);
  assert.deepEqual(ds.warnings.filter((w) => /logged/.test(w)), []);
});

test('HMC8043: three channels, header fields, midnight passed, streamed equals whole at any chunk size', async () => {
  const whole = parseHmcLog(PSU, 'psu.csv');
  assert.deepEqual(whole.channels.map((c) => `${c.name}[${c.unit}]`), ['U1[V]', 'I1[A]', 'U2[V]', 'I2[A]', 'U3[V]', 'I3[A]']);
  assert.deepEqual([...whole.x], [0, 1, 2, 3]);
  assert.equal(whole.timeOrigin, new Date(2000, 0, 1, 23, 59, 58, 500).getTime() / 1000);
  assert.deepEqual(whole.sourceInfo?.instrument, { vendor: 'Rohde & Schwarz', model: 'HMC8043', firmware: '00.014-02.301-03.651' });
  assert.equal(field(whole, 'Device Name')?.value, 'Device under test HM');
  assert.deepEqual(field(whole, 'CH1 OVP'), { key: 'CH1 OVP', value: '26.000', unit: 'V' });
  assert.equal(field(whole, 'Decimal mark')?.value, 'point');
  assert.equal(whole.channels[5].values[3], 0.0033);
  const bytes = new TextEncoder().encode(PSU.replace('\u00ae', '\u00ae'));
  for (const chunk of [1, 7, 64, 1 << 20]) {
    const { ds, skipped } = await streamWaveform(byteSource(bytes), 'psu.csv', { precision: 'f64' }, { chunkBytes: chunk });
    assert.equal(skipped.malformed, 0);
    assert.deepEqual([...ds.x], [...whole.x], `chunk ${chunk}`);
    for (let k = 0; k < 6; k++) assert.deepEqual([...ds.channels[k].values], [...whole.channels[k].values]);
    assert.equal(ds.timeOrigin, whole.timeOrigin);
    assert.equal(ds.sourceInfo?.instrument?.model, 'HMC8043');
  }
  // Latin-1 ® (one byte 0xAE, not UTF-8): still recognised through the replacement character.
  const latin = new Uint8Array(bytes.length - 1);
  const at = bytes.indexOf(0xc2);
  latin.set(bytes.subarray(0, at));
  latin.set(bytes.subarray(at + 1), at);
  const r = await streamWaveform(byteSource(latin), 'psu.csv', { precision: 'f64' });
  assert.equal(r.ds.sourceInfo?.instrument?.model, 'HMC8043');
});

test('tolerant forms: tab, comma separator, typographic quotes, extra columns, trailing separator, no date, no timestamp', () => {
  const tab = parseHmcLog(PSU.replace('#Date;2000-01-01\n', '').replace(/;/g, '\t'), 'psu.txt');
  assert.equal(tab.format, 'tsv');
  assert.equal(tab.timeOrigin, undefined);
  assert.deepEqual([...tab.x], [0, 1, 2, 3]);
  assert.equal(field(tab, 'Time column')?.value, 'time of day, no date in the header');
  const comma = parseHmcLog(DMM.replace(/0,0/g, '0.0').replace(/1,5E/, '1.5E').replace(/-0,000012/, '-0.000012').replace(/;/g, ','), 'dmm.csv');
  assert.equal(comma.channels[0].values[2], -0.000012);
  const quoted = parseHmcLog(DMM.replace('"DCV[V];ACV[V];Flag;Timestamp"', '\u201cDCV[V];ACV[V];Flag;Timestamp\u201d'), 'dmm.csv');
  assert.equal(quoted.channels.length, 2);
  const extra = parseHmcLog(PSU.replace('U3[V];I3[A];Timestamp', 'U3[V];I3[A];P1[W];Timestamp;').replace(/(;\d\d:\d\d:\d\d:\d{3})/g, (m) => `;1.5${m};`).replace(/0\.0033;1\.5/, '0.0033;2.5'), 'psu.csv');
  assert.deepEqual(extra.channels.map((c) => c.name), ['U1', 'I1', 'U2', 'I2', 'U3', 'I3', 'P1']);
  assert.equal(extra.channels[6].unit, 'W');
  assert.deepEqual([...extra.channels[6].values], [1.5, 1.5, 1.5, 2.5]);
  const noTs = parseHmcLog(PSU.replace(';Timestamp', '').replace(/;\d\d:\d\d:\d\d:\d{3}/g, '').replace('[s];1.000', '[s];0.5'), 'psu.csv');
  assert.deepEqual([...noTs.x], [0, 0.5, 1, 1.5]);
});

test('ragged lines skipped and counted; header counts not trusted; refusals', async () => {
  const ragged = parseHmcLog(PSU.replace('1.001;0.0011;2.001;0.0021;3.001;0.0031;23:59:59:500', '1.001;0.0011;23:59:59:500').replace('#Actual Count; 4', '#Actual Count; 99999999999999'), 'psu.csv');
  assert.equal(ragged.x.length, 3);
  assert.ok(ragged.warnings.some((w) => /Skipped 1 line\(s\) with fewer than 7 fields/.test(w)));
  assert.ok(ragged.warnings.some((w) => /99999999999999 value\(s\) were logged; 3 row\(s\)/.test(w)));
  const { skipped } = await streamWaveform(byteSource(new TextEncoder().encode(PSU.replace('1.002;0.0012;', 'x;'))), 'p.csv', {});
  assert.equal(skipped.malformed, 1);
  assert.equal(skipped.first?.line, 17);
  assert.throws(() => parseHmcLog(PSU.split('U1[V]')[0], 'p.csv'), /no column line/);
  assert.throws(() => parseHmcLog(`${PSU.split('U1[V]')[0]}1.0;2.0;00:00:00:000\n`, 'p.csv'), /holds data before any column line/);
  assert.throws(() => parseHmcLog(`${PSU.split('1.001')[0]}`, 'p.csv'), /fewer than 2 rows/);
  assert.throws(() => parseHmcLog(PSU.replace('U1[V];I1[A];U2[V];I2[A];U3[V];I3[A];Timestamp', 'Flag;Timestamp'), 'p.csv'), /names no measured values/);
  // A header that never ends: refused at the text header cap, not read into memory without end.
  const big = `#Device;R&S HMC8042\n#Format;LOG\n${'#Comment;xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx\n'.repeat(20000)}`;
  await assert.rejects(streamWaveform(byteSource(new TextEncoder().encode(big)), 'big.csv', {}), (e: Error & { code?: string }) => /header/i.test(e.message) || e.code === 'header');
});
