// npm run check, sections "data: …" (milestones.md P2, step P2a): the plotter's data model in lib/plotter/data/ on
// every fixture. Uniform detection with the verdict each fixture must get (the spike of notes-P2.md, with each
// file's largest step deviation and reconstruction error), index lookup against a brute-force scan on the fixtures'
// own axes, and the precision setting's array types and bytes (B-MEM's arithmetic) on gen-10M-4ch.

import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import * as importedDataset from '../../../lib/plotter/data/dataset.ts';
import * as importedPrecision from '../../../lib/plotter/data/precision.ts';
import * as importedTime from '../../../lib/plotter/data/timeAxis.ts';
import { expect, guard, manifest, note, OUT, parseLikeWorker, readAb, REAL, rng, section, skip } from './lib.mjs';
import { readMat5 } from './mat5.mjs';

const D = importedDataset.default ?? importedDataset;
const P = importedPrecision.default ?? importedPrecision;
const T = importedTime.default ?? importedTime;

/** [label, file (generated: manifest name; real: file name in out/real), expected verdict, why]. */
const GENERATED = [
  ['gen-1M-2ch', 'uniform', '.npz t = i / 1 MS/s'],
  ['gen-10M-4ch', 'uniform', 'WAV, i / fs'],
  ['gen-10M-nonuniform', 'samples', '1 ns ± 20 % jitter'],
  ['gen-xy-500k', 'uniform', 'CSV t column, 7 significant digits'],
  ['gen-csv-100MB', 'uniform', 'CSV time, 10 significant digits'],
  ['gen-csv-messy', 'samples', 'timestamp column read as NaN (F44)'],
  ['gen-raw-50MB', 'samples', 'LTspice-style jittered time'],
  ['gen-vcd-large', 'uniform', 'VCD changes every 10 ns'],
];
const REAL_FILES = [
  ['ltspice_tran.raw', 'samples', 'LTspice transient'],
  ['ltspice_tran_ascii.raw', 'samples', 'LTspice transient, ASCII'],
  ['ltspice_rlc_double.raw', 'samples', 'LTspice transient, numdgt=7'],
  ['ltspice_long.raw', 'samples', 'LTspice 18 ms at 10 ns maximum step'],
  ['ltspice_ac.raw', 'samples', 'AC sweep, log frequency'],
  ['ltspice_step.raw', 'samples', '.step: time goes back twice (N2)'],
  ['ngspice_tran_ascii.raw', 'samples', 'ngspice transient'],
  ['ngspice_tran_binary.raw', 'samples', 'ngspice transient, binary'],
  ['ngspice_ac_ascii.raw', 'samples', 'AC sweep, log frequency'],
  ['ngspice_ac_binary.raw', 'samples', 'AC sweep, binary'],
  ['ngspice_loop_ascii.raw', 'samples', 'alter loop, first block'],
  ['matlab_v6.mat', 'uniform', 'MATLAB t = (0:999)·1e-6, -v6'],
  ['matlab_v7.mat', 'uniform', 'MATLAB t, -v7 (zlib)'],
  ['py_1d_f8.npy', 'uniform', 'index as X'],
  ['py_2d_f4.npy', 'uniform', 'index as X'],
  ['py_2d_f4.npy#col_0', 'uniform', 'time stored as float32'],
  ['py_savez.npz', 'uniform', 'numpy arange · 1e-6'],
  ['py_savez_compressed.npz', 'uniform', 'numpy arange · 1e-6, deflated'],
  ['py_int16_stereo.wav', 'uniform', 'WAV 48 kHz'],
  ['py_float32_mono.wav', 'uniform', 'WAV 44.1 kHz'],
  ['py_excel_no.csv', 'uniform', 'Excel-style CSV, repr times'],
];

const e2 = (v) => (Number.isFinite(v) ? v.toExponential(1) : String(v));

/** The X axis a fixture gives (the reader's, or MATLAB's `t`, or a channel), or null with a SKIP recorded. */
async function axisOf(label, path) {
  const column = label.split('#')[1];
  const file = basename(path);
  if (!existsSync(path)) { skip(`uniform detection: ${label}`, 'fixture missing: run npm run fixtures / npm run real'); return null; }
  if (file.endsWith('.mat')) return { x: readMat5(readFileSync(path)).t ?? null, ds: null };
  const ds = await parseLikeWorker(file, readAb(path));
  if (column) return { x: Float64Array.from(ds.channels.find((c) => c.name === column)?.values ?? []), ds: null };
  return { x: ds.x, ds };
}

/** Lower and upper bounds of sorted queries by one linear sweep over the axis (the brute-force answer). */
function sweep(axis, n, qs) {
  const order = qs.map((_, i) => i).sort((a, b) => qs[a] - qs[b]);
  const lower = new Array(qs.length);
  const upper = new Array(qs.length);
  let i = 0;
  let j = 0;
  for (const k of order) {
    const q = qs[k];
    while (i < n && T.timeAt(axis, i) < q) i++;
    while (j < n && T.timeAt(axis, j) <= q) j++;
    lower[k] = i;
    upper[k] = j;
  }
  return { lower, upper };
}

function lookupProblems(label, axis, count, seed) {
  const p = [];
  const n = T.axisLength(axis);
  if (n === 0) return p;
  const r = rng(seed);
  const { min, max } = T.axisRange(axis);
  const span = max - min || 1;
  const qs = Array.from({ length: count }, (_, k) => (k % 3 === 0 ? T.timeAt(axis, Math.floor(r() * n)) : min - 0.05 * span + r() * 1.1 * span));
  if (!T.axisSorted(axis)) {
    for (const q of qs.slice(0, 200)) {
      let best = -1;
      let d = Infinity;
      for (let i = 0; i < n; i++) { const e = Math.abs(T.timeAt(axis, i) - q); if (e < d) { d = e; best = i; } }
      const got = T.nearestIndex(axis, q);
      if (got !== best) p.push(`${label}: nearest(${q}) ${got}, brute ${best}`);
    }
    const w = T.indexWindow(axis, qs[0], qs[1]);
    if (w.start !== 0 || w.end !== n) p.push(`${label}: unsorted window ${w.start}..${w.end}, wanted 0..${n}`);
    return p;
  }
  const { lower, upper } = sweep(axis, n, qs);
  qs.forEach((q, k) => {
    const lo = T.lowerBound(axis, q);
    const up = T.upperBound(axis, q);
    if (lo !== lower[k]) p.push(`${label}: lowerBound(${q}) ${lo}, brute ${lower[k]}`);
    if (up !== upper[k]) p.push(`${label}: upperBound(${q}) ${up}, brute ${upper[k]}`);
    const near = T.nearestIndex(axis, q);
    const want = lower[k] === 0 ? 0 : lower[k] === n ? n - 1 : q - T.timeAt(axis, lower[k] - 1) <= T.timeAt(axis, lower[k]) - q ? lower[k] - 1 : lower[k];
    if (near !== want) p.push(`${label}: nearest(${q}) ${near}, brute ${want}`);
  });
  for (let k = 0; k + 1 < qs.length; k += 2) {
    const [a, b] = qs[k] <= qs[k + 1] ? [k, k + 1] : [k + 1, k];
    const w = T.indexWindow(axis, qs[a], qs[b]);
    if (w.start !== lower[a] || w.end !== upper[b]) p.push(`${label}: window ${qs[a]}..${qs[b]} = ${w.start}..${w.end}, brute ${lower[a]}..${upper[b]}`);
  }
  return p;
}

export async function runDataChecks() {
  section('data: uniform detection');
  const m = manifest().files;
  const axes = [];
  const all = [
    ...GENERATED.map(([name, want, why]) => [name, m[name] ? join(OUT, m[name].file) : join(OUT, `${name}.missing`), want, why]),
    ...REAL_FILES.map(([file, want, why]) => [file, join(REAL, file.split('#')[0]), want, why]),
  ];
  for (const [label, path, want, why] of all) {
    await guard(`uniform detection: ${label}`, async () => {
      const got = await axisOf(label, path);
      if (!got) return;
      if (!got.x || got.x.length === 0) { expect(`uniform detection: ${label}`, ['no time axis read']); return; }
      const s = T.measureSpacing(got.x);
      const axis = T.detectTimeAxis(got.x);
      const p = [axis.kind !== want ? `detected ${axis.kind}, wanted ${want}` : ''];
      if (axis.kind === 'uniform') {
        if (!(axis.maxError <= T.UNIFORM_TOLERANCE * axis.dt)) p.push(`maxError ${axis.maxError} over the tolerance`);
        for (const i of [0, 1, axis.n >> 1, axis.n - 1]) if (Math.abs(T.timeAt(axis, i) - got.x[i]) > axis.maxError) p.push(`t[${i}] off by more than maxError`);
      }
      if (got.ds) {
        const pd = D.fromWaveformDataset(got.ds);
        if (pd.time.kind !== axis.kind) p.push(`the conversion gave ${pd.time.kind}`);
        if (T.axisLength(pd.time) !== got.x.length) p.push('the conversion changed the length');
        if (got.x.length >= 1000) axes.push([label, pd.time]);
      }
      expect(`uniform detection: ${label} (${why})`, p, `${want}; n ${s.n}, ascending ${s.ascending}, max step deviation ${e2(s.maxStepDeviation)}, max error ${e2(s.maxErrorSteps)} steps`);
    });
  }

  skip('uniform detection: matlab_v73.mat, py_data.h5, py_data.parquet, py_data.tdms', 'no reader yet (N1); their t is the one matlab_v6.mat and py_savez.npz hold');

  section('data: index lookup');
  await guard('index lookup on the fixtures', () => {
    const p = [];
    let queries = 0;
    axes.forEach(([label, axis], k) => {
      p.push(...lookupProblems(label, axis, 600, 100 + k));
      queries += 600;
    });
    expect(`lowerBound, upperBound, nearestIndex and indexWindow equal a linear sweep on ${axes.length} fixture axes`, p.slice(0, 5), `${queries} random queries (a third exactly on samples), uniform and ascending samples`);
  });
  await guard('index lookup, unsorted', async () => {
    const f = m['gen-xy-500k'];
    if (!f || !existsSync(join(OUT, f.file))) { skip('index lookup on an unsorted axis', 'fixture missing'); return; }
    const ds = await parseLikeWorker(f.file, readAb(join(OUT, f.file)));
    const axis = T.detectTimeAxis(ds.channels[0].values);
    const p = axis.kind === 'samples' && !axis.ascending ? lookupProblems('gen-xy-500k x', axis, 200, 9) : ['the spiral x was not seen as unsorted'];
    expect('nearestIndex scans an unsorted axis (gen-xy-500k x) like brute force; its window is every sample', p, '200 queries');
  });

  section('data: precision and memory');
  await guard('precision', async () => {
    const f = m['gen-10M-4ch'];
    if (!f || !existsSync(join(OUT, f.file))) { skip('precision on gen-10M-4ch', 'fixture missing'); return; }
    const ds = await parseLikeWorker(f.file, readAb(join(OUT, f.file)));
    const n = ds.x.length;
    const ch = ds.channels.length;
    const p = [];
    const per = (bytes) => bytes / (n / 1e6) / ch / 1e6;
    const rows = [];
    for (const [setting, type, bytes] of [['auto', Float64Array, 8], ['f64', Float64Array, 8], ['f32', Float32Array, 4]]) {
      const pd = D.fromWaveformDataset(ds, { precision: setting });
      const b = D.datasetBytes(pd);
      if (pd.time.kind !== 'uniform') p.push(`${setting}: time axis ${pd.time.kind}`);
      if (b.time !== 0) p.push(`${setting}: time axis holds ${b.time} bytes`);
      if (!pd.channels.every((c) => c.values instanceof type)) p.push(`${setting}: not every channel is ${type.name}`);
      if (b.values !== n * ch * bytes) p.push(`${setting}: ${b.values} bytes of values, wanted ${n * ch * bytes}`);
      // B-MEM: values plus a min/max pyramid at the values' precision with a base bucket of 8 (≈ 0.29 × values).
      const mem = per(b.values) * (1 + 2 / 8 / (1 - 1 / 8));
      const budget = bytes === 8 ? 10.5 : 5.5;
      if (!(mem <= budget)) p.push(`${setting}: ${mem.toFixed(2)} MB per M samples per channel, over ${budget}`);
      rows.push(`${setting} ${type.name} ${per(b.values).toFixed(2)} MB values (+ pyramid ${mem.toFixed(2)} MB) per M per channel`);
    }
    // Auto above 20M samples per channel stores 32-bit (resolved, not allocated here).
    if (P.resolvePrecision('auto', 20_000_001) !== 'f32' || P.resolvePrecision('auto', n) !== 'f64') p.push('auto does not switch at 20M');
    expect('B-MEM arithmetic: each precision gives its array type and bytes on gen-10M-4ch; uniform time holds 0 bytes', p, rows.join('; '));
    note('B-MEM pyramid today', 'lib/plotter/pyramid.ts still keeps float64 min/max and int32 indices per 4 samples (about 12 bytes per sample); the 0.29 × values pyramid is P2b, the measured B-MEM is P2c');
  });
}
