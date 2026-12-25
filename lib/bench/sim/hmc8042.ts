// A simulated HMC8042 (firmware 01.303) built from the replies measured on the owner's supplies
// (docs/bench/notes-B1a-R0.md §2): two channels behind one selection (`INST:NSEL`), arming and the master switch,
// a channel that is off reads 0 V, the readback stays at its old value for a while after the master goes on, an
// unknown query gets no reply and queues an error (and `-410` at the next command). Every line received is in `log`.

import type { Clock } from '../clock';
import type { SimDevice } from '../transport/sim';
import { sci } from './hmc8012';
import { SimRtc, type SimRtcOptions } from './rtc';

export interface SimSupplyChannel {
  setV: number;
  setI: number;
  armed: boolean;
  /** The load across the terminals, ohms. */
  load: number;
  ovp: boolean;
  opp: boolean;
  fuse: boolean;
}

export interface SimSupplyOptions {
  serial?: string;
  /** The readback keeps its old value this long after the master goes on (0.3 to 0.65 s measured). Default 500. */
  staleMs?: number;
  /** M4: its real-time clock. Default: the PC's time. */
  rtc?: SimRtcOptions;
}

const volts = (v: number): string => {
  const q = Math.round(v * 1000) / 1000;
  return sci(q, q >= 10 ? 4 : 3);
};
const amps = (a: number): string => sci(Math.round(a * 10000) / 10000, 4);

export class SimHmc8042 implements SimDevice {
  /** The condition register gives CV (1) or CC (2) on a live output; false: it gives neither, as 029979945 did in R1. */
  reportsMode = true;
  emit: ((text: string) => void) | null = null;
  readonly log: string[] = [];
  readonly errors: string[] = [];
  serial: string;
  selected = 1;
  master = false;
  remote = false;
  /** The owner's 029979958 as found: CH1 armed 6 V / 0.5 A, CH2 off 0.7 V / 0.5 mA, master off. */
  readonly channels: [SimSupplyChannel, SimSupplyChannel] = [
    { setV: 6, setI: 0.5, armed: true, load: 560, ovp: false, opp: false, fuse: false },
    { setV: 0.7, setI: 0.0005, armed: false, load: 1e9, ovp: false, opp: false, fuse: false },
  ];
  /** Answers `MEAS:VOLT? OUT1` and the like (no real supply is known to): for the driver's probe. */
  channelReads = false;
  /** M4: its own log to a stick runs (set by a test; the tool never reads it, D36) and its clock is then not set
   * (`-221`; not measured on the real supply). */
  logging = false;
  /** M4: its clock. */
  readonly rtc: SimRtc;

  private readonly staleMs: number;
  private masterOnAt = -Infinity;
  private unanswered = false;

  constructor(
    private readonly clock: Clock,
    options: SimSupplyOptions = {},
  ) {
    this.serial = options.serial ?? '029979958';
    this.staleMs = options.staleMs ?? 500;
    this.rtc = new SimRtc(clock, options.rtc);
  }

  /** The master key on the front panel. */
  setMaster(on: boolean): void {
    if (on && !this.master) this.masterOnAt = this.clock.now();
    this.master = on;
  }

  /** A protection trips: the channel is disarmed, the master stays. */
  trip(channel: number, what: 'ovp' | 'opp' | 'fuse'): void {
    const c = this.channels[channel - 1];
    c[what] = true;
    c.armed = false;
  }

  /** Off and on again: the master off, local, the error queue empty; the set values stay. */
  powerCycle(): void {
    this.master = false;
    this.remote = false;
    this.selected = 1;
    this.errors.length = 0;
    this.unanswered = false;
  }

  interrupted(): void {
    this.errors.push('-410,"Query INTERRUPTED"');
  }

  command(line: string, t: number): string | null {
    this.log.push(line);
    this.remote = true;
    if (this.unanswered) {
      this.unanswered = false;
      this.errors.push('-410,"Query INTERRUPTED"');
    }
    const out: string[] = [];
    for (const raw of line.split(';')) {
      let p = raw.trim().toUpperCase();
      if (p.startsWith(':')) p = p.slice(1);
      const r = this.one(p, t);
      if (r !== null) out.push(r);
    }
    return out.length > 0 ? out.join(';') : null;
  }

  private live(c: SimSupplyChannel, t: number): boolean {
    return c.armed && this.master && t - this.masterOnAt >= this.staleMs;
  }

  private outV(c: SimSupplyChannel): number {
    return c.setV / c.load <= c.setI ? c.setV : c.setI * c.load;
  }

  private fail(entry: string, query: boolean): null {
    this.errors.push(entry);
    if (query) this.unanswered = true;
    return null;
  }

  private one(p: string, t: number): string | null {
    const c = this.channels[this.selected - 1];
    switch (p) {
      case '*IDN?':
        return `Rohde&Schwarz,HMC8042,${this.serial},HW42000000,SW01.303`;
      case 'SYST:VERS?':
        return '01.303-02.420-03.720';
      case 'SYST:DATE?':
      case 'SYST:TIME?':
        return this.rtc.query(p, t);
      case 'SYST:ERR?':
        return this.errors.length > 0 ? this.errors.shift()! : '0,"No error"';
      case '*OPC?':
        return '1';
      case 'INST:NSEL?':
      case 'INST?':
        return String(this.selected);
      case 'INST:NSEL 1':
        this.selected = 1;
        return null;
      case 'INST:NSEL 2':
        this.selected = 2;
        return null;
      case 'MEAS:VOLT?':
        return volts(this.live(c, t) ? this.outV(c) : 0);
      case 'MEAS:CURR?':
        return amps(this.live(c, t) ? this.outV(c) / c.load : 0);
      case 'MEAS:POW?': {
        const v = this.live(c, t) ? this.outV(c) : 0;
        return sci(Math.round((v * v) / c.load * 100) / 100, 2);
      }
      case 'VOLT?':
        return volts(c.setV);
      case 'CURR?':
        return amps(c.setI);
      case 'APPL?':
        return `${volts(c.setV)}, ${amps(c.setI)}`;
      case 'OUTP?':
      case 'OUTP:CHAN?':
        return c.armed ? '1' : '0';
      case 'OUTP:MAST?':
        return this.master ? '1' : '0';
      case 'STAT:QUES:INST:ISUM1:COND?':
      case 'STAT:QUES:INST:ISUM2:COND?': {
        const ch = this.channels[p.charCodeAt(19) - 49];
        let cond = (ch.opp ? 8 : 0) | (ch.ovp ? 512 : 0) | (ch.fuse ? 1024 : 0);
        if (ch.armed && this.master && this.reportsMode) cond |= ch.setV / ch.load <= ch.setI ? 1 : 2;
        return String(cond);
      }
      case 'VOLT:PROT:TRIP?':
        return c.ovp ? '1' : '0';
      case 'POW:PROT:TRIP?':
        return c.opp ? '1' : '0';
      case 'FUSE:TRIP?':
        return c.fuse ? '1' : '0';
      case 'SYST:LOC':
        this.remote = false;
        return null;
      case 'MEAS:VOLT? OUT1':
      case 'MEAS:VOLT? OUT2': {
        if (!this.channelReads) return this.fail('-224,"Illegal parameter value"', true);
        const ch = this.channels[p.charCodeAt(14) - 49];
        return volts(this.live(ch, t) ? this.outV(ch) : 0);
      }
      // What B1 must never send. The simulator does it, so a test that lets one through sees the damage.
      case '*RST':
        this.channels[0].setV = 0;
        this.channels[1].setV = 0;
        this.master = false;
        return null;
      case 'OUTP ON':
      case 'OUTP 1':
        c.armed = true;
        this.setMaster(true);
        return null;
      case 'OUTP:MAST ON':
      case 'OUTP:MAST 1':
        this.setMaster(true);
        return null;
      default:
        if (p.startsWith('SYST:DATE ') || p.startsWith('SYST:TIME ')) {
          const e = this.rtc.set(p, t, this.logging);
          return e === null ? null : this.fail(e, false);
        }
        return this.fail(p.includes(' ') ? '-224,"Illegal parameter value"' : '-113,"Undefined header"', p.includes('?'));
    }
  }
}
