// D71: plain CSV, for a mean per interval (the HMC format has one value column) and, when the visitor picks it, for
// every reading. Comma-separated, `#` lines first (instrument, settings, rate: the plotter and the INL & DNL
// analyser skip them), one header line of names with units in brackets (`DCV mean [V]`, which the plotter's
// `inferUnitFromName` reads), then rows. The first column is the local time with its UTC offset and milliseconds,
// `2026-12-15T09:30:00.040+01:00` (isoLocal of lib/serial/logger/format.ts), so a file needs no date line and
// midnight and daylight saving need nothing special. An off supply channel, a reading that is no number and a
// value without a reading in the interval are blank, never 0 (D52, D61). Lines end in CR LF, as the HMC files.

import type { SensorSetup } from '../drivers/hmc8012sensor';
import { EOL, meterColumn, type LocalTime } from './hmcFormat';
import type { LogRate } from './plan';

const RATE_NAME: Readonly<Record<string, string>> = { SLOW: 'Slow', MED: 'Medium', FAST: 'Fast' };
/** A header value: one line, no comma or quote (a `#` line holds no field, but spreadsheets split it all the same). */
const plain = (s: string): string => s.replace(/[\r\n\t,;"]+/g, ' ').trim() || '------';
const onOff = (b: boolean): string => (b ? 'on' : 'off');

/** What each row is, as a `#` line. `keepS` > 0: only rows that differ (BL553; L1 for every mode). combine.ts reads
 * the keep-alive seconds back from "at least every", and an interval's seconds from "one reading as sent every".
 * BL557: `tol` the tolerance's words after "differs from the row before" (` (tolerance … of the last row)`, read back
 * with plan.ts `TOLERANCE_RE`), '' for the exact compare. */
function rateLine(rate: LogRate, keepS: number, tol: string): string {
  const same = keepS > 0 ? '; a value stands until the next row' : '';
  if (rate.kind === 'every') {
    return keepS > 0 ? `# Rows: every reading as sent that differs from the row before${tol}; one at least every ${keepS} s while it stays the same${same}` : '# Rows: every reading as sent';
  }
  if (rate.kind === 'interval') {
    const chg = keepS > 0 ? `; only when it differs from the row before${tol}; one at least every ${keepS} s while it stays the same${same}` : '';
    return `# Rows: one reading as sent every ${rate.intervalS} s (the instrument is asked once an interval: an instantaneous reading and not a mean)${chg}`;
  }
  const chg = keepS > 0 ? `; only when the mean min and max differ from the row before${tol}; one at least every ${keepS} s while they stay the same${same}` : '';
  return `# Rows: the mean min and max of the readings in each ${rate.intervalS} s of the PC clock and their count; stamped at the start of the interval; none for an interval without a reading${chg}`;
}

/** How the instrument was read, for the `# Logged by` line (L1: an interval says its seconds). */
const readWords = (query: string, rate: LogRate): string => `${query} ${rate.kind === 'interval' ? `every ${rate.intervalS} s` : 'polled'}`;

export interface CsvMeterHeader {
  serial: string;
  firmware: string;
  func: string;
  range: number | null;
  autoRange: boolean | null;
  rate: string;
  nullOn: boolean | null;
  nullValue: number | null;
  trigMode: string;
  /** BL566a (D-S5): SENS's set-up: said in the settings line, its unit on the column. */
  sensor?: SensorSetup | null;
}

/** The header of a meter's plain CSV file up to and with the names line. `keepS` > 0 (BL553, L1): rows only when they
 * change, and one at least that often; `tol` (BL557) the tolerance's words, as `rateLine`. */
export function csvMeterHeader(h: CsvMeterHeader, rate: LogRate, local: LocalTime, keepS = 0, tol = ''): string {
  const col = meterColumn(h.func, h.sensor);
  const unit = col.unit ? ` [${col.unit}]` : '';
  const settings = [`# Function: ${col.name}`];
  if (h.sensor) settings.push(`sensor: ${plain(h.sensor.pt)}`, `connection: ${h.sensor.wires}W`, `unit: ${col.unit}`);
  if (h.range !== null && h.range === h.range) settings.push(`range${unit}: ${h.range}`);
  if (h.autoRange !== null) settings.push(`auto range: ${onOff(h.autoRange)}`);
  settings.push(`ADC rate: ${RATE_NAME[h.rate.toUpperCase()] ?? plain(h.rate)}`);
  if (h.nullOn !== null) settings.push(`null: ${onOff(h.nullOn)}`);
  if (h.nullValue !== null && h.nullValue === h.nullValue) settings.push(`null value${unit}: ${h.nullValue}`);
  settings.push(`trigger: ${plain(h.trigMode)}`);
  const names = rate.kind !== 'mean' ? `Time,${col.name}${unit}` : `Time,${col.name} mean${unit},${col.name} min${unit},${col.name} max${unit},count`;
  return [
    `# Rohde&Schwarz HMC8012; serial ${plain(h.serial)}; firmware ${plain(h.firmware)}`,
    settings.join('; '),
    rateLine(rate, keepS, keepS > 0 ? tol : ''),
    `# Logged by Instrument control (${readWords('FETC?', rate)}; PC clock); started ${local.date()} ${local.clock()} UTC${local.offset()}`,
    names,
    '',
  ].join(EOL);
}

export interface CsvSupplyHeader {
  model: string;
  serial: string;
  firmware: string;
  intervalS: number;
}

const SUPPLY_NAMES: readonly [string, string][] = [['U1', 'V'], ['I1', 'A'], ['U2', 'V'], ['I2', 'A']];

/** The header of a supply's plain CSV file up to and with the names line. `intervalS`: the seconds between polls
 * (L1: an interval plan's seconds). */
export function csvSupplyHeader(h: CsvSupplyHeader, rate: LogRate, local: LocalTime, keepS = 0, tol = ''): string {
  const names = ['Time'];
  for (const [n, u] of SUPPLY_NAMES) {
    if (rate.kind !== 'mean') names.push(`${n} [${u}]`);
    else names.push(`${n} mean [${u}]`, `${n} min [${u}]`, `${n} max [${u}]`);
  }
  if (rate.kind === 'mean') names.push('count');
  return [
    `# Rohde&Schwarz ${plain(h.model)}; serial ${plain(h.serial)}; firmware ${plain(h.firmware)}`,
    `# Polled every ${h.intervalS} s; an off channel is blank; no rows while every output is off`,
    rateLine(rate, keepS, keepS > 0 ? tol : ''),
    `# Logged by Instrument control (${readWords('MEAS', rate)}; PC clock); started ${local.date()} ${local.clock()} UTC${local.offset()}`,
    names.join(','),
    '',
  ].join(EOL);
}

const MAX_FIELD = 40;
const DAY_MS = 86_400_000;

/** Builds plain CSV rows in one buffer used again for every row: `bytes.subarray(0, n)` is the row. The time is
 * written from a `LocalTime` that `at` was just called on; the date and the offset are kept as bytes until they
 * change, so a row allocates nothing. */
export class CsvRowWriter {
  readonly bytes = new Uint8Array(1024);
  private day = Number.NaN;
  private zone = Number.NaN;
  private readonly date = new Uint8Array(10);
  private readonly off = new Uint8Array(6);

  /** `yyyy-mm-ddThh:mm:ss.mmm+hh:mm` at 0; returns 29. */
  time(local: LocalTime): number {
    const b = this.bytes;
    if (local.day !== this.day) {
      this.day = local.day;
      const d = new Date(local.day * DAY_MS);
      ascii(this.date, 0, `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`);
    }
    if (local.zoneMin !== this.zone) {
      this.zone = local.zoneMin;
      const a = Math.abs(local.zoneMin);
      ascii(this.off, 0, `${local.zoneMin < 0 ? '-' : '+'}${p2(Math.floor(a / 60))}:${p2(a % 60)}`);
    }
    b.set(this.date, 0);
    const tod = local.tod;
    const h = (tod / 3_600_000) | 0;
    let r = tod - h * 3_600_000;
    const m = (r / 60_000) | 0;
    r -= m * 60_000;
    const s = (r / 1000) | 0;
    const ms = r - s * 1000;
    b[10] = 84; // T
    b[11] = 48 + ((h / 10) | 0);
    b[12] = 48 + (h % 10);
    b[13] = 58;
    b[14] = 48 + ((m / 10) | 0);
    b[15] = 48 + (m % 10);
    b[16] = 58;
    b[17] = 48 + ((s / 10) | 0);
    b[18] = 48 + (s % 10);
    b[19] = 46;
    b[20] = 48 + ((ms / 100) | 0);
    b[21] = 48 + (((ms / 10) | 0) % 10);
    b[22] = 48 + (ms % 10);
    b.set(this.off, 23);
    return 29;
  }

  /** `,<text>`: a number as sent (printable ASCII; a comma, quote, semicolon or anything else becomes `?`; at most
   * 40 characters), or `,` alone for null. */
  field(text: string | null, at: number): number {
    const b = this.bytes;
    b[at++] = 44;
    if (text === null) return at;
    const n = text.length < MAX_FIELD ? text.length : MAX_FIELD;
    for (let i = 0; i < n; i++) {
      const c = text.charCodeAt(i);
      b[at++] = c > 32 && c < 127 && c !== 44 && c !== 34 && c !== 59 ? c : 63;
    }
    return at;
  }

  /** Text that is ASCII already (fields built here), as it is. */
  raw(text: string, at: number): number {
    return ascii(this.bytes, at, text);
  }

  /** CR LF; returns the row's length. */
  end(at: number): number {
    this.bytes[at] = 13;
    this.bytes[at + 1] = 10;
    return at + 2;
  }

  /** A meter row of every reading: the time and the reply, blank when it is no number. */
  meter(local: LocalTime, text: string | null): number {
    return this.end(this.field(text, this.time(local)));
  }

  /** A supply row of every reading: the time, U1, I1, U2, I2 as sent, an off channel (or one that is no number)
   * blank. */
  supply(local: LocalTime, text: readonly (string | null)[]): number {
    let at = this.time(local);
    for (let k = 0; k < 4; k++) {
      const t = text[k];
      at = this.field(t !== null && t !== undefined && isNumber(t) ? t : null, at);
    }
    return this.end(at);
  }
}

/** A reply that reads as a number (`Number` gives one and it is not blank). */
export const isNumber = (t: string): boolean => t.length > 0 && Number(t) === Number(t) && t.trim().length > 0;

const p2 = (n: number): string => (n < 10 ? `0${n}` : `${n}`);

function ascii(b: Uint8Array, at: number, s: string): number {
  for (let i = 0; i < s.length; i++) b[at++] = s.charCodeAt(i) & 0x7f;
  return at;
}
