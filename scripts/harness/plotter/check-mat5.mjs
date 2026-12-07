// N1b-6: the MATLAB v5 `.mat` reader (lib/waveforms/mat5.ts, lib/waveforms/stream/mat5.ts).
// 1. Synthetic files (fixtures/mat5gen.mjs, written element by element from MathWorks' layout): every numeric class
//    stored in its own type and smaller ones, logical, complex, char, structs, nested structs, cells, matrices both
//    ways, a time vector, `fs` and `t0`, sparse, 3-D and nested-too-deep parts, in both byte orders, compressed and
//    not: channel names, units, kinds, X and the info dialog's fields against the generator's own values (exact),
//    and once at float32 precision.
// 2. scipy.io.loadmat (scipy as installed, harness only), run by ref-mat5.py with `python -E -P`, on the synthetic set,
//    every public scipy test file of fixtures/public-manifest.json and the MATLAB-made real fixtures: every channel's
//    values equal scipy's (exact in float64), every series of X's length scipy reads is a channel or X, and the files
//    scipy refuses are refused. Without Python or scipy: SKIP.
// 3. Hostile files stop before any large allocation: sizes past the end, dimension overflow, negative dimensions, long
//    names, deep nesting, decompression bombs (output past the inner tag's size; a declared size past the cap),
//    corrupt zlib data and checksums, truncation, data sizes that do not fit the dimensions, nested compression, the
//    channel cap. MATLAB v7.3 files are refused with the reason.
// 4. The FFT tool's `parseUploadedFile` opens a `.mat` by content; reading speed in Node.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { deflateSync } from 'node:zlib';
import * as importedStream from '../../../lib/waveforms/stream/index.ts';
import * as importedLimits from '../../../lib/waveforms/limits.ts';
import * as importedFft from '../../../lib/fft/data/parsers.ts';
import { cell, chr, compressed, element, header, matFile, MI, num, other, sparse, struct } from './fixtures/mat5gen.mjs';
import { publicFiles } from './fixtures/public.mjs';
import { expect, HERE, REAL, section, skip } from './lib.mjs';

const stream = importedStream.default ?? importedStream;
const limits = importedLimits.default ?? importedLimits;
const fft = importedFft.default ?? importedFft;
const TMP = join(tmpdir(), 'plotter-harness-mat5');

async function read(bytes, name, precision = 'f64') {
  try {
    return { r: await stream.streamWaveform(stream.byteSource(bytes), name, { precision }, { chunkBytes: 4093 }) };
  } catch (e) {
    return { e };
  }
}

const N = 257;
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const T = range(N, (i) => i * 1e-4);
const CLASS_VALUES = {
  double: range(N, (i) => Math.sin(i / 7) * 1e3 + 1 / 3),
  single: range(N, (i) => Math.fround(Math.cos(i / 5) * 12.5)),
  int8: range(N, (i) => ((i * 37) % 256) - 128),
  uint8: range(N, (i) => (i * 53) % 256),
  int16: range(N, (i) => ((i * 9973) % 65536) - 32768),
  uint16: range(N, (i) => (i * 40503) % 65536),
  int32: range(N, (i) => (i % 2 ? -1 : 1) * (i * 16777259 % 2147483647)),
  uint32: range(N, (i) => (i * 2654435761) % 4294967296),
  int64: range(N, (i) => BigInt.asIntN(64, (i % 2 ? -1n : 1n) * (BigInt(i) * 36028797018963971n + 5n))),
  uint64: range(N, (i) => BigInt.asUintN(64, BigInt(i) * 71777214294589695n + 1n)),
};
const asNum = (v) => (typeof v === 'bigint' ? Number(v) : v);

/** The synthetic set: name, builders, and what the reader must make of it. */
function synthetic() {
  const set = [];
  const classVars = [num('t', [1, N], T)];
  const want = {};
  for (const [cls, vals] of Object.entries(CLASS_VALUES)) {
    classVars.push(num(`v_${cls}`, cls === 'double' ? [1, N] : [N, 1], vals, { cls }));
    want[`v_${cls}`] = vals.map(asNum);
  }
  const small = range(N, (i) => (i % 200) - 100);
  classVars.push(num('d_as_int8', [1, N], small, { store: 'INT8' }), num('d_as_uint16', [N, 1], range(N, (i) => i * 255), { store: 'UINT16' }), num('lg', [1, N], range(N, (i) => (i >> 4) & 1), { cls: 'uint8', logical: true }));
  classVars.push(chr('v_double_unit', 'mV'), num('gain', [1, 1], [2.5]), chr('note', 'Probe 10:1, ünïcode'));
  want.d_as_int8 = small;
  want.d_as_uint16 = range(N, (i) => i * 255);
  want.lg = range(N, (i) => (i >> 4) & 1);
  set.push({ name: 'classes', vars: classVars, x: T, xName: 'Time', xUnit: 's', channels: want, units: { v_double: 'mV' }, digital: ['lg'], fields: { gain: '2.5', note: 'Probe 10:1, ünïcode', v_double_unit: 'mV' } });

  const ch1 = range(N, (i) => Math.sin(i / 3));
  const ch2 = range(N, (i) => i % 7);
  set.push({
    name: 'struct',
    vars: [struct('scope', [['time', num('', [N, 1], T)], ['ch1', num('', [N, 1], ch1)], ['ch2', num('', [1, N], ch2, { cls: 'int16' })], ['unit', chr('', 'V')], ['name', chr('', 'probe')], ['gain', num('', [1, 1], [2], { cls: 'uint8' })]]), chr('info', 'bench run 4')],
    x: T, xName: 'Time', xUnit: 's', channels: { 'scope.ch1': ch1, 'scope.ch2': ch2 }, units: { 'scope.ch1': 'V', 'scope.ch2': 'V' }, fields: { 'scope.name': 'probe', 'scope.gain': '2', info: 'bench run 4' },
  });

  const tr = [0, 1, 2].map((k) => range(N, (i) => Math.cos(i / (k + 2)) * (k + 1)));
  set.push({
    name: 'cell',
    vars: [cell('traces', [num('', [1, N], tr[0]), num('', [N, 1], tr[1], { cls: 'single', store: 'SINGLE' }), num('', [1, N], tr[2])]), num('fs', [1, 1], [2e6]), num('t0', [1, 1], [-1e-3])],
    x: range(N, (i) => -1e-3 + i * (1 / 2e6)), xName: 'Time', xUnit: 's', rate: 2e6, channels: { 'traces{1}': tr[0], 'traces{2}': tr[1].map(Math.fround), 'traces{3}': tr[2] }, fields: { fs: '2000000', t0: '-0.001' },
  });

  const re = range(N, (i) => Math.cos(i / 9));
  const im = range(N, (i) => -Math.sin(i / 9));
  const rei = range(N, (i) => i - 128);
  const imi = range(N, (i) => 3 * (i % 11) - 15);
  set.push({ name: 'complex', vars: [num('t', [N, 1], T), num('z', [1, N], re, { imag: im }), num('zi', [1, N], rei, { cls: 'int16', imag: imi })], x: T, xName: 'Time', xUnit: 's', channels: { 'real(z)': re, 'imag(z)': im, 'real(zi)': rei, 'imag(zi)': imi } });

  const y = range(N, (i) => i * i);
  const wide = [0, 1, 2].map((k) => range(N, (i) => k * 1000 + i));
  const wideCm = [];
  for (let j = 0; j < N; j++) for (let k = 0; k < 3; k++) wideCm.push(wide[k][j]);
  set.push({
    name: 'matrix',
    vars: [num('data', [N, 2], [...T, ...y]), num('wide', [3, N], wideCm), num('cal', [1, 5], [1, 2, 3, 4, 5])],
    x: T, xName: 'data(:,1)', xUnit: '', channels: { 'data(:,2)': y, 'wide(1,:)': wide[0], 'wide(2,:)': wide[1], 'wide(3,:)': wide[2] }, warn: /1 series not as long as X .*: cal\./,
  });

  const v1 = range(N, (i) => i / 10);
  const v2 = range(N, (i) => -i);
  let deep = num('', [1, N], v1);
  for (let d = 0; d < 3; d++) deep = struct('', [['d', deep]]);
  set.push({
    name: 'nested',
    vars: [struct('sim', [['time', num('', [N, 1], T)], ['signals', struct('', [['values', num('', [N, 2], [...v1, ...v2])], ['label', chr('', 'out')]])]]), struct('a', [['b', deep]]), sparse('S', 3, 3, [[0, 0, 1], [2, 1, 4]]), num('cube', [2, 2, 2], range(8, (i) => i))],
    x: T, xName: 'Time', xUnit: 's', channels: { 'sim.signals.values(:,1)': v1, 'sim.signals.values(:,2)': v2 }, fields: { 'sim.signals.label': 'out' },
    notRead: ['a.b.d (a struct inside 2 levels', 'S (a sparse matrix)', 'cube (a 2×2×2 array)'],
  });
  return set;
}

const same = (a, b) => a === b || (Number.isNaN(a) && Number.isNaN(b));

function compareSpec(label, ds, s, f32 = false) {
  const p = [];
  const r = f32 ? Math.fround : (v) => v;
  if (ds.x.length !== s.x.length) return [`${label}: ${ds.x.length} points, want ${s.x.length}`];
  for (let i = 0; i < s.x.length; i++) if (ds.x[i] !== s.x[i]) { p.push(`${label}: x[${i}] ${ds.x[i]} ≠ ${s.x[i]}`); break; }
  if (ds.xName !== s.xName || ds.xUnit !== s.xUnit) p.push(`${label}: X "${ds.xName}" [${ds.xUnit}], want "${s.xName}" [${s.xUnit}]`);
  if (s.rate !== undefined && ds.sampleRateHz !== s.rate) p.push(`${label}: rate ${ds.sampleRateHz}`);
  const names = ds.channels.map((c) => c.name);
  if (names.join('|') !== Object.keys(s.channels).join('|')) p.push(`${label}: channels ${names.join(', ')}, want ${Object.keys(s.channels).join(', ')}`);
  for (const [name, want] of Object.entries(s.channels)) {
    const ch = ds.channels.find((c) => c.name === name);
    if (!ch) continue;
    const digital = s.digital?.includes(name);
    for (let i = 0; i < want.length; i++) if (!same(ch.values[i], digital ? want[i] : r(want[i]))) { p.push(`${label}: ${name}[${i}] ${ch.values[i]} ≠ ${want[i]}`); break; }
    if ((ch.kind === 'digital') !== !!digital) p.push(`${label}: ${name} is ${ch.kind}`);
    const unit = digital ? 'bit' : s.units?.[name] ?? '';
    if (ch.unit !== unit) p.push(`${label}: ${name} unit "${ch.unit}", want "${unit}"`);
  }
  const fields = Object.fromEntries((ds.sourceInfo?.fields ?? []).map((f) => [f.key, f.value]));
  for (const [k, v] of Object.entries(s.fields ?? {})) if (fields[k] !== v) p.push(`${label}: field ${k} = ${fields[k]}, want ${v}`);
  for (const n of s.notRead ?? []) if (!(fields['Not read'] ?? '').includes(n)) p.push(`${label}: "Not read" lacks ${n}: ${fields['Not read']}`);
  if (s.warn && !ds.warnings.some((w) => s.warn.test(w))) p.push(`${label}: warnings ${ds.warnings.join(' / ')}`);
  return p;
}

function findPython() {
  const cands = process.platform === 'win32' ? [['C:/Python314/python.exe', []], ['py', ['-3']], ['python', []]] : [['python3', []], ['python', []]];
  for (const [cmd, pre] of cands) {
    if (cmd.includes('/') && !existsSync(cmd)) continue;
    const r = spawnSync(cmd, [...pre, '-E', '-P', '-c', 'import sys'], { encoding: 'utf8', timeout: 20_000, windowsHide: true });
    if (r.status === 0) return [cmd, pre];
  }
  return null;
}

function reference(paths) {
  const py = findPython();
  if (!py) return { missing: 'Python not found' };
  const out = join(TMP, 'ref-mat5.json');
  const r = spawnSync(py[0], [...py[1], '-E', '-P', join(HERE, 'ref-mat5.py'), out, ...paths], { encoding: 'utf8', timeout: 300_000, windowsHide: true });
  const line = (r.stdout ?? '').trim().split('\n').pop() ?? '';
  let res;
  try { res = JSON.parse(line); } catch { return { missing: `ref-mat5.py failed: ${(r.stderr ?? '').trim().split('\n').pop()}` }; }
  if (res.missing) return { missing: `scipy not importable (${res.missing})` };
  return JSON.parse(readFileSync(out, 'utf8'));
}

const f64 = (b64) => { const b = Buffer.from(b64, 'base64'); return new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };

/** The series scipy's reading holds, labelled as the reader labels them (vectors; columns or rows of matrices). */
function refSeries(parts) {
  const out = new Map();
  for (const [path, e] of Object.entries(parts)) {
    // Parts deeper than the reader enters (two levels of structs or cells) are left out on purpose.
    if (!e.re || (path.match(/[.{]/g) ?? []).length > 2) continue;
    const all = { re: f64(e.re), im: e.im ? f64(e.im) : null };
    const numel = all.re.length;
    if (numel < 2 || e.shape.filter((d) => d > 1).length > 2) continue;
    const r = e.shape[0];
    const c = numel / r;
    const pick = (arr, from, len, stride) => (arr ? Float64Array.from({ length: len }, (_, j) => arr[from + j * stride]) : null);
    if (r === 1 || c === 1) out.set(path, { re: all.re, im: all.im });
    else if (r >= c) for (let k = 0; k < c; k++) out.set(`${path}(:,${k + 1})`, { re: all.re.subarray(k * r, (k + 1) * r), im: all.im?.subarray(k * r, (k + 1) * r) ?? null });
    else for (let k = 0; k < r; k++) out.set(`${path}(${k + 1},:)`, { re: pick(all.re, k, c, r), im: pick(all.im, k, c, r) });
  }
  return out;
}

/** Ours against scipy's reading: values of every channel, and every series of X's length present. */
function againstScipy(name, ds, ref) {
  const p = [];
  const series = refSeries(ref.parts);
  const ours = new Set();
  for (const ch of ds.channels) {
    const m = /^(real|imag)\((.*)\)$/.exec(ch.name);
    const label = m ? m[2] : ch.name;
    ours.add(label);
    const s = series.get(label);
    const want = s ? (m?.[1] === 'imag' ? s.im : s.re) : null;
    if (!want) { p.push(`${name}: ${ch.name} is not in scipy's reading`); continue; }
    if (want.length !== ch.values.length) { p.push(`${name}: ${ch.name} ${ch.values.length} values, scipy ${want.length}`); continue; }
    for (let i = 0; i < want.length; i++) if (!same(ch.values[i], want[i])) { p.push(`${name}: ${ch.name}[${i}] ${ch.values[i]} ≠ scipy ${want[i]}`); break; }
  }
  const missing = [...series].filter(([label, s]) => s.re.length === ds.x.length && !ours.has(label));
  const isX = (s) => s.re.every((v, i) => v === ds.x[i]);
  if (missing.length > 1 || (missing.length === 1 && !isX(missing[0][1]))) p.push(`${name}: scipy has ${missing.map((m) => m[0]).join(', ')} of ${ds.x.length} values, not read`);
  return p;
}

/** Files ours refuses although scipy reads them, with the reason (none expected). */
const REFUSED_ALTHOUGH_SCIPY_READS = {};

async function syntheticChecks() {
  mkdirSync(TMP, { recursive: true });
  const files = [];
  const p = [];
  let count = 0;
  for (const s of synthetic()) {
    for (const le of [true, false]) for (const compress of [false, true]) {
      const name = `${s.name}-${le ? 'le' : 'be'}${compress ? '-z' : ''}.mat`;
      const bytes = matFile(s.vars, { le, compress });
      const path = join(TMP, name);
      writeFileSync(path, bytes);
      files.push(path);
      const { r, e } = await read(bytes, name);
      count++;
      if (e) { p.push(`${name}: ${e.message}`); continue; }
      p.push(...compareSpec(name, r.ds, s));
      if (r.ds.sourceInfo?.byteOrder !== (le ? 'little' : 'big')) p.push(`${name}: byte order ${r.ds.sourceInfo?.byteOrder}`);
    }
  }
  expect('synthetic .mat: every numeric class (int64/uint64 past 2^53, values stored in smaller types), logical as digital, complex as real()/imag(), structs, nested structs, cells, matrices by columns and by rows, t / data(:,1) / fs and t0 as X, units, scalars and texts as fields, sparse, 3-D and too-deep parts listed as not read; both byte orders, compressed and not: exact', p, `${count} files`);

  const q = [];
  const cls = synthetic()[0];
  for (const le of [true, false]) {
    const { r, e } = await read(matFile(cls.vars, { le, compress: true }), 'f32.mat', 'f32');
    if (e) q.push(e.message);
    else {
      q.push(...compareSpec(`f32 ${le}`, r.ds, cls, true));
      if (!(r.ds.channels[0].values instanceof Float32Array)) q.push('channels are not Float32Array');
    }
  }
  expect('synthetic .mat at float32 precision: values rounded to float32, X and digital channels float64', q, 'classes, both orders');

  const notRead = [
    ['only a function handle and a sparse matrix', matFile([other('fh', 'function'), sparse('S', 2, 2, [[0, 0, 1]])]), /holds a function handle \(fh\), a sparse matrix \(S\)/],
    ['only scalars and text', matFile([num('a', [1, 1], [1]), chr('s', 'x')]), /holds only scalars and text/],
    ['an object (MCOS)', matFile([other('tbl', 'opaque')], { compress: true }), /a MATLAB object \(a table, string, datetime or class\) \(tbl\)/],
  ];
  const n = [];
  for (const [what, bytes, re] of notRead) {
    const { r, e } = await read(bytes, 'n.mat');
    if (r) n.push(`${what}: read (${r.ds.channels.length} channels)`);
    else if (e.params?.problem !== 'not-read' || !re.test(e.message)) n.push(`${what}: ${e.params?.problem} ${e.message}`);
  }
  expect('a .mat with nothing to plot is refused as "not read" naming what it holds', n, notRead.map((x) => x[0]).join('; '));
  return files;
}

async function scipyChecks(synthFiles) {
  const pub = publicFiles().filter((e) => e.state === 'ok' && /\.mat$/i.test(e.path) && !/_4\.2c_|_v73|hdf5/i.test(e.path));
  const real = ['matlab_v6.mat', 'matlab_v7.mat'].map((f) => join(REAL, f)).filter(existsSync);
  const paths = [...synthFiles, ...pub.map((e) => e.path), ...real];
  const ref = reference(paths);
  if (ref.missing) return skip('.mat files against scipy.io.loadmat', ref.missing);
  const p = [];
  const tally = { read: 0, refusedBoth: 0, notRead: 0 };
  for (const path of paths) {
    const name = basename(path);
    const want = ref.files[name];
    const { r, e } = await read(readFileSync(path), name);
    if (want.error) {
      if (r) p.push(`${name}: scipy refuses it (${want.error}), ours reads ${r.ds.channels.length} channels`);
      else tally.refusedBoth++;
      continue;
    }
    if (e) {
      const series = [...refSeries(want.parts).values()];
      if (e.params?.problem === 'not-read' && series.length === 0) tally.notRead++;
      else if (!REFUSED_ALTHOUGH_SCIPY_READS[name]) p.push(`${name}: ours refuses it (${e.message}); scipy reads ${series.length} series`);
      continue;
    }
    tally.read++;
    p.push(...againstScipy(name, r.ds, want));
  }
  expect(`.mat files against scipy ${ref.version}: channel values exact, every series of X's length read, files scipy refuses refused`, p, `${paths.length} files (${synthFiles.length} synthetic, ${pub.length} public, ${real.length} made by MATLAB): ${tally.read} read alike, ${tally.notRead} with nothing to plot (scipy: no series either), ${tally.refusedBoth} refused by both`);
}

function hostile() {
  const le = true;
  const hdr = header(le);
  const tag = (type, size) => { const b = Buffer.alloc(8); b.writeUInt32LE(type, 0); b.writeUInt32LE(size, 4); return b; };
  const good = matFile([num('t', [1, 50], range(50, (i) => i)), num('v', [1, 50], range(50, (i) => i * 2))], { compress: true });
  const z = deflateSync(Buffer.concat([tag(MI.MATRIX, 16), Buffer.alloc(16 << 20)]));
  const zz = deflateSync(Buffer.concat([tag(MI.MATRIX, 0xfffffff0), Buffer.alloc(1 << 20)]));
  let deep = num('', [1, 4], [1, 2, 3, 4]);
  for (let d = 0; d < 200; d++) deep = struct('', [['d', deep]]);
  const badSum = Buffer.from(good);
  badSum[badSum.length - 1] ^= 0xff;
  const badData = Buffer.from(good);
  badData[128 + 8 + 20] ^= 0x55;
  const small = Buffer.concat([hdr, tag(MI.MATRIX, 24), Buffer.from([0x06, 0x00, 0x07, 0x00, 6, 0, 0, 0]), Buffer.alloc(16)]);
  return [
    ['an element claiming 1 GB past the end', Buffer.concat([hdr, tag(MI.MATRIX, 1e9), Buffer.alloc(64)]), 'damaged', /past the end of the file/],
    ['dimensions 65536⁴ over 8 bytes of data', matFile([num('x', [65536, 65536, 65536, 65536], [1])]), 'damaged', /holds 8 bytes of double for 18446744073709552000 values|claims/],
    ['a negative dimension', matFile([num('x', [-1, 5], [1, 2, 3, 4, 5])]), 'damaged', /dimension -1/],
    ['a 2000-byte name', matFile([num('x'.repeat(2000), [1, 2], [1, 2])]), 'damaged', /array name is 2000 bytes/],
    ['structs nested 200 deep', matFile([struct('top', [['d', deep]])], { compress: true }), 'not-read', /a struct inside 2 levels/],
    ['a 16 MB inflate behind a 16-byte tag (bomb)', Buffer.concat([hdr, tag(MI.COMPRESSED, z.length), z]), 'damaged', /unpacks to more than the 24 bytes/],
    ['a compressed element declaring 4 GiB (bomb)', Buffer.concat([hdr, tag(MI.COMPRESSED, zz.length), zz]), 'unpacked', /would unpack to more than 2 GiB/],
    ['a wrong zlib checksum', badSum, 'damaged', /fails its checksum|does not unpack/],
    ['corrupt zlib data', badData, 'damaged', /does not unpack|fails its checksum/],
    ['a file cut in its data', matFile([num('v', [1, 100], range(100, (i) => i))]).subarray(0, 400), 'damaged', /past the end of the file/],
    ['16 bytes of data for 3 doubles', matFile([num('x', [1, 3], [1, 2])]), 'damaged', /holds 16 bytes of double for 3 values/],
    ['a compressed element inside a compressed element', Buffer.concat([hdr, compressed(le, compressed(le, num('v', [1, 3], [1, 2, 3])(le)))]), 'damaged', /inside another/],
    ['a small element claiming 7 bytes', small, 'damaged', /small element of 7 bytes/],
  ];
}

async function hostileChecks() {
  const p = [];
  const list = hostile();
  for (const [what, bytes, want, re] of list) {
    const t0 = performance.now();
    const { r, e } = await read(bytes, 'h.mat');
    const ms = performance.now() - t0;
    const got = e ? (e.params?.problem ?? e.code) : 'read';
    if (got !== want || !re.test(e?.message ?? '')) p.push(`${what}: ${got} ${e?.message ?? `${r.ds.channels.length} channels`}`);
    if (ms > 3000) p.push(`${what}: took ${ms.toFixed(0)} ms`);
  }
  const cap = await limits.withWaveformLimits({ maxChannels: 8 }, () => read(matFile([num('m', [20, 9], range(180, (i) => i))]), 'cap.mat'));
  if (cap.e?.code !== 'channels') p.push(`9 columns over a cap of 8: ${cap.e?.message ?? 'read'}`);
  const v73 = [join(REAL, 'matlab_v73.mat')].filter(existsSync);
  for (const path of v73) {
    const { e } = await read(readFileSync(path), basename(path));
    if (e?.params?.problem !== 'mat73' || !/saved with -v7\.3/.test(e.message)) p.push(`${basename(path)}: ${e?.message ?? 'read'}`);
  }
  expect('hostile .mat files stop with the reason before any large allocation (sizes, dimensions, names, nesting, bombs, zlib, truncation, channel cap); MATLAB v7.3 is refused naming -v7.3 and HDF5', p, `${list.length + 1} hostile files${v73.length ? ', matlab_v73.mat' : ''}`);
}

async function fftAndSpeed() {
  const p = [];
  const bytes = matFile([num('t', [1, 1024], range(1024, (i) => i / 1e4)), num('v', [1, 1024], range(1024, (i) => Math.sin(i / 10)))], { compress: true });
  const file = new File([bytes], 'scope.mat');
  try {
    const ds = await fft.parseUploadedFile(file, 'fft1');
    const names = ds.columns.map((c) => c.name).join(', ');
    if (ds.format !== 'scope' || ds.rows !== 1024 || !/^Time.*, v$/.test(names)) p.push(`FFT: ${ds.format}, ${ds.rows} rows, columns ${names}`);
    if (ds.data[1][100] !== Math.sin(10)) p.push(`FFT: v[100] = ${ds.data[1][100]}`);
  } catch (e) {
    p.push(`FFT tool: ${e.message}`);
  }
  expect('the FFT tool opens a .mat through the plotter\'s reader (by content)', p, 'scope.mat, t and v');

  const n = 10_000_000;
  const big = new Float64Array(n);
  for (let i = 0; i < n; i++) big[i] = i * 1e-3;
  const head = matFile([]);
  const le = true;
  const flags = Buffer.alloc(16);
  flags.writeUInt32LE(MI.UINT32, 0); flags.writeUInt32LE(8, 4); flags.writeUInt32LE(6, 8);
  const body = Buffer.concat([flags, element(le, MI.INT32, Buffer.from(new Int32Array([1, n]).buffer)), element(le, MI.INT8, Buffer.from('v')), element(le, MI.DOUBLE, Buffer.from(big.buffer), false)]);
  const bytesBig = Buffer.concat([head, element(le, MI.MATRIX, body, false)]);
  const t0 = performance.now();
  const r = await stream.streamWaveform(stream.byteSource(bytesBig), 'big.mat', { precision: 'f64' });
  const ms = performance.now() - t0;
  const ok = r.ds.channels[0].values[n - 1] === big[n - 1];
  expect('reading speed: 10 M doubles (80 MB, not compressed) in Node', ok ? [] : ['last value differs'], `${ms.toFixed(0)} ms`);
}

export async function runMat5Checks() {
  section('MATLAB .mat v5 (N1b-6)');
  const files = await syntheticChecks();
  await scipyChecks(files);
  await hostileChecks();
  await fftAndSpeed();
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/')}`) {
  const { printSummary } = await import('./lib.mjs');
  const t0 = performance.now();
  await runMat5Checks();
  process.exit(printSummary(t0) ? 1 : 0);
}
