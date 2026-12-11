// Step L11b of docs/inl-dnl/milestones.md: the ADC test charts' ideal density, layouts and display lists.
import assert from 'node:assert/strict';
import test from 'node:test';
import { walkItems, type DLPath, type DisplayItem } from '../../plotter/scene/list';
import { analyseHistogram } from '../adc/histogram';
import { adcLevels, rampCodes, sineCodes } from '../adc/synth';
import { DEFAULT_ADC_SETTINGS } from '../adc/types';
import { adcChartData, adcCodeAt, adcLayout, adcList, idealCounts } from './adc';
import { LIGHT_THEME } from './theme';

const words = { code: 'Code', count: 'Samples', ideal: 'ideal density', dnl: 'DNL', inl: 'INL', missing: 'missing codes', line: 'end-point line' };

const sine = () => {
  const t = adcLevels({ bits: 8, seed: 11, dnlSigma: 0.08, bowLsb: 0.6, missing: [77] });
  return analyseHistogram(sineCodes(t, { n: 200_000, amplitudeLsb: 130, centreLsb: 127.8, seed: 12 }), null, { ...DEFAULT_ADC_SETTINGS });
};

test('the ideal density: a sine\'s sums to the samples counted and follows the counts; a ramp\'s is flat over the inner codes', () => {
  const r = sine();
  const h = r.histogram!;
  assert.equal(h.input, 'sine');
  const ideal = idealCounts(h, r.transitions.m);
  let sum = 0;
  for (const v of ideal) sum += v;
  assert.ok(Math.abs(sum - h.total) < 1e-6 * h.total, `${sum} vs ${h.total}`);
  // Away from the missing code and its neighbours the counts scatter about the ideal by their Poisson spread and the DNL.
  let worst = 0;
  for (let k = 20; k < 236; k++) if (Math.abs(k - 77) > 1) worst = Math.max(worst, Math.abs(h.counts[k] / ideal[k] - 1));
  assert.ok(worst < 0.5, `worst relative difference ${worst}`);
  const t6 = adcLevels({ bits: 6, seed: 3, dnlSigma: 0.05 });
  const ramp = analyseHistogram(rampCodes(t6, { n: 50_000, fromLsb: -1, toLsb: 64, seed: 4 }), null, { ...DEFAULT_ADC_SETTINGS, input: 'ramp' });
  const ri = idealCounts(ramp.histogram!, 64);
  assert.ok(Number.isNaN(ri[0]) && Number.isNaN(ri[63]));
  for (let k = 1; k < 63; k++) assert.equal(ri[k], ramp.histogram!.hIdeal);
});

const count = (items: DisplayItem[], f: (it: DisplayItem) => boolean) => [...walkItems(items)].filter(f).length;

test('the histogram and transition charts: a bar per code, the missing code shaded and marked, the code under the pointer', () => {
  const r = sine();
  const d = adcChartData(r, 'terminal', 1.96);
  assert.deepEqual([...d.missing], [77]);
  assert.ok(Math.abs(d.dnlBar[100] - 1.96 * r.transitions.terminal.dnlU[100]) < 1e-15);
  for (const kind of ['hist', 'trans'] as const) {
    const c = adcList({ width: 900, height: 360, kind, data: d, theme: LIGHT_THEME, colour: '#0072B2', words, pick: 100, hover: 120 });
    assert.equal(c.missing, 1);
    // A shaded column per panel and a triangle per panel at the missing code.
    const panels = kind === 'hist' ? 1 : 2;
    assert.equal(count(c.list.items, (it) => it.k === 'markers' && it.shape === 'triangle'), panels);
    assert.equal(count(c.list.items, (it) => it.k === 'rect' && it.fill === LIGHT_THEME.excluded), panels);
    if (kind === 'hist') {
      assert.equal(c.bars, 256 - 1, 'every code with samples has a bar (the missing one none)');
      assert.equal(c.ideal, 256);
    } else {
      assert.ok(c.bars >= 250 && c.bars <= 254, `${c.bars} DNL bars`);
      assert.ok(c.inlPoints >= 250, `${c.inlPoints} INL points`);
    }
    const L = adcLayout(kind, 900, 360, d);
    assert.equal(adcCodeAt(L, d, L.plotX + ((77 - L.x0) / (L.x1 - L.x0)) * L.plotW), 77);
    assert.equal(adcCodeAt(L, d, 0), null);
  }
});

test('more codes than pixels: one min–max column per pixel', () => {
  const r = sine();
  const d = adcChartData(r, 'best-fit', 1);
  const c = adcList({ width: 150, height: 300, kind: 'trans', data: d, theme: LIGHT_THEME, colour: '#0072B2', words, pick: null, hover: null });
  assert.ok(c.bars > 0 && c.bars <= 81, `${c.bars} columns on an 80 px plot`);
  assert.ok(count(c.list.items, (it) => it.k === 'path' && (it as DLPath).fill === '#0072B2' && !!(it as DLPath).starts) >= 1);
});
