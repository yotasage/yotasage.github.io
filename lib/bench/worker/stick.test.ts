// M5 (D76, D77, D78, D80): the files on a meter through the worker, on the simulated bench (sim/files.ts). A list of
// the stick and of internal memory, a 300 kB file read in about 10 s of simulated time and saved byte for byte as a
// `stick` file under the meter's own name (`-2` on a clash), read back by the INL & DNL analyser's reader, with a
// `stick` wait in bytes; polling paused (a gap) and resumed; every refusal with no file line sent; Cancel sends
// nothing until the line is quiet, keeps nothing, and polling resumes with no `-410`; and over every simulated
// instrument of this file, no `DATA:` line but those the gate allows, none at all to a supply.

import test from 'node:test';
import assert from 'node:assert/strict';

import { parseHmcLog } from '../../waveforms/hmcLog';
import { eventLines } from '../log/testrig';
import { ACTIONS, refusal } from '../scpi/policy';
import { HMC8012_POLICY } from '../drivers/hmc8012';
import type { SimHmc8012 } from '../sim/hmc8012';
import type { BusyView } from './protocol';
import { MemDir, MemFile } from '../../serial/logger/fakefs';
import type { DirLike } from '../../serial/logger/files';
import { settle } from '../clock';
import { BENCHES, connected, M1, M2, S1, SERIALS, type Rig } from './testrig';

const FILE_LINE = /^DATA:(LIST|POIN|DATA)\?/;

/** Each line the meter received with its stamp (its `log` and these line up). */
function stamps(m: SimHmc8012): number[] {
  const out: number[] = m.log.map(() => NaN);
  const orig = m.command.bind(m);
  m.command = (line: string, t: number) => {
    out.push(t);
    return orig(line, t);
  };
  return out;
}

const why = (p: Promise<unknown>): Promise<string> => p.then(() => 'resolved', (e: unknown) => (e instanceof Error ? e.message : String(e)));

/** Every `stick` wait the page was shown, in order. */
const waits = (r: Rig, what: BusyView['what']): { t: number; b: BusyView }[] =>
  r.messages.flatMap((x) => (x.m.type === 'state' ? x.m.state.busy.filter((b) => b.what === what).map((b) => ({ t: x.t, b })) : []));

/** Every line of this session's events files (a start of logging may begin a new one). */
const events = (r: Rig): string[][] => r.files('events').filter((f) => f.current).flatMap((f) => eventLines(r.text(f)));

/** Polls the meter has had (a FETC? in each). */
const polls = (m: SimHmc8012): number => m.log.filter((l) => l.includes('FETC?')).length;

const latin1 = (b: Uint8Array): string => {
  let s = '';
  for (let k = 0; k < b.length; k += 8192) s += String.fromCharCode.apply(null, b.subarray(k, k + 8192) as unknown as number[]);
  return s;
};

test('M5 list and read through the worker: a 300 kB file byte for byte as a stick file, a gap while it is read, its wait in bytes', async () => {
  const r = await connected();
  const m = r.sim.meters[0];
  const at = stamps(m);
  const mark = m.log.length;
  const n0 = polls(m);
  const ext = await r.run(r.client.stickList(M1, 'EXT'));
  assert.deepEqual(ext.files!.map((f) => [f.name, f.rows]), [['A2.CSV', 400], ['A1.CSV', 12_500], ['A0.CSV', 126_000]]);
  assert.ok(ext.files!.every((f) => f.bytes !== null && f.seconds !== null));
  const int = await r.clock.run(r.client.stickList(M1, 'INT'), 10, 20_000);
  assert.deepEqual(int.files!.map((f) => f.name), ['BT0001.CSV']);
  assert.ok(waits(r, 'stick-list').some((w) => w.b.key === M1));
  // The read: about 10 s for 300 kB, then 3 s of quiet.
  const t0 = r.clock.now();
  const rep = await r.clock.run(r.client.stickRead(M1, 'EXT', 'A1.CSV'), 50, 60_000);
  const read = rep.read!;
  const truth = m.files.text('EXT', 'A1.CSV');
  assert.ok(truth.length > 290_000 && truth.length < 310_000, `${truth.length} bytes`);
  assert.equal(read.result, 'saved', read.reason);
  assert.equal(read.bytes, truth.length);
  assert.equal(read.rows, 12_500 + 19);
  const took = r.clock.now() - t0;
  assert.ok(took > 10_000 && took < 15_000, `${took} ms`);
  assert.ok(read.rate > 29_000 && read.rate < 32_000, `${read.rate} B/s`);
  // Stored as a stick file under the meter's own name, and downloaded byte for byte.
  const fv = r.state().files.find((f) => f.id === read.file!.id && f.current)!;
  assert.deepEqual([fv.name, fv.kind, fv.model, fv.serial, fv.state, fv.size], ['A1.CSV', 'stick', 'HMC8012', SERIALS[0], 'ready', truth.length]);
  assert.equal(r.text(fv), truth);
  const dl = await r.run(r.client.download(fv.session, fv.id));
  assert.equal(dl.name, 'A1.CSV');
  const got = latin1(new Uint8Array(await dl.blob.arrayBuffer()));
  assert.ok(got === truth, 'the download is byte for byte the meter’s file');
  const ds = parseHmcLog(got, 'A1.CSV');
  assert.equal(ds.x.length, 12_500);
  // Its wait: bytes rising to the file's size, the estimate never below them and within 2 % from 5 % in.
  const w = waits(r, 'stick').filter((x) => x.b.key === M1);
  assert.ok(w.length > 20, `${w.length} snapshots`);
  for (let k = 1; k < w.length; k++) {
    assert.ok(w[k].b.done >= w[k - 1].b.done && w[k].b.total >= w[k].b.done);
    if (w[k].b.done > truth.length / 20) assert.ok(Math.abs(w[k].b.total - truth.length) / truth.length < 0.02, `${w[k].b.total} at ${w[k].b.done}`);
  }
  assert.equal(w[w.length - 1].b.done, truth.length);
  // Exactly these file lines; nothing sent while the file came, nor until 3 s after its last byte.
  const sent = m.log.slice(mark);
  assert.deepEqual(sent.filter((l) => l.startsWith('DATA:') && l !== 'DATA:LOG:STAT?'), [
    'DATA:LIST? EXT', 'DATA:POIN? "A2.CSV",EXT', 'DATA:POIN? "A1.CSV",EXT', 'DATA:POIN? "A0.CSV",EXT', 'DATA:LIST? INT', 'DATA:POIN? "BT0001.CSV",INT', 'DATA:DATA? "A1.CSV",EXT',
  ]);
  const k = m.log.indexOf('DATA:DATA? "A1.CSV",EXT');
  assert.equal(m.log[k - 1], 'DATA:LOG:STAT?', 'its own log asked right before');
  assert.ok(at[k + 1] - at[k] >= read.ms + 3000 - 1, `next line ${at[k + 1] - at[k]} ms after, the file took ${read.ms} ms`);
  assert.deepEqual(m.files.cuts, []);
  // Polling was paused and resumed each time (a gap and a resume line), and goes on.
  const ev = events(r).filter((f) => f[1] === M1);
  assert.equal(ev.filter((f) => f[2] === 'gap' && /reason=stick/.test(f[3])).length, 3);
  assert.equal(ev.filter((f) => f[2] === 'resume' && /reason=stick/.test(f[3])).length, 3);
  const lines = ev.filter((f) => f[2] === 'stick').map((f) => f[3]);
  assert.equal(lines.length, 3);
  assert.match(lines[0], /^action=list; where=EXT; files=3; ms=\d+$/);
  assert.match(lines[2], /^action=read; where=EXT; name=A1.CSV; result=saved; bytes=\d+; saved_as=A1.CSV; rows=12519; ms=\d+; rate_bps=\d+$/);
  const n1 = polls(m);
  await r.clock.advance(2000);
  assert.ok(polls(m) >= n1 + 8 && n1 > n0, 'readings go on');
  // The same file again: `-2`.
  const again = await r.clock.run(r.client.stickRead(M1, 'EXT', 'A2.CSV'), 50, 60_000);
  assert.equal(again.read!.file!.name, 'A2.CSV');
  const twice = await r.clock.run(r.client.stickRead(M1, 'EXT', 'A2.CSV'), 50, 60_000);
  assert.equal(twice.read!.file!.name, 'A2-2.CSV');
  assert.equal(r.text(r.state().files.find((f) => f.id === twice.read!.file!.id)!), m.files.text('EXT', 'A2.CSV'));
  await r.end();
});

test('M5 refused with no file line sent: a supply, the tool logging the meter, its own log (asked right before), a name not listed', async () => {
  const r = await connected();
  const m = r.sim.meters[0];
  const fileLines = (): string[] => m.log.filter((l) => FILE_LINE.test(l));
  // A supply: refused before anything; its policy allows no file action either.
  assert.match(await why(r.run(r.client.stickList(S1, 'EXT'))), /A supply’s files are not read by this version/);
  assert.match(await why(r.run(r.client.stickRead(S1, 'EXT', 'B0.CSV'))), /A supply’s files are not read/);
  // A name the meter has not listed on this link, and a list of the other memory.
  assert.match(await why(r.run(r.client.stickRead(M1, 'EXT', 'A0.CSV'))), /did not list "A0.CSV"/);
  await r.run(r.client.stickList(M1, 'EXT'));
  assert.match(await why(r.run(r.client.stickRead(M1, 'INT', 'A0.CSV'))), /did not list "A0.CSV" in its internal memory/);
  assert.match(await why(r.run(r.client.stickRead(M1, 'EXT', 'A9.CSV'))), /did not list "A9.CSV"/);
  assert.match(await why(r.run(r.client.stickRead(M1, 'EXT', 'a0.csv'))), /did not list/);
  assert.match(await why(r.run(r.client.stickList(M1, 'USB' as 'EXT'))), /Say EXT/);
  // The tool logging that meter.
  await r.run(r.client.startLog([M1]));
  assert.match(await why(r.run(r.client.stickList(M1, 'EXT'))), /The tool is logging this meter/);
  assert.match(await why(r.run(r.client.stickRead(M1, 'EXT', 'A2.CSV'))), /The tool is logging this meter/);
  await r.run(r.client.stopLog([M1]));
  // Paused for its front panel.
  await r.run(r.client.panel(M1, true));
  assert.match(await why(r.run(r.client.stickRead(M1, 'EXT', 'A2.CSV'))), /paused for its front panel/);
  await r.run(r.client.panel(M1, false));
  // Its own log, started 50 ms before at the meter: the tool's view still says off, the question right before says on.
  await r.clock.advance(1000);
  assert.equal(fileLines().length, 4, 'the one list');
  m.set({ logging: true });
  await r.clock.advance(50);
  assert.equal(r.inst(M1).meter?.logging, false);
  const mark = m.log.length;
  assert.match(await why(r.run(r.client.stickRead(M1, 'EXT', 'A2.CSV'))), /The meter’s own log is running/);
  assert.match(await why(r.run(r.client.stickList(M1, 'EXT'))), /The meter’s own log is running/);
  assert.deepEqual(m.log.slice(mark).filter((l) => l.startsWith('DATA:') && l !== 'DATA:LOG:STAT?'), []);
  assert.equal(fileLines().length, 4, 'no file line since');
  // No events file is open since the log stopped: the lines are kept and written at the head of the next one (G1).
  await r.run(r.client.startLog([M2]));
  const refusedLines = events(r).filter((f) => f[1] === M1 && f[2] === 'stick' && /result=refused/.test(f[3]));
  assert.equal(refusedLines.length, 2);
  m.set({ logging: false });
  // No file line ever reached the second meter or a supply.
  for (const d of [r.sim.meters[1], ...r.sim.supplies]) assert.deepEqual(d.log.filter((l) => FILE_LINE.test(l) || l.startsWith('DATA:DEL')), []);
  await r.end();
});

test('M5 Cancel mid-read: nothing sent until the line is quiet, nothing kept, no -410, polling resumes; the console and clocks wait', async () => {
  const r = await connected();
  const m = r.sim.meters[0];
  const at = stamps(m);
  await r.run(r.client.stickList(M1, 'EXT'));
  const filesBefore = r.state().files.length;
  const reading = r.client.stickRead(M1, 'EXT', 'A1.CSV');
  await r.clock.advance(3000);
  // While it reads: the console, the clocks, another list and a read of the other meter's files wait or go on.
  assert.match(await why(r.run(r.client.console(M1, '*IDN?'))), /Its files are being listed or read/);
  const clocks = await r.run(r.client.measureClocks([M1]));
  assert.equal(clocks.results[0].result, 'refused');
  assert.match(clocks.results[0].reason, /Its files are being listed or read/);
  assert.match(await why(r.run(r.client.stickList(M1, 'INT'))), /being listed or read already/);
  const other = await r.run(r.client.stickList(M2, 'EXT'));
  assert.deepEqual(other.files!.map((f) => f.name), ['B0.CSV']);
  assert.match(await why(r.run(r.client.stickCancel(M2))), /No file of it is being read/);
  const tCancel = r.clock.now();
  await r.run(r.client.stickCancel(M1));
  const rep = await r.clock.run(reading, 50, 60_000);
  const read = rep.read!;
  assert.equal(read.result, 'cancelled');
  assert.equal(read.file, null);
  const truth = m.files.text('EXT', 'A1.CSV').length;
  assert.equal(read.bytes, truth, 'the meter sent all of it: the tool waited');
  const k = m.log.indexOf('DATA:DATA? "A1.CSV",EXT');
  assert.ok(at[k + 1] - at[k] >= read.ms + 3000 - 1, `the next line ${at[k + 1] - at[k]} ms after the read, which took ${read.ms} ms`);
  assert.ok(at[k] + read.ms > tCancel + 5000, 'bytes still came long after Cancel');
  assert.deepEqual(m.files.cuts, []);
  assert.ok(!events(r).some((f) => f[1] === M1 && f[2] === 'error' && /-410/.test(f[3])), 'no -410');
  assert.equal(r.state().files.length, filesBefore, 'nothing kept');
  assert.ok(events(r).some((f) => f[1] === M1 && f[2] === 'stick' && /action=read; .*result=cancelled/.test(f[3])));
  const n1 = polls(m);
  await r.clock.advance(2000);
  assert.ok(polls(m) >= n1 + 8, 'readings go on');
  assert.equal(r.inst(M1).status, 'connected');
  // The console works again.
  const c = await r.run(r.client.console(M1, '*IDN?'));
  assert.match(c.text, /HMC8012/);
  await r.end();
});

test('M6b (BL527) while a file is read, Start, Pause reading, Resume, Disconnect, Start all and Disconnect all are refused with nothing sent; all work after it', async () => {
  const r = await connected();
  const m = r.sim.meters[0];
  const at = stamps(m);
  await r.run(r.client.stickList(M1, 'EXT'));
  const reading = r.client.stickRead(M1, 'EXT', 'A2.CSV');
  await r.clock.advance(150);
  assert.equal(r.inst(M1).files, true);
  assert.equal(r.inst(M1).loggable, false);
  assert.equal(r.inst(M2).files, undefined);
  const BUSY = /^The files of HMC8012:\S+ are being listed or read: wait for that, or cancel the read/;
  const asks = [() => r.client.startLog([M1]), () => r.client.startLog([M2, M1]), () => r.client.startLog(), () => r.client.panel(M1, true), () => r.client.panel(M1, false), () => r.client.disconnect(M1), () => r.client.disconnect()];
  for (const ask of asks) {
    assert.match(await why(r.run(ask())), BUSY);
  }
  // Another meter is not held up, and Stop is never refused.
  await r.run(r.client.stopLog([M1]));
  assert.equal(r.inst(M2).status, 'connected');
  assert.equal(r.inst(M1).status, 'connected');
  assert.equal(r.inst(M1).logging, false);
  const rep = await r.clock.run(reading, 50, 30_000);
  assert.equal(rep.read!.result, 'saved', rep.read!.reason);
  // Nothing reached the meter between the file's query and the end of its reply but the quiet wait.
  const k = m.log.indexOf('DATA:DATA? "A2.CSV",EXT');
  assert.ok(k >= 0);
  assert.ok(at[k + 1] - at[k] >= rep.read!.ms + 3000 - 1, `the next line ${at[k + 1] - at[k]} ms after the read, which took ${rep.read!.ms} ms`);
  assert.equal(r.inst(M1).files, undefined);
  assert.equal(r.inst(M1).loggable, true);
  // All work again.
  await r.run(r.client.startLog([M1]));
  assert.equal(r.inst(M1).logging, true);
  await r.run(r.client.stopLog([M1]));
  await r.run(r.client.panel(M1, true));
  assert.equal(r.inst(M1).status, 'paused');
  await r.run(r.client.panel(M1, false));
  await r.clock.advance(1500);
  assert.equal(r.inst(M1).status, 'connected');
  await r.run(r.client.disconnect(M1));
  assert.equal(r.inst(M1).status, 'disconnected');
  await r.end();
});

test('M6b a cancelled read says so in its wait until the meter has finished sending', async () => {
  const r = await connected();
  await r.run(r.client.stickList(M1, 'EXT'));
  const reading = r.client.stickRead(M1, 'EXT', 'A1.CSV');
  await r.clock.advance(2000);
  const before = r.state().busy.find((b) => b.what === 'stick' && b.key === M1)!;
  assert.equal(before.cancelling, undefined);
  await r.run(r.client.stickCancel(M1));
  const after = r.state().busy.find((b) => b.what === 'stick' && b.key === M1)!;
  assert.equal(after.cancelling, true);
  const rep = await r.clock.run(reading, 50, 60_000);
  assert.equal(rep.read!.result, 'cancelled');
  assert.equal(r.state().busy.some((b) => b.what === 'stick'), false);
  await r.end();
});

/** Every name in a folder, sub-folders as `name/` with their own names after it. */
function tree(d: MemDir, at = ''): string[] {
  const out: string[] = [];
  for (const n of d.names()) {
    const x = d.items.get(n);
    if (x instanceof MemDir) out.push(`${at}${n}/`, ...tree(x, `${at}${n}/`));
    else out.push(`${at}${n}`);
  }
  return out;
}

/** Lets the folder's awaits run, the clock moving 10 ms a turn. */
async function drained(r: Rig, ms: number): Promise<void> {
  for (let k = 0; k < ms / 10; k++) {
    await settle();
    await r.clock.advance(10);
  }
}

test('X9 (review 4 finding 2) with a folder set, a cancelled read leaves nothing in it and no problem; a saved one goes there whole', async () => {
  const r = await connected();
  const folder = new MemDir('Bench logs');
  await r.run(r.client.folder(folder as DirLike as unknown as FileSystemDirectoryHandle));
  await r.run(r.client.stickList(M1, 'EXT'));
  // The probe of review 4: A1.CSV cancelled after 4.5 s, past the folder's first 10 s part tick of the session.
  const reading = r.client.stickRead(M1, 'EXT', 'A1.CSV');
  await r.clock.advance(4500);
  await r.run(r.client.stickCancel(M1));
  const rep = await r.clock.run(reading, 50, 60_000);
  assert.equal(rep.read!.result, 'cancelled');
  await drained(r, 25_000);
  assert.deepEqual(tree(folder).filter((n) => /^A1/i.test(n)), [], 'no part and no A1.CSV in the folder');
  const f = r.state().folder!;
  assert.equal(f.state, 'copying', f.error ?? '');
  assert.equal(f.error, null);
  assert.ok(!r.state().problems.some((p) => /Copying to the folder/.test(p)), r.state().problems.join(' | '));
  assert.equal(r.state().files.filter((x) => x.kind === 'stick').length, 0, 'nothing kept');

  // A read that ends well: whole in the folder, byte for byte, never in parts.
  const ok = await r.clock.run(r.client.stickRead(M1, 'EXT', 'A2.CSV'), 50, 60_000);
  assert.equal(ok.read!.result, 'saved', ok.read!.reason);
  await drained(r, 2000);
  const truth = r.sim.meters[0].files.text('EXT', 'A2.CSV');
  const there = folder.items.get('A2.CSV');
  assert.ok(there instanceof MemFile, `${tree(folder).join(', ')} | ${JSON.stringify(r.state().folder)} | ${r.state().problems.join(' | ')}`);
  assert.equal(latin1(there.bytes()), truth);
  assert.deepEqual(tree(folder).filter((n) => /^A[12]/i.test(n)), ['A2.CSV']);
  const view = r.state().files.find((x) => x.kind === 'stick' && x.name === 'A2.CSV');
  assert.equal(view?.saved, true);
  assert.equal(r.state().folder!.state, 'copying');
  await r.end();
});

test('M5 no DATA line reached a simulated instrument in this file but those the gate allows, none a supply, never DATA:DEL', () => {
  const stick = [...ACTIONS['stick-list'], ...ACTIONS['stick-read']];
  let fileLines = 0;
  for (const b of BENCHES) {
    for (const s of b.supplies) assert.deepEqual(s.log.filter((l) => /^:?DATA|^LOG/i.test(l)), [], 'nothing about files or logs reached a supply');
    for (const m of b.meters) {
      for (const l of m.log) {
        if (!/^:?DATA/i.test(l)) continue;
        assert.ok(!/DEL/i.test(l), l);
        const allowed = refusal(l, HMC8012_POLICY) === null || stick.some((p) => p.test(l));
        assert.ok(allowed, l);
        if (FILE_LINE.test(l)) fileLines++;
      }
      assert.equal(m.files.deletes.EXT + m.files.deletes.INT, 0);
    }
  }
  assert.ok(fileLines >= 14, `${fileLines} file lines checked`);
});
