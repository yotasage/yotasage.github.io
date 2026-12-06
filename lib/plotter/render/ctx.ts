/**
 * Shared types and helpers of the plot renderer (`lib/plotter/render/`, P3b1). Nothing in `render/` touches
 * `document` or `window`: it draws on whatever 2D context it is given (a page canvas, an `OffscreenCanvas` in the
 * data worker, or the recording context of `recording.ts` in tests).
 */
import type { LineStyle, MarkerShape } from '../types';

/** A 2D context the renderer can draw on. */
export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** A canvas made for scratch drawing (the eye's persistence image). */
export type ScratchCanvas = HTMLCanvasElement | OffscreenCanvas;

export const crisp = (v: number) => Math.round(v) + 0.5;

/** Device pixels per CSS pixel of the context's current transform (1 when it has none). */
export function dprOf(ctx: Ctx2D): number {
  const t = typeof ctx.getTransform === 'function' ? ctx.getTransform() : null;
  const k = t ? Math.hypot(t.a, t.b) : 1;
  return k > 0 && Number.isFinite(k) ? k : 1;
}

/** A line width of `css` CSS px rounded to whole device pixels (at least one) at `dpr`. */
export function deviceWidth(css: number, dpr: number): number {
  return Math.max(1, Math.round(css * dpr)) / dpr;
}

/**
 * The CSS position nearest `v` at which a line `widthCss` wide (as `deviceWidth` gives it) covers whole device pixels
 * at `dpr` (U4a): an odd number of device pixels is centred on a pixel's middle, an even number on a pixel edge, so
 * 1 px grid and axis lines are sharp at DPR 1 and 2.
 */
export function snapLine(v: number, dpr: number, widthCss: number): number {
  const w = Math.max(1, Math.round(widthCss * dpr));
  const d = v * dpr;
  return (w % 2 ? Math.floor(d) + 0.5 : Math.round(d)) / dpr;
}
/** The site's self-hosted mono face first (F51; loaded before first use, see `fonts.ts`), then the name used before. */
export const MONO_FONT = '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

/**
 * A scratch canvas of the given size: an `OffscreenCanvas` where there is one (workers, modern pages), otherwise
 * made by the document that owns `ctx`'s canvas (older pages), so the renderer never names a global `document`.
 */
export function makeScratchCanvas(ctx: Ctx2D, width: number, height: number): ScratchCanvas | null {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(width, height);
  const doc = (ctx.canvas as { ownerDocument?: { createElement(tag: 'canvas'): HTMLCanvasElement } }).ownerDocument;
  if (!doc) return null;
  const c = doc.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

export function setDash(ctx: Ctx2D, style: LineStyle): void {
  if (style === 'dashed') ctx.setLineDash([7, 4]);
  else if (style === 'dotted') ctx.setLineDash([2, 3]);
  else if (style === 'dashdot') ctx.setLineDash([7, 3, 2, 3]);
  else ctx.setLineDash([]);
}

export function drawMarker(
  ctx: Ctx2D,
  shape: MarkerShape,
  cx: number,
  cy: number,
  size: number,
  color: string
): void {
  if (shape === 'none') return;
  const r = Math.max(2, size);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  if (shape === 'circle') {
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  } else if (shape === 'square') {
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  } else if (shape === 'triangle') {
    ctx.moveTo(cx, cy - r * 1.15);
    ctx.lineTo(cx + r, cy + r * 0.9);
    ctx.lineTo(cx - r, cy + r * 0.9);
    ctx.closePath();
    ctx.fill();
  } else if (shape === 'diamond') {
    ctx.moveTo(cx, cy - r * 1.15);
    ctx.lineTo(cx + r * 1.15, cy);
    ctx.lineTo(cx, cy + r * 1.15);
    ctx.lineTo(cx - r * 1.15, cy);
    ctx.closePath();
    ctx.fill();
  } else if (shape === 'cross') {
    ctx.moveTo(cx - r, cy - r);
    ctx.lineTo(cx + r, cy + r);
    ctx.moveTo(cx + r, cy - r);
    ctx.lineTo(cx - r, cy + r);
    ctx.stroke();
  }
}

/** A rounded rectangle path (shared with the overlay). */
export function roundedRectPath(
  ctx: Ctx2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}
