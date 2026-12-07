/**
 * Tektronix `.wfm` reference waveform files, WFM#001–#003, both byte orders (N1b-4). Layout from Tektronix's
 * "Reference Waveform File Format" manual as transcribed by RigolWFM's Kaitai descriptions
 * (`tektronix_wfm_00{1,2}_{le,be}_wfm.ksy`, BSD-3) and libtekwfm3's `wfm.h` (the v3 format codes); notes-N1b.md
 * "N1b-4" has the offsets and the decisions:
 *
 * - static file information at 0 (78 bytes), the waveform header at 78 (reference data 88 bytes in WFM#001, 90 after;
 *   explicit dimensions 156 bytes, 160 in WFM#003; implicit 132, 136 in WFM#003; two time bases, the update spec and
 *   the curve object), so the header ends at 820, 822 or 838; FastFrame files then hold N−1 update specs (24 bytes)
 *   and N−1 curve objects (30 bytes) right before the curve buffer;
 * - the curve buffer: per frame `end_of_curve_buffer` bytes, the valid samples from `data_start` to
 *   `postcharge_start` (pre- and post-charge left out), then an 8-byte checksum and, from newer scopes, a `tekmeta!`
 *   block of named values (digital line names, IQ settings);
 * - Y = explicit dimension 1: `scale·raw + offset`; X = implicit dimension 1: `offset + i·scale`.
 *
 * Analog: one channel; FastFrame: one channel per frame on the shared axis (each frame's time is from its own
 * trigger); digital (data type 6, WFM#003): one 0/1 channel per bit; IQ (the `IQ_*` values in `tekmeta!`): I and Q
 * channels from the interleaved pairs, one pair per two steps of the implicit dimension. Everything else is refused
 * with the reason. Headers are read whole before any sample, every size is checked against the file first, and the
 * samples stream in pieces into the columns.
 */

import { checkCount, waveformLimits, type StoragePrecision } from '../limits';
import { basenameNoExt, makeWaveformId, type ParseOptions, type WaveformChannel } from '../types';
import { sourceField, sourceInfo, type SourceField, type SourceInfo } from '../sourceInfo';
import { ColumnSink, type ColumnArray } from './columns';
import type { StreamedRead } from './csv';
import { bitChannel, eachRange } from './keysightBin';
import { type ByteSource, type StreamControl, Ticker } from './source';
import { axisName, decodeSamples, fillAxis, ScaledPut, TEK_SAMPLE_BYTES, tekDamaged, tekNotRead, type TekSampleType } from './tekCommon';
import type { ByteOrder } from '../detect';

const STATIC_BYTES = 78;
const FRAME_SPEC_BYTES = 54;
/** At most this many FastFrames are described (each is a channel, so the channel cap stops far fewer). */
const MAX_FRAMES = 1 << 20;
const META_MAX_BYTES = 65536;
const META_MAX_ENTRIES = 256;
const META_MAX_TEXT = 4096;

/** Explicit-dimension format codes; 6 and 7 exist only in WFM#003 (libtekwfm3 `wfm.h`; 6 is "invalid" before). */
const FORMAT_CODES: readonly TekSampleType[] = ['int16', 'int32', 'uint32', 'uint64', 'float32', 'float64', 'uint8', 'int8'];
const DATA_TYPES = ['scalar measurement', 'scalar constant', 'vector', 'pixel map', 'invalid', 'waveform database', 'digital'];
const STORAGE = ['sample', 'min/max', 'vertical histogram', 'horizontal histogram', 'row order', 'column order'];
/** The families each version comes from (the manual's lists; the file does not name the model). */
const FAMILY: Readonly<Record<number, string>> = {
  1: 'TDS5000/TDS6000/TDS7000',
  2: 'TDS5000B/TDS6000B/C, TDS/CSA7000B, DPO7000, DPO/DSA70000',
  3: 'DPO/MSO5000, DPO7000C, DPO/MSO/DSA70000, MSO4/5/6',
};

export interface TekCurve {
  pre: number;
  data: number;
  post: number;
  postStop: number;
  end: number;
}

export interface TekFrame {
  curve: TekCurve;
  /** Trigger time: whole GMT seconds and the fraction. */
  gmt: number;
  frac: number;
}

export interface TekWfmLayout {
  version: 1 | 2 | 3;
  le: boolean;
  bytesPerPoint: number;
  curveAt: number;
  label: string;
  setType: number;
  dataType: number;
  storage: number;
  type: TekSampleType;
  yScale: number;
  yOffset: number;
  yUnit: string;
  xScale: number;
  xOffset: number;
  xUnit: string;
  recordLength: number;
  frames: TekFrame[];
  /** Valid samples per frame (frame 1's). */
  points: number;
  /** Bytes per frame in the curve buffer. */
  stride: number;
  /** The end of the curve buffer. */
  end: number;
  /** The `tekmeta!` values, in the file's order. */
  meta: Map<string, string | number>;
  /** Frames left out because their sample count differs from the first frame's. */
  leftOut: number[];
  kind: 'analog' | 'digital' | 'iq' | 'minmax';
}

function text(b: Uint8Array, at: number, n: number): string {
  let s = '';
  for (let i = at; i < at + n && b[i] !== 0; i++) if (b[i] >= 0x20 && b[i] < 0x7f) s += String.fromCharCode(b[i]);
  return s.trim();
}

function curveAt(v: DataView, at: number, le: boolean): TekCurve {
  return { pre: v.getUint32(at + 10, le), data: v.getUint32(at + 14, le), post: v.getUint32(at + 18, le), postStop: v.getUint32(at + 22, le), end: v.getUint32(at + 26, le) };
}

/** The `tekmeta!` block: a count, then `key` (u32 length + UTF-8) and a tagged value (1 text, 2 i32, 3 f64, 4 u32). */
export function parseTekMeta(b: Uint8Array, le: boolean): Map<string, string | number> {
  const out = new Map<string, string | number>();
  if (b.length < 12 || String.fromCharCode(...b.subarray(0, 8)) !== 'tekmeta!') return out;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const count = Math.min(v.getUint32(8, le), META_MAX_ENTRIES);
  const dec = new TextDecoder('utf-8', { fatal: false });
  let o = 12;
  for (let k = 0; k < count; k++) {
    if (o + 4 > b.length) break;
    const ks = v.getUint32(o, le);
    o += 4;
    if (ks > META_MAX_TEXT || o + ks + 1 > b.length) break;
    const key = dec.decode(b.subarray(o, o + ks));
    o += ks;
    const tag = b[o++];
    let value: string | number;
    if (tag === 1) {
      if (o + 4 > b.length) break;
      const vs = v.getUint32(o, le);
      o += 4;
      if (vs > META_MAX_TEXT || o + vs > b.length) break;
      value = dec.decode(b.subarray(o, o + vs));
      o += vs;
    } else if (tag === 2 || tag === 4) {
      if (o + 4 > b.length) break;
      value = tag === 2 ? v.getInt32(o, le) : v.getUint32(o, le);
      o += 4;
    } else if (tag === 3) {
      if (o + 8 > b.length) break;
      value = v.getFloat64(o, le);
      o += 8;
    } else break;
    out.set(key, value);
  }
  return out;
}

/** Reads the headers (and the FastFrame table and `tekmeta!` block) and checks every size against the file. */
export async function readTekWfmLayout(source: ByteSource, file: string): Promise<TekWfmLayout> {
  const size = source.size;
  const head = await source.read(0, Math.min(size, 838));
  const order: ByteOrder = head[0] === 0xf0 ? 'be' : 'le';
  const bad = (detail: string, type?: TekSampleType) => tekDamaged('tek-wfm', file, detail, type, order);
  if (head.length < STATIC_BYTES) throw bad('its header ends past the end of the file');
  const le = head[0] === 0x0f && head[1] === 0x0f;
  if (!le && !(head[0] === 0xf0 && head[1] === 0xf0)) throw bad('its byte-order word is neither 0F0F nor F0F0');
  const vtext = text(head, 2, 8);
  const vm = /^:WFM#00([123])$/.exec(vtext);
  if (!vm) throw bad(`its version "${vtext}" is not WFM#001, WFM#002 or WFM#003`);
  const version = Number(vm[1]) as 1 | 2 | 3;
  const ref = version === 1 ? 88 : 90;
  const expBytes = version === 3 ? 160 : 156;
  const impBytes = version === 3 ? 136 : 132;
  const e1 = STATIC_BYTES + ref;
  const i1 = e1 + 2 * expBytes;
  const tb1 = i1 + 2 * impBytes;
  const us = tb1 + 24;
  const cu = us + 24;
  const hdrEnd = cu + 30;
  if (head.length < hdrEnd) throw bad('its header ends past the end of the file');
  const v = new DataView(head.buffer, head.byteOffset, head.byteLength);
  const bpp = head[15];
  const cAt = v.getInt32(16, le);
  const ffm1 = v.getUint32(72, le);
  const setType = v.getInt32(78, le);
  const expCount = v.getUint32(118, le);
  const impCount = v.getUint32(114, le);
  const dataType = v.getInt32(122, le);
  const curveRefs = v.getUint32(142, le);
  const fmt = v.getInt32(e1 + 72, le);
  const storage = v.getInt32(e1 + 76, le);
  const type = fmt >= 0 && fmt < (version === 3 ? 8 : 6) ? FORMAT_CODES[fmt] : undefined;
  if (!type) throw bad(`its sample format code ${fmt} is not one WFM#00${version} defines`);
  if (TEK_SAMPLE_BYTES[type] !== bpp) throw bad(`its ${bpp} byte(s) per point do not fit its ${type} samples`, type);
  const notRead = (detail: string) => tekNotRead('tek-wfm', file, detail, type, order);
  if (setType !== 0 && setType !== 1) throw notRead(`a waveform set of type ${setType}`);
  if (curveRefs !== 1) throw notRead(`${curveRefs} curves per waveform`);
  if (expCount !== 1 || impCount !== 1) throw notRead(`a waveform with ${expCount} explicit and ${impCount} implicit dimensions (XY or a pixel map)`);
  if (dataType !== 2 && !(dataType === 6 && version === 3)) throw notRead(`a ${DATA_TYPES[dataType] ?? `data type ${dataType}`} waveform`);
  if (storage !== 0 && storage !== 1) throw notRead(`samples stored as ${STORAGE[storage] ?? `type ${storage}`}`);
  if (ffm1 >= MAX_FRAMES) throw bad(`its FastFrame count ${ffm1 + 1} is outside 1–${MAX_FRAMES}`, type);
  const nFrames = ffm1 + 1;
  const specAt = cAt - FRAME_SPEC_BYTES * ffm1;
  if (cAt < hdrEnd || specAt < hdrEnd) throw bad(`its curve buffer offset ${cAt} is inside its ${hdrEnd + FRAME_SPEC_BYTES * ffm1}-byte header`, type);
  if (cAt > size) throw bad('its curve buffer starts past the end of the file', type);
  const c0 = curveAt(v, cu, le);
  const checkCurve = (c: TekCurve, what: string, stride: number) => {
    if (!(c.pre <= c.data && c.data <= c.post && c.post <= c.postStop && c.postStop <= stride)) throw bad(`${what} has its curve offsets out of order (${c.pre}, ${c.data}, ${c.post}, ${c.postStop}, ${stride})`, type);
    if (c.data % bpp !== 0) throw bad(`${what} starts its samples inside a sample`, type);
  };
  const stride = c0.end;
  checkCurve(c0, 'frame 1', stride);
  if (stride * nFrames > size - cAt) throw bad(`its curve buffer of ${nFrames} × ${stride} bytes ends past the end of the file (${Math.max(0, size - cAt)} bytes left)`, type);
  const frames: TekFrame[] = [{ curve: c0, gmt: v.getInt32(us + 20, le), frac: v.getFloat64(us + 12, le) }];
  if (ffm1 > 0) {
    const t = await source.read(specAt, FRAME_SPEC_BYTES * ffm1);
    if (t.length < FRAME_SPEC_BYTES * ffm1) throw bad('its FastFrame table ends past the end of the file', type);
    const tv = new DataView(t.buffer, t.byteOffset, t.byteLength);
    for (let k = 0; k < ffm1; k++) {
      const c = curveAt(tv, 24 * ffm1 + 30 * k, le);
      checkCurve(c, `frame ${k + 2}`, stride);
      frames.push({ curve: c, gmt: tv.getInt32(24 * k + 20, le), frac: tv.getFloat64(24 * k + 12, le) });
    }
  }
  const points = Math.floor(c0.post / bpp) - c0.data / bpp;
  if (!(points >= 1)) throw bad('it holds no samples', type);
  const leftOut: number[] = [];
  frames.forEach((f, k) => {
    if (k > 0 && Math.floor(f.curve.post / bpp) - f.curve.data / bpp !== points) leftOut.push(k + 1);
  });
  const end = cAt + stride * nFrames;
  // The `tekmeta!` block follows the 8-byte checksum; `bytes to EOF` (from offset 15) also ends there.
  let meta = new Map<string, string | number>();
  for (const at of [end + 8, 15 + v.getInt32(11, le)]) {
    if (at < end || at + 12 > size) continue;
    const m = parseTekMeta(await source.read(at, Math.min(META_MAX_BYTES, size - at)), le);
    if (m.size > 0) {
      meta = m;
      break;
    }
  }
  const iq = [...meta.keys()].some((k) => /^IQ_/.test(k));
  const kind = dataType === 6 ? 'digital' : iq ? 'iq' : storage === 1 ? 'minmax' : 'analog';
  if (kind === 'digital' && bpp > 2) throw notRead(`digital samples of ${bpp} bytes`);
  return {
    version,
    le,
    bytesPerPoint: bpp,
    curveAt: cAt,
    label: text(head, 40, 32),
    setType,
    dataType,
    storage,
    type,
    yScale: v.getFloat64(e1, le),
    yOffset: v.getFloat64(e1 + 8, le),
    yUnit: text(head, e1 + 20, 20),
    xScale: v.getFloat64(i1, le),
    xOffset: v.getFloat64(i1 + 8, le),
    xUnit: text(head, i1 + 20, 20),
    recordLength: v.getUint32(i1 + 16, le),
    frames,
    points,
    stride,
    end,
    meta,
    leftOut,
    kind,
  };
}

const metaText = (x: string | number) => (typeof x === 'number' ? String(x) : x);

/** The header as the dataset's source record (O1c): the family guessed from the version, the scales, `tekmeta!`. */
export function tekWfmSourceInfo(l: TekWfmLayout): SourceInfo {
  const f0 = l.frames[0];
  const c = f0.curve;
  const fields: SourceField[] = [
    sourceField('Version', `WFM#00${l.version}`),
    sourceField('Label', l.label),
    sourceField('Data type', DATA_TYPES[l.dataType] ?? String(l.dataType)),
    sourceField('Storage', STORAGE[l.storage] ?? String(l.storage)),
    sourceField('Sample format', l.type),
    sourceField('Bytes per point', l.bytesPerPoint),
    sourceField('Frames', l.frames.length),
    sourceField('Points per frame', l.points),
    sourceField('Record length', l.recordLength),
    sourceField('Precharge points', (c.data - c.pre) / l.bytesPerPoint),
    sourceField('Postcharge points', Math.floor((c.postStop - c.post) / l.bytesPerPoint)),
    sourceField('Vertical scale', l.yScale, l.yUnit),
    sourceField('Vertical offset', l.yOffset, l.yUnit),
    sourceField('Horizontal scale', l.xScale, l.xUnit),
    sourceField('Horizontal offset', l.xOffset, l.xUnit),
  ];
  if (f0.gmt > 0) fields.push(sourceField('Trigger time (UTC)', new Date((f0.gmt + (Number.isFinite(f0.frac) ? f0.frac : 0)) * 1000).toISOString()));
  if (l.frames.length > 1) {
    const last = l.frames[l.frames.length - 1];
    fields.push(sourceField(`Frame ${l.frames.length} trigger after frame 1`, last.gmt - f0.gmt + (last.frac - f0.frac), 's'));
  }
  for (const [k, x] of l.meta) fields.push(sourceField(`tekmeta ${k}`, metaText(x)));
  return sourceInfo('tekWfm', fields, {
    instrument: { vendor: 'Tektronix', family: FAMILY[l.version] },
    byteOrder: l.le ? 'little' : 'big',
    dataFormat: l.type,
  });
}

interface Job {
  at: number;
  rows: number;
  unit: number;
  take: (b: Uint8Array, count: number, first: number) => void;
}

export async function streamTekWfm(
  source: ByteSource,
  filename: string,
  options: ParseOptions & { precision?: StoragePrecision } = {},
  control: StreamControl = {}
): Promise<StreamedRead> {
  const l = await readTekWfmLayout(source, filename);
  const warnings: string[] = [];
  const runLabel = options.runLabel || basenameNoExt(filename);
  const base = l.label || 'CH1';
  const bpp = l.bytesPerPoint;
  const iq = l.kind === 'iq' || l.kind === 'minmax';
  const n = iq ? Math.floor(l.points / 2) : l.points;
  if (n < 1) throw tekDamaged('tek-wfm', filename, 'it holds no whole pair of samples', l.type, l.le ? 'le' : 'be');
  if (iq && l.points % 2 === 1) warnings.push(`The last sample of ${filename} has no partner and was left out.`);
  let dx = iq ? 2 * l.xScale : l.xScale;
  let t0 = l.xOffset;
  let indexAxis = false;
  if (!(Number.isFinite(dx) && dx > 0 && Number.isFinite(t0))) {
    indexAxis = true;
    dx = 1;
    t0 = 0;
    warnings.push(`${filename} has no usable time step; X is the sample number.`);
  }
  const frames = l.frames.map((f, k) => ({ ...f, k })).filter((f) => !l.leftOut.includes(f.k + 1));
  if (l.leftOut.length > 0) warnings.push(`Frames ${l.leftOut.join(', ')} of ${filename} hold another number of samples than frame 1 and were left out.`);
  if (l.kind === 'minmax') warnings.push(`${filename} stores min/max pairs; the first of each pair is taken as the minimum, which is not confirmed by a sample file.`);
  if (l.kind === 'iq') warnings.push(`${filename} holds IQ pairs (even samples I, odd Q); the step is two steps of its time dimension, one pair per sample interval.`);

  // Lines of a digital waveform: the `dN` names of `tekmeta!`, else every bit.
  const lineCount = 8 * bpp;
  let lines: { bit: number; name: string }[] = [];
  if (l.kind === 'digital') {
    for (let bit = 0; bit < lineCount; bit++) {
      const m = l.meta.get(`d${bit}`);
      if (m !== undefined) lines.push({ bit, name: typeof m === 'string' && m.trim() ? m.trim().slice(0, 32) : `D${bit}` });
    }
    if (lines.length === 0) lines = Array.from({ length: lineCount }, (_, bit) => ({ bit, name: `D${bit}` }));
  }
  const analogNames =
    l.kind === 'digital' ? [] : l.kind === 'iq' ? ['I', 'Q'] : l.kind === 'minmax' ? [`${base} min`, `${base} max`] : frames.length > 1 ? frames.map((f) => `${base} frame ${f.k + 1}`) : [base];
  checkCount('channels', analogNames.length + lines.length, waveformLimits().maxChannels);
  if (l.kind !== 'analog' && l.frames.length > 1) warnings.push(`Only frame 1 of the ${l.frames.length} frames of ${filename} was read.`);

  const ticker = new Ticker(control);
  const sink = new ColumnSink(analogNames.length, options.precision ?? 'f64', n, analogNames.length + lines.length + 1, true, true);
  await sink.allocateSliced(ticker);
  const codes = l.kind === 'digital' ? new Uint16Array(n) : null;
  await fillAxis(sink.x, t0, dx, () => ticker.tick());
  await ticker.pause();
  control.onRows?.(sink);
  await ticker.pause();

  const jobs: Job[] = [];
  const le = l.le;
  if (codes) {
    let buf = new Float64Array(0);
    jobs.push({
      at: l.curveAt + l.frames[0].curve.data,
      rows: n,
      unit: bpp,
      take: (b, count, first) => {
        if (buf.length < count) buf = new Float64Array(count);
        decodeSamples(b, count, l.type, le, buf);
        const mask = bpp === 1 ? 0xff : 0xffff;
        for (let i = 0; i < count; i++) codes[first + i] = buf[i] & mask;
      },
    });
  } else if (iq) {
    const put = new ScaledPut([sink.channels[0], sink.channels[1]] as ColumnArray[], l.type, le, l.yScale, l.yOffset);
    jobs.push({ at: l.curveAt + l.frames[0].curve.data, rows: n, unit: 2 * bpp, take: (b, count, first) => put.put(b, count, first) });
  } else {
    frames.forEach((f, c) => {
      const put = new ScaledPut([sink.channels[c]], l.type, le, l.yScale, l.yOffset);
      jobs.push({ at: l.curveAt + f.k * l.stride + f.curve.data, rows: n, unit: bpp, take: (b, count, first) => put.put(b, count, first) });
    });
  }
  const last = jobs.length - 1;
  for (let j = 0; j < jobs.length; j++) {
    const job = jobs[j];
    const advance = j === last && analogNames.length > 0;
    await eachRange(source, job.at, job.rows, job.unit, ticker, control, () => sink.rows, (b, count, first) => {
      job.take(b, count, first);
      if (advance) {
        sink.rows = first + count;
        control.onRows?.(sink);
      }
    });
  }
  sink.rows = n;
  control.onRows?.(sink);

  const x = sink.x;
  const channels: WaveformChannel[] = analogNames.map((name, c) => ({
    id: makeWaveformId('ch', `${runLabel}:${name}`),
    name,
    unit: l.yUnit,
    kind: 'analog' as const,
    values: sink.channels[c] as Float64Array,
    group: runLabel,
  }));
  if (codes) {
    const used = new Set<string>();
    for (const line of lines) {
      const { values, track } = bitChannel(codes, line.bit, x);
      let name = line.name;
      if (used.has(name)) name = `${name} (D${line.bit})`;
      used.add(name);
      track.scope = runLabel;
      channels.push({ id: makeWaveformId('ch', `${runLabel}:${name}`), name, unit: 'bit', kind: 'digital', values, digital: track, group: runLabel });
      await ticker.tick();
    }
  }
  ticker.end();
  const [xName, xUnit] = indexAxis ? ['Sample', ''] : axisName(l.xUnit);
  return {
    ds: {
      id: options.id || makeWaveformId('ds', `${filename}:tek-wfm:${n}`),
      name: filename,
      runLabel,
      format: 'tek-wfm',
      x,
      xName,
      xUnit,
      ...(xUnit === 's' ? { sampleRateHz: 1 / dx } : {}),
      channels,
      warnings,
      sourceInfo: tekWfmSourceInfo(l),
    },
    skipped: { malformed: 0, empty: 0, first: null },
  };
}
