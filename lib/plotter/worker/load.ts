/**
 * Reading a file and evaluating a formula for the data core (P3b2): today's worker.ts `parseBuffer`, `parseText` and
 * `evalMath`, behind the protocol's `load` and `formula`. The reader precision is set for the read only and put back
 * after, so the page's fallback core leaves the page's own setting as it was.
 */

import { setReaderPrecision } from '../../waveforms/limits';
import { parseNpzBufferAsync, parseNpyBuffer, parseWavBuffer, parseWaveformText } from '../../waveforms/loaders';
import { parseSpiceRawBuffer } from '../../waveforms/spiceRaw';
import type { WaveformDataset } from '../../waveforms/types';
import { parseVcdText } from '../../waveforms/vcd';
import { type CsvMappingConfig, parseDelimitedWithMapping } from '../csvMapper';
import { fromWaveformDataset, type PlotDataset } from '../data/dataset';
import type { PrecisionSetting } from '../data/precision';
import { axisTimes } from '../data/timeAxis';
import { evaluateWaveformExpression } from '../math';

export interface LoadInput {
  name: string;
  data: ArrayBuffer | Blob | string;
  precision: PrecisionSetting;
  csvMapping?: CsvMappingConfig;
  runLabel?: string;
}

async function read(name: string, data: ArrayBuffer | string, csvMapping: CsvMappingConfig | undefined, runLabel: string | undefined): Promise<WaveformDataset> {
  if (typeof data === 'string') {
    return csvMapping ? parseDelimitedWithMapping(data, name, csvMapping) : parseWaveformText(data, name, { runLabel });
  }
  const lower = name.toLowerCase();
  if (lower.endsWith('.raw')) return parseSpiceRawBuffer(data, name, runLabel);
  if (lower.endsWith('.npy')) return parseNpyBuffer(data, name, { runLabel });
  if (lower.endsWith('.npz')) return parseNpzBufferAsync(data, name, { runLabel });
  if (lower.endsWith('.wav')) return parseWavBuffer(data, name, { runLabel });
  const text = new TextDecoder().decode(data);
  if (csvMapping) return parseDelimitedWithMapping(text, name, csvMapping);
  return lower.endsWith('.vcd') ? parseVcdText(text, name, runLabel) : parseWaveformText(text, name, { runLabel });
}

/** Reads the file (bytes, a `File`/`Blob`, or text) into a `PlotDataset` at the given precision. */
export async function loadDataset(input: LoadInput): Promise<PlotDataset> {
  const raw = typeof Blob !== 'undefined' && input.data instanceof Blob ? await input.data.arrayBuffer() : (input.data as ArrayBuffer | string);
  const bytes = typeof raw === 'string' ? undefined : raw.byteLength;
  const before = setReaderPrecision(input.precision);
  try {
    const ds = await read(input.name, raw, input.csvMapping, input.runLabel);
    return fromWaveformDataset(ds, { precision: input.precision, filename: input.name, bytes });
  } finally {
    setReaderPrecision(before);
  }
}

/** Evaluates `expression` over the dataset's times and the named channels (as float64), like today's `evalMath`. */
export function evaluateFormula(expression: string, ds: PlotDataset, channels: Array<[string, string]>): Float64Array {
  const map = new Map<string, Float64Array>();
  for (const [name, channelId] of channels) {
    const ch = ds.channels.find((c) => c.id === channelId);
    if (!ch) throw new Error(`no channel ${channelId}`);
    map.set(name, ch.values instanceof Float64Array ? ch.values : Float64Array.from(ch.values));
  }
  return evaluateWaveformExpression(expression, { x: axisTimes(ds.time), channels: map });
}
