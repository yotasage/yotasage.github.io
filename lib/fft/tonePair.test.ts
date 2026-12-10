// U7d: the Two-Tone example names its tones f₁ (lower, 919 cycles) and f₂ (upper, 967 cycles) in the results rail, the
// headline strip and the plot's callouts, and marks the IMD products the engine measures instead of harmonics of one
// tone (H2–H8 counted from one tone of a pair land on noise).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { analyzeDataset } from './metrics/analyze';
import { generateBuiltinPreset } from './data/presetGen';
import { defaultSetupFor, defaultSignalFor, metaOf } from './state/doc';
import { buildFftFigure, type FftView } from './plot/figure';
import { tileName, tileView } from './stripView';
import { en as stripEn } from '../ui/i18n/fftStrip';
import { nb as stripNb } from '../ui/i18n/fftStripNb';
import { en as resultsEn } from '../ui/i18n/fftResults';
import { tonePair } from './tonePair';

const VIEW: FftView = {
  tab: 'spectrum',
  yUnit: 'dBFS',
  xScale: 'linear',
  xLim: null,
  yLim: null,
  markers: true,
  idealFloor: false,
  noiseFloor: false,
  windowView: 'shape',
  windowCompare: null,
  windowed: false,
  windowAtF0: false,
};

describe('the Two-Tone example (U7d)', () => {
  const ds = generateBuiltinPreset('two-tone');
  const meta = metaOf(ds, 'file');
  const setup = defaultSetupFor(meta);
  const r = analyzeDataset(ds, defaultSignalFor(meta), setup);
  const f1 = (919 / 8192) * 100e6;
  const f2 = (967 / 8192) * 100e6;

  it('opens in two-tone mode and names the lower tone f₁ and the upper f₂', () => {
    assert.equal(setup.twoToneMode, true);
    const pair = tonePair(r);
    assert.ok(pair, 'a second tone');
    assert.ok(Math.abs(pair.f1.refinedFreqHz - f1) < 1e-6 * f1, `f1 ${pair.f1.refinedFreqHz}`);
    assert.ok(Math.abs(pair.f2.refinedFreqHz - f2) < 1e-6 * f2, `f2 ${pair.f2.refinedFreqHz}`);
  });

  it('the rail\'s row is f₁ with f₂ under IMD3 / IMD2, and the strip\'s tile shows the row\'s value under the name f₁', () => {
    const fund = r.metrics.find((m) => m.id === 'M-FUND');
    assert.ok(fund);
    assert.equal(fund.label, 'Lower tone (f₁)');
    assert.equal(fund.words?.label?.key, 'fft.m.fundLower');
    assert.ok(Math.abs((fund.value as number) - f1) < 1e-6 * f1);
    const imd = r.metrics.find((m) => m.id === 'M-IMD');
    // U7g: f₂ is a row of its own (M-FUND2); the IMD row's sub-line lists the products.
    const upper = r.metrics.find((m) => m.id === 'M-FUND2');
    assert.ok(imd && upper && /^11\.80[0-9]* MHz$/.test(upper.formatted), upper?.formatted ?? 'no M-FUND2');
    const tile = tileView(r, { fig: 'M-FUND' }, null);
    assert.equal(tile.value, fund.formatted);
    const words = (d: Record<string, string>) => (k: string) => d[k] ?? k;
    assert.equal(tileName(words(stripEn), 'M-FUND', r), 'f₁');
    assert.equal(tileName(words(stripEn), 'M-FUND.level', r), 'Level of f₁');
    assert.equal(tileName(words(stripNb), 'M-FUND.level', r), 'Nivå for f₁');
    assert.equal(tileName(words(resultsEn), 'M-CYCLES', { ...r, setup: { ...r.setup, estimator: 'welch' } }), 'Cycles per segment (M₁, M₂)');
    // U7h-2 (D45): both tones' cycles, the rail row's name.
    assert.equal(tileName(words(resultsEn), 'M-CYCLES', r), 'Cycles in record (M₁, M₂)');
  });

  it('the plot marks f1, f2 and the IMD products, and no H2–H8', () => {
    const ids = buildFftFigure(r, VIEW).figure.markers.map((m) => m.id);
    assert.ok(ids.includes('f1') && ids.includes('f2') && !ids.includes('f0'), ids.join(' '));
    assert.equal(ids.filter((id) => /^H\d$/.test(id)).length, 0, ids.join(' '));
    assert.deepEqual(ids.filter((id) => id.startsWith('IM')), r.imTones.map((_, i) => `IM${i}`));
    assert.equal(r.imTones.length, 4);
    const labels = buildFftFigure(r, VIEW).figure.markers.filter((m) => m.id === 'f1' || m.id === 'f2').map((m) => [m.id, m.label, m.x]);
    assert.deepEqual(labels.map((l) => l[1]), ['f1', 'f2']);
    assert.ok((labels[0][2] as number) < (labels[1][2] as number));
  });

  it('a one-tone record keeps f₀ and its harmonics', () => {
    const one = analyzeDataset(ds, defaultSignalFor(meta), { ...setup, twoToneMode: false });
    assert.equal(tonePair(one), null);
    const ids = buildFftFigure(one, VIEW).figure.markers.map((m) => m.id);
    assert.ok(ids.includes('f0') && ids.some((id) => /^H\d$/.test(id)), ids.join(' '));
    assert.equal(one.metrics.find((m) => m.id === 'M-FUND')?.label, 'Fundamental (f₀)');
  });
});
