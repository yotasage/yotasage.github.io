/**
 * Rigol `.wfm` (N1b-3a; layouts in docs/plotter/notes-N1a.md §2.4, formulas confirmed against RigolWFM 1.6.0 in
 * notes-N1b.md): DS1000Z/MSO1000Z (`01 FF FF FF`) and DS2000/MSO2000 (`A5 A5 38 00` with a DS2/MSO2 string). The other
 * Rigol families stay recognised, not read (detect.ts `READABLE_FAMILIES`).
 *
 * - DS1000Z: a 64-byte file header (model, firmware), the waveform header at 64 (channel mask, memory depth, sample
 *   rate in GHz, four 28-byte channel heads, the horizontal block's place); the samples follow the horizontal block as
 *   uint8 codes interleaved across the enabled channels (stride = channel count, 3 channels use 4; lanes CH4 CH3 CH2 CH1
 *   at stride 4, the first enabled channel on the odd bytes at stride 2); points = memory depth / stride.
 *   volts = s·(127 − code) − o with s = −v/20, v = ±scale (− when inverted), o = shift − v (firmware 00.04.04.SP3 with
 *   two channels: o = shift − (shift < 0 ? v/5 : 0)); time = offset − points·dt/2 + i·dt, dt = 1/(GHz·1e9).
 *   With at most one analog channel, RigolWFM's MSO heuristic is followed: when the payload's other byte lanes hold only
 *   0 and single bits (at most 8 values), they are the logic analyser's D7–D0 and D15–D8 (one lane when they mirror),
 *   and the analog channel is lane 1 of 4. No public file has logic; this is marked not confirmed in a warning.
 * - DS2000: one uint8 block per channel at its offset + the zero-point offset, `wfm_len` codes each, or (interwoven)
 *   CH1's and CH2's blocks of `wfm_len / 2` codes as the even and odd samples of every enabled channel.
 *   volts = s·(127 − code) − o with s = −v/25, v = ±volts per division, o = the channel offset; time = offset +
 *   zero-point·dt − storage depth·dt/2 + i·dt, dt = 1/rate (the offset taken as 0 for the DS2A firmware 00.03.00.01.03,
 *   as RigolWFM does). The volts are RigolWFM's float64 computation exactly (a 256-entry table per channel).
 *
 * Every size is checked against the file before anything is allocated (security.md I3; `FormatError` `damaged` with the
 * raw-samples offer), the samples are streamed through `ColumnSink` at the chosen precision.
 */

import { FormatError, FORMAT_NAMES } from '../detect';
import { checkCount, waveformLimits, type StoragePrecision } from '../limits';
import { basenameNoExt, makeWaveformId, type ParseOptions, type WaveformChannel } from '../types';
import { sourceField, sourceInfo, type SourceField, type SourceInfo } from '../sourceInfo';
import { ColumnSink, type ColumnArray } from './columns';
import type { StreamedRead } from './csv';
import { bitChannel, eachRange } from './keysightBin';
import { type ByteSource, type StreamControl, Ticker } from './source';

const HEAD = 512;
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u64 = (b: Uint8Array, o: number) => u32(b, o) + u32(b, o + 4) * 4294967296;
const s64 = (b: Uint8Array, o: number) => u32(b, o) + (b[o + 4] | (b[o + 5] << 8) | (b[o + 6] << 16) | (b[o + 7] << 24)) * 4294967296;
const f32 = (b: Uint8Array, o: number) => new DataView(b.buffer, b.byteOffset + o, 4).getFloat32(0, true);
const PROBES = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
const probe = (i: number) => PROBES[i] ?? 1000;
const UNITS = ['W', 'A', 'V', ''];
const COUPLING = ['DC', 'AC', 'GND'];
const TIME_MODES = ['YT', 'XY', 'Roll'];

/** A NUL-ended field as printable ASCII (I5: shown as text only). */
function text(b: Uint8Array, at: number, n: number): string {
  let s = '';
  for (let i = at; i < at + n && b[i] !== 0; i++) if (b[i] >= 0x20 && b[i] < 0x7f) s += String.fromCharCode(b[i]);
  return s.trim();
}

function damaged(file: string, detail: string): FormatError {
  const format = FORMAT_NAMES['rigol-wfm'];
  return new FormatError('damaged', { file, format, detail, fixes: 'raw-samples', rawType: 'uint8', rawOrder: 'le' }, `${file} looks like a ${format} file, but ${detail}.`);
}

export interface WfmChannel {
  /** 1–4. */
  n: number;
  unit: string;
  /** volts = scale·(127 − code) − offset. */
  scale: number;
  offset: number;
  /** DS1000Z: the byte lane in the interleaved block. */
  lane: number;
  /** DS2000: the block (or CH1's and CH2's blocks, interwoven) of this channel. */
  blocks: number[];
}

export interface WfmLayout {
  family: 'ds1000z' | 'ds2000';
  model: string;
  serial: string;
  firmware: string;
  /** Enabled channels by the header (DS1000Z: the mask). */
  enabled: number;
  /** DS1000Z: the interleaved block (`stride` bytes a frame, `points` frames). DS2000: the codes per block. */
  dataAt: number;
  stride: number;
  points: number;
  blockCodes: number;
  /** The time offset (s), the step (s), the depth the start is centred on (null: the points). */
  offset: number;
  dt: number;
  depth: number | null;
  channels: WfmChannel[];
  leftOut: string[];
  fields: SourceField[];
}

async function head(source: ByteSource, file: string, need: number): Promise<Uint8Array> {
  if (source.size < need) throw damaged(file, 'the header ends past the end of the file');
  const b = await source.read(0, Math.min(source.size, HEAD));
  if (b.length < need) throw damaged(file, 'the header ends past the end of the file');
  return b;
}

function z1000(h: Uint8Array, size: number, file: string): WfmLayout {
  const model = text(h, 8, 20);
  const firmware = text(h, 28, 20);
  const mask = h[88];
  const on = [mask & 1, (mask >> 1) & 1, (mask >> 2) & 1, (mask >> 3) & 1];
  const count = on[0] + on[1] + on[2] + on[3];
  const total = count || 1;
  const stride = total === 3 ? 4 : total;
  const depth = u32(h, 116);
  const ghz = f32(h, 120);
  const hSize = u32(h, 256);
  const hOff = u32(h, 260);
  const points = Math.floor(depth / stride);
  const dataAt = hOff + hSize;
  if (dataAt + points * stride > size) throw damaged(file, `its samples (${depth} bytes from byte ${dataAt}) end past the end of the file`);
  const dt = 1 / (ghz * 1e9);
  const offset = s64(h, 72) * 1e-12;
  const fields: SourceField[] = [
    sourceField('Model', model),
    sourceField('Firmware', firmware),
    sourceField('File version', u16(h, 50)),
    sourceField('Channels', on.map((e, k) => (e ? `CH${k + 1}` : '')).filter(Boolean).join(', ') || 'none'),
    sourceField('Memory depth', depth, 'pts'),
    sourceField('Sample rate', ghz * 1e9, 'Sa/s'),
    sourceField('Time scale', u64(h, 64) * 1e-12, 's/div'),
    sourceField('Time offset', offset, 's'),
    sourceField('Acquisition', ['normal', 'peak detect', 'average', 'high resolution'][h[112]] ?? String(h[112])),
    sourceField('Averages', h[113]),
    sourceField('Time mode', TIME_MODES[h[115]] ?? String(h[115])),
    sourceField('Logic offset', u32(h, 108)),
  ];
  const channels: WfmChannel[] = [];
  for (let k = 0; k < 4; k++) {
    if (!on[k]) continue;
    const o = 124 + 28 * k;
    const scale = f32(h, o + 8);
    const shift = f32(h, o + 12);
    const inverted = h[o + 16] !== 0;
    const v = inverted ? -scale : scale;
    const bias = firmware === '00.04.04.SP3' && total === 2 ? (shift < 0 ? v / 5 : 0) : v;
    let lane = 0;
    if (stride === 2) {
      let before = false;
      for (let i = 0; i < k; i++) if (h[124 + 28 * i] !== 0) before = true;
      lane = before ? 0 : 1;
    } else if (stride === 4) lane = 3 - k;
    const unit = UNITS[h[o + 17]] ?? 'V';
    channels.push({ n: k + 1, unit, scale: -v / 20, offset: shift - bias, lane, blocks: [] });
    const p = `CH${k + 1} `;
    fields.push(
      sourceField(`${p}Scale`, scale, `${unit || 'U'}/div`),
      sourceField(`${p}Offset`, shift, unit),
      sourceField(`${p}Probe`, `${probe(h[o + 4])}×`),
      sourceField(`${p}Coupling`, COUPLING[h[o + 1]] ?? String(h[o + 1])),
    );
    if (inverted) fields.push(sourceField(`${p}Inverted`, 'yes'));
  }
  return { family: 'ds1000z', model, serial: '', firmware, enabled: count, dataAt, stride, points, blockCodes: 0, offset, dt, depth: null, channels, leftOut: [], fields };
}

function z2000(h: Uint8Array, size: number, file: string): WfmLayout {
  const serial = text(h, 4, 20);
  const firmware = text(h, 24, 20);
  const interwoven = (h[65] & 1) === 1;
  const offs = [u32(h, 68), u32(h, 72), u32(h, 76), u32(h, 80)];
  const rate = f32(h, 96);
  const storage = u32(h, 244);
  const zpt = u32(h, 248);
  const len = u32(h, 252);
  const codes = interwoven ? Math.floor(len / 2) : len;
  const dt = 1 / rate;
  const base = serial.startsWith('DS2A') && firmware === '00.03.00.01.03' ? 0 : 1e-12 * s64(h, 112);
  const offset = base + zpt * dt;
  const fields: SourceField[] = [
    sourceField('Serial', serial),
    sourceField('Firmware', firmware),
    sourceField('File version', u16(h, 46)),
    sourceField('Interwoven', interwoven ? 'yes' : 'no'),
    sourceField('Memory depth', u32(h, 92), 'pts'),
    sourceField('Storage depth', storage, 'pts'),
    sourceField('Waveform length', len, 'pts'),
    sourceField('Zero point', zpt),
    sourceField('Sample rate', rate, 'Sa/s'),
    sourceField('Time scale', u64(h, 104) * 1e-12, 's/div'),
    sourceField('Time offset', 1e-12 * s64(h, 112), 's'),
    sourceField('Acquisition', ['normal', 'average', 'peak detect', 'high resolution'][u16(h, 84)] ?? String(u16(h, 84))),
    sourceField('Averages', u16(h, 86)),
    sourceField('Time mode', TIME_MODES[u16(h, 102)] ?? String(u16(h, 102))),
  ];
  const channels: WfmChannel[] = [];
  const leftOut: string[] = [];
  let enabled = 0;
  const block = (at: number, k: number) => {
    if (at + codes > size) throw damaged(file, `the samples of CH${k} (${codes} bytes from byte ${at}) end past the end of the file`);
    return at;
  };
  for (let k = 0; k < 4; k++) {
    const o = 120 + 28 * k;
    const et = h[o];
    if (et === 0) continue;
    enabled++;
    let blocks: number[];
    if (interwoven) {
      if (offs[0] === 0 || offs[1] === 0) {
        leftOut.push(`CH${k + 1} (interwoven, but CH1's or CH2's block is missing)`);
        continue;
      }
      blocks = [block(offs[0] + zpt, 1), block(offs[1] + zpt, 2)];
    } else {
      if (offs[k] === 0) {
        leftOut.push(`CH${k + 1} (no samples saved)`);
        continue;
      }
      blocks = [block(offs[k] + zpt, k + 1)];
    }
    const legacy = et === 1;
    const invT = h[o + 16];
    const unitT = h[o + 17];
    const inverted = (legacy ? invT : unitT) === 1;
    const unitCode = legacy ? unitT : invT;
    const vpd = f32(h, o + 8);
    const voff = f32(h, o + 12);
    const v = inverted ? -vpd : vpd;
    const unit = UNITS[unitCode] ?? 'V';
    // RigolWFM: a newer header with ×0.01 and 50 Ω means ×1 and 1 MΩ.
    const fix = !legacy && h[o + 4] === 0 && h[o + 7] === 0;
    const ratio = fix ? 6 : h[o + 4];
    channels.push({ n: k + 1, unit, scale: -(v / 25), offset: voff, lane: 0, blocks });
    const p = `CH${k + 1} `;
    fields.push(
      sourceField(`${p}Scale`, vpd, `${unit || 'U'}/div`),
      sourceField(`${p}Offset`, voff, unit),
      sourceField(`${p}Probe`, `${probe(ratio)}×`),
      sourceField(`${p}Coupling`, COUPLING[h[o + 1] >> 6] ?? 'GND'),
      sourceField(`${p}Impedance`, !fix && h[o + 7] === 0 ? '50 Ω' : '1 MΩ'),
    );
    if (inverted) fields.push(sourceField(`${p}Inverted`, 'yes'));
  }
  const points = interwoven ? 2 * codes : codes;
  return { family: 'ds2000', model: '', serial, firmware, enabled, dataAt: 0, stride: 1, points, blockCodes: codes, offset, dt, depth: storage, channels, leftOut, fields };
}

/** Walks the header (reads only it) and checks every block against the file. */
export async function readRigolWfmLayout(source: ByteSource, file: string): Promise<WfmLayout> {
  const h = await head(source, file, 8);
  if (h[0] === 0x01 && h[1] === 0xff && h[2] === 0xff && h[3] === 0xff) {
    if (h.length < 280) throw damaged(file, 'the header ends past the end of the file');
    return z1000(h, source.size, file);
  }
  if (h[0] === 0xa5 && h[1] === 0xa5 && h[2] === 0x38 && h[3] === 0x00) {
    if (h.length < 256) throw damaged(file, 'the header ends past the end of the file');
    if (/^(?:DS|MSO)[46]/.test(text(h, 4, 20))) throw damaged(file, 'it is a DS4000/DS6000 file, which is not read yet');
    return z2000(h, source.size, file);
  }
  throw damaged(file, 'its header is not a DS1000Z or DS2000 header');
}

/**
 * RigolWFM's MSO1000Z test: the lanes `lanes` of the `stride`-byte frames hold only 0 and single bits, at most 8
 * values each. Stops at the first value that fails.
 */
async function looksLikeLogic(source: ByteSource, at: number, bytes: number, stride: number, lanes: number[], ticker: Ticker): Promise<boolean> {
  if (bytes === 0 || bytes % stride !== 0) return false;
  const seen = lanes.map(() => new Uint8Array(256));
  const count = lanes.map(() => 0);
  const STEP = 1 << 20;
  for (let pos = 0; pos < bytes; pos += STEP) {
    ticker.checkCancel();
    const n = Math.min(STEP, bytes - pos);
    const b = await source.read(at + pos, n);
    if (b.length < n) throw new Error('The file ended while it was read.');
    for (let l = 0; l < lanes.length; l++) {
      const s = seen[l];
      for (let i = lanes[l]; i < n; i += stride) {
        const v = b[i];
        if (s[v]) continue;
        if (v & (v - 1) || ++count[l] > 8) return false;
        s[v] = 1;
      }
    }
    await ticker.tick();
  }
  return true;
}

const activeBits = (or: number) => [0, 1, 2, 3, 4, 5, 6, 7].filter((b) => or & (1 << b));

/** RigolWFM's test that two logic lanes are the same D7–D0 byte (same bits, ≥ 99.99 % equal, edges within a sample). */
function mirrored(a: Uint8Array, b: Uint8Array, orA: number, orB: number): boolean {
  if (orA === 0 || orA !== orB) return false;
  const n = a.length;
  let same = 0;
  for (let i = 0; i < n; i++) if (a[i] === b[i]) same++;
  if (same / n < 0.9999) return false;
  const ea: number[] = [];
  const eb: number[] = [];
  for (let i = 1; i < n; i++) {
    if (a[i] !== a[i - 1]) ea.push(i);
    if (b[i] !== b[i - 1]) eb.push(i);
  }
  if (ea.length === 0 || ea.length !== eb.length) return false;
  let max = 0;
  let sum = 0;
  for (let i = 0; i < ea.length; i++) {
    const d = Math.abs(ea[i] - eb[i]);
    if (d > max) max = d;
    sum += d;
  }
  return max <= 1 && sum / ea.length <= 0.5;
}

export function rigolSourceInfo(L: WfmLayout): SourceInfo {
  const fam = L.family === 'ds1000z' ? (L.model.startsWith('MSO') ? 'MSO1000Z' : 'DS1000Z') : 'DS2000/MSO2000';
  return sourceInfo('rigolWfm', L.fields, {
    instrument: { vendor: 'Rigol', family: fam, model: L.model, serial: L.serial, firmware: L.firmware },
    byteOrder: 'little',
    dataFormat: L.family === 'ds1000z' ? 'uint8 codes, interleaved' : 'uint8 codes',
  });
}

/** volts of each code, as RigolWFM computes them in float64. */
function table(c: WfmChannel): Float64Array {
  const t = new Float64Array(256);
  for (let k = 0; k < 256; k++) t[k] = c.scale * (127 - k) - c.offset;
  return t;
}

export async function streamRigolWfm(
  source: ByteSource,
  filename: string,
  options: ParseOptions & { precision?: StoragePrecision } = {},
  control: StreamControl = {}
): Promise<StreamedRead> {
  const L = await readRigolWfmLayout(source, filename);
  const warnings: string[] = [];
  const runLabel = options.runLabel || basenameNoExt(filename);
  const ticker = new Ticker(control);

  // MSO1000Z logic (RigolWFM's heuristic): at most one analog channel and logic-looking lanes.
  let logicLanes: number[] = [];
  if (L.family === 'ds1000z' && L.enabled <= 1) {
    const bytes = L.points * L.stride;
    const [stride, lanes] = L.enabled === 1 ? [4, [0, 2]] : [2, [0, 1]];
    if (await looksLikeLogic(source, L.dataAt, bytes, stride, lanes, ticker)) {
      logicLanes = lanes;
      L.stride = stride;
      L.points = bytes / stride;
      if (L.channels.length === 1) L.channels[0].lane = 1;
      warnings.push(`The logic channels of ${filename} are read as RigolWFM reads MSO1000Z files (D7–D0 and D15–D8 in their own byte lanes); this layout is not confirmed by the maker.`);
    }
  }
  if (L.leftOut.length > 0) warnings.push(`Left out of ${filename}: ${L.leftOut.join('; ')}.`);
  const analog = L.channels;
  const n = L.points;
  if (n < 1 || (analog.length === 0 && logicLanes.length === 0)) throw damaged(filename, analog.length === 0 && L.leftOut.length === 0 ? 'no channel is enabled in it' : 'it has no samples the plotter can show');

  let t0 = 0;
  let dt = 1;
  const indexAxis = !(L.dt > 0 && Number.isFinite(L.dt) && Number.isFinite(L.offset));
  if (indexAxis) warnings.push(`${filename} has no usable sample rate; X is the sample number.`);
  else {
    dt = L.dt;
    t0 = L.offset - ((L.depth ?? n) * dt) / 2;
  }

  const lim = waveformLimits();
  const digitalMax = logicLanes.length * 8;
  checkCount('channels', analog.length + digitalMax, lim.maxChannels);
  const sink = new ColumnSink(analog.length, options.precision ?? 'f64', n, analog.length + digitalMax + 1, true, true);
  await sink.allocateSliced(ticker);
  const lanesData = logicLanes.map(() => new Uint8Array(n));
  const x = sink.x;
  for (let i = 0; i < n; i += 1 << 18) {
    const end = Math.min(n, i + (1 << 18));
    for (let k = i; k < end; k++) x[k] = t0 + k * dt;
    await ticker.tick();
  }
  await ticker.pause();
  control.onRows?.(sink);
  await ticker.pause();

  const tables = analog.map(table);
  const rows = () => sink.rows;
  if (L.family === 'ds1000z') {
    const stride = L.stride;
    await eachRange(source, L.dataAt, n, stride, ticker, control, rows, (b, count, first) => {
      for (let c = 0; c < analog.length; c++) {
        const y: ColumnArray = sink.channels[c];
        const t = tables[c];
        for (let i = 0, j = analog[c].lane; i < count; i++, j += stride) y[first + i] = t[b[j]];
      }
      for (let l = 0; l < logicLanes.length; l++) {
        const d = lanesData[l];
        for (let i = 0, j = logicLanes[l]; i < count; i++, j += stride) d[first + i] = b[j];
      }
      sink.rows = first + count;
      control.onRows?.(sink);
    });
  } else {
    // Blocks in file order; the last channel's single block runs last and advances the rows.
    const codes = L.blockCodes;
    const jobs: { at: number; run: () => Promise<void> }[] = [];
    analog.forEach((c, k) => {
      const y: ColumnArray = sink.channels[k];
      const t = tables[k];
      const advance = k === analog.length - 1 && c.blocks.length === 1;
      c.blocks.forEach((at, phase) => {
        const step = c.blocks.length;
        jobs.push({
          at,
          run: () =>
            eachRange(source, at, codes, 1, ticker, control, rows, (b, count, first) => {
              if (step === 1) for (let i = 0; i < count; i++) y[first + i] = t[b[i]];
              else for (let i = 0, o = 2 * first + phase; i < count; i++, o += 2) y[o] = t[b[i]];
              if (advance) {
                sink.rows = first + count;
                control.onRows?.(sink);
              }
            }),
        });
      });
    });
    jobs.sort((p, q) => p.at - q.at);
    const last = analog[analog.length - 1];
    if (last.blocks.length === 1) {
      const i = jobs.findIndex((j) => j.at === last.blocks[0]);
      jobs.push(...jobs.splice(i, 1));
    }
    for (const j of jobs) await j.run();
  }
  sink.rows = n;
  control.onRows?.(sink);

  const channels: WaveformChannel[] = analog.map((c, k) => {
    const name = `CH${c.n}`;
    return { id: makeWaveformId('ch', `${runLabel}:${name}`), name, unit: c.unit, kind: 'analog', values: sink.channels[k] as Float64Array, group: runLabel };
  });
  if (logicLanes.length > 0) {
    const [a, b] = lanesData;
    let orA = 0;
    let orB = 0;
    for (let i = 0; i < n; i++) {
      orA |= a[i];
      orB |= b[i];
    }
    const mirror = mirrored(a, b, orA, orB);
    const codes = new Uint16Array(n);
    if (mirror) codes.set(a);
    else for (let i = 0; i < n; i++) codes[i] = a[i] | (b[i] << 8);
    const bits = [...activeBits(orA), ...(mirror ? [] : activeBits(orB).map((k) => k + 8))];
    for (const bit of bits) {
      const { values, track } = bitChannel(codes, bit, x);
      const name = `D${bit}`;
      track.scope = runLabel;
      channels.push({ id: makeWaveformId('ch', `${runLabel}:${name}`), name, unit: 'bit', kind: 'digital', values, digital: track, group: runLabel });
      await ticker.tick();
    }
    if (bits.length === 0 && analog.length === 0) throw damaged(filename, 'it has no samples the plotter can show');
  }
  ticker.end();
  return {
    ds: {
      id: options.id || makeWaveformId('ds', `${filename}:rigol-wfm:${n}`),
      name: filename,
      runLabel,
      format: 'rigol-wfm',
      x,
      xName: indexAxis ? 'Sample' : 'Time',
      xUnit: indexAxis ? '' : 's',
      ...(indexAxis ? {} : { sampleRateHz: 1 / dt }),
      channels,
      warnings,
      sourceInfo: rigolSourceInfo(L),
    },
    skipped: { malformed: 0, empty: 0, first: null },
  };
}
