// U2b-2: the FFT plot's hover on the scene's layout (P14, E28, ux.md §4), part of the scene chunk. On the spectrum the
// pointer snaps to the highest bin (in the shown unit) among the pixel columns within SNAP_PX of it, so a pointer near a
// tone reads the tone's peak bin however many bins share a pixel; `exact` (Alt held) reads the bin nearest the pointer.
// Each pixel column's highest bin is found once per scene and kept (`columns`), so a move costs at most 2·SNAP_PX + 1
// columns' first scans and then O(columns in reach). Elsewhere the hover reads the sample nearest in X on the first
// visible trace. `hoverBadges` lays out the axis badges (the plotter's badge look: render/badges.ts).
import { mapPxToValue, mapValueToPx } from '../../plotter/layoutMap';
import { type ResolvedTrace, type SiteShade, resolvePlotTheme } from '../../plotter/types';
import { traceLength, traceNearestIndex, traceTimeAt, traceValueAt } from '../../plotter/traceData';
import { shownColor } from '../../plotter/traceStyle';
import { BADGE_FONT, BADGE_H, inkOn, spreadAlong, type Badge } from '../../plotter/render/badges';

export { BADGE_FONT, BADGE_H } from '../../plotter/render/badges';
import { formatSi } from '../metrics/report';
import type { AnalysisResult } from '../types';
import type { FftView, FigureWords } from './figureParts';
import { spectrumYMeta } from './spectrumY';
import type { FftScene } from './scene';

/** The peak snap's reach either side of the pointer, in CSS px. */
export const SNAP_PX = 3;

/** The trace the pointer reads and the view's data step come from: the first visible one on the left axis. */
export const firstTrace = (scene: { traces: ResolvedTrace[] }): ResolvedTrace | undefined =>
  scene.traces.find((t) => t.config.visible && t.config.yAxis !== 'right') ?? scene.traces.find((t) => t.config.visible);

export type HoverSnap = 'peak' | 'bin';

export interface SceneHover {
  /** The point read, in CSS px on the canvas. */
  px: number;
  py: number;
  /** Its X and Y and the sample's index on the trace read. */
  x: number;
  y: number;
  index: number;
  traceId: string;
  xUnit: string;
  yUnit: string;
  /** On the spectrum: the highest bin near the pointer ('peak') or the bin under it ('bin', Alt); null elsewhere. */
  snap: HoverSnap | null;
  /** The trace is on the right Y axis. */
  right: boolean;
  /** The plot area (for the crosshair) and the colours in the drawn theme: crosshair, the trace's, the X badge's. */
  area: { x: number; y: number; width: number; height: number };
  ink: string;
  dot: string;
  fg: string;
}

/** Each pixel column's highest bin (-2 not yet scanned, -1 no bin in it), per scene and trace. */
interface Columns {
  tr: ResolvedTrace;
  arg: Int32Array;
}
const COLUMNS = new WeakMap<FftScene, Columns>();

function columns(scene: FftScene, tr: ResolvedTrace): Columns {
  let c = COLUMNS.get(scene);
  if (!c || c.tr !== tr) {
    c = { tr, arg: new Int32Array(Math.max(1, Math.ceil(scene.sub.width))).fill(-2) };
    COLUMNS.set(scene, c);
  }
  return c;
}

/** The bins whose X is in [xa, xb): first and last index (b < a when none). */
function binsIn(tr: ResolvedTrace, n: number, xa: number, xb: number): [number, number] {
  let a = traceNearestIndex(tr, xa);
  if (a >= 0 && traceTimeAt(tr, a) < xa) a++;
  let b = traceNearestIndex(tr, xb);
  if (b >= 0 && traceTimeAt(tr, b) >= xb) b--;
  return [Math.max(0, a), Math.min(n - 1, b)];
}

/** The highest bin in pixel column `k` of the plot area (scanned once, then kept). */
function columnArg(scene: FftScene, c: Columns, n: number, k: number): number {
  const got = c.arg[k];
  if (got !== -2) return got;
  const { sub, layout } = scene;
  const [a, b] = binsIn(c.tr, n, mapPxToValue(sub.x + k, layout.xDomain, sub.x, sub.width), mapPxToValue(sub.x + k + 1, layout.xDomain, sub.x, sub.width));
  let best = -Infinity;
  let i = -1;
  for (let j = a; j <= b; j++) {
    const v = traceValueAt(c.tr, j);
    if (v > best) {
      best = v;
      i = j;
    }
  }
  c.arg[k] = i;
  return i;
}

/** The peak snap: the highest bin within SNAP_PX of `px` (whole columns), else -1. */
export function peakBinNear(scene: FftScene, tr: ResolvedTrace, px: number): number {
  const n = traceLength(tr);
  const c = columns(scene, tr);
  const { sub } = scene;
  const last = c.arg.length - 1;
  const k0 = Math.max(0, Math.floor(px - SNAP_PX - 0.5 - sub.x));
  const k1 = Math.min(last, Math.floor(px + SNAP_PX + 0.5 - sub.x));
  let best = -Infinity;
  let i = -1;
  for (let k = k0; k <= k1; k++) {
    const j = columnArg(scene, c, n, k);
    if (j < 0) continue;
    const v = traceValueAt(tr, j);
    if (v > best) {
      best = v;
      i = j;
    }
  }
  return i;
}

const bracket = (label: string) => /\[([^\]]+)\]\s*$/.exec(label)?.[1] ?? '';

/**
 * The point the pointer at (`px`, `py`) reads, or null outside the plot area or with no visible trace. On the spectrum
 * the peak snap (`exact` false) or the bin under the pointer (`exact` true); elsewhere the sample nearest in X.
 */
export function sceneHover(scene: FftScene, result: AnalysisResult, view: FftView, words: FigureWords, shade: SiteShade, px: number, py: number, exact = false): SceneHover | null {
  const { layout, sub } = scene;
  if (!sub || px < sub.x || px > sub.x + sub.width || py < sub.y || py > sub.y + sub.height) return null;
  const xd = layout.xDomain;
  const tr = firstTrace(scene);
  if (!tr || traceLength(tr) === 0) return null;
  const spectrum = view.tab === 'spectrum';
  let i = spectrum && !exact ? peakBinNear(scene, tr, px) : -1;
  if (i < 0) i = traceNearestIndex(tr, mapPxToValue(px, xd, sub.x, sub.width));
  const x = traceTimeAt(tr, i);
  const y = traceValueAt(tr, i);
  const right = tr.config.yAxis === 'right' && !!sub.yRight;
  const yd = right ? sub.yRight! : sub.yLeft;
  const label = right ? scene.figure.yRightLabel : scene.figure.yLeftLabel;
  let yUnit = tr.config.unit || bracket(label ?? '');
  if (!yUnit && (spectrum || view.tab === 'intnoise')) yUnit = spectrumYMeta(result, view.yUnit, view.scale, words).unit;
  const theme = resolvePlotTheme(scene.figure.theme, shade);
  return {
    px: mapValueToPx(x, xd, sub.x, sub.width),
    py: Number.isFinite(y) ? mapValueToPx(y, yd, sub.y, sub.height, true) : py,
    x,
    y,
    index: i,
    traceId: tr.config.id,
    xUnit: bracket(scene.figure.xLabel ?? ''),
    yUnit,
    snap: spectrum ? (exact ? 'bin' : 'peak') : null,
    right,
    area: { x: sub.x, y: sub.y, width: sub.width, height: sub.height },
    ink: theme.spine,
    dot: shownColor(theme, tr.config.color),
    fg: theme.fg,
  };
}

/** The X as the readout and the badge show it: Hz and s with SI prefixes, else five significant figures. */
export const hoverXText = (h: SceneHover): string => (h.xUnit === 'Hz' || h.xUnit === 's' ? formatSi(h.x, h.xUnit, 5) : h.x.toPrecision(5));

/** The Y as the badge shows it: levels in dB with two decimals, other units with SI prefixes. */
export function hoverYText(h: SceneHover): string {
  if (!Number.isFinite(h.y)) return '—';
  if (/^dB/.test(h.yUnit)) return `${h.y.toFixed(2)} ${h.yUnit}`;
  return h.yUnit ? formatSi(h.y, h.yUnit, 4) : h.y.toPrecision(4);
}

/**
 * The hover's badges (the plotter's look, render/badges.ts): the X on the X axis under the plot, centred on the point
 * read, and the Y on the trace's own Y axis in its colour, each kept beside the plot area; `measure` gives a text's
 * width in the badge font (CSS px).
 */
export function hoverBadges(h: SceneHover, measure: (text: string) => number): Badge[] {
  const pad = 4;
  const a = h.area;
  const xt = hoverXText(h);
  const yt = hoverYText(h);
  const xw = Math.ceil(measure(xt)) + 2 * pad;
  const yw = Math.ceil(measure(yt)) + 2 * pad;
  const [xc] = spreadAlong([h.px], [xw], a.x - 24, a.x + a.width + 24, 2);
  const [yc] = spreadAlong([h.py], [BADGE_H], a.y - BADGE_H / 2, a.y + a.height + BADGE_H / 2, 2);
  return [
    { axis: 'x', sub: -1, of: h.snap ?? 'hover', text: xt, bg: h.fg, fg: inkOn(h.fg), x: xc - xw / 2, y: a.y + a.height + 2, w: xw, h: BADGE_H },
    { axis: h.right ? 'yr' : 'yl', sub: 0, of: h.traceId, text: yt, bg: h.dot, fg: inkOn(h.dot), x: h.right ? a.x + a.width + 2 : a.x - 2 - yw, y: yc - BADGE_H / 2, w: yw, h: BADGE_H },
  ];
}

let measureCtx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null | undefined;
/** A text's width in the badge font (CSS px), measured on a canvas; 6.3 px a character without one. */
export function badgeMeasure(text: string): number {
  if (measureCtx === undefined) {
    measureCtx =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(1, 1).getContext('2d')
        : typeof document !== 'undefined'
          ? document.createElement('canvas').getContext('2d')
          : null;
    if (measureCtx) measureCtx.font = BADGE_FONT;
  }
  return measureCtx ? measureCtx.measureText(text).width : text.length * 6.3;
}
