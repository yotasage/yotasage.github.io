// U6b-1 (P37): the plot's text alternative reads the tone, the rail's headline rows exactly as they show (metricText)
// and the harmonics as the dock's table shows them, in English and Norwegian, every place filled.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createDefaultSetup, runAnalysis } from './metrics/analyze';
import type { AnalysisResult } from './types';
import { HEADLINE_METRICS, plotSummary, plotSummaryParts, SUMMARY_HARMONICS } from './plotSummary';
import { metricText, type Words } from './resultsWords';
import { fmtDb, fmtSi } from './format';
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

function tone(n = 4096, harmonics = 0.004): AnalysisResult {
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = 0.4 * Math.sin((2 * Math.PI * 127 * i) / n) + harmonics * Math.sin((2 * Math.PI * 381 * i) / n) + 1e-6 * Math.cos(i * 0.7);
  const setup = createDefaultSetup({ fs: 1e6, n, fullScale: 1 });
  return runAnalysis({ datasetName: 'tone.csv', signalLabel: 'tone', unit: 'V', time: null, samples: x, cmMonitor: null, setup });
}

describe('plotSummary (U6b-1, P37)', () => {
  const r = tone();
  it('says the title, the tone, every headline row as the rail shows it, the harmonics and the keys, in order', () => {
    const parts = plotSummaryParts(r, tEn, 'Spectrum', 'Keys.');
    assert.equal(parts[0], 'Spectrum.');
    assert.equal(parts[1], `Tone at ${fmtSi(r.tone.freqHz, 'Hz', 7)}, ${fmtDb(r.tone.dbfs as number, 2, 'dBFS')}.`);
    const byId = new Map(r.metrics.map((m) => [m.id, m]));
    for (const id of HEADLINE_METRICS) {
      const m = byId.get(id);
      if (!m) continue;
      const w = metricText(m, tEn);
      assert.ok(parts[2].includes(`${w.label} ${w.formatted}`), `${id}: "${w.label} ${w.formatted}" in "${parts[2]}"`);
    }
    const h3 = r.harmonics.find((h) => h.order === 3);
    assert.ok(h3, 'H3 measured');
    assert.ok(parts[3].startsWith('Harmonics: ') && parts[3].includes(`H3 ${fmtSi(h3.foldedFreqHz, 'Hz', 5)}`), parts[3]);
    assert.equal(parts.at(-1), 'Keys.');
  });
  it('counts the harmonics past the ninth instead of reading them', () => {
    const many = { ...r, harmonics: Array.from({ length: SUMMARY_HARMONICS + 3 }, (_, i) => ({ ...r.harmonics[0], order: i + 2 })) };
    const said = plotSummaryParts(many, tEn, '', '').find((p) => p.startsWith('Harmonics'));
    assert.ok(said?.includes('and 3 more'), String(said));
    assert.equal(said?.match(/H\d+ /g)?.length, SUMMARY_HARMONICS);
  });
  it('says so when there is no harmonic, and reads in Norwegian with every place filled', () => {
    const none = { ...r, harmonics: [] };
    assert.ok(plotSummary(none, tEn, '', '').includes('No harmonics measured.'));
    const s = plotSummary(r, tNb, 'Spekter', '');
    assert.ok(s.startsWith('Spekter. Tone ved '), s);
    assert.ok(s.includes('Harmoniske: '), s);
    assert.ok(!/\{\w+\}/.test(s), s);
  });
});
