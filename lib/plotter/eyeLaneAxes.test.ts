// F1 (docs/plotter/notes-F1.md): with several traces in Eye mode, each lane reads the pointer, the cursors and its Y
// zoom on its own axes, and has a legend of its own naming its trace.
import assert from 'node:assert/strict';
import test from 'node:test';
import { formatXValue } from './clock';
import { findNearestAnalogSubplotAtY, hitTestAnyCursor } from './cursors';
import { uniformAxis } from './data/timeAxis';
import { computeLegendBox } from './interaction';
import { computePlotLayout } from './layout';
import { figureXToPx, laneValueX, mapPxToValue, pxToFigureX } from './layoutMap';
import { modeTracesPatch, withLaneEye, laneEye } from './modeTraces';
import { createBaseFigure } from './presets';
import { canvasFigure } from './render/base';
import { layoutBadges } from './render/badges';
import { createRecordingContext } from './render/recording';
import { makeTrace } from './traceData';
import { PLOT_THEMES, type FigureConfig, type ResolvedTrace, type TraceConfig } from './types';
import { clearEyeFolds } from './worker/eyeFold';

(globalThis as Record<string, unknown>).ImageData ??= class {};

const cfg = (id: string, color: string, unit: string): TraceConfig =>
  ({ id, datasetId: 'd', channelId: id, label: id.toUpperCase(), unit, color, visible: true, yAxis: 'left', subplot: 0, lineWidth: 1.5, lineStyle: 'solid', opacity: 1, marker: 'none' }) as unknown as TraceConfig;

/** A square wave of period `p` between `lo` and `hi`. */
function square(id: string, color: string, p: number, lo: number, hi: number, fs = 20e6): ResolvedTrace {
  const n = Math.round(100 * p * fs);
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) y[i] = ((i / fs / p) % 1) < 0.5 ? hi : lo;
  return makeTrace(cfg(id, color, 'V'), uniformAxis(0, 1 / fs, n), y, { xOffset: 0, gain: 1, offset: 0 }, 'analog', undefined, '');
}

function twoLanes(): { traces: ResolvedTrace[]; figure: FigureConfig } {
  clearEyeFolds();
  const traces = [square('a', '#2563eb', 20e-6, 0, 1), square('b', '#dc2626', 8e-6, 0.5, 2.5)];
  const base = createBaseFigure();
  let figure: FigureConfig = { ...base, mode: 'eye', showLegend: true, legendPos: 'upper-right', eye: { ...base.eye, uiPeriod: 20e-6, uiSpan: 1, traceId: 'a' } };
  figure = { ...figure, ...modeTracesPatch(figure, ['a', 'b']) };
  figure = { ...figure, eye: withLaneEye(figure.eye, 'b', { ...laneEye(figure.eye, 'b'), uiPeriod: 8e-6, uiSpan: 1 }) };
  return { traces, figure };
}

test('F1: each eye lane maps X on its own range; the figure X is the first lane\'s', () => {
  const { traces, figure } = twoLanes();
  const L = computePlotLayout(traces, figure, 960, 420);
  const [a, b] = L.subplots;
  assert.equal(L.subplots.length, 2);
  assert.ok(b.x >= a.x + a.width, 'side by side');
  assert.equal(a.xPer, 1);
  assert.ok(Math.abs(b.xPer! - 0.4) < 1e-12, `lane b: 8 µs per 20 µs (${b.xPer})`);
  assert.ok(Math.abs(b.xDomain!.max - 8e-6) < 1e-15);
  // The same share in each lane; the inverse; the lane's own value.
  const v = 5e-6;
  const pa = figureXToPx(v, L.xDomain, a);
  const pb = figureXToPx(v, L.xDomain, b);
  assert.ok(Math.abs((pa - a.x) / a.width - (pb - b.x) / b.width) < 1e-9, 'same share');
  assert.ok(Math.abs(pxToFigureX(pb, L.xDomain, b) - v) < 1e-15);
  assert.ok(Math.abs(laneValueX(v, b) - 2e-6) < 1e-15, 'lane b shows 2 µs');
  // Other layouts are unchanged.
  const line = computePlotLayout(traces, { ...figure, mode: 'line' }, 960, 420);
  assert.equal(line.subplots[0].xPer, undefined);
  assert.equal(figureXToPx(v, line.xDomain, line.subplots[0]), (v - line.xDomain.min) / (line.xDomain.max - line.xDomain.min) * line.subplots[0].width + line.subplots[0].x);
});

test('F1: a Y zoom in a lane changes that lane only', () => {
  const { traces, figure } = twoLanes();
  const L0 = computePlotLayout(traces, figure, 960, 420);
  const z = computePlotLayout(traces, { ...figure, subplotConfigs: { 1: { yLeftLim: [1, 2] } } }, 960, 420);
  assert.deepEqual([z.subplots[1].yLeft.min, z.subplots[1].yLeft.max], [1, 2], 'lane b zoomed');
  assert.deepEqual([z.subplots[0].yLeft.min, z.subplots[0].yLeft.max], [L0.subplots[0].yLeft.min, L0.subplots[0].yLeft.max], 'lane a as it was');
  const z0 = computePlotLayout(traces, { ...figure, subplotConfigs: { 0: { yLeftLim: [0.2, 0.4] } } }, 960, 420);
  assert.deepEqual([z0.subplots[0].yLeft.min, z0.subplots[0].yLeft.max], [0.2, 0.4], 'lane a by its own limit');
  assert.deepEqual([z0.subplots[1].yLeft.min, z0.subplots[1].yLeft.max], [L0.subplots[1].yLeft.min, L0.subplots[1].yLeft.max]);
  assert.deepEqual([computePlotLayout(traces, { ...figure, yLeftLim: [0.1, 0.3] }, 960, 420).subplots[0].yLeft.min], [0.1], 'and by the figure\'s');
});

test('F1: hover badges and cursors read the lane under the pointer', () => {
  const { traces, figure } = twoLanes();
  const L = computePlotLayout(traces, figure, 960, 420);
  const b = L.subplots[1];
  const px = b.x + b.width * 0.25;
  const py = b.y + b.height * 0.3;
  const badges = layoutBadges(L, traces, PLOT_THEMES['mpl-default'], { hover: { px, py, samples: null }, cursors: null, xUnit: 's' }, (s) => s.length * 6.3);
  const x = badges.find((g) => g.axis === 'x' && g.of === 'hover')!;
  assert.equal(x.text, formatXValue(mapPxToValue(px, b.xDomain!, b.x, b.width), 's', null), 'lane b\'s own time');
  assert.equal(x.text, formatXValue(2e-6, 's', null), '2 µs, a quarter of 8 µs');
  assert.ok(x.x >= b.x - 30 && x.y >= b.y + b.height, 'under lane b');
  const y = badges.find((g) => g.axis === 'yl' && g.of === 'hover')!;
  assert.equal(y.sub, 1);
  // The nearest lane takes the pointer's X too; a V cursor at the figure's 5 µs is hit at its place in lane b.
  assert.equal(findNearestAnalogSubplotAtY(py, L, px)?.index, 1);
  assert.equal(findNearestAnalogSubplotAtY(py, L)?.index, 0, 'without X: the first of the row (time plots)');
  const cursors = { enabled: true, a: 5e-6, b: 15e-6 };
  const hit = hitTestAnyCursor(figureXToPx(5e-6, L.xDomain, b), b.y + b.height / 2, cursors, L);
  assert.equal(hit?.cursorId, 'a');
});

test('F1: a legend in each eye lane, naming its trace', () => {
  const { traces, figure } = twoLanes();
  const fig = canvasFigure(createRecordingContext([]), traces, figure, 960, 420, { isSiteDark: false, transparentBg: false, cursors: undefined as never });
  const [a, b] = fig.subplots;
  assert.deepEqual(fig.legend!.entries.map((e) => e.label), ['A']);
  assert.equal(fig.laneLegends?.length, 1);
  const lb = fig.laneLegends![0];
  assert.deepEqual(lb.entries.map((e) => e.label), ['B']);
  assert.equal(lb.subplot, 1);
  const inside = (box: { x: number; y: number; width: number; height: number }, s: { x: number; y: number; width: number; height: number }) => box.x >= s.x && box.x + box.width <= s.x + s.width && box.y >= s.y && box.y + box.height <= s.y + s.height;
  assert.ok(inside(fig.legend!.box, a) && inside(lb.box, b), 'each in its lane');
  // The drag hit-test's legend is the first lane's; one lane or a time plot: one legend as before.
  const L = computePlotLayout(traces, figure, 960, 420);
  assert.deepEqual(computeLegendBox(L, figure)!.items.map((t) => t.config.id), ['a']);
  const line = canvasFigure(createRecordingContext([]), traces, { ...figure, mode: 'line' }, 960, 420, { isSiteDark: false, transparentBg: false, cursors: undefined as never });
  assert.equal(line.laneLegends, undefined);
  assert.deepEqual(line.legend!.entries.map((e) => e.label), ['A', 'B']);
});
