// The FFT figure builder's shared parts (U2a-2, D15, D25): the view it is asked for, its words, the trace maker and the
// colours. Colours are slots of the plotter's light Okabe–Ito set (DEFAULT_PALETTES.light), which the scene draws as
// the same slot of the Dark or High Contrast set (traceStyle.ts `shownColor`), so the figure follows the site theme
// with `theme: 'auto'` (P11). Framework-free.

import { en as fftEn } from '../../ui/i18n/fftPlot';
import { en as figEn } from '../../ui/i18n/fftFigure';
import type { AnalysisResult, PlotTabId, PlotThemeId, ResolvedWindowKind, SpectrumScale, WindowParams, YAxisUnit } from '../types';
import type { LineStyle, MarkerShape, PlotMarker, PlotMode, PlotThemeChoice, RefLineItem, ResolvedTrace, ShadedSpanItem, TickFormatMode, TraceConfig } from '../../plotter/types';
import { makeTrace } from '../../plotter/traceData';
import { IDENTITY_TRANSFORM } from '../../plotter/data/draw';
import type { TimeAxis, Values } from '../../plotter/data/timeAxis';
import type { FftNote } from '../state/doc';

/** A key of the FFT tool's words (lib/ui/i18n/fft.ts or fftFigure.ts). */
export type FigureKey = keyof typeof fftEn | keyof typeof figEn;
/** The page's translator: the words of `key` with its `{name}` parameters filled in. */
export type FigureWords = (key: FigureKey, params?: Record<string, string | number>) => string;

const ENGLISH: Record<string, string> = { ...fftEn, ...figEn };
/** English words (tests, the harness, exports without a page). */
export const englishWords: FigureWords = (key, params = {}) =>
  ENGLISH[key].replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));

/** A second window drawn dashed in the Window view. */
export interface FigureWindowCompare {
  kind: ResolvedWindowKind;
  params: WindowParams;
}

/** What the page shows: the tab and its settings (notes-S0.md §5 "The shape for U2a"). */
export interface FftView {
  tab: PlotTabId;
  yUnit: YAxisUnit;
  /** D6: dBFS, dBV and dBm on the amplitude scale (default 'tone') or as power per bin ('noise'). */
  scale?: SpectrumScale;
  xScale: 'linear' | 'log';
  /** The shown X and Y ranges (null: the figure's home, which the builder works out). On Integrated noise Y is the right axis. */
  xLim: [number, number] | null;
  yLim: [number, number] | null;
  markers: boolean;
  idealFloor: boolean;
  noiseFloor: boolean;
  windowView: 'shape' | 'response';
  windowCompare: FigureWindowCompare | null;
  /** Time tab: x[n]·w[n] over the FFT span (DFT, CZT) or the Welch segment windows. */
  windowed: boolean;
  /** Spectrum tab: |W(f − f0)| placed on the fundamental's peak bin (DFT, Welch). */
  windowAtF0: boolean;
  /** Spectrum tab: overlays of other results (their DFT or Welch spectrum on the same scale). */
  compare?: AnalysisResult[];
  /** U2b-2: trace ids hidden from the legend: kept in the figure's traces with `visible` false (not drawn, not read). */
  hidden?: readonly string[];
  /** U2b-2: the page shows the legend itself (a list over the plot that also lists the hidden series), so the figure's is off. */
  pageLegend?: boolean;
  /**
   * U3c: the visitor's pinned markers on the Spectrum and Integrated noise views: bins of the analysed spectrum (the
   * document's, re-binned to the result's grid) with the label shown (the name, or "M<n>").
   */
  pinned?: readonly PinnedMark[];
  /**
   * U3c: cursors A and B as bins of the analysed spectrum, drawn by the figure with the band between them shaded. Only
   * the exports pass them (the page draws the cursors in its own overlay, so a drag builds no figure); `colours` are the
   * export look's cursor colours, used when only one cursor is placed.
   */
  cursors?: { a?: number; b?: number; colours?: { a: string; b: string } };
  /**
   * U8c (D42): the tab's moved callouts by the figure's marker id (`f0`, `H3`, `pin-m1`, …): the box's top-left minus
   * its pin in CSS px. Placed first, clamped inside the plot, never hidden, with a solid leader (Spectrum, Integrated noise).
   */
  labels?: Readonly<Record<string, readonly [number, number]>>;
  /**
   * U8d (D43): the document's notes (every tab's: the list itself, stable between edits); the figure draws those this
   * view shows (./figureNotes).
   */
  notes?: readonly FftNote[];
}

/** U3c: a pinned marker as the figure draws it. */
export interface PinnedMark {
  id: string;
  bin: number;
  label: string;
}

/** How the builder places marker labels: the plot area's size in CSS px and a text measure (the page measures on a canvas). */
export interface FigureOptions {
  /** Width in CSS px of `text` in the plotter's marker caption font (monospace, weight 600) at `px`. */
  measure?: (text: string, px: number) => number;
  /** The plot area (the axes' rectangle) in CSS px; default 720 × 380. */
  plot?: { width: number; height: number };
}

/** A fixed-width measure (0.6 em per character, a monospace font's advance), for tests and the harness. */
export const fixedMeasure = (text: string, px: number): number => text.length * px * 0.6;

/** Light-set slots of DEFAULT_PALETTES (lib/plotter/types.ts). */
export const SLOT = {
  orange: '#bb8100',
  sky: '#4794c0',
  green: '#009e73',
  olive: '#968e29',
  blue: '#0072b2',
  vermillion: '#d55e00',
  purple: '#c2739f',
  ink: '#000000',
} as const;

/** The colours by role (the old engine's theme accents, as slots). */
export const ROLE = {
  primary: SLOT.blue,
  fundamental: SLOT.vermillion,
  harmonic: SLOT.orange,
  spur: SLOT.purple,
  floor: SLOT.green,
  ideal: SLOT.sky,
  band: SLOT.sky,
  second: SLOT.vermillion,
} as const;

/**
 * The plot style chosen on the toolbar as the plotter's theme (U2a-3a, notes-U2a-3a.md): 'auto' follows the site theme
 * (Light, Dark, High Contrast), the matplotlib looks map to the plotter's matching themes (High Contrast still wins).
 */
export function plotStyle(id: PlotThemeId): PlotThemeChoice {
  return id === 'mpl-dark' ? 'dark-scope' : id === 'mpl-default' ? 'mpl-default' : id === 'mpl-grid' ? 'mpl-grid' : 'auto';
}

/** Compare overlays after the primary (the primary's blue and the fundamental's vermillion last). */
export const COMPARE_COLOURS = [SLOT.green, SLOT.purple, SLOT.orange, SLOT.sky, SLOT.olive, SLOT.vermillion, SLOT.ink];

export interface TraceStyle {
  color: string;
  lineWidth?: number;
  lineStyle?: LineStyle;
  marker?: MarkerShape;
  markerSize?: number;
  opacity?: number;
  yAxis?: 'left' | 'right';
  /** The unit of a value read off the trace (marker captions, hover; dB units too since U2a-3b: formatEng gives them no prefix). */
  unit?: string;
}

/** A resolved analog trace over `axis` and `values` (no copy), with the identity transform. */
export function figureTrace(id: string, label: string, axis: TimeAxis, values: Values, style: TraceStyle): ResolvedTrace {
  const config: TraceConfig = {
    id,
    datasetId: 'fft',
    channelId: id,
    label,
    unit: style.unit ?? '',
    visible: true,
    color: style.color,
    lineWidth: style.lineWidth ?? 1.25,
    lineStyle: style.lineStyle ?? 'solid',
    marker: style.marker ?? 'none',
    markerSize: style.markerSize ?? 4,
    opacity: style.opacity ?? 1,
    yAxis: style.yAxis ?? 'left',
    subplot: 0,
  };
  return makeTrace(config, axis, values, IDENTITY_TRANSFORM, 'analog', undefined, '');
}

const NUMBER_ARRAYS = new WeakMap<number[], Float64Array>();
/** A number[] of a result (the window shape's samples) as a Float64Array, made once per array. */
export function float64Of(a: number[]): Float64Array {
  let f = NUMBER_ARRAYS.get(a);
  if (!f) NUMBER_ARRAYS.set(a, (f = Float64Array.from(a)));
  return f;
}

/** The min and max of the finite values of `y` from index `from` on (NaN when none). */
export function finiteRange(y: ArrayLike<number>, from = 0): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (let i = from; i < y.length; i++) {
    const v = y[i];
    if (!Number.isFinite(v)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return min <= max ? { min, max } : { min: NaN, max: NaN };
}

/** One view's figure before the frame (`buildFftFigure` adds the theme, the shown limits, the labels' places). */
export interface FigurePart {
  title: string;
  xLabel: string;
  yLabel: string;
  yRightLabel?: string;
  xScale: 'linear' | 'log';
  /** The view's home: the limits the old engine chose. */
  xLim: [number, number];
  yLim: [number, number];
  yRightLim?: [number, number];
  mode: PlotMode;
  yTickFormat: TickFormatMode;
  traces: ResolvedTrace[];
  markers: PlotMarker[];
  refLines: RefLineItem[];
  spans: ShadedSpanItem[];
  showLegend: boolean;
  /** The traces whose curves marker labels keep clear of (default: every trace on the left axis). */
  curves?: ResolvedTrace[];
}

/** A marker pinned on a trace's point; its label shows unless it is empty. */
export function pin(id: string, x: number, y: number, label: string, color: string, shape: MarkerShape, traceId: string | null): PlotMarker {
  return { id, x, y, traceId, label, color, subplot: 0, yAxis: 'left', shape, showLabel: label !== '' };
}

/** A horizontal reference line with its label on the plot. */
export function hLine(id: string, value: number, label: string, color: string, yAxis: 'left' | 'right' = 'left'): RefLineItem {
  return { id, orientation: 'h', value, label, color, subplot: 0, yAxis };
}

/** A shaded X span. */
export function vSpan(id: string, min: number, max: number, label: string, color: string, opacity = 0.16, showLabel = true): ShadedSpanItem {
  return { id, orientation: 'v', min, max, label, color, subplot: 0, opacity, showLabel };
}
