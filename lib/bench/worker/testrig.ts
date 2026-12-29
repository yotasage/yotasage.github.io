// The rig of the worker core's tests: the core driven as the page drives it (commands through the client, the state
// from its messages), on E1's simulated instruments, a fake clock and the serial monitor's fake OPFS.

import assert from 'node:assert/strict';

import { MemDir } from '../../serial/logger/fakefs';
import { FakeClock } from '../clock';
import { dataRows, DEC, eventLines, ZONE } from '../log/testrig';
import type { ActionName } from '../scpi/policy';
import { SimBench, type SimBenchOptions } from '../sim/bench';
import { BenchClient, type WorkerLike } from './client';
import type { Compressor } from './compress';
import { BenchCore } from './core';
import type { DebugEnv } from './debuglog';
import type { FileView, InstrumentView, Snapshot, WorkerMessage } from './protocol';
import type { BenchTools } from './tools';

export const SERIALS: [string, string, string, string] = ['029645241', '029970603', '029979945', '029979958'];
export const M1 = `HMC8012:${SERIALS[0]}`;
export const M2 = `HMC8012:${SERIALS[1]}`;
export const S1 = `HMC8042:${SERIALS[2]}`;
export const S2 = `HMC8042:${SERIALS[3]}`;
/** Every simulated bench of this file: the last test reads all their command logs. */
export const BENCHES: SimBench[] = [];

export interface Rig {
  clock: FakeClock;
  root: MemDir;
  sim: SimBench;
  trial: SimBench | null;
  core: BenchCore;
  client: BenchClient;
  messages: { t: number; m: WorkerMessage }[];
  run<T>(p: Promise<T>): Promise<T>;
  state(): Snapshot;
  inst(key: string): InstrumentView;
  files(kind?: 'data' | 'events'): FileView[];
  text(f: FileView): string;
  events(): string[][];
  end(): Promise<void>;
}

/** X9 (D81): every action the lock knows. The rig's instruments are "test" ports (not simulated, as real ones), so
 * the tests of Set clocks, the files on the meter and Stop the stream run as on a real link once each is allowed;
 * lock.test.ts gives `realAllowed` itself. */
export const ALL_ACTIONS: readonly ActionName[] = ['stream-stop', 'clock-set', 'stick-list', 'stick-read'];

export function makeRig(o: { root?: MemDir; start?: number; sim?: SimBenchOptions; iso?: string; slowMs?: number; realAllowed?: readonly ActionName[]; debug?: DebugEnv; ppm?: number } = {}): Rig {
  const start = o.start ?? 1_000_000.25;
  const clock = new FakeClock(start);
  const root = o.root ?? new MemDir('bench');
  const sim = new SimBench(clock, { serials: SERIALS, simulated: false, ...o.sim });
  sim.supplies[1].setMaster(true);
  BENCHES.push(sim);
  const wall0 = Date.parse(o.iso ?? '2026-12-15T09:30:00.000+01:00') + 0.37;
  const messages: { t: number; m: WorkerMessage }[] = [];
  const r = { clock, root, sim, trial: null, messages } as unknown as Rig;
  const worker: WorkerLike = { postMessage: (c) => core.handle(c), onmessage: null, onerror: null, terminate: () => {} };
  const core = new BenchCore({
    clock,
    post: (m) => {
      messages.push({ t: clock.now(), m });
      worker.onmessage?.({ data: m });
    },
    // `slowMs`: a storage that takes its time, as a real one can
    root: () => new Promise((resolve) => (o.slowMs ? clock.timer(o.slowMs, () => resolve(root)) : resolve(root))),
    held: () => new Promise((resolve) => (o.slowMs ? clock.timer(o.slowMs, () => resolve(new Set<string>())) : resolve(new Set<string>()))),
    // `ppm`: the PC's clock leaves the monotonic one, as it does by about a second a day
    pair: () => ({ stamp: clock.now(), wall: (clock.now() - start) * (1 + (o.ppm ?? 0) / 1e6) + wall0 }),
    zone: ZONE,
    lock: false,
    realAllowed: o.realAllowed ?? ALL_ACTIONS,
    debug: o.debug,
    ports: sim,
    sim: (c) => {
      r.trial = new SimBench(c);
      BENCHES.push(r.trial);
      return r.trial;
    },
  });
  const client = new BenchClient(worker);
  r.core = core;
  r.client = client;
  r.run = (p) => clock.run(p);
  r.state = () => client.view.state as Snapshot;
  r.inst = (key) => {
    const i = r.state().instruments.find((x) => x.key === key);
    if (!i) throw new Error(`no instrument ${key} in the state`);
    return i;
  };
  r.files = (kind) => r.state().files.filter((f) => kind === undefined || f.kind === kind);
  r.text = (f) => DEC.decode((root.items.get(f.session) as MemDir).file(f.id).bytes());
  r.events = () => eventLines(r.text(r.files('events').filter((f) => f.current)[0]));
  r.end = async () => {
    await clock.run(client.shutdown());
    await clock.advance(6000);
    assert.equal(clock.live, 0, 'every timer is cleared after the shutdown');
  };
  return r;
}

export async function connected(o: Parameters<typeof makeRig>[0] = {}): Promise<Rig> {
  const r = makeRig(o);
  await r.run(r.client.start());
  await r.run(r.client.connect());
  await r.clock.advance(1500);
  return r;
}

export const tools = (r: Rig): BenchTools => (r.core as unknown as { tools: BenchTools }).tools;

/** Compresses whatever is due now, then lets a snapshot go out. */
export async function drain(r: Rig, c: Compressor = tools(r).compress): Promise<void> {
  for (let n = -1; n !== c.done.length; ) {
    n = c.done.length;
    c.kick();
    await c.idle();
  }
  await r.clock.advance(100);
}

/** `clock.advance(ms)` while files are compressed in batches as they are written: each second's compressing ends
 * before the next second starts. It is real work the fake clock does not wait for, so in one long advance a slow
 * computer (CI's runners) is still at one batch when the next is due, and the two become one. */
export async function advanceLive(r: Rig, ms: number): Promise<void> {
  const c = tools(r).compress;
  for (let left = ms; left > 0; left -= 1000) {
    await r.clock.advance(Math.min(left, 1000));
    await c.idle();
  }
}

export const kinds = (r: Rig, source: string): string[] => r.events().filter((f) => f[1] === source).map((f) => f[2]);
export const count = (list: string[], what: string): number => list.filter((x) => x === what).length;
export const values = (text: string): string[] => dataRows(text).map((l) => l.split(';')[0]);
