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
import { buildSweep, findRunStarts, parseStepLog, SWEEP_LIMITS, type SweepInfo } from './spiceSweep';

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
    // N2a: only LTspice writes it (UTF-16 header or its name in `Command:`), so a cut ngspice file is not taken for one.
    useMixedFloat32 = !isComplex && !meta.flags.includes('double') && (utf16 || /ltspice/i.test(headerText)) && remaining >= expectedLtspiceMixed && remaining < expectedAllDouble;
    stride = isComplex ? nVars * 16 : useMixedFloat32 ? 8 + (nVars - 1) * 4 : nVars * (isDouble ? 8 : 4);
    const maxPts = Math.floor(remaining / stride);
    if (maxPts < nPoints) {
      warnings.push(`Truncated binary .raw data: read ${maxPts} of ${nPoints} points.`);
      points = maxPts;
    }
  }
  return { utf16, mode, dataOffset, meta, isComplex, isDouble, nVars, nPoints, allocPoints, useMixedFloat32, stride, points, warnings };
}


const TITLE = [0x54, 0x69, 0x74, 0x6c, 0x65, 0x3a]; // "Title:"

/** Whether `b` (after blank lines and NULs) starts with a `Title:` line, single-byte or UTF-16LE: another plot (N2a). */
export function isRawHeaderStart(b: Uint8Array): boolean {
  let i = 0;
  while (i < b.length && (b[i] === 0x0a || b[i] === 0x0d || b[i] === 0x20 || b[i] === 0x09 || b[i] === 0)) i++;
  if (b[i] === 0xff && b[i + 1] === 0xfe) i += 2;
  const utf16 = b[i + 1] === 0 && b[i] === TITLE[0];
  for (let k = 0; k < TITLE.length; k++) {
    if (b[i + (utf16 ? 2 * k : k)] !== TITLE[k]) return false;
    if (utf16 && b[i + 2 * k + 1] !== 0) return false;
  }
  return true;
}

/** The first line start after `from` that begins `Title:` (an ASCII body ends there), or `b.length`. */
function nextTitle(b: Uint8Array, from: number, utf16: boolean): number {
  const w = utf16 ? 2 : 1;
  for (let i = from; i + TITLE.length * w < b.length; i++) {
    if (b[i] !== 0x0a || (utf16 && b[i + 1] !== 0)) continue;
    const s = i + w;
    let ok = true;
    for (let k = 0; k < TITLE.length && ok; k++) ok = b[s + k * w] === TITLE[k] && (!utf16 || b[s + k * w + 1] === 0);
    if (ok) return s;
  }
  return b.length;
}

/** One plot of a file: its layout and columns (re and, for complex plots, im), `points` read; `end` the byte after it. */
interface RawBlock {
  L: SpiceRawLayout;
  re: Float64Array[];
  im: Float64Array[] | null;
  points: number;
  end: number;
}

function readBlock(bytes: Uint8Array, at: number): RawBlock {
  const b = bytes.subarray(at);
  const L = spiceRawLayout(b, b.length);
  const { utf16, mode, dataOffset, isComplex, isDouble, nVars, allocPoints, useMixedFloat32 } = L;
  const re: Float64Array[] = Array.from({ length: nVars }, () => new Float64Array(allocPoints));
  const im: Float64Array[] | null = isComplex ? Array.from({ length: nVars }, () => new Float64Array(allocPoints)) : null;
  if (mode === 'binary') {
    const view = new DataView(b.buffer, b.byteOffset + dataOffset, b.length - dataOffset);
    const points = L.points;
    let pos = 0;
    for (let p = 0; p < points; p++) {
      for (let v = 0; v < nVars; v++) {
        if (im) {
          re[v][p] = view.getFloat64(pos, true);
          im[v][p] = view.getFloat64(pos + 8, true);
          pos += 16;
        } else if (useMixedFloat32) {
          if (v === 0) {
            // LTspice sometimes stores negative time markers for stepped runs; use abs
            re[v][p] = Math.abs(view.getFloat64(pos, true));
            pos += 8;
          } else {
            re[v][p] = view.getFloat32(pos, true);
            pos += 4;
          }
        } else if (isDouble) {
          re[v][p] = view.getFloat64(pos, true);
          pos += 8;
        } else {
          re[v][p] = view.getFloat32(pos, true);
          pos += 4;
        }
      }
    }
    return { L, re, im, points, end: at + dataOffset + points * L.stride };
  }
  // ASCII Values section, up to the next plot's `Title:` line (ngspice appends plots, N2a).
  const bodyEnd = nextTitle(b, dataOffset, utf16);
  const bodyText = new TextDecoder(utf16 ? 'utf-16le' : 'utf-8').decode(b.subarray(dataOffset, bodyEnd));
  let p = -1;
  let v = 0;
  for (const rawLine of bodyText.split(/\r?\n/)) {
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
    if (im) {
      const parts = valueToken.split(',');
      const r = Number.parseFloat(parts[0]);
      const i = parts.length > 1 ? Number.parseFloat(parts[1]) : 0;
      re[v][p] = Number.isFinite(r) ? r : 0;
      im[v][p] = Number.isFinite(i) ? i : 0;
    } else {
      const val = Number.parseFloat(valueToken);
      re[v][p] = Number.isFinite(val) ? val : 0;
    }
    v++;
  }
  return { L, re, im, points: Math.max(0, Math.min(allocPoints, p + 1)), end: at + bodyEnd };
}

const sameVars = (a: SpiceRawLayout, b: SpiceRawLayout): boolean =>
  a.isComplex === b.isComplex && a.nVars === b.nVars && a.meta.variables.every((v, i) => v.name === b.meta.variables[i].name);

/**
 * Every plot of a file (N2a): the first, then each further plot with the same variables that follows it (ngspice's
 * `appendwrite` loops); a plot with other variables or a damaged header ends the list with a warning. Points are
 * capped in total and plots at `SWEEP_LIMITS.maxRuns`.
 */
export function readRawBlocks(bytes: Uint8Array): RawBlock[] {
  const blocks = [readBlock(bytes, 0)];
  const first = blocks[0].L;
  let total = blocks[0].points;
  let at = blocks[0].end;
  while (at < bytes.length && blocks.length < SWEEP_LIMITS.maxRuns && isRawHeaderStart(bytes.subarray(at, at + 64))) {
    let next: RawBlock;
    try {
      next = readBlock(bytes, at);
    } catch {
      first.warnings.push(`Plot ${blocks.length + 1} of the file has a damaged header: it and the plots after it were left out.`);
      break;
    }
    if (!sameVars(first, next.L)) {
      first.warnings.push(`Plot ${blocks.length + 1} of the file has other variables: it and the plots after it were left out.`);
      break;
    }
    if (next.end <= at) break;
    total += next.points;
    checkCount('rows', total, waveformLimits().maxRows);
    first.warnings.push(...next.L.warnings);
    blocks.push(next);
    at = next.end;
  }
  return blocks;
}

/** dB and unwrapped degrees of re + j·im, the unwrap starting again at each run start (N2a). */
function dbDeg(re: Float64Array, im: Float64Array, starts: ReadonlySet<number>): { db: Float64Array; deg: Float64Array } {
  const n = re.length;
  const db = new Float64Array(n);
  const deg = new Float64Array(n);
  let prev = 0;
  for (let i = 0; i < n; i++) {
    db[i] = 20 * Math.log10(Math.max(Math.hypot(re[i], im[i]), 1e-18));
    let ph = (Math.atan2(im[i], re[i]) * 180) / Math.PI;
    if (i > 0 && !starts.has(i)) {
      while (ph - prev > 180) ph -= 360;
      while (ph - prev < -180) ph += 360;
    }
    prev = ph;
    deg[i] = ph;
  }
  return { db, deg };
}

/**
 * The sweep record of a read (N2a): runs at the plots of an appended file, else, for a `stepped` file, where X goes back.
 * Parameter values from the paired `.log` (`logBytes`), else none (LTspice's header holds no step values). `undefined`
 * for a file of one plain run.
 */
export function rawSweep(x: ArrayLike<number>, n: number, flags: readonly string[], plotStarts: readonly number[], logBytes: Uint8Array | undefined, warnings: string[], plotLabels?: readonly string[]): SweepInfo | undefined {
  const stepped = flags.includes('stepped');
  if (plotStarts.length < 2 && !stepped) return undefined;
  const starts = plotStarts.length >= 2 ? plotStarts.slice() : findRunStarts(x, n);
  return buildSweep(starts, n, logBytes ? parseStepLog(logBytes) : null, warnings, plotStarts.length >= 2 ? plotLabels : undefined);
}

export function parseSpiceRawBuffer(buffer: ArrayBuffer, filename: string, runLabelOverride?: string, logBytes?: Uint8Array): WaveformDataset {
  const blocks = readRawBlocks(new Uint8Array(buffer));
  const L = blocks[0].L;
  const { meta, isComplex, nVars, warnings } = L;
  const n = blocks.reduce((a, b) => a + b.points, 0);
  if (n < 2) throw new Error('SPICE .raw file parsed fewer than 2 valid data points.');
  // One plot: its columns as they are; several: joined end to end.
  const join = (pick: (b: RawBlock) => Float64Array): Float64Array => {
    if (blocks.length === 1) return pick(blocks[0]).subarray(0, n);
    const out = new Float64Array(n);
    let at = 0;
    for (const b of blocks) {
      out.set(pick(b).subarray(0, b.points), at);
      at += b.points;
    }
    return out;
  };
  const plotStarts: number[] = [];
  let at = 0;
  for (const b of blocks) {
    plotStarts.push(at);
    at += b.points;
  }
  const x = join((b) => b.re[0]);
  const labels = blocks.map((b, i) => b.L.meta.plotName || `plot ${i + 1}`);
  const sweep = rawSweep(x, n, meta.flags, blocks.length > 1 ? plotStarts : [], logBytes, warnings, labels);
  const runStarts = new Set(sweep ? sweep.runs.map((r) => r.start) : [0]);

  const xVar = meta.variables[0];
  const xUnit = unitForSpiceType(xVar.varType, xVar.name);
  const isFreq = xUnit === 'Hz' || xVar.name.toLowerCase().includes('freq');
  const runLabel = runLabelOverride || basenameNoExt(filename);

  const channels: WaveformChannel[] = [];
  for (let v = 1; v < nVars; v++) {
    const metaVar = meta.variables[v];
    if (isComplex) {
      const { db, deg } = dbDeg(join((b) => b.re[v]), join((b) => (b.im as Float64Array[])[v]), runStarts);
      channels.push({ id: makeWaveformId('ch', `${runLabel}:${metaVar.name}:dB`), name: `${metaVar.name} [dB]`, unit: 'dB', kind: 'analog', values: db, group: runLabel });
      channels.push({ id: makeWaveformId('ch', `${runLabel}:${metaVar.name}:deg`), name: `${metaVar.name} [deg]`, unit: 'deg', kind: 'analog', values: deg, group: runLabel });
    } else {
      const unit = unitForSpiceType(metaVar.varType, metaVar.name);
      channels.push({ id: makeWaveformId('ch', `${runLabel}:${metaVar.name}`), name: metaVar.name, unit, kind: 'analog', values: join((b) => b.re[v]), group: runLabel });
    }
  }

  const ds: WaveformDataset = {
    id: makeWaveformId('ds', `${filename}:${n}`),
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
  if (sweep) ds.sweep = sweep;
  return ds;
}
