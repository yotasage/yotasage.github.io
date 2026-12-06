/**
 * Interactive CSV / TSV column preview & custom mapping parser:
 * supports selecting any column as X, generating synthetic time from a custom
 * sample rate (Hz), parsing ISO/clock timestamps into elapsed seconds,
 * choosing included Y columns, and explicit decimal-comma / delimiter overrides.
 */

import { checkCount, checkValues, waveformLimits } from '../waveforms/limits';
import { parseNumericToken } from '../waveforms/loaders';
import { parseTimestampMs, timestampKind } from '../waveforms/timestamp';
import {
  WaveformChannel,
  WaveformDataset,
  WaveformFormat,
  basenameNoExt,
  estimateSampleRate,
  inferUnitFromName,
  makeWaveformId,
} from '../waveforms/types';

export interface CsvPreview {
  headers: string[];
  sampleRows: string[][];
  delimiter: ',' | ';' | '\t' | 'ws';
  decimalComma: boolean;
  hasHeader: boolean;
  totalRows: number;
  suggestedXCol: number | 'index';
  timestampColDetected: boolean;
}

export interface CsvMappingConfig {
  /** Column index for X, or 'index' to synthesize X from sample index / sampleRateHz. */
  xColumn: number | 'index';
  /** Optional sample rate in Hz when xColumn === 'index' (generates t = i / fs). */
  sampleRateHz?: number | null;
  /** Which column indices to include as Y channels. */
  includeColumns: number[];
  /** Override delimiter or auto. */
  delimiter?: ',' | ';' | '\t' | 'ws';
  /** Override decimal comma. */
  decimalComma?: boolean;
  /** Optional run label. */
  runLabel?: string;
}

function splitRow(line: string, sep: '\t' | ';' | ',' | 'ws'): string[] {
  if (sep === 'ws') return line.trim().split(/\s+/);
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (ch === sep && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function detectSep(sampleLines: string[]): { sep: '\t' | ';' | ',' | 'ws'; decimalComma: boolean } {
  let tab = 0;
  let semi = 0;
  let comma = 0;
  for (const l of sampleLines) {
    tab += (l.match(/\t/g) || []).length;
    semi += (l.match(/;/g) || []).length;
    comma += (l.match(/,/g) || []).length;
  }
  if (tab >= sampleLines.length) {
    return { sep: '\t', decimalComma: sampleLines.some((l) => /\d,\d/.test(l)) };
  }
  if (semi >= sampleLines.length) {
    return { sep: ';', decimalComma: sampleLines.some((l) => /\d,\d/.test(l)) };
  }
  if (comma >= sampleLines.length) {
    return { sep: ',', decimalComma: false };
  }
  return { sep: 'ws', decimalComma: false };
}

/** Parse ISO 8601 date-time or HH:MM:SS(.mmm) clock timestamp into seconds. */
export function parseTimestampSeconds(raw: string): number {
  const s = raw.trim().replace(/^["']|["']$/g, '');
  if (!s) return Number.NaN;
  // X4 (F44): decimal-comma fractions, `dd.mm.yyyy`, local time unless a zone is given.
  const ms = parseTimestampMs(s);
  if (Number.isFinite(ms)) return ms / 1000;
  const hms = s.match(/^(\d{1,2}):(\d{2}):(\d{2}(?:\.\d+)?)$/);
  if (hms) {
    return Number(hms[1]) * 3600 + Number(hms[2]) * 60 + Number(hms[3]);
  }
  if (s.includes('-') && (s.includes('T') || s.includes(' ') || s.includes(':'))) {
    const ms = Date.parse(s);
    if (Number.isFinite(ms)) return ms / 1000;
  }
  return Number.NaN;
}

/** Inspect delimited text and return column headers + first 5 preview rows. */
export function inspectDelimitedText(
  rawText: string,
  overrideSep?: ',' | ';' | '\t' | 'ws',
  overrideDecimalComma?: boolean
): CsvPreview | null {
  const cleaned = rawText.replace(/^\uFEFF/, '');
  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#') && !l.startsWith('%') && !l.startsWith('//'));
  if (lines.length < 2) return null;

  const detected = detectSep(lines.slice(0, Math.min(12, lines.length)));
  const sep = overrideSep ?? detected.sep;
  const decimalComma = overrideDecimalComma ?? detected.decimalComma;

  const firstTokens = splitRow(lines[0], sep);
  const numCount = firstTokens.filter(
    (t) => Number.isFinite(parseNumericToken(t, decimalComma)) || Number.isFinite(parseTimestampSeconds(t))
  ).length;
  const hasHeader = numCount < Math.max(1, Math.ceil(firstTokens.length * 0.6));
  const dataLines = hasHeader ? lines.slice(1) : lines;
  const colCount = hasHeader ? firstTokens.length : splitRow(dataLines[0], sep).length;

  const headers = hasHeader
    ? firstTokens.map((h, i) => h.replace(/^["']|["']$/g, '').trim() || `col_${i}`)
    : Array.from({ length: colCount }, (_, i) => (i === 0 && colCount > 1 ? 'x' : `ch_${i + 1}`));

  const sampleRows = dataLines.slice(0, 5).map((l) => splitRow(l, sep));
  const firstData = sampleRows[0] ?? [];
  const timestampColDetected =
    firstData.length > 0 &&
    !Number.isFinite(parseNumericToken(firstData[0], decimalComma)) &&
    Number.isFinite(parseTimestampSeconds(firstData[0]));

  return {
    headers,
    sampleRows,
    delimiter: sep,
    decimalComma,
    hasHeader,
    totalRows: dataLines.length,
    suggestedXCol: colCount > 1 ? 0 : 'index',
    timestampColDetected,
  };
}

/** Parse delimited text using explicit column mapping, sample rate override, and timestamp support. */
export function parseDelimitedWithMapping(
  rawText: string,
  filename: string,
  mapping: CsvMappingConfig
): WaveformDataset {
  const preview = inspectDelimitedText(rawText, mapping.delimiter, mapping.decimalComma);
  if (!preview) throw new Error('Tabular file needs at least 2 non-empty rows.');

  const cleaned = rawText.replace(/^\uFEFF/, '');
  const allLines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#') && !l.startsWith('%') && !l.startsWith('//'));
  const dataLines = preview.hasHeader ? allLines.slice(1) : allLines;
  const colCount = preview.headers.length;
  const sep = preview.delimiter;
  const decimalComma = preview.decimalComma;
  const lim = waveformLimits();
  checkCount('rows', dataLines.length, lim.maxRows);
  checkCount('channels', colCount, lim.maxChannels);
  checkValues(dataLines.length, colCount);

  const xCol = mapping.xColumn;
  const yCols = mapping.includeColumns.filter(
    (c) => c >= 0 && c < colCount && (xCol === 'index' || c !== xCol)
  );
  if (yCols.length === 0) {
    throw new Error('Select at least one Y channel column to plot.');
  }

  const parsedRows: { xVal: number; ys: number[] }[] = [];
  let skippedRows = 0;
  let tsOrigin: number | null = null;
  let usedTimestamps = false;
  let tsDated = false;

  for (let r = 0; r < dataLines.length; r++) {
    const parts = splitRow(dataLines[r], sep);
    if (parts.length < colCount) {
      skippedRows++;
      continue;
    }

    let xVal: number;
    if (xCol === 'index') {
      const fs = mapping.sampleRateHz && mapping.sampleRateHz > 0 ? mapping.sampleRateHz : null;
      xVal = fs ? parsedRows.length / fs : parsedRows.length;
    } else {
      const rawX = parts[xCol];
      const numX = parseNumericToken(rawX, decimalComma);
      if (Number.isFinite(numX)) {
        xVal = numX;
      } else {
        const ts = parseTimestampSeconds(rawX);
        if (!Number.isFinite(ts)) {
          skippedRows++;
          continue;
        }
        if (tsOrigin === null) {
          tsOrigin = ts;
          tsDated = timestampKind(rawX) === 'date';
        }
        xVal = ts - tsOrigin;
        usedTimestamps = true;
      }
    }

    const ys = new Array<number>(yCols.length);
    let anyFinite = false;
    for (let j = 0; j < yCols.length; j++) {
      const v = parseNumericToken(parts[yCols[j]], decimalComma);
      ys[j] = v;
      if (Number.isFinite(v)) anyFinite = true;
    }
    if (anyFinite) parsedRows.push({ xVal, ys });
  }

  if (parsedRows.length < 2) {
    throw new Error('Could not parse at least 2 valid numeric rows with the selected columns.');
  }

  const n = parsedRows.length;
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = parsedRows[i].xVal;

  const runLabel = mapping.runLabel?.trim() || basenameNoExt(filename);
  const warnings: string[] = [];
  if (skippedRows > 0) warnings.push(`Skipped ${skippedRows} malformed or non-numeric row(s).`);
  if (usedTimestamps) warnings.push('Converted timestamp column to elapsed seconds from start.');

  let xName = 'Sample';
  let xUnit = '';
  if (xCol === 'index') {
    if (mapping.sampleRateHz && mapping.sampleRateHz > 0) {
      xName = 'Time';
      xUnit = 's';
    }
  } else {
    const info = inferUnitFromName(preview.headers[xCol]);
    xName = info.cleanName || 'X';
    xUnit = usedTimestamps ? 's' : info.unit;
  }

  const channels: WaveformChannel[] = yCols.map((colIdx, j) => {
    const arr = new Float64Array(n);
    for (let i = 0; i < n; i++) arr[i] = parsedRows[i].ys[j];
    const info = inferUnitFromName(preview.headers[colIdx]);
    return {
      id: makeWaveformId('ch', `${runLabel}:${info.cleanName}:${colIdx}`),
      name: info.cleanName || `ch_${colIdx}`,
      unit: info.unit,
      kind: 'analog',
      values: arr,
      group: runLabel,
    };
  });

  const format: WaveformFormat = sep === '\t' ? 'tsv' : 'csv';
  const isFreq = xUnit.toLowerCase() === 'hz' || xName.toLowerCase().includes('freq');

  return {
    id: makeWaveformId('ds', `${filename}:${n}`),
    name: filename,
    runLabel,
    format,
    x,
    xName,
    xUnit,
    xLogDefault: isFreq,
    ...(usedTimestamps && tsDated && tsOrigin !== null ? { timeOrigin: tsOrigin } : {}),
    sampleRateHz:
      mapping.sampleRateHz && mapping.sampleRateHz > 0
        ? mapping.sampleRateHz
        : isFreq
          ? undefined
          : estimateSampleRate(x, xUnit),
    channels,
    warnings,
  };
}
