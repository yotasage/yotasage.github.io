// HMC8012 multimeter, read only (B1). Reads the state on connect, then polls `FETC?` several times per ADC period
// and keeps one reading per conversion (plan D34 as amended by review 2, D45, and X1): a reading whose value changed
// is a new conversion, stamped when its reply arrived; a value that did not change is kept once per ADC period T,
// stamped at the tick it belongs to.
//
// `FETC?` answers what the meter's display shows, and the display takes the latest conversion once every 95.24 ms
// (notes-X1.md), so at SLOW and MED a conversion is seen up to a display tick after it was made (the lag, L). Every
// change therefore bounds a conversion between the previous poll's send less L and this reply's arrival; the bounds
// are carried forward by T per conversion (widened by the period's uncertainty) and narrowed by each change, and a
// held value counts only once a poll was sent L after the latest moment its conversion can have come, when that
// conversion must be on show. The period is learnt from the bounds over a growing span. Nothing is counted by
// 1.5 T: a flat input gives one row per T.
//
// HOLD at the meter's panel freezes `FETC?`; no query is known to tell it (notes-X1.md). HOLD is never guessed
// (D60): the driver knows HOLD only when the meter reports it, which no known query does yet, so `MeterState.held`
// stays false and every reading is passed on, however long it stands still. A missed answer keeps the count: the conversions it hid are kept with the value before (D45), so the rows stay one per
// conversion. A held-up page (R3: a paused tab or a busy computer, no timer and no reply handled for seconds) is the
// same: noted once as a `late` fault, the conversions it hid kept with the value before, and a reply that waited
// through it stamped at its conversion, not when it was read. The meter's own logging is read again every LOG_STATE_MS.

import type { Clock } from '../clock';
import type { ActionName, Policy } from '../scpi/policy';
import type { ReplySink, ScpiError, ScpiSession } from '../scpi/session';
import { askCount, readSensor, refreshMsFor, sameSensor, SENSOR_ALLOW, SENSOR_CONSOLE, SENSOR_TEXT, sensorHoldMs, sensorKey, type SensorSetup, SensorWatch, stateLine } from './hmc8012sensor';

export const HMC8012_POLICY: Policy = {
  allow: new Set([
    '*IDN?', 'SYST:ERR?', 'SYST:VERS?', '*OPC?', 'SYST:LOC',
    'FETC?', 'CONF?', 'FUNC?', 'ADCR?', 'TRIG:MODE?',
    'VOLT:DC:RANG?', 'VOLT:DC:RANG:AUTO?', 'VOLT:DC:NULL?', 'VOLT:DC:NULL:VAL?',
    'CALC:FUNC?', 'CALC:STAT?', 'DATA:LOG:STAT?', 'DATA:LOG:FNAM?', 'SYST:DATE?', 'SYST:TIME?',
    ...SENSOR_ALLOW,
  ]),
  // Never MEAS (reconfigures the meter), READ (hangs in some modes), DATA, HCOP or LOG.
  console: new Set([
    '*IDN?', 'SYST:ERR?', 'SYST:VERS?', '*OPC?', '*ESR?', '*STB?', 'FETC?', 'CONF?', 'FUNC?', 'ADCR?', 'TRIG:MODE?',
    'VOLT:DC:RANG?', 'VOLT:DC:RANG:AUTO?', 'VOLT:DC:NULL?', 'VOLT:DC:NULL:VAL?', 'CALC:FUNC?', 'CALC:STAT?', 'SYST:DATE?', 'SYST:TIME?',
    ...SENSOR_CONSOLE,
  ]),
  // M4 (D75): Set clocks; M5 (D76): the files on the meter. Sent only while their command has opened them (`ON_REQUEST`).
  actions: new Set<ActionName>(['clock-set', 'stick-list', 'stick-read']),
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
  /** DC V and SENS (`TEMP:NULL?`, in the unit shown); `null` for the other functions. */
  nullOn: boolean | null;
  nullValue: number | null;
  /** BL566a (D-S1): PT type, 2W/4W and unit while the function is SENS (`UNIT:TEMP?` is asked only then); else null. */
  sensor: SensorSetup | null;
  trigMode: string;
  /** The meter writes a log of its own (`DATA:LOG:STAT?`, read again every LOG_STATE_MS while polling, D58). */
  logging: boolean | null;
  /** HOLD as the meter reports it. No query for it is known yet (run 2 tries candidates), so always false: HOLD is
   * never guessed from a reading that stands still (D60). */
  held: boolean;
  /** What was in the error queue when the state was read. */
  errors: string[];
  /** Changes when function, range or rate (SENS: PT type, wires, unit, D-S2) changes: a new log file starts (D40). */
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
  /** The reply as sent (`SENSOR_TEXT` during SENSOR?, BL566a). */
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
  /** `command`: the line that was asked, when one was (X2). `note`: what is known around it, as that it came soon
   * after the meter's own logging started or stopped (D61: a missed answer like any other, with the fact noted). */
  | { kind: 'fault'; t: number; code: string; message: string; fatal: boolean; command?: string; note?: string }
  /** BL566a (D-S4, hmc8012sensor.ts): SENSOR? began (`invalid`) or ended; readings meanwhile are `SENSOR_TEXT`, NaN.
   * `text` the reply ('' when settings ended it), `count` the count's reply (null: none). */
  | { kind: 'sensor'; t: number; invalid: boolean; text: string; count: number | null };

export interface MeterOptions {
  clock: Clock;
  onReading(reading: MeterReading): void;
  onEvent?(event: MeterEvent): void;
  /** Polls per second; clamped to 4 to 10 times the ADC rate within 20 to 50. Default: 8 times the ADC rate. */
  pollHz?: number;
  /** The state is read again this often while polling, whatever the function. Default REFRESH_MS, SENSOR_REFRESH_MS on
   * SENSOR; 0 for never. */
  refreshMs?: number;
  /** Per command. Default 300. */
  timeoutMs?: number;
}

/** The nominal time between new readings as `FETC?` shows them: 200 ms at SLOW, 100 ms at MED, and about 97 ms at
 * FAST, where the remote value follows the display (10.2 to 10.5 changes a second measured), not the 200/s ADC. The
 * driver learns the period from the change times (the owner's meters convert every 200.47 ms at SLOW on the PC's
 * clock, R1). */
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

/** The meter's display takes the latest conversion once every this many ms, and `FETC?` answers what the display
 * shows: the change times of R1 fit a lattice of 95.19 to 95.28 ms on both meters (notes-X1.md). */
export const DISPLAY_MS = 95.24;
/** The longest time from a conversion to `FETC?` showing it at SLOW and MED: a display tick, and 10 ms for the
 * tick's own unsteadiness. Being late with a held reading loses nothing; being early writes a reading twice (R1). */
export const SHOW_LAG_MS = DISPLAY_MS + 10;
/** At FAST the readings `FETC?` shows are the display's ticks themselves: only their unsteadiness. */
const FAST_LAG_MS = 10;
/** The longest time from a conversion to `FETC?` showing it, per rate. */
export function showLagMs(rate: string): number {
  return rate === 'FAST' ? FAST_LAG_MS : SHOW_LAG_MS;
}

/** How far the conversion period may be from the nominal before it is learnt, per period: the bounds are widened by
 * this much each period. The owner's meters are 0.235 % slow at SLOW (R1); FAST's 96 to 98 ms is 1 % off 97. */
const PERIOD_TOLERANCE = 0.005;
const PERIOD_TOLERANCE_FAST = 0.015;
/** The least the period's uncertainty is taken to be once learnt: wander of the two clocks. */
const MIN_TOLERANCE = 2e-4;
/** The learnt period stays within this share of the nominal (FAST: the display's pace is less certain). */
const PERIOD_RANGE = 0.03;
const PERIOD_RANGE_FAST = 0.1;
/** Bounds at most this share of a period wide anchor the period's measurement; it is measured once the anchor is
 * at least ANCHOR_SPAN periods back (long enough for bounds that lost their conversion to have shown it). */
const ANCHOR_WIDTH = 0.45;
const ANCHOR_SPAN = 100;
const MAX_CATCH_UP = 64;
const FAULT_LIMIT = 3;

/** The meter's own logging (`DATA:LOG:STAT?`) is read again this often while polling (D58). The owner starts and stops
 * it at the panel; within 2 s the page and the events file follow, for one 2 to 3 ms query (0.1 % of the link). */
export const LOG_STATE_MS = 2000;
/** That query's timeout: `DATA:LOG:STAT?` took 0.8 s right after a log was stopped (hmc8012.md). */
const LOG_QUERY_MS = 1500;
/** A missed answer this soon after the meter's own logging started or stopped has that noted in its entry (D61; the
 * meter misses questions then, R1: two such timeouts at 300 ms, one with -410 "Query INTERRUPTED"). */
export const BUSY_WINDOW_MS = 5000;
/** A hold-up of the page this long (a reply this late after its poll, or a poll's timer this late) is noted as a
 * `late` fault, once per hold-up (R3: 1.3 to 4.4 s, three times in 21.7 h, the four instruments at once). */
export const HELD_UP_MS = 1000;


const unquote = (s: string): string => (s.length >= 2 && s.charCodeAt(0) === 34 && s.charCodeAt(s.length - 1) === 34 ? s.slice(1, -1) : s);
const NO_ERROR = /^[+-]?0+\s*,/;

export class Hmc8012 {
  state: MeterState | null = null;
  /** `carried`: conversions a missed answer or a held-up page hid, kept with the value before; `heldUp`: hold-ups. */
  readonly stats = { polls: 0, kept: 0, changed: 0, timeouts: 0, relocks: 0, faults: 0, carried: 0, heldUp: 0, periodMs: 0, pollHz: 0 };

  private readonly clock: Clock;
  private readonly options: MeterOptions;
  private readonly timeoutMs: number;
  private wantedHz: number | undefined;
  private running = false;
  private paused = false;
  private cancelTimer: (() => void) | null = null;
  private pollMs = 25;
  /** L1: one `FETC?` every this many ms (0: as often as the conversions need). */
  private everyMs = 0;
  private nextDue = 0;
  private refreshDue = Infinity;
  private refreshing = false;
  private logDue = Infinity;
  private logChecking = false;
  private loggingChangedAt = -Infinity;
  private faults = 0;
  // The tracker
  private lastText: string | null = null;
  private lo = 0;
  private hi = 0;
  private period = 200;
  private nominal = 200;
  private lag = SHOW_LAG_MS;
  private tol = PERIOD_TOLERANCE;
  private anchorMid = NaN;
  private anchorWidth = 0;
  private anchorCount = 0;
  /** Readings kept: one per conversion the bounds moved on by. */
  private count = 0;
  private prevSent = 0;
  private delay = 0;
  private keptT = -Infinity;
  private range: number | null = null;
  // Runs of one reading and HOLD
  private lastRow: string | null = null;
  /** A poll went unanswered since the last reply: the next reply's conversions before it are `carried`. */
  private missed = false;
  /** When the last hold-up was noted. */
  private heldUpAt = -Infinity;
  /** BL566a: the SENSOR? watch while the function is SENS. */
  private watch: SensorWatch | null = null;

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

  /**
   * L1 ("every x s", owner 2026-12-17): `ms` > 0 asks for one reading every `ms` instead of the 20 to 50 `FETC?` a
   * second that see every conversion, so far less flows over the link; the worker sets it while an interval plan
   * logs. Each reply is one reading (`kept` 'changed', stamped on arrival as a change is; no conversion is tracked
   * between them). The state (`refreshMs`) and the meter's own logging (`LOG_STATE_MS`) are read just before a
   * reading when they are due within half an interval, so a setting changed meanwhile is known before the reading
   * after it, and nothing else is sent. 0: back to every conversion. Takes effect at once: the next reading is asked
   * for now (or as soon as the answer under way is in).
   */
  setEvery(ms: number): void {
    const v = ms > 0 ? ms : 0;
    if (v === this.everyMs) return;
    this.everyMs = v;
    // The tracker starts again either way: a sparse reading says nothing about the conversions between.
    this.lastText = null;
    this.lastRow = null;
    this.missed = false;
    if (!this.running) return;
    this.nextDue = this.clock.now();
    // A poll under way (no timer set) schedules the next at `nextDue`, so now.
    if (this.cancelTimer === null) return;
    this.cancelTimer();
    this.cancelTimer = null;
    this.poll();
  }

  /** The ms between readings set by `setEvery` (0: every conversion). */
  get every(): number {
    return this.everyMs;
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
    let sensor: SensorSetup | null = null;
    if (func === 'SENS') ({ sensor, nullOn, nullValue } = await readSensor(s, conf, null, o));
    const logging = (await s.query('DATA:LOG:STAT?', o)) === '1';
    if (this.state !== null && this.state.logging !== logging) this.loggingChangedAt = this.clock.now();
    return this.take({ func, conf, range, autoRange, rate, nullOn, nullValue, sensor, trigMode, logging, held: false, errors, settingsKey: '', t: this.clock.now() });
  }

  /** Reads the state and starts polling. */
  async start(): Promise<MeterState> {
    const state = await this.readState();
    this.paused = false;
    this.begin();
    return state;
  }

  /** The front-panel button (D41): polling stops, the keys are given back with `SYST:LOC`, a gap opens. */
  /** M5: `reason` 'stick' (the files on the meter) pauses the same way, without `SYST:LOC`. */
  async pause(reason = 'panel'): Promise<void> {
    if (this.paused) return;
    this.paused = true;
    this.pausedFor = reason;
    this.halt();
    this.emit({ kind: 'gap', t: this.clock.now(), open: true, reason });
    if (reason === 'panel') await this.session.write('SYST:LOC', { timeoutMs: this.timeoutMs, priority: true });
  }

  private pausedFor = 'panel';

  /** After `pause`: the state is read again (the visitor may have changed it at the panel), polling goes on. */
  async resume(): Promise<MeterState> {
    const state = await this.readState();
    if (this.paused) {
      this.paused = false;
      this.emit({ kind: 'gap', t: this.clock.now(), open: false, reason: this.pausedFor });
    }
    this.begin();
    return state;
  }

  /** Stops polling and gives the front panel back. Call before closing the link. */
  async stop(): Promise<void> {
    const was = this.running;
    this.halt();
    if (was) {
      this.emit({ kind: 'gap', t: this.clock.now(), open: true, reason: 'stop' });
    }
    if (this.session.open) await this.session.write('SYST:LOC', { timeoutMs: this.timeoutMs, priority: true });
  }

  // Polling

  private begin(): void {
    if (this.running) return;
    this.running = true;
    this.faults = 0;
    this.lastText = null;
    this.lastRow = null;
    this.missed = false;
    if (this.watch !== null) this.watch.rebase();
    const now = this.clock.now();
    this.nextDue = now;
    const every = refreshMsFor(this.state, this.options.refreshMs);
    this.refreshDue = every > 0 ? now + every : Infinity;
    this.logDue = now + LOG_STATE_MS;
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
    const now = this.clock.now();
    if (now - this.nextDue >= HELD_UP_MS) this.heldUp(now, now - this.nextDue);
    const every = this.everyMs;
    if (every > 0) {
      // L1: the next reading an interval on (after a hold-up, an interval from now: no burst to catch up).
      this.nextDue = this.nextDue + every > now ? this.nextDue + every : now + every;
      const soon = now + every / 2;
      const refresh = soon >= this.refreshDue && !this.refreshing;
      const log = soon >= this.logDue && !this.logChecking;
      if (refresh || log) {
        void this.before(refresh, log);
        return;
      }
    } else this.nextDue += this.pollMs;
    this.ask();
  };

  private readonly ask = (): void => {
    if (this.running) this.session.submit('FETC?', true, this.timeoutMs, false, this.pollSink);
  };

  /** L1: the state and the meter's own logging, read before an interval's reading when due. */
  private async before(refresh: boolean, log: boolean): Promise<void> {
    if (refresh) await this.refresh();
    if (log && this.running) await this.checkLogging();
    this.ask();
  }

  private readonly pollSink: ReplySink = {
    reply: (text, t, tSent) => {
      if (!this.running) return;
      this.faults = 0;
      this.stats.polls++;
      // A reply that waited through a hold-up shows the conversion from before it: the ones the hold-up hid come
      // with the next reply.
      const late = t - tSent >= HELD_UP_MS;
      if (late) this.heldUp(t, t - tSent);
      if (this.everyMs > 0) {
        // L1: one reading, the value on show; it was converted at most a period and the display's lag before the
        // poll went out.
        this.missed = false;
        this.keep(text, t, 'changed', (tSent - this.period - this.lag + t) / 2);
        this.lastText = null;
        if (this.watch !== null) this.sensorSeen(text, t);
        this.next(t);
        return;
      }
      const before = this.stats.timeouts;
      this.track(text, t, tSent);
      if (this.missed) {
        // The conversions the missed answer hid, kept with the value before.
        this.missed = late;
        this.stats.carried += this.stats.timeouts - before;
      }
      if (this.watch !== null) this.sensorSeen(text, t);
      this.next(t);
    },
    fail: (error) => this.failed(error),
  };

  /** BL566a (D-S4): a 0 °C on SENS asks the statistics count (at most one out, one a conversion), outside the poll's
   * timing; any other value asks nothing. */
  private sensorSeen(text: string, t: number): void {
    // Without the meter's own trigger it measures only when triggered (SING, MAN): its count stands still and a 0 °C
    // says nothing about the sensor (measured 2026-12-18, hmc8012.md "SENSOR").
    if (this.state === null || this.state.trigMode.toUpperCase() !== 'AUTO') return;
    const w = this.watch as SensorWatch;
    const r = w.reading(text === '' ? NaN : Number(text), t);
    if (r === 'end') this.emit({ kind: 'sensor', t, invalid: false, text, count: null });
    if (r !== true) return;
    void askCount(this.session, w, this.timeoutMs, () => this.clock.now()).then((c) => {
      if (c !== null && this.running && this.watch === w) this.emit({ kind: 'sensor', t: c.t, invalid: c.e === 'start', text, count: c.n });
    });
  }

  private next(now: number): void {
    // L1: an interval reads these before its reading (`poll`).
    if (this.everyMs === 0) {
      if (now >= this.refreshDue && !this.refreshing) void this.refresh();
      if (now >= this.logDue && !this.logChecking) void this.checkLogging();
    }
    const wait = this.nextDue - now;
    if (wait > 0) this.cancelTimer = this.clock.timer(wait, this.poll);
    else {
      this.nextDue = now;
      this.poll();
    }
  }

  /** The page was held up (R3): nothing was read meanwhile, and the conversions it hid come with the next reply,
   * kept with the value before (D45). Noted once per hold-up, never fatal, and not counted towards FAULT_LIMIT. */
  private heldUp(t: number, ms: number): void {
    this.missed = true;
    if (t - this.heldUpAt < 2 * HELD_UP_MS) return;
    this.heldUpAt = t;
    this.stats.heldUp++;
    this.emit({
      kind: 'fault', t, code: 'late', fatal: false, command: 'FETC?',
      message: `The page was held up for ${(ms / 1000).toFixed(1)} s (a paused tab or a busy computer): no answer was read meanwhile; the conversions it hid are written with the value before.`,
    });
  }

  private failed(error: ScpiError): void {
    if (!this.running) return;
    const now = this.clock.now();
    // The tracker goes on (finding 4 of review 3): the meter kept converting while its answer was missed, so the
    // next reply counts the conversions since the last one by their bounds, those it hid with the value before
    // (D45: the count stays, the values are lost). A restart from the next reply would lose them without a trace.
    this.missed = true;
    if (error.code === 'timeout' && this.faults + 1 < FAULT_LIMIT) {
      void this.explain(now, error);
      return;
    }
    this.fault(now, error);
  }

  private fault(t: number, error: ScpiError, note?: string): void {
    this.stats.faults++;
    const fatal = error.code !== 'timeout' || ++this.faults >= FAULT_LIMIT;
    this.emit({ kind: 'fault', t, code: error.code, message: error.message, fatal, command: error.command, note });
    if (fatal) {
      this.halt();
      this.emit({ kind: 'gap', t, open: true, reason: 'fault' });
      return;
    }
    const now = this.clock.now();
    this.nextDue = now;
    this.next(now);
  }

  /** A timeout: did the meter just start or stop its own log? It misses questions then (notes-X1, F3). The timeout is
   * a missed answer like any other, with that fact noted (D61); polling waits for the answer. */
  private async explain(t: number, error: ScpiError): Promise<void> {
    let on: boolean | null = null;
    try {
      on = (await this.session.query('DATA:LOG:STAT?', { timeoutMs: LOG_QUERY_MS, priority: true })) === '1';
    } catch {
      // No answer either: nothing to note.
    }
    if (!this.running) return;
    if (on !== null) this.noteLogging(on, this.clock.now());
    this.fault(t, error, this.loggingNote(t));
  }

  /** "1.2 s after the meter's own logging started", when it started or stopped within BUSY_WINDOW_MS of `t` (as far
   * as the polls have seen: the change is stamped when a check first saw it). */
  private loggingNote(t: number): string | undefined {
    const ago = t - this.loggingChangedAt;
    if (!(Math.abs(ago) <= BUSY_WINDOW_MS) || this.state === null) return undefined;
    const what = `the meter's own logging ${this.state.logging ? 'started' : 'stopped'}`;
    // Seen only by the question that asked why: the change came while this answer was missed.
    return ago >= 0 ? `came ${(ago / 1000).toFixed(1)} s after ${what}` : `came as ${what}`;
  }

  /** One conversion per kept reading. `lo`..`hi` bound the time of the conversion that gave the value on show. */
  private track(text: string, t: number, tSent: number): void {
    const last = this.lastText;
    const P = this.period;
    const L = this.lag;
    const up = P * (1 + this.tol);
    const down = P * (1 - this.tol);
    if (last === null) {
      // The value on show was converted before this reply came and after the poll went out less a period and the lag:
      // the conversion after it would be on show by then.
      this.lo = tSent - up - L;
      this.hi = t;
      this.anchorMid = NaN;
      this.lastText = text;
      if (text !== this.lastRow) {
        this.delay = this.pollMs / 2 + 2 + (L > FAST_LAG_MS ? DISPLAY_MS / 2 : 0);
        this.keep(text, t, 'changed', (this.lo + this.hi) / 2);
      }
    } else if (text === last) {
      // The same value. The next conversion is on show once a poll was sent L after the latest moment it can have
      // come: if the value is still the same, that conversion gave it again. Stamped at the conversion's expected
      // time on the scale of the change stamps; the bounds move on by one period.
      let lo = this.lo + down;
      let hi = this.hi + up;
      for (;;) {
        // Bounds wider than a period (no change for long, or none yet) say only that some conversion lies in them:
        // a period around their middle holds one, and they grow no further.
        if (hi - lo > P) {
          const mid = (lo + hi) / 2;
          lo = mid - P / 2;
          hi = mid + P / 2;
        }
        if (tSent < hi + L) break;
        this.lo = lo;
        this.hi = hi;
        this.keep(text, t, 'timeout', (lo + hi) / 2);
        lo += down;
        hi += up;
      }
    } else {
      // A new value: converted before this reply came, and at most L before the previous poll was sent (it showed the
      // old value) and before this one was sent less a period (the conversion after it would be on show).
      const a = Math.max(this.prevSent - L, tSent - up - L);
      const b = t;
      let lo = this.lo;
      let hi = this.hi;
      let k = 1;
      let found = false;
      let before = Infinity;
      for (; k <= MAX_CATCH_UP; k++) {
        lo += down;
        hi += up;
        if (lo > b) break;
        if (hi >= a) {
          found = true;
          // After a reply that came late the window holds more than one conversion; one whose successor was on show
          // for certain when this poll went out is not the one that gave the value shown.
          while (k < MAX_CATCH_UP && lo + down <= b && tSent >= hi + up + L) {
            k++;
            lo += down;
            hi += up;
          }
          break;
        }
        before = a - hi;
      }
      if (found) {
        // The change may fit the conversion after this one too (at MED, where L and a poll gap are longer than a
        // period: a change seen soon after its conversion fits the one before as well). The earlier is taken: on a
        // value that changes almost every time it is the likely one. Taken wrongly, a reading equal to the one
        // before is lost and a later one kept twice, the count unchanged, and the bounds may hold no conversion
        // until a later change disagrees with them, so the period's measurement starts again.
        if (lo + down <= b) this.anchorMid = NaN;
        // Conversions with the old value that went by unseen come first.
        for (let j = k - 1; j >= 1; j--) this.keep(last, t, 'timeout', (lo + hi) / 2 - j * P);
        this.lo = lo > a ? lo : a;
        this.hi = hi < b ? hi : b;
      } else {
        // The bounds and the change disagree: the meter restarted its conversions, a reading came later than L, or
        // the period is further off than the tolerance. Count by the nearer fit and lock again on this change.
        this.stats.relocks++;
        if (k <= MAX_CATCH_UP) {
          const after = lo - b;
          let periods = k;
          let miss = after;
          if (k > 1 && before <= after) {
            periods = k - 1;
            miss = before;
          }
          if (miss < 0.45 * P) for (let j = periods - 1; j >= 1; j--) this.keep(last, t, 'timeout', (a + b) / 2 - j * P);
        }
        this.lo = a;
        this.hi = b;
        this.anchorMid = NaN;
        this.tol = L > FAST_LAG_MS ? PERIOD_TOLERANCE : PERIOD_TOLERANCE_FAST;
      }
      const conv = (this.lo + this.hi) / 2;
      // A reply later than its own timeout allows waited while the page was held up (a paused tab or a busy
      // computer: R3 saw 1 to 4.4 s): it is stamped at its conversion, as a held reading is, so the conversions it
      // hid that follow are not all written on the moment it came, and it teaches nothing about the lag.
      const late = t - tSent > this.timeoutMs;
      // How long after its conversion a change is seen, on average: what a held reading's stamp gets added.
      if (!late && this.hi - this.lo < 0.5 * P) this.delay += (t - conv - this.delay) / 16;
      this.keep(text, t, 'changed', conv, late);
      this.learn();
    }
    this.prevSent = tSent;
  }

  /** The period from the bounds' movement over a growing span of conversions. The bounds move by one conversion per
   * kept reading (held and caught-up ones too) until they are locked again, so the count of periods between
   * the anchor and now is the count of readings kept since: exact, however uncertain the period still is. */
  private learn(): void {
    const width = this.hi - this.lo;
    const P = this.period;
    if (width > ANCHOR_WIDTH * P) return;
    const mid = (this.lo + this.hi) / 2;
    if (this.anchorMid !== this.anchorMid) {
      this.anchorMid = mid;
      this.anchorWidth = width;
      this.anchorCount = this.count;
      return;
    }
    const span = mid - this.anchorMid;
    const n = this.count - this.anchorCount;
    if (n < ANCHOR_SPAN) return;
    const slack = (width + this.anchorWidth) / 2;
    const u = slack / span;
    if (u >= this.tol) return;
    const p = span / n;
    if (Math.abs(p - P) > (this.tol + u) * P) {
      // Further off than the period can be: the bounds missed their conversion somewhere (a change fitted wrongly).
      this.anchorMid = mid;
      this.anchorWidth = width;
      this.anchorCount = this.count;
      return;
    }
    const range = (this.lag > FAST_LAG_MS ? PERIOD_RANGE : PERIOD_RANGE_FAST) * this.nominal;
    this.period = p < this.nominal - range ? this.nominal - range : p > this.nominal + range ? this.nominal + range : p;
    this.stats.periodMs = this.period;
    this.tol = u > MIN_TOLERANCE ? u : MIN_TOLERANCE;
  }

  private keep(text: string, t: number, kept: 'changed' | 'timeout', conv: number, late = false): void {
    this.lastText = text;
    this.count++;
    let value = Number(text);
    if (text === '' || value !== value) value = NaN;
    else {
      const abs = value < 0 ? -value : value;
      const range = this.range;
      if (abs >= 9.9e37 || (range !== null && abs >= 1.24 * range)) value = NaN;
    }
    // BL566a (D-S4): a 0 °C during SENSOR? is no reading.
    const w = this.watch;
    const shown = w !== null && w.invalid && w.isZero(value) ? SENSOR_TEXT : text;
    if (shown !== text) value = NaN;
    if (kept === 'timeout' || late) {
      // A held reading (and a late reply's) is stamped at its conversion's expected time, not when the poll noticed it.
      const expected = conv + this.delay;
      t = expected > t ? t : expected < this.keptT ? this.keptT : expected;
    }
    this.keptT = t;
    this.pass({ t, value, text: shown, kept, conv });
    this.lastRow = text;
  }

  private pass(reading: MeterReading): void {
    const stats = this.stats;
    stats.kept++;
    const same = reading.kept === 'timeout' ? 1 : 0;
    if (same === 0) stats.changed++;
    else stats.timeouts++;
    this.lastRow = reading.text;
    this.options.onReading(reading);
  }

  // State

  /** The meter's own logging, read on its own: a change is a state event (D58). A failed read is tried again next
   * time; the polls tell whether the meter answers. */
  private async checkLogging(): Promise<void> {
    this.logChecking = true;
    try {
      const on = (await this.session.query('DATA:LOG:STAT?', { timeoutMs: LOG_QUERY_MS })) === '1';
      if (this.running) this.noteLogging(on, this.clock.now());
    } catch {
      // Not a fault of its own.
    }
    this.logDue = this.clock.now() + LOG_STATE_MS;
    this.logChecking = false;
  }

  private noteLogging(on: boolean, t: number): void {
    const s = this.state;
    if (s === null || s.logging === on) return;
    this.loggingChangedAt = t;
    this.take({ ...s, logging: on, t });
  }

  /** The state again, between polls: one short query per poll gap, so the cadence barely moves. */
  private async refresh(): Promise<void> {
    this.refreshing = true;
    const s = this.session;
    const o = { timeoutMs: this.timeoutMs };
    const old = this.state!;
    try {
      // BL566a (D-S1): with the unit while on SENS; a meter switched away meanwhile may leave it unanswered.
      const line = stateLine(old.conf);
      const f = (await s.query(line, o)).split(';');
      if (f.length !== 3 && !(f.length === 4 && line.endsWith('TEMP?'))) throw new Error(`The meter answered "${f.join(';')}" to ${line}.`);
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
      let sensor: SensorSetup | null = null;
      // Just switched to SENS: the unit at once, with the null.
      if (func === 'SENS') ({ sensor, nullOn, nullValue } = await readSensor(s, conf, f.length === 4 ? f[3] : null, o));
      const entry = await s.query('SYST:ERR?', o);
      const errors = NO_ERROR.test(entry) ? [] : [entry].concat(await s.readErrors(o));
      const now = this.clock.now();
      if (errors.length > 0) this.emit({ kind: 'errors', t: now, errors });
      // Logging and HOLD as they are now (they may have changed while this read ran).
      const cur = this.state!;
      if (this.running) this.take({ func, conf, range, autoRange, rate: f[1], nullOn, nullValue, sensor, trigMode: f[2], logging: cur.logging, held: cur.held, errors: cur.errors, settingsKey: '', t: now });
    } catch (error) {
      // A failed poll reports the fault; a refresh that fails on its own says so (with a change of the meter's own
      // logging noted, D61) and is tried again later.
      const e = error as Partial<ScpiError>;
      const now = this.clock.now();
      if (this.running && e.code !== 'closed' && e.code !== 'lost' && e.code !== 'cancelled' && e.code !== 'notAnswering') {
        const note = e.code === 'timeout' ? this.loggingNote(now) : undefined;
        this.emit({ kind: 'fault', t: now, code: e.code ?? 'reply', message: (error as Error).message, fatal: false, command: e.command, note });
      }
    }
    const every = refreshMsFor(this.state, this.options.refreshMs);
    this.refreshDue = this.clock.now() + (every > 0 ? every : Infinity);
    this.refreshing = false;
  }

  private take(state: MeterState): MeterState {
    const sensor = state.sensor;
    state.settingsKey = `${state.func}|${state.range === null ? '' : state.range}|${state.rate}${sensor !== null ? sensorKey(sensor) : ''}`;
    const previous = this.state;
    const changed: string[] = [];
    if (previous !== null) {
      if (previous.func !== state.func) changed.push('func');
      if (previous.range !== state.range) changed.push('range');
      if (previous.autoRange !== state.autoRange) changed.push('autoRange');
      if (previous.rate !== state.rate) changed.push('rate');
      if (previous.nullOn !== state.nullOn) changed.push('nullOn');
      if (previous.nullValue !== state.nullValue && !(previous.nullValue !== previous.nullValue && state.nullValue !== state.nullValue)) changed.push('nullValue');
      if (!sameSensor(previous.sensor, sensor)) changed.push('sensor');
      if (previous.trigMode !== state.trigMode) changed.push('trigMode');
      if (previous.logging !== state.logging) changed.push('logging');
      if (previous.held !== state.held) changed.push('held');
    }
    const fresh = previous === null || previous.settingsKey !== state.settingsKey;
    this.state = state;
    this.range = state.range !== null && state.range === state.range && state.range > 0 ? state.range : null;
    if (fresh) {
      // New settings: the conversions start again.
      this.applyRate(state.rate);
      this.lastText = null;
      this.lastRow = null;
      this.missed = false;
    }
    if (previous === null || changed.length > 0) this.emit({ kind: 'state', t: state.t, state, previous, changed });
    if (fresh || (sensor === null) !== (this.watch === null)) {
      // A SENSOR? watch per set-up; one that was on ends with the settings.
      const w = this.watch;
      this.watch = sensor === null ? null : new SensorWatch(sensor.unit, sensorHoldMs(this.nominal), this.nominal);
      if (w !== null && w.invalid) this.emit({ kind: 'sensor', t: state.t, invalid: false, text: '', count: null });
    }
    return state;
  }

  private applyRate(rate: string): void {
    const nominal = adcPeriodMs(rate);
    this.lag = showLagMs(rate);
    if (nominal !== this.nominal || this.stats.periodMs === 0) {
      this.nominal = nominal;
      this.period = nominal;
      this.tol = this.lag > FAST_LAG_MS ? PERIOD_TOLERANCE : PERIOD_TOLERANCE_FAST;
      this.anchorMid = NaN;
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
