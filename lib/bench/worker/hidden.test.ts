// C6a (Remove an instrument, docs/bench/ui-combine-answers.md): a removed instrument is hidden, kept in
// `instruments.json`, never listed or connected; a port nobody is known on is asked `*IDN?` and, when its serial is
// hidden, given `SYST:LOC` and closed with nothing shown or logged, and not opened again in the visit. Show brings it
// back, "Forget completely" drops it, Remove's option gives up the port's permission (now or when next seen). On
// the rig's "test" ports (as real ones) and the simulated bench; nothing here reaches a real instrument.

import test from 'node:test';
import assert from 'node:assert/strict';

import { MemDir } from '../../serial/logger/fakefs';
import { DEC } from '../log/testrig';
import { REMEMBERED_FILE } from './core';
import { readRemembered, writeRemembered, type Remembered } from './state';
import { SimPort } from '../sim/bench';
import { connected, M1, M2, makeRig, S1, SERIALS, type Rig } from './testrig';

const file = (root: MemDir): Remembered[] => JSON.parse(DEC.decode(root.file(REMEMBERED_FILE).bytes()));
const listed = (r: Rig): string[] => r.state().instruments.map((i) => i.key);
const hiddenKeys = (r: Rig): string[] => r.state().hidden.map((h) => h.key);
/** Every events line of the current file that names the serial number. */
const eventsOf = (r: Rig, serial: string): string[][] => r.events().filter((f) => f.join('\t').includes(serial));

/** A second visit on the same storage: the instruments are remembered, none connected. */
async function visit(root: MemDir, start: number): Promise<Rig> {
  const r = makeRig({ root, start });
  await r.run(r.client.start());
  return r;
}

async function connectAll(r: Rig): Promise<void> {
  await r.run(r.client.connect());
  await r.clock.advance(1500);
}

test('C6a hide a connected instrument: released with SYST:LOC, its log stopped, out of the list, kept hidden; Connect all and the retries never open its port again', async () => {
  const root = new MemDir('bench');
  const r = await connected({ root });
  await r.run(r.client.startLog([M1]));
  await r.clock.advance(2000);
  assert.equal(r.inst(M1).logging, true);
  const port = r.sim.ports[0];
  await r.run(r.client.hide(M1));
  assert.ok(!listed(r).includes(M1), 'not listed');
  assert.equal(r.state().logging, false, 'its log stopped');
  assert.deepEqual([r.sim.meters[0].log.at(-1), r.sim.meters[0].remote], ['SYST:LOC', false], 'the front panel given back as every session ends');
  assert.deepEqual(r.state().hidden, [{ key: M1, model: 'HMC8012', serial: SERIALS[0], nickname: '', simulated: false, lastSeen: r.state().hidden[0].lastSeen, present: true, forgetPort: false }]);
  assert.ok(r.state().hidden[0].lastSeen > 0);
  assert.ok(!r.state().ports.some((p) => p.key === M1), 'its port is not in the port list');
  await r.clock.advance(100);
  assert.deepEqual(file(root).filter((x) => x.key === M1).map((x) => [x.hidden, x.simulated]), [[true, undefined]], 'kept hidden in instruments.json');
  const opens = port.opens;
  const sent = r.sim.meters[0].log.length;
  await r.run(r.client.disconnect());
  await connectAll(r);
  await r.clock.advance(30_000);
  assert.equal(port.opens, opens, 'its port is not opened again in the visit');
  assert.equal(r.sim.meters[0].log.length, sent, 'nothing is sent to it');
  assert.deepEqual(listed(r).sort(), [M2, S1, `HMC8042:${SERIALS[3]}`].sort());
  assert.equal(r.inst(M2).status, 'connected', 'the others connect as before');
  await assert.rejects(r.run(r.client.connect(M1)), /No instrument/);
  await assert.rejects(r.run(r.client.hide('HMC8012:NOPE')), /No instrument/);
  await r.end();
});

test('C6a hide a remembered instrument that is not connected; a port nobody is known on is asked *IDN?, given SYST:LOC and closed, nothing shown or logged, not opened again in the visit', async () => {
  const root = new MemDir('bench');
  const first = await connected({ root });
  await first.end();
  const r = await visit(root, 50_000_000);
  assert.equal(r.inst(M2).status, 'absent');
  await r.run(r.client.hide(M2));
  await r.run(r.client.hide(S1));
  assert.ok(!listed(r).includes(M2) && !listed(r).includes(S1));
  assert.deepEqual(r.state().hidden.map((h) => [h.key, h.present]), [[M2, false], [S1, false]]);
  const meter = r.sim.meters[1];
  const supply = r.sim.supplies[0];
  await connectAll(r); // also what "Connect on load" sends
  assert.deepEqual(meter.log, ['*IDN?', 'SYST:LOC'], 'the meter got nothing but *IDN? and SYST:LOC');
  assert.deepEqual(supply.log, ['*IDN?', 'SYST:LOC'], 'the supply got nothing but *IDN? and SYST:LOC');
  assert.deepEqual([meter.remote, supply.remote], [false, false]);
  assert.deepEqual([r.sim.ports[1].opens, r.sim.ports[2].opens], [1, 1]);
  assert.ok(!r.sim.ports[1].transport?.open && !r.sim.ports[2].transport?.open, 'their ports are closed');
  assert.ok(!listed(r).includes(M2) && !listed(r).includes(S1), 'nothing shown');
  assert.ok(!r.state().ports.some((p) => p.key === M2 || p.key === S1), 'not in the port list');
  assert.deepEqual([eventsOf(r, SERIALS[1]), eventsOf(r, SERIALS[2])], [[], []], 'no events line');
  assert.deepEqual(r.state().problems, [], 'no warning');
  assert.deepEqual(r.state().hidden.map((h) => [h.key, h.present]), [[M2, true], [S1, true]], 'present in this visit');
  assert.equal(r.inst(M1).status, 'connected');
  await r.run(r.client.disconnect());
  await connectAll(r);
  await r.clock.advance(30_000);
  assert.deepEqual([r.sim.ports[1].opens, r.sim.ports[2].opens], [1, 1], 'not opened again in the visit');
  assert.deepEqual(meter.log, ['*IDN?', 'SYST:LOC']);
  await r.end();
  // The next visit ("Connect on load" after a reload): asked once more, closed again.
  const again = await visit(root, 90_000_000);
  assert.deepEqual(hiddenKeys(again), [M2, S1], 'still hidden after a reload');
  assert.ok(!listed(again).includes(M2), 'not listed as absent either');
  await connectAll(again);
  assert.deepEqual(again.sim.meters[1].log, ['*IDN?', 'SYST:LOC']);
  assert.ok(!listed(again).includes(M2));
  await again.end();
});

test('C6a show: the instrument comes back at the next Connect all, in the same visit and after a reload', async () => {
  const root = new MemDir('bench');
  const r = await connected({ root });
  await r.run(r.client.hide(M2));
  await r.run(r.client.show(M2));
  assert.deepEqual(hiddenKeys(r), []);
  assert.ok(!listed(r).includes(M2) || r.inst(M2).status === 'absent', 'listed as remembered, not connected yet');
  await connectAll(r);
  assert.equal(r.inst(M2).status, 'connected', 'back at the next Connect all');
  await assert.rejects(r.run(r.client.show(M2)), /not hidden/);
  await r.run(r.client.hide(S1));
  await r.end();
  const again = await visit(root, 70_000_000);
  await connectAll(again);
  assert.ok(!listed(again).includes(S1));
  await again.run(again.client.show(S1));
  assert.equal(again.inst(S1).status, 'absent');
  await connectAll(again);
  assert.equal(again.inst(S1).status, 'connected', 'a port found hidden in this visit is opened again once shown');
  await again.clock.advance(100);
  assert.deepEqual(file(root).filter((x) => x.hidden === true), []);
  await again.end();
});

test('C6a, the owner after R4: Remove with "forget the port" forgets it completely: forget() once when the port is there, else when it is next identified; never listed as hidden; granted again it comes back', async () => {
  const root = new MemDir('bench');
  const r = await connected({ root });
  await r.run(r.client.nickname(M1, 'Left meter'));
  await r.run(r.client.hide(M1, true));
  assert.equal(r.sim.ports[0].forgets, 1, 'forget() once');
  assert.equal(r.sim.ports[0].present, false, 'the port leaves the list');
  assert.deepEqual([hiddenKeys(r), listed(r).includes(M1)], [[], false], 'not under Hidden instruments');
  await r.end();
  assert.ok(!file(root).some((x) => x.key === M1), 'M1 dropped with its name');
  const again = await visit(root, 80_000_000);
  await again.run(again.client.hide(M2, true));
  assert.deepEqual([hiddenKeys(again), listed(again).includes(M2)], [[], false], 'its port not seen yet: listed nowhere');
  await again.clock.advance(100);
  assert.deepEqual(file(root).filter((x) => x.key === M2).map((x) => [x.gone, x.forgetPort]), [[true, true]], 'waits for its port');
  await connectAll(again);
  assert.equal(again.sim.ports[1].forgets, 1, 'forgotten when identified');
  assert.deepEqual(again.sim.meters[1].log, ['*IDN?', 'SYST:LOC']);
  // The rig's new bench has M1's port plugged in again (as if granted again through Add instrument): it is a new
  // instrument to the tool, listed and connected, its old name gone.
  assert.ok(listed(again).includes(M1), 'M1 back');
  assert.deepEqual(hiddenKeys(again), []);
  await connectAll(again);
  assert.equal(again.sim.ports[1].forgets, 1, 'once');
  await again.clock.advance(100);
  assert.deepEqual(file(root).filter((x) => x.forgetPort === true || x.key === M2), []);
  assert.deepEqual(again.state().problems, []);
  await again.end();
});

test('C6a forget completely: with its port there the permission goes now; without, its record waits unlisted and goes when the port is identified', async () => {
  const root = new MemDir('bench');
  const r = await connected({ root });
  await r.run(r.client.nickname(M1, 'Left meter'));
  await r.run(r.client.hide(M1));
  await assert.rejects(r.run(r.client.forgetHidden(M2)), /not hidden/);
  await r.run(r.client.forgetHidden(M1));
  assert.equal(r.sim.ports[0].forgets, 1);
  assert.deepEqual([hiddenKeys(r), listed(r).includes(M1)], [[], false]);
  await r.run(r.client.hide(M2));
  await r.end();
  assert.ok(!file(root).some((x) => x.key === M1), 'M1 dropped with its name');
  const again = await visit(root, 80_000_000);
  await again.run(again.client.forgetHidden(M2));
  assert.deepEqual([hiddenKeys(again), listed(again).includes(M2)], [[], false], 'listed nowhere');
  await again.clock.advance(100);
  assert.deepEqual(file(root).filter((x) => x.key === M2).map((x) => [x.gone, x.forgetPort]), [[true, true]]);
  await assert.rejects(again.run(again.client.show(M2)), /not hidden/);
  await connectAll(again);
  assert.deepEqual(again.sim.meters[1].log, ['*IDN?', 'SYST:LOC'], 'identified, closed');
  assert.equal(again.sim.ports[1].forgets, 1, 'the permission given up');
  assert.ok(!listed(again).includes(M2));
  await again.clock.advance(100);
  assert.ok(!file(root).some((x) => x.key === M2), 'the record goes');
  await again.end();
});

test('C6a a hidden simulated instrument is never started, also with the bench switched off and on and after a reload; forget the port means nothing for it', async () => {
  const root = new MemDir('bench');
  const r = makeRig({ root });
  await r.run(r.client.start());
  await r.run(r.client.simulate(true));
  await r.clock.advance(1500);
  const trial = (): NonNullable<Rig['trial']> => r.trial as NonNullable<Rig['trial']>;
  const key = `HMC8012:${trial().meters[0].serial}`;
  assert.equal(r.inst(key).status, 'connected');
  await r.run(r.client.nickname(key, 'Pretend'));
  await r.run(r.client.hide(key, true));
  assert.equal(trial().ports[0].forgets, 0, 'a simulated port is never forgotten');
  assert.deepEqual(r.state().hidden.map((h) => [h.key, h.simulated, h.present, h.forgetPort, h.nickname]), [[key, true, true, false, 'Pretend']]);
  assert.ok(!listed(r).includes(key));
  await r.run(r.client.simulate(false));
  await r.run(r.client.simulate(true));
  await r.clock.advance(1500);
  assert.equal(trial().ports[0].opens, 0, 'the new bench\'s port of it is not opened');
  assert.ok(!listed(r).includes(key));
  assert.equal(listed(r).length, 3);
  await r.end();
  assert.deepEqual(file(root).map((x) => [x.key, x.hidden, x.simulated]), [[key, true, true]], 'kept hidden as simulated');
  const again = await visit(root, 70_000_000);
  assert.deepEqual(listed(again), [], 'a hidden simulated one is not listed as absent');
  await again.run(again.client.simulate(true));
  await again.clock.advance(1500);
  assert.equal((again.trial as NonNullable<Rig['trial']>).ports[0].opens, 0);
  await again.run(again.client.show(key));
  assert.deepEqual(hiddenKeys(again), []);
  await again.run(again.client.simulate(true));
  await again.clock.advance(1500);
  assert.equal(again.inst(key).status, 'connected', 'back when the simulated bench looks again');
  await again.clock.advance(100);
  assert.ok(!file(root).some((x) => x.key === key), 'a shown simulated one is not remembered');
  await again.run(again.client.hide(key));
  await again.run(again.client.forgetHidden(key));
  assert.deepEqual(hiddenKeys(again), []);
  await again.end();
});

test('C6a an instruments.json of before C6 loads as before; only true flags count', async () => {
  const root = new MemDir('bench');
  const old = [
    { key: M1, model: 'HMC8012', serial: SERIALS[0], firmware: '01.207', driver: 'hmc8012', usb: '0aad:00ff', lastSeen: 5 },
    { key: M2, model: 'HMC8012', serial: SERIALS[1], firmware: '01.207', driver: 'hmc8012', usb: '0aad:00ff', lastSeen: 6, name: 'Right' },
  ] as Remembered[];
  await writeRemembered(root, REMEMBERED_FILE, old);
  assert.deepEqual(await readRemembered(root, REMEMBERED_FILE), old);
  const odd = [{ ...old[0], hidden: 'yes', simulated: 1, forgetPort: 'true', gone: null }] as unknown as Remembered[];
  await writeRemembered(root, REMEMBERED_FILE, odd);
  assert.deepEqual(await readRemembered(root, REMEMBERED_FILE), [old[0]]);
  await writeRemembered(root, REMEMBERED_FILE, old);
  const r = await visit(root, 10_000_000);
  assert.deepEqual(r.state().instruments.map((i) => [i.key, i.status, i.nickname]), [[M1, 'absent', ''], [M2, 'absent', 'Right']]);
  assert.deepEqual(r.state().hidden, []);
  await connectAll(r);
  assert.equal(r.inst(M1).status, 'connected');
  await r.end();
});

test('C6, the owner after R4: a hidden or forgotten instrument on a port granted again through Add instrument comes back as if connected the first time; Connect all alone keeps it hidden or forgets it', async () => {
  const root = new MemDir('bench');
  const r = await connected({ root });
  await r.run(r.client.nickname(M1, 'Left meter'));
  await r.run(r.client.hide(M1));
  // As the browser's permission given up by hand (or by the page before R4, which kept the record hidden): the port
  // leaves the list, the record stays hidden.
  r.sim.ports[0].present = false;
  r.sim.changed();
  await r.clock.advance(1500);
  await connectAll(r);
  assert.deepEqual(hiddenKeys(r), [M1]);
  // Granted again through the browser's list: a new port object for the same meter.
  r.sim.ports[0] = new SimPort(r.clock, 'sim1b', 'test HMC8012 (1)', r.sim.meters[0], false, 11);
  await r.run(r.client.connect(undefined, { added: true }));
  await r.clock.advance(3000);
  assert.deepEqual(hiddenKeys(r), [], 'not under Hidden instruments');
  assert.equal(r.inst(M1).status, 'connected', 'connected as a new instrument');
  assert.equal(r.inst(M1).nickname, '', 'its old name gone');
  assert.equal(r.sim.ports[0].forgets, 0, 'nothing given up');
  await r.end();
  assert.ok(!file(root).some((x) => x.key === M1 && x.hidden === true));

  // Forgotten completely while its port was away: Connect all gives the permission up when it is seen ...
  const v = await visit(root, 80_000_000);
  await v.run(v.client.hide(M2));
  v.sim.ports[1].present = false;
  v.sim.changed();
  await v.run(v.client.forgetHidden(M2));
  v.sim.ports[1].present = true;
  v.sim.changed();
  await connectAll(v);
  assert.equal(v.sim.ports[1].forgets, 1, 'Connect all: forgotten as asked');
  assert.ok(!listed(v).includes(M2));
  // ... and granted again through Add instrument, it is a new instrument.
  v.sim.ports[1] = new SimPort(v.clock, 'sim2b', 'test HMC8012 (2)', v.sim.meters[1], false, 23);
  await v.run(v.client.connect(undefined, { added: true }));
  await v.clock.advance(3000);
  assert.equal(v.inst(M2).status, 'connected');
  assert.deepEqual(hiddenKeys(v), []);
  assert.equal(v.sim.ports[1].forgets, 0);
  assert.deepEqual(v.state().problems, []);
  await v.end();
});
