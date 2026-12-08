// D19: the number fields' parser (SI prefixes, exponents, units, digit groups, decimal commas); E38: saved presets
// through the same checks as the #s= link, with the fields that could not be used named.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { FFT_N } from '../../dsp/limits';
import { PRESET_STORAGE_KEY, loadSavedPresets, parseSiNumber, saveUserPreset, sanitizePreset } from './settings';

describe('parseSiNumber', () => {
  it('reads prefixes, exponents, units and digit groups', () => {
    const cases: [string, number][] = [
      ['50M', 50e6],
      ['50e6', 50e6],
      ['1.25 GS/s', 1.25e9],
      ['12.5k', 12.5e3],
      ['820 µs', 820e-6],
      ['820u', 820e-6],
      ['5m', 5e-3],
      ['5 ms', 5e-3],
      ['10 kHz', 1e4],
      ['100 MSa/s', 1e8],
      ['1 048 576', 1048576],
      ['0,5', 0.5],
      ['−3', -3],
      ['2.5e-3', 2.5e-3],
      ['1meg', 1e6],
      ['.5', 0.5],
      ['50 Ω', 50],
      ['7 s', 7],
    ];
    for (const [text, want] of cases) {
      const got = parseSiNumber(text);
      assert.ok(got !== null && Math.abs(got / want - 1) < 1e-12, `${text} → ${got}, want ${want}`);
    }
  });
  it('turns down what is not one number', () => {
    for (const text of ['', 'abc', '5e', '1,234,567', '5 x', '1..2', 'e6', '50 dBFS', 'Infinity', '1e400']) {
      assert.equal(parseSiNumber(text), null, text);
    }
  });
});

describe('saved presets (E38)', () => {
  it('sanitises a hostile preset and names what it dropped', () => {
    const p = sanitizePreset({
      id: 'p1',
      name: '<img src=x onerror=alert(1)>',
      settings: {
        v: 1,
        setup: { window: 'evil<script>', n: 1e12, fs: 'abc', welchSegments: 1e9, bogus: 1, conventions: { harmonicsCount: 1e6 } },
        yUnit: 'nope',
        scale: 'noise',
      },
    });
    assert.ok(p);
    const s = p.settings.setup;
    assert.notEqual(s.window, 'evil<script>');
    assert.ok(typeof s.fs === 'number' && s.fs > 0);
    assert.ok(s.n !== undefined && s.n >= FFT_N.min && s.n < 1e12);
    assert.ok(s.conventions !== undefined && s.conventions.harmonicsCount <= 50);
    assert.equal(p.settings.yUnit, undefined);
    assert.equal(p.settings.scale, 'noise');
    assert.ok(!('bogus' in s));
    for (const f of ['window', 'n', 'fs', 'welchSegments', 'bogus', 'conventions.harmonicsCount', 'yUnit']) {
      assert.ok(p.dropped?.includes(f), `${f} in ${p.dropped}`);
    }
  });
  it('keeps a clean preset as it is, with only its own fields', () => {
    const p = sanitizePreset({ id: 'u-1', name: 'Mine', savedAt: '2026-12-08', settings: { v: 1, setup: { window: 'hann', fs: 1e6 }, xScale: 'log' } });
    assert.ok(p);
    assert.deepEqual(p.settings, { v: 1, setup: { window: 'hann', fs: 1e6 }, xScale: 'log' });
    assert.equal(p.dropped, undefined);
    assert.equal(sanitizePreset({ id: 1, name: 'x', settings: {} }), null);
  });
  it('loadSavedPresets runs every stored preset through it, and saving keeps the checked ones', () => {
    const store = new Map<string, string>();
    store.set(PRESET_STORAGE_KEY, '[{"id":"p1","name":"a","settings":{"v":1,"setup":{"n":5}},"__proto__":{"polluted":1}},{"id":"x"},7]');
    const g = globalThis as unknown as { window?: unknown };
    g.window = { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } };
    try {
      const list = loadSavedPresets();
      assert.equal(list.length, 1);
      assert.equal(list[0].settings.setup.n, FFT_N.min);
      assert.deepEqual(list[0].dropped, ['n']);
      assert.equal(({} as Record<string, unknown>).polluted, undefined);
      saveUserPreset('b', { v: 1, setup: { window: 'hann' } });
      const stored = JSON.parse(store.get(PRESET_STORAGE_KEY) ?? '[]') as Record<string, unknown>[];
      assert.equal(stored.length, 2);
      assert.ok(stored.every((e) => !('dropped' in e)));
    } finally {
      delete g.window;
    }
  });
});
