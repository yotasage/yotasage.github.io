// npm run check, section "bode" (N6, BL222): the Bode margins of generated loops against their analytic values. Each
// loop of fixtures/bode.mjs is read by the page's reader (`loadDataset`), opened with the page's defaults
// (`ingestWithDefaults`: Bode lanes with log X), and its margins asked of the data core (`analyse` `bodeMargins` on
// the pair `findBodePair` picks), as the page does: within 0.1 dB and 0.5° of the analytic margins (milestones-2.md N6
// "Done when"), the crossover frequencies within 0.5 %. Then the job on 10M samples: every step of the job (copies
// and the two scans) within 6 ms, as the P3b4 analyses.

import * as importedBode from '../../../lib/plotter/bodeMargins.ts';
import * as importedCore from '../../../lib/plotter/worker/core.ts';
import * as importedAnalysis from '../../../lib/plotter/worker/analysis.ts';
import * as importedTrace from '../../../lib/plotter/traceData.ts';
import * as importedDefaults from '../../../lib/plotter/defaults.ts';
import * as importedPresets from '../../../lib/plotter/presets.ts';
import * as importedShell from '../../../lib/plotter/data/shell.ts';
import * as importedLoad from '../../../lib/plotter/worker/load.ts';
import * as importedRec from '../../../lib/plotter/render/recording.ts';
import * as importedTiming from '../../../lib/plotter/worker/timingTest.ts';
import { BODE_LOOPS, bodeAnalytic, bodeFreqs, bodeRawText, loopAt } from './fixtures/bode.mjs';
import { expect, guard, note, section } from './lib.mjs';

const unwrap = (m) => m.default ?? m;
const Bo = unwrap(importedBode);
const C = unwrap(importedCore);
const An = unwrap(importedAnalysis);
const TD = unwrap(importedTrace);
const Df = unwrap(importedDefaults);
const Pr = unwrap(importedPresets);
const Sh = unwrap(importedShell);
const Ld = unwrap(importedLoad);
const R = unwrap(importedRec);
const TT = unwrap(importedTiming);
const v = 1;
const TAU = 2 * Math.PI;

globalThis.ImageData ??= class {};

function core() {
  const replies = [];
  const tasks = [];
  const surface = (width, height) => {
    const c = R.createRecordingCanvas(width, height, 1);
    return { ctx: c.getContext('2d'), frame: () => ({ width, height, ops: c.ops }) };
  };
  const c = new C.DataCore({ post: (m) => replies.push(m), surface, schedule: (fn) => tasks.push(fn) });
  const pump = () => { let n = 0; while (tasks.length > 0 && n++ < 1e6) tasks.shift()(); };
  return { core: c, replies, pump };
}

const ab = (text) => { const b = Buffer.from(text); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };

/** One loop through reader, defaults and core: problems and the numbers. */
async function loopCheck(name) {
  const L = BODE_LOOPS[name];
  const want = bodeAnalytic(L);
  const text = bodeRawText(name);
  const pd = await Ld.loadDataset({ name: `${name}.raw`, data: ab(text), precision: 'auto', badLines: 'error' });
  const opened = Df.ingestWithDefaults({ existingDatasets: [], existingTraces: [], incoming: [Sh.shellOf(pd)], figure: Pr.createBaseFigure(), replace: true, palette: ['#0072b2', '#e69f00'] });
  const p = [];
  if (opened.layout !== 'bode') p.push(`opens as ${opened.layout}, not bode`);
  if (opened.figure.xScale !== 'log') p.push('X is not log');
  const pair = Bo.findBodePair(opened.traces.map((t) => ({ id: t.id, datasetId: t.datasetId, label: t.label, unit: t.unit, visible: t.visible, analog: true })), null);
  if (!pair) return { p: [...p, 'no Bode pair'], got: null, want };
  const h = core();
  h.core.handle({ v, type: 'load', job: 1, name: `${name}.raw`, data: ab(text), precision: 'auto' });
  for (let k = 0; k < 20000 && !h.replies.some((r) => r.type === 'result' || r.type === 'error'); k++) {
    h.pump();
    await new Promise((r) => setTimeout(r, 1));
  }
  const loaded = h.replies.find((r) => r.type === 'result');
  if (!loaded) return { p: [...p, `core load: ${JSON.stringify(h.replies.find((r) => r.type === 'error'))}`], got: null, want };
  const dsId = loaded.value.datasetId;
  const ds = h.core.dataset(dsId);
  const chOf = (unit) => ds.channels.find((c) => c.unit === unit).id;
  const traces = opened.traces.map((t) => ({ ...t, datasetId: dsId, channelId: chOf(t.unit) }));
  h.core.handle({ v, type: 'doc', rev: 1, figure: opened.figure, traces, isSiteDark: false });
  h.pump();
  h.core.handle({ v, type: 'analyse', job: 2, key: { kind: 'bodeMargins', traceId: pair.gain.id, refTraceId: pair.phase.id, dataRev: h.core.rev(dsId), range: null } });
  for (let k = 0; k < 2000 && !h.replies.some((r) => (r.type === 'result' || r.type === 'error') && r.job === 2); k++) h.pump();
  const res = h.replies.find((r) => r.type === 'result' && r.job === 2);
  if (!res) return { p: [...p, `core analyse: ${JSON.stringify(h.replies.find((r) => r.type === 'error' && r.job === 2))}`], got: null, want };
  const got = res.value;
  const close = (a, b, tol) => a !== null && b !== null && Math.abs(a - b) <= tol;
  if (want.gm === null) {
    if (got.gm !== null) p.push(`GM ${got.gm.margin} dB at ${got.gm.f} Hz, expected none`);
  } else {
    if (!got.gm || !close(got.gm.margin, want.gm, 0.1)) p.push(`GM ${got.gm?.margin} dB, analytic ${want.gm}`);
    if (!got.gm || Math.abs(got.gm.f / want.f180 - 1) > 0.005) p.push(`phase crossover ${got.gm?.f} Hz, analytic ${want.f180}`);
  }
  if (!got.pm || !close(got.pm.margin, want.pm, 0.5)) p.push(`PM ${got.pm?.margin}°, analytic ${want.pm}`);
  if (!got.pm || Math.abs(got.pm.f / want.fc - 1) > 0.005) p.push(`gain crossover ${got.pm?.f} Hz, analytic ${want.fc}`);
  return { p, got, want };
}

const fx = (x, d) => (x === null || x === undefined ? '∞' : x.toFixed(d));

export async function runBodeChecks() {
  section('bode: gain and phase margins (N6)');
  for (const name of Object.keys(BODE_LOOPS)) {
    await guard(`bode: ${name}: margins through reader, defaults and the data core match the analytic values (0.1 dB, 0.5°)`, async () => {
      const { p, got, want } = await loopCheck(name);
      const detail = got
        ? `GM ${fx(got.gm?.margin, 3)} dB at ${fx(got.gm?.f, 2)} Hz (analytic ${fx(want.gm, 3)} at ${fx(want.f180, 2)}); PM ${fx(got.pm?.margin, 3)}° at ${fx(got.pm?.f, 2)} Hz (analytic ${fx(want.pm, 3)} at ${fx(want.fc, 2)})`
        : '';
      expect(`bode: ${name}: margins through reader, defaults and the data core match the analytic values (0.1 dB, 0.5°)`, p, detail);
    });
  }

  await guard('bode: 10M samples: every step of the job within 6 ms', async () => {
    const n = 10_000_000;
    const L = BODE_LOOPS['gen-bode-3rd'];
    const f = new Float64Array(n);
    const g = new Float32Array(n);
    const ph = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = 10 ** ((6 * i) / (n - 1));
      f[i] = x;
      const [re, im] = loopAt(L, TAU * x);
      g[i] = 20 * Math.log10(Math.hypot(re, im));
      ph[i] = (Math.atan2(im, re) * 180) / Math.PI;
    }
    const axis = TD.arrayAxis(f);
    const cfg = (id, unit) => ({ id, datasetId: 'd', channelId: id, label: id, unit, visible: true, yAxis: 'left', subplot: 0 });
    const tr = (id, unit, values) => TD.makeTrace(cfg(id, unit), axis, values, { xOffset: 0, gain: 1, offset: 0 }, 'analog', undefined, '');
    // Up to three runs of the job (F55, lib/plotter/worker/timingTest.ts): a step the machine's load delays once is not the job's.
    const run = () => {
      const job = An.analysisJob({ key: { kind: 'bodeMargins', traceId: 'g', refTraceId: 'p', dataRev: 0, range: null }, trace: tr('g', 'dB', g), ref: tr('p', 'deg', ph) });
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
    };
    const t = await TT.timedRetry(run, (r) => [r.worst > 6 && `a step took ${r.worst.toFixed(2)} ms`]);
    const { worst, steps, total, value } = t.value;
    const want = bodeAnalytic(L);
    const p = [...t.problems];
    if (!value?.gm || Math.abs(value.gm.margin - want.gm) > 0.1) p.push(`GM ${value?.gm?.margin}`);
    if (!value?.pm || Math.abs(value.pm.margin - want.pm) > 0.5) p.push(`PM ${value?.pm?.margin}`);
    expect('bode: 10M samples: every step of the job within 6 ms', p, `${steps} steps, longest ${worst.toFixed(2)} ms, ${total.toFixed(0)} ms in all (float32 gain and wrapped phase, copies included)${t.runs > 1 ? ` (${t.report})` : ''}`);
  });
  note('bode: fixtures', Object.entries(BODE_LOOPS).map(([k, L]) => `${k}: ${L.text}`).join('; '));
}
