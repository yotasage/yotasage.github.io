// BL523: the scan's own port list (`getPorts()`) is raced against `LIST_TIMEOUT_MS`, as a link's close is (D48). A
// list that never answers holds up no later scan: the scan goes on without that source's ports, the problems say
// so, and the next look asks again.

import test from 'node:test';
import assert from 'node:assert/strict';

import { MemDir } from '../../serial/logger/fakefs';
import { FakeClock } from '../clock';
import { ZONE } from '../log/testrig';
import type { SerialPortLike } from '../../serial/port';
import { SerialPorts, type SerialApi } from '../transport/webserial';
import { BenchClient, type WorkerLike } from './client';
import { BenchCore } from './core';
import type { PortHandle } from './ports';
import type { Snapshot } from './protocol';
import { LIST_LATE, LIST_TIMEOUT_MS } from './scan';
import { M1, M2, makeRig, S1, S2 } from './testrig';

test('BL523: a port list that never answers ends the scan after the limit, says so, and the next scan binds every instrument', async () => {
  const r = makeRig();
  await r.run(r.client.start());
  const list = r.sim.list.bind(r.sim);
  let hung = 0;
  r.sim.list = (): Promise<PortHandle[]> => {
    if (hung > 0) return list();
    hung++;
    return new Promise<PortHandle[]>(() => {});
  };
  const t0 = r.clock.now();
  await r.run(r.client.connect());
  const took = r.clock.now() - t0;
  assert.equal(hung, 1, 'the scan asked the list');
  assert.ok(took >= LIST_TIMEOUT_MS && took < LIST_TIMEOUT_MS + 1000, `the scan ended at the limit (${took} ms)`);
  assert.ok(r.state().problems.some((p) => p.includes(LIST_LATE)), 'the problems say the list did not answer');
  // The next scan (Connect all again) lists, opens and binds as ever.
  await r.run(r.client.connect());
  await r.clock.advance(1500);
  for (const k of [M1, M2, S1, S2]) assert.equal(r.inst(k).status, 'connected', k);
  await r.end();
});

class HungSerial extends EventTarget implements SerialApi {
  calls = 0;
  getPorts(): Promise<SerialPortLike[]> {
    this.calls++;
    return new Promise<SerialPortLike[]>(() => {});
  }
}

test('BL523: a Web Serial whose getPorts() never resolves: the start, every Connect all and the shutdown still finish', async () => {
  const clock = new FakeClock(3_000_000);
  const root = new MemDir('bench');
  const serial = new HungSerial();
  let snap: Snapshot | null = null;
  const worker: WorkerLike = { postMessage: (c) => core.handle(c), onmessage: null, onerror: null, terminate: () => {} };
  const core = new BenchCore({
    clock, post: (m) => worker.onmessage?.({ data: m }), root: async () => root, held: async () => new Set<string>(),
    pair: () => ({ stamp: clock.now(), wall: Date.parse('2026-12-15T09:30:00Z') + clock.now() - 3_000_000 }),
    zone: ZONE, lock: false, ports: new SerialPorts(serial, { clock }), sim: () => { throw new Error('no simulated bench here'); },
  });
  const client = new BenchClient(worker);
  await clock.run(client.start());
  const atStart = serial.calls;
  for (let n = 1; n <= 3; n++) {
    const t0 = clock.now();
    await clock.run(client.connect());
    assert.ok(clock.now() - t0 <= LIST_TIMEOUT_MS + 1000, `Connect all ${n} ended within the limit`);
    assert.ok(serial.calls >= atStart + n, `scan ${n} asked getPorts() again (${serial.calls} calls)`);
  }
  snap = client.view.state;
  assert.ok(snap !== null && snap.problems.some((p) => p.includes(LIST_LATE)), 'the problems say the list did not answer');
  assert.deepEqual(snap.ports, []);
  await clock.run(client.shutdown());
  await clock.advance(6000);
  assert.equal(clock.live, 0, 'no timer is left after the shutdown');
});
