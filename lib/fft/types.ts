// Core types for the FFT / Spectrum Analyzer engine, plot specs, and exports.

import type { WindowKind as DspWindowKind, WindowParams } from '../dsp/windows';
import type { WindowFacts } from '../dsp/windowFacts';

export type { WindowFacts, WindowParams };

/** The windows the engine makes (lib/dsp/windows.ts). */
export type ResolvedWindowKind = DspWindowKind;
/** A window choice: one of them, or Auto (the analysis picks one). */
export type WindowKind = 'auto' | ResolvedWindowKind;

export interface WindowMetrics {
  kind: ResolvedWindowKind;
  coherentGain: number;
  enbwBins: number;
  s1: number;
  s2: number;
  highestSidelobeDb: number;
  scallopingLossDb: number;
  mainLobeHalfWidth: number;
  /** Time-domain window shape: sample index n (0..N-1) and the exact w[n], at most 1024 evenly spaced samples. */
  shapeX: number[];
  shapeY: number[];
}

export type EstimatorKind = 'dft' | 'welch' | 'czt';

/** Where the fundamental's DFT bins fall on the window's response. */
export interface WindowToneView {
  /** The tone's position in bins of the window length (fractional). */
  binPos: number;
  /** Nearest integer bin, round(binPos), and delta = binPos - nearestBin (-0.5..0.5). */
  nearestBin: number;
  delta: number;
  /** The spectrum's peak bin (AnalysisResult.tone.bin), whose level the "Window at f0" curve is placed on. */
  peakBin: number;
  /** True when binPos was fitted to the peak bin and its larger neighbour with the exact response; else tone.refinedFreqHz. */
  fitted: boolean;
  /** Markers: k = -16..16 (index k + 16), offset u = k - delta from the tone, exact |W(u)| in dB (0 dB at u = 0). */
  markerU: Float64Array;
  markerDb: Float64Array;
  /** Dense curve around the tone: u = m/16 - delta for m = -256..256, so every 16th point is a marker. */
  overlayU: Float64Array;
  overlayDb: Float64Array;
}

/** DFT and CZT: the FFT span as the transform sees it. */
export interface WindowSpanView {
  startIdx: number;
  n: number;
  startT: number;
  endT: number;
  /** The record as analysed (non-finite samples as 0), min-max decimated to <= 1 800 points. */
  rawT: Float64Array;
  rawY: Float64Array;
  /** x[n] w[n], min-max decimated to <= 1 800 points, with w at the same samples. */
  t: Float64Array;
  xw: Float64Array;
  w: Float64Array;
  /** max |x| over the span (scales the +-w envelope). */
  peakAbs: number;
  decimated: boolean;
}

/** Welch: where each segment lies and the window drawn over it. */
export interface WelchSegmentsView {
  segLen: number;
  hop: number;
  /** Overlap in use, 1 - hop / segLen. */
  overlap: number;
  count: number;
  /** Per segment: first sample (index into the full signal) and the times of its first and last sample. */
  startIdx: Float64Array;
  startT: Float64Array;
  endT: Float64Array;
  /** The segment window at <= 256 evenly spaced samples: position 0..1 along the segment and w. */
  shapeU: Float64Array;
  shapeW: Float64Array;
  /** max |x| over the record. */
  peakAbs: number;
  detrend: 'none' | 'mean' | 'linear';
}

export interface WindowView {
  kind: ResolvedWindowKind;
  params: WindowParams;
  estimator: EstimatorKind;
  /** Window length: N (DFT, CZT) or the Welch segment length L. */
  length: number;
  fs: number;
  /** fs / length. */
  binHz: number;
  facts: WindowFacts;
  enbwHz: number;
  /** Overlap correlation at the Welch overlap in use (fraction), null for DFT and CZT. */
  overlapInUse: number | null;
  /** Exact |W(u)| in dB over u = -16..16 bins in steps of 1/16, 0 dB at u = 0. */
  response: { u: Float64Array; db: Float64Array };
  tone: WindowToneView | null;
  span: WindowSpanView | null;
  welch: WelchSegmentsView | null;
}

export type SignalKind = 'single' | 'diff' | 'cm';

export type SignalUnit = 'V' | 'A' | 'code' | 'none';

export type YAxisUnit = 'dBFS' | 'dBV' | 'dBm' | 'asd' | 'nsd';

export type PlotTabId = 'spectrum' | 'time' | 'harmonics' | 'window' | 'intnoise';

export type PlotThemeId = 'mpl-default' | 'mpl-grid' | 'mpl-dark';

export interface ColumnInfo {
  index: number;
  name: string;
  unit?: string;
  kind: 'float' | 'int' | 'text';
  min: number;
  max: number;
  nonFiniteCount: number;
  isMonotonic: boolean;
}

export interface ParsedDataset {
  id: string;
  name: string;
  format: 'csv' | 'npy' | 'wav' | 'spice-raw' | 'preset' | 'scope';
  rows: number;
  columns: ColumnInfo[];
  data: Float64Array[];
  defaultTimeCol: number | null;
  defaultSigACol: number;
  defaultSigBCol: number | null;
  defaultKind: SignalKind;
  defaultFs: number | null;
  defaultFullScale: number | null;
  defaultBits: number | null;
  defaultBand: [number, number] | null;
  defaultInterleaveChannels?: number;
  defaultTwoTone?: boolean;
  delimiter?: string;
  notes?: string;
}

export interface SignalDef {
  kind: SignalKind;
  timeCol: number | null;
  colA: number;
  colB: number | null;
  gain: number;
  offset: number;
  unit: SignalUnit;
}

export interface TimeGrid {
  kind: 'uniform' | 'gaps' | 'nonuniform' | 'none';
  fs: number | null;
  dtMin: number;
  dtMax: number;
  dtMedian: number;
  relSpread: number;
  gapCount: number;
}

export interface ResampleReport {
  applied: boolean;
  method: 'linear' | 'cubic';
  targetFs: number;
  errorBoundRms: number;
  errorBoundDbBelowSig: number;
  originalSamples: number;
  resampledSamples: number;
}

export interface Conventions {
  harmonicsCount: number;
  snrExcludesHarmonics: boolean;
  thdNegativeDb: boolean;
  enobFsCorrection: boolean;
  noiseBinCompensation: boolean;
  coherenceTol: number;
  refImpedanceOhm: number;
  dcBinsOverride: number | null;
  signalBinsOverride: number | null;
}

export interface Setup {
  fs: number;
  start: number;
  n: number;
  window: WindowKind;
  windowParams: WindowParams;
  estimator: EstimatorKind;
  welchSegments: number;
  welchOverlap: number; // 0..0.9
  welchDetrend: 'none' | 'mean' | 'linear';
  cztF1: number | null;
  cztF2: number | null;
  cztPoints: number;
  fullScale: number | null;
  bits: number | null;
  f0Hint: number | null;
  band: [number, number] | null;
  inputGain: number; // for input-referred noise
  powerWatts: number | null; // for Walden / Schreier FoM
  interleaveChannels: number; // 1 = single channel, >1 = interleaved
  twoToneMode: boolean;
  resampleMethod: 'linear' | 'cubic';
  resampleFs: number | null;
  conventions: Conventions;
}

export interface ToneInfo {
  bin: number;
  freqHz: number;
  refinedFreqHz: number;
  cycles: number;
  isIntegerCycles: boolean;
  isCoprime: boolean;
  isCoherent: boolean;
  power: number;
  peakAmplitude: number;
  rmsAmplitude: number;
  dbfs: number | null;
  dbv: number;
  dbm: number;
  freqErrBins: number;
}

export interface HarmonicInfo {
  order: number;
  idealFreqHz: number;
  foldedFreqHz: number;
  nyquistZone: number;
  bin: number;
  power: number;
  dbc: number;
  dbfs: number | null;
  overlappedWith: string | null;
}

export interface SpurInfo {
  bin: number;
  freqHz: number;
  power: number;
  dbc: number;
  dbfs: number | null;
  isHarmonic: boolean;
  harmonicOrder: number | null;
  label: string;
}

export interface InterleaveSpur {
  kind: 'offset' | 'gain-timing';
  channelHarmonic: number;
  freqHz: number;
  bin: number;
  dbc: number;
  dbfs: number | null;
}

export interface ImToneInfo {
  label: string;
  order: 2 | 3;
  freqHz: number;
  bin: number;
  dbc: number;
}

export interface BinSets {
  dcEnd: number;
  signalBins: [number, number];
  bandStartBin: number;
  bandEndBin: number;
  harmonicBins: { order: number; start: number; end: number }[];
  noiseBinCount: number;
  totalBandBins: number;
}

export type MetricGroup = 'fundamental' | 'distortion' | 'noise' | 'combined' | 'spurs' | 'stats';

export interface MetricValue {
  id: string;
  group: MetricGroup;
  label: string;
  value: number | null;
  formatted: string;
  unit: string;
  convention: string;
  formulaTex: string;
  description: string;
  referenceKey?: string;
  secondary?: string;
}

export type CheckLevel = 'info' | 'warn' | 'error';

export interface CheckResult {
  id: string;
  level: CheckLevel;
  params: Record<string, number | string>;
}

export interface SpectrumView {
  freqs: Float64Array;
  power: Float64Array; // P[k] in unit^2 (rms)
  dbfs: Float64Array;
  dbv: Float64Array;
  dbm: Float64Array;
  asd: Float64Array; // unit / sqrt(Hz)
  nsdDbfsHz: Float64Array;
  cumulativeNoiseRms: Float64Array;
  df: number;
  nyquist: number;
  pfs: number | null;
  idealFloorDbfs: number | null;
  meanNoiseBinDbfs: number | null;
  meanNoiseBinDbv: number;
  logMeanBiasDb: number;
}

export interface SignalStats {
  count: number;
  mean: number;
  rms: number;
  acRms: number;
  min: number;
  max: number;
  peakToPeak: number;
  crestFactorDb: number;
  clippedCount: number;
  clippedPercent: number;
  nonFiniteCount: number;
  parsevalRelError: number;
}

export interface AnalysisResult {
  datasetName: string;
  signalLabel: string;
  unit: SignalUnit;
  setup: Setup;
  resolvedWindow: ResolvedWindowKind;
  windowMetrics: WindowMetrics;
  timeGrid: TimeGrid;
  resample: ResampleReport | null;
  tone: ToneInfo;
  secondTone: ToneInfo | null;
  bins: BinSets;
  harmonics: HarmonicInfo[];
  worstSpur: SpurInfo | null;
  worstNonHarmonicSpur: SpurInfo | null;
  topSpurs: SpurInfo[];
  imTones: ImToneInfo[];
  interleaveSpurs: InterleaveSpur[];
  stats: SignalStats;
  metrics: MetricValue[];
  checks: CheckResult[];
  spectrum: SpectrumView;
  /** Time-domain waveform excerpt for plotting (decimated if very large). */
  timePlot: {
    t: Float64Array;
    y: Float64Array;
    cm: Float64Array | null;
    activeStartT: number;
    activeEndT: number;
    fullCount: number;
  };
  /** The window in use: figures, exact response, tone-bin offsets and time overlays (FW1). */
  windowView?: WindowView;
  /** Zoom FFT / CZT spectrum when estimator === 'czt'. */
  cztView?: {
    freqs: Float64Array;
    db: Float64Array;
  };
  computeMs: number;
}
