// Step V3b of docs/inl-dnl/milestones-2.md: a domain on every chart kind of the second part (compare: runs, pair,
// drift; noise; the drift model and auxiliary charts; the overview) draws only that range inside the plot's clip, its
// ticks stay inside it and the pointer maths (nearestCode, panelAt, driftPointAt, noiseCodeAt, driftIndexAt,
// auxIndexAt, laneAt, xOfTime/timeOfX) inverts the drawn domain; on the overview the view's time domain wins over
// fromMs/toMs, also over a stretch without any log.
import assert from 'node:assert/strict';
import test from 'node:test';
import { walkItems, type DisplayItem, type DisplayList, type DLClip, type DLText } from '../../plotter/scene/list';
import { compareList, driftPointAt, nearestCode, panelAt, type CompareChart, type CompareInput } from '../chart/compare';
import { auxIndexAt, auxList, driftIndexAt, driftModelLayout, driftModelList } from '../chart/driftfit';
import { noiseCodeAt } from '../chart/noise';
import { laneAt, laneRange, overviewChart, overviewLayout, overviewSpan, timeOfX, xOfTime, type EnvelopeSource, type LaneInput, type OverviewInput } from '../chart/overview';
import { LIGHT_THEME as TH, runColour } from '../chart/theme';
import { panelX, panelXValue, panelY, type ChartPanel, type ChartView } from './frame';
import { canonicalText } from './goldenCases';
import { goldenFixturesB } from './goldenCasesB';

const F = goldenFixturesB();
const CW = { code: 'Code', inl: 'INL', diff: 'Run − pooled (LSB)', pooled: 'Pooled', level: 'Level', time: 'Time', clock: 'Clock time', cm: 'Common mode', cmNote: 'cm', driftTitle: 'Code 31', map: 'map', noRuns: 'none', sigma: 'σ (V)', levelV: 'Level (V)', fit: 'fit' };
const DW = { time: 'Time (h)', o: 'o(t) (V)', g: 'g(t) (µV per code)', tRef: 'tRef', run: (n: number) => `run ${n}` };
const num = (s: string) => Number(s.replace('−', '-'));
/** A tick label with an SI prefix (`300m`, `1.5k`) as a number. */
const si = (s: string) => {
  const m = /^([−-]?[\d.]+)\s*([pnµumkMG]?)$/.exec(s.trim());
  const f: Record<string, number> = { p: 1e-12, n: 1e-9, µ: 1e-6, u: 1e-6, m: 1e-3, '': 1, k: 1e3, M: 1e6, G: 1e9 };
  return m ? num(m[1]) * f[m[2]] : NaN;
};
const rectKey = (r: { x: number; y: number; w: number; h: number }) => [r.x, r.y, r.w, r.h].join();
const clips = (l: DisplayList) => l.items.filter((it): it is DLClip => it.k === 'clip');
const inRect = (p: { x: number; y: number; w: number; h: number }, x: number, y: number) => x >= p.x - 1e-9 && x <= p.x + p.w + 1e-9 && y >= p.y - 1e-9 && y <= p.y + p.h + 1e-9;
const ticksUnder = (l: DisplayList, p: ChartPanel) => l.items.filter((it): it is DLText => it.k === 'text' && it.y === p.y + p.h + 3);

/** Every clip is exactly one panel's plot rect (one per panel), and outside the clips no markers and only grid or axis lines. */
function clippedToPanels(list: DisplayList, panels: readonly ChartPanel[]): void {
  assert.deepEqual(clips(list).map(rectKey).sort(), panels.map(rectKey).sort());
  for (const it of list.items) {
    assert.notEqual(it.k, 'markers', 'no markers outside a clip');
    if (it.k === 'path') assert.ok([TH.grid, TH.axis].includes(it.stroke?.color ?? ''), `a path outside the clips is grid or axis: ${it.stroke?.color}`);
  }
}

const cmp = (extra: Partial<CompareInput>): CompareChart =>
  compareList({ width: 640, height: 320, kind: 'runs', theme: TH, guides: { half: true, one: false }, pick: null, hover: null, words: CW, ...extra });

test('a domain on the Runs chart: the pooled codes in it inside the plot, the map sharing x, ticks inside, nearestCode inverting it', () => {
  const view: ChartView = { panels: { main: { x: [20.5, 30.5], y: [-0.4, 0.4] }, map: { y: [5, 9] } } };
  const pooled = F.runs.pooled;
  for (const diffView of [false, true]) {
    const c = cmp({ runs: F.runs, diffView, pick: 25, view });
    const [main, map] = c.panels;
    assert.deepEqual([main.id, main.x0, main.x1, main.y0, main.y1], ['main', 20.5, 30.5, -0.4, 0.4]);
    assert.deepEqual([map.id, map.xFrom, map.x0, map.x1, map.y0, map.y1], ['map', 'main', 20.5, 30.5, 0, F.runs.runs.length], 'the map shares x, its rows stay');
    clippedToPanels(c.list, c.panels);
    // The pooled line's markers (bold, ink) inside the rect: exactly the codes 21…30 inside the y domain.
    const mk = [...walkItems(clips(c.list)[0].items)].find((it) => it.k === 'markers' && it.color === TH.ink && it.size === 2.5)!;
    assert.ok(mk && mk.k === 'markers');
    const shown: number[] = [];
    for (let i = 0; i < mk.xy.length; i += 2) if (inRect(main, mk.xy[i], mk.xy[i + 1])) shown.push(Math.round(panelXValue(main, mk.xy[i])));
    const want = Array.from(pooled.codes).filter((k, i) => k > 20.5 && k < 30.5 && (diffView ? 0 : pooled.inl[i]) >= -0.4 && (diffView ? 0 : pooled.inl[i]) <= 0.4);
    assert.deepEqual(shown, want);
    assert.ok(c.lsbTicks.length >= 3 && c.lsbTicks.every((t) => num(t) >= -0.4 - 1e-9 && num(t) <= 0.4 + 1e-9), c.lsbTicks.join());
    const xt = ticksUnder(c.list, main).map((t) => num(t.text));
    assert.ok(xt.length >= 3 && xt.every((v) => v >= 20.5 && v <= 30.5), xt.join());
    for (const code of [21, 25, 30]) assert.equal(nearestCode(c.layout.panels[0], pooled.codes, panelX(main, code)), code);
  }
});

test('a domain on the Pair chart side by side and stacked: one x for every panel, a y per panel, panelAt and nearestCode on the third', () => {
  const lines = () => [
    { name: 'P', colour: '#0072B2', id: 'p', codes: F.sp.codes, values: F.sp.inl, bars: null, breakBefore: F.sp.breakBefore },
    { name: 'N', colour: '#D55E00', id: 'n', codes: F.sn.codes, values: F.sn.inl, bars: null, breakBefore: F.sn.breakBefore },
    { name: 'D', colour: '#009E73', id: 'diff', codes: F.su.codes, values: F.su.inl, bars: F.su.inlBar, breakBefore: F.su.breakBefore, bold: true },
  ];
  const cmY: [number, number] = [F.cm.min - 1e-4, F.cm.max + 1e-4];
  const view: ChartView = { panels: { main: { x: [10.5, 40.5] }, 'panel:1': { y: [-1, 1] }, cm: { y: cmY } } };
  for (const [w, h] of [[900, 360], [380, 600]]) {
    const c = cmp({ kind: 'pair', lines: lines(), cm: F.cm, side: true, view, width: w, height: h });
    assert.deepEqual(c.panels.map((p) => p.id), ['main', 'panel:1', 'panel:2', 'cm']);
    for (const p of c.panels) assert.deepEqual([p.x0, p.x1], [10.5, 40.5], `${p.id}: x`);
    assert.deepEqual(c.panels.slice(1).map((p) => p.xFrom), ['main', 'main', 'main']);
    assert.deepEqual([c.panels[1].y0, c.panels[1].y1], [-1, 1]);
    assert.notDeepEqual([c.panels[0].y0, c.panels[0].y1], [-1, 1], 'main keeps its fitted y');
    assert.deepEqual([c.panels[3].y0, c.panels[3].y1], cmY);
    clippedToPanels(c.list, c.panels);
    const third = c.panels[2];
    assert.equal(panelAt(c.layout, panelX(third, 20)), c.layout.panels[w >= 600 ? 2 : 0], 'side by side the third panel is found by x');
    for (const code of [11, 20, 40]) assert.equal(nearestCode(c.layout.panels[2], F.su.codes, panelX(third, code)), code);
    assert.deepEqual(c.traces.map((t) => t.id), ['p', 'n', 'diff', 'half', 'cm']);
  }
});

test('a domain on the Drift chart: the visits in it, the time ticks inside the plot, driftPointAt inverting it', () => {
  const d = F.drift;
  const t0 = d.points[0].startMs;
  const view: ChartView = { panels: { main: { x: [t0 + 550e3, t0 + 1250e3], y: [2.998e-3, 3.002e-3] } } };
  const c = cmp({ kind: 'drift', drift: d, hover: 1, view });
  const p = c.panels[0];
  assert.deepEqual([p.x0, p.x1, p.y0, p.y1], [t0 + 550e3, t0 + 1250e3, 2.998e-3, 3.002e-3]);
  clippedToPanels(c.list, c.panels);
  for (const i of [1, 2]) assert.equal(driftPointAt(c.layout, d, panelX(p, d.points[i].ms)), i);
  assert.equal(driftPointAt(c.layout, d, p.x + 1), -1, 'the visit left of the domain is not near its left edge');
  const xt = ticksUnder(c.list, p);
  assert.ok(xt.length >= 2 && xt.every((t) => t.x >= p.x && t.x <= p.x + p.w), xt.map((t) => `${t.text}@${t.x}`).join());
  const yt = c.list.items.filter((it): it is DLText => it.k === 'text' && it.x === p.x - 4);
  assert.ok(yt.length >= 2 && yt.every((t) => t.y >= p.y - 1 && t.y <= p.y + p.h + 1), yt.map((t) => `${t.text}@${t.y}`).join());
  assert.deepEqual(c.traces.map((t) => t.id), ['run:0', 'run:1', 'run:2', 'outside', 'pooled', 'bars']);
  assert.equal(c.traces[0].colour, runColour(0));
});

test('a domain on the Noise chart: the codes in it, ticks inside it, noiseCodeAt inverting it', () => {
  const view: ChartView = { panels: { main: { x: [-4.5, -1.5], y: [0, 4e-4] } } };
  const noise = { series: [F.noise.series[0]] };
  const c = cmp({ kind: 'noise', noise, pick: 31, view });
  const p = c.panels[0];
  assert.deepEqual([p.x0, p.x1, p.y0, p.y1], [-4.5, -1.5, 0, 4e-4]);
  clippedToPanels(c.list, c.panels);
  const pts = F.noise.series[0].pts;
  let checked = 0;
  for (let i = 0; i < pts.codes.length; i++) {
    if (pts.codeX[i] < -4.4 || pts.codeX[i] > -1.6) continue;
    assert.equal(noiseCodeAt(c.layout.panels[0], noise, panelX(p, pts.codeX[i])), pts.codes[i]);
    checked++;
  }
  assert.ok(checked >= 10, `${checked} codes`);
  const xt = ticksUnder(c.list, p).map((t) => num(t.text));
  assert.ok(xt.length >= 3 && xt.every((v) => v >= -4.5 && v <= -1.5), xt.join());
  assert.deepEqual(c.traces.map((t) => t.id), ['log:A', 'fit:log:A']);
});

test('a domain on the drift model and auxiliary charts: o and g share x, driftIndexAt and auxIndexAt invert it', () => {
  const d = F.dm;
  const mid = d.tH[d.tH.length >> 1];
  const x: [number, number] = [mid * 0.8, mid * 1.2];
  const view: ChartView = { panels: { o: { x, y: [-5e-3, 5e-3] }, g: { y: [-50, 50] } } };
  const c = driftModelList({ width: 760, height: 440, data: d, theme: TH, colour: '#0072B2', words: DW, hover: null, view });
  const [o, g] = c.panels;
  assert.deepEqual([o.id, o.x0, o.x1, o.y0, o.y1], ['o', x[0], x[1], -5e-3, 5e-3]);
  assert.deepEqual([g.id, g.xFrom, g.x0, g.x1, g.y0, g.y1], ['g', 'o', x[0], x[1], -50, 50]);
  clippedToPanels(c.list, c.panels);
  const L = driftModelLayout(d, 760, 440, view);
  let n = 0;
  for (let i = 0; i < d.tH.length; i++) if (d.tH[i] > x[0] && d.tH[i] < x[1] && (i === 0 || d.tH[i] !== d.tH[i - 1])) (n++, assert.equal(driftIndexAt(L, d, panelX(o, d.tH[i])), i));
  assert.ok(n >= 3);
  const xt = ticksUnder(c.list, g).map((t) => num(t.text));
  assert.ok(xt.length >= 2 && xt.every((v) => v >= x[0] - 1e-9 && v <= x[1] + 1e-9), xt.join());
  const tref = c.list.items.some((it) => it.k === 'text' && it.text === 'tRef');
  assert.equal(tref, d.tRefH >= x[0] && d.tRefH <= x[1], 'the tRef word only when tRef is in the domain');
  assert.deepEqual(c.traces.map((t) => t.id).slice(0, 4), ['o', 'band:o', 'g', 'band:g']);

  const a = F.auxCode;
  const ax = a.points.map((q) => q.aux).sort((p, q) => p - q);
  const ay = a.points.map((q) => q.v).sort((p, q) => p - q);
  const av: ChartView = { panels: { main: { x: [ax[0], ax[ax.length >> 1]], y: [ay[0], ay[ay.length - 1]] } } };
  const ac = auxList({ width: 640, height: 360, code: a, theme: TH, colour: '#0072B2', words: { x: 'T', y: 'Level', fit: 'fit' }, hover: null, view: av });
  const ap = ac.panels[0];
  assert.deepEqual([ap.x0, ap.x1], av.panels.main.x);
  clippedToPanels(ac.list, ac.panels);
  a.points.forEach((q, i) => {
    if (q.aux < ap.x0 || q.aux > ap.x1) return;
    const j = auxIndexAt(ac.layout, a, panelX(ap, q.aux), panelY(ap, q.v));
    assert.ok(j === i || (a.points[j].aux === q.aux && a.points[j].v === q.v) || Math.hypot(panelX(ap, a.points[j].aux) - panelX(ap, q.aux), panelY(ap, a.points[j].v) - panelY(ap, q.v)) < 1, `${i} → ${j}`);
  });
  assert.deepEqual(ac.traces.map((t) => t.id), Number.isFinite(a.slope) ? ['points', 'fit'] : ['points']);
});

// ---- The overview ----

function envelope(from: number, to: number, w: number, f: (c: number) => number): EnvelopeSource {
  const min = Float32Array.from({ length: w }, (_, c) => f(c) - 0.5);
  const max = Float32Array.from({ length: w }, (_, c) => f(c) + 0.5);
  return { fromMs: from, toMs: to, width: w, kind: 'envelope', min, max, flagged: Uint32Array.from({ length: w }, (_, c) => (c % 10 === 0 ? 1 : 0)), t: new Float64Array(0), v: new Float64Array(0) };
}

function lane(id: string, colour: string): LaneInput {
  const n = 200;
  return {
    id, name: id, unit: 'V', colour, sources: [envelope(0, 1000, 300, (c) => c / 3)], lo: 0, hi: 100, startMs: 0, endMs: 1000,
    bands: { startMs: Float64Array.from({ length: n }, (_, i) => i * 5), endMs: Float64Array.from({ length: n }, (_, i) => i * 5 + 5), colours: Array.from({ length: n }, () => '#888888') },
    runs: [{ startMs: 0, endMs: 1000, label: 'run 1', colour: runColour(0) }], gaps: new Float64Array(0), parts: new Float64Array(0), range: { fromMs: -Infinity, toMs: Infinity }, exclusions: [],
  };
}

test('a domain on the overview: one time axis for every lane, a y per lane, the view winning over fromMs/toMs, the pointer maths inverting it', () => {
  const lanes = [lane('log:A', '#0072B2'), lane('log:B', '#D55E00')];
  const base: OverviewInput = { width: 800, height: 400, fromMs: 0, toMs: 1000, timed: false, lanes, theme: TH, hoverX: null, drag: null };
  const view: ChartView = { panels: { time: { x: [300, 600] }, 'log:B': { y: [20, 60] } } };
  const L = overviewLayout(800, 400, 2);
  const c = overviewChart({ ...base, view }, L);
  assert.deepEqual(c.panels.map((p) => [p.id, p.xFrom, p.x0, p.x1, p.y0, p.y1]), [['log:A', 'time', 300, 600, ...laneRange(0, 100)], ['log:B', 'time', 300, 600, 20, 60]]);
  assert.deepEqual(c.traces.map((t) => t.id), ['log:A', 'log:B', 'flags']);
  // The view wins: the same list as asking for 300…600 with only log:B's y set.
  const same = overviewChart({ ...base, fromMs: 300, toMs: 600, view: { panels: { 'log:B': { y: [20, 60] } } } }, L);
  assert.equal(canonicalText(c.list), canonicalText(same.list));
  assert.deepEqual(overviewSpan({ ...base, view }), [300, 600]);
  assert.deepEqual(overviewSpan(base), [0, 1000]);
  // Each lane's readings in a clip of its panel; the envelope's columns inside the plot.
  const data = clips(c.list).filter((k) => c.panels.some((p) => rectKey(p) === rectKey(k)));
  assert.equal(data.length, 2);
  for (const k of data) for (const it of walkItems(k.items)) if (it.k === 'path' && it.stroke?.color !== TH.grid && it.stroke?.color !== TH.gridMinor) for (let i = 0; i < it.xy.length; i += 2) assert.ok(it.xy[i] >= k.x - 1 && it.xy[i] <= k.x + k.w + 1);
  // The ticks: seconds inside 0.3…0.6.
  const ax = c.list.items.filter((it): it is DLText => it.k === 'text' && it.y === L.axisY + 6).map((t) => si(t.text));
  assert.ok(ax.length >= 2 && ax.every((v) => v >= 0.3 - 1e-9 && v <= 0.6 + 1e-9), ax.join());
  // The pointer maths on the drawn span.
  const [from, to] = overviewSpan({ ...base, view });
  for (const t of [300, 412.5, 600]) {
    const px = xOfTime(L, from, to, t);
    assert.ok(Math.abs(timeOfX(L, from, to, px) - t) < 1e-9 && Math.abs(panelXValue(c.panels[1], px) - t) < 1e-9);
  }
  assert.equal(laneAt(L, c.panels[1].y + 2), 1);
});

test('a time domain without any log on the overview: nothing of the lanes drawn, ticks inside the domain', () => {
  const lanes = [lane('log:A', '#0072B2'), lane('diff', '#009E73')];
  const L = overviewLayout(800, 400, 2);
  const c = overviewChart({ width: 800, height: 400, fromMs: 0, toMs: 1000, timed: false, lanes, theme: TH, hoverX: null, drag: null, view: { panels: { time: { x: [5000, 6000] } } } }, L);
  assert.deepEqual(c.panels.map((p) => [p.x0, p.x1]), [[5000, 6000], [5000, 6000]]);
  const colours = new Set(['#0072B2', '#009E73', TH.flag, '#888888', runColour(0)]);
  const drawn = (it: DisplayItem) => (it.k === 'path' ? it.stroke?.color : it.k === 'markers' ? it.color : it.k === 'rect' ? it.fill : undefined);
  for (const k of clips(c.list)) for (const it of walkItems(k.items)) assert.ok(!colours.has(drawn(it) ?? ''), `nothing of the lanes in the clips: ${JSON.stringify(it).slice(0, 120)}`);
  const ax = c.list.items.filter((it): it is DLText => it.k === 'text' && it.y === L.axisY + 6).map((t) => si(t.text));
  assert.ok(ax.length >= 2 && ax.every((v) => v >= 5 - 1e-9 && v <= 6 + 1e-9), ax.join());
  assert.deepEqual(c.traces.map((t) => t.id), ['log:A', 'diff', 'flags'], 'the lanes stay listed');
});
