// The time limits of the data core's jobs on 10M samples (P3b2), run by `npm run test:timing` on a quiet PC and never
// by `npm test` or CI (T2, docs/testing/guide.md): the pyramid's, a Y range's and the stats' slices each within 10 ms.
// What the same jobs do in counted steps (two a slice on a counting clock, cancel within one slice) is in
// worker.test.ts.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { PlotDataset } from '../data/dataset';
import { uniformAxis, type TimeAxis, type Values } from '../data/timeAxis';
import { PLOTTER_PRESETS } from '../presets';
import { createRecordingCanvas } from '../render/recording';
import type { TraceConfig } from '../types';
import { DataCore, type Surface } from './core';
import { timedMessage, timedRetry } from './timingTest';
import { PROTOCOL_VERSION as v, type Reply } from './protocol';

(globalThis as Record<string, unknown>).ImageData ??= class {};

function recordingSurface(width: number, height: number): Surface {
  const c = createRecordingCanvas(width, height, 1);
  return { ctx: c.getContext('2d'), frame: () => ({ width, height }) };
}

/** A core on a fake port: `replies` collects what it posts, `pump` runs its scheduled drains. */
function harness() {
  const replies: Reply[] = [];
  const tasks: Array<() => void> = [];
  const core = new DataCore({ post: (m) => replies.push(m), surface: recordingSurface, schedule: (fn) => tasks.push(fn) });
  const pump = (max = 1e6) => {
    let n = 0;
    while (tasks.length > 0 && n++ < max) tasks.shift()?.();
    return n;
  };
  const of = <T extends Reply['type']>(type: T) => replies.filter((r) => r.type === type) as Array<Extract<Reply, { type: T }>>;
  return { core, replies, tasks, pump, of };
}

const TEMPLATE: TraceConfig = PLOTTER_PRESETS[0].build().traces[0];

function dataset(id: string, axis: TimeAxis, chans: Values[]): PlotDataset {
  return {
    id,
    name: id,
    runLabel: '',
    time: axis,
    xName: 't',
    xUnit: 's',
    channels: chans.map((values, i) => ({ id: `c${i}`, name: `c${i}`, unit: 'V', kind: 'analog' as const, values, precision: values instanceof Float32Array ? ('f32' as const) : ('f64' as const) })),
    warnings: [],
    precisionSetting: 'auto',
    precision: chans[0] instanceof Float32Array ? 'f32' : 'f64',
    maxError: 0,
    source: { format: 'csv' },
  };
}

const BIG = 10_000_000;

function bigCore() {
  const h = harness();
  const values = new Float32Array(BIG);
  for (let i = 0; i < BIG; i++) values[i] = Math.sin(i * 1e-4) + (i % 7) * 1e-3;
  const ds = dataset('big', uniformAxis(0, 1e-8, BIG), [values]);
  h.core.addDataset(ds, 0);
  return { ...h, ds };
}

test('slices stay within 10 ms on 10M samples: the pyramid, a Y range with a transform and the stats', async (t) => {
  // F55: each timed part runs up to three times (timingTest.ts), each run with its work made anew.
  const pyr = await timedRetry(
    () => {
      const b = bigCore();
      b.pump(); // the pyramid, in slices
      return b;
    },
    (b) => [b.core.jobs.maxSliceMs > 10 && `pyramid slice ${b.core.jobs.maxSliceMs.toFixed(2)} ms`]
  );
  assert.deepEqual(pyr.problems, [], timedMessage('pyramid', pyr));
  const { core, pump, of, tasks, ds } = pyr.value;
  const pyramidMax = core.jobs.maxSliceMs;
  const progress = of('progress');
  assert.ok(progress.length >= 9 && progress[progress.length - 1].built === 1, JSON.stringify(progress.slice(-2)));
  assert.ok(of('meta').some((m) => m.meta.channels[0].min !== undefined));
  const trace = { ...TEMPLATE, id: 'tb', datasetId: ds.id, channelId: 'c0', visible: true, yGain: 2, yOffset: 0.5, xOffset: 1e-3 };
  const figure = PLOTTER_PRESETS[0].build().figure;
  let rev = 0;
  let job = 0;
  const results = (id: number) => of('result').filter((m) => m.job === id).length;
  // Y range with a transform: copies and the scan, all in slices (a new gain per run makes the copies again).
  const range = await timedRetry(
    (run) => {
      core.handle({ v, type: 'doc', rev: ++rev, figure, traces: [{ ...trace, yGain: 2 + run / 8 }], isSiteDark: false });
      core.jobs.maxSliceMs = 0;
      const id = ++job;
      core.handle({ v, type: 'analyse', job: id, key: { kind: 'rangeY', traceId: 'tb', dataRev: core.rev(ds.id), range: [0.01, 0.08] } });
      pump();
      assert.equal(results(id), 1);
      return core.jobs.maxSliceMs;
    },
    (ms) => [ms > 10 && `rangeY slice ${ms.toFixed(2)} ms`]
  );
  assert.deepEqual(range.problems, [], timedMessage('rangeY', range));
  // Cancel after the first slice of a stats job (copies are cached now, so give it a new transform).
  core.handle({ v, type: 'doc', rev: ++rev, figure, traces: [{ ...trace, yGain: 3 }], isSiteDark: false });
  const cancelled = ++job;
  core.handle({ v, type: 'analyse', job: cancelled, key: { kind: 'stats', traceId: 'tb', dataRev: core.rev(ds.id), range: null } });
  tasks.shift()?.();
  const steps = core.jobs.steps;
  core.handle({ v, type: 'cancel', job: cancelled });
  pump();
  assert.equal(core.jobs.steps, steps);
  assert.deepEqual(of('cancelled').map((c) => c.job), [cancelled]);
  assert.equal(results(cancelled), 0);
  // The whole stats job: copies and the computation in slices (P3b4; every kind in sliced.test.ts). The first run keeps
  // the cancelled job's transform; a later one gets a new gain.
  const stats = await timedRetry(
    (run) => {
      if (run > 0) core.handle({ v, type: 'doc', rev: ++rev, figure, traces: [{ ...trace, yGain: 3 + run / 8 }], isSiteDark: false });
      core.jobs.maxSliceMs = 0;
      const id = ++job;
      core.handle({ v, type: 'analyse', job: id, key: { kind: 'stats', traceId: 'tb', dataRev: core.rev(ds.id), range: null } });
      pump();
      assert.equal(results(id), 1);
      return core.jobs.maxSliceMs;
    },
    (ms) => [ms > 10 && `stats slice ${ms.toFixed(2)} ms`]
  );
  assert.deepEqual(stats.problems, [], timedMessage('stats', stats));
  t.diagnostic(`slices: pyramid ${pyramidMax.toFixed(2)} ms, rangeY ${range.value.toFixed(2)} ms, stats ${stats.value.toFixed(2)} ms`);
  for (const r of [pyr, range, stats]) if (r.runs > 1) t.diagnostic(r.report);
});
