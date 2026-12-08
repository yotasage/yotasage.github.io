// U2a-3a: the FFT page's plot through the plotter's scene. This module is the page's chunk for it, loaded with
// `await import` when the page is idle after its first paint (notes-U2a-1.md "Weight": a static import of the scene
// would not fit B-JS). It builds the figure for a canvas size (buildFftFigure, with the marker labels placed in the
// plot area the plotter's layout gives), draws it as renderPlotBaseCanvas does plus the overlay's markers, in the site's shade (P11, the plotter's
// ticks and SI prefixes: P12) and maps a pointer to the data on the same layout, with the spectrum's peak snap.
import type { AnalysisResult } from '../types';
import type { PlotLayout, SubplotRect } from '../../plotter/layout';
import { computePlotLayout } from '../../plotter/layout';
import { mapPxToValue, mapValueToPx } from '../../plotter/layoutMap';
import { type PlotThemeChoice, type ResolvedTrace, type SiteShade, resolvePlotTheme } from '../../plotter/types';
import { canvasFigure } from '../../plotter/render/base';
import { drawDisplayList } from '../../plotter/scene/canvas';
import { toDisplayList } from '../../plotter/scene/display';
import { MONO_FONT } from '../../plotter/render/ctx';
import { traceLength, traceNearestIndex, traceTimeAt, traceValueAt } from '../../plotter/traceData';
import { shownColor } from '../../plotter/traceStyle';
import { buildFftFigure, type FftFigure, type FftView, type FigureWords } from './figure';
// U2a-3b: the figure's English words come with this chunk (not the first load).
import '../../ui/i18nRegister/fftFigure';

export { plotStyle } from './figureParts';
import { spectrumYMeta } from './spectrumY';
import { keepLimits, type ViewFrame } from './view';
import type { ViewLimits } from '../state/doc';

/** The plot area the label placement was given (CSS px). */
export interface PlotArea {
  width: number;
  height: number;
}

export interface FftScene extends FftFigure {
  layout: PlotLayout;
  /** The plot area the labels were placed in: the analog subplot's size in `layout`. */
  plot: PlotArea;
  /** The subplot the pointer reads (the analog one). */
  sub: SubplotRect;
}

let measureCtx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null | undefined;
const widths = new Map<string, number>();

/** The width of `text` in the plotter's marker caption font (monospace, weight 600) at `px`, measured on a canvas. */
function measure(text: string, px: number): number {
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

const analogOf = (layout: PlotLayout): SubplotRect => layout.subplots.find((s) => s.kind === 'analog') ?? layout.subplots[0];

function frame(result: AnalysisResult, view: FftView, words: FigureWords, width: number, height: number, style: PlotThemeChoice, plot: PlotArea) {
  const built = buildFftFigure(result, view, words, { measure, plot });
  built.figure.theme = style;
  const layout = computePlotLayout(built.traces, built.figure, width, height, built.cursors);
  return { built, layout, sub: analogOf(layout) };
}

/**
 * The figure of `result` as `view` shows it on a `width` × `height` canvas. The labels are placed in `guess` (the
 * last plot area) first; when the layout's plot area differs, the figure is built once more for it (a cached build
 * costs about 0.04 ms, notes-U2a-2.md).
 */
export function sceneFigure(
  result: AnalysisResult,
  view: FftView,
  words: FigureWords,
  width: number,
  height: number,
  style: PlotThemeChoice,
  guess: PlotArea | null,
): FftScene {
  let plot = guess ?? { width: Math.max(80, width - 110), height: Math.max(60, height - 90) };
  let f = frame(result, view, words, width, height, style, plot);
  if (f.sub && (Math.abs(f.sub.width - plot.width) > 0.5 || Math.abs(f.sub.height - plot.height) > 0.5)) {
    plot = { width: f.sub.width, height: f.sub.height };
    f = frame(result, view, words, width, height, style, plot);
  }
  return { ...f.built, layout: f.layout, plot, sub: f.sub };
}

/** The trace the pointer reads and the view's data step come from: the first visible one on the left axis. */
const firstTrace = (scene: FftFigure): ResolvedTrace | undefined =>
  scene.traces.find((t) => t.config.visible && t.config.yAxis !== 'right') ?? scene.traces.find((t) => t.config.visible);

/**
 * U2b-1: the view frame of a scene: each axis's shown range (the layout's domains, which are the figure's limits),
 * its home, log or not and the data's X step (two of which are the narrowest view).
 */
export function sceneFrame(scene: FftScene): ViewFrame {
  const { layout, sub, home } = scene;
  const tr = firstTrace(scene);
  const n = tr ? traceLength(tr) : 0;
  const step = tr && n > 1 ? Math.abs(traceTimeAt(tr, 1) - traceTimeAt(tr, 0)) : 0;
  const right = scene.figure.yRightLim != null && sub.yRight;
  const yd = right ? sub.yRight! : sub.yLeft;
  return {
    x: { lim: [layout.xDomain.min, layout.xDomain.max], home: home.x, log: !!layout.xDomain.log, step: Number.isFinite(step) ? step : 0 },
    y: { lim: [yd.min, yd.max], home: home.y, log: !!yd.log, step: 0 },
  };
}

/** A scene and the view limits it shows (null: the home on both axes). */
export interface ViewScene extends FftScene {
  limits: ViewLimits | null;
}

/**
 * `sceneFigure` with the stored `limits` of the tab (U2b-1): each axis is kept when it still makes sense for this
 * result (`keepLimits`: a new fs or N, a unit or a log X axis can make it meaningless), else fitted. `limits` on the
 * returned scene is what it shows, the stored object itself when nothing was dropped.
 */
export function sceneWithView(
  result: AnalysisResult,
  view: FftView,
  limits: ViewLimits | null,
  words: FigureWords,
  width: number,
  height: number,
  style: PlotThemeChoice,
  guess: PlotArea | null,
): ViewScene {
  const at = (l: ViewLimits | null) => sceneFigure(result, l ? { ...view, xLim: l.x, yLim: l.y } : view, words, width, height, style, guess);
  let scene = at(limits);
  if (!limits) return { ...scene, limits };
  const f = sceneFrame(scene);
  const kept = keepLimits(limits, { x: { ...f.x, log: scene.home.xLog }, y: f.y });
  if (kept !== limits) scene = at(kept);
  return { ...scene, limits: kept };
}

/**
 * Draws `scene` on a canvas whose backing store is `dpr` times its CSS size, in the site's shade: the base layer
 * (`renderPlotBaseCanvas`'s figure and display list) with the overlay's items as an export shows them (the markers with
 * their callouts; the cursors are off until U3), so the page needs no overlay canvas before U2b.
 */
export function drawScene(ctx: CanvasRenderingContext2D, scene: FftScene, width: number, height: number, dpr: number, shade: SiteShade): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const fig = canvasFigure(ctx, scene.traces, scene.figure, width, height, { isSiteDark: shade, precomputedLayout: scene.layout, cursors: scene.cursors });
  drawDisplayList(ctx, toDisplayList(fig, { overlay: true }));
}

export interface SceneHover {
  /** The snapped point in CSS px on the canvas. */
  px: number;
  py: number;
  /** The snapped sample's X and Y. */
  x: number;
  y: number;
  xUnit: string;
  yUnit: string;
  /** The plot area (for the crosshair) and the colours of the crosshair and the dot in the drawn theme. */
  area: { x: number; y: number; width: number; height: number };
  ink: string;
  dot: string;
}

const bracket = (label: string) => /\[([^\]]+)\]\s*$/.exec(label)?.[1] ?? '';

/**
 * The point the pointer at (`px`, `py`) reads, or null outside the plot area. On the spectrum (`peak`) it is the
 * highest bin among those in the pointer's pixel column (the nearest bin when none is), as before; elsewhere the
 * sample nearest in X on the first trace.
 */
export function sceneHover(scene: FftScene, result: AnalysisResult, view: FftView, words: FigureWords, shade: SiteShade, px: number, py: number): SceneHover | null {
  const { layout, sub } = scene;
  if (!sub || px < sub.x || px > sub.x + sub.width || py < sub.y || py > sub.y + sub.height) return null;
  const xd = layout.xDomain;
  const tr = firstTrace(scene);
  if (!tr || traceLength(tr) === 0) return null;
  const n = traceLength(tr);
  let i = -1;
  if (view.tab === 'spectrum') {
    const xa = mapPxToValue(px - 0.5, xd, sub.x, sub.width);
    const xb = mapPxToValue(px + 0.5, xd, sub.x, sub.width);
    let a = traceNearestIndex(tr, xa);
    if (traceTimeAt(tr, a) < xa) a++;
    let b = traceNearestIndex(tr, xb);
    if (traceTimeAt(tr, b) > xb) b--;
    let best = -Infinity;
    for (let k = Math.max(0, a); k <= Math.min(n - 1, b); k++) {
      const v = traceValueAt(tr, k);
      if (v > best) {
        best = v;
        i = k;
      }
    }
  }
  if (i < 0) i = traceNearestIndex(tr, mapPxToValue(px, xd, sub.x, sub.width));
  const x = traceTimeAt(tr, i);
  const y = traceValueAt(tr, i);
  const right = tr.config.yAxis === 'right' && sub.yRight;
  const yd = right ? sub.yRight! : sub.yLeft;
  const label = right ? scene.figure.yRightLabel : scene.figure.yLeftLabel;
  let yUnit = tr.config.unit || bracket(label ?? '');
  if (!yUnit && (view.tab === 'spectrum' || view.tab === 'intnoise')) yUnit = spectrumYMeta(result, view.yUnit, view.scale, words).unit;
  const theme = resolvePlotTheme(scene.figure.theme, shade);
  return {
    px: mapValueToPx(x, xd, sub.x, sub.width),
    py: Number.isFinite(y) ? mapValueToPx(y, yd, sub.y, sub.height, true) : py,
    x,
    y,
    xUnit: bracket(scene.figure.xLabel ?? ''),
    yUnit,
    area: { x: sub.x, y: sub.y, width: sub.width, height: sub.height },
    ink: theme.spine,
    dot: shownColor(theme, tr.config.color),
  };
}
