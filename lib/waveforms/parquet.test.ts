// N1c-3: Parquet files through stream/parquet.ts (hyparquet, hyparquet-compressors). Two small files written by
// pyarrow 26 (scripts/harness/plotter/ref-parquet.py makes the large set): zstd, two rows per row group, a zoned
// nanosecond time with a null, a double with a null, a boolean with a null, an int64 past 2^53 and a string column;
// and an uncompressed one with a local millisecond time and a uint32. Their bytes are changed here for the refusals.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { FormatError } from './detect';
import { withWaveformLimits } from './limits';
import { byteSource, LoadCancelledError, streamWaveform } from './stream';

const Z = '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';
const LOCAL = 'UEFSMRUAFTwVPCwVBhUAFQYVBhwYCLgLAAAAAAAAGAgAAAAAAAAAABYAKAi4CwAAAAAAABgIAAAAAAAAAAAREQAAAAIAAAAGAQAAAAAAAAAA3AUAAAAAAAC4CwAAAAAAABUAFSQVJCwVBhUAFQYVBhw2ACgEAwAAABgEAQAAABERAAAAAgAAAAYBAQAAAAIAAAADAAAAFQQZPDUAGAZzY2hlbWEVBAAVBCUCGAVzdGFtcCUSTIwSHBwAAAAAABUCJQIYAXUlGkysEyASAAAAFgYZHBksJgAcFQQZJQYAGRgFc3RhbXAVABYGFroBFroBJgg8GAi4CwAAAAAAABgIAAAAAAAAAAAWACgIuAsAAAAAAAAYCAAAAAAAAAAAEREAGRwVABUAFQIAPCkGGSYABgAAACYAHBUCGSUGABkYAXUVABYGFmoWaibCATw2ACgEAwAAABgEAQAAABERABkcFQAVABUCADwpBhkmAAYAAAAWpAIWBiYIFqQCACggcGFycXVldC1jcHAtYXJyb3cgdmVyc2lvbiAyNi4wLjEZLBwAABwAAAAQAQAAUEFSMQ==';
const bytes = (b64: string) => Uint8Array.from(Buffer.from(b64, 'base64'));
const field = (ds: { sourceInfo?: { fields: { key: string; value: string }[] } }, key: string) => ds.sourceInfo?.fields.find((f) => f.key === key)?.value;

test('zstd row groups: nanosecond time as X with its origin, nulls, booleans as digital, int64, strings not read', async () => {
  const { ds } = await streamWaveform(byteSource(bytes(Z)), 'z.parquet');
  assert.equal(ds.format, 'parquet');
  assert.equal(ds.xName, 'Time');
  // The null time's row is left out; X is exact from the stored nanoseconds.
  assert.deepEqual([...ds.x], [0, 0.500000002, 0.999999999, 1.500000006]);
  assert.ok(Math.abs((ds.timeOrigin ?? 0) - 1_765_100_000.000000001) < 1e-6);
  const v = ds.channels.find((c) => c.name === 'v')!;
  assert.deepEqual([...v.values].map(String), ['1.5', 'NaN', '-4.25', '1e+300']);
  const big = ds.channels.find((c) => c.name === 'big')!;
  assert.deepEqual([...big.values], [2 ** 53, 0, 7, -1]);
  const on = ds.channels.find((c) => c.name === 'on')!;
  assert.equal(on.kind, 'digital');
  assert.deepEqual(on.digital?.values, ['1', 'x', '1']);
  assert.match(field(ds, 'Not read') ?? '', /^s \(a text column\)$/);
  assert.equal(field(ds, 'Compression'), 'zstd');
  assert.equal(field(ds, 'Row groups'), '3');
  assert.match(ds.warnings.join(' '), /Left out 1 row\(s\)/);
});

test('a local millisecond time: the origin is local wall-clock time; uint32 values', async () => {
  const { ds } = await streamWaveform(byteSource(bytes(LOCAL)), 'local.parquet');
  assert.deepEqual([...ds.x], [0, 1.5, 3]);
  assert.equal(ds.timeOrigin, new Date(1970, 0, 1).getTime() / 1000);
  assert.deepEqual([...ds.channels[0].values], [1, 2, 3]);
  assert.match(field(ds, 'Time column') ?? '', /local time/);
});

/** The uncompressed file with the codec of column `name` set to LZO (3) in its footer. */
function lzo(name: string): Uint8Array {
  const b = bytes(LOCAL);
  const pat = [0x18, name.length, ...Buffer.from(name), 0x15, 0x00];
  for (let i = 0; i + pat.length <= b.length; i++) if (pat.every((x, k) => b[i + k] === x)) b[i + pat.length - 1] = 0x06;
  return b;
}

test('LZO: a column listed as not read with the reason; a file with nothing else refused naming the codec', async () => {
  await assert.rejects(streamWaveform(byteSource(lzo('u')), 'one.parquet'), (e: FormatError) => e.params.problem === 'parquet-codec' && e.params.codec === 'LZO');
  const both = lzo('stamp');
  const r = await streamWaveform(byteSource(both), 'stamp.parquet');
  assert.equal(r.ds.xName, 'Row');
  assert.match(field(r.ds, 'Not read') ?? '', /stamp \(compressed with LZO, which this site does not read yet\)/);
});

test('refusals: a footer past the file, garbage in the footer, the row cap, a cancel', async () => {
  const b = bytes(Z);
  const past = b.slice();
  new DataView(past.buffer).setUint32(past.length - 8, past.length, true);
  await assert.rejects(streamWaveform(byteSource(past), 'past.parquet'), (e: FormatError) => e.code === 'format');
  const junk = b.slice();
  const len = new DataView(junk.buffer).getUint32(junk.length - 8, true);
  for (let i = junk.length - 8 - len; i < junk.length - 8; i++) junk[i] = (i * 37) & 0xff;
  await assert.rejects(streamWaveform(byteSource(junk), 'junk.parquet'), (e: FormatError) => e.params?.problem === 'damaged');
  await assert.rejects(withWaveformLimits({ maxRows: 4 }, () => streamWaveform(byteSource(b), 'cap.parquet')), (e: Error) => e.name === 'WaveformLimitError');
  const signal = { aborted: false };
  await assert.rejects(streamWaveform(byteSource(b), 'c.parquet', {}, { signal, budgetMs: 0, onProgress: () => { signal.aborted = true; } }), (e: Error) => e instanceof LoadCancelledError);
});
