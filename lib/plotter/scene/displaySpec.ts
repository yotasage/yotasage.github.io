/**
 * N7a: the spectrogram lane's display items: the picture (an `image` item, so the canvas, the PNG, the SVG and the PDF
 * draw it) over the time and frequency span it was made for, mapped through the lane's X and Y axes (a picture made for
 * the view covers the lane exactly; one made for another view, `stale`, is stretched to where its span lies, and the
 * lane's clip cuts the rest; log rows on a log axis are linear in the picture), and the colour bar in the right
 * margin: the map from `lo` (bottom) to `hi` (top) with both values and the scale's unit.
 */

import { mapValueToPx } from '../layout';
import { spectrogramLut } from '../specImage';
import type { DisplayItem } from './list';
import { textItem } from './list';
import type { SceneFigure, SceneSubplot } from './figure';

/** The colour bar's width and its gap to the lane (layout.ts keeps 64 units free on the right in Spectrogram mode). */
export const SPEC_BAR_W = 10;
export const SPEC_BAR_GAP = 8;

export function spectrogramItems(fig: SceneFigure, s: SceneSubplot, out: DisplayItem[]): void {
  const sg = s.spectrogram;
  const m = sg?.made;
  if (!sg || !m || !fig.images || m.picture.width === 0) return;
  const xd = fig.x.domain;
  const yd = s.yLeft!.domain;
  const r = m.result;
  const exact = !sg.stale && r.yLog === yd.log;
  const x0 = mapValueToPx(r.tStart, xd, s.x, s.width);
  const x1 = mapValueToPx(r.tEnd, xd, s.x, s.width);
  const y0 = exact && r.fMax === yd.max ? s.y : mapValueToPx(r.fMax, yd, s.y, s.height, true);
  const y1 = exact && r.fMin === yd.min ? s.y + s.height : mapValueToPx(r.fMin, yd, s.y, s.height, true);
  out.push({ k: 'image', x: x0, y: y0, w: x1 - x0, h: y1 - y0, width: m.picture.width, height: m.picture.height, pixels: m.picture.pixels });
}

/** The colour bar to the right of the lane (outside its clip). */
export function spectrogramBarItems(fig: SceneFigure, s: SceneSubplot, out: DisplayItem[]): void {
  const sg = s.spectrogram;
  const m = sg?.made;
  if (!sg || !m || !fig.images) return;
  const lut = spectrogramLut(m.palette);
  const pixels = new Uint8ClampedArray(256 * 4);
  for (let i = 0; i < 256; i++) pixels.set(lut.subarray((255 - i) * 4, (256 - i) * 4), i * 4);
  const x = s.x + s.width + SPEC_BAR_GAP;
  out.push({ k: 'image', x, y: s.y, w: SPEC_BAR_W, h: s.height, width: 1, height: 256, pixels });
  out.push({ k: 'rect', x, y: s.y, w: SPEC_BAR_W, h: s.height, stroke: { color: fig.theme.spine, width: 1 } });
  const font = fig.fonts.tick;
  const tx = x + SPEC_BAR_W + 3;
  const fmt = (v: number) => (Number.isFinite(v) ? (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1)) : '');
  out.push(textItem(fmt(m.hi), tx, s.y, font, fig.theme.fg, 'left', 'top'));
  out.push(textItem(fmt(m.lo), tx, s.y + s.height, font, fig.theme.fg, 'left', 'bottom'));
  out.push(textItem(sg.unitLabel, tx + 6, s.y + s.height / 2, font, fig.theme.muted, 'center', 'middle', { rotate: Math.PI / 2 }));
}
