// Step L11c of docs/inl-dnl/milestones.md: an ADC test's Codes and code histogram as CSV/TSV.
import assert from 'node:assert/strict';
import test from 'node:test';
import { analyseHistogram } from '../adc/histogram';
import { adcLevels, sineCodes } from '../adc/synth';
import { analyseStepped } from '../adc/stepped';
import { skewed, sweptAdc } from '../adc/synthSweep';
import { DEFAULT_ADC_SETTINGS } from '../adc/types';
import { idealCounts } from '../chart/adc';
import { adcCodesText, adcExtraOf, adcHistText, adcResultsText, adcRows, adcTsv } from './adcTables';

const sine = () => {
  const t = adcLevels({ bits: 8, seed: 11, dnlSigma: 0.08, bowLsb: 0.6, missing: [77] });
  return analyseHistogram(sineCodes(t, { n: 200_000, amplitudeLsb: 130, centreLsb: 127.8, seed: 12 }), null, { ...DEFAULT_ADC_SETTINGS });
};
const lines = (s: string) => s.replace(/\r\n$/, '').split('\r\n');

test('ADC Codes: one row per code with the core\'s arrays in full precision, bars k·u, missing codes marked', () => {
  const r = sine();
  const tr = r.transitions;
  const rows = adcRows(r, 1.96);
  assert.equal(rows.length, tr.m);
  assert.equal(adcRows(null, 1).length, 0);
  const csv = lines(adcCodesText(rows, 'LSB', true, 1.96, ','));
  assert.equal(csv.length, tr.m + 1);
  const head = csv[0].split(',');
  assert.deepEqual(head.slice(0, 4), ['Code', 'Samples', 'Ideal samples', 'Transition (LSB)']);
  assert.ok(head.includes('DNL U95 (LSB)') && head.at(-1) === 'State');
  const iD = head.indexOf('DNL end-point (LSB)');
  const iDb = head.indexOf('DNL U95 (LSB)');
  const ideal = idealCounts(r.histogram!, tr.m);
  let maxDnl = 0;
  for (let i = 0; i < tr.m; i++) {
    const c = csv[i + 1].split(',');
    assert.equal(+c[0], tr.codeMin + i);
    assert.equal(+c[1], r.histogram!.counts[i]);
    if (Number.isFinite(ideal[i])) assert.equal(+c[2], ideal[i]);
    if (Number.isFinite(tr.terminal.dnl[i])) {
      assert.equal(+c[iD], tr.terminal.dnl[i]);
      assert.equal(+c[iDb], tr.terminal.dnlU[i] * 1.96);
      if (Math.abs(tr.terminal.dnl[i]) > Math.abs(maxDnl)) maxDnl = tr.terminal.dnl[i];
    } else assert.equal(c[iD], '');
  }
  assert.equal(maxDnl, r.transitions.terminal.maxDnl!.value);
  const row77 = csv.find((l) => l.startsWith('77,'))!.split(',');
  assert.equal(row77[1], '0');
  assert.equal(row77.at(-1), 'missing');
  // u bars and TSV: the same cells, tabs; the clipboard text has LF lines.
  const tsv = lines(adcCodesText(adcRows(r, 1), 'LSB', true, 1, '\t'));
  assert.ok(tsv[0].includes('DNL u (LSB)') && tsv[0].split('\t').length === head.length);
  assert.equal(adcTsv(adcRows(r, 1), 'LSB', true, 1).split('\n').length, tr.m + 1);
});

test('ADC Codes: a stepped test has no sample columns; the histogram CSV has code, samples, ideal and state', () => {
  const r = sine();
  const rows = adcRows(r, 1);
  const stepped = lines(adcCodesText(rows, 'V', false, 1, ','));
  assert.deepEqual(stepped[0].split(',').slice(0, 3), ['Code', 'Transition (V)', 'Transition u (V)']);
  const h = lines(adcHistText(rows, ','));
  assert.equal(h.length, r.transitions.m + 1);
  assert.equal(h[0], 'Code,Samples,Ideal samples,State');
  let sum = 0;
  for (const l of h.slice(1)) sum += +l.split(',')[1];
  assert.equal(sum, r.histogram!.total);
  assert.equal(h.find((l) => l.startsWith('77,'))!.split(',').at(-1), 'missing');
});

test('K23 ADC Codes: levels in volts with a typed input, the hysteresis of a test swept both ways, neither column else', () => {
  const t = adcLevels({ bits: 6, seed: 61, dnlSigma: 0.1 });
  const h = analyseHistogram(sineCodes(t, { n: 50_000, amplitudeLsb: 34, centreLsb: 31.6, seed: 12 }), null, { ...DEFAULT_ADC_SETTINGS, input: 'sine', sine: { amplitude: 0.34, centre: 0.32, u: null } });
  const head = (r: Parameters<typeof adcRows>[0], unit: string, vu: string) => lines(adcCodesText(adcRows(r, 1), unit, !!r!.histogram, 1, ',', adcExtraOf(r, vu)))[0].split(',');
  assert.deepEqual(head(h, 'LSB', 'V').slice(3, 8), ['Transition (LSB)', 'Transition u (LSB)', 'Transition (V)', 'Transition u (V)', 'DNL end-point (LSB)']);
  assert.equal(adcRows(h, 1)[5].v, h.histogram!.known!.t[5]);
  assert.ok(!head(sine(), 'LSB', 'V').includes('Transition (V)'));
  const q = sweptAdc(t, t.map((v) => v - 0.3), { fromLsb: -1, toLsb: 64, stepLsb: 0.2, perStep: 10, sweeps: [1, -1], noise: skewed(0.5), seed: 92, lsbV: 0.01, zeroV: 0 });
  const s = analyseStepped(q.input, (i) => q.codes[i], null, { ...DEFAULT_ADC_SETTINGS, mode: 'stepped' });
  assert.deepEqual(head(s, 'V', 'V').slice(-3), ['Hysteresis (V)', 'Hysteresis u (V)', 'State']);
  const y = s.stepped!.hysteresis;
  assert.ok(y.kind === 'hysteresis' && adcRows(s, 1)[9].h === y.h[9]);
});

test('K23 ADC results: every row has six cells, a value not known is empty, words are quoted', () => {
  const csv = lines(adcResultsText([{ item: 'Gain error', value: NaN, u: NaN, unit: 'LSB', shown: '–', more: 'Type it, "please"' }], ','));
  assert.equal(csv[0], 'Item,Value,u,Unit,As shown,Remark');
  assert.equal(csv[1], 'Gain error,,,LSB,–,"Type it, ""please"""');
});
