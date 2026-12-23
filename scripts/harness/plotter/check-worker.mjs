// npm run check, sections "worker: …" (step P3b2 of docs/plotter/plan.md): the data core of lib/plotter/worker/ on
// real files. Each file is read through the protocol's `load`, drawn by `frame` into the recording context and
// compared operation for operation with the direct renderer on the same datasets (whole view, a zoom, log Y with
// an offset, step and histogram); hover and cursor answers equal the direct queries; then the job slices on
// gen-10M-4ch (the pyramid after the load, each analysis kind with a transform), with the 10 ms budget checked for
// every slice (the computations are sliced since P3b4). The protocol and the 1000 random analysis cases are the unit
// tests lib/plotter/worker/worker.test.ts and sliced.test.ts.

import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import * as importedCore from '../../../lib/plotter/worker/core.ts';
import * as importedQueries from '../../../lib/plotter/worker/queries.ts';
import * as importedRec from '../../../lib/plotter/render/recording.ts';
import * as importedBase from '../../../lib/plotter/render/base.ts';
import * as importedResolve from '../../../lib/plotter/traceResolve.ts';
import * as importedPresets from '../../../lib/plotter/presets.ts';
import * as importedView from '../../../lib/plotter/figureView.ts';
import * as importedTrace from '../../../lib/plotter/traceData.ts';
import * as importedTiming from '../../../lib/plotter/worker/timingTest.ts';
import { expect, guard, manifest, OUT, readAb, REAL, section, skip } from './lib.mjs';

const unwrap = (m) => m.default ?? m;
const C = unwrap(importedCore);
const Q = unwrap(importedQueries);
const R = unwrap(importedRec);
const B = unwrap(importedBase);
const TR = unwrap(importedResolve);
const PR = unwrap(importedPresets);
const FV = unwrap(importedView);
const TD = unwrap(importedTrace);
const TT = unwrap(importedTiming);
const v = 1;

globalThis.ImageData ??= class {};

function surface(width, height) {
  const c = R.createRecordingCanvas(width, height, 1);
  return { ctx: c.getContext('2d'), frame: () => ({ width, height, ops: c.ops }) };
}

function harness() {
  const replies = [];
  const tasks = [];
  const core = new C.DataCore({ post: (m) => replies.push(m), surface, schedule: (fn) => tasks.push(fn) });
  const pump = () => { let n = 0; while (tasks.length > 0 && n++ < 1e6) tasks.shift()(); };
  const of = (type) => replies.filter((r) => r.type === type);
  return { core, replies, pump, of };
}

async function load(h, name, data) {
  h.core.handle({ v, type: 'load', job: 1, name, data, precision: 'auto' });
  // The load pauses between slices on the core's schedule (P4a): pump while waiting.
  for (let k = 0; k < 60000 && h.of('result').length + h.of('error').length === 0; k++) {
    h.pump();
    await new Promise((r) => setTimeout(r, 1));
  }
  h.pump();
  const err = h.of('error')[0];
  if (err) throw new Error(`${err.code}: ${err.message}`);
  return h.of('result')[0].value.datasetId;
}

const TEMPLATE = PR.PLOTTER_PRESETS[0].build().traces[0];
const COLORS = ['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd', '#8c564b', '#e377c2', '#7f7f7f'];

function tracesOf(ds, offset) {
  return ds.channels.slice(0, 8).map((ch, i) => ({ ...TEMPLATE, id: `t${i}`, datasetId: ds.id, channelId: ch.id, label: ch.name, unit: ch.unit, color: COLORS[i], visible: true, subplot: ch.kind === 'digital' ? 1 : 0, yOffset: offset && i === 0 ? 0.3 : undefined }));
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** The core's frame and the direct renderer's operations for one view; problems found. */
function compareFrame(h, label, figure, traces, size, dpr) {
  const seq = h.of('frame').length + 1;
  h.core.handle({ v, type: 'doc', rev: seq, figure, traces, isSiteDark: false });
  h.core.handle({ v, type: 'frame', seq, docRev: seq, view: FV.viewOfFigure(figure), size, dpr, hoveredTraceId: null });
  h.pump();
  const f = h.of('frame').find((r) => r.seq === seq);
  if (!f) return [`${label}: no frame`];
  const resolved = new TR.TraceResolver().resolve(traces.map((t) => h.core.dataset(t.datasetId)).filter((d, i, a) => d && a.indexOf(d) === i), traces, figure.waterfallOffset);
  const c = R.createRecordingCanvas(Math.round(size.w * dpr), Math.round(size.h * dpr), 1);
  const ctx = c.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  B.renderPlotBaseCanvas(ctx, resolved, FV.withView(figure, FV.viewOfFigure(figure)), size.w, size.h, { isSiteDark: false, cursors: undefined, hoveredTraceId: null });
  if (!same(f.bitmap.ops, c.ops)) {
    const k = f.bitmap.ops.findIndex((op, i) => !same(op, c.ops[i]));
    return [`${label}: op ${k} of ${f.bitmap.ops.length}/${c.ops.length} differs`];
  }
  return [];
}

const READABLE = /\.(raw|npy|npz|wav|csv)$/i;

export async function runWorkerChecks() {
  section('worker: frames on real files');
  const files = existsSync(REAL) ? readdirSync(REAL).filter((n) => READABLE.test(n)) : [];
  if (files.length === 0) skip('real files', 'fixtures missing: run npm run real');
  for (const name of files) {
    await guard(name, async () => {
      const h = harness();
      const id = await load(h, name, readAb(join(REAL, name)));
      const ds = h.core.dataset(id);
      const problems = [];
      const base = PR.PLOTTER_PRESETS[0].build().figure;
      const traces = tracesOf(ds, false);
      const fig = { ...base, xLim: null, yLeftLim: null, subplotConfigs: {} };
      problems.push(...compareFrame(h, 'whole', fig, traces, { w: 960, h: 540 }, 2));
      const t0 = TD.traceXRange(new TR.TraceResolver().resolve([ds], traces, undefined)[0], false);
      const zoom = [t0.min + 0.3 * (t0.max - t0.min), t0.min + 0.45 * (t0.max - t0.min)];
      if (t0.max > t0.min) {
        problems.push(...compareFrame(h, 'zoom', { ...fig, xLim: zoom }, traces, { w: 700, h: 420 }, 1));
        problems.push(...compareFrame(h, 'zoomed log Y with an offset', { ...fig, xLim: zoom, yLeftScale: 'log' }, tracesOf(ds, true), { w: 700, h: 420 }, 1.5));
      }
      problems.push(...compareFrame(h, 'step', { ...fig, mode: 'step' }, traces, { w: 640, h: 400 }, 1));
      problems.push(...compareFrame(h, 'histogram', { ...fig, mode: 'histogram' }, traces, { w: 640, h: 400 }, 1));
      // Hover and cursors against the direct queries on the last frame's layout.
      const layout = h.core.lastLayout();
      h.core.handle({ v, type: 'doc', rev: 99, figure: fig, traces, isSiteDark: false });
      h.core.handle({ v, type: 'frame', seq: 99, docRev: 99, view: FV.viewOfFigure(fig), size: { w: 800, h: 500 }, dpr: 1, hoveredTraceId: null });
      h.pump();
      const lay = h.core.lastLayout();
      if (!layout || !lay) problems.push('no layout');
      else {
        h.core.handle({ v, type: 'hover', seq: 7, px: 400, py: 250, snapMode: 'closest', selectedTraceId: null, want: { samples: true, snap: true, hit: true } });
        h.core.handle({ v, type: 'cursors', seq: 8, a: zoom[0], b: zoom[1], aTraceId: null, bTraceId: null, snapMode: 'free', activeTraceId: 't0', rows: true });
        h.pump();
        const hv = h.of('hover').at(-1);
        // BL234: with the pointer's height and the layout, which say which run of a family is read.
        const want = Q.sampleAllVisibleAtX(h.core.traces(), hv.x, { py: 250, layout: lay }).map((s) => s.y);
        if (!same(hv.samples.map((s) => s.y), want)) problems.push('hover samples differ');
        const snap = Q.snapPointToTrace(400, 250, lay, 'closest', null);
        if (!same(hv.snap && [hv.snap.x, hv.snap.y], snap && [snap.x, snap.y])) problems.push('snap differs');
        const hit = Q.hitTestTrace(400, 250, lay);
        if ((hv.hit?.traceId ?? null) !== (hit?.trace.config.id ?? null)) problems.push('hit differs');
        const cs = h.of('cursorSamples').at(-1);
        const ya = TD.traceSampleAt(h.core.traces()[0], zoom[0]);
        if (!same(cs.a.y, ya)) problems.push('cursor A differs');
      }
      expect(name, problems, `${ds.channels.length} channels, ${TD.traceLength(h.core.traces()[0])} samples; frames, hover and cursors equal the direct ones`);
    });
  }

  section('worker: slices on gen-10M-4ch');
  const m = manifest().files['gen-10M-4ch'];
  const path = m ? join(OUT, m.file) : '';
  if (!m || !existsSync(path)) {
    skip('gen-10M-4ch', 'fixture missing: run npm run fixtures');
    return;
  }
  await guard('gen-10M-4ch', async () => {
    // F55: each timed part runs up to three times (lib/plotter/worker/timingTest.ts), each run with its work made anew.
    const lp = await TT.timedRetry(
      async () => {
        const h = harness();
        const t0 = performance.now();
        const id = await load(h, 'gen-10M-4ch.wav', readAb(path));
        return { h, id, ms: performance.now() - t0 };
      },
      ({ h }) => [h.core.jobs.maxSliceMs > 10 && `longest slice ${h.core.jobs.maxSliceMs.toFixed(2)} ms`]
    );
    const { h, id } = lp.value;
    const ds = h.core.dataset(id);
    const progress = h.of('progress');
    const again = (t) => (t.runs > 1 ? ` (${t.report})` : '');
    expect('pyramid after load, in slices', [...lp.problems, progress.at(-1)?.built !== 1 && 'no final progress'], `${progress.length} progress replies, longest slice ${h.core.jobs.maxSliceMs.toFixed(2)} ms (load and pyramid ${(lp.value.ms / 1000).toFixed(1)} s)${again(lp)}`);
    const traces = tracesOf(ds, false);
    let rev = 1;
    const run = (kind, gain, params) => {
      h.core.handle({ v, type: 'doc', rev: rev++, figure: PR.PLOTTER_PRESETS[0].build().figure, traces: traces.map((t) => ({ ...t, yGain: gain })), isSiteDark: false });
      h.core.jobs.maxSliceMs = 0;
      const slices = h.core.jobs.slices;
      const t = performance.now();
      h.core.handle({ v, type: 'analyse', job: 100 + rev, key: { kind, traceId: 't1', dataRev: h.core.rev(id), range: null, params } });
      h.pump();
      return { max: h.core.jobs.maxSliceMs, slices: h.core.jobs.slices - slices, ms: performance.now() - t };
    };
    const sliced = (r) => [r.max > 10 && `longest slice ${r.max.toFixed(2)} ms`];
    const tr = await TT.timedRetry((i) => run('rangeY', 1.5 + i / 8), sliced);
    const ry = tr.value;
    expect('rangeY with a transform (copies and scan sliced)', tr.problems, `${ry.slices} slices, longest ${ry.max.toFixed(2)} ms, ${ry.ms.toFixed(0)} ms in all${again(tr)}`);
    const eye = { uiPeriod: 2e-7, triggerOffset: 0, uiSpan: 2, threshold: null };
    // P3b4: the computations are sliced too (before: one step of 240–470 ms each); a new gain per run makes the copies again.
    let gain = 2.5;
    for (const [kind, params] of [['measurements'], ['stats'], ['fit', { regression: { enabled: true, traceId: null, degree: 2, model: 'poly' } }], ['eye', { eye: { ...eye, mask: { enabled: true, marginX: 0.22, marginY: 0.24 } } }], ['matrixRow']]) {
      const t = await TT.timedRetry(() => run(kind, (gain += 0.25), params), sliced);
      const r = t.value;
      const errors = h.of('error');
      expect(`${kind}: every slice within 10 ms`, [...t.problems, errors.length > 0 && JSON.stringify(errors.at(-1))], `longest slice ${r.max.toFixed(2)} ms, ${r.slices} slices, ${r.ms.toFixed(0)} ms in all${again(t)}`);
    }
  });
}
