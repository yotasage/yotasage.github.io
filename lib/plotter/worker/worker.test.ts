// Step P3b2 of docs/plotter/plan.md: the data core behind the worker protocol, driven through a fake port (replies
// collected, scheduled drains run by `pump`). Frames equal the direct renderer's on the presets in every mode;
// newest frame wins; hover coalesces; analysis results equal the direct functions on 1000 random cases; cancel
// stops a job at once; jobs on 10M-sample data run in counted steps, two a slice (their limits in ms:
// worker.timing.test.ts); M1/M2 message checks; LocalHost round trip;
// every generated harness fixture loads (skipped when `npm run fixtures` has not been run).
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import test from 'node:test';
import { computeScientificFit } from '../curveFit';
import type { PlotDataset } from '../data/dataset';
import { getPyramid, progressiveBuilder } from '../data/pyramid';
import { windowMinMax } from '../data/draw';
import { axisLength, detectTimeAxis, lowerBound, nearestIndex, timeAt, uniformAxis, upperBound, type TimeAxis, type Values } from '../data/timeAxis';
import { evaluateEyeMask, eyeOpeningOfSegments } from '../eyePersistence';
import { splitFigureView, viewOfFigure, withView } from '../figureView';
import { exportPlotSvg, exportPlotTikz, exportTracesDelimited, generateMatplotlibCode } from '../exporters';
import { shellOf, withArrays } from '../data/shell';
import { computeEyeDiagram, computePropagationDelay, computeWaveformMeasurements } from '../measurements';
import { PLOTTER_PRESETS } from '../presets';
import { renderPlotBaseCanvas } from '../render/base';
import { createRecordingCanvas, type RecordedOp } from '../render/recording';
import { computeStats } from '../stats';
import { traceSamples, traceTimes } from '../traceData';
import { TraceResolver } from '../traceResolve';
import type { FigureConfig, PlotMode, TraceConfig } from '../types';
import { postableFit, rangeYMinMax } from './analysis';
import { DataCore, keyString, type Surface } from './core';
import { LocalHost } from './localHost';
import { checkRequest } from './checkRequest';
import { PROTOCOL_VERSION as v, checkReply, type AnalysisKey, type Reply } from './protocol';
import { sampleAllVisibleAtX } from './queries';

(globalThis as Record<string, unknown>).ImageData ??= class {};

type Frame = { width: number; height: number; ops: RecordedOp[] };

function recordingSurface(width: number, height: number): Surface {
  const c = createRecordingCanvas(width, height, 1);
  return { ctx: c.getContext('2d'), frame: () => ({ width, height, ops: c.ops }) as Frame };
}

/** A core on a fake port: `replies` collects what it posts, `pump` runs its scheduled drains. */
function harness(now?: () => number) {
  const replies: Reply[] = [];
  const tasks: Array<() => void> = [];
  const core = new DataCore({ post: (m) => replies.push(m), surface: recordingSurface, schedule: (fn) => tasks.push(fn), now });
  const pump = (max = 1e6) => {
    let n = 0;
    while (tasks.length > 0 && n++ < max) tasks.shift()?.();
    return n;
  };
  const of = <T extends Reply['type']>(type: T) => replies.filter((r) => r.type === type) as Array<Extract<Reply, { type: T }>>;
  return { core, replies, tasks, pump, of };
}

const MODES: PlotMode[] = ['line', 'step', 'scatter', 'xy', 'histogram', 'eye', 'digital'];

test('frames equal the direct renderer on every preset and mode', () => {
  let compared = 0;
  for (const preset of PLOTTER_PRESETS) {
    const built = preset.build();
    for (const mode of MODES) {
      const { core, pump, of } = harness();
      for (const ds of built.datasets) core.handle({ v, type: 'dataset', dataset: ds });
      const figure: FigureConfig = { ...built.figure, mode };
      // The direct renderer draws twice: module caches (eye raster, XY reducer, fits) are warm for the core and it.
      const direct = () => {
        const c = createRecordingCanvas(1800, 1120, 1);
        const ctx = c.getContext('2d');
        ctx.setTransform(2, 0, 0, 2, 0, 0);
        renderPlotBaseCanvas(ctx, traces, withView(figure, viewOfFigure(figure)), 900, 560, { isSiteDark: false, cursors: built.cursors, hoveredTraceId: null });
        return c.ops;
      };
      const traces = new TraceResolver().resolve(built.datasets, built.traces, figure.waterfallOffset);
      direct();
      core.handle({ v, type: 'doc', rev: 1, figure, traces: built.traces, isSiteDark: false });
      core.handle({ v, type: 'frame', seq: 1, docRev: 1, view: viewOfFigure(figure), size: { w: 900, h: 560 }, dpr: 2, hoveredTraceId: null, cursors: built.cursors });
      pump();
      let frames = of('frame');
      assert.equal(frames.length, 1, `${preset.id} ${mode}`);
      if (frames[0].layout.eyePending) {
        // O2e: the core's frame draws the eye only as kept; its `eyePrep` job makes the rest, then says `ready` and
        // the page asks again (usePlotHost.ts): that frame is the direct renderer's.
        assert.equal(mode, 'eye', `${preset.id} ${mode}: only the eye waits`);
        const prep = of('eyePrep');
        assert.ok(prep.length > 0 && prep[prep.length - 1].ready, `${preset.id}: eyePrep ready`);
        core.handle({ v, type: 'frame', seq: 2, docRev: 1, view: viewOfFigure(figure), size: { w: 900, h: 560 }, dpr: 2, hoveredTraceId: null, cursors: built.cursors });
        pump();
        frames = of('frame').slice(1);
        assert.equal(frames.length, 1, `${preset.id} ${mode} again`);
        assert.ok(!frames[0].layout.eyePending, `${preset.id}: the eye is complete`);
      }
      const got = frames[0].bitmap as Frame;
      const ops: RecordedOp[] = direct();
      if (JSON.stringify(got.ops) !== JSON.stringify(ops)) {
        const k = got.ops.findIndex((op, i) => JSON.stringify(op) !== JSON.stringify(ops[i]));
        assert.fail(`${preset.id} ${mode}: op ${k} of ${got.ops.length}/${ops.length}: ${JSON.stringify(got.ops[k])} vs ${JSON.stringify(ops[k])}`);
      }
      assert.equal(got.width, 1800);
      assert.equal(JSON.stringify(got.ops), JSON.stringify(ops), `${preset.id} ${mode}`);
      assert.ok(frames[0].built >= 0 && frames[0].built <= 1);
      assert.ok(checkReply(frames[0], { device: { width: 1800, height: 1120 } }).ok);
      compared++;
    }
  }
  assert.equal(compared, PLOTTER_PRESETS.length * MODES.length);
  assert.ok(PLOTTER_PRESETS.length >= 5);
});

function presetCore() {
  const h = harness();
  const built = PLOTTER_PRESETS[0].build();
  for (const ds of built.datasets) h.core.handle({ v, type: 'dataset', dataset: ds });
  h.core.handle({ v, type: 'doc', rev: 3, figure: built.figure, traces: built.traces, isSiteDark: true });
  const frame = (seq: number, extra: object = {}) => ({ v, type: 'frame', seq, docRev: 3, view: viewOfFigure(built.figure), size: { w: 800, h: 500 }, dpr: 1, hoveredTraceId: null, ...extra });
  return { ...h, built, frame };
}

test('newest frame wins under a burst of 50 requests (one render)', () => {
  const { core, pump, of, frame } = presetCore();
  for (let i = 1; i <= 50; i++) core.handle(frame(i, { size: { w: 400 + i, h: 300 } }));
  pump();
  assert.equal(core.counts.frames, 1);
  const frames = of('frame');
  assert.equal(frames.length, 1);
  assert.equal(frames[0].seq, 50);
  assert.equal(frames[0].bitmap.width, 450);
});

test('a frame for a document revision not received yet waits for it', () => {
  const { core, pump, of, frame, built } = presetCore();
  core.handle(frame(1, { docRev: 4 }));
  pump();
  assert.equal(of('frame').length, 0);
  core.handle({ v, type: 'doc', rev: 4, figure: built.figure, traces: built.traces, isSiteDark: false });
  pump();
  assert.equal(of('frame').length, 1);
});

test('hover coalesces to the newest position and answers like the direct queries', () => {
  const { core, pump, of, frame } = presetCore();
  core.handle(frame(1));
  pump();
  for (let i = 0; i < 20; i++) core.handle({ v, type: 'hover', seq: i, px: 100 + i * 10, py: 200, snapMode: 'closest', selectedTraceId: null, want: { samples: true, snap: true, hit: true } });
  core.handle(frame(2));
  pump();
  const hovers = of('hover');
  assert.equal(hovers.length, 1);
  assert.equal(hovers[0].seq, 19);
  assert.equal(core.counts.hovers, 1);
  const want = sampleAllVisibleAtX(core.traces(), hovers[0].x).map((s) => s.y);
  assert.deepEqual(hovers[0].samples?.map((s) => s.y), want);
  assert.ok(hovers[0].snap !== null);
  // Hover is answered before the frame of the same drain.
  const order = core.counts.frames;
  assert.equal(order, 2);
});

// ---- Analysis --------------------------------------------------------------------------------------------------

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TEMPLATE: TraceConfig = PLOTTER_PRESETS[0].build().traces[0];

function dataset(id: string, axis: TimeAxis, chans: Values[]): PlotDataset {
  return {
    id,
    name: id,
    runLabel: '',
    time: axis,
    xName: 't',
    xUnit: 's',
    channels: chans.map((values, i) => ({ id: `c${i}`, name: `c${i}`, unit: 'V', kind: 'analog' as const, values, precision: values instanceof Float32Array ? ('f32' as const) : ('f64' as const) })),
    warnings: [],
    precisionSetting: 'auto',
    precision: chans[0] instanceof Float32Array ? 'f32' : 'f64',
    maxError: 0,
    source: { format: 'csv' },
  };
}

function randomCase(r: () => number, i: number) {
  const n = r() < 0.05 ? Math.floor(r() * 3) : 2 + Math.floor(r() ** 2 * 3000);
  const kind = r();
  let axis: TimeAxis;
  if (kind < 0.5) axis = uniformAxis(r() * 10 - 5, 1e-3 * (0.1 + r()), n);
  else {
    const x = new Float64Array(n);
    let t = r();
    for (let k = 0; k < n; k++) {
      x[k] = kind < 0.9 ? (t += r() < 0.1 ? 0 : r() * 0.01) : r() * 10;
    }
    axis = detectTimeAxis(x);
  }
  const f32 = r() < 0.4;
  const make = () => {
    const a = f32 ? new Float32Array(n) : new Float64Array(n);
    const w = 1 + r() * 20;
    for (let k = 0; k < n; k++) a[k] = r() < 0.01 ? NaN : Math.sin(k / w) * (1 + r()) + (r() - 0.5) * 0.3;
    return a;
  };
  const ds = dataset(`d${i}`, axis, [make(), make()]);
  const cfg = (id: string, ch: string): TraceConfig => ({
    ...TEMPLATE,
    id,
    datasetId: ds.id,
    channelId: ch,
    visible: true,
    xOffset: r() < 0.5 ? 0 : r() - 0.5,
    yGain: r() < 0.5 ? 1 : r() * 4 - 2,
    yOffset: r() < 0.5 ? 0 : r() - 0.5,
  });
  return { ds, traces: [cfg('ta', 'c0'), cfg('tb', 'c1')] };
}

test('analysis results equal the direct functions on 1000 random cases', () => {
  const r = rng(20261204);
  const kinds: AnalysisKey['kind'][] = ['measurements', 'delay', 'eye', 'stats', 'fit', 'rangeY', 'matrixRow'];
  let job = 1;
  for (let i = 0; i < 1000; i++) {
    const { ds, traces } = randomCase(r, i);
    const { core, pump, of } = harness();
    core.addDataset(ds, 0);
    const figure: FigureConfig = { ...PLOTTER_PRESETS[0].build().figure };
    core.handle({ v, type: 'doc', rev: 1, figure, traces, isSiteDark: false, waterfallOffset: r() < 0.2 ? 0.3 : undefined });
    const resolved = core.traces();
    const [ta, tb] = resolved;
    const kind = kinds[i % kinds.length];
    const n = axisLength(ds.time);
    const t0 = n > 0 ? timeAt(ds.time, 0) : 0;
    const t1 = n > 0 ? timeAt(ds.time, n - 1) : 1;
    const range: [number | null, number | null] | null = r() < 0.4 ? null : [r() < 0.2 ? null : t0 + (t1 - t0) * r() * 0.5, t0 + (t1 - t0) * (0.5 + r())];
    const span = Math.abs(t1 - t0) || 1;
    const params = { eye: { uiPeriod: span / (3 + r() * 30), triggerOffset: r() * 0.1 * span, uiSpan: 2, threshold: r() < 0.5 ? null : 0 }, regression: { ...figure.regression, model: (['poly', 'exp', 'gaussian', 'power'] as const)[i % 4], degree: (1 + (i % 3)) as 1 | 2 | 3 } };
    const key: AnalysisKey = { kind, traceId: 'tb', refTraceId: kind === 'delay' ? 'ta' : undefined, dataRev: core.rev(ds.id), range, params };
    if (kind !== 'delay') delete key.refTraceId;
    const lo = range?.[0] ?? undefined;
    const hi = range?.[1] ?? undefined;
    // Independent float64 copies (the order materialX/materialY use).
    const tf = tb.transform!;
    const xs = Float64Array.from({ length: axisLength(tb.axis!) }, (_, k) => timeAt(tb.axis!, k) + tf.xOffset);
    const ys = Float64Array.from(tb.values!, (y) => (tf.gain === 1 && tf.offset === 0 ? y : y * tf.gain + tf.offset));
    let want: unknown;
    if (kind === 'measurements') want = computeWaveformMeasurements(traceTimes(tb), traceSamples(tb), lo, hi);
    else if (kind === 'delay') want = computePropagationDelay(traceTimes(ta), traceSamples(ta), traceTimes(tb), traceSamples(tb));
    else if (kind === 'stats') want = computeStats(xs, ys, lo, hi);
    else if (kind === 'fit') want = postableFit(computeScientificFit(xs, ys, params.regression.model, params.regression.degree, lo, hi));
    else if (kind === 'rangeY') want = rangeYMinMax(tb, lo, hi);
    else if (kind === 'matrixRow') want = { stats: computeStats(xs, ys, lo, hi), meas: computeWaveformMeasurements(xs, ys, lo, hi) };
    else {
      const checked = checkRequest({ v, type: 'analyse', job: 0, key }).msg as { key: AnalysisKey };
      const eye = checked.key.params!.eye!;
      const data = computeEyeDiagram(xs, ys, eye);
      want = data ? { metrics: data.metrics, mask: evaluateEyeMask(data.segments, eye, data.metrics), opening: eyeOpeningOfSegments(data.segments, eye, data.metrics) } : null;
    }
    const j = job++;
    core.handle({ v, type: 'analyse', job: j, key });
    pump();
    const res = of('result');
    assert.equal(of('error').length, 0, `case ${i} ${kind}: ${JSON.stringify(of('error'))}`);
    assert.equal(res.length, 1, `case ${i} ${kind}`);
    assert.equal(res[0].job, j);
    assert.doesNotThrow(() => structuredClone(res[0].value), `case ${i} ${kind}: not postable`);
    if (!isDeepStrictEqual(res[0].value, want)) assert.fail(`case ${i} ${kind}: ${JSON.stringify(res[0].value)?.slice(0, 400)} vs ${JSON.stringify(want)?.slice(0, 400)}`);
    // The same key again is answered from the cache, at once.
    core.handle({ v, type: 'analyse', job: j + 100000, key });
    assert.equal(of('result').length, 2);
    assert.deepStrictEqual(of('result')[1].value, want);
  }
});

test('a stale revision is refused and a changed transform is not a cache hit', () => {
  const r = rng(5);
  const { ds, traces } = randomCase(r, 0);
  const { core, pump, of } = harness();
  core.addDataset(ds, 0);
  core.handle({ v, type: 'doc', rev: 1, figure: PLOTTER_PRESETS[0].build().figure, traces, isSiteDark: false });
  const key: AnalysisKey = { kind: 'rangeY', traceId: 'ta', dataRev: core.rev(ds.id) + 1, range: null };
  core.handle({ v, type: 'analyse', job: 1, key });
  pump();
  assert.equal(of('error')[0]?.code, 'stale');
  key.dataRev = core.rev(ds.id);
  core.handle({ v, type: 'analyse', job: 2, key });
  pump();
  core.handle({ v, type: 'doc', rev: 2, figure: PLOTTER_PRESETS[0].build().figure, traces: traces.map((t) => ({ ...t, yGain: 7 })), isSiteDark: false });
  core.handle({ v, type: 'analyse', job: 3, key });
  pump();
  const res = of('result');
  assert.equal(res.length, 2);
  const a = res[0].value as { max: number };
  const b = res[1].value as { max: number };
  assert.notEqual(a.max, b.max);
});

const BIG = 10_000_000;
/** core.ts' PYRAMID_CHUNK: the most samples one step of the pyramid's job builds. */
const PYRAMID_CHUNK = 1 << 19;
/** Three quarters of the steps the Y range (229) and the stats (5181) of the 10M samples took on 2026-12-23. */
const RANGE_STEPS = 171;
const STATS_STEPS = 3885;

function bigCore(now?: () => number) {
  const h = harness(now);
  const values = new Float32Array(BIG);
  for (let i = 0; i < BIG; i++) values[i] = Math.sin(i * 1e-4) + (i % 7) * 1e-3;
  const ds = dataset('big', uniformAxis(0, 1e-8, BIG), [values]);
  h.core.addDataset(ds, 0);
  return { ...h, ds };
}

// T2: the limits in ms (each slice within 10 ms) are in worker.timing.test.ts, run by `npm run test:timing`. Here the
// core's clock moves by 1 at every read, so a step lasts 1 and the queue (budget 6, reserve 3) ends every slice after
// its second step on any machine; a job whose steps did more of the work each would take fewer steps than counted here.
test('cancel stops a job within one slice; the pyramid, a Y range and the stats on 10M samples run in counted steps, two a slice', (t) => {
  let tick = 0;
  const { core, of, tasks, ds } = bigCore(() => tick++);
  /** Runs the scheduled drains; the steps and slices they ran and the most steps in one of them. */
  const run = () => {
    const steps0 = core.jobs.steps;
    const slices0 = core.jobs.slices;
    let longest = 0;
    for (let n = 0; tasks.length > 0 && n < 1e6; n++) {
      const before = core.jobs.steps;
      tasks.shift()?.();
      longest = Math.max(longest, core.jobs.steps - before);
    }
    return { steps: core.jobs.steps - steps0, slices: core.jobs.slices - slices0, longest };
  };
  const counted = (label: string, r: ReturnType<typeof run>, fewest: number) => {
    assert.equal(r.longest, 2, `${label}: the longest slice ran ${r.longest} steps`);
    assert.equal(r.slices, Math.ceil(r.steps / 2), `${label}: ${r.steps} steps in ${r.slices} slices`);
    assert.ok(r.steps >= fewest, `${label}: ${r.steps} steps, under its ${fewest}: a step now does more of the work`);
    return `${label} ${r.steps} steps in ${r.slices} slices`;
  };
  // The pyramid: a step builds at most PYRAMID_CHUNK samples (fewer when its 2 ms of real time run out first, so a
  // slow machine takes more steps, never fewer), and says how far it is after each.
  const pyr = run();
  const pyrLine = counted('pyramid', pyr, Math.ceil(BIG / PYRAMID_CHUNK));
  const progress = of('progress');
  assert.ok(progress.length >= Math.ceil(BIG / PYRAMID_CHUNK) && progress[progress.length - 1].built === 1, JSON.stringify(progress.slice(-2)));
  assert.ok(of('meta').some((m) => m.meta.channels[0].min !== undefined));
  const trace = { ...TEMPLATE, id: 'tb', datasetId: ds.id, channelId: 'c0', visible: true, yGain: 2, yOffset: 0.5, xOffset: 1e-3 };
  const figure = PLOTTER_PRESETS[0].build().figure;
  let rev = 0;
  let job = 0;
  const results = (id: number) => of('result').filter((m) => m.job === id).length;
  // Y range with a transform: copies and the scan, all in steps. The fewest steps: three quarters of what the job
  // took when this was written (RANGE_STEPS, STATS_STEPS below), so a step made to do twice the work fails.
  core.handle({ v, type: 'doc', rev: ++rev, figure, traces: [trace], isSiteDark: false });
  const rangeJob = ++job;
  core.handle({ v, type: 'analyse', job: rangeJob, key: { kind: 'rangeY', traceId: 'tb', dataRev: core.rev(ds.id), range: [0.01, 0.08] } });
  const range = run();
  assert.equal(results(rangeJob), 1);
  const rangeLine = counted('rangeY', range, RANGE_STEPS);
  // Cancel after the first slice of a stats job (copies are cached now, so give it a new transform).
  core.handle({ v, type: 'doc', rev: ++rev, figure, traces: [{ ...trace, yGain: 3 }], isSiteDark: false });
  const cancelled = ++job;
  core.handle({ v, type: 'analyse', job: cancelled, key: { kind: 'stats', traceId: 'tb', dataRev: core.rev(ds.id), range: null } });
  tasks.shift()?.();
  const steps = core.jobs.steps;
  core.handle({ v, type: 'cancel', job: cancelled });
  run();
  assert.equal(core.jobs.steps, steps);
  assert.deepEqual(of('cancelled').map((c) => c.job), [cancelled]);
  assert.equal(results(cancelled), 0);
  // The whole stats job: copies and the computation in steps (P3b4; every kind in sliced.test.ts), on the cancelled
  // job's transform.
  const statsJob = ++job;
  core.handle({ v, type: 'analyse', job: statsJob, key: { kind: 'stats', traceId: 'tb', dataRev: core.rev(ds.id), range: null } });
  const stats = run();
  assert.equal(results(statsJob), 1);
  const statsLine = counted('stats', stats, STATS_STEPS);
  t.diagnostic(`${pyrLine}, ${rangeLine}, ${statsLine}`);
});

// ---- M1, M2 ----------------------------------------------------------------------------------------------------

test('M1/M2: unknown types are ignored, bad numbers and sizes refused', () => {
  const { core, replies, pump, frame } = presetCore();
  pump();
  const before = replies.length;
  core.handle({ v, type: 'launchMissiles', job: 1 });
  core.handle({ v: 2, type: 'frame' });
  core.handle(null);
  core.handle('frame');
  pump();
  assert.equal(replies.length, before);
  assert.equal(core.counts.ignored, 1);
  const refused = (m: object) => !checkRequest(m).ok;
  assert.ok(checkRequest({ v, type: 'nope' }).unknown);
  assert.ok(!refused(frame(1)), checkRequest(frame(1)).why);
  assert.ok(!refused(frame(1, { dpr: 3 })));
  for (const bad of [
    { dpr: 3.01 },
    { dpr: NaN },
    { dpr: 0.2 },
    { size: { w: NaN, h: 10 } },
    { size: { w: Infinity, h: 10 } },
    { size: { w: 8193, h: 10 } },
    { size: { w: 0, h: 10 } },
    { size: { w: 8192, h: 8192 } },
    { size: { w: 4000, h: 3000 }, dpr: 3 },
    { seq: -1 },
    { seq: 1.5 },
    { hoveredTraceId: 'x'.repeat(201) },
    { view: 'all' },
  ])
    assert.ok(refused(frame(1, bad)), JSON.stringify(bad));
  assert.ok(refused({ v, type: 'hover', seq: 1, px: NaN, py: 0, snapMode: 'free', selectedTraceId: null, want: { samples: true, snap: true, hit: true } }));
  assert.ok(refused({ v, type: 'slice', job: 1, datasetId: 'd', channelId: null, i0: 0, i1: 2 ** 24 + 1 }));
  assert.ok(!refused({ v, type: 'slice', job: 1, datasetId: 'd', channelId: null, i0: 0, i1: 2 ** 24 }));
  assert.ok(refused({ v, type: 'analyse', job: 1, key: { kind: 'fft', traceId: 't', dataRev: 1, range: null } }));
  assert.ok(refused({ v, type: 'analyse', job: 1, key: { kind: 'stats', traceId: 't', dataRev: 1, range: [0, Infinity] } }));
  assert.ok(refused({ v, type: 'load', job: 1, name: 'a.csv', data: 5, precision: 'auto' }));
  assert.ok(refused({ v, type: 'dataset', dataset: { id: 'x', channels: 'many' } }));
  // A refused job is answered with an error, so every job ends once.
  core.handle({ v, type: 'analyse', job: 9, key: { kind: 'stats', traceId: 't', dataRev: NaN, range: null } });
  assert.equal(replies[replies.length - 1].type, 'error');
  assert.equal((replies[replies.length - 1] as { job?: number }).job, 9);
  // Replies: a frame of another size than asked, or not an ImageBitmap from the worker, is refused.
  const reply = { v, type: 'frame', seq: 1, docRev: 1, bitmap: { width: 800, height: 600 }, layout: {}, ms: 1, built: 1 };
  assert.ok(checkReply(reply, { device: { width: 800, height: 600 } }).ok);
  assert.ok(!checkReply(reply, { device: { width: 800, height: 601 } }).ok);
  assert.ok(!checkReply(reply, { device: { width: 800, height: 600 }, imageBitmap: true }).ok);
  assert.ok(!checkReply({ ...reply, bitmap: { width: NaN, height: 600 } }).ok);
  assert.ok(!checkReply({ v, type: 'slice', job: 1, values: new Float64Array(11) }, { sliceLength: 10 }).ok);
  assert.ok(!checkReply({ v, type: 'slice', job: 1, values: [1, 2] }).ok);
  assert.ok(checkReply({ v, type: 'whatever' }).unknown);
});

test('LocalHost delivers through a MessageChannel and drains to idle', async () => {
  const host = new LocalHost({ surface: recordingSurface });
  try {
    const ready = await host.ready;
    assert.equal(ready.offscreen, false);
    const built = PLOTTER_PRESETS[0].build();
    const frames: number[] = [];
    host.on('frame', (m) => frames.push(m.seq));
    for (const ds of built.datasets) host.post({ v, type: 'dataset', dataset: ds });
    host.post({ v, type: 'doc', rev: 1, figure: built.figure, traces: built.traces, isSiteDark: false });
    for (let i = 1; i <= 5; i++) host.post({ v, type: 'frame', seq: i, docRev: 1, view: viewOfFigure(built.figure), size: { w: 600, h: 400 }, dpr: 1, hoveredTraceId: null });
    await host.whenIdle();
    assert.ok(frames.length >= 1 && frames[frames.length - 1] === 5, String(frames));
    assert.equal(host.refused, 0);
  } finally {
    host.dispose();
  }
});

// ---- Every generated fixture loads ------------------------------------------------------------------------------

const OUT = join(process.cwd(), 'scripts', 'harness', 'plotter', 'fixtures', 'out');

test('every generated harness fixture loads through `load`', async (t) => {
  const manifest = join(OUT, 'manifest.json');
  if (!existsSync(manifest)) {
    t.skip('fixtures missing: run npm run fixtures in scripts/harness/plotter');
    return;
  }
  const files = (JSON.parse(readFileSync(manifest, 'utf8')) as { files: Record<string, { file: string; companion?: string }> }).files;
  const names = Object.values(files).map((e) => e.file).filter((n) => n.startsWith('gen-') && existsSync(join(OUT, n)));
  // N1r: a data file is read with its header (the manifest names it).
  const companions = new Map(Object.values(files).map((e) => [e.file, e.companion]));
  assert.ok(names.length >= 5);
  for (const name of names) {
    const { core, pump, of } = harness();
    const b = readFileSync(join(OUT, name));
    const data = b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
    const comp = companions.get(name);
    const cb = comp && existsSync(join(OUT, comp)) ? readFileSync(join(OUT, comp)) : undefined;
    const companion = comp && cb ? { name: comp, data: cb.buffer.slice(cb.byteOffset, cb.byteOffset + cb.length) as ArrayBuffer } : undefined;
    core.handle({ v, type: 'load', job: 1, name, data, precision: 'auto', ...(companion ? { companion } : {}) });
    // The load pauses between slices on the core's schedule (P4a): pump while waiting.
    for (let k = 0; k < 60000 && of('result').length + of('error').length === 0; k++) {
      pump();
      await new Promise((res) => setTimeout(res, 1));
    }
    pump();
    if (name.includes('bomb')) {
      assert.equal(of('error').length, 1, name);
      continue;
    }
    assert.equal(of('error').length, 0, `${name}: ${JSON.stringify(of('error'))}`);
    const id = (of('result')[0].value as { datasetId: string }).datasetId;
    const meta = of('meta');
    assert.ok(meta.length >= 1 && meta[0].meta.id === id && meta[0].meta.channels.length > 0, name);
    t.diagnostic(`${name}: ${meta[0].meta.time.n} samples, ${meta[0].meta.channels.length} channels, ${meta[0].meta.time.kind}`);
  }
});

// ---- P2c's leftovers --------------------------------------------------------------------------------------------

test('repeated sample times count as sorted, and lookups equal a scan', () => {
  const r = rng(77);
  for (let c = 0; c < 200; c++) {
    const n = 1 + Math.floor(r() * 300);
    const x = new Float64Array(n);
    let t = r();
    for (let i = 0; i < n; i++) x[i] = t += r() < 0.3 ? 0 : r();
    const axis = detectTimeAxis(x);
    if (axis.kind !== 'samples') continue;
    assert.ok(axis.ascending, 'non-decreasing is sorted');
    for (let q = 0; q < 20; q++) {
      const at = x[0] - 1 + r() * (x[n - 1] - x[0] + 2);
      let first = n;
      for (let i = 0; i < n; i++)
        if (x[i] >= at) {
          first = i;
          break;
        }
      assert.equal(lowerBound(axis, at), first);
      let after = n;
      for (let i = 0; i < n; i++)
        if (x[i] > at) {
          after = i;
          break;
        }
      assert.equal(upperBound(axis, at), after);
      const k = nearestIndex(axis, at);
      let best = Infinity;
      for (let i = 0; i < n; i++) best = Math.min(best, Math.abs(x[i] - at));
      assert.equal(Math.abs(x[k] - at), best);
    }
  }
  const back = Float64Array.from([0, 1, 1, 0.5]);
  assert.ok(!(detectTimeAxis(back) as { ascending: boolean }).ascending);
});

test('the progressive pyramid is completed in place by a query, and zoomed log auto-Y with an offset is cached exactly', () => {
  const values = Float64Array.from({ length: 100_000 }, (_, i) => Math.sin(i / 50) * 2);
  const b = progressiveBuilder(values)!;
  b.advance(30_000);
  assert.equal(b.pyramid.built, 30_000);
  const p = getPyramid(values);
  assert.equal(p, b.pyramid);
  assert.ok(b.complete);
  assert.equal(progressiveBuilder(values), null);
  const axis = uniformAxis(0, 1, values.length);
  const r = rng(3);
  for (let q = 0; q < 300; q++) {
    const t = { xOffset: r() * 10, gain: r() < 0.5 ? -1 - r() : 1 + r(), offset: r() * 2 - 1 };
    const a = r() * 90_000;
    const lo = a;
    const hi = a + r() * 10_000;
    const got = windowMinMax(p, values, axis, t, lo, hi, true);
    const again = windowMinMax(p, values, axis, t, lo, hi, true);
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < values.length; i++) {
      const x = i + t.xOffset;
      if (x < lo || x > hi) continue;
      const y = values[i] * t.gain + t.offset;
      if (y > max) max = y;
      if (y > 0 && y < min) min = y;
    }
    const want = max > 0 ? { min: min < Infinity ? min : NaN, max } : { min: NaN, max: NaN };
    assert.deepEqual(got, want);
    assert.deepEqual(again, want);
  }
});

test('exports in the core equal the exporters over the same traces, and a dataset shell has no arrays (P3c3b)', async () => {
  const { core, of, built, pump } = presetCore();
  // An export is a sliced job (E2d): run the drains, and wait where a step waits for a promise.
  const settle = async (job: number) => {
    for (let k = 0; k < 1000 && !of('exported').some((r) => r.job === job) && !of('error').some((r) => r.job === job); k++) {
      pump();
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  const { figure, view } = splitFigureView(built.figure);
  const traces = new TraceResolver().resolve(built.datasets, built.traces, built.figure.waterfallOffset);
  const opts = { isSiteDark: true, transparentBg: false };
  const want: Record<string, string> = {
    csv: exportTracesDelimited(traces, ',', false),
    tsv: exportTracesDelimited(traces, '\t', false),
    tikz: exportPlotTikz(traces, built.figure, built.cursors),
    python: generateMatplotlibCode(traces, built.figure, built.cursors),
    svg: exportPlotSvg(traces, built.figure, built.cursors, 960, false, true),
  };
  let job = 0;
  for (const format of Object.keys(want)) {
    const msg = { v, type: 'export', job: ++job, format, figure, view, cursors: built.cursors, opts: format === 'svg' ? { ...opts, widthPx: 960 } : opts };
    assert.ok(checkRequest(msg).msg, `${format}: the request passes the check`);
    core.handle(msg);
    await settle(job);
    const got = of('exported').find((r) => r.job === job);
    assert.equal(got?.text, want[format], format);
    assert.equal(got?.length, want[format].length);
  }
  core.handle({ v, type: 'export', job: ++job, format: 'python', figure, view, cursors: built.cursors, opts: { ...opts, limit: 100 } });
  await settle(job);
  const cut = of('exported').find((r) => r.job === job);
  assert.equal(cut?.text, want.python.slice(0, 100));
  assert.equal(cut?.length, want.python.length);
  core.handle({ v, type: 'datasetShell', job: ++job, datasetId: built.datasets[0].id });
  const shell = of('datasetShell')[0].dataset;
  assert.deepEqual(shell, shellOf(built.datasets[0]));
  assert.ok(shell.channels.every((c) => !('values' in c) && c.length === built.datasets[0].channels[0].values.length));
  const back = withArrays(shell, built.datasets[0].time.kind === 'samples' ? built.datasets[0].time.values : null, new Map(built.datasets[0].channels.map((c) => [c.id, c.values])));
  assert.ok(isDeepStrictEqual(back, built.datasets[0]));
});

test('O2b: the core caches an edges job by its threshold (keyString holds params.edges), and checks jobProgress replies', () => {
  const k = (threshold: NonNullable<NonNullable<AnalysisKey['params']>['edges']>['threshold']): AnalysisKey => ({ kind: 'edges', traceId: 't', dataRev: 1, range: null, params: { edges: { threshold } } });
  const keys = [k({ kind: 'auto' }), k({ kind: 'single', level: 0.5, margin: 0 }), k({ kind: 'single', level: 0.5, margin: 0.1 }), k({ kind: 'schmitt', high: 0.6, low: 0.4 }), k({ kind: 'schmitt', high: 0.55, low: 0.4 })].map(keyString);
  assert.equal(new Set(keys).size, keys.length);
  // Every other setting too: with one left out, a changed setting got the answer of the last one.
  const p = (params: AnalysisKey['params']) => keyString({ kind: 'harmonics', traceId: 't', dataRev: 1, range: null, params });
  assert.notEqual(p({ harmonics: { harmonics: 10 } }), p({ harmonics: { harmonics: 5 } }));
  assert.notEqual(p({ spectrogram: { segment: 128 } }), p({ spectrogram: { segment: 256 } }));
  assert.ok(checkReply({ v, type: 'jobProgress', job: 3, done: 0.42 }).ok);
  assert.ok(!checkReply({ v, type: 'jobProgress', job: 3, done: 1.5 }).ok);
  assert.ok(!checkReply({ v, type: 'jobProgress', job: -1, done: 0.5 }).ok);
});
