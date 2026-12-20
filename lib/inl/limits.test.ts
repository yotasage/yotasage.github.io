// Step K15 (BL273, BL264): limits in % FS and V, per code range and as a curve, the value-alone check, the limit's
// path on a chart, the rows typed by the visitor, and the units' factors.
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkLimits, limitAt, limitLsbAt, toLsb, type Limits } from './limits';
import { limitGuides, limitPath } from './limitPath';
import { LIMIT_ROWS_MAX, limitRowsText, parseLimitRows, rowsSpan } from './limitRows';
import type { LinearityTable } from './linearityTypes';
import { unitDecimals, unitFactor, voltPrefix } from './units';
import { LIMIT_DASH, resultsList, resultsSeries } from './chart/results';
import { LIGHT_THEME } from './chart/theme';

/** Four codes on a line of LSB `lsb` V and full scale `fs` V. */
function table(lsb = 0.1, fs = 6.4): LinearityTable {
  const line = {
    lsb,
    inl: Float64Array.of(0, 0.1, 0.19, -0.05), inlU: Float64Array.of(0, 0.01, 0.01, 0.01), inlK: Float64Array.of(2, 2, 2, 2),
    dnl: Float64Array.of(0.1, 0.09, -0.24), dnlU: Float64Array.of(0.01, 0.01, 0.01), dnlK: Float64Array.of(2, 2, 2),
  };
  return { levels: [0, 1, 2, 3].map((code) => ({ code })), steps: [1, 2, 3].map((code) => ({ code, prevCode: code - 1 })), chosen: line, fullScaleV: fs } as unknown as LinearityTable;
}

test('units: factors, decimals and the volt prefix of a column', () => {
  assert.equal(unitFactor('lsb', 0.1, 6.4), 1);
  assert.equal(unitFactor('v', -0.1, 6.4), 0.1, 'a scale, never a sign');
  assert.ok(Math.abs(unitFactor('pctfs', 0.1, 6.4) - 100 * 0.1 / 6.4) < 1e-15);
  assert.ok(Number.isNaN(unitFactor('pctfs', 0.1, NaN)) && Number.isNaN(unitFactor('v', 0, 1)));
  assert.equal(unitDecimals(1), 4);
  assert.equal(unitDecimals(97.65625), 3, 'mV of a 97.7 mV LSB: 0.0001 LSB is 9.8 µV');
  assert.equal(unitDecimals(100 / 64), 4);
  assert.equal(unitDecimals(100 / 65536), 7);
  assert.deepEqual(voltPrefix(0.0976), [1e3, 'm']);
  assert.deepEqual(voltPrefix(-76e-6), [1e6, 'µ']);
  assert.deepEqual(voltPrefix(2), [1, '']);
});

test('limits: one number in LSB is as before; in % FS and V it converts through |LSB| and the full scale', () => {
  const tb = table();
  const lsb = checkLimits(tb, { inl: 0.2, dnl: null })!;
  assert.deepEqual(lsb.inl, ['pass', 'pass', 'fail', 'pass']);
  // 0.2 LSB of 0.1 V on 6.4 V full scale is 0.3125 % FS and 20 mV.
  assert.ok(Math.abs(toLsb(0.3125, 'pctfs', -0.1, 6.4) - 0.2) < 1e-12);
  assert.ok(Math.abs(toLsb(0.02, 'v', 0.1, 6.4) - 0.2) < 1e-12);
  assert.deepEqual(checkLimits(tb, { inl: 0.3125, dnl: null, inlForm: { unit: 'pctfs' } })!.inl, lsb.inl);
  assert.deepEqual(checkLimits(tb, { inl: 0.02, dnl: null, inlForm: { unit: 'v' } })!.inl, lsb.inl);
});

test('limits: the value alone passes where its interval does not', () => {
  const r = checkLimits(table(), { inl: 0.2, dnl: 0.15, check: 'value' })!;
  assert.deepEqual(r.inl, ['pass', 'pass', 'pass', 'pass'], '0.19 is inside 0.2 when its ± 0.02 is not counted');
  assert.deepEqual(r.dnl, [null, 'pass', 'pass', 'fail'], '|−0.24| > 0.15 either way');
  assert.deepEqual(r.failCodes, [3]);
});

test('limits: per code range, the first row holding a code wins; outside the rows the one number or nothing', () => {
  const l: Limits = { inl: null, dnl: null, inlForm: { rows: [{ from: 1, to: 2, v: 0.15 }, { from: 2, to: 3, v: 1 }] } };
  assert.equal(limitAt(l, 'inl', 0), null);
  assert.equal(limitAt(l, 'inl', 2), 0.15);
  assert.equal(limitAt(l, 'inl', 3), 1);
  const r = checkLimits(table(), l)!;
  assert.deepEqual(r.inl, [null, 'pass', 'fail', 'pass'], 'code 0 is not checked: no row and no number');
  const withBase = checkLimits(table(), { ...l, inl: 0.5 })!;
  assert.deepEqual(withBase.inl, ['pass', 'pass', 'fail', 'pass']);
  // Ranges in % FS.
  const pct: Limits = { inl: null, dnl: null, inlForm: { unit: 'pctfs', rows: [{ from: 0, to: 3, v: 0.3125 }] } };
  assert.ok(Math.abs(limitLsbAt(pct, 'inl', 1, 0.1, 6.4)! - 0.2) < 1e-12);
});

test('limits: a curve is straight between its points, the one number outside them', () => {
  const l: Limits = { inl: 2, dnl: null, inlForm: { curve: true, rows: [{ from: 1, to: 1, v: 0.1 }, { from: 3, to: 3, v: 0.3 }] } };
  assert.equal(limitAt(l, 'inl', 0), 2);
  assert.equal(limitAt(l, 'inl', 1), 0.1);
  assert.ok(Math.abs(limitAt(l, 'inl', 2)! - 0.2) < 1e-15);
  assert.equal(limitAt(l, 'inl', 3), 0.3);
  assert.equal(limitAt(l, 'inl', 4), 2);
  // 0.19 + 0.02 = 0.21 > 0.2 at code 2.
  assert.deepEqual(checkLimits(table(), l)!.inl, ['pass', 'fail', 'fail', 'pass']);
});

test('limits: the path of ranges is steps one code wide, merged, broken where no limit applies', () => {
  const l: Limits = { inl: null, dnl: null, inlForm: { rows: [{ from: 0, to: 3, v: 0.5 }, { from: 4, to: 5, v: 1 }, { from: 8, to: 9, v: 1 }] } };
  const p = limitPath(l, 'inl', Float64Array.from({ length: 10 }, (_, i) => i), 0.1, 6.4)!;
  assert.deepEqual(p.x, [-0.5, 3.5, 3.5, 5.5, 7.5, 9.5]);
  assert.deepEqual(p.y, [0.5, 0.5, 1, 1, 1, 1]);
  assert.deepEqual(p.breaks, [4], 'codes 6 and 7 have no limit');
  const c: Limits = { inl: null, dnl: null, inlForm: { curve: true, rows: [{ from: 0, to: 0, v: 1 }, { from: 4, to: 4, v: 2 }, { from: 8, to: 8, v: 2 }] } };
  const q = limitPath(c, 'inl', Float64Array.from({ length: 10 }, (_, i) => i), 0.1, 6.4)!;
  assert.deepEqual(q.x, [0, 4, 8], 'points on one straight line merged; none past the curve without a number');
  assert.deepEqual(q.y, [1, 2, 2]);
  assert.equal(limitPath({ inl: 1, dnl: null }, 'inl', [0, 1], 0.1, 6.4), null, 'one number: no path');
  const g = limitGuides({ inl: 0.3125, dnl: 1, inlForm: { unit: 'pctfs' }, dnlForm: { rows: [{ from: 2, to: 3, v: 0.5 }] } }, table());
  assert.ok(Math.abs(g.inlLimit! - 0.2) < 1e-12);
  assert.equal(g.dnlLimit, null, 'a limit with rows is drawn as its path');
  assert.deepEqual({ x: g.dnlPath!.x, y: g.dnlPath!.y, breaks: g.dnlPath!.breaks, max: g.dnlPath!.max }, { x: [0.5, 1.5, 1.5, 3.5], y: [1, 1, 0.5, 0.5], breaks: [], max: 1 });
});

test('limit rows: ranges, single codes, decimal commas and bad lines', () => {
  const r = parseLimitRows('0–31: 0,5\n# a comment\n\n32-63 1\n64 ±2\n70..80; 0.25\nx 1\n5 6 7 8\n9-10 0', false);
  assert.deepEqual(r.rows, [{ from: 0, to: 31, v: 0.5 }, { from: 32, to: 63, v: 1 }, { from: 64, to: 64, v: 2 }, { from: 70, to: 80, v: 0.25 }]);
  assert.deepEqual(r.bad, [7, 8, 9]);
  assert.equal(r.cut, false);
  assert.deepEqual(parseLimitRows('0,31,0.5', false).rows, [{ from: 0, to: 31, v: 0.5 }], 'a CSV line');
  assert.deepEqual(parseLimitRows('31 0.5\n31 1 2\n0 1e-1', true), { rows: [{ from: 0, to: 0, v: 0.1 }, { from: 31, to: 31, v: 0.5 }], bad: [2], cut: false });
  const many = parseLimitRows(Array.from({ length: LIMIT_ROWS_MAX + 2 }, (_, i) => `${i} 1`).join('\n'), true);
  assert.equal(many.rows.length, LIMIT_ROWS_MAX);
  assert.ok(many.cut);
  assert.equal(limitRowsText(r.rows, false), '0–31 0.5\n32–63 1\n64 2\n70–80 0.25');
  assert.deepEqual(parseLimitRows(limitRowsText(r.rows, false), false).rows, r.rows, 'the text reads back');
  assert.deepEqual(rowsSpan(r.rows), [0, 80]);
});

test('limits: the INL chart draws a limit path ± in the series\' unit, and a single number as two lines', () => {
  const tb = table();
  (tb as unknown as { levels: Array<{ code: number; value: number }> }).levels.forEach((l, i) => (l.value = i * 0.1));
  (tb as unknown as { chosen: { offsetV: number; kind: string } }).chosen.offsetV = 0;
  const words = { code: 'Code', level: 'Level', residual: 'Residual (LSB)', inl: 'INL', dnl: 'DNL', dnlValue: 'DNL', count: 'n', line: 'line', majorCarry: 'major' };
  const dashed = (list: { items: readonly unknown[] }): Array<{ xy: Float64Array; starts?: ArrayLike<number> }> => {
    const out: Array<{ xy: Float64Array; starts?: ArrayLike<number> }> = [];
    const walk = (items: readonly unknown[]) => items.forEach((it) => {
      const q = it as { k: string; items?: unknown[]; stroke?: { dash?: number[] }; xy: Float64Array; starts?: ArrayLike<number> };
      if (q.k === 'clip') walk(q.items ?? []);
      else if (q.k === 'path' && q.stroke?.dash && q.stroke.dash.join() === LIMIT_DASH.join()) out.push(q);
    });
    walk(list.items);
    return out;
  };
  const g = limitGuides({ inl: null, dnl: null, inlForm: { rows: [{ from: 0, to: 1, v: 0.2 }, { from: 3, to: 3, v: 0.3 }] } }, tb);
  for (const unit of ['lsb', 'pctfs'] as const) {
    const s = resultsSeries(tb, '95', unit)!;
    const c = resultsList({ width: 400, height: 300, kind: 'inl', series: s, theme: LIGHT_THEME, colour: '#000', guides: { half: false, one: false, ...g }, pick: null, hover: null, words });
    const p = dashed(c.list);
    assert.equal(p.length, 1, `${unit}: one path`);
    assert.equal(p[0].xy.length / 2, 2 * g.inlPath!.x.length, 'the path and its mirror');
    assert.deepEqual(Array.from(p[0].starts ?? []), [0, 2, 4, 6], 'two pieces each side (code 2 has no limit)');
    assert.ok(c.traces.some((q) => q.id === 'limit'), 'a legend entry');
  }
  const one = resultsList({ width: 400, height: 300, kind: 'inl', series: resultsSeries(tb, '95', 'v')!, theme: LIGHT_THEME, colour: '#000', guides: { half: false, one: false, inlLimit: 0.2 }, pick: null, hover: null, words });
  assert.equal(dashed(one.list).length, 2, 'one number: + and − lines');
  assert.ok(one.traces.find((q) => q.id === 'limit')?.label.endsWith(' mV'), 'named in the series\' unit');
});
