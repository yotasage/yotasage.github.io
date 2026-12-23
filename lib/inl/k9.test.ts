// K9 of the backlog sweep (docs/inl-dnl/notes-K9.md): the charts' items BL290, BL269, BL460, BL429, BL423, BL425 and
// BL426 (BL424's tip is checked in the browser by ui-k9.mjs).
import assert from 'node:assert/strict';
import test from 'node:test';
import { codeTicks, inView, pieces, resultsList, type ResultsInput } from './chart/results';
import { divergingColour, mapMid } from './chart/compareMap';
import { bitsPnData } from './chart/arch';
import { goldenCases } from './plot/goldenCases';
import { goldenCasesB } from './plot/goldenCasesB';
import { linearPanel, type ChartView } from './plot/frame';
import { compareList, type CompareInput } from './chart/compare';
import { fitY } from './plot/fitView';
import { boxZoom, panBy, zoomAt } from './plot/view';
import { dragZoomAxes } from './plot/drag';
import { oneToOne, pairPartners, pairSweepViews } from './pairSweep';
import type { LogView } from './types';
import type { BitWeightResult } from './bitweights';

type Item = { k: string; items?: Item[]; xy?: Float64Array; stroke?: { color: string; width: number } };
function flat(items: readonly Item[], out: Item[] = []): Item[] {
  for (const it of items) {
    out.push(it);
    if (it.items) flat(it.items, out);
  }
  return out;
}

test('BL460: a code axis keeps the plotter\'s whole ticks, and makes whole ones (at least two) where it gave 2.5 or 0.5 steps', () => {
  const kept = { ticks: [0, 2, 4, 6].map((v) => ({ value: v, label: String(v) })), minorTicks: [1, 3, 5] };
  assert.equal(codeTicks(-0.75, 6.75, kept), kept);
  const narrow = codeTicks(0.25, 7.75, { ticks: [{ value: 5, label: '5.0' }, { value: 2.5, label: '2.5' }].sort((a, b) => a.value - b.value), minorTicks: [] });
  assert.ok(narrow.ticks.length >= 2, `${narrow.ticks.length} ticks`);
  for (const t of narrow.ticks) {
    assert.ok(Number.isInteger(t.value));
    assert.equal(t.label, String(t.value));
  }
  assert.deepEqual(narrow.ticks.map((t) => t.value), [2, 4, 6]);
});

test('BL460: the step is made smaller until two whole ticks fit', () => {
  const r = codeTicks(0.25, 7.75, { ticks: [{ value: 5, label: '5.0' }], minorTicks: [] });
  assert.ok(r.ticks.length >= 2);
  assert.ok(r.ticks.every((t) => Number.isInteger(t.value) && !t.label.includes('.')));
  const half = codeTicks(-0.5, 2.5, { ticks: [0, 0.5, 1, 1.5, 2].map((v) => ({ value: v, label: v.toFixed(1) })), minorTicks: [] });
  assert.deepEqual(half.ticks.map((t) => t.label), ['0', '1', '2']);
});

test('BL425: pieces leave out the points far outside the x domain and keep one either side; none without a domain', () => {
  const xs = Float64Array.from({ length: 1000 }, (_, i) => i);
  const ys = Float64Array.from(xs, (x) => Math.sin(x));
  const id = (v: number) => v;
  assert.equal(pieces(xs, ys, null, id, id).xy.length / 2, 1000);
  assert.equal(pieces(xs, ys, null, id, id, -0.75, 999.75).xy.length / 2, 1000);
  const z = pieces(xs, ys, null, id, id, 100.2, 109.8);
  assert.deepEqual(Array.from(z.xy.filter((_, k) => k % 2 === 0)), Array.from({ length: 11 }, (_, i) => 100 + i));
  assert.deepEqual(z.starts, [0]);
  // A domain between two codes keeps the segment that crosses it.
  assert.equal(pieces(xs, ys, null, id, id, 5.2, 5.4).xy.length / 2, 2);
  assert.ok(inView(xs, 100, 100.2, 109.8) && inView(xs, 110, 100.2, 109.8) && !inView(xs, 99, 100.2, 109.8));
});

test('BL425: a zoomed DNL and INL chart emit only the codes about the view; the default view draws them all', () => {
  const c = goldenCases().find((q) => q.name === 'dnl-owner-carries')!;
  const all = c.build() as unknown as { marks: number; list: { items: Item[] } };
  const view: ChartView = { panels: { main: { x: [20.5, 30.5] } } };
  const zoom = c.build({ view }) as unknown as { marks: number };
  assert.equal(all.marks, 63);
  assert.ok(zoom.marks >= 10 && zoom.marks <= 13, `${zoom.marks}`);
  const inl = goldenCases().find((q) => q.name === 'inl-owner-all')!;
  const zi = inl.build({ view }) as unknown as { marks: number };
  assert.ok(zi.marks >= 10 && zi.marks <= 13, `${zi.marks}`);
});

test('BL290: the DNL chart draws the bit weights\' predicted DNL as a tick across every carry bar in view', () => {
  const c = goldenCases().find((q) => q.name === 'dnl-owner-carries')!;
  const input = c.input!().input as ResultsInput;
  const marks = (input.carries ?? []).filter((m) => Number.isFinite(m.predicted));
  assert.ok(marks.length >= 3);
  const out = resultsList(input);
  assert.ok(out.traces.some((t) => t.id === 'predicted'));
  const items = flat(out.list.items as unknown as Item[]);
  const ink = input.theme.ink;
  const tick = items.find((it) => it.k === 'path' && it.stroke?.width === 2 && it.stroke.color === ink);
  assert.ok(tick?.xy);
  assert.equal(tick!.xy!.length, marks.length * 4);
  // Hidden with its trace.
  const hid = resultsList({ ...input, style: { traces: { predicted: { hidden: true } } } });
  assert.equal(flat(hid.list.items as unknown as Item[]).filter((it) => it.k === 'path' && it.stroke?.width === 2 && it.stroke.color === ink).length, 0);
});

test('BL290: P and N Bits side by side: two bar series in each log\'s own LSB, no residual strip; null without both', () => {
  const fit = (e: number[]) => ({ lsbV: 1e-3, weights: e.map((v, k) => ({ kind: 'bit', index: k, errorLsb: v, errorU: 0.01, k95: 2 })), codes: [], residualLsb: [], rmsResidualLsb: 0, explained: 0 });
  const bw = (e: number[]) => ({ combined: fit(e), runs: [], changes: [] }) as unknown as BitWeightResult;
  const d = bitsPnData(bw([0.1, -0.2, 0.05]), bw([0.02, 0.3, -0.1]), '95', ['A', 'B'], ['#111111', '#222222'])!;
  assert.deepEqual(d.series.map((s) => [s.id, s.name, s.colour, s.style]), [['p', 'A', '#111111', 'bar'], ['n', 'B', '#222222', 'bar']]);
  assert.deepEqual(Array.from(d.series[1].values), [0.02, 0.3, -0.1]);
  assert.deepEqual(Array.from(d.series[0].bars), [0.02, 0.02, 0.02]);
  assert.equal(d.residual, null);
  assert.equal(d.largest!.series, 1);
  assert.equal(bitsPnData(bw([0.1]), null, '95', ['A', 'B'], ['', '']), null);
});

test('BL269: the Runs map\'s middle is the plot\'s colour on a dark plot, the fixed light one on a light plot', () => {
  assert.deepEqual(mapMid('#ffffff'), [0xf4, 0xf1, 0xec]);
  assert.deepEqual(mapMid('#1e2127'), [0x1e, 0x21, 0x27]);
  assert.deepEqual(mapMid('rgb(0, 0, 0)'), [0, 0, 0]);
  assert.deepEqual(mapMid('oklch(0.2 0 0)'), [0xf4, 0xf1, 0xec]);
  assert.equal(divergingColour(0), 'rgb(244, 241, 236)');
  assert.equal(divergingColour(0, mapMid('#000')), 'rgb(0, 0, 0)');
  assert.equal(divergingColour(1, mapMid('#000')), 'rgb(213, 94, 0)');
});

test('BL269: a fixed map scale clamps the colours and writes its ends on the legend', () => {
  const c = goldenCasesB().find((q) => q.name === 'compare-runs-diff')!;
  const input = c.input!().input as CompareInput;
  const texts = (o: unknown) => flat((o as { list: { items: Item[] } }).list.items).filter((it) => it.k === 'text').map((it) => (it as unknown as { text: string }).text);
  const own = texts(compareList(input));
  const t = texts(compareList({ ...input, runs: { ...input.runs!, mapScale: 0.01 } }));
  assert.ok(t.includes('+0.0100') || t.includes('±0.0100'), t.join(' | '));
  assert.ok(!own.includes('+0.0100') && !own.includes('±0.0100'));
});

test('BL429: a panel without a y view takes no y wheel, pan, key zoom, box side or fit', () => {
  const map = linearPanel('map', 50, 200, 400, 60, 0, 63, 0, 2, { xFrom: 'main', yFixed: true });
  const main = linearPanel('main', 50, 10, 400, 170, 0, 63, -1, 1);
  const ps = [main, map];
  const v0: ChartView = { panels: {} };
  assert.equal(JSON.stringify(zoomAt(v0, ps, 'map', { y: 0.5 }, 100, 220)), JSON.stringify(v0));
  assert.equal(JSON.stringify(panBy(v0, ps, 'map', { y: 20 })), JSON.stringify(v0));
  assert.equal(JSON.stringify(fitY(v0, ps, 'map', () => [0, 1])), JSON.stringify(v0));
  const bz = boxZoom(v0, ps, 'map', { x0: 100, x1: 200, y0: 210, y1: 240 });
  assert.ok(bz.panels.main?.x, 'x goes to main');
  assert.equal(bz.panels.map?.y, undefined);
  // A right drag in the map: x only (the column's box); from its y-axis strip: nothing.
  const dz = dragZoomAxes(ps, { x: 100, y: 210 }, { x: 200, y: 250 })!;
  assert.deepEqual(dz.axes, ['x']);
  assert.equal(dragZoomAxes(ps, { x: 40, y: 210 }, { x: 40, y: 250 }), null);
  // The lines' panel keeps its y.
  assert.ok(zoomAt(v0, ps, 'main', { y: 0.5 }, 100, 50).panels.main?.y);
});

function view(log: string, n: number, dt: number, v: (i: number) => number): LogView {
  return {
    log, n, values: Float64Array.from({ length: n }, (_, i) => v(i)), tMs: Float64Array.from({ length: n }, (_, i) => i * dt), timed: false,
    flags: new Uint8Array(n), flagNames: [], partStarts: Int32Array.of(0), partIds: ['p'], intervalMs: dt,
  } as LogView;
}

test('BL423: the sweep pairs P with N\'s nearest reading when N is slower (no holes), one to one when the rates match', () => {
  const clock = { offsetMs: 0, ratePpm: 0, refMs: null, auto: true };
  const p = view('P', 300, 100, (i) => 1 + i * 1e-3);
  const slow = view('N', 100, 300, () => 0.5);
  assert.equal(oneToOne(p, slow), false);
  const s = pairSweepViews(p, slow, clock, 1, 'diff');
  assert.equal(s.paired, 300);
  assert.ok(Array.from(s.diff!.values).every(Number.isFinite));
  const same = view('N', 300, 100, () => 0.5);
  assert.equal(oneToOne(p, same), true);
  assert.equal(pairSweepViews(p, same, clock, 0.5, 'diff').paired, 300);
  // The one-to-one rule as before when asked: a slower N leaves holes.
  const tn = slow.tMs;
  const one = pairPartners(p, tn, slow.n, 150, true);
  assert.ok(Array.from(one).filter((j) => j < 0).length > 100);
  assert.equal(oneToOne(p, { ...slow, intervalMs: 0 }), true);
});


test('BL426: a comparison line of many codes gets its markers once at most 300 of its points are in view, and leaves out the rest', () => {
  const c = goldenCasesB().find((q) => q.name === 'compare-logs-three')!;
  const base = c.input!().input as CompareInput;
  const n = 1000;
  const codes = Float64Array.from({ length: n }, (_, i) => i);
  const line = { name: 'A', colour: '#0072B2', codes, values: Float64Array.from(codes, (x) => 0.1 * Math.sin(x / 30)), bars: null, breakBefore: new Uint8Array(n), id: 'log:A' };
  const input = { ...base, lines: [line] } as CompareInput;
  const markers = (o: unknown) => flat((o as { list: { items: Item[] } }).list.items).filter((it) => it.k === 'markers' && (it as unknown as { color: string }).color === '#0072B2');
  const pts = (o: unknown) => flat((o as { list: { items: Item[] } }).list.items).filter((it) => it.k === 'path' && it.stroke?.color === '#0072B2').reduce((a, it) => a + (it.xy?.length ?? 0) / 2, 0);
  const all = compareList(input);
  assert.equal(markers(all).length, 0);
  assert.equal(pts(all), n);
  const zoom = compareList({ ...input, view: { panels: { main: { x: [400.5, 450.5] } } } });
  assert.equal(markers(zoom).length, 1);
  assert.equal(pts(zoom), 52);
});
