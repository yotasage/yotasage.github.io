// N1b-2: the Keysight/Agilent and Rigol `.bin` reader (lib/waveforms/stream/keysightBin.ts).
// 1. The synthetic set of fixtures/formats.mjs (`keysightBinSet`: AG03 64-bit sizes, several waveforms and one on
//    another time axis, peak detect, logic pods and EXT, segments, Rigol codes, hostile headers), read through
//    `streamWaveform` and compared with the values that made them.
// 2. Every downloaded public `.bin` that is recognised as `keysight-bin`, compared with RigolWFM (approved install I7)
//    run once by ref-keysight-bin.py with `python -I` and cached in fixtures/out/keysight-ref.json: point counts
//    exact, values within 1 float32 ulp, time start and step within 1e-12 relative; a file RigolWFM refuses must be
//    refused here too. Without Python or RigolWFM the comparison is a SKIP.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import * as importedDetect from '../../../lib/waveforms/detect.ts';
import * as importedStream from '../../../lib/waveforms/stream/index.ts';
import { keysightBinFile, keysightBinSet } from './fixtures/formats.mjs';
import { publicFiles } from './fixtures/public.mjs';
import { expect, HERE, OUT, rel, section, skip } from './lib.mjs';

const detect = importedDetect.default ?? importedDetect;
const stream = importedStream.default ?? importedStream;
const REF = join(OUT, 'keysight-ref.json');

async function read(bytes, name, precision = 'f64') {
  try {
    return { r: await stream.streamWaveform(stream.byteSource(bytes), name, { precision }, { chunkBytes: 4093 }) };
  } catch (e) {
    return { e };
  }
}

const ulp32 = (v) => {
  const a = Math.abs(Math.fround(v));
  if (a === 0) return 2 ** -149;
  return 2 ** (Math.floor(Math.log2(a)) - 23);
};

async function synthetic() {
  const set = keysightBinSet();
  const p = [];
  let checked = 0;
  for (const e of set) {
    const bytes = keysightBinFile(e);
    const { r, e: err } = await read(bytes, e.name);
    const x = e.expect;
    if (x.damaged) {
      // Refused by the reader, or (a header past the detection's limits) not recognised at all.
      if (!err) p.push(`${e.name}: not refused`);
      else if (err.params?.problem === 'damaged' && !x.damaged.test(err.message)) p.push(`${e.name}: ${err.message}`);
      checked++;
      continue;
    }
    if (err) {
      p.push(`${e.name}: ${err.message}`);
      continue;
    }
    const ds = r.ds;
    const names = ds.channels.map((c) => c.name);
    if (names.join('|') !== x.names.join('|')) p.push(`${e.name}: channels ${names.join(', ')}, expected ${x.names.join(', ')}`);
    if (ds.x.length !== x.n) p.push(`${e.name}: ${ds.x.length} points`);
    if (rel(ds.x[0], x.t0) > 1e-12 || rel(ds.x[1] - ds.x[0], x.dt) > 1e-9) p.push(`${e.name}: axis ${ds.x[0]} + i·${ds.x[1] - ds.x[0]}`);
    if (x.warn && !ds.warnings.some((w) => x.warn.test(w))) p.push(`${e.name}: no warning ${x.warn}`);
    // Analog float32 buffers: exact against the bytes that were written.
    let wi = 0;
    for (const w of e.spec.waveforms) {
      for (const b of w.buffers) {
        if (b.bpp !== 4 || b.type === 6 || w.type === 6) continue;
        const ch = ds.channels.find((c, k) => k === wi && c.kind === 'analog');
        wi++;
        if (!ch) continue;
        const f = new Float32Array(b.bytes.buffer, b.bytes.byteOffset, b.bytes.length / 4);
        if (f.length !== ch.values.length) continue;
        for (let i = 0; i < f.length; i++) if (ch.values[i] !== f[i]) { p.push(`${e.name} ${ch.name}[${i}] ${ch.values[i]} ≠ ${f[i]}`); break; }
      }
    }
    for (const [name, fn] of Object.entries(x.codes ?? {})) {
      const ch = ds.channels.find((c) => c.name === name);
      for (let i = 0; ch && i < x.n; i++) if (ch.values[i] !== fn(i)) { p.push(`${e.name} ${name}[${i}] ${ch.values[i]} ≠ ${fn(i)}`); break; }
    }
    for (const [name, fn] of Object.entries(x.digital ?? {})) {
      const ch = ds.channels.find((c) => c.name === name);
      if (!ch || ch.kind !== 'digital' || !ch.digital) { p.push(`${e.name}: ${name} is not digital`); continue; }
      for (let i = 0; i < x.n; i++) if (ch.values[i] !== fn(i)) { p.push(`${e.name} ${name}[${i}]`); break; }
      let edges = 1;
      for (let i = 1; i < x.n; i++) if (fn(i) !== fn(i - 1)) edges++;
      if (ch.digital.times.length !== edges) p.push(`${e.name} ${name}: ${ch.digital.times.length} transitions, expected ${edges}`);
    }
    // At 32-bit storage the same values (float32 sources are exact in either).
    const f32 = await read(bytes, e.name, 'f32');
    if (f32.e) p.push(`${e.name} at f32: ${f32.e.message}`);
    else for (let c = 0; c < ds.channels.length; c++) if (ds.channels[c].kind === 'analog' && ds.channels[c].values[7] !== f32.r.ds.channels[c].values[7] && x.codes?.[ds.channels[c].name] === undefined) p.push(`${e.name} ${ds.channels[c].name} differs at f32`);
    checked++;
  }
  expect('synthetic .bin files read as written (AG03, axes, peak, logic, segments, Rigol codes, hostile)', p, `${checked}/${set.length} files`);
}

function findPython() {
  const cands = process.platform === 'win32' ? [['C:/Python314/python.exe', []], ['py', ['-3.14']], ['py', ['-3']], ['python', []]] : [['python3', []], ['python', []]];
  for (const [cmd, pre] of cands) {
    if (cmd.includes('/') && !existsSync(cmd)) continue;
    const r = spawnSync(cmd, [...pre, '-I', '-c', 'import sys'], { encoding: 'utf8', timeout: 20_000, windowsHide: true });
    if (r.status === 0) return [cmd, pre];
  }
  return null;
}

/** RigolWFM's values, from the cache when it covers every file, else from a new run. */
function reference(files) {
  const names = files.map((f) => basename(f.path));
  if (existsSync(REF)) {
    try {
      const j = JSON.parse(readFileSync(REF, 'utf8'));
      if (names.every((n) => j.files?.[n])) return j;
    } catch { /* run again */ }
  }
  const py = findPython();
  if (!py) return { missing: 'Python not found' };
  const r = spawnSync(py[0], [...py[1], '-I', join(HERE, 'ref-keysight-bin.py'), REF, ...files.map((f) => f.path)], { encoding: 'utf8', timeout: 120_000, windowsHide: true });
  const line = (r.stdout ?? '').trim().split('\n').pop() ?? '';
  let out;
  try { out = JSON.parse(line); } catch { return { missing: `ref-keysight-bin.py failed: ${(r.stderr ?? '').trim().split('\n').pop()}` }; }
  if (out.missing) return { missing: `RigolWFM not importable (${out.missing})` };
  return JSON.parse(readFileSync(REF, 'utf8'));
}

async function publicSet() {
  const files = publicFiles().filter((e) => e.state === 'ok' && /\.bin$/i.test(e.path));
  const ours = [];
  for (const e of files) {
    const b = readFileSync(e.path);
    const u8 = new Uint8Array(b.buffer, b.byteOffset, b.length);
    const d = detect.detectFormat(u8.subarray(0, detect.DETECT_HEAD_BYTES), u8.subarray(u8.length - 8), u8.length, basename(e.path));
    if (d.kind === 'format' && d.format === 'keysight-bin') ours.push({ ...e, bytes: u8 });
  }
  if (ours.length === 0) return skip('public .bin files against RigolWFM', 'no Keysight/Rigol .bin downloaded (npm run public)');
  const ref = reference(ours);
  if (ref.missing) return skip('public .bin files against RigolWFM', `${ref.missing}; install with C:\\Python314\\python -m pip install RigolWFM (I7)`);
  const p = [];
  let points = 0;
  let channels = 0;
  let refused = 0;
  for (const e of ours) {
    const name = basename(e.path);
    const want = ref.files[name];
    const { r, e: err } = await read(e.bytes, name);
    if (want.error) {
      if (!err) p.push(`${name}: RigolWFM refuses it (${want.error}), the plotter read it`);
      else refused++;
      continue;
    }
    if (err) { p.push(`${name}: ${err.message}`); continue; }
    const analog = r.ds.channels.filter((c) => c.kind === 'analog');
    if (analog.length !== want.channels.length) p.push(`${name}: ${analog.length} analog channels, RigolWFM ${want.channels.length}`);
    want.channels.forEach((w, k) => {
      const c = analog[k];
      if (!c) return;
      channels++;
      if (c.values.length !== w.points) { p.push(`${name} ${c.name}: ${c.values.length} points, RigolWFM ${w.points}`); return; }
      points += w.points;
      const rb = Buffer.from(w.values, 'base64');
      const rv = new Float64Array(rb.buffer.slice(rb.byteOffset, rb.byteOffset + rb.length));
      for (let i = 0; i < rv.length; i++) {
        if (Math.abs(c.values[i] - rv[i]) > ulp32(rv[i])) { p.push(`${name} ${c.name}[${i}]: ${c.values[i]} vs ${rv[i]}`); break; }
      }
      const x = r.ds.x;
      const dt = w.points > 1 ? (w.tLast - w.t0) / (w.points - 1) : 0;
      const ours0 = x[0];
      const oursDt = w.points > 1 ? (x[x.length - 1] - x[0]) / (x.length - 1) : 0;
      if (Math.abs(ours0 - w.t0) > 1e-12 * Math.max(Math.abs(w.t0), Math.abs(dt) * w.points)) p.push(`${name}: start ${ours0} vs ${w.t0}`);
      if (rel(oursDt, dt) > 1e-12) p.push(`${name}: step ${oursDt} vs ${dt}`);
    });
  }
  expect(`public .bin files against RigolWFM ${ref.version ?? ''}`.trim(), p, `${ours.length} files: ${channels} channels, ${points} points equal; ${refused} refused by both`);
}

export async function runKeysightChecks() {
  section('Keysight/Rigol .bin (N1b-2)');
  await synthetic();
  await publicSet();
}
