// Unit tests of the data worker's sliced analysis (P3b4): every resumable computation equals its one-step function
// bit for bit on 1000 random cases cut at random step sizes (so chunk boundaries fall everywhere: short, NaN,
// constant, square, unsorted inputs); every analysis job on 10M samples yields at least every 10 ms; a hover sent
// during a running job is answered within 16 ms (a fake port with timestamps).

import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import test from 'node:test';
import { computeScientificFit } from '../curveFit';
import type { PlotDataset } from '../data/dataset';
import { uniformAxis, type Values } from '../data/timeAxis';
import { evaluateEyeMask } from '../eyePersistence';
import { viewOfFigure } from '../figureView';
import { computeEyeDiagram, computePropagationDelay, computeWaveformMeasurements, type Times } from '../measurements';
import { PLOTTER_PRESETS } from '../presets';
import { createRecordingCanvas } from '../render/recording';
import { quantiles, selectKth } from '../select';
import { computeStats } from '../stats';
import type { CurveFitModel, EyeConfig, TraceConfig } from '../types';
import { DataCore } from './core';
import { PROTOCOL_VERSION as v, type AnalysisKey, type Reply } from './protocol';
import { countEdges, edgesSl, type EdgeOptions } from '../edges';
import { quantilesSl, selectKthSl, setSliceStep, type Sl } from './sliced';
import { eyeDiagramSl, eyeMaskSl, segmentsOf } from './slicedEye';
import { delaySl, measurementsSl } from './slicedMeasure';
import { scientificFitSl, statsSl } from './slicedStats';
import { timedMessage, timedRetry } from './timingTest';

(globalThis as Record<string, unknown>).ImageData ??= class {};

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Runs a resumable computation to its end; returns the result and the number of steps. */
function run<T>(g: Sl<T>): { value: T; steps: number } {
  let steps = 0;
  for (;;) {
    const s = g.next();
    steps++;
    if (s.done) return { value: s.value, steps };
  }
}

const SHAPES = ['sine', 'square', 'constant', 'nan', 'exp', 'gauss', 'damped', 'ramp'] as const;

function signal(r: () => number, n: number, shape: (typeof SHAPES)[number], f32: boolean): Float64Array | Float32Array {
  const a = f32 ? new Float32Array(n) : new Float64Array(n);
  const w = 3 + r() * 40;
  const noise = r() < 0.3 ? 0 : r() * 0.2;
  const c = r() < 0.5 ? 0 : r() * 2 - 1;
  for (let k = 0; k < n; k++) {
    let y: number;
    if (shape === 'sine') y = Math.sin(k / w);
    else if (shape === 'square') y = Math.floor(k / w) % 2 === 0 ? 0 : 1;
    else if (shape === 'constant') y = c;
    else if (shape === 'nan') y = r() < 0.5 ? NaN : r();
    else if (shape === 'exp') y = 2 * Math.exp(-k / (w * 5)) + c;
    else if (shape === 'gauss') y = Math.exp(-0.5 * ((k - n / 2) / (w * 2)) ** 2) + c;
    else if (shape === 'damped') y = Math.exp(-k / (w * 20)) * Math.sin(k / w) + c;
    else y = (k + 1) * 0.01;
    if (shape !== 'constant' && noise > 0) y += (r() - 0.5) * noise;
    a[k] = r() < 0.01 ? NaN : y;
  }
  return a;
}

function times(r: () => number, n: number): Float64Array {
  const x = new Float64Array(n);
  const kind = r();
  let t = r();
  for (let k = 0; k < n; k++) x[k] = kind < 0.8 ? (t += r() < 0.1 ? 0 : 1e-3 * (0.5 + r())) : r() * 10;
  if (n > 0 && r() < 0.05) x[Math.floor(r() * n)] = NaN;
  return x;
}

const MODELS: CurveFitModel[] = ['poly', 'exp', 'gaussian', 'power', 'damped-sine'];

test('every sliced computation equals its one-step function on 1000 random cases at random step sizes', () => {
  const r = rng(20261205);
  // O2a: draws for the edge counter and the eye mask's placement, apart so the earlier cases keep their numbers.
  const r2 = rng(20261207);
  const was = setSliceStep(1 << 15);
  let steps = 0;
  try {
    for (let i = 0; i < 1000; i++) {
      const n = r() < 0.1 ? Math.floor(r() * 6) : r() < 0.15 ? 16 + Math.floor(r() * 8) : 6 + Math.floor(r() ** 2 * 2500);
      setSliceStep(1 + Math.floor(r() ** 2 * 64));
      const shape = SHAPES[i % SHAPES.length];
      const f32 = r() < 0.4;
      const ys = signal(r, n, shape, f32);
      const y64 = Float64Array.from(ys);
      const x = times(r, n);
      const uni: Times = { t0: r() * 4 - 2, dt: 1e-3 * (0.1 + r()), off: r() < 0.5 ? 0 : r() - 0.5, length: n };
      const xs: Times = r() < 0.5 ? uni : x;
      const t0 = x[0] ?? 0;
      const span = n > 1 ? Math.abs(x[n - 1] - t0) || 1 : 1;
      const lo = r() < 0.5 ? undefined : t0 + span * r() * 0.4;
      const hi = r() < 0.5 ? undefined : t0 + span * (0.5 + r());
      const same = (name: string, got: { value: unknown; steps: number }, want: unknown) => {
        steps += got.steps;
        if (!isDeepStrictEqual(got.value, want)) assert.fail(`case ${i} ${name} (${shape}, n ${n}): ${JSON.stringify(got.value)?.slice(0, 300)} vs ${JSON.stringify(want)?.slice(0, 300)}`);
      };

      same('stats', run(statsSl(x, y64, lo, hi)), computeStats(x, y64, lo, hi));
      same('measurements', run(measurementsSl(xs, ys, lo, hi)), computeWaveformMeasurements(xs, ys, lo, hi));
      const ref = signal(r, n, SHAPES[Math.floor(r() * SHAPES.length)], r() < 0.5);
      same('delay', run(delaySl(xs, ref, x, ys)), computePropagationDelay(xs, ref, x, ys));
      const eye: EyeConfig = { uiPeriod: span / (2 + r() * 30), triggerOffset: r() * 0.1 * span, uiSpan: r() < 0.5 ? 1 : 2, threshold: r() < 0.5 ? null : 0.3, mask: { enabled: r() < 0.8, marginX: 0.2, marginY: 0.2 } } as EyeConfig;
      if (eye.mask && r2() < 0.5) eye.mask.place = 'opening';
      const want = computeEyeDiagram(x, y64, eye);
      const got = run(eyeDiagramSl(x, y64, eye));
      same('eye', { value: { segments: segmentsOf(got.value.folded), metrics: got.value.metrics }, steps: got.steps }, want);
      same('eye mask', run(eyeMaskSl(got.value.folded, eye, got.value.metrics)), evaluateEyeMask(want.segments, eye, want.metrics));
      // O2a: the edge counter at this step equals it in one step (the reference drained with a step past n).
      const ek = r2();
      const eopts: EdgeOptions = {
        threshold: ek < 0.4 ? { kind: 'auto' } : ek < 0.7 ? { kind: 'single', level: 0.5 * r2(), margin: r2() < 0.3 ? 0 : 0.3 * r2() } : { kind: 'schmitt', high: 0.2 + 0.6 * r2(), low: 0.6 * r2() },
        xMin: lo,
        xMax: hi,
        cap: r2() < 0.3 ? Math.floor(r2() * 5) : undefined,
      };
      const stepNow = setSliceStep(1 << 30);
      const wantEdges = countEdges(xs, ys, eopts);
      setSliceStep(stepNow);
      same('edges', run(edgesSl(xs, ys, eopts)), wantEdges);
      const model = MODELS[i % MODELS.length];
      const degree = (1 + (i % 3)) as 1 | 2 | 3;
      const fw = computeScientificFit(x, y64, model, degree, lo, hi);
      const fg = run(scientificFitSl(x, y64, model, degree, lo, hi));
      const strip = (f: typeof fw) => (f ? { ...f, evaluate: [0.1, 1, t0, t0 + span / 3].map((q) => f.evaluate(q)) } : null);
      same(`fit ${model}`, { value: strip(fg.value), steps: fg.steps }, strip(fw));
      // The quickselect: the same values and the array left in the same order.
      const qa = Float64Array.from(y64.filter((q) => !Number.isNaN(q)));
      const qb = qa.slice();
      const ps = [0.5, 0.25, 0.75, 0.05, 0.95];
      same('quantiles', run(quantilesSl(qa, ps)), quantiles(qb, ps));
      assert.ok(isDeepStrictEqual(qa, qb), `case ${i}: quantile order`);
    }
    // Orders that defeat median-of-three (organ pipe, sorted, reversed, all equal) on long ranges.
    setSliceStep(7);
    for (const make of [(k: number, m: number) => (k < m / 2 ? k : m - k), (k: number) => k, (k: number, m: number) => m - k, () => 1]) {
      const m = 20000;
      const a = Float64Array.from({ length: m }, (_, k) => make(k, m));
      const b = a.slice();
      for (const k of [0, 13, m >> 1, m - 1]) assert.equal(run(selectKthSl(a, k)).value, selectKth(b, k));
      assert.ok(isDeepStrictEqual(a, b));
    }
  } finally {
    setSliceStep(was);
  }
  assert.ok(steps > 100000, `only ${steps} steps: the boundaries were not exercised`);
});

// ---- 10M samples: slices and hover -----------------------------------------------------------------------------

const TEMPLATE: TraceConfig = PLOTTER_PRESETS[0].build().traces[0];
const BIG = 10_000_000;

function bigDataset(): PlotDataset {
  const chan = (phase: number): Values => {
    const a = new Float32Array(BIG);
    for (let i = 0; i < BIG; i++) a[i] = (((i + phase) >> 12) & 1 ? 1 : 0) + 0.05 * Math.sin(i * 1e-3) + (i % 7) * 1e-3;
    return a;
  };
  return {
    id: 'big',
    name: 'big',
    runLabel: '',
    time: uniformAxis(0, 1e-8, BIG),
    xName: 't',
    xUnit: 's',
    channels: [chan(0), chan(700)].map((values, i) => ({ id: `c${i}`, name: `c${i}`, unit: 'V', kind: 'analog' as const, values, precision: 'f32' as const })),
    warnings: [],
    precisionSetting: 'auto',
    precision: 'f32',
    maxError: 0,
    source: { format: 'wav' },
  };
}

test('every analysis job on 10M samples yields within 10 ms, and a hover sent meanwhile is answered within 16 ms', async (t) => {
  const replies: Reply[] = [];
  const tasks: Array<() => void> = [];
  const core = new DataCore({
    post: (m) => replies.push(m),
    surface: (w, h) => {
      const c = createRecordingCanvas(w, h, 1);
      return { ctx: c.getContext('2d'), frame: () => ({ width: w, height: h }) };
    },
    schedule: (fn) => tasks.push(fn),
  });
  const pump = () => {
    let k = 0;
    while (tasks.length > 0 && k++ < 1e7) tasks.shift()?.();
  };
  const ds = bigDataset();
  core.addDataset(ds, 0);
  pump();
  const figure = PLOTTER_PRESETS[0].build().figure;
  let rev = 1;
  const doc = (gain: number) => {
    const traces = ['c0', 'c1'].map((ch, i) => ({ ...TEMPLATE, id: `t${i}`, datasetId: ds.id, channelId: ch, visible: true, yGain: gain, yOffset: 0.1, xOffset: 0 }));
    core.handle({ v, type: 'doc', rev: ++rev, figure, traces, isSiteDark: false });
    core.handle({ v, type: 'frame', seq: rev, docRev: rev, view: viewOfFigure(figure), size: { w: 800, h: 500 }, dpr: 1, hoveredTraceId: null });
    pump();
  };
  const eye = { uiPeriod: 8192e-8, triggerOffset: 0, uiSpan: 2, threshold: null, mask: { enabled: true, marginX: 0.22, marginY: 0.24 } };
  const kinds: Array<[AnalysisKey['kind'], AnalysisKey['params']?]> = [
    ['measurements'],
    ['delay'],
    ['stats'],
    ['rangeY'],
    ['fit', { regression: { enabled: true, traceId: null, degree: 2, model: 'poly' } }],
    ['fit', { regression: { enabled: true, traceId: null, degree: 1, model: 'exp' } }],
    ['eye', { eye: eye as EyeConfig }],
    ['eye', { eye: { ...eye, mask: { ...eye.mask, place: 'opening' } } as EyeConfig }],
    ['matrixRow'],
    ['edges', { edges: { threshold: { kind: 'auto' } } }],
    ['edges', { edges: { threshold: { kind: 'single', level: 0.5, margin: 0 } } }],
  ];
  let job = 10;
  let hoverSeq = 0;
  const lines: string[] = [];
  for (const [kind, params] of kinds) {
    const label = `${kind}${params?.regression ? ` ${params.regression.model}` : ''}${params?.edges ? ` ${params.edges.threshold.kind}` : ''}${params?.eye?.mask?.place ? ` ${params.eye.mask.place}` : ''}`;
    // Each run gets a new transform, so the copies are made again, in slices (F55: up to three runs, timingTest.ts).
    const r = await timedRetry(
      () => {
        doc(1.5 + job / 100);
        core.jobs.maxSliceMs = 0;
        const id = ++job;
        const key: AnalysisKey = { kind, traceId: 't1', dataRev: core.rev(ds.id), range: null, params };
        if (kind === 'delay') key.refTraceId = 't0';
        core.handle({ v, type: 'analyse', job: id, key });
        let worstHover = 0;
        let slices = 0;
        const t0 = performance.now();
        while (tasks.length > 0) {
          // The hover is posted as a slice starts: the worst case, it waits for the whole slice.
          const sent = performance.now();
          tasks.shift()?.();
          if (++slices % 5 !== 0 || !core.jobs.busy) continue;
          const seq = ++hoverSeq;
          core.handle({ v, type: 'hover', seq, px: 100 + (seq % 500), py: 200, snapMode: 'closest', selectedTraceId: null, want: { samples: true, snap: true, hit: true } });
          while (tasks.length > 0 && !replies.some((m) => m.type === 'hover' && m.seq === seq)) tasks.shift()?.();
          worstHover = Math.max(worstHover, performance.now() - sent);
        }
        const errors = replies.filter((m) => m.type === 'error');
        assert.equal(errors.length, 0, JSON.stringify(errors));
        assert.ok(replies.some((m) => m.type === 'result' && m.job === id), `${kind}: no result`);
        return { maxSlice: core.jobs.maxSliceMs, worstHover, slices, ms: performance.now() - t0 };
      },
      (m) => [m.maxSlice > 10 && `slice ${m.maxSlice.toFixed(2)} ms`, m.worstHover > 16 && `hover answered after ${m.worstHover.toFixed(2)} ms`]
    );
    const m = r.value;
    lines.push(`${label}: longest slice ${m.maxSlice.toFixed(2)} ms, hover ${m.worstHover.toFixed(2)} ms, ${m.slices} slices, ${m.ms.toFixed(0)} ms${r.runs > 1 ? ` (${r.report})` : ''}`);
    assert.deepEqual(r.problems, [], timedMessage(label, r));
  }
  for (const l of lines) t.diagnostic(l);
});
