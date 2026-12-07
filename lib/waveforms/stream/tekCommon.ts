/**
 * What the Tektronix `.wfm` and `.isf` readers share (N1b-4; the LeCroy `.trc` reader too, N1b-5): the sample types, a decoder of a run of samples into
 * float64 (one loop per type; a typed-array view where the bytes are little-endian and aligned on a little-endian
 * host), the scaled interleaved put of whole rows, and the errors of the import card.
 */

import { FormatError, FORMAT_NAMES, type ByteOrder, type RawSampleType } from '../detect';
import type { ColumnArray } from './columns';

export type TekSampleType = 'int8' | 'uint8' | 'int16' | 'uint16' | 'int32' | 'uint32' | 'uint64' | 'float32' | 'float64';

export const TEK_SAMPLE_BYTES: Readonly<Record<TekSampleType, number>> = { int8: 1, uint8: 1, int16: 2, uint16: 2, int32: 4, uint32: 4, uint64: 8, float32: 4, float64: 8 };

const HOST_LE = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

type TekFormat = 'tek-wfm' | 'tek-isf' | 'lecroy-trc';

/** The raw-samples form's first guess for a refused file: its own sample type where the form has it. */
function rawParams(type: TekSampleType | undefined, order: ByteOrder): Record<string, string> {
  const t: RawSampleType = type === undefined || type === 'uint64' ? 'int16' : type === 'uint16' ? 'uint16' : type;
  return { fixes: 'raw-samples', rawType: t, rawOrder: order };
}

/** A file whose header and contents do not fit together (I3: sizes and counts checked before anything is allocated). */
export function tekDamaged(format: TekFormat, file: string, detail: string, type?: TekSampleType, order: ByteOrder = 'le'): FormatError {
  return new FormatError('damaged', { file, format: FORMAT_NAMES[format], detail, ...rawParams(type, order) }, `${file} looks like a ${FORMAT_NAMES[format]} file, but ${detail}.`);
}

/** A well-formed file that holds something the plotter does not read (a pixel map, a histogram, an XY waveform…). */
export function tekNotRead(format: TekFormat, file: string, detail: string, type?: TekSampleType, order: ByteOrder = 'le'): FormatError {
  return new FormatError('not-read', { file, format: FORMAT_NAMES[format], detail, ...rawParams(type, order) }, `${file} is a ${FORMAT_NAMES[format]} file, but it holds ${detail}, which the plotter cannot read yet.`);
}

/** `count` samples of `type` from `b` (byte 0 on) into `out[0…count)` as float64. */
export function decodeSamples(b: Uint8Array, count: number, type: TekSampleType, le: boolean, out: Float64Array): void {
  const aligned = le && HOST_LE && b.byteOffset % TEK_SAMPLE_BYTES[type] === 0;
  switch (type) {
    case 'int8':
      for (let i = 0; i < count; i++) out[i] = (b[i] << 24) >> 24;
      return;
    case 'uint8':
      for (let i = 0; i < count; i++) out[i] = b[i];
      return;
    default:
  }
  if (aligned) {
    let a: Int16Array | Uint16Array | Int32Array | Uint32Array | Float32Array | Float64Array | null = null;
    if (type === 'int16') a = new Int16Array(b.buffer, b.byteOffset, count);
    else if (type === 'uint16') a = new Uint16Array(b.buffer, b.byteOffset, count);
    else if (type === 'int32') a = new Int32Array(b.buffer, b.byteOffset, count);
    else if (type === 'uint32') a = new Uint32Array(b.buffer, b.byteOffset, count);
    else if (type === 'float32') a = new Float32Array(b.buffer, b.byteOffset, count);
    else if (type === 'float64') a = new Float64Array(b.buffer, b.byteOffset, count);
    if (a) {
      for (let i = 0; i < count; i++) out[i] = a[i];
      return;
    }
  }
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  switch (type) {
    case 'int16':
      for (let i = 0; i < count; i++) out[i] = v.getInt16(i * 2, le);
      return;
    case 'uint16':
      for (let i = 0; i < count; i++) out[i] = v.getUint16(i * 2, le);
      return;
    case 'int32':
      for (let i = 0; i < count; i++) out[i] = v.getInt32(i * 4, le);
      return;
    case 'uint32':
      for (let i = 0; i < count; i++) out[i] = v.getUint32(i * 4, le);
      return;
    case 'uint64':
      for (let i = 0; i < count; i++) out[i] = v.getUint32(i * 8 + (le ? 0 : 4), le) + v.getUint32(i * 8 + (le ? 4 : 0), le) * 4294967296;
      return;
    case 'float32':
      for (let i = 0; i < count; i++) out[i] = v.getFloat32(i * 4, le);
      return;
    default:
      for (let i = 0; i < count; i++) out[i] = v.getFloat64(i * 8, le);
  }
}

/**
 * A scaled put of whole rows of `lanes` interleaved samples (I and Q, min and max, or one): row r of lane l is sample
 * `r·lanes + l`, stored as `y = base + mult·(raw − sub)` (Tektronix's `.isf` form; `.wfm` passes `sub = 0`, which leaves
 * `mult·raw + base` bit for bit).
 */
export class ScaledPut {
  private scratch = new Float64Array(0);
  constructor(
    private readonly ys: readonly ColumnArray[],
    private readonly type: TekSampleType,
    private readonly le: boolean,
    private readonly mult: number,
    private readonly base: number,
    private readonly sub = 0
  ) {}

  put(b: Uint8Array, rows: number, first: number): void {
    const lanes = this.ys.length;
    const count = rows * lanes;
    if (this.scratch.length < count) this.scratch = new Float64Array(count);
    const raw = this.scratch;
    decodeSamples(b, count, this.type, this.le, raw);
    const { mult, base, sub } = this;
    if (lanes === 1) {
      const y = this.ys[0];
      if (sub === 0) for (let i = 0; i < rows; i++) y[first + i] = mult * raw[i] + base;
      else for (let i = 0; i < rows; i++) y[first + i] = base + mult * (raw[i] - sub);
      return;
    }
    for (let l = 0; l < lanes; l++) {
      const y = this.ys[l];
      if (sub === 0) for (let i = 0, k = l; i < rows; i++, k += lanes) y[first + i] = mult * raw[k] + base;
      else for (let i = 0, k = l; i < rows; i++, k += lanes) y[first + i] = base + mult * (raw[k] - sub);
    }
  }
}

/** X as `t0 + i·dx` in slices, so a long axis does not hold the thread. */
export async function fillAxis(x: Float64Array, t0: number, dx: number, tick: () => Promise<void>): Promise<void> {
  const n = x.length;
  for (let i = 0; i < n; i += 1 << 18) {
    const end = Math.min(n, i + (1 << 18));
    for (let k = i; k < end; k++) x[k] = t0 + k * dx;
    await tick();
  }
}

/** The X axis's name and unit from a unit text: seconds are time, hertz frequency. */
export function axisName(unit: string): [string, string] {
  const u = unit.trim();
  if (u === 's' || u === '') return ['Time', 's'];
  if (/^hz$/i.test(u)) return ['Frequency', 'Hz'];
  return ['X', u];
}
