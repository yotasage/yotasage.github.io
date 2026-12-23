// O2e (docs/plotter/notes-O2.md "O2e"): the eye's shared fold (eyeFold.ts): made in steps on the trace's own times
// and samples, the same as `computeEyeDiagram` over the float64 copies; a second asker waits for a fold running and
// gets the same object; a cancelled owner hands the fold to the one waiting; the persistence picture in steps equals
// it in one; the data core folds once when its frame and the dock's eye job ask together, in slices.
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import test from 'node:test';
import { uniformAxis } from '../data/timeAxis';
import { buildEyePaletteLut, buildEyePersistenceImage, eyePersistenceSl } from '../eyePersistence';
import { computeEyeDiagram } from '../measurements';
import { PLOTTER_PRESETS } from '../presets';
import { createRecordingCanvas } from '../render/recording';
import { makeTrace } from '../traceData';
import { TraceResolver } from '../traceResolve';
import type { EyeConfig, FigureConfig, ResolvedTrace, TraceConfig } from '../types';
import { viewOfFigure } from '../figureView';
import { DataCore, type Surface } from './core';
import { clearEyeFolds, eyeFoldNow, eyeFoldSl, eyeFoldsBegun, eyeFoldsKept, eyeImageFor, eyeMaskFor } from './eyeFold';
import { PROTOCOL_VERSION as v, type Reply } from './protocol';
import { drain, setProgressSink, setSliceStep } from './sliced';
import { segmentsOf } from './slicedEye';

(globalThis as Record<string, unknown>).ImageData ??= class {};

/** A PRBS-like NRZ signal: `bits` bits of `spb` samples, 10 % edges, a little noise; stored as float32. */
function nrz(bits: number, spb: number, seed = 7): Float32Array {
  let s = seed;
  const r = () => ((s = (s * 1103515245 + 12345) >>> 0) / 2 ** 32);
  const y = new Float32Array(bits * spb);
  let prev = 0;
  for (let b = 0; b < bits; b++) {
    const cur = r() < 0.5 ? 0 : 1;
    for (let j = 0; j < spb; j++) {
      const k = Math.min(1, (j + 1) / Math.max(1, spb * 0.1));
      y[b * spb + j] = prev + (cur - prev) * k + 0.02 * (r() - 0.5);
    }
    prev = cur;
  }
  return y;
}

const cfg = { id: 't', datasetId: 'd', channelId: 't', label: 't', visible: true, yAxis: 'left', subplot: 0 } as unknown as TraceConfig;
const EYE: EyeConfig = { uiPeriod: 20e-9, uiSpan: 2, triggerOffset: 3e-9, threshold: null, mask: { enabled: true, marginX: 0.2, marginY: 0.2, place: 'opening' } } as EyeConfig;

function trace(values: Float32Array, xf = { xOffset: 2e-9, gain: 1.5, offset: -0.25 }): ResolvedTrace {
  return makeTrace(cfg, uniformAxis(1e-6, 1e-9, values.length), values, xf, 'analog', undefined, '');
}

test('the shared fold equals computeEyeDiagram over the float64 copies, at any step', () => {
  const tr = trace(nrz(600, 20));
  const want = computeEyeDiagram(tr.x, tr.y, EYE);
  for (const step of [5, 333, 1 << 30]) {
    clearEyeFolds();
    const was = setSliceStep(step);
    try {
      const f = eyeFoldNow(tr, EYE);
      assert.ok(isDeepStrictEqual(segmentsOf(f.folded), want.segments), `segments at step ${step}`);
      assert.ok(isDeepStrictEqual(f.metrics, want.metrics), `metrics at step ${step}`);
      let lo = Infinity;
      let hi = -Infinity;
      for (const seg of want.segments) for (const yv of seg.y) (lo = Math.min(lo, yv)), (hi = Math.max(hi, yv));
      assert.equal(f.yMin, lo);
      assert.equal(f.yMax, hi);
      // Kept: the same object again, no second fold.
      const n = eyeFoldsBegun();
      assert.equal(eyeFoldNow(tr, EYE), f);
      assert.equal(eyeFoldsBegun(), n);
    } finally {
      setSliceStep(was);
    }
  }
});

test('a second asker waits for the fold running (with its progress) and gets the same object; a cancelled owner hands it over', async () => {
  const tr = trace(nrz(400, 16));
  const was = setSliceStep(64);
  try {
    clearEyeFolds();
    const begun = eyeFoldsBegun();
    const a = eyeFoldSl(tr, EYE);
    for (let i = 0; i < 20; i++) assert.equal(a.next().done, false);
    const b = eyeFoldSl(tr, EYE);
    let seen = -1;
    setProgressSink((f) => (seen = f));
    const first = b.next();
    setProgressSink(null);
    assert.ok(!first.done && first.value && typeof (first.value as PromiseLike<unknown>).then === 'function', 'b waits on a promise');
    assert.ok(seen > 0 && seen < 1, `b reports the fold's share done (${seen})`);
    let ra = a.next();
    while (!ra.done) ra = a.next();
    await first.value;
    const rb = b.next();
    assert.ok(rb.done && rb.value === ra.value, 'the same fold');
    assert.equal(eyeFoldsBegun() - begun, 1, 'one fold');

    // The owner cancelled: the one waiting folds instead.
    clearEyeFolds();
    const c = eyeFoldSl(tr, EYE);
    for (let i = 0; i < 5; i++) c.next();
    const d = eyeFoldSl(tr, EYE);
    const wait = d.next();
    assert.ok(!wait.done && wait.value);
    c.return(undefined as never);
    await wait.value;
    let rd = d.next();
    while (!rd.done) {
      assert.ok(!rd.value, 'd now folds itself');
      rd = d.next();
    }
    assert.ok(isDeepStrictEqual(segmentsOf(rd.value.folded), computeEyeDiagram(tr.x, tr.y, EYE).segments));
    assert.equal(eyeFoldsKept().length, 1);
  } finally {
    setSliceStep(was);
  }
});

/** The persistence density as it was drawn before O2e (three writes per line pixel), for the check of the new one. */
function densityBefore(f: { px: Float64Array; py: Float64Array; starts: Int32Array; count: number }, xMin: number, xMax: number, yMin: number, yMax: number, w: number, h: number): Uint32Array {
  const density = new Uint32Array(w * h);
  const sx = (w - 1) / Math.max(1e-18, xMax - xMin);
  const sy = (h - 1) / Math.max(1e-18, yMax - yMin);
  const plot = (px: number, py: number) => {
    if (px < 0 || px >= w || py < 0 || py >= h) return;
    const idx = py * w + px;
    density[idx] += 2;
    if (px + 1 < w) density[idx + 1] += 1;
    if (py + 1 < h) density[idx + w] += 1;
  };
  for (let s = 0; s < f.count; s++) {
    for (let i = f.starts[s] + 1; i < f.starts[s + 1]; i++) {
      let x0 = Math.round((f.px[i - 1] - xMin) * sx);
      let y0 = Math.round((yMax - f.py[i - 1]) * sy);
      const x1 = Math.round((f.px[i] - xMin) * sx);
      const y1 = Math.round((yMax - f.py[i]) * sy);
      const dx = Math.abs(x1 - x0);
      const dy = Math.abs(y1 - y0);
      const stepX = x0 < x1 ? 1 : -1;
      const stepY = y0 < y1 ? 1 : -1;
      let err = dx - dy;
      let guard = dx + dy + 2;
      while (guard-- > 0) {
        plot(x0, y0);
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * err;
        if (e2 > -dy) { err -= dy; x0 += stepX; }
        if (e2 < dx) { err += dx; y0 += stepY; }
      }
    }
  }
  return density;
}

test('the persistence picture and the mask in steps equal them in one step', () => {
  const tr = trace(nrz(300, 20), { xOffset: 0, gain: 1, offset: 0 });
  clearEyeFolds();
  const f = eyeFoldNow(tr, EYE);
  const want = { xMin: 0, xMax: 40e-9, yMin: -0.2, yMax: 1.2, width: 333, height: 177, palette: 'phosphor' as const };
  const one = buildEyePersistenceImage(segmentsOf(f.folded), want.xMin, want.xMax, want.yMin, want.yMax, want.width, want.height, want.palette);
  const was = setSliceStep(7);
  try {
    const sl = drain(eyePersistenceSl(f.folded, want.xMin, want.xMax, want.yMin, want.yMax, want.width, want.height, want.palette));
    assert.ok(one.maxHits > 0 && isDeepStrictEqual(sl, one), 'picture');
    // The density (counted once per line pixel, spread afterwards) equals the three writes per pixel of before, also
    // with lines leaving the picture (a domain cutting the eye).
    for (const [x0, x1, y0, y1] of [[0, 40e-9, -0.2, 1.2], [5e-9, 30e-9, 0.1, 0.9]]) {
      const ref = densityBefore(f.folded, x0, x1, y0, y1, want.width, want.height);
      let max = 0;
      for (const d of ref) max = Math.max(max, d);
      const got = drain(eyePersistenceSl(f.folded, x0, x1, y0, y1, want.width, want.height, want.palette));
      assert.equal(got.maxHits, max, `maxHits over [${x0}, ${x1}] × [${y0}, ${y1}]`);
      const lut = buildEyePaletteLut(want.palette);
      const logDenom = Math.log1p(max);
      const pixels = new Uint8ClampedArray(ref.length * 4);
      for (let i = 0; i < ref.length; i++) {
        if (ref[i] === 0) continue;
        const c = Math.max(1, Math.min(255, Math.round((Math.log1p(ref[i]) / logDenom) * 255))) * 4;
        for (let k = 0; k < 4; k++) pixels[4 * i + k] = lut[c + k];
      }
      assert.ok(isDeepStrictEqual(got.pixels, pixels), 'the same picture');
    }
    const made = drain(eyeImageFor(f, want));
    assert.ok(isDeepStrictEqual(made.image, one));
    assert.equal(drain(eyeImageFor(f, want)), made, 'kept');
    const m = drain(eyeMaskFor(f, EYE));
    assert.ok(m && m.polygon.length === 6, 'a mask in the opening');
    assert.equal(drain(eyeMaskFor(f, EYE)), m, 'kept');
  } finally {
    setSliceStep(was);
  }
});

/** Three quarters of the 1873 steps the fold, the picture and the eye job took on 2026-12-23. */
const EYE_STEPS = 1404;

test('the data core folds once for its frame and the eye job together, the frame asked again when ready', async (t) => {
  const preset = PLOTTER_PRESETS.find((p) => p.id === 'serdes-eye')!;
  const built = preset.build();
  const replies: Reply[] = [];
  const tasks: Array<() => void> = [];
  const surface = (width: number, height: number): Surface => {
    const c = createRecordingCanvas(width, height, 1);
    return { ctx: c.getContext('2d'), frame: () => ({ width, height }) };
  };
  // T2: the core's clock moves by 1 at every read, so a step lasts 1 and the queue (budget 6, reserve 3) ends every slice
  // after its second step, whatever the machine's speed or load. The limit in ms is in eyeFold.timing.test.ts.
  let tick = 0;
  const core = new DataCore({ post: (m) => replies.push(m), surface, schedule: (fn) => tasks.push(fn), now: () => tick++ });
  let longest = 0;
  const run = async () => {
    for (let round = 0; round < 10000; round++) {
      while (tasks.length > 0) {
        const before = core.jobs.steps;
        tasks.shift()?.();
        longest = Math.max(longest, core.jobs.steps - before);
      }
      await new Promise((r) => setTimeout(r, 0));
      if (tasks.length === 0 && core.idle) return;
    }
  };
  for (const ds of built.datasets) core.handle({ v, type: 'dataset', dataset: ds });
  const figure: FigureConfig = { ...built.figure, mode: 'eye' };
  const traces = new TraceResolver().resolve(built.datasets, built.traces, figure.waterfallOffset);
  const tr = traces.find((t) => t.kind === 'analog')!;
  clearEyeFolds();
  const was = setSliceStep(256);
  try {
    const begun = eyeFoldsBegun();
    core.handle({ v, type: 'doc', rev: 1, figure, traces: built.traces, isSiteDark: false });
    core.handle({ v, type: 'frame', seq: 1, docRev: 1, view: viewOfFigure(figure), size: { w: 900, h: 560 }, dpr: 1, hoveredTraceId: null, cursors: built.cursors });
    core.handle({ v, type: 'analyse', job: 5, key: { kind: 'eye', traceId: tr.config.id, dataRev: core.rev(tr.config.datasetId), range: null, params: { eye: figure.eye } } });
    await run();
    const frames = replies.filter((r) => r.type === 'frame') as Array<Extract<Reply, { type: 'frame' }>>;
    assert.equal(frames.length, 1);
    assert.equal(frames[0].layout.eyePending, true, 'the first frame waits for the fold');
    const prep = replies.filter((r) => r.type === 'eyePrep') as Array<Extract<Reply, { type: 'eyePrep' }>>;
    assert.ok(prep.length >= 3 && prep.some((p) => !p.ready && p.done > 0 && p.done < 1) && prep[prep.length - 1].ready, `progress, then ready: ${JSON.stringify(prep.slice(0, 4))}`);
    const result = replies.find((r) => r.type === 'result' && r.job === 5) as Extract<Reply, { type: 'result' }> | undefined;
    assert.ok(result && (result.value as { metrics: unknown }).metrics, 'the eye job answered');
    assert.equal(eyeFoldsBegun() - begun, 1, 'one fold for the frame and the job');
    core.handle({ v, type: 'frame', seq: 2, docRev: 1, view: viewOfFigure(figure), size: { w: 900, h: 560 }, dpr: 1, hoveredTraceId: null, cursors: built.cursors });
    await run();
    const again = replies.filter((r) => r.type === 'frame') as Array<Extract<Reply, { type: 'frame' }>>;
    assert.equal(again.length, 2);
    assert.ok(!again[1].layout.eyePending, 'the second frame has the whole eye');
    assert.ok(again[1].layout.eyeMetrics, 'with its metrics');
    // In steps of 256 samples: no slice ran more than two, and the fold, the picture and the job took at least
    // EYE_STEPS between them (three quarters of the count on 2026-12-23), so none of them did its work in one step.
    assert.equal(longest, 2, `the longest slice ran ${longest} steps`);
    assert.ok(core.jobs.steps >= EYE_STEPS, `${core.jobs.steps} steps, under ${EYE_STEPS}: a step now does more of the work`);
    t.diagnostic(`${core.jobs.steps} steps in ${core.jobs.slices} slices`);
  } finally {
    setSliceStep(was);
  }
});
