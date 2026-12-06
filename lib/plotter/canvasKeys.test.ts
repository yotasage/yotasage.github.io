import assert from 'node:assert/strict';
import test from 'node:test';
import { canvasItems, canvasReadout, canvasSummary, nextCanvasItem, nudgeCanvasItem, viewKeyLimits } from './canvasKeys';
import type { AxisDomain, PlotLayout } from './layout';
import type { CursorState, FigureConfig, TraceInfo } from './types';

// A hand-made layout: one analog lane 1000 px wide from x = 100, X 0…1 s, Y −1…1 (log variant for the log checks).
const dom = (min: number, max: number, log = false): AxisDomain => ({ min, max, log, ticks: [], minorTicks: [] });
const trace = (id: string, label: string, unit: string) => ({ config: { id, label, unit, visible: true, yAxis: 'left' }, kind: 'analog', runLabel: '' }) as unknown as TraceInfo;
function layout(xLog = false): PlotLayout<TraceInfo> {
  return {
    width: 1200, height: 600, marginLeft: 100, marginRight: 100, marginTop: 50, marginBottom: 50,
    xDomain: xLog ? dom(1, 1000, true) : dom(0, 1), isHistogram: false, isEye: false, isXY: false, xLabel: 'Time [s]',
    subplots: [{ index: 0, x: 100, y: 50, width: 1000, height: 500, kind: 'analog', traces: [trace('t1', 'V(out)', 'V'), trace('t2', 'I(L1)', 'A')], yLeft: dom(-1, 1), yRight: null, yLeftLabel: '', yRightLabel: '' }],
  };
}
const figure = {
  title: 'Step',
  markers: [{ id: 'm1', x: 0.5, y: 0.25, traceId: 't1', label: 'M1', color: '#000', subplot: 0, yAxis: 'left' }],
  annotations: [{ id: 'n1', kind: 'arrow', x: 0.2, y: 0, x2: 0.3, y2: 0.5, text: 'edge', color: '#000', subplot: 0, yAxis: 'left' }],
  spans: [{ id: 's1', orientation: 'v', min: 0.1, max: 0.2, label: 'S1', color: '#000', subplot: 0 }],
} as unknown as FigureConfig;
const cursors: CursorState = { enabled: true, a: 0.25, b: 0.75 };
const t = (key: string, p: Record<string, string | number> = {}) => `${key}(${Object.entries(p).map(([k, v]) => `${k}=${v}`).join(',')})`;

test('canvasItems: cursors, markers, annotations, regions in Tab order; Tab walks them and leaves after the last', () => {
  const items = canvasItems(figure, cursors, layout());
  assert.deepEqual(items.map((it) => `${it.kind}:${it.id}`), ['cursor:a', 'cursor:b', 'marker:m1', 'annotation:n1', 'span:s1']);
  assert.deepEqual(canvasItems(figure, { ...cursors, enabled: false }, layout()).map((it) => it.id), ['m1', 'n1', 's1']);
  assert.deepEqual(nextCanvasItem(items, null, false), items[0]);
  assert.deepEqual(nextCanvasItem(items, items[1], false), items[2]);
  assert.equal(nextCanvasItem(items, items[4], false), undefined);
  assert.deepEqual(nextCanvasItem(items, items[2], true), items[1]);
  assert.equal(nextCanvasItem(items, items[0], true), null);
  assert.equal(nextCanvasItem(items, null, true), undefined);
  assert.equal(nextCanvasItem([], null, false), undefined);
});

test('nudgeCanvasItem: one pixel step and ten, cursors in X or Y, items in both, log axes in even steps', () => {
  const L = layout();
  const one = nudgeCanvasItem({ kind: 'cursor', id: 'a' }, 1, 0, figure, cursors, L);
  assert.ok(one && 'cursors' in one);
  assert.ok(Math.abs((one.cursors.a as number) - (0.25 + 1 / 1000)) < 1e-12);
  const ten = nudgeCanvasItem({ kind: 'cursor', id: 'b' }, -10, 0, figure, cursors, L);
  assert.ok(ten && 'cursors' in ten && Math.abs((ten.cursors.b as number) - (0.75 - 10 / 1000)) < 1e-12);
  assert.equal(nudgeCanvasItem({ kind: 'cursor', id: 'a' }, 0, 1, figure, cursors, L), null, 'a vertical cursor does not move in Y');
  const locked = nudgeCanvasItem({ kind: 'cursor', id: 'a' }, 5, 0, figure, { ...cursors, lockDeltaX: true }, L);
  assert.ok(locked && 'cursors' in locked && Math.abs((locked.cursors.b as number) - (locked.cursors.a as number) - 0.5) < 1e-12);
  const y1 = nudgeCanvasItem({ kind: 'cursor', id: 'y1' }, 0, 1, figure, { ...cursors, yEnabled: true, y1: 0, y1Subplot: 0 }, L);
  assert.ok(y1 && 'cursors' in y1 && Math.abs((y1.cursors.y1 as number) - 2 / 500) < 1e-12, 'up is a larger value');

  const mk = nudgeCanvasItem({ kind: 'marker', id: 'm1' }, 1, -1, figure, cursors, L);
  assert.ok(mk && 'figure' in mk);
  const m = mk.figure.markers?.[0];
  assert.ok(m && Math.abs(m.x - 0.501) < 1e-12 && Math.abs(m.y - (0.25 - 2 / 500)) < 1e-12);
  const ar = nudgeCanvasItem({ kind: 'annotation', id: 'n1' }, 10, 0, figure, cursors, L);
  const a = ar && 'figure' in ar ? ar.figure.annotations?.[0] : undefined;
  assert.ok(a && Math.abs(a.x - 0.21) < 1e-12 && Math.abs((a.x2 as number) - 0.31) < 1e-12 && a.y === 0 && a.y2 === 0.5, 'an arrow moves tip and tail');
  const sp = nudgeCanvasItem({ kind: 'span', id: 's1' }, 100, 0, figure, cursors, L);
  const s = sp && 'figure' in sp ? sp.figure.spans?.[0] : undefined;
  assert.ok(s && Math.abs(s.min - 0.2) < 1e-12 && Math.abs(s.max - 0.3) < 1e-12 && s.followCursors === false);
  assert.equal(nudgeCanvasItem({ kind: 'span', id: 's1' }, 0, 3, figure, cursors, L), null, 'a vertical region does not move in Y');
  assert.equal(nudgeCanvasItem({ kind: 'marker', id: 'gone' }, 1, 0, figure, cursors, L), null);
  assert.equal(nudgeCanvasItem({ kind: 'marker', id: 'm1' }, 1, 0, figure, cursors, null), null);

  // On a log X axis every step is the same ratio.
  const LL = layout(true);
  let v = 10;
  const ratios: number[] = [];
  for (let i = 0; i < 3; i++) {
    const p = nudgeCanvasItem({ kind: 'cursor', id: 'a' }, 10, 0, figure, { ...cursors, a: v }, LL);
    const next = p && 'cursors' in p ? (p.cursors.a as number) : NaN;
    ratios.push(next / v);
    v = next;
  }
  assert.ok(ratios.every((r) => Math.abs(r - 10 ** (30 / 1000)) < 1e-9), `ratios ${ratios.join(', ')}`);
});

test('viewKeyLimits: Left/Right pan a tenth (Shift: half), + and − zoom by 1.25 around the middle', () => {
  const L = layout();
  assert.deepEqual(viewKeyLimits('ArrowRight', false, L)?.map((x) => +x.toFixed(12)), [0.1, 1.1]);
  assert.deepEqual(viewKeyLimits('ArrowLeft', true, L)?.map((x) => +x.toFixed(12)), [-0.5, 0.5]);
  assert.deepEqual(viewKeyLimits('+', false, L)?.map((x) => +x.toFixed(12)), [0.1, 0.9]);
  assert.deepEqual(viewKeyLimits('-', false, L)?.map((x) => +x.toFixed(12)), [-0.125, 1.125]);
  assert.equal(viewKeyLimits('ArrowUp', false, L), null);
  assert.equal(viewKeyLimits('ArrowRight', false, { ...L, isHistogram: true }), null);
  const log = viewKeyLimits('ArrowRight', false, layout(true));
  assert.ok(log && Math.abs(log[0] - 10 ** 0.3) < 1e-9 && Math.abs(log[1] - 10 ** 3.3) < 1e-6, 'a log axis pans by a tenth of its decades');
});

test('canvasSummary and canvasReadout: traces with their lane ranges, the keys, the selection and A/B', () => {
  const s = canvasSummary(layout(), 's', 5, t);
  assert.match(s, /^plotter\.a11y\.summary\(count=2,xmin=0 s,xmax=1 s\)/);
  assert.match(s, /plotter\.a11y\.trace\(name=V\(out\),lane=1,ymin=-1 V,ymax=1 V\)/);
  assert.match(s, /plotter\.a11y\.trace\(name=I\(L1\),lane=1,ymin=-1 A,ymax=1 A\)/);
  assert.match(s, /plotter\.a11y\.help\(count=5\)$/);
  assert.match(canvasSummary(null, 's', 0, t), /^plotter\.a11y\.noTraces\(\) plotter\.a11y\.help\(count=0\)$/);
  const r = canvasReadout({ kind: 'marker', id: 'm1' }, figure, cursors, layout(), 's', t);
  assert.equal(r, 'plotter.a11y.marker(name=M1,x=500 ms,y=250 mV). plotter.a11y.cursorsAB(a=250 ms,b=750 ms,dx=500 ms)');
  assert.equal(canvasReadout(null, figure, { ...cursors, enabled: false }, layout(), 's', t), '');
  assert.match(canvasReadout({ kind: 'span', id: 's1' }, figure, { ...cursors, enabled: false }, layout(), 's', t), /^plotter\.a11y\.span\(name=S1,from=100 ms,to=200 ms\)$/);
});
