// A simulated HMC8012 (firmware 01.207) built from the replies measured on the owner's meters
// (docs/bench/notes-B1a-R0.md §1). Its ADC runs free: `FETC?` repeats the same reading between conversions. Every
// conversion is kept in `convT`/`convText` (the truth a driver test compares with), and every line received in
// `log` (so a test can show that nothing forbidden was sent).
//
// As on the real meters (notes-X1.md), `FETC?` does not show a conversion at once at SLOW and MED: the remote value
// follows the display, which takes the latest conversion every 95.24 ms, so a reading is seen 0 to 95 ms after it
// was made and the changes come 2 or 3 display ticks apart at SLOW. At FAST the period given is the display's own.
// HOLD at the panel (`hold`) freezes the display and `FETC?` alike; the conversions go on.
//
// SENSOR (BL566a, hmc8012.md "SENSOR, temperature with a PT100"): `input` is then the temperature in °C, shown in
// steps of 0.1 °C in the unit set (`UNIT:TEMP`), as float32 as the meter prints it, less the SENSOR null. PT type
// and 2W/4W as set (`pt`, `wires`) against the sensor on the inputs (`sensorPt`, `sensorWires`): a sensor of
// another type, or 4W on a 2-wire sensor, is SENSOR?: `FETC?` answers 0 °C in the unit and the statistics count
// (`CALC:AVER:COUN?`, one more per valid conversion) stops. A compound header without a leading colon is taken
// relative to the branch of the header before it (`TRIG:MODE?;UNIT:TEMP?` asks `TRIG:UNIT:TEMP?`: `-113`).

import type { Clock } from '../clock';
import type { SimDevice } from '../transport/sim';
import { SimMeterFiles, type SimFilesOptions, type SimFileSpec } from './files';
import { SimRtc, type SimRtcOptions } from './rtc';

export interface SimMeterOptions {
  serial?: string;
  rate?: string;
  /** The input in volts at a time in ms. Default 0. */
  input?: (t: number) => number;
  /** Time between the readings `FETC?` shows, per rate. Default SLOW 200, MED 100, FAST 97 (the display's pace). */
  periodMs?: { SLOW?: number; MED?: number; FAST?: number };
  /** The first conversion comes this long after the meter is made. Default 0. */
  phaseMs?: number;
  /** At SLOW and MED, `FETC?` shows the latest conversion as of the display's last tick, one every this many ms.
   * Default `SIM_DISPLAY_MS` (95.24, measured); 0 shows every conversion at once. */
  displayMs?: number;
  /** Each display tick comes up to this many ms early or late (the same for a tick every time it is asked). Default 0. */
  displayJitterMs?: number;
  /** The first display tick comes this long after the meter is made. Default 37. */
  displayPhaseMs?: number;
  /** After the meter's own logging starts or stops, it answers nothing for this long (the real meters missed a
   * `FETC?` then, R1). Default 0. */
  logBusyMs?: number;
  /** M4: its real-time clock (`SYST:DATE?`, `SYST:TIME?` and the lines that set them). Default: the PC's time. */
  rtc?: SimRtcOptions;
  /** M5: the files on its stick and in its internal memory (sim/files.ts), and how fast it sends them. */
  files?: SimFileSpec[];
  fileTiming?: SimFilesOptions;
}

/** What `set` takes: a change at the front panel. */
export interface SimMeterChange {
  func?: string; range?: number; auto?: boolean; rate?: string; nullOn?: boolean; nullValue?: number; trig?: string; logging?: boolean; hold?: boolean;
  /** SENSOR: PT type and connection set, the unit, its null (in the unit), and the sensor on the inputs. */
  pt?: string; wires?: 2 | 4; unit?: 'C' | 'F' | 'K'; tempNullOn?: boolean; tempNullValue?: number; sensorPt?: string; sensorWires?: 2 | 4;
}

const PT_TYPES = new Set(['PT100', 'PT500', 'PT1000']);

/** The display's tick on the owner's meters: change times of `FETC?` fit a lattice of 95.19–95.28 ms (notes-X1.md). */
export const SIM_DISPLAY_MS = 95.24;

/** `d.dddE±dd` with `digits` after the point, as the Hameg instruments print numbers. */
export function sci(v: number, digits: number): string {
  const s = v.toExponential(digits);
  const e = s.indexOf('e');
  const exp = s.slice(e + 2);
  return s.slice(0, e) + 'E' + s.charAt(e + 1) + (exp.length < 2 ? '0' + exp : exp);
}

const NO_RANGE = new Set(['CONT', 'DIOD', 'SENS']);

/** A number in [0, 1) for each integer, the same on every engine. */
function unit(n: number): number {
  let z = (n | 0) + 0x7f4a7c15;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
  return ((z ^ (z >>> 16)) >>> 0) / 4294967296;
}
const CONF_NAME: Record<string, string> = { FREQ: 'FREQ:VOLT', SENS: 'TEMP' };

/** A temperature in °C in a unit, in the meter's 0.1 °C steps. */
function inUnit(c: number, unit: string): number {
  const r = Math.round(c * 10) / 10;
  return unit === 'F' ? r * 1.8 + 32 : unit === 'K' ? r + 273.15 : r;
}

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
  /** HOLD pressed at the panel: the display and `FETC?` keep the reading on show. */
  hold = false;
  /** SENSOR (BL566a): the set-up, the null, the sensor on the inputs, and the statistics count. */
  pt = 'PT100';
  wires: 2 | 4 = 2;
  unit: 'C' | 'F' | 'K' = 'C';
  tempNullOn = false;
  tempNullValue = 0;
  sensorPt = 'PT100';
  sensorWires: 2 | 4 = 2;
  statCount = 0;
  fileName = '"/USB_FRONT/B0008.CSV"';
  /** The front panel is locked ("Remote"). */
  remote = false;
  streaming = false;
  input: (t: number) => number;
  /** M4: its clock. */
  readonly rtc: SimRtc;
  /** M4: a hook for a test: refuse `SYST:DATE`/`SYST:TIME` while its own log runs (`-221`). Whether the real meter
   * does is not measured; the tool never sends them then (D58, D75). Default true. */
  refuseClockWhileLogging = true;
  /** M5: its stick and internal memory. */
  readonly files: SimMeterFiles;

  private readonly periods: { SLOW: number; MED: number; FAST: number };
  private readonly displayMs: number;
  private readonly jitterMs: number;
  private readonly displayAt: number;
  private readonly logBusyMs: number;
  private nextConv: number;
  private cancelStream: (() => void) | null = null;
  private heldText = '';
  private busyUntil = -Infinity;

  constructor(
    private readonly clock: Clock,
    options: SimMeterOptions = {},
  ) {
    this.serial = options.serial ?? '029645241';
    this.rate = options.rate ?? 'SLOW';
    this.input = options.input ?? (() => 0);
    this.periods = { SLOW: 200, MED: 100, FAST: 97, ...options.periodMs };
    this.nextConv = clock.now() + (options.phaseMs ?? 0);
    this.displayMs = options.displayMs ?? SIM_DISPLAY_MS;
    this.jitterMs = options.displayJitterMs ?? 0;
    this.displayAt = clock.now() + (options.displayPhaseMs ?? 37);
    this.logBusyMs = options.logBusyMs ?? 0;
    this.rtc = new SimRtc(clock, options.rtc);
    this.files = new SimMeterFiles(clock, this, options.files, options.fileTiming);
  }

  get periodMs(): number {
    return this.rate === 'SLOW' ? this.periods.SLOW : this.rate === 'MED' ? this.periods.MED : this.periods.FAST;
  }

  /** A change at the front panel. A change of the measurement starts the conversions again from now; the meter's own
   * logging and HOLD do not. */
  set(change: SimMeterChange): void {
    const now = this.clock.now();
    this.advance(now);
    // A SENSOR setting clears the statistics (hmc8012.md); so does a new function.
    if (change.func !== undefined || change.pt !== undefined || change.wires !== undefined || change.unit !== undefined) this.statCount = 0;
    if (change.hold === true && !this.hold) this.heldText = this.shown(now);
    if (change.logging !== undefined && change.logging !== this.logging && this.logBusyMs > 0) this.busyUntil = now + this.logBusyMs;
    Object.assign(this, change);
    for (const key of Object.keys(change)) {
      if (key !== 'logging' && key !== 'hold') {
        this.nextConv = now + this.periodMs;
        break;
      }
    }
  }

  /** What `FETC?` answers at `t`: the latest conversion as of the display's last tick (at once at FAST or with no
   * display), or the held reading. */
  shown(t: number): string {
    this.advance(t);
    if (this.hold) return this.heldText;
    const n = this.convT.length;
    if (n === 0) return '0.00000000E+00';
    const D = this.displayMs;
    if (D <= 0 || this.rate === 'FAST') return this.latest();
    // The last tick at or before t (a tick moved by its jitter stays between its neighbours: jitter < D / 2).
    let j = Math.floor((t - this.displayAt) / D) + 1;
    while (this.tick(j) > t) j--;
    const tick = this.tick(j);
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.convT[mid] <= tick) lo = mid + 1;
      else hi = mid;
    }
    // Before its first tick the display shows the first conversion (the meter was on before the simulation began).
    return this.convText[lo === 0 ? 0 : lo - 1];
  }

  private tick(j: number): number {
    const J = this.jitterMs;
    return this.displayAt + j * this.displayMs + (J > 0 ? J * (2 * unit(j) - 1) : 0);
  }

  /** Off and on again: DC V, auto range on, null off and 0, SLOW, AUTO, local, the error queue empty, no stream. */
  powerCycle(): void {
    this.advance(this.clock.now());
    this.stopStream();
    this.files.powerCycle();
    this.func = 'VOLT';
    this.auto = true;
    this.nullOn = false;
    this.nullValue = 0;
    this.rate = 'SLOW';
    this.trig = 'AUTO';
    this.remote = false;
    this.logging = false;
    this.hold = false;
    this.statCount = 0;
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

  /** SENSOR? on the screen: the PT type or the connection set does not fit the sensor. */
  get sensorBad(): boolean {
    return this.func === 'SENS' && (this.pt !== this.sensorPt || this.wires > this.sensorWires);
  }

  /** The number of conversions made up to `t` (it makes them). */
  advance(t: number): number {
    const period = this.periodMs;
    const sens = this.func === 'SENS';
    const bad = this.sensorBad;
    const offset = sens ? (this.tempNullOn ? this.tempNullValue : 0) : this.nullOn ? this.nullValue : 0;
    let next = this.nextConv;
    while (next <= t) {
      this.convT.push(next);
      if (!sens) this.convText.push(sci(this.input(next) - offset, 8));
      else this.convText.push(sci(Math.fround(bad ? inUnit(0, this.unit) : inUnit(this.input(next), this.unit) - offset), 8));
      // The statistics count stops with no valid reading, under HOLD and without the meter's own trigger (2026-12-18).
      if (!bad && !this.hold && this.trig === 'AUTO') this.statCount++;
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
    if (this.files.busy) this.files.interrupt();
    if (t < this.busyUntil) {
      // Busy with its own log: the query is lost, and the next one finds it interrupted.
      if (this.errors[this.errors.length - 1] !== '-410,"Query INTERRUPTED"') this.errors.push('-410,"Query INTERRUPTED"');
      return null;
    }
    this.remote = true;
    const out: string[] = [];
    // SCPI's compound rule: a header without a leading colon is relative to the previous header's branch.
    let branch = '';
    for (const raw of line.split(';')) {
      let p = raw.trim().toUpperCase();
      if (p.startsWith(':')) p = p.slice(1);
      else if (!p.startsWith('*')) p = branch + p;
      if (!p.startsWith('*')) {
        const sp = p.indexOf(' ');
        const head = sp < 0 ? p : p.slice(0, sp);
        branch = head.slice(0, head.lastIndexOf(':') + 1);
      }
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
        return this.shown(t);
      case 'FUNC?':
        return `"${this.func}"`;
      case 'CONF?':
        return NO_RANGE.has(this.func) ? (this.func === 'SENS' ? `"TEMP, ${this.pt}, ${this.wires === 4 ? 'FRTD' : 'RTD'}"` : `"${this.func}"`) : `"${CONF_NAME[this.func] ?? this.func},${sci(this.range, 7)}"`;
      // SENSOR (BL566a). Whether these answer on another function is not measured: here they do.
      case 'UNIT:TEMP?':
        return this.unit;
      case 'UNIT:TEMP C':
      case 'UNIT:TEMP F':
      case 'UNIT:TEMP K':
        this.set({ unit: p.charAt(10) as 'C' | 'F' | 'K' });
        return null;
      case 'TEMP:TRAN:TYPE?':
        return this.wires === 4 ? 'FRTD' : 'RTD';
      case 'TEMP:TRAN:TYPE RTD':
      case 'TEMP:TRAN:TYPE FRTD':
        this.set({ wires: p.endsWith('FRTD') ? 4 : 2 });
        return null;
      case 'TEMP:TRAN:RTD:TYPE?':
      case 'TEMP:TRAN:FRTD:TYPE?':
        return this.pt;
      case 'TEMP:NULL?':
        return this.tempNullOn ? '1' : '0';
      case 'TEMP:NULL:VAL?':
        return sci(this.tempNullValue, 1);
      case 'CALC:AVER:COUN?':
        this.advance(t);
        return String(this.statCount);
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
      case 'SYST:TIME?':
        return this.rtc.query(p, t);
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
      case 'DATA:STREAM 0': {
        // As measured (hmc8012.md "Streaming"): one more byte follows the stop.
        const was = this.streaming;
        this.stopStream();
        const emit = this.emit;
        if (was && emit !== null) this.clock.timer(3, () => emit('0'));
        return null;
      }
      case 'READ?':
        return this.shown(t);
      default: {
        if (p.startsWith('DATA:')) {
          const r = this.files.command(p);
          if (r !== undefined) return r;
        }
        if (p.startsWith('UNIT:TEMP ')) return this.fail('-101,"Invalid character"');
        const pt = /^TEMP:TRAN:F?RTD:TYPE (\S+)$/.exec(p);
        if (pt !== null) {
          if (!PT_TYPES.has(pt[1])) return this.fail('-101,"Invalid character"');
          this.set({ pt: pt[1] });
          return null;
        }
        if (p.startsWith('SYST:DATE ') || p.startsWith('SYST:TIME ')) {
          const e = this.rtc.set(p, t, this.logging && this.refuseClockWhileLogging);
          return e === null ? null : this.fail(e);
        }
        return this.fail('-113,"Undefined header"');
      }
    }
  }
}

/** BL566a: a meter on SENSOR for the checks of BL566b (`SimBench`'s `sensor`, the page's simulated bench): `F`, a
 * 2-wire PT100 read in °F near 22.8 °C; `invalid`, 4W set on that 2-wire sensor, so the meter shows SENSOR?. */
export function simSensor(m: SimHmc8012, kind: 'F' | 'invalid'): void {
  m.input = (t) => 22.8 + 0.3 * Math.sin(t / 60_000);
  m.set(kind === 'F' ? { func: 'SENS', unit: 'F', wires: 2 } : { func: 'SENS', unit: 'C', wires: 4 });
}
