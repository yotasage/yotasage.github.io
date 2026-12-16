// U7g (BL324): a two-tone record's results rail and headline strip list f₁, f₂, the IMD products and IP3, never a
// harmonic counted from one tone of the pair (on the Two-Tone example 11.8 MHz, whose H2…H10 land on noise or on
// other products), every tile shows its row's value (D35), and the untouched ADC strip follows two-tone mode.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { analyzeDataset } from './metrics/analyze';
import { generateBuiltinPreset } from './data/presetGen';
import { defaultSetupFor, defaultSignalFor, metaOf } from './state/doc';
import { PRESET_TILES, stripForTwoTone, type StripDoc } from './strip';
import { presetOf, tileName, tileView } from './stripView';
import { metricText, type Words } from './resultsWords';
import { tonePair } from './tonePair';
import { en as stripEn } from '../ui/i18n/fftStrip';
import { nb as stripNb } from '../ui/i18n/fftStripNb';
import { en as viewEn } from '../ui/i18n/fftStripView';
import { nb as viewNb } from '../ui/i18n/fftStripViewNb';
import { en as resultsEn } from '../ui/i18n/fftResults';
import { nb as resultsNb } from '../ui/i18n/fftResultsNb';

const words = (...d: Record<string, string>[]): Words =>
  ((k: string, p?: Record<string, unknown>) => {
    let s = d.find((x) => k in x)?.[k] ?? k;
    for (const [n, v] of Object.entries(p ?? {})) s = s.split(`{${n}}`).join(String(v));
    return s;
  }) as Words;

describe('the Two-Tone example\'s rail and strip (U7g)', () => {
  const ds = generateBuiltinPreset('two-tone');
  const meta = metaOf(ds, 'file');
  const setup = defaultSetupFor(meta);
  const r = analyzeDataset(ds, defaultSignalFor(meta), setup);
  const pair = tonePair(r);
  const ids = r.metrics.map((m) => m.id);

  it('lists f₁, f₂, IMD3 / IMD2 with the four products and OIP3 / IIP3, and no harmonic row', () => {
    assert.ok(pair);
    assert.ok(r.tone.refinedFreqHz > 11.8e6 && r.tone.refinedFreqHz < 11.81e6, `the stronger tone ${r.tone.refinedFreqHz}`);
    for (const id of ['M-FUND', 'M-FUND2', 'M-IMD', 'M-IP3', 'M-SFDR']) assert.ok(ids.includes(id), `${id} in ${ids.join(' ')}`);
    for (const id of ['M-THD', 'M-HD2', 'M-SFDR-NH']) assert.ok(!ids.includes(id), `${id} left out`);
    assert.equal(ids.indexOf('M-FUND2'), ids.indexOf('M-FUND') + 1);
    const f2 = r.metrics.find((m) => m.id === 'M-FUND2')!;
    assert.equal(f2.value, pair.f2.refinedFreqHz);
    assert.equal(metricText(f2, words(resultsEn)).label, 'Upper tone (f₂)');
    assert.equal(metricText(f2, words(resultsNb)).label, 'Øvre tone (f₂)');
    const imd = r.metrics.find((m) => m.id === 'M-IMD')!;
    for (const p of ['2f₁ − f₂', '2f₂ − f₁', 'f₂ − f₁', 'f₁ + f₂']) assert.ok(imd.secondary?.includes(p), `${p} in "${imd.secondary}"`);
    assert.ok(/^2f₁ − f₂ -73\.4 · 2f₂ − f₁ -73\.5/.test(imd.secondary ?? ''), imd.secondary ?? '');
  });

  it('no row, sub-line or convention counts a harmonic from either tone', () => {
    for (const m of r.metrics) {
      // SNR's convention names the bins the engine leaves out of the noise; that is no figure (BL328).
      const text = `${m.label} ${m.formatted} ${m.secondary ?? ''} ${m.id === 'M-SNR' ? '' : m.convention}`;
      assert.ok(!/\bH\d+\b|HD\d|THD \(/.test(text), `${m.id}: ${text}`);
    }
    const sfdr = r.metrics.find((m) => m.id === 'M-SFDR')!;
    assert.equal(sfdr.convention, 'worst:non-harm');
    assert.match(sfdr.secondary ?? '', /@ 34\.83 MHz \(Spur\)$/);
  });

  it('the untouched ADC strip becomes the two-tone preset; every tile is its row\'s value, named f₁ and f₂', () => {
    const adc: StripDoc = { tiles: PRESET_TILES.adc.map((t) => ({ ...t })) };
    const s = stripForTwoTone(adc, false, true);
    assert.equal(presetOf(s), 'twotone');
    assert.deepEqual(stripForTwoTone(s, true, false).tiles, adc.tiles);
    assert.equal(stripForTwoTone(adc, true, true), adc);
    // A strip the visitor made stays theirs, so does one with a limit.
    const custom: StripDoc = { tiles: [{ fig: 'M-SNR' }] };
    assert.equal(stripForTwoTone(custom, false, true), custom);
    const limited: StripDoc = { tiles: adc.tiles.map((t, i) => (i ? t : { ...t, limit: { dir: 'ge', value: 60, unit: 'dB' } })) };
    assert.equal(stripForTwoTone(limited, false, true), limited);
    for (const [w, d] of [[words(stripEn, viewEn, resultsEn), 'EN'], [words(stripNb, viewNb, resultsNb), 'NB']] as const) {
      for (const tile of s.tiles) {
        const v = tileView(r, tile, null, w);
        const x = metricText(r.metrics.find((m) => m.id === tile.fig)!, w);
        assert.equal(v.value, x.unit ? `${x.formatted} ${x.unit}` : x.formatted, `${d} ${tile.fig}`);
      }
    }
    assert.deepEqual(s.tiles.slice(0, 2).map((t) => tileName(words(stripEn), t.fig, r)), ['f₁', 'f₂']);
    assert.deepEqual(s.tiles.slice(0, 2).map((t) => tileName(words(stripNb), t.fig, r)), ['f₁', 'f₂']);
  });

  it('a harmonic tile kept on a two-tone record says why it has no value', () => {
    for (const fig of ['M-THD', 'H-2', 'H-3', 'M-SFDR-NH'] as const) {
      const v = tileView(r, { fig }, null);
      assert.equal(v.value, null, fig);
      assert.equal(v.why?.key, 'fft.strip.why.twoToneHarm', fig);
    }
    assert.equal(tileView(r, { fig: 'M-SFDR' }, null).sub?.key, 'fft.strip.sub.spurAt');
  });

  it('a one-tone record keeps THD, HD2 / HD3 and the worst non-harmonic spur, and no f₂', () => {
    const one = analyzeDataset(ds, defaultSignalFor(meta), { ...setup, twoToneMode: false });
    const oneIds = one.metrics.map((m) => m.id);
    for (const id of ['M-THD', 'M-HD2', 'M-SFDR-NH']) assert.ok(oneIds.includes(id), id);
    assert.ok(!oneIds.includes('M-FUND2'));
    assert.equal(tileView(one, { fig: 'M-FUND2' }, null).why?.key, 'fft.strip.why.twoTone');
  });
});
