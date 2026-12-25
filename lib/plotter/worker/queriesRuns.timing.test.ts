// BL234: the time of a pointer move over a family of runs (the snap, the hit test and the hover's sample, as the core
// answers one `hover`). 2000 shown runs of 2000 samples (4M samples): each run is searched by halving and read in a
// short window, so a move stays far inside a frame. Run by `npm run test:timing` only (docs/testing/notes-T2.md).
import assert from 'node:assert/strict';
import test from 'node:test';
import type { SweepInfo } from '../../waveforms/spiceSweep';
import { IDENTITY_TRANSFORM } from '../data/draw';
import { detectTimeAxis } from '../data/timeAxis';
import { computePlotLayout } from '../layout';
import { renderFixtures } from '../render/renderFixtures';
import { makeTrace } from '../traceData';
import type { TraceConfig } from '../types';
import { hitTestTrace, sampleAllVisibleAtX, snapPointToTrace } from './queries';

test('a pointer move over 2000 runs of 2000 samples is answered within 8 ms (median of 60 moves after 60 to warm up)', () => {
  const R = 2000;
  const PER = 2000;
  const x = new Float64Array(R * PER);
  const y = new Float64Array(R * PER);
  const runs: SweepInfo['runs'] = [];
  for (let k = 0; k < R; k++) {
    for (let i = 0; i < PER; i++) {
      x[k * PER + i] = Math.pow(i / (PER - 1), 1 + (k % 7) * 0.05);
      y[k * PER + i] = k / R + Math.sin(i / 200 + k);
    }
    runs.push({ start: k * PER, count: PER, label: `r=${k}`, values: [k] });
  }
  const cfg: TraceConfig = { id: 'fam', datasetId: 'ds', channelId: 'ch', label: 'V(out)', unit: 'V', visible: true, color: '#d55e00', lineWidth: 2, lineStyle: 'solid', marker: 'none', markerSize: 4, opacity: 1, yAxis: 'left', subplot: 0 };
  const tr = makeTrace(cfg, detectTimeAxis(x), y, IDENTITY_TRANSFORM, 'analog', undefined, 'fam', { params: ['r'], runs, from: 'log' });
  const figure = { ...renderFixtures().find((f) => f.name === 'line')!.figure, xLim: [0, 1] as [number, number], yLeftLim: [-1, 2] as [number, number], markers: [], annotations: [] };
  const layout = computePlotLayout([tr], figure, 900, 560);
  const sub = layout.subplots[0];
  const move = (i: number) => {
    const px = sub.x + ((i * 37) % 100) * (sub.width / 100);
    const py = sub.y + ((i * 53) % 100) * (sub.height / 100);
    const t0 = performance.now();
    sampleAllVisibleAtX([tr], 0.5, { py, layout });
    snapPointToTrace(px, py, layout, 'closest', null);
    hitTestTrace(px, py, layout);
    return performance.now() - t0;
  };
  // The runs' views are made at the first move, and the first moves run before the engine has compiled the loops
  // (about 10 to 20 ms each on this family): 60 moves first, then the 60 that are timed.
  for (let i = 0; i < 60; i++) move(i);
  const times = Array.from({ length: 60 }, (_, i) => move(i + 60)).sort((a, b) => a - b);
  const median = times[30];
  console.log(`a pointer move over ${R} runs: median ${median.toFixed(2)} ms, worst ${times[59].toFixed(2)} ms`);
  assert.ok(median < 8, `median ${median.toFixed(2)} ms`);
});
