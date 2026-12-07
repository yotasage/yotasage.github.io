/**
 * Keysight/Agilent `AG01`/`AG03`/`AG10` and Rigol `RG01`/`RG03` `.bin` (N1b-2; layout in docs/plotter/notes-N1a.md
 * §2.1): a file header (cookie, version, file size, waveform count; `03` has 64-bit sizes), then per waveform a header
 * of `header_size` bytes (140, or 144 on the MSO5074) and its buffers, each a data header (12 bytes, 16 with 64-bit
 * sizes) and the samples. Every header is walked first, reading only the headers, and every size is checked against
 * the file before anything is allocated (security.md I3); Rigol's file-size field is not trusted (notes-N1b). The
 * samples are then streamed buffer by buffer through `ColumnSink` at the chosen precision; the time axis is
 * `t0 + i·dx` (Keysight `t0 = x_origin`, Rigol `t0 = −x_origin` as RigolWFM reads them).
 *
 * The dataset model has one time axis and no envelope type, so: the first waveform sets the axis and a waveform with
 * another one is left out with a warning; a peak-detect waveform (maximum and minimum buffers) gives two traces,
 * "max" and "min"; a digital buffer (or a logic waveform) gives one digital channel per bit, bit k = D(base + k), the
 * bit order taken from RigolWFM's MSO5000 reader and not confirmed by either maker; a digital buffer that is not a pod
 * (Keysight's EXT input) gives only the bits it uses. Histograms and per-sample time buffers are left out.
 */

import { FormatError, FORMAT_NAMES } from '../detect';
import { checkCount, waveformLimits, type StoragePrecision } from '../limits';
import { basenameNoExt, makeWaveformId, type DigitalTrack, type ParseOptions, type WaveformChannel } from '../types';
import { sourceField, sourceInfo, type SourceField, type SourceInfo } from '../sourceInfo';
import { ColumnSink, type ColumnArray } from './columns';
import type { StreamedRead } from './csv';
import { type ByteSource, pieceUnits, type StreamControl, Ticker } from './source';

const MAX_WAVEFORMS = 4096;
const MAX_BUFFERS = 64;
const MAX_WAVE_HEADER = 4096;
const MAX_DATA_HEADER = 256;
const WAVE_HEADER = 140;
const HOST_LE = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;
const UNITS = ['', 'V', 's', '', 'A', 'dB', 'Hz'];

export interface BinBuffer {
  type: number;
  bytesPerPoint: number;
  /** Where the samples start, and their bytes. */
  at: number;
  bytes: number;
}

export interface BinWaveform {
  type: number;
  points: number;
  xIncrement: number;
  xOrigin: number;
  xUnits: number;
  yUnits: number;
  frame: string;
  label: string;
  segment: number;
  buffers: BinBuffer[];
}

export interface BinLayout {
  cookie: string;
  version: string;
  wide: boolean;
  rigol: boolean;
  waveforms: BinWaveform[];
  /** The end of the last buffer. */
  end: number;
}

const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u64 = (b: Uint8Array, o: number) => u32(b, o) + u32(b, o + 4) * 4294967296;

/** A NUL-ended field as printable ASCII (I5: shown as text only). */
function field(b: Uint8Array, at: number, n: number): string {
  let s = '';
  for (let i = at; i < at + n && b[i] !== 0; i++) if (b[i] >= 0x20 && b[i] < 0x7f) s += String.fromCharCode(b[i]);
  return s.trim();
}

function damaged(file: string, detail: string): FormatError {
  return new FormatError(
    'damaged',
    { file, format: FORMAT_NAMES['keysight-bin'], detail, fixes: 'raw-samples', rawType: 'float32', rawOrder: 'le' },
    `${file} looks like a ${FORMAT_NAMES['keysight-bin']} file, but ${detail}.`
  );
}

async function readExact(source: ByteSource, at: number, n: number, file: string, what: string): Promise<Uint8Array> {
  if (at + n > source.size) throw damaged(file, `${what} ends past the end of the file`);
  const b = await source.read(at, n);
  if (b.length < n) throw damaged(file, `${what} ends past the end of the file`);
  return b;
}

/** Walks every header (reads only headers) and checks each size against the file. */
export async function readBinLayout(source: ByteSource, file: string): Promise<BinLayout> {
  const size = source.size;
  const h = await readExact(source, 0, 16, file, 'the file header');
  const cookie = String.fromCharCode(h[0], h[1]);
  const version = String.fromCharCode(h[2], h[3]);
  if ((cookie !== 'AG' && cookie !== 'RG') || !/^\d\d$/.test(version)) throw damaged(file, 'it does not start with AG or RG and a version');
  const wide = version === '03';
  const fileHeader = wide ? 16 : 12;
  const dataHeader = wide ? 16 : 12;
  const count = u32(h, wide ? 12 : 8);
  if (count < 1 || count > MAX_WAVEFORMS) throw damaged(file, `its waveform count ${count} is outside 1–${MAX_WAVEFORMS}`);
  const waveforms: BinWaveform[] = [];
  let at = fileHeader;
  let firstHeader = 0;
  for (let w = 0; w < count; w++) {
    const what = `the header of waveform ${w + 1}`;
    const b = await readExact(source, at, WAVE_HEADER, file, what);
    const hs = u32(b, 0);
    if (hs < WAVE_HEADER || hs > MAX_WAVE_HEADER) throw damaged(file, `${what} has the size ${hs}`);
    if (at + hs > size) throw damaged(file, `${what} ends past the end of the file`);
    if (w === 0) firstHeader = hs;
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const nb = u32(b, 8);
    if (nb > MAX_BUFFERS) throw damaged(file, `waveform ${w + 1} has ${nb} buffers`);
    const wf: BinWaveform = {
      type: u32(b, 4),
      points: u32(b, 12),
      xIncrement: v.getFloat64(32, true),
      xOrigin: v.getFloat64(40, true),
      xUnits: u32(b, 48),
      yUnits: u32(b, 52),
      frame: field(b, 88, 24),
      label: field(b, 112, 16),
      segment: u32(b, 136),
      buffers: [],
    };
    at += hs;
    for (let k = 0; k < nb; k++) {
      const bw = `buffer ${k + 1} of waveform ${w + 1}`;
      const d = await readExact(source, at, dataHeader, file, `the header of ${bw}`);
      const dhs = u32(d, 0);
      if (dhs < dataHeader || dhs > MAX_DATA_HEADER) throw damaged(file, `the header of ${bw} has the size ${dhs}`);
      const bytes = wide ? u64(d, 8) : u32(d, 8);
      const start = at + dhs;
      if (start > size || bytes > size - start) throw damaged(file, `${bw} needs ${bytes} bytes and the file has ${Math.max(0, size - start)} left`);
      wf.buffers.push({ type: u16(d, 4), bytesPerPoint: u16(d, 6), at: start, bytes });
      at = start + bytes;
    }
    waveforms.push(wf);
  }
  const joined = 'it holds several .bin files one after another (as the MSO5074 writes them), whose headers do not describe their samples';
  // RigolWFM's test for the MSO5074's joined files: a 144-byte header and samples that do not end the file.
  if (cookie === 'RG' && firstHeader === 144 && at !== size) throw damaged(file, joined);
  if (size - at >= 4) {
    const t = await source.read(at, 4);
    // The MSO5074 writes several `RG01` files one after another; its headers do not describe the samples.
    if ((t[0] === 0x41 || t[0] === 0x52) && t[1] === 0x47 && t[2] >= 0x30 && t[2] <= 0x39 && t[3] >= 0x30 && t[3] <= 0x39)
      throw damaged(file, joined);
  }
  return { cookie, version, wide, rigol: cookie === 'RG', waveforms, end: at };
}

const WAVE_TYPES = ['unknown', 'normal', 'peak detect', 'average', 'horizontal histogram', 'vertical histogram', 'logic'];
const BUFFER_TYPES = ['unknown', 'normal', 'maximum', 'minimum', 'time', 'counts', 'logic'];
const SAMPLE_TYPES: Record<number, string> = { 1: 'uint8', 2: 'int16', 4: 'float32', 8: 'float64' };
const bufferText = (x: BinBuffer) => `${BUFFER_TYPES[x.type] ?? `type ${x.type}`} ${SAMPLE_TYPES[x.bytesPerPoint] ?? `${x.bytesPerPoint}-byte`}`;

/** The headers as the dataset's source record (O1c): the instrument from the first frame string ("MODEL:SERIAL"). */
export function binSourceInfo(layout: BinLayout): SourceInfo {
  const fields: SourceField[] = [sourceField('File', `${layout.cookie}${layout.version}`), sourceField('Waveforms', layout.waveforms.length)];
  layout.waveforms.forEach((wf, w) => {
    const p = `W${w + 1} `;
    fields.push(
      sourceField(`${p}Label`, wf.label),
      sourceField(`${p}Frame`, wf.frame),
      sourceField(`${p}Type`, WAVE_TYPES[wf.type] ?? String(wf.type)),
      sourceField(`${p}Points`, wf.points),
      sourceField(`${p}X increment`, wf.xIncrement, UNITS[wf.xUnits]),
      sourceField(`${p}X origin`, wf.xOrigin, UNITS[wf.xUnits]),
      sourceField(`${p}Buffers`, wf.buffers.map(bufferText).join(', ') || '0'),
    );
    if (wf.segment) fields.push(sourceField(`${p}Segment`, wf.segment));
  });
  const frame = layout.waveforms.find((wf) => wf.frame)?.frame ?? '';
  const colon = frame.indexOf(':');
  const model = colon >= 0 ? frame.slice(0, colon) : frame;
  const serial = colon >= 0 ? frame.slice(colon + 1) : '';
  const b0 = layout.waveforms[0]?.buffers[0];
  return sourceInfo('keysightBin', fields, {
    instrument: { vendor: layout.rigol ? 'Rigol' : 'Keysight (Agilent)', model, serial },
    byteOrder: 'little',
    dataFormat: b0 ? bufferText(b0) : undefined,
  });
}

/** Bytes per point an analog buffer may have (uint8 and int16 codes, float32, float64). */
const ANALOG_BPP = new Set([1, 2, 4, 8]);

interface AnalogPlan { buf: BinBuffer; name: string; unit: string }
interface DigitalPlan { buf: BinBuffer; name: string; pod: boolean; base: number; codes: Uint16Array | null }

/**
 * Reads `[from, from + units·unit)` in chunks, handing whole units to `take` (a piece of `PIECE_BYTES` (F55), its
 * count and the index of its first unit); pauses between pieces when the slice is due.
 */
export async function eachRange(
  source: ByteSource,
  from: number,
  units: number,
  unit: number,
  ticker: Ticker,
  control: StreamControl,
  rows: () => number,
  take: (bytes: Uint8Array, count: number, first: number) => void
): Promise<void> {
  const end = from + units * unit;
  const PIECE = pieceUnits(unit);
  let off = from;
  let done = 0;
  let carry: Uint8Array | null = null;
  while (done < units) {
    ticker.checkCancel();
    const got = await source.read(off, Math.min(ticker.chunk(), end - off));
    if (got.length === 0) throw new Error('The file ended while it was read.');
    off += got.length;
    let buf = got;
    if (carry !== null) {
      buf = new Uint8Array(carry.length + got.length);
      buf.set(carry);
      buf.set(got, carry.length);
      carry = null;
    }
    const whole = Math.min(units - done, Math.floor(buf.length / unit));
    for (let k = 0; k < whole; k += PIECE) {
      const m = Math.min(PIECE, whole - k);
      take(buf.subarray(k * unit, (k + m) * unit), m, done);
      done += m;
      await ticker.tick();
    }
    if (buf.length > whole * unit) carry = buf.slice(whole * unit);
    control.onProgress?.({ bytes: off, total: source.size, rows: rows() });
  }
}

/** Analog samples into `y[first…]`: a typed-array copy when aligned on a little-endian host, else a DataView loop. */
function putAnalog(y: ColumnArray, b: Uint8Array, count: number, first: number, bpp: number): void {
  const aligned = HOST_LE && b.byteOffset % bpp === 0;
  switch (bpp) {
    case 1:
      y.set(b, first);
      return;
    case 2:
      if (aligned) y.set(new Int16Array(b.buffer, b.byteOffset, count), first);
      else for (let i = 0, v = new DataView(b.buffer, b.byteOffset, b.byteLength); i < count; i++) y[first + i] = v.getInt16(i * 2, true);
      return;
    case 4:
      if (aligned) y.set(new Float32Array(b.buffer, b.byteOffset, count), first);
      else for (let i = 0, v = new DataView(b.buffer, b.byteOffset, b.byteLength); i < count; i++) y[first + i] = v.getFloat32(i * 4, true);
      return;
    default:
      if (aligned) y.set(new Float64Array(b.buffer, b.byteOffset, count), first);
      else for (let i = 0, v = new DataView(b.buffer, b.byteOffset, b.byteLength); i < count; i++) y[first + i] = v.getFloat64(i * 8, true);
  }
}

/** Digital codes: uint8, uint16, or float32 clipped to 0–255 and truncated (Rigol's logic buffers of type 5). */
function putDigital(c: Uint16Array, b: Uint8Array, count: number, first: number, bpp: number): void {
  if (bpp === 1) {
    c.set(b, first);
    return;
  }
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (bpp === 2) {
    if (HOST_LE && b.byteOffset % 2 === 0) c.set(new Uint16Array(b.buffer, b.byteOffset, count), first);
    else for (let i = 0; i < count; i++) c[first + i] = v.getUint16(i * 2, true);
    return;
  }
  for (let i = 0; i < count; i++) {
    const f = v.getFloat32(i * 4, true);
    c[first + i] = f > 0 ? (f >= 255 ? 255 : f | 0) : 0;
  }
}

/** One bit of `codes` as a 0/1 channel with its transitions. */
export function bitChannel(codes: Uint16Array, bit: number, x: Float64Array): { values: Float64Array; track: DigitalTrack } {
  const n = codes.length;
  const values = new Float64Array(n);
  const times: number[] = [];
  const vals: string[] = [];
  let prev = -1;
  for (let i = 0; i < n; i++) {
    const b = (codes[i] >> bit) & 1;
    values[i] = b;
    if (b !== prev) {
      times.push(x[i]);
      vals.push(b ? '1' : '0');
      prev = b;
    }
  }
  return { values, track: { times: Float64Array.from(times), values: vals, width: 1, scope: '', radix: 'bin' } };
}

const sameAxis = (a: number, b: number, scale: number) => a === b || Math.abs(a - b) <= 1e-9 * Math.abs(scale);

export async function streamKeysightBin(
  source: ByteSource,
  filename: string,
  options: ParseOptions & { precision?: StoragePrecision } = {},
  control: StreamControl = {}
): Promise<StreamedRead> {
  const layout = await readBinLayout(source, filename);
  const warnings: string[] = [];
  const runLabel = options.runLabel || basenameNoExt(filename);

  // The axis: the first waveform with a buffer that can be shown.
  let n = -1;
  let t0 = 0;
  let dx = 1;
  let xUnits = 0;
  const analog: AnalogPlan[] = [];
  const digital: DigitalPlan[] = [];
  const leftOut: string[] = [];
  let analogSlot = 0;
  let logicSlot = 0;
  let indexAxis = false;
  const labelCount = new Map<string, number>();
  for (const wf of layout.waveforms) if (wf.label) labelCount.set(wf.label, (labelCount.get(wf.label) ?? 0) + 1);
  for (let w = 0; w < layout.waveforms.length; w++) {
    const wf = layout.waveforms[w];
    const label = wf.label;
    const what = `waveform ${w + 1} (${label || 'no label'}`;
    if (wf.type === 4 || wf.type === 5) {
      leftOut.push(`${what}, a histogram)`);
      continue;
    }
    const pod = wf.type === 6 || /^(POD|LA|D\d)/i.test(label);
    const isDigital = (b: BinBuffer) => pod || b.type === 6;
    const fits = (b: BinBuffer) => b.type !== 4 && b.bytes >= b.bytesPerPoint && (isDigital(b) ? b.bytesPerPoint === 1 || b.bytesPerPoint === 2 || b.bytesPerPoint === 4 : ANALOG_BPP.has(b.bytesPerPoint));
    const usable = wf.buffers.filter(fits);
    if (usable.length === 0) {
      leftOut.push(`${what}, no buffer the plotter can show)`);
      continue;
    }
    const hasAnalog = usable.some((b) => !isDigital(b));
    let name = /^\d+$/.test(label) ? `CH${label}` : label || (hasAnalog ? `CH${analogSlot + 1}` : 'D');
    if (hasAnalog) analogSlot++;
    // Segments of one channel share its label: each keeps its segment number.
    if (wf.segment > 0 && (labelCount.get(label) ?? 0) > 1) name += ` seg ${wf.segment}`;
    const points = Math.floor(usable[0].bytes / usable[0].bytesPerPoint);
    const wt0 = layout.rigol ? -wf.xOrigin : wf.xOrigin;
    if (n < 0) {
      n = points;
      xUnits = wf.xUnits;
      if (Number.isFinite(wf.xIncrement) && wf.xIncrement > 0 && Number.isFinite(wt0)) {
        dx = wf.xIncrement;
        t0 = wt0;
      } else {
        indexAxis = true;
        warnings.push(`${filename} has no usable time step; X is the sample number.`);
      }
    } else if (points !== n || (!indexAxis && (!sameAxis(wf.xIncrement, dx, dx) || !sameAxis(wt0, t0, dx)))) {
      leftOut.push(`${what}, another time axis)`);
      continue;
    }
    if (points !== wf.points) warnings.push(`Waveform ${w + 1} of ${filename} says ${wf.points} points and holds ${points}; the samples present were read.`);
    const peak = usable.length > 1 || wf.type === 2;
    for (const b of usable) {
      if (Math.floor(b.bytes / b.bytesPerPoint) !== points) {
        leftOut.push(`a buffer of ${what}) whose length differs from its first buffer's`);
        continue;
      }
      if (isDigital(b)) {
        let base = 8 * logicSlot;
        const m = /^(POD|D)(\d+)/i.exec(label);
        if (m) base = m[1].toUpperCase() === 'POD' ? 8 * Math.max(0, Number(m[2]) - 1) : Number(m[2]);
        digital.push({ buf: b, name, pod, base, codes: null });
        if (pod) logicSlot++;
        continue;
      }
      const suffix = peak ? (b.type === 2 ? ' max' : b.type === 3 ? ' min' : '') : '';
      analog.push({ buf: b, name: name + suffix, unit: UNITS[wf.yUnits] ?? '' });
    }
  }
  if (n < 1 || analog.length + digital.length === 0) throw damaged(filename, 'it has no waveform the plotter can show');
  if (leftOut.length > 0) warnings.push(`Left out of ${filename}: ${leftOut.join('; ')}.`);
  if (digital.some((d) => d.pod)) warnings.push(`The digital channels of ${filename} take bit k of each byte as D(first + k); this bit order is not confirmed by the maker.`);

  const lim = waveformLimits();
  const digitalMax = digital.reduce((s, d) => s + (d.buf.bytesPerPoint === 2 ? 16 : 8), 0);
  checkCount('channels', analog.length + digitalMax, lim.maxChannels);
  const ticker = new Ticker(control);
  // `exact` checks the rows and the bytes every column keeps (digital ones too) before anything is allocated.
  const sink = new ColumnSink(analog.length, options.precision ?? 'f64', n, analog.length + digitalMax + 1, true, true);
  await sink.allocateSliced(ticker);
  for (const d of digital) {
    d.codes = new Uint16Array(n);
    await ticker.tick();
  }
  const x = sink.x;
  for (let i = 0; i < n; i += 1 << 18) {
    const end = Math.min(n, i + (1 << 18));
    for (let k = i; k < end; k++) x[k] = t0 + k * dx;
    await ticker.tick();
  }
  await ticker.pause();
  control.onRows?.(sink);
  await ticker.pause();

  // Buffers in file order; the rows count (and the pyramids) advance with the last analog buffer only.
  const jobs: { at: number; run: () => Promise<void> }[] = [];
  const lastAnalog = analog.length - 1;
  analog.forEach((a, c) => {
    const y = sink.channels[c];
    const bpp = a.buf.bytesPerPoint;
    const advance = c === lastAnalog;
    jobs.push({
      at: a.buf.at,
      run: () =>
        eachRange(source, a.buf.at, n, bpp, ticker, control, () => sink.rows, (b, count, first) => {
          putAnalog(y, b, count, first, bpp);
          if (advance) {
            sink.rows = first + count;
            control.onRows?.(sink);
          }
        }),
    });
  });
  for (const d of digital) {
    const codes = d.codes as Uint16Array;
    const bpp = d.buf.bytesPerPoint;
    jobs.push({ at: d.buf.at, run: () => eachRange(source, d.buf.at, n, bpp, ticker, control, () => sink.rows, (b, count, first) => putDigital(codes, b, count, first, bpp)) });
  }
  // The last analog buffer runs last so the rows only advance once every other column is written.
  jobs.sort((p, q) => p.at - q.at);
  if (lastAnalog >= 0) {
    const i = jobs.findIndex((j) => j.at === analog[lastAnalog].buf.at);
    jobs.push(...jobs.splice(i, 1));
  }
  for (const j of jobs) await j.run();
  sink.rows = n;
  control.onRows?.(sink);

  const used = new Map<string, number>();
  const unique = (name: string) => {
    const k = (used.get(name) ?? 0) + 1;
    used.set(name, k);
    return k === 1 ? name : `${name} (${k})`;
  };
  const channels: WaveformChannel[] = analog.map((a, c) => {
    const name = unique(a.name);
    return { id: makeWaveformId('ch', `${runLabel}:${name}`), name, unit: a.unit, kind: 'analog', values: sink.channels[c] as Float64Array, group: runLabel };
  });
  for (const d of digital) {
    const codes = d.codes as Uint16Array;
    let bits = d.buf.bytesPerPoint === 2 ? 16 : 8;
    if (!d.pod) {
      let or = 0;
      for (let i = 0; i < n; i++) or |= codes[i];
      bits = Math.max(1, 32 - Math.clz32(or));
    }
    for (let bit = 0; bit < bits; bit++) {
      const { values, track } = bitChannel(codes, bit, x);
      const name = unique(d.pod ? `D${d.base + bit}` : bits === 1 ? d.name : `${d.name} bit ${bit}`);
      track.scope = runLabel;
      channels.push({ id: makeWaveformId('ch', `${runLabel}:${name}`), name, unit: 'bit', kind: 'digital', values, digital: track, group: runLabel });
      await ticker.tick();
    }
  }
  ticker.end();
  if (source.size > layout.end) warnings.push(`${source.size - layout.end} byte(s) after the last waveform of ${filename} were left out.`);
  const time = indexAxis ? ['Sample', ''] : xUnits === 6 ? ['Frequency', 'Hz'] : xUnits === 2 || xUnits === 0 ? ['Time', 's'] : ['X', UNITS[xUnits] ?? ''];
  return {
    ds: {
      id: options.id || makeWaveformId('ds', `${filename}:keysight-bin:${n}`),
      name: filename,
      runLabel,
      format: 'keysight-bin',
      x,
      xName: time[0],
      xUnit: time[1],
      ...(time[1] === 's' ? { sampleRateHz: 1 / dx } : {}),
      channels,
      warnings,
      sourceInfo: binSourceInfo(layout),
    },
    skipped: { malformed: 0, empty: 0, first: null },
  };
}
