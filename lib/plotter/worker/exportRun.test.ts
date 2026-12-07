// Step E2d of docs/plotter/plan.md: the data core's exports as sliced jobs. On 10M samples × 4 channels every step
// of an SVG, PDF, TikZ or matplotlib export ends within the slice budget and a hover sent meanwhile is answered in
// time; CSV and the ZIP bundle stream their rows in steps (1M samples here: the row step does not depend on the
// length); the results equal the one-go exporters. PNG and the preview need a canvas (the harness's perf run).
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
  const c = new DataCore({
    post: (m) => replies.push(m),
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
  return { core: c, replies, tasks, figure, cursors: built.cursors, resolved };
}

/** Runs one export through the core with a hover every 5 drains; the longest slice and the slowest hover. */
async function run(h: ReturnType<typeof core>, format: ExportFormat, job: number, opts: object = {}) {
  const { core: c, replies, tasks, figure, cursors } = h;
  const view = viewOfFigure(figure);
  c.jobs.maxSliceMs = 0;
  const slices0 = c.jobs.slices;
  c.handle({ v, type: 'export', job, format, figure, view, cursors, opts: { isSiteDark: false, transparentBg: false, ...opts } });
  let worstHover = 0;
  const drainMs: number[] = [];
  let drains = 0;
  let seq = 1000 * job;
  const t0 = performance.now();
  for (let guard = 0; guard < 1e6; guard++) {
    const out = replies.find((m) => (m.type === 'exported' || m.type === 'error') && m.job === job);
    if (out) {
      if (out.type !== 'exported') assert.fail(JSON.stringify(out).slice(0, 300));
      drainMs.sort((a, b) => a - b);
      const p99 = drainMs.length ? drainMs[Math.min(drainMs.length - 1, Math.floor(drainMs.length * 0.99))] : 0;
      return { out: out as Extract<Reply, { type: 'exported' }>, maxSlice: c.jobs.maxSliceMs, p99, worstHover, slices: c.jobs.slices - slices0, ms: performance.now() - t0 };
    }
    if (tasks.length === 0) {
      await new Promise((r) => setTimeout(r, 0)); // a parked step (pdf-lib's load, save)
      continue;
    }
    const sent = performance.now();
    tasks.shift()?.();
    drainMs.push(performance.now() - sent);
    if (++drains % 5 !== 0 || !c.jobs.busy) continue;
    const s = ++seq;
    c.handle({ v, type: 'hover', seq: s, px: 100 + (s % 500), py: 200, snapMode: 'closest', selectedTraceId: null, want: { samples: true, snap: true, hit: true } });
    while (tasks.length > 0 && !replies.some((m) => m.type === 'hover' && m.seq === s)) tasks.shift()?.();
    worstHover = Math.max(worstHover, performance.now() - sent);
  }
  throw new Error(`${format}: no reply`);
}

test('exports on 10M samples × 4 run as sliced jobs: 99 % of slices within 12 ms, hover answered meanwhile, same results', async (t) => {
  const h = core(10_000_000);
  const lines: string[] = [];
  let job = 1;
  // The first PDF of a thread loads pdf-lib (in Node the import evaluates inside the step; in the browser it is a
  // chunk of its own) and its standard fonts' metrics: reported, not judged.
  const cold = await run(h, 'pdf', ++job, { widthPt: 720 });
  lines.push(`pdf (cold): longest slice ${cold.maxSlice.toFixed(2)} ms, ${cold.slices} slices, ${cold.ms.toFixed(0)} ms`);
  for (const [format, opts] of [
    ['svg', { widthPx: 1280 }],
    ['pdf', { widthPt: 720 }],
    ['tikz', {}],
    ['python', {}],
  ] as Array<[ExportFormat, object]>) {
    const r = await run(h, format, ++job, opts);
    lines.push(`${format}: longest slice ${r.maxSlice.toFixed(2)} ms (p99 ${r.p99.toFixed(2)}), worst hover ${r.worstHover.toFixed(2)} ms, ${r.slices} slices, ${r.ms.toFixed(0)} ms`);
    // Steps are a few ms, but the figure and its list are one step (up to about 8 ms on 4 × 10M samples), and a
    // garbage collection of the string-heavy writers (or a busy machine: npm test runs the files in parallel) can
    // land in a slice, so a long job's 99 % of drains are judged against 12 ms and its longest against a long task's
    // 50 ms; a short job (under 100 slices: SVG, PDF and code take tens of ms) has every slice within a frame's 16 ms.
    assert.ok(r.slices >= 100 ? r.p99 <= 12 && r.maxSlice <= 50 : r.maxSlice <= 16, `${format}: slices p99 ${r.p99.toFixed(2)}, longest ${r.maxSlice.toFixed(2)} ms`);
    assert.ok(r.worstHover <= 50, `${format}: hover after ${r.worstHover.toFixed(2)} ms`);
    if (format === 'svg') assert.equal(r.out.text, exportPlotSvg(h.resolved, h.figure, h.cursors, 1280, false, false));
    if (format === 'tikz') assert.equal(r.out.text, exportPlotTikz(h.resolved, h.figure, h.cursors));
    if (format === 'python') assert.equal(r.out.text, generateMatplotlibCode(h.resolved, h.figure, h.cursors));
    if (format === 'pdf') assert.equal(new TextDecoder('latin1').decode(r.out.bytes?.subarray(0, 5)), '%PDF-');
  }
  const small = core(1_000_000);
  for (const format of ['csv', 'zip'] as ExportFormat[]) {
    const r = await run(small, format, ++job, { name: 'big run' });
    lines.push(`${format} (1M): longest slice ${r.maxSlice.toFixed(2)} ms (p99 ${r.p99.toFixed(2)}), worst hover ${r.worstHover.toFixed(2)} ms, ${r.slices} slices, ${r.ms.toFixed(0)} ms`);
    // Steps are a few ms, but the figure and its list are one step (up to about 8 ms on 4 × 10M samples), and a
    // garbage collection of the string-heavy writers (or a busy machine: npm test runs the files in parallel) can
    // land in a slice, so a long job's 99 % of drains are judged against 12 ms and its longest against a long task's
    // 50 ms; a short job (under 100 slices: SVG, PDF and code take tens of ms) has every slice within a frame's 16 ms.
    assert.ok(r.slices >= 100 ? r.p99 <= 12 && r.maxSlice <= 50 : r.maxSlice <= 16, `${format}: slices p99 ${r.p99.toFixed(2)}, longest ${r.maxSlice.toFixed(2)} ms`);
    assert.ok(r.worstHover <= 50, `${format}: hover after ${r.worstHover.toFixed(2)} ms`);
    if (format === 'csv') assert.equal(r.out.text, exportTracesDelimited(small.resolved, ',', false));
    if (format === 'zip') {
      const files = unzipSync(r.out.bytes as Uint8Array);
      assert.deepEqual(Object.keys(files).sort(), ['big_run.py', 'big_run.svg', 'big_run_data.csv']);
      assert.equal(strFromU8(files['big_run_data.csv']), exportTracesDelimited(small.resolved, ',', true));
    }
  }
  for (const l of lines) t.diagnostic(l);
});
