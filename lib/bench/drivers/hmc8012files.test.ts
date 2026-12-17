// M5 (D76, D80): the files on an HMC8012 on bare sessions to the simulated meter (sim/files.ts: the meter's own log
// format, 30 kB/s from the stick, no terminator, `-410` when a line is sent into a reply). Listing and row counts
// with their estimates; a small and a 3 MB file read byte for byte and parsed by the INL & DNL analyser's reader; the
// time limit drains the line before anything else is sent; the meter's own log, a supply and the gate refuse with
// no file line sent. Each test checks the exact lines the simulator received.

import test from 'node:test';
import assert from 'node:assert/strict';

import { parseHmcLog } from '../../waveforms/hmcLog';
import { FakeClock } from '../clock';
import { actionRefusal, consoleRefusal, refusal } from '../scpi/policy';
import { ScpiError, ScpiSession } from '../scpi/session';
import { SIM_FILES, type SimFilesOptions, type SimFileSpec } from '../sim/files';
import { SimHmc8012 } from '../sim/hmc8012';
import { SimHmc8042 } from '../sim/hmc8042';
import { measuredLatency, SimTransport } from '../transport/sim';
import { HMC8012_POLICY } from './hmc8012';
import { estimate, listFiles, parseList, readFile, readLimitMs, Refused, SizeGuess, type Memory } from './hmc8012files';
import { HMC8042_POLICY } from './hmc8042';

function rig(files: SimFileSpec[] = SIM_FILES[0], timing?: SimFilesOptions) {
  const clock = new FakeClock(1_000_000);
  const meter = new SimHmc8012(clock, { files, fileTiming: timing });
  const link = new SimTransport(clock, meter, { latency: measuredLatency, seed: 7, split: 0.03 });
  const session = new ScpiSession(link, { clock, policy: HMC8012_POLICY });
  return { clock, meter, link, session };
}

const why = (p: Promise<unknown>): Promise<string> => p.then(() => 'resolved', (e) => (e instanceof Refused ? `Refused: ${e.message}` : e instanceof ScpiError ? `${e.code}: ${e.message}` : `other: ${e}`));

const latin1 = (b: Uint8Array): string => {
  let s = '';
  for (let k = 0; k < b.length; k += 8192) s += String.fromCharCode.apply(null, b.subarray(k, k + 8192) as unknown as number[]);
  return s;
};

/** Reads a file and keeps every chunk, its stamp and the size guess after it. */
async function read(r: ReturnType<typeof rig>, where: Memory, name: string, rows: number | null) {
  const chunks: Uint8Array[] = [];
  const guess = new SizeGuess(rows, where);
  const progress: { t: number; done: number; total: number }[] = [];
  const result = await r.clock.run(
    readFile(r.session, where, name, rows, (bytes, t) => {
      chunks.push(bytes.slice());
      guess.add(bytes);
      progress.push({ t, done: guess.bytes, total: guess.total });
    }),
    50,
    1_000_000,
  );
  let n = 0;
  for (const c of chunks) n += c.length;
  const all = new Uint8Array(n);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  return { result, text: latin1(all), bytes: all, progress, guess };
}


test('M5 list: the stick and internal memory, rows from DATA:POIN?, estimates; INT waits up to 6 s; exact lines', async () => {
  assert.deepEqual(parseList('"A2.CSV","A0.CSV","A1.CSV"'), ['A2.CSV', 'A0.CSV', 'A1.CSV']);
  assert.deepEqual(parseList('"No Logging Files found"'), []);
  assert.deepEqual(parseList('"A0.CSV"'), ['A0.CSV']);
  assert.equal(parseList('0,"No error"'), null);
  const r = rig();
  const t0 = r.clock.now();
  const ext = await r.clock.run(listFiles(r.session, 'EXT'));
  assert.ok(r.clock.now() - t0 < 1000, `EXT in ${r.clock.now() - t0} ms`);
  assert.deepEqual(ext.map((f) => [f.name, f.rows]), [['A2.CSV', 400], ['A1.CSV', 12_500], ['A0.CSV', 126_000]]);
  const a0 = ext[2];
  assert.equal(a0.bytes, estimate(126_000, 'EXT').bytes);
  const real = r.meter.files.text('EXT', 'A0.CSV').length;
  assert.ok(Math.abs(a0.bytes! - real) / real < 0.02, `estimate ${a0.bytes} against ${real} bytes`);
  assert.ok(a0.seconds! > 99 && a0.seconds! < 105, `about 100 s to read: ${a0.seconds}`);
  // Internal memory answers after 4.5 s: inside the 6 s timeout.
  const t1 = r.clock.now();
  const int = await r.clock.run(listFiles(r.session, 'INT'));
  assert.ok(r.clock.now() - t1 >= 4500 && r.clock.now() - t1 < 6000);
  assert.deepEqual(int.map((f) => [f.name, f.rows]), [['BT0001.CSV', 400]]);
  assert.deepEqual(r.meter.log, [
    'DATA:LOG:STAT?', 'DATA:LIST? EXT', 'DATA:POIN? "A2.CSV",EXT', 'DATA:POIN? "A1.CSV",EXT', 'DATA:POIN? "A0.CSV",EXT',
    'DATA:LOG:STAT?', 'DATA:LIST? INT', 'DATA:POIN? "BT0001.CSV",INT',
  ]);
  assert.deepEqual(r.meter.errors, []);
  // An internal memory slower than 6 s: a timeout, recovered as any other (drained, the error queue read).
  const slow = rig([], { listMs: { INT: 7000 } });
  // The first SYST:ERR? comes before the late list and cuts it short: the queue holds -410, then is empty.
  assert.match(await why(slow.clock.run(listFiles(slow.session, 'INT'))), /^timeout: The instrument did not answer "DATA:LIST\? INT" within 6000 ms \(-410,"Query INTERRUPTED"\)/);
  assert.deepEqual(slow.meter.log, ['DATA:LOG:STAT?', 'DATA:LIST? INT', 'SYST:ERR?', 'SYST:ERR?']);
  // An empty stick, and a name the gate would not ask for is listed without a count.
  const odd = rig([{ name: 'MY LOG.CSV', where: 'EXT', rows: 3 }]);
  assert.deepEqual(await odd.clock.run(listFiles(odd.session, 'INT')), []);
  assert.deepEqual(await odd.clock.run(listFiles(odd.session, 'EXT')), [{ name: 'MY LOG.CSV', rows: null, bytes: null, seconds: null }]);
  assert.deepEqual(odd.meter.log, ['DATA:LOG:STAT?', 'DATA:LIST? INT', 'DATA:LOG:STAT?', 'DATA:LIST? EXT']);
});

test('M5 read: a small file and the 3 MB one byte for byte at 30 kB/s, parsed by parseHmcLog; progress and time left', async () => {
  const r = rig();
  const small = await read(r, 'EXT', 'A2.CSV', 400);
  assert.equal(small.text, r.meter.files.text('EXT', 'A2.CSV'));
  assert.ok(small.result.quiet);
  assert.equal(small.result.bytes, small.bytes.length);
  const ds = parseHmcLog(small.text, 'A2.CSV');
  assert.equal(ds.x.length, 400);
  assert.match(ds.channels[0].name, /DCV/);
  assert.equal(ds.channels[0].values[0], Number(small.text.split("\r\n")[19].split(";")[0]));
  const internal = await read(r, 'INT', 'BT0001.CSV', 400);
  assert.equal(internal.text, r.meter.files.text('INT', 'BT0001.CSV'));
  assert.ok(internal.bytes.length > 17_000 && internal.bytes.length < 19_000, `${internal.bytes.length} bytes`);
  const ims = internal.result.tLast - internal.result.tSent;
  assert.ok(ims > 1000 && ims < 1400, `internal 18 kB in ${ims} ms (1.22 s measured)`);
  // The day's log: 3 MB in about 100 s.
  const big = await read(r, 'EXT', 'A0.CSV', 126_000);
  const truth = r.meter.files.text('EXT', 'A0.CSV');
  assert.ok(truth.length > 2_900_000, `${truth.length} bytes`);
  assert.equal(big.bytes.length, truth.length);
  assert.ok(big.text === truth, 'byte for byte');
  const secs = (big.result.tLast - big.result.tFirst) / 1000;
  const rate = big.result.bytes / secs;
  assert.ok(rate > 30_000 && rate < 31_200, `${rate.toFixed(0)} B/s over ${secs.toFixed(1)} s`);
  const parsed = parseHmcLog(latin1(big.bytes), 'A0.CSV');
  assert.equal(parsed.x.length, 126_000);
  assert.ok(Math.abs(parsed.x[126_000 - 1] - 125_999 * 0.686) < 0.002, `last row at ${parsed.x[126_000 - 1]} s`);
  // Progress: bytes only rise; the total is within 1 % of the file from 1 % in and never below what came; the time
  // left from the rate so far falls to the quiet wait.
  const p = big.progress;
  let left0 = Infinity;
  for (let k = 1; k < p.length; k++) {
    assert.ok(p[k].done > p[k - 1].done && p[k].total >= p[k].done);
    if (p[k].done > truth.length / 100) assert.ok(Math.abs(p[k].total - truth.length) / truth.length < 0.01, `total ${p[k].total} at ${p[k].done}`);
    const rateSoFar = (p[k].done - p[0].done) / (p[k].t - p[0].t);
    const left = (p[k].total - p[k].done) / rateSoFar;
    if (k % 500 === 0) {
      assert.ok(left < left0, `time left falls: ${left} after ${left0}`);
      left0 = left;
    }
  }
  assert.equal(p[p.length - 1].total, truth.length);
  // Nothing else was sent while a reply came: no reply was cut, no -410.
  assert.deepEqual(r.meter.files.cuts, []);
  assert.deepEqual(r.meter.errors, []);
  assert.deepEqual(r.meter.log, ['DATA:LOG:STAT?', 'DATA:DATA? "A2.CSV",EXT', 'DATA:LOG:STAT?', 'DATA:DATA? "BT0001.CSV",INT', 'DATA:LOG:STAT?', 'DATA:DATA? "A0.CSV",EXT']);
  assert.equal(await r.clock.run(r.session.query('SYST:ERR?')), '0,"No error"');
});

test('M5 the simulator cuts a reply short with -410 when a line comes into it, as rule 1 says', async () => {
  const clock = new FakeClock(1000);
  const meter = new SimHmc8012(clock, { files: SIM_FILES[0] });
  let got = 0;
  const link = new SimTransport(clock, meter, { latency: 2 });
  link.attach({ data: (b) => (got += b.length), closed: () => {} });
  void link.send(new TextEncoder().encode('DATA:DATA? "A1.CSV",EXT\n'));
  await clock.advance(2000);
  const before = got;
  assert.ok(before > 50_000 && before < 70_000, `${before} bytes in 2 s`);
  void link.send(new TextEncoder().encode('*IDN?\n'));
  await clock.advance(5000);
  assert.deepEqual(meter.errors, ['-410,"Query INTERRUPTED"']);
  assert.equal(meter.files.cuts.length, 1);
  assert.ok(got < before + 1000, 'nothing more of the file came');
});

test('M5 a read still coming at its time limit is drained until quiet before anything else is sent; a missing name', async () => {
  // 100 kB at 1 kB/s with a count that says 1 row: the limit (about 60 s) ends the read while bytes still come.
  const r = rig([{ name: 'S.CSV', where: 'EXT', rows: 4_200 }], { rate: { EXT: 1000 } });
  assert.ok(readLimitMs(1, 'EXT') < 61_000);
  const out = await read(r, 'EXT', 'S.CSV', 1);
  assert.equal(out.result.quiet, false);
  const total = r.meter.files.text('EXT', 'S.CSV').length;
  assert.ok(r.clock.now() - out.result.tSent >= (total / 1000) * 1000, 'returned only once the meter had sent all of it');
  assert.ok(out.result.bytes < total);
  assert.deepEqual(r.meter.files.cuts, []);
  assert.deepEqual(r.meter.errors, []);
  // A name the meter does not hold: no first byte, the error queue says why.
  const e = await r.clock.run(readFile(r.session, 'EXT', 'NONE.CSV', 10, () => {}).then(() => null, (x: ScpiError) => x));
  assert.ok(e instanceof ScpiError && e.code === 'timeout');
  assert.deepEqual(e.errors, ['-256,"File name not found"']);
  assert.deepEqual(r.meter.log, ['DATA:LOG:STAT?', 'DATA:DATA? "S.CSV",EXT', 'DATA:LOG:STAT?', 'DATA:DATA? "NONE.CSV",EXT', 'SYST:ERR?', 'SYST:ERR?']);
});

test('M5 refused: the meter’s own log running (asked right before), a supply, a name the gate does not take', async () => {
  const r = rig();
  r.meter.set({ logging: true });
  assert.match(await why(r.clock.run(listFiles(r.session, 'EXT'))), /^Refused: The meter’s own log is running/);
  assert.match(await why(r.clock.run(readFile(r.session, 'EXT', 'A0.CSV', 126_000, () => {}))), /^Refused: The meter’s own log is running/);
  assert.match(await why(r.clock.run(readFile(r.session, 'EXT', 'a0.csv', 1, () => {}))), /^Refused: "a0.csv" is not a name/);
  assert.deepEqual(r.meter.log, ['DATA:LOG:STAT?', 'DATA:LOG:STAT?'], 'only the question was asked');
  // A meter that does not answer the question: refused too.
  r.link.mute();
  assert.match(await why(r.clock.run(readFile(r.session, 'EXT', 'A0.CSV', 126_000, () => {}))), /^Refused: The meter did not say whether its own log runs/);
  // A supply: its policy allows no file action, so nothing at all reaches it.
  const clock = new FakeClock(1000);
  const supply = new SimHmc8042(clock);
  const s = new ScpiSession(new SimTransport(clock, supply, { latency: 2 }), { clock, policy: HMC8042_POLICY });
  assert.match(await why(clock.run(listFiles(s, 'EXT'))), /^refused: The action "stick-list" is not allowed on this link/);
  assert.match(await why(clock.run(readFile(s, 'EXT', 'B0.CSV', 10, () => {}))), /^refused: The action "stick-read" is not allowed on this link/);
  assert.match(await why(clock.run(s.readUntilQuiet('stick-read', 'DATA:DATA? "B0.CSV",EXT', { quietMs: 1, firstMs: 1, maxMs: 1 }))), /^refused/);
  assert.deepEqual(supply.log, []);
});

test('M5 the gate: DATA:DEL and every DATA line outside the stick actions are never sent, nor any file line without its grant', async () => {
  const r = rig();
  const open = (): boolean => true;
  const DEL = ['DATA:DEL "A0.CSV",EXT', 'DATA:DEL "A0.CSV",INT', 'DATA:DEL', ':DATA:DEL "A0.CSV",EXT', 'data:del "A0.CSV",EXT', 'DATA:LIST? EXT;DATA:DEL "A0.CSV",EXT'];
  const OTHER = [
    'DATA:LIST?', 'DATA:LIST? USB', 'DATA:DATA? "A0.CSV"', 'DATA:DATA? A0.CSV,EXT', 'DATA:STREAM 1', 'DATA:LOG:STAT ON', 'DATA:LOG:STAT OFF',
    'DATA:LOG:FNAM "A9.CSV",EXT', 'DATA:LOG:FORM CSV', 'DATA:LOG:MODE UNL', 'DATA:LOG:INT 0', 'DATA:POIN? "A0.CSV",EXT;*RST', 'DATA:DATA? "A0.CSV",EXT ',
  ];
  for (const line of [...DEL, ...OTHER]) {
    for (const name of ['stick-list', 'stick-read', 'stream-stop', 'clock-set'] as const) assert.notEqual(actionRefusal(name, line, HMC8012_POLICY, open), null, `${name}: ${line}`);
    assert.notEqual(refusal(line, HMC8012_POLICY), null, line);
    assert.notEqual(consoleRefusal(line, HMC8012_POLICY), null, line);
    assert.match(await why(r.session.action('stick-read', line, { expectReply: true })), /^refused/);
    assert.match(await why(r.session.readUntilQuiet('stick-read', line, { quietMs: 1, firstMs: 1, maxMs: 1 })), /^refused/);
    assert.match(await why(r.session.write(line)), /^refused/);
    assert.match(await why(r.session.queryOnly(line)), /^refused/);
  }
  // The stick lines themselves, without the grant a list or read opens: refused on every path.
  for (const line of ['DATA:LIST? EXT', 'DATA:POIN? "A0.CSV",EXT', 'DATA:DATA? "A0.CSV",EXT']) {
    assert.match(await why(r.session.action(line.startsWith('DATA:DATA') ? 'stick-read' : 'stick-list', line, { expectReply: true })), /only on the visitor's own request/);
    assert.match(await why(r.session.readUntilQuiet('stick-read', line, { quietMs: 1, firstMs: 1, maxMs: 1 })), /^refused/);
    assert.match(await why(r.session.query(line)), /^refused/);
    assert.match(await why(r.session.queryOnly(line)), /^refused/);
  }
  // The only DATA lines the driver path takes are the log's state and file name queries.
  assert.equal(refusal('DATA:LOG:STAT?', HMC8012_POLICY), null);
  assert.equal(refusal('DATA:LOG:FNAM?', HMC8012_POLICY), null);
  await r.clock.advance(100);
  assert.deepEqual(r.meter.log, []);
  assert.equal(r.meter.files.deletes.EXT + r.meter.files.deletes.INT, 0);
});
