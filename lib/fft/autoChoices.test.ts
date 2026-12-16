// X2a (R7): every automatic choice (./autoChoices.ts) with what it picked and why, Keep and Back to Auto through the
// store as one undo entry each (the `keep` and `auto` DocActions), and a kept Auto window giving the same spectrum bit
// for bit (Auto's probe only chooses the window and β).

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { AnalysisResult, ParsedDataset } from './types';
import { ASSUMED_FS, autoAction, autoChoices, keepAction, type AutoChoice, type AutoId } from './autoChoices';
import { defaultSetupFor, defaultSignalFor, metaOf, type DatasetMeta, type FftDoc } from './state/doc';
import { createFftState, reduceFft, selectUndoLabel, type FftState } from './state/store';
import { analyzeDataset } from './metrics/analyze';
import { generateBuiltinPreset } from './data/presetGen';
import type { BuiltinPresetId } from './data/presets';
import { en } from '../ui/i18n/fftAuto';
import { nb } from '../ui/i18n/fftAutoNb';

function file(rows: number, fs: number | null, over: Partial<ParsedDataset> = {}): ParsedDataset {
  return {
    id: 'f',
    name: 'f.csv',
    format: 'csv',
    rows,
    columns: [
      { index: 0, name: 'a', unit: 'V', kind: 'float', min: -1, max: 1, nonFiniteCount: 0, isMonotonic: false },
      { index: 1, name: 'b', unit: 'V', kind: 'float', min: -1, max: 1, nonFiniteCount: 0, isMonotonic: false },
    ],
    data: [new Float64Array(rows), new Float64Array(rows)],
    defaultTimeCol: null,
    defaultSigACol: 0,
    defaultSigBCol: null,
    defaultKind: 'single',
    defaultFs: fs,
    defaultFullScale: null,
    defaultBits: null,
    defaultBand: null,
    ...over,
  };
}

function opened(meta: DatasetMeta): FftState {
  return reduceFft(createFftState(), { type: 'openDataset', meta });
}

const ids = (c: AutoChoice[]) => c.map((x) => x.id);
const pick = (c: AutoChoice[], id: AutoId) => c.find((x) => x.id === id)!;
const doc = (s: FftState): FftDoc => s.history.present;
const words = new Set<string>();
const seen = (c: AutoChoice[]) => {
  for (const x of c) {
    words.add(x.value.key);
    words.add(x.reason.key);
  }
  return c;
};

describe('automatic choices (X2a, R7)', () => {
  it('has none without a dataset', () => {
    assert.deepEqual(autoChoices(doc(createFftState()), null, null), []);
  });

  it('names every choice of a long file without fs, the window and f0 waiting for the analysis', () => {
    const meta = metaOf(file(200_000, null), 'file');
    const s = opened(meta);
    const c = seen(autoChoices(doc(s), meta, null));
    assert.deepEqual(ids(c), ['window', 'estimator', 'fs', 'n', 'start', 'fullScale', 'bits', 'band', 'twoTone', 'channels', 'f0', 'signal']);
    assert.deepEqual(c.filter((x) => x.chip).map((x) => x.id), ['window', 'estimator', 'fs'], 'R7: the Auto window, Welch and the assumed fs');
    assert.equal(pick(c, 'window').keep, null);
    const est = pick(c, 'estimator');
    assert.equal(est.value.key, 'fft.auto.v.welch');
    assert.equal(est.value.params?.segments, doc(s).setup.welchSegments);
    assert.equal(est.reason.key, 'fft.auto.why.welchLong');
    assert.deepEqual(est.keep, { estimator: 'welch', welchSegments: doc(s).setup.welchSegments });
    assert.deepEqual(est.fields, ['estimator', 'welchSegments']);
    assert.deepEqual(pick(c, 'fs').reason, { key: 'fft.auto.why.fsAssumed', params: { hz: ASSUMED_FS } });
    assert.equal(pick(c, 'fs').value.params?.hz, 1e6);
    assert.equal(pick(c, 'n').value.params?.count, 200_000);
    assert.equal(pick(c, 'start').value.params?.count, 0);
    assert.deepEqual(pick(c, 'fullScale').value, { key: 'fft.auto.v.none' });
    assert.equal(pick(c, 'fullScale').reason.key, 'fft.auto.why.notGiven');
    assert.deepEqual(pick(c, 'band').value.params, { from: 0, to: 5e5 });
    assert.equal(pick(c, 'band').reason.key, 'fft.auto.why.bandFull');
    assert.equal(pick(c, 'twoTone').value.key, 'fft.auto.v.off');
    assert.equal(pick(c, 'channels').value.params?.count, 1);
    assert.equal(pick(c, 'f0').keep, null);
    assert.deepEqual(pick(c, 'signal'), { id: 'signal', fields: [], value: { key: 'fft.auto.v.column', params: { a: 1 } }, reason: { key: 'fft.auto.why.signal' }, keep: null, chip: false });
  });

  it('says where the data\'s own values came from: the file, the example, the plotter\'s send', () => {
    const own = { defaultFs: 2e6, defaultFullScale: 2, defaultBits: 12, defaultBand: [1e3, 1e5] as [number, number], defaultTwoTone: true, defaultInterleaveChannels: 4 };
    for (const [source, key] of [['file', 'fft.auto.why.file'], ['received', 'fft.auto.why.received']] as const) {
      const meta = metaOf(file(4096, 2e6, own), source);
      const c = seen(autoChoices(doc(opened(meta)), meta, null));
      for (const id of ['fs', 'fullScale', 'bits', 'band', 'twoTone', 'channels'] as AutoId[]) assert.equal(pick(c, id).reason.key, key, `${source} ${id}`);
      assert.equal(pick(c, 'fs').chip, false, 'a given fs is no chip');
      assert.equal(pick(c, 'estimator').value.key, 'fft.auto.v.dft');
      assert.equal(pick(c, 'estimator').reason.key, 'fft.auto.why.dftShort');
      assert.equal(pick(c, 'estimator').chip, false);
      assert.deepEqual(pick(c, 'bits').value, { key: 'fft.auto.v.number', params: { value: 12 } });
      assert.deepEqual(pick(c, 'band').value.params, { from: 1e3, to: 1e5 });
      assert.equal(pick(c, 'twoTone').value.key, 'fft.auto.v.on');
      assert.equal(pick(c, 'channels').value.params?.count, 4);
    }
    const ds = generateBuiltinPreset('two-tone');
    const meta = metaOf(ds, 'preset', 'two-tone');
    const c = seen(autoChoices(doc(opened(meta)), meta, null));
    assert.equal(pick(c, 'twoTone').reason.key, 'fft.auto.why.example');
    // A differential pair read from the file.
    const pair = metaOf(file(4096, 1e6, { defaultSigBCol: 1, defaultKind: 'diff' }), 'file');
    const p = seen(autoChoices(doc(opened(pair)), pair, null));
    assert.deepEqual(pick(p, 'signal').value, { key: 'fft.auto.v.pair', params: { a: 1, b: 2 } });
    assert.equal(pick(p, 'signal').reason.key, 'fft.auto.why.pair');
  });

  it('leaves out what the visitor chose', () => {
    const meta = metaOf(file(4096, null), 'file');
    let s = opened(meta);
    s = reduceFft(s, { type: 'setup', patch: { window: 'hann', fs: 5e5, band: [0, 1e5], f0Hint: 1e3 } });
    s = reduceFft(s, { type: 'signal', patch: { gain: 2 } });
    const c = autoChoices(doc(s), meta, null);
    for (const id of ['window', 'fs', 'band', 'f0', 'signal'] as AutoId[]) assert.ok(!ids(c).includes(id), id);
    // The visitor may pick Auto as a window: it is automatic again.
    s = reduceFft(s, { type: 'setup', patch: { window: 'auto' } });
    assert.ok(ids(autoChoices(doc(s), meta, null)).includes('window'));
  });

  it('keeps a choice as one entry, also when no value changes, and puts it back to Auto as one entry', () => {
    const meta = metaOf(file(200_000, null), 'file');
    let s = opened(meta);
    const est = pick(autoChoices(doc(s), meta, null), 'estimator');
    const setup = doc(s).setup;
    s = reduceFft(s, keepAction(est)!);
    assert.equal(s.history.past.length, 2, 'one entry (after the open)');
    assert.deepEqual(doc(s).setup, setup, 'the values stay');
    assert.ok(doc(s).owned.includes('estimator') && doc(s).owned.includes('welchSegments'));
    assert.deepEqual(selectUndoLabel(s), { key: 'fft.undo.what', params: { what: 'fft.auto.keep.estimator' } });
    assert.ok(!ids(autoChoices(doc(s), meta, null)).includes('estimator'));
    assert.equal(reduceFft(s, keepAction(est)!), s, 'keeping it again is no entry');
    // Chosen, then back to Auto: the data's own value again, no longer owned.
    s = reduceFft(s, { type: 'setup', patch: { estimator: 'dft' } });
    s = reduceFft(s, autoAction(est)!);
    assert.equal(doc(s).setup.estimator, 'welch');
    assert.equal(doc(s).setup.welchSegments, defaultSetupFor(meta).welchSegments);
    assert.ok(!doc(s).owned.includes('estimator') && !doc(s).owned.includes('welchSegments'));
    const label = selectUndoLabel(s)!;
    assert.equal(label.params?.what, 'fft.auto.back');
    assert.equal(label.params?.field, 'estimator');
    assert.equal(reduceFft(s, autoAction(est)!), s, 'already automatic: no entry');
    s = reduceFft(s, { type: 'undo' });
    assert.equal(doc(s).setup.estimator, 'dft');
    assert.ok(doc(s).owned.includes('estimator'));
    // An owned fs back to Auto takes its chip away too.
    s = reduceFft(s, { type: 'setup', patch: { fs: 3e6 } });
    s = reduceFft(s, autoAction({ id: 'fs', fields: ['fs'] })!);
    assert.equal(doc(s).setup.fs, 1e6);
    assert.ok(!doc(s).owned.includes('fs'));
    assert.equal(doc(s).followed.fs, undefined);
    assert.equal(autoAction({ id: 'signal', fields: [] }), null);
    assert.equal(keepAction(pick(autoChoices(doc(s), meta, null), 'signal')), null);
  });

  it('keeps the window, f0, the band and the CZT span picked by an analysis; a kept Auto window gives the same spectrum bit for bit', () => {
    for (const id of ['non-coherent', 'adc-12bit'] as BuiltinPresetId[]) {
      const ds = generateBuiltinPreset(id);
      const meta = metaOf(ds, 'preset', id);
      let s = opened(meta);
      const result: AnalysisResult = analyzeDataset(ds, defaultSignalFor(meta), doc(s).setup);
      const c = seen(autoChoices(doc(s), meta, result));
      const w = pick(c, 'window');
      const kind = result.conditions.window;
      assert.equal(w.reason.key, result.conditions.windowReason.id === 'auto-coherent' ? 'fft.auto.why.coherent' : 'fft.auto.why.kaiser', id);
      assert.equal(w.value.key, kind === 'kaiser' ? 'fft.auto.v.kaiser' : 'fft.auto.v.rectangular');
      if (kind === 'kaiser') assert.equal(w.value.params?.beta, result.conditions.kaiserBeta);
      s = reduceFft(s, keepAction(w)!);
      assert.equal(doc(s).setup.window, kind);
      assert.ok(doc(s).owned.includes('window'));
      assert.equal(selectUndoLabel(s)?.params?.what, 'fft.auto.keep');
      const kept = analyzeDataset(ds, defaultSignalFor(meta), doc(s).setup);
      assert.equal(kept.conditions.window, kind);
      assert.deepEqual(kept.spectrum.power, result.spectrum.power, `${id}: the kept ${kind} gives Auto's spectrum`);
      const f0 = pick(c, 'f0');
      assert.deepEqual(f0.keep, { f0Hint: result.tone.freqHz });
      if (!meta.defaults.band) assert.deepEqual(pick(c, 'band').value.params, { from: result.conditions.bandHz[0], to: result.conditions.bandHz[1] });
    }
    const ds = generateBuiltinPreset('non-coherent');
    const meta = metaOf(ds, 'preset', 'non-coherent');
    let s = opened(meta);
    s = reduceFft(s, { type: 'setup', patch: { estimator: 'czt' } });
    const waiting = pick(autoChoices(doc(s), meta, null), 'czt');
    assert.equal(waiting.keep, null);
    const r = analyzeDataset(ds, defaultSignalFor(meta), doc(s).setup);
    const czt = pick(seen(autoChoices(doc(s), meta, r)), 'czt');
    assert.ok(r.cztView);
    assert.deepEqual(czt.keep, { cztF1: r.cztView.f1, cztF2: r.cztView.f2 });
    assert.deepEqual(czt.fields, ['cztF1', 'cztF2']);
  });

  it('has words for everything it says, in English and Norwegian', () => {
    const all: AutoId[] = ['window', 'estimator', 'fs', 'n', 'start', 'fullScale', 'bits', 'band', 'twoTone', 'channels', 'f0', 'czt'];
    for (const id of all) {
      words.add(`fft.auto.keep.${id}`);
      words.add(`fft.auto.back.${id}`);
    }
    words.add('fft.auto.keep');
    words.add('fft.auto.back');
    assert.ok(words.size > 40, `${words.size}`);
    for (const k of words) {
      assert.ok((en as Record<string, string>)[k], `en ${k}`);
      assert.ok((nb as Record<string, string>)[k], `nb ${k}`);
    }
    assert.deepEqual(Object.keys(en).sort(), Object.keys(nb).sort());
  });
});
