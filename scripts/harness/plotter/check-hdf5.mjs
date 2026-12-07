// N1c-1: HDF5 and MATLAB v7.3 through h5wasm (lib/waveforms/stream/hdf5.ts, lib/waveforms/h5runtime.ts), with
// h5wasm's Node build (lib/waveforms/h5node.ts) in place of the browser's /h5wasm/ (the ui area "formats" loads that).
// 1. Synthetic files written by h5py (ref-hdf5.py make, h5py as installed, harness only): groups, chunked data with
//    gzip, shuffle and Fletcher-32, big-endian and 64-bit integers, bool, complex, 2-D both ways, units and the time
//    axis from attributes, a dimension scale, a v7.3 layout (MATLAB_class, #refs#, struct arrays, cells), a cell that
//    holds itself; what is not read (3-D, compound tables, references, LZF, groups too deep, sparse) listed. Channel
//    names, X, units, kinds and fields against what the generator says (made.json).
// 2. Every channel's values against h5py's reading (ref-hdf5.py dump), exact in float64, and every series of X's length
//    read, on the synthetic files, the real fixtures (py_data.h5, matlab_v73.mat), the public h5py and scipy files and,
//    where MATLAB is installed, the same rich set of variables saved with -v7 and -v7.3 (fixtures/real/mkmat73.m):
//    the v7.3 reading equals the v7 reading (itself checked against scipy in check-mat5.mjs).
// 3. Hostile files stop with a reason: truncation at many points, flipped bytes, a dataset claiming 2^33 values,
//    128 MiB chunks, the channel cap. 4. The FFT tool opens a .h5; reading speed in Node.
// Without Python and h5py: the h5py parts SKIP; without MATLAB: the v7/v7.3 comparison SKIPs.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import * as importedStream from '../../../lib/waveforms/stream/index.ts';
import * as importedLimits from '../../../lib/waveforms/limits.ts';
import * as importedFft from '../../../lib/fft/data/parsers.ts';
import * as importedRt from '../../../lib/waveforms/h5runtime.ts';
import * as importedNode from '../../../lib/waveforms/h5node.ts';
import { findPython } from './check-mat5.mjs';
import { publicFiles } from './fixtures/public.mjs';
import { expect, HERE, REAL, section, skip } from './lib.mjs';

const stream = importedStream.default ?? importedStream;
const limits = importedLimits.default ?? importedLimits;
const fft = importedFft.default ?? importedFft;
const rt = importedRt.default ?? importedRt;
const h5node = importedNode.default ?? importedNode;
const TMP = join(tmpdir(), 'plotter-harness-hdf5');
const MATLAB = ['C:/Program Files/MATLAB/R2023a/bin/matlab.exe', '/usr/local/MATLAB/R2023a/bin/matlab'].find(existsSync);

async function read(bytes, name, precision = 'f64') {
  try {
    return { r: await stream.streamWaveform(stream.byteSource(bytes), name, { precision }, { chunkBytes: 4093 }) };
  } catch (e) {
    return { e };
  }
}

const f64 = (b64) => { const b = Buffer.from(b64, 'base64'); return new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const same = (a, b) => a === b || (Number.isNaN(a) && Number.isNaN(b));
const isMat = (name) => /\.mat$/i.test(name);

function python(args, timeout = 300_000) {
  const py = findPython();
  if (!py) return { missing: 'Python not found' };
  const r = spawnSync(py[0], [...py[1], '-E', '-P', join(HERE, 'ref-hdf5.py'), ...args], { encoding: 'utf8', timeout, windowsHide: true });
  const line = (r.stdout ?? '').trim().split('\n').pop() ?? '';
  try {
    const res = JSON.parse(line);
    return res.missing ? { missing: `h5py not importable (${res.missing})` } : res;
  } catch {
    return { missing: `ref-hdf5.py failed: ${(r.stderr ?? '').trim().split('\n').pop()}` };
  }
}

/** The series h5py's reading holds, labelled as the reader labels them (MATLAB's or NumPy's style). */
function refSeries(parts, style) {
  const out = new Map();
  for (const [path, e] of Object.entries(parts)) {
    if (!e.re || (style === 'matlab' && (path.match(/[.{]/g) ?? []).length > 2)) continue;
    const all = { re: f64(e.re), im: e.im ? f64(e.im) : null };
    const numel = all.re.length;
    if (numel < 2 || e.shape.filter((d) => d > 1).length > 2) continue;
    const r = e.shape[0];
    const c = numel / r;
    const pick = (arr, from, len, stride) => (arr ? Float64Array.from({ length: len }, (_, j) => arr[from + j * stride]) : null);
    const col = (k) => (style === 'numpy' ? `${path}[${k}, :]` : `${path}(:,${k + 1})`);
    const row = (k) => (style === 'numpy' ? `${path}[:, ${k}]` : `${path}(${k + 1},:)`);
    if (r === 1 || c === 1) out.set(path, { ...all, logical: e.logical });
    else if (r >= c) for (let k = 0; k < c; k++) out.set(col(k), { re: all.re.subarray(k * r, (k + 1) * r), im: all.im?.subarray(k * r, (k + 1) * r) ?? null, logical: e.logical });
    else for (let k = 0; k < r; k++) out.set(row(k), { re: pick(all.re, k, c, r), im: pick(all.im, k, c, r), logical: e.logical });
  }
  return out;
}

/** Ours against h5py's reading: values of every channel and X, and every series of X's length present. */
function againstH5py(name, ds, ref) {
  const p = [];
  const series = refSeries(ref.parts, isMat(name) ? 'matlab' : 'numpy');
  const ours = new Set();
  for (const ch of ds.channels) {
    const m = /^(real|imag)\((.*)\)$/.exec(ch.name);
    const label = m ? m[2] : ch.name;
    ours.add(label);
    const s = series.get(label);
    const want = s ? (m?.[1] === 'imag' ? s.im : s.re) : null;
    if (!want) { p.push(`${name}: ${ch.name} is not in h5py's reading`); continue; }
    if (want.length !== ch.values.length) { p.push(`${name}: ${ch.name} ${ch.values.length} values, h5py ${want.length}`); continue; }
    for (let i = 0; i < want.length; i++) if (!same(ch.values[i], s.logical ? (want[i] ? 1 : 0) : want[i])) { p.push(`${name}: ${ch.name}[${i}] ${ch.values[i]} ≠ h5py ${want[i]}`); break; }
  }
  const isX = (s) => s.re.length === ds.x.length && s.re.every((v, i) => v === ds.x[i]);
  const xs = [...series.values()].filter(isX);
  // Parts the reader lists as not read (groups too deep, filters it lacks) are left out on purpose.
  const notRead = (ds.sourceInfo?.fields ?? []).find((f) => f.key === 'Not read')?.value.split('; ').map((s) => s.split(' (')[0]) ?? [];
  const listed = (label) => notRead.some((n) => label === n || label.startsWith(`${n}/`) || label.startsWith(`${n}.`) || label.startsWith(`${n}{`) || label.startsWith(`${n}[`) || label.startsWith(`${n}(`));
  const missing = [...series].filter(([label, s]) => s.re.length === ds.x.length && !ours.has(label) && !isX(s) && !listed(label));
  if (missing.length) p.push(`${name}: h5py has ${missing.map((m) => m[0]).join(', ')} of ${ds.x.length} values, not read`);
  if (ds.xName !== 'Sample' && ds.sampleRateHz === undefined && xs.length === 0) p.push(`${name}: X (${ds.xName}) is none of h5py's series`);
  return p;
}

async function syntheticChecks() {
  mkdirSync(TMP, { recursive: true });
  const made = python(['make', TMP]);
  if (made.missing) {
    skip('synthetic HDF5 files written by h5py', made.missing);
    return [];
  }
  const spec = JSON.parse(readFileSync(join(TMP, 'made.json'), 'utf8'));
  const p = [];
  for (const [file, s] of Object.entries(spec)) {
    const { r, e } = await read(readFileSync(join(TMP, file)), file);
    if (e) { p.push(`${file}: ${e.message}`); continue; }
    const ds = r.ds;
    const names = ds.channels.map((c) => c.name);
    if ([...names].sort().join('|') !== [...s.channels].sort().join('|')) p.push(`${file}: channels ${names.join(', ')}; want ${s.channels.join(', ')}`);
    if (ds.format !== (isMat(file) ? 'mat73' : 'hdf5')) p.push(`${file}: format ${ds.format}`);
    if (s.xUnit !== undefined && ds.xUnit !== s.xUnit) p.push(`${file}: X unit ${ds.xUnit}, want ${s.xUnit}`);
    if (s.rate && !(Math.abs(ds.sampleRateHz / s.rate - 1) < 1e-12)) p.push(`${file}: rate ${ds.sampleRateHz}, want ${s.rate}`);
    for (const [label, u] of Object.entries(s.units ?? {})) if (ds.channels.find((c) => c.name === label)?.unit !== u) p.push(`${file}: ${label} unit ${ds.channels.find((c) => c.name === label)?.unit}, want ${u}`);
    for (const label of s.digital ?? []) if (ds.channels.find((c) => c.name === label)?.kind !== 'digital') p.push(`${file}: ${label} not digital`);
    const fields = Object.fromEntries((ds.sourceInfo?.fields ?? []).map((f) => [f.key, f.value]));
    for (const [k, v] of Object.entries(s.fields ?? {})) if (fields[k] !== v) p.push(`${file}: field ${k} = ${fields[k]}, want ${v}`);
    for (const n of s.notRead ?? []) if (!(fields['Not read'] ?? '').includes(n)) p.push(`${file}: "Not read" lacks ${n}: ${fields['Not read']}`);
  }
  expect('synthetic HDF5 files (h5py): groups, chunked gzip/shuffle/Fletcher-32 data, big-endian and 64-bit integers, bool as digital, complex as real()/imag(), 2-D by columns and by rows, units and dt/t0 from attributes, a dimension scale as X, a v7.3 layout (MATLAB_class, struct, struct array, cell of references, char, logical, complex compound), a cell holding itself; 3-D, compound tables, references, LZF, groups 9 levels deep and sparse listed as not read', p, `${Object.keys(spec).length} files: ${Object.keys(spec).join(', ')}`);

  const q = [];
  const cap = await limits.withWaveformLimits({ maxChannels: 2 }, () => read(readFileSync(join(TMP, 'matrix.h5')), 'matrix.h5'));
  if (cap.e?.code !== 'channels') q.push(`5 series over a cap of 2: ${cap.e?.message ?? 'read'}`);
  const f32 = await read(readFileSync(join(TMP, 'chunked.h5')), 'chunked.h5', 'f32');
  if (f32.e) q.push(f32.e.message);
  else {
    const v = f32.r.ds.channels.find((c) => c.name === 'run1/w');
    if (!(v?.values instanceof Float32Array)) q.push('channels are not Float32Array at float32 precision');
    if (!(f32.r.ds.x instanceof Float64Array)) q.push('X is not float64');
  }
  expect('HDF5: the channel cap holds; at float32 precision channels are Float32Array and X float64', q, 'matrix.h5, chunked.h5');
  return Object.keys(spec).map((f) => join(TMP, f));
}

/** MATLAB-made rich files (-v7 and -v7.3), made once into TMP when MATLAB is installed. */
function matlabRich() {
  const files = ['rich_v7.mat', 'rich_v73.mat'].map((f) => join(TMP, f));
  if (files.every(existsSync)) return files;
  if (!MATLAB) return null;
  mkdirSync(TMP, { recursive: true });
  const cmd = `cd('${join(HERE, 'fixtures', 'real').replace(/'/g, "''")}'); mkmat73('${TMP.replace(/'/g, "''")}')`;
  spawnSync(MATLAB, ['-batch', cmd], { encoding: 'utf8', timeout: 300_000, windowsHide: true });
  return files.every(existsSync) ? files : null;
}

async function referenceChecks(synth) {
  const pub = publicFiles().filter((e) => e.state === 'ok' && (/\.(h5|hdf5)$/i.test(e.path) || e.expect === 'mat73'));
  const real = ['py_data.h5', 'matlab_v73.mat'].map((f) => join(REAL, f)).filter(existsSync);
  const rich = matlabRich();
  const paths = [...synth, ...pub.map((e) => e.path), ...real, ...(rich ? [rich[1]] : [])];
  const ref = python(['dump', join(TMP, 'ref-hdf5.json'), ...paths]);
  if (ref.missing) return skip('HDF5 files against h5py', ref.missing);
  const want = JSON.parse(readFileSync(join(TMP, 'ref-hdf5.json'), 'utf8'));
  const p = [];
  const tally = { read: 0, notRead: 0 };
  for (const path of paths) {
    const name = basename(path);
    const w = want.files[name];
    const { r, e } = await read(readFileSync(path), name);
    if (w.error) { p.push(`${name}: h5py refuses it (${w.error})`); continue; }
    if (e) {
      const series = [...refSeries(w.parts, isMat(name) ? 'matlab' : 'numpy').values()];
      if (e.params?.problem === 'not-read' && series.length === 0) tally.notRead++;
      else p.push(`${name}: ours refuses it (${e.message}); h5py reads ${series.length} series`);
      continue;
    }
    tally.read++;
    p.push(...againstH5py(name, r.ds, w));
  }
  expect(`HDF5 and v7.3 files against h5py ${want.version} (HDF5 ${want.hdf5}): channel values exact, every series of X's length read`, p, `${paths.length} files (${synth.length} synthetic, ${pub.length} public, ${real.length} real${rich ? ', rich_v73.mat by MATLAB' : ''}): ${tally.read} read alike, ${tally.notRead} with nothing to plot (h5py: no series either)`);

  // The real fixtures by name, and v7.3 against v7 (MATLAB's own files).
  const q = [];
  const py = join(REAL, 'py_data.h5');
  if (existsSync(py)) {
    const { r, e } = await read(readFileSync(py), 'py_data.h5');
    const ds = r?.ds;
    if (e || ds.channels.map((c) => `${c.name}:${c.unit}`).join() !== 'run1/v:V' || ds.xName !== 'Time' || ds.x.length !== 1000) q.push(`py_data.h5: ${e?.message ?? `${ds.channels.map((c) => c.name)} X ${ds.xName} ${ds.x.length}`}`);
  }
  const pairs = [['matlab_v7.mat', 'matlab_v73.mat'].map((f) => join(REAL, f)), ...(rich ? [rich] : [])].filter((x) => x.every(existsSync));
  for (const [v7, v73] of pairs) {
    const a = (await read(readFileSync(v7), basename(v7))).r?.ds;
    const b = (await read(readFileSync(v73), basename(v73))).r?.ds;
    if (!a || !b) { q.push(`${basename(v73)}: not read`); continue; }
    const bm = new Map(b.channels.map((c) => [c.name, c]));
    if (a.channels.length !== b.channels.length) q.push(`${basename(v73)}: ${b.channels.length} channels, -v7 ${a.channels.length}`);
    for (const c of a.channels) {
      const o = bm.get(c.name);
      if (!o) { q.push(`${basename(v73)}: no ${c.name}`); continue; }
      if (o.unit !== c.unit || o.kind !== c.kind) q.push(`${basename(v73)}: ${c.name} ${o.unit}/${o.kind}, -v7 ${c.unit}/${c.kind}`);
      for (let i = 0; i < c.values.length; i++) if (!same(c.values[i], o.values[i])) { q.push(`${basename(v73)}: ${c.name}[${i}] ${o.values[i]} ≠ ${c.values[i]}`); break; }
    }
    if (a.xName !== b.xName || a.xUnit !== b.xUnit || a.x.some((v, i) => v !== b.x[i])) q.push(`${basename(v73)}: X ${b.xName} ${b.xUnit}, -v7 ${a.xName} ${a.xUnit}`);
    const fa = Object.fromEntries((a.sourceInfo?.fields ?? []).map((f) => [f.key, f.value]));
    const fb = Object.fromEntries((b.sourceInfo?.fields ?? []).map((f) => [f.key, f.value]));
    for (const [k, v] of Object.entries(fa)) if (!/^(Header|Saved as|Not read)$/.test(k) && fb[k] !== v) q.push(`${basename(v73)}: field ${k} = ${fb[k]}, -v7 ${v}`);
    const notRead = (f) => (f['Not read'] ?? '').split('; ').map((s) => s.split(' (')[0]).filter((s) => s !== 'MCOS').sort().join();
    if (rich && v73 === rich[1] && !/fh.*nest\.inner\.deep.*sp.*st.*tb/.test(notRead(fb))) q.push(`${basename(v73)}: not read ${fb['Not read']}`);
  }
  if (!rich) skip('rich -v7 / -v7.3 pair', MATLAB ? 'MATLAB did not write the files' : 'MATLAB not installed');
  expect('MATLAB v7.3 files read as their -v7 twins: same channels, values, units, kinds, X and fields; the real py_data.h5 opens with run1/v in V over Time', q, pairs.map((x) => basename(x[1])).join(', ') || 'no pairs');
}

/** Writes a file with h5wasm's Node build (for files h5py would not make). */
async function h5write(name, build) {
  const h5 = await import('h5wasm/node');
  await h5.ready;
  const path = join(TMP, name);
  const f = new h5.File(path, 'w');
  build(f);
  f.close();
  return readFileSync(path);
}

async function hostileChecks() {
  mkdirSync(TMP, { recursive: true });
  const p = [];
  const base = await h5write('host-base.h5', (f) => {
    const g = f.create_group('run');
    g.create_dataset({ name: 't', data: Float64Array.from({ length: 20000 }, (_, i) => i * 1e-6) });
    g.create_dataset({ name: 'v', data: Float64Array.from({ length: 20000 }, (_, i) => Math.sin(i / 50)), chunks: [1000], compression: 6 });
    g.create_attribute('units', 'V');
  });
  const ok = (e) => e && e.code === 'format' && /^(damaged|not-read)$/.test(e.params?.problem ?? '');
  let n = 0;
  const cuts = [0.02, 0.05, 0.1, 0.2, 0.3, 0.5, 0.7, 0.9, 0.99].map((x) => Math.floor(base.length * x));
  for (const cut of cuts) {
    n++;
    const t0 = performance.now();
    const { r, e } = await read(base.subarray(0, cut), 'cut.h5');
    if (r) p.push(`cut at ${cut}: read ${r.ds.channels.length} channels`);
    else if (!ok(e)) p.push(`cut at ${cut}: ${e?.name} ${e?.message}`);
    if (performance.now() - t0 > 3000) p.push(`cut at ${cut}: slow`);
  }
  for (let k = 1; k <= 12; k++) {
    n++;
    const b = Buffer.from(base);
    for (let j = 0; j < 8; j++) b[Math.floor((b.length * (k * 8 + j)) / 104)] ^= 0x5a;
    const { e } = await read(b, 'flip.h5');
    if (e && !ok(e) && e.code !== 'rows') p.push(`flip ${k}: ${e.name} ${e.message}`);
  }
  const bomb = await h5write('host-bomb.h5', (f) => {
    f.create_dataset({ name: 'huge', data: new Float64Array(16), chunks: [16], maxshape: [null] }).resize([2 ** 33]);
  });
  n++;
  const b1 = await read(bomb, 'bomb.h5');
  if (!(b1.e?.params?.problem === 'not-read' && /more than a file of/.test(b1.e.message))) p.push(`2^33 values: ${b1.e?.message ?? 'read'}`);
  const chunky = await h5write('host-chunk.h5', (f) => {
    f.create_dataset({ name: 'big', data: new Float64Array(16), chunks: [2 ** 24], maxshape: [null] });
  });
  n++;
  const b2 = await read(chunky, 'chunk.h5');
  if (!(b2.e?.params?.problem === 'not-read' && /chunks of 128 MiB/.test(b2.e.message))) p.push(`128 MiB chunks: ${b2.e?.message ?? 'read'}`);
  expect('hostile HDF5 files stop with a reason before any large allocation (truncation, flipped bytes, 2^33 values in a small file, 128 MiB chunks)', p, `${n} files`);
}

async function fftAndSpeed() {
  const p = [];
  const bytes = await h5write('fft.h5', (f) => {
    f.create_dataset({ name: 't', data: Float64Array.from({ length: 1024 }, (_, i) => i / 1e4) });
    f.create_dataset({ name: 'v', data: Float64Array.from({ length: 1024 }, (_, i) => Math.sin(i / 10)) }).create_attribute('unit', 'V');
  });
  try {
    const ds = await fft.parseUploadedFile(new File([bytes], 'scope.h5'), 'fft1');
    const names = ds.columns.map((c) => c.name).join(', ');
    if (ds.format !== 'scope' || ds.rows !== 1024 || !/^Time.*, v$/.test(names)) p.push(`FFT: ${ds.format}, ${ds.rows} rows, columns ${names}`);
    if (ds.data[1][100] !== Math.sin(10)) p.push(`FFT: v[100] = ${ds.data[1][100]}`);
  } catch (e) {
    p.push(`FFT tool: ${e.message}`);
  }
  expect('the FFT tool opens a .h5 through the plotter\'s reader (by content)', p, 'scope.h5, t and v');

  const n = 10_000_000;
  const path = join(TMP, 'speed.h5');
  if (!existsSync(path)) await h5write('speed.h5', (f) => f.create_dataset({ name: 'v', data: Float64Array.from({ length: n }, (_, i) => Math.sin(i / 1000)), chunks: [65536], compression: 1 }));
  const big = readFileSync(path);
  const t0 = performance.now();
  const { r, e } = await read(big, 'speed.h5');
  const ms = performance.now() - t0;
  expect('reading speed: 10 M doubles (80 MB, gzip level 1, 64 Ki chunks) in Node', e || r.ds.channels[0].values[n - 1] !== Math.sin((n - 1) / 1000) ? [e?.message ?? 'last value differs'] : [], `${ms.toFixed(0)} ms (the Node runtime copies the ${(big.length / 2 ** 20).toFixed(0)} MiB file to a temporary file first)`);
}

export async function runHdf5Checks() {
  section('HDF5 and MATLAB v7.3 (N1c-1)');
  rt.setH5Runtime(h5node.nodeH5Runtime);
  const synth = await syntheticChecks();
  await referenceChecks(synth);
  await hostileChecks();
  await fftAndSpeed();
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/')}`) {
  const { printSummary } = await import('./lib.mjs');
  const t0 = performance.now();
  await runHdf5Checks();
  process.exit(printSummary(t0) ? 1 : 0);
}
