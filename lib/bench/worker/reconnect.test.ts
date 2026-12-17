// G3 (docs/debug-log/plan.md, "Also in G3"): reconnect after a reload. A new worker on the same storage (the tab
// reloaded) is asked for the instruments the tab had connected, and connects those and only those: another
// instrument found on a port gets its keys back and its port is released, the automatic looks after it keep away
// from it, and "Connect all" brings every instrument back as before. On the worker test rig (simulated instruments
// on "test" ports, a fake clock, the serial monitor's fake OPFS).

import test from 'node:test';
import assert from 'node:assert/strict';

import { MemDir } from '../../serial/logger/fakefs';
import { HMC8012_POLICY } from '../drivers/hmc8012';
import { HMC8042_POLICY } from '../drivers/hmc8042';
import { refusal } from '../scpi/policy';
import { connected, M1, M2, makeRig, S1, S2, type Rig } from './testrig';

const statusOf = (r: Rig, key: string): string => {
  const i = r.state().instruments.find((x) => x.key === key);
  return i === undefined ? 'none' : i.status;
};
const linked = (r: Rig): string[] => r.state().instruments.filter((i) => i.status === 'connected').map((i) => i.key).sort();

test('G3 reconnect after a reload: only the instruments asked for connect; the others are released and stay so until Connect all', async () => {
  const root = new MemDir('bench');
  const a = await connected({ root });
  assert.deepEqual(linked(a), [M1, M2, S1, S2].sort());
  await a.end();

  const b = makeRig({ root, start: 2_000_000.25 });
  await b.run(b.client.start());
  await b.clock.advance(300);
  assert.deepEqual(linked(b), [], 'nothing connects by itself after the reload');
  await b.run(b.client.reconnect([M1, S1]));
  await b.clock.advance(1500);
  assert.deepEqual(linked(b), [M1, S1].sort());
  assert.equal(statusOf(b, M2), 'absent', 'the other meter is listed as remembered, not bound');
  const released = b.state().ports.filter((p) => p.status === 'released').map((p) => p.key).sort();
  assert.deepEqual(released, [M2, S2].sort(), 'their ports are as after a Disconnect');
  // Nothing was asked of the two left out but their identity and their keys back.
  const m2 = b.sim.meters[1].log;
  assert.ok(m2.length > 0 && m2.every((l) => /^(\*IDN\?|SYST:LOC)$/.test(l.trim())), m2.join(' | '));

  // The automatic looks of the next minutes keep to the two.
  await b.clock.advance(65_000);
  assert.deepEqual(linked(b), [M1, S1].sort());

  // Connect all: every instrument, as ever.
  await b.run(b.client.connect());
  await b.clock.advance(1500);
  assert.deepEqual(linked(b), [M1, M2, S1, S2].sort());
  await b.end();
});

test('G3 reconnect: an empty list does nothing, a key never bound here opens no real port, one not there is simply not found; every line sent was allowed', async () => {
  const root = new MemDir('bench');
  const b = makeRig({ root });
  await b.run(b.client.start());
  await b.run(b.client.reconnect([]));
  await b.clock.advance(1500);
  assert.deepEqual(linked(b), []);
  assert.equal(b.state().ports.length, 0, 'no port was opened');
  // Not remembered (a simulated instrument's key, or one forgotten): no real port is opened for it.
  await b.run(b.client.reconnect([S2]));
  await b.clock.advance(1500);
  assert.deepEqual(linked(b), []);
  assert.equal(b.state().ports.length, 0, 'still no port opened');
  await b.run(b.client.connect());
  await b.clock.advance(1500);
  await b.end();

  const c = makeRig({ root, start: 2_000_000.25 });
  await c.run(c.client.start());
  await c.run(c.client.reconnect(['HMC8012:000000000', S2]));
  await c.clock.advance(1500);
  assert.deepEqual(linked(c), [S2]);
  for (const r of [b, c]) {
    for (const m of r.sim.meters) for (const l of m.log) assert.equal(refusal(l, HMC8012_POLICY), null, l);
    for (const s of r.sim.supplies) for (const l of s.log) assert.equal(refusal(l, HMC8042_POLICY), null, l);
  }
  await c.end();
});

test('BL547: a logging meter that stops answering more often than PORT_TRIES comes back every time, in the same file', async () => {
  const r = await connected();
  await r.run(r.client.startLog());
  await r.clock.advance(2000);
  const port = r.sim.ports[0];
  const ofM1 = (f: { model: string; serial: string }): boolean => `${f.model}:${f.serial}` === M1;
  const file = r.files('data').find((f) => ofM1(f) && f.current)!.name;
  // Run 5's PT100 meter: four hangs in three minutes, the reopens counted against the port until it was given up.
  const hangs = 7;
  for (let n = 0; n < hangs; n++) {
    port.transport!.mute();
    const t0 = r.clock.now();
    while (statusOf(r, M1) !== 'notAnswering' && r.clock.now() - t0 < 10_000) await r.clock.advance(50);
    assert.equal(statusOf(r, M1), 'notAnswering', `hang ${n + 1} is seen`);
    const t1 = r.clock.now();
    while (statusOf(r, M1) !== 'connected' && r.clock.now() - t1 < 15_000) await r.clock.advance(50);
    assert.equal(statusOf(r, M1), 'connected', `back by itself after hang ${n + 1}`);
    await r.clock.advance(1500);
  }
  assert.equal(r.inst(M1).losses, hangs);
  const data = r.files('data').filter(ofM1);
  assert.deepEqual(data.map((f) => f.name), [file], 'one file all along');
  for (const m of r.sim.meters) for (const l of m.log) assert.equal(refusal(l, HMC8012_POLICY), null, l);
  for (const s of r.sim.supplies) for (const l of s.log) assert.equal(refusal(l, HMC8042_POLICY), null, l);
  await r.end();
});
