// N7a: Spectrogram mode in the data core's frames and the exports (docs/plotter/notes-N7.md): the first frame waits
// for the view's spectrogram (`specPending`), the core makes it in steps (`specPrep` with its share, then ready), the
// next frame draws it (an image item over the lane, the colour bar beside it) with its summary in the layout; a zoom
// shows the last one stretched while the new view's is made; an export of the same view reuses it at its own size.

import assert from 'node:assert/strict';
import test from 'node:test';
import { viewOfFigure } from '../figureView';
import { PLOTTER_PRESETS } from '../presets';
import { createRecordingCanvas } from '../render/recording';
import { exportDisplayList } from '../scene/export';
import { walkItems } from '../scene/list';
import { TraceResolver } from '../traceResolve';
import type { FigureConfig } from '../types';
import { DataCore, type Surface } from './core';
import { PROTOCOL_VERSION as v, type Reply } from './protocol';
import { setSliceStep } from './sliced';
import { clearSpectrograms, lastSpectrogram } from './specCache';

test('the data core makes the view’s spectrogram in steps and draws it; a zoom shows the last one meanwhile; exports reuse it', async () => {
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
  const figure: FigureConfig = { ...built.figure, mode: 'spectrogram', spectrogram: { window: 'hann', segment: 256, overlap: 0.75, scale: 'dB', fullScale: null, reduce: 'max', palette: 'viridis', range: null } };
  const traces = new TraceResolver().resolve(built.datasets, built.traces, figure.waterfallOffset);
  const tr = traces.find((t) => t.kind === 'analog' && t.config.visible)!;
  clearSpectrograms();
  const was = setSliceStep(256);
  const frames = () => replies.filter((r) => r.type === 'frame') as Array<Extract<Reply, { type: 'frame' }>>;
  const preps = () => replies.filter((r) => r.type === 'specPrep') as Array<Extract<Reply, { type: 'specPrep' }>>;
  try {
    core.handle({ v, type: 'doc', rev: 1, figure, traces: built.traces, isSiteDark: false });
    const frame = (seq: number, view = viewOfFigure(figure)) =>
      core.handle({ v, type: 'frame', seq, docRev: 1, view, size: { w: 900, h: 560 }, dpr: 1, hoveredTraceId: null, cursors: built.cursors });
    frame(1);
    await run();
    assert.equal(frames().length, 1);
    assert.equal(frames()[0].layout.specPending, true, 'the first frame waits for the spectrogram');
    assert.equal(frames()[0].layout.spectrogram, null, 'nothing to show yet');
    const p = preps();
    assert.ok(p.length >= 3 && p.some((x) => !x.ready && x.done > 0 && x.done < 1) && p[p.length - 1].ready, `progress, then ready: ${JSON.stringify(p.slice(0, 4))}`);
    frame(2);
    await run();
    const f2 = frames()[1];
    assert.ok(!f2.layout.specPending, 'the second frame has it');
    const sum = f2.layout.spectrogram!;
    assert.ok(sum && sum.cols > 0 && sum.rows > 0 && sum.cols <= 900 && sum.rows <= 560, `raster ${sum?.cols} × ${sum?.rows}`);
    assert.ok(sum.hi > sum.lo && sum.segment === 256);
    assert.equal(f2.layout.isSpectrogram, true);
    assert.equal(f2.layout.subplots[0].yLeftLabel.startsWith('Frequency'), true);
    // A zoom: the last one is shown while the new view's is made.
    const xd = f2.layout.xDomain;
    frame(3, { ...viewOfFigure(figure), xLim: [xd.min + (xd.max - xd.min) * 0.25, xd.min + (xd.max - xd.min) * 0.5] });
    await run();
    const f3 = frames()[2];
    assert.equal(f3.layout.specPending, true);
    assert.ok(f3.layout.spectrogram, 'the last one, stretched');
    assert.ok(preps()[preps().length - 1].ready);
    assert.ok(core.jobs.maxSliceMs < 50, `slices stay short (${core.jobs.maxSliceMs.toFixed(1)} ms)`);

    // An export of the zoomed view at its own size reuses the kept spectrogram (no new one is made).
    const zoomed: FigureConfig = { ...figure, xLim: [xd.min + (xd.max - xd.min) * 0.25, xd.min + (xd.max - xd.min) * 0.5] };
    const last = lastSpectrogram(tr.config.id);
    const { list } = exportDisplayList(traces, zoomed, built.cursors, 960, false, false);
    assert.equal(lastSpectrogram(tr.config.id), last, 'reused');
    let images = 0;
    for (const it of walkItems(list.items)) if (it.k === 'image') images++;
    assert.equal(images, 2, 'the picture and the colour bar');
  } finally {
    setSliceStep(was);
  }
});
