// The parts of the Send to FFT payload (lib/waveforms/handoff.ts) that the plotter page and its message checks need:
// constants, types and the X unit conversion, apart from the sliced build so that decimate.ts stays out of the page's
// first load (P5c).

import type { HandoffWhy } from './handoffWhy';
import { MAX_ARRAY_BYTES } from './limits';

/** The payload's version: 3 carries several columns on one time base (O1e); the FFT tool still reads version 2. */
export const HANDOFF_VERSION = 3;
/** The most columns (traces) one send carries (O1e). */
export const MAX_HANDOFF_COLUMNS = 8;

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
  version: 2 | 3;
  createdAt: number;
  sourceLabel: string;
  unit: string;
  /** The rate of `samples` in Hz on a time axis (the X unit converted), else in samples per X unit. */
  sampleRateHz: number;
  samples: HandoffSamples;
  reduction: HandoffReduction;
  /** Samples that were not finite (gaps) and were held at the last finite value. */
  filled: number;
  /**
   * Version 3 (O1e): the other columns on the same time base as `samples` (each its own buffer, as long), the names
   * of every column (`samples` first), whether the first two are a differential pair (P, N), how many columns were
   * mapped onto the first trace's grid by linear interpolation (not exact) and whether any of them was low-pass filtered
   * first (its rate was higher); `replace`: the FFT tool replaces the dataset it received last instead of adding one.
   */
  more?: HandoffSamples[];
  names?: string[];
  pair?: boolean;
  mapped?: number;
  filtered?: boolean;
  replace?: boolean;
}

export interface FftHandoffResult {
  ok: boolean;
  count: number;
  sampleRateHz: number;
  /** What went wrong, in English. */
  error?: string;
  /** BL766: the same as a code with its values, for a page that says it in the visitor's language (handoffWhy.ts). */
  why?: { code: HandoffWhy; params: Record<string, string> };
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
