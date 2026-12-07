/**
 * The streaming CSV/TSV/whitespace reader (P4a): the rules of `parseDelimitedText` (comment and empty lines dropped,
 * delimiter, decimal comma and header from the first 12 lines, rows with too few columns skipped, rows without a
 * number dropped) applied to lines as they arrive, writing samples straight into `ColumnSink`. Lines are numbered as in
 * the file. With `badLines: 'error'` the first unreadable line stops the read with an `ImportLineError` (D29: line,
 * column, the text, what looks wrong and the fixes that may help); with `'skip'` (the whole-file reader's way) they
 * are counted and the first is kept for the page.
 */

import { checkCount, checkHeader, waveformLimits, type StoragePrecision } from '../limits';
import { detectDelimiter, parseNumericToken, splitDelimitedLine } from '../loaders';
import { basenameNoExt, estimateSampleRate, inferUnitFromName, makeWaveformId, type ParseOptions, type WaveformDataset, type WaveformFormat } from '../types';
import { parseTimestampMs, TimestampColumn, timestampKind } from '../timestamp';
import { sourceField, sourceInfo, type SourceField } from '../sourceInfo';
import { type ColumnArray, ColumnSink } from './columns';
import { type ByteSource, eachChunk, LineSplitter, type StreamControl, Ticker } from './source';

export type Delimiter = '\t' | ';' | ',' | 'ws';
const DELIMITER_NAMES: Record<Delimiter, string> = { '\t': 'tab', ';': 'semicolon', ',': 'comma', ws: 'spaces' };
export type BadLinePolicy = 'skip' | 'error';
/**
 * Fixes the page can offer for an import issue (ux.md §5); each maps to a reader option, see `fixOptions`.
 * `raw-samples` (N1b-1, a `FormatError`) needs the settings of the card's form (`StreamOptions.raw`).
 */
export type ImportFixId = 'skip-bad-lines' | 'decimal-comma' | 'delimiter-semicolon' | 'delimiter-tab' | 'delimiter-comma' | 'raw-samples';

export interface ImportIssue {
  /** 1-based line in the file (comment and empty lines counted). */
  line: number;
  /** 1-based column (field) where it goes wrong; one past the last field when fields are missing. */
  column: number;
  /** The field's text, or the start of the line when a field is missing (at most 80 characters). */
  excerpt: string;
  /** `columns`: fewer fields than the header; `number`: no field of the line reads as a number. */
  problem: 'columns' | 'number';
  expected: number;
  found: number;
  /** Whether the field looks like a number with a decimal comma. */
  decimalComma: boolean;
  fixes: ImportFixId[];
  message: string;
}

/** A line that cannot be read, with `badLines: 'error'`. `code` and `params` travel as a limit error's do. */
export class ImportLineError extends Error {
  readonly code = 'importLine';
  readonly issue: ImportIssue;
  readonly params: Record<string, string>;
  constructor(issue: ImportIssue) {
    super(issue.message);
    this.name = 'ImportLineError';
    this.issue = issue;
    this.params = {
      line: String(issue.line),
      column: String(issue.column),
      excerpt: issue.excerpt,
      problem: issue.problem,
      expected: String(issue.expected),
      found: String(issue.found),
      fixes: issue.fixes.join(','),
    };
  }
}

/** The reader options a fix sets. */
export function fixOptions(fix: ImportFixId): Partial<DelimitedStreamOptions> {
  switch (fix) {
    case 'skip-bad-lines': return { badLines: 'skip' };
    case 'decimal-comma': return { decimalComma: true };
    case 'delimiter-semicolon': return { delimiter: ';' };
    case 'delimiter-tab': return { delimiter: '\t' };
    case 'delimiter-comma': return { delimiter: ',' };
    case 'raw-samples': return {};
  }
}

export interface DelimitedStreamOptions extends ParseOptions {
  /** The delimiter instead of the one detected. */
  delimiter?: Delimiter;
  /** `skip` (default, as the whole-file reader) or `error`. */
  badLines?: BadLinePolicy;
  precision?: StoragePrecision;
}

/** Skipped lines of a streamed read: too few fields (`malformed`, the warning's count) and without a number. */
export interface SkippedLines {
  malformed: number;
  empty: number;
  first: ImportIssue | null;
}

/** A dataset whose analog channels may already be 32-bit (`fromWaveformDataset` keeps them as they are). */
export interface StreamedRead {
  ds: WaveformDataset;
  skipped: SkippedLines;
}

const PROBE_LINES = 12;
const DECIMAL_COMMA = /^[+-]?(?:\d+,\d*|,\d+)(?:[eE][+-]?\d+)?$/;
const ALT: [Delimiter, ImportFixId][] = [[';', 'delimiter-semicolon'], ['\t', 'delimiter-tab'], [',', 'delimiter-comma']];

/** A field as `parseNumericToken` reads it, without its regular expressions for plain numbers. */
function fieldNumber(f: string, dc: boolean): number {
  if (dc && f.indexOf(',') >= 0) return parseNumericToken(f, true);
  const d = Number(f);
  if (d - d === 0) return d === 0 && f.trim() === '' ? NaN : d;
  return parseNumericToken(f, dc);
}

function cut(s: string): string {
  return s.length > 80 ? `${s.slice(0, 77)}...` : s;
}

class DelimitedReader {
  private readonly probe: { text: string; line: number }[] = [];
  private started = false;
  sep: Delimiter = ',';
  private dc = false;
  get decimalComma(): boolean {
    return this.dc;
  }
  cols = 0;
  headers: string[] = [];
  private numericCol: boolean[] = [];
  /** The first column read as timestamps (X4, F44), when it holds dates or times of day. */
  ts: TimestampColumn | null = null;
  /** The line number of the header line, null without one (O1c: the dataset info). */
  headerLine: number | null = null;
  private scratch = new Float64Array(0);
  sink: ColumnSink | null = null;
  filtered = 0;
  readonly skipped: SkippedLines = { malformed: 0, empty: 0, first: null };

  constructor(private readonly opts: DelimitedStreamOptions, private readonly totalBytes: number) {}

  /** One line of the file. */
  line(raw: string, lineNo: number): void {
    const l = raw.trim();
    if (l.length === 0) return;
    const c0 = l.charCodeAt(0);
    if (c0 === 35 /* # */ || c0 === 37 /* % */ || (c0 === 47 && l.startsWith('//'))) return;
    this.filtered++;
    if (this.started) this.data(l, lineNo);
    else {
      this.probe.push({ text: l, line: lineNo });
      if (this.probe.length >= PROBE_LINES) this.start();
    }
  }

  /** Decides delimiter, decimal comma, header and columns from the probe lines, then reads them. */
  start(): void {
    if (this.started) return;
    this.started = true;
    const lines = this.probe.map((p) => p.text);
    if (lines.length < 2) return;
    const detected = detectDelimiter(lines);
    const sep = this.opts.delimiter ?? detected.sep;
    const autoDc = this.opts.delimiter === undefined ? detected.decimalComma : (sep === '\t' || sep === ';') && lines.some((l) => /\d,\d/.test(l));
    this.sep = sep;
    this.dc = this.opts.decimalComma ?? autoDc;
    const firstTokens = splitDelimitedLine(lines[0], sep);
    const numericInFirst = firstTokens.filter((t) => Number.isFinite(parseNumericToken(t, this.dc))).length;
    const hasHeader = numericInFirst < Math.max(1, Math.ceil(firstTokens.length * 0.6));
    const data = hasHeader ? this.probe.slice(1) : this.probe;
    const cols = hasHeader ? firstTokens.length : splitDelimitedLine(data[0].text, sep).length;
    const lim = waveformLimits();
    if (hasHeader) checkHeader(lines[0].length, lim.maxTextHeaderBytes);
    this.headerLine = hasHeader ? this.probe[0].line : null;
    checkCount('channels', cols, lim.maxChannels);
    this.cols = cols;
    this.headers = hasHeader
      ? firstTokens.map((h, i) => h.replace(/^["']|["']$/g, '').trim() || `col_${i}`)
      : Array.from({ length: cols }, (_, i) => (i === 0 && cols > 1 ? 'x' : `ch_${i + 1}`));
    this.numericCol = new Array<boolean>(cols).fill(false);
    for (const d of data) {
      const parts = splitDelimitedLine(d.text, sep);
      for (let c = 0; c < cols && c < parts.length; c++) if (Number.isFinite(parseNumericToken(parts[c], this.dc))) this.numericCol[c] = true;
    }
    if (cols > 1 && data.length > 0 && !this.numericCol[0]) {
      const kind = timestampKind(splitDelimitedLine(data[0].text, sep)[0] ?? '');
      if (kind) {
        this.ts = new TimestampColumn(kind);
        this.numericCol[0] = true;
      }
    }
    this.scratch = new Float64Array(cols);
    let chars = 0;
    for (const d of data) chars += d.text.length + 1;
    const estimate = data.length > 0 && this.totalBytes > 0 ? Math.ceil((this.totalBytes / Math.max(1, chars / data.length)) * 1.05) + 64 : 1024;
    this.sink = new ColumnSink(cols === 1 ? 1 : cols - 1, this.opts.precision ?? 'f64', estimate, cols);
    for (const d of data) this.data(d.text, d.line);
    this.probe.length = 0;
  }

  private data(l: string, lineNo: number): void {
    const cols = this.cols;
    const vals = this.scratch;
    const sep = this.sep;
    const dc = this.dc;
    let count = 0;
    const ts = this.ts;
    if (sep !== 'ws' && l.indexOf('"') < 0) {
      let pos = 0;
      if (ts) {
        const e = l.indexOf(sep);
        vals[count++] = ts.read(e < 0 ? l : l.slice(0, e));
        pos = e < 0 ? l.length + 1 : e + 1;
      }
      while (count < cols && pos <= l.length) {
        const e = l.indexOf(sep, pos);
        vals[count++] = fieldNumber(e < 0 ? l.slice(pos) : l.slice(pos, e), dc);
        if (e < 0) break;
        pos = e + 1;
      }
    } else {
      const parts = splitDelimitedLine(l, sep);
      count = Math.min(parts.length, cols);
      for (let c = 0; c < count; c++) vals[c] = c === 0 && ts ? ts.read(parts[0]) : parseNumericToken(parts[c], dc);
    }
    if (count < cols) return this.bad(l, lineNo, 'columns');
    // A timestamp alone carries nothing: with a timestamp X, some value must read (else a missing decimal-comma
    // setting would pass as empty rows).
    let any = false;
    for (let c = ts ? 1 : 0; c < cols; c++) {
      if (vals[c] - vals[c] === 0) {
        any = true;
        break;
      }
    }
    if (!any) return this.bad(l, lineNo, 'number');
    const s = this.sink as ColumnSink;
    const r = s.rows;
    if (r >= s.capacity) s.reserve(r + 1);
    const ch = s.channels;
    if (cols === 1) {
      s.x[r] = r;
      ch[0][r] = vals[0];
    } else {
      s.x[r] = vals[0];
      for (let c = 1; c < cols; c++) ch[c - 1][r] = vals[c];
    }
    s.rows = r + 1;
  }

  private bad(l: string, lineNo: number, problem: 'columns' | 'number'): void {
    if (problem === 'columns') this.skipped.malformed++;
    else this.skipped.empty++;
    if (this.skipped.first !== null && this.opts.badLines !== 'error') return;
    const issue = this.issue(l, lineNo, problem);
    if (this.opts.badLines === 'error') throw new ImportLineError(issue);
    this.skipped.first = issue;
  }

  issue(l: string, lineNo: number, problem: 'columns' | 'number'): ImportIssue {
    const parts = splitDelimitedLine(l, this.sep);
    const expected = this.cols;
    let column = -1;
    let excerpt = '';
    let looksDc = false;
    for (let c = 0; c < parts.length && c < expected; c++) {
      if (Number.isFinite(parseNumericToken(parts[c], this.dc)) || parts[c] === '') continue;
      if (c === 0 && this.ts && Number.isFinite(parseTimestampMs(parts[0]))) continue;
      const dcHere = !this.dc && DECIMAL_COMMA.test(parts[c].trim());
      if (column < 0 || (dcHere && !looksDc)) {
        if (problem === 'columns' && !this.numericCol[c] && !dcHere) continue;
        column = c + 1;
        excerpt = cut(parts[c]);
        looksDc = dcHere;
      }
      if (looksDc) break;
    }
    if (column < 0) {
      column = Math.min(parts.length, expected) + 1;
      excerpt = cut(l);
    }
    const fixes: ImportFixId[] = [];
    if (looksDc) fixes.push('decimal-comma');
    if (problem === 'columns') for (const [alt, fix] of ALT) if (alt !== this.sep && splitDelimitedLine(l, alt).length >= expected) fixes.push(fix);
    fixes.push('skip-bad-lines');
    const found = parts.length;
    const what =
      problem === 'columns'
        ? column <= found
          ? `"${excerpt}" is not a number, and the line has ${found} of ${expected} columns.`
          : `the line has ${found} of ${expected} columns.`
        : looksDc
          ? `"${excerpt}" looks like a number with a decimal comma.`
          : `no value on this line reads as a number ("${excerpt}").`;
    return { line: lineNo, column, excerpt, problem, expected, found, decimalComma: looksDc, fixes, message: `Line ${lineNo}, column ${column}: ${what}` };
  }
}

/** Reads a delimited text file from `source` as it arrives. Equal to `parseDelimitedText` on the decoded text. */
export async function streamDelimited(source: ByteSource, filename: string, opts: DelimitedStreamOptions, control: StreamControl = {}): Promise<StreamedRead> {
  const ticker = new Ticker(control);
  const reader = new DelimitedReader(opts, source.size);
  const decoder = new TextDecoder();
  const splitter = new LineSplitter();
  const onLine = (t: string, n: number) => reader.line(t, n);
  let lastRows = 0;
  const rows = () => reader.sink?.rows ?? 0;
  await eachChunk(source, 0, ticker, control, rows, async (bytes, _o, last) => {
    const text = decoder.decode(bytes, { stream: !last });
    // Lines in pieces of about 64 KiB of text, pausing between pieces when the slice is due.
    const PIECE = 1 << 16;
    for (let i = 0; i < text.length || (last && i === 0); i += PIECE) {
      const end = Math.min(text.length, i + PIECE);
      splitter.push(text.slice(i, end), last && end >= text.length, onLine);
      // The pyramids advance after every piece, so their work counts in the slice it belongs to.
      if (reader.sink && reader.sink.rows !== lastRows) {
        lastRows = reader.sink.rows;
        control.onRows?.(reader.sink);
      }
      await ticker.tick();
    }
  });
  reader.start();
  if (reader.filtered < 2) throw new Error('Tabular file needs at least 2 non-empty rows.');
  const sink = reader.sink as ColumnSink;
  if (sink.rows < 2) throw new Error('Could not parse at least 2 valid numeric data rows.');
  control.onRows?.(sink);
  const arrays = await sink.finishSliced(ticker);
  ticker.end();
  return { ds: delimitedDataset(reader, sink, arrays, filename, opts), skipped: reader.skipped };
}

function delimitedDataset(reader: DelimitedReader, sink: ColumnSink, arrays: { x: Float64Array; channels: ColumnArray[] }, filename: string, options: ParseOptions): WaveformDataset {
  const { headers, cols, sep } = reader;
  const warnings: string[] = [];
  if (reader.skipped.malformed > 0) warnings.push(`Skipped ${reader.skipped.malformed} malformed row(s).`);
  const n = sink.rows;
  const runLabel = options.runLabel || basenameNoExt(filename);
  const singleCol = cols === 1;
  const x = arrays.x;
  let xName = 'Sample';
  let xUnit = '';
  if (!singleCol) {
    const xInfo = inferUnitFromName(headers[0]);
    xName = xInfo.cleanName || (reader.ts ? 'Time' : 'X');
    xUnit = reader.ts ? 's' : xInfo.unit;
  }
  const timeOrigin = reader.ts?.origin ?? null;
  const startCol = singleCol ? 0 : 1;
  const channels = arrays.channels.map((values, k) => {
    const c = k + startCol;
    const info = inferUnitFromName(headers[c]);
    return {
      id: makeWaveformId('ch', `${runLabel}:${info.cleanName}:${c}`),
      name: info.cleanName || `ch_${c}`,
      unit: info.unit,
      kind: 'analog' as const,
      values: values as Float64Array,
      group: runLabel,
    };
  });
  const format: WaveformFormat = sep === '\t' ? 'tsv' : 'csv';
  const fields: SourceField[] = [
    sourceField('Delimiter', DELIMITER_NAMES[sep]),
    sourceField('Decimal comma', reader.decimalComma ? 'yes' : 'no'),
    sourceField('Header line', reader.headerLine ?? 'none'),
    sourceField('Columns', cols),
  ];
  if (reader.headerLine !== null) fields.push(sourceField('Column names', headers.join(', ')));
  if (reader.ts) fields.push(sourceField('Time column', reader.ts.kind === 'date' ? 'date and time' : 'time of day'));
  if (timeOrigin !== null) fields.push(sourceField('Time origin', new Date(timeOrigin * 1000).toISOString()));
  const isFreq = xUnit.toLowerCase() === 'hz' || xName.toLowerCase().includes('freq');
  return {
    id: options.id || makeWaveformId('ds', `${filename}:${n}`),
    name: filename,
    runLabel,
    format,
    x,
    xName,
    xUnit,
    xLogDefault: isFreq,
    sampleRateHz: isFreq ? undefined : estimateSampleRate(x, xUnit),
    ...(timeOrigin !== null ? { timeOrigin } : {}),
    channels,
    warnings,
    sourceInfo: sourceInfo('delimited', fields),
  };
}
