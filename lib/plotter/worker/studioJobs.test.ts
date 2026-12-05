/**
 * P3c3a: the Studio's array work moved into the data core equals what the page computed before: formulas over the
 * catalog aligned across datasets (also between datasets with other times and a transformed trace), the digital
 * slice, the edge, extremum, peaks and rise-time searches, the Y range and the minimap picture.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { PlotDataset } from '../data/dataset';
import { detectTimeAxis, uniformAxis, type TimeAxis } from '../data/timeAxis';
import { findDirectionalExtremum, findNextThresholdCrossing } from '../extrema';
import { alignChannelToX, evaluateWaveformExpression } from '../math';
import { computeWaveformMeasurements } from '../measurements';
import { PLOTTER_PRESETS } from '../presets';
import { minimapRange, minimapTraces, renderMinimap } from '../render/minimap';
import { createRecordingCanvas, type RecordedOp } from '../render/recording';
import { materialX } from '../traceData';
import { TraceResolver } from '../traceResolve';
import type { ResolvedTrace, TraceConfig } from '../types';
import { rangeYMinMax } from './analysis';
import { DataCore, type Surface } from './core';
import { PROTOCOL_VERSION as v, type AnalysisKey, type Reply } from './protocol';
import { buildSignalCatalog, signalNames, slicedDigitalDataset } from './studioJobs';

(globalThis as Record<string, unknown>).ImageData ??= class {};

type Frame = { width: number; height: number; ops: RecordedOp[] };

function recordingSurface(width: number, height: number): Surface {
  const c = createRecordingCanvas(width, height, 1);
  return { ctx: c.getContext('2d'), frame: () => ({ width, height, ops: c.ops }) as Frame };
}

function harness() {
  const replies: Reply[] = [];
  const tasks: Array<() => void> = [];
  const core = new DataCore({ post: (m) => replies.push(m), surface: recordingSurface, schedule: (fn) => tasks.push(fn) });
  const pump = () => {
    let n = 0;
    while (tasks.length > 0 && n++ < 1e6) tasks.shift()?.();
  };
  const of = <T extends Reply['type']>(type: T) => replies.filter((r) => r.type === type) as Array<Extract<Reply, { type: T }>>;
  return { core, pump, of };
}

const TEMPLATE: TraceConfig = PLOTTER_PRESETS[0].build().traces[0];

function dataset(id: string, runLabel: string, axis: TimeAxis, chans: Array<[string, Float64Array]>): PlotDataset {
  return {
    id,
    name: id,
    runLabel,
    time: axis,
    xName: 't',
    xUnit: 's',
    channels: chans.map(([name, values], i) => ({ id: `${id}c${i}`, name, unit: 'V', kind: 'analog' as const, values, precision: 'f64' as const })),
    warnings: [],
    precisionSetting: 'f64',
    precision: 'f64',
    maxError: 0,
    source: { format: 'csv' },
  };
}

/** Two runs with other times (uniform, and sampled unevenly over a shorter span) and a trace with a transform. */
function twoRuns() {
  const n = 3000;
  const a = dataset('dA', 'Run 1', uniformAxis(0, 1e-3, n), [
    ['vin', Float64Array.from({ length: n }, (_, i) => Math.sin(i / 40))],
    ['vout', Float64Array.from({ length: n }, (_, i) => Math.tanh(Math.sin(i / 40) * 3))],
  ]);
  const xb = Float64Array.from({ length: 1700 }, (_, i) => 0.2 + i * 1.3e-3 + 1e-4 * Math.sin(i));
  const b = dataset('dB', 'Run 2', detectTimeAxis(xb), [
    ['vin', Float64Array.from(xb, (t) => Math.cos(t * 9))],
    ['i(R1)', Float64Array.from(xb, (t) => (t > 1 ? 1 : -1) * 0.25)],
  ]);
  const traces: TraceConfig[] = [
    { ...TEMPLATE, id: 't1', datasetId: 'dA', channelId: 'dAc0', label: 'Vin A', visible: true },
    { ...TEMPLATE, id: 't2', datasetId: 'dA', channelId: 'dAc1', label: 'out', visible: true, yGain: 2, yOffset: -0.25, xOffset: 0.05 },
    { ...TEMPLATE, id: 't3', datasetId: 'dB', channelId: 'dBc0', label: 'Vin B', visible: true },
    { ...TEMPLATE, id: 't4', datasetId: 'dB', channelId: 'dBc1', label: 'cur', visible: true },
  ];
  return { datasets: [a, b], traces };
}

function setUp(datasets: PlotDataset[], traces: TraceConfig[]) {
  const h = harness();
  for (const ds of datasets) h.core.handle({ v, type: 'dataset', dataset: ds });
  const figure = PLOTTER_PRESETS[0].build().figure;
  h.core.handle({ v, type: 'doc', rev: 1, figure, traces, isSiteDark: false });
  h.pump();
  return h;
}

/** The page's former formula: every catalog name aligned to the target's times first, then evaluated. */
function pageFormula(expression: string, datasets: PlotDataset[], resolved: ResolvedTrace[], target: PlotDataset): Float64Array {
  const x = materialX(target.time, 0);
  const aligned = new Map<string, Float64Array>();
  for (const [k, sig] of buildSignalCatalog(datasets, resolved)) aligned.set(k, alignChannelToX(sig.x, sig.y, x));
  return evaluateWaveformExpression(expression, { x, channels: aligned });
}

test('formulas in the core equal the page’s former alignment across datasets', () => {
  const { datasets, traces } = twoRuns();
  const resolved = new TraceResolver().resolve(datasets, traces, undefined);
  const exprs = ['c1 + c3', 'vin * 2', 'vin_Run2 - c2', 'out + cur', 'diff(Vin B) * i_R1', 'c4 * x', 'abs(c2 - out)', 'nope + 1'];
  assert.deepEqual(signalNames(datasets), ['vin', 'vout', 'vin_Run2', 'i(R1)']);
  let job = 0;
  for (const targetIdx of [0, 1]) {
    for (const expr of exprs) {
      const h = setUp(datasets, traces);
      const target = datasets[targetIdx];
      let want: Float64Array | string;
      try {
        want = pageFormula(expr, datasets, resolved, target);
      } catch (err) {
        want = (err as Error).message;
      }
      h.core.handle({ v, type: 'formula', job: ++job, expression: expr, datasetId: target.id, datasetIds: datasets.map((d) => d.id), store: { channelId: 'calc', name: 'calc', unit: 'V' } });
      h.pump();
      if (typeof want === 'string') {
        assert.equal(h.of('error')[0]?.message, want, `${expr} on ${target.id}`);
        continue;
      }
      const got = h.core.dataset(target.id)?.channels.find((c) => c.id === 'calc');
      assert.ok(got, `${expr} on ${target.id}: stored`);
      assert.deepEqual(got.values, want, `${expr} on ${target.id}`);
      assert.equal(got.group, 'Calculator');
      // Re-evaluating keeps the channel in its place with its name.
      h.core.handle({ v, type: 'formula', job: ++job, expression: '2 * c1', datasetId: target.id, datasetIds: datasets.map((d) => d.id), store: { channelId: 'calc', name: 'other', unit: 'A' } });
      h.pump();
      const again = h.core.dataset(target.id)?.channels;
      assert.equal(again?.at(-1)?.id, 'calc');
      assert.equal(again?.at(-1)?.name, 'calc');
      assert.deepEqual(again?.at(-1)?.values, pageFormula('2 * c1', datasets, resolved, target));
    }
  }
});

test('the searches and measurements of the Studio equal the page’s former functions', () => {
  const { datasets, traces } = twoRuns();
  const h = setUp(datasets, traces);
  const resolved = new TraceResolver().resolve(datasets, traces, undefined);
  let job = 100;
  const ask = (key: Omit<AnalysisKey, 'dataRev'>) => {
    const tr = traces.find((t) => t.id === key.traceId) as TraceConfig;
    h.core.handle({ v, type: 'analyse', job: ++job, key: { ...key, dataRev: h.core.rev(tr.datasetId) } });
    h.pump();
    const r = h.of('result').find((m) => m.job === job);
    assert.ok(r, `${key.kind}: answered`);
    return r.value;
  };
  for (const tr of resolved) {
    const id = tr.config.id;
    for (const range of [null, [0.3, 1.9], [null, 1.2], [0.8, null]] as Array<[number | null, number | null] | null>) {
      const lo = range?.[0] ?? undefined;
      const hi = range?.[1] ?? undefined;
      const mm = rangeYMinMax(tr, lo, hi);
      assert.deepEqual(ask({ kind: 'rangeY', traceId: id, range }), mm);
      for (const edge of ['rising', 'falling'] as const) {
        const want = mm ? findNextThresholdCrossing(tr.x, tr.y, 0.7, 0.5 * (mm.min + mm.max), 'right', edge) : null;
        assert.deepEqual(ask({ kind: 'edge', traceId: id, range, params: { at: { x: 0.7, edge } } }), want, `edge ${id} ${edge} ${JSON.stringify(range)}`);
      }
      // Pin peaks over the range (the first of equal values).
      let minVal = Infinity;
      let maxVal = -Infinity;
      let minX = 0;
      let maxX = 0;
      for (let i = 0; i < tr.x.length; i++) {
        const xv = tr.x[i];
        const yv = tr.y[i];
        if (!Number.isFinite(xv) || !Number.isFinite(yv) || xv < (lo ?? -Infinity) || xv > (hi ?? Infinity)) continue;
        if (yv < minVal) { minVal = yv; minX = xv; }
        if (yv > maxVal) { maxVal = yv; maxX = xv; }
      }
      assert.deepEqual(ask({ kind: 'peaks', traceId: id, range }), Number.isFinite(minVal) ? { minX, minVal, maxX, maxVal } : null);
      const m = computeWaveformMeasurements(tr.x, tr.y, lo, hi);
      const note = ask({ kind: 'riseNote', traceId: id, range }) as Record<string, unknown> | null;
      if (!m) assert.equal(note, null);
      else
        assert.deepEqual(note, {
          riseTime1090: m.riseTime1090,
          overshootPct: m.overshootPct,
          settlingTime: m.settlingTime,
          highLevel: m.highLevel,
          x0: tr.x[0],
          x1: tr.x[tr.x.length - 1],
          yMid: tr.y[Math.floor(tr.y.length / 2)],
        });
    }
    for (const dir of ['left', 'right'] as const) {
      for (const extremum of ['peak', 'pit'] as const) {
        const want = findDirectionalExtremum(tr.x, tr.y, 1.1, extremum, dir);
        assert.deepEqual(ask({ kind: 'extremum', traceId: id, range: null, params: { at: { x: 1.1, dir, extremum } } }), want);
      }
    }
  }
});

test('the digital slice and the minimap are the page’s former ones', () => {
  const { datasets, traces } = twoRuns();
  const h = setUp(datasets, traces);
  const resolved = new TraceResolver().resolve(datasets, traces, undefined);
  h.core.handle({ v, type: 'sliceDigital', job: 7, traceId: 't2', datasetId: 'dig', channelId: 'digc' });
  h.pump();
  assert.deepEqual(h.of('result').find((r) => r.job === 7)?.value, { datasetId: 'dig' });
  assert.deepEqual(h.core.dataset('dig'), slicedDigitalDataset(resolved[1], { datasetId: 'dig', channelId: 'digc' }));

  for (const dark of [false, true]) {
    const g = setUp(datasets, traces);
    g.core.handle({ v, type: 'doc', rev: 2, figure: PLOTTER_PRESETS[0].build().figure, traces, isSiteDark: dark });
    g.core.handle({ v, type: 'minimap', seq: 3, size: { w: 300, h: 40 }, dpr: 2 });
    g.pump();
    const reply = g.of('minimap')[0];
    assert.ok(reply);
    const c = createRecordingCanvas(600, 80, 1);
    const ctx = c.getContext('2d');
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    const range = renderMinimap(ctx, resolved, 300, 40, dark);
    assert.deepEqual(reply.range, range);
    assert.deepEqual(reply.range, minimapRange(minimapTraces(resolved)));
    assert.deepEqual((reply.bitmap as Frame).ops, c.ops);
    assert.equal(reply.bitmap.width, 600);
  }
  // No visible analog trace: no range.
  const e = setUp(datasets, traces.map((t) => ({ ...t, visible: false })));
  e.core.handle({ v, type: 'minimap', seq: 1, size: { w: 300, h: 40 }, dpr: 1 });
  e.pump();
  assert.equal(e.of('minimap')[0]?.range, null);
});
