// Step N1b-1 of docs/plotter/plan.md: recognition by content (notes-N1a.md §1). Each row of the table on a minimal
// synthetic header made here (HDF5 with and without a user block, MATLAB v7.3 and v5 in both byte orders, Parquet and
// its encrypted footer, TDMS and its index file, Keysight/Rigol .bin, Tektronix .wfm and .isf, LeCroy .trc at 0 and
// after `#9`, the Rigol .wfm families with their extra checks), the formats read before (CSV, JSON, WAV, NPY, SPICE
// raw in text, binary and UTF-16, VCD, the RTB header and CSV) still detected as before, and `streamWaveform` refusing
// recognised and unknown binary files with `FormatError` instead of handing them to the CSV reader.
import assert from 'node:assert/strict';
import test from 'node:test';
import { detectFormat, DETECT_HEAD_BYTES, FormatError, formatError, rawGuess, refusesRead, type Detection } from './detect';
import { nodeH5Runtime } from './h5node';
import { setH5Runtime } from './h5runtime';
import { RtbFileError } from './rsRtb';
import { byteSource, streamWaveform } from './stream';

const enc = (s: string) => new TextEncoder().encode(s);

/** A file of `size` bytes (filled with `fill`) written by `put`. */
function file(size: number, put: (b: Uint8Array, v: DataView) => void, fill = 0): Uint8Array {
  const b = new Uint8Array(size).fill(fill);
  put(b, new DataView(b.buffer));
  return b;
}

function det(b: Uint8Array, name = 'x.dat'): Detection {
  return detectFormat(b.subarray(0, DETECT_HEAD_BYTES), b.length >= 8 ? b.subarray(b.length - 8) : null, b.length, name);
}

function what(d: Detection): string {
  if (d.kind === 'format') return [d.format, d.family, d.byteOrder].filter(Boolean).join('/');
  if (d.kind === 'refused') return `refused:${d.key}`;
  return d.kind;
}

const HDF5 = [0x89, 0x48, 0x44, 0x46, 0x0d, 0x0a, 0x1a, 0x0a];
const cat = (...parts: (Uint8Array | number[])[]) => {
  const n = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};

test('HDF5 at 0 and after a user block; MATLAB v7.3; Parquet and its encrypted footer; TDMS and its index', () => {
  assert.equal(what(det(file(4096, (b) => b.set(HDF5, 0)))), 'hdf5');
  for (const at of [512, 1024, 2048]) {
    const d = det(file(8192, (b) => b.set(HDF5, at), 0x20));
    assert.equal(what(d), 'hdf5', `user block ${at}`);
    assert.equal(d.kind === 'format' && d.offset, at);
  }
  assert.notEqual(what(det(file(8192, (b) => b.set(HDF5, 300)))), 'hdf5', 'not at a power of two');
  const mat73 = file(4096, (b) => {
    b.fill(0x20, 0, 128);
    b.set(enc('MATLAB 7.3 MAT-file, Platform: GLNXA64, Created on: Mon Dec  7 2026 HDF5 schema 1.00 .'), 0);
    b.set(HDF5, 512);
  });
  assert.equal(what(det(mat73, 'a.mat')), 'mat73');

  const pq = (headMagic: string, tailMagic: string, footer: number) =>
    file(200, (b, v) => {
      b.set(enc(headMagic), 0);
      v.setUint32(192, footer, true);
      b.set(enc(tailMagic), 196);
    });
  assert.equal(what(det(pq('PAR1', 'PAR1', 50))), 'parquet/le');
  assert.equal(what(det(pq('PAR1', 'PAR1', 5000))), 'unknown', 'footer longer than the file');
  assert.equal(what(det(pq('PAR1', 'XXXX', 50))), 'unknown', 'no footer magic');
  assert.equal(what(det(pq('PARE', 'PARE', 50))), 'refused:parquet-encrypted');
  assert.equal(what(det(pq('PAR1', 'PARE', 50))), 'refused:parquet-encrypted');

  const tdms = (tag: string, toc: number, ver: number) =>
    file(64, (b, v) => {
      b.set(enc(tag), 0);
      v.setUint32(4, toc, true);
      v.setUint32(8, ver, (toc & 0x40) === 0);
    });
  assert.equal(what(det(tdms('TDSm', 0x0e, 4713))), 'tdms/2.0/le');
  assert.equal(what(det(tdms('TDSm', 0x4e, 4712))), 'tdms/1.0/be');
  assert.equal(what(det(tdms('TDSm', 0x0e, 9999))), 'unknown');
  const idx = det(tdms('TDSh', 0x0e, 4713), 'run 3.tdms_index');
  assert.equal(what(idx), 'refused:tdms-index');
  assert.equal(idx.kind === 'refused' && idx.need, 'run 3.tdms');
});

test('MATLAB v5 in both byte orders; Keysight and Rigol .bin; Tektronix .wfm; LeCroy .trc', () => {
  const mat = (ind: string, ver: [number, number]) =>
    file(256, (b) => {
      b.fill(0x20, 0, 116);
      b.set(enc('MATLAB 5.0 MAT-file, Platform: GLNXA64'), 0);
      b[124] = ver[0];
      b[125] = ver[1];
      b.set(enc(ind), 126);
    });
  assert.equal(what(det(mat('IM', [0x00, 0x01]))), 'mat5/le');
  assert.equal(what(det(mat('MI', [0x01, 0x00]))), 'mat5/be');
  assert.equal(what(det(mat('IM', [0x01, 0x00]))), 'unknown', 'version in the wrong order');

  const bin = (magic: string, size: number, field: number, waves = 1, head = 140) =>
    file(size, (b, v) => {
      b.set(enc(magic), 0);
      const wide = magic.endsWith('03');
      v.setUint32(4, field, true);
      v.setUint32(wide ? 12 : 8, waves, true);
      v.setUint32(wide ? 16 : 12, head, true);
    });
  assert.equal(what(det(bin('AG10', 8164, 8164))), 'keysight-bin/keysight/le');
  assert.equal(what(det(bin('AG01', 4000, 4000, 2))), 'keysight-bin/keysight/le');
  assert.equal(what(det(bin('AG10', 8164, 8000))), 'unknown', 'Keysight file size field differs');
  assert.equal(what(det(bin('AG10', 8164, 8164, 0))), 'unknown', 'no waveform');
  assert.equal(what(det(bin('AG10', 8164, 8164, 1, 12))), 'unknown', 'header too short');
  assert.equal(what(det(bin('RG01', 16620, 16164))), 'keysight-bin/rigol-mso5000/le', 'Rigol does not keep the file size');
  assert.equal(what(det(bin('RG03', 40172, 40172))), 'keysight-bin/rigol-dho/le');
  assert.equal(what(det(bin('AGx1', 8164, 8164))), 'unknown');

  const wfm = (b0: number, v: string) => file(1000, (b) => ((b[0] = b0), (b[1] = b0), b.set(enc(v), 2)));
  assert.equal(what(det(wfm(0x0f, ':WFM#003'))), 'tek-wfm/003/le');
  assert.equal(what(det(wfm(0xf0, ':WFM#001'))), 'tek-wfm/001/be');
  assert.equal(what(det(wfm(0x0f, ':WFM#004'))), 'unknown');

  const trc = (prefix: string, order: [number, number], tpl = 'LECROY_2_3') =>
    file(600, (b) => {
      const at = prefix.length;
      b.set(enc(prefix + 'WAVEDESC'), 0);
      b.set(enc(tpl), at + 16);
      b[at + 34] = order[0];
      b[at + 35] = order[1];
    });
  assert.equal(what(det(trc('', [1, 0]))), 'lecroy-trc/LECROY_2_3/le');
  const scpi = det(trc('#9000000589', [0, 0], 'LECROY_1_0'));
  assert.equal(what(scpi), 'lecroy-trc/LECROY_1_0/be');
  assert.equal(scpi.kind === 'format' && scpi.offset, 11);
  assert.equal(what(det(trc('', [1, 0], 'WAVEFORM_X'))), 'unknown', 'no template name');
  assert.equal(what(det(trc('', [0, 1]))), 'unknown', 'COMM_ORDER neither 0 nor 1');
});

test('Tektronix .isf: header fields and a block whose count matches the size; a mismatch is not claimed', () => {
  const isf = (header: string, count: number, extra: number) => cat(enc(header), enc(`#${String(count).length}${count}`), new Uint8Array(count + extra));
  const long = ':WFMPRE:BYT_NR 2;BIT_NR 16;ENCDG BIN;BN_FMT RI;BYT_OR MSB;NR_PT 100;WFID "Ch1, DC coupling";XINCR 1.0E-6;:CURVE ';
  assert.equal(what(det(isf(long, 200, 0))), 'tek-isf/be');
  assert.equal(what(det(isf(long, 200, 1))), 'tek-isf/be', 'a trailing line feed');
  assert.equal(what(det(isf(long, 200, 3))), 'unknown', 'block count does not match the size');
  assert.equal(what(det(isf(long, 200, -1))), 'unknown', 'file shorter than the block');
  const short = 'BYT_N 1;BIT_N 8;ENC BIN;BN_F RI;BYT_O LSB;NR_P 50;PT_F Y;XIN 2.0E-9;CURV ';
  assert.equal(what(det(isf(short, 50, 0))), 'tek-isf/le');
  assert.equal(what(det(isf('A;B;C;D;E;F;G;', 50, 0))), 'unknown', 'no ISF fields');
});

test('Rigol .wfm families with their extra checks; weak magics rejected when the sizes do not fit', () => {
  const z = (structure: number, model: string) =>
    file(4325, (b, v) => {
      b.set([0x01, 0xff, 0xff, 0xff], 0);
      v.setUint16(6, structure, true);
      b.set(enc(model), 8);
    });
  assert.equal(what(det(z(0x38, 'DS1054Z'))), 'rigol-wfm/ds1000z/le');
  assert.equal(what(det(z(0x40, 'DS1054Z'))), 'unknown', 'structure size');
  assert.equal(what(det(z(0x38, '\u0001\u0002junk'))), 'unknown', 'model string');

  const at4 = (magic: number[], model: string) => file(54636, (b) => (b.set(magic, 0), b.set(enc(model), 4)));
  assert.equal(what(det(at4([0xa5, 0xa5, 0x38, 0x00], 'DS4A143500731'))), 'rigol-wfm/ds4000/le');
  assert.equal(what(det(at4([0xa5, 0xa5, 0x38, 0x00], 'DS2A152801714'))), 'rigol-wfm/ds2000/le');
  assert.equal(what(det(at4([0xa5, 0xa5, 0x38, 0x00], 'MSO6104'))), 'rigol-wfm/ds6000/le');
  assert.equal(what(det(at4([0xa5, 0xa5, 0x38, 0x00], 'hello world'))), 'unknown');
  assert.equal(what(det(at4([0xa5, 0xa5, 0xa4, 0x01], 'DS1204B'))), 'rigol-wfm/ds1000b/le');

  const e = (b0: number, points: number, size: number, dirty = false) =>
    file(size, (b, v) => {
      b.set([b0, 0xa5, 0x00, 0x00], 0);
      if (dirty) b[5] = 7;
      v.setUint32(28, points, true);
    });
  assert.equal(what(det(e(0xa5, 1024, 2324), 'a.wfm')), 'rigol-wfm/ds1000e/le');
  assert.equal(what(det(e(0xa1, 5120, 10496), 'a.wfm')), 'rigol-wfm/ds1000c/le');
  assert.equal(what(det(e(0xa5, 4096, 2324))), 'unknown', 'more points than the file holds');
  assert.equal(what(det(e(0xa5, 0, 2324))), 'unknown', 'no points');
  assert.equal(what(det(e(0xa5, 1024, 2324, true))), 'unknown', 'the blank block is not blank');

  const dho = (len: number, size: number, zlib = true) =>
    file(size, (b, v) => {
      b.set([0x02, 0, 0, 0], 0);
      v.setUint32(8, len, true);
      v.setUint32(20, len - 8, true);
      if (zlib) b.set([0x78, 0x9c], 36);
    });
  assert.equal(what(det(dho(2537, 4000), 'DHO1074.wfm')), 'rigol-wfm/dho/le');
  assert.equal(what(det(dho(2537, 4000, false))), 'unknown', 'no zlib stream at 36');
  assert.equal(what(det(dho(5000, 4000))), 'unknown', 'block longer than the file');
  // A weak magic in a file whose name says another format (a MATLAB v4 sparse matrix also starts 02 00 00 00).
  const amb = det(dho(2537, 4000), 'matrix.mat');
  assert.equal(amb.kind, 'ambiguous');
  assert.deepEqual(amb.kind === 'ambiguous' && amb.candidates.map((c) => c.format), ['rigol-wfm', 'mat5']);
  assert.ok(refusesRead(amb));
});

test('the formats read before are detected as before', () => {
  assert.equal(what(det(enc('time,ch1\n0,1\n1,2\n'), 'a.csv')), 'text');
  assert.equal(what(det(enc('[{"t":0,"v":1}]'), 'a.json')), 'text');
  assert.equal(what(det(enc('in s,C2 in V\n-1.0E-03,8.48633E-01\n'), 'WFMSS02.CSV')), 'text', 'RTB scope CSV');
  assert.equal(what(det(cat([0xef, 0xbb, 0xbf], enc('t;v\n0;1,5\n')))), 'text', 'UTF-8 BOM');
  assert.equal(what(det(cat(enc('t;v\n0;'), [0xe6, 0xf8, 0xe5], enc('\n')))), 'text', 'Latin-1 letters');
  assert.equal(what(det(cat([0xff, 0xfe], enc('t\0,\0v\0')))), 'text', 'UTF-16 with a byte-order mark');
  const wav = file(64, (b) => (b.set(enc('RIFF'), 0), b.set(enc('WAVEfmt '), 8)));
  assert.equal(what(det(wav, 'a.wav')), 'wav/le');
  assert.equal(what(det(cat([0x93], enc("NUMPY\x01\x00v\x00{'descr': '<f8'}")), 'a.npy')), 'npy');
  assert.equal(what(det(cat(enc('PK\x03\x04'), new Uint8Array(40)), 'a.npz')), 'npz');
  assert.equal(what(det(cat(enc('PK\x03\x04'), new Uint8Array(40)), 'a.zip')), 'unknown');
  const spiceBin = cat(enc('Title: * test\nPlotname: Transient Analysis\nFlags: real\nNo. Variables: 2\nNo. Points: 4\nVariables:\n\t0\ttime\ttime\n\t1\tv(out)\tvoltage\nBinary:\n'), new Uint8Array(64));
  assert.equal(what(det(spiceBin, 'a.raw')), 'spice-raw');
  const utf16 = new Uint8Array([...'Title: * x\n'].flatMap((c) => [c.charCodeAt(0), 0]));
  assert.equal(what(det(utf16, 'a.raw')), 'spice-raw/le');
  assert.equal(what(det(enc('$date today $end\n$timescale 1ns $end\n'), 'a.vcd')), 'vcd');
  const rtb = '<?xml version="1.0" encoding="utf-8"?>\n<Database CompatibilityVersion="1" SaveItemType="Data">\n  <Group Name="ReferenceCurveAttributes">\n';
  assert.equal(what(det(enc(rtb), 'WFMSS02.BXM')), 'rs-rtb');
  assert.equal(what(det(file(4000, (b) => { for (let i = 0; i < b.length; i++) b[i] = (i * 7919) & 0xff; }))), 'unknown', 'random bytes');
});

test('formatError: the card gets the problem, the format, and Read as raw samples with a first guess', () => {
  const keysight = det(file(8164, (b, v) => (b.set(enc('AG10'), 0), v.setUint32(4, 8164, true), v.setUint32(8, 1, true), v.setUint32(12, 140, true))));
  const e = formatError(keysight, 'scope.bin', 8164);
  assert.ok(e instanceof FormatError);
  assert.equal(e.code, 'format');
  assert.equal(e.params.problem, 'unsupported');
  assert.equal(e.params.fixes, 'raw-samples');
  assert.equal(e.params.rawType, 'float32');
  assert.equal(e.params.format, 'Keysight/Agilent or Rigol .bin');
  const refused = formatError({ kind: 'refused', format: 'tdms', key: 'tdms-index', need: 'a.tdms', reason: '' }, 'a.tdms_index', 10);
  assert.equal(refused.params.problem, 'tdms-index');
  assert.equal(refused.params.fixes, undefined, 'no raw samples for an index file');
  assert.deepEqual(rawGuess({ kind: 'unknown', binary: true, reason: '' }, 1001), { sampleType: 'uint8', byteOrder: 'le' });
  assert.deepEqual(rawGuess({ kind: 'unknown', binary: true, reason: '' }, 1002), { sampleType: 'int16', byteOrder: 'le' });
  assert.ok(!refusesRead({ kind: 'format', format: 'text', reason: '' }));
  // N1b-3a/3b: every Rigol .wfm family is read; a match without a family (none is made) would stay refused.
  for (const [family, refuses] of [['ds1000z', false], ['ds2000', false], ['ds4000', false], ['ds6000', false], ['ds1000e', false], ['ds1000c', false], ['ds1000b', false], ['dho', false], [undefined, true]] as const) {
    assert.equal(refusesRead({ kind: 'format', format: 'rigol-wfm', family, reason: '' }), refuses, String(family));
  }
});

test('streamWaveform refuses recognised and unknown binary files before any reader, and reads WAV by content', async () => {
  const keysight = file(8164, (b, v) => (b.set(enc('AG10'), 0), v.setUint32(4, 8164, true), v.setUint32(8, 1, true), v.setUint32(12, 140, true)));
  // A Keysight .bin is no longer taken for a lone Rohde & Schwarz data file: N1b-2 reads it (this one has no buffer).
  await assert.rejects(streamWaveform(byteSource(keysight), 'scope.bin'), (e: FormatError) => e.code === 'format' && e.params.problem === 'damaged');
  // A recognised file refused before any reader: every recognised format is read since N1c-2 and N1c-3, so a TDMS
  // index file (TDSh) stands for them; its card names the .tdms it belongs to.
  const index = file(4000, (b, v) => (b.set(enc('TDSh'), 0), v.setUint32(4, 0x0e, true), v.setUint32(8, 4713, true)));
  await assert.rejects(streamWaveform(byteSource(index), 'run.tdms_index'), (e: FormatError) => e.code === 'format' && e.params.problem === 'tdms-index' && e.params.need === 'run.tdms');
  // A TDMS lead-in with nothing behind it reaches the TDMS reader, which refuses it as damaged.
  const tdms = file(20, (b, v) => (b.set(enc('TDSm'), 0), v.setUint32(4, 0x0e, true), v.setUint32(8, 4713, true)));
  await assert.rejects(streamWaveform(byteSource(tdms), 'run.tdms'), (e: FormatError) => e.code === 'format' && e.params.problem === 'damaged' && /NI TDMS/.test(e.message));
  // MATLAB v7.3 (HDF5 inside) reaches the HDF5 reader (N1c-1), which refuses a signature with nothing behind it as
  // damaged; a MATLAB v5 header with no variables is not read.
  setH5Runtime(nodeH5Runtime);
  const v73 = file(4000, (b) => (b.set(enc('MATLAB 7.3 MAT-file, Platform: GLNXA64'), 0), b.set([0x89, 0x48, 0x44, 0x46, 0x0d, 0x0a, 0x1a, 0x0a], 512)));
  await assert.rejects(streamWaveform(byteSource(v73), 'run.mat'), (e: FormatError) => e.code === 'format' && e.params.problem === 'damaged' && /MATLAB v7\.3/.test(e.message));
  const mat = file(128, (b) => (b.set(enc('MATLAB 5.0 MAT-file, Platform: x'), 0), b.set([0x00, 0x01], 124), b.set(enc('IM'), 126)));
  await assert.rejects(streamWaveform(byteSource(mat), 'scope.mat'), (e: FormatError) => e.code === 'format' && e.params.problem === 'not-read');
  // A LeCroy WAVEDESC with nothing behind it now reaches its reader, which refuses it as damaged.
  const trc = file(4000, (b) => (b.set(enc('WAVEDESC'), 0), b.set(enc('LECROY_2_3'), 16), (b[34] = 1)));
  await assert.rejects(streamWaveform(byteSource(trc), 'scope.trc'), (e: FormatError) => e.code === 'format' && e.params.problem === 'damaged');
  // A Tektronix .wfm header with nothing behind it now reaches its reader, which refuses it as damaged.
  const tek = file(4000, (b) => (b.set([0x0f, 0x0f], 0), b.set(enc(':WFM#003'), 2)));
  await assert.rejects(streamWaveform(byteSource(tek), 'scope.wfm'), (e: FormatError) => e.code === 'format' && e.params.problem === 'damaged');
  const binary = file(5000, (b) => { for (let i = 0; i < b.length; i++) b[i] = (i * 131) & 0xff; });
  await assert.rejects(streamWaveform(byteSource(binary), 'looks.csv'), (e: FormatError) => e.code === 'format' && e.params.problem === 'unknown');
  // A lone RTB data file still asks for its header.
  await assert.rejects(streamWaveform(byteSource(binary), 'WFM01.BIN'), (e: unknown) => e instanceof RtbFileError);
  const pq = file(200, (b, v) => (b.set(enc('PAR1'), 0), v.setUint32(192, 20, true), b.set(enc('PARE'), 196)));
  await assert.rejects(streamWaveform(byteSource(pq), 'a.parquet'), (e: FormatError) => e.params.problem === 'parquet-encrypted');
  // A WAV under another name is read by content.
  const wav = file(44 + 8, (b, v) => {
    b.set(enc('RIFF'), 0);
    v.setUint32(4, 36 + 8, true);
    b.set(enc('WAVEfmt '), 8);
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 1, true);
    v.setUint32(24, 1000, true);
    v.setUint32(28, 2000, true);
    v.setUint16(32, 2, true);
    v.setUint16(34, 16, true);
    b.set(enc('data'), 36);
    v.setUint32(40, 8, true);
    for (let i = 0; i < 4; i++) v.setInt16(44 + 2 * i, (i - 1) * 1000, true);
  });
  const r = await streamWaveform(byteSource(wav), 'capture.dat');
  assert.equal(r.ds.format, 'wav');
  assert.equal(r.ds.x.length, 4);
  // Text still reaches the CSV reader.
  const csv = await streamWaveform(byteSource(enc('t,v\n0,1\n1,2\n')), 'a.csv');
  assert.equal(csv.ds.channels[0].values[1], 2);
});
