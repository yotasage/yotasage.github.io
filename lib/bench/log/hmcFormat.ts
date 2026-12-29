// The text of the bench's data files (D40): the instruments' own log shapes, which lib/waveforms/hmcLog.ts reads for
// the plotter and the INL & DNL analyser (docs/bench/notes-B1a-R0.md section 3). Pure: no clock, no storage.
//
// Meter: the title line, `"Date:"; yyyy-mm-dd`, `"Start Time:"; hh:mm:ss`, the settings as `#` lines (a settings line
// without `#` can be taken for the column line), `"<name>[<unit>];Flag;Timestamp";`, then one row per reading:
// the reply to FETC? as sent, the flag (empty, or `Overrange`/`Invalid`), the local time of day as `hh:mm:ss:mmm`.
// Supply: `#Device;HMC8042` first, `#Format;LOG`, `#Date;…`, `U1[V];I1[A];U2[V];I2[A];Timestamp`, rows with the
// values as sent and an off channel blank. Lines end in CR LF (the readers drop the CR). No Stop Time, no Actual
// Count. The date is in the header only: the readers take the first row's time of day on that date as the origin and
// add a day when the time of day falls by more than 12 hours.
//
// Times: a reading's stamp `t` is on the scale of `stamp()` (lib/serial/port.ts). A session reads one clock pair
// (`{ stamp: stamp(), wall: Date.now() }`) and every row's clock time is `t + (wall − stamp)`, rounded to the
// millisecond, shown in the zone's local time. The offset follows the PC's clock without jumps (`PcClock`, since
// 2026-12-29) and is one for all instruments of a session, so their rows are on one scale exactly (D20).

import { dateText, offsetText, type ClockPair, type TimeZone } from '../../serial/logger/format';
import { type SensorSetup, tempAscii } from '../drivers/hmc8012sensor';

export const EOL = '\r\n';
const DAY_MS = 86_400_000;

/** How stamps become clock time (Unix ms, not rounded) and back, and the zone of its local time. */
export interface LogTime {
  wall(t: number): number;
  stampOf(wall: number): number;
  zone: TimeZone;
}

/** One offset for good: Unix ms = `t + offsetMs`. */
export interface FixedTime extends LogTime {
  offsetMs: number;
}

export const logTime = (pair: ClockPair, zone: TimeZone): FixedTime => {
  const offsetMs = pair.wall - pair.stamp;
  return { offsetMs, zone, wall: (t) => t + offsetMs, stampOf: (w) => w - offsetMs };
};

/** Local time fields of a stamp, without allocating: the zone is asked once per minute of clock time. */
export class LocalTime {
  /** Unix ms of the last stamp, rounded to the millisecond. */
  wall = 0;
  /** Its local day (days since 1970 in local time), ms after local midnight, and minutes east of UTC. */
  day = 0;
  tod = 0;
  zoneMin = 0;
  private minute = Number.NaN;

  constructor(readonly time: LogTime) {}

  /** Takes a stamp and returns its local time of day in ms. */
  at(t: number): number {
    const wall = Math.round(this.time.wall(t));
    const minute = Math.floor(wall / 60_000);
    if (minute !== this.minute) {
      this.minute = minute;
      this.zoneMin = this.time.zone.offset(wall);
    }
    const local = wall + this.zoneMin * 60_000;
    const day = Math.floor(local / DAY_MS);
    this.wall = wall;
    this.day = day;
    return (this.tod = local - day * DAY_MS);
  }

  /** `yyyy-mm-dd` of the last stamp's local day. */
  date(): string {
    return dateText(new Date(this.day * DAY_MS));
  }

  /** `hh:mm:ss` of the last stamp's local time. */
  clock(): string {
    const s = Math.floor(this.tod / 1000);
    return `${p2(Math.floor(s / 3600))}:${p2(Math.floor(s / 60) % 60)}:${p2(s % 60)}`;
  }

  /** `+01:00`. */
  offset(): string {
    return offsetText(this.zoneMin);
  }
}

const p2 = (n: number): string => (n < 10 ? `0${n}` : `${n}`);

// --- the meter ---------------------------------------------------------------------------------------------------

/** Column name and unit per function (`FUNC?`). `DCV`, `DCI` and `ACV` are the meter's own names; the others are
 * the bench's, as the meter's names for them are not known. */
const COLUMNS: Readonly<Record<string, readonly [string, string]>> = {
  VOLT: ['DCV', 'V'], 'VOLT:DC': ['DCV', 'V'], 'VOLT:AC': ['ACV', 'V'],
  CURR: ['DCI', 'A'], 'CURR:DC': ['DCI', 'A'], 'CURR:AC': ['ACI', 'A'],
  RES: ['RES', 'Ohm'], FRES: ['FRES', 'Ohm'], CONT: ['CONT', 'Ohm'],
  FREQ: ['FREQ', 'Hz'], 'FREQ:VOLT': ['FREQ', 'Hz'], 'FREQ:CURR': ['FREQ', 'Hz'],
  CAP: ['CAP', 'F'], DIOD: ['DIODE', 'V'], SENS: ['TEMP', ''], TEMP: ['TEMP', ''],
};

/** The value column of a function: its name (letters and digits, starting with a letter) and unit ('' unknown).
 * BL566a (D-S5): SENS/TEMP takes the unit of `sensor` in ASCII (`degC`, `degF`, `K`); none without it. */
export function meterColumn(func: string, sensor?: SensorSetup | null): { name: string; unit: string } {
  const known = COLUMNS[func.toUpperCase()];
  if (known && known[0] === 'TEMP' && sensor) return { name: 'TEMP', unit: tempAscii(sensor.unit) };
  if (known) return { name: known[0], unit: known[1] };
  const name = func.replace(/[^A-Za-z0-9]+/g, '').toUpperCase();
  return { name: /^[A-Z]/.test(name) ? name : `F${name}`, unit: '' };
}

const RATE_NAME: Readonly<Record<string, string>> = { SLOW: 'Slow', MED: 'Medium', FAST: 'Fast' };
/** A header value: one line, no separator. */
const plain = (s: string): string => s.replace(/[\r\n\t;]+/g, ' ').trim() || '------';
const onOff = (b: boolean): string => (b ? 'On' : 'Off');

/** BL553: what an on-change file adds to its `#Logged By` line (nothing for every reading, so those files stay byte
 * for byte as before). combine.ts reads the seconds back. BL557: `tol` the tolerance's words (` (tolerance … of the
 * last row)`, plan.ts `toleranceWords`; no `;` in them) after "changes". */
const changeWords = (keepS: number | undefined, tol: string | undefined): string =>
  keepS !== undefined && keepS > 0 ? `, a row only when the reading changes${tol ?? ''} and at least every ${keepS} s` : '';

export interface MeterHeader {
  serial: string;
  firmware: string;
  func: string;
  /** In the function's unit; null: no range line. */
  range: number | null;
  autoRange: boolean | null;
  rate: string;
  nullOn: boolean | null;
  nullValue: number | null;
  trigMode: string;
  /** Seconds between rows as the header says it (0: every reading; L1: an interval plan's seconds, which
   * `#Logged By` then says as `FETC? every <s> s` and combine.ts takes as the reading period). */
  intervalS: number;
  /** BL553: rows only when the reading changes, and one at least every `keepS` seconds (said on `#Logged By`). */
  keepS?: number;
  /** BL557: the tolerance's words, ` (tolerance … of the last row)` (with `keepS`). */
  tol?: string;
  /** BL566a (D-S5): SENS's PT type, connection and unit: `#Sensor`, `#Connection`, `#Unit` and the column's unit. */
  sensor?: SensorSetup | null;
}

/** The header of a meter file up to and with the column line. `local` holds the first row's time. */
export function meterHeader(h: MeterHeader, local: LocalTime): string {
  const col = meterColumn(h.func, h.sensor);
  const unit = col.unit ? `[${col.unit}]` : '';
  const lines = [
    '"Rohde&Schwarz HMC8012 -Log-File"',
    `"Date:"; ${local.date()}`,
    `"Start Time:"; ${local.clock()}`,
    '',
    '"Measurement Settings:"',
    `#ADC Rate;${RATE_NAME[h.rate.toUpperCase()] ?? plain(h.rate)}`,
    `#Function;${col.name}`,
  ];
  const sn = h.sensor;
  if (sn) lines.push(`#Sensor;${plain(sn.pt)}`, `#Connection;${sn.wires}W`, `#Unit;${tempAscii(sn.unit)}`);
  if (h.range !== null && h.range === h.range) lines.push(`#Range${unit};${h.range}`);
  if (h.autoRange !== null) lines.push(`#Auto Range;${onOff(h.autoRange)}`);
  if (h.nullOn !== null) lines.push(`#Null;${onOff(h.nullOn)}`);
  if (h.nullValue !== null && h.nullValue === h.nullValue) lines.push(`#Null Value${unit};${h.nullValue.toExponential(3).replace('e', 'E').replace(/E([+-])(\d)$/, 'E$10$2')}`);
  lines.push(
    `#Trigger Mode;${plain(h.trigMode)}`,
    `#Serial No.;${plain(h.serial)}`,
    `#Version;${plain(h.firmware)}`,
    '',
    '"Logging Settings:"',
    '#Mode;Unlimited',
    `#Logging Interval[s];${h.intervalS.toFixed(3)}`,
    `#Logged By;Instrument control, FETC? ${h.intervalS > 0 ? `every ${h.intervalS} s` : 'polled'}, PC clock${changeWords(h.keepS, h.tol)}`,
    `#UTC Offset;${local.offset()}`,
    '',
    `"${col.name}${unit};Flag;Timestamp";`,
    '',
  );
  return lines.join(EOL);
}

// --- the supply --------------------------------------------------------------------------------------------------

export interface SupplyHeader {
  model: string;
  serial: string;
  firmware: string;
  /** Seconds between polls (L1: an interval plan's seconds). */
  intervalS: number;
  /** L1: polled once an interval of an interval plan (`#Logged By` says `MEAS every <s> s`). */
  paced?: boolean;
  /** BL553: as `MeterHeader.keepS`. */
  keepS?: number;
  /** BL557: as `MeterHeader.tol`. */
  tol?: string;
}

export const SUPPLY_COLUMNS = 'U1[V];I1[A];U2[V];I2[A];Timestamp';

/** The header of a supply file up to and with the column line. */
export function supplyHeader(h: SupplyHeader, local: LocalTime): string {
  return [
    `#Device;${plain(h.model)}`,
    '#Format;LOG',
    `#Date;${local.date()}`,
    `#Version;${plain(h.firmware)}`,
    `#Serial No.;${plain(h.serial)}`,
    '',
    '#Mode;Unlimited',
    `#Logging Interval[s];${h.intervalS.toFixed(3)}`,
    `#Logged By;Instrument control, MEAS ${h.paced === true ? `every ${h.intervalS} s` : 'polled'}, PC clock${changeWords(h.keepS, h.tol)}`,
    `#UTC Offset;${local.offset()}`,
    '',
    `#Start Time;${local.clock()}`,
    '',
    SUPPLY_COLUMNS,
    '',
  ].join(EOL);
}

// --- rows --------------------------------------------------------------------------------------------------------

/** Bytes of a typical row, for the size shown before logging starts (D22). */
export const METER_ROW_BYTES = 31;
export const SUPPLY_ROW_BYTES = 40;

/** Bytes an hour at `rowsPerSecond` rows of `rowBytes`. */
export const bytesPerHour = (rowBytes: number, rowsPerSecond: number): number => rowBytes * rowsPerSecond * 3600;

const MAX_FIELD = 40;

/** Builds rows in one buffer that is used again for every row: `bytes.subarray(0, n)` is the row. */
export class RowWriter {
  readonly bytes = new Uint8Array(4 * MAX_FIELD + 32);

  /** A field as sent: printable ASCII, a `;` or anything else becomes `?`; at most 40 characters. */
  private put(text: string, at: number): number {
    const b = this.bytes;
    const n = text.length < MAX_FIELD ? text.length : MAX_FIELD;
    for (let i = 0; i < n; i++) {
      const c = text.charCodeAt(i);
      b[at++] = c > 32 && c < 127 && c !== 59 ? c : c === 32 ? 32 : 63;
    }
    return at;
  }

  /** `;hh:mm:ss:mmm` CR LF from ms after midnight. */
  private end(tod: number, at: number): number {
    const b = this.bytes;
    const h = (tod / 3_600_000) | 0;
    let r = tod - h * 3_600_000;
    const m = (r / 60_000) | 0;
    r -= m * 60_000;
    const s = (r / 1000) | 0;
    const ms = r - s * 1000;
    b[at] = 59;
    b[at + 1] = 48 + ((h / 10) | 0);
    b[at + 2] = 48 + (h % 10);
    b[at + 3] = 58;
    b[at + 4] = 48 + ((m / 10) | 0);
    b[at + 5] = 48 + (m % 10);
    b[at + 6] = 58;
    b[at + 7] = 48 + ((s / 10) | 0);
    b[at + 8] = 48 + (s % 10);
    b[at + 9] = 58;
    b[at + 10] = 48 + ((ms / 100) | 0);
    b[at + 11] = 48 + (((ms / 10) | 0) % 10);
    b[at + 12] = 48 + (ms % 10);
    b[at + 13] = 13;
    b[at + 14] = 10;
    return at + 15;
  }

  /** `<value>;<flag>;hh:mm:ss:mmm`; returns the row's length. */
  meter(value: string, flag: string, tod: number): number {
    let n = this.put(value, 0);
    this.bytes[n++] = 59;
    if (flag.length > 0) n = this.put(flag, n);
    return this.end(tod, n);
  }

  /** `U1;I1;U2;I2;hh:mm:ss:mmm` with null as a blank field; returns the row's length. */
  supply(text: readonly (string | null)[], tod: number): number {
    let n = 0;
    for (let k = 0; k < 4; k++) {
      if (k > 0) this.bytes[n++] = 59;
      const t = text[k];
      if (t !== null && t !== undefined) n = this.put(t, n);
    }
    return this.end(tod, n);
  }
}

/** What a meter row holds for a reading the driver gave as `NaN` (over range, or no number): the text is kept with
 * the flag `Overrange` when it is a number below 9.9E+37, and left blank otherwise (`Overrange` for the meter's
 * 9.9E+37, `Invalid` for a reply that is no number). */
export function nanRow(text: string): { value: string; flag: string } {
  const t = text.trim();
  const v = t === '' ? Number.NaN : Number(t);
  if (v !== v) return { value: '', flag: 'Invalid' };
  return Math.abs(v) >= 9.9e37 ? { value: '', flag: 'Overrange' } : { value: t, flag: 'Overrange' };
}
