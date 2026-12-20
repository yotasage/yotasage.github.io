// K25a (BL298): the drift model's o(t) and g(t) as CSV, read back at full precision.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { DriftResult } from '../drift';
import { driftModelData } from '../chart/driftfit';
import { driftCsvText } from './driftCsv';

const T0 = Date.UTC(2026, 11, 1, 8, 0, 0);
function fixture(): DriftResult {
  const n = 7;
  const tMs = Float64Array.from({ length: n }, (_, i) => T0 + i * 600_000);
  const o = Float64Array.from({ length: n }, (_, i) => 2e-3 * (i - 3) / 6 - 0.6e-3 * ((i - 3) / 6) ** 2);
  const oU = Float64Array.from({ length: n }, (_, i) => 1e-6 * (1 + Math.abs(i - 3)));
  const g = Float64Array.from({ length: n }, (_, i) => (8e-6 * (i - 3)) / 6);
  const gU = Float64Array.from({ length: n }, (_, i) => 1e-8 * (1 + i));
  return { curve: { tMs, o, oU, g, gU }, tRefMs: T0 + 3 * 600_000, offsetDegree: 2, gainDegree: 1 } as unknown as DriftResult;
}

const read = (text: string, sep = ',') => text.replace(/\r\n$/, '').split('\r\n').map((l) => l.split(sep));

test('the curve, one row per point: the time on the clock, hours from t_ref, o and g with their u', () => {
  const d = fixture();
  const r = driftCsvText(d, true);
  const rows = read(r.text);
  assert.equal(r.rows, 7);
  assert.deepEqual(rows[0], ['Time', 't - t_ref (h)', 'o (V)', 'u(o) (V)', 'g (V per code)', 'u(g) (V per code)']);
  assert.equal(rows.length, 8);
  assert.equal(rows[1][0], new Date(T0).toISOString());
  assert.equal(Number(rows[1][1]), -0.5);
  assert.equal(Number(rows[4][1]), 0, 't_ref is the fourth point');
  for (let i = 0; i < 7; i++) {
    const c = d.curve;
    assert.deepEqual(rows[i + 1].slice(2).map(Number), [c.o[i], c.oU[i], c.g[i], c.gU[i]], `row ${i} at full precision`);
  }
  // The chart's bars are k·u of these u, its g in µV per code.
  const m = driftModelData(d, [], '95')!;
  assert.ok(Math.abs(m.oBar[2] - 1.96 * Number(rows[3][3])) < 1e-18);
  assert.ok(Math.abs(m.g[5] - 1e6 * Number(rows[6][4])) < 1e-12);
});

test('untimed logs give seconds; TSV on request', () => {
  const r = driftCsvText(fixture(), false, '\t');
  const rows = read(r.text, '\t');
  assert.equal(rows[0][0], 'Time (s)');
  assert.equal(rows[2][0], String((T0 + 600_000) / 1000));
});
