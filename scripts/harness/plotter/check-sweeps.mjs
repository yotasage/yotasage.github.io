// npm run check, section "sweeps" (N2a, docs/plotter/notes-N2a.md): stepped SPICE runs as one family.
// - The LTspice `.step` files make-real.mjs makes (R = 1k, 2k, 4.7k, 10k transient, binary and ASCII; R × C AC, 8
//   runs; the older R = 500, 1k, 2k file), each opened through the data core's loader with its `.log` as the companion:
//   the runs and parameter values against the `.log` read here on its own, every run starting at X = 0 (frequency
//   10 Hz), V(out) against 1 − e^(−t/RC) and |H| against 1/√(1 + (ωRC)²), binary against ASCII.
// - ngspice's appended loop (make-real) and the synthetic appended files and separate files (fixtures/sweeps.mjs).
// - The worker jobs `sweepEnvelope` and `sweepTable` on the LTspice family against a brute-force min/max and
//   `computeWaveformMeasurements` per run, and their time and longest step on 8 runs × 1M samples.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as importedLoad from '../../../lib/plotter/worker/load.ts';
import * as importedAnalysis from '../../../lib/plotter/worker/analysis.ts';
import * as importedResolve from '../../../lib/plotter/traceResolve.ts';
import * as importedMeas from '../../../lib/plotter/measurements.ts';
import * as importedSweep from '../../../lib/waveforms/spiceSweep.ts';
import * as importedTrace from '../../../lib/plotter/traceData.ts';
import * as importedAxis from '../../../lib/plotter/data/timeAxis.ts';
import { RC_C, RC_RS, ngspiceAppended, separateRaws } from './fixtures/sweeps.mjs';
import { REAL, expect, guard, note, section, skip, spiceRaw } from './lib.mjs';

const unwrap = (m) => m.default ?? m;
const L = unwrap(importedLoad);
const An = unwrap(importedAnalysis);
const TR = unwrap(importedResolve);
const M = unwrap(importedMeas);
const SW = unwrap(importedSweep);
const TD = unwrap(importedTrace);
const AX = unwrap(importedAxis);

const has = (f) => {
  try {
    readFileSync(join(REAL, f));
    return true;
  } catch {
    return false;
  }
};
const bytes = (f) => {
  const b = readFileSync(join(REAL, f));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};

/** The `.step` lines of a .log, read here on their own: [{ name: value }] in order. */
function logSteps(f) {
  return readFileSync(join(REAL, f), 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.startsWith('.step '))
    .map((l) => Object.fromEntries(l.slice(6).trim().split(/\s+/).map((kv) => [kv.split('=')[0], Number(kv.split('=')[1])])));
}

async function openPair(raw, log) {
  return L.loadDataset({ name: raw, data: bytes(raw), precision: 'f64', companion: { name: log, data: bytes(log) } });
}

/** A resolved trace of channel `name` of `pd` (through the page's trace resolver, so `sweep` comes from the dataset). */
function traceOf(pd, name) {
  const ch = pd.channels.find((c) => c.name === name);
  const cfg = { id: `t-${name}`, datasetId: pd.id, channelId: ch.id, label: name, visible: true, yAxis: 'left', subplot: 0, unit: ch.unit };
  return new TR.TraceResolver().resolve([pd], [cfg], undefined)[0];
}

function runJob(key, trace) {
  const job = An.analysisJob({ key, trace });
  let worst = 0;
  let steps = 0;
  const t0 = performance.now();
  for (;;) {
    const s = performance.now();
    const r = job.next();
    worst = Math.max(worst, performance.now() - s);
    steps++;
    if (r.done) return { value: r.value, worst, steps, total: performance.now() - t0 };
  }
}

/** The envelope rule written plainly (sweep.ts): runs on ascending X, union grid, own samples or the line between. */
function bruteEnvelope(x, y, runs) {
  const rs = runs.map((r) => ({ px: Array.from(x.subarray(r.start, r.start + r.count)), py: Array.from(y.subarray(r.start, r.start + r.count)) }));
  const grid = [...new Set(rs.flatMap((q) => q.px))].sort((a, b) => a - b);
  return grid.map((g) => {
    let mn = Infinity;
    let mx = -Infinity;
    for (const { px, py } of rs) {
      if (g < px[0] || g > px[px.length - 1]) continue;
      const hit = px.flatMap((v, i) => (v === g ? [py[i]] : []));
      const vals = hit.length > 0 ? hit : (() => {
        const j = px.findIndex((v) => v > g);
        return [py[j - 1] + ((py[j] - py[j - 1]) * (g - px[j - 1])) / (px[j] - px[j - 1])];
      })();
      for (const v of vals) {
        mn = Math.min(mn, v);
        mx = Math.max(mx, v);
      }
    }
    return [g, mn, mx];
  });
}

function checkFamily(p, pd, steps, runsWanted) {
  const s = pd.sweep;
  if (!s) return void p.push('no sweep record');
  if (s.from !== 'log') p.push(`values from ${s.from}`);
  if (s.runs.length !== runsWanted) p.push(`${s.runs.length} runs, want ${runsWanted}`);
  if (steps.length !== s.runs.length) p.push(`.log has ${steps.length} steps`);
  const names = Object.keys(steps[0] ?? {});
  if (s.params.join() !== names.join()) p.push(`params ${s.params} vs ${names}`);
  s.runs.forEach((r, i) => names.forEach((n, k) => r.values[k] !== steps[i]?.[n] && p.push(`run ${i + 1} ${n} = ${r.values[k]}, .log ${steps[i]?.[n]}`)));
  if (!SW.sweepTiles(s, AX.axisLength(pd.time))) p.push('runs do not tile the samples');
}

export async function runSweepChecks() {
  section('sweeps: stepped runs as one family (N2a)');

  for (const [raw, label] of [['ltspice_step4.raw', 'binary'], ['ltspice_step4_ascii.raw', 'ASCII']]) {
    await guard(`LTspice .step R (${label})`, async () => {
      const log = raw.replace('.raw', '.log');
      if (!has(raw) || !has(log)) return skip(`LTspice .step R (${label})`, 'run npm run real (LTspice)');
      const pd = await openPair(raw, log);
      const p = [];
      checkFamily(p, pd, logSteps(log), 4);
      const x = AX.axisTimes(pd.time);
      const out = pd.channels.find((c) => c.name === 'V(out)').values;
      let worst = 0;
      for (const [i, r] of (pd.sweep?.runs ?? []).entries()) {
        if (x[r.start] !== 0) p.push(`run ${i + 1} starts at ${x[r.start]}`);
        for (let j = r.start + 1; j < r.start + r.count; j++) if (!(x[j] >= x[j - 1])) p.push(`run ${i + 1} X goes back at ${j}`);
        const tau = r.values[0] * RC_C;
        for (let j = r.start; j < r.start + r.count; j++) if (x[j] > 2e-6 && x[j] < 2e-3) worst = Math.max(worst, Math.abs(out[j] - (1 - Math.exp(-x[j] / tau))));
      }
      if (worst > 2e-3) p.push(`V(out) differs from 1 − e^(−t/RC) by ${worst}`);
      expect(`LTspice .step R (${label}): one family, R from the .log, V(out) = 1 − e^(−t/RC) per run`, p, `${pd.sweep?.runs.map((r) => `${r.label} (${r.count})`).join(', ')}; worst ${worst.toExponential(1)}`);
    });
  }

  await guard('LTspice .step binary = ASCII', async () => {
    if (!has('ltspice_step4.raw') || !has('ltspice_step4_ascii.raw')) return skip('LTspice .step binary = ASCII', 'run npm run real');
    const a = await openPair('ltspice_step4.raw', 'ltspice_step4.log');
    const b = await openPair('ltspice_step4_ascii.raw', 'ltspice_step4_ascii.log');
    const p = [];
    if (JSON.stringify(a.sweep) !== JSON.stringify(b.sweep)) p.push('sweep records differ');
    let worst = 0;
    const va = a.channels.find((c) => c.name === 'V(out)').values;
    const vb = b.channels.find((c) => c.name === 'V(out)').values;
    for (let i = 0; i < va.length; i++) worst = Math.max(worst, Math.abs(va[i] - vb[i]));
    if (worst > 3e-7) p.push(`V(out) differs by ${worst}`);
    expect('LTspice .step binary = ASCII (runs, values, samples to float32)', p, `worst ${worst.toExponential(1)}`);
  });

  await guard('LTspice .step AC', async () => {
    if (!has('ltspice_step4_ac.raw') || !has('ltspice_step4_ac.log')) return skip('LTspice .step AC', 'run npm run real');
    const pd = await openPair('ltspice_step4_ac.raw', 'ltspice_step4_ac.log');
    const p = [];
    checkFamily(p, pd, logSteps('ltspice_step4_ac.log'), 8);
    const f = AX.axisTimes(pd.time);
    const db = pd.channels.find((c) => c.name === 'V(out) [dB]').values;
    const deg = pd.channels.find((c) => c.name === 'V(out) [deg]').values;
    let worst = 0;
    for (const r of pd.sweep?.runs ?? []) {
      if (Math.abs(f[r.start] - 10) > 1e-9) p.push(`${r.label} starts at ${f[r.start]} Hz`);
      const rc = r.values[0] * r.values[1];
      for (let j = r.start; j < r.start + r.count; j++) {
        const w = 2 * Math.PI * f[j] * rc;
        worst = Math.max(worst, Math.abs(db[j] + 10 * Math.log10(1 + w * w)), Math.abs(deg[j] + (Math.atan(w) * 180) / Math.PI) / 100);
      }
    }
    if (worst > 1e-3) p.push(`|H| or phase off by ${worst}`);
    expect('LTspice .step R × C AC: 8 runs, R and C from the .log, |H| and phase of 1/(1 + jωRC) per run', p, `worst ${worst.toExponential(1)} dB`);
  });

  await guard('LTspice .step older file', async () => {
    if (!has('ltspice_step.raw') || !has('ltspice_step.log')) return skip('LTspice .step R 500, 1k, 2k', 'run npm run real');
    const pd = await openPair('ltspice_step.raw', 'ltspice_step.log');
    const p = [];
    checkFamily(p, pd, logSteps('ltspice_step.log'), 3);
    const bare = await L.loadDataset({ name: 'ltspice_step.raw', data: bytes('ltspice_step.raw'), precision: 'f64' });
    if (bare.sweep?.from !== 'index' || bare.sweep.runs.length !== 3) p.push(`without the .log: ${bare.sweep?.from} ${bare.sweep?.runs.length}`);
    expect('LTspice .step R 500, 1k, 2k: with its .log, and without it as runs 1…3', p, pd.sweep?.runs.map((r) => r.label).join(', '));
  });

  await guard('ngspice loop', async () => {
    if (!has('ngspice_loop_ascii.raw')) return skip('ngspice alter loop', 'run npm run real (ngspice)');
    const text = readFileSync(join(REAL, 'ngspice_loop_ascii.raw'), 'latin1');
    const counts = [...text.matchAll(/^No\. Points:\s*(\d+)/gm)].map((m) => Number(m[1]));
    const pd = await L.loadDataset({ name: 'ngspice_loop_ascii.raw', data: bytes('ngspice_loop_ascii.raw'), precision: 'f64' });
    const p = [];
    if (pd.sweep?.runs.map((r) => r.count).join() !== counts.join()) p.push(`runs ${pd.sweep?.runs.map((r) => r.count)} vs plots ${counts}`);
    const x = AX.axisTimes(pd.time);
    const out = pd.channels.find((c) => /v\(out\)/i.test(c.name)).values;
    let worst = 0;
    [500, 1000, 2000].forEach((R, i) => {
      const r = pd.sweep?.runs[i];
      if (!r) return;
      for (let j = r.start; j < r.start + r.count; j++) if (x[j] > 1e-5 && x[j] < 5e-4) worst = Math.max(worst, Math.abs(out[j] - (1 - Math.exp(-x[j] / (R * RC_C)))));
    });
    if (worst > 5e-3) p.push(`v(out) differs from the RC response by ${worst}`);
    expect('ngspice alter loop: three appended plots are three runs, each the RC response of its R', p, `${counts.join(' + ')} points, worst ${worst.toExponential(1)}`);
  });

  await guard('synthetic appended and separate files', async () => {
    const p = [];
    for (const mode of ['binary', 'ascii']) {
      const { runs, bytes: b } = ngspiceAppended(RC_RS, mode);
      const ds = spiceRaw.parseSpiceRawBuffer(b.slice().buffer, `loop_${mode}.raw`);
      if (ds.sweep?.runs.map((r) => r.count).join() !== runs.map((r) => r.x.length).join()) p.push(`${mode}: runs ${ds.sweep?.runs.map((r) => r.count)}`);
      const out = ds.channels.find((c) => c.name === 'v(out)').values;
      ds.sweep?.runs.forEach((r, k) => runs[k].cols[1].forEach((v, j) => Math.abs(out[r.start + j] - v) > 1e-12 * (mode === 'ascii' ? 1e3 : 1) && p.push(`${mode} run ${k + 1} sample ${j}`)));
    }
    const files = separateRaws();
    const joined = SW.joinRuns(files.map((f) => spiceRaw.parseSpiceRawBuffer(f.bytes.slice().buffer, f.name)), 'rc');
    if (!joined.ds) p.push(`joinRuns: ${joined.problem}`);
    else if (joined.ds.sweep.runs.map((r) => r.label).join() !== files.map((f) => f.name.replace('.raw', '')).join()) p.push(`labels ${joined.ds.sweep.runs.map((r) => r.label)}`);
    expect('synthetic ngspice appended plots (binary, ASCII) and four separate files joined: one run per plot or file, samples exact', p, `${RC_RS.length} runs each`);
  });

  await guard('envelope and table jobs', async () => {
    if (!has('ltspice_step4.raw')) return skip('sweepEnvelope / sweepTable on the LTspice family', 'run npm run real');
    const pd = await openPair('ltspice_step4.raw', 'ltspice_step4.log');
    const tr = traceOf(pd, 'V(out)');
    const p = [];
    if (tr.sweep !== pd.sweep) p.push('the resolved trace does not carry the dataset sweep');
    const env = runJob({ kind: 'sweepEnvelope', traceId: tr.config.id, dataRev: 0, range: null }, tr).value;
    const x = AX.axisTimes(pd.time);
    const y = Float64Array.from(pd.channels.find((c) => c.name === 'V(out)').values);
    const want = bruteEnvelope(x, y, pd.sweep.runs);
    if (env.x.length !== want.length) p.push(`envelope ${env.x.length} points, brute ${want.length}`);
    want.forEach(([g, mn, mx], i) => (env.x[i] !== g || Math.abs(env.min[i] - mn) > 1e-12 || Math.abs(env.max[i] - mx) > 1e-12) && p.push(`envelope at ${i}`));
    const sub = runJob({ kind: 'sweepEnvelope', traceId: tr.config.id, dataRev: 0, range: [1e-4, 1e-3], params: { sweep: { runs: [0, 3] } } }, tr).value;
    if (!(sub.x[0] >= 1e-4 && sub.x[sub.x.length - 1] <= 1e-3 && sub.count.every((c) => c === 2))) p.push('a range of two runs');
    const table = runJob({ kind: 'sweepTable', traceId: tr.config.id, dataRev: 0, range: null }, tr).value;
    table.forEach((row, i) => {
      const r = pd.sweep.runs[i];
      const m = M.computeWaveformMeasurements(x.subarray(r.start, r.start + r.count), y.subarray(r.start, r.start + r.count));
      if (JSON.stringify(row.m) !== JSON.stringify(m)) p.push(`table row ${i + 1}`);
    });
    const rises = table.map((row) => row.m?.riseTime1090);
    const ratio = rises.map((t, i) => t / (2.197 * pd.sweep.runs[i].values[0] * RC_C));
    // The ratio is shown, not judged: the measurement's levels come from the record (10k does not settle in 2 ms).
    expect('sweepEnvelope = brute-force min/max, sweepTable = computeWaveformMeasurements per run (LTspice family through the resolver)', p, `${env.x.length} grid points; rise 10–90 % / 2.2 RC ${ratio.map((q) => q.toFixed(3)).join(', ')}`);
  });

  await guard('envelope time on 8 × 1M', async () => {
    const R = 8;
    const per = 1_000_000;
    const x = new Float64Array(R * per);
    const y = new Float64Array(R * per);
    const runs = [];
    for (let k = 0; k < R; k++) {
      runs.push({ start: k * per, count: per, label: `run ${k + 1}`, values: [k] });
      for (let i = 0; i < per; i++) {
        x[k * per + i] = (i + 0.37 * k / R) * 1e-9;
        y[k * per + i] = Math.sin(i * 1e-4 * (1 + k / 10));
      }
    }
    const sweep = { params: ['k'], runs, from: 'index' };
    const cfg = { id: 'big', datasetId: 'big', channelId: 'big', label: 'big', visible: true, yAxis: 'left', subplot: 0, unit: 'V' };
    const tr = TD.makeTrace(cfg, AX.detectTimeAxis(x), y, { xOffset: 0, gain: 1, offset: 0 }, 'analog', undefined, '', sweep);
    const e = runJob({ kind: 'sweepEnvelope', traceId: 'big', dataRev: 0, range: null }, tr);
    const t = runJob({ kind: 'sweepTable', traceId: 'big', dataRev: 0, range: null }, tr);
    note('envelope and run table on 8 runs × 1M samples (each run on its own grid)', `envelope ${e.total.toFixed(0)} ms in ${e.steps} steps (longest ${e.worst.toFixed(1)} ms), ${e.value.x.length} grid points, uniform ${e.value.uniform}; table ${t.total.toFixed(0)} ms in ${t.steps} steps (longest ${t.worst.toFixed(1)} ms)`);
  });
}
