// X9 (D81, review 4 finding 1): the lock on the real instruments. Until the owner's first real runs, Set clocks, the
// files on the meter (list and read) and Stop the stream are refused on every link that is not to the in-page
// simulators, with NOT_TRIED and nothing sent (measuring the clocks stays); on simulated instruments they work; and
// a real link gets an action once `REAL_ACTIONS_ALLOWED` lists it (here given to the core as `realAllowed`).

import test from 'node:test';
import assert from 'node:assert/strict';

import { ZONE } from '../log/testrig';
import { NOT_TRIED, REAL_ACTIONS_ALLOWED, realRefusal, type ActionName } from '../scpi/policy';
import type { SimBench } from '../sim/bench';
import { M1, M2, makeRig, S1, type Rig } from './testrig';

const START = 1_000_000.25;
const ISO = '2026-12-15T09:30:00.000+01:00';
const WALL = (t: number): number => t - START + Date.parse(ISO) + 0.37;
/** Lines that write or read files: none may reach a locked instrument. */
const LOCKED_LINE = /^(SYST:(DATE|TIME) |SYST:LOC$|\*OPC\?$|DATA:(LIST|POIN|DATA|STREAM|DEL))/;

const why = (p: Promise<unknown>): Promise<string> => p.then(() => 'resolved', (e: unknown) => (e instanceof Error ? e.message : String(e)));

async function rig(realAllowed: readonly ActionName[], simulated: boolean, streaming = true): Promise<Rig> {
  const r = makeRig({ start: START, iso: ISO, realAllowed, sim: { wall: WALL, zone: ZONE, simulated, streaming } });
  await r.run(r.client.start());
  await r.run(r.client.connect());
  await r.clock.advance(4000);
  return r;
}

const devices = (sim: SimBench) => [sim.meters[0], sim.meters[1], sim.supplies[0], sim.supplies[1]];

test('X9 the lock has nothing allowed on real instruments yet, and says so in one sentence', () => {
  assert.deepEqual(REAL_ACTIONS_ALLOWED, []);
  for (const a of ['stream-stop', 'clock-set', 'stick-list', 'stick-read'] as const) {
    assert.equal(realRefusal(a, false), NOT_TRIED);
    assert.equal(realRefusal(a, true), null);
    assert.equal(realRefusal(a, false, [a]), null);
  }
});

test('X9 on real instruments Set clocks, the meter\'s files and Stop the stream are refused with nothing sent; measuring goes on', async () => {
  const r = await rig(REAL_ACTIONS_ALLOWED, false);
  const port = r.state().ports.find((p) => p.status === 'streaming');
  assert.ok(port !== undefined, 'meter 2 is found streaming');
  assert.equal(r.inst(M1).clock !== null, true, 'the clock was measured after the connect');
  const marks = devices(r.sim).map((d) => d.log.length);

  const set = await r.run(r.client.setClocks([M1, S1], [S1]));
  assert.deepEqual(set.results.map((x) => [x.key, x.result, x.reason]), [[M1, 'refused', NOT_TRIED], [S1, 'refused', NOT_TRIED]]);
  assert.equal(await why(r.run(r.client.stickList(M1, 'EXT'))), NOT_TRIED);
  assert.equal(await why(r.run(r.client.stickRead(M1, 'EXT', 'A1.CSV'))), NOT_TRIED);
  assert.equal(await why(r.run(r.client.streamStop(port.id))), NOT_TRIED);
  await r.clock.advance(3000);
  devices(r.sim).forEach((d, k) => assert.deepEqual(d.log.slice(marks[k]).filter((l) => LOCKED_LINE.test(l)), [], `nothing locked reached device ${k}`));
  assert.deepEqual(r.sim.meters[1].log, [], 'the streaming meter got not a single line');
  assert.equal(r.sim.meters[1].streaming, true);
  // Measuring is queries only and stays.
  const m = await r.run(r.client.measureClocks([M1]));
  assert.equal(m.results[0].result, 'measured');
  assert.ok(r.sim.meters[0].log.slice(marks[0]).includes('SYST:TIME?'));
  await r.end();
});

test('X9 on simulated instruments everything works with nothing allowed on real ones', async () => {
  const r = await rig(REAL_ACTIONS_ALLOWED, true);
  const ext = await r.run(r.client.stickList(M1, 'EXT'));
  assert.ok(ext.files!.some((f) => f.name === 'A2.CSV'));
  const read = await r.clock.run(r.client.stickRead(M1, 'EXT', 'A2.CSV'), 50, 60_000);
  assert.equal(read.read!.result, 'saved', read.read!.reason);
  const set = await r.run(r.client.setClocks([M1]));
  assert.equal(set.results[0].result, 'set', set.results[0].reason);
  const port = r.state().ports.find((p) => p.status === 'streaming');
  assert.ok(port !== undefined);
  await r.run(r.client.streamStop(port.id));
  assert.equal(r.sim.meters[1].log[0], 'DATA:STREAM 0');
  await r.clock.advance(1500);
  assert.equal(r.inst(M2).status, 'connected');
  await r.end();
});

test('X9 a real link gets an action once it is listed, and only that one', async () => {
  const r = await rig(['stick-list'], false);
  const ext = await r.run(r.client.stickList(M1, 'EXT'));
  assert.ok(ext.files!.some((f) => f.name === 'A2.CSV'));
  const mark = r.sim.meters[0].log.length;
  assert.equal(await why(r.run(r.client.stickRead(M1, 'EXT', 'A2.CSV'))), NOT_TRIED);
  const set = await r.run(r.client.setClocks([M1]));
  assert.equal(set.results[0].reason, NOT_TRIED);
  assert.deepEqual(r.sim.meters[0].log.slice(mark).filter((l) => LOCKED_LINE.test(l)), []);
  await r.end();

  const q = await rig(['clock-set', 'stick-read', 'stream-stop'], false);
  const got = await q.run(q.client.setClocks([M1]));
  assert.equal(got.results[0].result, 'set', got.results[0].reason);
  assert.equal(await why(q.run(q.client.stickList(M1, 'EXT'))), NOT_TRIED);
  const port = q.state().ports.find((p) => p.status === 'streaming');
  assert.ok(port !== undefined);
  await q.run(q.client.streamStop(port.id));
  assert.equal(q.sim.meters[1].log[0], 'DATA:STREAM 0');
  await q.clock.advance(1500);
  await q.end();
});
