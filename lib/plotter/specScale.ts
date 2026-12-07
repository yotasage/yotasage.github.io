/**
 * F1: the spectrogram's frequency axis has a scale of its own (`spectrogram.freqScale`), so the time plot's Y scale
 * (`yLeftScale`) is never changed by Spectrogram mode and comes back as it was (ux.md §1, no forced modes). The Y axis's
 * log switches (toolbar, phone menu, axis popover) act on the axis shown: the frequency axis in Spectrogram mode.
 */

import { SPECTROGRAM_CONFIG_DEFAULTS } from './specConfig';
import type { FigureConfig } from './types';

/** True when the spectrogram's frequency axis is logarithmic. */
export function specFreqLog(figure: Pick<FigureConfig, 'spectrogram'>): boolean {
  return figure.spectrogram?.freqScale === 'log';
}

/** True when the left Y axis shown is logarithmic (the frequency axis in Spectrogram mode, else `yLeftScale`). */
export function yLeftLogShown(figure: Pick<FigureConfig, 'mode' | 'yLeftScale' | 'spectrogram'>): boolean {
  return figure.mode === 'spectrogram' ? specFreqLog(figure) : figure.yLeftScale === 'log';
}

/** The patch that sets the shown left Y axis's scale (the frequency axis's in Spectrogram mode, with its zoom reset). */
export function yLeftScalePatch(figure: Pick<FigureConfig, 'mode' | 'spectrogram'>, scale: 'linear' | 'log'): Partial<FigureConfig> {
  if (figure.mode !== 'spectrogram') return { yLeftScale: scale };
  return { spectrogram: { ...SPECTROGRAM_CONFIG_DEFAULTS, ...figure.spectrogram, freqScale: scale }, yLeftLim: null };
}

/** True when a mode change enters or leaves Spectrogram mode (the left Y axis changes from values to frequency). */
export function crossesSpectrogram(from: FigureConfig['mode'], to: FigureConfig['mode'] | undefined): boolean {
  return to !== undefined && to !== from && (from === 'spectrogram' || to === 'spectrogram');
}

/**
 * F1: a mode change with what entering or leaving Spectrogram mode also changes: the left Y zoom goes (values and
 * frequency do not share a zoom), and on entering the frequency axis's scale is written down, so a figure saved in
 * Spectrogram mode always has `freqScale` and only one saved before F1 is read the old way (validateFigure.ts).
 */
export function withSpectrogramMode(figure: FigureConfig, change: Partial<FigureConfig>): Partial<FigureConfig> {
  if (!crossesSpectrogram(figure.mode, change.mode)) return change;
  const out: Partial<FigureConfig> = 'yLeftLim' in change ? { ...change } : { ...change, yLeftLim: null };
  const spec = change.spectrogram ?? figure.spectrogram;
  if (change.mode === 'spectrogram' && spec?.freqScale === undefined) out.spectrogram = { ...SPECTROGRAM_CONFIG_DEFAULTS, ...spec, freqScale: 'linear' };
  return out;
}
