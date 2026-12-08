// Step L8a of docs/inl-dnl/milestones.md: the result charts' series, layouts and display lists.
import assert from 'node:assert/strict';
import test from 'node:test';
import { walkItems, type DisplayItem, type DisplayList, type DLPath } from '../../plotter/scene/list';
import type { LineResult, LinearityTable } from '../linearityTypes';
import { binAt, codeAt, dnlBins, resultsLayout, resultsList, resultsSeries, xOfValue, type ResultsKind } from './results';
import { LIGHT_THEME } from './theme';

/** A 3-bit DAC measured at codes 0…7 without `missing`, 1 mV per code, the mid-scale step 0.2 LSB short. */
function table(missing: number[] = []): LinearityTable {
  const codes = [0, 1, 2, 3, 4, 5, 6, 7].filter((c) => !missing.includes(c));
  const value = (c: number) => c * 1e-3 - (c >= 4 ? 0.2e-3 : 0);
  const levels = codes.map((code) => ({ code, value: value(code), u: 1e-6, readings: 100, visits: 2, runs: 2 }));
  const steps = codes.slice(1).map((code, i) => ({ code, prevCode: codes[i], span: code - codes[i], gap: code - codes[i] > 1, deltaV: value(code) - value(codes[i]) }));
  const lsb = (value(7) - value(0)) / 7;
  const inl = Float64Array.from(codes, (c) => (value(c) - c * lsb) / lsb);
  const dnl = Float64Array.from(steps, (st) => st.deltaV / st.span / lsb - 1);
  const line: LineResult = {
    kind: 'terminal', lsb, offsetV: 0, dnl, dnlU: dnl.map(() => 0.01), inl, inlU: inl.map(() => 0.01), inlPctFs: inl,
    dnlK: dnl.map(() => 2), inlK: inl.map(() => 2), dnlDrift: null, inlDrift: null, maxDnl: null, maxInl: null, rmsDnl: 0,
  };
  return { levels, steps, chosen: line, terminal: line, best: null, ideal: null } as unknown as LinearityTable;
}

const words = { code: 'Code', level: 'Level', residual: 'Residual (LSB)', inl: 'INL', dnl: 'DNL', dnlValue: 'DNL', count: 'Steps', line: 'end-point line', majorCarry: 'major carry' };

function chart(kind: ResultsKind, t = table(), extra: Partial<{ pick: number | null; hover: number | null; half: boolean; one: boolean }> = {}) {
  const s = resultsSeries(t, '95')!;
  const guides = { half: extra.half ?? false, one: extra.one ?? false };
  const L = resultsLayout(kind, 480, 280, s, guides);
  const c = resultsList({ width: 480, height: 280, kind, series: s, theme: LIGHT_THEME, colour: '#0072B2', guides, pick: extra.pick ?? null, hover: extra.hover ?? null, words }, L);
  return { s, L, c };
}

const all = (l: DisplayList): DisplayItem[] => [...walkItems(l.items)];
const texts = (l: DisplayList) => all(l).filter((i) => i.k === 'text').map((i) => (i as { text: string }).text);

test('results: the series takes the chosen line, the 95 % bars and the major carry', () => {
  const s = resultsSeries(table(), '95')!;
  assert.equal(s.codes.length, 8);
  assert.equal(s.dnl.length, 7);
  assert.ok(Math.abs(s.inlBar[3] - 0.02) < 1e-12, 'k·u');
  assert.equal(s.stepCode[s.majorCarry], 4, '3→4 changes three bits');
  assert.ok(s.dnl[s.majorCarry] < -0.15);
  assert.equal(resultsSeries(table(), 'u')!.inlBar[3], 0.01);
});

test('results: each chart draws its marks, axes and words', () => {
  for (const kind of ['transfer', 'inl', 'dnl', 'hist'] as const) {
    const { c, L } = chart(kind);
    assert.ok(c.marks > 0, `${kind}: marks`);
    assert.equal(c.marks, kind === 'transfer' || kind === 'inl' ? 8 : 7, kind);
    assert.ok(all(c.list).some((i) => i.k === 'clip'), `${kind}: the plot is clipped`);
    assert.ok(texts(c.list).length >= 4, `${kind}: tick labels`);
    assert.ok(L.plotX + L.plotW <= 480 && L.plotY + L.plotH <= 280, kind);
  }
  assert.ok(texts(chart('transfer').c.list).some((t) => /Level \((m)?V\)/.test(t)), 'the transfer axis carries its unit');
  assert.ok(texts(chart('dnl').c.list).some((t) => t === 'major carry 3→4'), 'the major carry is named');
  const tr = chart('transfer').L;
  assert.ok(tr.resH > 0 && tr.resY > tr.plotY + tr.plotH, 'the residual strip lies below');
});

test('results: a missing code breaks the INL line and band into pieces', () => {
  const { c, s } = chart('inl', table([5]));
  assert.equal(c.gaps, 1);
  assert.equal(s.breakBefore[s.codes.indexOf(6)], 1);
  const line = all(c.list).find((i): i is DLPath => i.k === 'path' && i.stroke?.width === 1.5 && i.starts !== undefined)!;
  assert.deepEqual(Array.from(line.starts!), [0, 5], 'two pieces');
  const bands = all(c.list).filter((i) => i.k === 'path' && (i as { close?: boolean }).close);
  assert.equal(bands.length, 2, 'one band per piece');
  const dnl = chart('dnl', table([5]));
  assert.equal(dnl.s.stepGap.reduce((a, b) => a + b, 0), 1, 'the step over the gap is marked');
  assert.equal(dnl.c.marks, 6);
});

test('results: guides widen the range, the pick and hover are marked, codes are found by x', () => {
  const plain = chart('inl').L;
  const g = chart('inl', table(), { one: true }).L;
  assert.ok(plain.y1 < 0.5 && g.y1 > 1 && g.y0 < -1, `${plain.y1} → ${g.y0} … ${g.y1}`);
  const n0 = all(chart('inl').c.list).length;
  const picked = chart('inl', table(), { pick: 4, hover: 2 });
  assert.equal(all(picked.c.list).length, n0 + 3, 'a ring and two lines');
  assert.equal(codeAt(picked.L, picked.s, xOfValue(picked.L, 4.2)), 4);
  assert.equal(codeAt(picked.L, picked.s, xOfValue(picked.L, -3)), 0);
  const h = chart('hist');
  assert.equal(codeAt(h.L, h.s, 100), null);
  const counts = dnlBins(h.s.dnl).counts;
  assert.equal(counts.reduce((a, b) => a + b, 0), 7);
  const b = binAt(h.L, xOfValue(h.L, h.s.dnl[h.s.majorCarry]));
  assert.ok(b >= 0 && h.L.counts[b] >= 1);
});

test('results: LSB axes are plain decimals, never an SI prefix (L8b)', () => {
  for (const kind of ['transfer', 'inl', 'dnl'] as const) {
    const { c } = chart(kind);
    assert.ok(c.lsbTicks.length >= 1 && c.lsbTicks.every((t) => /^[−-]?\d+(\.\d+)?$/.test(t)), `${kind}: ${c.lsbTicks.join(' ')}`);
  }
});
