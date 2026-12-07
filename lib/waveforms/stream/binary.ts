/**
 * Streaming binary readers (P4a): WAV, .npy and binary real SPICE .raw. The header is read from the first bytes with
 * the whole-file readers' own header code (`npyLayout`, `spiceRawLayout`, the WAV chunk walk), the row count is then
 * known, so the columns are made once at the precision for it (`ColumnSink` with `exact`), and the body is decoded
 * chunk by chunk (a value cut by a chunk boundary waits for the next chunk). Equal to `parseWavBuffer`,
 * `parseNpyBuffer` and `parseSpiceRawBuffer`; files these readers do not stream (complex or ASCII .raw, a WAV whose
 * data chunk starts past the first 1 MiB) are read whole by them.
 */

import { checkCount, waveformLimits, type StoragePrecision } from '../limits';
import { npyLayout, parseNpyBuffer, parseWavBuffer } from '../loaders';
import { isRawHeaderStart, parseSpiceRawBuffer, rawSweep, spiceRawLayout, unitForSpiceType } from '../spiceRaw';
import { basenameNoExt, estimateSampleRate, makeWaveformId, type ParseOptions, type WaveformChannel, type WaveformDataset } from '../types';
import { sourceField, sourceInfo } from '../sourceInfo';
import { ColumnSink } from './columns';
import type { StreamedRead } from './csv';
import { type ByteSource, eachChunk, pieceUnits, type StreamControl, Ticker } from './source';

const HEAD_BYTES = 1 << 20;

async function readAll(source: ByteSource): Promise<ArrayBuffer> {
  const u8 = await source.read(0, source.size);
  return u8.byteOffset === 0 && u8.byteLength === u8.buffer.byteLength ? (u8.buffer as ArrayBuffer) : (u8.slice().buffer as ArrayBuffer);
}

/**
 * Feeds the body from `from` to `decode` in whole units of `unit` bytes: `decode(view, units, first)` gets a view over
 * whole units and the index of the first. Pauses when a slice is due between pieces of `PIECE_BYTES` (F55).
 */
export async function eachUnit(
  source: ByteSource,
  from: number,
  unit: number,
  units: number,
  ticker: Ticker,
  control: StreamControl,
  sink: ColumnSink,
  decode: (view: DataView, count: number, first: number) => void
): Promise<void> {
  let carry: Uint8Array | null = null;
  let done = 0;
  const PIECE = pieceUnits(unit);
  await eachChunk(source, from, ticker, control, () => sink.rows, async (bytes) => {
    let buf = bytes;
    if (carry !== null) {
      buf = new Uint8Array(carry.length + bytes.length);
      buf.set(carry);
      buf.set(bytes, carry.length);
      carry = null;
    }
    const whole = Math.min(units - done, Math.floor(buf.length / unit));
    for (let k = 0; k < whole; k += PIECE) {
      const m = Math.min(PIECE, whole - k);
      decode(new DataView(buf.buffer, buf.byteOffset + k * unit, m * unit), m, done);
      done += m;
      // The pyramids advance after every piece, so their work counts in the slice it belongs to.
      control.onRows?.(sink);
      await ticker.tick();
    }
    if (done < units && buf.length > whole * unit) carry = buf.slice(whole * unit);
  });
}

/** Reads a WAV file as it arrives; equal to `parseWavBuffer`. */
export async function streamWav(source: ByteSource, filename: string, options: ParseOptions & { precision?: StoragePrecision }, control: StreamControl = {}): Promise<StreamedRead> {
  const ticker = new Ticker(control);
  const size = source.size;
  const head = await source.read(0, Math.min(size, HEAD_BYTES));
  const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
  const ascii = (off: number, len: number) => String.fromCharCode(...head.subarray(off, off + len));
  if (size < 44 || ascii(0, 4) !== 'RIFF' || ascii(8, 4) !== 'WAVE') throw new Error('Invalid WAV file header.');
  let audioFormat = 1;
  let numChannels = 1;
  let sampleRate = 44100;
  let bitsPerSample = 16;
  let dataStart = -1;
  let dataSize = 0;
  let pos = 12;
  while (pos + 8 <= size) {
    if (pos + 24 > head.length && head.length < size) return wholeRead(parseWavBuffer(await readAll(source), filename, options));
    const id = ascii(pos, 4);
    const chunk = view.getUint32(pos + 4, true);
    if (id === 'fmt ') {
      audioFormat = view.getUint16(pos + 8, true);
      numChannels = view.getUint16(pos + 10, true);
      sampleRate = view.getUint32(pos + 12, true);
      bitsPerSample = view.getUint16(pos + 22, true);
    } else if (id === 'data') {
      dataStart = pos + 8;
      dataSize = Math.min(chunk, size - dataStart);
      break;
    }
    pos += 8 + chunk + (chunk % 2);
  }
  if (dataStart < 0 || numChannels < 1 || sampleRate < 1) throw new Error('WAV file missing valid fmt/data chunks.');
  const bytesPerSample = Math.ceil(bitsPerSample / 8);
  const frameSize = bytesPerSample * numChannels;
  if (frameSize < 1) throw new Error('WAV file missing valid fmt/data chunks.');
  const nFrames = Math.floor(dataSize / frameSize);
  if (nFrames < 2) throw new Error('WAV file contains fewer than 2 samples.');
  const lim = waveformLimits();
  checkCount('channels', numChannels, lim.maxChannels);
  const sink = new ColumnSink(numChannels, options.precision ?? 'f64', nFrames, numChannels + 1, true, true);
  await sink.allocateSliced(ticker);
  const x = sink.x;
  const ch = sink.channels;
  await ticker.tick();
  const kind = audioFormat === 3 && bitsPerSample === 32 ? 1 : audioFormat === 3 && bitsPerSample === 64 ? 2 : bitsPerSample;
  await eachUnit(source, dataStart, frameSize, nFrames, ticker, control, sink, (v, count, first) => {
    let o = 0;
    for (let f = first; f < first + count; f++) {
      x[f] = f / sampleRate;
      for (let c = 0; c < numChannels; c++) {
        let val = 0;
        switch (kind) {
          case 1: val = v.getFloat32(o, true); break;
          case 2: val = v.getFloat64(o, true); break;
          case 8: val = (v.getUint8(o) - 128) / 128; break;
          case 16: val = v.getInt16(o, true) / 32768; break;
          case 24: val = ((v.getInt8(o + 2) << 16) | (v.getUint8(o + 1) << 8) | v.getUint8(o)) / 8388608; break;
          case 32: val = v.getInt32(o, true) / 2147483648; break;
        }
        ch[c][f] = val;
        o += bytesPerSample;
      }
    }
    sink.rows = first + count;
  });
  ticker.end();
  sink.rows = nFrames;
  control.onRows?.(sink);
  const runLabel = options.runLabel || basenameNoExt(filename);
  const channels: WaveformChannel[] = ch.map((arr, idx) => ({
    id: makeWaveformId('ch', `${runLabel}:ch${idx}`),
    name: numChannels === 1 ? 'Audio' : `Ch ${idx + 1}`,
    unit: 'FS',
    kind: 'analog',
    values: arr as Float64Array,
    group: runLabel,
  }));
  return wholeRead({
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
    sourceInfo: sourceInfo('wav', [
      sourceField('Audio format', audioFormat === 1 ? 'PCM' : audioFormat === 3 ? 'IEEE float' : audioFormat === 0xfffe ? 'extensible' : String(audioFormat)),
      sourceField('Channels', numChannels),
      sourceField('Sample rate', sampleRate, 'Hz'),
      sourceField('Bits per sample', bitsPerSample),
      sourceField('Frames', nFrames),
    ], { byteOrder: 'little', dataFormat: `${audioFormat === 3 ? 'float' : 'PCM'} ${bitsPerSample}-bit` }),
  });
}

function wholeRead(ds: WaveformDataset): StreamedRead {
  return { ds, skipped: { malformed: 0, empty: 0, first: null } };
}

/** Reads a .npy file as it arrives; equal to `parseNpyBuffer`. */
export async function streamNpy(source: ByteSource, filename: string, options: ParseOptions & { precision?: StoragePrecision }, control: StreamControl = {}): Promise<StreamedRead> {
  const ticker = new Ticker(control);
  const head = await source.read(0, Math.min(source.size, 12 + 65536 + 16));
  const L = npyLayout(head, source.size, filename);
  const nRows = L.dims[0];
  const nCols = L.dims.length === 2 ? L.dims[1] : 1;
  if (!(L.typeCode in GETTERS)) return wholeRead(parseNpyBuffer(await readAll(source), filename, options));
  const sink = new ColumnSink(nCols, options.precision ?? 'f64', nRows, nCols + 1, true, true);
  await sink.allocateSliced(ticker);
  const x = sink.x;
  const ch = sink.channels;
  const get = GETTERS[L.typeCode];
  const le = L.littleEndian;
  const size = L.itemSize;
  await ticker.tick();
  await eachUnit(source, L.dataOffset, size, L.total, ticker, control, sink, (v, count, first) => {
    if (L.fortranOrder) {
      let c = Math.floor(first / nRows);
      let r = first - c * nRows;
      for (let k = 0; k < count; k++) {
        if (c === 0) x[r] = r;
        ch[c][r] = get(v, k * size, le);
        if (++r === nRows) {
          r = 0;
          c++;
        }
      }
      // Rows are complete only once the last column is reached.
      sink.rows = c === nCols - 1 ? r : c >= nCols ? nRows : 0;
    } else {
      let r = Math.floor(first / nCols);
      let c = first - r * nCols;
      for (let k = 0; k < count; k++) {
        if (c === 0) x[r] = r;
        ch[c][r] = get(v, k * size, le);
        if (++c === nCols) {
          c = 0;
          r++;
        }
      }
      sink.rows = r;
    }
  });
  ticker.end();
  sink.rows = nRows;
  control.onRows?.(sink);
  const runLabel = options.runLabel || basenameNoExt(filename);
  const channels: WaveformChannel[] = ch.map((arr, c) => ({
    id: makeWaveformId('ch', `${runLabel}:col${c}`),
    name: nCols === 1 ? runLabel : `col_${c}`,
    unit: '',
    kind: 'analog',
    values: arr as Float64Array,
    group: runLabel,
  }));
  return wholeRead({
    id: options.id || makeWaveformId('ds', `${filename}:${nRows}`),
    name: filename,
    runLabel,
    format: 'npy',
    x,
    xName: 'Sample',
    xUnit: '',
    channels,
    warnings: [],
    sourceInfo: sourceInfo('npy', [
      sourceField('dtype', L.descr),
      sourceField('Shape', `(${L.dims.join(', ')})`),
      sourceField('Fortran order', L.fortranOrder ? 'yes' : 'no'),
    ], { byteOrder: L.itemSize === 1 ? undefined : L.littleEndian ? 'little' : 'big', dataFormat: L.descr }),
  });
}

const GETTERS: Record<string, (v: DataView, o: number, le: boolean) => number> = {
  f8: (v, o, le) => v.getFloat64(o, le),
  f4: (v, o, le) => v.getFloat32(o, le),
  i4: (v, o, le) => v.getInt32(o, le),
  u4: (v, o, le) => v.getUint32(o, le),
  i2: (v, o, le) => v.getInt16(o, le),
  u2: (v, o, le) => v.getUint16(o, le),
  i1: (v, o) => v.getInt8(o),
  u1: (v, o) => v.getUint8(o),
};

/**
 * Reads a SPICE .raw file as it arrives (binary, real values); others are read whole, and so are files of several
 * plots (N2a: ngspice's appended runs). Equal to `parseSpiceRawBuffer`. `logBytes`: the paired LTspice `.log` (N2a).
 */
export async function streamSpiceRaw(source: ByteSource, filename: string, runLabelOverride: string | undefined, precision: StoragePrecision, control: StreamControl = {}, logBytes?: Uint8Array): Promise<StreamedRead> {
  const ticker = new Ticker(control);
  const head = await source.read(0, Math.min(source.size, 512 * 1024));
  const L = spiceRawLayout(head, source.size);
  const bodyEnd = L.dataOffset + L.points * L.stride;
  const more = L.mode === 'binary' && bodyEnd < source.size && isRawHeaderStart(await source.read(bodyEnd, Math.min(source.size, bodyEnd + 64)));
  if (L.mode !== 'binary' || L.isComplex || more) return wholeRead(parseSpiceRawBuffer(await readAll(source), filename, runLabelOverride, logBytes));
  const { nVars, meta, useMixedFloat32, isDouble, stride } = L;
  const points = L.points;
  // X is column 0 of the reader (float64); the variables after it are the channels.
  const sink = new ColumnSink(nVars - 1, precision, points, nVars, true, true);
  await sink.allocateSliced(ticker);
  const x = sink.x;
  const ch = sink.channels;
  await ticker.tick();
  await eachUnit(source, L.dataOffset, stride, points, ticker, control, sink, (v, count, first) => {
    let pos = 0;
    for (let p = first; p < first + count; p++) {
      if (useMixedFloat32) {
        x[p] = Math.abs(v.getFloat64(pos, true));
        pos += 8;
        for (let k = 1; k < nVars; k++, pos += 4) ch[k - 1][p] = v.getFloat32(pos, true);
      } else if (isDouble) {
        x[p] = v.getFloat64(pos, true);
        pos += 8;
        for (let k = 1; k < nVars; k++, pos += 8) ch[k - 1][p] = v.getFloat64(pos, true);
      } else {
        x[p] = v.getFloat32(pos, true);
        pos += 4;
        for (let k = 1; k < nVars; k++, pos += 4) ch[k - 1][p] = v.getFloat32(pos, true);
      }
    }
    sink.rows = first + count;
  });
  ticker.end();
  if (points < 2) throw new Error('SPICE .raw file parsed fewer than 2 valid data points.');
  sink.rows = points;
  control.onRows?.(sink);
  const xVar = meta.variables[0];
  const xUnit = unitForSpiceType(xVar.varType, xVar.name);
  const isFreq = xUnit === 'Hz' || xVar.name.toLowerCase().includes('freq');
  const runLabel = runLabelOverride || basenameNoExt(filename);
  const sweep = rawSweep(x, points, meta.flags, [], logBytes, L.warnings);
  const channels: WaveformChannel[] = [];
  for (let k = 1; k < nVars; k++) {
    const metaVar = meta.variables[k];
    channels.push({
      id: makeWaveformId('ch', `${runLabel}:${metaVar.name}`),
      name: metaVar.name,
      unit: unitForSpiceType(metaVar.varType, metaVar.name),
      kind: 'analog',
      values: ch[k - 1] as Float64Array,
      group: runLabel,
    });
  }
  return wholeRead({
    ...(sweep ? { sweep } : {}),
    id: makeWaveformId('ds', `${filename}:${points}`),
    name: meta.title || filename,
    runLabel,
    format: 'spice-raw',
    x,
    xName: xVar.name || (isFreq ? 'Frequency' : 'Time'),
    xUnit,
    xLogDefault: isFreq,
    sampleRateHz: isFreq ? undefined : estimateSampleRate(x, xUnit),
    channels,
    warnings: L.warnings,
    sourceInfo: sourceInfo('spiceRaw', [
      sourceField('Title', meta.title),
      sourceField('Plotname', meta.plotName),
      sourceField('Flags', meta.flags.join(' ')),
      sourceField('Variables', nVars),
      sourceField('Points', points),
    ], { byteOrder: 'little', dataFormat: useMixedFloat32 ? 'float64 time, float32 values' : isDouble ? 'float64' : 'float32' }),
  });
}
