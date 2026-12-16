import test from 'node:test';
import assert from 'node:assert/strict';

import { FakeClock } from './clock';
import type { MeterReading, MeterState } from './drivers/hmc8012';
import { Hmc8012 } from './drivers/hmc8012';
import { Hmc8042 } from './drivers/hmc8042';
import { connect, identify, parseIdn, policyFor } from './drivers/identify';
import type { Bound } from './links';
import { LinkFeed, LinkRouter } from './links';
import { IDENTIFY_POLICY } from './scpi/policy';
import { ScpiSession } from './scpi/session';
import { SimHmc8012 } from './sim/hmc8012';
import { SimHmc8042 } from './sim/hmc8042';
import type { SimDevice } from './transport/sim';
import { SimTransport } from './transport/sim';

const A = '029645241';
const B = '029970603';

test('*IDN? of both instruments, and of an unknown one', () => {
  assert.deepEqual(parseIdn('HAMEG,HMC8012,029645241,01.207'), {
    kind: 'instrument', idn: 'HAMEG,HMC8012,029645241,01.207', maker: 'HAMEG', model: 'HMC8012', serial: '029645241', firmware: '01.207', driver: 'hmc8012', key: 'HMC8012:029645241',
  });
  const supply = parseIdn('Rohde&Schwarz,HMC8042,029979958,HW42000000,SW01.303');
  assert.equal(supply?.driver, 'hmc8042');
  assert.equal(supply?.serial, '029979958');
  assert.equal(supply?.firmware, '01.303');
  assert.equal(supply?.key, 'HMC8042:029979958');
  const other = parseIdn('Rohde&Schwarz,SMB100A,1406.6000k02/101234,3.20.390.24');
  assert.equal(other?.driver, 'generic');
  assert.equal(other?.model, 'SMB100A');
  assert.equal(policyFor('generic'), IDENTIFY_POLICY);
  for (const junk of ['', 'SLOW', '-1.3530E+00,-1.3531E+00,-1.3530E+00,-1.3531E+00', '0,"No error"', '1,2,3,4', 'a,,c,d']) assert.equal(parseIdn(junk), null, junk);
});

test('connect: drain, *IDN?, the driver by model; only *IDN? is sent', async () => {
  const clock = new FakeClock(100);
  const meter = new SimHmc8012(clock, { serial: B });
  const p = connect(new SimTransport(clock, meter), { clock });
  await clock.advance(1000);
  const { session, identity } = await p;
  assert.ok(identity.kind === 'instrument' && identity.driver === 'hmc8012' && identity.serial === B);
  assert.deepEqual(meter.log, ['*IDN?']);
  // The session now holds the meter's list: FETC? goes, the supply's INST:NSEL does not.
  const q = session.query('FETC?');
  await clock.advance(10);
  await q;
  await assert.rejects(session.write('INST:NSEL 1'), { code: 'refused' });

  const supply = new SimHmc8042(clock);
  const p2 = connect(new SimTransport(clock, supply), { clock });
  await clock.advance(1000);
  const c2 = await p2;
  assert.ok(c2.identity.kind === 'instrument' && c2.identity.driver === 'hmc8042');
  assert.deepEqual(supply.log, ['*IDN?']);
  await assert.rejects(c2.session.query('FETC?'), { code: 'refused' });

  // An instrument with no driver: the generic list, *IDN? and SYST:ERR? only.
  const smb: SimDevice = { emit: null, command: (line) => (line === '*IDN?' ? 'Rohde&Schwarz,SMB100A,1406.6000k02/101234,3.20' : line === 'SYST:ERR?' ? '0,"No error"' : null) };
  const p3 = connect(new SimTransport(clock, smb), { clock });
  await clock.advance(1000);
  const c3 = await p3;
  assert.ok(c3.identity.kind === 'instrument' && c3.identity.driver === 'generic');
  await assert.rejects(c3.session.query('FETC?'), { code: 'refused' });
  await assert.rejects(c3.session.write('*RST'), { code: 'refused' });
  const e = c3.session.readErrors();
  await clock.advance(10);
  assert.deepEqual(await e, []);
});

test('a meter left streaming is recognised from its bytes, and nothing at all is sent to it', async () => {
  for (const rate of ['SLOW', 'MED', 'FAST']) {
    const clock = new FakeClock(0);
    const meter = new SimHmc8012(clock, { rate, input: () => -1.353 });
    meter.startStream();
    const p = connect(new SimTransport(clock, meter), { clock });
    await clock.advance(3000);
    const { identity, session } = await p;
    assert.ok(identity.kind === 'streaming', rate);
    assert.ok(identity.sample.startsWith('-1.3530E+00,'), identity.sample);
    assert.deepEqual(meter.log, [], rate);
    // The session stays on the identify list: nothing can stop the stream from here, and nothing else can go.
    await assert.rejects(session.write('DATA:STREAM 0'), { code: 'refused' });
    await assert.rejects(session.query('FETC?'), { code: 'refused' });
    meter.stopStream();
    await clock.run(session.close());
    assert.equal(clock.live, 0);
  }
});

test('leftover bytes of an earlier session are drained and are no stream; a silent link is "silent"', async () => {
  const clock = new FakeClock(0);
  const meter = new SimHmc8012(clock);
  const link = new SimTransport(clock, meter);
  const session = new ScpiSession(link, { clock, policy: IDENTIFY_POLICY });
  const p = identify(session);
  await clock.advance(10);
  link.emit('-5.7701191');
  await clock.advance(100);
  link.emit('9E+00\n');
  await clock.advance(2000);
  assert.equal((await p).kind, 'instrument');
  assert.deepEqual(meter.log, ['*IDN?']);

  const dead: SimDevice = { emit: null, command: () => null };
  const q = connect(new SimTransport(clock, dead), { clock });
  await clock.advance(5000);
  const c = await q;
  assert.equal(c.identity.kind, 'silent');
  assert.equal(c.session.status, 'notAnswering');

  const odd: SimDevice = { emit: null, command: (line) => (line === '*IDN?' ? 'hello' : '0,"No error"') };
  const r = connect(new SimTransport(clock, odd), { clock });
  await clock.advance(5000);
  assert.deepEqual((await r).identity, { kind: 'unknown', reply: 'hello' });
});

/** Two ports whose callbacks are fixed, as a SerialLink's are; what is plugged into each can change. */
function port(clock: FakeClock) {
  let sim: SimTransport | null = null;
  const feed = new LinkFeed({
    send: (bytes) => (sim !== null ? sim.send(bytes) : Promise.reject(new Error('no device'))),
    close: () => (sim !== null ? sim.close() : Promise.resolve()),
  });
  return {
    feed,
    /** Plugs a device in: the port's bytes now come from it. */
    plug(device: SimDevice): SimTransport {
      const t = new SimTransport(clock, device, { latency: 2 });
      t.attach({ data: feed.chunk, closed: (info) => { if (sim === t && info.lost) feed.lost(info.message); } });
      sim = t;
      return t;
    },
    get sim() {
      return sim;
    },
  };
}

test('two alike meters drop and come back on swapped ports: each stream keeps its own meter, by serial', async () => {
  const clock = new FakeClock(0);
  const meterA = new SimHmc8012(clock, { serial: A, input: () => 1 });
  const meterB = new SimHmc8012(clock, { serial: B, input: () => 2 });
  // What the page keeps per instrument: readings and states by key, whatever link they came over.
  const streams = new Map<string, { readings: MeterReading[]; states: MeterState[]; labels: string[]; drivers: Hmc8012[] }>();
  const unbound: string[] = [];
  const router = new LinkRouter({
    clock,
    onBound: (b: Bound) => {
      let s = streams.get(b.key);
      if (s === undefined) streams.set(b.key, (s = { readings: [], states: [], labels: [], drivers: [] }));
      const stream = s;
      stream.labels.push(b.label);
      const driver = new Hmc8012(b.session, { clock, onReading: (r) => stream.readings.push(r) });
      stream.drivers.push(driver);
      void driver.start().then((state) => stream.states.push(state), () => {});
    },
    onUnbound: (b, info, frozen) => unbound.push(`${b.key} ${b.label} ${info.lost} ${frozen}`),
  });
  const p1 = port(clock);
  const p2 = port(clock);
  const simA1 = p1.plug(meterA);
  const simB1 = p2.plug(meterB);
  void router.adopt(p1.feed.next(), 'COM9');
  void router.adopt(p2.feed.next(), 'COM12');
  await clock.advance(5000);
  const a = streams.get(`HMC8012:${A}`)!;
  const b = streams.get(`HMC8012:${B}`)!;
  assert.deepEqual(a.labels, ['COM9']);
  assert.deepEqual(b.labels, ['COM12']);
  assert.ok(a.readings.length > 15 && a.readings.every((r) => r.value === 1));
  assert.ok(b.readings.length > 15 && b.readings.every((r) => r.value === 2));
  assert.deepEqual(router.keys.sort(), [`HMC8012:${A}`, `HMC8012:${B}`]);

  // Both go away (the hub loses power).
  simA1.drop();
  simB1.drop();
  await clock.advance(1000);
  assert.deepEqual(unbound, [`HMC8012:${A} COM9 true false`, `HMC8012:${B} COM12 true false`]);
  assert.deepEqual(router.keys, []);
  assert.ok(!a.drivers[0].polling && !b.drivers[0].polling);
  const na = a.readings.length;
  const nb = b.readings.length;
  const logA = meterA.log.length;
  const logB = meterB.log.length;

  // They come back the other way round: meter B is on the first port now. Meter B was power-cycled meanwhile.
  meterB.powerCycle();
  p1.plug(meterB);
  p2.plug(meterA);
  // Bytes on the resumed ports before anybody asked: they reach no driver and no stream.
  p1.feed.chunk(Uint8Array.from('9.99999999E+00\n', (c) => c.charCodeAt(0)), clock.now());
  const t1 = p1.feed.next();
  const t2 = p2.feed.next();
  p1.feed.chunk(Uint8Array.from('9.99999999E+00\n', (c) => c.charCodeAt(0)), clock.now());
  await clock.advance(100);
  assert.equal(a.readings.length, na);
  assert.equal(b.readings.length, nb);
  assert.deepEqual(meterA.log.slice(logA), [], 'nothing is sent before the link is adopted');
  const adoptB = router.adopt(t1, 'COM9');
  const adoptA = router.adopt(t2, 'COM12');
  await clock.advance(250);
  assert.deepEqual(meterA.log.slice(logA), [], 'the line is listened to first');
  await clock.advance(51);
  // Until identity is known, *IDN? is the only command on either link.
  assert.deepEqual(meterA.log.slice(logA), ['*IDN?']);
  assert.deepEqual(meterB.log.slice(logB), ['*IDN?']);
  assert.equal(a.readings.length, na);
  assert.equal(b.readings.length, nb);
  await clock.advance(5000);
  assert.equal((await adoptA).kind, 'bound');
  assert.equal((await adoptB).kind, 'bound');
  assert.deepEqual(a.labels, ['COM9', 'COM12'], 'meter A is found on the other port');
  assert.deepEqual(b.labels, ['COM12', 'COM9']);
  assert.ok(a.readings.length > na + 15 && a.readings.every((r) => r.value === 1), 'the stream of A holds only A');
  assert.ok(b.readings.length > nb + 15 && b.readings.every((r) => r.value === 2), 'the stream of B holds only B');
  assert.ok(!a.drivers[0].polling && !b.drivers[0].polling, 'the old drivers were never fed again');
  assert.equal(a.drivers.length, 2);
  // The power-cycled meter came back with other settings: its settingsKey differs, the other one's does not.
  assert.equal(a.states[0].settingsKey, a.states[1].settingsKey);
  assert.equal(b.states[0].autoRange, false);
  assert.equal(b.states[1].autoRange, true);
  meterB.set({ rate: 'MED' });
  const again = b.drivers[1].readState();
  await clock.advance(200);
  assert.notEqual((await again).settingsKey, b.states[0].settingsKey);

  // The same meter on a second link is refused, and its session closed.
  const p3 = port(clock);
  p3.plug(new SimHmc8012(clock, { serial: A }));
  const dup = router.adopt(p3.feed.next(), 'COM20');
  await clock.advance(3000);
  assert.equal((await dup).kind, 'duplicate');
  assert.equal(p3.sim?.open, false);
  for (const s of [a, b]) for (const d of s.drivers) await clock.run(d.stop().catch(() => {}));
  for (const key of router.keys) await clock.run(router.get(key)!.session.close());
  await clock.advance(5000);
  assert.equal(clock.live, 0, 'no timer left');
});

test('a power-cycled meter on the same link: the old driver stops, the new state has another settingsKey', async () => {
  const clock = new FakeClock(0);
  const meter = new SimHmc8012(clock, { serial: A, rate: 'MED' });
  meter.set({ nullOn: true, nullValue: 4.41e-4, range: 40, auto: false });
  const states: MeterState[] = [];
  const router = new LinkRouter({
    clock,
    onBound: (b) => void new Hmc8012(b.session, { clock, onReading: () => {} }).start().then((s) => states.push(s)),
    onUnbound: () => {},
  });
  const p = port(clock);
  const first = p.plug(meter);
  void router.adopt(p.feed.next(), 'COM9');
  await clock.advance(3000);
  first.drop();
  meter.powerCycle();
  await clock.advance(2000);
  const n = meter.log.length;
  p.plug(meter);
  void router.adopt(p.feed.next(), 'COM9');
  await clock.advance(301);
  assert.deepEqual(meter.log.slice(n), ['*IDN?'], 'identity first');
  await clock.advance(3000);
  assert.equal(states.length, 2);
  assert.equal(states[0].settingsKey, 'VOLT|40|MED');
  assert.equal(states[1].settingsKey, 'VOLT|40|SLOW');
  assert.deepEqual([states[0].nullOn, states[0].autoRange, states[1].nullOn, states[1].autoRange], [true, false, false, true]);
  await clock.run(router.get(`HMC8012:${A}`)!.session.close());
});

test('a frozen supply: unbound as frozen after the close timeout, and its transport is never adopted again', async () => {
  const clock = new FakeClock(0);
  const sim = new SimHmc8042(clock);
  const link = new SimTransport(clock, sim);
  const unbound: [string, boolean][] = [];
  let supply: Hmc8042 | null = null;
  const router = new LinkRouter({
    clock,
    closeTimeoutMs: 2000,
    onBound: (b) => {
      supply = new Hmc8042(b.session, { clock, onReading: () => {} });
      void supply.start().catch(() => {});
    },
    onUnbound: (b, _info, frozen) => unbound.push([b.key, frozen]),
  });
  void router.adopt(link, 'COM10');
  await clock.advance(3000);
  assert.ok(supply !== null);
  link.hang();
  await clock.advance(1500);
  assert.deepEqual(unbound, [], 'closed, but the port has not let go yet');
  await clock.advance(2000);
  assert.deepEqual(unbound, [['HMC8042:029979958', true]]);
  await assert.rejects(router.adopt(link, 'COM10'), /frozen/);
  await clock.advance(5000);
  assert.equal(clock.live, 0);
});
