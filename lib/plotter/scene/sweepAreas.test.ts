// BL754: the fill between two traces and the X-Y view with families of runs, drawn run by run: no area and no line may
// reach from one run's end to the next run's start. The runs are level lines at known heights (run k at 2·(k + 1) V,
// the plain trace at 1 V), so what each area may touch is known by hand; the X-Y runs are straight lines of their own.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { SweepInfo } from '../../waveforms/spiceSweep';
import { IDENTITY_TRANSFORM } from '../data/draw';
import { detectTimeAxis } from '../data/timeAxis';
import { XYReducer } from '../data/xy';
import { exportPlotTikz, generateMatplotlibCode } from '../exportCode';
import { renderFixtures } from '../render/renderFixtures';
import { runColours } from '../sweepView';
import { makeTrace } from '../traceData';
import type { FigureConfig, ResolvedTrace, TraceConfig } from '../types';
import { CODE_CAPS } from './code';
import { exportDisplayList, exportFigure } from './export';
import { type DLPath, walkItems } from './list';

const FX = renderFixtures()[0];
const FIG: FigureConfig = {
  ...FX.figure, mode: 'line', xScale: 'linear', subplotMode: 'single', subplotConfigs: {}, title: '', xLim: [0, 1], yLeftLim: [0, 10], refLines: [], spans: [], markers: [], annotations: [],
};
const cfg = (id: string, over: Partial<TraceConfig>): TraceConfig => ({
  id, datasetId: 'd', channelId: id, label: id, unit: 'V', visible: true, color: '#d55e00', lineWidth: 2, lineStyle: 'solid', marker: 'none', markerSize: 4, opacity: 1, yAxis: 'left', subplot: 0, ...over,
});
const P = 21;

function make(id: string, x: number[], y: number[], sweep: SweepInfo | undefined, over: Partial<TraceConfig> = {}): ResolvedTrace {
  return makeTrace(cfg(id, over), detectTimeAxis(Float64Array.from(x)), Float64Array.from(y), IDENTITY_TRANSFORM, 'analog', undefined, id, sweep);
}
/** `R` runs over X 0…1, run k with y(k, x). */
function family(id: string, R: number, y: (k: number, x: number) => number, over: Partial<TraceConfig> = {}, names = (k: number) => k + 1): ResolvedTrace {
  const xs: number[] = [];
  const ys: number[] = [];
  const runs: SweepInfo['runs'] = [];
  for (let k = 0; k < R; k++) {
    runs.push({ start: xs.length, count: P, label: `r=${names(k)}`, values: [names(k)] });
    for (let i = 0; i < P; i++) {
      xs.push(i / (P - 1));
      ys.push(y(k, i / (P - 1)));
    }
  }
  return make(id, xs, ys, { params: ['r'], runs, from: 'log' }, over);
}
const level = (k: number) => 2 * (k + 1);
const flat = (id: string, y: number, over: Partial<TraceConfig> = {}) => make(id, [0, 0.5, 1], [y, y, y], undefined, over);

/** The figure's list and its lane's inverse maps. */
function drawn(traces: ResolvedTrace[], fig = FIG) {
  const { scene } = exportFigure(traces, fig, FX.cursors, 960, false, false);
  const { list } = exportDisplayList(traces, fig, FX.cursors, 960, false, false);
  const s = scene.subplots[0];
  const xd = scene.x.domain;
  const yd = s.yLeft!.domain;
  return {
    paths: [...walkItems(list.items)].filter((i): i is DLPath => i.k === 'path'),
    X: (px: number) => xd.min + ((px - s.x) / s.width) * (xd.max - xd.min),
    Y: (py: number) => yd.min + (1 - (py - s.y) / s.height) * (yd.max - yd.min),
  };
}
/** Each fill of the figure: the distinct heights its outline touches (V), how often its X turns back, its colour. */
function areas(traces: ResolvedTrace[], fig = FIG) {
  const { paths, X, Y } = drawn(traces, fig);
  return paths.filter((p) => p.close && p.fill && p.alpha === 0.16).map((p) => {
    const heights = new Set<number>();
    let turns = 0;
    let dir = 1;
    for (let i = 0; i < p.xy.length; i += 2) {
      heights.add(Math.round(Y(p.xy[i + 1]) * 1e6) / 1e6);
      const d = i === 0 ? 0 : Math.sign(Math.round((X(p.xy[i]) - X(p.xy[i - 2])) * 1e6));
      if (d !== 0 && d !== dir) {
        turns++;
        dir = d;
      }
    }
    return { heights: [...heights].sort((a, b) => a - b), turns, colour: p.fill };
  });
}
/** The polygons of a TikZ document's fills: their distinct heights. */
const texAreas = (doc: string) => [...doc.matchAll(/\\addplot\[fill=[^\n]*coordinates \{([^}]*)\}/g)].map((m) => [...new Set([...m[1].matchAll(/,([^,()]+)\)/g)].map((v) => Number(v[1])))].sort((a, b) => a - b));

test('a fill between a family and another trace is an area per shown run, in the run\'s colour', () => {
  const f = family('f', 3, level, { fillBetweenTraceId: 'p' });
  const p = flat('p', 1);
  const colours = runColours(f.sweep!, undefined, false)!;
  assert.deepEqual(areas([f, p]), [0, 1, 2].map((k) => ({ heights: [1, level(k)], turns: 1, colour: colours[k] })));
  assert.deepEqual(texAreas(exportPlotTikz([f, p], FIG, FX.cursors)), [[1, 2], [1, 4], [1, 6]]);
  assert.equal(generateMatplotlibCode([f, p], FIG, FX.cursors).match(/\.fill\(/g)?.length, 3);
  const hidden = family('f', 3, level, { fillBetweenTraceId: 'p', sweepView: { hidden: [1] } });
  assert.deepEqual(areas([hidden, p]).map((a) => a.heights), [[1, 2], [1, 6]]);
  // The other way round: the plain trace's fill, in its own colour.
  const q = flat('p', 1, { fillBetweenTraceId: 'f', color: '#0072b2' });
  assert.deepEqual(areas([family('f', 3, level), q]), [0, 1, 2].map((k) => ({ heights: [1, level(k)], turns: 1, colour: '#0072b2' })));
});

test('a fill between two families joins run k with run k, and nothing when their runs differ', () => {
  const f = family('f', 3, level, { fillBetweenTraceId: 'g' });
  assert.deepEqual(areas([f, family('g', 3, (k) => level(k) + 1)]).map((a) => a.heights), [[2, 3], [4, 5], [6, 7]]);
  assert.deepEqual(areas([f, family('g', 3, (k) => level(k) + 1, { sweepView: { hidden: [0] } })]).map((a) => a.heights), [[4, 5], [6, 7]]);
  const other = family('g', 3, level, {}, (k) => k + 10);
  assert.deepEqual(areas([f, other]), []);
  assert.deepEqual(texAreas(exportPlotTikz([f, other], FIG, FX.cursors)), []);
});

test('the areas of many runs stay within the TikZ\'s points', () => {
  const doc = exportPlotTikz([family('f', 500, () => 5, { fillBetweenTraceId: 'p' }), flat('p', 1)], FIG, FX.cursors);
  const fills = [...doc.matchAll(/\\addplot\[fill=[^\n]*/g)].map((m) => (m[0].match(/\(/g) ?? []).length);
  assert.equal(fills.length, CODE_CAPS.runs);
  assert.ok(fills.reduce((a, b) => a + b, 0) <= 1.2 * CODE_CAPS.fillPoints);
});

const XY: FigureConfig = { ...FIG, mode: 'xy', xyXTraceId: 'u', xLim: null, yLeftLim: null };
/** Run k goes from (0, k) to (1, k + 1). */
const pair = (over: Partial<TraceConfig> = {}) => [family('u', 3, (_, x) => x), family('v', 3, (k, x) => k + x, over)];

test('an X-Y curve of a family is a curve per shown run', () => {
  for (const [over, runs] of [[{}, [0, 1, 2]], [{ sweepView: { hidden: [1] } }, [0, 2]]] as const) {
    const traces = pair(over as Partial<TraceConfig>);
    const { paths, X, Y } = drawn(traces, XY);
    const curve = paths.find((p) => p.stroke?.color === '#d55e00' && p.xy.length >= 2 * P * runs.length)!;
    assert.equal(curve.xy.length, 2 * P * runs.length);
    assert.deepEqual(Array.from(curve.starts!), runs.map((_, i) => i * P));
    runs.forEach((k, i) => {
      for (let j = 0; j < P; j++) {
        const o = 2 * (i * P + j);
        const x = X(curve.xy[o]);
        assert.ok(Math.abs(x - j / (P - 1)) < 1e-9 && Math.abs(Y(curve.xy[o + 1]) - k - x) < 1e-9, `run ${k}, sample ${j}`);
      }
    });
    const doc = [...exportPlotTikz(traces, XY, FX.cursors).matchAll(/\\addplot\[draw=[^\n]*coordinates \{([^}]*)\}/g)].map((m) => [...m[1].matchAll(/\(([^,()]+),([^,()]+)\)/g)].map((v) => [Number(v[1]), Number(v[2])]));
    assert.equal(doc.length, runs.length);
    doc.forEach((pts, i) => assert.ok(pts.length === P && pts.every(([x, y]) => Math.abs(y - x - runs[i]) < 1e-6)));
    const py = generateMatplotlibCode(traces, XY, FX.cursors);
    assert.ok(py.includes(`for i, n in [${runs.map((k) => `(${k * P}, ${P})`).join(', ')}]:`) && py.includes('.plot(y_1[i:i + n], y_2[i:i + n], '), 'the script slices the runs');
  }
  // Beside a trace on another X the data file cannot hold them: the script brings the points.
  const py = generateMatplotlibCode([flat('p', 1), ...pair()], XY, FX.cursors);
  assert.ok(py.includes('.plot(xs, ys, ') && !py.includes('.plot(y_2, y_3'));
});

test('the X-Y reduction never joins two runs and reads only the runs asked for', () => {
  const W = 40;
  const n = 6000;
  let seed = 11;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const x = Float64Array.from({ length: n }, rnd);
  const y = Float64Array.from({ length: n }, rnd);
  const runs = [{ start: 0, count: 2500 }, { start: 3000, count: 1 }, { start: 3500, count: 2500 }];
  const grid = { xMin: 0, xMax: 1, yMin: 0, yMax: 1, width: W, height: W };
  const r = new XYReducer();
  for (const list of [runs, runs.slice(1, 2)]) {
    const count = r.reduce(x, y, grid, { runs: list });
    const of = (i: number) => list.findIndex((q) => i >= q.start && i < q.start + q.count);
    const cell = (i: number) => Math.floor(y[i] * W) * W + Math.floor(x[i] * W);
    const drawnCells = new Set<number>();
    for (let k = 0; k < count; k++) {
      const i = r.indices[k];
      if (i < 0) continue;
      assert.ok(of(i) >= 0, `${i} is in no run asked for`);
      if (k > 0 && r.indices[k - 1] >= 0) assert.equal(of(i), of(r.indices[k - 1]), 'a segment joins two runs');
      drawnCells.add(cell(i));
    }
    for (const q of list) for (let i = q.start; i < q.start + q.count; i++) assert.ok(drawnCells.has(cell(i)), 'an occupied cell is empty');
  }
});
