// O1c: the readers' source record (reader, instrument, header fields) on the dataset, stored with the autosave and
// the workspace file and checked when read back: the owner's RTB2004 excerpts, a synthetic Keysight .bin, a CSV with
// a header and decimal commas, hostile and oversized stored records, and an autosave from before O1c.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { SOURCE_LIMITS } from '../waveforms/sourceInfo';
import { byteSource, streamWaveform } from '../waveforms/stream';
import { fromWaveformDataset, type PlotDataset } from './data/dataset';
import { createFigureState, createSession } from './session';
import { PLOTTER_PRESETS } from './presets';
import { manifestOf } from './storage/datasets';
import { MemoryKv } from './storage/kv';
import { WorkspaceStore, checkStored } from './storage/workspace';
import { Checker, checkDataset } from './validate';
import { deserializeSession, serializeSession, serializeSessionMeta } from './workspace';
import { loadDataset } from './worker/load';

const RTB = join(process.cwd(), 'scripts', 'harness', 'plotter', 'fixtures', 'real', 'rtb2004');
const bytesOf = (name: string) => {
  const b = readFileSync(join(RTB, name));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

async function rtbPair(): Promise<PlotDataset> {
  return loadDataset({ name: 'WFMSS02.BXM', data: bytesOf('WFMSS02.BXM'), precision: 'auto', companion: { name: 'WFMSS02.BIN', data: bytesOf('WFMSS02.BIN') } });
}

test('the RTB2004 excerpts keep every <Prop>, FWVersion, DataFormat, byte order and the instrument', async () => {
  const ds = await rtbPair();
  const s = ds.source;
  assert.equal(s.format, 'rs-rtb');
  assert.equal(s.reader, 'rsRtb');
  assert.equal(s.filename, 'WFMSS02.BXM');
  assert.equal(s.bytes, 674 + 2516);
  assert.deepEqual(s.instrument, { vendor: 'Rohde & Schwarz', family: 'RTB2000', firmware: '02.202' });
  assert.equal(s.dataFormat, 'UINT16');
  assert.equal(s.byteOrder, 'little');
  assert.deepEqual(s.fields?.map((f) => f.key), ['FWVersion', 'Source', 'XStart', 'XStop', 'BaseYStart', 'BaseYStop', 'RecordLength', 'InterleavedTraceCount', 'MultiChannelExport', 'DataFormat', 'MSBFirst']);
  assert.deepEqual(s.fields?.find((f) => f.key === 'XStart'), { key: 'XStart', value: '-2.116e-07', unit: 's' });
  assert.deepEqual(s.fields?.find((f) => f.key === 'RecordLength'), { key: 'RecordLength', value: '1258' });
  // The .FXM/.FLT pair: REAL32.
  const flt = await loadDataset({ name: 'WFMSS01.FLT', data: bytesOf('WFMSS01.FLT'), precision: 'auto', companion: { name: 'WFMSS01.FXM', data: bytesOf('WFMSS01.FXM') } });
  assert.equal(flt.source.dataFormat, 'REAL32');
  assert.equal(flt.source.fields?.find((f) => f.key === 'RecordLength')?.value, '10000');
});

/** A one-waveform AG10 `.bin` with a frame string (the layout of notes-N1a §2.1). */
function keysightBin(frame: string, n: number): Uint8Array {
  const out = new Uint8Array(12 + 140 + 12 + n * 4);
  const v = new DataView(out.buffer);
  out.set([65, 71, 49, 48]);
  v.setUint32(4, out.length, true);
  v.setUint32(8, 1, true);
  v.setUint32(12, 140, true);
  v.setUint32(16, 1, true);
  v.setUint32(20, 1, true);
  v.setUint32(24, n, true);
  v.setFloat64(44, 1e-9, true);
  v.setFloat64(52, -2e-6, true);
  v.setUint32(60, 2, true);
  v.setUint32(64, 1, true);
  [...frame].forEach((c, i) => (out[12 + 88 + i] = c.charCodeAt(0)));
  out[12 + 112] = 49;
  v.setUint32(152, 12, true);
  v.setUint16(156, 1, true);
  v.setUint16(158, 4, true);
  v.setUint32(160, n * 4, true);
  for (let i = 0; i < n; i++) v.setFloat32(164 + i * 4, Math.sin(i), true);
  return out;
}

test('a Keysight .bin names its model and serial from the frame string; a CSV its delimiter and header line', async () => {
  const { ds } = await streamWaveform(byteSource(keysightBin('DSO-X 3024A:MY52160447', 100)), 'scope.bin', { precision: 'f64' });
  const s = fromWaveformDataset(ds, { filename: 'scope.bin' }).source;
  assert.equal(s.reader, 'keysightBin');
  assert.deepEqual(s.instrument, { vendor: 'Keysight (Agilent)', model: 'DSO-X 3024A', serial: 'MY52160447' });
  assert.equal(s.byteOrder, 'little');
  assert.equal(s.dataFormat, 'normal float32');
  const get = (k: string) => s.fields?.find((f) => f.key === k);
  assert.equal(get('File')?.value, 'AG10');
  assert.equal(get('W1 Frame')?.value, 'DSO-X 3024A:MY52160447');
  assert.equal(get('W1 Points')?.value, '100');
  assert.deepEqual(get('W1 X increment'), { key: 'W1 X increment', value: '1e-9', unit: 's' });

  const csv = new TextEncoder().encode('# note\nTime [s];U [V]\n0;1,5\n0,001;2,5\n0,002;3,5\n');
  const c = (await streamWaveform(byteSource(csv), 'm.csv', { precision: 'f64' })).ds.sourceInfo;
  assert.equal(c?.reader, 'delimited');
  assert.deepEqual(c?.fields.slice(0, 4).map((f) => `${f.key}=${f.value}`), ['Delimiter=semicolon', 'Decimal comma=yes', 'Header line=2', 'Columns=2']);
  // A reader with no header still names itself.
  const npyLess = (await streamWaveform(byteSource(new TextEncoder().encode('$timescale 1ns $end\n$var wire 1 ! a $end\n$enddefinitions $end\n#0\n0!\n#5\n1!\n')), 'a.vcd', {})).ds.sourceInfo;
  assert.deepEqual(npyLess, { reader: 'vcd', fields: [] });
});

test('the source record goes through the autosave and the workspace file; an autosave without it still restores', async () => {
  const ds = await rtbPair();
  const kv = new MemoryKv();
  const built = PLOTTER_PRESETS[0].build();
  const session = createSession(createFigureState({ traces: built.traces, figure: built.figure, cursors: built.cursors }, 'f1'));
  const r = await new WorkspaceStore(async () => kv).save(serializeSessionMeta(session, [ds.id]), [{ ds, rev: 1 }]);
  assert.ok(r.ok, JSON.stringify(r));
  const store = new WorkspaceStore(async () => kv);
  const stored = await store.restore();
  assert.ok(stored);
  const checked = checkStored(stored, store);
  assert.equal(checked.repairs, 0, checked.notes.join('; '));
  assert.deepEqual(checked.datasets[0].source, ds.source);
  // The workspace file.
  const file = serializeSession([ds], session);
  assert.deepEqual(deserializeSession(file).datasets[0].source, ds.source);
  // A manifest written before O1c (no `source`): the dataset restores with its format alone, nothing repaired.
  const { manifest } = manifestOf(ds, () => 'a');
  delete (manifest as Record<string, unknown>).source;
  const c = new Checker();
  const old = checkDataset(c, 'd', { ...manifest, time: { t0: 0, dt: 1, n: 3, maxError: 0 }, channels: [] });
  assert.equal(c.count, 0, c.notes.join('; '));
  assert.deepEqual(old?.source, { format: 'rs-rtb' });
});

test('a hostile or oversized stored source record is cut, typed and stripped of unknown keys', () => {
  const c = new Checker();
  const fields = Array.from({ length: 1000 }, (_, i) => ({ key: `k${i}`, value: 'v'.repeat(10_000), unit: 'u'.repeat(100), extra: 1 }));
  const hostile = JSON.parse(
    `{"filename":"a.csv","bytes":-5,"reader":${JSON.stringify('r'.repeat(500))},"evil":"x","__proto__":{"polluted":1},` +
      `"instrument":{"vendor":"V","model":7,"firmware":"1.0","constructor":"x","other":"y"},"byteOrder":"middle","dataFormat":{"a":1},` +
      `"fields":${JSON.stringify([...fields, 'text', null, { key: 3, value: 'x' }])}}`,
  );
  const ds = checkDataset(c, 'd', { id: 'd', format: 'csv', time: { t0: 0, dt: 1, n: 2, maxError: 0 }, channels: [], source: hostile });
  assert.ok(ds);
  const s = ds.source as unknown as Record<string, unknown>;
  assert.deepEqual(Object.keys(s).sort(), ['fields', 'filename', 'format', 'instrument', 'reader']);
  assert.equal(ds.source.reader?.length, SOURCE_LIMITS.text);
  assert.equal(ds.source.fields?.length, SOURCE_LIMITS.fields);
  assert.ok(ds.source.fields?.every((f) => f.value.length === SOURCE_LIMITS.value && f.unit?.length === SOURCE_LIMITS.unit && Object.keys(f).length === 3));
  assert.deepEqual(ds.source.instrument, { vendor: 'V', firmware: '1.0' });
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.ok(c.count > 0, 'the repairs are counted');
  // Not an object at all: the format alone.
  const c2 = new Checker();
  assert.deepEqual(checkDataset(c2, 'd', { id: 'd', format: 'wav', time: { t0: 0, dt: 1, n: 2, maxError: 0 }, channels: [], source: 'x' })?.source, { format: 'wav' });
  assert.equal(c2.count, 1);
});
