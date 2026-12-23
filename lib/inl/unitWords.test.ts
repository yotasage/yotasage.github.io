/** K24b (BL297): a ratio's words, and the unit through the engine. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ratioItems, ratioText, unitT } from './unitWords';

test('volts become a ratio, with their prefixes, once', () => {
  const pairs: Array<[string, string]> = [
    ['96.1762 mV', '96.1762 mV/V'], ['−3.0299 V', '−3.0299 V/V'], ['Level (V)', 'Level (V/V)'], ['Level (mV)', 'Level (mV/V)'],
    ['g(t) (µV per code)', 'g(t) (µV/V per code)'], ['267 → 113 µV RMS, 648 → 376 µV largest', '267 → 113 µV/V RMS, 648 → 376 µV/V largest'],
    ['Slope (V/s)', 'Slope (V/V per s)'], ['σ = 41.2 µV + 79.6 ppm · |V|', 'σ = 41.2 µV/V + 79.6 ppm · |V|'],
    ['ratio (V ÷ Vref)', 'ratio (V ÷ Vref)'], ['difference (V − Vref)', 'difference (V − Vref)'], ['0.12 LSB', '0.12 LSB'], ['5 Volts', '5 Volts'], ['Full scale (V)', 'Full scale (V/V)'],
  ];
  for (const [a, b] of pairs) {
    assert.equal(ratioText(a), b);
    assert.equal(ratioText(b), b, `${b} twice`);
  }
});

test('volts keep their words', () => {
  const t = (k: string) => `${k} (V)`;
  assert.equal(unitT(t, undefined), t);
  assert.equal(unitT(t, 'V/V')('Level'), 'Level (V/V)');
  const items = [{ k: 'text', text: '3 mV' }, { k: 'rect' }];
  assert.equal(ratioItems(items), items);
  assert.deepEqual(ratioItems(items, true), [{ k: 'text', text: '3 mV/V' }, { k: 'rect' }]);
});
