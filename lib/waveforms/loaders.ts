/**
 * Unified zero-dependency waveform & tabular file loaders.
 * Supports: CSV, TSV, semicolon/whitespace text, SPICE .raw, VCD (.vcd),
 * NumPy .npy (1D/2D float/int), WAV (PCM 8/16/24/32 & float32/64),
 * JSON (array-of-objects or columnar), and Touchstone (.s1p/.s2p).
 */

import { WaveformLimitError, checkCount, checkHeader, checkValues, waveformLimits, zipEntryChecker } from './limits';
import { TimestampColumn, timestampKind } from './timestamp';
import { isRtbDataName, isRtbHeader, RTB_SNIFF_BYTES, RtbFileError, rtbDataNames, rtbHeaderName } from './rsRtb';
import { parseSpiceRawBuffer } from './spiceRaw';
import {
  ParseOptions,
  WaveformChannel,
  WaveformDataset,
  WaveformFormat,
  basenameNoExt,
  estimateSampleRate,
  inferUnitFromName,
  makeWaveformId,
} from './types';
import { parseVcdText } from './vcd';

const SPICE_SUFFIX: Record<string, number> = {
  f: 1e-15,
  p: 1e-12,
  n: 1e-9,
  u: 1e-6,
  µ: 1e-6,
  μ: 1e-6,
  m: 1e-3,
  k: 1e3,
  meg: 1e6,
  g: 1e9,
  t: 1e12,
};

/** Parse a number string including SPICE engineering suffixes (e.g. 100u, 1.5meg) and optional decimal comma. */
export function parseNumericToken(raw: string, decimalComma = false): number {
  let s = raw.trim().replace(/^["']|["']$/g, '');
  if (!s) return Number.NaN;
  if (decimalComma) {
    // Convert "1,25" -> "1.25" (after removing thousands dots if both exist)
    if (s.includes('.') && s.includes(',')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(',', '.');
    }
  }
  const direct = Number(s);
  if (Number.isFinite(direct)) return direct;

  const match = s.match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*(meg|[fpnuµμmkgt])$/i);
  if (match) {
    const base = Number.parseFloat(match[1]);
    const mult = SPICE_SUFFIX[match[2].toLowerCase()];
    if (Number.isFinite(base) && mult) return base * mult;
  }
  return Number.NaN;
}

/** Auto-detect delimiter (tab, semicolon, comma, whitespace) and decimal comma convention. */
export function detectDelimiter(sampleLines: string[]): {
  sep: '\t' | ';' | ',' | 'ws';
  decimalComma: boolean;
} {
  const counts = { tab: 0, semi: 0, comma: 0 };
  for (const line of sampleLines) {
    counts.tab += (line.match(/\t/g) || []).length;
    counts.semi += (line.match(/;/g) || []).length;
    counts.comma += (line.match(/,/g) || []).length;
  }
  if (counts.tab >= sampleLines.length) {
    const decimalComma = sampleLines.some((l) => /\d,\d/.test(l));
    return { sep: '\t', decimalComma };
  }
  if (counts.semi >= sampleLines.length) {
    const decimalComma = sampleLines.some((l) => /\d,\d/.test(l));
    return { sep: ';', decimalComma };
  }
  if (counts.comma >= sampleLines.length) {
    return { sep: ',', decimalComma: false };
  }
  return { sep: 'ws', decimalComma: false };
}

export function splitDelimitedLine(line: string, sep: '\t' | ';' | ',' | 'ws'): string[] {
  if (sep === 'ws') return line.trim().split(/\s+/);
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === sep && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseDelimitedText(
  rawText: string,
  filename: string,
  options: ParseOptions = {}
): WaveformDataset {
  const cleaned = rawText.replace(/^\uFEFF/, '');
  const allLines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#') && !l.startsWith('%') && !l.startsWith('//'));

  if (allLines.length < 2) {
    throw new Error('Tabular file needs at least 2 non-empty rows.');
  }

  const probe = allLines.slice(0, Math.min(12, allLines.length));
  const detected = detectDelimiter(probe);
  const decimalComma = options.decimalComma ?? detected.decimalComma;

  const firstTokens = splitDelimitedLine(allLines[0], detected.sep);
  const numericInFirst = firstTokens.filter((t) => Number.isFinite(parseNumericToken(t, decimalComma))).length;
  const hasHeader = numericInFirst < Math.max(1, Math.ceil(firstTokens.length * 0.6));

  const dataLines = hasHeader ? allLines.slice(1) : allLines;
  const colCount = hasHeader
    ? firstTokens.length
    : splitDelimitedLine(dataLines[0], detected.sep).length;
  const lim = waveformLimits();
  if (hasHeader) checkHeader(allLines[0].length, lim.maxTextHeaderBytes);
  checkCount('rows', dataLines.length, lim.maxRows);
  checkCount('channels', colCount, lim.maxChannels);
  checkValues(dataLines.length, colCount);

  const headers = hasHeader
    ? firstTokens.map((h, i) => h.replace(/^["']|["']$/g, '').trim() || `col_${i}`)
    : Array.from({ length: colCount }, (_, i) => (i === 0 && colCount > 1 ? 'x' : `ch_${i + 1}`));

  // A first column of dates or times of day is X in seconds after the first one (X4, F44).
  const firstParts = colCount > 1 ? splitDelimitedLine(dataLines[0], detected.sep) : [];
  const tsKind = firstParts.length > 0 && !Number.isFinite(parseNumericToken(firstParts[0], decimalComma)) ? timestampKind(firstParts[0]) : null;
  const ts = tsKind ? new TimestampColumn(tsKind) : null;
  const rows: number[][] = [];
  let skippedRows = 0;
  for (const line of dataLines) {
    const parts = splitDelimitedLine(line, detected.sep);
    if (parts.length < colCount) {
      skippedRows++;
      continue;
    }
    const vals = new Array<number>(colCount);
    let anyFinite = false;
    for (let c = 0; c < colCount; c++) {
      const v = c === 0 && ts ? ts.read(parts[0]) : parseNumericToken(parts[c], decimalComma);
      vals[c] = v;
      if (Number.isFinite(v) && (c > 0 || !ts)) anyFinite = true;
    }
    if (anyFinite) rows.push(vals);
  }

  if (rows.length < 2) {
    throw new Error('Could not parse at least 2 valid numeric data rows.');
  }

  const warnings: string[] = [];
  if (skippedRows > 0) {
    warnings.push(`Skipped ${skippedRows} malformed row(s).`);
  }

  const n = rows.length;
  const runLabel = options.runLabel || basenameNoExt(filename);
  const singleCol = colCount === 1;

  // Build X array: if 1 column, use sample index 0..n-1
  const x = new Float64Array(n);
  let xName = 'Sample';
  let xUnit = '';
  if (singleCol) {
    for (let i = 0; i < n; i++) x[i] = i;
  } else {
    const xInfo = inferUnitFromName(headers[0]);
    xName = xInfo.cleanName || (ts ? 'Time' : 'X');
    xUnit = ts ? 's' : xInfo.unit;
    for (let i = 0; i < n; i++) x[i] = rows[i][0];
  }

  const startCol = singleCol ? 0 : 1;
  const channels: WaveformChannel[] = [];
  for (let c = startCol; c < colCount; c++) {
    const arr = new Float64Array(n);
    for (let i = 0; i < n; i++) arr[i] = rows[i][c];
    const info = inferUnitFromName(headers[c]);
    channels.push({
      id: makeWaveformId('ch', `${runLabel}:${info.cleanName}:${c}`),
      name: info.cleanName || `ch_${c}`,
      unit: info.unit,
      kind: 'analog',
      values: arr,
      group: runLabel,
    });
  }

  const format: WaveformFormat = detected.sep === '\t' ? 'tsv' : 'csv';
  const isFreq = xUnit.toLowerCase() === 'hz' || xName.toLowerCase().includes('freq');

  return {
    id: options.id || makeWaveformId('ds', `${filename}:${n}`),
    name: filename,
    runLabel,
    format,
    x,
    xName,
    xUnit,
    xLogDefault: isFreq,
    sampleRateHz: isFreq ? undefined : estimateSampleRate(x, xUnit),
    ...(ts?.origin != null ? { timeOrigin: ts.origin } : {}),
    channels,
    warnings,
  };
}

/** Parse JSON array-of-objects `[{t:0, v:1}, ...]` or columnar `{t:[...], v:[...]}`. */
export function parseJsonWaveform(
  text: string,
  filename: string,
  options: ParseOptions = {}
): WaveformDataset {
  const parsed: unknown = JSON.parse(text);
  const runLabel = options.runLabel || basenameNoExt(filename);

  if (Array.isArray(parsed) && parsed.length >= 2 && typeof parsed[0] === 'object' && parsed[0] !== null) {
    const first = parsed[0] as Record<string, unknown>;
    const numericKeys = Object.keys(first).filter((k) => typeof first[k] === 'number');
    if (numericKeys.length === 0) {
      throw new Error('JSON array objects contain no numeric fields.');
    }
    const n = parsed.length;
    const lim = waveformLimits();
    checkCount('rows', n, lim.maxRows);
    checkCount('channels', numericKeys.length, lim.maxChannels);
    checkValues(n, numericKeys.length);
    const single = numericKeys.length === 1;
    const x = new Float64Array(n);
    const xInfo = single ? { cleanName: 'Sample', unit: '' } : inferUnitFromName(numericKeys[0]);
    for (let i = 0; i < n; i++) {
      const row = parsed[i] as Record<string, unknown>;
      x[i] = single ? i : Number(row[numericKeys[0]]);
    }
    const channels: WaveformChannel[] = [];
    for (let c = single ? 0 : 1; c < numericKeys.length; c++) {
      const k = numericKeys[c];
      const info = inferUnitFromName(k);
      const arr = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const row = parsed[i] as Record<string, unknown>;
        arr[i] = Number(row[k]);
      }
      channels.push({
        id: makeWaveformId('ch', `${runLabel}:${k}`),
        name: info.cleanName,
        unit: info.unit,
        kind: 'analog',
        values: arr,
        group: runLabel,
      });
    }
    return {
      id: options.id || makeWaveformId('ds', `${filename}:${n}`),
      name: filename,
      runLabel,
      format: 'json',
      x,
      xName: xInfo.cleanName,
      xUnit: xInfo.unit,
      sampleRateHz: estimateSampleRate(x, xInfo.unit),
      channels,
      warnings: [],
    };
  }

  if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
    const obj = parsed as Record<string, unknown>;
    const arrayKeys = Object.keys(obj).filter(
      (k) => Array.isArray(obj[k]) && (obj[k] as unknown[]).length >= 2 && typeof (obj[k] as unknown[])[0] === 'number'
    );
    if (arrayKeys.length === 0) {
      throw new Error('JSON object contains no numeric data arrays.');
    }
    const lim = waveformLimits();
    checkCount('channels', arrayKeys.length, lim.maxChannels);
    let n = Infinity;
    for (const k of arrayKeys) n = Math.min(n, (obj[k] as number[]).length);
    checkCount('rows', n, lim.maxRows);
    checkValues(n, arrayKeys.length);
    const single = arrayKeys.length === 1;
    const xKey = arrayKeys.find((k) => /^(t|time|x|freq|frequency)$/i.test(k)) ?? arrayKeys[0];
    const x = new Float64Array(n);
    const xInfo = single ? { cleanName: 'Sample', unit: '' } : inferUnitFromName(xKey);
    if (single) {
      for (let i = 0; i < n; i++) x[i] = i;
    } else {
      const src = obj[xKey] as number[];
      for (let i = 0; i < n; i++) x[i] = Number(src[i]);
    }
    const channels: WaveformChannel[] = [];
    for (const k of arrayKeys) {
      if (!single && k === xKey) continue;
      const src = obj[k] as number[];
      const arr = new Float64Array(n);
      for (let i = 0; i < n; i++) arr[i] = Number(src[i]);
      const info = inferUnitFromName(k);
      channels.push({
        id: makeWaveformId('ch', `${runLabel}:${k}`),
        name: info.cleanName,
        unit: info.unit,
        kind: 'analog',
        values: arr,
        group: runLabel,
      });
    }
    return {
      id: options.id || makeWaveformId('ds', `${filename}:${n}`),
      name: filename,
      runLabel,
      format: 'json',
      x,
      xName: xInfo.cleanName,
      xUnit: xInfo.unit,
      sampleRateHz: estimateSampleRate(x, xInfo.unit),
      channels,
      warnings: [],
    };
  }

  throw new Error('Unsupported JSON structure. Provide an array of objects or columnar arrays.');
}

/** Parse Touchstone RF S-parameter files (.s1p, .s2p, .s3p, .s4p). */
export function parseTouchstoneText(
  text: string,
  filename: string,
  options: ParseOptions = {}
): WaveformDataset {
  let freqScale = 1e9;
  let fmt: 'db' | 'ma' | 'ri' = 'ma';
  const extPortMatch = filename.toLowerCase().match(/\.s(\d+)p$/);
  const extPorts = extPortMatch ? Math.max(1, Math.min(8, Number.parseInt(extPortMatch[1], 10))) : 0;

  const rawLines: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/!.*$/, '').trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      const toks = line.slice(1).trim().toLowerCase().split(/\s+/);
      for (const tok of toks) {
        if (tok === 'hz') freqScale = 1;
        else if (tok === 'khz') freqScale = 1e3;
        else if (tok === 'mhz') freqScale = 1e6;
        else if (tok === 'ghz') freqScale = 1e9;
        else if (tok === 'db' || tok === 'ma' || tok === 'ri') fmt = tok;
      }
      continue;
    }
    if (line.startsWith('[')) continue;
    rawLines.push(line);
  }

  const allNums = rawLines.flatMap((line) => line.split(/\s+/).map(Number).filter(Number.isFinite));
  const firstLineNums = rawLines[0] ? rawLines[0].split(/\s+/).map(Number).filter(Number.isFinite).length : 0;
  const ports =
    extPorts > 0
      ? extPorts
      : firstLineNums >= 33
        ? 4
        : firstLineNums >= 19
          ? 3
          : firstLineNums >= 9
            ? 2
            : 1;
  const valuesPerPoint = 1 + 2 * ports * ports;
  const n = Math.floor(allNums.length / valuesPerPoint);
  if (n < 2) {
    throw new Error('Touchstone file contains fewer than 2 frequency points.');
  }
  checkCount('rows', n, waveformLimits().maxRows);

  const rows: number[][] = [];
  for (let i = 0; i < n; i++) {
    rows.push(allNums.slice(i * valuesPerPoint, (i + 1) * valuesPerPoint));
  }

  // Touchstone ordering: 2-port is S11, S21, S12, S22; N-port (N>=3) is row-major S11..S1N, S21..S2N, ...
  const pairLabels: string[] = [];
  if (ports === 1) {
    pairLabels.push('S11');
  } else if (ports === 2) {
    pairLabels.push('S11', 'S21', 'S12', 'S22');
  } else {
    for (let r = 1; r <= ports; r++) {
      for (let c = 1; c <= ports; c++) {
        pairLabels.push(`S${r}${c}`);
      }
    }
  }

  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = rows[i][0] * freqScale;

  const runLabel = options.runLabel || basenameNoExt(filename);
  const channels: WaveformChannel[] = [];

  pairLabels.forEach((label, pairIdx) => {
    const dbArr = new Float64Array(n);
    const degArr = new Float64Array(n);
    const c1 = 1 + pairIdx * 2;
    const c2 = 2 + pairIdx * 2;
    for (let i = 0; i < n; i++) {
      const a = rows[i][c1] ?? 0;
      const b = rows[i][c2] ?? 0;
      if (fmt === 'db') {
        dbArr[i] = a;
        degArr[i] = b;
      } else if (fmt === 'ma') {
        dbArr[i] = 20 * Math.log10(Math.max(Math.abs(a), 1e-18));
        degArr[i] = b;
      } else {
        dbArr[i] = 20 * Math.log10(Math.max(Math.hypot(a, b), 1e-18));
        degArr[i] = (Math.atan2(b, a) * 180) / Math.PI;
      }
    }
    channels.push({
      id: makeWaveformId('ch', `${runLabel}:${label}:dB`),
      name: `${label} [dB]`,
      unit: 'dB',
      kind: 'analog',
      values: dbArr,
      group: runLabel,
    });
    channels.push({
      id: makeWaveformId('ch', `${runLabel}:${label}:deg`),
      name: `${label} [deg]`,
      unit: 'deg',
      kind: 'analog',
      values: degArr,
      group: runLabel,
    });
  });

  return {
    id: options.id || makeWaveformId('ds', `${filename}:${n}`),
    name: filename,
    runLabel,
    format: 'touchstone',
    x,
    xName: 'Frequency',
    xUnit: 'Hz',
    xLogDefault: true,
    channels,
    warnings: [],
  };
}

const NPY_ITEM_SIZE: Record<string, number> = { f8: 8, f4: 4, i4: 4, u4: 4, i2: 2, u2: 2, i1: 1, u1: 1 };

/** What the header of a .npy file says (P4a: shared by the whole-file and streaming readers); caps checked. */
export interface NpyLayout {
  descr: string;
  typeCode: string;
  littleEndian: boolean;
  fortranOrder: boolean;
  dims: number[];
  itemSize: number;
  dataOffset: number;
  total: number;
}

/** Reads the header from `bytes` (the first bytes of a file of `totalBytes`; 64 KiB and 12 bytes are enough). */
export function npyLayout(bytes: Uint8Array, totalBytes: number, filename: string): NpyLayout {
  if (bytes.length < 10 || bytes[0] !== 0x93 || String.fromCharCode(...bytes.subarray(1, 6)) !== 'NUMPY') {
    throw new Error('Invalid .npy file magic header.');
  }
  const major = bytes[6];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerStart = major >= 2 ? 12 : 10;
  if (bytes.length < headerStart) throw new Error('Invalid .npy file magic header.');
  const headerLen = major >= 2 ? view.getUint32(8, true) : view.getUint16(8, true);
  const lim = waveformLimits();
  checkHeader(headerLen, lim.maxNpyHeaderBytes);
  if (headerStart + headerLen > Math.min(bytes.length, totalBytes)) throw new Error('Could not parse .npy dtype or shape.');
  const headerStr = new TextDecoder('latin1').decode(bytes.subarray(headerStart, headerStart + headerLen));

  const descrMatch = headerStr.match(/'descr'\s*:\s*'([^']+)'/);
  const fortranMatch = headerStr.match(/'fortran_order'\s*:\s*(True|False)/);
  const shapeMatch = headerStr.match(/'shape'\s*:\s*\(([^)]*)\)/);
  if (!descrMatch || !shapeMatch) {
    throw new Error('Could not parse .npy dtype or shape.');
  }

  const descr = descrMatch[1];
  const littleEndian = descr[0] !== '>';
  const typeCode = descr.slice(1);
  const fortranOrder = fortranMatch?.[1] === 'True';
  const dims = shapeMatch[1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => (/^\d{1,16}L?$/.test(s) ? Number.parseInt(s, 10) : NaN));

  if (dims.length === 0 || dims.length > 2 || dims.some((d) => !Number.isSafeInteger(d) || d <= 0)) {
    throw new Error('Only 1D and 2D numeric .npy arrays are supported.');
  }

  const itemSize = NPY_ITEM_SIZE[typeCode];
  if (!itemSize) throw new Error(`Unsupported .npy numeric dtype: ${descr}`);
  const dataOffset = headerStart + headerLen;
  const nColsClaim = dims.length === 2 ? dims[1] : 1;
  checkCount('rows', dims[0], lim.maxRows);
  checkCount('channels', nColsClaim, lim.maxChannels);
  const total = dims[0] * nColsClaim;
  // The shape is a claim: the numbers it names must be in the file before anything is allocated (I2, I3).
  if (total * itemSize > totalBytes - dataOffset) throw new WaveformLimitError('npyShape', { name: filename.slice(0, 120) });
  checkValues(dims[0], nColsClaim + 1);
  return { descr, typeCode, littleEndian, fortranOrder, dims, itemSize, dataOffset, total };
}

/** Parse strict numeric 1D or 2D NumPy .npy binary files (v1.0/v2.0). */
export function parseNpyBuffer(
  buffer: ArrayBuffer,
  filename: string,
  options: ParseOptions = {}
): WaveformDataset {
  const bytes = new Uint8Array(buffer);
  const { descr, typeCode, littleEndian, fortranOrder, dims, dataOffset, total } = npyLayout(bytes, bytes.length, filename);
  const raw = new Float64Array(total);
  const dv = new DataView(buffer, dataOffset);

  const readElem = (idx: number): number => {
    switch (typeCode) {
      case 'f8': return dv.getFloat64(idx * 8, littleEndian);
      case 'f4': return dv.getFloat32(idx * 4, littleEndian);
      case 'i4': return dv.getInt32(idx * 4, littleEndian);
      case 'u4': return dv.getUint32(idx * 4, littleEndian);
      case 'i2': return dv.getInt16(idx * 2, littleEndian);
      case 'u2': return dv.getUint16(idx * 2, littleEndian);
      case 'i1': return dv.getInt8(idx);
      case 'u1': return dv.getUint8(idx);
      default:
        throw new Error(`Unsupported .npy numeric dtype: ${descr}`);
    }
  };

  for (let i = 0; i < total; i++) raw[i] = readElem(i);

  const runLabel = options.runLabel || basenameNoExt(filename);
  const nRows = dims[0];
  const nCols = dims.length === 2 ? dims[1] : 1;

  const getCell = (r: number, c: number): number =>
    fortranOrder ? raw[c * nRows + r] : raw[r * nCols + c];

  const x = new Float64Array(nRows);
  for (let i = 0; i < nRows; i++) x[i] = i;

  const channels: WaveformChannel[] = [];
  for (let c = 0; c < nCols; c++) {
    const arr = new Float64Array(nRows);
    for (let r = 0; r < nRows; r++) arr[r] = getCell(r, c);
    channels.push({
      id: makeWaveformId('ch', `${runLabel}:col${c}`),
      name: nCols === 1 ? runLabel : `col_${c}`,
      unit: '',
      kind: 'analog',
      values: arr,
      group: runLabel,
    });
  }

  return {
    id: options.id || makeWaveformId('ds', `${filename}:${nRows}`),
    name: filename,
    runLabel,
    format: 'npy',
    x,
    xName: 'Sample',
    xUnit: '',
    channels,
    warnings: [],
  };
}

/** Parse RIFF WAVE (.wav) PCM 8/16/24/32 and IEEE float 32/64. */
export function parseWavBuffer(
  buffer: ArrayBuffer,
  filename: string,
  options: ParseOptions = {}
): WaveformDataset {
  const view = new DataView(buffer);
  const ascii = (off: number, len: number) =>
    String.fromCharCode(...new Uint8Array(buffer, off, len));

  if (buffer.byteLength < 44 || ascii(0, 4) !== 'RIFF' || ascii(8, 4) !== 'WAVE') {
    throw new Error('Invalid WAV file header.');
  }

  let audioFormat = 1;
  let numChannels = 1;
  let sampleRate = 44100;
  let bitsPerSample = 16;
  let dataStart = -1;
  let dataSize = 0;

  let pos = 12;
  while (pos + 8 <= buffer.byteLength) {
    const id = ascii(pos, 4);
    const size = view.getUint32(pos + 4, true);
    if (id === 'fmt ') {
      audioFormat = view.getUint16(pos + 8, true);
      numChannels = view.getUint16(pos + 10, true);
      sampleRate = view.getUint32(pos + 12, true);
      bitsPerSample = view.getUint16(pos + 22, true);
    } else if (id === 'data') {
      dataStart = pos + 8;
      dataSize = Math.min(size, buffer.byteLength - dataStart);
      break;
    }
    pos += 8 + size + (size % 2);
  }

  if (dataStart < 0 || numChannels < 1 || sampleRate < 1) {
    throw new Error('WAV file missing valid fmt/data chunks.');
  }

  const bytesPerSample = Math.ceil(bitsPerSample / 8);
  const frameSize = bytesPerSample * numChannels;
  if (frameSize < 1) throw new Error('WAV file missing valid fmt/data chunks.');
  const nFrames = Math.floor(dataSize / frameSize);
  if (nFrames < 2) throw new Error('WAV file contains fewer than 2 samples.');
  const lim = waveformLimits();
  checkCount('channels', numChannels, lim.maxChannels);
  checkCount('rows', nFrames, lim.maxRows);
  checkValues(nFrames, numChannels + 1);

  const x = new Float64Array(nFrames);
  for (let i = 0; i < nFrames; i++) x[i] = i / sampleRate;

  const chArrays = Array.from({ length: numChannels }, () => new Float64Array(nFrames));
  let offset = dataStart;

  for (let f = 0; f < nFrames; f++) {
    for (let ch = 0; ch < numChannels; ch++) {
      let val = 0;
      if (audioFormat === 3 && bitsPerSample === 32) {
        val = view.getFloat32(offset, true);
      } else if (audioFormat === 3 && bitsPerSample === 64) {
        val = view.getFloat64(offset, true);
      } else if (bitsPerSample === 8) {
        val = (view.getUint8(offset) - 128) / 128;
      } else if (bitsPerSample === 16) {
        val = view.getInt16(offset, true) / 32768;
      } else if (bitsPerSample === 24) {
        const b0 = view.getUint8(offset);
        const b1 = view.getUint8(offset + 1);
        const b2 = view.getInt8(offset + 2);
        val = ((b2 << 16) | (b1 << 8) | b0) / 8388608;
      } else if (bitsPerSample === 32) {
        val = view.getInt32(offset, true) / 2147483648;
      }
      chArrays[ch][f] = val;
      offset += bytesPerSample;
    }
  }

  const runLabel = options.runLabel || basenameNoExt(filename);
  const channels: WaveformChannel[] = chArrays.map((arr, idx) => ({
    id: makeWaveformId('ch', `${runLabel}:ch${idx}`),
    name: numChannels === 1 ? 'Audio' : `Ch ${idx + 1}`,
    unit: 'FS',
    kind: 'analog',
    values: arr,
    group: runLabel,
  }));

  return {
    id: options.id || makeWaveformId('ds', `${filename}:${nFrames}`),
    name: filename,
    runLabel,
    format: 'wav',
    x,
    xName: 'Time',
    xUnit: 's',
    sampleRateHz: sampleRate,
    channels,
    warnings: [],
  };
}

/** Parse NumPy .npz ZIP archive containing multiple .npy arrays (lazy-loads fflate). */
export async function parseNpzBufferAsync(
  buffer: ArrayBuffer,
  filename: string,
  options: ParseOptions = {}
): Promise<WaveformDataset> {
  const { unzipSync } = await import('fflate');
  const zipped = new Uint8Array(buffer);
  // First pass: every entry's name and declared sizes are checked and nothing is unpacked (I2, F34).
  const check = zipEntryChecker(zipped.length);
  let entries: Record<string, Uint8Array>;
  try {
    unzipSync(zipped, { filter: (e) => { check(e); return false; } });
    entries = unzipSync(zipped, { filter: (e) => e.name.toLowerCase().endsWith('.npy') });
  } catch (err) {
    if (err instanceof WaveformLimitError) throw err;
    throw new Error('Invalid .npz archive (not a readable ZIP file).');
  }
  const npyNames = Object.keys(entries).filter((k) => k.toLowerCase().endsWith('.npy'));
  if (npyNames.length === 0) {
    throw new Error('NPZ archive contains no .npy arrays.');
  }

  const runLabel = options.runLabel || basenameNoExt(filename);
  const parsed: Array<{ key: string; ds: WaveformDataset }> = [];
  for (const name of npyNames) {
    const raw = entries[name];
    const slice = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
    try {
      const ds = parseNpyBuffer(slice as ArrayBuffer, name, { runLabel });
      parsed.push({ key: basenameNoExt(name), ds });
    } catch (err) {
      // A limit refuses the whole archive; unsupported multidimensional or string arrays are skipped.
      if (err instanceof WaveformLimitError) throw err;
    }
  }
  if (parsed.length === 0) {
    throw new Error('NPZ archive contained no supported 1D/2D numeric arrays.');
  }

  const xEntry = parsed.find((p) => /^(t|time|x|freq|frequency)$/i.test(p.key) && p.ds.channels.length === 1);
  const targetLen = xEntry ? xEntry.ds.channels[0].values.length : parsed[0].ds.x.length;
  const x = xEntry
    ? new Float64Array(xEntry.ds.channels[0].values)
    : (() => {
        const arr = new Float64Array(targetLen);
        for (let i = 0; i < targetLen; i++) arr[i] = i;
        return arr;
      })();
  const xInfo = xEntry ? inferUnitFromName(xEntry.key) : { cleanName: 'Sample', unit: '' };
  const channels: WaveformChannel[] = [];
  const warnings: string[] = [];

  for (const item of parsed) {
    if (xEntry && item.key === xEntry.key) continue;
    for (const ch of item.ds.channels) {
      if (ch.values.length !== targetLen) {
        warnings.push(`Skipped ${item.key} (length ${ch.values.length} ≠ ${targetLen}).`);
        continue;
      }
      const label = item.ds.channels.length === 1 ? item.key : `${item.key}_${ch.name}`;
      const info = inferUnitFromName(label);
      channels.push({
        id: makeWaveformId('ch', `${runLabel}:${label}`),
        name: info.cleanName || label,
        unit: info.unit,
        kind: 'analog',
        values: ch.values,
        group: runLabel,
      });
    }
  }

  if (channels.length === 0 && xEntry) {
    channels.push({
      id: makeWaveformId('ch', `${runLabel}:${xEntry.key}`),
      name: xEntry.key,
      unit: xInfo.unit,
      kind: 'analog',
      values: xEntry.ds.channels[0].values,
      group: runLabel,
    });
  }

  return {
    id: options.id || makeWaveformId('ds', `${filename}:${targetLen}`),
    name: filename,
    runLabel,
    format: 'npy',
    x,
    xName: xInfo.cleanName || 'Sample',
    xUnit: xInfo.unit,
    sampleRateHz: estimateSampleRate(x, xInfo.unit),
    channels,
    warnings,
  };
}

/** Auto-detect format and parse raw pasted text. */
export function parseWaveformText(
  text: string,
  filename = 'pasted.csv',
  options: ParseOptions = {}
): WaveformDataset {
  const trimmed = text.trim();
  const lowerName = filename.toLowerCase();
  // An RTB2000 header alone (its data file is read only together with it: `parseRtbPair`).
  if (trimmed.startsWith('<') && isRtbHeader(new TextEncoder().encode(trimmed.slice(0, RTB_SNIFF_BYTES)))) {
    throw new RtbFileError('missing-data', { file: filename, need: rtbDataNames(filename)[0] });
  }
  if (lowerName.endsWith('.vcd') || trimmed.includes('$enddefinitions')) {
    return parseVcdText(text, filename, options.runLabel);
  }
  if (lowerName.endsWith('.json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return parseJsonWaveform(text, filename, options);
  }
  if (/\.(s[1-8]p)$/i.test(lowerName) || /^#\s*(hz|khz|mhz|ghz)\s+s\s+/im.test(trimmed)) {
    return parseTouchstoneText(text, filename, options);
  }
  if (lowerName.endsWith('.raw') || (/^Title:/m.test(trimmed) && /^Variables:/m.test(trimmed))) {
    const enc = new TextEncoder().encode(text);
    return parseSpiceRawBuffer(enc.buffer, filename, options.runLabel);
  }
  return parseDelimitedText(text, filename, options);
}

/** Auto-detect format and parse an uploaded File in the browser. */
export async function parseWaveformFile(
  file: File,
  options: ParseOptions = {}
): Promise<WaveformDataset> {
  const lower = file.name.toLowerCase();
  // A Rohde & Schwarz .BIN/.FLT holds bare samples; it is read only with its header (`parseRtbPair`).
  if (isRtbDataName(file.name)) throw new RtbFileError('missing-header', { file: file.name, need: rtbHeaderName(file.name) });
  if (lower.endsWith('.raw')) {
    return parseSpiceRawBuffer(await file.arrayBuffer(), file.name, options.runLabel);
  }
  if (lower.endsWith('.npy')) {
    return parseNpyBuffer(await file.arrayBuffer(), file.name, options);
  }
  if (lower.endsWith('.npz')) {
    return parseNpzBufferAsync(await file.arrayBuffer(), file.name, options);
  }
  if (lower.endsWith('.wav')) {
    return parseWavBuffer(await file.arrayBuffer(), file.name, options);
  }
  if (lower.endsWith('.vcd')) {
    return parseVcdText(await file.text(), file.name, options.runLabel);
  }
  return parseWaveformText(await file.text(), file.name, options);
}
