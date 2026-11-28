// Core types for the browser-side engineering Stimulus Generator (/stimulus/main).

export type StimulusKind = 'multitone' | 'prbs' | 'ramp';

export interface ToneSpec {
  id: string;
  enabled: boolean;
  /** Frequency in Hz (or exact bin-derived frequency when coherentSnap is active). */
  freqHz: number;
  /** Exact integer cycle count Ncyc when coherentSnap is enabled. */
  cycles: number;
  /** Peak amplitude in Volts. */
  amplitude: number;
  /** Initial phase in degrees. */
  phaseDeg: number;
}

export interface MultiToneConfig {
  coherentSnap: boolean;
  tones: ToneSpec[];
}

export type PrbsOrder = 7 | 9 | 11 | 15 | 23 | 31;
export type PrbsEdgeShape = 'linear' | 'cosine';

export interface PrbsConfig {
  order: PrbsOrder;
  /** Symbol / bit rate in bits per second (Hz). */
  bitRateHz: number;
  /** Logic 0 voltage level (V). */
  vLow: number;
  /** Logic 1 voltage level (V). */
  vHigh: number;
  /** Rise and fall edge transition time (seconds). 0 = ideal instantaneous step. */
  edgeTimeSec: number;
  edgeShape: PrbsEdgeShape;
  /** Non-zero initial LFSR state. */
  seed: number;
  /** Invert output polarity (ITU-T O.150 inverted PRBS). */
  invert: boolean;
}

export type RampMode = 'linear-up' | 'linear-down' | 'triangle' | 'sawtooth' | 'staircase';

export interface RampConfig {
  mode: RampMode;
  vStart: number;
  vEnd: number;
  /** Number of ramp cycles over the active (non-dwell) span. */
  cycles: number;
  /** Triangle rising-edge symmetry fraction (0.05..0.95, 0.5 = symmetric). */
  symmetry: number;
  /** Discrete step levels when mode === 'staircase'. */
  steps: number;
  /** Flat dwell percentage at start of capture (0..40%). */
  holdStartPct: number;
  /** Flat dwell percentage at end of capture (0..40%). */
  holdEndPct: number;
}

export type NoiseType = 'white' | 'pink' | 'uniform';
export type NoiseSpecMode = 'rms' | 'snr' | 'nsd';
export type JitterTimeAxisMode = 'uniform' | 'perturbed';

export interface ImpairmentConfig {
  rngSeed: number;
  noiseEnabled: boolean;
  noiseType: NoiseType;
  noiseSpecMode: NoiseSpecMode;
  /** Meaning depends on noiseSpecMode: Vrms, SNR in dB, or V/sqrt(Hz). */
  noiseValue: number;
  jitterEnabled: boolean;
  /** Random Gaussian RMS jitter in seconds. */
  rjRmsSec: number;
  /** Periodic sinusoidal jitter peak amplitude in seconds. */
  pjAmpSec: number;
  /** Periodic sinusoidal jitter modulation frequency in Hz. */
  pjFreqHz: number;
  /** Uniform timestamps (models ADC aperture jitter) vs perturbed timestamps (source PWL jitter). */
  jitterTimeAxis: JitterTimeAxisMode;
  /** Optional rail clamping. */
  clipEnabled: boolean;
  clipMin: number;
  clipMax: number;
  /** Optional DAC/ADC quantization bits (0 = off / float64, 4..24 = quantized). */
  quantizeBits: number;
  /** Full-scale peak-to-peak span used when quantizeBits > 0 (defaults to auto signal span if <= 0). */
  quantizeFsVpp: number;
  /** Normalize waveform linearly between normalizeMin and normalizeMax. */
  normalizeEnabled: boolean;
  normalizeMin: number;
  normalizeMax: number;
  /** Snap every sample to exact integer steps (ideal for DAC input codes). */
  integerStepsEnabled: boolean;
}

export interface StimulusConfig {
  kind: StimulusKind;
  /** Sample rate in Hz. */
  fs: number;
  /** Total number of generated samples. */
  nSamples: number;
  /** Start time offset in seconds. */
  tStart: number;
  /** Global DC offset in Volts. */
  dcOffset: number;
  multitone: MultiToneConfig;
  prbs: PrbsConfig;
  ramp: RampConfig;
  impairments: ImpairmentConfig;
}

export type BitEncoding = 'unsigned' | 'twos-complement' | 'offset-binary';
export type BitOrder = 'lsb-first' | 'msb-first';
export type StreamExportMode = 'single' | 'bit-split';

export interface StimulusStats {
  nSamples: number;
  fs: number;
  durationSec: number;
  dtSec: number;
  dfHz: number;
  nyquistHz: number;
  min: number;
  max: number;
  vpp: number;
  mean: number;
  rms: number;
  acRms: number;
  crestFactorRatio: number;
  crestFactorDb: number;
  /** Measured SNR (dB) comparing clean ideal waveform vs impaired waveform, null when no impairments active. */
  measuredSnrDb: number | null;
  /** Theoretical jitter-limited SNR (dB) for multi-tone signals, null if inapplicable. */
  jitterSnrTheoryDb: number | null;
  /** Effective RMS noise voltage applied (Vrms). */
  appliedNoiseRms: number;
  /** Number of samples clamped by clipMin/clipMax. */
  clippedCount: number;
  /** Coherent bin summary for multi-tone. */
  coherentStatus: 'coherent' | 'non-coherent' | 'na';
  /** Active samples per bit for PRBS, null otherwise. */
  samplesPerBit: number | null;
  /** Sequence period in bits (2^n - 1) for PRBS, null otherwise. */
  prbsPeriodBits: number | null;
  /** True when all output samples lie on exact integer steps. */
  isInteger: boolean;
  /** Minimum bit width needed to represent the rounded integer range. */
  requiredBits: number;
  /** Suggested binary coding based on whether the range includes negative values. */
  suggestedEncoding: 'unsigned' | 'twos-complement';
}

export interface SpectrumPreview {
  freqs: Float64Array;
  magDb: Float64Array;
  peakFreqHz: number;
  peakDb: number;
  window: 'rect' | 'hann';
}

export interface GeneratedStimulus {
  time: Float64Array;
  values: Float64Array;
  idealValues: Float64Array;
  stats: StimulusStats;
  /** Compact piecewise-linear vertices for clean PRBS/ramp SPICE export, when applicable. */
  pwlCorners: { time: Float64Array; values: Float64Array } | null;
}

export type ExportFormatId = 'spice' | 'csv' | 'npy' | 'wav';

export interface SpiceExportOptions {
  style: 'file' | 'inline' | 'repeat';
  sourceName: string;
  posNode: string;
  negNode: string;
  precision: number;
  notation: 'sci' | 'spice';
  compactCorners: boolean;
}

export interface CsvExportOptions {
  includeTime: boolean;
  delimiter: ',' | ';' | '\t';
  includeHeader: boolean;
  includeMetadata: boolean;
  precision: number;
}

export type NpyDtype = 'f8' | 'f4' | 'i4' | 'i2' | 'u1';

export interface NpyExportOptions {
  dtype: NpyDtype;
  layout: '1d' | '2d';
}

export interface BitStreamOptions {
  mode: StreamExportMode;
  /** 'auto' uses minimum required bit width from waveform range, or explicit 1..24. */
  bitWidth: 'auto' | number;
  encoding: BitEncoding;
  bitOrder: BitOrder;
  /** Logic 0 level (V) for SPICE PWL and voltage-mode CSV/NumPy exports. */
  vLow: number;
  /** Logic 1 level (V) for SPICE PWL and voltage-mode CSV/NumPy exports. */
  vHigh: number;
  /** Transition edge time (seconds) for per-bit SPICE PWL exports. */
  edgeTimeSec: number;
  /** Name prefix for bit pins/columns (e.g., 'b' -> b0..b5, or 'D' -> D0..D5). */
  bitPrefix: string;
  /** Include integer code column alongside bit streams in CSV export. */
  includeCodeColumn: boolean;
  /** Emit 0/1 logic levels or vLow/vHigh voltages in CSV/NumPy bit-split exports. */
  outputUnits: 'bits' | 'volts';
}

export interface WavExportOptions {
  bitDepth: 16 | 24 | 32;
  scaling: 'peak' | 'fullscale';
  /** Full-scale peak amplitude (V) mapped to ±1.0 when scaling === 'fullscale'. */
  fullScalePeakV: number;
  /** Sample rate written into WAV header (defaults to stimulus fs clamped to valid uint32 range). */
  overrideSampleRateHz: number | null;
}

export interface StimulusPreset {
  id: string;
  tag: string;
  config: StimulusConfig;
}
