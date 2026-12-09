// U8c (D42): where the callouts sit on a shown scene, part of the scene chunk (re-exported by ./scene, so the first load
// does not carry it). The figure places them (./figureLabels: the moved ones first, at their offset clamped inside the
// plot); the page needs their boxes to find the one under the pointer and to move it (U8c-2). The boxes are the ones
// the plotter's overlay draws (lib/plotter/scene/displayOverlay.ts `markerItems`: the caption "<label> (<x>, <y>)" in
// the 10.5 px mono caption font + 12 px, 20 px tall, at the pin plus `labelDx`, `labelDy`). It also owns the caption
// font's measure on a canvas, which ./scene passes to the figure. Framework-free.
import { figureXToPx, mapValueToPx } from '../../plotter/layoutMap';
import { MONO_FONT } from '../../plotter/render/ctx';
import { formatEng } from '../../plotter/types';
import type { FftScene } from './scene';

/** The caption's size (px), the box's height and how far inside the plot a callout stays (px), as ./figureLabels. */
const CAPTION_PX = 10.5;
const BOX_H = 20;
const EDGE = 4;
/** How near a callout's box (CSS px) a press takes it, as the plotter's `hitTestMarker`. */
export const LABEL_HIT_PX = 3;

let measureCtx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null | undefined;
const widths = new Map<string, number>();

/** The width of `text` in the plotter's marker caption font (monospace, weight 600) at `px`, measured on a canvas. */
export function captionMeasure(text: string, px: number): number {
  const key = `${px}\u0000${text}`;
  const hit = widths.get(key);
  if (hit !== undefined) return hit;
  if (measureCtx === undefined) {
    measureCtx =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(1, 1).getContext('2d')
        : typeof document !== 'undefined'
          ? document.createElement('canvas').getContext('2d')
          : null;
  }
  let w = text.length * px * 0.6;
  if (measureCtx) {
    measureCtx.font = `600 ${px}px ${MONO_FONT}`;
    w = measureCtx.measureText(text).width;
  }
  if (widths.size > 4000) widths.clear();
  widths.set(key, w);
  return w;
}

/** A shown callout on the scene (CSS px of the canvas). */
export interface LabelPlace {
  /** The figure's marker id (`f0`, `H3`, `IM2`, `spur`, `pin-m1`): the document's key (FftLabels). */
  id: string;
  /** The marker's own label ("f0", "H3", "2f1−f2", a pin's name): the undo entry's {name}. */
  label: string;
  /** The box. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** The pin. */
  px: number;
  py: number;
  /** The visitor put it there (its leader solid). */
  moved: boolean;
}

/** The callouts the scene draws, in drawing order (the last on top). `measure` is the caption font's (the page's canvas). */
export function labelPlaces(scene: FftScene, measure: (text: string, px: number) => number = captionMeasure): LabelPlace[] {
  const { layout, sub, figure } = scene;
  const xUnit = /\[([^\]]+)\]/.exec(figure.xLabel)?.[1] ?? '';
  const out: LabelPlace[] = [];
  for (const m of figure.markers ?? []) {
    if (m.showLabel === false || !Number.isFinite(m.labelDx) || !Number.isFinite(m.labelDy)) continue;
    const yd = m.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const px = figureXToPx(m.x, layout.xDomain, sub);
    const py = mapValueToPx(m.y, yd, sub.y, sub.height, true);
    if (!(px >= sub.x - 4 && px <= sub.x + sub.width + 4 && py >= sub.y - 4 && py <= sub.y + sub.height + 4)) continue;
    const unit = (m.traceId ? scene.traces.find((t) => t.config.id === m.traceId)?.config.unit : undefined) ?? '';
    const caption = `${m.label ? `${m.label} ` : ''}(${formatEng(m.x, xUnit)}, ${formatEng(m.y, unit)})`;
    const w = measure(caption, CAPTION_PX) + 12;
    out.push({ id: m.id, label: m.label, x: px + m.labelDx!, y: py + m.labelDy!, w, h: BOX_H, px, py, moved: m.leaderDash === false });
  }
  return out;
}

/** The callout under (`x`, `y`) within LABEL_HIT_PX (the topmost: the last drawn), or null. */
export function labelAt(places: readonly LabelPlace[], x: number, y: number): LabelPlace | null {
  for (let i = places.length - 1; i >= 0; i--) {
    const p = places[i];
    if (x >= p.x - LABEL_HIT_PX && x <= p.x + p.w + LABEL_HIT_PX && y >= p.y - LABEL_HIT_PX && y <= p.y + p.h + LABEL_HIT_PX) return p;
  }
  return null;
}

/**
 * The offset (box's top-left minus pin, CSS px) of `place` dragged from `p0` to `p`: the box follows the pointer and
 * stays inside the plot area by EDGE, as the figure clamps it (./figureLabels `clampBox`).
 */
export function dragLabel(scene: FftScene, place: LabelPlace, p0: { x: number; y: number }, p: { x: number; y: number }): [number, number] {
  const { sub } = scene;
  const bx = Math.max(sub.x + EDGE, Math.min(place.x + (p.x - p0.x), sub.x + sub.width - EDGE - place.w));
  const by = Math.max(sub.y + EDGE, Math.min(place.y + (p.y - p0.y), sub.y + sub.height - EDGE - place.h));
  return [bx - place.px, by - place.py];
}
