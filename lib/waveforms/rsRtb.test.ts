// Step N1r of docs/plotter/plan.md: the Rohde & Schwarz RTB2000 header and data pairs (UINT16 codes and REAL32
// volts, little- and big-endian) read to the values the documented layout gives; streaming equals the whole-file read
// at every precision with chunk boundaries everywhere; files are paired by name and recognised by content; a header
// or data file alone, and hostile headers (size mismatch, huge RecordLength, unknown DataFormat, several channels,
// bad XML, a header past its cap), are refused with the RtbFileError or limit error before anything is allocated;
// the scope's CSV (`in s,C2 in V`) gives channel C2 in V over time in s.
import assert from 'node:assert/strict';
import test from 'node:test';
import { loadDataset } from '../plotter/worker/load';
import { setReaderPrecision, WaveformLimitError, withWaveformLimits, type StoragePrecision } from './limits';
import { parseWaveformFile, parseWaveformText } from './loaders';
import { isRtbHeader, pairRtbFiles, parseRtbHeader, parseRtbPair, RTB_MAX_HEADER_BYTES, RTB_SNIFF_BYTES, RtbFileError, type RtbProblem } from './rsRtb';
import { byteSource, streamWaveform } from './stream';
import type { WaveformDataset } from './types';

interface Spec {
  n: number;
  fmt: 'UINT16' | 'REAL32';
  msb: 0 | 1;
  source?: string;
  xStart?: string;
  xStop?: string;
  yStart?: string;
  yStop?: string;
  extra?: string;
  props?: string;
}

function header(s: Spec): string {
  const props =
    s.props ??
    [
      `<Prop Name="Source" Value="${s.source ?? 'C2'}"/>`,
      `<Prop Name="XStart" Value="${s.xStart ?? '-2.116e-07'}" Unit="s"/>`,
      `<Prop Name="XStop" Value="${s.xStop ?? '2.912e-07'}" Unit="s"/>`,
      `<Prop Name="BaseYStart" Value="${s.yStart ?? '-3.995117e+00'}" Unit="V"/>`,
      `<Prop Name="BaseYStop" Value="${s.yStop ?? '6.004730e+00'}" Unit="V"/>`,
      `<Prop Name="RecordLength" Value="${s.n}"/>`,
      '<Prop Name="InterleavedTraceCount" Value="1"/>',
      '<Prop Name="MultiChannelExport" Value="1"/>',
      `<Prop Name="DataFormat" Value="${s.fmt}"/>`,
      `<Prop Name="MSBFirst" Value="${s.msb}"/>`,
      s.extra ?? '',
    ].join('\r\n\t\t');
  return `<?xml version="1.0" standalone="no"?>\r\n\r\n<Database FWVersion="02.202" SaveItemType="Data">\r\n\t<Group Name="ReferenceCurveAttributes" NofSubGroups="0" NofProperties="10">\r\n\t\t${props}\r\n\t</Group>\r\n</Database>\r\n`;
}

const code = (i: number) => (i * 7919 + ((i * i) % 613)) % 65536;
const volt = (i: number) => Math.fround(Math.sin(i / 37) * 2.5 + (i % 11) * 1e-3);

function data(s: Spec): Uint8Array {
  const size = s.fmt === 'UINT16' ? 2 : 4;
  const v = new DataView(new ArrayBuffer(s.n * size));
  for (let i = 0; i < s.n; i++) {
    if (size === 2) v.setUint16(2 * i, code(i), s.msb === 0);
    else v.setFloat32(4 * i, volt(i), s.msb === 0);
  }
  return new Uint8Array(v.buffer);
}

const enc = (t: string) => new TextEncoder().encode(t);

function refused(fn: () => unknown, problem: RtbProblem): void {
  assert.throws(fn, (e: unknown) => e instanceof RtbFileError && e.problem === problem && e.code === 'rsRtb' && e.params.problem === problem);
}

async function refusedAsync(p: Promise<unknown>, check: (e: unknown) => boolean): Promise<void> {
  await assert.rejects(p, (e: unknown) => {
    assert.ok(check(e), String(e));
    return true;
  });
}

async function streamed(hdr: Uint8Array, dat: Uint8Array, precision: StoragePrecision, chunk: () => number, swap = false): Promise<WaveformDataset> {
  const before = setReaderPrecision(precision);
  try {
    const h = { name: 'WFM.BXM', source: byteSource(hdr) };
    const d = { name: 'WFM.BIN', source: byteSource(dat) };
    const [main, comp] = swap ? [d, h] : [h, d];
    const r = await streamWaveform(main.source, main.name, { precision, companion: comp }, { chunkBytes: chunk });
    return r.ds;
  } finally {
    setReaderPrecision(before);
  }
}

test('both formats and both byte orders read to the documented values; streaming equals the whole read', async () => {
  let seed = 12345;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return 1 + (seed % 9);
  };
  for (const fmt of ['UINT16', 'REAL32'] as const) {
    for (const msb of [0, 1] as const) {
      const s: Spec = { n: 1258, fmt, msb };
      const hdr = enc(header(s));
      const dat = data(s);
      const ds = parseRtbPair(hdr, 'WFM.BXM', dat, 'WFM.BIN');
      assert.equal(ds.format, 'rs-rtb');
      assert.equal(ds.channels.length, 1);
      assert.equal(ds.channels[0].name, 'C2');
      assert.equal(ds.channels[0].unit, 'V');
      assert.equal(ds.xUnit, 's');
      assert.equal(ds.xName, 'Time');
      const x0 = -2.116e-7;
      const dt = (2.912e-7 - x0) / (s.n - 1);
      assert.ok(Math.abs((ds.sampleRateHz ?? 0) - 1 / dt) < 1e-3);
      const y0 = -3.995117;
      const k = (6.00473 - y0) / 65535;
      for (let i = 0; i < s.n; i++) {
        assert.equal(ds.x[i], x0 + i * dt);
        assert.equal(ds.channels[0].values[i], fmt === 'UINT16' ? y0 + code(i) * k : volt(i), `${fmt} msb ${msb} sample ${i}`);
      }
      assert.equal(ds.x[s.n - 1], x0 + (s.n - 1) * dt);
      assert.ok(Math.abs(ds.x[s.n - 1] - 2.912e-7) < 1e-18);
      for (const precision of ['f64', 'f32', 'auto'] as const) {
        for (const chunk of [() => 1, rand, () => 3, () => 1 << 20]) {
          for (const swap of [false, true]) {
            const st = await streamed(hdr, dat, precision, chunk, swap);
            assert.deepEqual(Array.from(st.x), Array.from(ds.x));
            const want = precision === 'f32' ? Float32Array.from(ds.channels[0].values) : ds.channels[0].values;
            assert.equal(st.channels[0].values.constructor, want.constructor, `${precision}`);
            assert.deepEqual(Array.from(st.channels[0].values), Array.from(want));
            assert.equal(st.channels[0].name, 'C2');
          }
        }
      }
    }
  }
});

test('the data core reads a pair given as main file and companion; the time axis is uniform', async () => {
  const s: Spec = { n: 5000, fmt: 'REAL32', msb: 0, source: 'C3', xStart: '-4.0000000e-03', xStop: '-3.9960008e-03' };
  const hdr = header(s);
  const dat = data(s);
  const blob = new Blob([dat.slice().buffer as ArrayBuffer]);
  const pd = await loadDataset({ name: 'W.FXM', data: enc(hdr).slice().buffer as ArrayBuffer, precision: 'auto', companion: { name: 'W.FLT', data: blob } }, { chunkBytes: 777 });
  assert.equal(pd.source.format, 'rs-rtb');
  assert.equal(pd.source.bytes, enc(hdr).length + dat.length);
  assert.equal(pd.channels[0].name, 'C3');
  assert.equal(pd.time.kind, 'uniform');
  if (pd.time.kind === 'uniform') {
    assert.equal(pd.time.n, s.n);
    assert.ok(Math.abs(pd.time.t0 + 4e-3) < 1e-18);
    assert.ok(Math.abs(pd.time.dt - 8e-10) < 1e-20);
  }
  for (let i = 0; i < s.n; i += 97) assert.equal(pd.channels[0].values[i], volt(i));
});

test('files are paired by name, recognised by content, and a lone file is refused naming the one it needs', async () => {
  const hdr = enc(header({ n: 4, fmt: 'UINT16', msb: 0 }));
  const flt = enc(header({ n: 4, fmt: 'REAL32', msb: 0 }));
  const probe = (name: string, bytes: Uint8Array) => ({ name, size: bytes.length, head: bytes.subarray(0, RTB_SNIFF_BYTES) });
  const bin = new Uint8Array(8);
  const files = [
    probe('WFMSS02.BXM', hdr),
    probe('notes.csv', enc('t,v\n0,1\n1,2\n')),
    probe('wfmss02.bin', bin),
    probe('WFMSS05.FXM', flt),
    probe('WFMSS07.FLT', new Uint8Array(16)),
    probe('capture.xml', hdr),
    probe('capture.flt', new Uint8Array(16)),
    probe('fake.BXM', enc('<Database SaveItemType="Setup"/>')),
  ];
  assert.ok(isRtbHeader(hdr));
  assert.ok(!isRtbHeader(enc('<Database SaveItemType="Setup"><Group Name="ReferenceCurveAttributes">')));
  const p = pairRtbFiles(files);
  assert.deepEqual(p.pairs, [{ header: 0, data: 2 }, { header: 5, data: 6 }]);
  assert.deepEqual(p.missingData, [{ header: 3, need: 'WFMSS05.FLT' }]);
  assert.deepEqual(p.missingHeader, [{ data: 4, need: 'WFMSS07.FXM' }]);
  assert.deepEqual(p.others, [1, 7]);
  assert.deepEqual(pairRtbFiles([probe('a.bxm', hdr)]).missingData, [{ header: 0, need: 'a.bin' }]);
  assert.deepEqual(pairRtbFiles([probe('a.bin', bin)]).missingHeader, [{ data: 0, need: 'a.bxm' }]);

  // Alone: the streaming path, the data core and the whole-file readers all refuse, naming the other file.
  const lone = async (name: string, bytes: Uint8Array, problem: RtbProblem, need: string) => {
    const check = (e: unknown) => e instanceof RtbFileError && e.problem === problem && e.params.need === need;
    await refusedAsync(streamWaveform(byteSource(bytes), name), check);
    await refusedAsync(loadDataset({ name, data: bytes.slice().buffer as ArrayBuffer, precision: 'auto' }), check);
    await refusedAsync(parseWaveformFile(new File([bytes.slice().buffer as ArrayBuffer], name)), check);
  };
  await lone('WFMSS02.BXM', hdr, 'missing-data', 'WFMSS02.BIN');
  await lone('WFMSS02.BIN', bin, 'missing-header', 'WFMSS02.BXM');
  await lone('x.flt', new Uint8Array(400), 'missing-header', 'x.fxm');
  refused(() => parseWaveformText(header({ n: 4, fmt: 'REAL32', msb: 0 }), 'X.FXM'), 'missing-data');
  // A data file paired with something that is not a header is still refused.
  await refusedAsync(
    streamWaveform(byteSource(bin), 'a.BIN', { companion: { name: 'a.BXM', source: byteSource(enc('t,v\n0,1\n')) } }),
    (e) => e instanceof RtbFileError && e.problem === 'missing-header'
  );
});

test('hostile headers are refused cleanly, before any allocation', async () => {
  const ok: Spec = { n: 100, fmt: 'UINT16', msb: 0 };
  const pair = (s: Spec, hdr = header(s), dat = data(s)) => () => parseRtbPair(enc(hdr), 'H.BXM', dat, 'H.BIN');
  pair(ok)();
  // Size mismatch, either way; a huge RecordLength over a small file.
  refused(pair(ok, header(ok), data({ ...ok, n: 99 })), 'size');
  refused(pair(ok, header(ok), new Uint8Array(201)), 'size');
  refused(pair(ok, header({ ...ok, n: 4e12 })), 'size');
  refused(pair(ok, header({ ...ok, n: 9007199254740993 })), 'size');
  // RecordLength past the row cap with a matching file: the limit error, not an allocation.
  await withWaveformLimits({ maxRows: 50 }, () => assert.throws(pair(ok), (e: unknown) => e instanceof WaveformLimitError && e.code === 'rows'));
  await withWaveformLimits({ maxRows: 50 }, () =>
    assert.rejects(streamWaveform(byteSource(enc(header(ok))), 'H.BXM', { companion: { name: 'H.BIN', source: byteSource(data(ok)) } }), (e: unknown) => e instanceof WaveformLimitError && e.code === 'rows')
  );
  // Layouts not documented enough to read: refused, never guessed.
  refused(pair(ok, header({ ...ok, fmt: 'UINT8' as 'UINT16' })), 'format');
  refused(pair(ok, header(ok).replace('"InterleavedTraceCount" Value="1"', '"InterleavedTraceCount" Value="2"')), 'format');
  // Bad XML and bad values.
  const h = header(ok);
  for (const bad of [
    h.slice(0, h.length - 14),
    h.replace('</Group>', '<Script>x</Script></Group>'),
    h.replace('<Prop Name="Source" Value="C2"/>', '<Prop Name="Source" Value="C2"/><Prop Name="Source" Value="C3"/>'),
    h.replace('-2.116e-07', 'NaN'),
    h.replace('-2.116e-07', 'Infinity'),
    h.replace('-2.116e-07', '1e999'),
    h.replace('-2.116e-07', '0x10'),
    h.replace('2.912e-07', '-3e-07'),
    h.replace('"RecordLength" Value="100"', '"RecordLength" Value="100.5"'),
    h.replace('"RecordLength" Value="100"', '"RecordLength" Value="1"'),
    h.replace('<Prop Name="DataFormat" Value="UINT16"/>', ''),
    h.replace('"MSBFirst" Value="0"', '"MSBFirst" Value="2"'),
    h.replace('SaveItemType="Data"', 'SaveItemType="Setup"'),
    h.replace('ReferenceCurveAttributes', 'Other'),
    h.replace('Value="C2"', 'Value="C2&evil;"'),
    h.replace('Value="C2"', 'Value="&lt;b&gt;"'),
    h.replace('<Database', 'junk<Database'),
    h + '<Database FWVersion="1" SaveItemType="Data">',
    h.replace('6.004730e+00', '-3.995117e+00'),
  ]) {
    refused(pair(ok, bad), 'header');
  }
  refused(() => parseRtbHeader(new Uint8Array([0x3c, 0xff, 0xfe, 0x3e]), 'U.BXM'), 'header');
  assert.throws(
    () => parseRtbHeader(enc(h.replace('</Database>', `<!--${'x'.repeat(RTB_MAX_HEADER_BYTES)}--></Database>`)), 'B.BXM'),
    (e: unknown) => e instanceof WaveformLimitError && e.code === 'header'
  );
  // Comments, a BOM and LF line ends are fine; unknown properties are kept out of the way.
  const fine = '﻿' + h.replace(/\r\n/g, '\n').replace('<Group', '<!-- saved --><Group').replace('</Group>', '<Prop Name="Future" Value="1"/></Group>');
  assert.equal(parseRtbHeader(enc(fine), 'F.BXM').recordLength, 100);
});

test("the scope's CSV gives channel C2 in V over time in s", async () => {
  const csv = 'in s,C2 in V\r\n-2.116E-07,8.48633E-01\r\n-2.112E-07,8.87695E-01\r\n-2.108E-07,8.58398E-01\r\n';
  for (const ds of [parseWaveformText(csv, 'WFMSS02.CSV'), (await streamWaveform(byteSource(enc(csv)), 'WFMSS02.CSV')).ds]) {
    assert.equal(ds.xName, 'Time');
    assert.equal(ds.xUnit, 's');
    assert.equal(ds.channels[0].name, 'C2');
    assert.equal(ds.channels[0].unit, 'V');
    assert.equal(ds.channels[0].values[1], 0.887695);
  }
});
