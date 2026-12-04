// Step B3b of docs/plotter/milestones.md: workspace checks (security.md I1, L2; F30, F45) and the readers' limits
// (I2, I3; F34).
import assert from 'node:assert/strict';
import test from 'node:test';
import { unzipSync, zipSync } from 'fflate';
import { WaveformLimitError, WAVEFORM_LIMITS, unsafeEntryName, withWaveformLimits, zipEntryChecker } from '../waveforms/limits';
import { parseDelimitedText, parseNpyBuffer, parseWavBuffer } from '../waveforms/loaders';
import { PLOTTER_PRESETS } from './presets';
import { activeFigure, createFigureState, createSession } from './session';
import { WORKSPACE_LIMITS, WorkspaceError } from './validate';
import { checkWorkspace } from './validateFigure';
import { deserializeSession, deserializeWorkspace, serializeSession, serializeWorkspace } from './workspace';

const HOSTILE_COLOUR = 'red"); __import__("os").system("calc") #';

function v1(over: (w: Record<string, any>) => void = () => {}): string {
  const w: Record<string, any> = {
    schema: 'ysplot-v1',
    savedAt: '2026-12-04T12:00:00.000Z',
    datasets: [{ id: 'ds_h', name: 'h.csv', runLabel: 'h', format: 'csv', x: [0, 1, 2], xName: 'T', xUnit: 's', warnings: [], channels: [{ id: 'ch_h', name: 'v', unit: 'V', kind: 'analog', values: [0, 1, null] }] }],
    traces: [{ id: 'tr_h', datasetId: 'ds_h', channelId: 'ch_h', label: 'v', unit: 'V', visible: true, color: '#2563eb', lineWidth: 1.5, lineStyle: 'solid', marker: 'none', markerSize: 4, opacity: 1, yAxis: 'left', subplot: 0 }],
    figure: { title: 'Hostile', mode: 'line', legendPosition: 'upper-right' },
    cursors: { enabled: true, a: 0, b: 1 },
    selectedTraceId: 'tr_h',
  };
  over(w);
  return JSON.stringify(w);
}

test('workspace check: wrong types, hostile colour and lanes are reset and counted', () => {
  const json = v1((w) => Object.assign(w.traces[0], { lineWidth: 'wide', opacity: '1; DROP', visible: 'yes', subplot: 99, lineStyle: 'zigzag', color: HOSTILE_COLOUR }));
  const { session, repairs } = deserializeSession(json);
  const t = activeFigure(session).history.present.traces[0];
  assert.equal(t.lineWidth, 2);
  assert.equal(t.opacity, 1);
  assert.equal(t.visible, true);
  assert.equal(t.subplot, 0);
  assert.equal(t.lineStyle, 'solid');
  assert.match(t.color, /^#[0-9a-f]{6}$/);
  assert.equal(repairs.count, 6);
});

test('workspace check: a minimal figure gets every field from the defaults without a repair (F45)', () => {
  const ws = deserializeWorkspace(v1());
  for (const k of ['refLines', 'spans', 'markers', 'annotations'] as const) assert.deepEqual(ws.figure[k], []);
  assert.equal(ws.figure.title, 'Hostile');
  assert.equal(ws.figure.legendPos, 'upper-right');
  assert.equal(typeof ws.figure.eye.uiPeriod, 'number');
  assert.equal(Object.prototype.hasOwnProperty.call(ws.figure, 'legendPosition'), false, 'unknown fields are dropped');
  assert.ok(Number.isNaN(ws.datasets[0].channels[0].values[2]), 'a saved NaN (null) reads back as NaN');
  assert.equal(checkWorkspace(v1()).repairs.count, 0);
});

test('workspace check: own __proto__, constructor and prototype keys never reach an object', () => {
  const json = v1().replace('"figure":{', '"figure":{"__proto__":{"polluted":true},"constructor":{"prototype":{"x":1}},');
  const ws = deserializeWorkspace(json);
  for (const k of ['__proto__', 'constructor', 'prototype']) assert.equal(Object.prototype.hasOwnProperty.call(ws.figure, k), false, k);
  assert.equal((ws.figure as unknown as Record<string, unknown>).polluted, undefined);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  const deep = v1((w) => { w.figure.subplotConfigs = JSON.parse('{"__proto__":{"heightWeight":3},"1":{"heightWeight":2}}'); });
  assert.deepEqual(deserializeWorkspace(deep).figure.subplotConfigs, { 1: { heightWeight: 2 } });
});

test('workspace check: long lists are cut, a figure that is not an object is the default figure', () => {
  const big = deserializeWorkspace(v1((w) => { w.figure.annotations = Array.from({ length: 5000 }, (_, i) => ({ id: `a${i}`, x: i, y: 0, text: 'x' })); }));
  assert.equal(big.figure.annotations.length, WORKSPACE_LIMITS.maxItems);
  assert.equal(big.figure.annotations[0].kind, 'textbox');
  const notObj = deserializeWorkspace(v1((w) => { w.figure = 'not an object'; }));
  assert.equal(typeof notObj.figure, 'object');
  assert.deepEqual(notObj.figure.markers, []);
  const badIds = deserializeWorkspace(v1((w) => { w.figure.markers = [{ id: 'x y"<', x: 1, y: 2 }]; w.traces.push({ id: '../evil', datasetId: 'ds_h', channelId: 'ch_h' }); }));
  assert.equal(badIds.figure.markers[0].id, 'mk_0');
  assert.equal(badIds.traces.length, 1, 'a trace without a valid id is dropped');
});

test('workspace check: newer schemas, non-workspaces and oversize data are refused with a code', () => {
  const code = (text: string) => {
    try {
      deserializeSession(text);
      return 'loaded';
    } catch (e) {
      return e instanceof WorkspaceError ? e.code : `other: ${String(e)}`;
    }
  };
  assert.equal(code(v1((w) => { w.schema = 'ysplot-v3'; })), 'newer');
  assert.equal(code(v1((w) => { w.schema = 'something'; })), 'invalid');
  assert.equal(code('{"schema":"ysplot-v2","datasets":[],"figures":[]}'), 'invalid');
  assert.equal(code(v1((w) => { w.schema = 'ysplot-v2'; })), 'invalid', 'a v1 body under the v2 schema has no figures');
  assert.equal(code('not json'), 'invalid');
  assert.equal(code('[1,2]'), 'invalid');
  assert.equal(code(v1((w) => { w.datasets[0].x = { length: 1e12 }; })), 'loaded', 'an array-like is not read');
});

test('workspace check: valid v1 and v2 workspaces read back unchanged and with no repair', () => {
  for (const p of PLOTTER_PRESETS) {
    const preset = p.build();
    const one = serializeWorkspace({ datasets: preset.datasets, traces: preset.traces, figure: preset.figure, cursors: preset.cursors, selectedTraceId: preset.traces[0]?.id ?? null });
    const r1 = checkWorkspace(one);
    assert.equal(r1.repairs.count, 0, `${p.id} v1: ${r1.repairs.notes.join('; ')}`);
    const session = createSession(createFigureState({ traces: preset.traces, figure: preset.figure, cursors: preset.cursors }));
    const two = serializeSession(preset.datasets, session);
    const back = deserializeSession(two);
    assert.equal(back.repairs.count, 0, `${p.id} v2: ${back.repairs.notes.join('; ')}`);
    const plain = (text: string) => {
      const o = JSON.parse(text);
      delete o.savedAt;
      return o;
    };
    assert.deepStrictEqual(plain(serializeSession(back.datasets, back.session)), plain(two), `${p.id} round trip`);
  }
});

// ---------------------------------------------------------------------------------------------- reader limits

function npy(descr: string, shape: number[], data: Uint8Array): ArrayBuffer {
  let header = `{'descr': '${descr}', 'fortran_order': False, 'shape': (${shape.join(', ')}${shape.length === 1 ? ',' : ''}), }`;
  header += ' '.repeat(63 - ((10 + header.length) % 64)) + '\n';
  const out = new Uint8Array(10 + header.length + data.length);
  out.set([0x93, ...Buffer.from('NUMPY'), 1, 0, header.length & 255, header.length >> 8]);
  out.set(Buffer.from(header, 'latin1'), 10);
  out.set(data, 10 + header.length);
  return out.buffer;
}

const refused = async (fn: () => unknown) => {
  try {
    await fn();
    return 'loaded';
  } catch (e) {
    return e instanceof WaveformLimitError ? e.code : `other: ${(e as Error).message}`;
  }
};

test('archive limits: names, entry count and declared sizes are checked before unpacking (I2, F34)', async () => {
  for (const bad of ['../x.npy', 'a/../../x.npy', '/etc/x.npy', 'C:x.npy', '\\x.npy', 'a\\..\\x.npy']) assert.ok(unsafeEntryName(bad), bad);
  for (const ok of ['x.npy', 'dir/x.npy', 'a..b.npy']) assert.ok(!unsafeEntryName(ok), ok);
  const arr = npy('<f8', [4], new Uint8Array(new Float64Array([1, 2, 3, 4]).buffer));
  // parseNpzBufferAsync's first pass (its lazy import of fflate is checked by the harness, check-security.mjs).
  const scan = (zip: Uint8Array) => () => { const check = zipEntryChecker(zip.length); unzipSync(zip, { filter: (e) => { check(e); return false; } }); };
  const one = (name: string) => zipSync({ [name]: [new Uint8Array(arr), { level: 0 }] });
  assert.equal(await refused(scan(one('../../evil/x.npy'))), 'zipName');
  assert.equal(await refused(scan(one('t.npy'))), 'loaded');
  const many = (n: number) => {
    const files: Record<string, Uint8Array> = {};
    for (let i = 0; i < n; i++) files[`a${i}.npy`] = new Uint8Array(arr);
    return zipSync(files, { level: 0 });
  };
  assert.equal(await refused(scan(many(WAVEFORM_LIMITS.maxZipEntries))), 'loaded');
  assert.equal(await refused(scan(many(WAVEFORM_LIMITS.maxZipEntries + 1))), 'zipEntries');
  // Deflated zeros pack about 1000:1, past the ratio of 200.
  const packed = zipSync({ 'z.npy': [new Uint8Array(npy('<f8', [100_000], new Uint8Array(800_000))), { level: 9 }] });
  assert.equal(await refused(scan(packed)), 'zipRatio');
  assert.equal(await refused(() => withWaveformLimits({ maxZipBytes: 1000, maxZipRatio: 1e6 }, scan(packed))), 'zipSize');
});

test('size limits: .npy shapes are checked against the bytes present, readers stop at their caps (I3)', async () => {
  assert.equal(await refused(() => parseNpyBuffer(npy('<f8', [6_250_000_000], new Uint8Array(64)), 'b.npy')), 'rows');
  assert.equal(await refused(() => parseNpyBuffer(npy('<f8', [1_000_000, 4], new Uint8Array(64)), 'b.npy')), 'npyShape');
  assert.equal(await refused(() => parseNpyBuffer(npy('<f8', [8], new Uint8Array(64)), 'b.npy')), 'loaded');
  assert.equal(await refused(() => parseNpyBuffer(npy('<f8', [9], new Uint8Array(64)), 'b.npy')), 'npyShape');
  const csv = (rows: number, cols: number) => Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => r + c).join(',')).join('\n');
  await withWaveformLimits({ maxRows: 100, maxChannels: 8 }, async () => {
    assert.equal(await refused(() => parseDelimitedText(csv(100, 8), 'a.csv')), 'loaded');
    assert.equal(await refused(() => parseDelimitedText(csv(101, 8), 'a.csv')), 'rows');
    assert.equal(await refused(() => parseDelimitedText(csv(100, 9), 'a.csv')), 'channels');
  });
  const wav = (channels: number, frames: number) => {
    const b = new ArrayBuffer(44 + channels * frames * 2);
    const v = new DataView(b);
    const s = (o: number, t: string) => [...t].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
    s(0, 'RIFF'); s(8, 'WAVE'); s(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
    v.setUint16(22, channels, true); v.setUint32(24, 1000, true); v.setUint16(34, 16, true);
    s(36, 'data'); v.setUint32(40, channels * frames * 2, true);
    return b;
  };
  assert.equal(await refused(() => parseWavBuffer(wav(WAVEFORM_LIMITS.maxChannels, 2), 'w.wav')), 'loaded');
  assert.equal(await refused(() => parseWavBuffer(wav(WAVEFORM_LIMITS.maxChannels + 1, 2), 'w.wav')), 'channels');
});
