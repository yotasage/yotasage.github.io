/**
 * Rohde & Schwarz RTB2000 waveform files (plotter step N1r): a header and data pair saved by the scope, `.BXM` + `.BIN`
 * (`DataFormat` UINT16: ADC codes) or `.FXM` + `.FLT` (REAL32: volts). The header is a small XML file
 * (`<Database … SaveItemType="Data">` with one `<Group Name="ReferenceCurveAttributes">` of `<Prop Name Value [Unit]>`);
 * the data file holds the bare samples, `RecordLength` × 2 or × 4 bytes. Sample i is at
 * `XStart + i·(XStop − XStart)/(RecordLength − 1)`; a UINT16 code is `BaseYStart + code·(BaseYStop − BaseYStart)/65535`
 * (BaseYStop is the value of code 65535: on the owner's RTB2004 the span is 10 V·65535/65536, so this equals
 * `BaseYStart + code·10 V/65536`; notes-N1r.md).
 *
 * The header is read by a small strict reader for this fixed layout (no XML library): only the declaration, comments
 * and the three elements, every number checked, the sizes checked against the data file before anything is
 * allocated. A file is recognised by its content (`isRtbHeader`), never by a device menu; a data file has no header of
 * its own, so it is read only through the header it is paired with by name (`pairRtbFiles`), and alone it is refused
 * with a message naming the header it needs (`RtbFileError`).
 */

import { checkCount, checkHeader, checkValues, waveformLimits } from './limits';
import { basenameNoExt, makeWaveformId, type ParseOptions, type WaveformDataset } from './types';
import { sourceField, sourceInfo, type SourceInfo } from './sourceInfo';

/** The longest header read (the scope's are about 690 bytes). */
export const RTB_MAX_HEADER_BYTES = 1 << 16;
/** Bytes of a file's start that `isRtbHeader` and `pairRtbFiles` look at. */
export const RTB_SNIFF_BYTES = 512;
const MAX_PROPS = 64;

export type RtbDataFormat = 'UINT16' | 'REAL32';

export interface RtbHeader {
  fwVersion: string;
  /** The channel, e.g. `C2`. */
  source: string;
  xStart: number;
  xStop: number;
  xUnit: string;
  /** Value of code 0 and of code 65535 (UINT16); kept for REAL32 but not used. */
  yStart: number;
  yStop: number;
  yUnit: string;
  recordLength: number;
  dataFormat: RtbDataFormat;
  littleEndian: boolean;
  bytesPerSample: 2 | 4;
  /** Every `<Prop>` in the file's order (O1c: shown in the dataset info dialog). */
  props: { key: string; value: string; unit: string }[];
}

/**
 * Why an RTB file was refused. `code` and `params` travel to the page as a limit error's do (the plotter words them as
 * `plotter.rsRtb.<problem>`); `message` is English. Problems:
 * - `missing-data`: a header opened without its data file (`params.need` names it);
 * - `missing-header`: a `.BIN`/`.FLT` opened without its header (`params.need` names it);
 * - `header`: the header is not the scope's XML or a field is missing or wrong (`params.detail`);
 * - `format`: a layout this reader does not take (`params.detail`: the `DataFormat` or the channel count);
 * - `size`: the data file's size is not `RecordLength` × the sample size (`params.expected`, `params.found`, bytes);
 * - `siq-missing-data`, `siq-missing-header` (N1d-2): a Tektronix `.siqh` without its `.siqd`, or the other way round
 *   (the same pairing and card as the RTB files; `params.need` names the other file);
 * - `r3-missing-data`, `r3-missing-header` (N1d-3): a Tektronix `.r3h` without its `.r3a`, or the other way round.
 */
export type RtbProblem = 'missing-data' | 'missing-header' | 'header' | 'format' | 'size' | 'siq-missing-data' | 'siq-missing-header' | 'r3-missing-data' | 'r3-missing-header';

export class RtbFileError extends Error {
  readonly code = 'rsRtb';
  readonly params: Record<string, string>;
  constructor(
    readonly problem: RtbProblem,
    params: { file: string; need?: string; detail?: string; expected?: string; found?: string }
  ) {
    super(rtbMessage(problem, params));
    this.name = 'RtbFileError';
    const p: Record<string, string> = { problem };
    for (const [k, v] of Object.entries(params)) if (v !== undefined) p[k] = v;
    this.params = p;
  }
}

function rtbMessage(problem: RtbProblem, p: { file: string; need?: string; detail?: string; expected?: string; found?: string }): string {
  switch (problem) {
    case 'missing-data': return `${p.file} is the header of a Rohde & Schwarz waveform; open it together with its data file ${p.need}.`;
    case 'missing-header': return `${p.file} holds bare samples; open it together with its header file ${p.need}.`;
    case 'header': return `${p.file} is not a Rohde & Schwarz waveform header that can be read: ${p.detail}.`;
    case 'format': return `${p.file} uses a layout that cannot be read here yet: ${p.detail}.`;
    case 'size': return `${p.file} has ${p.found} bytes, but its header describes ${p.expected} bytes of samples, so it was not read.`;
    case 'siq-missing-data': return `${p.file} is the header of a Tektronix IQ recording; open it together with its data file ${p.need}.`;
    case 'siq-missing-header': return `${p.file} holds the bare IQ samples of a Tektronix recording; open it together with its header file ${p.need}.`;
    case 'r3-missing-data': return `${p.file} is the header of a Tektronix IF recording; open it together with its data file ${p.need}.`;
    case 'r3-missing-header': return `${p.file} holds the bare IF samples of a Tektronix recording; open it together with its header file ${p.need}.`;
  }
}

const decoder = /* @__PURE__ */ new TextDecoder('latin1');

/** Whether `head` (the first bytes of a file, at least `RTB_SNIFF_BYTES` when the file is longer) is an RTB header. */
export function isRtbHeader(head: Uint8Array): boolean {
  const text = decoder.decode(head.subarray(0, RTB_SNIFF_BYTES));
  return (
    /^(﻿|ï»¿)?\s*(<\?xml[^>]{0,200}\?>\s*)?<Database\b[^>]{0,200}\bSaveItemType="Data"/.test(text) &&
    /<Group\s+Name="ReferenceCurveAttributes"/.test(text)
  );
}

const RTB_DATA_EXT = /\.(bin|flt)$/i;

/** Whether a file name is that of an RTB data file (`.BIN`/`.FLT`), which is never read without its header. */
export function isRtbDataName(name: string): boolean {
  return RTB_DATA_EXT.test(name);
}

function splitName(name: string): { base: string; ext: string } {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? { base: name.slice(0, dot), ext: name.slice(dot + 1) } : { base: name, ext: '' };
}

function withCase(ext: string, like: string): string {
  return like !== '' && like === like.toLowerCase() ? ext.toLowerCase() : ext.toUpperCase();
}

/** The data file a header named `headerName` is paired with (`.BXM` → `.BIN`, `.FXM` → `.FLT`; others: both). */
export function rtbDataNames(headerName: string): string[] {
  const { base, ext } = splitName(headerName);
  const e = ext.toLowerCase();
  const exts = e === 'bxm' ? ['BIN'] : e === 'fxm' ? ['FLT'] : ['BIN', 'FLT'];
  return exts.map((x) => `${base}.${withCase(x, ext)}`);
}

/** The header a data file named `dataName` needs (`.BIN` → `.BXM`, `.FLT` → `.FXM`). */
export function rtbHeaderName(dataName: string): string {
  const { base, ext } = splitName(dataName);
  return `${base}.${withCase(ext.toLowerCase() === 'flt' ? 'FXM' : 'BXM', ext)}`;
}

/** What the page knows of a file before reading it: its name, size and first bytes (`RTB_SNIFF_BYTES`). */
export interface RtbFileProbe {
  name: string;
  size: number;
  head: Uint8Array;
}

export interface RtbPairing {
  /** Header and data file, by index into the list. */
  pairs: { header: number; data: number }[];
  /** A header whose data file is not in the list; `need` is its name. */
  missingData: { header: number; need: string }[];
  /** A `.BIN`/`.FLT` whose header is not in the list; `need` is its name. */
  missingHeader: { data: number; need: string }[];
  /** Every other file (read by the other readers). */
  others: number[];
}

/**
 * Pairs each RTB header (by content) with the data file of the same base name (case-insensitive); reports headers
 * without data and `.BIN`/`.FLT` files without a header, so that neither is read by another reader.
 */
export function pairRtbFiles(files: readonly RtbFileProbe[]): RtbPairing {
  const out: RtbPairing = { pairs: [], missingData: [], missingHeader: [], others: [] };
  const headers: number[] = [];
  const dataByName = new Map<string, number>();
  files.forEach((f, i) => {
    if (f.size <= RTB_MAX_HEADER_BYTES && isRtbHeader(f.head)) headers.push(i);
    else if (isRtbDataName(f.name) && !dataByName.has(f.name.toLowerCase())) dataByName.set(f.name.toLowerCase(), i);
  });
  const used = new Set<number>();
  for (const h of headers) {
    const names = rtbDataNames(files[h].name);
    const d = names.map((n) => dataByName.get(n.toLowerCase())).find((i) => i !== undefined && !used.has(i));
    if (d === undefined) out.missingData.push({ header: h, need: names[0] });
    else {
      used.add(d);
      out.pairs.push({ header: h, data: d });
    }
  }
  const isHeader = new Set(headers);
  files.forEach((f, i) => {
    if (isHeader.has(i) || used.has(i)) return;
    if (isRtbDataName(f.name)) out.missingHeader.push({ data: i, need: rtbHeaderName(f.name) });
    else out.others.push(i);
  });
  return out;
}

// --- The header ------------------------------------------------------------------------------------------------

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const TOKEN = /<\?xml\s[^<>?]*\?>|<!--[\s\S]*?-->|<(\/?)([A-Za-z]+)((?:\s+[A-Za-z]+\s*=\s*"[^"<]*")*)\s*(\/?)>|[^<]+/y;
const ATTR = /([A-Za-z]+)\s*=\s*"([^"<]*)"/g;

function attrs(raw: string, bad: (d: string) => never): Map<string, string> {
  const m = new Map<string, string>();
  for (const a of raw.matchAll(ATTR)) {
    if (m.has(a[1])) bad(`the attribute ${a[1]} is given twice`);
    const value = a[2].replace(/&([a-z]+);|&/g, (s, e: string | undefined) => (e && ENTITIES[e] !== undefined ? ENTITIES[e] : bad('a stray & in a value')));
    m.set(a[1], value);
  }
  return m;
}

/** Reads and checks an RTB header (`bytes`: the whole header file). Throws `RtbFileError` or a limit error. */
export function parseRtbHeader(bytes: Uint8Array, filename: string): RtbHeader {
  checkHeader(bytes.length, RTB_MAX_HEADER_BYTES);
  const bad = (detail: string): never => {
    throw new RtbFileError('header', { file: filename, detail });
  };
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return bad('it is not text');
  }
  text = text.replace(/^﻿/, '');
  // 0: before <Database>, 1: in it, 2: in the Group, 3: after </Group>, 4: after </Database>.
  let state = 0;
  let fwVersion = '';
  const props = new Map<string, { value: string; unit: string }>();
  TOKEN.lastIndex = 0;
  let declOk = true;
  while (TOKEN.lastIndex < text.length) {
    const at = TOKEN.lastIndex;
    const t = TOKEN.exec(text);
    if (!t) return bad(`unexpected text at character ${at + 1}`);
    const s = t[0];
    if (s.startsWith('<?xml')) {
      if (!declOk) bad('the XML declaration is not at the start');
      declOk = false;
      continue;
    }
    declOk = false;
    if (s.startsWith('<!--')) continue;
    if (t[2] === undefined) {
      if (s.trim() !== '') bad(`unexpected text "${s.trim().slice(0, 20)}"`);
      continue;
    }
    const close = t[1] === '/';
    const self = t[4] === '/';
    const name = t[2];
    const a = attrs(t[3] ?? '', bad);
    if (close && (self || a.size > 0)) bad(`a malformed </${name}>`);
    if (name === 'Database') {
      if (!close && !self && state === 0) {
        if (a.get('SaveItemType') !== 'Data') bad('SaveItemType is not "Data"');
        fwVersion = (a.get('FWVersion') ?? '').slice(0, 32);
        state = 1;
      } else if (close && state === 3) state = 4;
      else bad('the <Database> element is out of place');
    } else if (name === 'Group') {
      if (!close && !self && state === 1) {
        if (a.get('Name') !== 'ReferenceCurveAttributes') bad(`an unknown group "${(a.get('Name') ?? '').slice(0, 40)}"`);
        state = 2;
      } else if (close && state === 2) state = 3;
      else bad('the <Group> element is out of place');
    } else if (name === 'Prop') {
      if (state !== 2 || close || !self) bad('a <Prop> element is out of place');
      const key = a.get('Name');
      const value = a.get('Value');
      if (key === undefined || value === undefined) bad('a <Prop> has no Name or Value');
      if (props.has(key!)) bad(`${key} is given twice`);
      if (props.size >= MAX_PROPS) bad(`more than ${MAX_PROPS} properties`);
      props.set(key!, { value: value!, unit: a.get('Unit') ?? '' });
    } else bad(`an unknown element <${name.slice(0, 20)}>`);
  }
  if (state !== 4) bad('the header ends before </Database>');

  const need = (key: string) => props.get(key) ?? bad(`${key} is missing`);
  const num = (key: string): number => {
    const v = need(key).value.trim();
    const n = NUMBER.test(v) ? Number(v) : NaN;
    if (!Number.isFinite(n)) bad(`${key} is not a number`);
    return n;
  };
  const unit = (key: string): string => {
    const u = props.get(key)?.unit ?? '';
    if (!/^[A-Za-z%°Ωµμ/0-9^]{0,8}$/.test(u)) bad(`the unit of ${key} cannot be read`);
    return u;
  };
  const source = need('Source').value.trim();
  if (!/^[A-Za-z0-9 _.:+-]{1,32}$/.test(source)) bad('Source cannot be read');
  const xStart = num('XStart');
  const xStop = num('XStop');
  const recordLength = num('RecordLength');
  if (!Number.isInteger(recordLength) || recordLength < 2) bad('RecordLength is not a whole number of at least 2');
  if (!(xStop > xStart)) bad('XStop is not after XStart');
  const fmt = need('DataFormat').value.trim();
  const interleaved = props.has('InterleavedTraceCount') ? num('InterleavedTraceCount') : 1;
  const msb = num('MSBFirst');
  if (msb !== 0 && msb !== 1) bad('MSBFirst is neither 0 nor 1');
  if (fmt !== 'UINT16' && fmt !== 'REAL32') throw new RtbFileError('format', { file: filename, detail: `DataFormat ${fmt.slice(0, 20)}` });
  if (interleaved !== 1) throw new RtbFileError('format', { file: filename, detail: `${interleaved} interleaved channels` });
  const yStart = num('BaseYStart');
  const yStop = num('BaseYStop');
  if (fmt === 'UINT16' && !(yStop !== yStart)) bad('BaseYStart equals BaseYStop');
  return {
    fwVersion,
    source,
    xStart,
    xStop,
    xUnit: unit('XStart') || unit('XStop'),
    yStart,
    yStop,
    yUnit: unit('BaseYStart') || unit('BaseYStop'),
    recordLength,
    dataFormat: fmt,
    littleEndian: msb === 0,
    bytesPerSample: fmt === 'UINT16' ? 2 : 4,
    props: [...props].map(([key, p]) => ({ key, value: p.value, unit: p.unit })),
  };
}

/** Checks the data file's size against the header and the caps (rows, then the bytes kept), before any allocation. */
export function checkRtbData(h: RtbHeader, dataSize: number, dataName: string): void {
  const expected = h.recordLength * h.bytesPerSample;
  if (dataSize !== expected) throw new RtbFileError('size', { file: dataName, expected: String(expected), found: String(dataSize) });
  checkCount('rows', h.recordLength, waveformLimits().maxRows);
  checkValues(h.recordLength, 2);
}

/** The time step and the scale of a code: `value = offset + code·scale` (REAL32: offset 0, scale 1). */
export function rtbScale(h: RtbHeader): { dt: number; offset: number; scale: number } {
  const dt = (h.xStop - h.xStart) / (h.recordLength - 1);
  return h.dataFormat === 'UINT16' ? { dt, offset: h.yStart, scale: (h.yStop - h.yStart) / 65535 } : { dt, offset: 0, scale: 1 };
}

/** The header as the dataset's source record: FWVersion, every `<Prop>` with its unit, the instrument (O1c). */
export function rtbSourceInfo(h: RtbHeader): SourceInfo {
  const fields = [sourceField('FWVersion', h.fwVersion), ...h.props.map((p) => sourceField(p.key, p.value, p.unit))];
  return sourceInfo('rsRtb', fields, {
    instrument: { vendor: 'Rohde & Schwarz', family: 'RTB2000', firmware: h.fwVersion },
    byteOrder: h.littleEndian ? 'little' : 'big',
    dataFormat: h.dataFormat,
  });
}

/** The dataset of a pair, given its X and channel arrays (shared by the whole-file and streaming readers). */
export function rtbDataset(h: RtbHeader, headerName: string, x: Float64Array, values: Float64Array | Float32Array, options: ParseOptions = {}): WaveformDataset {
  const runLabel = options.runLabel || basenameNoExt(headerName);
  const { dt } = rtbScale(h);
  const time = h.xUnit === 's';
  return {
    id: options.id || makeWaveformId('ds', `${headerName}:${h.recordLength}`),
    name: headerName,
    runLabel,
    format: 'rs-rtb',
    x,
    xName: time ? 'Time' : 'X',
    xUnit: h.xUnit,
    sampleRateHz: time ? 1 / dt : undefined,
    channels: [
      {
        id: makeWaveformId('ch', `${runLabel}:${h.source}`),
        name: h.source,
        unit: h.yUnit,
        kind: 'analog',
        values: values as Float64Array,
        group: runLabel,
      },
    ],
    warnings: [],
    sourceInfo: rtbSourceInfo(h),
  };
}

const u8 = (b: ArrayBuffer | Uint8Array) => (b instanceof Uint8Array ? b : new Uint8Array(b));

/** Reads a header and data pair held whole in memory (the FFT tool's and the harness's path); 64-bit values. */
export function parseRtbPair(header: ArrayBuffer | Uint8Array, headerName: string, data: ArrayBuffer | Uint8Array, dataName: string, options: ParseOptions = {}): WaveformDataset {
  const h = parseRtbHeader(u8(header), headerName);
  const bytes = u8(data);
  checkRtbData(h, bytes.length, dataName);
  const n = h.recordLength;
  const { dt, offset, scale } = rtbScale(h);
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const le = h.littleEndian;
  for (let i = 0; i < n; i++) x[i] = h.xStart + i * dt;
  if (h.dataFormat === 'UINT16') for (let i = 0; i < n; i++) y[i] = offset + v.getUint16(2 * i, le) * scale;
  else for (let i = 0; i < n; i++) y[i] = v.getFloat32(4 * i, le);
  return rtbDataset(h, headerName, x, y, options);
}
