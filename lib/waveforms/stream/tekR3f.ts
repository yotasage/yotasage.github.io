/**
 * Tektronix RSA306B / RSA API IF streaming files (plotter step N1d-3; layout in docs/plotter/notes-N1d.md §3.3, from
 * the RSA API Programming Reference 077-1031-04, "Streaming IF Sample Data File Format", Table 5):
 *
 * - A 16384-byte little-endian header: the ID `Tektronix RSA300 Data File`, the endian check `0x12345678` at 512, the
 *   instrument (serial, nomenclature), the settings (reference level, RF centre, temperature, trigger), the file data
 *   type (161: 16-bit IF samples) at 2048, the frame descriptor at 2052 (offset of the first frame, frame size, sample
 *   offset in a frame, samples per frame, offset and size of the non-sample part), the IF centre, sample rate and
 *   bandwidth, the time stamps, and at 3072 the gain scaling factor (volts per IF count into 50 Ω).
 * - `.r3f`: the header, then frames as the descriptor says (the RSA API writes 16384-byte frames of 8178 int16 samples
 *   and a 28-byte footer, but nothing here is hard-coded). Only whole frames are read. The footer's frame counter is
 *   checked (layout not confirmed: `FOOTER` below); a gap moves the following frames' time by the frames missing, a
 *   repeat or step back keeps the time running, both with a warning and a line in the source record, which also lists
 *   the trigger indicators.
 * - `.r3h` + `.r3a`: the same header with a zero descriptor, and the bare int16 samples from byte 0 of the `.r3a`; paired
 *   by name on the page as the RTB pairs are; either file alone is refused naming the other.
 *
 * The samples are real IF samples, one channel `IF` in volts = count × gain factor (counts when the header gives no
 * gain), on `X = i / rate`. The header is read and every size checked before anything is allocated (`damaged`
 * otherwise); the samples are written at the chosen precision as the file arrives (`eachUnit`).
 */

import { FormatError, FORMAT_NAMES } from '../detect';
import type { StoragePrecision } from '../limits';
import { sourceField, sourceInfo, type InstrumentInfo, type SourceField, type SourceInfo } from '../sourceInfo';
import { basenameNoExt, makeWaveformId, type ParseOptions, type WaveformDataset } from '../types';
import { eachUnit } from './binary';
import { ColumnSink } from './columns';
import type { StreamedRead } from './csv';
import { type ByteSource, type StreamControl, Ticker } from './source';

/** The header's size (`.r3h`, and the start of every `.r3f`). */
export const R3_HEADER_BYTES = 16384;
export const R3_ID = 'Tektronix RSA300 Data File';
const ENDIAN_CHECK = 0x12345678;
/** File data type 161: 16-bit IF samples (the only type Table 5 defines). */
const IF16 = 161;
/** The largest frame taken (the RSA API writes 16384 bytes). */
const MAX_FRAME = 1 << 24;
/** Sample rates above this are not a header value (the RSA306B samples at 112 MS/s). */
const MAX_RATE = 1e12;
/** A record at least this long gets the clock axis from its start time (as the LeCroy and TDMS readers). */
const CLOCK_MIN_SPAN = 0.1;
/** A counter jump of more frames than this is taken as a counter fault, not lost frames (2^20 frames ≈ 77 s at 112 MS/s). */
const MAX_GAP_FRAMES = 1 << 20;
/** Lines of gaps and trigger positions kept in the source record. */
const MAX_LISTED = 8;

/**
 * The 28-byte frame footer as read here: 8 reserved bytes, the frame counter (u32), trigger 2 and trigger 1 indices
 * (u16, a sample index in the frame), the time sync index and the frame status (u16), the frame time stamp (u64).
 * **Not confirmed** (notes-N1d §7): an index at or past the frame's samples is no trigger.
 */
const FOOTER = { bytes: 28, counter: 8, trigger2: 12, trigger1: 14, timeSync: 16, status: 18, stamp: 20 } as const;

/** What the header says, and the source record it gives. */
export interface R3Layout {
  /** `r3f`: frames in the file itself; `r3a`: the bare samples of a `.r3a` from byte 0. */
  kind: 'r3f' | 'r3a';
  /** Samples per second. */
  rate: number;
  /** Volts per count (1 when the header gives no gain). */
  scale: number;
  unit: string;
  /** Where the frames (or the `.r3a`'s samples) start, and how many whole frames (`r3a`: 0). */
  dataAt: number;
  frames: number;
  frameSize: number;
  sampleOffset: number;
  samplesPerFrame: number;
  footerOffset: number;
  footerSize: number;
  /** Samples in all. */
  n: number;
  ifCentre: number;
  rfCentre: number;
  /** Epoch seconds of the first sample, or null. */
  start: number | null;
  warnings: string[];
  fields: SourceField[];
  instrument: InstrumentInfo;
}

function damaged(file: string, detail: string): FormatError {
  const name = FORMAT_NAMES['tek-r3f'];
  return new FormatError('damaged', { file, format: name, detail, fixes: 'raw-samples', rawType: 'int16', rawOrder: 'le' }, `${file} looks like a ${name} file, but ${detail}.`);
}

const latin1 = /* @__PURE__ */ new TextDecoder('latin1');

/** A NUL-ended string of at most `max` bytes, printable characters only. */
function cstr(b: Uint8Array, at: number, max: number): string {
  let end = at;
  while (end < at + max && b[end] !== 0) end++;
  return latin1.decode(b.subarray(at, end)).replace(/[^\x20-\x7e\xa0-\xff]/g, '').trim();
}

/** Whether `head` (at least 512 bytes when the file is longer) starts with the R3F/R3H ID string. */
export function isR3Header(head: Uint8Array): boolean {
  if (head.length < R3_ID.length + 1) return false;
  for (let i = 0; i < R3_ID.length; i++) if (head[i] !== R3_ID.charCodeAt(i)) return false;
  return head[R3_ID.length] === 0;
}

/** V.V.W in 4 bytes (1, 1, 2; **not confirmed**); empty when all zero. */
function version(v: DataView, at: number): string {
  const a = v.getUint8(at);
  const b = v.getUint8(at + 1);
  const c = v.getUint16(at + 2, true);
  return a === 0 && b === 0 && c === 0 ? '' : `${a}.${b}.${c}`;
}

/** Seven int32 (year, month, day, hour, minute, second, nanosecond): the parts, or null when zero or out of range. */
function dateParts(v: DataView, at: number): number[] | null {
  const p = Array.from({ length: 7 }, (_, k) => v.getInt32(at + 4 * k, true));
  const [y, mo, d, h, mi, s, ns] = p;
  if (y < 1970 || y > 2200 || mo < 1 || mo > 12 || d < 1 || d > 31 || h < 0 || h > 23 || mi < 0 || mi > 59 || s < 0 || s > 60 || ns < 0 || ns > 999_999_999) return null;
  return p;
}

const pad = (x: number, n = 2) => String(x).padStart(n, '0');
const stamp = (p: number[]) => `${p[0]}-${pad(p[1])}-${pad(p[2])} ${pad(p[3])}:${pad(p[4])}:${pad(p[5])}.${pad(p[6], 9)}`;
const utcEpoch = (p: number[]) => Date.UTC(p[0], p[1] - 1, p[2], p[3], p[4], p[5]) / 1000 + p[6] / 1e9;
const localEpoch = (p: number[]) => new Date(p[0], p[1] - 1, p[2], p[3], p[4], p[5]).getTime() / 1000 + p[6] / 1e9;

/** 112e6 → "112 MS/s", 28e6 → "28 MHz". */
function si(x: number, unit: string): string {
  if (!Number.isFinite(x)) return `? ${unit}`;
  const a = Math.abs(x);
  const [d, p] = a >= 1e9 ? [1e9, 'G'] : a >= 1e6 ? [1e6, 'M'] : a >= 1e3 ? [1e3, 'k'] : [1, ''];
  return `${Number((x / d).toPrecision(6))} ${p}${unit}`;
}

/**
 * Reads and checks a header (`head`: the file's first `R3_HEADER_BYTES`, fewer when the file is shorter). `kind`
 * `r3f`: frames follow in the same file of `size` bytes; `r3a`: the samples are a `.r3a` of `dataSize` bytes.
 */
export function parseR3Header(head: Uint8Array, file: string, kind: 'r3f' | 'r3a', size: number, dataSize = size, dataName = file): R3Layout {
  if (!isR3Header(head)) throw damaged(file, `it does not start with "${R3_ID}"`);
  if (head.length < R3_HEADER_BYTES) throw damaged(file, `it ends after ${head.length} bytes, inside its ${R3_HEADER_BYTES}-byte header`);
  const v = new DataView(head.buffer, head.byteOffset, R3_HEADER_BYTES);
  const check = v.getUint32(512, true);
  if (check !== ENDIAN_CHECK) throw damaged(file, `its endian check at byte 512 is 0x${check.toString(16).padStart(8, '0')}, not 0x12345678 written little-endian`);
  const type = v.getInt32(2048, true);
  if (type !== IF16) throw damaged(file, `its file data type is ${type}, not 161 (16-bit IF samples)`);
  const desc = Array.from({ length: 6 }, (_, k) => v.getInt32(2052 + 4 * k, true));
  const [first, frameSize, sampleOffset, spf, footerOffset, footerSize] = desc;
  const rate = v.getFloat64(2084, true);
  if (!(rate > 0 && rate <= MAX_RATE)) throw damaged(file, `its sample rate ${rate} is not a positive number up to ${MAX_RATE}`);
  const gain = v.getFloat64(3072, true);
  if (!Number.isFinite(gain)) throw damaged(file, 'its gain scaling factor is not a number');
  const warnings: string[] = [];
  let frames = 0;
  let n: number;
  let dataAt = 0;
  if (kind === 'r3f') {
    if (frameSize <= 0 || spf <= 0) throw damaged(file, `its frame descriptor gives ${frameSize} bytes per frame and ${spf} samples per frame (a header without frames is a .r3h)`);
    if (frameSize > MAX_FRAME) throw damaged(file, `its frame size ${frameSize} is over ${MAX_FRAME} bytes`);
    if (first < R3_HEADER_BYTES) throw damaged(file, `its first frame at byte ${first} is inside the ${R3_HEADER_BYTES}-byte header`);
    if (sampleOffset < 0 || spf > (frameSize - sampleOffset) / 2) throw damaged(file, `its ${spf} samples at byte ${sampleOffset} of a frame do not fit in the ${frameSize}-byte frame`);
    if (footerOffset < 0 || footerSize < 0 || footerOffset + footerSize > frameSize) throw damaged(file, `its frame footer of ${footerSize} bytes at byte ${footerOffset} does not fit in the ${frameSize}-byte frame`);
    if (first > size) throw damaged(file, `its first frame at byte ${first} is past the end of the file (${size} bytes)`);
    frames = Math.floor((size - first) / frameSize);
    if (frames === 0) throw damaged(file, `it holds no whole frame of ${frameSize} bytes after its header`);
    const cut = size - first - frames * frameSize;
    if (cut > 0) warnings.push(`The last ${cut} byte(s) of ${file} are a frame cut short; only the ${frames} whole frames were read.`);
    if (footerSize < FOOTER.bytes) warnings.push(`${file} has a frame footer of ${footerSize} bytes, not ${FOOTER.bytes}; the frame counter and triggers were not read.`);
    n = frames * spf;
    dataAt = first;
  } else {
    n = Math.floor(dataSize / 2);
    if (n === 0) throw damaged(dataName, 'it holds no samples');
    if (dataSize % 2) warnings.push(`The last byte of ${dataName} is half a sample and was left out.`);
  }
  const unit = gain === 0 ? '' : 'V';
  if (gain === 0) warnings.push(`${file} gives no gain scaling factor; the samples are shown as counts.`);

  const serial = cstr(head, 532, 64);
  const nomenclature = cstr(head, 596, 32);
  const fpga = version(v, 528);
  const ifCentre = v.getFloat64(2076, true);
  const rfCentre = v.getFloat64(1032, true);
  const wall = dateParts(v, 2108);
  const utc = dateParts(v, 2152);
  const startWall = dateParts(v, 2192);
  const refCount = v.getBigUint64(2136, true);
  const ticks = v.getBigUint64(2144, true);
  const startCount = v.getBigUint64(2184, true);
  // The first sample's time: the UTC reference moved by the sample counts (file format 1.2), else the start wall
  // time (local), else the reference times as they are (wall time taken as local; **not confirmed**).
  const since = startCount > 0n && ticks > 0n ? Number(startCount - refCount) / Number(ticks) : 0;
  const start = utc ? utcEpoch(utc) + since : startWall ? localEpoch(startWall) : wall ? localEpoch(wall) + since : null;

  const f: SourceField[] = [];
  const add = (key: string, value: string | number, u?: string) => {
    if (value !== '') f.push(sourceField(key, value, u));
  };
  add('Content', `Real IF samples at ${si(rate, 'S/s')} around ${si(ifCentre, 'Hz')} (RF centre ${si(rfCentre, 'Hz')})`);
  add('File ID', R3_ID);
  add('File format version', version(v, 516));
  add('API version', version(v, 520));
  add('FX3 firmware', version(v, 524));
  add('FPGA firmware', fpga);
  add('Serial number', serial);
  add('Nomenclature', nomenclature);
  add('Reference level', v.getFloat64(1024, true), 'dBm');
  add('RF centre frequency', rfCentre, 'Hz');
  add('Temperature', v.getFloat64(1040, true), '°C');
  add('Alignment state', v.getInt32(1048, true));
  add('Frequency reference state', v.getInt32(1052, true));
  add('Trigger mode', v.getInt32(1056, true));
  add('Trigger source', v.getInt32(1060, true));
  add('Trigger transition', v.getInt32(1064, true));
  add('Trigger level', v.getFloat64(1068, true), 'dBm');
  add('File data type', type);
  if (kind === 'r3f') {
    add('First frame offset', first, 'B');
    add('Frame size', frameSize, 'B');
    add('Sample offset in frame', sampleOffset, 'B');
    add('Samples per frame', spf);
    add('Footer offset in frame', footerOffset, 'B');
    add('Footer size', footerSize, 'B');
  }
  add('IF centre frequency', ifCentre, 'Hz');
  add('Sample rate', rate, 'S/s');
  add('Usable bandwidth', v.getFloat64(2092, true), 'Hz');
  add('Data corrected', v.getInt32(2100, true));
  add('Reference time type', v.getInt32(2104, true));
  add('Reference wall time', wall ? stamp(wall) : '');
  add('Reference sample count', refCount.toString());
  add('Ticks per second', ticks.toString());
  add('Reference UTC time', utc ? stamp(utc) : '');
  add('Reference time source', v.getInt32(2180, true));
  add('Start sample count', startCount > 0n ? startCount.toString() : '');
  add('Start wall time', startWall ? stamp(startWall) : '');
  add('Gain scaling factor', gain, 'V');
  add('Signal path delay', v.getFloat64(3080, true), 's');
  add('Correction type', v.getInt32(4096, true));
  add('Correction table points', v.getInt32(4352, true));
  return {
    kind,
    rate,
    scale: gain === 0 ? 1 : gain,
    unit,
    dataAt,
    frames,
    frameSize,
    sampleOffset,
    samplesPerFrame: spf,
    footerOffset,
    footerSize,
    n,
    ifCentre,
    rfCentre,
    start,
    warnings,
    fields: f,
    instrument: { vendor: 'Tektronix', ...(nomenclature ? { model: nomenclature } : { family: 'RSA300' }), serial, firmware: fpga ? `FPGA ${fpga}` : '' },
  };
}

/** Whether `head` and `size` are an R3H header file: the ID and exactly the header's bytes (its descriptor is zero). */
export function isR3HeaderOnly(head: Uint8Array, size: number): boolean {
  return isR3Header(head) && size === R3_HEADER_BYTES;
}

async function readHeader(source: ByteSource): Promise<Uint8Array> {
  return source.read(0, Math.min(source.size, R3_HEADER_BYTES));
}

/** The layout of a `.r3f` (reads its header only). */
export async function readR3fLayout(source: ByteSource, file: string): Promise<R3Layout> {
  return parseR3Header(await readHeader(source), file, 'r3f', source.size);
}

/** The layout of a `.r3h` header with its `.r3a` data file of `dataSize` bytes. */
export async function readR3PairLayout(header: ByteSource, headerName: string, dataSize: number, dataName: string): Promise<R3Layout> {
  return parseR3Header(await readHeader(header), headerName, 'r3a', header.size, dataSize, dataName);
}

/** A frame counter event: a gap (frames missing) or a repeat / step back. */
interface CounterEvent {
  frame: number;
  from: number;
  to: number;
  missing: number;
  t: number;
}

/** Reads the samples a layout describes from `data` into the channel IF at the chosen precision. */
export async function streamR3(l: R3Layout, data: ByteSource, name: string, options: ParseOptions & { precision?: StoragePrecision } = {}, control: StreamControl = {}): Promise<StreamedRead> {
  const ticker = new Ticker(control);
  const n = l.n;
  // `exact` checks the rows and the bytes the two columns keep before anything is allocated.
  const sink = new ColumnSink(1, options.precision ?? 'f64', n, 2, true, true);
  await sink.allocateSliced(ticker);
  const x = sink.x;
  const y = sink.channels[0];
  const rate = l.rate;
  const s = l.scale;
  await ticker.pause();
  control.onRows?.(sink);
  await ticker.pause();
  const events: CounterEvent[] = [];
  let gaps = 0;
  let missing = 0;
  let repeats = 0;
  let faults = 0;
  const trig: [number[], number[]] = [[], []];
  const trigCount = [0, 0];
  let firstCounter = -1;
  let lastCounter = -1;
  if (l.kind === 'r3a') {
    await eachUnit(data, 0, 2, n, ticker, control, sink, (v, c, first) => {
      for (let i = first, o = 0, end = first + c; i < end; i++, o += 2) {
        x[i] = i / rate;
        y[i] = v.getInt16(o, true) * s;
      }
      sink.rows = first + c;
    });
  } else {
    const spf = l.samplesPerFrame;
    const fs = l.frameSize;
    const so = l.sampleOffset;
    const fo = l.footerOffset;
    const counted = l.footerSize >= FOOTER.bytes;
    let slot = -1;
    await eachUnit(data, l.dataAt, fs, l.frames, ticker, control, sink, (v, c, firstFrame) => {
      for (let k = 0; k < c; k++) {
        const frame = firstFrame + k;
        const base = k * fs;
        if (counted) {
          const id = v.getUint32(base + fo + FOOTER.counter, true);
          if (frame === 0) {
            firstCounter = id;
            slot = 0;
          } else {
            const d = (id - lastCounter) >>> 0;
            if (d === 1) slot++;
            else if (d > 1 && d - 1 <= MAX_GAP_FRAMES) {
              gaps++;
              missing += d - 1;
              slot += d;
              if (events.length < MAX_LISTED) events.push({ frame, from: lastCounter, to: id, missing: d - 1, t: (slot * spf) / rate });
            } else {
              if (d === 0 || d >= 0x80000000) repeats++;
              else faults++;
              slot++;
              if (events.length < MAX_LISTED) events.push({ frame, from: lastCounter, to: id, missing: d === 0 || d >= 0x80000000 ? 0 : -1, t: (slot * spf) / rate });
            }
          }
          lastCounter = id;
          for (let w = 0; w < 2; w++) {
            const at = v.getUint16(base + fo + (w === 0 ? FOOTER.trigger1 : FOOTER.trigger2), true);
            if (at < spf) {
              trigCount[w]++;
              if (trig[w].length < 2 * MAX_LISTED) trig[w].push(frame, at);
            }
          }
        } else slot = frame;
        const row = frame * spf;
        const t0 = slot * spf;
        for (let i = 0, o = base + so; i < spf; i++, o += 2) {
          x[row + i] = (t0 + i) / rate;
          y[row + i] = v.getInt16(o, true) * s;
        }
      }
      sink.rows = (firstFrame + c) * spf;
    });
  }
  if (sink.rows < n) throw damaged(name, `it ended after ${sink.rows} of its ${n} samples`);
  ticker.end();
  control.onRows?.(sink);

  const warnings = l.warnings.slice();
  const fields = l.fields.slice();
  if (l.kind === 'r3f') {
    fields.push(sourceField('Frames read', l.frames));
    if (firstCounter >= 0) fields.push(sourceField('Frame counter', `${firstCounter} to ${lastCounter}`));
    if (gaps) warnings.push(`${name}: the frame counter skips ${missing} frame(s) in ${gaps} place(s); the time axis jumps over the frames missing.`);
    if (repeats) warnings.push(`${name}: the frame counter repeats or steps back in ${repeats} place(s); those frames were placed after the one before.`);
    if (faults) warnings.push(`${name}: the frame counter jumps by more than ${MAX_GAP_FRAMES} frames in ${faults} place(s), taken as a counter fault; those frames were placed after the one before.`);
    for (const e of events) {
      const what = e.missing > 0 ? `${e.missing} frame(s) missing` : e.missing === 0 ? 'repeat or step back' : 'counter fault';
      fields.push(sourceField(`Frame ${e.frame}`, `counter ${e.from} → ${e.to}: ${what}, at ${e.t} s`));
    }
    const ts = (w: number) => {
      const list: string[] = [];
      for (let k = 0; k < trig[w].length; k += 2) list.push(`frame ${trig[w][k]} sample ${trig[w][k + 1]}`);
      return `${trigCount[w]} of ${l.frames} frames: ${list.join(', ')}${trigCount[w] > list.length ? ', …' : ''}`;
    };
    if (trigCount[0]) fields.push(sourceField('Trigger 1 indicators', ts(0)));
    if (trigCount[1]) fields.push(sourceField('Trigger 2 indicators', ts(1)));
  } else {
    fields.push(sourceField('Samples (.r3a)', n));
  }
  const span = n > 1 ? x[n - 1] : 0;
  const origin = l.start !== null && span >= CLOCK_MIN_SPAN ? l.start : null;
  if (l.start !== null) fields.push(sourceField('Start time', new Date(l.start * 1000).toISOString()));
  const info: SourceInfo = sourceInfo('tekR3f', fields, { instrument: l.instrument, byteOrder: 'little', dataFormat: 'int16 IF' });
  return { ds: r3Dataset(l, name, x, y, warnings, info, origin, options), skipped: { malformed: 0, empty: 0, first: null } };
}

function r3Dataset(l: R3Layout, name: string, x: Float64Array, y: Float64Array | Float32Array, warnings: string[], info: SourceInfo, origin: number | null, options: ParseOptions): WaveformDataset {
  const runLabel = options.runLabel || basenameNoExt(name);
  return {
    id: options.id || makeWaveformId('ds', `${name}:tek-r3f:${l.n}`),
    name,
    runLabel,
    format: 'tek-r3f',
    x,
    xName: 'Time',
    xUnit: 's',
    sampleRateHz: l.rate,
    ...(origin !== null ? { timeOrigin: origin } : {}),
    channels: [{ id: makeWaveformId('ch', `${runLabel}:IF`), name: 'IF', unit: l.unit, kind: 'analog', values: y as Float64Array, group: runLabel }],
    warnings,
    sourceInfo: info,
  };
}

/** Reads a `.r3f` as it arrives. */
export async function streamR3f(source: ByteSource, filename: string, options: ParseOptions & { precision?: StoragePrecision } = {}, control: StreamControl = {}): Promise<StreamedRead> {
  return streamR3(await readR3fLayout(source, filename), source, filename, options, control);
}

/** Reads a `.r3h` header and its `.r3a` data file; the dataset is named after the header. */
export async function streamR3Pair(header: ByteSource, headerName: string, data: ByteSource, dataName: string, options: ParseOptions & { precision?: StoragePrecision } = {}, control: StreamControl = {}): Promise<StreamedRead> {
  const l = await readR3PairLayout(header, headerName, data.size, dataName);
  return streamR3(l, data, headerName, options, control);
}
