// U7h-2 (D45, BL328's page half): a two-tone record's words: the SNR convention and the Cycles row name both tones and
// the IM products, the results CSV names each product with m, n and its order, the cursors over the whole band name
// the products and give the analysis's own SNR (both tones the signal), and the figure's Harmonics view calls each
// product out by name. One tone keeps its words.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createDefaultSetup, runAnalysis } from './metrics/analyze';
import type { AnalysisResult, Setup } from './types';
import { conditionsLines, conventionWords, metricText, type Words } from './resultsWords';
import { resultsModel } from './export/reportModel';
import { resultsCsv } from './export/resultsText';
import { pageWords } from './export/reportTestWords';
import { bandNoise } from './cursors';
import { buildFftFigure } from './plot/figure';
import type { FftView } from './plot/figureParts';
import { en } from '../ui/i18n/fftResults';
import { nb } from '../ui/i18n/fftResultsNb';
import { en as plotEn } from '../ui/i18n/fftPlot';
import { nb as plotNb } from '../ui/i18n/fftPlotNb';

const words = (dict: Record<string, string>): Words => (key, params) => {
  const w = dict[key];
  assert.ok(w !== undefined, `no words for ${key}`);
  return w.replace(/\{(\w+)\}/g, (_, k: string) => String(params?.[k] ?? `{${k}}`));
};
const tEn = words({ ...en, ...plotEn });
const tNb = words({ ...nb, ...plotNb });

/** Two coherent tones at bins 127 and 167 (or one), a weak cubic term for IM products, and a little noise. */
function analyse(setup: Partial<Setup>, two = true): AnalysisResult {
  const n = 4096;
  const x = new Float64Array(n);
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32 - 0.5);
  for (let i = 0; i < n; i++) {
    let v = 0.4 * Math.sin((2 * Math.PI * 127 * i) / n);
    if (two) v += 0.4 * Math.sin((2 * Math.PI * 167 * i) / n + 0.3);
    x[i] = v + 0.01 * v * v * v + 1e-5 * rnd();
  }
  return runAnalysis({
    datasetName: 'two.csv',
    signalLabel: 'two',
    unit: 'V',
    time: null,
    samples: x,
    cmMonitor: null,
    setup: { ...createDefaultSetup({ fs: 1e6, n, fullScale: 1, twoToneMode: two }), ...setup },
  });
}

const VIEW: FftView = {
  tab: 'harmonics',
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

const metric = (r: AnalysisResult, id: string) => r.metrics.find((m) => m.id === id)!;

describe('two-tone words (U7h-2, D45)', () => {
  const r = analyse({});
  const h = r.conditions.harmonics;

  it('says the SNR convention as the IM products of orders 2–H, in the conditions and the row, EN and NB', () => {
    assert.ok(conditionsLines(r, tEn).includes(`SNR leaves out the IM products of orders 2–${h}`));
    assert.ok(conditionsLines(r, tNb).includes(`SNR utelater IM-produktene av orden 2–${h}`));
    assert.equal(conventionWords(metric(r, 'M-SNR'), tEn), `Leaves out the IM products of orders 2–${h}`);
    const incl = analyse({ conventions: { ...createDefaultSetup({}).conventions, snrExcludesHarmonics: false } });
    assert.equal(metric(incl, 'M-SNR').convention, 'snr:incl-im');
    assert.ok(conditionsLines(incl, tEn).includes(`SNR counts the IM products of orders 2–${incl.conditions.harmonics} as noise`));
  });

  it('gives both tones\' cycles and coherence in the Cycles row', () => {
    const m = metricText(metric(r, 'M-CYCLES'), tEn);
    assert.deepEqual([m.label, m.formatted, m.unit], ['Cycles in record (M₁, M₂)', '127, 167', 'coherent']);
    assert.equal(metricText(metric(r, 'M-CYCLES'), tNb).label, 'Perioder i opptaket (M₁, M₂)');
  });

  // E2c-1: the results CSV of lib/fft/export/resultsText.ts (a product's id is m<m>n<n>, its order a row of its own).
  const csvOf = (x: AnalysisResult) => resultsCsv(resultsModel(x, { tab: 'spectrum', yUnit: 'dBFS', scale: 'tone' }, pageWords('en', new Set()), new Date(0)));

  it('names every product with m, n and its order in the results CSV', () => {
    const csv = csvOf(r);
    const rows = csv.split('\n').filter((l) => /^product,[^,]+,level,/.test(l));
    assert.equal(rows.length, r.harmonics.length);
    assert.ok(r.harmonics.length >= 10);
    assert.ok(csv.includes('\nproduct,m2n-1,order,2f₁ − f₂,3,,3,'), csv.split('\n').find((l) => l.startsWith('product,m2n-1,order')) ?? 'none');
    assert.ok(!csv.includes('\nharmonic,'));
  });

  it("names the tones and products between cursors over the whole band and gives the analysis's SNR", () => {
    const b = bandNoise(r, 0, r.spectrum.power.length - 1)!;
    assert.ok(b.products && b.excluded.includes('f₁') && b.excluded.includes('f₂') && b.excluded.includes('2f₁ − f₂'), b.excluded.join(', '));
    assert.ok(Math.abs(b.snrDb - metric(r, 'M-SNR').value!) < 1e-9, `${b.snrDb} vs ${metric(r, 'M-SNR').value}`);
  });

  it('gives the analysis\'s SNR over the whole band also where the SNR convention counts the products or the harmonics (D48)', () => {
    // SNR then is SINAD: the counted components' bins at their own power, the noise fill only in the other claimed bins.
    const conventions = { ...createDefaultSetup({}).conventions, snrExcludesHarmonics: false };
    for (const two of [true, false]) {
      const x = analyse({ conventions }, two);
      const b = bandNoise(x, 0, x.spectrum.power.length - 1)!;
      assert.ok(b.harmonicsIncluded && b.filled);
      assert.ok(Math.abs(b.snrDb - metric(x, 'M-SNR').value!) < 1e-9, `${two ? 'two tones' : 'one tone'}: ${b.snrDb} vs ${metric(x, 'M-SNR').value}`);
      assert.ok(Math.abs(metric(x, 'M-SNR').value! - metric(x, 'M-SNDR').value!) < 1e-9);
      assert.ok(Math.abs(metric(x, 'M-THDN').value! + metric(x, 'M-SNDR').value!) < 1e-9);
    }
  });

  it('calls each product out by name in the Harmonics view', () => {
    const f = buildFftFigure(r, VIEW);
    const labels = f.figure.markers.map((m) => m.label);
    assert.ok(labels.includes('2f₁ − f₂') && labels.includes('f₁ + f₂'), labels.join(', '));
  });

  it('keeps one tone\'s words', () => {
    const one = analyse({}, false);
    assert.ok(conditionsLines(one, tEn).some((l) => /^SNR leaves out H2–H\d+$/.test(l)));
    assert.equal(metricText(metric(one, 'M-CYCLES'), tEn).label, 'Cycles in record (M)');
    assert.match(metric(one, 'M-SNR').convention, /^snr:excl-H2\.\.H\d+$/);
    assert.ok(csvOf(one).includes('\nharmonic,H2,level,H2,'));
  });
});
