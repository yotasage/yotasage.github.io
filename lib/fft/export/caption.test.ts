// E1a (P17, D24): the figure's conditions caption: the Results rail's conditions with the window's ENBW in bins and Hz,
// the spectrum's Y scale and the compared datasets, in English and Norwegian, with no word key left unfilled.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createDefaultSetup, runAnalysis } from '../metrics/analyze';
import type { AnalysisResult, Setup } from '../types';
import type { Words } from '../resultsWords';
import { conditionsLines } from '../resultsWords';
import { captionLines, captionText, enbwHz, type CaptionView } from './caption';
import { en as resEn } from '../../ui/i18n/fftResults';
import { nb as resNb } from '../../ui/i18n/fftResultsNb';
import { en as plotEn } from '../../ui/i18n/fftPlot';
import { nb as plotNb } from '../../ui/i18n/fftPlotNb';
import { en as expEn, nb as expNb } from '../../ui/i18n/fftExport';

const words = (dict: Record<string, string>): Words => (key, params) => {
  const w = dict[key];
  assert.ok(w !== undefined, `no words for ${key}`);
  return w.replace(/\{(\w+)\}/g, (_, k: string) => String(params?.[k] ?? `{${k}}`));
};
const tEn = words({ ...resEn, ...plotEn, ...expEn });
const tNb = words({ ...resNb, ...plotNb, ...expNb });

function analyse(name: string, setup: Partial<Setup>): AnalysisResult {
  const n = 4096;
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = 0.4 * Math.sin((2 * Math.PI * 127.3 * i) / n) + 0.004 * Math.sin((2 * Math.PI * 381.9 * i) / n) + 1e-4 * Math.sin(i * 1.7);
  return runAnalysis({ datasetName: name, signalLabel: name, unit: 'V', time: null, samples: x, cmMonitor: null, setup: createDefaultSetup({ fs: 1e6, n, fullScale: 2, ...setup }) });
}

const SPEC: CaptionView = { tab: 'spectrum', yUnit: 'dBFS', scale: 'tone' };

describe('captionLines and captionText (E1a, P17, D24)', () => {
  it('the conditions with the window line extended by ENBW in bins and Hz', () => {
    const r = analyse('tone.csv', { window: 'hann' });
    const cond = conditionsLines(r, tEn);
    const lines = captionLines(r, { ...SPEC, tab: 'window' }, tEn);
    assert.equal(lines.length, cond.length, 'one line per condition, no Y scale off the Spectrum');
    const at = cond.findIndex((l) => l.startsWith('Window: '));
    assert.ok(at > 0);
    // Hann: ENBW 1.5 bins; the bin is 1 MHz / 4096 = 244.14 Hz, so 366.2 Hz.
    assert.equal(lines[at], `${cond[at]}, ENBW 1.5 bins (366.2 Hz)`);
    assert.ok(Math.abs(enbwHz(r) - (1.5 * 1e6) / 4096) < 1e-6);
    lines.forEach((l, i) => i !== at && assert.equal(l, cond[i]));
  });

  it('one bin in the singular (the rectangular window), in both languages', () => {
    const r = analyse('rect.csv', { window: 'rectangular' });
    assert.equal(r.conditions.enbwBins, 1);
    const en = captionLines(r, SPEC, tEn).find((l) => l.includes('ENBW'));
    assert.ok(en && /, ENBW 1 bin \(244\.1 Hz\)$/.test(en), String(en));
    const nbLine = captionLines(r, SPEC, tNb).find((l) => l.includes('ENBW'));
    assert.ok(nbLine && /, ENBW 1 bin \(244\.1 Hz\)$/.test(nbLine), String(nbLine));
  });

  it('Welch: ENBW over the segment, not the record', () => {
    const r = analyse('w', { estimator: 'welch', window: 'hann' });
    const c = r.conditions;
    assert.ok(c.transformN < c.recordN, `${c.transformN} < ${c.recordN}`);
    assert.ok(Math.abs(enbwHz(r) - (c.enbwBins * 1e6) / c.transformN) < 1e-9);
    assert.ok(captionLines(r, SPEC, tEn).some((l) => /^Window: .*, ENBW 1\.5 bins \(\d/.test(l)));
  });

  it('the spectrum\'s Y scale and the compared datasets', () => {
    const r = analyse('a.csv', { window: 'hann' });
    const o = analyse('b.csv', { window: 'hann' });
    assert.equal(captionLines(r, SPEC, tEn).at(-1), expEn['fft.cap.yTone']);
    assert.equal(captionLines(r, { ...SPEC, scale: 'noise' }, tEn).at(-1), expEn['fft.cap.yNoise']);
    assert.equal(captionLines(r, { ...SPEC, yUnit: 'nsd', scale: 'noise' }, tEn).at(-1), expEn['fft.cap.yDensity']);
    assert.equal(captionLines(r, { ...SPEC, yUnit: 'asd' }, tEn).at(-1), expEn['fft.cap.yDensity']);
    const cmp = captionLines(r, { ...SPEC, compare: [r, o, o] }, tEn);
    assert.equal(cmp.at(-1), 'Compared with b.csv');
    assert.equal(cmp.at(-2), expEn['fft.cap.yTone']);
  });

  it('one paragraph in English and Norwegian, every word filled in', () => {
    const r = analyse('tone.csv', { window: 'hann' });
    const text = captionText(r, SPEC, tEn);
    assert.match(text, /^Data: tone\.csv; Single DFT, N = 4 ?096, fs = 1 MHz; Window: Hann/);
    assert.ok(text.endsWith('.'), text);
    assert.ok(text.includes('ENBW 1.5 bins (366.2 Hz)'), text);
    const nbText = captionText(r, SPEC, tNb);
    assert.match(nbText, /^Data: tone\.csv; Én DFT/);
    assert.ok(nbText.includes(expNb['fft.cap.yTone']), nbText);
    for (const s of [text, nbText]) assert.ok(!/\{\w+\}/.test(s), s);
  });

  it('the words: English and Norwegian have the same keys and the same parameters', () => {
    assert.deepEqual(Object.keys(expNb).sort(), Object.keys(expEn).sort());
    const params = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const k of Object.keys(expEn) as (keyof typeof expEn)[]) assert.deepEqual(params(expNb[k]), params(expEn[k]), k);
  });
});
