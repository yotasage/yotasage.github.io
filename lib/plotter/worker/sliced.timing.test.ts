// The time limits of the data worker's sliced analysis (P3b4), run by `npm run test:timing` on a quiet PC and never
// by `npm test` or CI (T2, docs/testing/guide.md): every analysis job on 10M samples yields at least every 10 ms, and
// a hover sent during a running job is answered within 16 ms (a fake port with timestamps). What the same jobs do in
// counted steps on a counting clock (two steps a slice, the hover before the job's next step) is in sliced.test.ts.

import assert from 'node:assert/strict';
import test from 'node:test';
import type { PlotDataset } from '../data/dataset';
import { uniformAxis, type Values } from '../data/timeAxis';
import { viewOfFigure } from '../figureView';
import { PLOTTER_PRESETS } from '../presets';
import { createRecordingCanvas } from '../render/recording';
import type { EyeConfig, TraceConfig } from '../types';
import { DataCore } from './core';
import { PROTOCOL_VERSION as v, type AnalysisKey, type Reply } from './protocol';
import { timedMessage, timedRetry } from './timingTest';

(globalThis as Record<string, unknown>).ImageData ??= class {};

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
