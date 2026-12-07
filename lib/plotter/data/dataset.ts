/**
 * The plotter's own dataset (docs/plotter/architecture.md §5): a time axis (uniform or samples) and the channels'
 * values at the dataset's precision (D9), with what the panel shows about them. Made from the `WaveformDataset` the
 * readers of `lib/waveforms/` return, which stays as it is for the FFT tool (F39). Only plain objects and typed arrays,
 * so a worker can own it and hand it over with `datasetTransferables` (P3b).
 */

import type { SourceInfo } from '../../waveforms/sourceInfo';
import type { SweepInfo } from '../../waveforms/spiceSweep';
import type { DigitalTrack, WaveformDataset, WaveformFormat } from '../../waveforms/types';
import {
  DEFAULT_PRECISION,
  isPrecisionSetting,
  precisionOf,
  resolvePrecision,
  toPrecision,
  type Precision,
  type PrecisionSetting,
} from './precision';
import { axisBytes, axisLength, axisTimes, detectTimeAxis, UNIFORM_TOLERANCE, type TimeAxis, type Values } from './timeAxis';

export interface PlotChannel {
  id: string;
  name: string;
  unit: string;
  kind: 'analog' | 'digital';
  /** One value per sample of the dataset's time axis. */
  values: Values;
  /** The channel's precision; digital channels stay 64-bit (bus values may pass 2^24). */
  precision: Precision;
  /** Native transitions of a digital channel (VCD), as the reader made them. */
  digital?: DigitalTrack;
  group?: string;
}

/**
 * Where a dataset came from, for the panel, the dataset info dialog and re-reading it at another precision. Since O1c
 * also what the reader knew of the file's header (`SourceInfo` but every part optional: datasets made on the page and
 * autosaves from before O1c have none); stored with the autosave and the workspace file, checked when read back.
 */
export interface PlotSource extends Partial<SourceInfo> {
  format: WaveformFormat;
  /** The file's name, when it was a file. */
  filename?: string;
  /** The file's size in bytes, when known. */
  bytes?: number;
}

export interface PlotDataset {
  id: string;
  name: string;
  runLabel: string;
  time: TimeAxis;
  xName: string;
  xUnit: string;
  xLogDefault?: boolean;
  /** Epoch second of X = 0 for date-time X columns (X4). */
  timeOrigin?: number;
  sampleRateHz?: number;
  channels: PlotChannel[];
  warnings: string[];
  /** The setting the dataset was read with and the precision it gave its analog channels. */
  precisionSetting: PrecisionSetting;
  precision: Precision;
  /** Largest |stored − reconstructed| time when the axis is uniform; 0 otherwise. The panel shows it when not 0. */
  maxError: number;
  source: PlotSource;
  /** N2a: the runs of a stepped record (`SweepInfo`: starts, counts, parameter values); absent for one plain run. */
  sweep?: SweepInfo;
}

/** The source record as stored (autosave manifest, workspace file): everything but the format, which is stored apart. */
export function storedSource(src: PlotSource): Omit<PlotSource, 'format'> | undefined {
  const { format: _f, ...rest } = src;
  return Object.keys(rest).length > 0 ? rest : undefined;
}

export interface ConvertOptions {
  /** The precision setting (D9); `auto` when left out. */
  precision?: PrecisionSetting;
  /** Uniform detection tolerance, as a fraction of a step; `UNIFORM_TOLERANCE` when left out. */
  tolerance?: number;
  filename?: string;
  bytes?: number;
}

/**
 * Converts a reader's `WaveformDataset`: detects a uniform time axis (dropping the X array when it is), and stores
 * each analog channel at the precision `options.precision` gives for this many samples (64-bit arrays are shared,
 * not copied; 32-bit ones are new). The input is not changed.
 */
export function fromWaveformDataset(ds: WaveformDataset, options: ConvertOptions = {}): PlotDataset {
  const setting = isPrecisionSetting(options.precision) ? options.precision : DEFAULT_PRECISION;
  const n = ds.x.length;
  const time = detectTimeAxis(ds.x, options.tolerance ?? UNIFORM_TOLERANCE);
  const precision = resolvePrecision(setting, n);
  const channels: PlotChannel[] = ds.channels.map((c) => {
    const p: Precision = c.kind === 'digital' ? 'f64' : precision;
    const ch: PlotChannel = { id: c.id, name: c.name, unit: c.unit, kind: c.kind, values: toPrecision(c.values, p), precision: p };
    if (c.digital) ch.digital = c.digital;
    if (c.group !== undefined) ch.group = c.group;
    return ch;
  });
  const out: PlotDataset = {
    id: ds.id,
    name: ds.name,
    runLabel: ds.runLabel,
    time,
    xName: ds.xName,
    xUnit: ds.xUnit,
    channels,
    warnings: ds.warnings.slice(),
    precisionSetting: setting,
    precision,
    maxError: time.kind === 'uniform' ? time.maxError : 0,
    source: ds.sourceInfo ? { format: ds.format, ...ds.sourceInfo } : { format: ds.format },
  };
  if (ds.xLogDefault !== undefined) out.xLogDefault = ds.xLogDefault;
  if (ds.timeOrigin !== undefined) out.timeOrigin = ds.timeOrigin;
  if (ds.sampleRateHz !== undefined) out.sampleRateHz = ds.sampleRateHz;
  if (ds.sweep) out.sweep = ds.sweep;
  if (options.filename !== undefined) out.source.filename = options.filename;
  if (options.bytes !== undefined) out.source.bytes = options.bytes;
  return out;
}

/**
 * A `WaveformDataset` with float64 arrays again (reconstructed times for a uniform axis, 32-bit values widened), for
 * code that still takes one until P2c/P3b move it (the FFT handoff, analysis). Shares the 64-bit arrays it can.
 */
export function toWaveformDataset(pd: PlotDataset): WaveformDataset {
  const ds: WaveformDataset = {
    id: pd.id,
    name: pd.name,
    runLabel: pd.runLabel,
    format: pd.source.format,
    x: axisTimes(pd.time),
    xName: pd.xName,
    xUnit: pd.xUnit,
    channels: pd.channels.map((c) => {
      const ch: WaveformDataset['channels'][number] = { id: c.id, name: c.name, unit: c.unit, kind: c.kind, values: toPrecision(c.values, 'f64') as Float64Array };
      if (c.digital) ch.digital = c.digital;
      if (c.group !== undefined) ch.group = c.group;
      return ch;
    }),
    warnings: pd.warnings.slice(),
  };
  if (pd.xLogDefault !== undefined) ds.xLogDefault = pd.xLogDefault;
  if (pd.timeOrigin !== undefined) ds.timeOrigin = pd.timeOrigin;
  if (pd.sampleRateHz !== undefined) ds.sampleRateHz = pd.sampleRateHz;
  if (pd.sweep) ds.sweep = pd.sweep;
  return ds;
}

export function datasetLength(pd: PlotDataset): number {
  return axisLength(pd.time);
}

/** Bytes the dataset's arrays hold: the time axis (0 when uniform), the channels' values, digital transitions. */
export function datasetBytes(pd: PlotDataset): { time: number; values: number; digital: number; total: number } {
  const time = axisBytes(pd.time);
  let values = 0;
  let digital = 0;
  const seen = new Set<ArrayBufferLike>();
  for (const c of pd.channels) {
    if (!seen.has(c.values.buffer)) {
      seen.add(c.values.buffer);
      values += c.values.byteLength;
    }
    if (c.digital) digital += c.digital.times.byteLength;
  }
  return { time, values, digital, total: time + values + digital };
}

/** Every distinct `ArrayBuffer` of the dataset, to transfer it to or from a worker without copying. */
export function datasetTransferables(pd: PlotDataset): ArrayBuffer[] {
  const out = new Set<ArrayBuffer>();
  const add = (a: { buffer: ArrayBufferLike }) => {
    if (a.buffer instanceof ArrayBuffer) out.add(a.buffer);
  };
  if (pd.time.kind === 'samples') add(pd.time.values);
  for (const c of pd.channels) {
    add(c.values);
    if (c.digital) add(c.digital.times);
  }
  return [...out];
}

/** The precision of the analog channels: one of them, `mixed`, or null when there is none. */
export function analogPrecision(pd: PlotDataset): Precision | 'mixed' | null {
  let p: Precision | null = null;
  for (const c of pd.channels) {
    if (c.kind !== 'analog') continue;
    const q = precisionOf(c.values);
    if (p === null) p = q;
    else if (p !== q) return 'mixed';
  }
  return p;
}
