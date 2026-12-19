// A simulated bench: two HMC8012 and two HMC8042 behind ports the bench core opens as it opens Web Serial ports
// ("Try with simulated instruments", and the unit tests' and later the browser harness's instruments). On the
// computer's clock it runs in real time; on a fake clock a test moves it. The serial numbers start with SIM, so
// the file names (`HMC8012_SIM0001_1.CSV`), the headers and the events file all say what the readings are.

import type { Clock } from '../clock';
import type { SimDevice } from '../transport/sim';
import { measuredLatency, SimTransport } from '../transport/sim';
import type { Transport } from '../transport/transport';
import type { PortHandle, PortSource } from '../worker/ports';
import { SIM_FILES, type SimFilesOptions, type SimFileSpec } from './files';
import { SimHmc8012, simSensor } from './hmc8012';
import { SimHmc8042 } from './hmc8042';
import type { SimZone } from './rtc';

export class SimPort implements PortHandle {
  /** X9: the USB id of the instrument it emulates (the HMC8012's `0aad:00ff`, the HMC8042's `0aad:0135`), as a real
   * port of it says; a test that swaps the devices moves it with them. */
  get usb(): string {
    return this.device instanceof SimHmc8012 ? '0aad:00ff' : this.device instanceof SimHmc8042 ? '0aad:0135' : '';
  }
  frozen = false;
  private there = true;
  /** It was away since its last open: a transport that never closed (a hung one) went with the device. */
  private away = false;
  /** Times it was opened. */
  opens = 0;
  /** C6: times its permission was forgotten (`forget()`); a forgotten port is no longer listed. */
  forgets = 0;
  /** C6: a simulated port's instrument is known without opening it (a hidden one is never started); a "test" port
   * (`simulated: false`, as a real one) is known only by its `*IDN?`. */
  get known(): string | undefined {
    if (!this.simulated) return undefined;
    const d = this.device;
    return d instanceof SimHmc8012 ? `HMC8012:${d.serial}` : d instanceof SimHmc8042 ? `HMC8042:${d.serial}` : undefined;
  }
  /** Plugged in. */
  get present(): boolean {
    return this.there;
  }
  set present(on: boolean) {
    if (!on) this.away = true;
    this.there = on;
  }
  get left(): boolean {
    return !this.there;
  }
  /** The transport of its present (or last) life. */
  transport: SimTransport | null = null;

  constructor(
    private readonly clock: Clock,
    readonly id: string,
    readonly label: string,
    /** The instrument on it; a test swaps two ports' devices to move the cables. */
    public device: SimDevice,
    readonly simulated: boolean,
    private readonly seed: number,
  ) {}

  open(): Promise<Transport> {
    if (!this.present) return Promise.reject(new Error('The port is gone.'));
    if (this.frozen) return Promise.reject(new Error('The port is frozen.'));
    if (this.transport !== null && this.transport.open && !this.away) return Promise.reject(new Error('The port is already open.'));
    this.away = false;
    this.opens++;
    this.transport = new SimTransport(this.clock, this.device, { latency: measuredLatency, seed: this.seed + this.opens, split: 0.03 });
    return Promise.resolve(this.transport);
  }

  /** C6: as Web Serial's `forget()`: the port is gone from the list (until a test puts it back). */
  forget(): Promise<boolean> {
    this.forgets++;
    this.present = false;
    return Promise.resolve(true);
  }
}

export interface SimBenchOptions {
  /** Serial numbers of meter 1, meter 2, supply 1, supply 2. Default `SIM0001` to `SIM0004`. */
  serials?: [string, string, string, string];
  /** Whether its ports say they are simulated (the page's label). Default true. */
  simulated?: boolean;
  /** ADC rate of the two meters. Default SLOW. */
  rate?: string;
  /** Time between the meters' readings per rate, as `SimHmc8012` takes it. */
  periodMs?: { SLOW?: number; MED?: number; FAST?: number };
  /** K3: the second meter streams from the start, as a dead tab's `DATA:STREAM 1` leaves it (the browser check of
   * "Stop the stream"). Default false. */
  streaming?: boolean;
  /** M6a: the second meter's own log runs from the start, as when the owner starts it at the meter (the browser
   * check of "Set clocks from this computer" refusing it). Default false. */
  ownLog?: boolean;
  /** BL566a: both meters on SENSOR from the start, the first in °F, the second in 4W on a 2-wire PT100 (SENSOR?), for
   * the browser checks of BL566b. Default false. */
  sensor?: boolean;
  /** M4: the PC's Unix ms at a stamp (default the stamp itself, as on the computer's clock) and the instruments'
   * zone (default the machine's). */
  wall?: (t: number) => number;
  zone?: SimZone;
  /** M4: each instrument's clock: offset from the PC in ms and drift in ppm, meter 1, meter 2, supply 1, supply 2.
   * Default `SIM_CLOCKS`. */
  clocks?: [SimClock, SimClock, SimClock, SimClock];
  /** M5: the files on each meter (default `SIM_FILES`) and how fast they come. */
  files?: [SimFileSpec[], SimFileSpec[]];
  fileTiming?: SimFilesOptions;
}

export interface SimClock {
  offsetMs: number;
  ppm: number;
}

/** The owner's four clocks as measured on 2026-12-14 20:00 (lab-setup.md "Clocks"): offsets and drift rates. */
export const SIM_CLOCKS: [SimClock, SimClock, SimClock, SimClock] = [
  { offsetMs: 15_716, ppm: 76 }, { offsetMs: -6_116, ppm: -25 }, { offsetMs: -7_642, ppm: -33 }, { offsetMs: -8_995, ppm: -14 },
];

function hash(n: number): number {
  let z = (n | 0) + 0x9e3779b9;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
  return ((z ^ (z >>> 16)) >>> 0) / 4294967296;
}

/** A 16-step staircase, 2 s a step, with 20 µV of noise: what a DAC under test gives. */
function staircase(sign: number): (t: number) => number {
  return (t) => sign * (-2.4 + 0.32 * (Math.floor(t / 2000) & 15)) + 2e-5 * (hash(Math.round(t)) - 0.5);
}

export class SimBench implements PortSource {
  readonly meters: [SimHmc8012, SimHmc8012];
  readonly supplies: [SimHmc8042, SimHmc8042];
  readonly ports: SimPort[];
  private readonly watchers: (() => void)[] = [];

  constructor(clock: Clock, options: SimBenchOptions = {}) {
    const s = options.serials ?? ['SIM0001', 'SIM0002', 'SIM0003', 'SIM0004'];
    const sim = options.simulated ?? true;
    const rate = options.rate ?? 'SLOW';
    const c = options.clocks ?? SIM_CLOCKS;
    const f = options.files ?? SIM_FILES;
    const rtc = (k: number) => ({ wall: options.wall, zone: options.zone, offsetMs: c[k].offsetMs, ppm: c[k].ppm });
    this.meters = [
      new SimHmc8012(clock, { serial: s[0], rate, input: staircase(1), periodMs: options.periodMs, rtc: rtc(0), files: f[0], fileTiming: options.fileTiming }),
      new SimHmc8012(clock, { serial: s[1], rate, input: staircase(-1), phaseMs: 63, periodMs: options.periodMs, rtc: rtc(1), files: f[1], fileTiming: options.fileTiming }),
    ];
    this.supplies = [new SimHmc8042(clock, { serial: s[2], rtc: rtc(2) }), new SimHmc8042(clock, { serial: s[3], rtc: rtc(3) })];
    // The first supply feeds something; the second is as the owner leaves his: CH1 armed, master off.
    this.supplies[0].setMaster(true);
    if (options.streaming === true) this.meters[1].startStream();
    if (options.ownLog === true) this.meters[1].logging = true;
    if (options.sensor === true) {
      simSensor(this.meters[0], 'F');
      simSensor(this.meters[1], 'invalid');
    }
    const word = sim ? 'simulated' : 'test';
    this.ports = [
      new SimPort(clock, 'sim1', `${word} HMC8012 (1)`, this.meters[0], sim, 11),
      new SimPort(clock, 'sim2', `${word} HMC8012 (2)`, this.meters[1], sim, 23),
      new SimPort(clock, 'sim3', `${word} HMC8042 (1)`, this.supplies[0], sim, 37),
      new SimPort(clock, 'sim4', `${word} HMC8042 (2)`, this.supplies[1], sim, 41),
    ];
  }

  list(): Promise<PortHandle[]> {
    return Promise.resolve(this.ports.filter((p) => p.present));
  }

  watch(fn: () => void): () => void {
    this.watchers.push(fn);
    return () => {
      const i = this.watchers.indexOf(fn);
      if (i >= 0) this.watchers.splice(i, 1);
    };
  }

  /** A port came or went (after changing `present` or swapping devices). */
  changed(): void {
    for (const fn of this.watchers.slice()) fn();
  }

  /** Every command line any of the four received. */
  commands(): string[] {
    return [...this.meters[0].log, ...this.meters[1].log, ...this.supplies[0].log, ...this.supplies[1].log];
  }

  dispose(): void {
    for (const m of this.meters) m.stopStream();
    for (const p of this.ports) p.transport?.drop('The simulated bench was removed.');
    this.watchers.length = 0;
  }
}

export function simBench(clock: Clock, options?: SimBenchOptions): SimBench {
  return new SimBench(clock, options);
}
