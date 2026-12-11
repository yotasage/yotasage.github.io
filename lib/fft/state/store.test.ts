// U1a: the store's reducer and undo history (D18, D20). Property tests as the plotter's B2: any sequence of commits
// and gestures, then as many undos as entries, gives the first document back; as many redos give the last; a gesture
// that changes nothing and view or ui actions add no entry.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { ParsedDataset } from '../types';
import { defaultDoc, metaOf, type DatasetMeta, type FftDoc } from './doc';
import { referencedDatasetIds, sameData } from './history';
import { createFftState, createFftStore, reduceFft, selectCanRedo, selectCanUndo, selectUndoLabel, type FftAction, type FftState } from './store';

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fakeDataset(id: string, rows: number, fs: number | null): ParsedDataset {
  return {
    id,
    name: `${id}.csv`,
    format: 'csv',
    rows,
    columns: [{ index: 0, name: 'v', unit: 'V', kind: 'float', min: -1, max: 1, nonFiniteCount: 0, isMonotonic: false }],
    data: [new Float64Array(rows)],
    defaultTimeCol: null,
    defaultSigACol: 0,
    defaultSigBCol: null,
    defaultKind: 'single',
    defaultFs: fs,
    defaultFullScale: null,
    defaultBits: null,
    defaultBand: null,
  };
}

const META_A: DatasetMeta = metaOf(fakeDataset('a', 4096, 1e6), 'file');
const META_B: DatasetMeta = metaOf(fakeDataset('b', 100000, 48000), 'file');

const WINDOWS = ['hann', 'kaiser', 'blackman', 'flattop', 'rectangular'] as const;

/** One random document action (or a view/ui action, which must add no entry). */
function randomAction(r: () => number, doc: FftDoc): FftAction {
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
  switch (Math.floor(r() * 11)) {
    case 0:
      return { type: 'setup', patch: { window: pick(WINDOWS) } };
    case 1:
      return { type: 'setup', patch: { n: 16 + Math.floor(r() * 4) * 1024, fs: pick([1e6, 2e6, 48000]) } };
    case 2:
      return { type: 'signal', patch: { gain: pick([1, 2, 0.5]), offset: pick([0, 0.1]) } };
    case 3:
      return { type: 'plot', patch: { tab: pick(['spectrum', 'time', 'window'] as const), yUnit: pick(['dBFS', 'dBV'] as const) } };
    case 4:
      return { type: 'markers', markers: r() < 0.5 ? [] : [{ id: 'm1', bin: Math.floor(r() * 2049) }], grid: { df: 1e6 / 4096, bins: 2049 } };
    case 5:
      return { type: 'openDataset', meta: pick([META_A, META_B]) };
    case 6:
      return doc.datasets.list.length ? { type: 'removeDataset', id: pick(doc.datasets.list).id } : { type: 'compare', ids: [] };
    case 7:
      return { type: 'view', tab: 'spectrum', limits: r() < 0.5 ? null : { x: [0, 1 + r()], y: null } };
    case 8:
      return { type: 'ui', patch: { workspace: 'analyzer', panels: { setup: r() < 0.5 } } };
    case 9:
      return { type: 'followBack', field: pick(['fs', 'n'] as const) };
    default:
      return { type: 'setup', patch: { welchSegments: pick([4, 8]) } };
  }
}

/** Runs a random session: commits and gestures (some cancelled, some no-op clicks); returns the states. */
function randomSession(seed: number, steps: number): { first: FftState; last: FftState; entries: number } {
  const r = rng(seed);
  let s = createFftState();
  const first = s;
  for (let i = 0; i < steps; i++) {
    const roll = r();
    if (roll < 0.25) {
      // A drag: begin, a few moves, then commit or cancel; a click (no move) commits nothing.
      const before = s.history.past.length;
      s = reduceFft(s, { type: 'begin', label: { key: 'fft.undo.drag' } });
      const moves = Math.floor(r() * 4);
      for (let m = 0; m < moves; m++) s = reduceFft(s, { type: 'setup', patch: { start: Math.floor(r() * 100) } });
      const cancel = r() < 0.3;
      s = reduceFft(s, cancel ? { type: 'cancel' } : { type: 'commit' });
      assert.ok(s.history.past.length - before <= 1, 'a gesture adds at most one entry');
      if (moves === 0 || cancel) assert.equal(s.history.past.length, before, 'a click or a cancelled drag adds nothing');
    } else {
      const a = randomAction(r, s.history.present);
      const before = s.history.past.length;
      const doc = s.history.present;
      s = reduceFft(s, a);
      if (a.type === 'view' || a.type === 'ui') {
        assert.equal(s.history.past.length, before, 'view and ui actions add no entry');
        assert.equal(s.history.present, doc);
      } else if (sameData(doc, s.history.present)) assert.equal(s.history.past.length, before, 'a no-op adds no entry');
      else assert.equal(s.history.past.length, Math.min(before + 1, s.history.limit));
    }
  }
  return { first, last: s, entries: s.history.past.length };
}

describe('undo history (D20)', () => {
  it('any sequence of commits and gestures, then as many undos, returns the first document; redo the last', () => {
    let total = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const { first, last, entries } = randomSession(seed, 1 + (seed % 60));
      total += entries;
      let s = last;
      for (let i = 0; i < entries; i++) s = reduceFft(s, { type: 'undo' });
      assert.ok(sameData(s.history.present, first.history.present), `seed ${seed}: undo returns the first state`);
      assert.equal(selectCanUndo(s), false);
      assert.equal(reduceFft(s, { type: 'undo' }), s, 'an undo with nothing to undo changes nothing');
      for (let i = 0; i < entries; i++) s = reduceFft(s, { type: 'redo' });
      assert.ok(sameData(s.history.present, last.history.present), `seed ${seed}: redo returns the last state`);
      assert.equal(selectCanRedo(s), false);
      assert.equal(s.view, last.view, 'undo and redo leave the view alone');
    }
    assert.ok(total > 3000, `the sessions made ${total} entries`);
  });

  it('Compare (U1c-3a): the toggle, each row shown or hidden and a removed row are one entry each, undone exactly', () => {
    let s = createFftState();
    for (const id of ['a', 'b', 'c']) s = reduceFft(s, { type: 'openDataset', meta: metaOf(fakeDataset(id, 4096, 1e6), 'file') });
    const d0 = s.history.present;
    assert.deepEqual(d0.datasets.compareIds, ['a', 'b', 'c'], 'an opened dataset is a shown Compare row');
    assert.equal(d0.plot.compare, false, 'the overlays start off');
    const n0 = s.history.past.length;
    s = reduceFft(s, { type: 'plot', patch: { compare: true } });
    assert.equal(s.history.past.length, n0 + 1);
    assert.deepEqual(selectUndoLabel(s), { key: 'fft.undo.plot', params: { field: 'compare', from: 'off', to: 'on' } });
    s = reduceFft(s, { type: 'compare', ids: ['a', 'c'] });
    assert.equal(s.history.past.length, n0 + 2);
    assert.deepEqual(selectUndoLabel(s), { key: 'fft.undo.compare', params: { count: 2 } });
    s = reduceFft(s, { type: 'removeDataset', id: 'a' });
    assert.equal(s.history.past.length, n0 + 3);
    assert.deepEqual(s.history.present.datasets.compareIds, ['c']);
    assert.deepEqual(s.history.present.datasets.list.map((m) => m.id), ['b', 'c']);
    for (let i = 0; i < 3; i++) s = reduceFft(s, { type: 'undo' });
    assert.ok(sameData(s.history.present, d0), 'three undos give the first document back');
  });

  it('keeps at most the limit, dropping the oldest', () => {
    let s = createFftState({ limit: 5 });
    for (let i = 0; i < 12; i++) s = reduceFft(s, { type: 'setup', patch: { start: i + 1 } });
    assert.equal(s.history.past.length, 5);
    for (let i = 0; i < 5; i++) s = reduceFft(s, { type: 'undo' });
    assert.equal(s.history.present.setup.start, 7);
  });

  it('labels an edit with its field, old and new value', () => {
    let s = createFftState();
    s = reduceFft(s, { type: 'setup', patch: { window: 'hann' } });
    s = reduceFft(s, { type: 'setup', patch: { window: 'kaiser', windowParams: { ...s.history.present.setup.windowParams, kaiserBeta: 14 } } });
    assert.deepEqual(selectUndoLabel(s), { key: 'fft.undo.setup', params: { field: 'window', from: 'hann', to: 'kaiser β 14' } });
    s = reduceFft(s, { type: 'setup', patch: { conventions: { ...s.history.present.setup.conventions, harmonicsCount: 7 } } });
    assert.equal(selectUndoLabel(s)?.params?.field, 'conventions.harmonicsCount');
    s = reduceFft(s, { type: 'openDataset', meta: META_A });
    assert.deepEqual(selectUndoLabel(s), { key: 'fft.undo.open', params: { name: 'a.csv' } });
    s = reduceFft(s, { type: 'apply', doc: { markers: [{ id: 'm', bin: 1 }], binGrid: { df: 1, bins: 10 } }, label: { key: 'fft.undo.preset' } });
    assert.deepEqual(selectUndoLabel(s), { key: 'fft.undo.preset' });
    s = reduceFft(s, { type: 'begin', label: { key: 'fft.undo.moveMarker' } });
    assert.deepEqual(selectUndoLabel(s), { key: 'fft.undo.moveMarker' }, 'a running gesture shows its label');
  });

  it('carries the visitor’s setup across datasets; fs and N follow with a way back, one entry each (D18)', () => {
    let s = createFftState();
    s = reduceFft(s, { type: 'openDataset', meta: META_A });
    s = reduceFft(s, { type: 'setup', patch: { window: 'flattop', fs: 2e6, n: 2048 } });
    const entries = s.history.past.length;
    s = reduceFft(s, { type: 'openDataset', meta: META_B });
    assert.equal(s.history.past.length, entries + 1);
    const d = s.history.present;
    assert.equal(d.setup.window, 'flattop', 'the window stays');
    assert.equal(d.setup.fs, 48000, 'fs follows the data');
    assert.deepEqual(d.followed, { fs: { own: 2e6 }, n: { own: 2048 } });
    assert.equal(d.setup.estimator, 'welch', 'a long record defaults to Welch');
    s = reduceFft(s, { type: 'followBack', field: 'fs' });
    assert.equal(s.history.present.setup.fs, 2e6);
    assert.equal(s.history.present.followed.fs, undefined);
    s = reduceFft(s, { type: 'removeDataset', id: 'b' });
    assert.equal(s.history.present.datasets.activeId, 'a');
    s = reduceFft(s, { type: 'undo' });
    s = reduceFft(s, { type: 'undo' });
    assert.equal(s.history.present.datasets.activeId, 'b');
    assert.equal(s.history.present.setup.fs, 48000);
  });

  it('a starter example takes its own band and defaults, one entry; a file keeps the visitor’s band (U7e)', () => {
    const ex = metaOf(fakeDataset('preset-two-tone', 4096, 1e8), 'preset', 'two-tone');
    ex.defaults.twoTone = true;
    ex.defaults.fullScale = 1.5;
    let s = createFftState();
    s = reduceFft(s, { type: 'openDataset', meta: META_A });
    s = reduceFft(s, { type: 'setup', patch: { band: [0, 100.77e3], window: 'hann', fullScale: 3 } });
    s = reduceFft(s, { type: 'openDataset', meta: META_B });
    assert.deepEqual(s.history.present.setup.band, [0, 100.77e3], 'a file keeps the band (D18)');
    const entries = s.history.past.length;
    s = reduceFft(s, { type: 'openDataset', meta: ex });
    assert.equal(s.history.past.length, entries + 1);
    let d = s.history.present;
    assert.equal(d.setup.band, null, 'the example’s own band');
    assert.equal(d.setup.twoToneMode, true);
    assert.equal(d.setup.fullScale, 1.5);
    assert.equal(d.setup.window, 'hann', 'what the example does not set stays the visitor’s');
    assert.ok(!d.owned.includes('band') && !d.owned.includes('fullScale') && d.owned.includes('window'));
    s = reduceFft(s, { type: 'selectDataset', id: 'a' });
    assert.equal(s.history.present.setup.band, null, 'the band is no longer the visitor’s');
    s = reduceFft(s, { type: 'undo' });
    s = reduceFft(s, { type: 'undo' });
    d = s.history.present;
    assert.equal(d.datasets.activeId, 'b');
    assert.deepEqual(d.setup.band, [0, 100.77e3]);
    assert.ok(d.owned.includes('band'));
  });

  it('names every dataset the history refers to, so their samples stay', () => {
    let s = createFftState();
    s = reduceFft(s, { type: 'openDataset', meta: META_A });
    s = reduceFft(s, { type: 'openDataset', meta: META_B });
    s = reduceFft(s, { type: 'removeDataset', id: 'a' });
    assert.deepEqual([...referencedDatasetIds(s.history)].sort(), ['a', 'b']);
    s = reduceFft(s, { type: 'load', doc: s.history.present });
    assert.deepEqual([...referencedDatasetIds(s.history)], ['b'], 'a loaded session starts a new history');
  });

  it('opens several datasets and drops others in one entry; new ones join Compare (U1b)', () => {
    let s = createFftState();
    s = reduceFft(s, { type: 'openDataset', meta: META_A });
    const before = s.history.past.length;
    s = reduceFft(s, { type: 'openDataset', meta: META_B, more: [{ ...META_A, id: 'c', name: 'c.csv' }], drop: ['a'] });
    assert.equal(s.history.past.length, before + 1);
    const d = s.history.present.datasets;
    assert.deepEqual(d.list.map((m) => m.id), ['b', 'c']);
    assert.equal(d.activeId, 'b');
    assert.deepEqual(d.compareIds, ['b', 'c']);
    assert.deepEqual(selectUndoLabel(s), { key: 'fft.undo.open', params: { name: 'b.csv' } });
  });

  it('labels a gesture begun without a label from its change when committed (U1b sliders)', () => {
    let s = createFftState();
    s = reduceFft(s, { type: 'begin' });
    assert.deepEqual(selectUndoLabel(s), { key: 'fft.undo.edit' });
    for (const b of [3, 6, 9.5]) s = reduceFft(s, { type: 'setup', patch: { window: 'kaiser', windowParams: { ...s.history.present.setup.windowParams, kaiserBeta: b } } });
    s = reduceFft(s, { type: 'commit' });
    assert.equal(s.history.past.length, 1, 'one entry for the whole drag');
    assert.deepEqual(selectUndoLabel(s), { key: 'fft.undo.setup', params: { field: 'window', from: 'auto', to: 'kaiser β 9.5' } });
  });

  it('the store tells its subscribers only of changes', () => {
    const store = createFftStore();
    let calls = 0;
    const off = store.subscribe(() => calls++);
    store.dispatch({ type: 'plot', patch: { tab: 'time' } });
    store.dispatch({ type: 'plot', patch: { tab: 'time' } });
    store.dispatch({ type: 'commit' });
    store.dispatch({ type: 'undo' });
    off();
    store.dispatch({ type: 'redo' });
    assert.equal(calls, 2);
    assert.equal(store.getState().history.present.plot.tab, 'time');
    assert.ok(sameData(createFftState().history.present, defaultDoc()));
  });
});

describe('the legend and hidden series (U2b-2)', () => {
  it('keeps the legend offset per tab outside undo, rounded and clamped, and null puts it back', () => {
    let s = createFftState();
    const past = s.history.past.length;
    s = reduceFft(s, { type: 'legend', tab: 'spectrum', offset: { x: -120.4, y: 33.6 } });
    assert.deepEqual(s.view.legend, { spectrum: { x: -120, y: 34 } });
    assert.equal(s.history.past.length, past);
    const same = reduceFft(s, { type: 'legend', tab: 'spectrum', offset: { x: -120, y: 34 } });
    assert.equal(same, s);
    s = reduceFft(s, { type: 'legend', tab: 'time', offset: { x: 1e9, y: Number.NaN } });
    assert.equal(s.view.legend?.time, undefined);
    s = reduceFft(s, { type: 'legend', tab: 'time', offset: { x: 1e9, y: -1e9 } });
    assert.deepEqual(s.view.legend?.time, { x: 4000, y: -4000 });
    s = reduceFft(s, { type: 'legend', tab: 'spectrum', offset: null });
    s = reduceFft(s, { type: 'legend', tab: 'time', offset: null });
    assert.equal(s.view.legend, undefined);
  });

  it('hides and shows a series once, refuses odd ids, and a view change keeps both', () => {
    let s = createFftState();
    s = reduceFft(s, { type: 'hideSeries', id: 'primary', hidden: true });
    s = reduceFft(s, { type: 'hideSeries', id: 'primary', hidden: true });
    assert.deepEqual(s.view.hidden, ['primary']);
    assert.equal(reduceFft(s, { type: 'hideSeries', id: '<script>', hidden: true }), s);
    s = reduceFft(s, { type: 'legend', tab: 'spectrum', offset: { x: -10, y: 5 } });
    s = reduceFft(s, { type: 'view', tab: 'spectrum', limits: { x: [1, 2], y: null } });
    assert.deepEqual(s.view.hidden, ['primary']);
    assert.deepEqual(s.view.legend, { spectrum: { x: -10, y: 5 } });
    s = reduceFft(s, { type: 'hideSeries', id: 'primary', hidden: false });
    assert.equal(s.view.hidden, undefined);
    assert.equal(s.history.past.length, 0);
  });
});
