// X1a (notes-X1-research.md §3): a recent file's thumbnail, the spectrum's envelope in at most 128 bytes. The levels
// in dB (dBFS when there is a full scale, else dBV: `thumbSeries`) are split into at most 128 columns of equal bin
// counts; each column keeps its highest level (peak hold, so a tone one bin wide still shows), and the columns are
// quantised to 0…255 between a floor and the top. The floor is the 10th percentile of the columns, kept within 20 to
// 160 dB below the top, so the noise floor sits near the bottom and the tones stand out. `thumbPath` draws it as an
// SVG path. Both are pure and deterministic (the examples' thumbnails are precomputed: lib/fft/data/exampleThumbs.ts).

import type { SpectrumView } from './types';

/** The most columns (= bytes) of a thumbnail. */
export const THUMB_COLUMNS = 128;
/** The floor is at least this far and at most `THUMB_RANGE_MAX` dB below the top. */
export const THUMB_RANGE_MIN = 20;
export const THUMB_RANGE_MAX = 160;

/** The levels a thumbnail is made of: dBFS with a full scale, else dBV. */
export function thumbSeries(sp: Pick<SpectrumView, 'dbfs' | 'dbv' | 'pfs'>): ArrayLike<number> {
  return sp.pfs !== null && sp.pfs > 0 ? sp.dbfs : sp.dbv;
}

/** A spectrum's thumbnail: one byte per column (0 = the floor or below, 255 = the top); empty without a finite level. */
export function spectrumThumb(series: ArrayLike<number>, columns: number = THUMB_COLUMNS): Uint8Array {
  const n = series.length;
  const cols = Math.max(0, Math.min(Math.floor(columns), THUMB_COLUMNS, n));
  const peak = new Float64Array(cols);
  let top = -Infinity;
  let finiteCols = 0;
  for (let c = 0; c < cols; c++) {
    const a = Math.floor((c * n) / cols);
    const b = Math.floor(((c + 1) * n) / cols);
    let m = -Infinity;
    for (let i = a; i < b; i++) {
      const v = series[i];
      if (v > m && v < Infinity) m = v; // NaN and +∞ are left out; −∞ (no power) is below everything
    }
    peak[c] = m;
    if (m > -Infinity) {
      finiteCols++;
      if (m > top) top = m;
    }
  }
  if (finiteCols === 0) return new Uint8Array(0);
  const sorted = Array.from(peak).filter((v) => v > -Infinity).sort((x, y) => x - y);
  const p10 = sorted[Math.floor((sorted.length - 1) * 0.1)];
  const floor = Math.max(top - THUMB_RANGE_MAX, Math.min(p10, top - THUMB_RANGE_MIN));
  const span = top - floor;
  const out = new Uint8Array(cols);
  for (let c = 0; c < cols; c++) {
    const q = (peak[c] - floor) / span;
    out[c] = q > 0 ? Math.min(255, Math.round(q * 255)) : 0;
  }
  return out;
}

const fmt = (v: number) => String(Math.round(v * 10) / 10);

/**
 * The thumbnail as an SVG path in a `w` × `h` box: a line through the columns' centres, 0 at the bottom and 255 at the
 * top (`M x y L x y …`); one column is a level line across the box. Empty for an empty thumbnail.
 */
export function thumbPath(thumb: ArrayLike<number>, w: number, h: number): string {
  const n = thumb.length;
  if (n === 0 || !(w > 0) || !(h > 0)) return '';
  const y = (v: number) => fmt(h - (Math.max(0, Math.min(255, v)) / 255) * h);
  if (n === 1) return `M0 ${y(thumb[0])}L${fmt(w)} ${y(thumb[0])}`;
  const dx = w / n;
  let d = '';
  for (let i = 0; i < n; i++) d += `${i ? 'L' : 'M'}${fmt((i + 0.5) * dx)} ${y(thumb[i])}`;
  return d;
}
