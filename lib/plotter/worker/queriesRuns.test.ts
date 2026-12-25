// BL234 (N2b): the pointer queries on a family of runs read the run whose line is nearest, each run on its own as it
// is drawn: the snap in both modes, the trace hit test and the hover's sample at X. Before, they searched the whole
// record, whose X goes back at every run start, so they read a run the pointer was not on or a value between two runs.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { SweepInfo } from '../../waveforms/spiceSweep';
import { IDENTITY_TRANSFORM } from '../data/draw';
import { detectTimeAxis } from '../data/timeAxis';
import { computePlotLayout } from '../layout';
import { figureXToPx, mapValueToPx } from '../layoutMap';
import { renderFixtures } from '../render/renderFixtures';
import { makeTrace } from '../traceData';
import type { ResolvedTrace, TraceConfig } from '../types';
import { hitTestTrace, runTraces, runWindow, sampleAllVisibleAtX, snapPointToTrace } from './queries';

const PER = 400;
/** Run k's value at x: sines of different amplitudes that cross each other, so the runs overlap in the plot. */
const level = (k: number, x: number) => (k + 1) * Math.sin(2 * Math.PI * x) + 0.3 * k;

/** Three runs of 400 samples over X 0…1, each on a grid of its own (run k's X is i/399 to the power 1 + 0.2k). */
function family(hidden: number[] = []): ResolvedTrace {
  const x = new Float64Array(3 * PER);
  const y = new Float64Array(3 * PER);
  const runs: SweepInfo['runs'] = [];
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i < PER; i++) {
      x[k * PER + i] = Math.pow(i / (PER - 1), 1 + 0.2 * k);
      y[k * PER + i] = level(k, x[k * PER + i]);
    }
    runs.push({ start: k * PER, count: PER, label: `r=${k}`, values: [k] });
  }
  const cfg: TraceConfig = {
    id: 'fam', datasetId: 'ds', channelId: 'ch', label: 'V(out)', unit: 'V', visible: true, color: '#d55e00', lineWidth: 2,
    lineStyle: 'solid', marker: 'none', markerSize: 4, opacity: 1, yAxis: 'left', subplot: 0, ...(hidden.length ? { sweepView: { hidden } } : {}),
  };
  return makeTrace(cfg, detectTimeAxis(x), y, IDENTITY_TRANSFORM, 'analog', undefined, 'fam', { params: ['r'], runs, from: 'log' });
}

function scene(tr: ResolvedTrace) {
  const figure = { ...renderFixtures().find((f) => f.name === 'line')!.figure, xLim: null, yLeftLim: null, markers: [], annotations: [] };
  const layout = computePlotLayout([tr], figure, 900, 560);
  const sub = layout.subplots[0];
  const at = (x: number, y: number) => ({ px: figureXToPx(x, layout.xDomain, sub), py: mapValueToPx(y, sub.yLeft, sub.y, sub.height, true) });
  return { layout, sub, at };
}

/** The sample of run k nearest to x. */
function sampleOf(tr: ResolvedTrace, k: number, x: number): { x: number; y: number } {
  let best = 0;
  for (let i = 1; i < PER; i++) if (Math.abs(tr.x[k * PER + i] - x) < Math.abs(tr.x[k * PER + best] - x)) best = i;
  return { x: tr.x[k * PER + best], y: tr.y[k * PER + best] };
}

test('the snap reads the sample of the run under the pointer, in both modes, at every run and place', () => {
  const tr = family();
  const { layout, at } = scene(tr);
  for (const mode of ['closest', 'selected'] as const) {
    for (let k = 0; k < 3; k++) {
      for (const x of [0.07, 0.2, 0.31, 0.6, 0.83]) {
        // One pixel off the run's line, towards no other run in particular.
        const want = sampleOf(tr, k, x);
        const p = at(want.x, want.y);
        const got = snapPointToTrace(p.px + 0.4, p.py + 0.4, layout, mode, 'fam');
        assert.ok(got && got.traceId === 'fam', `${mode} run ${k} at ${x}: a snap`);
        assert.ok(Math.abs(got.x - want.x) < 1e-12 && Math.abs(got.y - want.y) < 1e-12, `${mode} run ${k} at ${x}: read (${got.x}, ${got.y}), the run's sample is (${want.x}, ${want.y})`);
      }
    }
  }
});

test('two overlapping runs: the pointer nearer the second reads the second, and a hidden run is not read', () => {
  const tr = family();
  const { layout, at } = scene(tr);
  // At x = 0.1 run 1 is above run 0; a pointer a third of the way down from run 1 to run 0 is nearer run 1.
  const s0 = sampleOf(tr, 0, 0.1);
  const s1 = sampleOf(tr, 1, 0.1);
  const p = at(0.1, s1.y + (s0.y - s1.y) / 3);
  const got = snapPointToTrace(p.px, p.py, layout, 'closest', null)!;
  assert.ok(Math.abs(got.y - level(1, got.x)) < 1e-9, `read ${got.y} at ${got.x}: on run 1's line`);
  // The hover's value at X is that run's too (interpolated within the run), not one between two runs.
  const hud = sampleAllVisibleAtX([tr], got.x, { py: p.py, layout });
  assert.ok(Math.abs(hud[0].y - level(1, got.x)) < 1e-4, `the hover reads ${hud[0].y}, run 1 has ${level(1, got.x)}`);
  // With run 1 hidden the same pointer reads a shown run.
  const less = family([1]);
  const l2 = scene(less);
  const p2 = l2.at(0.1, s1.y);
  const g2 = snapPointToTrace(p2.px, p2.py, l2.layout, 'closest', null)!;
  assert.ok(Math.abs(g2.y - level(1, g2.x)) > 1e-3, 'not the hidden run');
  assert.ok([0, 2].some((k) => Math.abs(g2.y - level(k, g2.x)) < 1e-9), 'a shown run\'s sample');
});

test('the trace hit test finds every run\'s line and nothing between two runs', () => {
  const tr = family();
  const { layout, at } = scene(tr);
  for (let k = 0; k < 3; k++) {
    for (const x of [0.12, 0.4, 0.77]) {
      const p = at(x, level(k, x));
      const hit = hitTestTrace(p.px, p.py, layout);
      assert.ok(hit && hit.distPx < 1.5, `run ${k} at ${x}: ${hit ? hit.distPx.toFixed(2) : 'no hit'} px`);
    }
  }
  // Half way between run 1 and run 2 at their widest gap (x = 0.25: 2.3 and 3.6): far from every line.
  const mid = at(0.25, (level(1, 0.25) + level(2, 0.25)) / 2);
  const gap = Math.abs(at(0.25, level(1, 0.25)).py - mid.py);
  assert.ok(gap > 20, `the fixture: ${gap.toFixed(0)} px between the lines`);
  assert.equal(hitTestTrace(mid.px, mid.py, layout), null);
});

test('the window searched in each run shrinks with the number of runs: about 4096 samples a pointer move in all, never under 2 a side', () => {
  assert.deepEqual([1, 3, 85, 86, 200, 2000, 100_000].map((r) => runWindow(48, r)), [48, 48, 48, 47, 20, 2, 2]);
  assert.deepEqual([3, 227, 228, 5000].map((r) => runWindow(18, r)), [18, 18, 17, 2]);
  // The runs of a trace are made once and kept: a pointer move makes no trace.
  const tr = family([1]);
  assert.equal(runTraces(tr), runTraces(tr));
  assert.equal(runTraces(tr)!.length, 2);
  assert.equal(runTraces(renderFixtures().find((f) => f.name === 'line')!.traces[0]), null, 'a trace that is no family is read as before');
});
