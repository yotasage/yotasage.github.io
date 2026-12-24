// BL769: what counts or bounds a family of runs takes the shown runs only, a cursor that snapped to a run reads that run,
// and the eye's unit interval belongs to the run it was measured on. Three runs of 100 samples 10 ms apart: run k is the
// line (k + 1) · 10 + t, so its samples lie in [10, 10.99], [20, 20.99] and [30, 30.99]; the answers are by hand.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { SweepInfo } from '../waveforms/spiceSweep';
import type { EdgeResult } from './edges';
import { generateMatplotlibCode } from './exportCode';
import { eyeFoldHeld, eyeLanesHeld, eyeRunOf } from './eyeHold';
import { eyeAutoUi } from './eyeUi';
import { computePlotLayout } from './layout';
import { figureXToPx, mapValueToPx } from './layoutMap';
import { laneEye, modeTracesPatch, withLaneEye } from './modeTraces';
import { renderFixtures } from './render/renderFixtures';
import { createRecordingContext } from './render/recording';
import { canvasFigure } from './render/base';
import { shownRecord, shownSpans } from './shownRecord';
import { measuredLabel, readRun, type SweepView } from './sweepView';
import { arrayAxis, makeTrace } from './traceData';
import type { CursorState, EyeConfig, FigureConfig, ResolvedTrace, StatsResult, TraceConfig } from './types';
import { Checker } from './validate';
import { checkCursors, checkFigure } from './validateFigure';
import { analysisJob } from './worker/analysis';
import { checkRequest } from './worker/checkRequest';
import { PROTOCOL_VERSION, type AnalysisKey } from './worker/protocol';
import { resolveCursorSample, snapPointToTrace } from './worker/queries';

const N = 100;
const SWEEP: SweepInfo = { params: ['r'], from: 'log', runs: [1, 2, 4].map((v, k) => ({ start: k * N, count: N, label: `r=${v}k`, values: [v * 1000] })) };
const FX = renderFixtures()[0];
const BASE: FigureConfig = { ...FX.figure, subplotMode: 'single', subplotConfigs: {}, title: '', xLim: null as unknown as FigureConfig['xLim'], yLeftLim: null as unknown as FigureConfig['yLeftLim'], refLines: [], spans: [], markers: [], annotations: [] };
const yOf = (k: number, i: number) => (k + 1) * 10 + i / 100;

function trace(runs: number[], sweepView?: SweepView, id = 'a', wide = true): ResolvedTrace {
  const config = { id, datasetId: 'd', channelId: id, label: 'V(out)', unit: 'V', visible: true, color: '#d55e00', lineWidth: 2, lineStyle: 'solid', marker: 'none', markerSize: 4, opacity: 1, yAxis: 'left', subplot: 0, ...(sweepView ? { sweepView } : {}) } as TraceConfig;
  const x = Float64Array.from(runs.flatMap(() => Array.from({ length: N }, (_, i) => i / 100)));
  const y = runs.flatMap((k) => Array.from({ length: N }, (_, i) => yOf(k, i)));
  return makeTrace(config, arrayAxis(x), wide ? Float64Array.from(y) : Float32Array.from(y), { xOffset: 0, gain: 1, offset: 0 }, 'analog', undefined, '', runs.length > 1 ? SWEEP : undefined);
}
const family = (view?: SweepView, id = 'a') => trace([0, 1, 2], view, id);
function job<T>(kind: AnalysisKey['kind'], tr: ResolvedTrace, params?: AnalysisKey['params'], range: AnalysisKey['range'] = null): T {
  const g = analysisJob({ key: { kind, traceId: 'a', dataRev: 0, range, params }, trace: tr });
  for (;;) {
    const r = g.next();
    if (r.done) return r.value as T;
  }
}
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} for ${b}`);

test('the record of the shown runs: the record itself when nothing is hidden, else the shown samples in their order', () => {
  const all = family();
  assert.equal(shownRecord(all), all);
  assert.equal(shownSpans(all), null);
  const plain = trace([1], { hidden: [0] });
  assert.equal(shownRecord(plain), plain, 'a trace without runs');
  const two = family({ hidden: [1] });
  const r = shownRecord(two);
  assert.equal(shownRecord(two), r, 'made once');
  assert.deepEqual([...r.y], [...Array.from({ length: N }, (_, i) => yOf(0, i)), ...Array.from({ length: N }, (_, i) => yOf(2, i))]);
  assert.equal(r.x[N], 0);
  assert.deepEqual(shownSpans(two), [[0, 100], [200, 300]]);
  assert.deepEqual(shownSpans(family({ hidden: [0] })), [[100, 300]], 'neighbours are one stretch');
  assert.equal(shownRecord(family({ hidden: [0, 1, 2] })).y.length, 0);
  assert.ok(shownRecord(trace([0, 1, 2], { hidden: [1] }, 'a', false)).values instanceof Float32Array);
});

test('the histogram and its statistics count the shown runs only', () => {
  const fig: FigureConfig = { ...BASE, mode: 'histogram', histogram: { ...BASE.histogram, bins: 20, density: false, traceId: 'a' } };
  const hist = (view?: SweepView) => computePlotLayout([family(view)], fig, 800, 500).cachedHistogram!;
  assert.deepEqual([hist().totalCount, hist().edges[0]], [300, 10]);
  near(hist().edges[20], 30.99, 1e-9, 'highest of every run');
  const h = hist({ hidden: [0] });
  assert.deepEqual([h.totalCount, h.edges[0], h.heights.reduce((a, b) => a + b, 0)], [200, 20, 200]);
  near(h.mean, 25.495, 1e-9, 'mean of runs 2 and 3');
  // Several traces on shared bins.
  const multi: FigureConfig = { ...fig, histogram: { ...fig.histogram, moreTraceIds: ['b'] } };
  const m = computePlotLayout([family({ hidden: [2] }), trace([0], undefined, 'b')], multi, 800, 500).cachedHistograms!;
  assert.deepEqual(m.map((t) => t.stats.count), [200, 100]);
  near(m[0].data.edges[20], 20.99, 1e-9, 'the shared bins end at the highest shown sample');
  // The dock's table under the histogram.
  const s = job<StatsResult>('stats', family({ hidden: [0], run: 2 }), { sweep: {} });
  assert.deepEqual([s.count, s.min, s.max, 'family' in s], [200, 20, 30.99, false]);
  near(s.mean, h.mean, 1e-9, 'the table’s mean is the plot’s');
  assert.equal(job<StatsResult>('stats', family(), { sweep: {} }).count, 300);
});

test('the script’s histogram counts the shown runs’ rows of the data file', () => {
  const fig: FigureConfig = { ...BASE, mode: 'histogram', histogram: { ...BASE.histogram, bins: 20, density: false, traceId: 'a' } };
  const some = generateMatplotlibCode([family({ hidden: [1] })], fig);
  assert.match(some, /rows = np\.r_\[0:100, 200:300\]\nvals = (\w+)\[rows\]\[np\.isfinite\(\1\[rows\]\)\]/);
  const every = generateMatplotlibCode([family()], fig);
  assert.doesNotMatch(every, /rows/);
  assert.match(every, /vals = (\w+)\[np\.isfinite\(\1\)\]/);
});

test('Fit Y takes the shown runs, over the whole X and in a window, linear and log', () => {
  const b = (kind: 'yFit' | 'yFitLog', view?: SweepView, range: AnalysisKey['range'] = null) => job<{ min: number; max: number } | null>(kind, family(view), undefined, range);
  assert.deepEqual(b('yFit'), { min: 10, max: 30.99 });
  assert.deepEqual(b('yFit', { hidden: [2] }), { min: 10, max: 20.99 });
  assert.deepEqual(b('yFitLog', { hidden: [0] }), { min: 20, max: 30.99 });
  assert.deepEqual(b('yFit', { hidden: [0, 2] }, [0.25, 0.5]), { min: 20.25, max: 20.5 });
  assert.equal(b('yFit', { hidden: [0, 1, 2] }), null);
});

test('a cursor that snapped to a run reads that run and is named by it; hidden, it reads the measured one', () => {
  const tr = family();
  const fig: FigureConfig = { ...BASE, mode: 'line' };
  const layout = computePlotLayout([tr], fig, 800, 500);
  const sub = layout.subplots[0];
  const at = (k: number) => [figureXToPx(0.5, layout.xDomain, sub), mapValueToPx(yOf(k, 50), sub.yLeft, sub.y, sub.height, true)] as const;
  for (const mode of ['closest', 'selected'] as const) {
    for (const k of [0, 1, 2]) {
      const p = snapPointToTrace(...at(k), layout, mode, 'a')!;
      assert.equal(p.run, k, `${mode}, run ${k}`);
      near(p.y, yOf(k, 50), 1e-9, `${mode}, run ${k}`);
    }
  }
  const read = (t: ResolvedTrace, run?: number, mode: 'closest' | 'selected' = 'closest', id: string | null = 'a') => resolveCursorSample(0.5, id, mode, t, [t], run).y;
  assert.deepEqual([read(tr, 2), read(tr, 1), read(tr)], [30.5, 20.5, 10.5]);
  assert.equal(read(tr, 2, 'selected'), 10.5, 'snapped to the selected trace: the measured run');
  assert.equal(read(tr, 2, 'closest', null), 10.5, 'on no trace of its own');
  assert.equal(read(family({ hidden: [2], run: 1 }), 2), 20.5, 'its run hidden: the measured one');
  assert.equal(read(tr, 9), 10.5);
  assert.equal(measuredLabel(tr, readRun(SWEEP, undefined, 2)), 'V(out) (r=4k)');
  // The exports' dots.
  const cursors: CursorState = { enabled: true, a: 0.5, b: 0.75, snapMode: 'closest', aTraceId: 'a', aRun: 2, bTraceId: 'a', bRun: 1 };
  const scene = canvasFigure(createRecordingContext([], undefined, 1), [tr], fig, 800, 500, { isSiteDark: false, cursors });
  assert.deepEqual(scene.cursors.slice(0, 2).map((c) => c.sample?.y), [30.5, 20.75]);
  // A trace without runs carries none.
  const plain = trace([1]);
  const pl = computePlotLayout([plain], fig, 800, 500);
  assert.equal('run' in snapPointToTrace(400, 200, pl, 'closest', 'a')!, false);
});

test('the runs of cursors and eyes pass the checks of a saved file and of the core’s messages; bad ones do not', () => {
  const c = checkCursors(new Checker(), 'c', { enabled: true, a: 0, b: 1, aRun: 2, bRun: 0 });
  assert.deepEqual([c.aRun, c.bRun], [2, 0]);
  assert.equal('aRun' in checkCursors(new Checker(), 'c', { enabled: true, a: 0, b: 1 }), false);
  assert.notEqual(checkCursors(new Checker(), 'c', { enabled: true, a: 0, b: 1, aRun: 1.5 }).aRun, 1.5);
  const eye = checkFigure(new Checker(), 'f', { ...BASE, eye: { ...BASE.eye, traceId: 'a', uiFrom: 'period', uiTraceId: 'a', uiRun: 2 } })!.eye;
  assert.equal(eye.uiRun, 2);
  const ask = (aRun: unknown) => checkRequest({ v: PROTOCOL_VERSION, type: 'cursors', seq: 1, a: 0, b: 1, aTraceId: 'a', bTraceId: null, aRun, bRun: undefined, snapMode: 'closest', activeTraceId: 'a', rows: false }) as { ok: boolean; msg?: { aRun?: number } };
  assert.equal(ask(2).msg?.aRun, 2);
  assert.equal(ask(undefined).ok, true);
  assert.equal(ask(-1).ok, false);
});

test('the eye’s unit interval is measured again when another run is measured, and not when a visitor set it', () => {
  // A clock of 10 ms: rises at 0, 10, 20 … ms and falls between them.
  const rises = Float64Array.from({ length: 20 }, (_, i) => i / 100);
  const falls = rises.map((t) => t + 0.005);
  const d = { count: 19, mean: 0.01, median: 0.01, std: 0, min: 0.01, max: 0.01 };
  const edges = { rising: 20, falling: 20, risingTimes: rises, fallingTimes: falls, firstTime: 0, period: d, levels: { low: 0, high: 1 } } as unknown as EdgeResult;
  const start: EyeConfig = { ...BASE.eye, traceId: 'a', uiFrom: undefined, uiTraceId: undefined };
  const run = (view?: SweepView) => eyeRunOf(family(view));
  assert.deepEqual([run(), run({ run: 2 }), run({ hidden: [0] }), eyeRunOf(trace([1])), eyeRunOf(null)], [0, 2, 1, undefined, undefined]);
  const first = eyeAutoUi(start, edges, 'a', 0)!;
  assert.deepEqual([first.uiTraceId, first.uiRun], ['a', 0]);
  assert.equal(eyeAutoUi(first, edges, 'a', 0), null, 'measured on this run');
  const fig = { mode: 'eye' as const, eye: first };
  assert.equal(eyeFoldHeld(fig, 'a', 0), false);
  assert.equal(eyeFoldHeld(fig, 'a', 2), true, 'another run waits for its own');
  assert.equal(eyeAutoUi(first, edges, 'a', 2)?.uiRun, 2);
  assert.equal(eyeFoldHeld({ ...fig, eye: { ...first, uiFrom: 'visitor' } }, 'a', 2), false);
  // A trace without runs carries none, also after a family.
  assert.equal('uiRun' in eyeAutoUi(first, edges, 'b')!, false);
  // A lane of its own, and the first lane's when it moves.
  let figure: FigureConfig = { ...BASE, mode: 'eye', eye: first };
  figure = { ...figure, ...modeTracesPatch(figure, ['a', 'b']) };
  const traces = [family(), family({ run: 1 }, 'b')];
  assert.equal(eyeLanesHeld(traces, figure), 'b');
  figure = { ...figure, eye: withLaneEye(figure.eye, 'b', eyeAutoUi(laneEye(figure.eye, 'b'), edges, 'b', 1)!) };
  assert.equal(laneEye(figure.eye, 'b').uiRun, 1);
  assert.equal(eyeLanesHeld(traces, figure), '');
  assert.equal(eyeLanesHeld([family(), family({ run: 2 }, 'b')], figure), 'b');
  const swapped = modeTracesPatch(figure, ['b', 'a']).eye!;
  assert.deepEqual([swapped.uiRun, swapped.lanes?.[0].uiRun], [1, 0]);
});
