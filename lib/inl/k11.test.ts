// K11 of the backlog sweep (docs/inl-dnl/notes-K11.md): the code selector's steps of ten and jumps (BL439), the
// Averaging chart's other codes and strip of every code's minimum (BL289).
import assert from 'node:assert/strict';
import test from 'node:test';
import { codeJumps, keyStep, stepCode } from '../../components/Inl/export/inputs/choice';
import { allanOthers, allanStrip, stripBox, stripIndexAt } from './chart/allanMore';
import { allanData, allanLayout, allanList, allanPanels } from './chart/arch';
import { LIGHT_THEME } from './chart/theme';
import type { AllanCurve, ArchResult } from './arch';
import { compareList, type CompareInput, type DriftData } from './chart/compare';

test('K11 BL439: steps of ten codes with data, clamped at the ends', () => {
  const codes = Array.from({ length: 40 }, (_, i) => i * 2); // 0, 2, … 78
  assert.equal(stepCode(codes, 10, 1), 12);
  assert.equal(stepCode(codes, 10, 1, keyStep(true)), 30);
  assert.equal(stepCode(codes, 10, -1, 10), 0, 'fewer than ten below: the first');
  assert.equal(stepCode(codes, 11, -1, 1), 10, 'a code without data steps to the one below');
  assert.equal(stepCode(codes, 78, 1, 10), null, 'at the end');
  assert.equal(stepCode(codes, 70, 1, 10), 78);
  assert.equal(keyStep(false), 1);
});

test('K11 BL439: the jumps find the largest |INL| and |DNL| among the chart’s codes', () => {
  const s = { codes: [0, 1, 2, 3, 4], inl: [0.1, -0.5, 0.2, NaN, 0.3], stepCode: [1, 2, 3, 4], dnl: [0.05, -0.4, 0.9, 0.1] };
  assert.deepEqual(codeJumps([0, 1, 2, 3, 4], s), { inl: 1, dnl: 3 });
  assert.deepEqual(codeJumps([0, 2, 4], s), { inl: 4, dnl: 2 }, 'only codes the chart has');
  assert.deepEqual(codeJumps([], s), { inl: null, dnl: null });
  assert.deepEqual(codeJumps([0, 1], null), { inl: null, dnl: null });
});

function curve(code: number, minAt: number, edge: boolean): AllanCurve {
  const m = Int32Array.of(1, 2, 4, 8, 16);
  const tauS = Float64Array.from(m, (k) => k * 0.1);
  const adev = Float64Array.from(m, (k) => 1e-5 / Math.sqrt(k) + (k >= minAt ? 1e-7 * k : 0));
  return {
    code, visit: 0, run: 0, n: 64, stretch: 0, tau0S: 0.1, sigmaV: 1e-5, m, tauS, adev, bmSe: adev, bmRatio: Float64Array.from(m, () => 1),
    min: { m: minAt, tauS: minAt * 0.1, adev: 2e-6, atEdge: edge },
  };
}

const arch = (): ArchResult => ({
  carries: [], resolution: null, poly: { fits: [] }, hints: [], ms: 0,
  allan: { codes: [0, 3, 5, 9].map((c) => ({ code: c, curves: [curve(c, c === 9 ? 16 : 4, c === 9)] })), midCode: 5, readings: 0, thinned: 0, cut: 0 },
} as unknown as ArchResult);

test('K11 BL289: the low, mid and high codes over the shown one, each once and never the shown code', () => {
  assert.deepEqual(allanOthers(arch(), 3).map((o) => o.code), [0, 5, 9]);
  assert.deepEqual(allanOthers(arch(), 5).map((o) => o.code), [0, 9]);
  assert.deepEqual(allanOthers(null, 5), []);
  const cols = allanOthers(arch(), 3).map((o) => o.colour);
  assert.equal(new Set(cols).size, 3, 'each its own colour');
});

test('K11 BL289: the strip has every code’s minimum against its level, sorted by level, still falling marked', () => {
  const levels = new Map([[0, 0.5], [3, 0.2], [5, 0.9], [9, 1.4]]);
  const s = allanStrip(arch(), (c) => levels.get(c) ?? NaN, true)!;
  assert.deepEqual(Array.from(s.codes), [3, 0, 5, 9]);
  assert.deepEqual(Array.from(s.edge), [0, 0, 0, 1]);
  assert.ok(Math.abs(s.at[3] - 1.6) < 1e-12, 'τ in seconds');
  const m = allanStrip(arch(), (c) => levels.get(c) ?? NaN, false)!;
  assert.equal(m.at[3], 16, 'readings without times');
  assert.equal(allanStrip(arch(), () => NaN, true), null, 'no levels: no strip');
  const B = stripBox(s, 300);
  assert.ok(B.x0 < 0.2 && B.x1 > 1.4);
  assert.equal(stripIndexAt(s, B, 50, 500, 50 + ((0.9 - B.x0) / (B.x1 - B.x0)) * 500, B.y + 5), 2);
  assert.equal(stripIndexAt(s, B, 50, 500, 300, B.y - 30), -1, 'above the strip');
});

test('K11 BL289: the chart makes room for the strip, draws it as a panel and the other codes as traces', () => {
  const a = arch();
  const d0 = allanData(a, 3)!;
  const plain = allanLayout(d0, 800, 400);
  const d = { ...d0, others: allanOthers(a, 3), strip: allanStrip(a, (c) => c / 10, true) };
  const L = allanLayout(d, 800, 400);
  assert.ok(L.strip && L.plotH < plain.plotH && L.strip.y > L.plotY + L.plotH && L.strip.y + L.strip.h + 26 <= 400);
  assert.deepEqual(allanPanels(L).map((p) => p.id), ['main', 'strip']);
  const words = { x: 'τ', y: 'σ', adev: 'ADEV', bm: 'BM', white: 'white', min: 'min', codeName: (c: number) => `Code ${c}`, strip: { x: 'Level', y: 'min τ' } };
  const c = allanList({ width: 800, height: 400, data: d, theme: LIGHT_THEME, colour: '#0072B2', words, hover: null, stripHover: 1 });
  const ids = c.traces.map((t) => t.id);
  for (const id of ['code:0', 'code:5', 'code:9', 'strip']) assert.ok(ids.includes(id), id);
  assert.ok(!ids.includes('code:3'), 'not the shown code');
});

const t0 = Date.UTC(2026, 11, 1, 10, 0, 0);
const visits = (mean: number) => [0, 1, 2].map((k) => ({ ms: t0 + k * 600e3 + 5e3, startMs: t0 + k * 600e3, endMs: t0 + k * 600e3 + 10e3, mean: mean + (k - 1) * 1e-6, bar: 1e-6, run: k, used: true, keyMs: k * 600e3 + 5e3 }));
const drift = (extra: Partial<DriftData> = {}): DriftData => ({
  code: 3, timed: true, pooled: { code: 3, value: 3e-3, u: 1e-6 } as never, pooledBar: 2e-6, points: visits(3e-3),
  runs: [0, 1, 2].map((k) => ({ run: k, name: `Run ${k + 1}`, fromMs: t0 + k * 600e3, toMs: t0 + k * 600e3 + 20e3 })), ...extra,
});
const dIn = (extra: Partial<CompareInput>): CompareInput => ({
  width: 640, height: 360, kind: 'drift', theme: LIGHT_THEME, guides: { half: false, one: false }, pick: null, hover: null,
  words: { code: 'Code', inl: 'INL', diff: 'd', pooled: 'Pooled', level: 'Level', time: 'Time', clock: 'Clock time', cm: 'cm', cmNote: '', driftTitle: 'Code 3', map: '', noRuns: '' }, ...extra,
});

test('K11 BL268: Drift of several codes draws each other code as its own trace, inside the plot', () => {
  const d = drift({ relative: true, pooled: { code: 3, value: 0, u: 1e-6 } as never, points: visits(0), more: [{ code: 5, points: visits(2e-6), colour: '#D55E00' }, { code: 9, points: visits(-3e-6), colour: '#CC79A7' }] });
  const c = compareList(dIn({ drift: d }));
  const ids = c.traces.map((t) => t.id);
  assert.ok(ids.includes('code:5') && ids.includes('code:9'));
  assert.equal(c.marks, 9, 'three visits of each code');
  const P = c.layout.panels[0];
  assert.ok(P.y0 < -4e-6 && P.y1 > 3e-6, 'the range holds every code');
});

test('K11 BL268: the picked visit is ringed and its readings get a strip of their own under the plot', () => {
  const base = compareList(dIn({ drift: drift() }));
  const r = { fromMs: t0, toMs: t0 + 10e3, kind: 'points' as const, t: Float64Array.from({ length: 50 }, (_, i) => t0 + i * 200), v: Float64Array.from({ length: 50 }, (_, i) => 3e-3 + Math.sin(i) * 1e-6), min: new Float32Array(0), max: new Float32Array(0), mean: 3e-3 };
  const c = compareList(dIn({ drift: drift(), pickVisit: 0, driftReadings: r }));
  const S = c.layout.strip!;
  assert.equal(S.id, 'visit');
  assert.ok(S.plotY > c.layout.panels[0].plotY + c.layout.panels[0].plotH && S.plotY + S.plotH + 26 <= 360);
  assert.ok(c.layout.panels[0].plotH < base.layout.panels[0].plotH);
  assert.deepEqual(c.panels.map((p) => p.id), ['main', 'visit']);
  assert.equal(c.panels[1].xFrom, undefined, 'the strip has its own time axis');
  assert.ok(c.traces.some((t) => t.id === 'visit'));
  // An envelope (a long visit) draws too.
  const e = { ...r, kind: 'envelope' as const, min: Float32Array.from({ length: 20 }, () => 2.999e-3), max: Float32Array.from({ length: 20 }, () => 3.001e-3) };
  const ce = compareList(dIn({ drift: drift(), pickVisit: 0, driftReadings: e }));
  assert.ok(ce.layout.strip && ce.layout.strip.y0 < 2.999e-3 && ce.layout.strip.y1 > 3.001e-3);
});

test('K11 BL266: the pair’s P − N drift is drawn on its own (small) level', () => {
  const d = drift({ diff: true, pooled: { code: 3, value: 0.19, u: 1e-6 } as never, points: visits(0.19) });
  const c = compareList(dIn({ drift: d }));
  assert.equal(c.marks, 3);
  assert.ok(c.layout.panels[0].y0 < 0.19 && c.layout.panels[0].y1 > 0.19);
});
