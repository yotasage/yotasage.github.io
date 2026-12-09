// Step V1c of docs/inl-dnl/milestones-2.md (D32): the Results rail's rows per source, the missing-codes row and where
// each row's value leads (components/Inl/railRows.ts).
import assert from 'node:assert/strict';
import test from 'node:test';
import { adcRows, adcTarget, dacRows, dacTarget, DAC_COMMON, foldText, headlineRows, missingCodes, missingTile, rowValue, type RailTile } from '../../components/Inl/railRows';

const t = ((k: string, v?: Record<string, unknown>) => `${k}${v ? JSON.stringify(v) : ''}`) as Parameters<typeof missingTile>[0];
const tile = (k: string, data?: Record<string, string>): RailTile => ({ k, label: k, value: k, data });
const keys = (q: readonly RailTile[]) => q.map((x) => x.k);

test('a DAC source: common rows in the datasheet order, the rest folded, the pick apart, nothing lost', () => {
  // Today's order of summaryTiles, with the rail's own missing row last and a key the rail does not name.
  const tiles = ['lsb', 'zero', 'offset', 'gain', 'dnl', 'inl', 'rms', 'resolution', 'limits', 'mono', 'runs', 'readings', 'levels', 'cm', 'pick', 'missing', 'future'].map((k) => tile(k));
  const r = dacRows(tiles);
  assert.deepEqual(keys(r.common), [...DAC_COMMON]);
  assert.deepEqual(keys(r.folded), ['zero', 'rms', 'runs', 'readings', 'levels', 'cm', 'future']);
  assert.equal(r.pick?.k, 'pick');
  assert.equal(r.common.length + r.folded.length + 1, tiles.length);
});

test('a DAC source without limits, ideal line or resolution keeps the order of what it has', () => {
  const r = dacRows(['lsb', 'zero', 'dnl', 'inl', 'rms', 'mono', 'readings', 'levels', 'missing'].map((k) => tile(k)));
  assert.deepEqual(keys(r.common), ['inl', 'dnl', 'missing', 'mono', 'lsb']);
  assert.equal(r.pick, null);
});

test('an ADC log: the scale is LSB when stepped, the amplitude for a sine, the range for a ramp; the gain error after the offset', () => {
  const stepped = adcRows(['max-dnl', 'max-inl', 'missing', 'range', 'steps', 'lsb', 'gain', 'rms'].map((k) => tile(k)));
  assert.deepEqual(keys(stepped.common), ['max-dnl', 'max-inl', 'missing', 'lsb', 'gain', 'rms']);
  assert.deepEqual(keys(stepped.folded), ['range', 'steps']);
  const sine = adcRows(['input', 'max-dnl', 'max-inl', 'missing', 'amplitude', 'offset', 'overdrive', 'gain', 'rms', 'beta', 'samples'].map((k) => tile(k)));
  assert.deepEqual(keys(sine.common), ['max-dnl', 'max-inl', 'missing', 'amplitude', 'offset', 'gain', 'rms', 'input']);
  assert.deepEqual(keys(sine.folded), ['overdrive', 'beta', 'samples']);
  const ramp = adcRows(['input', 'max-dnl', 'max-inl', 'missing', 'range', 'overdrive', 'rms', 'beta', 'samples'].map((k) => tile(k)));
  assert.deepEqual(keys(ramp.common), ['max-dnl', 'max-inl', 'missing', 'range', 'rms', 'input']);
  assert.deepEqual(keys(ramp.folded), ['overdrive', 'beta', 'samples']);
});

test('missing codes: steps over absent codes and the levels stage reports, merged; shared codes are not missing', () => {
  const steps = [
    { code: 1, prevCode: 0, gap: false },
    { code: 5, prevCode: 1, gap: true },
    { code: 6, prevCode: 5, gap: false },
    { code: 9, prevCode: 6, gap: true },
  ];
  const reports = [
    { kind: 'gap' as const, codes: [3, 4] },
    { kind: 'not-measured' as const, codes: [12] },
    { kind: 'shared' as const, codes: [20, 21] },
    { kind: 'gap' as const, codes: [] },
  ];
  const m = missingCodes(steps, reports);
  assert.deepEqual(m, { count: 6, first: 2, codes: [2, 3, 4, 7, 8, 12], unknownGaps: 1 });
  // An inverting step (codes counted down) and a step over one code only (no code inside).
  assert.deepEqual(missingCodes([{ code: 10, prevCode: 14, gap: true }, { code: 1, prevCode: 0, gap: true }], []).codes, [11, 12, 13]);
  assert.deepEqual(missingCodes([], []), { count: 0, first: null, codes: [], unknownGaps: 0 });
});

test('a wide gap is counted, not listed one by one', () => {
  const m = missingCodes([{ code: 1_000_001, prevCode: 0, gap: true }], []);
  assert.equal(m.count, 1_000_000);
  assert.equal(m.codes.length, 64);
  assert.equal(m.first, 1);
});

test('the missing-codes row', () => {
  const none = missingTile(t, missingCodes([], []));
  assert.equal(none.k, 'missing');
  assert.equal(none.value, 'inl.rail.none');
  assert.equal(none.data?.value, '0');
  const some = missingTile(t, missingCodes([{ code: 12, prevCode: 0, gap: true }], []));
  assert.equal(some.value, '11');
  assert.equal(some.sub, '1, 2, 3, 4, 5, 6, 7, 8 …');
  assert.equal(some.data?.codes.split(',')[0], '1');
  const unknown = missingTile(t, missingCodes([], [{ kind: 'gap', codes: [] }]));
  assert.equal(unknown.value, 'inl.rail.gaps{"n":1}');
});

test('each DAC common row leads to its chart and code', () => {
  assert.deepEqual(dacTarget(tile('inl', { value: '0.4', code: '31' })), { chart: 'inl', code: 31 });
  assert.deepEqual(dacTarget(tile('dnl', { value: '-0.2', code: '32', prev: '31' })), { chart: 'dnl', code: 32 });
  assert.deepEqual(dacTarget(tile('missing', { value: '2', codes: '7,8' })), { chart: 'dnl', code: 7 });
  assert.deepEqual(dacTarget(tile('missing', { value: '0', codes: '' })), { chart: 'dnl', code: null });
  assert.deepEqual(dacTarget(tile('mono', { state: 'non-monotonic', at: '16' })), { chart: 'dnl', code: 16 });
  assert.deepEqual(dacTarget(tile('mono', { state: 'monotonic' })), { chart: 'dnl', code: null });
  assert.deepEqual(dacTarget(tile('limits', { state: 'fail', fails: '3,9', chart: 'dnl' })), { chart: 'dnl', code: 3 });
  assert.deepEqual(dacTarget(tile('limits', { state: 'pass', fails: '', chart: 'dnl' })), { chart: 'dnl', code: null });
  for (const k of ['offset', 'gain', 'lsb', 'zero', 'levels']) assert.deepEqual(dacTarget(tile(k)), { chart: 'transfer', code: null });
  assert.equal(dacTarget(tile('resolution'))?.chart, 'noise');
  assert.equal(dacTarget(tile('rms'))?.chart, 'hist');
  assert.equal(dacTarget(tile('runs'))?.chart, 'runs');
  assert.equal(dacTarget(tile('cm'))?.chart, 'pair');
  assert.equal(dacTarget(tile('readings')), null);
  for (const k of DAC_COMMON) assert.notEqual(dacTarget(tile(k)), null, k);
});

test('each ADC row leads to the histogram or the transition levels', () => {
  assert.deepEqual(adcTarget(tile('max-dnl', { code: '40' }), true), { chart: 'adc-hist', code: 40 });
  assert.deepEqual(adcTarget(tile('max-dnl', { code: '40' }), false), { chart: 'adc-trans', code: 40 });
  assert.deepEqual(adcTarget(tile('max-inl', { code: '12' }), true), { chart: 'adc-trans', code: 12 });
  assert.deepEqual(adcTarget(tile('missing', { codes: '5,6' }), true), { chart: 'adc-hist', code: 5 });
  assert.deepEqual(adcTarget(tile('lsb'), false), { chart: 'adc-trans', code: null });
  assert.deepEqual(adcTarget(tile('amplitude'), true), { chart: 'adc-hist', code: null });
});

test('a folded source is one line with the magnitudes', () => {
  const tiles = [tile('inl', { value: '-0.4123' }), tile('dnl', { value: '0.2' })];
  assert.equal(rowValue(tiles, 'inl'), -0.4123);
  assert.equal(foldText(t, 'A', rowValue(tiles, 'inl'), rowValue(tiles, 'dnl')), 'A · inl.rail.foldInl{"v":"0.41"} · inl.rail.foldDnl{"v":"0.20"}');
  assert.equal(foldText(t, 'B', null, null), 'B · inl.rail.foldInl{"v":"–"} · inl.rail.foldDnl{"v":"–"}');
});

test('the headline strip: four figures in order, the ADC log with RMS DNL for monotonic', () => {
  const mk = (k: string): RailTile => ({ k, label: k, value: k });
  const dac = ['lsb', 'mono', 'dnl', 'offset', 'missing', 'inl', 'rms'].map(mk);
  assert.deepEqual(headlineRows(dac, false).map((q) => q.k), ['inl', 'dnl', 'missing', 'mono']);
  const adc = ['input', 'rms', 'max-dnl', 'missing', 'max-inl', 'lsb'].map(mk);
  assert.deepEqual(headlineRows(adc, true).map((q) => q.k), ['max-inl', 'max-dnl', 'missing', 'rms']);
  assert.deepEqual(headlineRows([mk('dnl'), mk('lsb')], false).map((q) => q.k), ['dnl']);
});
