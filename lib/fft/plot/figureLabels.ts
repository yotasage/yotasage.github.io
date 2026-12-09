// Marker label places for the FFT figure (U2a-2, P12): each labelled marker's callout (the plotter's caption box,
// lib/plotter/scene/displayOverlay.ts: "<label> (<x>, <y>)" in the 10.5 px mono caption font + 12 px, 20 px tall) gets
// `labelDx`/`labelDy` so that no two callouts overlap, none clips at the plot's edges, none covers a floor's label or
// the legend, and each keeps clear of the curve under it where it can (the spectrum's noise). Markers are placed in
// priority order; a callout with no free place is hidden (its pin stays; the tables and the hover still read it).
// Framework-free: the text measure comes from the caller.

import { formatEng, type PlotMarker, type RefLineItem, type ResolvedTrace } from '../../plotter/types';
import { traceWindowY } from '../../plotter/traceData';
import { stackLabel } from '../../plotter/scene/displayPlot';

const CAPTION_PX = 10.5;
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

  const order = [...priority, ...markers.map((_, i) => i).filter((i) => !priority.includes(i))];
  const placed: Box[] = [];
  for (const i of order) {
    const m = markers[i];
    const p = pins[i];
    if (!m || !p || m.showLabel === false) continue;
    const px = p.x + 7;
    const py = p.y + 7;
    const caption = `${m.label ? `${m.label} ` : ''}(${formatEng(m.x, frame.xUnit)}, ${formatEng(m.y, frame.unitOf(m.traceId))})`;
    const w = measure(caption, CAPTION_PX) + 12;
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
  }
}
