/**
 * Declarative configuration, measurement, statistics, and rendering types
 * for the Plotter & Waveform Viewer (/plotter/main).
 */

import { DigitalTrack } from '../waveforms/types';
import type { TimeAxis, Values } from './data/timeAxis';
import type { Transform } from './data/draw';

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
  | 'digital';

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
}

/** What every holder of a trace knows: its config, kind and run label (the page's traces have no samples, P3c3b). */
export interface TraceInfo {
  config: TraceConfig;
  kind: 'analog' | 'digital';
  digital?: DigitalTrack;
  runLabel: string;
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
}

export interface HistogramConfig {
  bins: number;
  density: boolean;
  showGaussianFit: boolean;
  /** The trace whose values are counted; missing or not visible: the first visible trace (F15). */
  traceId?: string | null;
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
  /** Optional uniform vertical offset separating overlaid traces (waterfall mode). */
  waterfallOffset?: number;
  /** Optional live docked mini-FFT spectrum subplot. */
  miniFft?: MiniFftConfig;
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
  id: PlotThemeId;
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
  fontFamily: string;
  palette: string[];
}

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
    fontFamily: '"DejaVu Sans", "Inter Variable", "Inter", system-ui, -apple-system, sans-serif',
    palette: ['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd', '#8c564b', '#e377c2', '#17becf'],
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
    fontFamily: '"DejaVu Sans", "Inter Variable", "Inter", system-ui, sans-serif',
    palette: ['#0f766e', '#d97706', '#2563eb', '#dc2626', '#7c3aed', '#0891b2', '#65a30d', '#be185d'],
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
    fontFamily: '"Times New Roman", "STIX Two Text", Georgia, serif',
    palette: ['#000000', '#0072b2', '#d55e00', '#009e73', '#cc79a7', '#e69f00', '#56b4e9', '#4b5563'],
  },
  'dark-scope': {
    id: 'dark-scope',
    name: 'Dark Scope',
    bg: '#0b1018',
    axesBg: '#0f1722',
    fg: '#e5edf7',
    muted: '#94a3b8',
    spine: '#475569',
    grid: '#1e293b',
    minorGrid: '#162032',
    legendBg: 'rgba(15,23,34,0.90)',
    legendBorder: '#334155',
    cursorA: '#fb7185',
    cursorB: '#38bdf8',
    fontFamily: '"JetBrains Mono Variable", "JetBrains Mono", "Inter Variable", "Inter", system-ui, sans-serif',
    palette: ['#facc15', '#38bdf8', '#4ade80', '#fb7185', '#c084fc', '#fb923c', '#2dd4bf', '#f472b6'],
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
    fontFamily: '"Inter Variable", "Inter", system-ui, -apple-system, sans-serif',
    palette: ['#4c72b0', '#dd8452', '#55a868', '#c44e52', '#8172b3', '#937860', '#da8bc3', '#64b5cd'],
  },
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
    // Do not SI-prefix dB, %, deg, °C, bit
    const skipPrefix = ['dB', '%', 'deg', '°', '°C', 'bit', 'FS'].includes(unit);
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
  isSiteDark = false
): PlotThemeTokens {
  if (!choice || choice === 'auto') {
    return isSiteDark ? PLOT_THEMES['dark-scope'] : PLOT_THEMES['mpl-grid'];
  }
  return PLOT_THEMES[choice] ?? PLOT_THEMES['mpl-grid'];
}

/** Curated Okabe-Ito & Tol color-blind-safe + high-contrast scope swatches. */
export const CURATED_SWATCHES: ReadonlyArray<{ hex: string; label: string }> = [
  { hex: '#0072b2', label: 'Okabe Blue' },
  { hex: '#d55e00', label: 'Vermilion' },
  { hex: '#009e73', label: 'Bluish Green' },
  { hex: '#cc79a7', label: 'Reddish Purple' },
  { hex: '#e69f00', label: 'Orange' },
  { hex: '#56b4e9', label: 'Sky Blue' },
  { hex: '#0f766e', label: 'Teal' },
  { hex: '#dc2626', label: 'Crimson' },
  { hex: '#7c3aed', label: 'Violet' },
  { hex: '#facc15', label: 'Scope Yellow' },
  { hex: '#38bdf8', label: 'Scope Cyan' },
  { hex: '#4ade80', label: 'Scope Green' },
  { hex: '#fb7185', label: 'Scope Rose' },
  { hex: '#64748b', label: 'Slate' },
  { hex: '#111827', label: 'Ink Black' },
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

