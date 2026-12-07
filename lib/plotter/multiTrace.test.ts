// N5 (docs/plotter/notes-N5.md): several traces in Histogram and Eye. Per-trace statistics equal `computeStats`; the
// histograms share bins over the union range; the eye's lanes each fold their own trace at their own UI, with the mask
// in their own opening and the badge in their own lane clear of the legend; the choice's patch and its validation
// (save and load, a one-trace save opening as before, the lanes' UI upgrade rules).
import assert from 'node:assert/strict';
import test from 'node:test';
import { uniformAxis } from './data/timeAxis';
import { countEdges } from './edges';
import { eyeAutoUi } from './eyeUi';
import { eyeLaneBoxes, MIN_LANE_W } from './eyeLanes';
import { histStats, sharedHistograms } from './histMulti';
import { computePlotLayout } from './layout';
import { laneEye, laneFigure, modeTracesPatch, pickModeTraces, withLaneEye } from './modeTraces';
import { createBaseFigure } from './presets';
import { canvasFigure } from './render/base';
import { createRecordingContext } from './render/recording';
import { toDisplayList, walkItems } from './scene/display';
import { computeHistogram, computeStats } from './stats';
import { makeTrace } from './traceData';
import type { EyeConfig, FigureConfig, ResolvedTrace, TraceConfig } from './types';
import { Checker } from './validate';
import { checkFigure } from './validateFigure';
import { clearEyeFolds } from './worker/eyeFold';

(globalThis as Record<string, unknown>).ImageData ??= class {};

const cfg = (id: string, color: string): TraceConfig =>
  ({ id, datasetId: 'd', channelId: id, label: id.toUpperCase(), unit: 'V', color, visible: true, yAxis: 'left', subplot: 0, lineWidth: 1.5, lineStyle: 'solid', opacity: 1, marker: 'none' }) as unknown as TraceConfig;

/** A square wave of period `p` (s), 10 % ramps, `periods` periods at `fs`, with a little deterministic noise. */
function square(id: string, color: string, p: number, periods: number, fs = 20e6, amp = 1): ResolvedTrace {
  const n = Math.round(periods * p * fs);
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const ph = ((i / fs / p) % 1 + 1) % 1;
    const r = 0.05;
    const v = ph < r ? ph / r : ph < 0.5 ? 1 : ph < 0.5 + r ? 1 - (ph - 0.5) / r : 0;
    y[i] = amp * v + 0.01 * Math.sin(i * 1.7);
  }
  return makeTrace(cfg(id, color), uniformAxis(3e-6, 1 / fs, n), y, { xOffset: 0, gain: 1, offset: 0 }, 'analog', undefined, '');
}

/** NRZ data: `bits` pseudo-random bits of `spb` samples at `fs`, 10 % edges, a little noise. */
function nrz(id: string, color: string, bits: number, spb: number, seed: number, fs = 20e6): ResolvedTrace {
  let s = seed;
  const r = () => ((s = (s * 1103515245 + 12345) >>> 0) / 2 ** 32);
  const y = new Float32Array(bits * spb);
  let prev = 0;
  for (let b = 0; b < bits; b++) {
    const cur = r() < 0.5 ? 0 : 1;
    for (let j = 0; j < spb; j++) y[b * spb + j] = prev + (cur - prev) * Math.min(1, (j + 1) / Math.max(1, spb * 0.1)) + 0.02 * (r() - 0.5);
    prev = cur;
  }
  return makeTrace(cfg(id, color), uniformAxis(3e-6, 1 / fs, y.length), y, { xOffset: 0, gain: 1, offset: 0 }, 'analog', undefined, '');
}

/** Gaussian-ish samples (sum of uniforms) around `mean`, with NaNs every 97th sample. */
function noisy(n: number, mean: number, sd: number, seed: number): Float64Array {
  let s = seed;
  const r = () => ((s = (s * 1103515245 + 12345) >>> 0) / 2 ** 32);
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) y[i] = i % 97 === 5 ? NaN : mean + sd * (r() + r() + r() + r() - 2) * Math.sqrt(3);
  return y;
}

test('histStats: mean, σ, min, max and count equal computeStats bit for bit', () => {
  for (const [n, mean, sd, seed] of [[5000, 1.25, 0.3, 1], [2, -4, 1, 2], [123457, 1e-3, 1e-6, 3]] as const) {
    const y = noisy(n, mean, sd, seed);
    const x = Float64Array.from({ length: n }, (_, i) => (i % 211 === 7 ? NaN : i * 1e-6));
    for (const xs of [x, Float64Array.from({ length: n }, (_, i) => i * 1e-6)]) {
      const a = histStats(xs, y)!;
      const b = computeStats(xs, y)!;
      assert.deepEqual([a.mean, a.std, a.min, a.max, a.count], [b.mean, b.std, b.min, b.max, b.count]);
    }
    // No X (a channel's axis): every time finite.
    const fin = Float64Array.from({ length: n }, (_, i) => i);
    const c = histStats(null, y)!;
    const d = computeStats(fin, y)!;
    assert.deepEqual([c.mean, c.std, c.min, c.max, c.count], [d.mean, d.std, d.min, d.max, d.count]);
  }
});

test('sharedHistograms: the same edges over the union range, every finite sample counted once', () => {
  const a = noisy(4000, 0, 1, 4);
  const b = noisy(3000, 3, 0.5, 5);
  const h = sharedHistograms([{ id: 'a', x: null, y: a }, { id: 'b', x: null, y: b }], 30, false)!;
  assert.equal(h.length, 2);
  const lo = Math.min(...a.filter(Number.isFinite), ...b.filter(Number.isFinite));
  const hi = Math.max(...a.filter(Number.isFinite), ...b.filter(Number.isFinite));
  for (const t of h) {
    assert.deepEqual(t.data.edges, h[0].data.edges, 'shared bins');
    assert.equal(t.data.edges.length, 31);
    assert.equal(t.data.edges[0], lo);
    assert.ok(Math.abs(t.data.edges[30] - hi) <= 1e-12 * Math.abs(hi));
    assert.equal(t.data.heights.reduce((s, v) => s + v, 0), t.stats.count, 'every sample in a bin');
  }
  // One trace over its own range equals computeHistogram.
  const one = sharedHistograms([{ id: 'a', x: null, y: a }], 30, true)!;
  const ref = computeHistogram(a, 30, true)!;
  assert.deepEqual(one[0].data.heights, ref.heights);
  assert.deepEqual(one[0].data.edges, ref.edges);
  // Density: each trace integrates to 1 on the shared bins.
  const dens = sharedHistograms([{ id: 'a', x: null, y: a }, { id: 'b', x: null, y: b }], 30, true)!;
  for (const t of dens) assert.ok(Math.abs(t.data.heights.reduce((s, v) => s + v * t.data.binWidth, 0) - 1) < 1e-9);
});

function sceneOf(traces: ResolvedTrace[], figure: FigureConfig, width = 960, height = 420) {
  const ctx = createRecordingContext([]);
  return canvasFigure(ctx, traces, figure, width, height, { isSiteDark: false, transparentBg: false, cursors: undefined as never });
}

test('Histogram of two traces: shared bins, mean and ±σ per trace drawn at computeStats', () => {
  const t1 = square('c1', '#2563eb', 20e-6, 40);
  const t2 = square('c2', '#dc2626', 10e-6, 80, 20e6, 2);
  const base = createBaseFigure();
  const figure: FigureConfig = { ...base, mode: 'histogram', showLegend: true, histogram: { ...base.histogram, ...modeTracesPatch({ ...base, mode: 'histogram' }, ['c1', 'c2']).histogram! } };
  assert.deepEqual(figure.histogram.moreTraceIds, ['c2']);
  const layout = computePlotLayout([t1, t2], figure, 960, 420);
  assert.equal(layout.cachedHistograms?.length, 2);
  assert.ok(layout.xDomain.min <= Math.min(t1.y[0], t2.y[0]) && layout.xDomain.max >= 2, 'X spans both ranges');
  const fig = sceneOf([t1, t2], figure);
  const multi = fig.subplots[0].histogram?.multi;
  assert.equal(multi?.length, 2);
  for (const [i, tr] of [t1, t2].entries()) {
    const ref = computeStats(tr.x, tr.y)!;
    assert.deepEqual([multi![i].stats.mean, multi![i].stats.std, multi![i].stats.count], [ref.mean, ref.std, ref.count]);
  }
  const items = [...walkItems(toDisplayList(fig).items)];
  for (const c of ['#2563eb', '#dc2626']) {
    assert.ok(items.some((it) => it.k === 'rect' && it.fill === c), `bars in ${c}`);
    assert.ok(items.filter((it) => it.k === 'path' && it.stroke?.color === c && it.stroke.dash).length >= 1, `±σ in ${c}`);
  }
  // Back to one trace: the figure as before N5.
  const one = modeTracesPatch(figure, ['c1']).histogram!;
  assert.equal(one.moreTraceIds, undefined);
  assert.equal(computePlotLayout([t1, t2], { ...figure, histogram: one }, 960, 420).cachedHistograms, undefined);
});

test('Eye of two traces: a lane each with its own UI, fold, mask in its opening and badge clear of the legend', () => {
  clearEyeFolds();
  const t1 = nrz('c1', '#2563eb', 3000, 20, 7);
  const t2 = nrz('c2', '#dc2626', 5000, 20, 11, 40e6);
  const base = createBaseFigure();
  const mask = { enabled: true, marginX: 0.2, marginY: 0.2, place: 'opening' as const };
  let figure: FigureConfig = { ...base, mode: 'eye', showLegend: true, legendPos: 'upper-left', eye: { ...base.eye, uiSpan: 1, traceId: 'c1', mask } };
  figure = { ...figure, ...modeTracesPatch(figure, ['c1', 'c2']) };
  assert.equal(figure.eye.lanes?.[0].traceId, 'c2');
  // Each lane's UI measured on its own trace (the page's automatic UI, per lane).
  for (const tr of [t1, t2]) {
    const id = tr.config.id;
    const edges = countEdges(tr.x, tr.y, { threshold: { kind: 'auto' } });
    const next = eyeAutoUi(laneEye(figure.eye, id), edges, id)!;
    assert.ok(next, id);
    figure = { ...figure, eye: withLaneEye(figure.eye, id, next) };
  }
  assert.ok(Math.abs(figure.eye.uiPeriod - 1e-6) < 1e-9, `lane 1 UI ${figure.eye.uiPeriod}`);
  assert.ok(Math.abs(figure.eye.lanes![0].uiPeriod - 0.5e-6) < 0.5e-9, `lane 2 UI ${figure.eye.lanes![0].uiPeriod}`);
  assert.equal(figure.eye.uiFrom, 'bit');
  assert.equal(figure.eye.lanes![0].uiFrom, 'bit');
  assert.equal(figure.eye.lanes![0].uiTraceId, 'c2');
  assert.equal(laneFigure(figure, 'c2').eye.uiPeriod, figure.eye.lanes![0].uiPeriod);

  const fig = sceneOf([t1, t2], figure);
  assert.equal(fig.subplots.length, 2);
  const [a, b] = fig.subplots;
  assert.ok(b.x >= a.x + a.width, 'side by side at 960 px');
  assert.equal(a.y, b.y);
  for (const [s, ui] of [[a, figure.eye.uiPeriod], [b, figure.eye.lanes![0].uiPeriod]] as const) {
    assert.ok(s.xOwn, 'own X axis');
    assert.ok(Math.abs(s.xOwn!.domain.max - ui * s.eye!.config.uiSpan) < ui * 1e-9, 'X: its own UIs');
    assert.equal(s.eye!.config.uiPeriod, ui);
    assert.ok(s.eye!.folded.count > 0, 'folded');
    const m = s.eye!.mask!;
    assert.ok(m && m.polygon.length >= 3 && m.opening, `mask in the opening ${JSON.stringify({ n: m?.polygon.length, o: m?.opening, r: m?.reason, ui: s.eye!.config.uiPeriod, off: s.eye!.config.triggerOffset })}`);
    for (const [px, py] of m.polygon) {
      assert.ok(px >= m.opening!.x0 - 1e-12 && px <= m.opening!.x1 + 1e-12 && py >= m.opening!.bottom - 1e-12 && py <= m.opening!.top + 1e-12, 'inside the opening');
    }
    const box = s.eye!.badge!.box;
    assert.ok(box.x >= s.x && box.x + box.width <= s.x + s.width && box.y >= s.y && box.y + box.height <= s.y + s.height, 'badge in its lane');
    const lg = fig.legend!.box;
    const apart = box.x + box.width + 4 <= lg.x || lg.x + lg.width <= box.x - 4 || box.y + box.height + 4 <= lg.y || lg.y + lg.height <= box.y - 4;
    assert.ok(apart, 'badge clear of the legend');
  }
  // Phone width: stacked.
  const narrow = sceneOf([t1, t2], figure, 380, 640);
  assert.equal(narrow.subplots[0].x, narrow.subplots[1].x);
  assert.ok(narrow.subplots[1].y > narrow.subplots[0].y + narrow.subplots[0].height);
  assert.deepEqual(eyeLaneBoxes(2, 0, 0, 2 * MIN_LANE_W + 80, 300, 80, 50).map((x) => x.side), [true, true]);
  // The way out: one trace, the first lane's settings kept.
  const one = { ...figure, ...modeTracesPatch(figure, ['c1']) };
  assert.equal(one.eye.lanes, undefined);
  assert.equal(one.eye.uiPeriod, figure.eye.uiPeriod);
  assert.equal(sceneOf([t1, t2], one).subplots.length, 1);
  // c2 first: its own lane settings move into the eye's fields; c1's into a lane.
  const swapped = modeTracesPatch(figure, ['c2', 'c1']).eye!;
  assert.equal(swapped.uiPeriod, figure.eye.lanes![0].uiPeriod);
  assert.equal(swapped.lanes![0].uiPeriod, figure.eye.uiPeriod);
  assert.deepEqual(pickModeTraces([t1, t2], { ...figure, eye: swapped }).map((t) => t.config.id), ['c2', 'c1']);
});

test('Saved figures: lanes and more traces round-trip; a one-trace save opens as before; bad entries repaired', () => {
  const d = createBaseFigure();
  const round = (patch: Partial<FigureConfig>) => {
    const c = new Checker();
    return { f: checkFigure(c, 'figure', JSON.parse(JSON.stringify({ ...d, ...patch }))), c };
  };
  const eye: EyeConfig = { ...d.eye, traceId: 'tr_a', uiPeriod: 2e-5, uiFrom: 'period', uiTraceId: 'tr_a', lanes: [{ traceId: 'tr_b', uiPeriod: 8e-6, triggerOffset: 1e-6, uiSpan: 2, uiFrom: 'bit', uiTraceId: 'tr_b' }] };
  const back = round({ mode: 'eye', eye, histogram: { ...d.histogram, traceId: 'tr_a', moreTraceIds: ['tr_b', 'tr_c'] } });
  assert.deepEqual(back.f.eye.lanes, eye.lanes);
  assert.deepEqual(back.f.histogram.moreTraceIds, ['tr_b', 'tr_c']);
  assert.equal(back.c.repairs().count, 0);
  // Before N5: one trace, no new fields.
  const old = round({ mode: 'histogram', histogram: { ...d.histogram, traceId: 'tr_a' } }).f;
  assert.equal(old.histogram.traceId, 'tr_a');
  assert.equal(old.histogram.moreTraceIds, undefined);
  assert.equal(old.eye.lanes, undefined);
  // Repairs: the first's id and duplicates dropped, a lane without a trace dropped, `hold` never saved.
  const bad = round({
    histogram: { ...d.histogram, traceId: 'tr_a', moreTraceIds: ['tr_a', 'tr_b', 'tr_b', 7 as unknown as string] },
    eye: { ...eye, lanes: [{ uiPeriod: 1 } as never, { ...eye.lanes![0], hold: true }, eye.lanes![0]] },
  });
  assert.deepEqual(bad.f.histogram.moreTraceIds, ['tr_b']);
  assert.equal(bad.f.eye.lanes?.length, 1);
  assert.equal(bad.f.eye.lanes?.[0].hold, undefined);
  assert.ok(bad.c.repairs().count > 0);
});
