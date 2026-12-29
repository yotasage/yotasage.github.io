import test from 'node:test';
import assert from 'node:assert/strict';

import { readPart } from '../../inl/logs';
import type { MemDir } from '../../serial/logger/fakefs';
import type { LogFile } from '../../serial/logger/sink';
import { parseHmcLog } from '../../waveforms/hmcLog';
import { settle } from '../clock';
import type { MeterReading } from '../drivers/hmc8012';
import type { SupplyState } from '../drivers/hmc8042';
import { KINDS } from './events';
import { MeterLog, SupplyLog } from './instrumentLog';
import { type BenchStore, recoveredBlob, recoverFiles, removeRecovered, tidy } from './store';
import { bench, dataRows, DEC, dsTimes, ENC, feed, meterRig, names, STATE, TEXTS } from './testrig';

// --- the events file -----------------------------------------------------------------------------------------------

test('the events file: every kind of line, a clock pair at the start and every hour, and nothing of it in a data file', async () => {
  const b = await bench('2026-12-15T09:30:00.000+01:00');
  const ev = b.events;
  const now = (): number => b.clock.now();
  const meter = new MeterLog(b.store, ev, { model: 'HMC8012', serial: '029970603', firmware: '01.207' });
  const supply = new SupplyLog(b.store, ev, { model: 'HMC8042', serial: '029979958', firmware: '01.303' });
  const M = meter.source;
  const S = supply.source;
  ev.connect(now(), { kind: 'instrument', idn: 'HAMEG,HMC8012,029970603,01.207', maker: 'HAMEG', model: 'HMC8012', serial: '029970603', firmware: '01.207', driver: 'hmc8012', key: M }, 'COM7');
  ev.present(now(), { kind: 'instrument', idn: 'HAMEG,HMC8012,029970603,01.207', maker: 'HAMEG', model: 'HMC8012', serial: '029970603', firmware: '01.207', driver: 'hmc8012', key: M }, 'COM7', 'connected', false);
  ev.line(now(), M, 'auto-start', 'joined the run');
  // K1's kinds, once each (the worker's own lines are checked in worker/console.test.ts and stream.test.ts).
  ev.line(now(), M, 'console', 'query=SYST:ERR?; ms=2.4; reply=0,"No error"');
  ev.line(now(), M, 'nickname', 'from=; to=Left meter');
  ev.line(now(), 'session', 'stream-stop', 'port=COM9; sent=DATA:STREAM 0; drained=1; quiet=yes');
  // M1's kinds (the worker's own lines are checked in worker/stopAfter.test.ts and plans.test.ts).
  ev.line(now(), M, 'plan', 'rate=mean 10 s; format=csv; applies=now');
  ev.line(now(), 'session', 'stop-after', 'at=2026-12-15T11:30:00.000+01:00');
  ev.line(now(), 'session', 'scheduled-stop', 'at=2026-12-15T11:30:00.000+01:00; stopped=HMC8012:029970603');
  // M4's kinds (the worker's own lines are checked in worker/clocks.test.ts).
  ev.line(now(), M, 'clock', 'offset_s=-6.116; unc_ms=2.4; why=connect');
  ev.line(now(), M, 'clock-set', 'result=set; before_s=-6.116; after_s=0.002; unc_ms=2.4');
  // M5's kind (the worker's own lines are checked in worker/stick.test.ts).
  ev.line(now(), M, 'stick', 'action=read; where=EXT; name=A2.CSV; result=saved; bytes=10024');
  ev.line(now(), 'session', 'folder', 'action=set; name=Logs');
  ev.line(now(), M, 'rx-error', 'error=FramingError; count=1; port=USB 0aad:00ff (1); message=A framing error was detected.');
  meter.event({ kind: 'state', t: now(), state: { ...STATE, errors: ['-113,"Undefined header"'] }, previous: null, changed: [] });
  feed(meter, now(), 5, 200);
  await b.clock.advance(1000);
  meter.event({ kind: 'state', t: now(), state: { ...STATE, rate: 'MED', settingsKey: 'VOLT|40|MED' }, previous: STATE, changed: ['rate'] });
  meter.event({ kind: 'gap', t: now(), open: true, reason: 'panel' });
  meter.event({ kind: 'gap', t: now(), open: false, reason: 'panel' });
  meter.event({ kind: 'errors', t: now(), errors: ['-410,"Query INTERRUPTED"', '-420,"Query UNTERMINATED"'] });
  meter.event({ kind: 'fault', t: now(), code: 'timeout', fatal: false, command: 'FETC?', note: 'came 1.2 s after the meter\'s own logging started', message: 'The instrument did not answer "FETC?" within 300 ms.' });
  // HOLD at the panel: its gap and resume lines say it; the state event that carries `held` writes no line of its own.
  meter.event({ kind: 'gap', t: now(), open: true, reason: 'hold' });
  meter.event({ kind: 'state', t: now(), state: { ...STATE, rate: 'MED', settingsKey: 'VOLT|40|MED', held: true }, previous: { ...STATE, rate: 'MED', settingsKey: 'VOLT|40|MED' }, changed: ['held'] });
  meter.event({ kind: 'gap', t: now(), open: false, reason: 'hold' });
  // BL566a: SENSOR? began and ended (a meter on SENS; the lines are checked in drivers/hmc8012sensor.test.ts).
  meter.event({ kind: 'sensor', t: now(), invalid: true, text: '3.20000000E+01', count: 71 });
  meter.event({ kind: 'sensor', t: now(), invalid: false, text: '7.30400009E+01', count: null });
  meter.event({ kind: 'fault', t: now(), code: 'timeout', message: 'FETC? was not\tanswered\nin 300 ms', fatal: true });
  meter.event({ kind: 'gap', t: now(), open: true, reason: 'fault' });
  ev.disconnect(now(), M, { lost: true, message: 'The device has been lost.' }, false);
  meter.event({ kind: 'gap', t: now(), open: false, reason: 'fault' });
  meter.powerCycled(now());
  feed(meter, now(), 5, 100);
  await b.idle();
  const ch = { setV: 6, setI: 0.5, armed: true, cond: 1, mode: 'CV' as const, ovp: false, opp: false, fuse: false };
  const sState: SupplyState = { selected: 1, master: true, channels: [ch, { ...ch, setV: 0.7, armed: false, cond: 0, mode: 'off' }], errors: [], anyLive: true, t: now() };
  // D61: a live channel whose register says neither CV nor CC has no mode (`?`).
  const unknown: SupplyState = { ...sState, channels: [{ ...ch, cond: 0, mode: '?' }, sState.channels[1]] };
  supply.event({ kind: 'state', t: now(), state: sState });
  supply.reading({ t: now(), v: [null, null], i: [null, null], text: [null, null, null, null], anyLive: false });
  await b.clock.advance(1000);
  supply.reading({ t: now(), v: [6, 0.0107], i: [null, null], text: ['6.000E+00', '1.07E-02', null, null], anyLive: true });
  await b.clock.advance(1000);
  supply.reading({ t: now(), v: [6, 0.0107], i: [null, null], text: ['6.000E+00', '1.07E-02', null, null], anyLive: true });
  supply.event({ kind: 'set', t: now(), channel: 1, what: 'V', from: 6, to: 7.5 });
  supply.event({ kind: 'master', t: now(), from: true, to: false });
  supply.event({ kind: 'live', t: now(), anyLive: false });
  supply.event({ kind: 'armed', t: now(), channel: 2, from: false, to: true });
  supply.event({ kind: 'mode', t: now(), channel: 1, from: 'CV', to: 'CC' });
  supply.event({ kind: 'mode', t: now(), channel: 1, from: 'CC', to: '?' });
  supply.event({ kind: 'state', t: now(), state: unknown });
  supply.event({ kind: 'trip', t: now(), channel: 1, what: 'OVP', on: true });
  supply.event({ kind: 'selection', t: now(), from: 1, to: 2 });
  supply.event({ kind: 'compound', t: now(), on: false });
  supply.event({ kind: 'probe', t: now(), command: 'MEAS:VOLT? OUT1', reply: null, errors: ['-113,"Undefined header"'] });
  supply.event({ kind: 'errors', t: now(), errors: ['-222,"Data out of range"'] });
  ev.note('ramp 3 starts here;\tsecond try');
  // Two hours and a bit: a clock pair line each hour.
  await b.clock.advance(2 * 3_600_000 + 5000);
  meter.stop(now());
  supply.stop(now());
  const eventsFile = ev.file as LogFile;
  ev.stop();
  ev.note('after the stop: not written');
  const text = b.eventsText();
  const lines = text.split('\n');
  assert.equal(lines.pop(), '');
  assert.deepEqual(lines.slice(0, 3), [
    '# Instrument control events, format 1',
    '# columns: time\tsource\tkind\tdetails',
    `# clock pair: unix_ms=${Date.parse('2026-12-15T08:30:00.000Z')} stamp_ms=1000000.250 local=2026-12-15T09:30:00.000+01:00 rows_off_ms=0.0`,
  ]);
  const pairs = lines.filter((l) => l.startsWith('# clock pair: '));
  assert.deepEqual(pairs.map((l) => (/ local=(\S+) rows_off_ms=0\.0$/.exec(l) as RegExpExecArray)[1]), ['2026-12-15T09:30:00.000+01:00', '2026-12-15T10:30:00.000+01:00', '2026-12-15T11:30:00.000+01:00', '2026-12-15T11:30:08.000+01:00']);
  assert.deepEqual(pairs.map((l) => Number(/unix_ms=(\d+)/.exec(l)?.[1]) - Number(/stamp_ms=([\d.]+)/.exec(l)?.[1])), [b.time.offsetMs, b.time.offsetMs, b.time.offsetMs, b.time.offsetMs].map((o) => Math.round(1_000_000.25 + o) - 1_000_000.25));
  const rows = lines.filter((l) => l[0] !== '#');
  assert.equal(rows.length, eventsFile.records);
  let last = 0;
  for (const l of rows) {
    const f = l.split('\t');
    assert.equal(f.length, 4, l);
    assert.match(f[0], /^2026-12-15T\d\d:\d\d:\d\d\.\d\d\d\+01:00$/);
    assert.ok(Date.parse(f[0]) >= last, 'in time order');
    last = Date.parse(f[0]);
    assert.ok(f[1] === 'session' || f[1] === M || f[1] === S, f[1]);
    assert.ok((KINDS as readonly string[]).includes(f[2]), f[2]);
    assert.ok(f[3].length > 0);
  }
  assert.deepEqual(new Set(rows.map((l) => l.split('\t')[2])), new Set(KINDS), 'every kind was written once');
  const has = (line: string): void => assert.ok(text.includes(`${line}\n`), line);
  has(`\t${M}\tsensor\tinvalid=yes; reading=3.20000000E+01; count=71`);
  has(`\t${M}\tsensor\tinvalid=no; reading=7.30400009E+01`);
  has(`2026-12-15T09:30:00.000+01:00\tsession\tstart\tsession=${b.store.session}`);
  has(`\t${M}\tconnect\tserial=029970603; model=HMC8012; firmware=01.207; port=COM7; idn=HAMEG,HMC8012,029970603,01.207`);
  has(`\t${M}\tstate\tfunc=VOLT; conf=VOLT,4.0000000E+01; range=40; autoRange=off; rate=SLOW; null=on; nullValue=0.000393; trigMode=AUTO; logging=off; errors=1`);
  has(`\t${M}\terror\t-113,"Undefined header"`);
  has(`2026-12-15T09:30:01.000+01:00\t${M}\tsettings\tchanged=rate; func=VOLT; conf=VOLT,4.0000000E+01; range=40; autoRange=off; rate=MED; null=on; nullValue=0.000393; trigMode=AUTO; logging=off; errors=0`);
  has(`\t${M}\tpanel-pause\treadings paused for the front panel`);
  has(`\t${M}\tpanel-resume\treadings go on`);
  has(`\t${M}\terror\t-420,"Query UNTERMINATED"`);
  has(`\t${M}\tfault\tcode=timeout; fatal=no; command=FETC?; note=came 1.2 s after the meter's own logging started; message=The instrument did not answer "FETC?" within 300 ms.`);
  has(`\t${M}\tgap\treason=hold`);
  has(`\t${M}\tresume\treason=hold`);
  assert.ok(!text.includes('changed=held'), 'no settings line for HOLD alone');
  has(`\t${M}\tfault\tcode=timeout; fatal=yes; message=FETC? was not answered in 300 ms`);
  has(`\t${M}\tgap\treason=fault`);
  has(`\t${M}\tdisconnect\tlost=yes; frozen=no; message=The device has been lost.`);
  has(`\t${M}\tresume\treason=fault`);
  has(`\t${M}\tfile\tname=HMC8012_029970603_2.CSV; reason=power cycle`);
  has(`\t${S}\tstate\tselected=1; master=on; anyLive=on; ch1.setV=6; ch1.setI=0.5; ch1.armed=on; ch1.mode=CV; ch1.cond=1; ch1.ovp=off; ch1.opp=off; ch1.fuse=off; ch2.setV=0.7; ch2.setI=0.5; ch2.armed=off; ch2.mode=off; ch2.cond=0; ch2.ovp=off; ch2.opp=off; ch2.fuse=off; errors=0`);
  has(`\t${S}\toutputs-off\tevery output is off: no rows are written`);
  has(`2026-12-15T09:30:02.000+01:00\t${S}\toutput-live\tan output is on: rows are written, an off channel blank`);
  has(`\t${S}\tset\tchannel=1; what=V; from=6; to=7.5`);
  has(`\t${S}\tmaster\tfrom=on; to=off`);
  has(`\t${S}\tarmed\tchannel=2; from=off; to=on`);
  has(`\t${S}\tmode\tchannel=1; from=CV; to=CC`);
  has(`\t${S}\tmode\tchannel=1; from=CC; to=?`);
  assert.ok(text.includes(`\t${S}\tstate\tselected=1; master=on; anyLive=on; ch1.setV=6; ch1.setI=0.5; ch1.armed=on; ch1.mode=?; ch1.cond=0; ch1.ovp=off;`), 'no mode where the register reports none');
  assert.ok(!text.includes('nferred'), 'nothing inferred (D61)');
  has(`\t${S}\ttrip\tchannel=1; what=OVP; tripped=yes`);
  has(`\t${S}\tselection\tfrom=1; to=2`);
  has(`\t${S}\tcompound\tcombined=off`);
  has(`\t${S}\tprobe\tcommand=MEAS:VOLT? OUT1; reply=none; errors=-113,"Undefined header"`);
  has(`\t${S}\terror\t-222,"Data out of range"`);
  has('2026-12-15T09:30:03.000+01:00\tsession\tnote\tramp 3 starts here; second try');
  has(`2026-12-15T11:30:08.000+01:00\t${M}\tfile-closed\tname=HMC8012_029970603_2.CSV; rows=5; bytes=${b.store.list()[2].size}`);
  assert.match(rows[rows.length - 1], /^2026-12-15T11:30:08\.000\+01:00\tsession\tstop\tlines=\d+$/);
  assert.equal(Number(rows[rows.length - 1].split('=')[1]), rows.length);
  // The data files hold their header and rows, and nothing else.
  const list = b.store.list();
  assert.deepEqual(list.map((f) => [f.kind, f.name, f.rows]), [
    ['events', 'InstrumentControl_events_2026-12-15_093000.txt', rows.length], ['data', 'HMC8012_029970603_1.CSV', 5], ['data', 'HMC8012_029970603_2.CSV', 5], ['data', 'HMC8042_029979958_1.CSV', 2],
  ]);
  const dir = b.root.items.get(b.store.session) as MemDir;
  for (const f of list.filter((x) => x.kind === 'data')) {
    const data = DEC.decode(dir.file(f.id).bytes());
    assert.ok(!/\t|clock pair|note|session/.test(data), f.name);
    const rowsOf = dataRows(data);
    assert.equal(rowsOf.length, f.rows);
    for (const row of rowsOf) assert.match(row, /^[\d.E+-]*;[\d.E+-]*;(;;)?\d\d:\d\d:\d\d:\d\d\d$/);
    assert.equal(parseHmcLog(data, f.name).x.length, f.rows);
  }
  await b.store.shutdown();
  assert.equal(b.clock.live, 0, 'the hourly timer and the journal\'s timers are cleared');
});

// --- storage -------------------------------------------------------------------------------------------------------

test('D49: a file is offered for download only after the journal has released it; a deleted file\'s number is not used again', async () => {
  const b = await bench('2026-12-15T09:30:00.000+01:00');
  const log = new MeterLog(b.store, b.events, { model: 'HMC8012', serial: '029970603', firmware: '01.207' });
  log.setState(STATE);
  feed(log, b.clock.now(), 40, 200);
  const file = log.file as LogFile;
  const entry = b.store.entry(file);
  const released: string[] = [];
  const off = b.store.onReleased((f) => released.push(`${f.name} ${f.state}`));
  let resolved = false;
  assert.equal(b.store.list()[1].state, 'writing');
  await assert.rejects(b.store.blob(entry), /still being written/);
  log.stop(b.clock.now());
  void b.store.released(entry).then(() => (resolved = true));
  await settle();
  assert.deepEqual([b.store.list()[1].state, b.store.isReleased(entry), resolved, released.length], ['closing', false, false, 0]);
  await assert.rejects(b.store.blob(entry), /still being written/);
  assert.equal(await b.store.remove(entry), false);
  await b.clock.advance(1000); // the journal's flush, at most a second later
  assert.deepEqual([b.store.list()[1].state, b.store.isReleased(entry), resolved], ['ready', true, true]);
  assert.deepEqual(released, ['HMC8012_029970603_1.CSV ready']);
  const blob = await b.store.blob(entry);
  assert.equal(blob.type, 'text/csv;charset=utf-8');
  assert.equal(parseHmcLog(await blob.text(), entry.name).x.length, 40);
  assert.equal(b.store.find(entry.id), entry);
  // A second file, then the first is deleted.
  feed(log, b.clock.now(), 5, 200);
  assert.equal((log.file as LogFile).name, 'HMC8012_029970603_2.CSV');
  assert.equal(await b.store.remove(entry), true);
  assert.deepEqual(names(b.store.list()), ['HMC8012_029970603_2.CSV']);
  log.stop(b.clock.now());
  await b.clock.advance(1000);
  assert.equal(await b.store.remove(b.store.list()[1] && (b.store.find(b.store.list()[1].id) as NonNullable<ReturnType<BenchStore['find']>>)), true);
  off();
  await b.end();
  assert.equal(b.clock.live, 0);
  assert.deepEqual(JSON.parse(DEC.decode(b.root.file('names.json').bytes())), { HMC8012_029970603: 2 });
  // The page is loaded again: both data files are gone, and the next number is still 3.
  const b2 = await bench('', b);
  const log2 = new MeterLog(b2.store, b2.events, { model: 'HMC8012', serial: '029970603', firmware: '01.207' });
  log2.setState(STATE);
  feed(log2, b2.clock.now(), 3, 200);
  assert.equal((log2.file as LogFile).name, 'HMC8012_029970603_3.CSV');
  await b2.end();
});

test('D43 recovery: a session cut off without a close is found on load and its rows read back; the number goes on', async () => {
  const b = await bench('2026-12-15T09:30:00.000+01:00');
  const r = meterRig(b);
  await b.clock.run(r.meter.start());
  await b.clock.advance(20_500);
  const file = r.log.file as LogFile;
  const n = r.readings.length;
  const want = r.readings.map((x) => b.wall(x.t));
  b.store.write(file, ENC.encode('-5.7701')); // a row cut by the crash
  // The tab dies: no stop, no close, no flush; its locks go with it.
  b.root.crash();
  assert.deepEqual(await recoverFiles(b.root, (s) => s === b.store.session), [], 'a live session is left alone');
  const found = await recoverFiles(b.root, () => false);
  assert.deepEqual(found.map((f) => [f.kind, f.name, f.state, f.session]), [
    ['events', 'InstrumentControl_events_2026-12-15_093000.txt', 'interrupted', b.store.session], ['data', 'HMC8012_029645241_1.CSV', 'interrupted', b.store.session],
  ]);
  const data = found[1];
  assert.deepEqual([data.model, data.serial, data.n], ['HMC8012', '029645241', 1]);
  assert.equal(data.found.size - data.size, 7, 'cut after the last whole row');
  const text = await (await recoveredBlob(data)).text();
  assert.equal(text.length, data.size);
  const ds = parseHmcLog(text, data.name);
  assert.deepEqual(dsTimes(ds), want);
  assert.deepEqual(Array.from(ds.channels[0].values as Float64Array), r.readings.slice(0, n).map((x) => Number(x.text)));
  const part = await readPart({ name: data.name, data: ENC.encode(text) });
  assert.deepEqual(Array.from(part.tAbsMs as Float64Array), want);
  const evText = await (await recoveredBlob(found[0])).text();
  assert.ok(evText.endsWith('\n') && evText.includes(`\tfile\tname=${data.name}; reason=start\n`));
  // The next visit: a new session beside the dead one; the instrument's next file is number 2.
  r.link.drop('gone with the tab');
  await b.clock.advance(1000);
  const b2 = await bench('', b);
  const log2 = new MeterLog(b2.store, b2.events, { model: 'HMC8012', serial: '029645241', firmware: '01.207' });
  log2.setState(STATE);
  feed(log2, b2.clock.now(), 3, 200);
  assert.equal((log2.file as LogFile).name, 'HMC8012_029645241_2.CSV');
  const alive = (s: string): boolean => s === b2.store.session;
  assert.equal((await recoverFiles(b.root, alive)).length, 2);
  // Deleting what was recovered, then tidying: the dead session's folder goes.
  for (const f of await recoverFiles(b.root, alive)) await removeRecovered(f, 0);
  assert.deepEqual(await recoverFiles(b.root, alive), []);
  assert.deepEqual(await tidy(b.root, alive, 0), { files: 0, sessions: 1 });
  assert.deepEqual(b.root.names(), ['names.json', b2.store.session].sort());
  await b2.end();
});

test('a crash loses nothing that was written: every row is in the file before any flush', async () => {
  const b = await bench('2026-12-15T09:30:00.000+01:00');
  const log = new MeterLog(b.store, b.events, { model: 'HMC8012', serial: '029970603', firmware: '01.207' });
  log.setState(STATE);
  const dir = b.root.items.get(b.store.session) as MemDir;
  await b.clock.advance(10); // the journal's flush of its start
  feed(log, b.clock.now(), 100, 200);
  const mem = dir.file(b.store.entry(log.file as LogFile).id);
  assert.equal(mem.flushes, 0);
  assert.equal(dataRows(DEC.decode(mem.bytes())).length, 100, 'handed to the file at once');
  await b.clock.advance(989);
  assert.equal(mem.flushes, 0);
  await b.clock.advance(1);
  assert.equal(mem.flushes, 1, 'flushed to the disk at most a second after the write');
  feed(log, b.clock.now(), 100, 200);
  await b.clock.advance(1000);
  assert.equal(mem.flushes, 2);
  await b.clock.advance(5000);
  assert.equal(mem.flushes, 2, 'no flush while nothing is written');
  await b.end();
});

test('throughput: 500 000 rows formatted and appended', async (t) => {
  const b = await bench('2026-12-15T09:30:00.000+01:00');
  const log = new MeterLog(b.store, b.events, { model: 'HMC8012', serial: '029970603', firmware: '01.207' });
  log.setState(STATE);
  const N = 500_000;
  const r: MeterReading = { t: b.clock.now(), value: 1, text: TEXTS[0], kept: 'changed', conv: 0 };
  const t0 = performance.now();
  for (let i = 0; i < N; i++) {
    r.t += 20;
    r.text = TEXTS[i % 7];
    log.reading(r);
  }
  const ms = performance.now() - t0;
  t.diagnostic(`${N} rows in ${ms.toFixed(0)} ms: ${Math.round(N / (ms / 1000))} rows a second, ${log.stats.bytes} bytes`);
  assert.equal(log.stats.rows, N);
  assert.equal(log.stats.files, 1, '10 000 s at 50 rows a second: no gap, one file');
  const file = log.file as LogFile;
  assert.equal(file.bytes, log.stats.bytes);
  assert.ok(Math.abs(log.bytesPerHour() - 50 * 3600 * (log.stats.bytes / N)) < 60_000);
  const mem = (b.root.items.get(b.store.session) as MemDir).file(b.store.entry(file).id);
  assert.equal(mem.size, file.bytes);
  assert.equal(DEC.decode(mem.bytes().subarray(mem.size - 31)), `${TEXTS[(N - 1) % 7]};;12:16:40:000\r\n`.slice(-31));
  // 50 rows a second are needed; the bound is loose enough for a loaded machine.
  assert.ok(ms < 60_000, `${ms} ms`);
  await b.end();
  assert.equal(b.clock.live, 0);
});
