// Step K32: a histogram's typed input in another unit than volts: the same data typed in V and in mV gives the same DNL,
// INL, gain and offset in LSB, every figure and table names the unit, and a limit in volts is converted to it, or left
// undecided where the input is another quantity.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { AdcMore } from './more';
import { analyseHistogram } from './histogram';
import { analyseStepped } from './stepped';
import { checkAdcLimits } from './limits';
import { adcLevels, rampCodes, sineCodes, steppedAdc } from './synth';
import { DEFAULT_ADC_SETTINGS, type AdcResult, type AdcSettings } from './types';
import { adcLimitLines } from '../chart/adcLimits';
import { adcCodesText, adcExtraOf, adcRows } from '../export/adcTables';
import type { Limits } from '../limits';
import { adcResultRows, typedSettings } from '../../../components/Inl/adcSetWords';
import { adcPickTile, adcTiles, inputUnitOf } from '../../../components/Inl/adcTiles';
import type { AdcShown } from '../../../components/Inl/adcView';
import { parseIn } from '../../../components/Inl/stageOps';
import { TRANSLATIONS } from '../../ui/translations';

const T = (k: string, v?: Record<string, string | number>): string => {
  const raw = (TRANSLATIONS.en as Record<string, string>)[k] ?? k;
  return v ? raw.replace(/\{(\w+)\}/g, (m, n: string) => (n in v ? String(v[n]) : m)) : raw;
};
const S = (o: Partial<AdcSettings>): AdcSettings => ({ ...DEFAULT_ADC_SETTINGS, mode: 'histogram', ...o });
const levels = adcLevels({ bits: 6, seed: 5, dnlSigma: 0.08, bowLsb: 0.3, missing: [20] });
const sineData = sineCodes(levels, { n: 80_000, amplitudeLsb: 33, centreLsb: 31.5, seed: 7 });
const rampData = rampCodes(levels, { n: 60_000, fromLsb: -1, toLsb: 64, seed: 6 });
/** The input typed in a unit `f` times smaller than the volt; 10 mV an LSB on 0 … 0.64 V. */
const typed = (kind: 'sine' | 'ramp', f: number): Partial<AdcSettings> => ({
  fullScale: 0.64 * f, rangeLow: 0,
  ...(kind === 'sine' ? { sine: { amplitude: 0.33 * f, centre: 0.32 * f, u: 0.0004 * f } } : { ramp: { from: -0.005 * f, to: 0.645 * f, u: 0.0002 * f } }),
});
const run = (kind: 'sine' | 'ramp', f: number) => analyseHistogram(kind === 'sine' ? sineData : rampData, null, S({ input: kind, ...typed(kind, f) }));
const shown = (result: AdcResult, more: AdcMore, limits?: Limits, line: AdcShown['line'] = 'terminal'): AdcShown => ({ id: 'adc', name: 'ADC', colour: '#000', state: { payload: null, error: null, mode: 'adc-histogram', typed: false }, result, unit: 'LSB', line, k: 1.96, limits, edit: { mode: null, input: null, more } });
const near = (a: number, b: number, what: string) => assert.ok((Number.isNaN(a) && Number.isNaN(b)) || Math.abs(a - b) <= 1e-11 * Math.max(1, Math.abs(b)), `${what}: ${a} against ${b}`);

test('the same data in V and in mV (or A and µA): DNL and INL the same to the last bit, gain and offset the same in LSB', () => {
  for (const kind of ['sine', 'ramp'] as const) for (const f of [1e3, 1e6]) {
    const v = run(kind, 1);
    const m = run(kind, f);
    for (const line of ['terminal', 'bestFit'] as const) for (const k of ['dnl', 'inl', 'dnlU', 'inlU'] as const) assert.deepEqual(m.transitions[line][k], v.transitions[line][k], `${kind} ${line} ${k}`);
    const [a, b] = [v.transitions, m.transitions];
    assert.ok(a.gain.kind === 'gain' && b.gain.kind === 'gain' && a.offset.kind === 'offset' && b.offset.kind === 'offset');
    if (a.gain.kind !== 'gain' || b.gain.kind !== 'gain' || a.offset.kind !== 'offset' || b.offset.kind !== 'offset') return;
    for (const line of ['terminal', 'bestFit'] as const) {
      for (const k of ['gainLsb', 'gainU', 'pctFs', 'pctFsU'] as const) near(b.gain[line][k], a.gain[line][k], `${kind} gain ${k}`);
      for (const k of ['offsetLsb', 'offsetLsbU', 'pctFs', 'pctFsU'] as const) near(b.offset[line][k], a.offset[line][k], `${kind} offset ${k}`);
      near(m.histogram!.known![line].lsb / f, v.histogram!.known![line].lsb, `${kind} LSB`);
    }
    v.histogram!.known!.t.forEach((t, i) => near(m.histogram!.known!.t[i] / f, t, `${kind} T[${i}]`));
  }
});

test('the unit goes through to the tiles, the pick, the settings in words, the results and the Codes table; volts by default', () => {
  const r = run('sine', 1e3);
  const more: AdcMore = { ...typed('sine', 1e3), unit: 'mV' };
  const a = shown(r, more);
  assert.equal(inputUnitOf(a), 'mV');
  assert.equal(inputUnitOf(shown(r, { ...more, unit: undefined })), 'V');
  const by = (k: string) => adcTiles(T, a).find((q) => q.k === k)!;
  assert.equal(by('lsb').data!.unit, 'mV');
  assert.match(by('lsb').value, /^(9\.9|10\.0)\d* mV$/);
  assert.match(by('offset').sub!, /mV/);
  assert.match(by('gain').sub!, /640 mV/);
  assert.match(adcPickTile(T, a, 10)!.sub!, / · T [\d.]+ mV ± [\d.]+ mV$/);
  assert.deepEqual(typedSettings(T, a).filter((q) => q.value !== null).map((q) => q.unit), ['mV', 'mV', 'mV', 'mV']);
  assert.match(typedSettings(T, a).find((q) => q.k === 'amplitude')!.text, /^330 mV, u 0\.4 mV$/);
  const rows = adcResultRows(T, a);
  assert.ok(!rows.some((q) => q.unit === 'V' || / V\b/.test(q.shown + q.more)), rows.filter((q) => q.unit === 'V' || / V\b/.test(q.shown + q.more)).map((q) => q.item).join());
  const head = adcCodesText(adcRows(r, 1.96), 'LSB', true, 1.96, ',', adcExtraOf(r, inputUnitOf(a))).split('\r\n')[0];
  assert.ok(head.includes('Transition (mV),Transition u (mV)') && !head.includes('(V)'), head);
});

test('a limit in volts is converted to the input\'s unit, and undecided on another quantity: tile, table and chart', () => {
  const L = (v: number): Limits => ({ inl: v, dnl: v, inlForm: { unit: 'v' }, dnlForm: { unit: 'v' } });
  const v = run('sine', 1);
  const m = run('sine', 1e3);
  let decided = '';
  for (const lim of [0.0005, 0.002, 0.004, 0.02]) {
    const want = checkAdcLimits(v, 'terminal', L(lim))!;
    assert.deepEqual(checkAdcLimits(m, 'terminal', L(lim), 'mV'), want, `${lim} V`);
    decided += want.pass ? 'p' : 'f';
    near(adcLimitLines(m, 'terminal', L(lim), 'mV')!.inl!.value!, adcLimitLines(v, 'terminal', L(lim))!.inl!.value!, 'the line drawn');
    const tile = adcTiles(T, shown(m, { unit: 'mV' }, L(lim))).find((q) => q.k === 'limits')!;
    assert.equal(tile.data!.state, want.pass ? 'pass' : 'fail');
    assert.match(tile.title!, /converted to mV/);
    assert.deepEqual(adcRows(m, 1, L(lim), 'terminal', 'mV').map((q) => q.limit), adcRows(v, 1, L(lim)).map((q) => q.limit));
  }
  assert.ok(decided.includes('p') && decided.includes('f'), decided);
  for (const unit of ['mA', 'bar']) {
    const c = checkAdcLimits(m, 'terminal', L(0.02), unit)!;
    assert.deepEqual([c.why, c.pass, c.checked], [{ key: 'limit-unit', params: { unit } }, null, 0]);
    assert.equal(adcLimitLines(m, 'terminal', L(0.02), unit), null);
    const tile = adcTiles(T, shown(m, { unit }, L(0.02))).find((q) => q.k === 'limits')!;
    assert.deepEqual([tile.value, tile.data!.state, tile.data!.why], ['–', 'open', 'limit-unit']);
    assert.ok(tile.sub!.includes(`in ${unit};`), String(tile.sub));
    // LSB and % FS need no unit.
    for (const lim of [{ inl: 1, dnl: 1 }, { inl: 1, dnl: 1, inlForm: { unit: 'pctfs' }, dnlForm: { unit: 'pctfs' } }] as Limits[]) assert.deepEqual(checkAdcLimits(m, 'terminal', lim, unit), checkAdcLimits(m, 'terminal', lim));
  }
  // A stepped test's input column in mV, the same; a column without a unit is read as volts.
  const st = steppedAdc(levels, { fromLsb: -1, toLsb: 64, stepLsb: 0.1, perStep: 20, noiseLsb: 0.3, seed: 8, lsbV: 0.01, zeroV: 0 });
  const swept = (f: number) => analyseStepped(Float64Array.from(st.input, (x) => x * f), (i) => st.codes[i], null, S({ mode: 'stepped' }));
  const [sv, sm] = [swept(1), swept(1000)];
  const states = (r: AdcResult, unit?: string) => { const c = checkAdcLimits(r, 'terminal', L(0.004), unit)!; return [c.inl, c.dnl, c.pass]; };
  assert.deepEqual(states(sm, 'mV'), states(sv, 'V'));
  assert.deepEqual(states(sv, ''), states(sv, 'V'));
});

test('a number typed with a unit: the field\'s own, one of the same quantity converted, another refused', () => {
  for (const [q, unit, want] of [
    ['640', 'mV', 640], ['640 mV', 'mV', 640], ['0.64 V', 'mV', 640], ['0,64V', 'mV', 640], ['5 µV', 'mV', 0.005], ['-1.5e-3 V', 'mV', -1.5], ['1e-3', 'mV', 0.001], ['−2 mA', 'A', -0.002],
    ['3 A', 'mA', 3000], ['2 mV', 'V', 0.002], ['3 V', 'mA', null], ['3 bar', 'mV', null], ['3 bar', 'bar', 3], ['x', 'mV', null], ['', 'mV', null],
  ] as const) {
    const got = parseIn(q, unit);
    if (want === null) assert.equal(got, null, `${q} in ${unit}`);
    else near(got ?? NaN, want, `${q} in ${unit}`);
  }
});
