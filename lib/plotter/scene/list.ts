/**
 * The display list's primitives (E1, architecture.md §10), in figure units (CSS pixels of the plot; E2's SVG and PDF
 * scale them to points): rectangles, paths over typed arrays, rounded rectangles, text runs (raw text, rich when it
 * has scientific formatting), marker symbols, raster images and clip groups. Order is paint order, and every item
 * says all of its own state (colours, widths, dash, alpha, font), so a consumer never depends on what an earlier
 * item left behind. Built by `toDisplayList` (display.ts), replayed on a canvas by `drawDisplayList` (canvas.ts).
 */
import { hasRichFormatting } from '../richText';
import type { LineStyle, MarkerShape } from '../types';
import type { SceneFont } from './figure';

export interface DLStroke {
  color: string;
  width: number;
  /** Dash pattern in figure units; absent or empty: solid. */
  dash?: readonly number[];
}

export interface DLRect {
  k: 'rect';
  x: number;
  y: number;
  w: number;
  h: number;
  fill?: string;
  stroke?: DLStroke;
  alpha?: number;
  /** Clears the area to transparent instead (a transparent figure's background). */
  clear?: boolean;
}

/** Points as x, y pairs. A subpath starts at each index of `starts` (in points; default only the first), or every
 *  pair is its own segment (`segments`). Filled first, then stroked; `close` closes the last subpath. */
export interface DLPath {
  k: 'path';
  xy: Float64Array;
  starts?: ArrayLike<number>;
  segments?: boolean;
  close?: boolean;
  fill?: string;
  stroke?: DLStroke;
  alpha?: number;
}

export interface DLRoundRect {
  k: 'rrect';
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
  fill?: string;
  stroke?: DLStroke;
  alpha?: number;
  /** A soft drop shadow under the fill. */
  shadow?: { color: string; blur: number; offsetY: number };
}

export interface DLText {
  k: 'text';
  text: string;
  /** Anchor; with `rotate` the text is drawn around it, turned by `rotate` radians (clockwise on screen). */
  x: number;
  y: number;
  font: SceneFont;
  color: string;
  align: 'left' | 'right' | 'center';
  baseline: 'top' | 'middle' | 'bottom';
  maxWidth?: number;
  rotate?: number;
  /** Scientific rich text (`V_{out}`, `\mu`): laid out from `parseScientificRichText` runs. */
  rich?: boolean;
  alpha?: number;
}

export interface DLMarkers {
  k: 'markers';
  shape: MarkerShape;
  xy: Float64Array;
  /** Radius in figure units (at least 2). */
  size: number;
  color: string;
  alpha?: number;
  /** The dash of the symbols' strokes (the cross); solid when absent. */
  dash?: readonly number[];
}

export interface DLImage {
  k: 'image';
  x: number;
  y: number;
  w: number;
  h: number;
  /** RGBA pixels, `width` × `height`, stretched over the rectangle. */
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
  alpha?: number;
}

export interface DLClip {
  k: 'clip';
  x: number;
  y: number;
  w: number;
  h: number;
  items: DisplayItem[];
}

export type DisplayItem = DLRect | DLPath | DLRoundRect | DLText | DLMarkers | DLImage | DLClip;

export interface DisplayList {
  width: number;
  height: number;
  items: DisplayItem[];
}

export function dashOf(style: LineStyle): number[] {
  if (style === 'dashed') return [7, 4];
  if (style === 'dotted') return [2, 3];
  if (style === 'dashdot') return [7, 3, 2, 3];
  return [];
}

/** A text item; rich when the text has scientific formatting (then `maxWidth` does not apply). */
export function textItem(
  text: string,
  x: number,
  y: number,
  font: SceneFont,
  color: string,
  align: DLText['align'],
  baseline: DLText['baseline'],
  extra: Partial<Pick<DLText, 'maxWidth' | 'rotate' | 'alpha'>> = {}
): DLText {
  const item: DLText = { k: 'text', text, x, y, font, color, align, baseline };
  if (hasRichFormatting(text)) item.rich = true;
  else if (extra.maxWidth !== undefined) item.maxWidth = extra.maxWidth;
  if (extra.rotate) item.rotate = extra.rotate;
  if (extra.alpha !== undefined) item.alpha = extra.alpha;
  return item;
}

/** Grows a flat x, y list. */
export class PointList {
  xy: Float64Array;
  n = 0;
  constructor(capacity = 16) {
    this.xy = new Float64Array(Math.max(4, capacity * 2));
  }
  push(x: number, y: number): void {
    if (this.n * 2 + 2 > this.xy.length) {
      const next = new Float64Array(this.xy.length * 2);
      next.set(this.xy);
      this.xy = next;
    }
    this.xy[this.n * 2] = x;
    this.xy[this.n * 2 + 1] = y;
    this.n++;
  }
  array(): Float64Array {
    return this.n * 2 === this.xy.length ? this.xy : this.xy.slice(0, this.n * 2);
  }
}

/** Every item in paint order, clip groups opened (for tests and serialisers that flatten). */
export function* walkItems(items: readonly DisplayItem[]): Generator<DisplayItem> {
  for (const it of items) {
    yield it;
    if (it.k === 'clip') yield* walkItems(it.items);
  }
}
