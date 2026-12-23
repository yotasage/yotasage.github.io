// K23: an ADC chart's limits (lines, path, range, names) in the drawn figure and its Python spec, the verdict per code in
// the Codes table, and a figure at the page's range of codes.
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkAdcLimits } from '../adc/limits';
import { adcLayout, adcList, LIMIT_TRACE } from '../chart/adc';
import { adcCodesText, adcExtraOf, adcRows } from './adcTables';
import { ADC_LIMITS, adcCaseInput, caseAdc, k23Cases } from './k23Cases';
import { adcSpec } from './pyspec/adc';

test('no limit: the chart data and the list are as before', () => {
  assert.ok(!('limits' in adcCaseInput('trans').data));
  assert.ok(!adcList(adcCaseInput('trans')).traces.some((t) => t.id.startsWith('lim')));
});

test('one number: ± lines on each panel, named, inside the drawn range', () => {
  const input = adcCaseInput('trans', ADC_LIMITS.number);
  const c = adcList(input);
  assert.deepEqual(c.traces.filter((t) => t.id.startsWith('lim')).map((t) => [t.id, t.label, t.panel]), [['limDnl', 'DNL ±0.5 LSB', 'dnl'], ['limInl', 'INL ±1.2 LSB', 'inl']]);
  const L = adcLayout('trans', 640, 320, input.data);
  assert.ok(L.y0 < -0.5 && L.y1 > 0.5 && L.l0 < -1.2 && L.l1 > 1.2);
  const lines = adcSpec(input).panels.flatMap((p) => p.series.filter((s) => s.kind === 'hline' && s.y.length === 2).map((s) => (s as unknown as { y: number[] }).y));
  assert.deepEqual(lines, [[0.5, -0.5], [1.2, -1.2]]);
});

test('per code range: the INL\'s path stands at the transitions, with the hole open', () => {
  const p = adcCaseInput('trans', ADC_LIMITS.range).data.limits!.inl!.path!;
  assert.deepEqual([p.x[0], p.x[1], p.x[2], p.x[3]], [0, 90, 119, 255]);
  assert.deepEqual(p.y, [0.8, 0.8, 1.6, 1.6]);
  assert.deepEqual(p.breaks, [2]);
  const s = adcSpec(adcCaseInput('trans', ADC_LIMITS.range)).panels[1].series.find((q) => q.kind === 'line' && q.x.length === 8) as unknown as { breaks: number[] };
  assert.deepEqual(s.breaks, [2, 4, 6]);
  assert.equal(LIMIT_TRACE.inl, 'limInl');
});

test('a limit in volts on codes without a typed input is not drawn', () => {
  const l = { inl: 0.01, dnl: null, inlForm: { unit: 'v' } } as never;
  assert.ok(!('limits' in adcCaseInput('trans', l).data));
});

test('the Codes table\'s verdict is the check\'s, and only there with a limit', () => {
  const r = caseAdc();
  const chk = checkAdcLimits(r, 'terminal', ADC_LIMITS.number)!;
  const rows = adcRows(r, 1.96, ADC_LIMITS.number);
  assert.deepEqual(rows.filter((q) => q.limit !== '' && q.limit !== 'pass').map((q) => q.code), chk.failCodes);
  assert.equal(rows.filter((q) => q.limit === 'inl' || q.limit === 'both').length, chk.inlFails);
  const text = adcCodesText(rows, 'LSB', true, 1.96, ',', adcExtraOf(r, 'V', ADC_LIMITS.number)).split('\r\n');
  assert.ok(text[0].endsWith(',State,Limits (95 % interval inside)'));
  assert.ok(text[78].startsWith('77,') && /missing,fail/.test(text[78]));
  assert.ok(adcCodesText(adcRows(r, 1.96), 'LSB', true, 1.96, ',', adcExtraOf(r, 'V', { inl: null, dnl: null })).split('\r\n')[0].endsWith(',State'));
});

test('a figure of codes 60 to 90 draws those codes in every panel, stacked too', () => {
  for (const c of k23Cases().filter((q) => q.name.startsWith('k23-codes'))) {
    const p = c.draw().fig.panels;
    for (const q of p) assert.ok(Math.abs(q.x0 - 59.25) < 1e-9 && Math.abs(q.x1 - 90.75) < 1e-9, `${c.name} ${q.id}: ${q.x0} … ${q.x1}`);
  }
});
