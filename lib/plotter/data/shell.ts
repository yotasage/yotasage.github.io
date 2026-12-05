/**
 * What the page keeps of a dataset since P3c3b: everything the panels show, no sample arrays (the data core owns
 * them; architecture §6). A digital channel keeps its transitions (small, read by the panels and the workspace file).
 * `withArrays` turns a shell and the arrays of `slice` jobs back into a `PlotDataset` (the workspace file).
 */

import type { PlotChannel, PlotDataset } from './dataset';
import { axisLength, type UniformAxis } from './timeAxis';

/** The time axis without its array: a uniform axis as it is, a sampled one by its length. */
export type TimeShell = UniformAxis | { kind: 'samples'; n: number; ascending: boolean };

export interface ChannelShell extends Omit<PlotChannel, 'values'> {
  /** Samples the channel holds. */
  length: number;
}

export interface DatasetShell extends Omit<PlotDataset, 'time' | 'channels'> {
  time: TimeShell;
  channels: ChannelShell[];
}

/** The shell of a dataset (no array is shared or copied but the digital transitions'). */
export function shellOf(ds: PlotDataset): DatasetShell {
  const { time, channels, ...rest } = ds;
  return {
    ...rest,
    warnings: ds.warnings.slice(),
    source: { ...ds.source },
    time: time.kind === 'uniform' ? { ...time } : { kind: 'samples', n: axisLength(time), ascending: time.ascending },
    channels: channels.map(({ values, ...c }) => ({ ...c, length: values.length })),
  };
}

/** Samples of the shell's time axis. */
export const shellLength = (s: DatasetShell): number => s.time.n;

/** The dataset again from its shell, the sampled times (null for a uniform axis) and each channel's values. */
export function withArrays(s: DatasetShell, times: Float64Array | null, values: ReadonlyMap<string, PlotChannel['values']>): PlotDataset {
  const { time, channels, ...rest } = s;
  return {
    ...rest,
    time: time.kind === 'uniform' ? time : { kind: 'samples', values: times ?? new Float64Array(0), ascending: time.ascending },
    channels: channels.map(({ length: _n, ...c }) => ({ ...c, values: values.get(c.id) ?? new Float64Array(0) })),
  };
}
