// U4d-2b (D38): the headline strip's meter view and its difference to a reference dataset. The meter view and collapse
// exclude each other and each is one worded undo entry; the reference is a dataset's id, kept with the strip and checked
// when read back; a tile's difference is its exact number less the reference's same figure in the tile's unit, "—" with
// the reason where the reference lacks the figure or has it in another unit; the meter's grid gives the largest type
// that fits every tile's value.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createDefaultSetup, runAnalysis } from './metrics/analyze';
import type { AnalysisResult, Setup } from './types';
import { editStrip, loadStrip, presetStrip, sanitizeStrip, type StripDoc, type StripTile } from './strip';
import { changeLabel, METER, meterLayout, unitBelow, presetFrom, saveStrip, setCollapsed, setMeter, setReference, tileDelta, tileView } from './stripView';
import { fmtDb } from './format';
import { createFftState, createFftStore, selectStrip, selectUndoLabel } from './state/store';
import { parseSession, serializeSession } from './state/session';
import { en as enView } from '../ui/i18n/fftStripView';
import { nb as nbView } from '../ui/i18n/fftStripViewNb';

function analyse(setup: Partial<Setup>, amp = 0.4, h3 = 0.004, twoTone = false): AnalysisResult {
  const n = 4096;
  const x = new Float64Array(n);
  let seed = 5;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32 - 0.5);
  for (let i = 0; i < n; i++) {
    let v = 0.01 + amp * Math.sin((2 * Math.PI * 127 * i) / n);
    if (twoTone) v += amp * Math.sin((2 * Math.PI * 167 * i) / n + 0.2);
    v += h3 * Math.sin((2 * Math.PI * 381 * i) / n) + 0.002 * Math.sin((2 * Math.PI * 254 * i) / n) + 1e-4 * rnd();
    x[i] = v;
  }
  const base = createDefaultSetup({ fs: 1e6, n, fullScale: 1, ...setup });
  return runAnalysis({ datasetName: 'tone.csv', signalLabel: 'tone', unit: 'V', time: null, samples: x, cmMonitor: null, setup: base });
}

const a = analyse({ bits: 12 });
const b = analyse({ bits: 12 }, 0.3, 0.001);
const view = (tile: StripTile, res: AnalysisResult) => tileView(res, tile, null);

describe('the difference to a reference', () => {
  it('is the exact numbers\' difference in the tile\'s unit, on every ADC preset figure', () => {
    for (const tile of presetStrip('adc').tiles) {
      const va = view(tile, a);
      const vb = view(tile, b);
      const d = tileDelta(va, vb);
      assert.ok(d && d.exact !== null && d.text, tile.fig);
      assert.equal(d.exact, (va.exact as number) - (vb.exact as number), tile.fig);
    }
    const snr = tileDelta(view({ fig: 'M-SNR' }, a), view({ fig: 'M-SNR' }, b));
    const want = (a.metrics.find((m) => m.id === 'M-SNR')?.value as number) - (b.metrics.find((m) => m.id === 'M-SNR')?.value as number);
    assert.equal(snr?.text, `${want > 0 ? '+' : ''}${fmtDb(want, 2, 'dB')}`);
  });

  it('reads as the difference of the shown values, within the last shown digit', () => {
    for (const fig of ['M-SNR', 'M-SNDR', 'M-SFDR', 'M-THD', 'M-ENOB'] as const) {
      const va = view({ fig }, a);
      const vb = view({ fig }, b);
      const d = tileDelta(va, vb);
      const shown = Number(va.main) - Number(vb.main);
      const text = Number((d?.text ?? '').replace(/[^\d.+-]/g, ''));
      assert.ok(Math.abs(text - shown) <= 0.0101, `${fig}: ${d?.text} against ${va.main} − ${vb.main}`);
    }
  });

  it('a sign on a non-zero difference, none on zero; THD in % in %, f₀ with its prefix', () => {
    const same = tileDelta(view({ fig: 'M-SNR' }, a), view({ fig: 'M-SNR' }, a));
    assert.equal(same?.text, '0.00 dB');
    const pct = tileDelta(view({ fig: 'M-THD', unit: 'pct' }, a), view({ fig: 'M-THD', unit: 'pct' }, b));
    assert.match(pct?.text ?? '', /^[+-]\d.* %$/);
    const f0 = tileDelta(view({ fig: 'M-FUND' }, a), view({ fig: 'M-FUND' }, analyse({ bits: 12, fs: 1.01e6 })));
    assert.match(f0?.text ?? '', /^-\d+(\.\d+)? (k)?Hz$/);
  });

  it('"—" with the reason where the reference lacks the figure or has it in another unit; nothing on a "—" tile', () => {
    const two = analyse({ bits: 12, twoToneMode: true } as Partial<Setup>, 0.2, 0.004, true);
    const imd = view({ fig: 'M-IMD' }, two);
    if (imd.exact !== null) {
      const d = tileDelta(imd, view({ fig: 'M-IMD' }, a));
      assert.equal(d?.text, null);
      assert.equal(d?.why?.key, 'fft.strip.why.twoTone');
    }
    assert.equal(tileDelta(view({ fig: 'M-IMD' }, a), view({ fig: 'M-IMD' }, two)), null, 'the tile shows "—": no difference');
    const noFs = analyse({ bits: null, fullScale: null } as Partial<Setup>);
    const d = tileDelta(view({ fig: 'M-FUND.level' }, a), view({ fig: 'M-FUND.level' }, noFs));
    assert.equal(d?.text, null);
    assert.deepEqual(d?.why, { key: 'fft.strip.deltaUnit', params: { unit: 'dBV' } });
    assert.equal(tileDelta(view({ fig: 'M-CYCLES' }, a), view({ fig: 'M-CYCLES' }, b)), null, 'no difference on the cycles');
  });
});

describe('the meter view and the reference are kept, one undo entry each', () => {
  const doc = (): StripDoc => setReference(setMeter(presetStrip('dac'), true), 'ds-2');

  it('meter view and collapse exclude each other', () => {
    const s = presetStrip('adc');
    assert.deepEqual(setMeter(setCollapsed(s, true), true), { ...s, meter: true });
    assert.deepEqual(setCollapsed(setMeter(s, true), true), { ...s, collapsed: true });
    assert.equal(setMeter(s, false), s, 'no change when off');
    assert.equal(setReference(s, undefined), s, 'no change without one');
    assert.deepEqual(setReference(setReference(s, 'x'), undefined), s);
  });

  it('a stored strip keeps the meter view and the reference, and names a bad one', () => {
    const p: string[] = [];
    assert.deepEqual(sanitizeStrip({ tiles: [{ fig: 'M-SNR' }], meter: true, reference: 'ds-2' }, p), { tiles: [{ fig: 'M-SNR' }], meter: true, reference: 'ds-2' });
    assert.deepEqual(p, []);
    assert.deepEqual(sanitizeStrip({ tiles: [], meter: 1, reference: 'x'.repeat(65) }, p), { tiles: [] });
    assert.deepEqual(p, ['strip.meter', 'strip.reference']);
  });

  it('its own key and the session carry them; a preset keeps them', () => {
    const map = new Map<string, string>();
    const st = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
    saveStrip(st, doc());
    assert.deepEqual(loadStrip(st), doc());
    saveStrip(st, presetStrip('adc'));
    assert.equal(map.get('ys.fft.strip.v1'), JSON.stringify({ v: 1, tiles: presetStrip('adc').tiles }), 'a plain strip is written as before');
    const state = createFftState();
    const back = parseSession(serializeSession({ ...state, history: { ...state.history, present: { ...state.history.present, strip: doc() } } }));
    assert.ok(back.ok);
    if (back.ok) assert.deepEqual(back.doc.strip, doc());
    const adc = presetFrom('adc', doc());
    assert.equal(adc.meter, true);
    assert.equal(adc.reference, 'ds-2');
  });

  it('labels, and undo walks them', () => {
    const s = presetStrip('adc');
    assert.deepEqual(changeLabel(s, setMeter(s, true)), { key: 'fft.undo.stripMeter' });
    assert.deepEqual(changeLabel(setMeter(s, true), s), { key: 'fft.undo.stripPlot' });
    assert.deepEqual(changeLabel(setReference(s, 'r'), s), { key: 'fft.undo.stripNoRef' });
    const store = createFftStore(createFftState());
    const start = selectStrip(store.getState());
    editStrip(store, (x) => setMeter(x, true), changeLabel);
    editStrip(store, (x) => setReference(x, 'ds-2'), () => ({ key: 'fft.undo.stripRef', params: { name: 'B' } }));
    assert.equal(store.getState().history.past.length, 2);
    assert.deepEqual(selectUndoLabel(store.getState()), { key: 'fft.undo.stripRef', params: { name: 'B' } });
    store.dispatch({ type: 'undo' });
    assert.equal(selectStrip(store.getState()).reference, undefined);
    store.dispatch({ type: 'undo' });
    assert.deepEqual(selectStrip(store.getState()), start);
  });

  it('the new words are there in English and Norwegian', () => {
    for (const k of ['fft.strip.meter', 'fft.strip.back', 'fft.strip.ref', 'fft.strip.vs', 'fft.strip.deltaWhy', 'fft.undo.stripMeter', 'fft.undo.stripRef'] as const) {
      assert.ok(enView[k] && nbView[k] && enView[k] !== nbView[k], k);
    }
  });
});

describe('the meter grid', () => {
  const tiles = presetStrip('dac').tiles.map((t) => view(t, a));

  it('every value fits its tile across and the tiles fit the box down, at the three window sizes', () => {
    for (const [w, h] of [[972, 760], [812, 660], [374, 560]]) {
      for (const lines of [1, 2]) {
        const { cols, font } = meterLayout(w, h, tiles, lines);
        const rows = Math.ceil(tiles.length / cols);
        const tw = (w - (cols - 1) * METER.gap) / cols - 2 * METER.padX;
        const th = (h - (rows - 1) * METER.gap) / rows;
        for (const t of tiles) {
          const num = 0.6 * [...t.main].length;
          const unit = 0.6 * METER.unit * [...t.unit].length;
          assert.ok(font * (unitBelow(t.unit) ? Math.max(num, unit) : num + unit + 0.3 * METER.unit) <= tw, `${w}×${h} ${t.tile.fig}`);
        }
        const tall = (1.1 + 1.15 * METER.unit) * font + 1.25 * Math.max(METER.min, METER.label * font) + lines * 1.3 * Math.max(METER.min, METER.sub * font) + 2 * METER.padY;
        assert.ok(tall <= th, `${w}×${h}: ${tall} > ${th}`);
        assert.ok(font >= 28, `${w}×${h}: ${font} px`);
      }
    }
  });

  it('more columns where the box is wide, the largest type winning', () => {
    assert.ok(tiles.some((t) => unitBelow(t.unit)), 'the floor unit "dBFS per bin" goes under its number');
    assert.ok(meterLayout(2000, 300, tiles, 1).cols >= 4);
    assert.equal(meterLayout(300, 2000, tiles, 1).cols, 1);
  });
});
