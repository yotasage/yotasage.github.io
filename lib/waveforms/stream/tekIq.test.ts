// Step N1d-2 of docs/plotter/plan.md: the Tektronix IQ readers (`.tiq`, `.siq`, `.siqh` + `.siqd`; layouts in
// docs/plotter/notes-N1d.md §3.1, §3.2). Files written here from the documented layouts read to I, Q = code × scale and
// X = i / rate with chunk boundaries anywhere; the source record; detection by content before the text path; a pair in
// either order and either file alone refused naming the other; hostile sizes refused before anything is allocated; the
// data core loads a `.tiq` through `loadDataset` with a uniform axis.
import assert from 'node:assert/strict';
import test from 'node:test';
import { loadDataset } from '../../plotter/worker/load';
import { detectFormat, FormatError } from '../detect';
import { byteSource, type ByteSource, streamWaveform } from './index';
import { siqPartner } from '../tekIqNames';

const enc = new TextEncoder();
type T = 'int16' | 'int32' | 'float32';

function samples(n: number, type: T, little: boolean): { bytes: Uint8Array; i: number[]; q: number[] } {
  const b = type === 'int16' ? 2 : 4;
  const bytes = new Uint8Array(n * 2 * b);
  const v = new DataView(bytes.buffer);
  const i: number[] = [];
  const q: number[] = [];
  for (let k = 0; k < n; k++) {
    const a = type === 'float32' ? Math.fround(Math.sin(k / 7) * 0.9) : type === 'int16' ? ((k * 977) % 65536) - 32768 : (k * 2654435761) | 0;
    const c = type === 'float32' ? Math.fround(Math.cos(k / 7) * -0.4) : type === 'int16' ? 32767 - ((k * 131) % 65536) : -((k * 40503) | 0) | 0;
    i.push(a);
    q.push(c);
    const put = (o: number, x: number) => (type === 'int16' ? v.setInt16(o, x, little) : type === 'int32' ? v.setInt32(o, x, little) : v.setFloat32(o, x, little));
    put(2 * k * b, a);
    put((2 * k + 1) * b, c);
  }
  return { bytes, i, q };
}

const cat = (...p: Uint8Array[]) => {
  const out = new Uint8Array(p.reduce((s, x) => s + x.length, 0));
  let o = 0;
  for (const x of p) (out.set(x, o), (o += x.length));
  return out;
};

function tiq(n: number, type: 'int16' | 'int32', little: boolean, scale: number, rate: number, over: Record<string, string> = {}): { file: Uint8Array; i: number[]; q: number[] } {
  const s = samples(n, type, little);
  const body = [
    '<DataSetsCollection xmlns="http://www.tektronix.com">',
    '<DataSets version="1" count="1" xmlns="http://www.tektronix.com">',
    '<DataDescription>',
    `<SamplingFrequency units="Hz">${over.rate ?? rate}</SamplingFrequency>`,
    `<NumberSamples>${over.n ?? n}</NumberSamples>`,
    '<SamplesType>IQ</SamplesType>',
    `<NumberFormat>${over.format ?? (type === 'int16' ? 'Int16' : 'Int32')}</NumberFormat>`,
    `<Endian>${little ? 'Little' : 'Big'}</Endian>`,
    `<Scaling>${scale}</Scaling>`,
    '</DataDescription>',
    '<ProductSpecific name="RSA306B"><SerialNumber>B0123</SerialNumber><FirmwareVersion>1.6</FirmwareVersion><OptionKey>SECRET</OptionKey>',
    '<Frequency units="Hz">2400000000</Frequency><ReferenceLevel units="dBm">-20</ReferenceLevel></ProductSpecific>',
    '</DataSets></DataSetsCollection><Setup><x/></Setup></DataFile>',
  ].join('\r\n');
  const line = (off: string) => `<DataFile offset="${off}" version="0.3">\r\n`;
  const first = line(over.offset ?? String(line('000000000').length + body.length).padStart(9, '0'));
  return { file: cat(enc.encode(first + body), s.bytes), i: s.i, q: s.q };
}

function siqHeader(n: number, nf: string, little: boolean, scale: number, rate: number, pad?: number): Uint8Array {
  const body = `Hardware:RSA306B-B010114\r\nSoftware/Firmware:3.9.0019 / 1.6.0067\r\nCenterFrequency:1000000000.00\r\nSampleRate:${rate}\r\nNumberSamples:${n}\r\nNumberFormat:${nf}\r\nDataScale:${scale}\r\nDataEndian:${little ? 'Little' : 'Big'}\r\nReferenceLevel:-10.00\r\n`;
  const first = (h: number) => `RSASIQHT:${h},1\r\n`;
  let h = pad ?? first(0).length + body.length;
  if (pad === undefined) while (first(h).length + body.length !== h) h = first(h).length + body.length;
  return enc.encode((first(h) + body).padEnd(h, ' '));
}

const chunked = { chunkBytes: 37 };

test('a .tiq of either sample type and byte order reads to code × Scaling on i / rate, with its source record', async () => {
  for (const [type, little] of [['int32', true], ['int16', true], ['int32', false], ['int16', false]] as const) {
    const scale = 5.2372117103283264e-12;
    const { file, i, q } = tiq(301, type, little, scale, 390625);
    const d = detectFormat(file.subarray(0, 4096), file.subarray(file.length - 8), file.length, 'x.tiq');
    assert.equal(d.kind === 'format' && d.format, 'tek-tiq');
    const { ds } = await streamWaveform(byteSource(file), 'cap.tiq', {}, chunked);
    assert.equal(ds.format, 'tek-iq');
    assert.deepEqual(ds.channels.map((c) => [c.name, c.unit]), [['I', 'V'], ['Q', 'V']]);
    assert.equal(ds.x.length, 301);
    for (let k = 0; k < 301; k++) {
      assert.equal(ds.channels[0].values[k], i[k] * scale);
      assert.equal(ds.channels[1].values[k], q[k] * scale);
      assert.equal(ds.x[k], k / 390625);
    }
    assert.equal(ds.sampleRateHz, 390625);
    const s = ds.sourceInfo!;
    assert.equal(s.reader, 'tekIq');
    assert.deepEqual(s.instrument, { vendor: 'Tektronix', model: 'RSA306B', serial: 'B0123', firmware: '1.6' });
    assert.deepEqual(s.fields.find((f) => f.key === 'Frequency'), { key: 'Frequency', value: '2400000000', unit: 'Hz' });
    assert.ok(!s.fields.some((f) => f.key === 'OptionKey'));
    assert.equal(s.byteOrder, little ? 'little' : 'big');
  }
});

test('a .siq reads IQ-Int16, IQ-Int32 and IQ-Single after its padded header; trailing bytes are a warning', async () => {
  for (const [type, nf, little] of [['int16', 'IQ-Int16', true], ['int32', 'IQ-Int32', false], ['float32', 'IQ-Single', true]] as const) {
    const s = samples(257, type, little);
    const file = cat(siqHeader(257, nf, little, 0.25, 56e6, 1024), s.bytes, new Uint8Array(3));
    const d = detectFormat(file.subarray(0, 4096), null, file.length, 'r.siq');
    assert.ok(d.kind === 'format' && d.format === 'tek-siq' && d.family === 'siq');
    const { ds } = await streamWaveform(byteSource(file), 'r.siq', { precision: 'f64' }, chunked);
    for (let k = 0; k < 257; k++) {
      assert.equal(ds.channels[0].values[k], s.i[k] * 0.25);
      assert.equal(ds.channels[1].values[k], s.q[k] * 0.25);
    }
    assert.deepEqual(ds.sourceInfo!.instrument, { vendor: 'Tektronix', model: 'RSA306B', serial: 'B010114', firmware: '3.9.0019 / 1.6.0067' });
    assert.ok(ds.warnings.some((w) => /3 byte\(s\) after the samples/.test(w)));
  }
});

test('a .siqh + .siqd pair reads in either order; either file alone names the other', async () => {
  const s = samples(100, 'int16', true);
  const h = siqHeader(100, 'IQ-Int16', true, 1e-3, 1e6);
  const d = detectFormat(h, null, h.length, 'a.siqh');
  assert.ok(d.kind === 'format' && d.format === 'tek-siq' && d.family === 'siqh');
  for (const [main, mainName, other, otherName] of [[h, 'a.siqh', s.bytes, 'a.siqd'], [s.bytes, 'a.siqd', h, 'a.siqh']] as const) {
    const { ds } = await streamWaveform(byteSource(main), mainName, { companion: { name: otherName, source: byteSource(other) } });
    assert.equal(ds.name, 'a.siqh');
    assert.equal(ds.channels[1].values[99], s.q[99] * 1e-3);
  }
  await assert.rejects(streamWaveform(byteSource(h), 'a.siqh'), (e: { code?: string; params?: Record<string, string> }) => e.code === 'rsRtb' && e.params?.problem === 'siq-missing-data' && e.params.need === 'a.siqd');
  await assert.rejects(streamWaveform(byteSource(s.bytes), 'A.SIQD'), (e: { params?: Record<string, string> }) => e.params?.problem === 'siq-missing-header' && e.params.need === 'A.SIQH');
  assert.equal(siqPartner('x.y.SiqH'), 'x.y.siqd');
});

test('hostile headers stop with a damaged FormatError before the samples are read', async () => {
  let reads = 0;
  const counted = (b: Uint8Array): ByteSource => {
    const s = byteSource(b);
    return { size: s.size, read: (o, l) => ((reads += l), s.read(o, l)) };
  };
  const cases: [string, Uint8Array, RegExp][] = [
    ['n.tiq', tiq(10, 'int32', true, 1, 1e6, { n: '4000000000' }).file, /need 32000000000 bytes/],
    ['z.tiq', tiq(10, 'int32', true, 1, 1e6, { n: '0' }).file, /no samples/],
    ['o.tiq', tiq(10, 'int32', true, 1, 1e6, { offset: '099999999' }).file, /data offset/],
    ['f.tiq', tiq(10, 'int32', true, 1, 1e6, { format: 'Double' }).file, /NumberFormat/],
    ['r.tiq', tiq(10, 'int32', true, 1, 1e6, { rate: '-5' }).file, /sample rate/],
    ['n.siq', cat(siqHeader(1e12, 'IQ-Int16', true, 1, 1e6), new Uint8Array(40)), /need 4000000000000 bytes/],
    ['h.siq', cat(enc.encode('RSASIQHT:900000,1\r\n'), new Uint8Array(40)), /ends past the end/],
  ];
  for (const [name, file, want] of cases) {
    reads = 0;
    await assert.rejects(streamWaveform(counted(file), name), (e: unknown) => e instanceof FormatError && e.params.problem === 'damaged' && want.test(e.message));
    assert.ok(reads < (1 << 20) + 8192, `${name}: ${reads} bytes read`);
  }
});

test('the data core loads a .tiq with a uniform axis at the chosen precision', async () => {
  const { file } = tiq(2000, 'int16', true, 1e-4, 1e6);
  const plot = await loadDataset({ name: 'c.tiq', data: file.slice().buffer, precision: 'f32' });
  assert.equal(plot.time.kind, 'uniform');
  assert.equal(plot.channels.length, 2);
  assert.equal(plot.channels[0].precision, 'f32');
  assert.equal(plot.source?.instrument?.model, 'RSA306B');
});
