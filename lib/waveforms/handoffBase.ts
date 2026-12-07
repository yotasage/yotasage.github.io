// The parts of the Send to FFT payload (lib/waveforms/handoff.ts) that the plotter page and its message checks need:
// constants, types and the X unit conversion, apart from the sliced build so that decimate.ts stays out of the page's
// first load (P5c).

import { MAX_ARRAY_BYTES } from './limits';

export const HANDOFF_VERSION = 2;

/**
 * The most samples a payload may carry: the plotter's byte budget (1.5 GiB) at 8 bytes, as the FFT tool keeps its
 * signal in a Float64Array.
 */
export const MAX_HANDOFF_SAMPLES = Math.floor(MAX_ARRAY_BYTES / 8);
/** The fewest samples the FFT tool analyses. */
export const MIN_HANDOFF_SAMPLES = 8;
/** The smallest number of samples a reduction may ask for (the FFT tool needs at least 8); decimate.ts re-exports it. */
export const MIN_REDUCE_TO = 16;

export type HandoffSamples = Float32Array | Float64Array;

/**
 * How the samples were reduced: not at all (every sample in the range), decimated by `factor` with an anti-alias
 * filter, or resampled to a uniform grid of `from` points (the range's count) and then decimated by `factor` (1: not).
 */
export type HandoffReduction =
  | { kind: 'none' }
  | { kind: 'decimated'; factor: number }
  | { kind: 'resampled'; factor: number };

export interface FftHandoffPayload {
  version: 2;
  createdAt: number;
  sourceLabel: string;
  unit: string;
  /** The rate of `samples` in Hz on a time axis (the X unit converted), else in samples per X unit. */
  sampleRateHz: number;
  samples: HandoffSamples;
  reduction: HandoffReduction;
  /** Samples that were not finite (gaps) and were held at the last finite value. */
  filled: number;
}

export interface FftHandoffResult {
  ok: boolean;
  count: number;
  sampleRateHz: number;
  error?: string;
}

/** What the build gives: the result and, when it is `ok`, the payload. */
export interface FftHandoffBuild extends FftHandoffResult {
  payload?: FftHandoffPayload;
}

/** Seconds per X unit for the time units the payload's rate is converted from (it is in Hz); null for any other. */
export function secondsPerXUnit(xUnit: string): number | null {
  switch (xUnit.toLowerCase()) {
    case 's': return 1;
    case 'ms': return 1e-3;
    case 'us':
    case 'µs': return 1e-6;
    case 'ns': return 1e-9;
    case 'ps': return 1e-12;
    default: return null;
  }
}
