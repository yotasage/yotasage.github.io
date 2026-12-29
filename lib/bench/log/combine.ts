// M3 (D20, D73): the combined file. The data files of several instruments (every reading, the HMC format or plain
// CSV, as Instrument control writes them) become one plain CSV (D71) with a row every 0.2 to 60 s of the PC clock and
// a column per meter and quantity, four per supply (U1, I1, U2, I2). Pure: Blobs in, bytes out through `write`.
//
// Each cell is that instrument's latest row at or before the tick, as sent, never interpolated (D61, "the tool shows
// only what it knows"). It is blank when that row is older than the larger of the rate and 1.5 times the
// instrument's own reading period (the meter's ADC rate, the supply's poll interval, from the file's header), when
// the tick is after the last row of its file (a stop, a reload, a power cycle or a new setting ended the file, and
// the file does not say when: proposed, for the owner to confirm) until the next file's first row, when the field is
// no number (a meter's over range, an off supply channel) and before the instrument's first row. A row whose every
// cell is blank is not written (a night between two files is a jump in the time column, not thousands of empty rows).
// BL553: a file written "only when it changes" says so in its header (`# Rows:` of plain CSV, `#Logged By` of the
// HMC format, with the keep-alive seconds); there a row stands for that long more (`DataHead.keepMs`), since a
// steady reading writes no row until it changes or the keep-alive row is due. A lost link still blanks after it.
// L1: a file of one reading every x s says so in its header (`# Rows: one reading as sent every x s` of plain CSV,
// `#Logging Interval[s]` with `#Logged By;Instrument control, FETC? every x s` of the HMC format, and a supply's poll
// interval as before); its reading period is x, so a row stands 1.5 x (and the keep-alive more on change).
// BL557: an on-change file with a tolerance says it in the same line (`(tolerance … of the last row)`, plan.ts
// `TOLERANCE_RE`); the combined file's header repeats it for that instrument (its bounds do not change: a row still
// stands until the next).
//
// Times are the PC clock's, as the files have them: an HMC file's local time of day on its header's date with its
// `#UTC Offset` (constant in a file: the writer starts a new file when the offset changes), a day added when the time
// of day falls by more than 12 h (D40, D50, as lib/waveforms/hmcLog.ts reads it); plain CSV's local ISO time with
// its offset. A row earlier than the one before it in the same instrument is skipped (counted); a file whose first
// row is earlier than the last row of the instrument's file before it is refused (two files of one instrument that
// overlap in time).
//
// Streaming: each instrument's files are read in 1 MiB slices one after the other, so the inputs are never in
// memory whole (a night of logs is several MB per file); the output goes out in pieces of 256 kB. The work gives
// the event loop back every `sliceMs` of real time and reports its progress in input rows then.

import type { TimeZone } from '../../serial/logger/format';
import { settle } from '../clock';
import { adcPeriodMs } from '../drivers/hmc8012';
import { CsvRowWriter } from './csvFormat';
import { TOLERANCE_RE } from './plan';
import { EOL, LocalTime, logTime } from './hmcFormat';

/** The rates a combined file can have (D73): one row every 0.2, 0.5, 1, 2, 5, 10 or 60 s. */
export const COMBINE_RATES_MS: readonly number[] = [200, 500, 1000, 2000, 5000, 10_000, 60_000];
export const COMBINE_DEFAULT_MS = 1000;
/** At most this many files in one combined file. */
export const COMBINE_MAX_FILES = 64;

/** '' when `ms` is a rate a combined file can have, else the reason (English, as every worker message). */
export function combineRateRefusal(ms: unknown): string {
  return typeof ms === 'number' && COMBINE_RATES_MS.includes(ms) ? '' : 'A combined file has one row every 0.2, 0.5, 1, 2, 5, 10 or 60 s.';
}

/** A data file to combine. */
export interface CombineSource {
  name: string;
  blob: Blob;
  /** Its rows, for the progress (the journal's count). */
  rows: number;
  /** The visitor's name for the instrument ('' none, D65): in the column names and the header. */
  nickname?: string;
}

export interface CombineOptions {
  /** One row every this many ms of the PC clock (`COMBINE_RATES_MS`). */
  rateMs: number;
  /** The local zone the time column is written in. */
  zone: TimeZone;
  /** Takes a piece of the output (whole lines; the header first, with 0 rows). The bytes are used again after. */
  write(bytes: Uint8Array, rows: number): void;
  /** Input rows read so far of all (about every `sliceMs`, and once at the end with `done` = `total`). */
  progress?(done: number, total: number): void;
  /** True: stop (the promise rejects with "Stopped."). Asked about every `sliceMs` and after each read of an input
   * (BL538: a Cancel that comes while a short combine waits for its files stops it too). */
  stopped?(): boolean;
  /** Real ms, for the slices; default `performance.now()`. */
  now?(): number;
  /** Gives the event loop back; default a macrotask. */
  pause?(): Promise<void>;
  /** Default 15. */
  sliceMs?: number;
  /** A `# Made …` line's text, if any (`2026-12-16 09:30:00 UTC+01:00`). */
  made?: string;
}

export interface CombineResult {
  /** Rows written (no header), the names line's columns (Time first), bytes written in all. */
  rows: number;
  columns: string[];
  bytes: number;
  /** Input rows read; of them skipped (a time earlier than the row before, or a line that is no row). */
  inputRows: number;
  skipped: number;
  /** Unix ms of the first and last row written; null when none was. */
  first: number | null;
  last: number | null;
}

// --- the header of a data file ------------------------------------------------------------------------------------

/** What a data file's header says. */
export interface DataHead {
  model: string;
  serial: string;
  supply: boolean;
  format: 'hmc' | 'csv';
  /** The meter's quantity and unit (`DCV`, `V`); '' for a supply. */
  quantity: string;
  unit: string;
  /** Ms between the instrument's readings: the meter's ADC period, the supply's poll interval. */
  periodMs: number;
  /** Where that comes from, for the combined file's header (`ADC rate Slow`, `polled every 1 s`). */
  periodText: string;
  /** BL553: ms a row of an on-change file may stand before the next is due (the keep-alive interval its header
   * says); 0 for a file of every reading. */
  keepMs: number;
  /** BL557: the tolerance of an on-change file as its header says it (`0.001 in the column's unit + 0.1 %`, a supply's
   * `0.01 V and 0.005 A + 0.1 %`), absent for none. */
  tol?: string;
  /** HMC: the header's date as local midnight in ms (as if UTC) and the file's UTC offset in ms. */
  day: number;
  offsetMs: number;
  /** The byte the rows start at. */
  dataAt: number;
}

const RATE_WORD: Readonly<Record<string, string>> = { slow: 'SLOW', medium: 'MED', fast: 'FAST' };
const SUPPLY_HMC = 'U1[V];I1[A];U2[V];I2[A];Timestamp';
const SUPPLY_CSV = 'Time,U1 [V],I1 [A],U2 [V],I2 [A]';

function meterPeriod(name: string, word: string | undefined): { ms: number; text: string } {
  const rate = word === undefined ? undefined : RATE_WORD[word.toLowerCase()];
  if (rate === undefined) throw new Error(`${name} does not say the meter's ADC rate: its reading period is not known.`);
  return { ms: adcPeriodMs(rate), text: `ADC rate ${word}` };
}

function supplyPeriod(name: string, s: string | undefined): { ms: number; text: string } {
  const v = s === undefined ? Number.NaN : Number(s);
  if (!(v > 0 && v <= 3600)) throw new Error(`${name} does not say the supply's poll interval: its reading period is not known.`);
  return { ms: v * 1000, text: `polled every ${v} s` };
}

/** L1: the reading period of a file of one reading every `s` seconds. */
function intervalPeriod(name: string, s: string): { ms: number; text: string } {
  const v = Number(s);
  if (!(v > 0 && v <= 3600)) throw new Error(`${name} does not say the seconds between its readings: its reading period is not known.`);
  return { ms: v * 1000, text: `read every ${v} s` };
}

/** Reads the header of a data file from its first bytes (`b`); throws with the file's name and the reason. */
export function dataHead(name: string, b: Uint8Array): DataHead {
  const lines: string[] = [];
  let at = 0;
  let dataAt = -1;
  let column = '';
  const first = (): string => lines[0] ?? '';
  while (at < b.length && lines.length < 64) {
    let lf = b.indexOf(10, at);
    if (lf < 0) break;
    let e = lf;
    if (e > at && b[e - 1] === 13) e--;
    let line = '';
    for (let i = at; i < e; i++) line += String.fromCharCode(b[i]);
    at = lf + 1;
    lines.push(line);
    const f = first();
    const hmcMeter = f.startsWith('"Rohde&Schwarz ');
    if ((hmcMeter && /;Flag;Timestamp";?$/.test(line)) || (f.startsWith('#Device;') && line === SUPPLY_HMC) || (f.startsWith('# Rohde&Schwarz ') && line.startsWith('Time,'))) {
      column = line;
      dataAt = at;
      break;
    }
  }
  const f = first();
  const value = (re: RegExp): string | undefined => {
    for (const l of lines) {
      const m = re.exec(l);
      if (m) return m[1];
    }
    return undefined;
  };
  if (dataAt < 0) {
    if (!/^("Rohde&Schwarz |#Device;|# Rohde&Schwarz )/.test(f)) throw new Error(`${name} is not a data file of Instrument control.`);
    throw new Error(`${name} has no column line: it is not a whole data file of Instrument control.`);
  }
  const keep = value(/^(?:# Rows: (?:every|one) reading as sent.* differs from the row before|#Logged By;.*only when the reading changes).* at least every (\d+(?:\.\d+)?) s/);
  const keepMs = keep === undefined ? 0 : Number(keep) * 1000;
  let tolPart: { tol?: string } = {};
  if (keepMs > 0) {
    for (const l of lines) {
      const m = TOLERANCE_RE.exec(l);
      if (m !== null && (l.startsWith('# Rows: ') || l.startsWith('#Logged By;'))) {
        tolPart = { tol: m[1] !== undefined ? `${m[1]} in the column's unit + ${m[4]} %` : `${m[2]} V and ${m[3]} A + ${m[4]} %` };
        break;
      }
    }
  }
  if (f.startsWith('# Rohde&Schwarz ')) {
    const id = /^# Rohde&Schwarz (\S+); serial ([^;]+);/.exec(f);
    if (!id) throw new Error(`${name} does not say its instrument.`);
    const rows = value(/^# Rows: (.*)$/);
    if (rows === undefined || !(rows.startsWith('every reading') || rows.startsWith('one reading as sent every'))) {
      throw new Error(`${name} holds a mean over each interval: a combined file takes every reading; pick the instrument's file of every reading.`);
    }
    const supply = column === SUPPLY_CSV;
    if (supply) {
      const p = supplyPeriod(name, value(/^# Polled every ([\d.]+) s/));
      return { model: id[1], serial: id[2].trim(), supply, format: 'csv', quantity: '', unit: '', periodMs: p.ms, periodText: p.text, keepMs, ...tolPart, day: 0, offsetMs: 0, dataAt };
    }
    const col = /^Time,([^,\[]+?)(?: \[([^\],]*)\])?$/.exec(column);
    if (!col || /^U1 /.test(col[1])) throw new Error(`${name} has columns a combined file does not know (${column}).`);
    const every = /^one reading as sent every ([\d.]+) s/.exec(rows);
    const p = every !== null ? intervalPeriod(name, every[1]) : meterPeriod(name, value(/ADC rate: (\w+)/));
    return { model: id[1], serial: id[2].trim(), supply, format: 'csv', quantity: col[1], unit: col[2] ?? '', periodMs: p.ms, periodText: p.text, keepMs, ...tolPart, day: 0, offsetMs: 0, dataAt };
  }
  const supply = f.startsWith('#Device;');
  const model = supply ? f.slice(8).trim() : (/^"Rohde&Schwarz (\S+) /.exec(f)?.[1] ?? '');
  const serial = value(/^#Serial No\.;(.*)$/)?.trim() ?? '';
  const date = /^(\d{4})-(\d\d)-(\d\d)$/.exec((supply ? value(/^#Date;(.*)$/) : value(/^"Date:";\s*(.*)$/))?.trim() ?? '');
  const off = /^([+-])(\d\d):(\d\d)$/.exec(value(/^#UTC Offset;(.*)$/)?.trim() ?? '');
  if (!date || !off) throw new Error(`${name} does not say its date and UTC offset: its times cannot be placed.`);
  const day = Date.UTC(Number(date[1]), Number(date[2]) - 1, Number(date[3]));
  const offsetMs = (off[1] === '-' ? -1 : 1) * (Number(off[2]) * 60 + Number(off[3])) * 60_000;
  if (supply) {
    const p = supplyPeriod(name, value(/^#Logging Interval\[s\];([\d.]+)$/));
    return { model, serial, supply, format: 'hmc', quantity: '', unit: '', periodMs: p.ms, periodText: p.text, keepMs, ...tolPart, day, offsetMs, dataAt };
  }
  const col = /^"([^"\[;]+?)(?:\[([^\]]*)\])?;Flag;Timestamp";?$/.exec(column);
  if (!col) throw new Error(`${name} has a column line a combined file does not know (${column}).`);
  // L1: an interval file of the tool's own says its seconds (a meter's own log on its stick keeps the ADC rate).
  const iv = /^#Logged By;Instrument control, FETC\? every /.test(value(/^(#Logged By;.*)$/) ?? '') ? value(/^#Logging Interval\[s\];([\d.]+)$/) : undefined;
  const p = iv !== undefined ? intervalPeriod(name, iv) : meterPeriod(name, value(/^#ADC Rate;(.*)$/)?.trim());
  return { model, serial, supply, format: 'hmc', quantity: col[1], unit: col[2] ?? '', periodMs: p.ms, periodText: p.text, keepMs, ...tolPart, day, offsetMs, dataAt };
}

// --- rows ---------------------------------------------------------------------------------------------------------

const DAY_MS = 86_400_000;
const HALF_DAY_MS = 43_200_000;
const HEAD_BYTES = 64 << 10;
const CHUNK = 1 << 20;
const LONGEST_LINE = 64 << 10;
/** Bytes of a field kept (the writers write at most 40). */
const FIELD = 40;
const OUT_BYTES = 256 << 10;

const digit = (c: number): number => (c >= 48 && c <= 57 ? c - 48 : -100);
const d2 = (b: Uint8Array, i: number): number => digit(b[i]) * 10 + digit(b[i + 1]);

/** Where a row's time is read relative to: the file's day so far (HMC) or the last date seen (plain CSV). */
interface RowClock {
  head: DataHead;
  day: number;
  lastTod: number;
  dateKey: number;
  dateMs: number;
}

const rowClock = (head: DataHead): RowClock => ({ head, day: head.day, lastTod: -1, dateKey: -1, dateMs: 0 });

/** Reads the row in `b[s, e)` (no line end): its Unix ms, or NaN when it is no row; the fields' starts and lengths
 * go to `ns`/`nl` (length -1: blank or no number). */
function readRow(c: RowClock, b: Uint8Array, s: number, e: number, ns: Int32Array, nl: Int32Array): number {
  const h = c.head;
  const n = h.supply ? 4 : 1;
  let t: number;
  let fs: number;
  let fe: number;
  if (h.format === 'hmc') {
    // `…;hh:mm:ss:mmm`
    if (e - s < 13 || b[e - 13] !== 59 || b[e - 10] !== 58 || b[e - 7] !== 58 || b[e - 4] !== 58) return Number.NaN;
    const hh = d2(b, e - 12);
    const mm = d2(b, e - 9);
    const ss = d2(b, e - 6);
    const ms = digit(b[e - 3]) * 100 + d2(b, e - 2);
    if (!(hh >= 0 && hh < 24 && mm >= 0 && mm < 60 && ss >= 0 && ss < 60 && ms >= 0)) return Number.NaN;
    const tod = ((hh * 60 + mm) * 60 + ss) * 1000 + ms;
    if (c.lastTod >= 0 && tod + HALF_DAY_MS < c.lastTod) c.day += DAY_MS;
    c.lastTod = tod;
    t = c.day + tod - h.offsetMs;
    fs = s;
    fe = e - 13;
    if (!h.supply) {
      // `value;flag`: a value with a flag (Overrange, Invalid) is blank.
      let a = fs;
      while (a < fe && b[a] !== 59) a++;
      if (a >= fe) return Number.NaN;
      if (a + 1 < fe) {
        ns[0] = fs;
        nl[0] = -1;
        return t;
      }
      fe = a;
    }
  } else {
    // `yyyy-mm-ddThh:mm:ss.mmm+hh:mm`
    if (e - s < 29 || b[s + 4] !== 45 || b[s + 7] !== 45 || b[s + 10] !== 84 || b[s + 13] !== 58 || b[s + 16] !== 58 || b[s + 19] !== 46 || b[s + 26] !== 58) return Number.NaN;
    const sign = b[s + 23] === 43 ? 1 : b[s + 23] === 45 ? -1 : 0;
    const y = d2(b, s) * 100 + d2(b, s + 2);
    const mo = d2(b, s + 5);
    const d = d2(b, s + 8);
    const hh = d2(b, s + 11);
    const mm = d2(b, s + 14);
    const ss = d2(b, s + 17);
    const ms = digit(b[s + 20]) * 100 + d2(b, s + 21);
    const off = d2(b, s + 24) * 60 + d2(b, s + 27);
    if (!(sign !== 0 && y > 0 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && hh >= 0 && hh < 24 && mm >= 0 && mm < 60 && ss >= 0 && ss < 60 && ms >= 0 && off >= 0)) return Number.NaN;
    const key = (y * 100 + mo) * 100 + d;
    if (key !== c.dateKey) {
      c.dateKey = key;
      c.dateMs = Date.UTC(y, mo - 1, d);
    }
    t = c.dateMs + ((hh * 60 + mm) * 60 + ss) * 1000 + ms - sign * off * 60_000;
    if (s + 29 >= e || b[s + 29] !== 44) return Number.NaN;
    fs = s + 30;
    fe = e;
  }
  // The fields, `;` (HMC) or `,` (plain CSV) between them.
  const sep = h.format === 'hmc' ? 59 : 44;
  let a = fs;
  for (let k = 0; k < n; k++) {
    let z = a;
    while (z < fe && b[z] !== sep) z++;
    if (k < n - 1 ? z >= fe : z !== fe) return Number.NaN;
    number(b, a, z, k, ns, nl);
    a = z + 1;
  }
  return t;
}

/** The field `b[s, e)` without spaces when it reads as a number (`-5.77E+00`, `12`, `.5`), else blank. */
function number(b: Uint8Array, s: number, e: number, k: number, ns: Int32Array, nl: Int32Array): void {
  while (s < e && b[s] === 32) s++;
  while (e > s && b[e - 1] === 32) e--;
  ns[k] = s;
  nl[k] = -1;
  let i = s;
  if (i < e && (b[i] === 43 || b[i] === 45)) i++;
  let digits = 0;
  while (i < e && b[i] >= 48 && b[i] <= 57) {
    i++;
    digits++;
  }
  if (i < e && b[i] === 46) {
    i++;
    while (i < e && b[i] >= 48 && b[i] <= 57) {
      i++;
      digits++;
    }
  }
  if (digits === 0) return;
  if (i < e && (b[i] === 69 || b[i] === 101)) {
    i++;
    if (i < e && (b[i] === 43 || b[i] === 45)) i++;
    const d0 = i;
    while (i < e && b[i] >= 48 && b[i] <= 57) i++;
    if (i === d0) return;
  }
  if (i === e && e - s <= FIELD) nl[k] = e - s;
}

/** The first row's Unix ms of a file from its first bytes (Infinity when they hold none). */
function firstRow(head: DataHead, b: Uint8Array): number {
  const c = rowClock(head);
  const ns = new Int32Array(4);
  const nl = new Int32Array(4);
  let at = head.dataAt;
  while (at < b.length) {
    const lf = b.indexOf(10, at);
    if (lf < 0) break;
    const e = lf > at && b[lf - 1] === 13 ? lf - 1 : lf;
    const t = readRow(c, b, at, e, ns, nl);
    if (t === t) return t;
    at = lf + 1;
  }
  return Number.POSITIVE_INFINITY;
}

interface Part {
  src: CombineSource;
  head: DataHead;
  first: number;
}

/** The rows of one column group (a meter's quantity, or a supply), file after file, and its latest row. */
class Track {
  readonly parts: Part[] = [];
  readonly cols: number;
  label = '';
  // reading
  private fi = -1;
  private buf = new Uint8Array(CHUNK + 4096);
  private pos = 0;
  private end = 0;
  private read = 0;
  private size = 0;
  private clock: RowClock | null = null;
  private lastT = Number.NEGATIVE_INFINITY;
  private fileRows = 0;
  private readonly ns = new Int32Array(4);
  private readonly nl = new Int32Array(4);
  /** The next row is read (its time, file and fields), or none is left (`nextT` Infinity, `nextFile` -1). */
  ready = false;
  nextT = Number.POSITIVE_INFINITY;
  nextFile = -1;
  // the latest row taken
  curT = Number.NEGATIVE_INFINITY;
  curFile = -1;
  curP = 0;
  /** BL553: the latest row's file's keep-alive interval (0: every reading). */
  curKeep = 0;
  readonly cell: Uint8Array;
  readonly clen: Int32Array;
  taken = 0;
  skipped = 0;

  constructor(readonly key: string, readonly supply: boolean) {
    this.cols = supply ? 4 : 1;
    this.cell = new Uint8Array(this.cols * FIELD);
    this.clen = new Int32Array(this.cols).fill(-1);
  }

  get head(): DataHead {
    return this.parts[0].head;
  }

  /** Reads until the next row is known (or none is left). */
  async fill(): Promise<void> {
    for (;;) {
      if (this.fi >= 0 && this.parse()) {
        this.ready = true;
        return;
      }
      if (this.fi >= 0) {
        if (this.read < this.size) {
          await this.more();
          continue;
        }
      }
      if (this.fi + 1 >= this.parts.length) {
        this.ready = true;
        this.nextT = Number.POSITIVE_INFINITY;
        this.nextFile = -1;
        return;
      }
      this.open(this.fi + 1);
    }
  }

  /** Makes the next row the latest, and reads the one after it if its bytes are here. */
  take(): void {
    this.curT = this.nextT;
    this.curFile = this.nextFile;
    const head = this.parts[this.curFile].head;
    this.curP = head.periodMs;
    this.curKeep = head.keepMs;
    const { buf, ns, nl, cell, clen } = this;
    for (let k = 0; k < this.cols; k++) {
      const n = nl[k];
      clen[k] = n;
      if (n > 0) cell.set(buf.subarray(ns[k], ns[k] + n), k * FIELD);
    }
    this.taken++;
    this.ready = this.parse();
  }

  /** Whether the latest row stands at tick `t` (D73). */
  validAt(t: number, rateMs: number): boolean {
    if (this.curFile < 0) return false;
    const age = t - this.curT;
    if (this.nextFile !== this.curFile) return age === 0;
    const p = 1.5 * this.curP + this.curKeep;
    return age <= (rateMs > p ? rateMs : p);
  }

  private open(k: number): void {
    const part = this.parts[k];
    this.fi = k;
    this.clock = rowClock(part.head);
    this.read = part.head.dataAt;
    this.size = part.src.blob.size;
    this.pos = 0;
    this.end = 0;
    this.fileRows = 0;
  }

  private async more(): Promise<void> {
    const keep = this.end - this.pos;
    if (keep > LONGEST_LINE) throw new Error(`${this.parts[this.fi].src.name} has a line longer than 64 kB: it is not a data file of Instrument control.`);
    const n = Math.min(CHUNK, this.size - this.read);
    if (keep + n > this.buf.length) {
      const grown = new Uint8Array(keep + n + 4096);
      grown.set(this.buf.subarray(this.pos, this.end));
      this.buf = grown;
    } else if (keep > 0) this.buf.copyWithin(0, this.pos, this.end);
    const src = this.parts[this.fi].src;
    const bytes = new Uint8Array(await src.blob.slice(this.read, this.read + n).arrayBuffer());
    this.buf.set(bytes, keep);
    this.read += bytes.length;
    if (bytes.length < n) this.size = this.read; // the file got shorter (deleted): what was read is all
    this.pos = 0;
    this.end = keep + bytes.length;
  }

  /** Reads the next row from the bytes here; false when its line is not whole yet or the file has no more. */
  private parse(): boolean {
    const b = this.buf;
    const end = this.end;
    const last = this.read >= this.size;
    const c = this.clock as RowClock;
    let at = this.pos;
    while (at < end) {
      let lf = b.indexOf(10, at);
      let next: number;
      if (lf < 0 || lf >= end) {
        if (!last) break;
        lf = end;
        next = end;
      } else next = lf + 1;
      const e = lf > at && b[lf - 1] === 13 ? lf - 1 : lf;
      if (e > at) {
        const t = readRow(c, b, at, e, this.ns, this.nl);
        if (t !== t) this.skipped++;
        else if (t < this.lastT) {
          if (this.fileRows === 0) {
            const before = this.parts[this.fi - 1]?.src.name ?? '';
            throw new Error(`${before} and ${this.parts[this.fi].src.name} of ${this.key.split('|')[0]} overlap in time: combine them one at a time.`);
          }
          this.skipped++;
        } else {
          this.lastT = t;
          this.fileRows++;
          this.nextT = t;
          this.nextFile = this.fi;
          this.pos = next;
          return true;
        }
      }
      at = next;
    }
    this.pos = at;
    return false;
  }
}

// --- the combined file --------------------------------------------------------------------------------------------

/** Header text: one line, no comma, quote, bracket or semicolon. */
const plain = (s: string): string => s.replace(/[\r\n\t,;"\[\]]+/g, ' ').replace(/ {2,}/g, ' ').trim();
const seconds = (ms: number): string => `${ms / 1000} s`;

/** Combines `sources` (see the file's head); rejects with the reason (English) when a file cannot be combined. */
export async function combineFiles(sources: readonly CombineSource[], o: CombineOptions): Promise<CombineResult> {
  const why = combineRateRefusal(o.rateMs);
  if (why !== '') throw new Error(why);
  if (sources.length === 0) throw new Error('Pick at least one data file.');
  const rate = o.rateMs;
  const now = o.now ?? (() => performance.now());
  const pause = o.pause ?? settle;
  const sliceMs = o.sliceMs ?? 15;

  // The headers and each file's first row; the files of one meter quantity or one supply form a track.
  const tracks = new Map<string, Track>();
  const nick = new Map<string, string>();
  let total = 0;
  for (const src of sources) {
    const bytes = new Uint8Array(await src.blob.slice(0, HEAD_BYTES).arrayBuffer());
    const head = dataHead(src.name, bytes);
    const inst = `${head.model}:${head.serial}`;
    const key = head.supply ? inst : `${inst}|${head.quantity}|${head.unit}`;
    let tr = tracks.get(key);
    if (tr === undefined) tracks.set(key, (tr = new Track(key, head.supply)));
    else if (tr.supply !== head.supply) throw new Error(`${src.name} is of another kind of instrument than the files of ${inst} before it.`);
    tr.parts.push({ src, head, first: firstRow(head, bytes) });
    if (!nick.has(inst) || src.nickname) nick.set(inst, plain(src.nickname ?? ''));
    total += src.rows > 0 ? src.rows : 0;
  }
  const list = [...tracks.values()];
  for (const tr of list) tr.parts.sort((a, b) => a.first - b.first);
  list.sort((a, b) => Number(a.supply) - Number(b.supply) || (a.head.serial < b.head.serial ? -1 : a.head.serial > b.head.serial ? 1 : 0) || (a.key < b.key ? -1 : 1));

  // Labels: the nickname, or model and serial; a nickname two instruments share gets the serial too.
  const labelOf = (h: DataHead): string => nick.get(`${h.model}:${h.serial}`) || `${plain(h.model)} ${plain(h.serial)}`;
  const uses = new Map<string, Set<string>>();
  for (const tr of list) {
    const l = labelOf(tr.head);
    if (!uses.has(l)) uses.set(l, new Set());
    (uses.get(l) as Set<string>).add(`${tr.head.model}:${tr.head.serial}`);
  }
  const columns = ['Time'];
  const lines = [`# Combined by Instrument control: one row every ${seconds(rate)} of the PC clock from ${sources.length} file${sources.length === 1 ? '' : 's'}${o.made ? `; made ${plain(o.made)}` : ''}`];
  lines.push(
    `# Each cell is the instrument's latest reading at or before the row's time as sent and never interpolated. It is blank when that reading is older than the larger of ${seconds(rate)} and 1.5 times the instrument's reading period; after the last row of a file (a stop or a reload or a power cycle or a new setting ended it) until the next file's first row; when it is no number (over range) and for an off supply channel. No row where every cell is blank.`,
  );
  for (const tr of list) {
    const h = tr.head;
    let l = labelOf(h);
    if ((uses.get(l) as Set<string>).size > 1) l = `${l} ${plain(h.serial)}`;
    tr.label = l;
    const names = h.supply ? ['U1 [V]', 'I1 [A]', 'U2 [V]', 'I2 [A]'] : [`${plain(h.quantity)}${h.unit ? ` [${plain(h.unit)}]` : ''}`];
    for (const n of names) columns.push(`${l} ${n}`);
    const periods = [...new Set(tr.parts.map((p) => `${p.head.periodText} (a reading every ${seconds(p.head.periodMs)}${p.head.keepMs > 0 ? `; a row only when it changed${p.head.tol !== undefined ? ` by more than ${plain(p.head.tol)} of the last row` : ''} and at least every ${seconds(p.head.keepMs)} so a row stands ${seconds(p.head.keepMs)} more` : ''})`))].join(' then ');
    const nn = nick.get(`${h.model}:${h.serial}`);
    lines.push(
      `# ${h.supply ? `${l} U1 I1 U2 I2` : `${l} ${plain(h.quantity)}`}: Rohde&Schwarz ${plain(h.model)} serial ${plain(h.serial)}${nn ? ` nickname ${nn}` : ''}; ${periods}; files ${tr.parts.map((p) => plain(p.src.name)).join(' ')}`,
    );
  }
  lines.push(columns.join(','), '');
  const headText = lines.join(EOL);
  const headBytes = new TextEncoder().encode(headText);
  o.write(headBytes, 0);
  let bytes = headBytes.length;

  // The ticks, on whole multiples of the rate of the PC clock.
  const n = list.length;
  const valid = new Uint8Array(n);
  const out = new Uint8Array(OUT_BYTES);
  let cols = 0;
  for (const tr of list) cols += tr.cols;
  const rowMax = 29 + cols * (FIELD + 1) + 2;
  const w = new CsvRowWriter();
  const local = new LocalTime(logTime({ stamp: 0, wall: 0 }, o.zone));
  let pos = 0;
  let pending = 0;
  let rows = 0;
  let first: number | null = null;
  let last: number | null = null;
  let sliceAt = now();
  let iter = 0;
  const done = (): number => {
    let d = 0;
    for (const tr of list) d += tr.taken + tr.skipped;
    return d;
  };
  for (const tr of list) await tr.fill();
  if (o.stopped?.()) throw new Error('Stopped.');
  let lo = Number.POSITIVE_INFINITY;
  for (const tr of list) if (tr.nextT < lo) lo = tr.nextT;
  let t = lo === Number.POSITIVE_INFINITY ? 0 : Math.ceil(lo / rate) * rate;
  while (lo !== Number.POSITIVE_INFINITY) {
    let any = false;
    for (let i = 0; i < n; i++) {
      const tr = list[i];
      for (;;) {
        if (!tr.ready) {
          await tr.fill();
          if (o.stopped?.()) throw new Error('Stopped.');
        }
        if (tr.nextT > t) break;
        tr.take();
      }
      let v = 0;
      if (tr.validAt(t, rate)) for (let k = 0; k < tr.cols; k++) if (tr.clen[k] > 0) v = 1;
      valid[i] = v;
      if (v) any = true;
    }
    if (any) {
      local.at(t);
      w.time(local);
      out.set(w.bytes.subarray(0, 29), pos);
      pos += 29;
      for (let i = 0; i < n; i++) {
        const tr = list[i];
        const v = valid[i] === 1;
        for (let k = 0; k < tr.cols; k++) {
          out[pos++] = 44;
          const len = tr.clen[k];
          if (v && len > 0) {
            out.set(tr.cell.subarray(k * FIELD, k * FIELD + len), pos);
            pos += len;
          }
        }
      }
      out[pos++] = 13;
      out[pos++] = 10;
      pending++;
      rows++;
      if (first === null) first = t;
      last = t;
      if (pos + rowMax > OUT_BYTES) {
        o.write(out.subarray(0, pos), pending);
        bytes += pos;
        pos = 0;
        pending = 0;
      }
      t += rate;
    } else {
      // Nothing stands at this tick: nothing can before the next row of some instrument comes.
      lo = Number.POSITIVE_INFINITY;
      for (const tr of list) if (tr.nextT < lo) lo = tr.nextT;
      if (lo === Number.POSITIVE_INFINITY) break;
      const at = Math.ceil(lo / rate) * rate;
      t = at > t ? at : t + rate;
    }
    if ((++iter & 255) === 0 && now() - sliceAt >= sliceMs) {
      o.progress?.(done(), total);
      if (o.stopped?.()) throw new Error('Stopped.');
      await pause();
      sliceAt = now();
    }
  }
  if (pos > 0) {
    o.write(out.subarray(0, pos), pending);
    bytes += pos;
  }
  const read = done();
  o.progress?.(read, read > total ? read : total);
  let skipped = 0;
  for (const tr of list) skipped += tr.skipped;
  return { rows, columns, bytes, inputRows: read, skipped, first, last };
}
