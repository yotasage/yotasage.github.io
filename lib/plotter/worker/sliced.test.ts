// Unit tests of the data worker's sliced analysis (P3b4): every resumable computation equals its one-step function
// value for value on 1000 random cases cut at random step sizes (so chunk boundaries fall everywhere: short, NaN,
// constant, square, unsorted inputs; `firstDifference` names the first place that differs: a number by Object.is, so
// -0 is not 0 and a NaN is a NaN whatever its sign bit, BL509); the Gaussian fit of data without a spread in x, byte
// for byte at every step size (BL509); every analysis job on 2M samples runs as counted steps of bounded work (on a
// clock that counts its own reads a slice is two steps, whatever the machine's speed) and a hover sent during a running
// job is answered before the job's next step. The limits in ms (a slice within 10 ms, a hover within 16 ms, on 10M
// samples) are in sliced.timing.test.ts, which `npm run test:timing` runs (T2, docs/testing/guide.md).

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
import { COPY_CHUNK } from './analysis';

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

/**
 * The first place two results differ, with both values; null when they are the same. Numbers by `Object.is`: -0 is
 * not 0, and a NaN is a NaN whatever its sign bit (BL509: which of the two a 0/0 gives depends on the tier of V8's
 * compiler that ran it, not on the slicing, and `isDeepStrictEqual` compares a Float64Array's bytes).
 */
function firstDifference(a: unknown, b: unknown, path = 'result'): string | null {
  const show = (v: unknown) => (Object.is(v, -0) ? '-0' : typeof v === 'string' ? JSON.stringify(v) : String(v));
  if (typeof a === 'number' || typeof b === 'number') return Object.is(a, b) ? null : `${path}: ${show(a)} vs ${show(b)}`;
  if (a === b) return null;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return `${path}: ${show(a)} vs ${show(b)}`;
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return `${path}: a ${a.constructor?.name} vs a ${b.constructor?.name}`;
  if (Array.isArray(a) || (ArrayBuffer.isView(a) && !(a instanceof DataView))) {
    const la = a as ArrayLike<unknown>;
    const lb = b as ArrayLike<unknown>;
    if (la.length !== lb.length) return `${path}.length: ${la.length} vs ${lb.length}`;
    for (let i = 0; i < la.length; i++) {
      const d = firstDifference(la[i], lb[i], `${path}[${i}]`);
      if (d) return d;
    }
    return null;
  }
  if (Object.getPrototypeOf(a) !== Object.prototype) return isDeepStrictEqual(a, b) ? null : `${path}: two ${a.constructor?.name} that differ`;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  for (const k of kb) if (!ka.includes(k)) return `${path}.${k}: missing vs ${show((b as Record<string, unknown>)[k])}`;
  for (const k of ka) {
    if (!kb.includes(k)) return `${path}.${k}: ${show((a as Record<string, unknown>)[k])} vs missing`;
    const d = firstDifference((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`);
    if (d) return d;
  }
  return null;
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
        const diff = firstDifference(got.value, want);
        if (diff) assert.fail(`case ${i} ${name} (${shape}, n ${n}): sliced vs one step, first difference at ${diff}; ${JSON.stringify(got.value)?.slice(0, 300)} vs ${JSON.stringify(want)?.slice(0, 300)}`);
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
      // BL509: the Gaussian fit again with a step after every unit of work, after every 2, 3, 5, and with none.
      if (model === 'gaussian') {
        const stepWas = setSliceStep(1);
        for (const st of [1, 2, 3, 5, n + 1]) {
          setSliceStep(st);
          const g = run(scientificFitSl(x, y64, model, degree, lo, hi));
          same(`fit ${model} at step ${st}`, { value: strip(g.value), steps: g.steps }, strip(fw));
        }
        setSliceStep(stepWas);
      }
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

test('firstDifference names the first place two results differ; a NaN equals a NaN, -0 does not equal 0', () => {
  const a = { model: 'gaussian', form: { a: 0, sigma: 0 }, rmse: NaN, residualsY: Float64Array.of(0, NaN, 2) };
  const nanOtherSign = new Float64Array(new BigUint64Array([0xfff8000000000000n]).buffer)[0];
  assert.equal(firstDifference(a, { ...a, residualsY: Float64Array.of(0, nanOtherSign, 2) }), null);
  assert.ok(!isDeepStrictEqual(Float64Array.of(NaN), Float64Array.of(nanOtherSign)), 'the bytes differ');
  assert.equal(firstDifference(a, { ...a, form: { a: -0, sigma: 0 } }), 'result.form.a: 0 vs -0');
  assert.equal(firstDifference(a, { ...a, residualsY: Float64Array.of(0, NaN, 2.5) }), 'result.residualsY[2]: 2 vs 2.5');
  assert.equal(firstDifference(a, { ...a, residualsY: Float64Array.of(0, NaN) }), 'result.residualsY.length: 3 vs 2');
  assert.equal(firstDifference(a, { ...a, residualsY: [0, NaN, 2] }), 'result.residualsY: a Float64Array vs a Array');
  assert.equal(firstDifference(a, { model: 'gaussian', form: a.form, rmse: NaN }), 'result.residualsY: 0,NaN,2 vs missing');
  assert.equal(firstDifference(null, a), 'result: null vs [object Object]');
  assert.equal(firstDifference({ m: new Map([[1, 2]]) }, { m: new Map([[1, 3]]) }), 'result.m: two Map that differ');
});

test('the Gaussian fit of data without a spread in x has no NaN, and sliced it is the one-step fit byte for byte at every step size (BL509)', () => {
  // Case 962 of the random cases was this: 888 samples of one value at times that do not rise, so the first width
  // was 0, the model 0/0 at the peak, every score NaN, and a NaN among the residuals, whose sign bit was the tier's of
  // V8's compiler that ran the division. The one-step fit and the sliced one are compiled at different moments, so
  // for a while their bytes differed.
  const n = 888;
  const unsorted = Float64Array.from({ length: n }, (_, k) => ((k * 7919) % 1000) / 100 + (k === 0 ? 9.99 : 0));
  unsorted[n - 1] = 0.001;
  const oneX = new Float64Array(n).fill(2.5);
  const flat = new Float64Array(n).fill(0.9218);
  const peak = Float64Array.from({ length: n }, (_, k) => Math.exp(-0.5 * ((k - 400) / 30) ** 2));
  const cases: Array<[string, Float64Array, Float64Array, boolean]> = [
    ['one value at times that do not rise', unsorted, flat, true],
    ['one value at one time', oneX, flat, true],
    ['a peak at one time', oneX, peak, false],
  ];
  const strip = (f: NonNullable<ReturnType<typeof computeScientificFit>>) => ({ ...f, evaluate: [0.1, 1, 2.5, 9.99].map((q) => f.evaluate(q)) });
  const was = setSliceStep(1 << 15);
  try {
    for (const [name, x, y, constant] of cases) {
      const want = computeScientificFit(x, y, 'gaussian', 1);
      assert.ok(want && want.form?.kind === 'gaussian', name);
      const form = want.form;
      assert.ok(form.sigma > 0 && Number.isFinite(want.rmse) && Number.isFinite(want.r2), `${name}: sigma ${form.sigma}, rmse ${want.rmse}, r2 ${want.r2}`);
      assert.equal(want.residualsY.findIndex((v) => Number.isNaN(v)), -1, `${name}: a NaN among the residuals`);
      assert.ok(strip(want).evaluate.every(Number.isFinite), `${name}: the model at four times`);
      if (constant) assert.deepEqual([form.a, form.c, want.rmse, want.r2, want.residualsY.every((v) => v === 0)], [0, 0.9218, 0, 1, true], name);
      // A step after every unit of work, after every 2, 3, 5, … and none: every slice boundary there is.
      for (const st of [1, 2, 3, 5, 7, 11, 13, 64, 257, n - 1, n, n + 1, 1 << 15]) {
        setSliceStep(st);
        const got = run(scientificFitSl(x, y, 'gaussian', 1)).value;
        assert.ok(got, `${name}, step ${st}`);
        assert.equal(firstDifference(strip(got), strip(want)), null, `${name}, step ${st}`);
        assert.ok(isDeepStrictEqual(got.residualsY, want.residualsY), `${name}, step ${st}: the residuals' bytes`);
      }
    }
    // 200 pairs in a row, so V8 compiles the two at different moments (before the fix pairs 21 to 85 differed).
    setSliceStep(5);
    for (let k = 0; k < 200; k++) {
      const one = computeScientificFit(unsorted, flat, 'gaussian', 1);
      const sl = run(scientificFitSl(unsorted, flat, 'gaussian', 1)).value;
      assert.ok(one && sl && isDeepStrictEqual(sl.residualsY, one.residualsY), `pair ${k}: the residuals' bytes`);
    }
  } finally {
    setSliceStep(was);
  }
});

// ---- 2M samples: steps, slices and hover, counted -----------------------------------------------------------------

const TEMPLATE: TraceConfig = PLOTTER_PRESETS[0].build().traces[0];
const BIG = 1 << 21;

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

/**
 * The slice in steps (T2): the core's clock moves by 1 at every read, so a step lasts 1 and `JobQueue` (budget 6,
 * reserve 3) ends every slice after its second step, on any machine and under any load. A job whose steps did more of
 * the work each would finish in fewer steps, so each kind's steps are counted against the fewest it may take; a slice
 * of more than two steps is a queue that no longer keeps its budget.
 */
test('every analysis job on 2M samples runs in counted steps, two a slice, and a hover sent meanwhile is answered before its next step', (t) => {
  const replies: Reply[] = [];
  const tasks: Array<() => void> = [];
  let tick = 0;
  /** The job queue's steps when each hover reply was posted, by its seq. */
  const hoverAt = new Map<number, number>();
  const core: DataCore = new DataCore({
    post: (m) => {
      replies.push(m);
      if (m.type === 'hover') hoverAt.set(m.seq, core.jobs.steps);
    },
    surface: (w, h) => {
      const c = createRecordingCanvas(w, h, 1);
      return { ctx: c.getContext('2d'), frame: () => ({ width: w, height: h }) };
    },
    schedule: (fn) => tasks.push(fn),
    now: () => tick++,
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
  // Each kind with the fewest steps it may take: three quarters of what it took when this was written (2026-12-23: 343,
  // 411, 890, 31, 526, 1549, 475, 475, 1202, 395, 79), so a step made to do twice the work fails here while a fit that
  // converges a pass sooner on another Node does not. A kind that honestly needs fewer steps gets a new number only
  // after its longest step was looked at (sliced.timing.test.ts); never below a copy's chunks, the largest any step does.
  const kinds: Array<[AnalysisKey['kind'], AnalysisKey['params'] | undefined, number]> = [
    ['measurements', undefined, 257],
    ['delay', undefined, 308],
    ['stats', undefined, 667],
    ['rangeY', undefined, 23],
    ['fit', { regression: { enabled: true, traceId: null, degree: 2, model: 'poly' } }, 394],
    ['fit', { regression: { enabled: true, traceId: null, degree: 1, model: 'exp' } }, 1161],
    ['eye', { eye: eye as EyeConfig }, 356],
    ['eye', { eye: { ...eye, mask: { ...eye.mask, place: 'opening' } } as EyeConfig }, 356],
    ['matrixRow', undefined, 901],
    ['edges', { edges: { threshold: { kind: 'auto' } } }, 296],
    ['edges', { edges: { threshold: { kind: 'single', level: 0.5, margin: 0 } } }, 59],
  ];
  assert.ok(kinds.every((k) => k[2] >= Math.ceil(BIG / COPY_CHUNK)));
  let job = 10;
  let hoverSeq = 0;
  const lines: string[] = [];
  for (const [kind, params, fewest] of kinds) {
    const label = `${kind}${params?.regression ? ` ${params.regression.model}` : ''}${params?.edges ? ` ${params.edges.threshold.kind}` : ''}${params?.eye?.mask?.place ? ` ${params.eye.mask.place}` : ''}`;
    // A new transform, so the copies are made again, in steps.
    doc(1.5 + job / 100);
    const id = ++job;
    const key: AnalysisKey = { kind, traceId: 't1', dataRev: core.rev(ds.id), range: null, params };
    if (kind === 'delay') key.refTraceId = 't0';
    const steps0 = core.jobs.steps;
    const slices0 = core.jobs.slices;
    core.handle({ v, type: 'analyse', job: id, key });
    let drains = 0;
    let longest = 0;
    let hovers = 0;
    while (tasks.length > 0) {
      const before = core.jobs.steps;
      tasks.shift()?.();
      longest = Math.max(longest, core.jobs.steps - before);
      if (++drains % 5 !== 0 || !core.jobs.busy) continue;
      // A hover posted between two slices: the next drain answers it, and only then runs the job's next slice.
      const seq = ++hoverSeq;
      const sentAt = core.jobs.steps;
      core.handle({ v, type: 'hover', seq, px: 100 + (seq % 500), py: 200, snapMode: 'closest', selectedTraceId: null, want: { samples: true, snap: true, hit: true } });
      const stepsBefore = core.jobs.steps;
      tasks.shift()?.();
      longest = Math.max(longest, core.jobs.steps - stepsBefore);
      assert.equal(hoverAt.get(seq), sentAt, `${label}: hover ${seq} was answered after ${(hoverAt.get(seq) ?? NaN) - sentAt} more steps of the job`);
      hovers++;
    }
    const errors = replies.filter((m) => m.type === 'error');
    assert.equal(errors.length, 0, JSON.stringify(errors));
    assert.ok(replies.some((m) => m.type === 'result' && m.job === id), `${kind}: no result`);
    const steps = core.jobs.steps - steps0;
    const slices = core.jobs.slices - slices0;
    lines.push(`${label}: ${steps} steps in ${slices} slices, ${hovers} hovers`);
    assert.equal(longest, 2, `${label}: the longest slice ran ${longest} steps`);
    assert.equal(slices, Math.ceil(steps / 2), `${label}: ${steps} steps in ${slices} slices`);
    assert.ok(steps >= fewest, `${label}: ${steps} steps for ${BIG} samples, under its ${fewest}: a step now does more of the work`);
    assert.ok(hovers >= 1, `${label}: no hover was sent while the job ran`);
  }
  for (const l of lines) t.diagnostic(l);
});
