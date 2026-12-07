/**
 * Streaming entry point (P4a): reads a file of any format the plotter opens from a `ByteSource` in chunks, choosing the
 * reader as `parseWaveformFile` / the data core's `load` do (by name, then by the first 1 MiB of text). CSV/TSV,
 * VCD, WAV, .npy and binary real .raw stream; .npz, JSON, Touchstone, the R&S VNA ASCII export and text or complex .raw files are read whole
 * by the whole-file readers (they are small, or zip archives). The whole-file API of `loaders.ts` is unchanged.
 *
 * N1b-1: before the choice by name, the file is recognised by its content (`detectSource`, ../detect.ts: the first
 * 4 KiB and the last 8 bytes). A format recognised but not read yet, an ambiguous file, a binary file no reader claims
 * and the refused kinds (an encrypted Parquet footer, a TDMS index) stop with a `FormatError`, so a binary file never
 * reaches the CSV reader; WAV and .npy are read by content whatever their name. With `options.raw` (the import error
 * card's "Read as raw samples") the file is read as raw samples instead (stream/raw.ts).
 * N1b-2: Keysight/Agilent and Rigol `.bin` files are read by stream/keysightBin.ts, before any RTB data name.
 * N1b-3: every Rigol `.wfm` family by stream/rigolWfm.ts (with rigolWfmOld.ts and rigolDho.ts).
 * N1b-4: Tektronix `.wfm` (WFM#001–#003) by stream/tekWfm.ts and `.isf` by stream/tekIsf.ts.
 * N1b-5: LeCroy `.trc` by stream/lecroyTrc.ts; N1b-6: MATLAB v5 `.mat` by stream/mat5.ts (elements in ../mat5.ts).
 * N1c-1: HDF5 and MATLAB v7.3 by stream/hdf5.ts (the HDF5 library h5wasm, ../h5runtime.ts, loaded only then).
 * N1c-2: NI TDMS by stream/tdms.ts (segments and metadata in ../tdms.ts).
 * N1c-3: Parquet by stream/parquet.ts (hyparquet and hyparquet-compressors, loaded only then).
 * N1d-2: Tektronix `.tiq`, `.siq` and `.siqh` + `.siqd` by stream/tekIq.ts; the SIQ pair comes as a `companion` like
 * the RTB pairs, and either file alone is refused naming the other (`RtbFileError` `siq-missing-*`).
 * N1d-3: Tektronix `.r3f` and `.r3h` + `.r3a` by stream/tekR3f.ts, the pair as the SIQ pair (`r3-missing-*`).
 */

import { detectSource, formatError, refusesRead } from '../detect';
import { checkHeader, waveformLimits, type StoragePrecision } from '../limits';
import { parseNpzBufferAsync, parseWaveformText } from '../loaders';
import { isRtbDataName, isRtbHeader, RTB_MAX_HEADER_BYTES, RTB_SNIFF_BYTES, RtbFileError, rtbDataNames, rtbHeaderName } from '../rsRtb';
import { sourceField, sourceInfo } from '../sourceInfo';
import { looksTouchstone } from '../touchstone';
import { isZnbCsv } from '../znbCsv';
import { isHmcLog, streamHmcLog } from '../hmcLog';
import type { WaveformDataset, WaveformFormat } from '../types';
import { vcdReader } from '../vcd';
import { streamNpy, streamSpiceRaw, streamWav } from './binary';
import { SWEEP_LIMITS } from '../spiceSweep';
import { type DelimitedStreamOptions, streamDelimited, type StreamedRead } from './csv';
import { type RawSampleOptions, streamRawSamples } from './raw';
import { streamKeysightBin } from './keysightBin';
import { streamRigolWfm } from './rigolWfm';
import { streamTekIsf } from './tekIsf';
import { streamTekWfm } from './tekWfm';
import { streamLecroyTrc } from './lecroyTrc';
import { streamMat5 } from './mat5';
import { streamHdf5 } from './hdf5';
import { streamTdms } from './tdms';
import { streamParquet } from './parquet';
import { streamRtbPair } from './rsRtb';
import { isSiqHeaderOnly, SIQ_SNIFF_BYTES, streamSiq, streamSiqPair, streamTiq } from './tekIq';
import { isR3HeaderOnly, R3_HEADER_BYTES, streamR3f, streamR3Pair } from './tekR3f';
import { R3_DATA_NAME, SIQ_DATA_NAME, siqPartner, tekPartner } from '../tekIqNames';
import { type ByteSource, eachChunk, LineSplitter, LoadCancelledError, type StreamControl, Ticker } from './source';

export { byteSource, LoadCancelledError, type ByteSource, type ColumnsView, type StreamControl, type StreamProgress } from './source';
export { streamRtbPair } from './rsRtb';
export { readSiqLayout, readSiqPairLayout, readTiqLayout, streamSiq, streamSiqPair, streamTiq } from './tekIq';
export { readR3fLayout, readR3PairLayout, streamR3f, streamR3Pair } from './tekR3f';
export { readBinLayout, streamKeysightBin } from './keysightBin';
export { readRigolWfmLayout, streamRigolWfm } from './rigolWfm';
export { readTekWfmLayout, streamTekWfm } from './tekWfm';
export { readIsfLayout, streamTekIsf } from './tekIsf';
export { readLecroyLayout, streamLecroyTrc } from './lecroyTrc';
export { streamMat5 } from './mat5';
export { streamHdf5 } from './hdf5';
export { streamTdms } from './tdms';
export { streamParquet } from './parquet';
export { rawFrames, rawOptionsProblem, RAW_SAMPLE_BYTES, streamRawSamples, type RawSampleOptions } from './raw';
export { FormatError, RAW_SAMPLE_TYPES, type ByteOrder, type RawSampleType } from '../detect';
export { fixOptions, ImportLineError, type BadLinePolicy, type Delimiter, type DelimitedStreamOptions, type ImportFixId, type ImportIssue, type SkippedLines, type StreamedRead } from './csv';

const SNIFF_BYTES = 1 << 20;

export interface StreamOptions extends DelimitedStreamOptions {
  precision?: StoragePrecision;
  /**
   * N1r: the other file of a header and data pair (Rohde & Schwarz RTB2000 `.BXM`/`.BIN`, `.FXM`/`.FLT`), paired by
   * the page with `pairRtbFiles`. Either file may be the main one; it is used only when one of the two is an RTB header.
   */
  companion?: { name: string; source: ByteSource };
  /** N1b-1: read the file as raw samples with these settings (the import error card's form); nothing is detected. */
  raw?: RawSampleOptions;
}

/** Names whose readers check their own content (a binary file with one of them is not refused as unknown). */
const BINARY_NAME = /.(raw|npy|npz|wav)$/i;

async function sniffRtb(source: ByteSource): Promise<boolean> {
  return source.size <= RTB_MAX_HEADER_BYTES && isRtbHeader(await source.read(0, Math.min(source.size, RTB_SNIFF_BYTES)));
}

/** An RTB pair, or an RTB file alone (refused with the name of the file it needs); `null` for every other file. */
async function rtbRead(source: ByteSource, filename: string, options: StreamOptions, control: StreamControl): Promise<StreamedRead | null> {
  const c = options.companion;
  const opts = { precision: options.precision ?? 'f64', runLabel: options.runLabel };
  if (await sniffRtb(source)) {
    if (!c) throw new RtbFileError('missing-data', { file: filename, need: rtbDataNames(filename)[0] });
    return streamRtbPair(source, filename, c.source, c.name, opts, control);
  }
  if (!isRtbDataName(filename)) return null;
  if (c && (await sniffRtb(c.source))) return streamRtbPair(c.source, c.name, source, filename, opts, control);
  // A data file has no header of its own: never read by another reader.
  throw new RtbFileError('missing-header', { file: filename, need: rtbHeaderName(filename) });
}

async function sniffSiqHeader(source: ByteSource): Promise<boolean> {
  return isSiqHeaderOnly(await source.read(0, Math.min(source.size, SIQ_SNIFF_BYTES)), source.size);
}

/** N1d-2: a `.siqh` header with its `.siqd` (either may be the main file); `null` when neither is a SIQ header file. */
async function siqPair(source: ByteSource, filename: string, options: StreamOptions, control: StreamControl): Promise<StreamedRead | null> {
  const c = options.companion;
  if (!c) return null;
  const opts = { precision: options.precision ?? 'f64', runLabel: options.runLabel };
  if (await sniffSiqHeader(source)) return streamSiqPair(source, filename, c.source, c.name, opts, control);
  if (await sniffSiqHeader(c.source)) return streamSiqPair(c.source, c.name, source, filename, opts, control);
  return null;
}

async function sniffR3Header(source: ByteSource): Promise<boolean> {
  return source.size === R3_HEADER_BYTES && isR3HeaderOnly(await source.read(0, Math.min(source.size, 4096)), source.size);
}

/** N1d-3: a `.r3h` header with its `.r3a` (either may be the main file); `null` when neither is an R3H header file. */
async function r3Pair(source: ByteSource, filename: string, options: StreamOptions, control: StreamControl): Promise<StreamedRead | null> {
  const c = options.companion;
  if (!c) return null;
  const opts = { precision: options.precision ?? 'f64', runLabel: options.runLabel };
  if (await sniffR3Header(source)) return streamR3Pair(source, filename, c.source, c.name, opts, control);
  if (await sniffR3Header(c.source)) return streamR3Pair(c.source, c.name, source, filename, opts, control);
  return null;
}

/** N2a: the first `SWEEP_LIMITS.maxLogBytes` of an LTspice .log (its .step lines). */
async function stepLog(source: ByteSource): Promise<Uint8Array> {
  return source.read(0, Math.min(source.size, SWEEP_LIMITS.maxLogBytes));
}

function whole(ds: WaveformDataset): StreamedRead {
  return { ds, skipped: { malformed: 0, empty: 0, first: null } };
}

/** The reader of each format whose reader keeps no header (O1c: every dataset says which reader read it). */
const READER_OF: Partial<Record<WaveformFormat, string>> = { csv: 'text', tsv: 'text', vcd: 'vcd', npy: 'npz', json: 'json', touchstone: 'touchstone', 'spice-raw': 'spiceRaw' };

/**
 * Reads `source` (named `filename`) into a dataset, streaming where the format allows. The dataset's `sourceInfo`
 * names the reader and what it knows of the file's header (O1c); readers without one give the reader alone.
 */
export async function streamWaveform(source: ByteSource, filename: string, options: StreamOptions = {}, control: StreamControl = {}): Promise<StreamedRead> {
  const r = await readAny(source, filename, options, control);
  const ds = r.ds;
  if (!ds.sourceInfo) {
    const raw = options.raw;
    ds.sourceInfo = raw
      ? sourceInfo('rawSamples', [
          sourceField('Sample type', raw.sampleType),
          sourceField('Offset', raw.offset, 'B'),
          sourceField('Channels', raw.channels),
          sourceField('Interval', raw.interval, 's'),
          sourceField('Scale', raw.scale),
          sourceField('Value offset', raw.offsetValue ?? 0),
        ], { byteOrder: raw.byteOrder === 'be' ? 'big' : 'little', dataFormat: raw.sampleType })
      : sourceInfo(READER_OF[ds.format] ?? ds.format, []);
  }
  return r;
}

async function readAny(source: ByteSource, filename: string, options: StreamOptions, control: StreamControl): Promise<StreamedRead> {
  const lower = filename.toLowerCase();
  const precision = options.precision ?? 'f64';
  if (options.raw) return streamRawSamples(source, filename, options.raw, { runLabel: options.runLabel, precision }, control);
  // A data file paired with its RTB header has no header of its own: the pair is read before any content test.
  const paired = options.companion ? ((await siqPair(source, filename, options, control)) ?? (await r3Pair(source, filename, options, control)) ?? (await rtbRead(source, filename, options, control))) : null;
  if (paired) return paired;
  // N2a: an LTspice .raw with its .log (the .step values), either one the main file.
  const lc = options.companion;
  if (lc && /\.log$/i.test(filename) && /\.raw$/i.test(lc.name)) return streamSpiceRaw(lc.source, lc.name, options.runLabel, precision, control, await stepLog(source));
  // A `.siqd` or `.r3a` holds bare samples: read only with its header.
  if (SIQ_DATA_NAME.test(filename) && !options.companion) throw new RtbFileError('siq-missing-header', { file: filename, need: siqPartner(filename) });
  if (R3_DATA_NAME.test(filename) && !options.companion) throw new RtbFileError('r3-missing-header', { file: filename, need: tekPartner(filename) });
  const det = await detectSource(source, filename);
  if (refusesRead(det) || (det.kind === 'unknown' && !isRtbDataName(filename) && !BINARY_NAME.test(lower))) throw formatError(det, filename, source.size);
  // N1b-2: a Keysight/Rigol .bin is read by its content before an RTB data name (also .bin) is looked at.
  if (det.kind === 'format' && det.format === 'keysight-bin') return streamKeysightBin(source, filename, { runLabel: options.runLabel, precision }, control);
  if (det.kind === 'format' && det.format === 'rigol-wfm') return streamRigolWfm(source, filename, { runLabel: options.runLabel, precision }, control);
  if (det.kind === 'format' && det.format === 'tek-wfm') return streamTekWfm(source, filename, { runLabel: options.runLabel, precision }, control);
  if (det.kind === 'format' && det.format === 'tek-isf') return streamTekIsf(source, filename, { runLabel: options.runLabel, precision }, control);
  if (det.kind === 'format' && det.format === 'lecroy-trc') return streamLecroyTrc(source, filename, { runLabel: options.runLabel, precision }, control);
  if (det.kind === 'format' && det.format === 'mat5') return streamMat5(source, filename, { runLabel: options.runLabel, precision }, control);
  if (det.kind === 'format' && (det.format === 'hdf5' || det.format === 'mat73')) return streamHdf5(source, filename, det.format, { runLabel: options.runLabel, precision }, control);
  if (det.kind === 'format' && det.format === 'tdms') return streamTdms(source, filename, { runLabel: options.runLabel, precision }, control);
  if (det.kind === 'format' && det.format === 'parquet') return streamParquet(source, filename, { runLabel: options.runLabel, precision }, control);
  if (det.kind === 'format' && det.format === 'tek-tiq') return streamTiq(source, filename, { runLabel: options.runLabel, precision }, control);
  if (det.kind === 'format' && det.format === 'tek-siq') {
    if (det.family === 'siqh') throw new RtbFileError('siq-missing-data', { file: filename, need: siqPartner(filename) });
    return streamSiq(source, filename, { runLabel: options.runLabel, precision }, control);
  }
  if (det.kind === 'format' && det.format === 'tek-r3f') {
    if (det.family === 'r3h') throw new RtbFileError('r3-missing-data', { file: filename, need: /\.r3h$/i.test(filename) ? tekPartner(filename) : `${filename.replace(/\.[^.]*$/, '')}.r3a` });
    return streamR3f(source, filename, { runLabel: options.runLabel, precision }, control);
  }
  const rtb = options.companion ? null : await rtbRead(source, filename, options, control);
  if (rtb) return rtb;
  if (lower.endsWith('.raw')) return streamSpiceRaw(source, filename, options.runLabel, precision, control, lc && /\.log$/i.test(lc.name) ? await stepLog(lc.source) : undefined);
  if (lower.endsWith('.npy')) return streamNpy(source, filename, { runLabel: options.runLabel, precision }, control);
  if (lower.endsWith('.wav')) return streamWav(source, filename, { runLabel: options.runLabel, precision }, control);
  if (lower.endsWith('.npz')) {
    const all = await source.read(0, source.size);
    return whole(await parseNpzBufferAsync(all.slice().buffer as ArrayBuffer, filename, { runLabel: options.runLabel }));
  }
  if (det.kind === 'format' && det.format === 'wav') return streamWav(source, filename, { runLabel: options.runLabel, precision }, control);
  if (det.kind === 'format' && det.format === 'npy') return streamNpy(source, filename, { runLabel: options.runLabel, precision }, control);
  const head = new TextDecoder().decode(await source.read(0, Math.min(source.size, SNIFF_BYTES)), { stream: source.size > SNIFF_BYTES });
  // The patterns are looked for in the first 64 KiB, `$enddefinitions` in the first 1 MiB; then a new slice starts.
  const start = head.slice(0, 1 << 16);
  const trimmed = start.trimStart();
  if (lower.endsWith('.vcd') || head.includes('$enddefinitions')) return streamVcd(source, filename, options.runLabel, control);
  // N1d-4: R&S HMC8012 / HMC804x logs (a long USB log can have millions of rows): streamed by their own reader.
  if (isHmcLog(start)) return streamHmcLog(source, filename, { runLabel: options.runLabel, precision }, control);
  const wholeText =
    lower.endsWith('.json') ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[') ||
    looksTouchstone(start, lower) ||
    isZnbCsv(trimmed) ||
    (/^Title:/m.test(start) && /^Variables:/m.test(start));
  if (wholeText) {
    const text = new TextDecoder().decode(await source.read(0, source.size));
    return whole(parseWaveformText(text, filename, { runLabel: options.runLabel, decimalComma: options.decimalComma }));
  }
  if (control.pause) await control.pause();
  if (control.signal?.aborted) throw new LoadCancelledError();
  return streamDelimited(source, filename, options, control);
}

/** Reads a VCD file as it arrives: the header up to `$enddefinitions`, then the body line by line (`vcdReader`). */
export async function streamVcd(source: ByteSource, filename: string, runLabel: string | undefined, control: StreamControl = {}): Promise<StreamedRead> {
  const ticker = new Ticker(control);
  const r = vcdReader();
  const decoder = new TextDecoder();
  const splitter = new LineSplitter();
  const onLine = (t: string) => r.line(t);
  const maxHeader = waveformLimits().maxVcdHeaderBytes;
  let acc = '';
  let scanFrom = 0;
  let inHeader = true;
  const PIECE = 1 << 16;
  await eachChunk(source, 0, ticker, control, () => 0, async (bytes, _o, last) => {
    let text = decoder.decode(bytes, { stream: !last });
    if (inHeader) {
      acc += text;
      const idx = acc.indexOf('$enddefinitions', scanFrom);
      if (idx < 0) {
        if (acc.length > maxHeader + 16) checkHeader(acc.length, maxHeader);
        scanFrom = Math.max(0, acc.length - 15);
        if (!last) return;
        throw new Error('Invalid VCD file: missing $enddefinitions header block.');
      }
      r.header(acc.slice(0, idx));
      text = acc.slice(idx + 4);
      acc = '';
      inHeader = false;
    }
    for (let i = 0; i < text.length || (last && i === 0); i += PIECE) {
      const end = Math.min(text.length, i + PIECE);
      splitter.push(text.slice(i, end), last && end >= text.length, onLine);
      await ticker.tick();
    }
  });
  if (inHeader) throw new Error('Invalid VCD file: missing $enddefinitions header block.');
  const ds = r.finish(filename, runLabel);
  ticker.end();
  return whole(ds);
}
