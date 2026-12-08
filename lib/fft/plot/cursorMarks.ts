// U3b (ux.md §5): where cursors A and B are drawn on a shown scene, part of the scene chunk. Each placed cursor is a
// line at its bin's frequency (k·df of the analysed spectrum, also over a zoom FFT's own grid) with the point where it
// meets the trace read, the band between A and B is shaded, and the badges are the plotter's look (render/badges.ts):
// "A 12.300 kHz" on the X axis and "−3.10 dBFS" on the trace's Y axis, in the plot theme's cursor colours. Also the
// hit test of a line (a drag starts there), the bin under a pixel (the drag) and the bins in view (P's search range).
// Framework-free; the page writes the result into the DOM (components/Fft/usePlotCursors.ts).
import { mapPxToValue, mapValueToPx } from '../../plotter/layoutMap';
import { resolvePlotTheme, type SiteShade } from '../../plotter/types';
import { traceLength, traceNearestIndex, traceValueAt } from '../../plotter/traceData';
import { BADGE_H, inkOn, spreadAlong, type Badge } from '../../plotter/render/badges';
import { formatSi } from '../metrics/report';
import type { AnalysisResult } from '../types';
import type { FftView, FigureWords } from './figureParts';
import { firstTrace } from './hover';
import { spectrumYMeta } from './spectrumY';
import type { FftScene } from './scene';

export type CursorKey = 'a' | 'b';

/** The cursors as bins of the shown result's spectrum (the document's, re-binned by `marksOn`). */
export interface CursorPlace {
  a?: number;
  b?: number;
  active: CursorKey;
}

export interface CursorLine {
  which: CursorKey;
  bin: number;
  f: number;
  /** The line's X in CSS px (may lie outside the plot area: then `inView` is false and nothing is drawn). */
  px: number;
  inView: boolean;
  /** Where it meets the trace read (null when the trace has no finite value there or it lies outside the area). */
  py: number | null;
  y: number;
  colour: string;
  active: boolean;
}

export interface CursorMarks {
  area: { x: number; y: number; width: number; height: number };
  lines: CursorLine[];
  /** The shaded band between A and B, clipped to the plot area (null without both or when it is out of view). */
  band: { x0: number; x1: number } | null;
  /** X badges first (in the order of `lines` in view), then the Y badges of those with a point. */
  badges: Badge[];
}

/** How near a line (CSS px) a press grabs it, and the pointer shows the resize cursor. */
export const CURSOR_GRIP_PX = 5;

const NAME: Record<CursorKey, string> = { a: 'A', b: 'B' };
const bracket = (label: string) => /\[([^\]]+)\]\s*$/.exec(label)?.[1] ?? '';

/** The level as a badge shows it: dB with two decimals, other units with SI prefixes. */
export function levelText(y: number, unit: string): string {
  if (!Number.isFinite(y)) return '—';
  if (/^dB/.test(unit)) return `${y.toFixed(2)} ${unit}`;
  return unit ? formatSi(y, unit, 4) : y.toPrecision(4);
}

/** The Y unit of the trace read (as the hover names it). */
function yUnitOf(scene: FftScene, result: AnalysisResult, view: FftView, words: FigureWords, right: boolean, unit: string): string {
  let u = unit || bracket((right ? scene.figure.yRightLabel : scene.figure.yLeftLabel) ?? '');
  if (!u && (view.tab === 'spectrum' || view.tab === 'intnoise')) u = spectrumYMeta(result, view.yUnit, view.scale, words).unit;
  return u;
}

/**
 * The cursors drawn on `scene`: lines, points, band and badges. `df` is the analysed spectrum's bin width (the bins'
 * grid), `measure` a text's width in the badge font (CSS px).
 */
export function cursorMarks(
  scene: FftScene,
  result: AnalysisResult,
  view: FftView,
  words: FigureWords,
  shade: SiteShade,
  cur: CursorPlace,
  df: number,
  measure: (text: string) => number,
): CursorMarks {
  const { layout, sub } = scene;
  const xd = layout.xDomain;
  const area = { x: sub.x, y: sub.y, width: sub.width, height: sub.height };
  const theme = resolvePlotTheme(scene.figure.theme, shade);
  const tr = firstTrace(scene);
  const n = tr ? traceLength(tr) : 0;
  const right = !!tr && tr.config.yAxis === 'right' && !!sub.yRight;
  const yd = right ? sub.yRight! : sub.yLeft;
  const lines: CursorLine[] = [];
  for (const w of ['a', 'b'] as const) {
    const k = cur[w];
    if (k === undefined) continue;
    const f = k * df;
    const px = mapValueToPx(f, xd, sub.x, sub.width);
    const inView = Number.isFinite(px) && px >= sub.x - 0.5 && px <= sub.x + sub.width + 0.5;
    let y = NaN;
    let py: number | null = null;
    if (inView && tr && n > 0) {
      y = traceValueAt(tr, traceNearestIndex(tr, f));
      if (Number.isFinite(y)) {
        const v = mapValueToPx(y, yd, sub.y, sub.height, true);
        if (v >= sub.y - 0.5 && v <= sub.y + sub.height + 0.5) py = v;
      }
    }
    lines.push({ which: w, bin: k, f, px, inView, py, y, colour: w === 'a' ? theme.cursorA : theme.cursorB, active: cur.active === w });
  }

  let band: CursorMarks['band'] = null;
  if (lines.length === 2) {
    const clamp = (v: number) => Math.max(sub.x, Math.min(sub.x + sub.width, Number.isNaN(v) ? sub.x : v));
    const x0 = clamp(Math.min(lines[0].px, lines[1].px));
    const x1 = clamp(Math.max(lines[0].px, lines[1].px));
    if (x1 > x0) band = { x0, x1 };
  }

  const shown = lines.filter((l) => l.inView);
  const pad = 4;
  const xt = shown.map((l) => `${NAME[l.which]} ${formatSi(l.f, 'Hz', 5)}`);
  const xw = xt.map((t) => Math.ceil(measure(t)) + 2 * pad);
  const xc = spreadAlong(shown.map((l) => l.px), xw, sub.x - 24, sub.x + sub.width + 24, 2);
  const badges: Badge[] = shown.map((l, i) => ({
    axis: 'x', sub: -1, of: l.which, text: xt[i], bg: l.colour, fg: inkOn(l.colour), x: xc[i] - xw[i] / 2, y: sub.y + sub.height + 2, w: xw[i], h: BADGE_H,
  }));
  const pointed = shown.filter((l) => l.py !== null);
  if (pointed.length) {
    const unit = yUnitOf(scene, result, view, words, right, tr?.config.unit ?? '');
    // The level alone (as the hover's): the colour says which cursor, and the badge fits left of the axis.
    const yt = pointed.map((l) => levelText(l.y, unit));
    const yw = yt.map((t) => Math.ceil(measure(t)) + 2 * pad);
    const yc = spreadAlong(pointed.map((l) => l.py as number), pointed.map(() => BADGE_H), sub.y - BADGE_H / 2, sub.y + sub.height + BADGE_H / 2, 2);
    pointed.forEach((l, i) => {
      badges.push({
        axis: right ? 'yr' : 'yl', sub: 0, of: l.which, text: yt[i], bg: l.colour, fg: inkOn(l.colour),
        x: right ? sub.x + sub.width + 2 : sub.x - 2 - yw[i], y: yc[i] - BADGE_H / 2, w: yw[i], h: BADGE_H,
      });
    });
  }
  return { area, lines, band, badges };
}

/** The cursor whose line is within CURSOR_GRIP_PX of (`x`, `y`) inside the plot area (the nearest; the active one on a tie). */
export function cursorAt(m: CursorMarks | null, x: number, y: number): CursorKey | null {
  if (!m) return null;
  const a = m.area;
  if (y < a.y || y > a.y + a.height || x < a.x - CURSOR_GRIP_PX || x > a.x + a.width + CURSOR_GRIP_PX) return null;
  let best: CursorLine | null = null;
  let d = Infinity;
  for (const l of m.lines) {
    if (!l.inView) continue;
    const e = Math.abs(l.px - x);
    if (e <= CURSOR_GRIP_PX && (e < d || (e === d && l.active))) {
      best = l;
      d = e;
    }
  }
  return best?.which ?? null;
}

/** The bin of a `bins`-bin grid of width `df` under pixel `px` (clamped to the plot area and the grid). */
export function binAtPx(scene: FftScene, px: number, df: number, bins: number): number {
  const { layout, sub } = scene;
  const x = Math.max(sub.x, Math.min(sub.x + sub.width, px));
  const f = mapPxToValue(x, layout.xDomain, sub.x, sub.width);
  const k = Math.round(f / df);
  return Math.max(0, Math.min(bins - 1, Number.isFinite(k) ? k : 0));
}

/** The first and last bin in view (P searches there), or null when no bin is. */
export function binsInView(scene: FftScene, df: number, bins: number): [number, number] | null {
  const d = scene.layout.xDomain;
  const first = Math.max(0, Math.ceil(d.min / df - 1e-9));
  const last = Math.min(bins - 1, Math.floor(d.max / df + 1e-9));
  return first <= last ? [first, last] : null;
}
