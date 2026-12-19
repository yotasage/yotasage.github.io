/**
 * Logging files of the Rohde & Schwarz HMC8012 multimeter and the HMC8041/8042/8043 power supplies (notes-N1d §3.5,
 * §3.6, tests T4 and T5; step N1d-4). Both write a header block, a column line and `;`-separated rows ending in a
 * `hh:mm:ss:mmm` timestamp (milliseconds after a colon, no date):
 *
 * - HMC8012: first line `Rohde&Schwarz HMC8012 -Log-File`, then `Date: …`, `Start Time: …`, `#Key: value`,
 *   `#Key;value` and `#Key -----` lines, the column line `"DCV[V];ACV[V];Flag;Timestamp"` (quoted or not) and rows
 *   with a decimal comma or point; `Flag` is blank, `clipped` (the manual), `Overrange ` or `Clipped ` (the owner's
 *   HMC8012, with a number in the value field: the reading is kept and each flag text becomes a digital channel of its
 *   own, 1 where flagged). The owner's files (N1d-6) quote the title, the `"Key:"; value` lines and the column line,
 *   which ends in `";`, and pad `"Actual Count:";140074        ;`.
 * - HMC804x: `#Device;R&S®HMC8043`, `#Format;LOG`, `#Date;2000-01-01`, … `#Key[unit];value` per channel, the column
 *   line `U1[V];I1[A];…;Timestamp`.
 *
 * Every header line becomes a field of the dataset's `sourceInfo` (unit from `[…]` in the key); the instrument from the
 * title or `#Device`, serial and firmware from `#Serial No.` and `#Version`. Timestamps are read as clock time: X is
 * seconds after the first row, a time more than 12 h before the previous one means midnight passed, and with a date in
 * the header the first row's local date and time is the dataset's `timeOrigin` (X4), so the X axis shows clock times.
 * Without a date X stays seconds after the first row. Tolerant of what the owner's files may do differently (TXT,
 * notes-N1d §7): separator `;`, tab or `,`; decimal comma or point; quotes around names; columns in any order and
 * extra ones (any column not `Timestamp` or `Flag…` is a value); no `Timestamp` column (X from the logging interval);
 * a separator ending each line; `#` lines after the header kept as fields. Read line by line in one linear pass
 * (`HmcReader`), streamed in slices through `ColumnSink` (`streamHmcLog`) or from a whole text (`parseHmcLog`).
 */

import { checkCount, checkHeader, checkValues, waveformLimits, type StoragePrecision } from './limits';
import { type InstrumentInfo, type SourceField, sourceField, sourceInfo } from './sourceInfo';
import { type ColumnArray, ColumnSink } from './stream/columns';
import type { ImportIssue, SkippedLines, StreamedRead } from './stream/csv';
import { type ByteSource, eachChunk, LineSplitter, type StreamControl, Ticker } from './stream/source';
import { basenameNoExt, type DigitalTrack, estimateSampleRate, makeWaveformId, type ParseOptions, type WaveformChannel, type WaveformDataset } from './types';

/** T4: the HMC8012's title line. */
const T4 = /^Rohde\s*&\s*Schwarz\s+HMC\s*80\d\d\b[^\n]*Log/i;
/** T5: `#Device;…HMC80xx` (the `®` may be one byte, two or a replacement character) and a `#Format;LOG` line. */
const T5_DEVICE = /^#\s*Device\s*[;:\t,]\s*[^\n]*HMC\s*80\d\d/i;
const T5_FORMAT = /^#\s*Format\s*[;:\t,]\s*LOG\b/im;
const MODEL = /HMC\s*(80\d\d)/i;
const DAY_MS = 86_400_000;
const HALF_DAY_MS = DAY_MS / 2;
/** Fields kept from the header (the record's own fields come first; `sourceInfo` caps the total at 64). */
const MAX_HEADER_FIELDS = 52;
/** Flag texts given a digital channel of their own; any further text shares one channel `Other flags` (bit 7). */
const MAX_FLAG_TEXTS = 7;
const OTHER_FLAG_BIT = 7;
const TIME_RE = /^\s*(\d{1,2}):(\d{2}):(\d{2})(?:([:.,])(\d{1,9}))?\s*$/;
const QUOTES = /^["'“”„«»]+|["'“”„«»]+$/g;
const unquote = (s: string) => s.trim().replace(QUOTES, '').trim();

/** Whether `head` (the start of a text) is an HMC8012 or HMC804x logging file (tests T4, T5). */
export function isHmcLog(head: string): boolean {
  const s = head.charCodeAt(0) === 0xfeff ? head.slice(1) : head;
  const nl = s.indexOf('\n');
  const first = (nl < 0 ? s : s.slice(0, nl)).trim();
  if (T4.test(unquote(first))) return true;
  return T5_DEVICE.test(first) && T5_FORMAT.test(s.slice(0, 8192));
}

/** Milliseconds after midnight of `hh:mm:ss:mmm` (also `hh:mm:ss`, `.fff` or `,fff` as a fraction); NaN otherwise. */
export function hmcTimeMs(s: string): number {
  if (s.length === 12 && s.charCodeAt(2) === 58 && s.charCodeAt(5) === 58 && s.charCodeAt(8) === 58) {
    const a = s.charCodeAt(0) - 48, b = s.charCodeAt(1) - 48, c = s.charCodeAt(3) - 48, d = s.charCodeAt(4) - 48;
    const e = s.charCodeAt(6) - 48, f = s.charCodeAt(7) - 48, g = s.charCodeAt(9) - 48, h = s.charCodeAt(10) - 48, i = s.charCodeAt(11) - 48;
    if (a >>> 0 < 10 && b >>> 0 < 10 && c >>> 0 < 10 && d >>> 0 < 10 && e >>> 0 < 10 && f >>> 0 < 10 && g >>> 0 < 10 && h >>> 0 < 10 && i >>> 0 < 10) {
      const hh = a * 10 + b, mm = c * 10 + d, ss = e * 10 + f;
      if (hh < 24 && mm < 60 && ss < 61) return ((hh * 60 + mm) * 60 + ss) * 1000 + g * 100 + h * 10 + i;
      return Number.NaN;
    }
  }
  const m = TIME_RE.exec(s);
  if (!m) return Number.NaN;
  const hh = +m[1], mm = +m[2], ss = +m[3];
  if (hh > 23 || mm > 59 || ss > 60) return Number.NaN;
  // After a colon the digits count milliseconds (the HMC's own form); after `.` or `,` they are a fraction.
  const frac = m[5] ? (m[4] === ':' ? (m[5].length <= 3 ? +m[5] : Number.NaN) : Number(`0.${m[5]}`) * 1000) : 0;
  return ((hh * 60 + mm) * 60 + ss) * 1000 + frac;
}

/** `yyyy-mm-dd` (spaces allowed, as the manual's PDF prints it), `yyyy/mm/dd` or `dd.mm.yyyy`; null otherwise. */
function parseDate(s: string): [number, number, number] | null {
  const t = s.replace(/\s+/g, '');
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(t);
  let y: number, mo: number, d: number;
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else {
    m = /^(\d{1,2})[.-](\d{1,2})[.-](\d{4})$/.exec(t);
    if (!m) return null;
    [d, mo, y] = [+m[1], +m[2], +m[3]];
  }
  const dt = new Date(y, mo - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d ? [y, mo, d] : null;
}

/** `Logging Interval[s]` → name and unit; `Ohm` becomes `Ω`, and Instrument control's `degC`/`degF` `°C`/`°F`. */
function nameUnit(raw: string): { name: string; unit: string } {
  const m = /^(.*?)\s*\[([^\]]*)\]\s*$/.exec(raw);
  if (!m) return { name: raw.trim(), unit: '' };
  let unit = m[2].trim();
  if (/^ohm$/i.test(unit)) unit = 'Ω';
  else if (/^deg[CF]$/.test(unit)) unit = `°${unit.charAt(3)}`;
  return { name: m[1].trim() || raw.trim(), unit };
}

/** A header line as key, value and unit; null for a title or section line without a value. */
function headerField(line: string): SourceField | null {
  const s = line.replace(/^#+/, '').trim();
  if (!s) return null;
  let key: string, value: string;
  const semi = s.search(/[;\t]/);
  let m: RegExpExecArray | null;
  if (semi >= 0) {
    // `#Mode;Unlimited`, and the owner's HMC8012: `"Date:"; 2026-12-05`, `"Actual Count:";140074        ;`.
    key = unquote(s.slice(0, semi)).replace(/\s*:$/, '');
    value = s.slice(semi + 1).replace(/[;\t\s]+$/, '').replace(/\s*[;\t]+\s*/g, ', ');
  } else {
    const u = unquote(s);
    if ((m = /^([^:]+?):\s*(.*)$/.exec(u))) {
      key = m[1];
      value = m[2];
    } else if ((m = /^([^,]+),(.*)$/.exec(u))) {
      // A comma-separated log (the TXT form is not documented).
      key = m[1];
      value = m[2].replace(/,+$/, '');
    } else if ((m = /^(.*\S)\s+(-{2,}|\S+)$/.exec(u))) {
      key = m[1];
      value = m[2];
    } else return null;
  }
  value = unquote(value);
  if (!value || !key) return null;
  const nu = nameUnit(key);
  return sourceField(nu.name, value, nu.unit);
}

const sepOf = (line: string): string | null => (line.indexOf(';') >= 0 ? ';' : line.indexOf('\t') >= 0 ? '\t' : line.indexOf(',') >= 0 ? ',' : null);
const NAME_FIELD = /^[A-Za-zÀ-ɏ][^]*$/;

interface Column {
  index: number;
  name: string;
  unit: string;
}

/** Reads an HMC log line by line: the header up to the column line, then the rows into a `ColumnSink`. */
export class HmcReader {
  private inHeader = true;
  private headerBytes = 0;
  private readonly header: string[] = [];
  private readonly trailer: string[] = [];
  private title = '';
  sep = ';';
  names: string[] = [];
  values: Column[] = [];
  private tsCol = -1;
  private flagCols: number[] = [];
  private need = 0;
  sink: ColumnSink | null = null;
  /** Rows a flag marked (any flag column not blank); their readings are kept. */
  flagged = 0;
  /** The flag texts in the order first seen (trimmed), each with its rows; bit k of `flags[row]` is text k. */
  readonly flagTexts: string[] = [];
  readonly flagCounts: number[] = [];
  private otherFlags = 0;
  private flags = new Uint8Array(0);
  /** Value fields that are not numbers (gaps). */
  unreadable = 0;
  /** Steps back in time of less than 12 h (kept as they are) and midnights passed. */
  backSteps = 0;
  days = 0;
  sawComma = false;
  private tod0 = Number.NaN;
  private prevTod = Number.NaN;
  private dayMs = 0;
  private interval = Number.NaN;
  private dataLine = 0;
  readonly skipped: SkippedLines = { malformed: 0, empty: 0, first: null };

  constructor(private readonly precision: StoragePrecision, private readonly totalBytes: number) {}

  line(raw: string, lineNo: number): void {
    let l = raw.charCodeAt(raw.length - 1) === 13 ? raw.slice(0, -1) : raw;
    if (this.inHeader) {
      if (lineNo === 1 && l.charCodeAt(0) === 0xfeff) l = l.slice(1);
      this.headerLine(l, lineNo);
      return;
    }
    if (l.length === 0) return;
    const c0 = l.charCodeAt(0);
    if (c0 === 35 /* # */) {
      if (this.trailer.length < 16) this.trailer.push(l);
      return;
    }
    this.data(l, lineNo);
  }

  private headerLine(l: string, lineNo: number): void {
    this.headerBytes += l.length + 1;
    checkHeader(this.headerBytes, waveformLimits().maxTextHeaderBytes);
    const t = l.trim();
    if (!t) return;
    if (lineNo === 1 && T4.test(unquote(t))) {
      this.title = unquote(t);
      return;
    }
    if (t[0] !== '#') {
      const u = unquote(t);
      const sep = sepOf(u);
      if (sep) {
        const parts = u.split(sep).map(unquote);
        while (parts.length > 1 && parts[parts.length - 1] === '') parts.pop();
        const isColumns = parts.length >= 2 && (parts.some((p) => /^time\s*stamp$/i.test(p)) || parts.every((p) => NAME_FIELD.test(p) && !/:\s/.test(p)));
        if (isColumns) return this.columns(parts, sep);
        if (/^[\s\d.,;:eE+-]+$/.test(u)) throw new Error(`HMC log: line ${lineNo} holds data before any column line ("${u.slice(0, 40)}").`);
      }
    }
    if (this.header.length < 4096) this.header.push(t);
  }

  private columns(parts: string[], sep: string): void {
    this.sep = sep;
    this.names = parts;
    checkCount('channels', parts.length, waveformLimits().maxChannels);
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (/^time\s*stamp$/i.test(p)) {
        if (this.tsCol < 0) this.tsCol = i;
      } else if (/^flag/i.test(p)) this.flagCols.push(i);
      else this.values.push({ index: i, ...nameUnit(p || `col_${i + 1}`) });
    }
    if (this.values.length === 0) throw new Error('HMC log: the column line names no measured values.');
    this.need = 1 + Math.max(this.tsCol, ...this.flagCols, ...this.values.map((v) => v.index));
    const f = this.field('Logging Interval');
    if (f) this.interval = Number(f.value.replace(',', '.'));
    // The rows are about the column line's length; the header's counts are not trusted with an allocation.
    const per = Math.max(8, parts.join(sep).length);
    const estimate = Math.ceil(Math.max(0, this.totalBytes - this.headerBytes) / per) + 64;
    this.sink = new ColumnSink(this.values.length, this.precision, estimate, this.values.length + 1);
    this.inHeader = false;
  }

  private field(key: string): SourceField | null {
    const want = key.toLowerCase();
    for (const h of this.header) {
      const f = headerField(h);
      if (f && f.key.toLowerCase() === want) return f;
    }
    return null;
  }

  private issue(l: string, lineNo: number, problem: 'columns' | 'number', found: number): void {
    if (problem === 'columns') this.skipped.malformed++;
    else this.skipped.empty++;
    if (this.skipped.first) return;
    const excerpt = l.length > 80 ? `${l.slice(0, 77)}...` : l;
    const what = problem === 'columns' ? `the line has ${found} of ${this.need} fields.` : `no timestamp or value on this line could be read ("${excerpt}").`;
    const issue: ImportIssue = { line: lineNo, column: problem === 'columns' ? found + 1 : 1, excerpt, problem, expected: this.need, found, decimalComma: false, fixes: [], message: `Line ${lineNo}: ${what}` };
    this.skipped.first = issue;
  }

  private data(l: string, lineNo: number): void {
    const f = l.split(this.sep);
    if (f.length < this.need) return this.issue(l, lineNo, 'columns', f.length);
    const s = this.sink as ColumnSink;
    let x: number;
    if (this.tsCol >= 0) {
      const tod = hmcTimeMs(f[this.tsCol]);
      if (!(tod - tod === 0)) return this.issue(l, lineNo, 'number', f.length);
      if (this.tod0 !== this.tod0) this.tod0 = this.prevTod = tod;
      else if (tod < this.prevTod) {
        if (this.prevTod - tod > HALF_DAY_MS) {
          this.dayMs += DAY_MS;
          this.days++;
        } else this.backSteps++;
      }
      this.prevTod = tod;
      x = (this.dayMs + tod - this.tod0) / 1000;
    } else x = this.interval > 0 ? this.dataLine * this.interval : this.dataLine;
    const r = s.rows;
    let bits = 0;
    for (let k = 0; k < this.flagCols.length; k++) {
      const raw = f[this.flagCols[k]];
      // Nearly every row's flag is empty or one space: skipped without trimming.
      if (raw.length === 0 || (raw.length === 1 && raw.charCodeAt(0) === 32)) continue;
      const t = raw.trim();
      if (t === '' || t === '-') continue;
      bits |= this.flagBit(t.length > 32 ? t.slice(0, 32) : t);
    }
    if (r >= s.capacity) s.reserve(r + 1);
    const ch = s.channels;
    const vals = this.values;
    const comma = this.sep !== ',';
    let any = false;
    for (let k = 0; k < vals.length; k++) {
      let t = f[vals[k].index];
      if (comma && t.indexOf(',') >= 0) {
        t = t.replace(',', '.');
        this.sawComma = true;
      }
      let v = Number(t);
      if (v - v !== 0 || (v === 0 && t.trim() === '')) {
        v = Number.NaN;
        this.unreadable++;
      } else any = true;
      ch[k][r] = v;
    }
    if (!any && bits === 0) {
      this.unreadable -= vals.length;
      return this.issue(l, lineNo, 'number', f.length);
    }
    if (bits !== 0) {
      if (this.flags.length < s.capacity) {
        const grown = new Uint8Array(s.capacity);
        grown.set(this.flags);
        this.flags = grown;
      }
      this.flags[r] = bits;
      this.flagged++;
      for (let b = 0; b < MAX_FLAG_TEXTS; b++) if (bits & (1 << b)) this.flagCounts[b]++;
      if (bits & (1 << OTHER_FLAG_BIT)) this.otherFlags++;
    }
    s.x[r] = x;
    s.rows = r + 1;
    this.dataLine++;
  }

  /** The bit of a flag text (a new text takes the next one; past `MAX_FLAG_TEXTS` they share `OTHER_FLAG_BIT`). */
  private flagBit(t: string): number {
    let i = this.flagTexts.indexOf(t);
    if (i < 0) {
      if (this.flagTexts.length >= MAX_FLAG_TEXTS) return 1 << OTHER_FLAG_BIT;
      i = this.flagTexts.push(t) - 1;
      this.flagCounts.push(0);
    }
    return 1 << i;
  }

  /** One digital channel per flag text (1 on the rows it marks), named after the text, beside the readings. */
  private flagChannels(x: Float64Array, runLabel: string, taken: string[]): WaveformChannel[] {
    const n = x.length;
    const out: WaveformChannel[] = [];
    const list = this.flagTexts.map((t, b) => ({ name: t, bit: b }));
    if (this.otherFlags > 0) list.push({ name: 'Other flags', bit: OTHER_FLAG_BIT });
    // The flag columns count against the byte cap with the readings (the sink counted only those).
    checkValues(n, 1 + this.values.length + list.length);
    for (const { name: text, bit } of list) {
      const mask = 1 << bit;
      const flags = this.flags;
      const fl = flags.length;
      const values = new Float64Array(n);
      const times: number[] = [];
      const vals: string[] = [];
      let prev = -1;
      for (let i = 0; i < n; i++) {
        const v = i < fl && flags[i] & mask ? 1 : 0;
        if (v !== prev) {
          times.push(x[i]);
          vals.push(v ? '1' : '0');
          prev = v;
        }
        values[i] = v;
      }
      let name = text;
      if (taken.includes(name)) name = `${text} flag`;
      taken.push(name);
      const digital: DigitalTrack = { times: Float64Array.from(times), values: vals, width: 1, scope: runLabel, radix: 'bin' };
      out.push({ id: makeWaveformId('ch', `${runLabel}:flag:${name}`), name, unit: 'bit', kind: 'digital', values, digital, group: runLabel });
    }
    return out;
  }

  /** The dataset from the finished columns. */
  dataset(arrays: { x: Float64Array; channels: ColumnArray[] }, filename: string, options: ParseOptions): WaveformDataset {
    const n = arrays.x.length;
    const runLabel = options.runLabel || basenameNoExt(filename);
    const fields: SourceField[] = [];
    const head: SourceField[] = [];
    let device = this.title;
    let serial = '';
    let firmware = '';
    let date: [number, number, number] | null = null;
    let actual = Number.NaN;
    for (const h of [...this.header, ...this.trailer]) {
      const f = headerField(h);
      if (!f) continue;
      const k = f.key.toLowerCase();
      if (k === 'device') device = f.value;
      else if (k === 'serial no.' || k === 'serial no' || k === 'serial number') serial = /no serial/i.test(f.value) ? '' : f.value;
      else if (k === 'version' || k === 'firmware') firmware = f.value;
      else if (k === 'date' && !date) date = parseDate(f.value);
      else if (k === 'actual count') actual = Number(f.value);
      if (head.length < MAX_HEADER_FIELDS) head.push(f);
    }
    const model = MODEL.exec(device)?.[1];
    const instrument: InstrumentInfo = { vendor: 'Rohde & Schwarz', model: model ? `HMC${model}` : 'HMC', serial, firmware };
    const dmm = model === '8012';
    let timeOrigin: number | null = null;
    if (date && this.tod0 === this.tod0) {
      const t = this.tod0;
      timeOrigin = new Date(date[0], date[1] - 1, date[2], Math.floor(t / 3_600_000), Math.floor(t / 60_000) % 60, Math.floor(t / 1000) % 60, t % 1000).getTime() / 1000;
    }
    const sepName = this.sep === ';' ? 'semicolon' : this.sep === '\t' ? 'tab' : 'comma';
    fields.push(
      sourceField('Layout', dmm ? 'R&S HMC8012 log' : 'R&S HMC804x log'),
      sourceField('Separator', sepName),
      sourceField('Decimal mark', this.sawComma ? 'comma' : 'point'),
      sourceField('Column names', this.names.join(', ')),
      sourceField('Rows', n),
    );
    if (dmm) fields.push(sourceField('Functions', this.values.map((v) => v.name).join(', ')));
    if (this.tsCol < 0) fields.push(sourceField('Time column', this.interval > 0 ? 'none: X from the logging interval' : 'none: X is the row number'));
    else if (timeOrigin !== null) fields.push(sourceField('Time origin', new Date(timeOrigin * 1000).toISOString()));
    else fields.push(sourceField('Time column', 'time of day, no date in the header'));
    const flagList = this.flagTexts.map((t, b) => `${t} ${this.flagCounts[b]}`);
    if (this.otherFlags > 0) flagList.push(`Other flags ${this.otherFlags}`);
    if (this.flagged > 0) fields.push(sourceField('Flagged rows', `${this.flagged} (${flagList.join(', ')})`));
    fields.push(...head);

    const warnings: string[] = [];
    if (this.skipped.malformed > 0) warnings.push(`Skipped ${this.skipped.malformed} line(s) with fewer than ${this.need} fields.`);
    if (this.skipped.empty > 0) warnings.push(`Skipped ${this.skipped.empty} line(s) without a readable timestamp or value.`);
    if (this.flagged > 0) warnings.push(`${this.flagged} row(s) are flagged (${flagList.join(', ')}); their readings are kept and each flag is a digital channel, 1 where flagged.`);
    if (this.unreadable > 0) warnings.push(`${this.unreadable} value field(s) were not numbers and are shown as gaps.`);
    if (this.backSteps > 0) warnings.push(`The time steps back ${this.backSteps} time(s) by less than 12 hours; those rows are kept where they are.`);
    if (Number.isFinite(actual) && actual !== n) warnings.push(`The header says ${actual} value(s) were logged; ${n} row(s) were read.`);

    const x = arrays.x;
    const channels: WaveformChannel[] = this.values.map((v, k) => ({
      id: makeWaveformId('ch', `${runLabel}:${v.name}:${v.index}`),
      name: v.name,
      unit: v.unit,
      kind: 'analog' as const,
      values: arrays.channels[k] as Float64Array,
      group: runLabel,
    }));
    if (this.flagged > 0) channels.push(...this.flagChannels(x, runLabel, this.values.map((v) => v.name)));
    const xUnit = this.tsCol < 0 && !(this.interval > 0) ? '' : 's';
    return {
      id: options.id || makeWaveformId('ds', `${filename}:${n}`),
      name: filename,
      runLabel,
      format: this.sep === '\t' ? 'tsv' : 'csv',
      x,
      xName: xUnit ? 'Time' : 'Row',
      xUnit,
      sampleRateHz: xUnit ? estimateSampleRate(x, 's') : undefined,
      ...(timeOrigin !== null ? { timeOrigin } : {}),
      channels,
      warnings,
      sourceInfo: sourceInfo('rsHmcLog', fields, { instrument }),
    };
  }

  /** Checks that the read found a column line and two rows. */
  check(): ColumnSink {
    if (this.inHeader || !this.sink) throw new Error('HMC log: no column line (such as "U1[V];I1[A];Timestamp") after the header.');
    if (this.sink.rows < 2) throw new Error('HMC log: fewer than 2 rows could be read.');
    return this.sink;
  }
}

/** Reads an HMC log from a whole text (pasted text and `parseWaveformText`). */
export function parseHmcLog(text: string, filename: string, options: ParseOptions = {}): WaveformDataset {
  const r = new HmcReader('f64', text.length);
  let pos = 0;
  let no = 1;
  const len = text.length;
  while (pos <= len) {
    let e = text.indexOf('\n', pos);
    if (e < 0) e = len;
    r.line(text.slice(pos, e), no++);
    pos = e + 1;
  }
  return r.dataset(r.check().finish(), filename, options);
}

/** Reads an HMC log as it arrives, in slices (`control`), the rows straight into the columns. */
export async function streamHmcLog(source: ByteSource, filename: string, options: { runLabel?: string; precision?: StoragePrecision }, control: StreamControl = {}): Promise<StreamedRead> {
  const ticker = new Ticker(control);
  const r = new HmcReader(options.precision ?? 'f64', source.size);
  const decoder = new TextDecoder();
  const splitter = new LineSplitter();
  const onLine = (t: string, n: number) => r.line(t, n);
  const PIECE = 1 << 16;
  let lastRows = 0;
  await eachChunk(source, 0, ticker, control, () => r.sink?.rows ?? 0, async (bytes, _o, last) => {
    const text = decoder.decode(bytes, { stream: !last });
    for (let i = 0; i < text.length || (last && i === 0); i += PIECE) {
      const end = Math.min(text.length, i + PIECE);
      splitter.push(text.slice(i, end), last && end >= text.length, onLine);
      if (r.sink && r.sink.rows !== lastRows) {
        lastRows = r.sink.rows;
        control.onRows?.(r.sink);
      }
      await ticker.tick();
    }
  });
  const sink = r.check();
  control.onRows?.(sink);
  const arrays = await sink.finishSliced(ticker);
  ticker.end();
  return { ds: r.dataset(arrays, filename, { runLabel: options.runLabel }), skipped: r.skipped };
}
