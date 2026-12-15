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
// HOLD at the meter's panel freezes `FETC?`; no query is known to tell it (notes-X1.md). The same reply for
// FROZEN_MS on an input that was moving is taken as HOLD: the rows stop, a gap opens with reason `hold` and
// `MeterState.held` says so, until the reading changes. The meter's own logging is read again every LOG_STATE_MS.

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
  /** The meter writes a log of its own (`DATA:LOG:STAT?`, read again every LOG_STATE_MS while polling, D58). */
  logging: boolean | null;
  /** The reading has stood still as HOLD at the panel leaves it (no query tells HOLD: see FROZEN_MS); no rows are
   * kept meanwhile. */
  held: boolean;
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
  /** Readings stop (`open`) or go on again. Reasons: `panel` (the front-panel button), `fault`, `stop`, `hold`
   * (the reading froze as HOLD leaves it: `open` at the first row not kept, closed at the first changed reading). */
  | { kind: 'gap'; t: number; open: boolean; reason: string }
  /** A query was not answered in time while the meter started or stopped its own log, which it is known to do then:
   * not a fault (it counts in `stats.busy`, not `stats.faults`). */
  | { kind: 'busy'; t: number; command: string; cause: string; message: string }
  | { kind: 'errors'; t: number; errors: string[] }
  /** A command failed. `fatal`: polling stopped; the owner reconnects. */
  /** `command`: the line that was asked, when one was (X2). */
  | { kind: 'fault'; t: number; code: string; message: string; fatal: boolean; command?: string };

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
/** A `FETC?` not answered in time this soon after the meter's own logging started or stopped is that pause, not a
 * fault (R1: two such timeouts at 300 ms, one with -410 "Query INTERRUPTED"). */
export const BUSY_WINDOW_MS = 5000;

/** HOLD is taken to be pressed when the same reply has come for this long, over at least FROZEN_READINGS
 * conversions, on an input that was moving. The longest natural run of equal readings in R1 was 5 to 7 readings
 * (1.0 to 1.4 s at SLOW) in 26 000 rows of the meters' own logs and 23 000 of the tool's; 3 s is twice that. */
export const FROZEN_MS = 3000;
export const FROZEN_READINGS = 15;
/** An input is moving when at most QUIET_SHARE of the QUIET_WINDOW conversions before a run were equal to the one
 * before them (R1: 4 to 6 %). On a quieter input (or before QUIET_WINDOW conversions were seen) a still reading
 * cannot be told from HOLD, and none is claimed. */
export const QUIET_WINDOW = 50;
export const QUIET_SHARE = 0.25;

const unquote = (s: string): string => (s.length >= 2 && s.charCodeAt(0) === 34 && s.charCodeAt(s.length - 1) === 34 ? s.slice(1, -1) : s);
const NO_ERROR = /^[+-]?0+\s*,/;

export class Hmc8012 {
  state: MeterState | null = null;
  readonly stats = { polls: 0, kept: 0, changed: 0, timeouts: 0, relocks: 0, faults: 0, busy: 0, frozen: 0, periodMs: 0, pollHz: 0 };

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
  /** Readings kept (rows passed on, held back or dropped): one per conversion the bounds moved on by. */
  private count = 0;
  private prevSent = 0;
  private delay = 0;
  private keptT = -Infinity;
  private range: number | null = null;
  // Runs of one reading and HOLD
  private lastRow: string | null = null;
  private runT = 0;
  private watch = false;
  private readonly buffer: MeterReading[] = [];
  private readonly equal = new Uint8Array(QUIET_WINDOW);
  private equalAt = 0;
  private equalSeen = 0;
  private equalCount = 0;
  private held = false;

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
    if (this.state !== null && this.state.logging !== logging) this.loggingChangedAt = this.clock.now();
    return this.take({ func, conf, range, autoRange, rate, nullOn, nullValue, trigMode, logging, held: this.held, errors, settingsKey: '', t: this.clock.now() });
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
    const was = this.running;
    this.halt();
    if (was) this.settle(this.clock.now());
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
    if (was) {
      const now = this.clock.now();
      this.settle(now);
      this.emit({ kind: 'gap', t: now, open: true, reason: 'stop' });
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
    this.watch = false;
    const now = this.clock.now();
    this.nextDue = now;
    const every = this.options.refreshMs ?? 10000;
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

  /** When polling stops: the rows held back are kept, and a HOLD ends (the stop's own gap follows). */
  private settle(t: number): void {
    this.flush();
    this.endHold(t);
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
    if (now >= this.logDue && !this.logChecking) void this.checkLogging();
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
    // The tracker starts again from the next reply; a reply equal to the last row is not a row of its own.
    this.lastText = null;
    if (error.code === 'timeout' && this.faults + 1 < FAULT_LIMIT) {
      void this.explain(now, error);
      return;
    }
    this.fault(now, error);
  }

  private fault(t: number, error: ScpiError): void {
    this.stats.faults++;
    const fatal = error.code !== 'timeout' || ++this.faults >= FAULT_LIMIT;
    this.emit({ kind: 'fault', t, code: error.code, message: error.message, fatal, command: error.command });
    if (fatal) {
      this.halt();
      this.settle(t);
      this.emit({ kind: 'gap', t, open: true, reason: 'fault' });
      return;
    }
    const now = this.clock.now();
    this.nextDue = now;
    this.next(now);
  }

  /** A timeout: did the meter just start or stop its own log? Then it was that pause (not a fault); polling waits
   * for the answer. */
  private async explain(t: number, error: ScpiError): Promise<void> {
    let on: boolean | null = null;
    try {
      on = (await this.session.query('DATA:LOG:STAT?', { timeoutMs: LOG_QUERY_MS, priority: true })) === '1';
    } catch {
      // No answer either: the timeout stands as a fault.
    }
    if (!this.running) return;
    const now = this.clock.now();
    if (on !== null) this.noteLogging(on, now);
    if (on === null || now - this.loggingChangedAt > BUSY_WINDOW_MS) {
      this.fault(t, error);
      return;
    }
    this.stats.busy++;
    this.emit({ kind: 'busy', t, command: error.command, cause: on ? 'logging started' : 'logging stopped', message: error.message });
    this.nextDue = now;
    this.next(now);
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
      this.watchHold(t);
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
      // How long after its conversion a change is seen, on average: what a held reading's stamp gets added.
      if (this.hi - this.lo < 0.5 * P) this.delay += (t - conv - this.delay) / 16;
      this.keep(text, t, 'changed', conv);
      this.learn();
    }
    this.prevSent = tSent;
  }

  /** The period from the bounds' movement over a growing span of conversions. The bounds move by one conversion per
   * kept reading (held, frozen and caught-up ones too) until they are locked again, so the count of periods between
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

  private keep(text: string, t: number, kept: 'changed' | 'timeout', conv: number): void {
    this.lastText = text;
    this.count++;
    let value = Number(text);
    if (text === '' || value !== value) value = NaN;
    else {
      const abs = value < 0 ? -value : value;
      const range = this.range;
      if (abs >= 9.9e37 || (range !== null && abs >= 1.24 * range)) value = NaN;
    }
    if (kept === 'timeout') {
      // A held reading is stamped at its conversion's expected time, not when the poll noticed it.
      const expected = conv + this.delay;
      t = expected > t ? t : expected < this.keptT ? this.keptT : expected;
    }
    this.keptT = t;
    const reading: MeterReading = { t, value, text, kept, conv };
    if (kept === 'changed') {
      // A new run of one reading: the input is moving if few of the conversions before were equal.
      if (this.held) this.endHold(t);
      this.flush();
      this.runT = t;
      this.watch = value === value && this.equalSeen >= QUIET_WINDOW && this.equalCount <= QUIET_SHARE * QUIET_WINDOW;
      this.pass(reading);
    } else if (this.held) this.stats.frozen++;
    else if (this.watch) this.buffer.push(reading);
    else this.pass(reading);
  }

  /** On a moving input the held rows of a run wait until the run ends; one that lasts FROZEN_MS is HOLD. */
  private watchHold(t: number): void {
    if (!this.watch || this.held || t - this.runT < FROZEN_MS || this.buffer.length + 1 < FROZEN_READINGS) return;
    const from = this.buffer.length > 0 ? this.buffer[0].t : t;
    this.stats.frozen += this.buffer.length;
    this.buffer.length = 0;
    this.held = true;
    this.emit({ kind: 'gap', t: from, open: true, reason: 'hold' });
    if (this.state !== null) this.take({ ...this.state, held: true, t });
  }

  private endHold(t: number): void {
    if (!this.held) return;
    this.held = false;
    this.emit({ kind: 'gap', t, open: false, reason: 'hold' });
    if (this.state !== null) this.take({ ...this.state, held: false, t });
  }

  private flush(): void {
    const rows = this.buffer;
    for (let i = 0; i < rows.length; i++) this.pass(rows[i]);
    rows.length = 0;
  }

  private pass(reading: MeterReading): void {
    const stats = this.stats;
    stats.kept++;
    const same = reading.kept === 'timeout' ? 1 : 0;
    if (same === 0) stats.changed++;
    else stats.timeouts++;
    const at = this.equalAt;
    this.equalCount += same - this.equal[at];
    this.equal[at] = same;
    this.equalAt = at + 1 === QUIET_WINDOW ? 0 : at + 1;
    if (this.equalSeen < QUIET_WINDOW) this.equalSeen++;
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
      // Logging and HOLD as they are now (they may have changed while this read ran).
      const cur = this.state!;
      if (this.running) this.take({ func, conf, range, autoRange, rate: f[1], nullOn, nullValue, trigMode: f[2], logging: cur.logging, held: cur.held, errors: cur.errors, settingsKey: '', t: now });
    } catch (error) {
      // A failed poll reports the fault; a refresh that fails on its own says so and is tried again later, unless
      // the meter is busy with its own log.
      const e = error as Partial<ScpiError>;
      const now = this.clock.now();
      if (this.running && e.code !== 'closed' && e.code !== 'lost' && e.code !== 'cancelled' && e.code !== 'notAnswering') {
        if (e.code === 'timeout' && now - this.loggingChangedAt <= BUSY_WINDOW_MS) {
          this.stats.busy++;
          this.emit({ kind: 'busy', t: now, command: e.command ?? '', cause: this.state!.logging ? 'logging started' : 'logging stopped', message: (error as Error).message });
        } else this.emit({ kind: 'fault', t: now, code: e.code ?? 'reply', message: (error as Error).message, fatal: false, command: e.command });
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
      if (previous.held !== state.held) changed.push('held');
    }
    this.state = state;
    this.range = state.range !== null && state.range === state.range && state.range > 0 ? state.range : null;
    if (previous === null || previous.settingsKey !== state.settingsKey) {
      // New settings: the conversions start again, and the rows of the old ones are kept first.
      this.applyRate(state.rate);
      this.flush();
      this.lastText = null;
      this.lastRow = null;
      this.watch = false;
    }
    if (previous === null || changed.length > 0) this.emit({ kind: 'state', t: state.t, state, previous, changed });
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
