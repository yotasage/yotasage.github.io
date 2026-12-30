// The log tests' rig: a session on a fake clock and a fake OPFS, the simulated instruments behind the E1 drivers
// feeding a log, and readers of what was written. Not a test file itself.

import { gunzipSync } from 'node:zlib';

import { MemDir } from '../../serial/logger/fakefs';
import type { LogFile } from '../../serial/logger/sink';
import { euZone } from '../../serial/logger/testbase';
import type { WaveformDataset } from '../../waveforms/types';
import { FakeClock, settle } from '../clock';
import { Hmc8012, HMC8012_POLICY, type MeterEvent, type MeterReading, type MeterState } from '../drivers/hmc8012';
import { Hmc8042, HMC8042_POLICY, type SupplyEvent, type SupplyReading } from '../drivers/hmc8042';
import { ScpiSession } from '../scpi/session';
import { SimHmc8012 } from '../sim/hmc8012';
import { SimHmc8042 } from '../sim/hmc8042';
import { measuredLatency, SimTransport } from '../transport/sim';
import { EventLog } from './events';
import { logTime, type FixedTime } from './hmcFormat';
import { MeterLog, SupplyLog } from './instrumentLog';
import { BenchStore, type StoredFile } from './store';

// The readers build absolute times with the machine's zone; the runner sets TZ=Europe/Oslo, whose rules euZone has.
export const ZONE = euZone();
export const ENC = new TextEncoder();
export const DEC = new TextDecoder();

/** The text of a ".gz" file as the visitor's own program reads it: every gzip member, one after the other (gzip, 7-Zip
 * and Python do). Not through `gunzipBlob`: a file compressed while it was written has several members, and the
 * browsers' DecompressionStream refuses what follows the first, as Node's does since 26 (Node 22 read them all). */
export async function gunzipText(gz: Blob): Promise<string> {
  return DEC.decode(gunzipSync(new Uint8Array(await gz.arrayBuffer())));
}

export interface Bench {
  clock: FakeClock;
  time: FixedTime;
  root: MemDir;
  store: BenchStore;
  events: EventLog;
  /** Unix ms of a stamp as the files have it. */
  wall(t: number): number;
  text(file: LogFile): string;
  eventsText(): string;
  /** Lets the journal attach files opened one right after the other (it keeps one spare ready). */
  idle(): Promise<void>;
  end(): Promise<void>;
}

/** A session that starts when the PC's clock shows `iso`; `from` gives the root and clock of the session before. */
export async function bench(iso: string, from?: Bench): Promise<Bench> {
  const clock = from?.clock ?? new FakeClock(1_000_000.25);
  const time = from?.time ?? logTime({ stamp: clock.now(), wall: Date.parse(iso) + 0.37 }, ZONE);
  const root = from?.root ?? new MemDir('bench');
  const store = await BenchStore.open(root, { clock, time, lock: false });
  const events = new EventLog(store, { clock, pair: () => ({ stamp: clock.now(), wall: clock.now() + time.offsetMs }) });
  events.start();
  const idle = async (): Promise<void> => {
    for (let i = 0; i < 30; i++) await settle();
  };
  await idle();
  const eventsFile = events.file as LogFile;
  const text = (file: LogFile): string => DEC.decode((root.items.get(store.session) as MemDir).file(store.entry(file).id).bytes());
  return {
    clock, time, root, store, events, text, idle,
    wall: (t) => Math.round(t + time.offsetMs),
    eventsText: () => text(eventsFile),
    end: async () => {
      await clock.advance(5000); // a stopped driver's last timer
      events.stop();
      await store.shutdown();
    },
  };
}

export function hash(n: number): number {
  let z = (n | 0) + 0x9e3779b9;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
  return ((z ^ (z >>> 16)) >>> 0) / 4294967296;
}
/** A different value at every conversion, the same on every engine. */
export const noisy = (t: number): number => -5.77 + 1e-3 * hash(Math.round(t * 16));

export interface MeterRig {
  sim: SimHmc8012;
  link: SimTransport;
  meter: Hmc8012;
  log: MeterLog;
  readings: MeterReading[];
  events: MeterEvent[];
  /** Index in `sim.convT` of the conversion the first reading showed. */
  first: number;
}

/** A simulated HMC8012 behind the E1 driver, feeding a MeterLog. `again`: a new link and driver for the same
 * instrument and log (a reconnect). */
export function meterRig(b: Bench, o: { rate?: string; serial?: string } = {}, again?: MeterRig): MeterRig {
  const sim = again?.sim ?? new SimHmc8012(b.clock, { rate: o.rate, input: noisy, serial: o.serial });
  const link = new SimTransport(b.clock, sim, { latency: measuredLatency, seed: 7, split: 0.03 });
  const session = new ScpiSession(link, { clock: b.clock, policy: HMC8012_POLICY });
  const log = again?.log ?? new MeterLog(b.store, b.events, { model: 'HMC8012', serial: sim.serial, firmware: '01.207' });
  const r: MeterRig = { sim, link, log, readings: again?.readings ?? [], events: again?.events ?? [], first: again?.first ?? -1, meter: null as unknown as Hmc8012 };
  r.meter = new Hmc8012(session, {
    clock: b.clock,
    onReading: (x) => {
      if (r.first < 0) r.first = sim.convT.length - 1;
      r.readings.push(x);
      log.reading(x);
    },
    onEvent: (e) => {
      r.events.push(e);
      log.event(e);
    },
  });
  return r;
}

export function supplyRig(b: Bench) {
  const sim = new SimHmc8042(b.clock);
  const link = new SimTransport(b.clock, sim, { latency: measuredLatency, seed: 3, split: 0.05 });
  const session = new ScpiSession(link, { clock: b.clock, policy: HMC8042_POLICY });
  const log = new SupplyLog(b.store, b.events, { model: 'HMC8042', serial: sim.serial, firmware: '01.303-02.420-03.720' });
  const readings: SupplyReading[] = [];
  const events: SupplyEvent[] = [];
  const supply = new Hmc8042(session, {
    clock: b.clock,
    onReading: (x) => {
      readings.push(x);
      log.reading(x);
    },
    onEvent: (e) => {
      events.push(e);
      log.event(e);
    },
  });
  return { sim, link, supply, log, readings, events };
}

/** Unix ms of every row as the plotter's reader gives them. */
export const dsTimes = (ds: WaveformDataset): number[] => Array.from(ds.x as ArrayLike<number>, (x) => Math.round(((ds.timeOrigin as number) + x) * 1000));
export const dataRows = (text: string): string[] => {
  const lines = text.split('\r\n');
  const at = lines.findIndex((l) => /Timestamp/.test(l));
  return lines.slice(at + 1).filter((l) => l !== '');
};
export const names = (list: StoredFile[]): string[] => list.filter((f) => f.kind === 'data').map((f) => f.name);
export const eventLines = (text: string): string[][] => text.split('\n').filter((l) => l !== '' && l[0] !== '#').map((l) => l.split('\t'));
export const kindsOf = (text: string, source?: string): string[] => eventLines(text).filter((f) => source === undefined || f[1] === source).map((f) => f[2]);

export const STATE: MeterState = {
  func: 'VOLT', conf: 'VOLT,4.0000000E+01', range: 40, autoRange: false, rate: 'SLOW', nullOn: true, nullValue: 3.93e-4, sensor: null, trigMode: 'AUTO',
  logging: false, held: false, errors: [], settingsKey: 'VOLT|40|SLOW', t: 0,
};
export const reading = (t: number, text: string): MeterReading => ({ t, value: Number(text) >= 9.9e37 ? Number.NaN : Number(text), text, kept: 'changed', conv: t });
export const TEXTS = ['-5.77011919E+00', '-5.76960134E+00', '-5.76999999E+00', '-5.77000001E+00', '4.00000000E-06', '-3.06651900E+00', '1.23456789E+01'];
/** A MeterLog fed by hand: rows every `stepMs` from the clock's time on, without moving the clock. */
export function feed(log: MeterLog, from: number, n: number, stepMs: number, out: MeterReading[] = []): MeterReading[] {
  for (let i = 0; i < n; i++) {
    const r = reading(from + i * stepMs, TEXTS[(out.length + i) % TEXTS.length]);
    log.reading(r);
    out.push(r);
  }
  return out;
}
