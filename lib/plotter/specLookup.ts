/**
 * N7b: reading a spectrogram back at a point (the hover readout's level) and the name of its unit (the colour bar's
 * label, the readout and the dock's numbers). Framework-free; the data core answers `hover` with it in Spectrogram
 * mode (core.ts `answerHover`), so the page never holds the raster.
 */
import type { PlotLayout, SubplotRect } from './layout';
import { mapPxToValue } from './layoutMap';
import type { SpectrogramResult } from './spectrogram';

/** The cell of `r` at time `t` and frequency `f`: its column and row, or null outside the raster. */
export function spectrogramCell(r: Pick<SpectrogramResult, 'cols' | 'rows' | 'tStart' | 'tEnd' | 'fMin' | 'fMax' | 'yLog'>, t: number, f: number): { col: number; row: number } | null {
  if (!(r.cols > 0 && r.rows > 0) || !Number.isFinite(t) || !Number.isFinite(f)) return null;
  const span = r.tEnd - r.tStart;
  const u = span > 0 ? (t - r.tStart) / span : 0;
  let v: number;
  if (r.yLog) {
    if (!(f > 0 && r.fMin > 0 && r.fMax > r.fMin)) return null;
    v = Math.log(f / r.fMin) / Math.log(r.fMax / r.fMin);
  } else {
    if (!(r.fMax > r.fMin)) return null;
    v = (f - r.fMin) / (r.fMax - r.fMin);
  }
  if (u < 0 || u > 1 || v < 0 || v > 1) return null;
  return { col: Math.min(r.cols - 1, Math.floor(u * r.cols)), row: Math.min(r.rows - 1, Math.floor(v * r.rows)) };
}

/** The level (dB of the result's scale) at time `t` and frequency `f`; NaN outside the raster or where no segment is. */
export function spectrogramLevelAt(r: SpectrogramResult, t: number, f: number): number {
  const c = spectrogramCell(r, t, f);
  return c ? r.values[c.row * r.cols + c.col] : Number.NaN;
}

/**
 * The hover reply's samples in Spectrogram mode: one sample of the lane's trace whose `y` is the level under the
 * pointer (dB), none off the picture. `sub` is the lane under the pointer, `x` the pointer's time.
 */
export function specHoverSamples(layout: PlotLayout, sub: SubplotRect, x: number, py: number): Array<{ traceId: string; y: number }> {
  const made = layout.cachedSpectrogram;
  const tr = sub.traces[0];
  if (!made || !tr || sub.kind !== 'analog') return [];
  const f = mapPxToValue(py, sub.yLeft, sub.y, sub.height, true);
  const y = spectrogramLevelAt(made.result, x, f);
  return Number.isFinite(y) ? [{ traceId: tr.config.id, y }] : [];
}

/** The unit of a spectrogram's levels: `dBV` for volts, `dB(A)`, `dBFS`, `dB(V²/Hz)` for a PSD. */
export function specUnitLabel(scale: string, unit: string | undefined): string {
  if (scale === 'psd') return `dB(${unit ? `${unit}²` : 'unit²'}/Hz)`;
  if (scale === 'dBFS') return 'dBFS';
  return unit === 'V' ? 'dBV' : unit ? `dB(${unit})` : 'dB';
}
