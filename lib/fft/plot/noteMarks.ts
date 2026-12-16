// U8d-1 (D43): where the notes sit on a shown scene, part of the scene chunk (re-exported by ./scene, so the first load
// does not carry it). The figure maps the shown notes to the plotter's annotations (./figureNotes); the page (U8d-2)
// needs their boxes, tips and tails to find the one under the pointer and to move it. The geometry is the plotter's
// overlay's own (lib/plotter/scene/displayOverlay.ts `annotationItems`): a textbox in the theme's font at 11.5 px,
// weight 600, padding 8, lines `round(1.35 · size)` apart, at least 36 px of text wide, its left middle at the anchor;
// an arrow from its tail to its tip with its label (11 px, lines `round(1.32 · size)`, 12 px wider and 8 px taller than
// its text, at least 24 px of text) centred 4 px above the tail. The plotter's `hitTestAnnotation` only estimates text
// widths; this measures them as the drawing does. U8d-3: a styled note's size, weight and padding (the box `2 · pad`
// wider and `1.5 · pad` taller than its text) as the drawing takes them. Framework-free.
import { figureXToPx, mapPxToValue, mapValueToPx, pxToFigureX } from '../../plotter/layoutMap';
import { resolvePlotTheme, type PlotAnnotation, type SiteShade } from '../../plotter/types';
import type { FftNote } from '../state/doc';
import type { NoteHandle } from '../state/notes';
import type { FftScene } from './scene';
import { isShortLabel } from './figureLabels';

/** How near a tip or tail (CSS px) a press takes that end; how near an arrow's shaft or a box its body. */
export const NOTE_END_PX = 12;
export const NOTE_SHAFT_PX = 8;
export const NOTE_BOX_PX = 4;

export interface NoteBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A shown note on the scene (CSS px of the canvas). */
export interface NotePlace {
  id: string;
  kind: 'textbox' | 'arrow';
  /** A textbox's box, or an arrow's label box (none for an arrow without text). */
  box?: NoteBox;
  /** The anchor: a textbox's left middle, an arrow's tip. */
  tip: { x: number; y: number };
  /** An arrow's tail. */
  tail?: { x: number; y: number };
}

let measureCtx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null | undefined;
const widths = new Map<string, number>();

/** The width of `text` in the CSS font `font`, measured on a canvas (an estimate where there is none). */
export function noteMeasure(text: string, font: string): number {
  const key = `${font}\u0000${text}`;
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
  let w = text.length * (Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1]) || 11) * 0.55;
  if (measureCtx) {
    measureCtx.font = font;
    w = measureCtx.measureText(text).width;
  }
  if (widths.size > 4000) widths.clear();
  widths.set(key, w);
  return w;
}

const yDomOf = (scene: FftScene, a: PlotAnnotation) => (a.yAxis === 'right' && scene.sub.yRight ? scene.sub.yRight : scene.sub.yLeft);

/** The text box of `lines` as the overlay sizes it (`label`: an arrow's). */
function boxSize(lines: string[], size: number, family: string, weight: string, measure: (t: string, f: string) => number, label: boolean, pad = 8) {
  const font = `${weight} ${size}px ${family}`;
  let maxW = label ? 24 : 36;
  for (const l of lines) maxW = Math.max(maxW, measure(l, font));
  const lineH = Math.round(size * (label ? 1.32 : 1.35));
  return label ? { w: maxW + 12, h: lines.length * lineH + 8 } : { w: maxW + pad * 2, h: lines.length * lineH + pad * 1.5 };
}

/**
 * The notes the scene draws, in drawing order (the last on top). `shade` is the site's (the theme's font); `measure`
 * is a CSS-font text measure (the page's canvas by default; tests pass the recording figure's).
 */
export function notePlaces(scene: FftScene, shade: SiteShade = false, measure: (text: string, font: string) => number = noteMeasure): NotePlace[] {
  const { layout, sub, figure } = scene;
  const family = resolvePlotTheme(figure.theme, shade).fontFamily;
  const out: NotePlace[] = [];
  for (const a of figure.annotations ?? []) {
    // F4: the callouts' short labels (./figureLabels) are text boxes of the figure, not notes the visitor moves.
    if (isShortLabel(a.id)) continue;
    const yd = yDomOf(scene, a);
    const tip = { x: figureXToPx(a.x, layout.xDomain, sub), y: mapValueToPx(a.y, yd, sub.y, sub.height, true) };
    const weight = a.fontWeight === 'normal' ? '400' : '600';
    if (a.kind === 'textbox') {
      const { w, h } = boxSize((a.text || 'Note').split('\n'), a.fontSize ?? 11.5, family, weight, measure, false, a.padding ?? 8);
      out.push({ id: a.id, kind: 'textbox', box: { x: tip.x, y: tip.y - h / 2, w, h }, tip });
      continue;
    }
    const tail = { x: figureXToPx(a.x2 ?? a.x, layout.xDomain, sub), y: mapValueToPx(a.y2 ?? a.y, yd, sub.y, sub.height, true) };
    const place: NotePlace = { id: a.id, kind: 'arrow', tip, tail };
    if (a.text) {
      const { w, h } = boxSize(a.text.split('\n'), a.fontSize ?? 11, family, weight, measure, true);
      place.box = { x: tail.x - w / 2, y: tail.y - h - 4, w, h };
    }
    out.push(place);
  }
  return out;
}

const near = (p: { x: number; y: number }, x: number, y: number, r: number) => Math.hypot(p.x - x, p.y - y) <= r;
const onBox = (b: NoteBox | undefined, x: number, y: number) =>
  !!b && x >= b.x - NOTE_BOX_PX && x <= b.x + b.w + NOTE_BOX_PX && y >= b.y - NOTE_BOX_PX && y <= b.y + b.h + NOTE_BOX_PX;

/** The distance from (`x`, `y`) to the segment a–b. */
function toSegment(a: { x: number; y: number }, b: { x: number; y: number }, x: number, y: number): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len)) : 0;
  return Math.hypot(a.x + t * dx - x, a.y + t * dy - y);
}

/**
 * The note under (`x`, `y`) and the handle a press there takes (the topmost note: the last drawn): an arrow's tip or
 * tail within NOTE_END_PX, its label box or shaft (within NOTE_SHAFT_PX) its body; a textbox's box its body.
 */
export function noteAt(places: readonly NotePlace[], x: number, y: number): { place: NotePlace; handle: NoteHandle } | null {
  for (let i = places.length - 1; i >= 0; i--) {
    const p = places[i];
    if (p.kind === 'arrow' && p.tail) {
      const dTip = Math.hypot(p.tip.x - x, p.tip.y - y);
      const dTail = Math.hypot(p.tail.x - x, p.tail.y - y);
      if (near(p.tip, x, y, NOTE_END_PX) || near(p.tail, x, y, NOTE_END_PX)) return { place: p, handle: dTip <= dTail ? 'tip' : 'tail' };
      if (onBox(p.box, x, y) || toSegment(p.tail, p.tip, x, y) <= NOTE_SHAFT_PX) return { place: p, handle: 'body' };
    } else if (onBox(p.box, x, y)) return { place: p, handle: 'body' };
  }
  return null;
}

/**
 * The data coordinates of `note` with `handle` of its place dragged from `p0` to `p` (CSS px): the points the drag
 * moves follow the pointer and are read back on the note's axes; the others keep theirs (lib/fft/state/notes.ts `noteMove` with `at`).
 */
export function dragNote(scene: FftScene, note: FftNote, place: NotePlace, handle: NoteHandle, p0: { x: number; y: number }, p: { x: number; y: number }): Pick<FftNote, 'x' | 'y' | 'x2' | 'y2'> {
  const { layout, sub } = scene;
  const yd = note.tab === 'intnoise' && sub.yRight ? sub.yRight : sub.yLeft;
  const dx = p.x - p0.x;
  const dy = p.y - p0.y;
  const back = (q: { x: number; y: number }) => ({ x: pxToFigureX(q.x, layout.xDomain, sub), y: mapPxToValue(q.y, yd, sub.y, sub.height, true) });
  const moveTip = handle !== 'tail' || note.kind === 'textbox';
  const moveTail = note.kind === 'arrow' && handle !== 'tip';
  // A point the drag leaves keeps its stored coordinates exactly.
  const tip = moveTip ? back({ x: place.tip.x + dx, y: place.tip.y + dy }) : { x: note.x, y: note.y };
  if (note.kind === 'textbox' || !place.tail) return tip;
  const tail = moveTail ? back({ x: place.tail.x + dx, y: place.tail.y + dy }) : { x: note.x2 ?? note.x, y: note.y2 ?? note.y };
  return { x: tip.x, y: tip.y, x2: tail.x, y2: tail.y };
}
