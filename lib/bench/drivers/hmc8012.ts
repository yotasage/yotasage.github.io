// HMC8012 multimeter, read only (B1). Reads the state on connect, then polls `FETC?` several times per ADC period
// and keeps one reading per conversion (plan D34 as amended by review 2): a reading whose value changed is a new
// conversion, stamped when its reply arrived; a value that did not change is kept once per ADC period T, stamped
// at the tick it belongs to. The tick is locked to the change times: every change bounds a conversion between the
// previous poll's send and this reply's arrival, the bounds are carried forward by T per conversion and narrowed
// by each change, and a held value counts once a poll was sent after the latest moment its conversion can have
// come. Nothing is counted by 1.5 T: a flat input gives one row per T.

import type { Clock } from '../clock';
import type { Policy } from '../scpi/policy';
import type { ReplySink, ScpiError, ScpiSession } from '../scpi/session';

export const HMC8012_POLICY: Policy = {
  allow: new Set([
    '*IDN?', 'SYST:ERR?', 'SYST:VERS?', '*OPC?', 'SYST:LOC',
    'FETC?', 'CONF?', 'FUNC?', 'ADCR?', 'TRIG:MODE?',
    'VOLT:DC:RANG?', 'VOLT:DC:RANG:AUTO?', 'VOLT:DC:NULL?', 'VOLT:DC:NULL:VAL?',
    'CALC:FUNC?', 'CALC:STAT?', 'DATA:LOG:STAT?', 'DATA:LOG:FNAM?', 'SYST:DATE?', 'SYST:TIME?',
  ]),
  // Never MEAS (reconfigures the meter), READ (hangs in some modes), DATA, HCOP or LOG.
  console: new Set([
    '*IDN?', 'SYST:ERR?', 'SYST:VERS?', '*OPC?', '*ESR?', '*STB?', 'FETC?', 'CONF?', 'FUNC?', 'ADCR?', 'TRIG:MODE?',
    'VOLT:DC:RANG?', 'VOLT:DC:RANG:AUTO?', 'VOLT:DC:NULL?', 'VOLT:DC:NULL:VAL?', 'CALC:FUNC?', 'CALC:STAT?', 'SYST:DATE?', 'SYST:TIME?',
  ]),
};

export type AdcRate = 'SLOW' | 'MED' | 'FAST';

export interface MeterState {
  /** `VOLT`, `VOLT:AC`, `CURR`, `RES`, `CONT`, `SENS`, … (`FUNC?` without quotes). */
  func: string;
  /** `CONF?` without quotes: `VOLT,4.0000000E+01`. */
  conf: string;
  /** In the function's unit; `null` where the function has none. */
  range: number | null;
  /** Known for DC V only (`null` otherwise: the other functions' queries are not measured). */
  autoRange: boolean | null;
  rate: string;
  nullOn: boolean | null;
  nullValue: number | null;
  trigMode: string;
  /** The meter writes a log of its own. */
  logging: boolean | null;
  /** What was in the error queue when the state was read. */
  errors: string[];
  /** Changes when function, range or rate changes: a new log file starts (D40). */
  settingsKey: string;
  /** When the state was read, ms. */
  t: number;
}

export interface MeterReading {
  /** `changed`: when the reply that showed this reading arrived, ms. `timeout`: the expected time of its
   * conversion on the same scale (the tick locked to the change times), never later than the reply that showed it
   * was due and never earlier than the reading before. */
  t: number;
  /** `NaN` for over range and for a reply that is no number. */
  value: number;
  /** The reply as sent. */
  text: string;
  /** `changed`: the value differs from the one before. `timeout`: the same value, counted as a conversion of its
   * own because a period went by. */
  kept: 'changed' | 'timeout';
  /** The estimated time of the conversion, ms (the middle of its bounds). */
  conv: number;
}

export type MeterEvent =
  | { kind: 'state'; t: number; state: MeterState; previous: MeterState | null; changed: string[] }
  /** Readings stop (`open`) or go on again. Reasons: `panel` (the front-panel button), `fault`, `stop`. */
  | { kind: 'gap'; t: number; open: boolean; reason: string }
  | { kind: 'errors'; t: number; errors: string[] }
  /** A command failed. `fatal`: polling stopped; the owner reconnects. */
  | { kind: 'fault'; t: number; code: string; message: string; fatal: boolean };

export interface MeterOptions {
  clock: Clock;
  onReading(reading: MeterReading): void;
  onEvent?(event: MeterEvent): void;
  /** Polls per second; clamped to 4 to 10 times the ADC rate within 20 to 50. Default: 8 times the ADC rate. */
  pollHz?: number;
  /** The state is read again this often while polling. Default 10 000; 0 for never. */
  refreshMs?: number;
  /** Per command. Default 300. */
  timeoutMs?: number;
}

/** The time between new readings as `FETC?` shows them: 200 ms at SLOW, 100 ms at MED, and about 97 ms at FAST,
 * where the remote value follows the display (10.2 to 10.5 changes a second measured), not the 200/s ADC. At FAST
 * the driver learns the period from the change times, within 10 % of this. */
export function adcPeriodMs(rate: string): number {
  return rate === 'SLOW' ? 200 : rate === 'MED' ? 100 : 97;
}

export function meterPollHz(rate: string, wanted?: number): number {
  const adc = 1000 / adcPeriodMs(rate);
  const lo = Math.max(20, 4 * adc);
  const hi = Math.min(50, 10 * adc);
  const hz = wanted !== undefined && wanted > 0 ? wanted : 8 * adc;
  return hz < lo ? lo : hz > hi ? hi : hz;
}

const unquote = (s: string): string => (s.length >= 2 && s.charCodeAt(0) === 34 && s.charCodeAt(s.length - 1) === 34 ? s.slice(1, -1) : s);
const NO_ERROR = /^[+-]?0+\s*,/;
/** Clock mismatch allowed per period when bounds are carried forward. */
const WIDEN = 2e-4;
/** Share of the slack (a period less the width of the bounds) a poll must be past the bounds before a held value
 * counts: guards against a conversion that comes a little late. Being late with a held reading loses nothing. */
const MARGIN = 0.25;
const MAX_CATCH_UP = 64;
const FAULT_LIMIT = 3;

export class Hmc8012 {
  state: MeterState | null = null;
  readonly stats = { polls: 0, kept: 0, changed: 0, timeouts: 0, relocks: 0, faults: 0, periodMs: 0, pollHz: 0 };

  private readonly clock: Clock;
  private readonly options: MeterOptions;
  private readonly timeoutMs: number;
  private wantedHz: number | undefined;
  private running = false;
  private paused = false;
  private cancelTimer: (() => void) | null = null;
  private pollMs = 25;
  private nextDue = 0;
  private refreshDue = Infinity;
  private refreshing = false;
  private faults = 0;
  // The tracker
  private lastText: string | null = null;
  private lo = 0;
  private hi = 0;
  private period = 200;
  private nominal = 200;
  private prevSent = 0;
  private delay = 0;
  private sinceChange = 0;
  private keptT = -Infinity;
  private range: number | null = null;

  constructor(
    private readonly session: ScpiSession,
    options: MeterOptions,
  ) {
    this.options = options;
    this.clock = options.clock;
    this.timeoutMs = options.timeoutMs ?? 300;
    this.wantedHz = options.pollHz;
  }

  get polling(): boolean {
    return this.running;
  }

  /** Sets the poll rate (`undefined`: back to the default for the ADC rate). Takes effect at the next poll. */
  setPollHz(hz: number | undefined): void {
    this.wantedHz = hz;
    if (this.state !== null) this.applyRate(this.state.rate);
  }

  /** Empties the error queue, then reads the state: exactly the queries of notes-B1a-R0.md §1. Changes nothing. */
  async readState(): Promise<MeterState> {
    const s = this.session;
    const o = { timeoutMs: this.timeoutMs };
    const errors = await s.readErrors(o);
    const func = unquote(await s.query('FUNC?', o));
    const conf = unquote(await s.query('CONF?', o));
    const rate = await s.query('ADCR?', o);
    const trigMode = await s.query('TRIG:MODE?', o);
    let range = confRange(conf);
    let autoRange: boolean | null = null;
    let nullOn: boolean | null = null;
    let nullValue: number | null = null;
    if (func === 'VOLT') {
      range = Number(await s.query('VOLT:DC:RANG?', o));
      autoRange = (await s.query('VOLT:DC:RANG:AUTO?', o)) === '1';
      nullOn = (await s.query('VOLT:DC:NULL?', o)) === '1';
      nullValue = Number(await s.query('VOLT:DC:NULL:VAL?', o));
    }
    const logging = (await s.query('DATA:LOG:STAT?', o)) === '1';
    return this.take({ func, conf, range, autoRange, rate, nullOn, nullValue, trigMode, logging, errors, settingsKey: '', t: this.clock.now() });
  }

  /** Reads the state and starts polling. */
  async start(): Promise<MeterState> {
    const state = await this.readState();
    this.paused = false;
    this.begin();
    return state;
  }

  /** The front-panel button (D41): polling stops, the keys are given back with `SYST:LOC`, a gap opens. */
  async pause(): Promise<void> {
    if (this.paused) return;
    this.paused = true;
    this.halt();
    this.emit({ kind: 'gap', t: this.clock.now(), open: true, reason: 'panel' });
    await this.session.write('SYST:LOC', { timeoutMs: this.timeoutMs, priority: true });
  }

  /** After `pause`: the state is read again (the visitor may have changed it at the panel), polling goes on. */
  async resume(): Promise<MeterState> {
    const state = await this.readState();
    if (this.paused) {
      this.paused = false;
      this.emit({ kind: 'gap', t: this.clock.now(), open: false, reason: 'panel' });
    }
    this.begin();
    return state;
  }

  /** Stops polling and gives the front panel back. Call before closing the link. */
  async stop(): Promise<void> {
    const was = this.running;
    this.halt();
    if (was) this.emit({ kind: 'gap', t: this.clock.now(), open: true, reason: 'stop' });
    if (this.session.open) await this.session.write('SYST:LOC', { timeoutMs: this.timeoutMs, priority: true });
  }

  // Polling

  private begin(): void {
    if (this.running) return;
    this.running = true;
    this.faults = 0;
    this.lastText = null;
    const now = this.clock.now();
    this.nextDue = now;
    const every = this.options.refreshMs ?? 10000;
    this.refreshDue = every > 0 ? now + every : Infinity;
    this.poll();
  }

  private halt(): void {
    this.running = false;
    if (this.cancelTimer !== null) {
      this.cancelTimer();
      this.cancelTimer = null;
    }
  }

  private readonly poll = (): void => {
    this.cancelTimer = null;
    if (!this.running) return;
    this.nextDue += this.pollMs;
    this.session.submit('FETC?', true, this.timeoutMs, false, this.pollSink);
  };

  private readonly pollSink: ReplySink = {
    reply: (text, t, tSent) => {
      if (!this.running) return;
      this.faults = 0;
      this.stats.polls++;
      this.track(text, t, tSent);
      this.next(t);
    },
    fail: (error) => this.failed(error),
  };

  private next(now: number): void {
    if (now >= this.refreshDue && !this.refreshing) void this.refresh();
    const wait = this.nextDue - now;
    if (wait > 0) this.cancelTimer = this.clock.timer(wait, this.poll);
    else {
      this.nextDue = now;
      this.poll();
    }
  }

  private failed(error: ScpiError): void {
    if (!this.running) return;
    const now = this.clock.now();
    this.stats.faults++;
    this.lastText = null;
    const fatal = error.code !== 'timeout' || ++this.faults >= FAULT_LIMIT;
    this.emit({ kind: 'fault', t: now, code: error.code, message: error.message, fatal });
    if (fatal) {
      this.halt();
      this.emit({ kind: 'gap', t: now, open: true, reason: 'fault' });
      return;
    }
    this.nextDue = now;
    this.next(now);
  }

  /** One conversion per kept reading. `lo`..`hi` bound the time of the conversion that gave the value on show. */
  private track(text: string, t: number, tSent: number): void {
    const last = this.lastText;
    let P = this.period;
    if (last === null) {
      // The value on show was converted at most a period before the poll went out.
      this.lo = tSent - P;
      this.hi = t;
      this.delay = this.pollMs / 2 + 2;
      this.keptT = -Infinity;
      this.sinceChange = 0;
      this.keep(text, t, 'changed', (tSent + t) / 2);
    } else if (text === last) {
      // The same value. It is a conversion of its own once this poll was sent after the latest moment the next
      // conversion can have come (with a margin while the bounds are tight); it is stamped at that conversion's
      // expected time, on the scale of the change stamps, and the bounds move on by one period.
      let lo = this.lo + P * (1 - WIDEN);
      let hi = this.hi + P * (1 + WIDEN);
      let margin = MARGIN * (P - (hi - lo));
      while (tSent >= hi + (margin > 0 ? margin : 0)) {
        if (hi - lo > P) {
          const mid = (lo + hi) / 2;
          lo = mid - P / 2;
          hi = mid + P / 2;
        }
        this.lo = lo;
        this.hi = hi;
        this.sinceChange++;
        this.keep(text, t, 'timeout', (lo + hi) / 2);
        lo += P * (1 - WIDEN);
        hi += P * (1 + WIDEN);
        margin = MARGIN * (P - (hi - lo));
      }
    } else {
      // A new value: converted after the previous poll was sent and before this reply came.
      const a = this.prevSent;
      const b = t;
      let lo = this.lo;
      let hi = this.hi;
      let k = 1;
      let found = false;
      let before = Infinity;
      for (; k <= MAX_CATCH_UP; k++) {
        lo += P * (1 - WIDEN);
        hi += P * (1 + WIDEN);
        if (lo > b) break;
        if (hi >= a) {
          found = true;
          break;
        }
        before = a - hi;
      }
      if (found) {
        // Conversions with the old value that went by unseen come first.
        for (let j = k - 1; j >= 1; j--) this.keep(last, t, 'timeout', (lo + hi) / 2 - j * P);
        this.lo = lo > a ? lo : a;
        this.hi = hi < b ? hi : b;
      } else {
        // The bounds and the change disagree: the period is off, or the meter restarted its conversions.
        this.stats.relocks++;
        if (k <= MAX_CATCH_UP) {
          const after = lo - b;
          let periods = k;
          let error = -after;
          if (k > 1 && before <= after) {
            periods = k - 1;
            error = before;
          }
          // Under half a period off, the count of conversions is still certain, and the miss says how far the
          // period is off: it built up over every period since a change last set the bounds.
          if (Math.abs(error) < 0.45 * P) {
            for (let j = periods - 1; j >= 1; j--) this.keep(last, t, 'timeout', (a + b) / 2 - j * P);
            P += (0.5 * error) / (this.sinceChange + periods);
            const nominal = this.nominal;
            this.period = P < 0.9 * nominal ? 0.9 * nominal : P > 1.1 * nominal ? 1.1 * nominal : P;
            this.stats.periodMs = this.period;
          }
        }
        this.lo = a;
        this.hi = b;
      }
      this.sinceChange = 0;
      const conv = (this.lo + this.hi) / 2;
      // How long after its conversion a change is seen, on average: what a held reading's stamp gets added.
      this.delay += (t - conv - this.delay) / 16;
      this.keep(text, t, 'changed', conv);
    }
    this.prevSent = tSent;
  }

  private keep(text: string, t: number, kept: 'changed' | 'timeout', conv: number): void {
    this.lastText = text;
    let value = Number(text);
    if (text === '' || value !== value) value = NaN;
    else {
      const abs = value < 0 ? -value : value;
      const range = this.range;
      if (abs >= 9.9e37 || (range !== null && abs >= 1.24 * range)) value = NaN;
    }
    const stats = this.stats;
    stats.kept++;
    if (kept === 'changed') stats.changed++;
    else {
      // A held reading is stamped at its conversion's expected time, not when the poll noticed it.
      stats.timeouts++;
      const expected = conv + this.delay;
      t = expected > t ? t : expected < this.keptT ? this.keptT : expected;
    }
    this.keptT = t;
    this.options.onReading({ t, value, text, kept, conv });
  }

  // State

  /** The state again, between polls: one short query per poll gap, so the cadence barely moves. */
  private async refresh(): Promise<void> {
    this.refreshing = true;
    const s = this.session;
    const o = { timeoutMs: this.timeoutMs };
    const old = this.state!;
    try {
      const f = (await s.query('CONF?;ADCR?;TRIG:MODE?', o)).split(';');
      if (f.length !== 3) throw new Error(`The meter answered "${f.join(';')}" to CONF?;ADCR?;TRIG:MODE?.`);
      const conf = unquote(f[0]);
      const func = confFunc(conf, old);
      // `CONF?` rounds the range differently from the range query (4.0000001E-01), so the range is only read
      // again when `CONF?` changed.
      const same = func === old.func && conf === old.conf;
      let range = same ? old.range : confRange(conf);
      let autoRange: boolean | null = null;
      let nullOn: boolean | null = null;
      let nullValue: number | null = null;
      if (func === 'VOLT') {
        if (!same) range = Number(await s.query('VOLT:DC:RANG?', o));
        autoRange = (await s.query('VOLT:DC:RANG:AUTO?', o)) === '1';
        nullOn = (await s.query('VOLT:DC:NULL?', o)) === '1';
        nullValue = Number(await s.query('VOLT:DC:NULL:VAL?', o));
      }
      const entry = await s.query('SYST:ERR?', o);
      const errors = NO_ERROR.test(entry) ? [] : [entry].concat(await s.readErrors(o));
      const now = this.clock.now();
      if (errors.length > 0) this.emit({ kind: 'errors', t: now, errors });
      if (this.running) this.take({ func, conf, range, autoRange, rate: f[1], nullOn, nullValue, trigMode: f[2], logging: old.logging, errors: old.errors, settingsKey: '', t: now });
    } catch (error) {
      // A failed poll reports the fault; a refresh that fails on its own says so and is tried again later.
      const e = error as Partial<ScpiError>;
      if (this.running && e.code !== 'closed' && e.code !== 'lost' && e.code !== 'cancelled' && e.code !== 'notAnswering') {
        this.emit({ kind: 'fault', t: this.clock.now(), code: e.code ?? 'reply', message: (error as Error).message, fatal: false });
      }
    }
    const every = this.options.refreshMs ?? 10000;
    this.refreshDue = this.clock.now() + (every > 0 ? every : Infinity);
    this.refreshing = false;
  }

  private take(state: MeterState): MeterState {
    state.settingsKey = `${state.func}|${state.range === null ? '' : state.range}|${state.rate}`;
    const previous = this.state;
    const changed: string[] = [];
    if (previous !== null) {
      if (previous.func !== state.func) changed.push('func');
      if (previous.range !== state.range) changed.push('range');
      if (previous.autoRange !== state.autoRange) changed.push('autoRange');
      if (previous.rate !== state.rate) changed.push('rate');
      if (previous.nullOn !== state.nullOn) changed.push('nullOn');
      if (previous.nullValue !== state.nullValue && !(previous.nullValue !== previous.nullValue && state.nullValue !== state.nullValue)) changed.push('nullValue');
      if (previous.trigMode !== state.trigMode) changed.push('trigMode');
      if (previous.logging !== state.logging) changed.push('logging');
    }
    this.state = state;
    this.range = state.range !== null && state.range === state.range && state.range > 0 ? state.range : null;
    if (previous === null || previous.settingsKey !== state.settingsKey) {
      this.applyRate(state.rate);
      this.lastText = null;
    }
    if (previous === null || changed.length > 0) this.emit({ kind: 'state', t: state.t, state, previous, changed });
    return state;
  }

  private applyRate(rate: string): void {
    const nominal = adcPeriodMs(rate);
    if (nominal !== this.nominal || this.stats.periodMs === 0) {
      this.nominal = nominal;
      this.period = nominal;
      this.stats.periodMs = nominal;
    }
    const hz = meterPollHz(rate, this.wantedHz);
    this.stats.pollHz = hz;
    this.pollMs = 1000 / hz;
  }

  private emit(event: MeterEvent): void {
    if (this.options.onEvent) this.options.onEvent(event);
  }
}

/** The range in `VOLT,4.0000000E+01`; `null` for `CONT`, `DIOD`, `TEMP, PT100, RTD`. */
function confRange(conf: string): number | null {
  const comma = conf.indexOf(',');
  if (comma < 0) return null;
  const v = Number(conf.slice(comma + 1));
  return v === v && conf.slice(comma + 1).trim() !== '' ? v : null;
}

/** `FUNC?` and `CONF?` name some functions differently (`SENS` and `TEMP`, `FREQ` and `FREQ:VOLT`): when `CONF?`
 * did not change, the function did not either. */
function confFunc(conf: string, old: MeterState): string {
  if (conf === old.conf) return old.func;
  const comma = conf.indexOf(',');
  const head = comma < 0 ? conf : conf.slice(0, comma);
  const oldComma = old.conf.indexOf(',');
  if (head === (oldComma < 0 ? old.conf : old.conf.slice(0, oldComma))) return old.func;
  return head === 'TEMP' ? 'SENS' : head === 'FREQ:VOLT' ? 'FREQ' : head;
}
