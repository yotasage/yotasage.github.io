// The time limit of the eye's fold in the data core (O2e), run by `npm run test:timing` on a quiet PC and never by
// `npm test` or CI (T2, docs/testing/guide.md): with the frame and the dock's eye job asking together, no slice of the
// fold, the picture or the job takes 50 ms (a long task). What they do in counted steps is in eyeFold.test.ts.
import assert from 'node:assert/strict';
import test from 'node:test';
import { PLOTTER_PRESETS } from '../presets';
import { createRecordingCanvas } from '../render/recording';
import { TraceResolver } from '../traceResolve';
import type { FigureConfig } from '../types';
import { viewOfFigure } from '../figureView';
import { DataCore, type Surface } from './core';
import { clearEyeFolds } from './eyeFold';
import { PROTOCOL_VERSION as v, type Reply } from './protocol';
import { setSliceStep } from './sliced';

(globalThis as Record<string, unknown>).ImageData ??= class {};

test('the data core folds for its frame and the eye job together with every slice under 50 ms', async () => {
  const preset = PLOTTER_PRESETS.find((p) => p.id === 'serdes-eye')!;
  const built = preset.build();
  const replies: Reply[] = [];
  const tasks: Array<() => void> = [];
  const surface = (width: number, height: number): Surface => {
    const c = createRecordingCanvas(width, height, 1);
    return { ctx: c.getContext('2d'), frame: () => ({ width, height }) };
  };
  const core = new DataCore({ post: (m) => replies.push(m), surface, schedule: (fn) => tasks.push(fn) });
  const run = async () => {
    for (let round = 0; round < 10000; round++) {
      while (tasks.length > 0) tasks.shift()?.();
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
    core.handle({ v, type: 'doc', rev: 1, figure, traces: built.traces, isSiteDark: false });
    core.handle({ v, type: 'frame', seq: 1, docRev: 1, view: viewOfFigure(figure), size: { w: 900, h: 560 }, dpr: 1, hoveredTraceId: null, cursors: built.cursors });
    core.handle({ v, type: 'analyse', job: 5, key: { kind: 'eye', traceId: tr.config.id, dataRev: core.rev(tr.config.datasetId), range: null, params: { eye: figure.eye } } });
    await run();
    assert.ok(replies.some((r) => r.type === 'result' && r.job === 5), 'the eye job answered');
    core.handle({ v, type: 'frame', seq: 2, docRev: 1, view: viewOfFigure(figure), size: { w: 900, h: 560 }, dpr: 1, hoveredTraceId: null, cursors: built.cursors });
    await run();
    assert.equal(replies.filter((r) => r.type === 'frame').length, 2);
    assert.ok(core.jobs.maxSliceMs < 50, `slices stay short (${core.jobs.maxSliceMs.toFixed(1)} ms)`);
  } finally {
    setSliceStep(was);
  }
});
