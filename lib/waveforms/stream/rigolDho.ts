/**
 * Rigol DHO800/DHO1000 `.wfm` (`02 00 00 00`; N1b-3b), as RigolWFM 1.6.0 reads it (`dho.py` and
 * `rigol_dho800_1000_wfm`, BSD-3, read for the facts; the layout is RigolWFM's own reverse engineering):
 *
 * - a 24-byte file header, then metadata blocks of a 12-byte head (id, type, decompressed size, compressed size,
 *   length, reserved) and `length` bytes, whose first `compressed size` bytes are zlib (kept as they are when they do
 *   not inflate), up to a block with length and compressed size 0; zero bytes follow.
 * - Calibration: DHO800 when a type-5 block has id 1–4: scale = s64@1 / 7.5e12, centre = −s32@38 / 1e9,
 *   offset = centre − scale·32768; DHO1000 from type-9 blocks: scale = s64@1 / 7.5e11, centre = s64@38 / 1e8,
 *   offset = −centre − scale·32768. A channel without its block uses CH1's (or the first block's).
 * - After the zeros, a 40-byte data head: total samples (u64), the step in ticks (u32@16; 0.8 ns DHO800, 10 ns
 *   DHO1000), points per channel (u32@24); channels = round(total / points). Then uint16 codes interleaved across the
 *   channels, named CH1… by position; volts = float32(scale·code + offset); time = −(points/2)·step + i·step.
 *
 * Every size is checked against the file before anything is allocated; the metadata is read at most 16 MiB deep.
 */

import { unzlibSync } from 'fflate';
import type { StoragePrecision } from '../limits';
import { sourceField, type SourceField } from '../sourceInfo';
import { basenameNoExt, makeWaveformId, type ParseOptions, type WaveformChannel } from '../types';
import { ColumnSink, type ColumnArray } from './columns';
import type { StreamedRead } from './csv';
import { eachRange } from './keysightBin';
import { damaged, rigolSourceInfo, s32, u16, u32, u64 } from './rigolWfmCommon';
import { type ByteSource, type StreamControl, Ticker } from './source';

const META_MAX = 16 << 20;
const TICK_800 = 8e-10;
const TICK_1000 = 1e-8;

interface Block { id: number; type: number; content: Uint8Array }

export interface DhoLayout {
  dho800: boolean;
  model: string;
  points: number;
  channels: number;
  dataAt: number;
  x0: number;
  dt: number;
  /** Per channel: [scale, centre, offset]. */
  cal: [number, number, number][];
  fields: SourceField[];
}

function inflate(raw: Uint8Array): Uint8Array {
  try {
    return unzlibSync(raw);
  } catch {
    return raw;
  }
}

/** Python's round(): half to even. */
function roundEven(v: number): number {
  const r = Math.round(v);
  return r - v === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

/** RigolWFM's model search: the first printable run from `DHO` (or `MSO`) in a block's ASCII bytes, at least 3 long. */
function modelOf(blocks: Block[]): string {
  for (const { content } of blocks) {
    let s = '';
    for (let i = 0; i < content.length; i++) if (content[i] < 0x80) s += String.fromCharCode(content[i]);
    for (const p of ['DHO', 'MSO']) {
      const at = s.indexOf(p);
      if (at < 0) continue;
      let m = '';
      for (let i = at; i < Math.min(s.length, at + 20); i++) {
        const c = s.charCodeAt(i);
        if (c < 0x20 || c > 0x7e) break;
        m += s[i];
      }
      if (m.length >= 3) return m;
    }
  }
  return '';
}

export async function readDhoLayout(source: ByteSource, file: string, ticker?: Ticker): Promise<DhoLayout> {
  const size = source.size;
  if (size < 36) throw damaged(file, 'the header ends past the end of the file', 'uint16');
  let buf = await source.read(0, Math.min(size, 1 << 16));
  const ensure = async (end: number) => {
    if (end <= buf.length) return true;
    if (end > size || end > META_MAX) return false;
    buf = await source.read(0, Math.min(size, META_MAX, Math.max(end, 2 * buf.length)));
    return end <= buf.length;
  };
  const blocks: Block[] = [];
  let off = 24;
  for (;;) {
    if (!(await ensure(off + 12))) throw damaged(file, 'its metadata blocks end past the end of the file', 'uint16');
    const len = u16(buf, off + 8);
    const comp = u16(buf, off + 6);
    if (len === 0 && comp === 0) break;
    if (!(await ensure(off + 12 + len))) throw damaged(file, 'its metadata blocks end past the end of the file', 'uint16');
    const raw = buf.subarray(off + 12, off + 12 + len);
    blocks.push({ id: u16(buf, off), type: u16(buf, off + 2), content: inflate(raw.subarray(0, Math.min(comp, len))) });
    off += 12 + len;
  }
  if (blocks.length === 0) throw damaged(file, 'it has no metadata blocks', 'uint16');
  const dho800 = blocks.some((b) => b.type === 5 && b.id >= 1 && b.id <= 4);
  const cal = new Map<number, [number, number, number]>();
  for (const b of blocks) {
    if (b.type !== (dho800 ? 5 : 9) || b.id < 1 || b.id > 4) continue;
    const c = b.content;
    if (c.length < (dho800 ? 42 : 46)) throw damaged(file, `the calibration block of CH${b.id} is too short`, 'uint16');
    const v = new DataView(c.buffer, c.byteOffset, c.length);
    const num = Number(v.getBigInt64(1, true));
    if (dho800) {
      const scale = num / 7.5e12;
      const centre = -s32(c, 38) / 1e9;
      cal.set(b.id, [scale, centre, centre - scale * 32768]);
    } else {
      const scale = num / 7.5e11;
      const centre = Number(v.getBigInt64(38, true)) / 1e8;
      cal.set(b.id, [scale, centre, -centre - scale * 32768]);
    }
  }
  if (cal.size === 0) throw damaged(file, 'it has no channel calibration block', 'uint16');

  // The zeros after the blocks, then the data head.
  let at = off;
  for (;;) {
    if (at >= size) break;
    const n = Math.min(1 << 16, size - at);
    const b = at + n <= buf.length ? buf.subarray(at, at + n) : await source.read(at, n);
    if (b.length === 0) break;
    let i = 0;
    while (i < b.length && b[i] === 0) i++;
    at += i;
    if (i < b.length) break;
    ticker?.checkCancel();
  }
  if (at + 40 >= size) throw damaged(file, 'its sample block is missing', 'uint16');
  const d = await source.read(at, 40);
  const total = u64(d, 0);
  if (total === 0 || total > 2e9) throw damaged(file, `its sample count (${total}) is not usable`, 'uint16');
  const hint = u32(d, 24);
  const per = hint > 0 ? hint : total;
  const channels = hint > 0 ? roundEven(total / hint) : 1;
  if (channels < 1 || channels > 4) throw damaged(file, `its sample count (${total}) does not fit ${per} points a channel`, 'uint16');
  let ticks = u32(d, 16);
  if (ticks === 0 || ticks > 1e9) ticks = 1;
  const dt = ticks * (dho800 ? TICK_800 : TICK_1000);
  const x0 = -((per / 2) * dt);
  const dataAt = at + 40;
  if (dataAt + per * channels * 2 > size) throw damaged(file, `its samples (${per * channels * 2} bytes from byte ${dataAt}) end past the end of the file`, 'uint16');
  const first = cal.get(1) ?? cal.values().next().value!;
  const cals = Array.from({ length: channels }, (_, k) => cal.get(k + 1) ?? first);
  const model = modelOf(blocks);
  const fields: SourceField[] = [
    sourceField('Model', model),
    sourceField('Channels', channels),
    sourceField('Points', per, 'pts'),
    sourceField('Sample rate', 1 / dt, 'Sa/s'),
    sourceField('Time start', x0, 's'),
    sourceField('Metadata blocks', blocks.length),
  ];
  cals.forEach(([scale, centre], k) => fields.push(sourceField(`CH${k + 1} Scale`, Math.abs((scale * 65536) / 8), 'V/div'), sourceField(`CH${k + 1} Offset`, centre, 'V')));
  return { dho800, model, points: per, channels, dataAt, x0, dt, cal: cals, fields };
}

export async function streamRigolDho(
  source: ByteSource,
  filename: string,
  options: ParseOptions & { precision?: StoragePrecision } = {},
  control: StreamControl = {}
): Promise<StreamedRead> {
  const ticker = new Ticker(control);
  const L = await readDhoLayout(source, filename, ticker);
  const runLabel = options.runLabel || basenameNoExt(filename);
  const n = L.points;
  const nc = L.channels;
  const sink = new ColumnSink(nc, options.precision ?? 'f64', n, nc + 1, true, true);
  await sink.allocateSliced(ticker);
  const x = sink.x;
  for (let i = 0; i < n; i += 1 << 18) {
    const end = Math.min(n, i + (1 << 18));
    for (let k = i; k < end; k++) x[k] = L.x0 + k * L.dt;
    await ticker.tick();
  }
  await ticker.pause();
  control.onRows?.(sink);
  await ticker.pause();
  const frame = 2 * nc;
  await eachRange(source, L.dataAt, n, frame, ticker, control, () => sink.rows, (b, count, first) => {
    for (let c = 0; c < nc; c++) {
      const y: ColumnArray = sink.channels[c];
      const [scale, , offset] = L.cal[c];
      for (let i = 0, j = 2 * c; i < count; i++, j += frame) y[first + i] = Math.fround(scale * (b[j] | (b[j + 1] << 8)) + offset);
    }
    sink.rows = first + count;
    control.onRows?.(sink);
  });
  sink.rows = n;
  control.onRows?.(sink);
  const channels: WaveformChannel[] = L.cal.map((_, k) => {
    const name = `CH${k + 1}`;
    return { id: makeWaveformId('ch', `${runLabel}:${name}`), name, unit: 'V', kind: 'analog', values: sink.channels[k] as Float64Array, group: runLabel };
  });
  ticker.end();
  const family = L.dho800 ? 'DHO800' : 'DHO1000';
  return {
    ds: {
      id: options.id || makeWaveformId('ds', `${filename}:rigol-wfm:${n}`),
      name: filename,
      runLabel,
      format: 'rigol-wfm',
      x,
      xName: 'Time',
      xUnit: 's',
      sampleRateHz: 1 / L.dt,
      channels,
      warnings: [`${filename} is read as RigolWFM reads ${family} .wfm files (its own reverse engineering: channels named CH1… by their place in the file, time centred on the record); this layout is not confirmed by the maker.`],
      sourceInfo: rigolSourceInfo({ family: 'dho', model: L.model, serial: '', firmware: '', fields: L.fields }, 'uint16 codes, interleaved', family),
    },
    skipped: { malformed: 0, empty: 0, first: null },
  };
}
