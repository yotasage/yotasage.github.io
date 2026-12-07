/**
 * NI TDMS (`.tdms`, N1c-2): the segment layer of the reader (stream/tdms.ts maps the result to a dataset). From NI's
 * "TDMS File Format Internal Structure"; the DAQmx raw data index and NI's scaling properties as npTDMS documents and
 * reads them (npTDMS is LGPL and only the harness's reference; nothing of it is copied here). notes-N1c.md "N1c-2".
 *
 * A file is a chain of segments, each a 28-byte lead-in (`TDSm`, the table of contents, the version 4712 or 4713, the
 * offset of the next segment and the length of the metadata; every number in the segment's own byte order, which the
 * table of contents' bit 0x40 gives), then the metadata (objects: the file `/`, groups `/'g'`, channels `/'g'/'c'`,
 * each with its raw data index and properties), then the raw data: chunks, each holding every listed channel's values
 * (contiguous: one channel after another; interleaved: one value of each in turn; DAQmx: rows of a card's raw buffer,
 * each channel's samples at a byte offset in the row). Metadata is incremental: a segment without metadata repeats the
 * last one's object list; without the new-object-list bit, the objects it names change or join the last list; a raw
 * data index 0 means "as last time", 0xFFFFFFFF "no data here". A next-segment offset of all ones (a writer that
 * stopped) or one past the end of the file makes the last segment end where the file ends.
 *
 * Everything here is counted from the file's bytes, so no count can exceed what the file holds: values per channel are
 * the whole chunks (or whole rows, where a chunk is one block of rows) that fit in each segment's data. Lists are capped
 * (segments, objects, properties, scalers) and every length is checked against the bytes left before it is read.
 */

import { FORMAT_NAMES, type FormatError } from './detect';
import { matDamaged, matNotRead } from './mat5';

export const tdmsDamaged = (file: string, detail: string): FormatError => matDamaged(file, detail, FORMAT_NAMES.tdms);
export const tdmsNotRead = (file: string, detail: string): FormatError => matNotRead(file, detail, FORMAT_NAMES.tdms);

const TOC_META = 0x02;
const TOC_NEW_LIST = 0x04;
const TOC_RAW = 0x08;
const TOC_INTERLEAVED = 0x20;
const TOC_BIG_ENDIAN = 0x40;
// 0x80 (DAQmx raw data) needs no test: a DAQmx raw data index says it per channel.
const LEAD_IN = 28;
const NO_DATA = 0xffffffff;
const SAME_AS_BEFORE = 0;
/** DAQmx raw data index headers: format-changing scaler, digital line scaler (and the value NI's page gives for it). */
const DAQMX_FORMAT = 0x1269;
const DAQMX_DIGITAL = 0x126a;
const DAQMX_DIGITAL_DOC = 0x1369;
/** Seconds from 1904-01-01 (TDMS's epoch) to 1970-01-01, both UTC. */
export const TDMS_EPOCH_1970 = 2_082_844_800;

const MAX_SEGMENTS = 1 << 22;
const MAX_OBJECTS = 65_536;
const MAX_META_BYTES = 64 << 20;
const MAX_PROPS_KEPT = 256;
const MAX_TEXT = 1024;
const MAX_SCALERS = 64;
const WINDOW = 1 << 16;

/** How a value is stored. */
export type Dec = 'i8' | 'u8' | 'i16' | 'u16' | 'i32' | 'u32' | 'i64' | 'u64' | 'f32' | 'f64' | 'bool' | 'ts' | 'c64' | 'c128' | 'str' | 'void';

export const DEC_BYTES: Readonly<Record<Dec, number>> = { i8: 1, u8: 1, i16: 2, u16: 2, i32: 4, u32: 4, i64: 8, u64: 8, f32: 4, f64: 8, bool: 1, ts: 16, c64: 8, c128: 16, str: 0, void: 0 };

/** TDMS data types (tdsDataType) the reader knows the size of. */
const TYPES: Readonly<Record<number, Dec>> = {
  0: 'void', 1: 'i8', 2: 'i16', 3: 'i32', 4: 'i64', 5: 'u8', 6: 'u16', 7: 'u32', 8: 'u64', 9: 'f32', 10: 'f64',
  0x19: 'f32', 0x1a: 'f64', 0x20: 'str', 0x21: 'bool', 0x44: 'ts', 0x08000c: 'c64', 0x10000d: 'c128',
};
const UNKNOWN_TYPES: Readonly<Record<number, string>> = { 11: 'extended floats', 0x1b: 'extended floats with a unit', 0x4f: 'fixed-point numbers', 0xffffffff: 'DAQmx raw data without its index' };
/** The DAQmx scalers' own type codes. */
const DAQMX_TYPES: Readonly<Record<number, Dec>> = { 0: 'u8', 1: 'i8', 2: 'u16', 3: 'i16', 4: 'u32', 5: 'i32', 6: 'u64', 7: 'i64', 8: 'f32', 9: 'f64', 0xffffffff: 'ts' };
/** A channel's data type for DAQmx raw data (its values come from the scalers and NI's scaling properties). */
export const DAQMX_RAW_TYPE = 0xffffffff;

export const decOf = (type: number): Dec | undefined => TYPES[type];

/** A time stamp: whole seconds since 1904-01-01 UTC and the fraction of a second (2^-64 units, as a number in [0, 1)). */
export interface TdmsTime {
  s: number;
  f: number;
}
export type PropValue = number | string | boolean | TdmsTime;

export const isTime = (v: PropValue | undefined): v is TdmsTime => typeof v === 'object' && v !== null;

/** Epoch seconds (1970) of a TDMS time, or null for the zero time LabVIEW writes for "no start time". */
export function tdmsEpoch(t: TdmsTime): number | null {
  return t.s === 0 && t.f === 0 ? null : t.s - TDMS_EPOCH_1970 + t.f;
}

/** ISO text of a TDMS time, to the microsecond. */
export function tdmsTimeText(t: TdmsTime): string {
  const ms = Math.floor(t.f * 1000);
  const d = new Date((t.s - TDMS_EPOCH_1970) * 1000 + ms);
  if (Number.isNaN(d.getTime())) return `${t.s} s after 1904-01-01`;
  const us = Math.floor(t.f * 1e6) - ms * 1000;
  return d.toISOString().replace('Z', `${String(us).padStart(3, '0')}Z`);
}

/** A DAQmx scaler: where a channel's samples sit in a row of a raw buffer. */
export interface Scaler {
  dec: Dec;
  buffer: number;
  /** Byte offset in the row (format-changing), or the bit offset's byte (digital line). */
  off: number;
  /** Bit in that byte for a digital line scaler, else -1. */
  bit: number;
  id: number;
}

export interface RawIndex {
  type: number;
  /** Values per chunk (DAQmx: the chunk size in rows). */
  n: number;
  /** Bytes per chunk (plain data). */
  bytes: number;
  scalers: Scaler[] | null;
  widths: number[] | null;
}

export interface Entry {
  obj: number;
  idx: RawIndex | null;
}

/** Where a value of an object is in a block's rows: `role` 0 is the value (or a complex number's real part), 1 its imaginary part; DAQmx: the scaler id. */
export interface Part {
  obj: number;
  off: number;
  dec: Dec;
  bit: number;
  role: number;
}

/** Rows of `width` bytes; a chunk is its blocks one after another. */
export interface Block {
  rows: number;
  width: number;
  parts: Part[];
}

export interface Segment {
  index: number;
  dataAt: number;
  le: boolean;
  blocks: Block[];
  /** Repetitions of the blocks (1 when the chunks were joined into one block of rows). */
  chunks: number;
}

export interface TObj {
  path: string;
  group: string | null;
  channel: string | null;
  props: Map<string, PropValue>;
  /** Properties seen but not kept (past `MAX_PROPS_KEPT`). */
  dropped: number;
  /** The data type of the first raw data index, or -1. */
  type: number;
  daqmx: boolean;
  /** Every DAQmx scaler of the channel is a digital line. */
  digitalLine: boolean;
  /** The id of the channel's first DAQmx scaler, or -1. */
  sid: number;
  /** Values read for the channel over all segments. */
  total: number;
  problem: string | null;
}

export interface TdmsScan {
  objs: TObj[];
  segments: Segment[];
  count: number;
  version: number;
  orders: Set<'little' | 'big'>;
  layouts: Set<string>;
  warnings: string[];
}

/** Reads `[off, off + n)` through a 64 KiB window, so the lead-ins and metadata of small segments are read together. */
class Window {
  private buf: Uint8Array = new Uint8Array(0);
  private at = 0;
  constructor(private readonly src: { size: number; read(o: number, n: number): Promise<Uint8Array> }) {}
  async get(off: number, n: number): Promise<Uint8Array> {
    if (off >= this.at && off + n <= this.at + this.buf.length) return this.buf.subarray(off - this.at, off - this.at + n);
    this.buf = await this.src.read(off, Math.max(n, WINDOW));
    this.at = off;
    return this.buf.subarray(0, Math.min(n, this.buf.length));
  }
}

const utf8 = new TextDecoder('utf-8');

/** A cursor over one segment's metadata, in its byte order; every read is checked against the bytes left. */
class Cur {
  p = 0;
  private readonly v: DataView;
  constructor(private readonly b: Uint8Array, private readonly le: boolean, private readonly fail: (d: string) => FormatError) {
    this.v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  }
  left(): number {
    return this.b.length - this.p;
  }
  need(n: number): void {
    if (!(n <= this.left())) throw this.fail('its metadata ends inside an entry');
  }
  u8(): number {
    this.need(1);
    return this.b[this.p++];
  }
  u16(): number {
    this.need(2);
    const x = this.v.getUint16(this.p, this.le);
    this.p += 2;
    return x;
  }
  u32(): number {
    this.need(4);
    const x = this.v.getUint32(this.p, this.le);
    this.p += 4;
    return x;
  }
  i32(): number {
    this.need(4);
    const x = this.v.getInt32(this.p, this.le);
    this.p += 4;
    return x;
  }
  u64(): number {
    this.need(8);
    const lo = this.v.getUint32(this.p + (this.le ? 0 : 4), this.le);
    const hi = this.v.getUint32(this.p + (this.le ? 4 : 0), this.le);
    this.p += 8;
    return hi * 4294967296 + lo;
  }
  i64(): number {
    this.need(8);
    const lo = this.v.getUint32(this.p + (this.le ? 0 : 4), this.le);
    const hi = this.v.getInt32(this.p + (this.le ? 4 : 0), this.le);
    this.p += 8;
    return hi * 4294967296 + lo;
  }
  f32(): number {
    this.need(4);
    const x = this.v.getFloat32(this.p, this.le);
    this.p += 4;
    return x;
  }
  f64(): number {
    this.need(8);
    const x = this.v.getFloat64(this.p, this.le);
    this.p += 8;
    return x;
  }
  str(): string {
    const n = this.u32();
    this.need(n);
    const s = utf8.decode(this.b.subarray(this.p, this.p + n));
    this.p += n;
    return s;
  }
  time(): TdmsTime {
    let s: number;
    let f: number;
    if (this.le) {
      f = this.u64();
      s = this.i64();
    } else {
      s = this.i64();
      f = this.u64();
    }
    return { s, f: f / 18446744073709551616 };
  }
}

/** A property value of `type`; a type of unknown size cannot be stepped over, so the file is not read. */
function readValue(c: Cur, type: number, file: string): PropValue {
  switch (TYPES[type]) {
    case 'i8': {
      const x = c.u8();
      return x > 127 ? x - 256 : x;
    }
    case 'u8': return c.u8();
    case 'i16': {
      const u = c.u16();
      return u > 32767 ? u - 65536 : u;
    }
    case 'u16': return c.u16();
    case 'i32': return c.i32();
    case 'u32': return c.u32();
    case 'i64': return c.i64();
    case 'u64': return c.u64();
    case 'f32': return c.f32();
    case 'f64': return c.f64();
    case 'str': {
      const s = c.str();
      return s.length > MAX_TEXT ? s.slice(0, MAX_TEXT) : s;
    }
    case 'bool': return c.u8() !== 0;
    case 'ts': return c.time();
    case 'c64': {
      const re = c.f32();
      return `${re}${fmtIm(c.f32())}`;
    }
    case 'c128': {
      const re = c.f64();
      return `${re}${fmtIm(c.f64())}`;
    }
    case 'void': return '';
    default:
      throw tdmsNotRead(file, `a property of ${UNKNOWN_TYPES[type] ?? `type 0x${type.toString(16)}`}`);
  }
}

const fmtIm = (im: number) => (im < 0 || Object.is(im, -0) ? `${im}j` : `+${im}j`);

/** The group and channel of an object path (`/`, `/'g'`, `/'g'/'c'`, a quote doubled inside a name); null for others. */
export function splitPath(path: string): { group: string | null; channel: string | null } | null {
  if (path === '/') return { group: null, channel: null };
  const names: string[] = [];
  let i = 0;
  while (i < path.length) {
    if (path[i] !== '/' || path[i + 1] !== "'") return null;
    i += 2;
    let name = '';
    for (;;) {
      if (i >= path.length) return null;
      if (path[i] === "'") {
        if (path[i + 1] === "'") {
          name += "'";
          i += 2;
          continue;
        }
        i++;
        break;
      }
      name += path[i++];
    }
    names.push(name);
  }
  if (names.length === 1) return { group: names[0], channel: null };
  if (names.length === 2) return { group: names[0], channel: names[1] };
  return null;
}

/** The raw data index after its header (`head`, the index's length for plain data, or a DAQmx header). */
function readIndex(c: Cur, head: number, file: string): RawIndex {
  const type = c.u32();
  const dim = c.u32();
  const n = c.u64();
  if (dim !== 1) throw tdmsDamaged(file, `a raw data index has ${dim} dimensions (TDMS has only 1)`);
  if (head === DAQMX_FORMAT || head === DAQMX_DIGITAL || head === DAQMX_DIGITAL_DOC) {
    const digital = head !== DAQMX_FORMAT;
    const count = c.u32();
    if (count > MAX_SCALERS) throw tdmsDamaged(file, `a channel names ${count} DAQmx scalers`);
    const scalers: Scaler[] = [];
    for (let k = 0; k < count; k++) {
      const code = c.u32();
      const buffer = c.u32();
      const off = c.u32();
      if (digital) c.u8();
      else c.u32();
      const id = c.u32();
      const dec = DAQMX_TYPES[code];
      if (!dec) throw tdmsNotRead(file, `DAQmx samples of type code ${code}`);
      if (digital && /^[fct]/.test(dec)) throw tdmsDamaged(file, `a digital line scaler reads ${dec} samples`);
      scalers.push(digital ? { dec, buffer, off: Math.floor(off / 8), bit: off % 8, id } : { dec, buffer, off, bit: -1, id });
    }
    const nw = c.u32();
    if (nw > MAX_SCALERS) throw tdmsDamaged(file, `a DAQmx index names ${nw} raw buffers`);
    const widths: number[] = [];
    for (let k = 0; k < nw; k++) widths.push(c.u32());
    if (type !== DAQMX_RAW_TYPE && count !== 1) throw tdmsDamaged(file, `a DAQmx channel of a plain type has ${count} scalers`);
    return { type, n, bytes: 0, scalers, widths };
  }
  const dec = TYPES[type];
  if (dec === undefined) {
    if (n === 0) return { type, n, bytes: 0, scalers: null, widths: null };
    throw tdmsNotRead(file, UNKNOWN_TYPES[type] ?? `values of type 0x${type.toString(16)}`);
  }
  const bytes = dec === 'str' ? c.u64() : n * DEC_BYTES[dec];
  if (dec === 'void' && n !== 0) throw tdmsDamaged(file, 'a channel of type void holds values');
  return { type, n, bytes, scalers: null, widths: null };
}

/** The parts of an object's values in a plain row (`off` its first byte). */
function plainParts(obj: number, dec: Dec, off: number): Part[] {
  if (dec === 'c64') return [{ obj, off, dec: 'f32', bit: -1, role: 0 }, { obj, off: off + 4, dec: 'f32', bit: -1, role: 1 }];
  if (dec === 'c128') return [{ obj, off, dec: 'f64', bit: -1, role: 0 }, { obj, off: off + 8, dec: 'f64', bit: -1, role: 1 }];
  return [{ obj, off, dec, bit: -1, role: 0 }];
}

interface Layout {
  blocks: Block[];
  chunks: number;
  rest: number;
  /** Rows each object gets from this segment. */
  rows: Map<number, number>;
  kind: string;
}

/** How a segment's data is laid out, and how many values each object gets from its `len` bytes. */
function layout(list: Entry[], len: number, inter: boolean, file: string, where: string): Layout {
  const data = list.filter((e) => e.idx && (e.idx.scalers ? e.idx.n > 0 : e.idx.bytes > 0));
  const rows = new Map<number, number>();
  if (data.length === 0 || len === 0) return { blocks: [], chunks: 0, rest: len, rows, kind: '' };
  const daq = data.filter((e) => e.idx!.scalers);
  let blocks: Block[];
  let kind: string;
  if (daq.length) {
    if (daq.length !== data.length) throw tdmsNotRead(file, `DAQmx and other data in one segment (${where})`);
    kind = 'DAQmx raw';
    const widths = daq[0].idx!.widths!;
    const sizes = widths.map(() => 0);
    for (const e of daq) {
      const w = e.idx!.widths!;
      if (w.length !== widths.length || w.some((x, k) => x !== widths[k])) throw tdmsDamaged(file, `its DAQmx channels name different raw buffers (${where})`);
      for (const s of e.idx!.scalers!) {
        if (s.buffer >= widths.length) throw tdmsDamaged(file, `a DAQmx scaler names raw buffer ${s.buffer} of ${widths.length} (${where})`);
        if (s.off + DEC_BYTES[s.dec] > widths[s.buffer]) throw tdmsDamaged(file, `a DAQmx scaler reads past its ${widths[s.buffer]}-byte row (${where})`);
        sizes[s.buffer] = Math.max(sizes[s.buffer], e.idx!.n);
      }
    }
    blocks = [];
    for (let b = 0; b < widths.length; b++) {
      if (sizes[b] === 0) continue;
      const parts: Part[] = [];
      for (const e of daq) for (const s of e.idx!.scalers!) if (s.buffer === b) parts.push({ obj: e.obj, off: s.off, dec: s.dec, bit: s.bit, role: s.id });
      blocks.push({ rows: sizes[b], width: widths[b], parts });
    }
  } else if (inter && !(data.length === 1 && TYPES[data[0].idx!.type] === 'str')) {
    kind = 'interleaved';
    const n = data[0].idx!.n;
    const parts: Part[] = [];
    let width = 0;
    for (const e of data) {
      const dec = TYPES[e.idx!.type]!;
      if (dec === 'str') throw tdmsNotRead(file, `interleaved text channels (${where})`);
      if (e.idx!.n !== n) throw tdmsDamaged(file, `the channels of an interleaved segment hold different numbers of values (${where})`);
      parts.push(...plainParts(e.obj, dec, width));
      width += DEC_BYTES[dec];
    }
    blocks = [{ rows: n, width, parts }];
  } else {
    kind = 'contiguous';
    blocks = data.map((e) => {
      const dec = TYPES[e.idx!.type]!;
      return dec === 'str' ? { rows: e.idx!.bytes, width: 1, parts: [] } : { rows: e.idx!.n, width: DEC_BYTES[dec], parts: plainParts(e.obj, dec, 0) };
    });
  }
  for (const b of blocks) if (!(b.width >= 1)) throw tdmsDamaged(file, `a raw buffer of ${b.width} bytes per row (${where})`);
  let chunks: number;
  let rest: number;
  if (blocks.length === 1) {
    // One block per chunk: the chunks are one run of rows, and a cut chunk still gives its whole rows.
    const b = blocks[0];
    const all = Math.floor(len / b.width);
    rest = len - all * b.width;
    blocks = [{ rows: all, width: b.width, parts: b.parts }];
    chunks = 1;
  } else {
    let per = 0;
    for (const b of blocks) per += b.rows * b.width;
    chunks = per > 0 ? Math.floor(len / per) : 0;
    rest = len - chunks * per;
  }
  for (const b of blocks) for (const p of b.parts) if (!rows.has(p.obj)) rows.set(p.obj, b.rows * chunks);
  // Text channels are counted (to be named as not read), never read.
  for (const e of data) if (TYPES[e.idx!.type] === 'str') rows.set(e.obj, e.idx!.n * (blocks.length === 1 && blocks[0].parts.length === 0 ? Math.floor(len / Math.max(1, e.idx!.bytes)) : chunks));
  return { blocks, chunks, rest, rows, kind };
}

/**
 * Reads every segment's lead-in and metadata (not the raw data): the objects with their merged properties, each
 * segment's layout, and how many values each channel has. `tick` lets a long scan yield.
 */
export async function scanTdms(src: { size: number; read(o: number, n: number): Promise<Uint8Array> }, file: string, tick: () => Promise<void>): Promise<TdmsScan> {
  const size = src.size;
  const win = new Window(src);
  const objs: TObj[] = [];
  const byPath = new Map<string, number>();
  const lastIndex = new Map<number, RawIndex>();
  const segments: Segment[] = [];
  const warnings: string[] = [];
  const orders = new Set<'little' | 'big'>();
  const layouts = new Set<string>();
  let prev: Entry[] | null = null;
  let pos = 0;
  let count = 0;
  let version = 0;
  let cutRest = 0;
  let oddRest = 0;
  let oddFirst = -1;
  const damaged = (d: string) => tdmsDamaged(file, d);

  const objectOf = (path: string): number => {
    let k = byPath.get(path);
    if (k !== undefined) return k;
    if (objs.length >= MAX_OBJECTS) throw tdmsNotRead(file, `more than ${MAX_OBJECTS} objects`);
    const sp = splitPath(path);
    k = objs.length;
    objs.push({ path, group: sp ? sp.group : null, channel: sp ? sp.channel : path, props: new Map(), dropped: 0, type: -1, daqmx: false, digitalLine: true, sid: -1, total: 0, problem: sp ? null : 'an object path the reader does not know' });
    byPath.set(path, k);
    return k;
  };

  while (pos + LEAD_IN <= size) {
    const lead = await win.get(pos, LEAD_IN);
    const tag = String.fromCharCode(lead[0], lead[1], lead[2], lead[3]);
    if (tag !== 'TDSm') {
      if (count === 0) throw damaged('it does not start with a segment (TDSm)');
      warnings.push(`${file}: the bytes after segment ${count} (from byte ${pos}) are not a segment; the file was read up to there.`);
      break;
    }
    const lv = new DataView(lead.buffer, lead.byteOffset, LEAD_IN);
    const toc = lv.getUint32(4, true);
    const le = !(toc & TOC_BIG_ENDIAN);
    const ver = lv.getUint32(8, le);
    const nextLo = lv.getUint32(le ? 12 : 16, le);
    const nextHi = lv.getUint32(le ? 16 : 12, le);
    const metaLen = lv.getUint32(le ? 24 : 20, le) * 4294967296 + lv.getUint32(le ? 20 : 24, le);
    if (count === 0) version = ver;
    let incomplete = nextLo === 0xffffffff && nextHi === 0xffffffff;
    const nextLen = nextHi * 4294967296 + nextLo;
    let end = incomplete ? size : pos + LEAD_IN + nextLen;
    if (!incomplete && metaLen > nextLen) throw damaged(`segment ${count + 1} has more metadata (${metaLen} bytes) than bytes (${nextLen})`);
    if (end > size) {
      end = size;
      incomplete = true;
    }
    const dataAt = pos + LEAD_IN + metaLen;
    if (dataAt > end) {
      if (count === 0) throw damaged('the file ends inside its first segment\'s metadata');
      warnings.push(`${file}: the file ends inside the metadata of segment ${count + 1}; the ${count} segments before it were read.`);
      break;
    }
    const where = `segment ${count + 1}`;
    let list: Entry[];
    if (toc & TOC_META) {
      if (metaLen > MAX_META_BYTES) throw tdmsNotRead(file, `${metaLen} bytes of metadata in one segment`);
      const c = new Cur(await win.get(pos + LEAD_IN, metaLen), le, damaged);
      const fresh = (toc & TOC_NEW_LIST) !== 0 || prev === null;
      list = fresh ? [] : prev!.slice();
      const at = new Map<number, number>();
      if (!fresh) list.forEach((e, i) => at.set(e.obj, i));
      const n = c.u32();
      if (n * 12 > c.left()) throw damaged(`${where} names ${n} objects in ${metaLen} bytes`);
      for (let k = 0; k < n; k++) {
        const o = objectOf(c.str());
        const head = c.u32();
        let idx: RawIndex | null;
        if (head === NO_DATA) idx = null;
        else if (head === SAME_AS_BEFORE) {
          idx = lastIndex.get(o) ?? null;
          if (!idx) throw damaged(`${objs[o].path} reuses a raw data index it never had (${where})`);
        } else {
          idx = readIndex(c, head, file);
          lastIndex.set(o, idx);
          const obj = objs[o];
          if (obj.type === -1) obj.type = idx.type;
          else if (obj.type !== idx.type && !obj.problem) obj.problem = 'its data type changes between segments';
          if (idx.scalers) {
            if (!obj.daqmx && idx.scalers.length) obj.sid = idx.scalers[0].id;
            obj.daqmx = true;
            if (idx.scalers.some((s) => s.bit < 0)) obj.digitalLine = false;
          }
        }
        const i = at.get(o);
        if (i !== undefined) list[i] = { obj: o, idx };
        else {
          at.set(o, list.length);
          list.push({ obj: o, idx });
        }
        const np = c.u32();
        if (np * 8 > c.left()) throw damaged(`${objs[o].path} names ${np} properties in ${c.left()} bytes (${where})`);
        const props = objs[o].props;
        for (let q = 0; q < np; q++) {
          const name = c.str();
          const v = readValue(c, c.u32(), file);
          if (props.has(name) || props.size < MAX_PROPS_KEPT) props.set(name, v);
          else objs[o].dropped++;
        }
      }
    } else {
      if (prev === null) throw damaged(`${where} repeats the metadata of a segment before it, but it is the first`);
      list = prev;
    }
    prev = list;
    const len = toc & TOC_RAW ? end - dataAt : 0;
    const lay = layout(list, len, (toc & TOC_INTERLEAVED) !== 0, file, where);
    if (lay.blocks.length) {
      segments.push({ index: count, dataAt, le, blocks: lay.blocks, chunks: lay.chunks });
      for (const [o, r] of lay.rows) objs[o].total += r;
      orders.add(le ? 'little' : 'big');
      layouts.add(lay.kind);
    }
    if (lay.rest > 0) {
      if (incomplete) cutRest = lay.rest;
      else {
        oddRest += lay.rest;
        if (oddFirst < 0) oddFirst = count + 1;
      }
    }
    count++;
    if (count > MAX_SEGMENTS) throw tdmsNotRead(file, `more than ${MAX_SEGMENTS} segments`);
    if (incomplete) {
      warnings.push(`${file}: its last segment is cut off (the program writing it may have stopped)${cutRest ? `; ${cutRest} bytes after its last whole chunk were left out` : ''}.`);
      break;
    }
    pos = end;
    if ((count & 255) === 0) await tick();
  }
  if (count === 0) throw damaged('it is shorter than a segment lead-in');
  if (oddRest) warnings.push(`${file}: ${oddRest} bytes in ${oddFirst > 0 ? `segment ${oddFirst} and later` : 'some segments'} are not a whole chunk and were left out.`);
  return { objs, segments, count, version, orders, layouts, warnings };
}

/** One step of NI's scaling (a channel's `NI_Scale[k]_…` properties). */
export type ScaleStep = { kind: 'linear'; a: number; b: number } | { kind: 'poly'; c: number[] };

/**
 * A channel's scaling: the value of the last scale, following each scale's input source down to the raw data
 * (`root` -1) or a DAQmx scaler (`root` its id). `unsupported` names a scale type the reader does not apply: the
 * root values are then read unscaled. Null when the channel has no scaling or says it is already scaled.
 */
export interface Scaling {
  root: number;
  steps: ScaleStep[];
  unsupported: string | null;
}

const num = (v: PropValue | undefined): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function scalingOf(p: Map<string, PropValue>): Scaling | null | undefined {
  let n = num(p.get('NI_Number_Of_Scales'));
  if (n === null) {
    n = 0;
    for (const k of p.keys()) {
      const m = /^NI_Scale\[(\d+)\]_Scale_Type$/.exec(k);
      if (m) n = Math.max(n, Number(m[1]) + 1);
    }
  }
  if (!(n > 0)) return undefined;
  if (p.get('NI_Scaling_Status') === 'scaled') return null;
  const steps: ScaleStep[] = [];
  let k = Math.min(n, 64) - 1;
  for (let guard = 0; guard < 64; guard++) {
    const type = p.get(`NI_Scale[${k}]_Scale_Type`);
    if (type === undefined) return { root: k, steps: steps.reverse(), unsupported: null };
    let input: number | null;
    if (type === 'Linear') {
      const a = num(p.get(`NI_Scale[${k}]_Linear_Slope`));
      const b = num(p.get(`NI_Scale[${k}]_Linear_Y_Intercept`));
      if (a === null || b === null) return { root: -1, steps: [], unsupported: 'a linear scale without its slope' };
      steps.push({ kind: 'linear', a, b });
      input = num(p.get(`NI_Scale[${k}]_Linear_Input_Source`));
    } else if (type === 'Polynomial') {
      const m = num(p.get(`NI_Scale[${k}]_Polynomial_Coefficients_Size`)) ?? 4;
      const c: number[] = [];
      for (let i = 0; i < Math.min(m, 64); i++) {
        const v = num(p.get(`NI_Scale[${k}]_Polynomial_Coefficients[${i}]`));
        if (v === null) return { root: -1, steps: [], unsupported: 'a polynomial scale without its coefficients' };
        c.push(v);
      }
      steps.push({ kind: 'poly', c });
      input = num(p.get(`NI_Scale[${k}]_Polynomial_Input_Source`));
    } else if (type === 'AdvancedAPI') input = num(p.get(`NI_Scale[${k}]_AdvancedAPI_Input_Source`));
    else return { root: rootOf(p, n), steps: [], unsupported: `${String(type)} scaling` };
    if (input === null || input === 0xffffffff) return { root: -1, steps: steps.reverse(), unsupported: null };
    if (!(input >= 0 && input < k)) return { root: -1, steps: [], unsupported: 'a scale whose input is not an earlier scale' };
    k = input;
  }
  return { root: -1, steps: [], unsupported: 'scales that go round in a loop' };
}

/** The DAQmx scaler (the first scale without a type) an unapplied chain would start from, or the raw data. */
function rootOf(p: Map<string, PropValue>, n: number): number {
  for (let k = 0; k < n; k++) if (p.get(`NI_Scale[${k}]_Scale_Type`) === undefined) return k;
  return -1;
}

/** A channel's scaling from its own properties, else its group's, else the file's (as NI's readers look them up). */
export function channelScaling(obj: TObj, group: TObj | undefined, root: TObj | undefined): Scaling | null {
  for (const o of [obj, group, root]) {
    if (!o) continue;
    const s = scalingOf(o.props);
    if (s !== undefined) return s;
  }
  return null;
}
