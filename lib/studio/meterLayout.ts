// The meter view's grid of the studio tools (FFT's U4d-2b, D38): the columns and the value's type size that let every
// tile's value fit whole. Written for the FFT tool in lib/fft/stripView.ts and moved here unchanged in the serial
// monitor's W4 (D684) so the serial monitor's meter view uses it without FFT's formatting and window modules (a first
// piece of the studio kit, BL464); lib/fft/stripView.ts re-exports it. Pure, framework-free, no imports.

/**
 * The meter view's type (styles/FftStrip.module.css `.meter` sets the same, from `--mf`, the value's size): the value in
 * JetBrains Mono (0.6 em a character) at line height 1.1, its unit at 0.42 of it after a 0.3 em space (a unit of more
 * than four characters, "dBFS per bin", on a line of its own under the number at line height 1.15), the label at 0.3
 * and the sub-line and difference at 0.26 of it but never under 13 px, at line heights 1.25 and 1.3, and a tile's
 * padding (the tile menu is not in the meter view: Customize… in its head line does all it does).
 */
export const METER = { unit: 0.42, label: 0.3, sub: 0.26, min: 13, padX: 16, padY: 10, max: 240, gap: 8 } as const;

/** In the meter view a long unit goes under the number (so it does not set the width of every tile's type). */
export const unitBelow = (unit: string): boolean => [...unit].length > 4;

/** A value's width in em of its own size in the meter view. */
function meterWidth(x: { main: string; unit: string }): number {
  const n = 0.6 * [...x.main].length;
  const u = 0.6 * METER.unit * [...x.unit].length;
  return !x.unit ? n : unitBelow(x.unit) ? Math.max(n, u) : n + u + 0.3 * METER.unit;
}

/**
 * The columns of the meter view's grid in a `w`×`h` box and the value's font size (px) that is the largest letting every
 * tile's value fit whole: each column count is tried, the one giving the largest type wins. `lines` is the number of
 * small lines under the value (the sub-line, and the difference to a reference).
 */
export function meterLayout(w: number, h: number, tiles: readonly { main: string; unit: string }[], lines: number): { cols: number; font: number } {
  const n = Math.max(1, tiles.length);
  const M = METER;
  const wide = Math.max(1, ...tiles.map(meterWidth));
  const below = tiles.some((x) => unitBelow(x.unit)) ? 1.15 * M.unit : 0;
  const tall = (f: number) => (1.1 + below) * f + 1.25 * Math.max(M.min, M.label * f) + lines * 1.3 * Math.max(M.min, M.sub * f) + 2 * M.padY + 2;
  let best = { cols: 1, font: 0 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const tw = (w - (cols - 1) * M.gap) / cols - 2 * M.padX - 2;
    const th = (h - (rows - 1) * M.gap) / rows;
    let lo = 0;
    let hi = Math.min(M.max, tw / wide);
    if (hi > 0 && tall(hi) <= th) lo = hi;
    else for (let k = 0; k < 30 && hi > 0; k++) {
      const mid = (lo + hi) / 2;
      if (tall(mid) <= th) lo = mid;
      else hi = mid;
    }
    if (lo > best.font) best = { cols, font: lo };
  }
  return { cols: best.cols, font: Math.max(8, Math.floor(best.font * 0.97)) };
}
