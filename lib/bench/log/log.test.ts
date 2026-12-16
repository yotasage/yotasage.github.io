import test from 'node:test';
import assert from 'node:assert/strict';

import { groupParts, joinLog, readPart } from '../../inl/logs';
import type { Part } from '../../inl/types';
import type { LogFile } from '../../serial/logger/sink';
import { parseHmcLog } from '../../waveforms/hmcLog';
import { DISPLAY_MS } from '../drivers/hmc8012';
import { MeterLog } from './instrumentLog';
import { bench, dataRows, dsTimes, ENC, eventLines, feed, hash, kindsOf, meterRig, names, reading, STATE, supplyRig, TEXTS } from './testrig';

// --- D40: both readers ---------------------------------------------------------------------------------------------

test('D40 meter: three minutes through the E1 driver read back by both readers: rows, full precision, times to the ms', async (t) => {
  const b = await bench('2026-12-15T09:30:00.000+01:00');
  const r = meterRig(b);
  await b.clock.run(r.meter.start());
  await b.clock.advance(180_000);
  await b.clock.run(r.meter.stop());
  const file = r.log.file as LogFile;
  assert.equal(file.name, 'HMC8012_029645241_1.CSV');
  const text = b.text(file);
  const n = r.readings.length;
  t.diagnostic(`${n} rows, ${text.length} bytes, ${Math.round(r.log.bytesPerHour())} bytes an hour`);
  assert.ok(n >= 895 && n <= 902, `${n} rows`);
  // The simulator's own list: what every conversion gave and when.
  const truth = r.sim.convText.slice(r.first, r.first + n);
  const truthT = r.sim.convT.slice(r.first, r.first + n);
  assert.deepEqual(r.readings.map((x) => x.text), truth);
  const want = r.readings.map((x) => b.wall(x.t));
  for (let i = 0; i < n; i++) {
    const late = want[i] - (truthT[i] + b.time.offsetMs);
    // A change is seen up to a display tick after its conversion (X1), then within a poll gap and the reply time.
    assert.ok(late > -1 && late < DISPLAY_MS + 25 + 45, `row ${i} is stamped ${late} ms after its conversion`);
  }
  // The file itself: the text as sent.
  const rows = dataRows(text);
  assert.equal(rows.length, n);
  for (let i = 0; i < n; i++) assert.equal(rows[i].split(';')[0], truth[i]);
  assert.ok(text.startsWith('"Rohde&Schwarz HMC8012 -Log-File"\r\n"Date:"; 2026-12-15\r\n"Start Time:"; 09:30:0'));
  assert.ok(text.includes('#ADC Rate;Slow\r\n#Function;DCV\r\n#Range[V];40\r\n#Auto Range;Off\r\n#Null;Off\r\n#Null Value[V];0.000E+00\r\n#Trigger Mode;AUTO\r\n#Serial No.;029645241\r\n#Version;01.207\r\n'));
  assert.ok(!/Stop Time|Actual Count/.test(text));
  // The plotter's reader.
  const ds = parseHmcLog(text, file.name);
  assert.deepEqual(ds.warnings, []);
  assert.equal(ds.channels.length, 1);
  assert.deepEqual([ds.channels[0].name, ds.channels[0].unit, ds.x.length], ['DCV', 'V', n]);
  assert.deepEqual(Array.from(ds.channels[0].values as Float64Array), truth.map(Number));
  assert.deepEqual(dsTimes(ds), want);
  assert.deepEqual([ds.sourceInfo?.instrument?.model, ds.sourceInfo?.instrument?.serial, ds.sourceInfo?.instrument?.firmware], ['HMC8012', '029645241', '01.207']);
  // The INL & DNL analyser's reader.
  const part = await readPart({ name: file.name, data: ENC.encode(text) });
  assert.deepEqual([part.channel, part.unit, part.values.length, part.nanCount, part.flagged], ['DCV', 'V', n, 0, 0]);
  assert.deepEqual(Array.from(part.values), truth.map(Number));
  assert.deepEqual(Array.from(part.tAbsMs as Float64Array), want);
  assert.deepEqual(part.source.warnings, []);
  assert.deepEqual([r.log.stats.rows, r.log.stats.files, r.log.stats.bytes, r.log.stats.backSteps], [n, 1, text.length, 0]);
  assert.deepEqual([r.log.entry?.name, r.log.entry?.bytes, r.log.entry?.records], [file.name, text.length, n]);
  assert.ok(Math.abs(r.log.bytesPerHour() - 31 * 5 * 3600) < 3000, 'about 31 bytes a row, 5 rows a second');
  await b.end();
  assert.equal(b.clock.live, 0);
});

test('D40 supply: two minutes with CH1 live read back by both readers, CH2 blank', async () => {
  const b = await bench('2026-12-15T09:30:00.000+01:00');
  const r = supplyRig(b);
  r.sim.setMaster(true);
  await b.clock.run(r.supply.start());
  await b.clock.advance(120_000);
  await b.clock.run(r.supply.stop());
  const file = r.log.file as LogFile;
  assert.equal(file.name, 'HMC8042_029979958_1.CSV');
  const text = b.text(file);
  const kept = r.readings.filter((x) => x.anyLive && x.text.some((s) => s !== null));
  const n = kept.length;
  assert.ok(n >= 115 && n <= 122, `${n} rows`);
  assert.ok(r.readings.length > n, 'the first polls of a live channel are not trusted yet and give no row');
  assert.equal(r.log.stats.skipped, r.readings.filter((x) => x.anyLive).length - n);
  const rows = dataRows(text);
  assert.equal(rows.length, n);
  for (let i = 0; i < n; i++) {
    const f = rows[i].split(';');
    assert.deepEqual(f.slice(0, 4), [kept[i].text[0], kept[i].text[1], '', '']);
    assert.match(f[4], /^\d\d:\d\d:\d\d:\d\d\d$/);
  }
  const want = kept.map((x) => b.wall(x.t));
  const ds = parseHmcLog(text, file.name);
  assert.deepEqual(ds.channels.map((c) => `${c.name}[${c.unit}]`), ['U1[V]', 'I1[A]', 'U2[V]', 'I2[A]']);
  assert.deepEqual(Array.from(ds.channels[0].values as Float64Array), kept.map((x) => Number(x.text[0])));
  assert.deepEqual(Array.from(ds.channels[0].values as Float64Array), kept.map((x) => x.v[0]));
  assert.deepEqual(Array.from(ds.channels[1].values as Float64Array), kept.map((x) => x.i[0]));
  assert.ok(Array.from(ds.channels[2].values as Float64Array).every((v) => v !== v), 'the off channel is a gap, never 0 V');
  assert.deepEqual(dsTimes(ds), want);
  assert.deepEqual(ds.warnings, [`${2 * n} value field(s) were not numbers and are shown as gaps.`]);
  assert.deepEqual([ds.sourceInfo?.instrument?.model, ds.sourceInfo?.instrument?.serial], ['HMC8042', '029979958']);
  const part = await readPart({ name: file.name, data: ENC.encode(text) });
  assert.deepEqual([part.channel, part.unit, part.values.length], ['U1', 'V', n]);
  assert.deepEqual(Array.from(part.tAbsMs as Float64Array), want);
  await b.end();
  assert.equal(b.clock.live, 0);
});

// --- midnight ------------------------------------------------------------------------------------------------------

test('a run crossing midnight inside one file reads back with the right day on both readers', async () => {
  const b = await bench('2026-12-15T23:59:00.000+01:00');
  const r = meterRig(b);
  await b.clock.run(r.meter.start());
  await b.clock.advance(120_000);
  await b.clock.run(r.meter.stop());
  const file = r.log.file as LogFile;
  const text = b.text(file);
  assert.equal(r.log.stats.files, 1);
  assert.ok(text.includes('"Date:"; 2026-12-15\r\n'));
  const want = r.readings.map((x) => b.wall(x.t));
  const midnight = Date.parse('2026-12-16T00:00:00.000+01:00');
  const after = want.filter((w) => w >= midnight).length;
  assert.ok(after > 250 && want.length - after > 250, `${want.length - after} rows before midnight, ${after} after`);
  const rows = dataRows(text);
  assert.match(rows[want.length - after - 1], /;23:59:59:\d\d\d$/);
  assert.match(rows[want.length - after], /;00:00:00:\d\d\d$/);
  const ds = parseHmcLog(text, file.name);
  assert.deepEqual(ds.warnings, []);
  assert.deepEqual(dsTimes(ds), want);
  const part = await readPart({ name: file.name, data: ENC.encode(text) });
  assert.deepEqual(Array.from(part.tAbsMs as Float64Array), want);
  assert.equal(part.endMs, want[want.length - 1]);
  await b.end();
});

test('D50: two files of one meter, a reload between them and midnight in the gap, join into one log', async () => {
  const b1 = await bench('2026-12-15T23:58:30.000+01:00');
  const r1 = meterRig(b1);
  await b1.clock.run(r1.meter.start());
  await b1.clock.advance(60_000);
  await b1.clock.run(r1.meter.stop());
  const f1 = r1.log.file as LogFile;
  const t1 = b1.text(f1);
  r1.log.stop(b1.clock.now());
  await b1.end();
  // The page is loaded again: a new store, events file and log over the same root, the same instrument.
  await b1.clock.advance(60_000);
  const b2 = await bench('', b1);
  assert.notEqual(b2.store.session, b1.store.session);
  const r2 = meterRig(b2);
  await b2.clock.run(r2.meter.start());
  await b2.clock.advance(60_000);
  await b2.clock.run(r2.meter.stop());
  const f2 = r2.log.file as LogFile;
  const t2 = b2.text(f2);
  assert.deepEqual([f1.name, f2.name], ['HMC8012_029645241_1.CSV', 'HMC8012_029645241_2.CSV']);
  assert.ok(t1.includes('"Date:"; 2026-12-15\r\n') && t2.includes('"Date:"; 2026-12-16\r\n"Start Time:"; 00:00:3'));
  assert.ok(t2.includes('#Serial No.;029645241\r\n'), 'the second file has a full header');
  const parts: Part[] = [await readPart({ name: f2.name, data: ENC.encode(t2) }), await readPart({ name: f1.name, data: ENC.encode(t1) })];
  const logs = groupParts(parts);
  assert.equal(logs.length, 1);
  assert.deepEqual(logs[0].parts, [parts[1].id, parts[0].id]);
  assert.equal(logs[0].reasons[1].kind, 'continues');
  const view = joinLog(logs[0], parts);
  const want = r1.readings.concat(r2.readings).map((x) => b1.wall(x.t));
  assert.equal(view.timed, true);
  assert.deepEqual(Array.from(view.tMs), want);
  for (let i = 1; i < view.n; i++) assert.ok(view.tMs[i] > view.tMs[i - 1], `row ${i}`);
  assert.deepEqual(Array.from(view.values), r1.readings.concat(r2.readings).map((x) => Number(x.text)));
  const midnight = Date.parse('2026-12-16T00:00:00.000+01:00');
  assert.ok(view.tMs[r1.readings.length - 1] < midnight && view.tMs[r1.readings.length] > midnight);
  await b2.end();
  assert.equal(b2.clock.live, 0);
});

// --- D52 -----------------------------------------------------------------------------------------------------------

test('D52: a supply with every output off writes no file and an event; rows come when an output goes live', async () => {
  const b = await bench('2026-12-15T09:30:00.000+01:00');
  const r = supplyRig(b);
  await b.clock.run(r.supply.start());
  await b.clock.advance(20_000);
  assert.ok(r.readings.length >= 18 && r.readings.every((x) => !x.anyLive));
  assert.equal(r.log.entry, null);
  assert.deepEqual(names(b.store.list()), [], 'no data file');
  assert.deepEqual([r.log.stats.rows, r.log.stats.files, r.log.stats.bytes, r.log.live], [0, 0, 0, false]);
  assert.deepEqual(kindsOf(b.eventsText(), r.log.source).filter((k) => k === 'outputs-off' || k === 'output-live' || k === 'file'), ['outputs-off']);
  // The master goes on: CH1 is live, CH2 stays off.
  r.sim.setMaster(true);
  await b.clock.advance(20_000);
  const file = r.log.file as LogFile;
  assert.deepEqual(names(b.store.list()), ['HMC8042_029979958_1.CSV']);
  const rows1 = r.log.stats.rows;
  assert.ok(rows1 >= 17 && rows1 <= 20, `${rows1} rows`);
  for (const row of dataRows(b.text(file))) assert.match(row, /^\d[\d.E+-]*;\d[\d.E+-]*;;;\d\d:\d\d:\d\d:\d\d\d$/);
  // Off again: no rows, one more event; on again within the hour: the same file goes on.
  r.sim.setMaster(false);
  await b.clock.advance(20_000);
  const rowsOff = r.log.stats.rows;
  await b.clock.advance(20_000);
  assert.equal(r.log.stats.rows, rowsOff, 'no row while every output is off');
  assert.ok(rowsOff - rows1 <= 2);
  r.sim.setMaster(true);
  await b.clock.advance(20_000);
  await b.clock.run(r.supply.stop());
  assert.equal(r.log.stats.files, 1);
  assert.deepEqual(kindsOf(b.eventsText(), r.log.source).filter((k) => k === 'outputs-off' || k === 'output-live' || k === 'file'), ['outputs-off', 'output-live', 'file', 'outputs-off', 'output-live']);
  assert.deepEqual(kindsOf(b.eventsText(), r.log.source).filter((k) => k === 'master'), ['master', 'master', 'master']);
  const text = b.text(file);
  const kept = r.readings.filter((x) => x.anyLive && x.text.some((s) => s !== null));
  const ds = parseHmcLog(text, file.name);
  assert.equal(ds.x.length, kept.length);
  assert.equal(ds.x.length, r.log.stats.rows);
  assert.deepEqual(dsTimes(ds), kept.map((x) => b.wall(x.t)));
  assert.ok(Array.from(ds.channels[3].values as Float64Array).every((v) => v !== v));
  await b.end();
  assert.equal(b.clock.live, 0);
});

// --- new files -----------------------------------------------------------------------------------------------------

test('a new file with a full header when function, range or rate changes; the number counts up', async () => {
  const b = await bench('2026-12-15T09:30:00.000+01:00');
  const r = meterRig(b);
  await b.clock.run(r.meter.start());
  await b.clock.advance(5000);
  const f1 = r.log.file as LogFile;
  assert.notEqual(f1, null);
  r.sim.set({ rate: 'MED' });
  await b.clock.advance(15_000); // the driver reads the state again every 10 s
  const f2 = r.log.file as LogFile;
  assert.notEqual(f1, f2);
  r.sim.set({ nullOn: true, nullValue: 1e-3 });
  await b.clock.advance(15_000);
  assert.equal(r.log.file, f2, 'null is not function, range or rate: the same file');
  r.sim.input = (t) => 0.01 + 1e-6 * hash(Math.round(t * 16));
  r.sim.set({ func: 'CURR', range: 0.02 });
  await b.clock.advance(15_000);
  await b.clock.run(r.meter.stop());
  const f3 = r.log.file as LogFile;
  assert.deepEqual([f1.name, f2.name, f3.name], ['HMC8012_029645241_1.CSV', 'HMC8012_029645241_2.CSV', 'HMC8012_029645241_3.CSV']);
  const [t1, t2, t3] = [b.text(f1), b.text(f2), b.text(f3)];
  assert.ok(t1.includes('#ADC Rate;Slow\r\n#Function;DCV\r\n') && t2.includes('#ADC Rate;Medium\r\n#Function;DCV\r\n') && t3.includes('#ADC Rate;Medium\r\n#Function;DCI\r\n#Range[A];0.02\r\n'));
  assert.ok(t3.includes('"DCI[A];Flag;Timestamp";\r\n'));
  for (const [f, text] of [[f1, t1], [f2, t2], [f3, t3]] as const) {
    const ds = parseHmcLog(text, f.name);
    assert.equal(ds.x.length, f.records);
    assert.deepEqual(ds.warnings, []);
  }
  assert.equal(f1.records + f2.records + f3.records, r.readings.length);
  const list = b.store.list().filter((f) => f.kind === 'data');
  assert.deepEqual(list.map((f) => [f.name, f.model, f.serial, f.n, f.state, f.rows]), [
    [f1.name, 'HMC8012', '029645241', 1, 'ready', f1.records], [f2.name, 'HMC8012', '029645241', 2, 'ready', f2.records], [f3.name, 'HMC8012', '029645241', 3, 'writing', f3.records],
  ]);
  const ev = eventLines(b.eventsText()).filter((f) => f[2] === 'file' || f[2] === 'file-closed' || f[2] === 'settings').map((f) => `${f[2]} ${f[3].split(';')[0]}`);
  assert.deepEqual(ev, [
    `file name=${f1.name}`, 'settings changed=rate', `file-closed name=${f1.name}`, `file name=${f2.name}`, 'settings changed=nullOn,nullValue',
    'settings changed=func,range,autoRange,nullOn,nullValue', `file-closed name=${f2.name}`, `file name=${f3.name}`,
  ]);
  assert.ok(b.eventsText().includes(`\tfile\tname=${f2.name}; reason=settings\n`));
  await b.end();
});

test('D26: a lost meter goes on in the same file when it is back; after a power cycle a new file starts', async () => {
  const b = await bench('2026-12-15T09:30:00.000+01:00');
  let r = meterRig(b);
  await b.clock.run(r.meter.start());
  await b.clock.advance(5000);
  const f1 = r.log.file as LogFile;
  r.link.drop('the cable');
  await b.clock.advance(30_000);
  const lost = r.readings.length;
  assert.ok(r.events.some((e) => e.kind === 'gap' && e.open && e.reason === 'fault'));
  // Back on a new link: a new driver feeds the same log.
  r = meterRig(b, {}, r);
  await b.clock.run(r.meter.start());
  await b.clock.advance(5000);
  assert.equal(r.log.file, f1, 'the same file');
  assert.ok(r.readings.length > lost + 20);
  assert.ok(r.readings[lost].t - r.readings[lost - 1].t > 30_000);
  // Off and on again.
  r.link.drop('power');
  r.sim.powerCycle();
  await b.clock.advance(10_000);
  r.log.powerCycled(b.clock.now());
  const before = r.readings.length;
  r = meterRig(b, {}, r);
  await b.clock.run(r.meter.start());
  await b.clock.advance(5000);
  await b.clock.run(r.meter.stop());
  const f2 = r.log.file as LogFile;
  assert.deepEqual([f1.name, f2.name], ['HMC8012_029645241_1.CSV', 'HMC8012_029645241_2.CSV']);
  assert.deepEqual([f1.records, f2.records], [before, r.readings.length - before]);
  const ds = parseHmcLog(b.text(f1), f1.name);
  assert.deepEqual(dsTimes(ds), r.readings.slice(0, before).map((x) => b.wall(x.t)));
  const kinds = kindsOf(b.eventsText(), r.log.source).filter((k) => /^(gap|file|power-cycle|file-closed|state)$/.test(k));
  assert.deepEqual(kinds, ['state', 'file', 'gap', 'state', 'gap', 'power-cycle', 'state', 'file-closed', 'file', 'gap']);
  assert.ok(b.eventsText().includes(`\tfile\tname=${f2.name}; reason=power cycle\n`));
  await b.end();
  assert.equal(b.clock.live, 0);
});

test('a gap of an hour or less stays in the file, a longer one starts a new file, so no gap hides a day', async () => {
  const b = await bench('2026-12-15T22:00:00.000+01:00');
  const log = new MeterLog(b.store, b.events, { model: 'HMC8012', serial: '029970603', firmware: '01.207' });
  log.reading(reading(b.clock.now(), TEXTS[0]));
  assert.deepEqual([log.file, log.stats.skipped], [null, 1], 'no row before the state is known');
  log.setState(STATE);
  const t0 = b.clock.now();
  const all = feed(log, t0, 10, 200);
  const f1 = log.file as LogFile;
  feed(log, t0 + 1800 + 3_600_000, 10, 200, all); // exactly an hour after the row before
  assert.equal(log.file, f1);
  feed(log, t0 + 3600 + 2 * 3_600_000 + 1, 10, 200, all); // an hour and 1 ms: after midnight
  const f2 = log.file as LogFile;
  assert.notEqual(f2, f1);
  await b.idle();
  assert.deepEqual([f1.name, f1.records, f2.name, f2.records], ['HMC8012_029970603_1.CSV', 20, 'HMC8012_029970603_2.CSV', 10]);
  assert.ok(b.text(f2).includes('"Date:"; 2026-12-16\r\n"Start Time:"; 00:00:03\r\n'));
  assert.ok(b.eventsText().includes(`\tfile\tname=${f2.name}; reason=gap\n`));
  // A gap of 13 hours inside one file would read as the same day; with the rule it cannot be written.
  const parts = [await readPart({ name: f1.name, data: ENC.encode(b.text(f1)) }), await readPart({ name: f2.name, data: ENC.encode(b.text(f2)) })];
  const view = joinLog(groupParts(parts)[0], parts);
  assert.deepEqual(Array.from(view.tMs), all.map((x) => b.wall(x.t)));
  // A stamp that goes back is written at the time of the row before, and counted.
  log.reading(reading(all[all.length - 1].t - 50, TEXTS[1]));
  assert.equal(log.stats.backSteps, 1);
  const rows = dataRows(b.text(f2));
  assert.equal(rows[10].slice(-12), rows[9].slice(-12));
  // An over-range reading and a reply that is no number keep their rows, flagged.
  const t = all[all.length - 1].t;
  log.reading(reading(t + 200, '9.90000000E+37'));
  log.reading({ t: t + 400, value: Number.NaN, text: 'what', kept: 'changed', conv: t + 400 });
  log.reading({ t: t + 600, value: Number.NaN, text: '4.98000000E+01', kept: 'changed', conv: t + 600 });
  assert.deepEqual(dataRows(b.text(f2)).slice(11).map((x) => x.slice(0, -13)), [';Overrange', ';Invalid', '4.98000000E+01;Overrange']);
  const ds = parseHmcLog(b.text(f2), f2.name);
  assert.equal(ds.x.length, 14);
  assert.deepEqual(ds.channels.map((c) => c.name), ['DCV', 'Overrange', 'Invalid']);
  assert.deepEqual(Array.from(ds.channels[0].values as Float64Array).slice(11).map((v) => (v !== v ? null : v)), [null, null, 49.8]);
  await b.end();
});

test('daylight saving: a new file when the UTC offset changes, so every row reads back at its instant', async () => {
  // 2026-03-29: 02:00 at +01:00 becomes 03:00 at +02:00. The log starts 5 s before.
  const b = await bench('2026-03-29T01:59:55.000+01:00');
  const log = new MeterLog(b.store, b.events, { model: 'HMC8012', serial: '029970603', firmware: '01.207' });
  log.setState(STATE);
  const all = feed(log, b.clock.now(), 50, 200);
  await b.idle();
  const files = b.store.list().filter((f) => f.kind === 'data');
  assert.deepEqual(files.map((f) => [f.name, f.rows]), [['HMC8012_029970603_1.CSV', 25], ['HMC8012_029970603_2.CSV', 25]]);
  const f2 = log.file as LogFile;
  const t2 = b.text(f2);
  assert.ok(t2.includes('"Start Time:"; 03:00:00\r\n') && t2.includes('#UTC Offset;+02:00\r\n'));
  assert.ok(b.eventsText().includes(`\tfile\tname=${f2.name}; reason=utc offset\n`));
  assert.deepEqual(dsTimes(parseHmcLog(t2, f2.name)), all.slice(25).map((x) => b.wall(x.t)));
  assert.equal(b.wall(all[25].t), Date.parse('2026-03-29T03:00:00.000+02:00'));
  await b.end();
});
