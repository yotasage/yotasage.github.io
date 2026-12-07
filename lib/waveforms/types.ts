/**
 * Universal client-side waveform & tabular dataset types.
 * Shared across the Plotter / Waveform Viewer and FFT hand-off.
 */

import type { SourceInfo } from './sourceInfo';
import type { SweepInfo } from './spiceSweep';

export type WaveformFormat =
  | 'csv'
  | 'tsv'
  | 'spice-raw'
  | 'vcd'
  | 'npy'
  | 'wav'
  | 'json'
  | 'touchstone'
  | 'preset'
  | 'rs-rtb'
  | 'raw-samples'
  | 'keysight-bin'
  | 'rigol-wfm'
  | 'tek-iq'
  | 'tek-r3f'
  | 'tek-wfm'
  | 'tek-isf'
  | 'lecroy-trc'
  | 'mat5'
  | 'mat73'
  | 'hdf5'
  | 'tdms'
  | 'parquet';

export interface DigitalTrack {
  /** Monotonic transition timestamps in seconds (or base X unit). */
  times: Float64Array;
  /** Value at each transition: '0'|'1'|'x'|'z' for 1-bit, binary string for buses. */
  values: string[];
  /** Bit width (1 for scalar logic, >1 for bus). */
  width: number;
  /** Hierarchical VCD scope path (e.g. 'tb.dut.spi'). */
  scope: string;
  /** Preferred display radix for multi-bit vectors. */
  radix: 'hex' | 'dec' | 'bin';
}

export interface WaveformChannel {
  id: string;
  name: string;
  /** Physical unit if detected (e.g. 'V', 'A', 'dB', 'deg', 's', 'Hz', 'bit'). */
  unit: string;
  /** Kind of channel: numeric analog series or digital logic track. */
  kind: 'analog' | 'digital';
  /** Numeric samples aligned with dataset.x (for analog channels; also step-projected for digital). */
  values: Float64Array;
  /** Native transition list for digital / VCD channels. */
  digital?: DigitalTrack;
  /** Optional hierarchical scope or group label (e.g. 'tb.dut' or 'Corner TT'). */
  group?: string;
}

export interface WaveformDataset {
  id: string;
  name: string;
  /** Run / corner tag for multi-run overlays (e.g. 'TT', 'FF', 'SS', or filename). */
  runLabel: string;
  format: WaveformFormat;
  /** Independent axis samples (e.g. time [s], frequency [Hz], sample index). */
  x: Float64Array;
  xName: string;
  xUnit: string;
  /** Whether X is naturally logarithmic (e.g. AC sweep or Touchstone frequency). */
  xLogDefault?: boolean;
  /** Epoch second of X = 0 when X was read from date-time fields (X4); the axis then shows dates and clock times. */
  timeOrigin?: number;
  /** What the reader knows about the file beyond its samples: reader, instrument, header fields (O1c). */
  sourceInfo?: SourceInfo;
  /** Estimated uniform sample rate in Hz, if uniform time-domain. */
  sampleRateHz?: number;
  channels: WaveformChannel[];
  /** N2a: the runs of a stepped record (X and channels hold every run end to end); absent for one plain run. */
  sweep?: SweepInfo;
  /** Human-readable parse notes / warnings (never raw stack traces). */
  warnings: string[];
}

export interface ParseOptions {
  /** Override decimal separator (auto-detected if omitted). */
  decimalComma?: boolean;
  /** Optional run label (defaults to file basename). */
  runLabel?: string;
  /** Optional dataset ID override. */
  id?: string;
}

/** Generate a clean short deterministic-safe ID for client-side datasets/channels. */
export function makeWaveformId(prefix: string, seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(36);
  const rand = Math.random().toString(36).slice(2, 6);
  return `${prefix}_${hex}_${rand}`;
}

/** Strip file extension to derive a concise run label. */
export function basenameNoExt(filename: string): string {
  const clean = filename.replace(/^.*[\\/]/, '');
  const dot = clean.lastIndexOf('.');
  return dot > 0 ? clean.slice(0, dot) : clean || 'dataset';
}

/**
 * Infer a physical unit from a channel or header name.
 * Examples: "V(out)" -> "V", "I(vdd)" -> "A", "Gain [dB]" -> "dB", "time (s)" -> "s".
 */
export function inferUnitFromName(rawName: string): { cleanName: string; unit: string } {
  const trimmed = rawName.trim();

  // Explicit bracketed or parenthesized unit at end: "Voltage [V]" or "Time (ms)"
  const bracketMatch = trimmed.match(/^(.*?)\s*[\[(]\s*([a-zA-Z%°Ωµμ/0-9^-]{1,12})\s*[\])]\s*$/);
  if (bracketMatch) {
    const base = bracketMatch[1].trim();
    const u = bracketMatch[2].trim();
    // Guard against SPICE node syntax like V(out), I(vdd), P(R1)
    if (base.length > 1 && !/^[viVpP]$/.test(base)) {
      return { cleanName: base, unit: u };
    }
  }

  // Oscilloscope CSV headers (Rohde & Schwarz RTB2000 and others): "in s", "C2 in V", "Math1 in dBV".
  const inMatch = trimmed.match(/^(.*?)\s*\bin\s+([a-zA-Z%°Ωµμ/0-9^]{1,8})$/);
  if (inMatch && (inMatch[1] === '' || /^[A-Za-z][\w.:-]{0,31}$/.test(inMatch[1]))) {
    const u = inMatch[2];
    return { cleanName: inMatch[1] || (u === 's' ? 'Time' : 'X'), unit: u };
  }

  // SPICE-style prefixes: V(node), I(branch), P(dev)
  if (/^[vV]\(.+\)$/.test(trimmed)) return { cleanName: trimmed, unit: 'V' };
  if (/^[iI]\(.+\)$/.test(trimmed)) return { cleanName: trimmed, unit: 'A' };
  if (/^[pP]\(.+\)$/.test(trimmed)) return { cleanName: trimmed, unit: 'W' };

  const lower = trimmed.toLowerCase();
  if (lower === 'time' || lower === 't' || lower.startsWith('time_')) {
    return { cleanName: trimmed, unit: 's' };
  }
  if (lower === 'freq' || lower === 'frequency' || lower === 'f') {
    return { cleanName: trimmed, unit: 'Hz' };
  }
  if (lower.includes('phase') || lower.endsWith('_deg') || lower.endsWith('deg')) {
    return { cleanName: trimmed, unit: 'deg' };
  }
  if (lower.endsWith('_db') || lower.includes('(db)') || lower.includes('gain')) {
    return { cleanName: trimmed, unit: 'dB' };
  }
  if (lower.startsWith('v_') || lower.startsWith('volt') || lower === 'v') {
    return { cleanName: trimmed, unit: 'V' };
  }
  if (lower.startsWith('i_') || lower.startsWith('curr') || lower === 'i') {
    return { cleanName: trimmed, unit: 'A' };
  }
  return { cleanName: trimmed, unit: '' };
}

/** Estimate sample rate if x is strictly increasing and reasonably uniform. */
export function estimateSampleRate(x: Float64Array, xUnit: string): number | undefined {
  if (x.length < 3) return undefined;
  const u = xUnit.toLowerCase();
  if (u && u !== 's' && u !== 'sec' && u !== 'seconds' && u !== 'ms' && u !== 'us' && u !== 'µs' && u !== 'ns') {
    return undefined;
  }
  let scale = 1;
  if (u === 'ms') scale = 1e-3;
  else if (u === 'us' || u === 'µs') scale = 1e-6;
  else if (u === 'ns') scale = 1e-9;

  const nCheck = Math.min(x.length - 1, 200);
  let sum = 0;
  let minDt = Infinity;
  let maxDt = -Infinity;
  for (let i = 0; i < nCheck; i++) {
    const dt = (x[i + 1] - x[i]) * scale;
    if (!(dt > 0)) return undefined;
    sum += dt;
    if (dt < minDt) minDt = dt;
    if (dt > maxDt) maxDt = dt;
  }
  const meanDt = sum / nCheck;
  if (!(meanDt > 0)) return undefined;
  // Allow slight SPICE variable-step jitter up to 3x while still giving an average fs
  if (maxDt / minDt > 50) return 1 / meanDt;
  return 1 / meanDt;
}
