// A simulated HMC8012 (firmware 01.207) built from the replies measured on the owner's meters
// (docs/bench/notes-B1a-R0.md §1). Its ADC runs free: `FETC?` repeats the same reading between conversions. Every
// conversion visible to `FETC?` is kept in `convT`/`convText` (the truth a driver test compares with), and every
// line received in `log` (so a test can show that nothing forbidden was sent).

import type { Clock } from '../clock';
import type { SimDevice } from '../transport/sim';

export interface SimMeterOptions {
  serial?: string;
  rate?: string;
  /** The input in volts at a time in ms. Default 0. */
  input?: (t: number) => number;
  /** Time between the readings `FETC?` shows, per rate. Default SLOW 200, MED 100, FAST 97 (the display's pace). */
  periodMs?: { SLOW?: number; MED?: number; FAST?: number };
  /** The first conversion comes this long after the meter is made. Default 0. */
  phaseMs?: number;
}

/** `d.dddE±dd` with `digits` after the point, as the Hameg instruments print numbers. */
export function sci(v: number, digits: number): string {
  const s = v.toExponential(digits);
  const e = s.indexOf('e');
  const exp = s.slice(e + 2);
  return s.slice(0, e) + 'E' + s.charAt(e + 1) + (exp.length < 2 ? '0' + exp : exp);
}

const NO_RANGE = new Set(['CONT', 'DIOD', 'SENS']);
const CONF_NAME: Record<string, string> = { FREQ: 'FREQ:VOLT', SENS: 'TEMP' };

export class SimHmc8012 implements SimDevice {
  emit: ((text: string) => void) | null = null;
  readonly log: string[] = [];
  readonly convT: number[] = [];
  readonly convText: string[] = [];
  readonly errors: string[] = [];
  serial: string;
  func = 'VOLT';
  range = 40;
  auto = false;
  rate = 'SLOW';
  nullOn = false;
  nullValue = 0;
  trig = 'AUTO';
  logging = false;
  fileName = '"/USB_FRONT/B0008.CSV"';
  /** The front panel is locked ("Remote"). */
  remote = false;
  streaming = false;
  input: (t: number) => number;

  private readonly periods: { SLOW: number; MED: number; FAST: number };
  private nextConv: number;
  private cancelStream: (() => void) | null = null;

  constructor(
    private readonly clock: Clock,
    options: SimMeterOptions = {},
  ) {
    this.serial = options.serial ?? '029645241';
    this.rate = options.rate ?? 'SLOW';
    this.input = options.input ?? (() => 0);
    this.periods = { SLOW: 200, MED: 100, FAST: 97, ...options.periodMs };
    this.nextConv = clock.now() + (options.phaseMs ?? 0);
  }

  get periodMs(): number {
    return this.rate === 'SLOW' ? this.periods.SLOW : this.rate === 'MED' ? this.periods.MED : this.periods.FAST;
  }

  /** A change at the front panel. The conversions start again from now. */
  set(change: { func?: string; range?: number; auto?: boolean; rate?: string; nullOn?: boolean; nullValue?: number; trig?: string; logging?: boolean }): void {
    this.advance(this.clock.now());
    Object.assign(this, change);
    this.nextConv = this.clock.now() + this.periodMs;
  }

  /** Off and on again: DC V, auto range on, null off and 0, SLOW, AUTO, local, the error queue empty, no stream. */
  powerCycle(): void {
    this.advance(this.clock.now());
    this.stopStream();
    this.func = 'VOLT';
    this.auto = true;
    this.nullOn = false;
    this.nullValue = 0;
    this.rate = 'SLOW';
    this.trig = 'AUTO';
    this.remote = false;
    this.logging = false;
    this.errors.length = 0;
    this.nextConv = this.clock.now() + this.periodMs;
  }

  /** As a dead tab's `DATA:STREAM 1` leaves it: one endless line, a value and a comma per conversion. */
  startStream(): void {
    if (this.streaming) return;
    this.streaming = true;
    const step = (): void => {
      this.cancelStream = this.clock.timer(this.periodMs, step);
      this.advance(this.clock.now());
      if (this.emit !== null) this.emit(sci(Number(this.latest()), 4) + ',');
    };
    this.cancelStream = this.clock.timer(this.periodMs, step);
  }

  stopStream(): void {
    this.streaming = false;
    if (this.cancelStream !== null) this.cancelStream();
    this.cancelStream = null;
  }

  /** The number of conversions made up to `t` (it makes them). */
  advance(t: number): number {
    const period = this.periodMs;
    const offset = this.nullOn ? this.nullValue : 0;
    let next = this.nextConv;
    while (next <= t) {
      this.convT.push(next);
      this.convText.push(sci(this.input(next) - offset, 8));
      next += period;
    }
    this.nextConv = next;
    return this.convT.length;
  }

  latest(): string {
    const n = this.convText.length;
    return n > 0 ? this.convText[n - 1] : '0.00000000E+00';
  }

  interrupted(): void {
    this.errors.push('-410,"Query INTERRUPTED"');
  }

  command(line: string, t: number): string | null {
    this.log.push(line);
    this.remote = true;
    const out: string[] = [];
    for (const raw of line.split(';')) {
      let p = raw.trim().toUpperCase();
      if (p.startsWith(':')) p = p.slice(1);
      const r = this.one(p, t);
      if (r !== null) out.push(r);
    }
    return out.length > 0 ? out.join(';') : null;
  }

  private fail(entry: string): null {
    this.errors.push(entry);
    return null;
  }

  private one(p: string, t: number): string | null {
    switch (p) {
      case '*IDN?':
        return `HAMEG,HMC8012,${this.serial},01.207`;
      case 'SYST:VERS?':
        return '01.207-02.430-03.730';
      case 'SYST:ERR?':
        return this.errors.length > 0 ? this.errors.shift()! : '0,"No error"';
      case '*OPC?':
        return '1';
      case '*ESR?':
        return this.errors.length > 0 ? '4' : '0';
      case '*STB?':
        return this.errors.length > 0 ? '4' : '0';
      case 'FETC?':
        this.advance(t);
        return this.latest();
      case 'FUNC?':
        return `"${this.func}"`;
      case 'CONF?':
        return NO_RANGE.has(this.func) ? (this.func === 'SENS' ? '"TEMP, PT100, RTD"' : `"${this.func}"`) : `"${CONF_NAME[this.func] ?? this.func},${sci(this.range, 7)}"`;
      case 'ADCR?':
        return this.rate;
      case 'TRIG:MODE?':
        return this.trig;
      case 'CALC:FUNC?':
        return 'NULL';
      case 'CALC:STAT?':
        return '0';
      case 'DATA:LOG:STAT?':
        return this.logging ? '1' : '0';
      case 'DATA:LOG:FNAM?':
        return this.fileName;
      case 'SYST:DATE?':
        return '2026,12,14';
      case 'SYST:TIME?':
        return '19,42,35';
      case 'VOLT:DC:RANG?':
      case 'VOLT:DC:RANG:AUTO?':
      case 'VOLT:DC:NULL?':
      case 'VOLT:DC:NULL:VAL?':
        // A query that is not allowed in the mode gets no reply, only an error.
        if (this.func !== 'VOLT') return this.fail('-510,"Such a query not allowed"');
        if (p === 'VOLT:DC:RANG?') return sci(this.range, 8);
        if (p === 'VOLT:DC:RANG:AUTO?') return this.auto ? '1' : '0';
        if (p === 'VOLT:DC:NULL?') return this.nullOn ? '1' : '0';
        return sci(this.nullValue, 3);
      case 'SYST:LOC':
        this.remote = false;
        return null;
      case 'SYST:REM':
      case 'SYST:RWL':
        return null;
      // What B1 must never send. The simulator does it, so a test that lets one through sees the damage.
      case '*RST':
        this.powerCycle();
        this.remote = true;
        return null;
      case '*CLS':
        this.errors.length = 0;
        return null;
      case 'DATA:STREAM 1':
        this.startStream();
        return null;
      case 'DATA:STREAM 0':
        this.stopStream();
        return null;
      case 'READ?':
        this.advance(t);
        return this.latest();
      default:
        return this.fail('-113,"Undefined header"');
    }
  }
}
