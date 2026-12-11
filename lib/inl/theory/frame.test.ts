// Step T1a (docs/inl-dnl/milestones-6.md): the theory figures' frame: numbers per locale, scales, ticks, paths and the
// canonical form the hashes are taken of.
import assert from 'node:assert/strict';
import test from 'node:test';
import { arrowItems, barsPath, bracePath, codeAxis, figCanon, fillWords, fmtNum, heldPath, linAxis, logAxis, logScale, n2, polyPath, tickText, val, xScale, yScale, type FigData } from './frame';

test('numbers per locale: U+2212, no negative zero, decimal comma in Norwegian, narrow spaces from 10 000, the fewest decimals', () => {
  assert.equal(fmtNum(-0.25, 2, 'en'), '−0.25');
  assert.equal(fmtNum(-0.25, 2, 'nb'), '−0,25');
  assert.equal(fmtNum(-0.001, 2, 'en'), '0.00');
  assert.equal(fmtNum(0.35, 2, 'en', { plus: true }), '+0.35');
  assert.equal(fmtNum(0, 2, 'en', { plus: true }), '0.00');
  assert.equal(fmtNum(0.30674, 2, 'en', { few: true }), '0.31');
  assert.equal(fmtNum(0.3, 2, 'nb', { few: true }), '0,3');
  assert.equal(fmtNum(7.000000000000006, 1, 'en', { few: true, plus: true }), '+7');
  assert.equal(fmtNum(1000, 0, 'en'), '1000');
  assert.equal(fmtNum(1000000, 0, 'nb'), '1 000 000');
  assert.equal(fmtNum(31243.2333, 1, 'nb'), '31 243,2');
  assert.equal(fmtNum(NaN, 2, 'en'), '–');
  const fig: FigData = { id: 'x', panels: [], values: { a: val(0.55, 2, { plus: true }) }, series: {}, keys: [] };
  assert.equal(fillWords('INL[4] = {a} LSB, n = {n}, {zz}', fig, 'nb', { n: val(3, 0) }), 'INL[4] = +0,55 LSB, n = 3, {zz}');
});

test('scales, ticks by lib/plotter/ticks.ts and the decimals of their labels', () => {
  const sx = xScale(-0.5, 7.5);
  assert.equal(sx.at(-0.5), 48);
  assert.equal(sx.at(7.5), 330);
  const sy = yScale(-1.6, 1.6);
  assert.equal(sy.at(-1.6), 178);
  assert.equal(sy.at(1.6), 12);
  const ax = linAxis(sy, true, 'k');
  assert.ok(ax.ticks.length >= 3);
  for (const t of ax.ticks) {
    assert.ok(Math.abs(t.at - sy.at(t.v)) < 1e-12);
    assert.equal(tickText(t, 'en').includes('.'), t.d > 0);
  }
  assert.equal(ax.key, 'k');
  const ls = logScale(1, 1000, 48, 330);
  assert.ok(Math.abs(ls.at(10) - (48 + 282 / 3)) < 1e-12);
  const la = logAxis(ls, false);
  assert.deepEqual(la.ticks.filter((t) => t.p === undefined && Number.isInteger(Math.log10(t.v))).map((t) => t.v), [1, 10, 100, 1000]);
  assert.equal(tickText({ v: 1e6, at: 0, d: 0, p: 6 }, 'en'), '10⁶');
  assert.equal(tickText({ v: 1e-4, at: 0, d: 0, p: -4 }, 'en'), '10⁻⁴');
  assert.deepEqual(codeAxis(sx, 0, 7, 1).ticks.map((t) => t.v), [0, 1, 2, 3, 4, 5, 6, 7]);
});

test('paths: two decimals, no negative zero, gaps, held steps, bars, arrows and braces', () => {
  assert.equal(n2(-0.001), '0');
  assert.equal(n2(1.005), '1');
  assert.equal(n2(12.3456), '12.35');
  assert.equal(polyPath([1, 2, NaN, 4], [5, 6, 7, 8]), 'M1 5L2 6M4 8');
  const sx = xScale(0, 1, { x: 0, y: 0, w: 10, h: 10 });
  const sy = yScale(0, 1, { x: 0, y: 0, w: 10, h: 10 });
  assert.equal(heldPath(sx, sy, [0, 1], [0, 1], 0.5), 'M-5 10L5 10L5 0L15 0');
  assert.equal(barsPath([5], 10, [2], 1), 'M4 10H6V2H4Z');
  const ar = arrowItems(0, 0, 0, 20, { tone: 'accent' });
  assert.equal(ar.length, 2);
  assert.equal(ar[0].t === 'path' && ar[0].role, 'arrow');
  assert.equal(ar[1].t === 'path' && ar[1].d.startsWith('M0 20'), true);
  assert.ok(bracePath(10, 0, 30, 1, 6).includes('16 15'), 'the brace tip is at depth 6 at the middle');
});

test('canonical form: numbers to 1e-9, typed arrays as arrays, non-finite as strings', () => {
  assert.equal(figCanon({ a: 0.1 + 0.2, b: -1e-12, c: NaN, d: Float64Array.from([1 / 3]) }), '{"a":0.3,"b":0,"c":"NaN","d":[0.333333333]}');
});
