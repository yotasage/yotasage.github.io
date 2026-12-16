// U2a-3a: the FFT page's plot through the plotter's scene. This module is the page's chunk for it, loaded with
// `await import` when the page is idle after its first paint (notes-U2a-1.md "Weight": a static import of the scene
// would not fit B-JS). It builds the figure for a canvas size (buildFftFigure, with the marker labels placed in the
// plot area the plotter's layout gives), draws it as renderPlotBaseCanvas does plus the overlay's markers, in the site's shade (P11, the plotter's
// ticks and SI prefixes: P12) and maps a pointer to the data on the same layout, with the spectrum's peak snap.
import type { AnalysisResult } from '../types';
import type { PlotLayout, SubplotRect } from '../../plotter/layout';
import { computePlotLayout } from '../../plotter/layout';
import type { PlotThemeChoice, SiteShade } from '../../plotter/types';
import { canvasFigure } from '../../plotter/render/base';
import { drawDisplayList } from '../../plotter/scene/canvas';
import { toDisplayList } from '../../plotter/scene/display';
import { traceLength, traceTimeAt } from '../../plotter/traceData';
import { buildFftFigure, type FftFigure, type FftView, type FigureWords } from './figure';
// U2a-3b: the figure's English words come with this chunk (not the first load).
import '../../ui/i18nRegister/fftFigure';

export { plotStyle } from './figureParts';
import { keepLimits, type Lim, type ViewFrame } from './view';
import { AUTO_Y_PAD } from '../../plotter/fitY';
import { firstTrace } from './hover';
// U2b-2: the hover (peak snap, badges) is in ./hover, part of this chunk.
export { BADGE_FONT, badgeMeasure, hoverBadges, hoverXText, hoverYText, sceneHover, SNAP_PX, type HoverSnap, type SceneHover } from './hover';
export { sceneLegend, type LegendLook, type LegendSeries } from './legend';
// U8b (D41): drag zoom's geometry (./drag), part of this chunk so the first load does not carry it.
export { axisStripAt, boxOutView, dragZoomAxes, dragZoomFrom, dragZoomView, DRAG_PX, type DragFrom, type DragRect, type DragZoom } from './drag';
export { pinnedAt, pinnedPlaces, PIN_HIT_PX, type PinnedPlace } from './pinMarks';
// U8c (D42): the callouts' boxes for the page's drag (./labelMarks), part of this chunk.
export { dragLabel, labelAt, labelGrip, labelPlaces, labelsText, LABEL_HIT_PX, type LabelGrip, type LabelHost, type LabelPlace } from './labelMarks';
import { captionMeasure } from './labelMarks';
import { measureAtFloor } from './figureLabels';
// U8d-1: the callouts' edits (off the first load), for Show ▾ and the Markers tab through `loadScene`.
export { labelEdit } from '../state/labelEdits';
// U8d (D43): the notes' places for the page's tools (./noteMarks) and their edits (lib/fft/state/notes.ts), in this chunk.
export { dragNote, noteAt, noteMeasure, notePlaces, NOTE_BOX_PX, NOTE_END_PX, NOTE_SHAFT_PX, type NoteBox, type NotePlace } from './noteMarks';
export { noteAdd, noteDelete, noteEdit, noteMove, notesDelete, notesHidden, notesShown, noteWhere, type NoteHandle, type NotePlot } from '../state/notes';
// U8d-2a: the plot's theme for the notes part's inline editor (components/Fft/notes/NotesLayer.tsx imports no page module).
export { resolvePlotTheme } from '../../plotter/types';
export { binAtPx, binsInView, cursorAt, cursorMarks, CURSOR_GRIP_PX, levelText, type CursorKey, type CursorLine, type CursorMarks, type CursorPlace } from './cursorMarks';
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

/** The caption font's width on a canvas (./labelMarks, which the page's callout drag measures with too). */
const measure = captionMeasure;

const analogOf = (layout: PlotLayout): SubplotRect => layout.subplots.find((s) => s.kind === 'analog') ?? layout.subplots[0];

/** E1a: how an export's scene is laid out. */
export interface SceneOptions {
  /**
   * A publication preset's text size (figure units, lib/plotter/exportPresets.ts `setupLayout`): the figure's
   * `fontSize` is `textSize + 0.5` (as the plotter's exporter sets it, so the layout and the plot area are the ones
   * drawn) and the callouts are measured at it (the exporter raises smaller text to it, CP3).
   */
  textSize?: number;
}

function frame(result: AnalysisResult, view: FftView, words: FigureWords, width: number, height: number, style: PlotThemeChoice, plot: PlotArea, opts?: SceneOptions) {
  const tx = opts?.textSize;
  const built = buildFftFigure(result, view, words, { measure: tx !== undefined ? measureAtFloor(measure, tx) : measure, plot });
  built.figure.theme = style;
  if (tx !== undefined) built.figure.fontSize = tx + 0.5;
  const layout = computePlotLayout(built.traces, built.figure, width, height, built.cursors);
  return { built, layout, sub: analogOf(layout) };
}

/**
 * The figure of `result` as `view` shows it on a `width` × `height` canvas. The labels are placed in `guess` (the
 * last plot area) first; when the layout's plot area differs, the figure is built once more for it (a cached build
 * costs about 0.04 ms, notes-U2a-2.md). E1a: `opts` lays an export out at a preset's text size.
 */
export function sceneFigure(
  result: AnalysisResult,
  view: FftView,
  words: FigureWords,
  width: number,
  height: number,
  style: PlotThemeChoice,
  guess: PlotArea | null,
  opts?: SceneOptions,
): FftScene {
  let plot = guess ?? { width: Math.max(80, width - 110), height: Math.max(60, height - 90) };
  let f = frame(result, view, words, width, height, style, plot, opts);
  if (f.sub && (Math.abs(f.sub.width - plot.width) > 0.5 || Math.abs(f.sub.height - plot.height) > 0.5)) {
    plot = { width: f.sub.width, height: f.sub.height };
    f = frame(result, view, words, width, height, style, plot, opts);
  }
  return { ...f.built, layout: f.layout, plot, sub: f.sub };
}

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

/**
 * X2b-1b (key Y): the Y range that fits the shown traces on the axis the view moves (the right one on Integrated
 * noise) over the X range `x`, padded as the plotter's Fit Y to view (lib/plotter/fitY.ts: `AUTO_Y_PAD` of the span on
 * a linear axis, none on a log one); null when no finite value is in it.
 */
export function fitYLim(scene: FftScene, x: Lim): Lim | null {
  const right = scene.figure.yRightLim != null && !!scene.sub.yRight;
  const log = !!(right ? scene.sub.yRight! : scene.sub.yLeft).log;
  const x0 = Math.min(x[0], x[1]);
  const x1 = Math.max(x[0], x[1]);
  let lo = Infinity;
  let hi = -Infinity;
  for (const tr of scene.traces) {
    if (!tr.config.visible || (tr.config.yAxis === 'right') !== right) continue;
    const xs = tr.x;
    const ys = tr.y;
    for (let i = 0; i < ys.length; i++) {
      const v = ys[i];
      if (!(xs[i] >= x0 && xs[i] <= x1) || !Number.isFinite(v) || (log && v <= 0)) continue;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  if (!(hi >= lo)) return null;
  if (log) return lo < hi ? [lo, hi] : [lo / 2, hi * 2];
  const pad = (hi - lo) * AUTO_Y_PAD || Math.abs(hi) * AUTO_Y_PAD || 1;
  return [lo - pad, hi + pad];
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
