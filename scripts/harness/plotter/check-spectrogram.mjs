// npm run check, section "spectrogram" (N7a, docs/plotter/notes-N7.md): a linear chirp opened with the page's
// defaults goes through the data core: the `spectrogram` job of a view (the ridge in every time slice against the
// chirp's frequency), a frame in Spectrogram mode (pending, made by the core's `specPrep` job, then drawn with its
// summary) and the `harmonics` job on a signal with known harmonics (THD, SFDR against the generated levels). Then the
// spectrogram of a whole 10M-sample record at an 800 × 400 view and the harmonic table: time, steps, the longest step and
// the raster's size.

import * as importedCore from '../../../lib/plotter/worker/core.ts';
import * as importedAnalysis from '../../../lib/plotter/worker/analysis.ts';
import * as importedTrace from '../../../lib/plotter/traceData.ts';
import * as importedAxis from '../../../lib/plotter/data/timeAxis.ts';
import * as importedDefaults from '../../../lib/plotter/defaults.ts';
import * as importedPresets from '../../../lib/plotter/presets.ts';
import * as importedShell from '../../../lib/plotter/data/shell.ts';
import * as importedRec from '../../../lib/plotter/render/recording.ts';
import * as importedTiming from '../../../lib/plotter/worker/timingTest.ts';
import * as importedView from '../../../lib/plotter/figureView.ts';
import { expect, guard, note, section } from './lib.mjs';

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
const FV = unwrap(importedView);
const v = 1;

globalThis.ImageData ??= class {};

function core() {
  const replies = [];
  const tasks = [];
  const surface = (width, height) => {
    const c = R.createRecordingCanvas(width, height, 1);
    return { ctx: c.getContext('2d'), frame: () => ({ width, height }) };
  };
  const c = new C.DataCore({ post: (m) => replies.push(m), surface, schedule: (fn) => tasks.push(fn) });
  const pump = () => { let n = 0; while (tasks.length > 0 && n++ < 1e7) tasks.shift()(); };
  return { core: c, replies, pump };
}

function dataset(id, dt, values) {
  return {
    id, name: id, runLabel: id, time: AX.uniformAxis(0, dt, values.length), xName: 'Time', xUnit: 's',
    channels: [{ id: `${id}-c`, name: id, unit: 'V', kind: 'analog', values, precision: 'f32' }],
    warnings: [], precisionSetting: 'auto', precision: 'f32', maxError: 0, source: { format: 'csv' },
  };
}

async function waitFor(h, job) {
  for (let k = 0; k < 200000 && !h.replies.some((r) => (r.type === 'result' || r.type === 'error') && r.job === job); k++) h.pump();
  const r = h.replies.find((x) => (x.type === 'result' || x.type === 'error') && x.job === job);
  if (!r || r.type === 'error') throw new Error(`job ${job}: ${JSON.stringify(r ?? 'no reply')}`);
  return r.value;
}

const FS = 1e6;
const F0 = 10e3;
const F1 = 400e3;
const N = 200_000;
const K = (F1 - F0) / (N / FS);

function chirp(n) {
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / FS;
    y[i] = Math.sin(2 * Math.PI * (F0 * t + (K * t * t) / 2));
  }
  return y;
}

/** The worst distance of the ridge from the chirp's frequency, in bins, over the columns. */
function ridgeError(res) {
  let worst = 0;
  for (let c = 0; c < res.cols; c++) {
    let best = 0;
    let bv = -Infinity;
    for (let r = 0; r < res.rows; r++) {
      const val = res.values[r * res.cols + c];
      if (val > bv) { bv = val; best = r; }
    }
    const tc = res.tStart + ((c + 0.5) * (res.tEnd - res.tStart)) / res.cols;
    const fi = F0 + K * tc;
    const edge = (k) => (res.yLog ? res.fMin * Math.pow(res.fMax / res.fMin, k / res.rows) : res.fMin + ((res.fMax - res.fMin) * k) / res.rows);
    const lo = edge(best);
    const hi = edge(best + 1);
    worst = Math.max(worst, (fi < lo ? lo - fi : fi > hi ? fi - hi : 0) / res.df);
  }
  return worst;
}

async function endToEnd() {
  const p = [];
  const ds = dataset('chirp', 1 / FS, chirp(N));
  const opened = Df.ingestWithDefaults({ existingDatasets: [], existingTraces: [], incoming: [Sh.shellOf(ds)], figure: Pr.createBaseFigure(), replace: true, palette: ['#0072b2'] });
  const h = core();
  h.core.addDataset(ds, 0);
  h.pump();
  const tr = opened.traces[0];
  const figure = { ...opened.figure, mode: 'spectrogram', spectrogram: { window: 'hann', segment: 1024, overlap: 0.5, scale: 'dB', fullScale: null, reduce: 'max', palette: 'viridis', range: null } };
  h.core.handle({ v, type: 'doc', rev: 1, figure, traces: opened.traces, isSiteDark: false });
  h.pump();
  // The job of a 0.05–0.15 s view at 400 columns (one segment each) and 512 rows.
  h.core.handle({ v, type: 'analyse', job: 2, key: { kind: 'spectrogram', traceId: tr.id, dataRev: h.core.rev('chirp'), range: [0.05, 0.15], params: { spectrogram: { segment: 1024, overlap: 0.5, cols: 400, rows: 512 } } } });
  const res = await waitFor(h, 2);
  const err = ridgeError(res);
  if (!(err <= 1)) p.push(`ridge ${err.toFixed(3)} bins from the chirp`);
  const progress = h.replies.filter((r) => r.type === 'jobProgress' && r.job === 2).length;
  if (progress < 3) p.push(`${progress} progress replies`);
  // A frame in Spectrogram mode: pending, made by specPrep, then drawn.
  const frame = (seq) => { h.core.handle({ v, type: 'frame', seq, docRev: 1, view: FV.viewOfFigure(figure), size: { w: 900, h: 520 }, dpr: 1, hoveredTraceId: null, cursors: Pr.PLOTTER_PRESETS[0].build().cursors }); h.pump(); };
  frame(1);
  for (let k = 0; k < 100000 && !h.replies.some((r) => r.type === 'specPrep' && r.ready); k++) h.pump();
  frame(2);
  const frames = h.replies.filter((r) => r.type === 'frame');
  if (frames.length !== 2) p.push(`${frames.length} frames`);
  else {
    if (!frames[0].layout.specPending) p.push('the first frame did not wait');
    const s = frames[1].layout.spectrogram;
    if (frames[1].layout.specPending || !s) p.push('the second frame has no spectrogram');
    else if (!(s.cols <= 900 && s.rows <= 520 && s.hi > s.lo)) p.push(`raster ${s.cols} × ${s.rows}, colours ${s.lo}…${s.hi}`);
  }
  // The harmonic table of a signal with harmonics at −40, −50 and −60 dBc.
  const n = 65536;
  const f = 1000.37 / n;
  const yh = new Float32Array(n);
  for (let i = 0; i < n; i++) yh[i] = Math.sin(2 * Math.PI * f * i) + 0.01 * Math.sin(4 * Math.PI * f * i + 1) + 10 ** (-50 / 20) * Math.sin(6 * Math.PI * f * i + 2) + 1e-3 * Math.sin(10 * Math.PI * f * i + 3);
  h.core.addDataset(dataset('harm', 1, yh), 0);
  h.pump();
  const opened2 = Df.ingestWithDefaults({ existingDatasets: [], existingTraces: [], incoming: [Sh.shellOf(dataset('harm', 1, yh))], figure: Pr.createBaseFigure(), replace: true, palette: ['#0072b2'] });
  h.core.handle({ v, type: 'doc', rev: 2, figure: opened2.figure, traces: opened2.traces, isSiteDark: false });
  h.pump();
  h.core.handle({ v, type: 'analyse', job: 3, key: { kind: 'harmonics', traceId: opened2.traces[0].id, dataRev: h.core.rev('harm'), range: null, params: { harmonics: { harmonics: 7 } } } });
  const t = await waitFor(h, 3);
  const thd = 10 * Math.log10(1e-4 + 1e-5 + 1e-6);
  const thdErr = t.thdDb - thd;
  if (!(Math.abs(thdErr) <= 0.1)) p.push(`THD ${t.thdDb} against ${thd}`);
  if (!(Math.abs(t.sfdrDbc - 40) <= 0.1) || t.spur?.order !== 2) p.push(`SFDR ${t.sfdrDbc} at H${t.spur?.order}`);
  return { p, info: `ridge within ${err.toFixed(3)} bins over ${res.cols} slices (${res.rows} rows, df ${res.df.toFixed(1)} Hz); frame raster ${frames[1]?.layout.spectrogram?.cols} × ${frames[1]?.layout.spectrogram?.rows}; THD ${t.thdDb.toFixed(3)} dB (error ${thdErr.toFixed(4)} dB), SFDR ${t.sfdrDbc.toFixed(3)} dBc at H${t.spur?.order}` };
}

function timeJob(key, tr) {
  const job = An.analysisJob({ key, trace: tr });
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

export async function runSpectrogramChecks() {
  section('spectrogram: STFT and harmonic table (N7a)');
  await guard('spectrogram: a chirp through the data core: the ridge per slice, a frame in Spectrogram mode, the harmonic table', async () => {
    const { p, info } = await endToEnd();
    expect('spectrogram: a chirp through the data core: the ridge per slice, a frame in Spectrogram mode, the harmonic table', p, info);
  });

  await guard('spectrogram: 10M samples at an 800 × 400 view and the harmonic table, every step within 8 ms', async () => {
    const n = 10_000_000;
    const y = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      y[i] = Math.sin(2 * Math.PI * (0.001 * i + 0.2 * n * t * t / 2)) + 0.01 * Math.sin(i * 1.7);
    }
    const cfg = { id: 'big', datasetId: 'big', channelId: 'big', label: 'big', unit: 'V', visible: true, yAxis: 'left', subplot: 0 };
    const tr = TD.makeTrace(cfg, AX.uniformAxis(0, 1e-9, n), y, { xOffset: 0, gain: 1, offset: 0 }, 'analog', undefined, '');
    const s = await TT.timedRetry(() => timeJob({ kind: 'spectrogram', traceId: 'big', dataRev: 0, range: null, params: { spectrogram: { segment: 1024, overlap: 0.5, cols: 800, rows: 400 } } }, tr), (r) => [r.worst > 8 && `a step took ${r.worst.toFixed(2)} ms`]);
    const h = await TT.timedRetry(() => timeJob({ kind: 'harmonics', traceId: 'big', dataRev: 0, range: null }, tr), (r) => [r.worst > 8 && `a step took ${r.worst.toFixed(2)} ms`]);
    const p = [...s.problems, ...h.problems];
    const res = s.value.value;
    if (!(res.cols <= 800 && res.rows <= 400 && res.values.length === res.cols * res.rows)) p.push(`raster ${res.cols} × ${res.rows}`);
    expect(
      'spectrogram: 10M samples at an 800 × 400 view and the harmonic table, every step within 8 ms',
      p,
      `spectrogram (segment 1024, 50 %: ${res.segments} segments, ${res.used} computed at hop ${res.hopUsed}, raster ${res.cols} × ${res.rows} = ${(res.values.byteLength / 1e6).toFixed(2)} MB): ${s.value.steps} steps, longest ${s.value.worst.toFixed(2)} ms, ${s.value.total.toFixed(0)} ms in all; harmonics (2^16 points): ${h.value.steps} steps, longest ${h.value.worst.toFixed(2)} ms, ${h.value.total.toFixed(0)} ms${s.runs + h.runs > 2 ? ` (${s.report}; ${h.report})` : ''}`
    );
  });
  note('spectrogram: fixtures', `linear chirp ${F0 / 1e3}–${F1 / 1e3} kHz over ${N} samples at ${FS / 1e6} MHz; harmonics at −40, −50, −60 dBc (H2, H3, H5) of a tone at 1000.37 bins of 2^16`);
}
