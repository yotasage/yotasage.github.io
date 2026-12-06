/**
 * Streaming reader of a Rohde & Schwarz RTB2000 header and data pair (N1r; the format in `../rsRtb.ts`): the header is
 * read whole (at most 64 KiB) and checked, the data file's size and the caps are checked before anything is allocated,
 * then the samples are written at the chosen precision as the data file arrives (`eachUnit`, slices with a pause
 * between them, cancel between any two), the time axis as start + i·step. Equal to `parseRtbPair` read whole.
 */

import type { StoragePrecision } from '../limits';
import { checkRtbData, parseRtbHeader, RTB_MAX_HEADER_BYTES, rtbDataset, rtbScale } from '../rsRtb';
import { checkHeader } from '../limits';
import type { ParseOptions } from '../types';
import { eachUnit } from './binary';
import { ColumnSink } from './columns';
import type { StreamedRead } from './csv';
import { type ByteSource, type StreamControl, Ticker } from './source';

export async function streamRtbPair(
  header: ByteSource,
  headerName: string,
  data: ByteSource,
  dataName: string,
  options: ParseOptions & { precision?: StoragePrecision } = {},
  control: StreamControl = {}
): Promise<StreamedRead> {
  const ticker = new Ticker(control);
  checkHeader(header.size, RTB_MAX_HEADER_BYTES);
  const h = parseRtbHeader(await header.read(0, header.size), headerName);
  checkRtbData(h, data.size, dataName);
  const n = h.recordLength;
  const sink = new ColumnSink(1, options.precision ?? 'f64', n, 2, true, true);
  await sink.allocateSliced(ticker);
  const x = sink.x;
  const y = sink.channels[0];
  const { dt, offset, scale } = rtbScale(h);
  const x0 = h.xStart;
  const le = h.littleEndian;
  // The plotter makes each channel's pyramid builder at the first `onRows`; for 20M rows that alone is about 9 ms
  // (its level arrays are filled), so it gets a slice of its own rather than joining the first piece of samples.
  await ticker.pause();
  control.onRows?.(sink);
  await ticker.pause();
  const uint16 = h.dataFormat === 'UINT16';
  await eachUnit(data, 0, h.bytesPerSample, n, ticker, control, sink, (v, count, first) => {
    const end = first + count;
    for (let i = first; i < end; i++) x[i] = x0 + i * dt;
    if (uint16) for (let i = first, o = 0; i < end; i++, o += 2) y[i] = offset + v.getUint16(o, le) * scale;
    else for (let i = first, o = 0; i < end; i++, o += 4) y[i] = v.getFloat32(o, le);
    sink.rows = end;
  });
  ticker.end();
  sink.rows = n;
  control.onRows?.(sink);
  return { ds: rtbDataset(h, headerName, x, y, options), skipped: { malformed: 0, empty: 0, first: null } };
}
