// Marker label places for the FFT figure (U2a-2, P12): each labelled marker's callout (the plotter's caption box,
// lib/plotter/scene/displayOverlay.ts: "<label> (<x>, <y>)" in the 10.5 px mono caption font + 12 px, 20 px tall) gets
// `labelDx`/`labelDy` so that no two callouts overlap, none clips at the plot's edges, none covers a floor's label or
// the legend, and each keeps clear of the curve under it where it can (the spectrum's noise). Markers are placed in
// priority order; a callout with no free place is hidden (its pin stays; the tables and the hover still read it).
// U8c (D42): the callouts the visitor moved are placed first, at their offset from the pin clamped inside the plot and
// never hidden, with a solid leader (`leaderDash: false`); the automatic ones keep clear of them, their leaders dashed.
// E1a: at a publication preset the exporter raises every text below the preset's size to it (CP3), so the callouts
// are measured at `calloutPx(floor)` (`measureAtFloor`, given to the figure by ./scene): their boxes are the ones drawn.
// Framework-free: the text measure comes from the caller.

import { formatEng, type PlotMarker, type RefLineItem, type ResolvedTrace } from '../../plotter/types';
import { traceWindowY } from '../../plotter/traceData';
import { stackLabel } from '../../plotter/scene/displayPlot';

/** The callouts' caption size (px, figure units): the plotter's marker caption font. */
export const CAPTION_PX = 10.5;

/** E1a: the size a callout's caption is drawn at with a text floor (a preset's text size, CP3), else CAPTION_PX. */
export const calloutPx = (floor?: number): number => (floor !== undefined && floor > CAPTION_PX ? floor : CAPTION_PX);

/**
 * E1a: `measure` that measures every size below `floor` at `floor` (the plotter's `flooredMeasure` for the callouts,
 * the reference lines' labels and the legend this module keeps clear of), so places are chosen for the raised text.
 */
export function measureAtFloor(measure: (text: string, px: number) => number, floor: number | undefined): (text: string, px: number) => number {
  return floor === undefined ? measure : (text, px) => measure(text, px < floor ? floor : px);
}
const BOX_H = 20;
const EDGE = 4;
const GAP = 3;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const overlaps = (a: Box, b: Box, gap: number): boolean =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

export interface LabelFrame {
  xLim: [number, number];
  yLim: [number, number];
  xLog: boolean;
  width: number;
  height: number;
  /** The X axis's unit as the scene reads it from the label ("[Hz]"). */
  xUnit: string;
  measure: (text: string, px: number) => number;
  /** The unit of each trace's values (the caption's Y). */
  unitOf: (traceId: string | null) => string;
  /** The curves callouts keep clear of. */
  curves: ResolvedTrace[];
  refLines: RefLineItem[];
  /** The legend's entries when it is shown (upper right). */
  legend: string[];
  /** U8c: the moved callouts by marker id: the box's top-left minus the pin (px). */
  moved?: Readonly<Record<string, readonly [number, number]>>;
}

/** U8c: a box at `x`, `y` moved inside a `W` × `H` plot area by EDGE (the left and top win when it is wider). */
export function clampBox(x: number, y: number, w: number, h: number, W: number, H: number): { x: number; y: number } {
  return { x: Math.max(EDGE, Math.min(x, W - EDGE - w)), y: Math.max(EDGE, Math.min(y, H - EDGE - h)) };
}


/**
 * Sets `labelDx`/`labelDy` (or `showLabel: false`) on `markers` in place, in the order of `priority` (indices into
 * `markers`; markers not listed come after, in their order).
 */
export function placeMarkerLabels(markers: PlotMarker[], frame: LabelFrame, priority: number[] = []): void {
  const { width: W, height: H, xLim, yLim, xLog, measure } = frame;
  if (!(W > 20 && H > 20) || !(xLim[1] > xLim[0]) || !(yLim[1] > yLim[0])) return;
  const lx0 = xLog && xLim[0] > 0 ? Math.log10(xLim[0]) : 0;
  const lx1 = xLog && xLim[0] > 0 ? Math.log10(xLim[1]) : 1;
  const log = xLog && xLim[0] > 0;
  const toPx = (x: number): number => (log ? ((Math.log10(Math.max(x, 1e-300)) - lx0) / (lx1 - lx0)) * W : ((x - xLim[0]) / (xLim[1] - xLim[0])) * W);
  const toX = (px: number): number => (log ? 10 ** (lx0 + (px / W) * (lx1 - lx0)) : xLim[0] + (px / W) * (xLim[1] - xLim[0]));
  const toPy = (y: number): number => (1 - (y - yLim[0]) / (yLim[1] - yLim[0])) * H;

  // What callouts keep off: the floors' labels (right end of their line) and the legend (upper right).
  const blocked: Box[] = [];
  const stacked: number[] = [];
  for (const r of frame.refLines) {
    if (r.orientation !== 'h' || !r.label || r.yAxis !== 'left') continue;
    const tw = measure(r.label, CAPTION_PX);
    const py = toPy(r.value);
    if (py < 0 || py > H) continue;
    const y = Math.max(EDGE, py - 18);
    blocked.push({ x: W - tw - 12, y: y + stackLabel(stacked, 0, 1, y, 15, EDGE, H), w: tw + 8, h: 15 });
  }
  if (frame.legend.length > 0) {
    let lw = 0;
    for (const l of frame.legend) lw = Math.max(lw, measure(l, 11.5));
    const w = lw + 44;
    blocked.push({ x: W - w - 8, y: 8, w, h: frame.legend.length * 18 + 12 });
  }
  // Every shown pin, as a small box (a callout may cover one, at a cost).
  const pins: (Box | null)[] = markers.map((m) => {
    const px = toPx(m.x);
    const py = toPy(m.y);
    return px >= -4 && px <= W + 4 && py >= -4 && py <= H + 4 ? { x: px - 7, y: py - 7, w: 14, h: 14 } : null;
  });

  // The highest point of the curves over a pixel range, as a pixel row (Infinity: no curve there).
  const curveTop = (pxA: number, pxB: number): number => {
    let top = Infinity;
    const xa = toX(Math.max(0, pxA));
    const xb = toX(Math.min(W, pxB));
    for (const tr of frame.curves) {
      const mm = traceWindowY(tr, xa, xb, false);
      if (mm.max === mm.max) top = Math.min(top, toPy(mm.max));
    }
    return top;
  };

  const captionW = (m: PlotMarker): number =>
    measure(`${m.label ? `${m.label} ` : ''}(${formatEng(m.x, frame.xUnit)}, ${formatEng(m.y, frame.unitOf(m.traceId))})`, CAPTION_PX) + 12;
  const placed: Box[] = [];
  // U8c: the moved callouts first, where the visitor put them (clamped inside the plot), never hidden.
  const done = new Set<number>();
  const moved = frame.moved;
  if (moved) {
    for (let i = 0; i < markers.length; i++) {
      const m = markers[i];
      const p = pins[i];
      const at = Object.prototype.hasOwnProperty.call(moved, m.id) ? moved[m.id] : undefined;
      if (!at || !p || m.showLabel === false || !Number.isFinite(at[0]) || !Number.isFinite(at[1])) continue;
      const px = p.x + 7;
      const py = p.y + 7;
      const w = captionW(m);
      const b = clampBox(px + at[0], py + at[1], w, BOX_H, W, H);
      placed.push({ x: b.x, y: b.y, w, h: BOX_H });
      m.labelDx = b.x - px;
      m.labelDy = b.y - py;
      m.leaderDash = false;
      done.add(i);
    }
  }

  const order = [...priority, ...markers.map((_, i) => i).filter((i) => !priority.includes(i))];
  for (const i of order) {
    const m = markers[i];
    const p = pins[i];
    if (!m || !p || m.showLabel === false || done.has(i)) continue;
    const px = p.x + 7;
    const py = p.y + 7;
    const w = captionW(m);
    const h = BOX_H;
    const cands: [number, number, number][] = [
      [10, -h - 6, 0],
      [-w - 10, -h - 6, 1],
      [10, -h / 2, 3],
      [-w - 10, -h / 2, 4],
    ];
    for (let k = 1; k <= 6; k++) {
      const dy = -h - 6 - k * (h + 4);
      cands.push([10, dy, 4 + 3 * k], [-w - 10, dy, 5 + 3 * k], [-w / 2, dy - 8, 6 + 3 * k]);
    }
    cands.push([10, 8, 8], [-w - 10, 8, 9], [-w / 2, 12, 9]);
    let best: Box | null = null;
    let bestCost = Infinity;
    for (const [dx, dy, rank] of cands) {
      const b: Box = { x: px + dx, y: py + dy, w, h };
      if (b.x < EDGE || b.x + w > W - EDGE || b.y < EDGE || b.y + h > H - EDGE) continue;
      if (placed.some((q) => overlaps(b, q, GAP)) || blocked.some((q) => overlaps(b, q, GAP))) continue;
      let cost = rank;
      for (let j = 0; j < pins.length; j++) {
        const q = pins[j];
        if (j !== i && q && overlaps(b, q, 0)) cost += 200;
      }
      // Pixels of the box the curve reaches into (the noise under a harmonic, the tone's skirt).
      const top = curveTop(b.x, b.x + w);
      if (top < b.y + h) cost += 4 * Math.min(h, b.y + h - Math.max(top, b.y));
      if (cost < bestCost) {
        bestCost = cost;
        best = b;
      }
    }
    if (!best) {
      m.showLabel = false;
      continue;
    }
    placed.push(best);
    m.labelDx = best.x - px;
    m.labelDy = best.y - py;
    m.leaderDash = true;
  }
}
