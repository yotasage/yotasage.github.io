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

import type { MeterEvent, MeterReading, MeterState } from '../drivers/hmc8012';
import type { SupplyEvent, SupplyReading } from '../drivers/hmc8042';
import type { JournalEntry } from '../../serial/logger/journal';
import type { LogFile } from '../../serial/logger/sink';
import type { EventLog } from './events';
import { LocalTime, meterHeader, nanRow, RowWriter, supplyHeader } from './hmcFormat';
import type { BenchStore } from './store';

export interface LogIdentity {
  model: string;
  serial: string;
  firmware: string;
}

/** D22: which readings become rows. B1a has every reading; an average per interval (with min, max and count) is
 * to be added as another member here and in `reading`. */
export type LogRate = { kind: 'every' };

export type NewFileReason = 'start' | 'settings' | 'power cycle' | 'gap' | 'utc offset';

export interface InstrumentLogOptions {
  rate?: LogRate;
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
  readonly rate: LogRate;
  file: LogFile | null = null;
  readonly stats: LogStats = { rows: 0, bytes: 0, files: 0, fileRows: 0, fileBytes: 0, skipped: 0, backSteps: 0, lastT: Number.NaN };
  protected readonly local: LocalTime;
  protected readonly row = new RowWriter();
  protected pending: NewFileReason | null = 'start';
  private readonly maxGapMs: number;
  private lastWall = 0;
  private fileZone = 0;
  private activeMs = 0;
  private rowBytes = 0;

  constructor(
    protected readonly store: BenchStore,
    protected readonly events: EventLog,
    readonly identity: LogIdentity,
    options: InstrumentLogOptions = {},
  ) {
    this.source = `${identity.model}:${identity.serial}`;
    this.rate = options.rate ?? { kind: 'every' };
    this.maxGapMs = options.maxGapMs ?? 3_600_000;
    this.local = new LocalTime(store.time);
  }

  /** The current file's journal entry (name, bytes, records), or null when no file is open. */
  get entry(): JournalEntry | null {
    return this.file === null ? null : this.store.entry(this.file);
  }

  /** Bytes an hour at the rate so far (pauses left out); 0 before the second row. */
  bytesPerHour(): number {
    return this.activeMs > 0 ? (this.rowBytes / this.activeMs) * 3_600_000 : 0;
  }

  /** The instrument was off and on again: the next row starts a new file (D40). */
  powerCycled(t: number): void {
    this.events.line(t, this.source, 'power-cycle', 'the instrument was switched off and on: the next reading starts a new file');
    if (this.file !== null) this.pending = 'power cycle';
  }

  /** Closes the current file. A reading that comes later starts a new one. */
  stop(t: number): void {
    const file = this.file;
    if (file === null) return;
    this.events.line(t, this.source, 'file-closed', `name=${file.name}; rows=${file.records}; bytes=${file.bytes}`);
    this.store.close(file);
    this.file = null;
    this.pending = 'start';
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
      else if (dt <= ACTIVE_MAX_MS) this.activeMs += dt;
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
    const name = this.store.names.next(this.identity.model, this.identity.serial);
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
    this.events.line(t, this.source, 'file', `name=${name}; reason=${reason}`);
  }

  /** Hands the first `n` bytes of the row buffer to the file. */
  protected put(n: number): void {
    const file = this.file as LogFile;
    const stats = this.stats;
    file.records++;
    this.store.write(file, this.row.bytes.subarray(0, n));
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

  /** Takes a driver event: a state is noted (a new `settingsKey` starts a new file), all go to the events file. */
  event(e: MeterEvent): void {
    if (e.kind === 'state') this.setState(e.state);
    this.events.meter(this.source, e);
  }

  /** The meter's state, when it comes without an event (`readState()` on a new driver gives the event too). */
  setState(state: MeterState): void {
    this.state = state;
    if (this.file === null) return;
    if (state.settingsKey !== this.fileKey) this.pending = 'settings';
    else if (this.pending === 'settings') this.pending = null;
  }

  protected header(): string {
    const s = this.state as MeterState;
    this.fileKey = s.settingsKey;
    return meterHeader({
      serial: this.identity.serial, firmware: this.identity.firmware, func: s.func, range: s.range, autoRange: s.autoRange, rate: s.rate,
      nullOn: s.nullOn, nullValue: s.nullValue, trigMode: s.trigMode, intervalS: 0,
    }, this.local);
  }

  /** A reading the driver kept: one row. */
  reading(r: MeterReading): void {
    if (this.state === null) {
      this.stats.skipped++;
      return;
    }
    const tod = this.begin(r.t);
    if (r.value === r.value) this.put(this.row.meter(r.text, '', tod));
    else {
      const x = nanRow(r.text);
      this.put(this.row.meter(x.value, x.flag, tod));
    }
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

  constructor(store: BenchStore, events: EventLog, identity: LogIdentity, options: SupplyLogOptions = {}) {
    super(store, events, identity, options);
    this.intervalS = options.intervalS ?? 1;
  }

  /** A driver event: to the events file (set values, CV/CC, trips, master and arming live there, D40). */
  event(e: SupplyEvent): void {
    this.events.supply(this.source, e);
  }

  protected header(): string {
    return supplyHeader({ model: this.identity.model, serial: this.identity.serial, firmware: this.identity.firmware, intervalS: this.intervalS }, this.local);
  }

  /** A poll's reading: a row when an output is live and a value was read. */
  reading(r: SupplyReading): void {
    if (!r.anyLive) {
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
    this.put(this.row.supply(x, this.begin(r.t)));
  }
}
