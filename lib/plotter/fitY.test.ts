// O1a (docs/plotter/milestones-2.md O1 items 1–2): Fit Y's bounds, limits, lanes and view change, and a trace's
// sampling rate (the data core's `yFit`, `yFitLog` and `timing` analyses).
import assert from 'node:assert/strict';
import test from 'node:test';
import { axisTiming, axisTimingSl } from './axisTiming';
import { uniformAxis, type TimeAxis } from './data/timeAxis';
import { emptyView } from './figureView';
import { AUTO_Y_PAD, fitTargets, fitYBlock, type FitLane } from './fitY';
import { autoPad, fitLimits, fitViewPatch, unionBounds } from './fitYLimits';
import { rateLine } from './rate';
import { computePlotLayout } from './layout';
import { PLOTTER_PRESETS } from './presets';
import { arrayAxis, makeTrace } from './traceData';
import { formatEng, type ResolvedTrace, type TraceConfig } from './types';
import { analysisJob } from './worker/analysis';
import type { AnalysisKey } from './worker/protocol';
import { en, nb } from '../ui/i18n/plotterFit';

function run(gen: Generator<unknown, unknown, void>): { value: unknown; steps: number } {
  let steps = 0;
  for (;;) {
    const r = gen.next();
    if (r.done) return { value: r.value, steps };
    steps++;
  }
}

function trace(id: string, axis: TimeAxis, values: Float64Array, xf = { xOffset: 0, gain: 1, offset: 0 }, yAxis: 'left' | 'right' = 'left'): ResolvedTrace {
  const cfg = { id, datasetId: 'd', channelId: id, label: id, visible: true, yAxis, subplot: 0 } as unknown as TraceConfig;
  return makeTrace(cfg, axis, values, xf, 'analog', undefined, '');
}

const ask = (tr: ResolvedTrace, kind: AnalysisKey['kind'], range: AnalysisKey['range']) =>
  run(analysisJob({ key: { kind, traceId: tr.config.id, dataRev: 0, range }, trace: tr })).value as { min: number; max: number } | null;

/** The transformed Y bounds by brute force (finite samples whose transformed time is in the range). */
function brute(tr: ResolvedTrace, range: [number, number] | null, positive: boolean) {
  const { x, y } = tr;
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < y.length; i++) {
    if (!Number.isFinite(y[i])) continue;
    if (range && (x[i] < range[0] || x[i] > range[1])) continue;
    if (y[i] > max) max = y[i];
    if (positive && !(y[i] > 0)) continue;
    if (y[i] < min) min = y[i];
  }
  return { min, max };
}

function wave(n: number, seed = 1): Float64Array {
  const v = new Float64Array(n);
  let s = seed;
  for (let i = 0; i < n; i++) {
    s = (s * 16807) % 2147483647;
    v[i] = Math.sin(i / 97) * 3 + (s / 2147483647 - 0.5) + (i % 1000 === 500 ? 9 : 0);
  }
  return v;
}

test('Y bounds over the X range in view and over the whole axis equal a scan, with transforms and NaN gaps', () => {
  const n = 200_000;
  const v = wave(n);
  for (let i = 40_000; i < 41_000; i++) v[i] = Number.NaN;
  const axes: TimeAxis[] = [uniformAxis(-1, 1e-5, n), arrayAxis(Float64Array.from({ length: n }, (_, i) => i * 1e-5 + (i % 3) * 1e-7))];
  for (const axis of axes) {
    for (const xf of [{ xOffset: 0, gain: 1, offset: 0 }, { xOffset: 0.25, gain: -2.5, offset: 1.5 }]) {
      const tr = trace('a', axis, v, xf);
      for (const range of [null, [0.1, 0.12], [0.39, 0.42], [-5, 0.3]] as Array<[number, number] | null>) {
        const got = ask(tr, 'yFit', range);
        const want = brute(tr, range, false);
        if (!Number.isFinite(want.min)) {
          assert.equal(got, null, `${axis.kind} ${JSON.stringify(xf)} ${JSON.stringify(range)}: no samples`);
          continue;
        }
        assert.ok(got, `${axis.kind} ${JSON.stringify(xf)} ${JSON.stringify(range)}`);
        assert.ok(Math.abs(got.min - want.min) < 1e-9 && Math.abs(got.max - want.max) < 1e-9, `${axis.kind} ${JSON.stringify(xf)} ${JSON.stringify(range)}: ${JSON.stringify(got)} vs ${JSON.stringify(want)}`);
      }
      // A window without samples: nothing to fit.
      assert.equal(ask(tr, 'yFit', [100, 200]), null);
    }
  }
  // A window that holds only the NaN gap.
  const tr = trace('g', uniformAxis(0, 1, n), v);
  assert.equal(ask(tr, 'yFit', [40_100, 40_900]), null);
});

test('log Y: the smallest positive value is the minimum; a trace without positive values has nothing to fit', () => {
  const v = Float64Array.from({ length: 5000 }, (_, i) => Math.cos(i / 50) * 4 + 1);
  const tr = trace('l', uniformAxis(0, 1, v.length), v);
  for (const range of [null, [100, 900]] as Array<[number, number] | null>) {
    const got = ask(tr, 'yFitLog', range);
    const want = brute(tr, range, true);
    assert.ok(got && got.min > 0);
    assert.ok(Math.abs(got.min - want.min) < 1e-12 && Math.abs(got.max - want.max) < 1e-12);
  }
  const neg = trace('n', uniformAxis(0, 1, 100), Float64Array.from({ length: 100 }, (_, i) => -1 - i));
  assert.equal(ask(neg, 'yFitLog', null), null);
  assert.deepEqual(fitLimits(ask(tr, 'yFitLog', null), true), [brute(tr, null, true).min, brute(tr, null, false).max]);
});

test('limits are padded as the automatic Y pads them', () => {
  assert.deepEqual(fitLimits({ min: -1, max: 3 }, false), [-1 - 4 * AUTO_Y_PAD, 3 + 4 * AUTO_Y_PAD]);
  assert.deepEqual(fitLimits({ min: -1, max: 3 }, false, autoPad('bar', false)), [-1, 3]);
  assert.equal(autoPad('bar', true), AUTO_Y_PAD);
  assert.equal(autoPad('line', false), AUTO_Y_PAD);
  assert.deepEqual(fitLimits({ min: 2, max: 2 }, false), [1.8, 2.2]);
  assert.deepEqual(fitLimits({ min: 0, max: 0 }, false), [-1, 1]);
  assert.deepEqual(fitLimits({ min: 1e-3, max: 10 }, true), [1e-3, 10]);
  assert.deepEqual(fitLimits({ min: 5, max: 5 }, true), [5, 5.5]);
  assert.equal(fitLimits(null, false), null);
  assert.equal(fitLimits({ min: Number.NaN, max: 1 }, false), null);
  assert.deepEqual(unionBounds([null, { min: 1, max: 2 }, { min: Number.NaN, max: 9 }, { min: -1, max: 1.5 }]), { min: -1, max: 2 });
  assert.equal(unionBounds([null, undefined]), null);
});

test('the lanes and axes a fit sets, and its view change with one lane and with several', () => {
  const tr = (id: string, yAxis: 'left' | 'right', kind: 'analog' | 'digital' = 'analog') => ({ config: { id, yAxis, datasetId: 'd' }, kind });
  const lanes: FitLane[] = [
    { index: 0, kind: 'analog', traces: [tr('a', 'left'), tr('b', 'right')], yLeft: { log: false }, yRight: { log: true } },
    { index: 1, kind: 'digital', traces: [tr('dig', 'left', 'digital')], yLeft: { log: false }, yRight: null },
    { index: 2, kind: 'analog', traces: [tr('c', 'left'), tr('d', 'right')], yLeft: { log: false }, yRight: null },
  ];
  const all = fitTargets(lanes, null);
  assert.deepEqual(all.map((t) => [t.lane, t.right, t.log, t.traces.map((x) => x.id).join()]), [
    [0, false, false, 'a'],
    [0, true, true, 'b'],
    // A right-axis trace on a lane that drew no right axis counts on the left one.
    [2, false, false, 'c,d'],
  ]);
  assert.deepEqual(fitTargets(lanes, 'b').map((t) => [t.lane, t.right]), [[0, true]]);
  assert.deepEqual(fitTargets(lanes, 'dig'), []);

  const one = fitViewPatch({ ...emptyView(), xLim: [0, 1] }, 1, [{ lane: 0, right: false, lim: [1, 2] }, { lane: 0, right: true, lim: [3, 4] }]);
  assert.deepEqual(one, { yLeftLim: [1, 2], yRightLim: [3, 4] });
  const many = fitViewPatch({ ...emptyView(), subplotYLimits: { 0: [9, 10], 3: [5, 6] } }, 3, [{ lane: 2, right: false, lim: [1, 2] }, { lane: 0, right: true, lim: [3, 4] }]);
  assert.deepEqual(many, { subplotYLimits: { 0: [9, 10], 2: [1, 2], 3: [5, 6] }, subplotYRightLimits: { 0: [3, 4] } });
});

test('the layout reads a lane\'s own right limits with several lanes (Fit Y per lane)', () => {
  const preset = PLOTTER_PRESETS[0].build();
  const ds = preset.datasets[0];
  const resolved = preset.traces
    .filter((c) => ds.channels.some((ch) => ch.id === c.channelId && ch.kind === 'analog'))
    .slice(0, 2)
    .map((cfg, i) => {
      const ch = ds.channels.find((c) => c.id === cfg.channelId)!;
      return makeTrace({ ...cfg, visible: true, subplot: i, yAxis: 'right' }, ds.time, ch.values, { xOffset: 0, gain: 1, offset: 0 }, 'analog', undefined, '');
    });
  assert.equal(resolved.length, 2);
  const figure = { ...preset.figure, mode: 'line' as const, subplotMode: 'stacked' as const, subplotConfigs: { 1: { yRightLim: [-7, 7] as [number, number] } } };
  const layout = computePlotLayout(resolved, figure, 1000, 700);
  const lane1 = layout.subplots.find((s) => s.index === 1)!;
  assert.deepEqual([lane1.yRight?.min, lane1.yRight?.max], [-7, 7]);
  const lane0 = layout.subplots.find((s) => s.index === 0)!;
  assert.notDeepEqual([lane0.yRight?.min, lane0.yRight?.max], [-7, 7]);
});

test('when a fit cannot run, it says why', () => {
  const a = { config: { id: 'a', visible: true }, kind: 'analog' as const };
  const d = { config: { id: 'd', visible: true }, kind: 'digital' as const };
  const h = { config: { id: 'h', visible: false }, kind: 'analog' as const };
  assert.equal(fitYBlock('selected', 'line', [a], a), null);
  assert.equal(fitYBlock('all', 'line', [a], null), null);
  assert.equal(fitYBlock('selected', 'line', [], null), 'plotter.fitY.noTrace');
  assert.equal(fitYBlock('all', 'line', [d, h], d), 'plotter.fitY.noTrace');
  assert.equal(fitYBlock('selected', 'line', [d], d), 'plotter.fitY.digital');
  assert.equal(fitYBlock('selected', 'line', [h], h), 'plotter.fitY.hidden');
  for (const m of ['xy', 'eye', 'histogram'] as const) assert.equal(fitYBlock('all', m, [a], a), 'plotter.fitY.noMode');
  assert.equal(fitYBlock('all', 'digital', [a, d], a), null);
  for (const k of ['plotter.fitY.noTrace', 'plotter.fitY.digital', 'plotter.fitY.hidden', 'plotter.fitY.noMode'] as const) assert.ok(en[k] && nb[k]);
});

test('timing: a uniform axis by its step, a sampled one by its average, smallest and largest step, kept per array', () => {
  assert.deepEqual(axisTiming(uniformAxis(0, 8e-10, 1000)), { n: 1000, uniform: true, step: 8e-10, minStep: 8e-10, maxStep: 8e-10 });
  const one = axisTiming(uniformAxis(0, 1e-3, 1));
  assert.equal(one.n, 1);
  assert.ok(Number.isNaN(one.step));
  assert.equal(rateLine(one, 's', formatEng), null);
  const single = axisTiming(arrayAxis(Float64Array.of(5)));
  assert.ok(Number.isNaN(single.step));

  const t = Float64Array.of(0, 1e-3, 1.5e-3, Number.NaN, 4e-3, 4.2e-3, 6e-3);
  const tm = axisTiming(arrayAxis(t));
  assert.equal(tm.uniform, false);
  assert.equal(tm.n, 7);
  assert.ok(Math.abs(tm.step - 1e-3) < 1e-15, String(tm.step));
  assert.ok(Math.abs(tm.minStep - 2e-4) < 1e-15, String(tm.minStep));
  assert.ok(Math.abs(tm.maxStep - 2.5e-3) < 1e-15, String(tm.maxStep));

  // Sliced: one yield per chunk; the second ask is the kept result.
  const big = Float64Array.from({ length: 1_000_001 }, (_, i) => i * 1e-6 + (i % 2 ? 2e-7 : 0));
  const axis = arrayAxis(big);
  const g = axisTimingSl(axis, 1 << 16);
  let steps = 0;
  let r = g.next();
  while (!r.done) {
    steps++;
    r = g.next();
  }
  assert.equal(steps, Math.ceil(big.length / (1 << 16)) - 1);
  assert.ok(Math.abs(r.value.minStep - 8e-7) < 1e-12 && Math.abs(r.value.maxStep - 1.2e-6) < 1e-12);
  assert.equal(axisTiming(axis), r.value);

  // Through the data core's job on a trace (the transform does not change the spacing).
  const tr = trace('t', uniformAxis(0, 8e-10, 10), new Float64Array(10), { xOffset: 3, gain: 2, offset: 1 });
  assert.deepEqual(run(analysisJob({ key: { kind: 'timing', traceId: 't', dataRev: 0, range: null }, trace: tr })).value, axisTiming(uniformAxis(0, 8e-10, 10)));
});

test('the rate line: SI prefixes, uniform or average with the note, any X unit', () => {
  const fill = (s: string, p: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => p[k]);
  const u = rateLine({ n: 10, uniform: true, step: 8e-10, minStep: 8e-10, maxStep: 8e-10 }, 's', formatEng)!;
  assert.equal(fill(en[u.key as keyof typeof en], u.params), 'Sample rate 1.25 GS/s (step 800 ps)');
  assert.equal(fill(nb[u.key as keyof typeof nb], u.params), 'Samplingsrate 1.25 GS/s (steg 800 ps)');
  const a = rateLine({ n: 10, uniform: false, step: 1e-3, minStep: 2e-4, maxStep: 2.5e-3 }, 's', formatEng)!;
  assert.equal(fill(en[a.key as keyof typeof en], a.params), 'Average rate 1 kS/s (step 200 µs to 2.5 ms)');
  const hz = rateLine({ n: 10, uniform: true, step: 0.5, minStep: 0.5, maxStep: 0.5 }, 'Hz', formatEng)!;
  assert.equal(hz.params.rate, '2 S/Hz');
});
