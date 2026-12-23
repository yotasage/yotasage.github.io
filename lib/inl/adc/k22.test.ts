// K22 (docs/inl-dnl/notes-K22.md): the ADC tests on the page: the limits' verdict, the offset, gain, hysteresis and
// fitted sine rows with their reasons (BL402, BL403, BL443–BL445), the notes as warnings (BL405), the code range's view
// (BL406), a headline limit in the input's own unit (BL442), and a log whose test fails keeping its mode with every
// request shown as a wait (BL712).
import assert from 'node:assert/strict';
import test from 'node:test';
import { analyseHistogram } from './histogram';
import { analyseStepped } from './stepped';
import { adcLevels, rampCodes, sineCodes, steppedAdc } from './synth';
import { DEFAULT_ADC_SETTINGS, type AdcResult, type AdcSettings } from './types';
import { checkAdcLimits } from './limits';
import type { Limits } from '../limits';
import { adcChartData, adcLayout } from '../chart/adc';
import { codesOfView, goodRange, rangeView } from '../chart/adcRange';
import { goodLimit, type HeadWords } from '../headline/config';
import { inUnit, unitPower } from '../headline/ownUnit';
import { tileView, type HeadRows } from '../headline/view';
import { inlWaits } from '../waits';
import type { InlClient } from '../worker/client';
import type { LogInfo } from '../worker/protocol';
import { adcTiles, adcWarnings, type AdcTile } from '../../../components/Inl/adcTiles';
import { NO_ADC, runAdc, type AdcState } from '../../../components/Inl/adcRuns';
import type { AdcShown } from '../../../components/Inl/adcView';
import type { InlEditState } from '../../../components/Inl/useInlSession';
import { parseIn } from '../../../components/Inl/stageOps';
import { TRANSLATIONS, type Locale } from '../../ui/translations';

const words = (loc: Locale): HeadWords => (k, v) => {
  const raw = (TRANSLATIONS[loc] as Record<string, string>)[k] ?? k;
  return v ? raw.replace(/\{(\w+)\}/g, (m, n: string) => (n in v ? String(v[n]) : m)) : raw;
};
const T = words('en');
const S = (o: Partial<AdcSettings> = {}): AdcSettings => ({ ...DEFAULT_ADC_SETTINGS, ...o });
const shown = (result: AdcResult, unit: string, limits?: Limits): AdcShown => ({ id: 'adc', name: 'ADC', colour: '#000', state: {} as AdcShown['state'], result, unit, line: 'terminal', k: 1.96, limits });
const levels = adcLevels({ bits: 6, seed: 5, dnlSigma: 0.05, missing: [20, 41] });
const st = steppedAdc(levels, { fromLsb: -1, toLsb: 64, stepLsb: 0.1, perStep: 30, noiseLsb: 0.3, seed: 8, lsbV: 0.01, zeroV: 0 });
const stepped = (o: Partial<AdcSettings> = {}) => analyseStepped(st.input, (i) => st.codes[i], null, S({ mode: 'stepped', ...o }));
const sineData = sineCodes(levels, { n: 200_000, amplitudeLsb: 33, centreLsb: 31.5, seed: 7 });
const sine = (o: Partial<AdcSettings> = {}) => analyseHistogram(sineData, null, S({ input: 'sine', ...o }));
const rampData = rampCodes(levels, { n: 100_000, fromLsb: -1, toLsb: 64, seed: 6 });
const ramp = (o: Partial<AdcSettings> = {}) => analyseHistogram(rampData, null, S({ input: 'ramp', ...o }));
const by = (tiles: AdcTile[], k: string) => tiles.find((q) => q.k === k);
const isWords = (s?: string) => !!s && !/\binl\.|\{\w+\}/.test(s);

test('BL443: the verdict row is checkAdcLimits, in words, and undecided says why', () => {
  for (const [r, unit] of [[sine(), 'LSB'], [stepped(), 'V']] as const) {
    for (const limits of [{ inl: 0.5, dnl: 0.5 }, { inl: 5, dnl: 5 }, { inl: null, dnl: 5 }] as Limits[]) {
      const chk = checkAdcLimits(r, 'terminal', limits)!;
      const q = by(adcTiles(T, shown(r, unit, limits)), 'limits')!;
      assert.equal(q.data!.state, chk.pass === null ? 'open' : chk.pass ? 'pass' : 'fail');
      assert.equal(q.data!.fails, chk.failCodes.join(','));
      assert.equal(q.data!['inl-fails'], limits.inl === null ? '' : String(chk.inlFails));
      assert.equal(q.data!['dnl-fails'], String(chk.dnlFails));
      assert.ok(isWords(q.label) && isWords(q.value) && isWords(q.title), `${q.label} ${q.value} ${q.title}`);
    }
  }
  assert.equal(by(adcTiles(T, shown(sine(), 'LSB', { inl: null, dnl: null })), 'limits'), undefined, 'no limit, no row');
  // A limit in volts needs the input typed.
  const volts: Limits = { inl: 0.05, dnl: null, inlForm: { unit: 'v' } };
  const open = by(adcTiles(T, shown(sine(), 'LSB', volts)), 'limits')!;
  assert.equal(open.data!.state, 'open');
  assert.equal(open.data!.why, 'limit-volts');
  assert.equal(open.value, '–');
  assert.ok(isWords(open.sub));
  const typed = by(adcTiles(T, shown(sine({ sine: { amplitude: 0.33, centre: null, u: null } }), 'LSB', volts)), 'limits')!;
  assert.equal(typed.data!.state, 'pass');
  // INL fails, DNL without a verdict (undecided) is blank, so no tile claims a pass.
  const both: Limits = { ...volts, dnl: 0.01 };
  const q = by(adcTiles(T, shown(sine(), 'LSB', both)), 'limits')!;
  assert.equal(q.data!.state, 'fail');
  assert.equal(q.data!['inl-fails'], '');
});

test('BL402, BL444, BL445: offset, gain, LSB rows are the engine’s numbers, else a reason in words', () => {
  const a = shown(stepped(), 'V');
  assert.equal(by(adcTiles(T, a), 'offset')!.data!.why, 'offset-range');
  const r = stepped({ rangeLow: 0, fullScale: 0.64 });
  const tiles = adcTiles(T, shown(r, 'V'));
  const o = r.transitions.offset;
  assert.equal(o.kind, 'offset');
  if (o.kind === 'offset') {
    const q = by(tiles, 'offset')!;
    assert.equal(q.data!.value, String(o.terminal.offsetLsb));
    assert.equal(q.data!.pct, String(o.terminal.pctFs));
    assert.match(q.sub!, /% FS · .*from the range’s start at 0 V/);
    assert.ok(q.title!.includes(o.terminal.g.toFixed(6)));
  }
  const g = by(tiles, 'gain')!;
  assert.equal(g.data!['fs-from'], 'typed');
  assert.match(g.sub!, /against 0\.64 V full scale, typed$/);
  // A histogram: nothing typed → today's rows; the amplitude typed → gain and LSB; the centre and the range → offset.
  const plain = adcTiles(T, shown(sine(), 'LSB'));
  assert.equal(by(plain, 'gain')!.data!.why, 'gain-hist');
  assert.equal(by(plain, 'lsb'), undefined);
  assert.equal(by(plain, 'sine-offset'), undefined);
  assert.equal(by(plain, 'offset')!.data!.value, String(sine().histogram!.sine!.offsetLsb));
  const known = sine({ sine: { amplitude: 0.33, centre: null, u: null }, rangeLow: 0, fullScale: 0.64 });
  const kt = adcTiles(T, shown(known, 'LSB'), 10);
  assert.equal(by(kt, 'lsb')!.data!.value, String(known.histogram!.known!.terminal.lsb));
  assert.ok(Math.abs(Number(by(kt, 'lsb')!.data!.value) - 0.01) < 2e-4, by(kt, 'lsb')!.data!.value);
  assert.equal(by(kt, 'offset')!.data!.why, 'offset-centre');
  assert.equal(by(kt, 'sine-offset')!.data!.value, String(known.histogram!.sine!.offsetLsb));
  assert.equal(by(kt, 'pick')!.data!.v, String(known.histogram!.known!.t[10]));
  assert.match(by(kt, 'pick')!.sub!, /from the sine’s centre/);
  const rk = ramp({ ramp: { from: -0.01, to: 0.64, u: null }, rangeLow: 0, fullScale: 0.64 });
  const rt = adcTiles(T, shown(rk, 'LSB'));
  assert.equal(rk.transitions.offset.kind, 'offset');
  assert.ok(Math.abs(Number(by(rt, 'offset')!.data!.value)) < 0.6);
});

test('BL402, BL403: the fitted sine and the hysteresis, or why not, in both languages', () => {
  for (const loc of ['en', 'nb'] as const) {
    const t = words(loc);
    const h = by(adcTiles(t, shown(stepped(), 'V')), 'hysteresis')!;
    assert.equal(h.data!.why, 'hyst-one-way');
    assert.ok(isWords(h.sub));
    const f = sine({ sineFit: true });
    const q = by(adcTiles(t, shown(f, 'LSB')), 'fit')!;
    assert.ok(isWords(q.sub));
    const fit = f.histogram!.fit!;
    if (fit.kind === 'fit') assert.equal(q.data!.value, String(fit.amplitudeLsb));
    else assert.equal(q.data!.why, fit.why.key);
  }
  assert.equal(by(adcTiles(T, shown(sine(), 'LSB')), 'fit'), undefined, 'not asked for: no row');
});

test('BL405: each note is one warning with its code, in short and in full', () => {
  const a = shown(stepped(), 'V');
  const w = adcWarnings(T, [a]);
  assert.deepEqual(w.map((q) => q.note), a.result!.notes.map((n) => n.key));
  const m = w.find((q) => q.note === 'adc-missing')!;
  assert.equal(m.text, `ADC: missing codes: ${a.result!.transitions.missing.length}`);
  assert.equal(m.pick!.code, a.result!.transitions.missing[0]);
  assert.ok(m.full!.length > m.text.length);
  for (const q of adcWarnings(words('nb'), [a, shown(sine({ bits: 8 }), 'LSB')])) assert.ok(isWords(q.text) && isWords(q.full), q.text);
});

test('BL406: a code range is a view that shows just those codes, every code the fitted view', () => {
  for (const [r, kind] of [[sine(), 'hist'], [stepped(), 'trans']] as const) {
    const d = adcChartData(r, 'terminal', 1.96);
    const v = rangeView(kind, d, 10, 20);
    assert.deepEqual(codesOfView(kind, d, v), [10, 20]);
    const L = adcLayout(kind, 800, 400, d, v);
    const inside = Math.max(...Array.from((kind === 'hist' ? d.counts! : d.dnl).subarray(10, 21)));
    assert.ok(L.y1 >= inside);
    assert.deepEqual(rangeView(kind, d, 0, 63), { panels: {} });
    assert.deepEqual(codesOfView(kind, d, null), [0, 63]);
  }
  const d = adcChartData(sine(), 'terminal', 1.96);
  assert.ok(goodRange(d, 0, 1) && !goodRange(d, 5, 5) && !goodRange(d, -1, 5) && !goodRange(d, 3, 64) && !goodRange(d, 1.5, 4) && !goodRange(d, NaN, 4));
});

test('BL442: a headline limit on the LSB in the input’s own unit', () => {
  assert.equal(unitPower('mV', 'V'), -3);
  assert.equal(inUnit(10, 'mV', 'V'), 0.01);
  assert.equal(inUnit(0.012, 'A', 'mA'), 12);
  assert.equal(inUnit(1, 'A', 'V'), null);
  assert.equal(inUnit(1, '', 'V'), 1);
  assert.deepEqual(goodLimit('lsb', { hi: 12, unit: 'v', own: 'mA' }), { hi: 12, unit: 'v', own: 'mA' });
  assert.deepEqual(goodLimit('lsb', { hi: 12, unit: 'v', own: 'V' }), { hi: 12, unit: 'v' });
  for (const own of [3, 'x'.repeat(17), 'a\nb']) assert.equal(goodLimit('lsb', { hi: 12, unit: 'v', own }), undefined);
  assert.equal(goodLimit('rms', { hi: 1, unit: 'lsb', own: 'mV' }), undefined);
  const rows = (unit: string, scale: number): HeadRows => ({ kind: 'adc', limits: { inl: null, dnl: null }, tiles: [{ k: 'lsb', label: 'LSB', value: `${0.01 * scale} ${unit}`, data: { value: String(0.01 * scale), unit } }] });
  const view = (r: HeadRows, limit: { hi: number; own?: string }) => tileView(T, r, { fig: 'lsb', limit: { ...limit, unit: 'v' } });
  assert.equal(view(rows('mV', 1000), { hi: 0.012 }).state, 'pass', '10 mV against 0.012 V');
  assert.equal(view(rows('mV', 1000), { hi: 0.009 }).state, 'fail');
  const mA = view(rows('mA', 1000), { hi: 12, own: 'mA' });
  assert.equal(mA.state, 'pass');
  assert.equal(mA.limitShort, '≤ 12 mA');
  const cross = view(rows('mA', 1000), { hi: 0.012 });
  assert.equal(cross.state, null, 'mA is not compared with V');
  assert.match(cross.limit!, /not checked: a value in mA against a limit in V/);
  assert.equal(parseIn('640 mA', 'mA'), 640);
  assert.equal(parseIn('12 mA', 'A'), 0.012);
  assert.equal(parseIn('10 mV', 'V'), 0.01);
});

test('BL712 and a failing setting: every request is a wait, and the log keeps its mode', async () => {
  const log = { id: 'log:A', name: 'A', parts: ['p'] } as unknown as LogInfo;
  const edit = { names: {}, selections: {}, links: {}, adc: { 'log:A': { mode: null, input: null, more: { bits: 2 } } } } as unknown as InlEditState;
  const seen: string[] = [];
  const client = {
    adc: (_id: string, req: { bits?: number }) => {
      seen.push(...inlWaits.list().map((w) => w.what.kind));
      return { result: req.bits ? Promise.reject(new Error('no')) : Promise.resolve({ detected: { mode: 'adc-histogram' } }) };
    },
  } as unknown as InlClient;
  let s: AdcState = await runAdc(client, edit, [log], NO_ADC);
  assert.equal(s.logs['log:A'].mode, 'adc-histogram');
  assert.equal(s.logs['log:A'].error, 'no');
  assert.deepEqual(s.ids, ['log:A']);
  s = await runAdc(client, edit, [log], s);
  assert.equal(s.logs['log:A'].mode, 'adc-histogram', 'and again after a second failure');
  assert.deepEqual(seen, ['adcLook', 'adcLook', 'adc']);
  assert.equal(inlWaits.list().length, 0);
  assert.deepEqual((await runAdc(client, edit, [log], s, [], () => false)).ids, [], 'a superseded run asks nothing');
});
