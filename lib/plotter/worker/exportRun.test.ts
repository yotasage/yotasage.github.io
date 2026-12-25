// Step E2d of docs/plotter/plan.md: the data core's exports as sliced jobs, in counted steps (T2: the limits in ms, on
// 10M samples × 4 channels, are in exportRun.timing.test.ts, which `npm run test:timing` runs). On 250k samples × 4 an
// SVG, PDF, TikZ, matplotlib, CSV or ZIP export runs as a job of many steps, at most two a slice on a clock that counts
// its own reads, and a hover sent meanwhile is answered before the job's next step; the results equal the one-go
// exporters. PNG and the preview need a canvas (the harness's perf run).
import assert from 'node:assert/strict';
import test from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import type { PlotDataset } from '../data/dataset';
import { uniformAxis } from '../data/timeAxis';
import { exportTracesDelimited } from '../exporters';
import { exportPlotTikz, generateMatplotlibCode } from '../exportCode';
import { exportPlotSvg } from '../exportSvg';
import { viewOfFigure } from '../figureView';
import { PLOTTER_PRESETS } from '../presets';
import { createRecordingCanvas } from '../render/recording';
import { TraceResolver } from '../traceResolve';
import type { FigureConfig, TraceConfig } from '../types';
import { DataCore } from './core';
import { PROTOCOL_VERSION as v, type ExportFormat, type Reply } from './protocol';

const TEMPLATE: TraceConfig = PLOTTER_PRESETS[0].build().traces[0];

function bigDataset(n: number): PlotDataset {
  const chan = (c: number) => {
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = Math.sin(i * (1e-4 + c * 3e-5)) + (i % 7) * 1e-3;
    return out;
  };
  return {
    id: `big${n}`,
    name: 'big',
    runLabel: '',
    time: uniformAxis(0, 1e-8, n),
    xName: 't',
    xUnit: 's',
    channels: [0, 1, 2, 3].map((c) => ({ id: `c${c}`, name: `c${c}`, unit: 'V', kind: 'analog' as const, values: chan(c), precision: 'f32' as const })),
    warnings: [],
    precisionSetting: 'auto',
    precision: 'f32',
    maxError: 0,
    source: { format: 'wav' },
  };
}

function core(n: number) {
  const replies: Reply[] = [];
  const tasks: Array<() => void> = [];
  /** The job queue's steps when each hover reply was posted, by its seq. */
  const hoverAt = new Map<number, number>();
  // The clock moves by 1 at every read: a step lasts 1 (2 when the step reads the clock itself), so the queue (budget
  // 6, reserve 3) ends a slice after two steps at most, whatever the machine's speed or load.
  let tick = 0;
  const c: DataCore = new DataCore({
    now: () => tick++,
    post: (m) => {
      replies.push(m);
      if (m.type === 'hover') hoverAt.set(m.seq, c.jobs.steps);
    },
    surface: (w, h) => {
      const r = createRecordingCanvas(w, h, 1);
      return { ctx: r.getContext('2d'), frame: () => ({ width: w, height: h }) };
    },
    schedule: (fn) => tasks.push(fn),
  });
  const pump = () => {
    let k = 0;
    while (tasks.length > 0 && k++ < 1e7) tasks.shift()?.();
  };
  const ds = bigDataset(n);
  c.addDataset(ds, 0);
  pump();
  const built = PLOTTER_PRESETS[0].build();
  const figure: FigureConfig = { ...built.figure, title: 'Sliced', xLim: null };
  const traces = [0, 1, 2, 3].map((i) => ({ ...TEMPLATE, id: `t${i}`, datasetId: ds.id, channelId: `c${i}`, label: `CH${i + 1}`, visible: true, color: ['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728'][i], yGain: 1 + i, yOffset: 0.1 * i, xOffset: 0 }));
  c.handle({ v, type: 'doc', rev: 1, figure, traces, isSiteDark: false });
  c.handle({ v, type: 'frame', seq: 1, docRev: 1, view: viewOfFigure(figure), size: { w: 800, h: 500 }, dpr: 1, hoveredTraceId: null });
  pump();
  const resolved = new TraceResolver().resolve([ds], traces, figure.waterfallOffset);
  return { core: c, replies, tasks, hoverAt, figure, cursors: built.cursors, resolved };
}

/** Runs one export through the core with a hover every 5 drains; the steps, the slices and the most steps in one. */
async function run(h: ReturnType<typeof core>, format: ExportFormat, job: number, opts: object = {}) {
  const { core: c, replies, tasks, hoverAt, figure, cursors } = h;
  const view = viewOfFigure(figure);
  const slices0 = c.jobs.slices;
  const steps0 = c.jobs.steps;
  c.handle({ v, type: 'export', job, format, figure, view, cursors, opts: { isSiteDark: false, transparentBg: false, ...opts } });
  let longest = 0;
  let hovers = 0;
  let drains = 0;
  let seq = 1000 * job;
  const drain = () => {
    const before = c.jobs.steps;
    tasks.shift()?.();
    longest = Math.max(longest, c.jobs.steps - before);
  };
  for (let guard = 0; guard < 1e6; guard++) {
    const out = replies.find((m) => (m.type === 'exported' || m.type === 'error') && m.job === job);
    if (out) {
      if (out.type !== 'exported') assert.fail(JSON.stringify(out).slice(0, 300));
      return { out: out as Extract<Reply, { type: 'exported' }>, longest, hovers, slices: c.jobs.slices - slices0, steps: c.jobs.steps - steps0 };
    }
    if (tasks.length === 0) {
      await new Promise((r) => setTimeout(r, 0)); // a parked step (pdf-lib's load, save)
      continue;
    }
    drain();
    if (++drains % 5 !== 0 || !c.jobs.busy) continue;
    // A hover posted between two slices: the next drain answers it, and only then runs the job's next slice.
    const s = ++seq;
    const sentAt = c.jobs.steps;
    c.handle({ v, type: 'hover', seq: s, px: 100 + (s % 500), py: 200, snapMode: 'closest', selectedTraceId: null, want: { samples: true, snap: true, hit: true } });
    drain();
    assert.equal(hoverAt.get(s), sentAt, `${format}: hover ${s} was answered after ${(hoverAt.get(s) ?? NaN) - sentAt} more steps of the job`);
    hovers++;
  }
  throw new Error(`${format}: no reply`);
}

/** Each format with the fewest steps its export of the 250k samples × 4 may take: three quarters of the count on 2026-12-23 (beside it). */
const FORMATS: Array<[ExportFormat, object, number]> = [
  ['svg', { widthPx: 1280 }, 39], // 52
  ['pdf', { widthPt: 720 }, 47], // 63
  ['tikz', {}, 1], // 1: the code is written in one step, whatever the length
  ['python', {}, 1], // 1
  ['csv', { name: 'big run' }, 92], // 123
  ['zip', { name: 'big run' }, 684], // 913
];

test('exports on 250k samples × 4 run as jobs of counted steps, at most two a slice, a hover answered meanwhile, same results', async (tt) => {
  const h = core(250_000);
  const lines: string[] = [];
  let job = 1;
  for (const [format, opts, fewest] of FORMATS) {
    const r = await run(h, format, ++job, opts);
    lines.push(`${format}: ${r.steps} steps in ${r.slices} slices, ${r.hovers} hovers`);
    assert.ok(r.longest >= 1 && r.longest <= 2, `${format}: the longest slice ran ${r.longest} steps`);
    assert.ok(r.steps >= fewest, `${format}: ${r.steps} steps, under its ${fewest}: a step now does more of the work`);
    assert.ok(r.slices >= Math.ceil(r.steps / 2), `${format}: ${r.steps} steps in ${r.slices} slices`);
    if (format === 'svg') assert.equal(r.out.text, exportPlotSvg(h.resolved, h.figure, h.cursors, 1280, false, false));
    if (format === 'tikz') assert.equal(r.out.text, exportPlotTikz(h.resolved, h.figure, h.cursors));
    if (format === 'python') assert.equal(r.out.text, generateMatplotlibCode(h.resolved, h.figure, h.cursors));
    if (format === 'pdf') assert.equal(new TextDecoder('latin1').decode(r.out.bytes?.subarray(0, 5)), '%PDF-');
    if (format === 'csv') {
      assert.equal(r.out.text, exportTracesDelimited(h.resolved, ',', false));
      assert.ok(r.hovers >= 1, 'csv: no hover was sent while the rows were written');
    }
    if (format === 'zip') {
      const files = unzipSync(r.out.bytes as Uint8Array);
      assert.deepEqual(Object.keys(files).sort(), ['big_run.py', 'big_run.svg', 'big_run_data.csv']);
      assert.equal(strFromU8(files['big_run_data.csv']), exportTracesDelimited(h.resolved, ',', true));
      assert.ok(r.hovers >= 1, 'zip: no hover was sent while the rows were written');
    }
  }
  for (const l of lines) tt.diagnostic(l);
});
