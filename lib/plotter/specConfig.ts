/**
 * N7a: the spectrogram's limits, windows, colour maps and the figure's default settings, without any code (the page's
 * figure check reads them; spectrogram.ts re-exports them).
 */

import type { ResolvedWindowKind } from '../fft/types';
import type { SpectrogramConfig } from './types';

export const SPEC_MAX_COLS = 2048;
export const SPEC_MAX_ROWS = 1024;
export const SPEC_MIN_SEGMENT = 8;
export const SPEC_MAX_SEGMENT = 1 << 15;
export const SPEC_MAX_OVERLAP = 0.95;
/** Segments per column at most before the hop is raised. */
export const SPEC_PER_COLUMN = 32;

export const SPEC_WINDOWS: readonly ResolvedWindowKind[] = ['rectangular', 'hann', 'hamming', 'blackman', 'blackman-harris', 'nuttall', 'flattop', 'kaiser', 'chebyshev', 'gaussian', 'tukey', 'bartlett', 'welch'];

export type SpectrogramPalette = SpectrogramConfig['palette'];
export const SPECTROGRAM_PALETTES: readonly SpectrogramPalette[] = ['viridis', 'magma', 'inferno', 'gray'];

/** The figure's spectrogram settings when it has none (types.ts `SpectrogramConfig`). */
export const SPECTROGRAM_CONFIG_DEFAULTS: Readonly<SpectrogramConfig> = Object.freeze({
  window: 'hann',
  segment: 1024,
  overlap: 0.5,
  scale: 'dB',
  fullScale: null,
  reduce: 'max',
  palette: 'viridis',
  range: null,
});
