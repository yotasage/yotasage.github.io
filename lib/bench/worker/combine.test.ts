// M3 (D73, D78): `combine` through the client, as the page will send it: what is refused and why, the combined file
// as a stored file of the session (kind `combined`) with its `combine` wait, the cells against the inputs as the
// plotter's readers give them, files found on load, and the nickname in the column names.

import test from 'node:test';
import assert from 'node:assert/strict';

import { parseHmcLog } from '../../waveforms/hmcLog';
import { parseDelimitedText } from '../../waveforms/loaders';
import type { WaveformDataset } from '../../waveforms/types';
import { MemDir, MemFile } from '../../serial/logger/fakefs';
import { dsTimes } from '../log/testrig';
import type { LogPlan } from '../log/plan';
import type { BusyView, FileView } from './protocol';
import type { Combiner } from './combine';
import { connected, M1, M2, makeRig, S2, type Rig } from './testrig';

const mean10: LogPlan = { rate: { kind: 'mean', intervalS: 10 }, format: 'csv' };
const everyCsv: LogPlan = { rate: { kind: 'every' }, format: 'csv' };
const ref = (f: FileView): { session: string; id: string } => ({ session: f.session, id: f.id });
const data = (r: Rig, key: string): FileView => {
  const [model, serial] = key.split(':');
  const f = r.state().files.find((x) => x.kind === 'data' && x.model === model && x.serial === serial);
  assert.ok(f, `a file of ${key}`);
  return f;
};

interface Series {
  t: number[];
  v: (number | null)[][];
  period: number;
}

const series = (ds: WaveformDataset, period: number): Series => ({
  t: dsTimes(ds),
  v: ds.channels.map((c) => Array.from(c.values as ArrayLike<number>, (x) => (x === x ? x : null))),
  period,
});

/** The rows D73 gives for one file per instrument, from the readers' numbers (null: blank). */
function want(list: Series[], rate: number): (number | null)[][] {
  const lo = Math.min(...list.map((s) => s.t[0]));
  const hi = Math.max(...list.map((s) => s.t[s.t.length - 1]));
  const out: (number | null)[][] = [];
  for (let t = Math.ceil(lo / rate) * rate; t <= hi; t += rate) {
    const row: (number | null)[] = [t];
    for (const s of list) {
      let k = -1;
      while (k + 1 < s.t.length && s.t[k + 1] <= t) k++;
      const stands = k >= 0 && !(k === s.t.length - 1 && t > s.t[k]) && t - s.t[k] <= Math.max(rate, 1.5 * s.period);
      for (const c of s.v) row.push(stands ? c[k] : null);
    }
    if (row.slice(1).some((x) => x !== null)) out.push(row);
  }
  return out;
}

test('D73 D78 combine: refusals with their reasons, then a combined file of a meter (HMC) and a supply (plain CSV) stored as a file of the session, its wait in rows, every cell as the readers give the inputs; files found on load', async () => {
  const r = await connected();
  await r.run(r.client.startLog(undefined, { [M1]: mean10, [S2]: everyCsv }));
  await r.clock.advance(30_000);
  await assert.rejects(r.run(r.client.combine([ref(data(r, M2))], 1000)), /HMC8012_029970603_1\.CSV is still being written: stop its log first\./);
  await r.run(r.client.stopLog());
  await r.clock.advance(1500);
  const meter = data(r, M2);
  const supply = data(r, S2);
  const avg = data(r, M1);
  const events = r.files('events')[0];
  assert.match(avg.name, /_avg10s\.csv$/);
  assert.match(supply.name, /\.csv$/);
  await assert.rejects(r.run(r.client.combine([ref(avg)], 1000)), /holds the mean over each 10 s: a combined file takes every reading/);
  await assert.rejects(r.run(r.client.combine([ref(events)], 1000)), /is not a data file of an instrument/);
  await assert.rejects(r.run(r.client.combine([{ session: meter.session, id: 'j999999' }], 1000)), /^Error: No such file\.$/);
  await assert.rejects(r.run(r.client.combine([ref(meter)], 300)), /one row every 0\.2, 0\.5, 1, 2, 5, 10 or 60 s/);
  await assert.rejects(r.run(r.client.combine([ref(meter), ref(meter)], 1000)), /picked twice/);
  await assert.rejects(r.run(r.client.combine([], 1000)), /at least one/);
  assert.equal(r.state().files.filter((f) => f.kind === 'combined').length, 0, 'a refusal stores nothing');
  await r.run(r.client.nickname(M2, 'Ref, left'));

  // The wait (shown by the page after 150 ms; this run is shorter than one state message), counted in input rows.
  const core = r.core as unknown as { begin(what: BusyView['what'], key: string | null, total: number): BusyView };
  const begin = core.begin.bind(core);
  const waits: BusyView[] = [];
  core.begin = (what, key, total) => {
    const b = begin(what, key, total);
    waits.push({ ...b });
    if (what === 'combine') waits.push(b);
    return b;
  };
  const reply = await r.run(r.client.combine([ref(supply), ref(meter)], 1000));
  const all = meter.rows + supply.rows;
  assert.deepEqual(waits.map((b) => [b.what, b.key, b.done, b.total]), [['combine', null, 0, all], ['combine', null, all, all]], 'begun at 0 of the input rows, ended at all');
  assert.match(reply.name, /^Combined_2026-12-15_093\d\d\d\.csv$/);
  const file = r.state().files.find((f) => f.id === reply.id) as FileView;
  assert.deepEqual([file.kind, file.state, file.current, file.size, file.rows, file.name], ['combined', 'ready', true, reply.bytes, reply.rows, reply.name]);
  assert.deepEqual(r.state().busy, []);
  const text = r.text(file);
  const out = parseDelimitedText(text, file.name);
  assert.deepEqual(reply.columns, ['Time', 'Ref left DCV [V]', 'HMC8042 029979958 U1 [V]', 'HMC8042 029979958 I1 [A]', 'HMC8042 029979958 U2 [V]', 'HMC8042 029979958 I2 [A]']);
  const mText = r.text(meter);
  const rate = { Slow: 200, Medium: 100, Fast: 97 }[(/#ADC Rate;(\w+)/.exec(mText) as RegExpExecArray)[1] as 'Slow'];
  const rows = want([series(parseHmcLog(mText, meter.name), rate), series(parseDelimitedText(r.text(supply), supply.name), 1000)], 1000);
  assert.ok(rows.length >= 28 && reply.rows === rows.length, `${reply.rows} rows for about 30 s`);
  assert.deepEqual(dsTimes(out), rows.map((x) => x[0]));
  for (let c = 0; c < out.channels.length; c++) {
    assert.deepEqual(Array.from(out.channels[c].values as ArrayLike<number>, (x) => (x === x ? x : null)), rows.map((x) => x[c + 1]), reply.columns[c + 1]);
  }
  assert.equal(reply.first, rows[0][0]);
  assert.equal(reply.last, rows[rows.length - 1][0]);
  assert.match(text, /^# Combined by Instrument control: one row every 1 s of the PC clock from 2 files; made 2026-12-15 09:3\d:\d\d UTC\+01:00\r\n/);
  await r.end();

  // A reload: the files are found on load; a combined file of them is this new session's, a combined file is no input.
  const again = makeRig({ root: r.root, iso: '2026-12-15T10:00:00.000+01:00' });
  await again.run(again.client.start());
  const old = again.state().files.filter((f) => !f.current);
  const oldMeter = old.find((f) => f.name === meter.name) as FileView;
  const oldCombined = old.find((f) => f.kind === 'combined') as FileView;
  assert.ok(oldMeter && oldCombined);
  await assert.rejects(again.run(again.client.combine([ref(oldCombined)], 1000)), /is a combined file already/);
  const two = await again.run(again.client.combine([ref(oldMeter)], 10_000));
  assert.deepEqual([two.session, two.columns], [again.state().session, ['Time', 'Ref left DCV [V]']], 'the nickname is remembered with the instrument');
  assert.ok(two.rows >= 2 && two.rows <= 3 && (two.first as number) % 10_000 === 0, `${two.rows} rows at 10 s from about 30 s`);
  await again.end();
});

test('X9 (review 4 finding 2) with a folder set a combined file goes there whole, never in parts (a dropped one leaves nothing: stick.test.ts has the probe)', async () => {
  const r = await connected();
  const folder = new MemDir('Bench logs');
  await r.run(r.client.folder(folder as unknown as FileSystemDirectoryHandle));
  await r.run(r.client.startLog([M2]));
  await r.clock.advance(30_000);
  await r.run(r.client.stopLog());
  await r.clock.advance(15_000);
  const made = await r.run(r.client.combine([ref(data(r, M2))], 1000));
  for (let k = 0; k < 200; k++) await r.clock.advance(10);
  const there = folder.items.get(made.name);
  assert.ok(there instanceof MemFile, folder.names().join(', '));
  const f = r.state().files.find((x) => x.id === made.id) as FileView;
  assert.equal(f.saved, true);
  assert.ok(Buffer.from(there.bytes()).equals(Buffer.from(r.text(f), 'utf8')), 'the folder\'s copy is the stored file byte for byte');
  assert.ok(!folder.names().some((n) => /^Combined_.*\.parts$/i.test(n)), folder.names().join(', '));
  assert.equal(r.state().folder!.state, 'copying');
  await r.end();
});

test('BL538 combine { action: cancel } stops the combined file being made at its next slice and deletes the half-made file; the next combine works', async () => {
  const r = await connected();
  await r.run(r.client.startLog([M2]));
  await r.clock.advance(120_000);
  await r.run(r.client.stopLog());
  await r.clock.advance(1500);
  const meter = data(r, M2);
  const combiner = (r.core as unknown as { tools: { combiner: Combiner } }).tools.combiner;
  const session = r.root.items.get(meter.session) as MemDir;
  // The store keeps an empty file ready for the next one (it takes it, and makes another).
  const stored = (): string[] => session.names().filter((n) => /^j\d+$/.test(n));
  const combined = (): string[] => stored().filter((n) => /^# Combined/.test(Buffer.from((session.items.get(n) as MemFile).bytes()).toString('utf8')));
  const before = stored();
  let slices = 0;
  // A slice every 256 ticks; the first one sends Cancel, as the page's button does while the wait shows.
  combiner.slicing = {
    sliceMs: 0,
    pause: async () => {
      if (slices++ === 0) {
        assert.equal(combined().length, 1, 'the combined file is being made');
        await r.client.combineCancel();
      }
      await new Promise((ok) => setImmediate(ok));
    },
  };
  await assert.rejects(r.run(r.client.combine([ref(meter)], 200)), /^Error: Cancelled\.$/);
  assert.equal(slices, 1, 'stopped at the slice after Cancel');
  for (let k = 0; k < 20; k++) await r.clock.advance(10);
  assert.deepEqual([combined(), stored().length], [[], before.length], 'no combined file is left in the storage');
  assert.equal(r.state().files.filter((f) => f.kind === 'combined').length, 0);
  assert.deepEqual(r.state().busy, []);
  await r.run(r.client.combineCancel()); // nothing to cancel: no error
  combiner.slicing = {};
  const made = await r.run(r.client.combine([ref(meter)], 200));
  assert.ok(made.rows >= 590, `${made.rows} rows at 0.2 s over about 120 s`);
  await r.end();
});
