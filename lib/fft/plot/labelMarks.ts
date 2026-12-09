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

/** U8c-2: the scene's callouts as "id|x|y|w|h|m;…" (CSS px to 0.1, m 1 when moved): PlotStage's `data-labels`. */
export function labelsText(scene: FftScene): string {
  const r = (v: number) => Math.round(v * 10) / 10;
  return labelPlaces(scene)
    .map((l) => `${l.id}|${r(l.x)}|${r(l.y)}|${r(l.w)}|${r(l.h)}|${l.moved ? 1 : 0}`)
    .join(';');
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

/** U8c-2: what the page lends the callout grip (PlotStage, renewed every render). */
export interface LabelHost {
  /** Callouts can be pressed now: Spectrum or Integrated noise with the Pointer tool. */
  on: () => boolean;
  /** The scene shown (the stored view's). */
  scene: FftScene | null;
  tab: 'spectrum' | 'intnoise';
  /** The tab's moved callouts as stored (FftView.labels). */
  record: Readonly<Record<string, readonly [number, number]>> | undefined;
  /** Draws the stored view with these callouts now, outside React (undefined: as stored). */
  paint: (labels?: Readonly<Record<string, readonly [number, number]>>) => void;
  /** One undo entry: a `label` action (lib/fft/state/marks.ts). */
  dispatch: (a: { type: 'label'; tab: 'spectrum' | 'intnoise'; id: string; at: readonly [number, number] | null; label: { key: string; params: { name: string } } }) => void;
}

/** U8c-2: the callouts under the pointer (./usePlotPointer's press, the hover hand, the double click). */
export interface LabelGrip {
  hit: (x: number, y: number) => LabelPlace | null;
  start: (place: LabelPlace, p: { x: number; y: number }) => void;
  move: (x: number, y: number) => void;
  /** The release (one undo entry when it moved 1 px or more) or a cancel (the stored places drawn again). */
  end: (cancelled: boolean) => void;
  /** A double click or tap at (`x`, `y`): a moved callout there goes back (one entry); false when there is none. */
  reset: (x: number, y: number) => boolean;
  dispose: () => void;
}

/**
 * The callouts' grip on `canvas` (U8c-2, D42): a press with the Pointer tool takes the callout under it, each move draws
 * it at the dragged place (one frame per animation frame, outside React: no render per move), the release stores it as
 * one undo entry "Move label {name}" (none under 1 px), Escape or a cancel draws the stored places again with no
 * entry. `data-label` on the canvas: `1` over a callout (the hand), `drag` while one moves; `data-label-press` marks a
 * press that began on a callout, so ./usePlotMarkers' click after it neither pins nor selects.
 */
export function labelGrip(host: { current: LabelHost }, canvas: HTMLCanvasElement): LabelGrip {
  let cache: [FftScene, LabelPlace[]] | null = null;
  let drag: { place: LabelPlace; p0: { x: number; y: number }; at: [number, number] | null; h: LabelHost } | null = null;
  let raf = 0;
  const places = (s: FftScene) => {
    if (cache?.[0] !== s) cache = [s, labelPlaces(s)];
    return cache[1];
  };
  const hit = (x: number, y: number) => {
    const h = host.current;
    return h.on() && h.scene ? labelAt(places(h.scene), x, y) : null;
  };
  const mark = (v: string) => {
    if (v) canvas.dataset.label = v;
    else delete canvas.dataset.label;
  };
  const stop = () => {
    window.cancelAnimationFrame(raf);
    raf = 0;
    window.removeEventListener('keydown', onKey, true);
  };
  const cancel = () => {
    stop();
    if (drag?.at) drag.h.paint();
    drag = null;
    mark('1');
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !drag) return;
    e.preventDefault();
    e.stopPropagation();
    cancel();
  };
  const over = (e: MouseEvent) => {
    if (e.buttons || drag) return;
    const r = canvas.getBoundingClientRect();
    const on = hit(e.clientX - r.left, e.clientY - r.top) ? '1' : '';
    if ((canvas.dataset.label ?? '') !== on) mark(on);
  };
  canvas.addEventListener('mousemove', over);
  return {
    hit,
    start: (place, p) => {
      stop();
      drag = { place, p0: p, at: null, h: host.current };
      canvas.dataset.labelPress = '1';
      mark('drag');
      window.addEventListener('keydown', onKey, true);
    },
    move: (x, y) => {
      const d = drag;
      if (!d?.h.scene || (!d.at && Math.hypot(x - d.p0.x, y - d.p0.y) < 1)) return;
      d.at = dragLabel(d.h.scene, d.place, d.p0, { x, y });
      raf ||= window.requestAnimationFrame(() => {
        raf = 0;
        if (drag?.at) drag.h.paint({ ...drag.h.record, [drag.place.id]: drag.at });
      });
    },
    end: (cancelled) => {
      const d = drag;
      if (!d) return;
      if (cancelled || !d.at) return cancel();
      stop();
      drag = null;
      mark('1');
      // The frame of the last move may not be drawn yet: the stored place (one render) draws it.
      d.h.dispatch({ type: 'label', tab: d.h.tab, id: d.place.id, at: d.at, label: { key: 'fft.undo.labelMove', params: { name: d.place.label } } });
    },
    reset: (x, y) => {
      const pl = hit(x, y);
      if (!pl?.moved) return false;
      const h = host.current;
      h.dispatch({ type: 'label', tab: h.tab, id: pl.id, at: null, label: { key: 'fft.undo.labelReset', params: { name: pl.label } } });
      return true;
    },
    dispose: () => {
      stop();
      drag = null;
      canvas.removeEventListener('mousemove', over);
    },
  };
}
