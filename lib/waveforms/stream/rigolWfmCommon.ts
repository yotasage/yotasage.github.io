/**
 * Shared parts of the Rigol `.wfm` readers (N1b-3): byte helpers, the `damaged` error, the layout the header walkers
 * of rigolWfm.ts (DS1000Z, DS2000) and rigolWfmOld.ts (DS1000E/D, DS1000C, DS1000B, DS4000, DS6000) return and
 * `streamRigolWfm` reads, and the source record.
 */

import { FormatError, FORMAT_NAMES } from '../detect';
import { sourceInfo, type SourceField, type SourceInfo } from '../sourceInfo';
import type { ByteSource } from './source';

export const HEAD = 512;
export const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
export const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
export const s16 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8)) << 16 >> 16;
export const s32 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24);
export const u64 = (b: Uint8Array, o: number) => u32(b, o) + u32(b, o + 4) * 4294967296;
export const s64 = (b: Uint8Array, o: number) => u32(b, o) + s32(b, o + 4) * 4294967296;
export const f32 = (b: Uint8Array, o: number) => new DataView(b.buffer, b.byteOffset + o, 4).getFloat32(0, true);
export const PROBES = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
export const probe = (i: number) => PROBES[i] ?? 1000;
export const UNITS = ['W', 'A', 'V', ''];
export const COUPLING = ['DC', 'AC', 'GND'];
export const TIME_MODES = ['YT', 'XY', 'Roll'];

/** A NUL-ended field as printable ASCII (I5: shown as text only). */
export function text(b: Uint8Array, at: number, n: number): string {
  let s = '';
  for (let i = at; i < at + n && i < b.length && b[i] !== 0; i++) if (b[i] >= 0x20 && b[i] < 0x7f) s += String.fromCharCode(b[i]);
  return s.trim();
}

export function damaged(file: string, detail: string, rawType: 'uint8' | 'uint16' = 'uint8'): FormatError {
  const format = FORMAT_NAMES['rigol-wfm'];
  return new FormatError('damaged', { file, format, detail, fixes: 'raw-samples', rawType, rawOrder: 'le' }, `${file} looks like a ${format} file, but ${detail}.`);
}

export type RigolFamily = 'ds1000z' | 'ds2000' | 'ds1000e' | 'ds1000c' | 'ds1000b' | 'ds4000' | 'ds6000' | 'dho';

export interface WfmChannel {
  /** 1–4. */
  n: number;
  unit: string;
  /** volts = scale·(mid − code) − offset. */
  scale: number;
  offset: number;
  /** The code of 0 V before the offset: 127, or 125 for DS1000E/D and DS1000C (RigolWFM). */
  mid: number;
  /** DS1000Z: the byte lane in the interleaved block. */
  lane: number;
  /** Every other family: the block (or CH1's and CH2's blocks, DS2000 interwoven) of this channel. */
  blocks: number[];
}

export interface WfmLayout {
  family: RigolFamily;
  model: string;
  serial: string;
  firmware: string;
  /** Enabled channels by the header (DS1000Z: the mask). */
  enabled: number;
  /** DS1000Z: the interleaved block (`stride` bytes a frame, `points` frames). Others: the codes per block. */
  dataAt: number;
  stride: number;
  points: number;
  blockCodes: number;
  /** The time offset (s), the step (s), the depth the start is centred on (null: the points). */
  offset: number;
  dt: number;
  depth: number | null;
  /** DS1000B/C: RigolWFM's axis `linspace(−h, h, points) + offset`, h = points·dt/2 (its last point is h + offset). */
  linspace?: boolean;
  /** DS1000D: the logic analyser's 16-bit words (`words` from `at`), bits in `mask` (0: every bit used). */
  logic?: { at: number; words: number; mask: number } | null;
  channels: WfmChannel[];
  leftOut: string[];
  fields: SourceField[];
}

export async function head(source: ByteSource, file: string, need: number): Promise<Uint8Array> {
  if (source.size < need) throw damaged(file, 'the header ends past the end of the file');
  const b = await source.read(0, Math.min(source.size, HEAD));
  if (b.length < need) throw damaged(file, 'the header ends past the end of the file');
  return b;
}

const FAMILY: Record<RigolFamily, string> = {
  ds1000z: 'DS1000Z',
  ds2000: 'DS2000/MSO2000',
  ds1000e: 'DS1000E/D',
  ds1000c: 'DS1000C',
  ds1000b: 'DS1000B',
  ds4000: 'DS4000/MSO4000',
  ds6000: 'DS6000/MSO6000',
  dho: 'DHO800/DHO1000',
};

export function rigolSourceInfo(L: Pick<WfmLayout, 'family' | 'model' | 'serial' | 'firmware' | 'fields'>, dataFormat?: string, family?: string): SourceInfo {
  const fam = family ?? (L.family === 'ds1000z' && L.model.startsWith('MSO') ? 'MSO1000Z' : FAMILY[L.family]);
  return sourceInfo('rigolWfm', L.fields, {
    instrument: { vendor: 'Rigol', family: fam, model: L.model, serial: L.serial, firmware: L.firmware },
    byteOrder: 'little',
    dataFormat: dataFormat ?? (L.family === 'ds1000z' ? 'uint8 codes, interleaved' : 'uint8 codes'),
  });
}
