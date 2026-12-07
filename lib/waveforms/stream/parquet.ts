/**
 * Apache Parquet files as a dataset (N1c-3; docs/plotter/notes-N1c.md). The footer and the pages are decoded by
 * hyparquet (MIT) and, for compressed files, hyparquet-compressors (MIT; zstd by fzstd, Snappy by hysnappy, both MIT),
 * each loaded with `await import` only when a Parquet file is read, so neither is in a page's first load.
 *
 * - The file is read in place: an `AsyncBuffer` over the `ByteSource` hands hyparquet the byte ranges it asks for, and
 *   the columns are read one row group and one column at a time (one column chunk in memory besides the arrays kept).
 * - Columns: flat integer, float, double, decimal and half-float columns are analog channels; booleans are digital;
 *   time-of-day columns are analog in seconds. X is the first timestamp or date column (INT96, the TIMESTAMP logical
 *   type in ms, µs or ns, the old TIMESTAMP_MILLIS/MICROS and DATE), from its first value as `timeOrigin` (zoned
 *   timestamps as UTC, local ones and dates as local time), else a numeric column named `t`, `time` or `timestamp`,
 *   else the row number. Rows whose X is null are left out; other nulls are gaps (NaN). Text, binary, nested, list
 *   and map columns, encrypted columns and columns compressed with a codec neither package has (LZO) are listed as
 *   not read; when nothing readable is left, the file is refused naming the reason.
 * - Caps before any allocation: rows and values (`ColumnSink`), channels, the footer's length, a column chunk's
 *   declared sizes against the file, and each page's unpacked size against its chunk's declared size.
 */

import type { ColumnChunk, CompressionCodec, Compressors, DecodedArray, FileMetaData, SchemaElement } from 'hyparquet' with { 'resolution-mode': 'import' };
import { FORMAT_NAMES, FormatError } from '../detect';
import { checkCount, waveformLimits, type StoragePrecision } from '../limits';
import { matDamaged, matNotRead } from '../mat5';
import { sourceField, sourceInfo, type SourceField } from '../sourceInfo';
import { basenameNoExt, type DigitalTrack, estimateSampleRate, makeWaveformId, type ParseOptions, type WaveformChannel } from '../types';
import { type ColumnArray, ColumnSink } from './columns';
import type { StreamedRead } from './csv';
import { type ByteSource, type StreamControl, Ticker } from './source';

const NAME = FORMAT_NAMES.parquet;
/** The longest footer read (the file metadata; a wide file with many row groups has a few MiB). */
const MAX_FOOTER_BYTES = 64 << 20;
/** The largest column chunk read at once (its compressed bytes are one buffer). */
const MAX_CHUNK_BYTES = 1 << 30;
const TIME_NAMES = /^(t|time|timestamp)$/i;
const CODEC_NAMES: Readonly<Record<string, string>> = { SNAPPY: 'Snappy', GZIP: 'gzip', BROTLI: 'Brotli', ZSTD: 'zstd', LZ4: 'LZ4 (Hadoop)', LZ4_RAW: 'LZ4', LZO: 'LZO', UNCOMPRESSED: 'none' };
/** Codecs read: hyparquet reads uncompressed pages itself; hyparquet-compressors the rest but LZO. */
const READ_CODECS: ReadonlySet<string> = new Set(['UNCOMPRESSED', 'SNAPPY', 'GZIP', 'BROTLI', 'ZSTD', 'LZ4', 'LZ4_RAW']);
/** Timestamps and dates as the file stores them (bigint or number), converted here exactly. */
const RAW = (v: unknown) => v;
const PARSERS = { timestampFromMilliseconds: RAW, timestampFromMicroseconds: RAW, timestampFromNanoseconds: RAW, dateFromDays: RAW };
const PER_SECOND: Readonly<Record<string, number>> = { MILLIS: 1e3, MICROS: 1e6, NANOS: 1e9 };
const UNIT_WORDS: Readonly<Record<string, string>> = { MILLIS: 'ms', MICROS: 'µs', NANOS: 'ns' };

type Hyparquet = typeof import('hyparquet', { with: { 'resolution-mode': 'import' } });

/** A column read: what it becomes and how its stored numbers turn into seconds or values. */
interface Col {
  name: string;
  kind: 'value' | 'bool' | 'time';
  type: string;
  /** Time and time-of-day columns: stored units per second (DATE: `mul` 86400 per day instead). */
  div: number;
  mul: number;
  /** A timestamp without a zone (or a date): its origin is local time. */
  local: boolean;
  unit: string;
}

const codecName = (c: string | undefined) => (c ? (CODEC_NAMES[c] ?? c) : 'an unknown codec');

/** The type a person reads in the info dialog: the logical type when there is one, else the stored type. */
function typeName(el: SchemaElement): string {
  const lt = el.logical_type;
  if (lt?.type === 'TIMESTAMP') return `timestamp[${UNIT_WORDS[lt.unit] ?? lt.unit}${lt.isAdjustedToUTC ? ', UTC' : ''}]`;
  if (lt?.type === 'TIME') return `time[${UNIT_WORDS[lt.unit] ?? lt.unit}]`;
  if (lt?.type === 'INTEGER') return `${lt.isSigned ? 'int' : 'uint'}${lt.bitWidth}`;
  if (lt?.type === 'DECIMAL') return `decimal(${lt.precision}, ${lt.scale})`;
  if (lt) return lt.type.toLowerCase();
  if (el.converted_type) return el.converted_type.toLowerCase();
  return (el.type ?? 'group').toLowerCase();
}

/** What a top-level column becomes, or why it is not read. */
function classify(el: SchemaElement): Omit<Col, 'name'> | string {
  const lt = el.logical_type;
  const ct = el.converted_type;
  const type = typeName(el);
  const base = { type, div: 1, mul: 1, local: false, unit: '' };
  if (el.num_children !== undefined || el.type === undefined) {
    if (lt?.type === 'LIST' || ct === 'LIST') return 'a list column';
    if (lt?.type === 'MAP' || ct === 'MAP' || ct === 'MAP_KEY_VALUE') return 'a map column';
    return lt?.type === 'VARIANT' ? 'a variant column' : 'a nested column';
  }
  if (el.repetition_type === 'REPEATED') return 'a repeated column';
  if (lt?.type === 'NULL') return 'a column of nulls only';
  if (lt?.type === 'TIMESTAMP') return { ...base, kind: 'time', div: PER_SECOND[lt.unit] ?? 1e3, local: !lt.isAdjustedToUTC, unit: 's' };
  if (ct === 'TIMESTAMP_MILLIS' || ct === 'TIMESTAMP_MICROS') return { ...base, kind: 'time', div: ct === 'TIMESTAMP_MILLIS' ? 1e3 : 1e6, unit: 's' };
  if (el.type === 'INT96') return { ...base, kind: 'time', type: 'int96 timestamp', div: 1e9, unit: 's' };
  if (lt?.type === 'DATE' || ct === 'DATE') return { ...base, kind: 'time', mul: 86_400, local: true, unit: 's' };
  if (lt?.type === 'TIME') return { ...base, kind: 'value', div: PER_SECOND[lt.unit] ?? 1e3, unit: 's' };
  if (ct === 'TIME_MILLIS' || ct === 'TIME_MICROS') return { ...base, kind: 'value', div: ct === 'TIME_MILLIS' ? 1e3 : 1e6, unit: 's' };
  if (ct === 'INTERVAL' || lt?.type === 'INTERVAL') return 'an interval column';
  if (lt?.type === 'DECIMAL' || ct === 'DECIMAL' || lt?.type === 'FLOAT16') return { ...base, kind: 'value' };
  if (el.type === 'BOOLEAN') return { ...base, kind: 'bool', unit: 'bit' };
  if (el.type === 'INT32' || el.type === 'INT64' || el.type === 'FLOAT' || el.type === 'DOUBLE') return { ...base, kind: 'value' };
  if (lt?.type === 'STRING' || lt?.type === 'ENUM' || lt?.type === 'JSON' || ct === 'UTF8' || ct === 'ENUM' || ct === 'JSON') return 'a text column';
  return 'a binary column';
}

/** The stored value as a number: bigint, boolean, number; null and undefined as NaN. */
function num(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'bigint') return Number(v);
  if (typeof v === 'boolean') return v ? 1 : 0;
  return Number.NaN;
}

/** Writes `data` (the rows of one row group) at `at`, the rows `keep` marks (all when null), divided by `div`. */
function put(out: ColumnArray, at: number, data: DecodedArray, keep: Uint8Array | null, div: number): void {
  const n = data.length;
  if (!keep && div === 1 && (data instanceof Float64Array || data instanceof Float32Array || data instanceof Int32Array || data instanceof Uint32Array || data instanceof Uint8Array)) {
    out.set(data, at);
    return;
  }
  let w = at;
  if (div === 1) {
    for (let i = 0; i < n; i++) if (!keep || keep[i]) out[w++] = num(data[i]);
  } else for (let i = 0; i < n; i++) if (!keep || keep[i]) out[w++] = num(data[i]) / div;
}

/** The rows `[0, n)` of a row group from the pieces hyparquet hands over (one piece as it is); null when any is missing. */
function joinParts(parts: readonly { s: number; d: DecodedArray }[], n: number): DecodedArray | null {
  if (parts.length === 1 && parts[0].s === 0 && parts[0].d.length === n) return parts[0].d;
  const out: unknown[] = new Array(n);
  const seen = new Uint8Array(n);
  let covered = 0;
  for (const { s, d } of parts) {
    for (let i = Math.max(0, -s); i < d.length && s + i < n; i++) {
      out[s + i] = d[i];
      if (!seen[s + i]) {
        seen[s + i] = 1;
        covered++;
      }
    }
  }
  return covered === n ? (out as DecodedArray) : null;
}

/** Epoch seconds of a time stored as UTC (`local` false) or as a local wall-clock time. */
function originOf(v0: bigint, c: Col): number {
  const secs = c.mul !== 1 ? Number(v0) * c.mul : Number(v0) / c.div;
  if (!c.local) return secs;
  const ms = Math.floor(secs * 1000);
  const d = new Date(ms);
  const local = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds());
  local.setFullYear(d.getUTCFullYear());
  return local.getTime() / 1000 + (secs - ms / 1000);
}

/** The pandas metadata in a few words: its version and index columns. */
function pandasSummary(json: string): string {
  try {
    const p = JSON.parse(json) as { pandas_version?: string; index_columns?: unknown[] };
    const idx = (p.index_columns ?? []).map((c) => (typeof c === 'string' ? c : (c as { kind?: string })?.kind ?? '?')).join(', ');
    return `pandas ${p.pandas_version ?? '?'}${idx ? `; index ${idx}` : ''}`;
  } catch {
    return 'present (not JSON)';
  }
}

/** Reads a Parquet file into a dataset. */
export async function streamParquet(source: ByteSource, filename: string, options: ParseOptions & { precision?: StoragePrecision } = {}, control: StreamControl = {}): Promise<StreamedRead> {
  const ticker = new Ticker(control);
  const damaged = (d: string) => matDamaged(filename, d, NAME);
  const size = source.size;
  if (size < 12) throw damaged('it is too short to hold a footer');
  const tail = await source.read(size - 8, 8);
  const footerLen = new DataView(tail.buffer, tail.byteOffset, 8).getUint32(0, true);
  if (footerLen + 12 > size) throw damaged(`its footer claims ${footerLen} bytes, more than the file holds`);
  if (footerLen > MAX_FOOTER_BYTES) throw matNotRead(filename, `a footer of ${(footerLen / 2 ** 20).toFixed(0)} MiB, more than the ${MAX_FOOTER_BYTES >> 20} MiB read here`, NAME);
  const footer = await source.read(size - 8 - footerLen, footerLen + 8);
  ticker.checkCancel();

  const hp: Hyparquet = await import('hyparquet');
  let meta: FileMetaData;
  try {
    meta = hp.parquetMetadata(footer.slice(), { parsers: PARSERS, geoparquet: false });
  } catch (e) {
    throw damaged(`its footer could not be read (${e instanceof Error ? e.message : String(e)})`);
  }
  await ticker.tick();

  // The schema: the root, then each top-level column with its children after it.
  const schema = meta.schema;
  if (!Array.isArray(schema) || schema.length === 0) throw damaged('its footer has no schema');
  const tops: { el: SchemaElement; leaf: number }[] = [];
  {
    let i = 1;
    let leaf = 0;
    const skip = (k: number): number => {
      const el = schema[k];
      if (!el) throw damaged('its schema ends inside a group');
      let next = k + 1;
      if (el.num_children !== undefined && el.type === undefined) for (let c = 0; c < el.num_children; c++) next = skip(next);
      else leaf++;
      return next;
    };
    const rootChildren = schema[0].num_children ?? 0;
    for (let c = 0; c < rootChildren; c++) {
      if (i >= schema.length) throw damaged('its schema has fewer columns than the root names');
      tops.push({ el: schema[i], leaf });
      i = skip(i);
    }
  }
  const lim = waveformLimits();
  checkCount('channels', tops.length, lim.maxChannels);
  const groups = meta.row_groups ?? [];
  const rows = Number(meta.num_rows);
  let sum = 0;
  for (const g of groups) sum += Number(g.num_rows);
  if (!Number.isSafeInteger(rows) || rows < 0 || sum !== rows) throw damaged(`its row groups hold ${sum} rows, but the footer says ${meta.num_rows}`);

  // Which columns are read; per column, the reason it is not.
  const notRead: string[] = [];
  const cols: Col[] = [];
  const codecs = new Set<string>();
  let codecRefused: string | null = null;
  const maxUnpacked = Math.min(lim.maxZipBytes, Math.max(1 << 20, size * lim.maxZipRatio));
  for (const { el, leaf } of tops) {
    const c = classify(el);
    if (typeof c === 'string') {
      notRead.push(`${el.name} (${c})`);
      continue;
    }
    let why = '';
    for (const g of groups) {
      const ch: ColumnChunk | undefined = g.columns?.[leaf];
      const md = ch?.meta_data;
      // A file with a plaintext footer keeps a copy of an encrypted column's metadata, but its pages are encrypted.
      if (!ch || ch.crypto_metadata || ch.encrypted_column_metadata || !md) {
        why = ch ? 'encrypted' : 'missing from a row group';
        break;
      }
      if (!READ_CODECS.has(md.codec)) {
        why = `compressed with ${codecName(md.codec)}, which this site does not read yet`;
        codecRefused ??= codecName(md.codec);
        break;
      }
      codecs.add(md.codec);
      const packed = Number(md.total_compressed_size);
      const start = Number(md.dictionary_page_offset ?? md.data_page_offset);
      if (!(packed >= 0) || !(start >= 4) || start + packed > size - 8 - footerLen) throw damaged(`column ${el.name} points past the data`);
      if (packed > MAX_CHUNK_BYTES) throw matNotRead(filename, `a column chunk of ${(packed / 2 ** 20).toFixed(0)} MiB, more than the ${MAX_CHUNK_BYTES >> 20} MiB read at once`, NAME);
      const unpacked = Number(md.total_uncompressed_size);
      if (!(unpacked >= 0) || unpacked > maxUnpacked) throw matNotRead(filename, `a column chunk claiming ${unpacked} bytes unpacked, more than a file of ${size} bytes can hold`, NAME);
    }
    if (why) notRead.push(`${el.name} (${why})`);
    else cols.push({ name: el.name, ...c });
  }

  // X: the first timestamp or date column, else a numeric one named t/time/timestamp, else the row number.
  let xCol = cols.find((c) => c.kind === 'time') ?? cols.find((c) => c.kind === 'value' && TIME_NAMES.test(c.name)) ?? null;
  const others = cols.filter((c) => c !== xCol && c.kind !== 'time');
  for (const c of cols) if (c !== xCol && c.kind === 'time') notRead.push(`${c.name} (a second time column)`);
  if (others.length === 0) {
    if (codecRefused && cols.length <= (xCol ? 1 : 0)) throw new FormatError('parquet-codec', { file: filename, format: NAME, codec: codecRefused }, `${filename} is a Parquet file compressed with ${codecRefused}, which this site does not read yet.`);
    if (xCol && xCol.kind === 'value') {
      others.push(xCol);
      xCol = null;
    } else throw matNotRead(filename, notRead.length ? `only columns not read: ${notRead.slice(0, 4).join(', ')}` : 'no columns', NAME);
  }
  const analog = others.filter((c) => c.kind === 'value');
  const digital = others.filter((c) => c.kind === 'bool');
  checkCount('channels', others.length, lim.maxChannels);
  const precision = options.precision ?? 'f64';
  const sink = new ColumnSink(analog.length, precision, rows, others.length + 1, true, true);
  await sink.allocateSliced(ticker);
  const bits: Float64Array[] = [];
  for (let k = 0; k < digital.length; k++) {
    bits.push(new Float64Array(rows));
    await ticker.tick();
  }

  // An AsyncBuffer over the source: the byte ranges hyparquet asks for, as exact ArrayBuffers.
  const file = {
    byteLength: size,
    slice: async (s: number, e?: number): Promise<ArrayBuffer> => {
      const end = e ?? size;
      if (!(s >= 0 && end <= size && end >= s)) throw damaged(`a page points outside the file (${s}–${end})`);
      const u = await source.read(s, end - s);
      // (A copy by `ArrayBuffer.slice`: a Node Buffer's own `slice` is a view of its pool.)
      return u.byteOffset === 0 && u.byteLength === u.buffer.byteLength ? (u.buffer as ArrayBuffer) : (u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer);
    },
  };
  // Each page's unpacked size is checked against what its chunk declares before the codec allocates it.
  let pageCap = 0;
  let compressors: Compressors | undefined;
  if ([...codecs].some((c) => c !== 'UNCOMPRESSED')) {
    const cz = (await import('hyparquet-compressors')).compressors as Compressors;
    compressors = {};
    for (const [k, f] of Object.entries(cz) as [CompressionCodec, (i: Uint8Array, n: number) => Uint8Array][]) {
      compressors[k] = (input, n) => {
        if (!(n >= 0 && n <= pageCap)) throw new Error(`a page claims ${n} bytes unpacked, more than its column chunk (${pageCap})`);
        const out = f(input, n);
        if (out.length !== n) throw new Error(`a page unpacked to ${out.length} bytes, not ${n}`);
        return out;
      };
    }
  }

  const order = xCol ? [xCol, ...others] : others;
  const leafOf = new Map(tops.map((t) => [t.el.name, t.leaf]));
  let at = 0;
  let bytesDone = footerLen + 12;
  let origin: bigint | null = null;
  let nullX = 0;
  let start = 0;
  for (const g of groups) {
    const n = Number(g.num_rows);
    let keep: Uint8Array | null = null;
    let kept = n;
    for (const c of order) {
      ticker.checkCancel();
      const md = g.columns[leafOf.get(c.name) ?? 0].meta_data;
      pageCap = Number(md?.total_uncompressed_size ?? 0) + 65_536;
      const parts: { s: number; d: DecodedArray }[] = [];
      try {
        await hp.parquetRead({ file, metadata: meta, columns: [c.name], rowStart: start, rowEnd: start + n, compressors, parsers: PARSERS, utf8: false, geoparquet: false, onChunk: (p) => parts.push({ s: p.rowStart - start, d: p.columnData }) });
      } catch (e) {
        if (e instanceof FormatError) throw e;
        throw damaged(`column ${c.name} could not be read (${e instanceof Error ? e.message : String(e)})`);
      }
      const data = joinParts(parts, n);
      if (!data) throw damaged(`column ${c.name} does not hold the ${n} rows of its row group`);
      if (c === xCol) {
        let k = 0;
        for (let i = 0; i < n; i++) if (data[i] === null || data[i] === undefined) k++;
        if (k > 0) {
          keep = new Uint8Array(n);
          for (let i = 0; i < n; i++) keep[i] = data[i] === null || data[i] === undefined ? 0 : 1;
          kept = n - k;
          nullX += k;
        }
        const x = sink.x;
        if (c.kind === 'time') {
          let w = at;
          for (let i = 0; i < n; i++) {
            const v = data[i];
            if (v === null || v === undefined) continue;
            const b = typeof v === 'bigint' ? v : BigInt(v as number);
            origin ??= b;
            const d = Number(b - origin);
            x[w++] = c.mul !== 1 ? d * c.mul : d / c.div;
          }
        } else put(x, at, data, keep, c.div);
      } else {
        const a = analog.indexOf(c);
        put(a >= 0 ? sink.channels[a] : bits[digital.indexOf(c)], at, data, keep, c.div);
      }
      bytesDone += Number(md?.total_compressed_size ?? 0);
      control.onProgress?.({ bytes: Math.min(size, bytesDone), total: size, rows: at });
      await ticker.tick();
    }
    if (!xCol) for (let i = 0; i < n; i++) sink.x[at + i] = at + i;
    at += kept;
    start += n;
    sink.rows = at;
    control.onRows?.(sink);
  }

  const { x, channels: arrays } = await sink.finishSliced(ticker);
  const runLabel = options.runLabel || basenameNoExt(filename);
  const channels: WaveformChannel[] = analog.map((c, k) => ({
    id: makeWaveformId('ch', `${runLabel}:${c.name}`),
    name: c.name,
    unit: c.unit,
    kind: 'analog' as const,
    values: arrays[k] as Float64Array,
    group: runLabel,
  }));
  for (let k = 0; k < digital.length; k++) {
    const values = at === rows ? bits[k] : bits[k].slice(0, at);
    const times: number[] = [];
    const vals: string[] = [];
    let prev = '';
    for (let i = 0; i < at; i++) {
      const s = values[i] !== values[i] ? 'x' : values[i] ? '1' : '0';
      if (s !== prev) {
        times.push(x[i]);
        vals.push(s);
        prev = s;
      }
    }
    const track: DigitalTrack = { times: Float64Array.from(times), values: vals, width: 1, scope: runLabel, radix: 'bin' };
    channels.push({ id: makeWaveformId('ch', `${runLabel}:${digital[k].name}`), name: digital[k].name, unit: 'bit', kind: 'digital', values, digital: track, group: runLabel });
    await ticker.tick();
  }

  const timeOrigin = xCol?.kind === 'time' && origin !== null ? originOf(origin, xCol) : null;
  const fields: SourceField[] = [sourceField('Saved as', NAME)];
  if (meta.created_by) fields.push(sourceField('Created by', meta.created_by));
  fields.push(
    sourceField('Format version', meta.version),
    sourceField('Rows', rows),
    sourceField('Row groups', groups.length),
    sourceField('Compression', [...codecs].map(codecName).join(', ') || 'none'),
    sourceField('Columns', tops.map((t) => `${t.el.name} ${typeName(t.el)}`).join(', ')),
  );
  if (xCol) fields.push(sourceField('Time column', `${xCol.name} (${xCol.type}${xCol.kind === 'time' ? (xCol.local ? ', local time' : ', UTC') : ''})`));
  else fields.push(sourceField('Time column', 'none: X is the row number'));
  if (timeOrigin !== null) fields.push(sourceField('Time origin', new Date(timeOrigin * 1000).toISOString()));
  const kv = meta.key_value_metadata ?? [];
  for (const { key, value } of kv.slice(0, 32)) {
    if (key === 'ARROW:schema') continue;
    fields.push(sourceField(key, key === 'pandas' ? pandasSummary(value ?? '') : (value ?? '')));
  }
  if (notRead.length) fields.push(sourceField('Not read', notRead.join('; ')));

  const warnings: string[] = [];
  if (notRead.length) warnings.push(`Not read: ${notRead.slice(0, 8).join('; ')}${notRead.length > 8 ? ` and ${notRead.length - 8} more` : ''}.`);
  if (nullX > 0) warnings.push(`Left out ${nullX} row(s) without a value in the time column ${xCol?.name}.`);
  if (xCol?.kind === 'time' && at > 0 && Math.abs(x[at - 1]) > 2 ** 53 / xCol.div) warnings.push('The times span more than the nanoseconds a double holds exactly; later times are rounded.');
  ticker.end();
  const xUnit = xCol ? 's' : '';
  return {
    ds: {
      id: options.id || makeWaveformId('ds', `${filename}:${at}`),
      name: filename,
      runLabel,
      format: 'parquet',
      x,
      xName: xCol ? (xCol.kind === 'time' ? 'Time' : xCol.name) : 'Row',
      xUnit,
      sampleRateHz: xUnit ? estimateSampleRate(x, 's') : undefined,
      ...(timeOrigin !== null ? { timeOrigin } : {}),
      channels,
      warnings,
      sourceInfo: sourceInfo('parquet', fields.slice(0, 64), { byteOrder: 'little' }),
    },
    skipped: { malformed: 0, empty: 0, first: null },
  };
}
