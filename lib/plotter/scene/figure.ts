/**
 * The semantic figure (E1, architecture.md §10): what a plot shows, resolved once from the document, the view, the
 * data, the size and the theme, with every feature in one place: subplots, axes with their ticks and labels, series
 * with their draw-time transforms, legend entries, fits with their results, annotations, markers, cursors, fills,
 * insets (the mini FFT lane) and decoder frames. It holds values and references to the samples, not pixels:
 * `toDisplayList` (display.ts) turns it into primitives, and E2's code exports (TikZ, matplotlib) read it directly.
 * Text stays raw here; escaping is each format's job (security.md X1–X4).
 */
import { specUnitLabel } from '../specLookup';
import type { SpecMade } from '../worker/specCache';
import type { ScientificFitResult } from '../curveFit';
import type { DecodedFrame } from '../decoders';
import type { EyeMaskResult } from '../eyePersistence';
import { computeLegendBox, eyeLegendLanes, type LegendBoxRect, resolveSpanBounds } from '../interaction';
import { type AxisDomain, type PlotLayout, computePlotLayout } from '../layout';
import { type Box, eyeBadgeText, placeEyeBadge } from './eyeBadge';
import { type DayMark, dayMarks } from '../dayMarks';
import type { MiniFftResult } from '../miniFft';
import { computeHistogram, type HistogramData } from '../stats';
import { cursorTrace, measuredTrace } from '../measuredRun';
import { shownRecord } from '../shownRecord';
import { isFamily, measuredRun, runName } from '../sweepView';
import { traceLength, traceSampleAt, traceXf } from '../traceData';
import type { HistStats } from '../histMulti';
import type {
  CursorState,
  EyeConfig,
  EyeMetrics,
  FigureConfig,
  LineStyle,
  MarkerShape,
  PlotAnnotation,
  PlotMode,
  PlotThemeTokens,
  ProtocolDecoderConfig,
  RefLineItem,
  ResolvedTrace,
  ShadedSpanItem,
} from '../types';
import { formatEng } from '../types';
import { cursorRowsOf, linkedLanes, type CursorValues } from '../linkedCursors';
import { cachedScientificFit, runDecoder } from './features';
import { MONO_FONT } from '../render/ctx';
import { fontCss, type SceneFont } from './font';
import { drain } from '../worker/sliced';
import type { FoldedEye } from '../worker/slicedEye';
import { cachedEyeImage, cachedEyeMask, eyeImageFor, eyeMaskFor, lastEyeImage, type EyeImageMade, type EyeImageWant } from '../worker/eyeFold';

/** What is drawn: the figure's settings and the cursors (the document's part a frame needs). */
export interface FigureDocument {
  figure: FigureConfig;
  cursors?: CursorState;
}

/** The view a frame shows: a layout already computed for it (the data core's), the hovered trace, the background. */
export interface FigureViewState {
  layout?: PlotLayout;
  hoveredTraceId?: string | null;
  transparentBg?: boolean;
  /** The X unit of value readouts (cursor badges, marker captions); default: the `[unit]` of the X label. */
  xUnit?: string;
  /** O2e: the eye's fold, mask and picture only as kept (layout.ts `EyeLayoutOptions`; the data core's frames). */
  eyeAsync?: boolean;
}

/** The surface: CSS pixels (figure units), device pixels per unit, a text measurer, whether images can be drawn. */
export interface FigureSize {
  width: number;
  height: number;
  dpr: number;
  /** Width of `text` in `font` (a CSS font string) in figure units. */
  measure: (text: string, font: string) => number;
  /** False where the surface cannot draw raster images (the eye then falls back to its traces). Default true. */
  images?: boolean;
  /** E3b: a publication preset's text: tick labels, axis labels and legend all `size` units (the title 1.125 times),
   *  ticks in `tickFamily` (the publication font) instead of the mono face when given. `size` is also the smallest
   *  text of the figure (CP3): the plot's own smaller labels (reference lines, spans, digital values, cursor and
   *  marker readouts, badges) are drawn and measured at `size`, so no text of a preset prints below its points. */
  text?: { size?: number; tickFamily?: string };
}

// The font type and its CSS form live in font.ts (no plotter imports), re-exported here for every existing import.
export { fontCss, type SceneFont } from './font';

/** `f` at no less than `floor` units (CP3: a preset's text size; undefined leaves `f` as it is). */
export const atLeastFont = (f: SceneFont, floor: number | undefined): SceneFont =>
  floor !== undefined && f.size < floor ? { ...f, size: floor } : f;

/** `measure` that measures a CSS font smaller than `floor` units at `floor` (CP3), so boxes fit the raised text. */
export function flooredMeasure(measure: FigureSize['measure'], floor: number): FigureSize['measure'] {
  return (text, font) => measure(text, font.replace(/(\d+(?:\.\d+)?)px/, (m, n: string) => (Number(n) < floor ? `${floor}px` : m)));
}

export interface SceneAxis {
  side: 'bottom' | 'left' | 'right';
  domain: AxisDomain;
  /** The label with the SI prefix of the ticks; `labelRaw` without it (code exports plot in base units). */
  label: string;
  labelRaw: string;
  showTicks: boolean;
  showLabel: boolean;
  /** Ink of the ticks and label (a right axis takes its first trace's colour); null: the theme's. */
  color: string | null;
}

export interface SceneStyle {
  color: string;
  lineWidth: number;
  lineStyle: LineStyle;
  marker: MarkerShape;
  markerSize: number;
  opacity: number;
}

/** A trace as drawn: a reference to its samples, the axis it uses, its style and draw-time transform. */
export interface SceneSeries {
  id: string;
  label: string;
  kind: 'analog' | 'digital';
  axis: 'left' | 'right';
  trace: ResolvedTrace;
  style: SceneStyle;
  /** y = values · gain + offset, x = times + xOffset (architecture.md §6). */
  transform: { gain: number; offset: number; xOffset: number };
}

export interface SceneFill {
  series: SceneSeries;
  peer: ResolvedTrace;
  color: string;
  opacity: number;
}

export interface SceneFit {
  series: SceneSeries;
  model: string;
  degree: number;
  result: ScientificFitResult;
  showResiduals: boolean;
  color: string;
  residualColor: string;
}

export interface SceneDecoderRow {
  decoder: ProtocolDecoderConfig;
  frames: DecodedFrame[];
}

export interface SceneHistogram {
  series: SceneSeries;
  data: HistogramData;
  density: boolean;
  gaussian: boolean;
  gaussianColor: string;
  /**
   * N5: several traces (two or more chosen): each on the shared bins, drawn translucent in its colour with its mean
   * and ±σ (σ and mean as `computeStats`, histMulti.ts); `series` and `data` are then the first's.
   */
  multi?: { series: SceneSeries; data: HistogramData; stats: HistStats }[];
}

export interface SceneEye {
  series: SceneSeries;
  /** The folded eye in flat arrays (worker/eyeFold.ts); empty while it is held or being made. */
  folded: FoldedEye;
  metrics: EyeMetrics | null;
  /**
   * O2e: the persistence picture with the domain and size it was made for; one made for another domain is drawn
   * stretched to this one while the new one is made (the data core's frames). Null in the uniform style, where the
   * figure cannot draw images, or while there is none.
   */
  image: EyeImageMade | null;
  persistence: boolean;
  palette: NonNullable<FigureConfig['eye']['palette']>;
  mask: EyeMaskResult | null;
  threshold: number | null;
  /** N5: the lane's eye settings (its own UI, offset and span with several lanes; the figure's otherwise). */
  config: EyeConfig;
  /** O2c: the mask badge's words, font and box (eyeBadge.ts: clear of the legend); null without a drawn mask. */
  badge: { text: string; font: SceneFont; box: Box } | null;
}

/**
 * N7a: the spectrogram of a lane: the kept raster and picture (worker/specCache.ts) over [tStart, tEnd] × [fMin, fMax]
 * of its own (`stale`: made for another view, drawn stretched while the view's is made), its colour range, map and the
 * scale's unit for the colour bar; `made` null while there is none.
 */
export interface SceneSpectrogram {
  series: SceneSeries;
  made: SpecMade | null;
  stale: boolean;
  /** The colour bar's label (`dB`, `dBFS`, `dB(unit²/Hz)`). */
  unitLabel: string;
}

/** The mini FFT lane: an inset spectrum of the first trace. */
export interface SceneInset {
  kind: 'mini-fft';
  fft: MiniFftResult;
  xDomain: AxisDomain;
  color: string;
  badge: string;
  yLabel: string;
}

export interface SceneSubplot {
  index: number;
  kind: 'analog' | 'digital' | 'fft';
  x: number;
  y: number;
  width: number;
  height: number;
  yLeft: SceneAxis | null;
  yRight: SceneAxis | null;
  /** The lowest time lane carries the X ticks and label. */
  xAxis: boolean;
  /** N5: the lane's own X axis (each eye lane); absent: the figure's `x`. */
  xOwn?: SceneAxis;
  series: SceneSeries[];
  /** What the lane shows: the series in the figure's mode, or the histogram, eye or X-Y view of them. */
  content: 'series' | 'histogram' | 'eye' | 'xy' | 'digital' | 'inset' | 'spectrogram';
  spans: ShadedSpanItem[];
  refLines: RefLineItem[];
  fills: SceneFill[];
  fit: SceneFit | null;
  decoders: SceneDecoderRow[];
  histogram: SceneHistogram | null;
  eye: SceneEye | null;
  /** N7a: Spectrogram mode's picture (displayPlot.ts draws it over its own time and frequency span). */
  spectrogram: SceneSpectrogram | null;
  /** X-Y: the trace on X; the others are plotted against it. */
  xyX: SceneSeries | null;
  inset: SceneInset | null;
}

export interface SceneLegendEntry {
  id: string;
  label: string;
  color: string;
  lineStyle: LineStyle;
  marker: MarkerShape;
}

export interface SceneLegend {
  font: SceneFont;
  entries: SceneLegendEntry[];
  box: LegendBoxRect;
  /** Each entry also shows its marker (scatter, or a marker set). */
  scatter: boolean;
  /** F1: the eye lane (subplot index) a lane's own legend is in (`SceneFigure.laneLegends`). */
  subplot?: number;
}

export interface SceneCursor {
  id: string;
  orientation: 'v' | 'h';
  value: number;
  label: string;
  color: string;
  subplot: number | null;
  axis: 'left' | 'right';
  /** A and B with a snap mode: the sample the cursor snaps to (its trace, value and colour). */
  sample?: { traceId: string; y: number; axis: 'left' | 'right'; color: string };
}

/** A span that follows the A and B cursors (resolved to their X range; drawn with the overlay's items). */
export interface SceneCursorSpan {
  subplot: number;
  min: number;
  max: number;
  label: string;
  color: string;
  opacity?: number;
  showLabel: boolean;
}

export interface SceneMarker {
  id: string;
  x: number;
  y: number;
  label: string;
  showLabel: boolean;
  color: string;
  shape: MarkerShape;
  subplot: number;
  axis: 'left' | 'right';
  /** The unit of the marker's trace (its caption's Y value). */
  unit: string;
  /** The callout's offset from the pin when the visitor moved it. */
  labelDx?: number;
  labelDy?: number;
  /** The leader's look: dashed (true) or solid (false); absent: each writer's own default. */
  leaderDash?: boolean;
}

export interface SceneFigure {
  width: number;
  height: number;
  dpr: number;
  theme: PlotThemeTokens;
  /** The canvas colour, or null for a transparent figure. */
  background: string | null;
  mode: PlotMode;
  title: { text: string; font: SceneFont } | null;
  fonts: { tick: SceneFont; label: SceneFont; title: SceneFont };
  /** CP3: a preset's text size: no text item is smaller (`toDisplayList` raises it; `measure` measures it so).
   *  Undefined: the plot's own sizes. */
  textFloor?: number;
  tickDirection: 'in' | 'out';
  despine: boolean;
  showGrid: boolean;
  showMinorGrid: boolean;
  /** O4b: a line with the weekday and date at every local midnight in view while X shows clock time (dayMarks.ts). */
  dayMarks: DayMark[];
  x: SceneAxis;
  subplots: SceneSubplot[];
  legend: SceneLegend | null;
  /** F1: with several eye lanes, the legends of the lanes after the first (each in its lane, naming its trace). */
  laneLegends?: SceneLegend[];
  /** The figure's own items; the page's overlay draws them on screen (with selection), E2's exports from here. */
  annotations: PlotAnnotation[];
  markers: SceneMarker[];
  cursors: SceneCursor[];
  /** Spans that follow the cursors (active ones only). */
  cursorSpans: SceneCursorSpan[];
  /** N3: every visible analog trace's values at A and B when the layout has linked lanes (`linkedCursors.ts`), else none. */
  cursorRows: CursorValues[];
  /** Whether exports show the A and B cursors (`exportShowCursors`). */
  exportCursors: boolean;
  /** The X unit of value readouts. */
  xUnit: string;
  hovered: { series: SceneSeries; subplot: number }[];
  layout: PlotLayout;
  measure: FigureSize['measure'];
  images: boolean;
}

const MONO = MONO_FONT;

/** No folded eye (held, being made, or too few samples). */
const NO_FOLD: FoldedEye = { px: new Float64Array(0), py: new Float64Array(0), starts: new Int32Array(1), count: 0 };

function seriesOf(tr: ResolvedTrace): SceneSeries {
  const c = tr.config;
  const xf = traceXf(tr);
  return {
    id: c.id,
    label: c.label,
    kind: tr.kind,
    axis: c.yAxis === 'right' ? 'right' : 'left',
    trace: tr,
    style: {
      color: c.color,
      lineWidth: c.lineWidth,
      lineStyle: c.lineStyle,
      marker: c.marker,
      markerSize: c.markerSize,
      opacity: c.opacity,
    },
    transform: { gain: xf.gain, offset: xf.offset, xOffset: c.xOffset ?? 0 },
  };
}

function cursorsOf(c: CursorState | undefined, theme: PlotThemeTokens, layout: PlotLayout, data: ResolvedTrace[]): SceneCursor[] {
  if (!c) return [];
  const out: SceneCursor[] = [];
  if (c.enabled) {
    const snap = c.snapMode ?? 'free';
    const active = snap === 'free' || layout.isHistogram || layout.isXY ? null : (data.find((t) => t.config.visible) ?? null);
    const sampleOf = (x: number, traceId: string | null | undefined, run: number | undefined, color: string): SceneCursor['sample'] => {
      if (!active) return undefined;
      const own = snap === 'closest' && traceId ? data.find((t) => t.config.id === traceId && t.config.visible) : undefined;
      const tr = own ?? active;
      const y = traceSampleAt(cursorTrace(tr, own && run), x);
      return Number.isFinite(y) ? { traceId: tr.config.id, y, axis: tr.config.yAxis === 'right' ? 'right' : 'left', color } : undefined;
    };
    const aColor = c.aColor || theme.cursorA;
    const bColor = c.bColor || theme.cursorB;
    out.push({ id: 'A', orientation: 'v', value: c.a, label: c.aLabel ?? 'A', color: aColor, subplot: null, axis: 'left', sample: sampleOf(c.a, c.aTraceId, c.aRun, aColor) });
    out.push({ id: 'B', orientation: 'v', value: c.b, label: c.bLabel ?? 'B', color: bColor, subplot: null, axis: 'left', sample: sampleOf(c.b, c.bTraceId, c.bRun, bColor) });
  }
  if (c.yEnabled) {
    // As the overlay draws them: a lane that is no analog lane falls back to the first analog lane, and a cursor
    // without a value sits at 72 % (Y1) or 28 % (Y2) of its axis.
    const subOf = (i: number) => layout.subplots.find((s) => s.kind === 'analog' && s.index === i) ?? layout.subplots.find((s) => s.kind === 'analog');
    const y = (v: number | undefined, i: number, axis: 'left' | 'right', at: number): [number, number] | null => {
      const s = subOf(i);
      if (!s) return null;
      const d = axis === 'right' && s.yRight ? s.yRight : s.yLeft;
      return [v ?? d.min + (d.max - d.min) * at, s.index];
    };
    const ax1 = c.y1Axis ?? 'left';
    const ax2 = c.y2Axis ?? 'left';
    const y1 = y(c.y1, c.y1Subplot ?? c.ySubplot ?? 0, ax1, 0.72);
    const y2 = y(c.y2, c.y2Subplot ?? c.ySubplot ?? 0, ax2, 0.28);
    if (y1 && y2) {
      out.push({ id: 'Y1', orientation: 'h', value: y1[0], label: c.y1Label ?? 'Y1', color: c.y1Color || '#d97706', subplot: y1[1], axis: ax1 });
      out.push({ id: 'Y2', orientation: 'h', value: y2[0], label: c.y2Label ?? 'Y2', color: c.y2Color || '#7c3aed', subplot: y2[1], axis: ax2 });
    }
  }
  for (const e of c.extraCursors ?? []) {
    out.push({ id: e.id, orientation: e.orientation, value: e.value, label: e.label, color: e.color, subplot: e.subplot ?? null, axis: e.yAxis ?? 'left' });
  }
  return out;
}

function cursorSpansOf(figure: FigureConfig, c: CursorState | undefined, xUnit: string): SceneCursorSpan[] {
  const out: SceneCursorSpan[] = [];
  for (const span of figure.spans) {
    if (!span.followCursors || span.orientation !== 'v') continue;
    const r = resolveSpanBounds(span, c, xUnit);
    if (!r.active) continue;
    out.push({ subplot: span.subplot, min: r.min, max: r.max, label: r.label, color: span.color, opacity: span.opacity, showLabel: span.showLabel !== false });
  }
  return out;
}

/** The semantic figure of one frame. `theme` is the resolved plot theme (`resolvePlotTheme`). */
export function buildFigure(
  doc: FigureDocument,
  view: FigureViewState,
  data: ResolvedTrace[],
  size: FigureSize,
  theme: PlotThemeTokens
): SceneFigure {
  const figure = doc.figure;
  const { width, height } = size;
  const layout = view.layout ?? computePlotLayout(data, figure, width, height, doc.cursors, { eyeAsync: view.eyeAsync });
  const tx = size.text?.size;
  if (tx !== undefined) size = { ...size, measure: flooredMeasure(size.measure, tx) };
  const baseFont = tx ?? Math.max(9, Math.min(16, figure.fontSize ?? 11.5));
  const fam = theme.fontFamily;
  const tick: SceneFont = { weight: '500', size: tx ?? Math.max(9, baseFont - 0.5), family: size.text?.tickFamily ?? MONO };
  const label: SceneFont = { weight: '600', size: tx ?? Math.min(17, baseFont + 0.5), family: fam };
  const titleFont: SceneFont = { weight: '700', size: tx !== undefined ? tx * 1.125 : Math.min(20, baseFont + 3), family: fam };
  const showXLabel = figure.showXLabel !== false;
  const xUnit = view.xUnit ?? figure.xLabel.match(/\[([^\]]+)\]/)?.[1] ?? '';
  const showYLabel = figure.showYLabel !== false;
  const showXTicks = figure.showXTicks !== false;
  const showYTicks = figure.showYTicks !== false;

  let lastTime = layout.subplots.length - 1;
  for (let i = layout.subplots.length - 1; i >= 0; i--) {
    if (layout.subplots[i].kind !== 'fft') {
      lastTime = i;
      break;
    }
  }

  const subplots: SceneSubplot[] = layout.subplots.map((sub, idx) => {
    const series = sub.traces.map(seriesOf);
    const analog = sub.kind === 'analog';
    const rightColor = sub.traces.find((t) => t.config.yAxis === 'right')?.config.color ?? theme.fg;
    const s: SceneSubplot = {
      index: sub.index,
      kind: sub.kind,
      x: sub.x,
      y: sub.y,
      width: sub.width,
      height: sub.height,
      yLeft: analog || sub.kind === 'fft'
        ? { side: 'left', domain: sub.yLeft, label: sub.yLeftLabel, labelRaw: sub.yLeftLabelRaw ?? sub.yLeftLabel, showTicks: showYTicks, showLabel: showYLabel, color: null }
        : null,
      yRight: sub.yRight
        ? { side: 'right', domain: sub.yRight, label: sub.yRightLabel, labelRaw: sub.yRightLabelRaw ?? sub.yRightLabel, showTicks: showYTicks, showLabel: showYLabel, color: rightColor }
        : null,
      xAxis: (idx === lastTime || !!sub.xDomain) && sub.kind !== 'fft',
      ...(sub.xDomain
        ? { xOwn: { side: 'bottom' as const, domain: sub.xDomain, label: sub.xLabel ?? layout.xLabel, labelRaw: sub.xLabelRaw ?? sub.xLabel ?? layout.xLabel, showTicks: showXTicks, showLabel: showXLabel, color: null } }
        : {}),
      series,
      content: sub.kind === 'digital' ? 'digital' : sub.kind === 'fft' ? 'inset' : 'series',
      spans: analog ? figure.spans.filter((sp) => sp.subplot === sub.index && !sp.followCursors) : [],
      refLines: analog ? figure.refLines.filter((r) => r.subplot === sub.index) : [],
      fills: [],
      fit: null,
      decoders: [],
      histogram: null,
      eye: null,
      spectrogram: null,
      xyX: null,
      inset: null,
    };
    if (sub.kind === 'fft') {
      const fft = layout.cachedMiniFft;
      const of = sub.traces[0];
      if (fft && sub.fftXDomain) {
        s.inset = {
          kind: 'mini-fft',
          fft,
          xDomain: sub.fftXDomain,
          color: sub.traces[0]?.config.color ?? '#0284c7',
          badge: `FFT Peak: ${formatEng(fft.peakFreqHz, 'Hz')} (${fft.peakMagDb.toFixed(1)} dB) · N=${fft.nFft}${isFamily(of?.sweep) ? ` · ${runName(of.sweep, measuredRun(of.sweep, of.config.sweepView))}` : ''}`,
          yLabel: 'FFT [dB]',
        };
      }
      return s;
    }
    if (!analog) return s;

    if (layout.isHistogram && series.length > 0) {
      s.content = 'histogram';
      const tr = series[0];
      const hist = layout.cachedHistogram ?? computeHistogram(shownRecord(tr.trace).y, figure.histogram.bins, figure.histogram.density);
      if (hist) {
        s.histogram = { series: tr, data: hist, density: figure.histogram.density, gaussian: Boolean(figure.histogram.showGaussianFit), gaussianColor: theme.cursorA };
        const multi = layout.cachedHistograms;
        if (multi && multi.length > 1) {
          s.histogram.multi = multi.flatMap((h) => {
            const se = series.find((x) => x.id === h.id);
            return se ? [{ series: se, data: h.data, stats: h.stats }] : [];
          });
        }
      }
    } else if (layout.isEye && series.length > 0) {
      s.content = 'eye';
      const tr = series[0];
      // N5: an eye lane has its own settings and fold (eyeLanes.ts); one eye has the figure's.
      const lane = sub.eyeLane;
      const eye = lane?.eye ?? figure.eye;
      const fold = lane ? lane.fold : (layout.cachedEye?.fold ?? null);
      const xd = sub.xDomain ?? layout.xDomain;
      const persistence = (eye.renderStyle ?? 'persistence') === 'persistence';
      const palette = eye.palette ?? 'phosphor';
      let mask: EyeMaskResult | null = null;
      let image: EyeImageMade | null = null;
      if (fold) {
        // O2e: the picture of this lane's domain and size (displayPlot.ts draws it over the lane).
        const want: EyeImageWant | null =
          persistence && size.images !== false && fold.folded.count > 0 && sub.yLeft
            ? {
                xMin: xd.min,
                xMax: xd.max,
                yMin: sub.yLeft.min,
                yMax: sub.yLeft.max,
                width: Math.max(64, Math.min(900, Math.round(sub.width))),
                height: Math.max(48, Math.min(540, Math.round(sub.height))),
                palette,
              }
            : null;
        if (view.eyeAsync) {
          // The data core's frame: only what is kept; what is missing is made in steps by its `eyePrep` job.
          const m = cachedEyeMask(fold, eye);
          mask = m ?? null;
          const exact = want ? cachedEyeImage(fold, want) : null;
          image = exact ?? (want ? lastEyeImage(fold, palette) : null);
          if (!layout.eyeNeeds && (m === undefined || (want && !exact))) {
            layout.eyeNeeds = { trace: tr.trace, eye, fold: false, mask: m === undefined, image: want && !exact ? want : null };
          }
        } else {
          mask = drain(eyeMaskFor(fold, eye));
          image = want ? drain(eyeImageFor(fold, want)) : null;
        }
      }
      s.eye = {
        series: tr,
        folded: fold?.folded ?? NO_FOLD,
        metrics: fold?.metrics ?? null,
        image,
        persistence,
        palette,
        mask,
        threshold: eye.threshold,
        config: eye,
        badge: null,
      };
    } else if (layout.isSpectrogram && series.length > 0) {
      s.content = 'spectrogram';
      const made = layout.cachedSpectrogram ?? null;
      const scale = made?.result.scale ?? figure.spectrogram?.scale ?? 'dB';
      const unit = series[0].trace.config.unit;
      s.spectrogram = {
        series: series[0],
        made,
        stale: !!layout.specStale,
        unitLabel: specUnitLabel(scale, unit),
      };
    } else if (layout.isXY && series.length >= 2) {
      s.content = 'xy';
      s.xyX = series.find((t) => t.id === figure.xyXTraceId) ?? series[0];
    } else {
      for (const se of series) {
        const targetId = se.trace.config.fillBetweenTraceId;
        if (!targetId || se.kind !== 'analog') continue;
        const peer = data.find((t) => t.config.id === targetId && t.kind === 'analog');
        if (!peer || traceLength(peer) < 2) continue;
        s.fills.push({ series: se, peer, color: se.style.color, opacity: 0.16 });
      }
      if (figure.regression.enabled) {
        const se =
          series.find((t) => t.id === figure.regression.traceId && t.kind === 'analog') ??
          series.find((t) => t.kind === 'analog');
        if (se) {
          const model = figure.regression.model ?? 'poly';
          const one = measuredTrace(se.trace);
          const fit = cachedScientificFit(one.x, one.y, model, figure.regression.degree, layout.xDomain.min, layout.xDomain.max);
          if (fit) {
            s.fit = {
              series: se,
              model,
              degree: figure.regression.degree,
              result: fit,
              showResiduals: Boolean(figure.regression.showResiduals),
              color: theme.cursorA,
              residualColor: theme.cursorB,
            };
          }
        }
      }
    }
    s.decoders = (figure.decoders ?? [])
      .filter((d) => d.enabled && (d.subplot ?? 0) === sub.index)
      .map((decoder) => ({ decoder, frames: runDecoder(decoder, data) }));
    return s;
  });

  const legendFont: SceneFont = { weight: '500', size: baseFont, family: fam };
  const lf = fontCss(legendFont);
  const legendOf = (box: LegendBoxRect | null, subplot?: number): SceneLegend | null =>
    box
      ? {
          font: legendFont,
          box,
          scatter: figure.mode === 'scatter',
          entries: box.items.map((it) => ({
            id: it.config.id,
            label: it.config.label,
            color: it.config.color,
            lineStyle: it.config.lineStyle,
            marker: it.config.marker,
          })),
          ...(subplot !== undefined ? { subplot } : {}),
        }
      : null;
  const box = computeLegendBox(layout, figure, (t) => size.measure(t, lf));
  const legend = legendOf(box);
  // F1: several eye lanes: a legend in each lane naming its trace (the first is `legend`).
  const eyeLanes = box ? eyeLegendLanes(layout) : null;
  const laneLegends: SceneLegend[] = [];
  for (const lane of eyeLanes?.slice(1) ?? []) {
    const lg = legendOf(computeLegendBox(layout, figure, (t) => size.measure(t, lf), lane), lane.index);
    if (lg) laneLegends.push(lg);
  }
  const legendIn = (index: number): LegendBoxRect | null => laneLegends.find((l) => l.subplot === index)?.box ?? box;

  // O2c: the eye's mask badge, placed clear of the legend (one rule for the canvas and every export).
  for (const s of subplots) {
    const m = s.eye?.mask;
    if (!s.eye || !m || m.polygon.length < 3) continue;
    const text = eyeBadgeText(m);
    const font = atLeastFont({ weight: '700', size: 10, family: MONO }, tx);
    const w = size.measure(text, fontCss(font)) + 14;
    s.eye.badge = { text, font, box: placeEyeBadge({ x: s.x, y: s.y, width: s.width, height: s.height }, w, legendIn(s.index)) };
  }

  const hovered: SceneFigure['hovered'] = [];
  const hid = view.hoveredTraceId;
  if (hid && !layout.isHistogram && !layout.isEye && !layout.isXY) {
    subplots.forEach((s) => {
      if (s.kind !== 'analog') return;
      const se = s.series.find((t) => t.id === hid && t.trace.config.visible);
      if (se) hovered.push({ series: se, subplot: s.index });
    });
  }

  return {
    width,
    height,
    dpr: size.dpr,
    theme,
    background: view.transparentBg ? null : theme.bg,
    mode: figure.mode,
    title: figure.title ? { text: figure.title, font: titleFont } : null,
    fonts: { tick, label, title: titleFont },
    ...(tx !== undefined ? { textFloor: tx } : {}),
    tickDirection: figure.tickDirection === 'in' ? 'in' : 'out',
    despine: Boolean(figure.despine),
    showGrid: Boolean(figure.showGrid),
    showMinorGrid: Boolean(figure.showMinorGrid),
    dayMarks: figure.xDayMarks === false ? [] : dayMarks(layout.xDomain.min, layout.xDomain.max, layout.xDomain.timeOrigin),
    x: {
      side: 'bottom',
      domain: layout.xDomain,
      label: layout.xLabel,
      labelRaw: layout.xLabelRaw ?? layout.xLabel,
      showTicks: showXTicks,
      showLabel: showXLabel,
      color: null,
    },
    subplots,
    legend,
    ...(laneLegends.length > 0 ? { laneLegends } : {}),
    annotations: figure.annotations,
    markers: figure.markers.map((m) => ({
      id: m.id,
      x: m.x,
      y: m.y,
      label: m.label,
      showLabel: m.showLabel !== false,
      color: m.color,
      shape: m.shape ?? 'diamond',
      subplot: m.subplot,
      axis: m.yAxis,
      unit: (m.traceId ? data.find((t) => t.config.id === m.traceId)?.config.unit : undefined) ?? '',
      labelDx: m.labelDx,
      labelDy: m.labelDy,
      ...(typeof m.leaderDash === 'boolean' ? { leaderDash: m.leaderDash } : {}),
    })),
    cursors: cursorsOf(doc.cursors, theme, layout, data),
    cursorSpans: cursorSpansOf(figure, doc.cursors, xUnit),
    cursorRows: doc.cursors?.enabled && doc.cursors.laneValues !== false && linkedLanes(layout).length > 0 ? cursorRowsOf(data, doc.cursors.a, doc.cursors.b) : [],
    exportCursors: Boolean(figure.exportShowCursors),
    xUnit,
    hovered,
    layout,
    measure: size.measure,
    images: size.images !== false,
  };
}
