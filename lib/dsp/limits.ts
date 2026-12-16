// Every limit the settings and the DSP engine share (E39, E5): a value read from a link, a saved preset or an input
// is clamped with these, and the engine clamps with the same numbers, so what the settings accept is what runs.
// Framework-free.

/** An inclusive range. */
export interface Limit {
  readonly min: number;
  readonly max: number;
}

/** Kaiser β: 30 puts the sidelobes near −240 dB, still above Float64's floor; I0 is exact to double precision there. */
export const KAISER_BETA: Limit = { min: 0, max: 30 };
/** Dolph–Chebyshev sidelobe attenuation (dB). */
export const CHEBYSHEV_DB: Limit = { min: 20, max: 180 };
/** Gaussian σ as a fraction of half the window length. */
export const GAUSSIAN_SIGMA: Limit = { min: 0.05, max: 2 };
/** Tukey α: 0 is rectangular, 1 is Hann. */
export const TUKEY_ALPHA: Limit = { min: 0, max: 1 };

/** Points of one chirp-z (zoom) transform. */
export const CZT_POINTS: Limit = { min: 64, max: 8192 };
/** Welch segments asked for: the analysis uses exactly this many when they fit (welch.ts). */
export const WELCH_SEGMENTS: Limit = { min: 1, max: 128 };
/** Welch overlap as a fraction of the segment length. */
export const WELCH_OVERLAP: Limit = { min: 0, max: 0.9 };
/** Shortest Welch segment (samples). */
export const WELCH_MIN_SEGMENT = 16;

/** Record length N of one FFT (DFT, CZT); Welch averages segments over records of any length. */
export const FFT_N: Limit = { min: 16, max: 1 << 20 };

/** `v` clamped to `lim` (NaN gives the minimum). */
export function clampTo(v: number, lim: Limit): number {
  if (!(v >= lim.min)) return lim.min;
  return v > lim.max ? lim.max : v;
}
