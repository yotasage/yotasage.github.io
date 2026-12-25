/**
 * What the page needs of a plot layout (O4c, split from layout.ts): value ↔ pixel mapping on an axis domain and the
 * trace the Histogram or Eye mode draws. layout.ts re-exports both; the page imports them from here so that the
 * layout's computation and its imports (the eye fold, the histogram, the mini FFT) stay out of its first load.
 */

import type { AxisDomain } from './layout';
import type { FigureConfig } from './types';
import { firstVisibleTrace } from './currentTrace';

export function mapValueToPx(val: number, domain: AxisDomain, startPx: number, sizePx: number, invert = false): number {
  let frac: number;
  if (domain.log) {
    const lo = Math.log10(Math.max(domain.min, 1e-18));
    const hi = Math.log10(Math.max(domain.max, domain.min * 1.01, 1e-17));
    const v = Math.log10(Math.max(val, 1e-18));
    frac = hi > lo ? (v - lo) / (hi - lo) : 0.5;
  } else {
    const span = domain.max - domain.min;
    frac = span > 0 ? (val - domain.min) / span : 0.5;
  }
  return invert ? startPx + (1 - frac) * sizePx : startPx + frac * sizePx;
}

export function mapPxToValue(px: number, domain: AxisDomain, startPx: number, sizePx: number, invert = false): number {
  const rawFrac = sizePx > 0 ? (px - startPx) / sizePx : 0;
  const frac = invert ? 1 - rawFrac : rawFrac;
  if (domain.log) {
    const lo = Math.log10(Math.max(domain.min, 1e-18));
    const hi = Math.log10(Math.max(domain.max, domain.min * 1.01, 1e-17));
    return Math.pow(10, lo + frac * (hi - lo));
  }
  return domain.min + frac * (domain.max - domain.min);
}

/**
 * The trace Histogram or Eye mode draws (F15): the figure's chosen trace when it is visible, else the first visible
 * one. `null` in other modes or when nothing is visible.
 */
export function pickModeTrace<T extends { config: { id: string; visible: boolean } }>(
  traces: readonly T[],
  figure: Pick<FigureConfig, 'mode' | 'histogram' | 'eye'> & Partial<Pick<FigureConfig, 'spectrogram'>>
): T | null {
  const chosen =
    figure.mode === 'histogram' ? (figure.histogram.traceId ?? null) : figure.mode === 'eye' ? (figure.eye.traceId ?? null) : figure.mode === 'spectrogram' ? (figure.spectrogram?.traceId ?? null) : undefined;
  if (chosen === undefined) return null;
  return (chosen ? traces.find((t) => t.config.id === chosen && t.config.visible) : undefined) ?? firstVisibleTrace(traces);
}

/** A lane's box and, for an eye lane (F1), its own X axis and its X per X of the figure. */
interface LaneX {
  x: number;
  width: number;
  xDomain?: AxisDomain;
  xPer?: number;
}

/**
 * F1: the pixel of a figure X value in a lane. The figure's X values (zoom, cursors, markers) are the first eye lane's;
 * an eye lane after it shows them at the same share of its own range. Other lanes: `mapValueToPx` on `xDomain`.
 */
export function figureXToPx(v: number, xDomain: AxisDomain, sub: LaneX): number {
  return sub.xPer !== undefined && sub.xDomain ? mapValueToPx(v * sub.xPer, sub.xDomain, sub.x, sub.width) : mapValueToPx(v, xDomain, sub.x, sub.width);
}

/** F1: the figure X value at a pixel of a lane (the inverse of `figureXToPx`). */
export function pxToFigureX(px: number, xDomain: AxisDomain, sub: LaneX): number {
  return sub.xPer !== undefined && sub.xDomain && sub.xPer > 0 ? mapPxToValue(px, sub.xDomain, sub.x, sub.width) / sub.xPer : mapPxToValue(px, xDomain, sub.x, sub.width);
}

/** F1: a figure X value in a lane's own units (an eye lane's own time, for its readouts). */
export function laneValueX(v: number, sub: { xPer?: number }): number {
  return sub.xPer !== undefined ? v * sub.xPer : v;
}
