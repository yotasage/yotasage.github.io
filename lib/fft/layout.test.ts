// FFT U1c-1: the shell's stored layout (ys.fft.layout.v1) through the plotter's checked reader, and the status line's
// analysis summary.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { parseLayout, serializeLayout, sizeAfterKey, DEFAULT_LAYOUT } from '../plotter/shellLayout';
import type { AnalysisConditions } from './types';
import { en as plotEn } from '../ui/i18n/fftPlot';
import { FFT_DOCK_KEY, FFT_DOCK_TABS, FFT_LAYOUT_KEY, FFT_SHELL, analysisSummary, parseDockTab, serializeDockTab } from './layout';
import { windowShortName } from './format';

// The window's name comes from the plot's words (U6a-1, fft.wname.*); every other key is echoed with its values.
const words = (key: string, p: Record<string, string | number> = {}) =>
  key.startsWith('fft.wname.') ? (plotEn as Record<string, string>)[key] : `${key}(${Object.entries(p).map(([k, v]) => `${k}=${v}`).join(',')})`;

describe('FFT shell layout', () => {
  it('has its own key and first visit, the plotter keeps its own', () => {
    assert.equal(FFT_LAYOUT_KEY, 'ys.fft.layout.v1');
    assert.equal(FFT_SHELL.key, FFT_LAYOUT_KEY);
    assert.deepEqual(parseLayout(null, FFT_SHELL), { ...FFT_SHELL.defaults });
    assert.equal(FFT_SHELL.defaults.rightOpen, true);
    // U1c-2a: Data & Setup's sections fit 240 px, so the plot keeps the rest (notes-U1c-1.md §3).
    assert.ok(FFT_SHELL.defaults.left <= 240 && FFT_SHELL.defaults.left >= FFT_SHELL.limits.left.min);
    assert.deepEqual(parseLayout(null), { ...DEFAULT_LAYOUT });
    // U1c-2b: Results is one list of rows at 200 px, so the plot takes ≥ 60 % of 1440×900 with both panels open.
    assert.ok(FFT_SHELL.defaults.right <= 220 && FFT_SHELL.defaults.right >= FFT_SHELL.limits.right.min);
  });

  it('reads every field on its own against the FFT limits', () => {
    for (const raw of ['', 'null', '[]', '{', '"x"', 'x'.repeat(5000)]) assert.deepEqual(parseLayout(raw, FFT_SHELL), { ...FFT_SHELL.defaults });
    const l = parseLayout(JSON.stringify({ left: 420, right: 9999, dock: 0.2, leftOpen: false, rightOpen: 'no', dockOpen: true }), FFT_SHELL);
    assert.equal(l.left, 420);
    assert.equal(l.right, FFT_SHELL.defaults.right);
    assert.equal(l.dock, 0.2);
    assert.equal(l.leftOpen, false);
    assert.equal(l.rightOpen, FFT_SHELL.defaults.rightOpen);
    assert.equal(l.dockOpen, true);
    assert.deepEqual(parseLayout(serializeLayout(l), FFT_SHELL), l);
  });

  it('steps a splitter within the FFT limits', () => {
    assert.equal(sizeAfterKey('left', 288, 'ArrowRight', false, 'ArrowRight', FFT_SHELL.limits), 304);
    assert.equal(sizeAfterKey('left', 288, 'End', false, 'ArrowRight', FFT_SHELL.limits), 440);
    assert.equal(sizeAfterKey('right', 250, 'ArrowRight', true, 'ArrowLeft', FFT_SHELL.limits), 186);
    assert.equal(sizeAfterKey('right', 200, 'ArrowRight', true, 'ArrowLeft', FFT_SHELL.limits), 180);
  });
});

describe('dock tab', () => {
  it('reads the stored tab, anything else is Harmonics', () => {
    assert.equal(FFT_DOCK_KEY, 'ys.fft.dock.v1');
    for (const tab of FFT_DOCK_TABS) assert.equal(parseDockTab(serializeDockTab(tab)), tab);
    for (const raw of [null, '', '{', 'null', '[]', '"spurs"', '{"tab":"nonsense"}', '{"tab":1}', `{"tab":"spurs","x":"${'x'.repeat(300)}"}`]) {
      assert.equal(parseDockTab(raw), 'harmonics');
    }
  });
});

describe('analysis summary', () => {
  const base: AnalysisConditions = {
    estimator: 'dft', transformN: 1048576, recordN: 1048576, segments: 1, overlap: 0, window: 'kaiser', kaiserBeta: 38,
  } as AnalysisConditions;

  it('words a DFT, a Welch and a CZT, with coherence in words and no cycles (D36)', () => {
    assert.equal(analysisSummary(base, { isCoherent: true, cycles: 1753 }, words), 'DFT · N 1 048 576 · Kaiser β 38 · fft.shell.coherent()');
    assert.equal(
      analysisSummary({ ...base, estimator: 'welch', transformN: 4096, segments: 7, window: 'hann', kaiserBeta: null }, { isCoherent: false, cycles: 12.34 }, words),
      'Welch · 7 × 4096 · Hann · fft.shell.nonCoherent()',
    );
    assert.equal(analysisSummary({ ...base, estimator: 'czt', transformN: 512, window: 'hann', kaiserBeta: null }, { isCoherent: false, cycles: NaN }, words), 'CZT · N 512 · Hann');
  });

  it('shortens window names', () => {
    assert.equal(windowShortName('rectangular', null), 'Rectangular');
    assert.equal(windowShortName('blackman-harris', null), '4-term Blackman–Harris');
    assert.equal(windowShortName('unknown-kind', null), 'unknown-kind');
  });
});
