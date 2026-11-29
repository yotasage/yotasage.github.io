/**
 * Declarative configuration, measurement, statistics, and rendering types
 * for the Plotter & Waveform Viewer (/plotter/main).
 */

import { DigitalTrack } from '../waveforms/types';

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

export type LineStyle = 'solid' | 'dashed' | 'dotted' | 'dashdot';
export type MarkerShape = 'none' | 'circle' | 'square' | 'triangle' | 'diamond' | 'cross';
export type LegendPosition = 'upper-right' | 'upper-left' | 'lower-right' | 'lower-left' | 'outside-top' | 'none';
export type InteractionTool = 'cursors' | 'zoom' | 'pan' | 'marker' | 'textbox' | 'arrow';
export type CursorSnapMode = 'free' | 'selected' | 'closest';
export type TickFormatMode = 'si' | 'si-ascii' | 'plain' | 'sci';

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
}

export interface ResolvedTrace {
  config: TraceConfig;
  x: Float64Array;
  y: Float64Array;
  kind: 'analog' | 'digital';
  digital?: DigitalTrack;
  runLabel: string;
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

export interface EyeConfig {
  /** Symbol period (1 UI) in X units (e.g. 1e-10 s for 10 Gbps). */
  uiPeriod: number;
  /** Trigger / phase offset in X units. */
  triggerOffset: number;
  /** Number of UIs shown horizontally (usually 2). */
  uiSpan: number;
  /** Decision threshold for eye opening measurement (auto mid if null). */
  threshold: number | null;
}

export interface HistogramConfig {
  bins: number;
  density: boolean;
  showGaussianFit: boolean;
}

export interface RegressionOverlayConfig {
  enabled: boolean;
  traceId: string | null;
  degree: 1 | 2 | 3;
}

export interface FigureConfig {
  title: string;
  xLabel: string;
  yLeftLabel: string;
  yRightLabel: string;
  mode: PlotMode;
  theme: PlotThemeId;
  xScale: 'linear' | 'log';
  yLeftScale: 'linear' | 'log';
  yRightScale: 'linear' | 'log';
  showGrid: boolean;
  showMinorGrid: boolean;
  showLegend: boolean;
  legendPos: LegendPosition;
  /** Stacked subplot mode: 1 (single figure, optionally dual-Y) or auto/manual subplots. */
  subplotMode: 'single' | 'stacked';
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
}

export interface CursorState {
  enabled: boolean;
  a: number;
  b: number;
  snapMode?: CursorSnapMode;
  aTraceId?: string | null;
  bTraceId?: string | null;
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
    fontFamily: '"DejaVu Sans", "Inter", system-ui, -apple-system, sans-serif',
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
    fontFamily: '"DejaVu Sans", "Inter", system-ui, sans-serif',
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
    fontFamily: '"JetBrains Mono", "Inter", system-ui, sans-serif',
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
    fontFamily: '"Inter", system-ui, -apple-system, sans-serif',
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
