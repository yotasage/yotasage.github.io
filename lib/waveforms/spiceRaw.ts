/**
 * Full SPICE .raw parser (ngspice, LTspice, Xyce, Spectre raw).
 * Supports ASCII & Binary, Real (transient/DC) AND Complex (AC sweeps),
 * LTspice UTF-16LE headers, and double/single precision floats.
 */

import {
  WaveformChannel,
  WaveformDataset,
  basenameNoExt,
  estimateSampleRate,
  inferUnitFromName,
  makeWaveformId,
} from './types';
import { checkCount, checkValues, waveformLimits } from './limits';

interface RawVar {
  index: number;
  name: string;
  varType: string;
}

export function unitForSpiceType(varType: string, varName: string): string {
  const t = varType.toLowerCase();
  if (t.includes('time')) return 's';
  if (t.includes('freq')) return 'Hz';
  if (t.includes('volt')) return 'V';
  if (t.includes('curr')) return 'A';
  if (t.includes('pow')) return 'W';
  if (t.includes('temp')) return '°C';
  if (t.includes('phase') || t.includes('deg')) return 'deg';
  if (t.includes('db')) return 'dB';
  return inferUnitFromName(varName).unit;
}

/** Detect if an ArrayBuffer begins with UTF-16LE header (common in LTspice .raw). */
function detectUtf16LeHeader(bytes: Uint8Array): boolean {
  if (bytes.length < 16) return false;
  // BOM FF FE
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return true;
  // "Title:" in UTF-16LE has 0x00 at odd bytes
  let zeroOdd = 0;
  for (let i = 1; i < Math.min(40, bytes.length); i += 2) {
    if (bytes[i] === 0) zeroOdd++;
  }
  return zeroOdd >= 10;
}

/** Locate the byte offset right after "Binary:\n" or "Values:\n" in the header. */
function findHeaderSplit(bytes: Uint8Array, utf16: boolean): {
  headerText: string;
  mode: 'binary' | 'ascii';
  dataOffset: number;
} {
  const maxScan = Math.min(bytes.length, 512 * 1024);
  if (utf16) {
    const start = bytes[0] === 0xff && bytes[1] === 0xfe ? 2 : 0;
    const decoder = new TextDecoder('utf-16le');
    const slice = bytes.subarray(start, maxScan);
    const text = decoder.decode(slice);
    const binMatch = text.match(/(?:^|\r?\n)Binary:\s*\r?\n/);
    if (binMatch && binMatch.index !== undefined) {
      const charEnd = binMatch.index + binMatch[0].length;
      return {
        headerText: text.slice(0, binMatch.index),
        mode: 'binary',
        dataOffset: start + charEnd * 2,
      };
    }
    const valMatch = text.match(/(?:^|\r?\n)Values:\s*\r?\n/);
    if (valMatch && valMatch.index !== undefined) {
      const charEnd = valMatch.index + valMatch[0].length;
      return {
        headerText: text.slice(0, valMatch.index),
        mode: 'ascii',
        dataOffset: start + charEnd * 2,
      };
    }
    throw new Error('Invalid SPICE .raw file: missing Binary: or Values: marker.');
  }

  // ASCII / UTF-8 header
  const decoder = new TextDecoder('latin1');
  const text = decoder.decode(bytes.subarray(0, maxScan));
  const binMatch = text.match(/(?:^|\r?\n)Binary:\s*\r?\n/);
  if (binMatch && binMatch.index !== undefined) {
    return {
      headerText: text.slice(0, binMatch.index),
      mode: 'binary',
      dataOffset: binMatch.index + binMatch[0].length,
    };
  }
  const valMatch = text.match(/(?:^|\r?\n)Values:\s*\r?\n/);
  if (valMatch && valMatch.index !== undefined) {
    return {
      headerText: text.slice(0, valMatch.index),
      mode: 'ascii',
      dataOffset: valMatch.index + valMatch[0].length,
    };
  }
  throw new Error('Invalid SPICE .raw file: missing Binary: or Values: marker.');
}

function parseHeaderMetadata(headerText: string): {
  title: string;
  plotName: string;
  flags: string[];
  nVars: number;
  nPoints: number;
  variables: RawVar[];
} {
  const lines = headerText.split(/\r?\n/);
  let title = '';
  let plotName = '';
  let flags: string[] = [];
  let nVars = 0;
  let nPoints = 0;
  const variables: RawVar[] = [];
  let inVars = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (inVars) {
      const parts = line.split(/\s+/);
      const idx = Number.parseInt(parts[0], 10);
      if (Number.isFinite(idx) && parts.length >= 2) {
        variables.push({
          index: idx,
          name: parts[1],
          varType: parts.slice(2).join(' '),
        });
        continue;
      } else {
        inVars = false;
      }
    }
    const lower = line.toLowerCase();
    if (lower.startsWith('title:')) title = line.slice(6).trim();
    else if (lower.startsWith('plotname:')) plotName = line.slice(9).trim();
    else if (lower.startsWith('flags:')) {
      flags = line
        .slice(6)
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean);
    } else if (lower.startsWith('no. variables:')) {
      nVars = Number.parseInt(line.slice(14).trim(), 10) || 0;
    } else if (lower.startsWith('no. points:')) {
      nPoints = Number.parseInt(line.slice(11).trim(), 10) || 0;
    } else if (lower.startsWith('variables:')) {
      inVars = true;
    }
  }

  if (nVars <= 0) nVars = variables.length;
  if (variables.length === 0 || nPoints <= 0) {
    throw new Error('SPICE .raw header contains no variables or zero points.');
  }
  return { title, plotName, flags, nVars, nPoints, variables };
}

/** What the header of a SPICE .raw file says about its body (P4a: shared by the whole-file and streaming readers). */
export interface SpiceRawLayout {
  utf16: boolean;
  mode: 'binary' | 'ascii';
  dataOffset: number;
  meta: ReturnType<typeof parseHeaderMetadata>;
  isComplex: boolean;
  isDouble: boolean;
  nVars: number;
  nPoints: number;
  /** Points storage is made for: the claim, cut to what the bytes after the header can hold (I3). */
  allocPoints: number;
  /** Binary bodies: LTspice's float64 time with float32 values, the bytes per point and the points present. */
  useMixedFloat32: boolean;
  stride: number;
  /** Binary: the points the body holds (≤ nPoints, a warning when fewer); ASCII: `allocPoints`. */
  points: number;
  warnings: string[];
}

/**
 * Reads the header from `head` (the first bytes of the file; 512 KiB are enough) of a file of `totalBytes` and checks
 * the caps before anything is allocated.
 */
export function spiceRawLayout(head: Uint8Array, totalBytes: number): SpiceRawLayout {
  const utf16 = detectUtf16LeHeader(head);
  const { headerText, mode, dataOffset } = findHeaderSplit(head, utf16);
  const meta = parseHeaderMetadata(headerText);

  const isComplex = meta.flags.includes('complex');
  const isDouble = meta.flags.includes('double') || !meta.flags.includes('float');
  const warnings: string[] = [];

  const nVars = meta.variables.length;
  const nPoints = meta.nPoints;
  const lim = waveformLimits();
  checkCount('channels', nVars, lim.maxChannels);
  // The header's point count is a claim: allocate no more points than the bytes after the header can hold (I3).
  const remaining = Math.max(0, totalBytes - dataOffset);
  const minBytesPerPoint = mode === 'binary' ? nVars * (isComplex ? 16 : 4) : nVars * 2 * (utf16 ? 2 : 1);
  const allocPoints = Math.min(nPoints, Math.floor(remaining / Math.max(1, minBytesPerPoint)));
  checkCount('rows', allocPoints, lim.maxRows);
  checkValues(allocPoints, nVars * (isComplex ? 2 : 1));

  let useMixedFloat32 = false;
  let stride = 0;
  let points = allocPoints;
  if (mode === 'binary') {
    // Detect LTspice mixed format: var 0 (time/freq) is float64, vars 1..N-1 are float32 unless 'double' flag set
    const expectedAllDouble = nPoints * nVars * (isComplex ? 16 : 8);
    const expectedLtspiceMixed = !isComplex ? nPoints * (8 + (nVars - 1) * 4) : expectedAllDouble;
    useMixedFloat32 = !isComplex && !meta.flags.includes('double') && remaining >= expectedLtspiceMixed && remaining < expectedAllDouble;
    stride = isComplex ? nVars * 16 : useMixedFloat32 ? 8 + (nVars - 1) * 4 : nVars * (isDouble ? 8 : 4);
    const maxPts = Math.floor(remaining / stride);
    if (maxPts < nPoints) {
      warnings.push(`Truncated binary .raw data: read ${maxPts} of ${nPoints} points.`);
      points = maxPts;
    }
  }
  return { utf16, mode, dataOffset, meta, isComplex, isDouble, nVars, nPoints, allocPoints, useMixedFloat32, stride, points, warnings };
}

export function parseSpiceRawBuffer(
  buffer: ArrayBuffer,
  filename: string,
  runLabelOverride?: string
): WaveformDataset {
  const bytes = new Uint8Array(buffer);
  const L = spiceRawLayout(bytes, bytes.length);
  const { utf16, mode, dataOffset, meta, isComplex, isDouble, nVars, allocPoints, useMixedFloat32, warnings } = L;

  // Allocate storage: for complex, keep real + imag per variable
  const realCols: Float64Array[] = Array.from({ length: nVars }, () => new Float64Array(allocPoints));
  const imagCols: Float64Array[] | null = isComplex
    ? Array.from({ length: nVars }, () => new Float64Array(allocPoints))
    : null;

  let actualPoints = allocPoints;

  if (mode === 'binary') {
    const view = new DataView(buffer, dataOffset);
    actualPoints = L.points;

    let pos = 0;
    for (let p = 0; p < actualPoints; p++) {
      for (let v = 0; v < nVars; v++) {
        if (isComplex) {
          realCols[v][p] = view.getFloat64(pos, true);
          imagCols![v][p] = view.getFloat64(pos + 8, true);
          pos += 16;
        } else if (useMixedFloat32) {
          if (v === 0) {
            // LTspice sometimes stores negative time markers for stepped runs; use abs
            realCols[v][p] = Math.abs(view.getFloat64(pos, true));
            pos += 8;
          } else {
            realCols[v][p] = view.getFloat32(pos, true);
            pos += 4;
          }
        } else if (isDouble) {
          realCols[v][p] = view.getFloat64(pos, true);
          pos += 8;
        } else {
          realCols[v][p] = view.getFloat32(pos, true);
          pos += 4;
        }
      }
    }
  } else {
    // ASCII Values section
    const bodyText = utf16
      ? new TextDecoder('utf-16le').decode(bytes.subarray(dataOffset))
      : new TextDecoder('utf-8').decode(bytes.subarray(dataOffset));

    const lines = bodyText.split(/\r?\n/);
    let p = -1;
    let v = 0;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      // A new point line starts with "<pointIndex>\t<val0>" or "<pointIndex> <val0>"
      const pointLead = line.match(/^(\d+)\s+(.+)$/);
      let valueToken = line;
      if (pointLead && (p < 0 || v >= nVars)) {
        p++;
        v = 0;
        valueToken = pointLead[2].trim();
      }
      if (p < 0 || p >= allocPoints) continue;
      if (v >= nVars) continue;

      if (isComplex) {
        const parts = valueToken.split(',');
        const re = Number.parseFloat(parts[0]);
        const im = parts.length > 1 ? Number.parseFloat(parts[1]) : 0;
        realCols[v][p] = Number.isFinite(re) ? re : 0;
        imagCols![v][p] = Number.isFinite(im) ? im : 0;
      } else {
        const val = Number.parseFloat(valueToken);
        realCols[v][p] = Number.isFinite(val) ? val : 0;
      }
      v++;
    }
    actualPoints = Math.max(0, Math.min(allocPoints, p + 1));
  }

  if (actualPoints < 2) {
    throw new Error('SPICE .raw file parsed fewer than 2 valid data points.');
  }

  const xVar = meta.variables[0];
  const x = realCols[0].subarray(0, actualPoints);
  const xUnit = unitForSpiceType(xVar.varType, xVar.name);
  const isFreq = xUnit === 'Hz' || xVar.name.toLowerCase().includes('freq');
  const runLabel = runLabelOverride || basenameNoExt(filename);

  const channels: WaveformChannel[] = [];
  for (let v = 1; v < nVars; v++) {
    const metaVar = meta.variables[v];
    if (isComplex && imagCols) {
      const re = realCols[v].subarray(0, actualPoints);
      const im = imagCols[v].subarray(0, actualPoints);
      const dbArr = new Float64Array(actualPoints);
      const degArr = new Float64Array(actualPoints);
      let prevPhase = 0;
      for (let i = 0; i < actualPoints; i++) {
        const mag = Math.hypot(re[i], im[i]);
        dbArr[i] = 20 * Math.log10(Math.max(mag, 1e-18));
        let ph = (Math.atan2(im[i], re[i]) * 180) / Math.PI;
        if (i > 0) {
          while (ph - prevPhase > 180) ph -= 360;
          while (ph - prevPhase < -180) ph += 360;
        }
        prevPhase = ph;
        degArr[i] = ph;
      }
      channels.push({
        id: makeWaveformId('ch', `${runLabel}:${metaVar.name}:dB`),
        name: `${metaVar.name} [dB]`,
        unit: 'dB',
        kind: 'analog',
        values: dbArr,
        group: runLabel,
      });
      channels.push({
        id: makeWaveformId('ch', `${runLabel}:${metaVar.name}:deg`),
        name: `${metaVar.name} [deg]`,
        unit: 'deg',
        kind: 'analog',
        values: degArr,
        group: runLabel,
      });
    } else {
      const unit = unitForSpiceType(metaVar.varType, metaVar.name);
      channels.push({
        id: makeWaveformId('ch', `${runLabel}:${metaVar.name}`),
        name: metaVar.name,
        unit,
        kind: 'analog',
        values: realCols[v].subarray(0, actualPoints),
        group: runLabel,
      });
    }
  }

  return {
    id: makeWaveformId('ds', `${filename}:${actualPoints}`),
    name: meta.title || filename,
    runLabel,
    format: 'spice-raw',
    x: new Float64Array(x),
    xName: xVar.name || (isFreq ? 'Frequency' : 'Time'),
    xUnit,
    xLogDefault: isFreq,
    sampleRateHz: isFreq ? undefined : estimateSampleRate(x, xUnit),
    channels,
    warnings,
  };
}
