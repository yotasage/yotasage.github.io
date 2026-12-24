// Step K24b (BL292's page part): the change per run on the Drift model chart (its panel, its words, the figure's
// fields), and its place in the settings, the session and the script.
import assert from 'node:assert/strict';
import test from 'node:test';
import { applyStages, driftOf, EMPTY_STAGES, type StageEdit } from '../../components/Inl/stageEdit';
import { changeWords } from '../../components/Inl/export/inputs/drift';
import { en as arch } from '../ui/i18n/inlArch';
import { en as later2 } from '../ui/i18n/inlLater2';
import type { TFunc } from '../ui/i18n';
import { driftChangeData, largestChanges } from './chart/driftChange';
import { driftIndexAt, driftModelLayout, driftModelList } from './chart/driftfit';
import { changeInput, changeLog, k24bCases, TOP_SHIFTS } from './export/k24bCases';
import { chartLegend } from './plot/legend';
import { figureField, figureSpec } from './export/pyspec/index';
import { readStages } from './export/session';
import { studentT975 } from './studentT';
import { checkSettings, type InlSettingsV1 } from './worker/protocol';

const W = { ...arch, ...later2 } as Record<string, string>;
const t = ((k: string, v?: Record<string, unknown>) => (W[k] ?? k).replace(/\{(\w+)\}/g, (m, n: string) => (v && n in v ? String(v[n]) : m))) as TFunc;

test('BL292: the chart draws every run\'s change of the offset and every bit, with t at the fit\'s degrees of freedom', () => {
  const l = changeLog(TOP_SHIFTS, 'auto');
  const r = l.d.runTerm!;
  const c = driftChangeData(l.d, '95')!;
  assert.deepEqual(c.cats.map((q) => q.kind + q.index), ['offset0', 'bit0', 'bit1', 'bit2', 'bit3', 'bit4']);
  const chosen = l.d.models.find((m) => m.runChange && m.offsetDegree === l.d.offsetDegree && m.gainDegree === l.d.gainDegree)!;
  const k = studentT975(l.d.records - l.d.levels.length - chosen.params);
  assert.ok(Math.abs(c.bar[6 * 1 + 5] / (k * r.u[1][5]) - 1) < 1e-12, 'run 2, bit 4');
  assert.equal(c.beta[6 * 2 + 0], r.beta[2][0]);
  const input = changeInput(l);
  const chart = driftModelList(input);
  assert.deepEqual(chart.panels.map((p) => p.id), ['o', 'g', 'change']);
  assert.equal(chart.changes, 18);
  const L = chart.layout;
  assert.ok(L.change!.y > L.gY + L.gH + 20 && L.change!.y + L.change!.h + 14 <= input.height, 'under the time axis and inside the figure');
  // The pointer over a category, after the curve's points; between the panels none.
  const n = input.data.tH.length;
  const mid = L.plotX + (L.plotW * 5.5) / 6;
  assert.equal(driftIndexAt(L, input.data, mid, L.change!.y + 5), n + 5);
  assert.equal(driftIndexAt(L, input.data, mid, L.change!.y - 5), -1);
  assert.ok(driftIndexAt(L, input.data, mid, L.oY + 5) < n);
  // A hidden run takes its dots along; the figure's fields are the chart's own arrays.
  assert.equal(driftModelList({ ...input, style: { traces: { 'run:1': { hidden: true } } } }).changes, 12);
  const spec = figureSpec({ family: 'drift-model', input });
  assert.deepEqual(spec.panels.map((p) => p.id), ['o', 'g', 'change']);
  let seen = 0;
  for (const s of spec.panels[2].series) {
    const src = (s as unknown as { src?: { fields: Record<string, string>; idx: number[] } }).src;
    if (!src) continue;
    for (const [f, name] of Object.entries(src.fields)) assert.deepEqual((s as unknown as Record<string, number[]>)[f], src.idx.map((i) => figureField({ family: 'drift-model', input }, name)[i]));
    seen++;
  }
  assert.equal(seen, 6);
});

test('BL292: without a change per run the chart is the one it was, two panels in the same places', () => {
  const l = changeLog(undefined, 'none', 0, { codePoly: { offsetV: [2e-3, -6e-4], gainV: [8e-6], c0: 15.5 } });
  const input = changeInput(l);
  assert.ok(!('change' in input.data));
  const L = driftModelLayout(input.data, 760, 440);
  assert.deepEqual([L.oY, L.oH, L.gY, L.gH, L.change], [14, 205, 237, 167, undefined]);
  assert.equal(changeWords(t, l.d), null, 'not asked for, nothing said');
});

test('BL292: the words: the largest moves, none needed, and why it is left out', () => {
  const l = changeLog(TOP_SHIFTS, 'auto');
  const big = largestChanges(l.d);
  assert.deepEqual(big.map((q) => q.cat.kind + q.cat.index), ['bit4', 'offset0'], 'no other bit is above three times its uncertainty');
  assert.ok(Math.abs(big[0].spanV - 140e-6) < 5e-6 && Math.abs(big[1].spanV - 100e-6) < 5e-6);
  assert.match(changeWords(t, l.d)!, /^bit 4 by \+?1[34]\d µV, offset by \+?(9\d|10\d)(\.\d)? µV$/);
  const smooth = changeLog(undefined, 'auto', 0, { codePoly: { offsetV: [2e-3, -6e-4], gainV: [8e-6], c0: 15.5 } });
  assert.equal(changeWords(t, smooth.d), 'none needed');
  const { runLeft } = { runLeft: { why: 'size' as const, runs: 40, visits: 163840 } };
  assert.match(changeWords(t, { ...smooth.d, runLeft })!, /40 runs of 163840 visits are too large a fit/);
});

test('BL292, K31: the setting: automatic by default, one field, read back from a session, refused when it is something else', () => {
  const settle = (st: StageEdit) => {
    const s: InlSettingsV1 = { v: 1 };
    applyStages(s, st);
    return s;
  };
  assert.equal(settle(EMPTY_STAGES).drift, undefined, 'the default asks the engine for nothing new');
  const on: StageEdit = { ...EMPTY_STAGES, drift: { ...driftOf(EMPTY_STAGES), runChange: 'none' } };
  assert.deepEqual(settle(on).drift, { runChange: 'none' });
  assert.equal(checkSettings(settle(on)), null);
  const back = readStages(JSON.parse(JSON.stringify(on)), 's');
  assert.equal(back.drift!.runChange, 'none');
  assert.ok(!('runChange' in readStages({ ...on, drift: { ...on.drift, runChange: 'auto' } }, 's').drift!), 'the default named is the default');
  const old = readStages(JSON.parse(JSON.stringify({ ...EMPTY_STAGES, drift: { use: true, offsetDegree: 2, gainDegree: null } })), 's');
  assert.deepEqual(old.drift, { use: true, offsetDegree: 2, gainDegree: null }, 'an older session reads as before');
  assert.throws(() => readStages({ ...on, drift: { ...on.drift, runChange: 'offset' } }, 's'), /runChange/);
});

test('BL292: every figure case has its three panels, and names that do not fit are left out', () => {
  for (const c of k24bCases().filter((q) => !q.name.startsWith('k24b-ratio'))) {
    const spec = figureSpec(c.fi, c.extra ?? {});
    assert.ok(spec.panels.some((p) => p.id.endsWith('change')), c.name);
  }
  const seg = k24bCases().find((c) => c.name.startsWith('k24b-segments'))!;
  const wide = figureSpec(seg.fi).panels[2];
  assert.equal(wide.xCategories!.labels.length, 10);
  const p = figureSpec({ family: 'drift-model', input: { ...(seg.fi.input as ReturnType<typeof changeInput>), width: 390 } }).panels[2];
  assert.ok(p.xCategories!.labels.length < 10 && p.xCategories!.labels[0] === 'offset', p.xCategories!.labels.join(' '));
});

test('BL292: the legend keeps off the dots of the change per run', () => {
  const l = changeLog(TOP_SHIFTS, 'auto');
  const input = changeInput(l);
  const c = driftModelList(input);
  const L = chartLegend(c, c.list.items)!;
  const p = c.layout.change!;
  for (const it of c.list.items) {
    if (it.k !== 'clip' || it.y !== p.y) continue;
    for (const m of it.items) if (m.k === 'markers') for (let i = 0; i < m.xy.length; i += 2) assert.ok(!(m.xy[i] >= L.x && m.xy[i] <= L.x + L.w && m.xy[i + 1] >= L.y && m.xy[i + 1] <= L.y + L.h), `dot ${i / 2} under the legend`);
  }
});

test("BL297: a ratio's figures say V/V in every axis, legend and text, and numbers and ids stay", () => {
  const list = k24bCases().filter((q) => q.name.startsWith('k24b-ratio'));
  assert.equal(list.length, 5);
  for (const c of list) {
    const words = (v: unknown): string[] => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(words) : v && typeof v === 'object' ? Object.values(v).flatMap(words) : []);
    const spec = figureSpec(c.fi, c.extra ?? {});
    const said = words(spec.panels.map((p) => [p.yLabel, p.xLabel]));
    assert.ok(said.some((s) => /V\/V/.test(s)), `${c.name}: ${said.join(' | ')}`);
    assert.ok(!said.some((s) => /\([nµm]?V\)/.test(s)), `${c.name}: ${said.join(' | ')}`);
    const drawn = c.draw().list.items.flatMap((i) => words(i));
    assert.ok(drawn.some((s) => /V\/V/.test(s)) && !drawn.some((s) => /\([nµm]?V\)/.test(s)), `${c.name} as drawn: ${drawn.filter((s) => /V/.test(s)).join(' | ')}`);
  }
});
