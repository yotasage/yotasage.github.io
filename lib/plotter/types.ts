/**
 * Declarative configuration, measurement, statistics, and rendering types
 * for the Plotter & Waveform Viewer (/plotter/main).
 */

import { DigitalTrack } from '../waveforms/types';
import type { SweepInfo } from '../waveforms/spiceSweep';
import type { SweepView } from './sweepView';
import type { TimeAxis, Values } from './data/timeAxis';
import type { Transform } from './data/draw';
import type { ResolvedWindowKind } from '../fft/types';

export type PlotMode =
  | 'line'
  | 'scatter'
  | 'step'
  | 'stem'
  | 'bar'
  | 'area'
  | 'histogram'
  | 'xy'
  | 'eye'
  | 'digital'
  | 'spectrogram';

/**
 * N7a: the spectrogram mode (spectrogram.ts): the STFT's window, segment and overlap, the scale, how the segments of a
 * column are reduced, the colour map and the colour range in dB (null: auto from the raster's percentiles). The
 * frequency span is the left Y axis (its limits; log with `freqScale`, F1: the time plot keeps its own `yLeftScale`).
 */
export interface SpectrogramConfig {
  window: ResolvedWindowKind;
  segment: number;
  overlap: number;
  scale: 'dB' | 'dBFS' | 'psd';
  fullScale: number | null;
  reduce: 'max' | 'mean';
  palette: 'viridis' | 'magma' | 'inferno' | 'gray';
  range: [number, number] | null;
  /** N7b: the trace shown (null or absent: the first visible one, as Histogram and Eye). */
  traceId?: string | null;
  /** F1: the frequency axis's scale (absent: linear), apart from the time plot's `yLeftScale` (specScale.ts). */
  freqScale?: 'linear' | 'log';
}

export type PlotThemeId =
  | 'mpl-default'
  | 'mpl-grid'
  | 'ieee-paper'
  | 'dark-scope'
  | 'seaborn-clean';

export type PlotThemeChoice = 'auto' | PlotThemeId;

export type LineStyle = 'solid' | 'dashed' | 'dotted' | 'dashdot';
export type MarkerShape = 'none' | 'circle' | 'square' | 'triangle' | 'diamond' | 'cross';
export type LegendPosition = 'upper-right' | 'upper-left' | 'lower-right' | 'lower-left' | 'outside-top' | 'none';
export type InteractionTool = 'cursors' | 'zoom' | 'pan' | 'marker' | 'textbox' | 'arrow' | 'span';
export type CursorSnapMode = 'free' | 'selected' | 'closest';
export type TickFormatMode = 'si' | 'si-ascii' | 'plain' | 'sci';
export type TickDirection = 'out' | 'in';
export type EyeRenderStyle = 'persistence' | 'uniform';
export type EyePaletteId = 'phosphor' | 'viridis' | 'thermal' | 'ice';
export type CurveFitModel = 'poly' | 'exp' | 'gaussian' | 'damped-sine' | 'power';
export type ProtocolKind = 'spi' | 'i2c' | 'uart' | 'can';

export interface SubplotConfig {
  yLeftLim?: [number, number] | null;
  yRightLim?: [number, number] | null;
  yLeftLabel?: string;
  yLeftScale?: 'linear' | 'log';
  heightWeight?: number;
}

export interface TraceConfig {
  id: string;
  datasetId: string;
  channelId: string;
  label: string;
  unit: string;
  visible: boolean;
  color: string;
  lineWidth: number;
  lineStyle: LineStyle;
  marker: MarkerShape;
  markerSize: number;
  opacity: number;
  /** Which vertical axis in its subplot: 'left' or 'right' (dual-Y). */
  yAxis: 'left' | 'right';
  /** Subplot index (0..3) when stacked subplots are enabled. */
  subplot: number;
  /** Optional expression if this is a derived calculator trace. */
  expression?: string;
  /** N4b: the dataset a formula with its own X (`xcorr`, `tf…`) was evaluated on (the trace's own dataset is its result). */
  formulaOn?: string;
  /** Optional digital display radix override. */
  radix?: 'hex' | 'dec' | 'bin';
  /** Non-destructive horizontal deskew X offset in X units. */
  xOffset?: number;
  /** Non-destructive vertical scale gain multiplier (default 1). */
  yGain?: number;
  /** Non-destructive vertical Y offset in Y units. */
  yOffset?: number;
  /** Optional companion trace ID for Fill-Between / PVT confidence envelope shading. */
  fillBetweenTraceId?: string | null;
  /** N2b: a stepped trace's runs as shown (lib/plotter/sweepView.ts); absent: every run, coloured by the first parameter. */
  sweepView?: SweepView;
}

/** What every holder of a trace knows: its config, kind and run label (the page's traces have no samples, P3c3b). */
export interface TraceInfo {
  config: TraceConfig;
  kind: 'analog' | 'digital';
  digital?: DigitalTrack;
  runLabel: string;
  /** N2a: the runs of the trace's stepped dataset (its `sweep`); absent for one plain run. */
  sweep?: SweepInfo;
}

/** A trace with its samples (the data core, exports, tests). */
export interface ResolvedTrace extends TraceInfo {
  /** Transformed times and values as float64: materialised on first read (`traceData.ts`). */
  readonly x: Float64Array;
  readonly y: Float64Array;
  /** The channel's time axis, values at their stored precision and the draw-time transform (P2c); absent on traces built from bare arrays. */
  axis?: TimeAxis;
  values?: Values;
  transform?: Transform;
}

export interface RefLineItem {
  id: string;
  orientation: 'h' | 'v';
  value: number;
  label: string;
  color: string;
  subplot: number;
  yAxis: 'left' | 'right';
}

export interface ShadedSpanItem {
  id: string;
  orientation: 'h' | 'v';
  min: number;
  max: number;
  label: string;
  color: string;
  subplot: number;
  /** Optional fill opacity (0..1, default 0.16). */
  opacity?: number;
  /** When true on a vertical span, dynamically shades the region between Cursor A and Cursor B. */
  followCursors?: boolean;
  /** Show/hide the span label on the plot (default true). */
  showLabel?: boolean;
}

export interface PlotMarker {
  id: string;
  x: number;
  y: number;
  traceId: string | null;
  label: string;
  color: string;
  subplot: number;
  yAxis: 'left' | 'right';
  /** Optional user-dragged pixel offset of the marker's callout textbox relative to the pin. */
  labelDx?: number;
  labelDy?: number;
  /** Show/hide the marker's callout textbox and leader line (default true). */
  showLabel?: boolean;
  /** The leader's look: dashed (true) or solid (false); absent: dashed when both offsets are set. */
  leaderDash?: boolean;
  /** Pin symbol shape (default diamond). */
  shape?: MarkerShape;
}

export interface PlotAnnotation {
  id: string;
  kind: 'textbox' | 'arrow';
  /** Anchor point in data coordinates (textbox position or arrow tip). */
  x: number;
  y: number;
  /** Tail / label position in data coordinates for arrows. */
  x2?: number;
  y2?: number;
  text: string;
  color: string;
  bgColor?: string;
  /** Optional textbox styling properties (edited in unified Properties inspector). */
  fontSize?: number;
  fontWeight?: 'normal' | 'bold';
  textAlign?: 'left' | 'center' | 'right';
  bgOpacity?: number;
  borderWidth?: number;
  padding?: number;
  subplot: number;
  yAxis: 'left' | 'right';
}

export interface EyeMaskConfig {
  enabled: boolean;
  marginX: number;
  marginY: number;
  /**
   * O2a: where the mask goes. Absent or `centre`: on `eyeCenterPhase` (else mid-UI), midway between the high and low
   * means, `marginX` of the UI and `marginY` of the amplitude. `opening`: in the measured opening (eyeOpening.ts),
   * `marginX` of its width and `marginY` of its height, or no mask (a `reason`) when there is none.
   */
  place?: 'centre' | 'opening';
}

export interface EyeConfig {
  uiPeriod: number;
  triggerOffset: number;
  uiSpan: number;
  threshold: number | null;
  renderStyle?: EyeRenderStyle;
  palette?: EyePaletteId;
  mask?: EyeMaskConfig;
  /** The trace folded into the eye; missing or not visible: the first visible trace (F15). */
  traceId?: string | null;
  /**
   * O2c: where `uiPeriod` (and the trigger offset and span with it) came from. Absent: never set, so the page measures
   * it when the eye opens on a trace; `period` / `half` / `bit`: measured on `uiTraceId` (a clock's median rising-edge
   * period or half of it; O2d: a data signal's bit time, bitTime.ts), measured again when the eye's trace changes;
   * `visitor`: typed, never overwritten. A saved figure without it or `uiTraceId` whose UI is not the default counts
   * as `visitor` (validateFigure.ts).
   */
  uiFrom?: EyeUiFrom;
  /**
   * O2c: the trace the UI was measured on. O2d: set without `uiFrom` when the measurement found no UI on that trace
   * (so it is not measured again and the fold is not held, eyeHold.ts).
   */
  uiTraceId?: string | null;
  /**
   * O2d: transient, only in the document the page hands the data core (never saved; `checkFigure` keeps it only for
   * the core's document): the UI is being measured, so the eye is drawn without folding the trace (eyeHold.ts).
   */
  hold?: boolean;
  /**
   * N5: more traces, each folded in a lane of its own beside the first (`traceId`), with its own UI, trigger offset and
   * span (measured per trace as the first's, O2c) and the figure's mask settings in its own opening. Absent or empty:
   * one eye (lib/plotter/modeTraces.ts).
   */
  lanes?: EyeLaneConfig[];
}

/** N5: an eye lane after the first: its trace and its own unit interval (the fields of `EyeConfig` it overrides). */
export interface EyeLaneConfig {
  traceId: string;
  uiPeriod: number;
  triggerOffset: number;
  uiSpan: number;
  uiFrom?: EyeUiFrom;
  uiTraceId?: string | null;
  /** Transient, the core's document only (as `EyeConfig.hold`): this lane's UI is being measured. */
  hold?: boolean;
}

export type EyeUiFrom = 'period' | 'half' | 'bit' | 'visitor';

export interface HistogramConfig {
  bins: number;
  density: boolean;
  showGaussianFit: boolean;
  /** The trace whose values are counted; missing or not visible: the first visible trace (F15). */
  traceId?: string | null;
  /**
   * N5: more traces counted on the same bins (the union of every chosen trace's range), drawn translucent over the
   * first with their mean and ±σ; absent or empty: one trace (lib/plotter/modeTraces.ts).
   */
  moreTraceIds?: string[];
}

export interface RegressionOverlayConfig {
  enabled: boolean;
  traceId: string | null;
  degree: 1 | 2 | 3;
  model?: CurveFitModel;
  showResiduals?: boolean;
}

export interface MiniFftConfig {
  enabled: boolean;
  window: 'full' | 'cursors';
  traceId?: string | null;
}

export interface ProtocolDecoderConfig {
  id: string;
  protocol: ProtocolKind;
  label: string;
  enabled: boolean;
  channels: Record<string, string>;
  baudRate?: number;
  threshold?: number;
  subplot?: number;
}

export interface ViewBookmark {
  id: string;
  name: string;
  xLim: [number, number] | null;
  yLeftLim: [number, number] | null;
  yRightLim: [number, number] | null;
  subplotYLimits?: Record<number, [number, number]> | null;
}

export interface FigureConfig {
  title: string;
  /**
   * FFT E1b: a paragraph drawn under the X axis label across the figure's width, in every export format
   * (scene/caption.ts; the layout makes room for it). Set by the FFT tool's figure export only; not stored with the
   * export setup.
   */
  caption?: string;
  xLabel: string;
  yLeftLabel: string;
  yRightLabel: string;
  mode: PlotMode;
  theme: PlotThemeChoice;
  xScale: 'linear' | 'log';
  yLeftScale: 'linear' | 'log';
  yRightScale: 'linear' | 'log';
  showGrid: boolean;
  showMinorGrid: boolean;
  showLegend: boolean;
  legendPos: LegendPosition;
  /** Optional user-dragged pixel offset for the legend box relative to its anchored position. */
  legendOffset?: { x: number; y: number } | null;
  /** Stacked subplot mode: 1 (single figure, optionally dual-Y) or auto/manual subplots. */
  subplotMode: 'single' | 'stacked';
  /** Per-subplot Y limits, labels, and draggable height weights. */
  subplotConfigs?: Record<number, SubplotConfig>;
  /** Auto-group distinct physical units (e.g. V vs A) onto left/right Y axes. */
  autoDualY: boolean;
  /** Aspect ratio (width / height) for export and canvas sizing. */
  aspectRatio: number;
  /** Custom X limits [min, max] or null for auto-fit. */
  xLim: [number, number] | null;
  /** Custom Left Y limits or null for auto-fit. */
  yLeftLim: [number, number] | null;
  /** Custom Right Y limits or null for auto-fit. */
  yRightLim: [number, number] | null;
  /** User-configured home X bounds restored on Reset View after zooming. */
  homeXLim?: [number | null, number | null] | null;
  /** User-configured home Left Y bounds restored on Reset View after zooming. */
  homeYLeftLim?: [number | null, number | null] | null;
  /** Individual axis title & tick label visibility toggles. */
  showXLabel?: boolean;
  showYLabel?: boolean;
  showXTicks?: boolean;
  showYTicks?: boolean;
  /** Tick number formatting mode per axis (SI µ, SI u, plain decimal, scientific). */
  xTickFormat?: TickFormatMode;
  yTickFormat?: TickFormatMode;
  /** Publication typography & spine controls. */
  fontSize?: number;
  tickDirection?: TickDirection;
  despine?: boolean;
  /** Optional linear display remapping [dispMin, dispMax] mapped onto the full X/Y data range. */
  xDisplayRange?: [number, number] | null;
  yDisplayRange?: [number, number] | null;
  /** Reference lines (axhline / axvline). */
  refLines: RefLineItem[];
  /** Shaded regions (axvspan / axhspan). */
  spans: ShadedSpanItem[];
  /** Persistent data markers pinned onto traces or coordinates. */
  markers: PlotMarker[];
  /** Canvas textboxes and callout arrows in data coordinates. */
  annotations: PlotAnnotation[];
  /** For X-Y mode: trace ID used as X source. */
  xyXTraceId: string | null;
  /** Eye diagram configuration. */
  eye: EyeConfig;
  /** Histogram configuration. */
  histogram: HistogramConfig;
  /** Regression trendline overlay. */
  regression: RegressionOverlayConfig;
  /** Whether to include A/B cursors in exported figures. */
  exportShowCursors: boolean;
  /** Epoch second of X = 0 when X is clock time (X4: a reader's timestamp column); the X ticks then show dates and times. */
  xTimeOrigin?: number | null;
  /** O4a: the X axis in clock time or in seconds from the origin (absent: clock time; `lib/plotter/clock.ts`). */
  xTimeAxis?: 'clock' | 'seconds';
  /** O4a: the dated datasets placed by their clock time (their origin − the figure's as X offset; absent: on). */
  xClockAlign?: boolean;
  /** O4b: the day marks (a dated line at every local midnight) on a clock axis (absent: shown; false: hidden). */
  xDayMarks?: boolean;
  /** Optional uniform vertical offset separating overlaid traces (waterfall mode). */
  waterfallOffset?: number;
  /** Optional live docked mini-FFT spectrum subplot. */
  miniFft?: MiniFftConfig;
  /** N7a: the spectrogram mode's settings (absent: `SPECTROGRAM_CONFIG_DEFAULTS`, spectrogram.ts). */
  spectrogram?: SpectrogramConfig;
  /** Optional digital protocol decoders (SPI, I2C, UART, CAN). */
  decoders?: ProtocolDecoderConfig[];
  /** Saved viewport bookmarks for rapid inspection. */
  bookmarks?: ViewBookmark[];
}

export interface PlotCursorItem {
  id: string;
  orientation: 'v' | 'h';
  value: number;
  label: string;
  color: string;
  /** Target analog subplot index (0..3) for horizontal cursors. */
  subplot?: number;
  /** Target Y-axis ('left' | 'right') for horizontal cursors. */
  yAxis?: 'left' | 'right';
}

export interface CursorState {
  enabled: boolean;
  a: number;
  b: number;
  aLabel?: string;
  bLabel?: string;
  aColor?: string;
  bColor?: string;
  snapMode?: CursorSnapMode;
  aTraceId?: string | null;
  bTraceId?: string | null;
  /** Lock ΔX spacing so dragging A or B moves both cursors together. */
  lockDeltaX?: boolean;
  /** Optional horizontal Y1/Y2 amplitude cursors. */
  yEnabled?: boolean;
  y1?: number;
  y2?: number;
  y1Label?: string;
  y2Label?: string;
  y1Color?: string;
  y2Color?: string;
  ySubplot?: number;
  y1Subplot?: number;
  y2Subplot?: number;
  y1Axis?: 'left' | 'right';
  y2Axis?: 'left' | 'right';
  /** User-added vertical (V) and horizontal (H) cursors placed with V/H hotkeys. */
  extraCursors?: PlotCursorItem[];
  /** N6: the Bode margins are shown (readouts, chips and the `bode-gm` / `bode-pm` cursors among `extraCursors`). */
  bodeMargins?: boolean;
  /** N3: with two or more analog lanes, each lane shows its values at A and B (default on; false hides them). */
  laneValues?: boolean;
}

export interface StatsResult {
  count: number;
  min: number;
  minX: number;
  max: number;
  maxX: number;
  peakToPeak: number;
  mean: number;
  median: number;
  std: number;
  variance: number;
  rms: number;
  acRms: number;
  crestFactorDb: number;
  skewness: number;
  kurtosis: number;
  q1: number;
  q3: number;
  iqr: number;
  p5: number;
  p95: number;
  integral: number;
  avgPower: number;
}

export interface RegressionResult {
  degree: 1 | 2 | 3;
  /** Coefficients [c0, c1, ...] where y = c0 + c1*x + c2*x^2 + ... */
  coeffs: number[];
  r2: number;
  rmse: number;
  equation: string;
}

export interface WaveformMeasurements {
  lowLevel: number;
  highLevel: number;
  amplitude: number;
  riseTime1090: number | null;
  riseTime2080: number | null;
  fallTime9010: number | null;
  fallTime8020: number | null;
  period: number | null;
  frequency: number | null;
  dutyCyclePct: number | null;
  highPulseWidth: number | null;
  lowPulseWidth: number | null;
  risingSlewRate: number | null;
  fallingSlewRate: number | null;
  overshootPct: number | null;
  undershootPct: number | null;
  settlingTime: number | null;
}

export interface EyeMetrics {
  eyeHeight: number;
  eyeWidth: number;
  eyeOpeningPct: number;
  jitterPP: number;
  crossingPct: number;
  highMean: number;
  lowMean: number;
  snrDb: number;
  uiCount: number;
  eyeCenterPhase?: number;
}

export interface PlotThemeTokens {
  id: PlotThemeId | 'high-contrast';
  name: string;
  bg: string;
  axesBg: string;
  fg: string;
  muted: string;
  spine: string;
  grid: string;
  minorGrid: string;
  legendBg: string;
  legendBorder: string;
  cursorA: string;
  cursorB: string;
  /** Selected and focused canvas items (outlines, handles, drafts). */
  select: string;
  fontFamily: string;
  palette: string[];
  /** The least contrast every trace colour is shown with on this canvas; colours below it are lightened or darkened (High Contrast: 7). */
  minTrace?: number;
}

/** The site's theme as the canvas needs it: false (Light), true (Dark) or 'hc' (High Contrast, its own plot theme, F40). */
export type SiteShade = boolean | 'hc';

/**
 * Default trace colours (D24, design.md §7): Okabe–Ito in its order with black last (it is the axes' ink), each the
 * light, dark or High Contrast variant of its slot. Light: darkened only as far as 3:1 on the canvas needs (orange,
 * sky blue, yellow, reddish purple); Dark: each slot at least as far from the canvas as its light variant (the blue
 * leans to violet so it stays apart from sky blue); High Contrast: 7:1 on black, with grey for the yellow (the focus
 * colour is yellow there) and white for black. A trace whose stored colour is a slot of one set is drawn with the
 * same slot of the current set (`traceStyle.ts`), so a workspace made in Light looks right in Dark and HC.
 */
export const DEFAULT_PALETTES = {
  light: ['#bb8100', '#4794c0', '#009e73', '#968e29', '#0072b2', '#d55e00', '#c2739f', '#000000'],
  dark: ['#e69f00', '#56b4e9', '#009e73', '#f0e442', '#5b8cff', '#d55e00', '#cc79a7', '#ffffff'],
  hc: ['#e69f00', '#56b4e9', '#29ae8a', '#b8b8b8', '#8fa8ff', '#df843c', '#d083ad', '#ffffff'],
} as const;

export const PLOT_THEMES: Record<PlotThemeId, PlotThemeTokens> = {
  'mpl-default': {
    id: 'mpl-default',
    name: 'Matplotlib Classic',
    bg: '#ffffff',
    axesBg: '#ffffff',
    fg: '#111827',
    muted: '#4b5563',
    spine: '#111827',
    grid: '#d1d5db',
    minorGrid: '#e5e7eb',
    legendBg: 'rgba(255,255,255,0.92)',
    legendBorder: '#cbd5e1',
    cursorA: '#dc2626',
    cursorB: '#2563eb',
    select: '#059669',
    fontFamily: '"DejaVu Sans", "Inter Variable", "Inter", system-ui, -apple-system, sans-serif',
    palette: ['#1f77b4', '#e4720d', '#2ca02c', '#d62728', '#9467bd', '#8c564b', '#d46fb6', '#14a1b0'],
  },
  'mpl-grid': {
    id: 'mpl-grid',
    name: 'Matplotlib Grid',
    bg: '#ffffff',
    axesBg: '#f8fafc',
    fg: '#0f172a',
    muted: '#475569',
    spine: '#334155',
    grid: '#cbd5e1',
    minorGrid: '#e2e8f0',
    legendBg: 'rgba(255,255,255,0.94)',
    legendBorder: '#cbd5e1',
    cursorA: '#e11d48',
    cursorB: '#0284c7',
    select: '#059669',
    fontFamily: '"DejaVu Sans", "Inter Variable", "Inter", system-ui, sans-serif',
    palette: [...DEFAULT_PALETTES.light],
  },
  'ieee-paper': {
    id: 'ieee-paper',
    name: 'Paper / IEEE',
    bg: '#ffffff',
    axesBg: '#ffffff',
    fg: '#000000',
    muted: '#374151',
    spine: '#000000',
    grid: '#d4d4d8',
    minorGrid: '#ececee',
    legendBg: 'rgba(255,255,255,0.96)',
    legendBorder: '#000000',
    cursorA: '#b91c1c',
    cursorB: '#1d4ed8',
    select: '#047857',
    fontFamily: '"Times New Roman", "STIX Two Text", Georgia, serif',
    palette: ['#000000', '#0072b2', '#d55e00', '#009e73', '#ca78a5', '#c28600', '#4a9ac8', '#4b5563'],
  },
  'dark-scope': {
    id: 'dark-scope',
    name: 'Dark Scope',
    bg: '#0b1018',
    axesBg: '#0f1722',
    fg: '#e5edf7',
    muted: '#94a3b8',
    spine: '#64748b',
    grid: '#1e293b',
    minorGrid: '#162032',
    legendBg: 'rgba(15,23,34,0.90)',
    legendBorder: '#334155',
    cursorA: '#fb7185',
    cursorB: '#38bdf8',
    select: '#34d399',
    fontFamily: '"JetBrains Mono Variable", "JetBrains Mono", "Inter Variable", "Inter", system-ui, sans-serif',
    palette: [...DEFAULT_PALETTES.dark],
  },
  'seaborn-clean': {
    id: 'seaborn-clean',
    name: 'Seaborn Clean',
    bg: '#ffffff',
    axesBg: '#eaeaf2',
    fg: '#1f2937',
    muted: '#4b5563',
    spine: '#ffffff',
    grid: '#ffffff',
    minorGrid: 'rgba(255,255,255,0.55)',
    legendBg: 'rgba(255,255,255,0.92)',
    legendBorder: '#d1d5db',
    cursorA: '#e11d48',
    cursorB: '#2563eb',
    select: '#047857',
    fontFamily: '"Inter Variable", "Inter", system-ui, -apple-system, sans-serif',
    palette: ['#4c72b0', '#be7146', '#4a935b', '#c44e52', '#8172b3', '#937860', '#b0709d', '#4e8da0'],
  },
};

/**
 * The canvas in the site's High Contrast theme (F40, design.md §2): black, white ink, 7:1 for text, traces and
 * cursors, the site's yellow focus colour for selected items. Not offered as a figure theme; every screen figure
 * uses it while the site is in High Contrast, and exports keep the figure's own theme.
 */
export const HC_PLOT_THEME: PlotThemeTokens = {
  id: 'high-contrast',
  name: 'High Contrast',
  bg: '#000000',
  axesBg: '#000000',
  fg: '#ffffff',
  muted: '#d4d4d4',
  spine: '#ffffff',
  grid: '#5c5c5c',
  minorGrid: '#333333',
  legendBg: 'rgba(0,0,0,0.94)',
  legendBorder: '#ffffff',
  cursorA: '#ff7a90',
  cursorB: '#4cc4ff',
  select: '#ffe600',
  fontFamily: '"Inter Variable", "Inter", system-ui, -apple-system, sans-serif',
  palette: [...DEFAULT_PALETTES.hc],
  minTrace: 7,
};

/** Format a number using clean SI / engineering prefixes or compact scientific notation. */
export function formatEng(value: number, unit = '', sig = 4): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs === 0) return unit ? `0 ${unit}` : '0';

  if (unit) {
    const prefixes: Array<[number, string]> = [
      [1e12, 'T'],
      [1e9, 'G'],
      [1e6, 'M'],
      [1e3, 'k'],
      [1, ''],
      [1e-3, 'm'],
      [1e-6, 'µ'],
      [1e-9, 'n'],
      [1e-12, 'p'],
      [1e-15, 'f'],
    ];
    // Do not SI-prefix %, deg, °C, bit, FS or any dB-family unit (dB, dBFS, dBc, dBm, dBV, dBµV, dB/Hz, dBFS/Hz, …):
    // −0.5 dBFS reads "-0.5 dBFS", not "-500 mdBFS".
    const skipPrefix = unit.startsWith('dB') || ['%', 'deg', '°', '°C', 'bit', 'FS'].includes(unit);
    if (!skipPrefix) {
      for (const [scale, pfx] of prefixes) {
        if (abs >= scale * 0.9999 && abs < scale * 1000) {
          const scaled = value / scale;
          return `${Number(scaled.toPrecision(sig))} ${pfx}${unit}`;
        }
      }
    }
  }

  if (abs >= 1e5 || abs < 1e-3) {
    return `${value.toExponential(Math.max(1, sig - 1))}${unit ? ` ${unit}` : ''}`;
  }
  return `${Number(value.toPrecision(sig))}${unit ? ` ${unit}` : ''}`;
}

/** Resolve 'auto' or explicit theme ID into concrete PlotThemeTokens. */
export function resolvePlotTheme(
  choice: PlotThemeChoice | undefined,
  isSiteDark: SiteShade = false
): PlotThemeTokens {
  if (isSiteDark === 'hc') return HC_PLOT_THEME;
  if (!choice || choice === 'auto') {
    return isSiteDark ? PLOT_THEMES['dark-scope'] : PLOT_THEMES['mpl-grid'];
  }
  return PLOT_THEMES[choice] ?? PLOT_THEMES['mpl-grid'];
}

/**
 * The colour picker's swatches (`ColorSwatchPicker`): the eight default slots first (D24, light set; drawn as the
 * dark or High Contrast slot on those canvases), then scope and accent colours. `key` names it (`plotter.swatch.*`).
 */
export const CURATED_SWATCHES: ReadonlyArray<{ hex: string; key: string }> = [
  ...DEFAULT_PALETTES.light.map((hex, i) => ({ hex, key: `plotter.swatch.${['orange', 'skyBlue', 'bluishGreen', 'yellow', 'blue', 'vermilion', 'reddishPurple', 'black'][i]}` })),
  { hex: '#0f766e', key: 'plotter.swatch.teal' },
  { hex: '#dc2626', key: 'plotter.swatch.crimson' },
  { hex: '#7c3aed', key: 'plotter.swatch.violet' },
  { hex: '#facc15', key: 'plotter.swatch.scopeYellow' },
  { hex: '#38bdf8', key: 'plotter.swatch.scopeCyan' },
  { hex: '#4ade80', key: 'plotter.swatch.scopeGreen' },
  { hex: '#fb7185', key: 'plotter.swatch.scopeRose' },
  { hex: '#64748b', key: 'plotter.swatch.slate' },
];

const ENG_INPUT_PREFIX: Record<string, number> = {
  f: 1e-15,
  p: 1e-12,
  n: 1e-9,
  u: 1e-6,
  'µ': 1e-6,
  'μ': 1e-6,
  m: 1e-3,
  k: 1e3,
  K: 1e3,
  M: 1e6,
  meg: 1e6,
  MEG: 1e6,
  G: 1e9,
  g: 1e9,
  T: 1e12,
  t: 1e12,
};

/**
 * Parse a user-entered engineering value such as "4.9 µs", "10kHz", "2.5m", "1e-6", or "-3.3 V".
 * Returns null if blank or unparseable.
 */
export function parseEngNumber(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const direct = Number(s);
  if (Number.isFinite(direct)) return direct;

  // Match number followed by optional SI prefix and optional trailing unit letters (e.g. "4.9 µs", "10kHz", "1.2meg")
  const m = s.match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*(meg|MEG|[fpnuµμmkKMGT])?(?:[a-zA-Z°Ω%]+)?$/);
  if (!m) return null;
  const base = Number.parseFloat(m[1]);
  if (!Number.isFinite(base)) return null;
  const pfx = m[2];
  if (!pfx) return base;
  const mult = ENG_INPUT_PREFIX[pfx];
  return mult ? base * mult : base;
}

