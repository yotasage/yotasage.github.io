// U4d-2a (D38): the headline strip's limits and collapse. Pass or fail is judged on the exact value the tile's home
// holds, not its rounded text, and equal to the limit passes for ≥ and ≤; a change of the tile's unit converts THD's and
// THD+N's limit (dB, dBc and %) and leaves any other limit "not in this unit"; a tile showing "—" shows neither; the
// limit and the collapsed flag are kept (stored strip, its key, the session) and each change is one worded undo entry.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createDefaultSetup, runAnalysis } from './metrics/analyze';
import type { AnalysisResult, Setup } from './types';
import { editStrip, loadStrip, presetStrip, sanitizeStrip, type StripDoc, type StripFigure, type StripLimit, type StripTile } from './strip';
import { changeLabel as stripLabel, convertValue, presetOf, saveStrip, defaultDir, judge, limitIn, limitText, parseLimit, presetFrom, setCollapsed, setTileLimit, setTileUnit, tileView } from './stripView';
import { createFftState, createFftStore, selectStrip, selectUndoLabel } from './state/store';
import { parseSession, serializeSession } from './state/session';
import { en as enView } from '../ui/i18n/fftStripView';
import { nb as nbView } from '../ui/i18n/fftStripViewNb';

function analyse(setup: Partial<Setup>, tones: number[] = [1]): AnalysisResult {
  const n = 4096;
  const x = new Float64Array(n);
  let seed = 11;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32 - 0.5);
  for (let i = 0; i < n; i++) {
    let v = 0.01;
    tones.forEach((a, k) => (v += 0.4 * a * Math.sin((2 * Math.PI * (127 + 40 * k) * i) / n + 0.2 * k)));
    v += 0.004 * Math.sin((2 * Math.PI * 381 * i) / n) + 0.002 * Math.sin((2 * Math.PI * 254 * i) / n) + 1e-4 * rnd();
    x[i] = v;
  }
  const base = createDefaultSetup({ fs: 1e6, n, fullScale: 1, ...setup });
  return runAnalysis({ datasetName: 'tone.csv', signalLabel: 'tone', unit: 'V', time: null, samples: x, cmMonitor: null, setup: base });
}

const r = analyse({ bits: 12 });
const at = (tile: StripTile, res = r) => tileView(res, tile, null);
const lim = (dir: StripLimit['dir'], value: number, unit: string): StripLimit => ({ dir, value, unit });
/** The next double away from `x` upwards or downwards (the smallest step either side of the limit). */
const step = (x: number, up: boolean) => {
  const b = new Float64Array([x]);
  const u = new BigInt64Array(b.buffer);
  if (x === 0) return up ? Number.MIN_VALUE : -Number.MIN_VALUE;
  u[0] += (x > 0) === up ? 1n : -1n;
  return b[0];
};

const FIGS: StripFigure[] = ['M-SNR', 'M-SNDR', 'M-ENOB', 'M-SFDR', 'M-THD', 'M-THDN', 'M-NF', 'M-FUND', 'M-FUND.level', 'H-2', 'H-3', 'M-STAT.rms', 'M-NINT'];

describe('pass or fail at the limit', () => {
  it('equal to the limit passes for ≥ and ≤; the next number either side fails on its side', () => {
    for (const fig of FIGS) {
      const v = at({ fig });
      assert.ok(v.exact !== null && v.limitUnit !== null, `${fig} takes a limit`);
      const x = v.exact as number;
      const u = v.limitUnit as string;
      const verdict = (l: StripLimit) => at({ fig, limit: l }).limit?.verdict;
      assert.equal(verdict(lim('ge', x, u)), 'pass', `${fig} ≥ itself`);
      assert.equal(verdict(lim('le', x, u)), 'pass', `${fig} ≤ itself`);
      assert.equal(verdict(lim('ge', step(x, true), u)), 'fail', `${fig} ≥ just above`);
      assert.equal(verdict(lim('le', step(x, true), u)), 'pass', `${fig} ≤ just above`);
      assert.equal(verdict(lim('ge', step(x, false), u)), 'pass', `${fig} ≥ just below`);
      assert.equal(verdict(lim('le', step(x, false), u)), 'fail', `${fig} ≤ just below`);
    }
  });

  it('is judged on the exact value, not the rounded text the tile shows', () => {
    let differ = 0;
    for (const fig of ['M-SNR', 'M-SNDR', 'M-SFDR', 'M-THD', 'H-2'] as StripFigure[]) {
      const v = at({ fig });
      const shown = Number(v.main);
      const x = v.exact as number;
      if (shown !== x) differ++;
      assert.equal(at({ fig, limit: lim('ge', shown, v.limitUnit as string) }).limit?.verdict, x >= shown ? 'pass' : 'fail', fig);
      assert.equal(at({ fig, limit: lim('le', shown, v.limitUnit as string) }).limit?.verdict, x <= shown ? 'pass' : 'fail', fig);
    }
    assert.ok(differ > 0, 'some shown value is rounded');
  });

  it('THD in %: the limit typed in % is judged on the row\'s exact dB turned into %', () => {
    const v = at({ fig: 'M-THD', unit: 'pct' });
    assert.equal(v.limitUnit, '%');
    const x = v.exact as number;
    assert.ok(Math.abs(x - Number(v.main)) / x < 0.01, `${x} near the shown ${v.main} %`);
    assert.equal(at({ fig: 'M-THD', unit: 'pct', limit: lim('le', x, '%') }).limit?.verdict, 'pass');
    assert.equal(at({ fig: 'M-THD', unit: 'pct', limit: lim('ge', x, '%') }).limit?.verdict, 'pass');
    assert.equal(at({ fig: 'M-THD', unit: 'pct', limit: lim('le', step(x, false), '%') }).limit?.verdict, 'fail');
  });

  it('a tile showing "—" shows neither pass nor fail, and the band, cycles and statistics pair take no limit', () => {
    const imd = at({ fig: 'M-IMD', limit: lim('le', -60, 'dBc') });
    assert.equal(imd.value, null);
    assert.equal(imd.limit, null);
    for (const fig of ['C-POWER', 'C-SNR', 'M-CYCLES', 'M-STAT'] as StripFigure[]) assert.equal(at({ fig }).limitUnit, null, fig);
    const two = analyse({ twoToneMode: true }, [1, 1]);
    const v = at({ fig: 'M-IMD', limit: lim('le', 0, 'dBc') }, two);
    assert.ok(v.value !== null && v.limit !== null && v.limit.part === 'IMD3', 'IMD3 of the pair');
  });
});

describe('units', () => {
  it('THD and THD+N convert between dBc, dB and % (the direction turns with the sign of THD\'s dB)', () => {
    assert.deepEqual(limitIn('M-THD', lim('le', -60, 'dBc'), '%'), lim('le', 0.1, '%'));
    assert.deepEqual(limitIn('M-THD', lim('le', -60, 'dBc'), 'dB'), lim('ge', 60, 'dB'));
    assert.deepEqual(limitIn('M-THD', lim('ge', 60, 'dB'), '%'), lim('le', 0.1, '%'));
    assert.deepEqual(limitIn('M-THDN', lim('le', 1, '%'), 'dB'), lim('le', -40, 'dB'));
    assert.equal(convertValue('M-THD', 0, '%', 'dBc'), null);
    assert.equal(limitIn('M-SNR', lim('ge', 70, 'dB'), '%'), null);
    assert.equal(judge('M-FUND.level', -1, 'dBV', lim('ge', -3, 'dBFS')), 'na');
  });

  it('a change of the tile\'s unit converts its limit: same verdict, the limit read in the new unit', () => {
    const s0: StripDoc = { tiles: [{ fig: 'M-THD', limit: lim('le', -60, 'dBc') }] };
    const v0 = at(s0.tiles[0]);
    const s1 = setTileUnit(s0, 0, 'pct');
    assert.deepEqual(s1.tiles[0], { fig: 'M-THD', unit: 'pct', limit: lim('le', -60, 'dBc') }, 'the limit kept as set');
    const v1 = at(s1.tiles[0]);
    assert.equal(v1.limit?.text, '≤ 0.1 %');
    assert.equal(v1.limit?.verdict, v0.limit?.verdict);
    assert.equal(v0.limit?.text, '≤ -60 dBc');
  });

  it('a limit in a unit the tile no longer has says it does not apply (dBFS set, then no full scale: dBV)', () => {
    const tile: StripTile = { fig: 'M-FUND.level', limit: lim('ge', -3, 'dBFS') };
    assert.equal(at(tile).limit?.verdict, 'pass');
    const v = at(tile, analyse({ fullScale: null }));
    assert.equal(v.limitUnit, 'dBV');
    assert.deepEqual(v.limit, { verdict: 'na', text: '≥ -3 dBFS', part: null });
  });

  it('typed values: the dB family and % as plain numbers, prefixed units with their SI prefix', () => {
    assert.equal(parseLimit('-80', 'dBc'), -80);
    assert.equal(parseLimit('−80 dBc', 'dBc'), -80);
    assert.equal(parseLimit('0,5', '%'), 0.5);
    assert.equal(parseLimit('0.5 %', '%'), 0.5);
    assert.equal(parseLimit('21.4 MHz', 'Hz'), 21.4e6);
    assert.equal(parseLimit('21.4M', 'Hz'), 21.4e6);
    assert.ok(Math.abs((parseLimit('10 fJ/step', 'J/step') as number) / 10e-15 - 1) < 1e-12);
    assert.equal(parseLimit('1 mVrms', 'Vrms'), 1e-3);
    assert.equal(parseLimit('5k', 'dB'), null);
    assert.equal(parseLimit('abc', 'dB'), null);
    assert.equal(parseLimit('', 'dB'), null);
    assert.equal(parseLimit('1 048 576 Hz', 'Hz'), 1048576);
    assert.equal(parseLimit('-108.5 dBFS per bin', 'dBFS per bin'), -108.5);
    assert.equal(parseLimit('3 x', 'Hz'), null);
    assert.equal(parseLimit(String(0.1 + 0.2), 'dB'), 0.1 + 0.2, 'a number typed in full is that number');
  });

  it('the sensible side first: SNR, SINAD, ENOB, SFDR ≥; THD, THD+N, the floor ≤ (THD in positive dB ≥)', () => {
    for (const f of ['M-SNR', 'M-SNDR', 'M-ENOB', 'M-SFDR', 'M-FOMS', 'M-IP3'] as StripFigure[]) assert.equal(defaultDir(f, 'dB'), 'ge', f);
    for (const f of ['M-THDN', 'M-NF', 'H-2', 'H-3', 'M-IMD', 'M-FOMW'] as StripFigure[]) assert.equal(defaultDir(f, 'dB'), 'le', f);
    assert.equal(defaultDir('M-THD', 'dBc'), 'le');
    assert.equal(defaultDir('M-THD', '%'), 'le');
    assert.equal(defaultDir('M-THD', 'dB'), 'ge');
  });

  it('a limit reads as typed: "≥ 80 dBc", "≤ 0.01 %", "≥ 21.4 MHz"', () => {
    assert.equal(limitText(lim('ge', 80, 'dBc')), '≥ 80 dBc');
    assert.equal(limitText(lim('le', 0.01, '%')), '≤ 0.01 %');
    assert.equal(limitText(lim('ge', 21.4e6, 'Hz')), '≥ 21.4 MHz');
    assert.equal(limitText(lim('le', 11.5, 'bits')), '≤ 11.5 bits');
  });
});

describe('kept, and one undo entry each', () => {
  const custom = (): StripDoc => setCollapsed(setTileLimit(presetStrip('adc'), 0, lim('ge', 70, 'dB')), true);

  it('a stored strip keeps its limits and collapsed flag, and loses only a bad limit', () => {
    const p: string[] = [];
    const s = sanitizeStrip({ tiles: [{ fig: 'M-SNR', limit: lim('ge', 70, 'dB') }, { fig: 'M-THD', limit: { dir: 'gt', value: 1, unit: 'dB' } }, { fig: 'M-NF', limit: { dir: 'le', value: 'x', unit: 'dB' } }], collapsed: true }, p);
    assert.deepEqual(s, { tiles: [{ fig: 'M-SNR', limit: lim('ge', 70, 'dB') }, { fig: 'M-THD' }, { fig: 'M-NF' }], collapsed: true });
    assert.deepEqual(p, ['strip.tiles']);
    const p2: string[] = [];
    assert.deepEqual(sanitizeStrip({ tiles: [], collapsed: 'yes' }, p2), { tiles: [] });
    assert.deepEqual(p2, ['strip.collapsed']);
  });

  it('its own key and the session carry the limits and the collapsed flag', () => {
    const map = new Map<string, string>();
    const st = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
    saveStrip(st, custom());
    assert.deepEqual(loadStrip(st), custom());
    const state = createFftState();
    const back = parseSession(serializeSession({ ...state, history: { ...state.history, present: { ...state.history.present, strip: custom() } } }));
    assert.ok(back.ok);
    if (back.ok) assert.deepEqual(back.doc.strip, custom());
  });

  it('a limit does not make the preset Custom, and a preset keeps the limits of the figures it shares', () => {
    const s = setTileLimit(presetStrip('adc'), 4, lim('le', -70, 'dBc'));
    assert.equal(presetOf(s), 'adc');
    const audio = presetFrom('audio', s);
    assert.deepEqual(audio.tiles.find((t) => t.fig === 'M-THD')?.limit, lim('le', -70, 'dBc'));
    assert.equal(audio.tiles.filter((t) => t.limit).length, 1);
  });

  it('labels: a limit set or removed, collapse and show', () => {
    const s = presetStrip('adc');
    const l = setTileLimit(s, 3, lim('ge', 80, 'dBc'));
    assert.deepEqual(stripLabel(s, l), { key: 'fft.undo.stripLimit', params: { fig: 'M-SFDR', limit: '≥ 80 dBc' } });
    assert.deepEqual(stripLabel(l, setTileLimit(l, 3, undefined)), { key: 'fft.undo.stripNoLimit', params: { fig: 'M-SFDR' } });
    assert.deepEqual(stripLabel(s, setCollapsed(s, true)), { key: 'fft.undo.stripCollapse' });
    assert.deepEqual(stripLabel(setCollapsed(s, true), s), { key: 'fft.undo.stripExpand' });
    assert.equal(setTileLimit(s, 0, undefined), s, 'no change without a limit');
    assert.equal(setCollapsed(s, false), s, 'no change when shown');
    assert.equal(setTileLimit({ tiles: [{ fig: 'C-SNR' }] }, 0, lim('ge', 1, 'dB')).tiles[0].limit, undefined, 'no limit on the band');
  });

  it('each change is one undo entry; undo and redo walk them', () => {
    const store = createFftStore(createFftState());
    const start = selectStrip(store.getState());
    editStrip(store, (s) => setTileLimit(s, 0, lim('ge', 70, 'dB')), stripLabel);
    editStrip(store, (s) => setTileLimit(s, 0, lim('ge', 70, 'dB')), stripLabel);
    editStrip(store, (s) => setCollapsed(s, true), stripLabel);
    assert.equal(store.getState().history.past.length, 2);
    assert.deepEqual(selectUndoLabel(store.getState()), { key: 'fft.undo.stripCollapse' });
    store.dispatch({ type: 'undo' });
    assert.equal(selectStrip(store.getState()).collapsed, undefined);
    assert.deepEqual(selectUndoLabel(store.getState()), { key: 'fft.undo.stripLimit', params: { fig: 'M-SNR', limit: '≥ 70 dB' } });
    store.dispatch({ type: 'undo' });
    assert.deepEqual(selectStrip(store.getState()), start);
    store.dispatch({ type: 'redo' });
    store.dispatch({ type: 'redo' });
    assert.deepEqual(selectStrip(store.getState()), custom());
  });

  it('the new words are there in English and Norwegian', () => {
    for (const k of ['fft.strip.pass', 'fft.strip.fail', 'fft.strip.limitNa', 'fft.strip.collapse', 'fft.strip.expand', 'fft.undo.stripLimit', 'fft.undo.stripCollapse'] as const) {
      assert.ok(enView[k] && nbView[k] && enView[k] !== nbView[k], k);
    }
  });
});
