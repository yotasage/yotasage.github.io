/**
 * "Read as raw samples" (N1b-1): the last resort of the import error card for a file no reader claims, or one whose
 * format is recognised but not read yet. The bytes from `offset` are samples of one type and byte order, `channels`
 * of them interleaved per frame; the value is `raw · scale + offsetValue` and the time axis starts at 0 with a step
 * of `interval` seconds. Never chosen silently: only the card's form sets these options. The options and the frame
 * count are checked, and the caps (rows, channels, bytes) before anything is allocated (security.md I3); the samples
 * are written through `ColumnSink` at the chosen precision as the file arrives, as the other binary readers do.
 */

import { RAW_SAMPLE_TYPES, FormatError, type ByteOrder, type RawSampleType } from '../detect';
import { checkCount, waveformLimits, type StoragePrecision } from '../limits';
import { basenameNoExt, makeWaveformId, type ParseOptions, type WaveformChannel } from '../types';
import { eachUnit } from './binary';
import { ColumnSink } from './columns';
import type { StreamedRead } from './csv';
import { type ByteSource, type StreamControl, Ticker } from './source';

export interface RawSampleOptions {
  sampleType: RawSampleType;
  byteOrder: ByteOrder;
  /** Bytes skipped at the start of the file (a header). */
  offset: number;
  /** Channels interleaved per frame (1 = one channel). */
  channels: number;
  /** Seconds between frames. */
  interval: number;
  /** Each value is `raw · scale + offsetValue`. */
  scale: number;
  offsetValue?: number;
}

export const RAW_SAMPLE_BYTES: Readonly<Record<RawSampleType, number>> = {
  int8: 1,
  uint8: 1,
  int16: 2,
  uint16: 2,
  int32: 4,
  uint32: 4,
  float32: 4,
  float64: 8,
};

/**
 * Decodes one channel of `count` frames into `y[first…]`: the sample of frame k is at byte `at + k·stride` of `v`. One
 * tight loop per type (a DataView call inlined, no function per value).
 */
function decode(t: RawSampleType, v: DataView, y: Float64Array | Float32Array, first: number, count: number, at: number, stride: number, le: boolean, scale: number, add: number): void {
  const end = first + count;
  let p = at;
  switch (t) {
    case 'int8': for (let i = first; i < end; i++, p += stride) y[i] = v.getInt8(p) * scale + add; break;
    case 'uint8': for (let i = first; i < end; i++, p += stride) y[i] = v.getUint8(p) * scale + add; break;
    case 'int16': for (let i = first; i < end; i++, p += stride) y[i] = v.getInt16(p, le) * scale + add; break;
    case 'uint16': for (let i = first; i < end; i++, p += stride) y[i] = v.getUint16(p, le) * scale + add; break;
    case 'int32': for (let i = first; i < end; i++, p += stride) y[i] = v.getInt32(p, le) * scale + add; break;
    case 'uint32': for (let i = first; i < end; i++, p += stride) y[i] = v.getUint32(p, le) * scale + add; break;
    case 'float32': for (let i = first; i < end; i++, p += stride) y[i] = v.getFloat32(p, le) * scale + add; break;
    case 'float64': for (let i = first; i < end; i++, p += stride) y[i] = v.getFloat64(p, le) * scale + add; break;
  }
}

/** The problem with a set of options, or null; the reader and the data core's request check both use it. */
export function rawOptionsProblem(o: RawSampleOptions, size: number): string | null {
  if (!RAW_SAMPLE_TYPES.includes(o.sampleType)) return 'sample type';
  if (o.byteOrder !== 'le' && o.byteOrder !== 'be') return 'byte order';
  if (!Number.isSafeInteger(o.offset) || o.offset < 0 || o.offset >= size) return 'offset';
  if (!Number.isSafeInteger(o.channels) || o.channels < 1) return 'channels';
  if (!Number.isFinite(o.interval) || !(o.interval > 0)) return 'interval';
  if (!Number.isFinite(o.scale)) return 'scale';
  if (o.offsetValue !== undefined && !Number.isFinite(o.offsetValue)) return 'value offset';
  return null;
}

/** Whole frames in a file of `size` bytes read with these options. */
export function rawFrames(o: Pick<RawSampleOptions, 'sampleType' | 'offset' | 'channels'>, size: number): number {
  return Math.floor(Math.max(0, size - o.offset) / (RAW_SAMPLE_BYTES[o.sampleType] * o.channels));
}

/** The card offers the form again, starting from the settings that were refused. */
const again = (o: RawSampleOptions) => ({ fixes: 'raw-samples', rawType: String(o.sampleType), rawOrder: String(o.byteOrder) });

export async function streamRawSamples(
  source: ByteSource,
  filename: string,
  o: RawSampleOptions,
  options: ParseOptions & { precision?: StoragePrecision } = {},
  control: StreamControl = {}
): Promise<StreamedRead> {
  const bad = rawOptionsProblem(o, source.size);
  if (bad) throw new FormatError('raw-options', { file: filename, detail: bad, ...again(o) }, `The raw-sample settings for ${filename} cannot be used: ${bad}.`);
  const lim = waveformLimits();
  checkCount('channels', o.channels, lim.maxChannels);
  const nc = o.channels;
  const unit = RAW_SAMPLE_BYTES[o.sampleType] * nc;
  const n = rawFrames(o, source.size);
  if (n < 1) throw new FormatError('raw-empty', { file: filename, ...again(o) }, `${filename} has no whole frame of samples after the offset.`);
  const ticker = new Ticker(control);
  // `exact` checks the rows and the bytes the arrays keep before anything is allocated.
  const sink = new ColumnSink(nc, options.precision ?? 'f64', n, nc + 1, true, true);
  await sink.allocateSliced(ticker);
  const x = sink.x;
  const ch = sink.channels;
  const type = o.sampleType;
  const le = o.byteOrder === 'le';
  const size = RAW_SAMPLE_BYTES[o.sampleType];
  const dt = o.interval;
  const scale = o.scale;
  const add = o.offsetValue ?? 0;
  await ticker.pause();
  control.onRows?.(sink);
  await ticker.pause();
  await eachUnit(source, o.offset, unit, n, ticker, control, sink, (v, count, first) => {
    const end = first + count;
    for (let i = first; i < end; i++) x[i] = i * dt;
    for (let c = 0; c < nc; c++) decode(type, v, ch[c], first, count, c * size, unit, le, scale, add);
    sink.rows = end;
  });
  ticker.end();
  sink.rows = n;
  control.onRows?.(sink);
  const runLabel = options.runLabel || basenameNoExt(filename);
  const channels: WaveformChannel[] = ch.map((values, c) => ({
    id: makeWaveformId('ch', `${runLabel}:raw${c}`),
    name: nc === 1 ? runLabel : `ch${c + 1}`,
    unit: '',
    kind: 'analog',
    values: values as Float64Array,
    group: runLabel,
  }));
  const rest = source.size - o.offset - n * unit;
  return {
    ds: {
      id: options.id || makeWaveformId('ds', `${filename}:raw:${n}`),
      name: filename,
      runLabel,
      format: 'raw-samples',
      x,
      xName: 'Time',
      xUnit: 's',
      sampleRateHz: 1 / dt,
      channels,
      warnings: rest > 0 ? [`${rest} byte(s) at the end of ${filename} do not make a whole frame and were left out.`] : [],
    },
    skipped: { malformed: 0, empty: 0, first: null },
  };
}
