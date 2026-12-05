/**
 * Streaming entry point (P4a): reads a file of any format the plotter opens from a `ByteSource` in chunks, choosing the
 * reader as `parseWaveformFile` / the data core's `load` do (by name, then by the first 1 MiB of text). CSV/TSV,
 * VCD, WAV, .npy and binary real .raw stream; .npz, JSON, Touchstone and text or complex .raw files are read whole
 * by the whole-file readers (they are small, or zip archives). The whole-file API of `loaders.ts` is unchanged.
 */

import { checkHeader, waveformLimits, type StoragePrecision } from '../limits';
import { parseNpzBufferAsync, parseWaveformText } from '../loaders';
import type { WaveformDataset } from '../types';
import { vcdReader } from '../vcd';
import { streamNpy, streamSpiceRaw, streamWav } from './binary';
import { type DelimitedStreamOptions, streamDelimited, type StreamedRead } from './csv';
import { type ByteSource, eachChunk, LineSplitter, LoadCancelledError, type StreamControl, Ticker } from './source';

export { byteSource, LoadCancelledError, type ByteSource, type ColumnsView, type StreamControl, type StreamProgress } from './source';
export { fixOptions, ImportLineError, type BadLinePolicy, type Delimiter, type DelimitedStreamOptions, type ImportFixId, type ImportIssue, type SkippedLines, type StreamedRead } from './csv';

const SNIFF_BYTES = 1 << 20;

export interface StreamOptions extends DelimitedStreamOptions {
  precision?: StoragePrecision;
}

function whole(ds: WaveformDataset): StreamedRead {
  return { ds, skipped: { malformed: 0, empty: 0, first: null } };
}

/** Reads `source` (named `filename`) into a dataset, streaming where the format allows. */
export async function streamWaveform(source: ByteSource, filename: string, options: StreamOptions = {}, control: StreamControl = {}): Promise<StreamedRead> {
  const lower = filename.toLowerCase();
  const precision = options.precision ?? 'f64';
  if (lower.endsWith('.raw')) return streamSpiceRaw(source, filename, options.runLabel, precision, control);
  if (lower.endsWith('.npy')) return streamNpy(source, filename, { runLabel: options.runLabel, precision }, control);
  if (lower.endsWith('.wav')) return streamWav(source, filename, { runLabel: options.runLabel, precision }, control);
  if (lower.endsWith('.npz')) {
    const all = await source.read(0, source.size);
    return whole(await parseNpzBufferAsync(all.slice().buffer as ArrayBuffer, filename, { runLabel: options.runLabel }));
  }
  const head = new TextDecoder().decode(await source.read(0, Math.min(source.size, SNIFF_BYTES)), { stream: source.size > SNIFF_BYTES });
  // The patterns are looked for in the first 64 KiB, `$enddefinitions` in the first 1 MiB; then a new slice starts.
  const start = head.slice(0, 1 << 16);
  const trimmed = start.trimStart();
  if (lower.endsWith('.vcd') || head.includes('$enddefinitions')) return streamVcd(source, filename, options.runLabel, control);
  const wholeText =
    lower.endsWith('.json') ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[') ||
    /\.(s[1-8]p)$/i.test(lower) ||
    /^#\s*(hz|khz|mhz|ghz)\s+s\s+/im.test(start) ||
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
