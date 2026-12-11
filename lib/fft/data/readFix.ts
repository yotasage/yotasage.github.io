// X1a: the one check of a `ReadFix` from outside the page's own code (the worker's `read` request, a recent file's
// stored record): only the known fields, each of its type, the raw-sample settings through the readers' own
// `rawOptionsProblem` against the size of the file they are for (lib/waveforms/stream/raw.ts, as the plotter's
// request check does). Not on the page's first load: the worker and the recent-files store (lib/fft/state/recent.ts)
// import it.

import { rawOptionsProblem, type RawSampleOptions } from '../../waveforms/stream/raw';
import type { ReadFix } from './open';

/** The readers' delimiters a fix may set (lib/waveforms/stream/csv.ts `Delimiter`). */
const DELIMITERS = new Set([',', ';', '\t', 'ws']);
/** The most interleaved channels a raw read may name (the plotter's request check's cap). */
export const RAW_CHANNELS_MAX = 4096;

type Obj = Record<string, unknown>;

/** A plain object (a structured clone's or a literal's), never an array, a Blob or a class instance. */
function plain(v: unknown): v is Obj {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

/** Raw-sample settings checked field by field for a file of `size` bytes; null when any is wrong. */
export function checkRawOptions(r: unknown, size: number): RawSampleOptions | null {
  if (!plain(r)) return null;
  const o = {
    sampleType: r.sampleType,
    byteOrder: r.byteOrder,
    offset: r.offset,
    channels: r.channels,
    interval: r.interval,
    scale: r.scale,
  } as RawSampleOptions;
  if (r.offsetValue !== undefined) o.offsetValue = r.offsetValue as number;
  if (typeof o.sampleType !== 'string' || rawOptionsProblem(o, size) !== null || o.channels > RAW_CHANNELS_MAX) return null;
  return o;
}

/** The fix checked (unknown fields left out), or null when a field is wrong; `size` is the file's, for `raw`. */
export function checkReadFix(f: unknown, size: number): ReadFix | null {
  if (!plain(f)) return null;
  const fix: ReadFix = {};
  if (f.decimalComma !== undefined) {
    if (typeof f.decimalComma !== 'boolean') return null;
    fix.decimalComma = f.decimalComma;
  }
  if (f.delimiter !== undefined) {
    if (!DELIMITERS.has(f.delimiter as string)) return null;
    fix.delimiter = f.delimiter as ReadFix['delimiter'];
  }
  if (f.badLines !== undefined) {
    if (f.badLines !== 'skip' && f.badLines !== 'error') return null;
    fix.badLines = f.badLines;
  }
  if (f.raw !== undefined) {
    const raw = checkRawOptions(f.raw, size);
    if (!raw) return null;
    fix.raw = raw;
  }
  return fix;
}
