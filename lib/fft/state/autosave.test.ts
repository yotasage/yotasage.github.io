// U1a (D21, security.md): the autosave round trip against an in-memory IndexedDB with structured-clone copies, the
// session's checks of hostile records, the recent list's bounds and the old presets moved once.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { ParsedDataset } from '../types';
import { metaOf } from './doc';
import { restoreSession, startAutosave } from './autosave';
import { FFT_STORAGE_KEYS, MAX_SESSION_CHARS, parseSession, serializeSession } from './session';
import { LEGACY_PRESET_STORAGE_KEY, PRESET_STORAGE_KEY, migrateLegacyPresets } from './settings';
import { DATASETS, MemoryFftKv, STORAGE_LIMITS, checkStoredDataset, loadDataset, loadRecent, rememberDataset, saveDataset } from './storage';
import { createFftState, createFftStore, reduceFft, type FftState } from './store';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

function dataset(id: string, rows: number, extra: Partial<ParsedDataset> = {}): ParsedDataset {
  const v = new Float64Array(rows);
  for (let i = 0; i < rows; i++) v[i] = Math.sin(i / 7);
  return {
    id,
    name: `${id}.wav`,
    format: 'wav',
    rows,
    columns: [{ index: 0, name: 'ch1', unit: 'V', kind: 'float', min: -1, max: 1, nonFiniteCount: 0, isMonotonic: false }],
    data: [v],
    defaultTimeCol: null,
    defaultSigACol: 0,
    defaultSigBCol: null,
    defaultKind: 'single',
    defaultFs: 48000,
    defaultFullScale: 2,
    defaultBits: 16,
    defaultBand: [20, 20000],
    ...extra,
  };
}

/** A session with two files, a preset, setup, plot, markers, cursors, limits and panels. */
function richState(): FftState {
  let s = createFftState();
  s = reduceFft(s, { type: 'openDataset', meta: metaOf(dataset('f1', 2048), 'file') });
  s = reduceFft(s, { type: 'openDataset', meta: { ...metaOf(dataset('p1', 8192), 'preset', 'adc-12bit'), format: 'preset' } });
  s = reduceFft(s, { type: 'openDataset', meta: metaOf(dataset('f2', 4096), 'received') });
  s = reduceFft(s, { type: 'setup', patch: { window: 'kaiser', n: 1024, band: [100, 5000] } });
  s = reduceFft(s, { type: 'plot', patch: { tab: 'harmonics', yUnit: 'dBV', theme: 'mpl-dark', windowCompare: 'hann' } });
  s = reduceFft(s, { type: 'markers', markers: [{ id: 'm1', bin: 100, name: 'fund' }], grid: { df: 10, bins: 513 } });
  s = reduceFft(s, { type: 'cursors', cursors: { a: 12, b: 400, active: 'b' }, grid: { df: 10, bins: 513 } });
  s = reduceFft(s, { type: 'compare', ids: ['f1', 'f2'] });
  s = reduceFft(s, { type: 'view', tab: 'spectrum', limits: { x: [10, 2000], y: [-140, 0] } });
  s = reduceFft(s, { type: 'legend', tab: 'spectrum', offset: { x: -240, y: 60 } });
  s = reduceFft(s, { type: 'hideSeries', id: 'primary', hidden: true });
  s = reduceFft(s, { type: 'plot', patch: { compare: true } });
  s = reduceFft(s, { type: 'ui', patch: { workspace: 'analyzer', panels: { setup: true, results: false } } });
  return s;
}

describe('session JSON (D21)', () => {
  it('round trips the document, view and ui exactly', () => {
    const s = richState();
    const back = parseSession(serializeSession(s));
    assert.ok(back.ok);
    assert.deepEqual(back.problems, []);
    assert.deepEqual(back.doc, s.history.present);
    assert.deepEqual(back.view, s.view);
    assert.deepEqual(back.ui, s.ui);
  });

  it('reads a session saved in the old Compare workspace as the Analyzer with the overlays on (U1c-3a, D22)', async () => {
    let s = richState();
    s = reduceFft(s, { type: 'plot', patch: { compare: false } });
    const old = JSON.parse(serializeSession(s)) as { ui: { workspace: string }; doc: { plot: Record<string, unknown> } };
    old.ui.workspace = 'compare';
    delete old.doc.plot.compare; // saved before U1c-3a: no compare field
    const back = parseSession(JSON.stringify(old));
    assert.ok(back.ok);
    assert.deepEqual(back.problems, [], 'nothing dropped');
    assert.equal(back.ui.workspace, 'analyzer');
    assert.equal(back.doc.plot.compare, true);
    assert.equal(back.openCompare, true);
    assert.deepEqual(back.doc.datasets.compareIds, ['f1', 'f2'], 'the shown rows kept');
    const storage = memoryStorage();
    storage.setItem(FFT_STORAGE_KEYS.session, JSON.stringify(old));
    const r = await restoreSession(storage, null);
    assert.ok(r.ok);
    assert.equal(r.restored.openCompare, true);
    assert.equal(r.restored.state.ui.workspace, 'analyzer');
    assert.equal(r.restored.state.history.present.plot.compare, true);
    const plain = parseSession(serializeSession(s));
    assert.ok(plain.ok);
    assert.equal(plain.openCompare, undefined, 'a session saved elsewhere opens nothing');
    assert.equal(plain.doc.plot.compare, false);
  });

  it('reads sessions saved in the old Examples and Theory workspaces as the Analyzer, Theory with its panel (U1c-3b, D22)', async () => {
    const s = reduceFft(richState(), { type: 'plot', patch: { compare: false } });
    for (const ws of ['examples', 'theory']) {
      const old = JSON.parse(serializeSession(s)) as { ui: { workspace: string } };
      old.ui.workspace = ws;
      const back = parseSession(JSON.stringify(old));
      assert.ok(back.ok, ws);
      assert.deepEqual(back.problems, [], `${ws}: nothing dropped`);
      assert.equal(back.ui.workspace, 'analyzer', ws);
      assert.equal(back.openTheory, ws === 'theory' ? true : undefined, ws);
      assert.equal(back.openCompare, undefined, ws);
      assert.equal(back.doc.plot.compare, false, `${ws}: the overlays as they were`);
      assert.deepEqual(back.doc, s.history.present, `${ws}: the document as saved`);
      const storage = memoryStorage();
      storage.setItem(FFT_STORAGE_KEYS.session, JSON.stringify(old));
      const r = await restoreSession(storage, null);
      assert.ok(r.ok, ws);
      assert.equal(r.restored.openTheory, ws === 'theory' ? true : undefined, ws);
      assert.equal(r.restored.state.ui.workspace, 'analyzer', ws);
    }
    const plain = parseSession(serializeSession(s));
    assert.ok(plain.ok);
    assert.equal(plain.openTheory, undefined, 'a session saved in the Analyzer opens no panel');
  });

  it('keeps the Theory tab in the session only while it shows (U7, D40)', () => {
    const on = reduceFft(richState(), { type: 'ui', patch: { workspace: 'theory' } });
    const back = parseSession(serializeSession(on));
    assert.ok(back.ok);
    assert.deepEqual(back.problems, [], 'nothing dropped');
    assert.equal(back.openTheory, true, 'a reload on Theory opens it again');
    assert.equal(back.ui.workspace, 'analyzer', 'the store holds the Analyzer; the page opens the tab');
    const off = reduceFft(on, { type: 'ui', patch: { workspace: 'analyzer' } });
    const left = parseSession(serializeSession(off));
    assert.ok(left.ok);
    assert.equal(left.openTheory, undefined, 'back on the Analyzer, a reload stays there');
  });

  it('refuses a wrong format, version, size or text, with the reason', () => {
    const good = JSON.parse(serializeSession(richState())) as Record<string, unknown>;
    assert.deepEqual(parseSession(null), { ok: false, reason: 'empty' });
    assert.deepEqual(parseSession('{'), { ok: false, reason: 'json' });
    assert.deepEqual(parseSession(JSON.stringify({ ...good, v: 2 })), { ok: false, reason: 'version' });
    assert.deepEqual(parseSession(JSON.stringify({ ...good, format: 'x' })), { ok: false, reason: 'format' });
    assert.deepEqual(parseSession(' '.repeat(MAX_SESSION_CHARS + 1)), { ok: false, reason: 'size' });
  });

  it('keeps what it can of a hostile record and names the rest', () => {
    const good = JSON.parse(serializeSession(richState())) as { doc: Record<string, unknown>; view: unknown; ui: unknown };
    const doc = good.doc as Record<string, any>;
    const hostile = {
      ...good,
      doc: {
        ...doc,
        setup: { ...doc.setup, window: '<script>', n: 1e15, bogus: 1 },
        signal: { ...doc.signal, colA: -3, gain: 'x' },
        plot: { ...doc.plot, theme: 'javascript:', tab: 42 },
        markers: [{ id: 'm1', bin: 'NaN' }, { id: 'ok', bin: 5 }, { id: 'past', bin: 513 }, ...Array.from({ length: 100 }, (_, i) => ({ id: `x${i}`, bin: i }))],
        cursors: 'nope',
        owned: ['window', '__proto__', 'nope'],
        datasets: { ...doc.datasets, list: [...doc.datasets.list, { id: 'evil', name: 5 }], activeId: 'gone', compareIds: ['f1', 'nope'] },
      },
      view: { limits: { spectrum: { x: [5, 1], y: null }, bogus: { x: null, y: null } }, legend: { spectrum: { x: 'a', y: 1 }, time: { x: -50, y: 20 } }, hidden: ['primary', '<img>', 'primary'] },
      ui: { workspace: 'admin', panels: { ok: true, bad: 'yes' } },
    };
    const back = parseSession(JSON.stringify(hostile));
    assert.ok(back.ok);
    const d = back.doc;
    assert.notEqual(d.setup.window, '<script>');
    assert.ok(d.setup.n < 1e15);
    assert.equal(d.signal.colA, 0);
    assert.equal(d.signal.gain, 1);
    assert.equal(d.plot.theme, 'auto'); // the default since U2a-3a (Site theme)
    assert.equal(d.markers.length, 62, 'over the limit cut, the bad one and the one past the grid skipped');
    assert.deepEqual(d.cursors, { active: 'a' });
    assert.deepEqual(d.binGrid, { df: 10, bins: 513 });
    assert.deepEqual(d.owned, ['window']);
    assert.equal(d.datasets.list.length, 3);
    assert.equal(d.datasets.activeId, 'f2', 'an unknown active id falls back to the last dataset');
    assert.deepEqual(d.datasets.compareIds, ['f1']);
    assert.deepEqual(back.view.limits, {});
    assert.deepEqual(back.view.legend, { time: { x: -50, y: 20 } });
    assert.deepEqual(back.view.hidden, ['primary']);
    assert.deepEqual(back.ui, { workspace: 'analyzer', panels: { ok: true } });
    for (const p of ['setup.window', 'setup.n', 'setup.bogus', 'signal.colA', 'signal.gain', 'plot.theme', 'plot.tab', 'markers[0]', 'markers[2]', 'cursors', 'owned', 'datasets.list[3]', 'datasets.activeId', 'view.limits.spectrum', 'view.legend.spectrum', 'view.hidden', 'ui.workspace', 'ui.panels'])
      assert.ok(back.problems.includes(p), `names ${p}: ${back.problems.join(', ')}`);
    assert.equal(({} as Record<string, unknown>).polluted, undefined);
  });
});

describe('autosave and restore (D21)', () => {
  it('says its saved state: pending on a change, saved after the write or with nothing new, failed when refused (U1c-1)', () => {
    const states: string[] = [];
    const storage = memoryStorage();
    const store = createFftStore();
    const timers: (() => void)[] = [];
    const saver = startAutosave(store, { storage, onState: (s) => states.push(s), schedule: (fn) => (timers.push(fn), () => void timers.splice(timers.indexOf(fn), 1)) });
    store.dispatch({ type: 'setup', patch: { start: 3 } });
    assert.deepEqual(states, ['pending']);
    timers.pop()?.();
    assert.deepEqual(states, ['pending', 'saved']);
    store.dispatch({ type: 'setup', patch: { start: 4 } });
    storage.setItem = () => { throw Object.assign(new Error('full'), { name: 'QuotaExceededError' }); };
    timers.pop()?.();
    assert.deepEqual(states, ['pending', 'saved', 'pending', 'failed']);
    saver.stop();
  });

  it('writes 500 ms after the last change, not during a drag, and restores an equal store with its datasets', async () => {
    const storage = memoryStorage();
    const kv = new MemoryFftKv();
    const store = createFftStore();
    const timers: (() => void)[] = [];
    const saver = startAutosave(store, { storage, schedule: (fn) => (timers.push(fn), () => void timers.splice(timers.indexOf(fn), 1)) });
    const rich = richState();
    store.dispatch({ type: 'load', doc: rich.history.present, view: rich.view, ui: rich.ui });
    for (const id of ['f1', 'f2']) await rememberDataset(kv, dataset(id, id === 'f1' ? 2048 : 4096));
    assert.equal(timers.length, 1, 'one pending write');
    timers.pop()?.();
    const first = storage.map.get(FFT_STORAGE_KEYS.session);
    assert.ok(first);
    store.dispatch({ type: 'begin', label: { key: 'fft.undo.drag' } });
    store.dispatch({ type: 'setup', patch: { start: 5 } });
    assert.equal(timers.length, 0, 'a running drag is not saved');
    store.dispatch({ type: 'cancel' });
    saver.flush();
    saver.stop();

    const r = await restoreSession(storage, kv);
    assert.ok(r.ok);
    const { restored } = r;
    assert.deepEqual(restored.state.history.present, store.getState().history.present);
    assert.deepEqual(restored.state.view, store.getState().view);
    assert.deepEqual(restored.state.ui, store.getState().ui);
    assert.deepEqual(restored.presets, [{ id: 'p1', presetId: 'adc-12bit' }]);
    assert.deepEqual([...restored.datasets.keys()].sort(), ['f1', 'f2']);
    assert.deepEqual(restored.datasets.get('f1')?.data[0], dataset('f1', 2048).data[0], 'the samples come back natively');
    assert.equal(restored.state.history.past.length, 0, 'a restored session starts a new history');
  });

  it('takes a dataset that is gone or damaged out of the document and names it', async () => {
    const storage = memoryStorage();
    const kv = new MemoryFftKv();
    storage.setItem(FFT_STORAGE_KEYS.session, serializeSession(richState()));
    await saveDataset(kv, dataset('f1', 2048));
    const rec = kv.stores[DATASETS].get('f1') as { dataset: ParsedDataset };
    rec.dataset.data[0] = new Float64Array(3);
    const r = await restoreSession(storage, kv);
    assert.ok(r.ok);
    const lost = r.restored.lost.map((l) => `${l.id}:${l.reason}`).sort();
    assert.deepEqual(lost, ['f1:samples', 'f2:missing']);
    assert.deepEqual(r.restored.state.history.present.datasets.list.map((m) => m.id), ['p1']);
    assert.equal(r.restored.state.history.present.datasets.activeId, 'p1');
    assert.deepEqual(r.restored.state.history.present.datasets.compareIds, []);
  });

  it('checks stored datasets: wrong version, types and sizes are refused with a reason', () => {
    const rec = (d: unknown, extra: Record<string, unknown> = {}) => ({ format: 'ys-fft-dataset', v: 1, savedAt: 0, dataset: d, ...extra });
    const ds = dataset('d', 16);
    assert.ok(checkStoredDataset(rec(ds)).ok);
    const reason = (raw: unknown) => {
      const c = checkStoredDataset(raw);
      return c.ok === false ? c.reason : 'ok';
    };
    assert.equal(reason(rec(ds, { v: 9 })), 'version');
    assert.equal(reason({ ...rec(ds), format: 'other' }), 'format');
    assert.equal(reason(rec({ ...ds, id: '' })), 'id');
    assert.equal(reason(rec({ ...ds, rows: -1 })), 'rows');
    assert.equal(reason(rec({ ...ds, data: [[1, 2]] })), 'samples');
    assert.equal(reason(rec({ ...ds, data: [new Float32Array(16)] })), 'samples');
    assert.equal(reason(rec({ ...ds, columns: [] , data: [] })), 'columns');
    assert.equal(reason(rec({ ...ds, defaultSigACol: 5 })), 'defaults');
    const big = STORAGE_LIMITS.bytes / 8 / 4 + 1;
    const huge = { ...ds, rows: big, columns: Array.from({ length: 4 }, (_, i) => ({ ...ds.columns[0], index: i })), data: Array.from({ length: 4 }, () => new Float64Array(big)) };
    assert.equal(reason(rec(huge)), 'size');
    const c = checkStoredDataset(rec({ ...ds, name: 'a\u0000b', evil: 1, readNotes: [{ key: 'x', params: {} }, { key: 'cells', params: { n: 3 } }] }));
    assert.ok(c.ok);
    assert.equal(c.value.name, 'a b');
    assert.equal('evil' in c.value, false);
    assert.deepEqual(c.value.readNotes, [{ key: 'cells', params: { n: 3 } }]);
  });

  it('keeps at most 12 recent files and drops the oldest with their samples, not the session’s', async () => {
    const kv = new MemoryFftKv();
    for (let i = 0; i < 15; i++) await rememberDataset(kv, dataset(`d${i}`, 64), { now: 1000 + i, keep: new Set(['d0']) });
    const { entries, problems } = await loadRecent(kv);
    assert.deepEqual(problems, []);
    assert.equal(entries.length, 12);
    assert.equal(entries[0].id, 'd14');
    assert.deepEqual([...kv.stores[DATASETS].keys()].sort(), ['d0', ...entries.map((e) => e.id)].sort());
    await rememberDataset(kv, dataset('again', 64, { name: 'd14.wav' }), { now: 5000 });
    const after = await loadRecent(kv);
    assert.equal(after.entries.filter((e) => e.name === 'd14.wav').length, 1, 'the same file opened again replaces its entry');
    assert.equal((await loadDataset(kv, 'd14')).ok, false);
    kv.stores.recent.set('list', { format: 'ys-fft-recent', v: 1, entries: [entries[0], { id: 'x', name: 'n', format: 'wav', rows: -1, bytes: 0, openedAt: 0 }, { ...entries[1], thumb: new Uint8Array(4096) }] });
    const bad = await loadRecent(kv);
    assert.equal(bad.entries.length, 1);
    assert.deepEqual(bad.problems, ['recent[1]', 'recent[2]']);
    kv.stores.recent.set('list', { format: 'ys-fft-recent', v: 7, entries: [] });
    assert.deepEqual((await loadRecent(kv)).problems, ['recent: version']);
  });

  it('moves the old fft:presets once, through E38’s checks', () => {
    const storage = memoryStorage();
    storage.setItem(LEGACY_PRESET_STORAGE_KEY, '[{"id":"p1","name":"a","settings":{"v":1,"setup":{"n":5,"window":"evil"}}},{"id":"x"}]');
    assert.equal(migrateLegacyPresets(storage), 1);
    assert.equal(storage.getItem(LEGACY_PRESET_STORAGE_KEY), null);
    const moved = JSON.parse(storage.getItem(PRESET_STORAGE_KEY) ?? '[]') as { settings: { setup: Record<string, unknown> } }[];
    assert.equal(moved.length, 1);
    assert.equal(moved[0].settings.setup.window, 'auto');
    assert.equal(migrateLegacyPresets(storage), 0, 'once only');
  });
});
