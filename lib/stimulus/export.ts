// Zero-dependency exporters for SPICE PWL, CSV, NumPy .npy (v1.0), and uncompressed WAV
// (16-bit PCM, 24-bit PCM, and 32-bit IEEE Float), including integer code exports and
// parallel per-bit DAC data stream splitting (b0..b_{W-1}).

import { buildBitPwlCorners, extractBitStreams, type ExtractedBitStreams } from './bitstream';
import type {
  BitStreamOptions,
  CsvExportOptions,
  GeneratedStimulus,
  NpyDtype,
  NpyExportOptions,
  SpiceExportOptions,
  StimulusConfig,
  WavExportOptions,
} from './types';

const SPICE_PREFIXES: readonly [number, string][] = [
  [1e12, 'T'],
  [1e9, 'G'],
  [1e6, 'meg'],
  [1e3, 'k'],
  [1, ''],
  [1e-3, 'm'],
  [1e-6, 'u'],
  [1e-9, 'n'],
  [1e-12, 'p'],
  [1e-15, 'f'],
];

/** Formats a finite number using either standard scientific or SPICE engineering suffix notation. */
export function formatSpiceNumber(val: number, precision: number, notation: 'sci' | 'spice'): string {
  if (!Number.isFinite(val)) return '0';
  if (val === 0) return '0';
  const p = Math.max(4, Math.min(14, Math.round(precision)));
  if (notation === 'sci') {
    return val.toExponential(p - 1);
  }
  const abs = Math.abs(val);
  for (const [scale, suffix] of SPICE_PREFIXES) {
    if (abs >= scale * 0.999999999 || scale === 1e-15) {
      const scaled = val / scale;
      const numStr = Number(scaled.toPrecision(p)).toString();
      return `${numStr}${suffix}`;
    }
  }
  return val.toExponential(p - 1);
}

/** Formats a finite float cleanly for CSV export, preserving exact integer representation when applicable. */
function formatCsvNumber(val: number, precision: number, preferInteger = false): string {
  if (!Number.isFinite(val)) return '0';
  if (val === 0) return '0';
  if (preferInteger && Math.abs(val - Math.round(val)) < 1e-9) {
    const r = Math.round(val);
    return String(r === 0 ? 0 : r);
  }
  const p = Math.max(4, Math.min(15, Math.round(precision)));
  return Number(val.toPrecision(p)).toString();
}

function formatPwlCard(
  srcName: string,
  posNode: string,
  negNode: string,
  timeArr: Float64Array,
  valArr: Float64Array,
  style: SpiceExportOptions['style'],
  precision: number,
  notation: SpiceExportOptions['notation'],
  maxRows?: number,
): string[] {
  const totalPoints = timeArr.length;
  const limit = maxRows !== undefined ? Math.min(totalPoints, maxRows) : totalPoints;
  const lines: string[] = [];

  if (style === 'inline') {
    lines.push(`${srcName} ${posNode} ${negNode} PWL(`);
    for (let i = 0; i < limit; i++) {
      lines.push(
        `+ ${formatSpiceNumber(timeArr[i], precision, notation)} ${formatSpiceNumber(valArr[i], precision, notation)}`,
      );
    }
    if (limit < totalPoints) lines.push(`* ... ${totalPoints - limit} more points ...`);
    lines.push(')');
  } else if (style === 'repeat') {
    lines.push(`${srcName} ${posNode} ${negNode} PWL repeat forever (`);
    for (let i = 0; i < limit; i++) {
      lines.push(
        `+ ${formatSpiceNumber(timeArr[i], precision, notation)} ${formatSpiceNumber(valArr[i], precision, notation)}`,
      );
    }
    if (limit < totalPoints) lines.push(`* ... ${totalPoints - limit} more points ...`);
    lines.push('+ ) endrepeat');
  } else {
    for (let i = 0; i < limit; i++) {
      lines.push(
        `${formatSpiceNumber(timeArr[i], precision, notation)} ${formatSpiceNumber(valArr[i], precision, notation)}`,
      );
    }
    if (limit < totalPoints) lines.push(`* ... ${totalPoints - limit} more points ...`);
  }
  return lines;
}

/**
 * Exports the stimulus as single-stream SPICE PWL text:
 * - 'file': plain two-column `time value` pairs for `V1 n+ n- PWL file="stimulus.pwl"`
 * - 'inline': complete `Vstim pos neg PWL(\n+ t0 v0\n...)` source card
 * - 'repeat': LTspice/ngspice `Vstim pos neg PWL repeat forever (\n+ t0 v0\n...) endrepeat`
 */
export function exportSpicePwl(
  gen: GeneratedStimulus,
  options: SpiceExportOptions,
  maxPreviewRows?: number,
): { text: string; pointCount: number; usedCompactCorners: boolean } {
  const useCorners = Boolean(options.compactCorners && gen.pwlCorners);
  const timeArr = useCorners && gen.pwlCorners ? gen.pwlCorners.time : gen.time;
  const valArr = useCorners && gen.pwlCorners ? gen.pwlCorners.values : gen.values;

  const p = Math.max(4, Math.min(14, Math.round(options.precision)));
  const srcName = (options.sourceName.trim() || 'Vstim').replace(/\s+/g, '_');
  const posNode = (options.posNode.trim() || 'in').replace(/\s+/g, '_');
  const negNode = (options.negNode.trim() || '0').replace(/\s+/g, '_');

  const lines = formatPwlCard(
    srcName,
    posNode,
    negNode,
    timeArr,
    valArr,
    options.style,
    p,
    options.notation,
    maxPreviewRows,
  );

  return {
    text: `${lines.join('\n')}\n`,
    pointCount: timeArr.length,
    usedCompactCorners: useCorners,
  };
}

/**
 * Exports an integer-stepped stimulus split into parallel SPICE PWL sources (one voltage source per bit pin),
 * ready to `.include` into LTspice, ngspice, HSPICE, or Spectre to drive parallel DAC inputs.
 */
export function exportBitSplitSpicePwl(
  gen: GeneratedStimulus,
  spiceOptions: SpiceExportOptions,
  bitOptions: BitStreamOptions,
  maxPreviewPointsPerBit?: number,
): {
  text: string;
  extracted: ExtractedBitStreams;
  totalPoints: number;
  perBitPoints: number[];
} {
  const extracted = extractBitStreams(gen.values, bitOptions);
  const p = Math.max(4, Math.min(14, Math.round(spiceOptions.precision)));
  const negNode = (spiceOptions.negNode.trim() || '0').replace(/\s+/g, '_');
  const cardStyle: SpiceExportOptions['style'] =
    spiceOptions.style === 'repeat' ? 'repeat' : 'inline';

  const lines: string[] = [
    `* Parallel ${extracted.bitWidth}-bit DAC stimulus (${extracted.encoding}, ${extracted.bitOrder})`,
    `* Logic levels: Vlow=${bitOptions.vLow}V, Vhigh=${bitOptions.vHigh}V, edge=${formatSpiceNumber(bitOptions.edgeTimeSec, 4, 'spice')}s`,
    `* fs=${gen.stats.fs} Hz, samples=${gen.stats.nSamples}`,
  ];

  let totalPoints = 0;
  const perBitPoints: number[] = [];

  for (const ch of extracted.channels) {
    const corners = buildBitPwlCorners(
      gen.time,
      ch.bits,
      bitOptions.vLow,
      bitOptions.vHigh,
      bitOptions.edgeTimeSec,
    );
    totalPoints += corners.time.length;
    perBitPoints.push(corners.time.length);

    lines.push(`* Bit ${ch.bitIndex} (${ch.name}): ${ch.transitions} transitions, ${corners.time.length} PWL corners`);
    const cardLines = formatPwlCard(
      `V${ch.name}`,
      ch.name,
      negNode,
      corners.time,
      corners.values,
      cardStyle,
      p,
      spiceOptions.notation,
      maxPreviewPointsPerBit,
    );
    lines.push(...cardLines);
    lines.push('');
  }

  return {
    text: `${lines.join('\n').trimEnd()}\n`,
    extracted,
    totalPoints,
    perBitPoints,
  };
}

/**
 * Exports a single bit channel (`bitIndex`) as a standalone SPICE PWL file or card.
 */
export function exportSingleBitSpicePwl(
  gen: GeneratedStimulus,
  bitIndex: number,
  spiceOptions: SpiceExportOptions,
  bitOptions: BitStreamOptions,
): { text: string; name: string; pointCount: number } {
  const extracted = extractBitStreams(gen.values, bitOptions);
  const ch = extracted.channels.find((c) => c.bitIndex === bitIndex) ?? extracted.channels[0];
  const corners = buildBitPwlCorners(
    gen.time,
    ch.bits,
    bitOptions.vLow,
    bitOptions.vHigh,
    bitOptions.edgeTimeSec,
  );
  const p = Math.max(4, Math.min(14, Math.round(spiceOptions.precision)));
  const negNode = (spiceOptions.negNode.trim() || '0').replace(/\s+/g, '_');

  const lines = formatPwlCard(
    `V${ch.name}`,
    ch.name,
    negNode,
    corners.time,
    corners.values,
    spiceOptions.style,
    p,
    spiceOptions.notation,
  );

  return {
    text: `${lines.join('\n')}\n`,
    name: ch.name,
    pointCount: corners.time.length,
  };
}

/** Exports the stimulus as single-stream delimited CSV/TSV text compatible with Excel, Python, MATLAB, and /fft/main. */
export function exportCsv(
  gen: GeneratedStimulus,
  config: StimulusConfig,
  options: CsvExportOptions,
  maxPreviewRows?: number,
): string {
  const n = gen.values.length;
  const limit = maxPreviewRows !== undefined ? Math.min(n, maxPreviewRows) : n;
  const d = options.delimiter;
  const isInt = gen.stats.isInteger;
  const lines: string[] = [];

  if (options.includeMetadata) {
    lines.push(`# Stimulus Generator (${config.kind})`);
    lines.push(
      `# fs_Hz=${gen.stats.fs}, samples=${gen.stats.nSamples}, tStart_s=${config.tStart}${isInt ? `, integer_range=[${Math.round(gen.stats.min)},${Math.round(gen.stats.max)}]` : ''}`,
    );
  }
  if (options.includeHeader) {
    const valCol = isInt ? 'code' : 'value_v';
    lines.push(options.includeTime ? `time_s${d}${valCol}` : valCol);
  }
  for (let i = 0; i < limit; i++) {
    const vStr = formatCsvNumber(gen.values[i], options.precision, isInt);
    if (options.includeTime) {
      const tStr = formatCsvNumber(gen.time[i], options.precision, false);
      lines.push(`${tStr}${d}${vStr}`);
    } else {
      lines.push(vStr);
    }
  }
  if (limit < n) {
    lines.push(`# ... ${n - limit} more rows ...`);
  }
  return `${lines.join('\n')}\n`;
}

/**
 * Exports a multi-column CSV with one data stream column per bit (plus optional time_s and integer code columns).
 */
export function exportBitSplitCsv(
  gen: GeneratedStimulus,
  config: StimulusConfig,
  csvOptions: CsvExportOptions,
  bitOptions: BitStreamOptions,
  maxPreviewRows?: number,
): { text: string; extracted: ExtractedBitStreams } {
  const extracted = extractBitStreams(gen.values, bitOptions);
  const n = gen.values.length;
  const limit = maxPreviewRows !== undefined ? Math.min(n, maxPreviewRows) : n;
  const d = csvOptions.delimiter;
  const vLowStr = formatCsvNumber(bitOptions.vLow, csvOptions.precision, false);
  const vHighStr = formatCsvNumber(bitOptions.vHigh, csvOptions.precision, false);
  const useVolts = bitOptions.outputUnits === 'volts';
  const lines: string[] = [];

  if (csvOptions.includeMetadata) {
    lines.push(`# Stimulus Generator (${config.kind}) — Parallel ${extracted.bitWidth}-bit Streams`);
    lines.push(
      `# fs_Hz=${gen.stats.fs}, samples=${gen.stats.nSamples}, encoding=${extracted.encoding}, order=${extracted.bitOrder}, units=${bitOptions.outputUnits}`,
    );
  }
  if (csvOptions.includeHeader) {
    const cols: string[] = [];
    if (csvOptions.includeTime) cols.push('time_s');
    if (bitOptions.includeCodeColumn) cols.push('code');
    for (const ch of extracted.channels) cols.push(ch.name);
    lines.push(cols.join(d));
  }

  for (let i = 0; i < limit; i++) {
    const row: string[] = [];
    if (csvOptions.includeTime) row.push(formatCsvNumber(gen.time[i], csvOptions.precision, false));
    if (bitOptions.includeCodeColumn) row.push(String(extracted.codes[i]));
    for (const ch of extracted.channels) {
      const b = ch.bits[i];
      row.push(useVolts ? (b === 1 ? vHighStr : vLowStr) : String(b));
    }
    lines.push(row.join(d));
  }

  if (limit < n) {
    lines.push(`# ... ${n - limit} more rows ...`);
  }

  return { text: `${lines.join('\n')}\n`, extracted };
}

/** Exports a single bit channel (`bitIndex`) as a standalone CSV file. */
export function exportSingleBitCsv(
  gen: GeneratedStimulus,
  config: StimulusConfig,
  bitIndex: number,
  csvOptions: CsvExportOptions,
  bitOptions: BitStreamOptions,
): { text: string; name: string } {
  const extracted = extractBitStreams(gen.values, bitOptions);
  const ch = extracted.channels.find((c) => c.bitIndex === bitIndex) ?? extracted.channels[0];
  const n = gen.values.length;
  const d = csvOptions.delimiter;
  const vLowStr = formatCsvNumber(bitOptions.vLow, csvOptions.precision, false);
  const vHighStr = formatCsvNumber(bitOptions.vHigh, csvOptions.precision, false);
  const useVolts = bitOptions.outputUnits === 'volts';
  const lines: string[] = [];

  if (csvOptions.includeMetadata) {
    lines.push(`# Stimulus Generator (${config.kind}) — Bit ${ch.bitIndex} (${ch.name})`);
    lines.push(`# fs_Hz=${gen.stats.fs}, samples=${gen.stats.nSamples}, encoding=${extracted.encoding}`);
  }
  if (csvOptions.includeHeader) {
    lines.push(csvOptions.includeTime ? `time_s${d}${ch.name}` : ch.name);
  }
  for (let i = 0; i < n; i++) {
    const valStr = useVolts ? (ch.bits[i] === 1 ? vHighStr : vLowStr) : String(ch.bits[i]);
    if (csvOptions.includeTime) {
      lines.push(`${formatCsvNumber(gen.time[i], csvOptions.precision, false)}${d}${valStr}`);
    } else {
      lines.push(valStr);
    }
  }
  return { text: `${lines.join('\n')}\n`, name: ch.name };
}

function npyDescrAndBytes(dtype: NpyDtype): { descr: string; itemBytes: number; isInt: boolean } {
  switch (dtype) {
    case 'f4':
      return { descr: '<f4', itemBytes: 4, isInt: false };
    case 'i4':
      return { descr: '<i4', itemBytes: 4, isInt: true };
    case 'i2':
      return { descr: '<i2', itemBytes: 2, isInt: true };
    case 'u1':
      return { descr: '|u1', itemBytes: 1, isInt: true };
    case 'f8':
    default:
      return { descr: '<f8', itemBytes: 8, isInt: false };
  }
}

function allocateNpyBuffer(
  descr: string,
  shape: readonly number[],
  itemBytes: number,
): { bytes: Uint8Array; view: DataView; dataOffset: number } {
  const shapeStr = shape.length === 1 ? `(${shape[0]},)` : `(${shape.join(', ')})`;
  const dictPrefix = `{'descr': '${descr}', 'fortran_order': False, 'shape': ${shapeStr}, }`;
  const preambleBase = 10 + dictPrefix.length + 1;
  const padSpaces = (64 - (preambleBase % 64)) % 64;
  const headerStr = `${dictPrefix}${' '.repeat(padSpaces)}\n`;
  const headerLen = headerStr.length;
  const dataOffset = 10 + headerLen;
  const totalElements = shape.reduce((a, b) => a * b, 1);

  const buffer = new ArrayBuffer(dataOffset + totalElements * itemBytes);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  bytes[0] = 0x93;
  bytes[1] = 0x4e; // N
  bytes[2] = 0x55; // U
  bytes[3] = 0x4d; // M
  bytes[4] = 0x50; // P
  bytes[5] = 0x59; // Y
  bytes[6] = 1;
  bytes[7] = 0;
  view.setUint16(8, headerLen, true);

  for (let i = 0; i < headerLen; i++) {
    bytes[10 + i] = headerStr.charCodeAt(i) & 0xff;
  }

  return { bytes, view, dataOffset };
}

/**
 * Exports a strict NumPy .npy v1.0 binary file (little-endian C-contiguous, 64-byte aligned header).
 * Layout:
 * - '1d': shape (N,) containing sample voltages or integer codes (f8, f4, i4, i2, u1)
 * - '2d': shape (N, 2) containing [time_s, value_v] rows (float dtypes only; integer dtypes use 1D)
 */
export function exportNpy(gen: GeneratedStimulus, options: NpyExportOptions): Uint8Array {
  const n = gen.values.length;
  const { descr, itemBytes, isInt } = npyDescrAndBytes(options.dtype);
  const cols = !isInt && options.layout === '2d' ? 2 : 1;
  const shape = cols === 2 ? [n, 2] : [n];
  const { bytes, view, dataOffset } = allocateNpyBuffer(descr, shape, itemBytes);

  let pos = dataOffset;
  if (options.dtype === 'f8') {
    if (cols === 2) {
      for (let i = 0; i < n; i++) {
        view.setFloat64(pos, gen.time[i], true);
        pos += 8;
        view.setFloat64(pos, gen.values[i], true);
        pos += 8;
      }
    } else {
      for (let i = 0; i < n; i++) {
        view.setFloat64(pos, gen.values[i], true);
        pos += 8;
      }
    }
  } else if (options.dtype === 'f4') {
    if (cols === 2) {
      for (let i = 0; i < n; i++) {
        view.setFloat32(pos, gen.time[i], true);
        pos += 4;
        view.setFloat32(pos, gen.values[i], true);
        pos += 4;
      }
    } else {
      for (let i = 0; i < n; i++) {
        view.setFloat32(pos, gen.values[i], true);
        pos += 4;
      }
    }
  } else if (options.dtype === 'i4') {
    for (let i = 0; i < n; i++) {
      const v = Math.max(-2147483648, Math.min(2147483647, Math.round(gen.values[i])));
      view.setInt32(pos, v, true);
      pos += 4;
    }
  } else if (options.dtype === 'i2') {
    for (let i = 0; i < n; i++) {
      const v = Math.max(-32768, Math.min(32767, Math.round(gen.values[i])));
      view.setInt16(pos, v, true);
      pos += 2;
    }
  } else {
    // u1 (uint8)
    for (let i = 0; i < n; i++) {
      const v = Math.max(0, Math.min(255, Math.round(gen.values[i])));
      bytes[pos++] = v;
    }
  }

  return bytes;
}

/**
 * Exports a 2D NumPy .npy binary array of shape (N, W) where each column is a parallel bit stream
 * (`|u1` uint8 0/1 bits when outputUnits === 'bits', or `<f4`/`<f8` logic voltages when outputUnits === 'volts').
 */
export function exportBitSplitNpy(
  gen: GeneratedStimulus,
  npyOptions: NpyExportOptions,
  bitOptions: BitStreamOptions,
): { bytes: Uint8Array; extracted: ExtractedBitStreams; dtypeDescr: string; shape: [number, number] } {
  const extracted = extractBitStreams(gen.values, bitOptions);
  const n = gen.values.length;
  const w = extracted.channels.length;
  const useVolts = bitOptions.outputUnits === 'volts';
  const effDtype: NpyDtype = useVolts ? (npyOptions.dtype === 'f4' ? 'f4' : 'f8') : 'u1';
  const { descr, itemBytes } = npyDescrAndBytes(effDtype);

  const { bytes, view, dataOffset } = allocateNpyBuffer(descr, [n, w], itemBytes);
  let pos = dataOffset;

  if (!useVolts) {
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < w; c++) {
        bytes[pos++] = extracted.channels[c].bits[i];
      }
    }
  } else if (effDtype === 'f4') {
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < w; c++) {
        view.setFloat32(pos, extracted.channels[c].bits[i] === 1 ? bitOptions.vHigh : bitOptions.vLow, true);
        pos += 4;
      }
    }
  } else {
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < w; c++) {
        view.setFloat64(pos, extracted.channels[c].bits[i] === 1 ? bitOptions.vHigh : bitOptions.vLow, true);
        pos += 8;
      }
    }
  }

  return { bytes, extracted, dtypeDescr: descr, shape: [n, w] };
}

/** Exports a single bit channel (`bitIndex`) as a 1D NumPy .npy binary array of shape (N,). */
export function exportSingleBitNpy(
  gen: GeneratedStimulus,
  bitIndex: number,
  npyOptions: NpyExportOptions,
  bitOptions: BitStreamOptions,
): { bytes: Uint8Array; name: string; dtypeDescr: string } {
  const extracted = extractBitStreams(gen.values, bitOptions);
  const ch = extracted.channels.find((c) => c.bitIndex === bitIndex) ?? extracted.channels[0];
  const n = gen.values.length;
  const useVolts = bitOptions.outputUnits === 'volts';
  const effDtype: NpyDtype = useVolts ? (npyOptions.dtype === 'f4' ? 'f4' : 'f8') : 'u1';
  const { descr, itemBytes } = npyDescrAndBytes(effDtype);

  const { bytes, view, dataOffset } = allocateNpyBuffer(descr, [n], itemBytes);
  let pos = dataOffset;

  if (!useVolts) {
    for (let i = 0; i < n; i++) {
      bytes[pos++] = ch.bits[i];
    }
  } else if (effDtype === 'f4') {
    for (let i = 0; i < n; i++) {
      view.setFloat32(pos, ch.bits[i] === 1 ? bitOptions.vHigh : bitOptions.vLow, true);
      pos += 4;
    }
  } else {
    for (let i = 0; i < n; i++) {
      view.setFloat64(pos, ch.bits[i] === 1 ? bitOptions.vHigh : bitOptions.vLow, true);
      pos += 8;
    }
  }

  return { bytes, name: ch.name, dtypeDescr: descr };
}

/** Resolves integer sample rate written into the WAV RIFF fmt chunk (clamped to valid uint32). */
export function resolveWavSampleRate(fs: number, overrideHz: number | null): {
  sampleRate: number;
  wasClamped: boolean;
} {
  const raw = overrideHz !== null && Number.isFinite(overrideHz) && overrideHz >= 1 ? overrideHz : fs;
  const rounded = Math.round(raw);
  const clamped = Math.max(1, Math.min(0xffffffff, rounded));
  return { sampleRate: clamped, wasClamped: clamped !== rounded };
}

/**
 * Exports a standard mono uncompressed RIFF/WAVE file:
 * - 16-bit signed integer PCM (audioFormat = 1)
 * - 24-bit signed integer PCM (audioFormat = 1)
 * - 32-bit IEEE 754 float (audioFormat = 3)
 */
export function exportWav(
  gen: GeneratedStimulus,
  options: WavExportOptions,
): { bytes: Uint8Array; sampleRate: number; peakScaleV: number; clippedSamples: number } {
  const n = gen.values.length;
  const { sampleRate } = resolveWavSampleRate(gen.stats.fs, options.overrideSampleRateHz);
  const bitsPerSample = options.bitDepth;
  const bytesPerSample = bitsPerSample / 8;
  const audioFormat = bitsPerSample === 32 ? 3 : 1;
  const numChannels = 1;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = n * blockAlign;
  const riffSize = 36 + dataSize;

  let peakScaleV = 1;
  if (options.scaling === 'peak') {
    let maxAbs = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.abs(gen.values[i]);
      if (a > maxAbs) maxAbs = a;
    }
    peakScaleV = maxAbs > 1e-15 ? maxAbs : 1;
  } else {
    peakScaleV = Number.isFinite(options.fullScalePeakV) && options.fullScalePeakV > 0 ? options.fullScalePeakV : 1;
  }

  const buffer = new ArrayBuffer(44 + dataSize);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  const writeTag = (offset: number, tag: string) => {
    for (let i = 0; i < 4; i++) bytes[offset + i] = tag.charCodeAt(i);
  };

  writeTag(0, 'RIFF');
  view.setUint32(4, riffSize, true);
  writeTag(8, 'WAVE');
  writeTag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, audioFormat, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeTag(36, 'data');
  view.setUint32(40, dataSize, true);

  let clippedSamples = 0;
  let pos = 44;

  if (bitsPerSample === 32) {
    for (let i = 0; i < n; i++) {
      let norm = gen.values[i] / peakScaleV;
      if (norm > 1) {
        norm = 1;
        clippedSamples++;
      } else if (norm < -1) {
        norm = -1;
        clippedSamples++;
      }
      view.setFloat32(pos, norm, true);
      pos += 4;
    }
  } else if (bitsPerSample === 24) {
    for (let i = 0; i < n; i++) {
      let norm = gen.values[i] / peakScaleV;
      if (norm > 1) {
        norm = 1;
        clippedSamples++;
      } else if (norm < -1) {
        norm = -1;
        clippedSamples++;
      }
      const s = Math.max(-8388608, Math.min(8388607, Math.round(norm * 8388607)));
      bytes[pos] = s & 0xff;
      bytes[pos + 1] = (s >> 8) & 0xff;
      bytes[pos + 2] = (s >> 16) & 0xff;
      pos += 3;
    }
  } else {
    for (let i = 0; i < n; i++) {
      let norm = gen.values[i] / peakScaleV;
      if (norm > 1) {
        norm = 1;
        clippedSamples++;
      } else if (norm < -1) {
        norm = -1;
        clippedSamples++;
      }
      const s = Math.max(-32768, Math.min(32767, Math.round(norm * 32767)));
      view.setInt16(pos, s, true);
      pos += 2;
    }
  }

  return { bytes, sampleRate, peakScaleV, clippedSamples };
}

/** Estimates exact file size in bytes for single-stream NumPy .npy export. */
export function estimateNpyBytes(nSamples: number, options: NpyExportOptions): number {
  const { itemBytes, isInt } = npyDescrAndBytes(options.dtype);
  const cols = !isInt && options.layout === '2d' ? 2 : 1;
  return 128 + nSamples * cols * itemBytes;
}

/** Estimates exact file size in bytes for bit-split 2D NumPy .npy export. */
export function estimateBitSplitNpyBytes(
  nSamples: number,
  bitWidth: number,
  npyOptions: NpyExportOptions,
  bitOptions: BitStreamOptions,
): number {
  const effDtype: NpyDtype =
    bitOptions.outputUnits === 'volts' ? (npyOptions.dtype === 'f4' ? 'f4' : 'f8') : 'u1';
  const { itemBytes } = npyDescrAndBytes(effDtype);
  return 128 + nSamples * bitWidth * itemBytes;
}

export function estimateWavBytes(nSamples: number, bitDepth: 16 | 24 | 32): number {
  return 44 + nSamples * (bitDepth / 8);
}

/** Human-readable byte size formatter (e.g. "64.1 KB"). */
export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
