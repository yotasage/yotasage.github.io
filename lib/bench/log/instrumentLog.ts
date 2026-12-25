// One log per instrument (D20, D26, D40, D50, D52): takes a driver's readings and events and writes the data file
// through the store, and the events to the session's events file. The worker keeps one object per instrument key
// (`<model>:<serial>`) for as long as it lives; a new driver after a reconnect feeds the same object.
//
// A file is opened when its first row comes, with the full header of the settings at that moment. A NEW file with
// a full header starts at the next row after: a reload (a new object), `stop()`, `powerCycled()`, a changed
// `settingsKey` (function, range or rate), more than an hour since the row before (so no gap hides a day from the
// readers), and a change of the local UTC offset (daylight saving: the rows hold local time of day). An instrument
// lost for less than that goes on in the same file. Inside a file the rows' times never go back: at local midnight
// the time of day falls by nearly 24 hours and the readers count a day; nothing is written there.
//
// The hot path (a row) allocates one small view: the row is built in a buffer kept by the log and handed to the
// file at once.
//
// M1 (D70, D71): a log's plan is its rate (every reading, or the mean over 1 to 60 s with min, max and count) and its
// format (HMC, the default, or plain CSV, csvFormat.ts). Every reading in the HMC format takes the same path as
// before M1, byte for byte (hmcPin.test.ts). A mean gathers the readings of one interval of the PC's clock (aligned to
// whole multiples of the interval, by the row time the HMC file would have given each reading) and writes its row,
// stamped at the interval's start, when a reading of a later interval comes, at a stop, a power cycle or a change of
// settings; an interval without a reading writes nothing. A new plan applies at once while no file is open and
// nothing is gathered, otherwise at the next stop (the next start uses it).
//
// BL553: every reading "only when it changes" (`LogPlan.changes`) writes a reading only when its text as sent (a
// meter's value and flag; a supply's U1, I1, U2, I2, an off channel too) differs from the row written before, or when
// `KEEP_ROW_MS` has passed since that row, or when it opens a file (a start, a new file for any reason above) or is
// the first after the link ended (`linkEnded`). A reading left out is held: it is written as the closing row when
// the file closes, the settings change, the instrument is power cycled or its link ends, so a file ends at the last
// reading taken. Between two rows the row before stands: the reading did not change.
//
// L1 (owner, 2026-12-17): "every x s" (`interval`) writes each reading the driver gives as a row, as every reading
// does; the worker paces the driver to one reading every x s while it logs (plans.ts `pace`), and a reading less than
// half an interval after the one taken before is left out (`thinned`), so a driver that reads faster still gives one
// row an interval. "Only when it changes" is an option of every mode: an interval compares as every reading does,
// with its keep-alive row due half an interval early so jitter never pushes it a whole interval late (an interval of
// a minute or more writes every reading); a mean compares its mean, min and max as written (not the count) and holds
// a row left out, as a reading is held, to close the file with.
//
// BL557: with a tolerance (`LogPlan.tolerance`), a number counts as the same while it is within the tolerance of the
// last row written (numpy's isclose rule, `sameValue` of plan.ts; a supply each of U1, I1, U2, I2; a mean each of its
// mean, min and max; a supply's voltages with its voltage tolerance and its currents with its current tolerance, `tolV`
// and `tolA`, a meter with `tolM`); a flag, a blank or an off channel that changes always counts. The reading held back is then
// written as it was taken (its text may differ from the last row's within the tolerance).

import type { MeterEvent, MeterReading, MeterState } from '../drivers/hmc8012';
import type { SupplyEvent, SupplyReading } from '../drivers/hmc8042';
import type { JournalEntry } from '../../serial/logger/journal';
import type { LogFile } from '../../serial/logger/sink';
import type { EventLog } from './events';
import { MeanAcc } from './average';
import { csvMeterHeader, CsvRowWriter, csvSupplyHeader, isNumber } from './csvFormat';
import { LocalTime, meterHeader, nanRow, RowWriter, supplyHeader } from './hmcFormat';
import { DEFAULT_PLAN, dataTail, KEEP_ROW_MS, planOf, planText, samePlan, sameValue, type DataFormat, type LogPlan, type LogRate, type Tolerance, tolFor, toleranceOf, toleranceWords } from './plan';
import type { BenchStore } from './store';

export type { DataFormat, LogPlan, LogRate } from './plan';

export interface LogIdentity {
  model: string;
  serial: string;
  firmware: string;
}

export type NewFileReason = 'start' | 'settings' | 'power cycle' | 'gap' | 'utc offset';

export interface InstrumentLogOptions {
  /** M1: the plan the first file is written with; default every reading in the HMC format. */
  plan?: LogPlan;
  /** A new file after this long without a row; default an hour. */
  maxGapMs?: number;
}

export interface LogStats {
  /** Rows and bytes (headers too) written by this object, and files opened. */
  rows: number;
  bytes: number;
  files: number;
  /** Rows and bytes of the current file (of the last one after `stop`). */
  fileRows: number;
  fileBytes: number;
  /** Readings that gave no row: before the first state, or with nothing to write. */
  skipped: number;
  /** BL553: readings (L1: and mean rows) left out because they were the same as the row before (an on-change plan). */
  unchanged: number;
  /** L1: readings of an interval plan left out because they came less than half an interval after the one taken. */
  thinned: number;
  /** Readings stamped earlier than the one before (written at the time of the one before). */
  backSteps: number;
  /** Stamp of the last row; NaN before the first. */
  lastT: number;
}

const ENC = new TextEncoder();
/** Time between two rows counts towards the rate up to this long: longer is a pause. */
const ACTIVE_MAX_MS = 5000;

abstract class InstrumentLog {
  /** The instrument's key, `<model>:<serial>`: the source of its lines in the events file. */
  readonly source: string;
  /** The plan in effect (M1): what the open file holds, or the next one will. */
  rate: LogRate;
  format: DataFormat;
  /** A plan given while a file was open or readings were gathered: it applies at the next stop. */
  next: LogPlan | null = null;
  file: LogFile | null = null;
  readonly stats: LogStats = { rows: 0, bytes: 0, files: 0, fileRows: 0, fileBytes: 0, skipped: 0, unchanged: 0, thinned: 0, backSteps: 0, lastT: Number.NaN };
  protected readonly local: LocalTime;
  protected readonly row = new RowWriter();
  protected pending: NewFileReason | null = 'start';
  private readonly maxGapMs: number;
  private lastWall = 0;
  private fileZone = 0;
  private activeMs = 0;
  private rowBytes = 0;
  private activeMax = ACTIVE_MAX_MS;
  /** M1, a mean: the interval in ms (0: every reading), the index of the interval being gathered (NaN: none) and
   * the stamp of its start. */
  protected intervalMs = 0;
  protected slot = Number.NaN;
  private slotT = 0;
  /** L1, an interval plan: the ms between readings (0: none), and the stamp of the last reading taken. */
  protected everyMs = 0;
  private takenT = -Infinity;
  /** L1, a mean on change: the mean, min and max of the last row written, and the row held back (`,…,count`). */
  private lastMean = '';
  private heldMean = '';
  /** How long a row that stays the same may stand before the keep-alive row (on change). */
  private keepMs = KEEP_ROW_MS;
  /** BL553: only rows that differ (with a keep-alive row); whether a row was written to compare with (false at a
   * start and after the link ended); and the stamp of a reading left out that is not written yet (NaN: none). */
  protected changes = false;
  /** BL557: the tolerance of an on-change plan (null: the text as sent is compared exactly), and what a meter's
   * reading, a supply's voltages and its currents compare with (`tolFor`; null: exactly). */
  protected tol: Tolerance | null = null;
  protected tolM: Tolerance | null = null;
  protected tolV: Tolerance | null = null;
  protected tolA: Tolerance | null = null;
  protected compared = false;
  protected heldT = Number.NaN;
  /** M1, plain CSV: the rows' buffer (made with the first such plan). */
  protected csv: CsvRowWriter | null = null;

  constructor(
    protected readonly store: BenchStore,
    protected readonly events: EventLog,
    readonly identity: LogIdentity,
    options: InstrumentLogOptions = {},
  ) {
    this.source = `${identity.model}:${identity.serial}`;
    const plan = options.plan ?? DEFAULT_PLAN;
    this.rate = plan.rate;
    this.format = plan.format;
    this.maxGapMs = options.maxGapMs ?? 3_600_000;
    this.local = new LocalTime(store.time);
    if (plan !== DEFAULT_PLAN) this.apply(plan);
  }

  /** The plan in effect. */
  get plan(): LogPlan {
    return planOf({ rate: this.rate, format: this.format, changes: this.changes, ...(this.tol !== null ? { tolerance: this.tol } : {}) });
  }

  /** M1: a new plan (checked by `planRefusal`). Applies at once when no file is open and nothing is gathered
   * (returns true), else at the next stop (false). */
  setPlan(p: LogPlan): boolean {
    if (samePlan(p, this.plan)) {
      this.next = null;
      return true;
    }
    if (this.file === null && this.slot !== this.slot) {
      this.next = null;
      this.apply(p);
      return true;
    }
    this.next = p;
    return false;
  }

  private apply(p: LogPlan): void {
    this.rate = p.rate;
    this.format = p.format;
    this.intervalMs = p.rate.kind === 'mean' ? p.rate.intervalS * 1000 : 0;
    this.everyMs = p.rate.kind === 'interval' ? p.rate.intervalS * 1000 : 0;
    this.changes = p.changes === true;
    this.tol = toleranceOf(p);
    this.tolM = tolFor(this.tol, '');
    this.tolV = tolFor(this.tol, 'V');
    this.tolA = tolFor(this.tol, 'A');
    this.compared = false;
    this.heldT = Number.NaN;
    this.takenT = -Infinity;
    // L1: an interval's keep-alive row is due half an interval early (its readings come with some jitter); an interval
    // of KEEP_ROW_MS or more writes every reading.
    const e = this.everyMs;
    this.keepMs = e === 0 ? KEEP_ROW_MS : e >= KEEP_ROW_MS ? 0 : KEEP_ROW_MS - e / 2;
    // BL553: the rows of an on-change log are up to KEEP_ROW_MS apart; that is not a pause of the rate so far.
    this.activeMax = Math.max(ACTIVE_MAX_MS, 1.5 * this.intervalMs, 1.5 * e, this.changes ? 1.5 * KEEP_ROW_MS : 0);
    this.activeMs = this.rowBytes = 0;
    this.slot = Number.NaN;
    if (p.format === 'csv' && this.csv === null) this.csv = new CsvRowWriter();
    this.resetMean();
  }

  /** The interval a reading at stamp `t` falls in: the one gathered, or a later one (the gathered one is written
   * first). A reading stamped before the gathered interval counts in it. */
  protected slotOf(t: number): void {
    const wall = Math.round(t + this.local.time.offsetMs);
    const k = Math.floor(wall / this.intervalMs);
    if (k > this.slot || this.slot !== this.slot) {
      if (this.slot === this.slot) this.flush();
      this.slot = k;
      this.slotT = k * this.intervalMs - this.local.time.offsetMs;
    }
  }

  /** Writes the interval gathered so far, if any, as one row stamped at its start. L1, on change: only when its
   * mean, min and max differ from the row before (or the keep-alive row is due); else it is held. */
  flush(): void {
    if (this.slot !== this.slot) return;
    this.slot = Number.NaN;
    const values = this.meanValues();
    const fields = `${values},${this.meanCount()}`;
    this.resetMean();
    if (this.changes) {
      if (this.sameMean(values) && this.same(this.slotT)) {
        this.heldT = this.slotT;
        this.heldMean = fields;
        this.stats.unchanged++;
        return;
      }
      this.heldT = Number.NaN;
      this.lastMean = values;
      this.compared = true;
    }
    this.writeMean(this.slotT, fields);
  }

  /** BL557: whether a mean row's `,mean,min,max…` is the same as the last row's, field by field within the
   * tolerance (a blank field, no reading, only as a blank). */
  private sameMean(values: string): boolean {
    if (values === this.lastMean) return true;
    if (this.tol === null) return false;
    const a = values.split(',');
    const b = this.lastMean.split(',');
    if (a.length !== b.length) return false;
    for (let k = 0; k < a.length; k++) if (!sameValue(a[k], b[k], this.meanTol(k))) return false;
    return true;
  }

  /** BL557: the tolerance of field `k` of `meanValues().split(',')` (field 0 is the blank before the first comma). */
  protected meanTol(_k: number): Tolerance | null {
    return this.tolM;
  }

  /** BL557: whether this is a supply's log (its tolerance in V and A). */
  protected get isSupply(): boolean {
    return false;
  }

  /** BL557: the words a header adds for the tolerance: ` (tolerance … of the last row)`, or nothing (also when this
   * kind of instrument's own parts are all 0). */
  protected get tolWords(): string {
    const w = this.tol === null ? '' : toleranceWords(this.tol, this.isSupply);
    return w === '' ? '' : ` (${w})`;
  }

  private writeMean(t: number, fields: string): void {
    this.begin(t);
    const w = this.csv as CsvRowWriter;
    this.put(w.end(w.raw(fields, w.time(this.local))), w.bytes);
  }

  /** `,mean,min,max…` of the interval gathered, and the readings in it. */
  protected abstract meanValues(): string;
  protected abstract meanCount(): number;
  protected abstract resetMean(): void;

  /** L1, an interval plan: whether a reading at `t` is left out, as it came less than half an interval after the
   * reading taken before (the driver reads faster than the plan); else it is taken. */
  protected thin(t: number): boolean {
    if (t - this.takenT < this.everyMs / 2) {
      this.stats.thinned++;
      return true;
    }
    this.takenT = t;
    return false;
  }

  /** The current file's journal entry (name, bytes, records), or null when no file is open. */
  get entry(): JournalEntry | null {
    return this.file === null ? null : this.store.entry(this.file);
  }

  /** Bytes an hour at the rate so far (pauses left out); 0 before the second row. */
  bytesPerHour(): number {
    return this.activeMs > 0 ? (this.rowBytes / this.activeMs) * 3_600_000 : 0;
  }

  /** BL553: whether a reading at `t` that is the same as the row before is left out (and held): an on-change log
   * with a file open and no new file due, a row to compare with, and the keep-alive row not due yet. */
  protected same(t: number): boolean {
    return this.compared && this.file !== null && this.pending === null && t - this.stats.lastT < this.keepMs;
  }

  /** BL553: writes the reading held back (the last one left out; L1: a mean row), if any, as the row it would have
   * been. */
  protected writeHeld(): void {
    const t = this.heldT;
    if (t !== t) return;
    this.heldT = Number.NaN;
    if (this.file === null) return;
    this.stats.unchanged--;
    if (this.intervalMs > 0) this.writeMean(t, this.heldMean);
    else this.writeHeldReading(t);
  }

  protected abstract writeHeldReading(t: number): void;

  /** The rows due before a file ends or its settings change: the one held back, then the interval gathered, which
   * is written whatever it is (L1: a mean on change). */
  protected closeRows(): void {
    this.writeHeld();
    this.compared = false;
    this.flush();
  }

  /** BL553: the instrument's link ended (lost, closed or about to be bound again): the reading held back is written,
   * so the file says when the last reading was taken, and the next reading is written whatever it is. L1: the next
   * reading of an interval plan is taken whenever it comes. */
  linkEnded(): void {
    this.takenT = -Infinity;
    if (!this.changes) return;
    this.writeHeld();
    this.compared = false;
  }

  /** The instrument was off and on again: the next row starts a new file (D40). */
  powerCycled(t: number): void {
    this.closeRows();
    this.events.line(t, this.source, 'power-cycle', 'the instrument was switched off and on: the next reading starts a new file');
    if (this.file !== null) this.pending = 'power cycle';
  }

  /** Closes the current file. A reading that comes later starts a new one. */
  stop(t: number): void {
    this.closeRows();
    this.takenT = -Infinity;
    const file = this.file;
    if (file !== null) {
      this.events.line(t, this.source, 'file-closed', `name=${file.name}; rows=${file.records}; bytes=${file.bytes}`);
      this.store.close(file);
      this.file = null;
      this.pending = 'start';
    }
    const next = this.next;
    if (next !== null) {
      this.next = null;
      this.apply(next);
    }
  }

  protected abstract header(): string;

  /** Makes the file ready for a row at stamp `t` and returns its local time of day in ms. */
  protected begin(t: number): number {
    const stats = this.stats;
    const local = this.local;
    if (t < stats.lastT) {
      stats.backSteps++;
      t = stats.lastT;
    }
    const tod = local.at(t);
    const wall = local.wall;
    let reason = this.pending;
    if (this.file !== null && reason === null) {
      const dt = wall - this.lastWall;
      if (dt > this.maxGapMs) reason = 'gap';
      else if (local.zoneMin !== this.fileZone) reason = 'utc offset';
      else if (dt <= this.activeMax) this.activeMs += dt;
    }
    if (this.file === null || reason !== null) this.open(t, reason ?? 'start');
    this.lastWall = wall;
    stats.lastT = t;
    return tod;
  }

  private open(t: number, reason: NewFileReason): void {
    const stats = this.stats;
    const old = this.file;
    if (old !== null) {
      this.events.line(t, this.source, 'file-closed', `name=${old.name}; rows=${old.records}; bytes=${old.bytes}`);
      this.store.close(old);
    }
    const name = this.store.names.next(this.identity.model, this.identity.serial, this.format === 'hmc' ? undefined : dataTail(this.plan));
    const file = this.store.create(name, this.source, 'csv', t);
    const head = ENC.encode(this.header());
    this.store.write(file, head);
    this.file = file;
    this.pending = null;
    this.fileZone = this.local.zoneMin;
    stats.files++;
    stats.fileRows = 0;
    stats.fileBytes = head.length;
    stats.bytes += head.length;
    this.events.line(t, this.source, 'file', this.format === 'hmc' && this.intervalMs === 0 && this.everyMs === 0 && !this.changes ? `name=${name}; reason=${reason}` : `name=${name}; reason=${reason}; ${planText(this.plan, this.isSupply)}`);
  }

  /** Hands the first `n` bytes of the row buffer to the file. */
  protected put(n: number, bytes: Uint8Array = this.row.bytes): void {
    const file = this.file as LogFile;
    const stats = this.stats;
    file.records++;
    this.store.write(file, bytes.subarray(0, n));
    stats.rows++;
    stats.fileRows++;
    stats.bytes += n;
    stats.fileBytes += n;
    this.rowBytes += n;
  }
}

/** The log of an HMC8012: one row per reading the driver kept. */
export class MeterLog extends InstrumentLog {
  /** The state the next header is written from. */
  state: MeterState | null = null;
  private fileKey = '';
  /** BL553: the text and value of the last row written, and the reading held back (BL557: within the tolerance its
   * text may differ from the last row's). */
  private lastText = '';
  private lastValue = Number.NaN;
  private heldText = '';
  private heldValue = Number.NaN;
  /** M1, a mean: the readings of the interval gathered. */
  private readonly acc = new MeanAcc();

  /** Takes a driver event: a state is noted (a new `settingsKey` starts a new file), all go to the events file. */
  event(e: MeterEvent): void {
    if (e.kind === 'state') this.setState(e.state);
    this.events.meter(this.source, e);
  }

  /** The meter's state, when it comes without an event (`readState()` on a new driver gives the event too). */
  setState(state: MeterState): void {
    // A mean never mixes settings: the interval gathered so far is written first, under the old header; so is a
    // reading held back (BL553).
    if (this.state !== null && state.settingsKey !== this.state.settingsKey) this.closeRows();
    this.state = state;
    if (this.file === null) return;
    if (state.settingsKey !== this.fileKey) this.pending = 'settings';
    else if (this.pending === 'settings') this.pending = null;
  }

  protected header(): string {
    const s = this.state as MeterState;
    this.fileKey = s.settingsKey;
    if (this.format === 'csv') {
      return csvMeterHeader({
        serial: this.identity.serial, firmware: this.identity.firmware, func: s.func, range: s.range, autoRange: s.autoRange, rate: s.rate,
        nullOn: s.nullOn, nullValue: s.nullValue, trigMode: s.trigMode, sensor: s.sensor,
      }, this.rate, this.local, this.changes ? KEEP_ROW_MS / 1000 : 0, this.tolWords);
    }
    return meterHeader({
      serial: this.identity.serial, firmware: this.identity.firmware, func: s.func, range: s.range, autoRange: s.autoRange, rate: s.rate,
      nullOn: s.nullOn, nullValue: s.nullValue, trigMode: s.trigMode, sensor: s.sensor, intervalS: this.everyMs / 1000, ...(this.changes ? { keepS: KEEP_ROW_MS / 1000, ...(this.tolWords !== '' ? { tol: this.tolWords } : {}) } : {}),
    }, this.local);
  }

  /** A reading the driver kept: one row. */
  reading(r: MeterReading): void {
    if (this.state === null) {
      this.stats.skipped++;
      return;
    }
    if (this.everyMs > 0 && this.thin(r.t)) return;
    if (this.intervalMs > 0) {
      this.slotOf(r.t);
      this.acc.add(r.value, r.text);
      return;
    }
    if (this.changes) {
      // BL553: the text as sent holds the value and the flag (a reading that is no number is its text). BL557: two
      // numbers within the tolerance are the same; an over range (no value) only as its text.
      const tol = r.value === r.value && this.lastValue === this.lastValue ? this.tolM : null;
      if (sameValue(r.text, this.lastText, tol) && this.same(r.t)) {
        this.heldT = r.t;
        this.heldText = r.text;
        this.heldValue = r.value;
        this.stats.unchanged++;
        return;
      }
      this.heldT = Number.NaN;
      this.lastText = r.text;
      this.lastValue = r.value;
      this.compared = true;
    }
    this.write(r.t, r.text, r.value);
  }

  private write(t: number, text: string, value: number): void {
    const tod = this.begin(t);
    if (this.format === 'csv') {
      const w = this.csv as CsvRowWriter;
      this.put(w.meter(this.local, value === value ? text : null), w.bytes);
      return;
    }
    if (value === value) this.put(this.row.meter(text, '', tod));
    else {
      const x = nanRow(text);
      this.put(this.row.meter(x.value, x.flag, tod));
    }
  }

  protected writeHeldReading(t: number): void {
    if (this.state !== null) this.write(t, this.heldText, this.heldValue);
  }

  /** `,mean,min,max` (and `meanCount`, the count); a reading that was no number (over range) is left out of all
   * four, and an interval of only such readings has blank values and a count of 0. */
  protected meanValues(): string {
    return this.acc.fields();
  }

  protected meanCount(): number {
    return this.acc.n;
  }

  protected resetMean(): void {
    this.acc?.reset();
  }
}

export interface SupplyLogOptions extends InstrumentLogOptions {
  /** Seconds between polls, for the header; default 1. */
  intervalS?: number;
}

/** The log of an HMC8042: one row per poll while any output is live, nothing while all are off (D52). */
export class SupplyLog extends InstrumentLog {
  /** Whether the last reading had a live output; null before the first reading. */
  live: boolean | null = null;
  intervalS: number;
  /** M1, a mean: U1, I1, U2, I2 of the interval gathered, and the readings in it. */
  private readonly accs = [new MeanAcc(), new MeanAcc(), new MeanAcc(), new MeanAcc()];
  private count = 0;
  /** BL553: U1, I1, U2, I2 of the last row written as sent (null an off channel), and of the reading held back
   * (BL557: within the tolerance they may differ from the last row's). */
  private readonly lastTexts: (string | null)[] = [null, null, null, null];
  private readonly heldTexts: (string | null)[] = [null, null, null, null];

  /** BL557: a mean row's fields are `,mean,min,max` for U1, I1, U2, I2: fields 1–3 and 7–9 voltages, 4–6 and 10–12
   * currents. */
  protected override meanTol(k: number): Tolerance | null {
    return (((k - 1) / 3) | 0) % 2 === 0 ? this.tolV : this.tolA;
  }

  protected override get isSupply(): boolean {
    return true;
  }

  constructor(store: BenchStore, events: EventLog, identity: LogIdentity, options: SupplyLogOptions = {}) {
    super(store, events, identity, options);
    this.intervalS = options.intervalS ?? 1;
  }

  /** A driver event: to the events file (set values, CV/CC, trips, master and arming live there, D40). */
  event(e: SupplyEvent): void {
    this.events.supply(this.source, e);
  }

  protected header(): string {
    const keepS = this.changes ? KEEP_ROW_MS / 1000 : 0;
    // L1: an interval plan polls once an interval.
    const paced = this.everyMs > 0;
    const intervalS = paced ? this.everyMs / 1000 : this.intervalS;
    if (this.format === 'csv') return csvSupplyHeader({ model: this.identity.model, serial: this.identity.serial, firmware: this.identity.firmware, intervalS }, this.rate, this.local, keepS, this.tolWords);
    return supplyHeader({ model: this.identity.model, serial: this.identity.serial, firmware: this.identity.firmware, intervalS, ...(paced ? { paced } : {}), ...(keepS > 0 ? { keepS, ...(this.tolWords !== '' ? { tol: this.tolWords } : {}) } : {}) }, this.local);
  }

  /** A poll's reading: a row when an output is live and a value was read. */
  reading(r: SupplyReading): void {
    if (!r.anyLive) {
      // BL553: the last reading while live closes that stretch of rows, and the first when an output is on again is
      // written whatever it is.
      this.writeHeld();
      this.compared = false;
      if (this.live !== false) {
        this.live = false;
        this.events.line(r.t, this.source, 'outputs-off', 'every output is off: no rows are written');
      }
      return;
    }
    if (this.live !== true) {
      this.live = true;
      this.events.line(r.t, this.source, 'output-live', 'an output is on: rows are written, an off channel blank');
    }
    const x = r.text;
    if (x[0] === null && x[1] === null && x[2] === null && x[3] === null) {
      // Live, but the readback is not trusted yet: a row of blanks would be dropped by the readers.
      this.stats.skipped++;
      return;
    }
    if (this.everyMs > 0 && this.thin(r.t)) return;
    if (this.intervalMs > 0) {
      this.slotOf(r.t);
      const accs = this.accs;
      for (let k = 0; k < 4; k++) {
        const s = x[k];
        if (s !== null && s !== undefined && isNumber(s)) accs[k].add(Number(s), s);
      }
      this.count++;
      return;
    }
    if (this.changes) {
      const last = this.lastTexts;
      const tv = this.tolV;
      const ta = this.tolA;
      if (sameValue(x[0] ?? null, last[0], tv) && sameValue(x[1] ?? null, last[1], ta) && sameValue(x[2] ?? null, last[2], tv) && sameValue(x[3] ?? null, last[3], ta) && this.same(r.t)) {
        this.heldT = r.t;
        const h = this.heldTexts;
        for (let k = 0; k < 4; k++) h[k] = x[k] ?? null;
        this.stats.unchanged++;
        return;
      }
      this.heldT = Number.NaN;
      for (let k = 0; k < 4; k++) last[k] = x[k] ?? null;
      this.compared = true;
    }
    this.write(r.t, x);
  }

  private write(t: number, x: readonly (string | null)[]): void {
    if (this.format === 'csv') {
      this.begin(t);
      const w = this.csv as CsvRowWriter;
      this.put(w.supply(this.local, x), w.bytes);
      return;
    }
    this.put(this.row.supply(x, this.begin(t)));
  }

  protected writeHeldReading(t: number): void {
    this.write(t, this.heldTexts);
  }

  /** `,mean,min,max` for U1, I1, U2, I2 (blank for a channel off the whole interval; a channel on for part of it
   * has the mean of the readings it had); `meanCount` the readings of the interval. */
  protected meanValues(): string {
    const a = this.accs;
    return `${a[0].fields()}${a[1].fields()}${a[2].fields()}${a[3].fields()}`;
  }

  protected meanCount(): number {
    return this.count;
  }

  protected resetMean(): void {
    if (this.accs === undefined) return;
    for (const a of this.accs) a.reset();
    this.count = 0;
  }
}
