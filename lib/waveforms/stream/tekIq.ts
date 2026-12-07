/**
 * Tektronix RSA306B / SignalVu-PC / RSA API IQ files (plotter step N1d-2; layouts in docs/plotter/notes-N1d.md §3.1,
 * §3.2):
 *
 * - `.tiq`: line 1 `<DataFile offset="000096648" version="0.3">` (nine digits: where the samples start), an XML header
 *   (`DataSetsCollection` › `DataSets` › `DataDescription`, `DataSet`, `ProductSpecific name="<model>"`, then the
 *   whole SignalVu-PC `Setup`), then interleaved I, Q as `Int32` or `Int16` in the `Endian` given; value × `Scaling` =
 *   volts into 50 Ω.
 * - `.siq`: ASCII lines `<key>:<value>` ending CR LF, line 1 `RSASIQHT:<header bytes>,<version>`, the header padded
 *   to its size, then the samples (`IQ-Int16`, `IQ-Int32` or `IQ-Single`, `DataEndian`), value × `DataScale` = volts.
 *   `.siqh` + `.siqd`: the same header alone and the bare samples from byte 0 of the data file, paired by name on the
 *   page as the RTB2000 pairs are (`components/Plotter/rtbFiles.ts`); either file alone is refused naming the other.
 *
 * IQ becomes two analog channels `I` and `Q` (V) on one time axis `i / SampleRate` from 0 (the trigger position and
 * index stay in the source record); the plotter has no complex trace type, and |IQ| is a math trace `sqrt(I^2+Q^2)`.
 * The headers are read first (a TIQ's fields from at most its first MiB, a SIQ header at most 1 MiB), every size is
 * checked against the file before anything is allocated (`damaged` otherwise), and the samples are written at the
 * chosen precision as the file arrives (`eachUnit`: slices with a pause between them, cancel between any two).
 */

import { FormatError, FORMAT_NAMES, type FormatId } from '../detect';
import { checkHeader, type StoragePrecision } from '../limits';
import { sourceField, sourceInfo, type InstrumentInfo, type SourceField, type SourceInfo } from '../sourceInfo';
import { basenameNoExt, makeWaveformId, type ParseOptions, type WaveformDataset } from '../types';
import { eachUnit } from './binary';
import { ColumnSink } from './columns';
import type { StreamedRead } from './csv';
import { type ByteSource, type StreamControl, Ticker } from './source';

/** The largest TIQ data offset taken (SignalVu-PC's headers are about 100 kB). */
export const TIQ_MAX_OFFSET = 16 << 20;
/** The TIQ header fields are looked for in at most this many bytes (they come before the long `Setup`). */
const TIQ_FIELD_BYTES = 1 << 20;
/** The largest SIQ header taken. */
export const SIQ_MAX_HEADER = 1 << 20;
/** Bytes of a file's start that `siqHeaderSize` needs. */
export const SIQ_SNIFF_BYTES = 64;

export type IqSampleType = 'int16' | 'int32' | 'float32';

const BYTES: Readonly<Record<IqSampleType, number>> = { int16: 2, int32: 4, float32: 4 };

/** What a header says about the samples, and the source record it gives. */
export interface IqLayout {
  format: Extract<FormatId, 'tek-tiq' | 'tek-siq'>;
  /** IQ pairs. */
  n: number;
  type: IqSampleType;
  littleEndian: boolean;
  /** Volts per count (or per float for IQ-Single). */
  scale: number;
  /** Samples per second. */
  rate: number;
  /** Where the samples start in the data file (the `.tiq`/`.siq` itself, or byte 0 of a `.siqd`). */
  dataAt: number;
  /** The channels' unit: volts, or none when the header gives no scale. */
  unit: string;
  /** Centre frequency in Hz (NaN when the header gives none). */
  centre: number;
  warnings: string[];
  info: SourceInfo;
}

function damaged(format: 'tek-tiq' | 'tek-siq', file: string, detail: string, rawType: IqSampleType = format === 'tek-tiq' ? 'int32' : 'int16'): FormatError {
  const name = FORMAT_NAMES[format];
  return new FormatError('damaged', { file, format: name, detail, fixes: 'raw-samples', rawType, rawOrder: 'le' }, `${file} looks like a ${name} file, but ${detail}.`);
}

const latin1 = /* @__PURE__ */ new TextDecoder('latin1');
const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function num(s: string | undefined): number {
  const t = (s ?? '').trim();
  return NUMBER.test(t) ? Number(t) : NaN;
}

/** A count of IQ pairs: a whole number written as digits (an exponent form is taken when it is whole). */
function count(s: string | undefined): number {
  const v = num(s);
  return Number.isSafeInteger(v) && v >= 0 ? v : NaN;
}

function checkSizes(format: 'tek-tiq' | 'tek-siq', file: string, l: { n: number; type: IqSampleType; rate: number; scale: number }, dataAt: number, dataSize: number, warnings: string[]): void {
  if (!(l.rate > 0) || !Number.isFinite(l.rate)) throw damaged(format, file, 'its sample rate is not a positive number', l.type);
  if (!Number.isFinite(l.scale)) throw damaged(format, file, 'its scale is not a number', l.type);
  if (Number.isNaN(l.n)) throw damaged(format, file, 'its sample count is not a whole number', l.type);
  if (l.n === 0) throw damaged(format, file, 'it holds no samples', l.type);
  const bytes = l.n * 2 * BYTES[l.type];
  if (dataAt > dataSize || bytes > dataSize - dataAt) throw damaged(format, file, `its ${l.n} IQ samples need ${bytes} bytes and the file has ${Math.max(0, dataSize - dataAt)} after the header`, l.type);
  const extra = dataSize - dataAt - bytes;
  if (extra > 0) warnings.push(`${extra} byte(s) after the samples of ${file} were left out.`);
}

/** `RSA306-B010114` → model and serial (the RSA API writes `<model>-<serial>`). */
function splitHardware(hw: string): { model: string; serial: string } {
  const i = hw.lastIndexOf('-');
  return i > 0 ? { model: hw.slice(0, i), serial: hw.slice(i + 1) } : { model: hw, serial: '' };
}

// --- TIQ -------------------------------------------------------------------------------------------------------

const TIQ_LINE = /^<DataFile offset="(\d{9})"(?:\s+version="([^"<]*)")?\s*>/;
/** A leaf element (any namespace prefix) with its attributes and text, or an empty one. */
const LEAF = /<(?:[A-Za-z_][\w.-]*:)?([A-Za-z_][\w.-]*)((?:\s+[\w:.-]+\s*=\s*"[^"<]*")*)\s*(?:\/>|>([^<]*)<\/(?:[A-Za-z_][\w.-]*:)?\1\s*>)/g;
const ATTR = /([\w:.-]+)\s*=\s*"([^"<]*)"/g;

const unescape = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => (e[0] === '#' ? String.fromCodePoint(Number(e[1] === 'x' || e[1] === 'X' ? `0x${e.slice(2)}` : e.slice(1)) || 32) : (ENTITIES[e] ?? m)));

function attrsOf(raw: string): Map<string, string> {
  const m = new Map<string, string>();
  for (const a of raw.matchAll(ATTR)) m.set(a[1].replace(/^.*:/, ''), unescape(a[2]));
  return m;
}

/** The leaves inside the first `<name …>…</name>` (by local name) of `text`, in order. */
function section(text: string, name: string): { attrs: Map<string, string>; leaves: { key: string; value: string; unit: string }[] } | null {
  const open = new RegExp(`<(?:[A-Za-z_][\\w.-]*:)?${name}((?:\\s+[\\w:.-]+\\s*=\\s*"[^"<]*")*)\\s*>`).exec(text);
  if (!open) return null;
  const from = open.index + open[0].length;
  const close = new RegExp(`</(?:[A-Za-z_][\\w.-]*:)?${name}\\s*>`).exec(text.slice(from));
  if (!close) return null;
  const body = text.slice(from, from + close.index);
  const leaves: { key: string; value: string; unit: string }[] = [];
  for (const m of body.matchAll(LEAF)) {
    const a = attrsOf(m[2] ?? '');
    leaves.push({ key: m[1], value: unescape((m[3] ?? '').trim()), unit: a.get('units') ?? '' });
  }
  return { attrs: attrsOf(open[1] ?? ''), leaves };
}

const TIQ_UNITS: Readonly<Record<string, string>> = { Seconds: 's', Hz: 'Hz', dB: 'dB', dBm: 'dBm' };
/** Fields of the header not worth keeping (a licence key). */
const TIQ_SKIP = new Set(['OptionKey', 'Errors']);

/** The data offset a TIQ's first line names, or null (`head`: at least its first 64 bytes). */
export function tiqOffset(head: Uint8Array): number | null {
  const m = TIQ_LINE.exec(latin1.decode(head.subarray(0, 96)));
  return m ? Number(m[1]) : null;
}

/** Reads and checks a TIQ header: `text` is the file's start (at most `TIQ_FIELD_BYTES`), `size` the file's size. */
export function parseTiqHeader(head: Uint8Array, size: number, file: string): IqLayout {
  const text = latin1.decode(head);
  const line = TIQ_LINE.exec(text);
  if (!line) throw damaged('tek-tiq', file, 'its first line is not <DataFile offset="…">');
  const dataAt = Number(line[1]);
  if (dataAt < line[0].length || dataAt > TIQ_MAX_OFFSET) throw damaged('tek-tiq', file, `its data offset ${dataAt} is outside ${line[0].length}–${TIQ_MAX_OFFSET}`);
  const xml = text.slice(0, Math.min(text.length, dataAt));
  const desc = section(xml, 'DataDescription');
  if (!desc) throw damaged('tek-tiq', file, 'its header has no DataDescription before the samples');
  const set = section(xml, 'DataSet');
  const prod = section(xml, 'ProductSpecific');
  const all = [...desc.leaves, ...(set?.leaves ?? []), ...(prod?.leaves ?? [])];
  const get = (k: string) => desc.leaves.find((l) => l.key === k)?.value;
  const nf = (get('NumberFormat') ?? '').trim();
  const type: IqSampleType | null = /^int32$/i.test(nf) ? 'int32' : /^int16$/i.test(nf) ? 'int16' : null;
  if (!type) throw damaged('tek-tiq', file, `its NumberFormat "${nf.slice(0, 32)}" is not Int32 or Int16`);
  const st = get('SamplesType');
  if (st !== undefined && !/^iq$/i.test(st.trim())) throw damaged('tek-tiq', file, `its SamplesType "${st.slice(0, 32)}" is not IQ`, type);
  const endian = (get('Endian') ?? 'Little').trim();
  if (!/^(little|big)$/i.test(endian)) throw damaged('tek-tiq', file, `its Endian "${endian.slice(0, 32)}" is not Little or Big`, type);
  const warnings: string[] = [];
  const scaling = get('Scaling');
  let scale = num(scaling);
  if (scaling === undefined) {
    scale = 1;
    warnings.push(`${file} gives no Scaling; the samples are shown as counts.`);
  }
  const l = { n: count(get('NumberSamples')), type, rate: num(get('SamplingFrequency')), scale };
  checkSizes('tek-tiq', file, l, dataAt, size, warnings);
  const p = (k: string) => prod?.leaves.find((x) => x.key === k)?.value ?? '';
  const fields: SourceField[] = [sourceField('Model', prod?.attrs.get('name') ?? ''), sourceField('version', line[2] ?? ''), sourceField('offset', dataAt, 'B')];
  for (const f of all) if (!TIQ_SKIP.has(f.key) && f.value !== '') fields.push(sourceField(f.key, f.value, TIQ_UNITS[f.unit] ?? f.unit));
  const instrument: InstrumentInfo = { vendor: 'Tektronix', model: prod?.attrs.get('name') ?? '', serial: p('SerialNumber'), firmware: p('FirmwareVersion') };
  const order = /^big$/i.test(endian) ? 'big' : 'little';
  return {
    format: 'tek-tiq',
    ...l,
    littleEndian: order === 'little',
    dataAt,
    unit: scaling === undefined ? '' : 'V',
    centre: num(p('Frequency')),
    warnings,
    info: sourceInfo('tekIq', fields.filter((f) => f.value !== ''), { instrument, byteOrder: order, dataFormat: nf }),
  };
}

// --- SIQ -------------------------------------------------------------------------------------------------------

const SIQ_LINE = /^RSASIQHT:(\d{1,9}),(\d{1,9})\r?\n/;

/** The header size a SIQ's first line names, or null (`head`: at least `SIQ_SNIFF_BYTES` when the file is longer). */
export function siqHeaderSize(head: Uint8Array): number | null {
  const m = SIQ_LINE.exec(latin1.decode(head.subarray(0, SIQ_SNIFF_BYTES)));
  return m ? Number(m[1]) : null;
}

const SIQ_UNITS: Readonly<Record<string, string>> = { ReferenceLevel: 'dBm', CenterFrequency: 'Hz', SampleRate: 'S/s', AcqBandwidth: 'Hz', RecordUtcSec: 's', TriggerUtcSec: 's' };
const SIQ_TYPES: Readonly<Record<string, IqSampleType>> = { 'IQ-INT16': 'int16', 'IQ-INT32': 'int32', 'IQ-SINGLE': 'float32' };

/**
 * Reads and checks a SIQ header (`bytes`: the header, `headerSize` bytes or the whole `.siqh`). `dataAt` and
 * `dataSize` are where the samples start in the data file and its size (the `.siq` itself, or a `.siqd` from 0).
 */
export function parseSiqHeader(bytes: Uint8Array, file: string, dataAt: number, dataSize: number, dataName = file): IqLayout {
  checkHeader(bytes.length, SIQ_MAX_HEADER);
  const text = latin1.decode(bytes);
  const line = SIQ_LINE.exec(text);
  if (!line) throw damaged('tek-siq', file, 'its first line is not RSASIQHT:<size>,<version>');
  const kv: [string, string][] = [];
  for (const raw of text.slice(line[0].length).split('\n')) {
    // Padding (spaces, and any NULs) is not a field; a line without a colon is left out.
    const t = raw.replace(/[\0\r]/g, '').trim();
    const c = t.indexOf(':');
    if (c > 0) kv.push([t.slice(0, c).trim(), t.slice(c + 1).trim()]);
  }
  const get = (k: string) => kv.find(([key]) => key === k)?.[1];
  const nf = (get('NumberFormat') ?? '').trim();
  const type = SIQ_TYPES[nf.toUpperCase()];
  if (!type) throw damaged('tek-siq', file, `its NumberFormat "${nf.slice(0, 32)}" is not IQ-Int16, IQ-Int32 or IQ-Single`);
  const endian = (get('DataEndian') ?? 'Little').trim();
  if (!/^(little|big)$/i.test(endian)) throw damaged('tek-siq', file, `its DataEndian "${endian.slice(0, 32)}" is not Little or Big`, type);
  const warnings: string[] = [];
  if (line[2] !== '1') warnings.push(`${file} has header version ${line[2]}; it was read as version 1.`);
  const ds = get('DataScale');
  let scale = num(ds);
  if (ds === undefined) {
    scale = 1;
    warnings.push(`${file} gives no DataScale; the samples are shown unscaled.`);
  }
  const l = { n: count(get('NumberSamples')), type, rate: num(get('SampleRate')), scale };
  checkSizes('tek-siq', dataName, l, dataAt, dataSize, warnings);
  const fields: SourceField[] = [sourceField('RSASIQHT', `${line[1]},${line[2]}`)];
  for (const [k, v] of kv) fields.push(sourceField(k, v, SIQ_UNITS[k]));
  const hw = splitHardware(get('Hardware') ?? '');
  const order = /^big$/i.test(endian) ? 'big' : 'little';
  return {
    format: 'tek-siq',
    ...l,
    littleEndian: order === 'little',
    dataAt,
    unit: ds === undefined ? '' : 'V',
    centre: num(get('CenterFrequency')),
    warnings,
    info: sourceInfo('tekIq', fields, { instrument: { vendor: 'Tektronix', model: hw.model, serial: hw.serial, firmware: get('Software/Firmware') ?? '' }, byteOrder: order, dataFormat: nf }),
  };
}

// --- Reading ---------------------------------------------------------------------------------------------------

async function readHead(source: ByteSource, n: number): Promise<Uint8Array> {
  return source.read(0, Math.min(source.size, n));
}

/** The layout of a `.tiq` (reads at most its first MiB). */
export async function readTiqLayout(source: ByteSource, file: string): Promise<IqLayout> {
  const head = await readHead(source, SIQ_SNIFF_BYTES);
  const at = tiqOffset(head);
  if (at === null) throw damaged('tek-tiq', file, 'its first line is not <DataFile offset="…">');
  return parseTiqHeader(await readHead(source, Math.min(Math.max(at, 128), TIQ_FIELD_BYTES)), source.size, file);
}

/** The header of a SIQ file: its size (checked) and bytes. */
async function siqHeader(source: ByteSource, file: string): Promise<{ size: number; bytes: Uint8Array }> {
  const h = siqHeaderSize(await readHead(source, SIQ_SNIFF_BYTES));
  if (h === null) throw damaged('tek-siq', file, 'its first line is not RSASIQHT:<size>,<version>');
  if (h > SIQ_MAX_HEADER) throw damaged('tek-siq', file, `its header size ${h} is over ${SIQ_MAX_HEADER}`);
  return { size: h, bytes: await readHead(source, h) };
}

/** The layout of a single-file `.siq`. */
export async function readSiqLayout(source: ByteSource, file: string): Promise<IqLayout> {
  const h = await siqHeader(source, file);
  if (h.bytes.length < h.size) throw damaged('tek-siq', file, `its header of ${h.size} bytes ends past the end of the file`);
  return parseSiqHeader(h.bytes, file, h.size, source.size);
}

/** The layout of a `.siqh` header with its `.siqd` data file. */
export async function readSiqPairLayout(header: ByteSource, headerName: string, dataSize: number, dataName: string): Promise<IqLayout> {
  const h = await siqHeader(header, headerName);
  return parseSiqHeader(h.bytes, headerName, 0, dataSize, dataName);
}

/** Reads the samples a layout describes from `data` into the channels I and Q (V) at the chosen precision. */
export async function streamIq(l: IqLayout, data: ByteSource, name: string, options: ParseOptions & { precision?: StoragePrecision } = {}, control: StreamControl = {}): Promise<StreamedRead> {
  const ticker = new Ticker(control);
  const n = l.n;
  // `exact` checks the rows and the bytes the three columns keep before anything is allocated.
  const sink = new ColumnSink(2, options.precision ?? 'f64', n, 3, true, true);
  await sink.allocateSliced(ticker);
  const x = sink.x;
  const yi = sink.channels[0];
  const yq = sink.channels[1];
  const rate = l.rate;
  const s = l.scale;
  const le = l.littleEndian;
  await ticker.pause();
  control.onRows?.(sink);
  await ticker.pause();
  const unit = 2 * BYTES[l.type];
  const decode =
    l.type === 'int16'
      ? (v: DataView, c: number, first: number) => {
          for (let i = first, o = 0, end = first + c; i < end; i++, o += 4) {
            x[i] = i / rate;
            yi[i] = v.getInt16(o, le) * s;
            yq[i] = v.getInt16(o + 2, le) * s;
          }
        }
      : l.type === 'int32'
        ? (v: DataView, c: number, first: number) => {
            for (let i = first, o = 0, end = first + c; i < end; i++, o += 8) {
              x[i] = i / rate;
              yi[i] = v.getInt32(o, le) * s;
              yq[i] = v.getInt32(o + 4, le) * s;
            }
          }
        : (v: DataView, c: number, first: number) => {
            for (let i = first, o = 0, end = first + c; i < end; i++, o += 8) {
              x[i] = i / rate;
              yi[i] = v.getFloat32(o, le) * s;
              yq[i] = v.getFloat32(o + 4, le) * s;
            }
          };
  await eachUnit(data, l.dataAt, unit, n, ticker, control, sink, (v, c, first) => {
    decode(v, c, first);
    sink.rows = first + c;
  });
  if (sink.rows < n) throw damaged(l.format, name, `it ended after ${sink.rows} of its ${n} IQ samples`, l.type);
  ticker.end();
  control.onRows?.(sink);
  return { ds: iqDataset(l, name, x, yi, yq, options), skipped: { malformed: 0, empty: 0, first: null } };
}

/** The dataset of a layout, given its arrays. */
export function iqDataset(l: IqLayout, name: string, x: Float64Array, yi: Float64Array | Float32Array, yq: Float64Array | Float32Array, options: ParseOptions = {}): WaveformDataset {
  const runLabel = options.runLabel || basenameNoExt(name);
  const ch = (c: 'I' | 'Q', values: Float64Array | Float32Array) => ({ id: makeWaveformId('ch', `${runLabel}:${c}`), name: c, unit: l.unit, kind: 'analog' as const, values: values as Float64Array, group: runLabel });
  return {
    id: options.id || makeWaveformId('ds', `${name}:${l.format}:${l.n}`),
    name,
    runLabel,
    format: 'tek-iq',
    x,
    xName: 'Time',
    xUnit: 's',
    sampleRateHz: l.rate,
    channels: [ch('I', yi), ch('Q', yq)],
    warnings: l.warnings.slice(),
    sourceInfo: l.info,
  };
}

/** Reads a `.tiq` file as it arrives. */
export async function streamTiq(source: ByteSource, filename: string, options: ParseOptions & { precision?: StoragePrecision } = {}, control: StreamControl = {}): Promise<StreamedRead> {
  return streamIq(await readTiqLayout(source, filename), source, filename, options, control);
}

/** Reads a single-file `.siq` as it arrives. */
export async function streamSiq(source: ByteSource, filename: string, options: ParseOptions & { precision?: StoragePrecision } = {}, control: StreamControl = {}): Promise<StreamedRead> {
  return streamIq(await readSiqLayout(source, filename), source, filename, options, control);
}

/** Reads a `.siqh` header and its `.siqd` data file; the dataset is named after the header. */
export async function streamSiqPair(header: ByteSource, headerName: string, data: ByteSource, dataName: string, options: ParseOptions & { precision?: StoragePrecision } = {}, control: StreamControl = {}): Promise<StreamedRead> {
  const l = await readSiqPairLayout(header, headerName, data.size, dataName);
  return streamIq(l, data, headerName, options, control);
}

/** Whether `head` and `size` are a SIQ header with no samples after it (a `.siqh`). */
export function isSiqHeaderOnly(head: Uint8Array, size: number): boolean {
  const h = siqHeaderSize(head);
  return h !== null && size <= h;
}
