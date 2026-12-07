// npm run check, section "align" (N4a, docs/plotter/notes-N4.md): aligning two captures, end to end through the data
// core. A pulse train with irregular pulses and a copy delayed by a known fractional delay at 2.5 × the rate are opened
// with the page's defaults (`ingestWithDefaults`), both alignments asked of the core (`analyse` `alignXcorr` and
// `alignEdge`, as the page will), the returned X offset applied, the cross-correlation asked again (≈ 0 left), then
// the difference A − B kept as a formula channel on the reference's grid and xcorr(A, B) kept as a dataset of its own
// (`store.axisDatasetId`, X = lag). Then the cross-correlation over a 1M-sample view of two 10M-sample traces and the
// edge alignment over the whole 10M record: the time and the longest step.

import * as importedCore from '../../../lib/plotter/worker/core.ts';
import * as importedAnalysis from '../../../lib/plotter/worker/analysis.ts';
import * as importedTrace from '../../../lib/plotter/traceData.ts';
import * as importedAxis from '../../../lib/plotter/data/timeAxis.ts';
import * as importedDefaults from '../../../lib/plotter/defaults.ts';
import * as importedPresets from '../../../lib/plotter/presets.ts';
import * as importedShell from '../../../lib/plotter/data/shell.ts';
import * as importedRec from '../../../lib/plotter/render/recording.ts';
import * as importedTiming from '../../../lib/plotter/worker/timingTest.ts';
import { expect, guard, note, rng, section } from './lib.mjs';

const unwrap = (m) => m.default ?? m;
const C = unwrap(importedCore);
const An = unwrap(importedAnalysis);
const TD = unwrap(importedTrace);
const AX = unwrap(importedAxis);
const Df = unwrap(importedDefaults);
const Pr = unwrap(importedPresets);
const Sh = unwrap(importedShell);
const R = unwrap(importedRec);
const TT = unwrap(importedTiming);
const v = 1;

globalThis.ImageData ??= class {};

function core() {
  const replies = [];
  const tasks = [];
  const surface = (width, height) => {
    const c = R.createRecordingCanvas(width, height, 1);
    return { ctx: c.getContext('2d'), frame: () => ({ width, height, ops: c.ops }) };
  };
  const c = new C.DataCore({ post: (m) => replies.push(m), surface, schedule: (fn) => tasks.push(fn) });
  const pump = () => { let n = 0; while (tasks.length > 0 && n++ < 1e7) tasks.shift()(); };
  return { core: c, replies, pump };
}

/** Edges of a pulse train with irregular widths and gaps (60–360 samples), from sample 200 to `span`. */
function pulseEdges(seed, span) {
  const r = rng(seed);
  const e = [];
  for (let t = 200; t < span; t += 60 + Math.floor(r() * 300)) e.push(t);
  return Float64Array.from(e);
}

/**
 * Samples of the pulse train at t = (i·dt − delay) reference samples, i < n: 0 and 1 with linear edges 6 samples
 * wide, plus noise of RMS `noise` (uniform). One pass with a pointer over the edges.
 */
function pulseSamples(edges, n, dt, delay, noise, seed) {
  const r = rng(seed);
  const amp = noise * Math.sqrt(12);
  const y = new Float32Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = i * dt - delay;
    while (j < edges.length && edges[j] <= t) j++;
    const base = j & 1;
    let val = base;
    if (j > 0 && t - edges[j - 1] < 3) val = 1 - base + (2 * base - 1) * (0.5 + (t - edges[j - 1]) / 6);
    else if (j < edges.length && edges[j] - t < 3) val = base + (1 - 2 * base) * (0.5 - (edges[j] - t) / 6);
    y[i] = val + amp * (r() - 0.5);
  }
  return y;
}

function dataset(id, name, dt, values) {
  return {
    id, name, runLabel: name, time: AX.uniformAxis(0, dt, values.length), xName: 'Time', xUnit: 's',
    channels: [{ id: `${id}-c`, name, unit: 'V', kind: 'analog', values, precision: 'f32' }],
    warnings: [], precisionSetting: 'auto', precision: 'f32', maxError: 0, source: { format: 'csv' },
  };
}

async function waitFor(h, job) {
  for (let k = 0; k < 200000 && !h.replies.some((r) => (r.type === 'result' || r.type === 'error') && r.job === job); k++) h.pump();
  const r = h.replies.find((x) => (x.type === 'result' || x.type === 'error') && x.job === job);
  if (!r || r.type === 'error') throw new Error(`job ${job}: ${JSON.stringify(r ?? 'no reply')}`);
  return r.value;
}

const DT = 1e-9;
const DELAY = 41.77;

async function endToEnd() {
  const p = [];
  const edges = pulseEdges(13, 20000);
  const ref = dataset('ref', 'ref', DT, pulseSamples(edges, 20000, 1, 0, 0.02, 1));
  const late = dataset('late', 'late', 0.4 * DT, pulseSamples(edges, 50000, 0.4, DELAY, 0.02, 2));
  const opened = Df.ingestWithDefaults({ existingDatasets: [], existingTraces: [], incoming: [Sh.shellOf(ref), Sh.shellOf(late)], figure: Pr.createBaseFigure(), replace: true, palette: ['#0072b2', '#e69f00'] });
  const h = core();
  h.core.addDataset(ref, 0);
  h.core.addDataset(late, 0);
  h.pump();
  let traces = opened.traces;
  const tRef = traces.find((t) => t.datasetId === 'ref');
  const tLate = traces.find((t) => t.datasetId === 'late');
  if (!tRef || !tLate) return { p: ['the defaults made no trace per dataset'], info: '' };
  const doc = (rev) => { h.core.handle({ v, type: 'doc', rev, figure: opened.figure, traces, isSiteDark: false }); h.pump(); };
  doc(1);
  const ask = async (job, kind, params) => {
    h.core.handle({ v, type: 'analyse', job, key: { kind, traceId: tLate.id, refTraceId: tRef.id, dataRev: h.core.rev('late'), range: null, params } });
    return waitFor(h, job);
  };
  const want = -DELAY * DT;
  const x = await ask(2, 'alignXcorr');
  const e = await ask(3, 'alignEdge', { align: { edge: 'rising', threshold: { kind: 'auto' } } });
  const errX = (x.shift - want) / DT;
  const errE = (e.shift - want) / DT;
  if (!(Math.abs(errX) <= 0.1)) p.push(`xcorr shift error ${errX} samples`);
  if (!(Math.abs(errE) <= 0.5)) p.push(`edge shift error ${errE} samples`);
  if (x.xOffset !== x.shift) p.push(`xOffset ${x.xOffset} is not 0 + shift`);
  // Apply it (as the page's undoable X offset), then ask again: nothing left to shift.
  traces = traces.map((t) => (t.id === tLate.id ? { ...t, xOffset: x.xOffset } : t));
  doc(2);
  const again = await ask(4, 'alignXcorr');
  if (!(Math.abs(again.shift / DT) <= 0.05)) p.push(`after the alignment the correlation still shifts ${again.shift / DT} samples`);
  // The difference on the reference's grid, and xcorr as a dataset of its own.
  h.core.handle({ v, type: 'formula', job: 5, expression: `"${tRef.label}" - "${tLate.label}"`, datasetId: 'ref', datasetIds: ['ref', 'late'], store: { channelId: 'diff', name: 'diff', unit: 'V' }, gridOffset: 0 });
  await waitFor(h, 5);
  const diff = h.core.dataset('ref').channels.find((c) => c.id === 'diff').values;
  let ss = 0;
  for (let i = 1000; i < 19000; i++) ss += diff[i] * diff[i];
  const rms = Math.sqrt(ss / 18000);
  // Noise of both (0.02 RMS each: 0.028) and the linear interpolation of the 6-sample edges: well under 0.05.
  if (!(rms < 0.05)) p.push(`difference RMS ${rms}`);
  h.core.handle({ v, type: 'formula', job: 6, expression: `xcorr("${tRef.label}", "${tLate.label}", 100n)`, datasetId: 'ref', datasetIds: ['ref', 'late'], store: { channelId: 'xc', name: 'xcorr', unit: '', axisDatasetId: 'xc-ds' } });
  const made = await waitFor(h, 6);
  const xc = h.core.dataset('xc-ds');
  if (made.datasetId !== 'xc-ds' || !xc) p.push('xcorr made no dataset');
  else {
    const lags = xc.time.values;
    const rho = xc.channels[0].values;
    let best = 0;
    for (let i = 0; i < rho.length; i++) if (rho[i] > rho[best]) best = i;
    if (lags.length !== 201 || Math.abs(lags[best]) > 1.01 * DT || !(rho[best] > 0.99)) p.push(`xcorr dataset: ${lags.length} lags, peak ${rho[best]} at ${lags[best]}`);
    if (xc.xName !== 'Lag' || xc.xUnit !== 's') p.push(`xcorr axis ${xc.xName} (${xc.xUnit})`);
  }
  return { p, info: `xcorr ${errX.toFixed(4)} samples (ρ ${x.coefficient.toFixed(4)}, other decimated by ${x.decimation.other}), edge ${errE.toFixed(4)}; after: ${(again.shift / DT).toFixed(4)}; difference RMS ${rms.toFixed(4)} V` };
}

function timeJob(key, tr, ref) {
  const job = An.analysisJob({ key, trace: tr, ref });
  let worst = 0;
  let steps = 0;
  const t0 = performance.now();
  for (;;) {
    const s = performance.now();
    const r = job.next();
    const ms = performance.now() - s;
    steps++;
    if (ms > worst) worst = ms;
    if (r.done) return { worst, steps, total: performance.now() - t0, value: r.value };
  }
}

export async function runAlignChecks() {
  section('align: compare and align captures (N4a)');
  await guard('align: a delayed pulse train at 2.5 × the rate through the data core: both methods, applied, difference and xcorr dataset', async () => {
    const { p, info } = await endToEnd();
    expect('align: a delayed pulse train at 2.5 × the rate through the data core: both methods, applied, difference and xcorr dataset', p, info);
  });

  await guard('align: 10M samples: cross-correlation over a 1M-sample view and the edge alignment, every step within 8 ms', async () => {
    const n = 10_000_000;
    const delay = 1234.56;
    const edges = pulseEdges(29, n);
    const a = pulseSamples(edges, n, 1, 0, 0.02, 3);
    const b = pulseSamples(edges, n, 1, delay, 0.02, 4);
    const cfg = (id) => ({ id, datasetId: id, channelId: id, label: id, unit: 'V', visible: true, yAxis: 'left', subplot: 0 });
    const tr = (id, values) => TD.makeTrace(cfg(id), AX.uniformAxis(0, DT, n), values, { xOffset: 0, gain: 1, offset: 0 }, 'analog', undefined, '');
    const ra = tr('a', a);
    const rb = tr('b', b);
    const range = [4_500_000 * DT, 5_500_000 * DT];
    const x = await TT.timedRetry(() => timeJob({ kind: 'alignXcorr', traceId: 'b', refTraceId: 'a', dataRev: 0, range }, rb, ra), (r) => [r.worst > 8 && `a step took ${r.worst.toFixed(2)} ms`]);
    const e = await TT.timedRetry(() => timeJob({ kind: 'alignEdge', traceId: 'b', refTraceId: 'a', dataRev: 0, range: null, params: { align: { edge: 'rising', threshold: { kind: 'auto' } } } }, rb, ra), (r) => [r.worst > 8 && `a step took ${r.worst.toFixed(2)} ms`]);
    const p = [...x.problems, ...e.problems];
    const ex = x.value.value.shift / DT + delay;
    const ee = e.value.value.shift / DT + delay;
    if (!(Math.abs(ex) <= 0.1)) p.push(`xcorr error ${ex} samples`);
    if (!(Math.abs(ee) <= 0.5)) p.push(`edge error ${ee} samples`);
    expect(
      'align: 10M samples: cross-correlation over a 1M-sample view and the edge alignment, every step within 8 ms',
      p,
      `xcorr (1 000 001 samples, lags ±500 000, FFT 2^21): ${x.value.steps} steps, longest ${x.value.worst.toFixed(2)} ms, ${x.value.total.toFixed(0)} ms in all, error ${ex.toFixed(4)} samples; edge (auto levels over 10M): ${e.value.steps} steps, longest ${e.value.worst.toFixed(2)} ms, ${e.value.total.toFixed(0)} ms, error ${ee.toFixed(4)}${x.runs + e.runs > 2 ? ` (${x.report}; ${e.report})` : ''}`
    );
  });
  note('align: fixtures', `pulse train with irregular pulses (60–360 samples), 6-sample linear edges, 0.02 V RMS noise; delays ${DELAY} and 1234.56 samples`);
}
