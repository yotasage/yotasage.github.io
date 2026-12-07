/**
 * N7a: the spectrogram's picture: a raster (spectrogram.ts) in a perceptual colour map over a colour range, as RGBA
 * pixels with the highest frequency at the top (row 0 of the picture is the raster's last row); cells without a
 * segment are transparent. The maps are matplotlib's viridis, magma and inferno (Stéfan van der Walt and Nathaniel
 * Smith, released under CC0; the ninths of their 256-entry tables, linearly interpolated) and a grey ramp.
 */

import type { SpectrogramPalette } from './specConfig';
import type { SpectrogramResult } from './spectrogram';
import { drain, sliceStep, type Sl } from './worker/sliced';

export { SPECTROGRAM_PALETTES, type SpectrogramPalette } from './specConfig';

/** Nine evenly spaced colours of each map (0, 1/8, …, 1). */
const STOPS: Record<SpectrogramPalette, readonly string[]> = {
  viridis: ['440154', '472c7a', '3b518b', '2c718e', '21908d', '27ad81', '5cc863', 'aadc32', 'fde725'],
  magma: ['000004', '1c1044', '4f127b', '812581', 'b5367a', 'e55964', 'fb8761', 'fec287', 'fcfdbf'],
  inferno: ['000004', '1f0c48', '550f6d', '88226a', 'ba3655', 'e35933', 'f98c0a', 'f9c932', 'fcffa4'],
  gray: ['000000', 'ffffff'],
};

const LUTS = new Map<SpectrogramPalette, Uint8ClampedArray>();

/** 256 opaque RGBA entries of a map. */
export function spectrogramLut(palette: SpectrogramPalette): Uint8ClampedArray {
  const hit = LUTS.get(palette);
  if (hit) return hit;
  const stops = (STOPS[palette] ?? STOPS.viridis).map((h) => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]);
  const lut = new Uint8ClampedArray(256 * 4);
  const last = stops.length - 1;
  for (let i = 0; i < 256; i++) {
    const u = (i / 255) * last;
    const a = Math.min(last - 1, Math.floor(u));
    const f = u - a;
    for (let ch = 0; ch < 3; ch++) lut[i * 4 + ch] = Math.round(stops[a][ch] + (stops[a + 1][ch] - stops[a][ch]) * f);
    lut[i * 4 + 3] = 255;
  }
  LUTS.set(palette, lut);
  return lut;
}

/** The colour of value v in [lo, hi] as `#rrggbb` (the colour bar, TikZ). */
export function spectrogramColour(palette: SpectrogramPalette, u: number): string {
  const lut = spectrogramLut(palette);
  const i = Math.max(0, Math.min(255, Math.round(u * 255))) * 4;
  return `#${[lut[i], lut[i + 1], lut[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

export interface SpectrogramPicture {
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
}

/** The raster's picture over the colour range [lo, hi] dB, in steps of `sliceStep()` pixels. */
export function* spectrogramImageSl(res: Pick<SpectrogramResult, 'cols' | 'rows' | 'values'>, palette: SpectrogramPalette, lo: number, hi: number): Sl<SpectrogramPicture> {
  const { cols: w, rows: h, values } = res;
  const pixels = new Uint8ClampedArray(w * h * 4);
  const lut = spectrogramLut(palette);
  const span = hi > lo ? hi - lo : 1;
  const k = 255 / span;
  const n = w * h;
  const st = sliceStep();
  for (let s = 0; s < n; s += st) {
    const e = Math.min(n, s + st);
    for (let j = s; j < e; j++) {
      const v = values[j];
      if (v !== v) continue;
      const r = (j / w) | 0;
      const c = j - r * w;
      const ci = Math.max(0, Math.min(255, Math.round((v - lo) * k))) * 4;
      const pi = ((h - 1 - r) * w + c) * 4;
      pixels[pi] = lut[ci];
      pixels[pi + 1] = lut[ci + 1];
      pixels[pi + 2] = lut[ci + 2];
      pixels[pi + 3] = 255;
    }
    if (e < n) yield;
  }
  return { pixels, width: w, height: h };
}

export function spectrogramImage(res: Pick<SpectrogramResult, 'cols' | 'rows' | 'values'>, palette: SpectrogramPalette, lo: number, hi: number): SpectrogramPicture {
  return drain(spectrogramImageSl(res, palette, lo, hi));
}
