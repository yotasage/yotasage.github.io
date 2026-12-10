// Core types for the FFT / Spectrum Analyzer engine, plot specs, and exports.

import type { WindowKind as DspWindowKind, WindowParams } from '../dsp/windows';
import type { WindowFacts } from '../dsp/windowFacts';
import type { WaveformFormat } from '../waveforms/types';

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
/** D6: dBFS, dBV and dBm on the amplitude scale (a tone's peak bin reads its level) or the noise scale (power per bin,
 * ENBW corrected); ASD and NSD are always the noise scale. */
export type SpectrumScale = 'tone' | 'noise';

export type PlotTabId = 'spectrum' | 'time' | 'harmonics' | 'window' | 'intnoise';

/** The matplotlib looks the plot and its exports may take (the plotter's mpl-default, mpl-grid and dark-scope themes,
 * lib/fft/plot/figureParts.ts `plotStyle`; U2a-3b). */
export type FigureStyleId = 'mpl-default' | 'mpl-grid' | 'mpl-dark';

/** The plot style chosen on the toolbar (U2a-3a): 'auto' follows the site theme on the page and draws the exports in
 * MPL Grid; a look draws the page and the exports in the plotter's matching theme (lib/fft/plot/figureParts.ts `plotStyle`). */
export type PlotThemeId = 'auto' | FigureStyleId;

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
  /** The reader's format (A3: every file is read by lib/waveforms); 'preset' for the built-in signals. */
  format: WaveformFormat;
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
  /** A3: what the opener left out or found while reading, as word keys (`fft.data.note.<key>`) with their values. */
  readNotes?: ReadNote[];
  /** X2a: the file's size in bytes and its fingerprint (lib/fft/data/fingerprint.ts), set by the worker's read. */
  bytes?: number;
  fp?: string;
}

/** A3: one note of a read (lib/fft/data/open.ts), shown under the file list. */
export interface ReadNote {
  key: 'firstRun' | 'digital' | 'columns' | 'cells' | 'frequency' | 'skipped';
  params: Record<string, string | number>;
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
  /** A3 (E26): the samples the record's span asks for; more than `resampledSamples` when the byte budget cut it (C14). */
  wantedSamples?: number;
  /** A3 (D14): the anti-alias low-pass applied before a grid coarser than the median sample step (C15), else null. */
  antiAlias?: { factor: number; taps: number; passHz: number; stopHz: number; attenDb: number } | null;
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

/** The IEEE 1057 4-parameter sine fit of the record (D10), x ≈ A·cos(2π f0 t + φ) + offset. */
export interface SineFitInfo {
  freqHz: number;
  /** Cycles in the fitted samples. */
  cycles: number;
  amplitude: number;
  offset: number;
  /** Phase at the first fitted sample (rad), of A·cos(2π f0 t + φ). */
  phaseRad: number;
  /** SINAD from the residual's mean square (dB). */
  sinadDb: number;
  iterations: number;
  converged: boolean;
  /** Samples fitted: the analysed record, or its first 2^20 samples in Welch mode. */
  samples: number;
}

/** Why the window is the one used: typed, or chosen by Auto (D8). */
export interface WindowReason {
  id: 'fixed' | 'auto-coherent' | 'auto-kaiser';
  /** auto-coherent: the rectangular window's leakage (dBc, total) and how far it is under the noise (dB). */
  leakageDbc?: number;
  marginDb?: number;
  /** auto-kaiser: the window's highest sidelobe (dB, negative), 10 dB under the noise floor. */
  sidelobeDb?: number;
}

/** The conditions a result was measured under (shown with the numbers and written into exports). */
export interface AnalysisConditions {
  estimator: EstimatorKind;
  /** Transform length: the record (DFT, CZT) or a Welch segment. */
  transformN: number;
  recordN: number;
  segments: number;
  overlap: number;
  window: ResolvedWindowKind;
  kaiserBeta: number | null;
  windowReason: WindowReason;
  enbwBins: number;
  /** Degrees of freedom of a bin: 2 for one DFT, 2·K_eff for Welch. */
  dof: number;
  bandHz: [number, number];
  /** Harmonics H2…H counted; MATLAB's thd and snr count 6 including the fundamental. */
  harmonics: number;
  noiseFill: boolean;
  floor: {
    /** Noise floor per bin (unit², median of the unclaimed bins ÷ c(ν)). */
    perBin: number;
    /** Fewer unclaimed bins than 64·ENBW: the floor's ±1 dB is not met. */
    fewBins: boolean;
    /** Spur threshold over the local floor (D11) and its false-alarm probability per record. */
    spurFactor: number;
    falseAlarm: number;
  };
  tone: {
    estimator: 'sine-fit-4' | 'fit-tone-bin' | 'integer-bin';
    /** D7: coherent by the rectangular window's leakage under 1 % of the noise, by the offset within 3σ, or not. */
    coherentBy: 'leakage' | 'offset' | null;
    /** Offset from the nearest bin (bins), its standard deviation, and the rectangular window's leakage (dBc). */
    deltaBins: number;
    sigmaDeltaBins: number;
    leakageDbc: number;
    fitConverged: boolean | null;
    fitIterations: number;
    fitSamples: number;
    /** The typed f0 picked only the starting bin (E12). */
    hintStart: boolean;
  };
}

/** The leakage a window leaves in the noise bins and the SNR limit it sets (notes-A2a §4). */
export interface LeakageLimit {
  /** Leakage power in the unclaimed bins (unit²). */
  power: number;
  /** The SNR the window can show at most (dB): 10·log10(P_s·M_U/(L_u·M)). */
  limitDb: number;
  fires: boolean;
}

/** Noise accounting (D9) and SFDR details. */
export interface NoiseAccount {
  floorPerBin: number;
  fillDensity: number;
  noisePower: number;
  bandBins: number;
  unclaimedBins: number;
  claimedBins: number;
  thdIncludesNoise: boolean;
  /** SNR over 250 dB: "> 250 dB (no noise in the record)". */
  snrCapped: boolean;
  /** No component above the noise: SFDR is a lower bound from the largest unclaimed bin. */
  sfdrBound: boolean;
  sfdrPeakBinDbc: number;
}

export interface HarmonicInfo {
  order: number;
  /** Two tones (D45): the product m·f1 + n·f2 (f1 the lower tone; m or n negative for a difference), its name
   * ("2f1 − f2"); dBc then to the weaker tone. Absent on one tone. */
  m?: number;
  n?: number;
  label?: string;
  idealFreqHz: number;
  foldedFreqHz: number;
  nyquistZone: number;
  bin: number;
  power: number;
  dbc: number;
  dbfs: number | null;
  /** "the fundamental", "DC", "H2", "tone 2", "at DC" or "at Nyquist" when it is left out of THD (E15). */
  overlappedWith: string | null;
  /** Summed into THD and SINAD. */
  counted: boolean;
  /** Its region power is under the noise: shown as "≤ X dBc", still summed (THD then includes noise). */
  underNoise: boolean;
  leftOut: 'overlap' | 'dc' | 'nyquist' | 'band' | null;
  /** Its bins (D8). */
  bins: [number, number];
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
  /** Its bins (D8) and its peak bin's level (dBc against the tone's peak bin). */
  bins: [number, number];
  peakBinDbc: number;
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
  /**
   * U6a-1 (P41): the page's words for what `label`, `formatted`, `unit` and `secondary` say in English (those stay as
   * they are for the exports): keys `fft.m.*` of lib/ui/i18n/fftResults.ts with their numbers already formatted. A
   * part left out reads the same in every language (symbols, units, numbers).
   */
  words?: MetricWords;
}

/** A words key with its parameters (U6a-1). */
export interface MetricPhrase {
  key: string;
  params?: Record<string, string>;
}

/** A metric's words for the page (U6a-1); the `sub` parts are joined with " · " as `secondary`'s are. */
export interface MetricWords {
  label?: MetricPhrase;
  formatted?: MetricPhrase;
  unit?: MetricPhrase;
  sub?: MetricPhrase[];
}

export type CheckLevel = 'info' | 'warn' | 'error';

/** The setting that fixes what a check found, for the page to offer as a button. */
export type CheckAction =
  | 'window-auto'
  | 'coherent-setup'
  | 'harmonics-count'
  | 'full-scale'
  | 'two-tone'
  | 'resample'
  | 'record-clean';

export interface CheckResult {
  id: string;
  level: CheckLevel;
  params: Record<string, number | string>;
  /** A stable name (C10: 'leakage-limited'). */
  name?: string;
  action?: CheckAction;
  /** The sentence's key when it is not `fft.checks.<id>` (U7g: C1 on a Welch estimate, `fft.checks.C1seg`). */
  words?: string;
}

/** The zoom FFT's points in every Y unit (the DFT's normalisation, E8) and the range it used. */
export interface CztView {
  freqs: Float64Array;
  dbfs: Float64Array;
  dbv: Float64Array;
  dbm: Float64Array;
  asd: Float64Array;
  nsdDbfsHz: Float64Array;
  f1: number;
  f2: number;
  points: number;
  /** The typed range reached past fs/2 and was cut there (check C13). */
  cut: boolean;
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
  /** The window's ENBW (bins) and 10·log10 of it: dbfs, dbv and dbm (amplitude scale) are that much above P[k]. */
  enbwBins: number;
  toneDb: number;
  /** Noise scale, per bin (unit²): the ideal quantiser and mean floors. */
  idealFloorDbfs: number | null;
  meanNoiseBinDbfs: number | null;
  meanNoiseBinDbv: number;
  logMeanBiasDb: number;
  /**
   * P1a (D13, E33): the bins counted as noise, the dBm reference (Ω) and the input gain squared. `power`, this mask and
   * the scalars are what a result carries; freqs, every unit and the cumulative noise are made from them when read
   * (lib/fft/dsp/spectrum.ts `spectrumFromWire`).
   */
  noiseMask: Uint8Array;
  rRef: number;
  gainSq: number;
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
  /** What the numbers were measured under (D7–D11). */
  conditions: AnalysisConditions;
  sineFit: SineFitInfo | null;
  leakage: LeakageLimit;
  noise: NoiseAccount;
  /** Zoom FFT / CZT spectrum when estimator === 'czt'. */
  cztView?: CztView;
  computeMs: number;
}
