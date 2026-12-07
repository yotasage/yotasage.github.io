// N1c-2: NI TDMS (lib/waveforms/tdms.ts, lib/waveforms/stream/tdms.ts).
// 1. Synthetic files (fixtures/tdms.mjs, written from NI's format description independently of the reader): every
//    numeric type, booleans, complex, strings, properties of every type, contiguous and interleaved data in both byte
//    orders, segments without metadata, incremental metadata (added, changed, reordered, emptied objects), a time stamp
//    channel as X, two cut-off files, DAQmx raw data with linear and polynomial scaling and digital lines, NI scaling
//    on plain data. Channel names, values (exact), X, the clock time, units, digital kinds, what is not read and fields
//    against what the generator wrote.
// 2. Every file against npTDMS (ref-tdms.py, harness only): the synthetic files, the public npTDMS test files (manifest
//    source "nptdms") and the real py_data.tdms: every channel's values exact in float64 (unscaled where the reader
//    says it did not scale), X from the waveform properties or the time stamps, the clock time, and every channel of
//    X's length read or named as not read.
// 3. Hostile files stop with a reason (crafted counts and offsets, truncation at many points, flipped bytes).
// 4. The channel cap, float32 storage, the FFT tool, reading speed in Node.
// Without Python and npTDMS the npTDMS part SKIPs.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import * as importedStream from '../../../lib/waveforms/stream/index.ts';
import * as importedLimits from '../../../lib/waveforms/limits.ts';
import * as importedFft from '../../../lib/fft/data/parsers.ts';
import { findPython } from './check-mat5.mjs';
import { publicFiles } from './fixtures/public.mjs';
import { segment, tdmsHostile, tdmsSet, values } from './fixtures/tdms.mjs';
import { expect, HERE, REAL, section, skip } from './lib.mjs';

const stream = importedStream.default ?? importedStream;
const limits = importedLimits.default ?? importedLimits;
const fft = importedFft.default ?? importedFft;
const TMP = join(tmpdir(), 'plotter-harness-tdms');

async function read(bytes, name, precision = 'f64', chunkBytes = 4093) {
  try {
    return { r: await stream.streamWaveform(stream.byteSource(bytes), name, { precision }, { chunkBytes }) };
  } catch (e) {
    return { e };
  }
}

const f64 = (b64) => { const b = Buffer.from(b64, 'base64'); return new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const same = (a, b) => a === b || (Number.isNaN(a) && Number.isNaN(b));
const fieldsOf = (ds) => Object.fromEntries((ds.sourceInfo?.fields ?? []).map((f) => [f.key, f.value]));

/** The first index where two series differ, or -1 (`prefix`: `got` may be shorter). */
function differ(got, want, prefix = false) {
  if (!prefix && got.length !== want.length) return Math.min(got.length, want.length);
  if (got.length > want.length) return want.length;
  for (let i = 0; i < got.length; i++) if (!same(got[i], want[i])) return i;
  return -1;
}

function xWant(x) {
  if (x.values) return x.values;
  if (x.index !== undefined) return Array.from({ length: x.index }, (_, i) => i);
  return Array.from({ length: x.n }, (_, i) => x.t0 + i * x.dt);
}

async function syntheticChecks(set) {
  const p = [];
  for (const f of set) {
    const { r, e } = await read(f.bytes, f.name);
    if (e) { p.push(`${f.name}: ${e.message}`); continue; }
    const ds = r.ds;
    const w = f.want;
    const names = ds.channels.map((c) => c.name);
    if (names.join('|') !== Object.keys(w.channels).join('|')) p.push(`${f.name}: channels ${names.join(', ')}; want ${Object.keys(w.channels).join(', ')}`);
    for (const [name, want] of Object.entries(w.channels)) {
      const c = ds.channels.find((x) => x.name === name);
      if (!c) continue;
      const i = differ(c.values, want, w.prefix);
      if (i >= 0) p.push(`${f.name}: ${name}[${i}] ${c.values[i]} ≠ ${want[i]} (${c.values.length} of ${want.length})`);
    }
    const xi = differ(ds.x, xWant(w.x), w.prefix);
    if (xi >= 0) p.push(`${f.name}: X[${xi}] ${ds.x[xi]} ≠ ${xWant(w.x)[xi]} (${ds.x.length})`);
    if (ds.format !== 'tdms') p.push(`${f.name}: format ${ds.format}`);
    if (ds.xName !== w.xName || ds.xUnit !== w.xUnit) p.push(`${f.name}: X ${ds.xName} [${ds.xUnit}], want ${w.xName} [${w.xUnit}]`);
    if (w.timeOrigin !== undefined && (ds.timeOrigin ?? null) !== w.timeOrigin) p.push(`${f.name}: timeOrigin ${ds.timeOrigin}, want ${w.timeOrigin}`);
    for (const [name, u] of Object.entries(w.units ?? {})) if (ds.channels.find((c) => c.name === name)?.unit !== u) p.push(`${f.name}: ${name} unit "${ds.channels.find((c) => c.name === name)?.unit}", want "${u}"`);
    for (const name of w.digital ?? []) if (ds.channels.find((c) => c.name === name)?.kind !== 'digital') p.push(`${f.name}: ${name} not digital`);
    const fields = fieldsOf(ds);
    for (const [k, v] of Object.entries(w.fields ?? {})) if (fields[k] !== v) p.push(`${f.name}: field ${k} = ${fields[k]}, want ${v}`);
    for (const n of w.notRead ?? []) if (!(fields['Not read'] ?? '').includes(n)) p.push(`${f.name}: "Not read" lacks ${n}: ${fields['Not read']}`);
    if (w.warn && !ds.warnings.some((x) => w.warn.test(x))) p.push(`${f.name}: no warning ${w.warn}: ${ds.warnings.join(' | ')}`);
  }
  expect('synthetic TDMS files: every numeric type, booleans as digital, complex as real()/imag(), text not read, properties of every type as fields, contiguous and interleaved in both byte orders, segments without metadata, incremental metadata (added, changed, reordered, emptied), a time stamp channel as X, cut-off files read to the last whole chunk or row, DAQmx raw data with linear and polynomial scaling and digital lines, NI scaling on plain data; X, clock time, units, values exact', p, `${set.length} files: ${set.map((f) => f.name).join(', ')}`);
}

function npTdms(paths) {
  const py = findPython();
  if (!py) return { missing: 'Python not found' };
  const out = join(TMP, 'ref-tdms.json');
  const r = spawnSync(py[0], [...py[1], '-E', '-P', join(HERE, 'ref-tdms.py'), out, ...paths], { encoding: 'utf8', timeout: 300_000, windowsHide: true });
  const line = (r.stdout ?? '').trim().split('\n').pop() ?? '';
  try {
    const res = JSON.parse(line);
    return res.missing ? { missing: `npTDMS not importable (${res.missing})` } : JSON.parse(readFileSync(out, 'utf8'));
  } catch {
    return { missing: `ref-tdms.py failed: ${(r.stderr ?? '').trim().split('\n').pop()}` };
  }
}

/** Ours against npTDMS's reading of one file. */
function againstNpTdms(name, ds, ref) {
  const p = [];
  const label = (e, many) => (many ? `${e.group}/${e.channel}` : e.channel);
  const groups = new Set(ds.channels.map((c) => c.name.includes('/') ? 'many' : 'one'));
  const many = groups.has('many');
  const cut = ds.warnings.some((w) => /cut off|whole chunk/.test(w));
  for (const ch of ds.channels) {
    const m = /^(real|imag)\((.*)\)$/.exec(ch.name);
    // Several groups may hold a channel of the same name: the one of this length (one group's names are plain).
    const named = ref.channels.filter((x) => label(x, many) === (m ? m[2] : ch.name));
    const e = named.find((x) => x.re && f64(x.re).length === ch.values.length) ?? named[0];
    if (!e || e.error || !e.re) { p.push(`${name}: ${ch.name} not in npTDMS's reading${e?.error ? ` (${e.error})` : ''}`); continue; }
    const unscaled = ds.warnings.some((w) => w.includes(`${e.group}/${e.channel}`) && /unscaled/.test(w));
    const want = f64(unscaled && e.raw ? e.raw : m?.[1] === 'imag' ? e.im : e.re);
    const i = differ(ch.values, want, cut);
    if (i >= 0) p.push(`${name}: ${ch.name}[${i}] ${ch.values[i]} ≠ npTDMS ${want[i]} (${ch.values.length} of ${want.length})`);
  }
  // X.
  const n = ds.x.length;
  if (ds.sampleRateHz !== undefined) {
    const ref0 = ref.channels.find((e) => e.wf_increment !== undefined && e.re && f64(e.re).length >= n);
    if (ref0) for (let i = 0; i < n; i++) if (ds.x[i] !== (ref0.wf_start_offset ?? 0) + i * ref0.wf_increment) { p.push(`${name}: X[${i}] ${ds.x[i]} ≠ ${(ref0.wf_start_offset ?? 0) + i * ref0.wf_increment}`); break; }
    if (ref0?.start && ds.timeOrigin !== undefined) {
      const want = Number(BigInt(ref0.start[0]) - 2082844800n) + Number(BigInt(ref0.start[1])) / 2 ** 64;
      if (ds.timeOrigin !== want) p.push(`${name}: timeOrigin ${ds.timeOrigin} ≠ npTDMS ${want}`);
    }
  } else if (ds.xName === 'Time') {
    const ts = ref.channels.find((e) => e.ts);
    const want = ts ? f64(ts.re) : null;
    const xs = ts ? null : ref.channels.filter((e) => e.re).map((e) => f64(e.re)).find((v) => v.length >= n && differ(ds.x, v, cut) < 0);
    if (want && differ(ds.x, want, cut) >= 0) p.push(`${name}: X is not npTDMS's time stamps from the first`);
    if (!want && !xs) p.push(`${name}: X (${ds.xName}) is none of npTDMS's channels`);
  }
  // Every channel of X's length is read, is X or is named as not read.
  const notRead = fieldsOf(ds)['Not read'] ?? '';
  for (const e of ref.channels) {
    if (!e.re || f64(e.re).length !== n || e.ts) continue;
    const l = label(e, many);
    if (!ds.channels.some((c) => c.name === l || c.name === `real(${l})`) && !notRead.includes(`${e.group}/${e.channel}`) && differ(ds.x, f64(e.re)) >= 0) p.push(`${name}: npTDMS has ${e.group}/${e.channel} of ${n} values, not read`);
  }
  return p;
}

async function referenceChecks(set) {
  mkdirSync(TMP, { recursive: true });
  const synth = set.map((f) => { const path = join(TMP, f.name); writeFileSync(path, f.bytes); return path; });
  const pub = publicFiles().filter((e) => e.state === 'ok' && /\.tdms$/i.test(e.path)).map((e) => e.path);
  const real = ['py_data.tdms'].map((f) => join(REAL, f)).filter(existsSync);
  const paths = [...synth, ...pub, ...real];
  const ref = npTdms(paths);
  if (ref.missing) return skip('TDMS files against npTDMS', ref.missing);
  const p = [];
  let notes = 0;
  const refused = [];
  for (const path of paths) {
    const name = basename(path);
    const w = ref.files[name];
    const { r, e } = await read(readFileSync(path), name);
    const made = set.find((f) => f.name === name);
    if (w.error && made?.want.npTdmsRefuses?.test(w.error)) { refused.push(name); continue; }
    if (w.error) { p.push(`${name}: npTDMS refuses it (${w.error})`); continue; }
    if (e) { p.push(`${name}: ours refuses it (${e.message})`); continue; }
    p.push(...againstNpTdms(name, r.ds, w));
    notes += r.ds.channels.length;
  }
  if (pub.length === 0) skip('public npTDMS test files', 'not downloaded (npm run public)');
  expect(`TDMS files against npTDMS ${ref.version}: every channel exact in float64, X and the clock time as npTDMS gives them, every channel of X's length read or named`, p, `${paths.length} files (${synth.length} synthetic, ${pub.length} public: ${pub.map((x) => basename(x)).join(', ')}; ${real.length} real), ${notes} channels${refused.length ? `; npTDMS does not read ${refused.join(', ')} (complex raw data)` : ''}`);

  const q = [];
  const py = join(REAL, 'py_data.tdms');
  if (existsSync(py)) {
    const { r, e } = await read(readFileSync(py), 'py_data.tdms');
    const ds = r?.ds;
    if (e || ds.channels.map((c) => `${c.name}:${c.unit}`).join() !== 'v:V' || ds.xName !== 'Time' || ds.x.length !== 1000 || ds.sampleRateHz !== 1e6) q.push(`py_data.tdms: ${e?.message ?? `${ds.channels.map((c) => c.name)} X ${ds.xName} ${ds.x.length} ${ds.sampleRateHz}`}`);
  } else q.push('py_data.tdms missing (npm run real)');
  const dig = pub.find((x) => /Digital_Input/.test(x));
  if (dig) {
    const { r } = await read(readFileSync(dig), 'Digital_Input.tdms');
    const f = r ? fieldsOf(r.ds) : {};
    if (!r || r.ds.x.length !== 20000 || !/Decimated Data_Level1.*400 values/.test(f['Not read'] ?? '') || r.ds.timeOrigin === undefined) q.push(`Digital_Input.tdms: ${r ? `${r.ds.x.length} rows, not read ${f['Not read']}, origin ${r.ds.timeOrigin}` : 'refused'}`);
  }
  expect('the real py_data.tdms opens with v in V at 1 MHz; npTDMS\'s Digital_Input.tdms reads its full-rate group with clock time and names the decimated groups as not read', q, [existsSync(py) ? 'py_data.tdms' : '', dig ? 'Digital_Input.tdms' : ''].filter(Boolean).join(', '));
}

async function hostileChecks(set) {
  const p = [];
  let n = 0;
  for (const h of tdmsHostile()) {
    n++;
    const { e } = await read(h.bytes, h.name);
    if (!e || !(e.code === 'format' || e.name === 'WaveformLimitError') || !h.why.test(e.message)) p.push(`${h.name}: ${e ? e.message : 'read'} (want ${h.why})`);
  }
  // Truncation at many points and flipped bytes: a reading or a reason, nothing else.
  for (const f of set.filter((x) => ['types.tdms', 'daqmx.tdms', 'inter-be.tdms', 'incremental.tdms'].includes(x.name))) {
    const b = f.bytes;
    for (let cut = 16; cut < b.length; cut += Math.max(1, Math.floor(b.length / 97))) {
      n++;
      const { e } = await read(b.subarray(0, cut), f.name);
      if (e && e.code !== 'format' && e.name !== 'WaveformLimitError') p.push(`${f.name} cut at ${cut}: ${e.message}`);
    }
    for (let k = 0; k < 120; k++) {
      n++;
      const c = Buffer.from(b);
      const at = (k * 7919) % Math.min(c.length, 2000);
      c[at] ^= 1 << (k % 8);
      const { e } = await read(c, f.name);
      if (e && e.code !== 'format' && e.name !== 'WaveformLimitError' && !/rows|values|channels/.test(e.message)) p.push(`${f.name} byte ${at} flipped: ${e.message}`);
    }
  }
  expect('hostile TDMS files stop with a reason (2^31 objects or properties, a 4 GiB path, "as before" for an unseen channel, 2 dimensions, extended floats, unequal interleaved channels, DAQmx scalers past their row or a 0-byte row, metadata past the end or longer than its segment, 2^50 values claimed, text only); truncation and flipped bytes read or stop with a reason', p, `${n} files`);
}

async function capsFftSpeed(set) {
  const p = [];
  const types = set.find((f) => f.name === 'types.tdms');
  const cap = await limits.withWaveformLimits({ maxChannels: 2 }, () => read(types.bytes, 'types.tdms'));
  if (cap.e?.code !== 'channels') p.push(`15 channels over a cap of 2: ${cap.e?.message ?? 'read'}`);
  const f32 = await read(types.bytes, 'types.tdms', 'f32');
  if (f32.e) p.push(f32.e.message);
  else {
    if (!(f32.r.ds.channels.find((c) => c.name === 'f64')?.values instanceof Float32Array)) p.push('channels are not Float32Array at float32 precision');
    if (f32.r.ds.channels.find((c) => c.name === 'bool')?.kind !== 'digital') p.push('bool not digital at float32');
    if (!(f32.r.ds.x instanceof Float64Array)) p.push('X is not float64');
  }
  expect('TDMS: the channel cap holds; at float32 precision channels are Float32Array and X float64', p, 'types.tdms');

  const q = [];
  const clock = set.find((f) => f.name === 'clock.tdms');
  try {
    const ds = await fft.parseUploadedFile(new File([clock.bytes], 'bench.tdms'), 'fft1');
    const names = ds.columns.map((c) => c.name).join(', ');
    if (ds.format !== 'scope' || ds.rows !== 1000 || !/^Time.*, Ch1, Ch2$/.test(names)) q.push(`FFT: ${ds.format}, ${ds.rows} rows, columns ${names}`);
    if (ds.data[1][100] !== clock.want.channels.Ch1[100]) q.push(`FFT: Ch1[100] = ${ds.data[1][100]}`);
  } catch (e) {
    q.push(`FFT tool: ${e.message}`);
  }
  expect('the FFT tool opens a .tdms through the plotter\'s reader (by content)', q, 'bench.tdms, Ch1 and Ch2');

  // 4 channels × 2.5 M doubles in 250 segments of 10 000 values each (a logger's file), then interleaved int16.
  const n = 10_000;
  const segs = [];
  const v = values('f64', Array.from({ length: n }, (_, i) => Math.sin(i / 100)));
  const data = Buffer.concat([v, v, v, v]);
  segs.push(segment({ objects: ['a', 'b', 'c', 'd'].map((c) => ({ g: 'L', c, idx: { type: 'f64', n }, props: [['wf_increment', 'f64', 1e-6]] })), data }));
  for (let k = 1; k < 250; k++) segs.push(segment({ data }));
  const big = Buffer.concat(segs);
  const t0 = performance.now();
  const { r, e } = await read(big, 'speed.tdms', 'f64', 1 << 20);
  const ms = performance.now() - t0;
  expect('reading speed: 4 × 2.5 M doubles (80 MB) in 250 segments, in Node', e || r.ds.x.length !== 250 * n || r.ds.channels[3].values[250 * n - 1] !== Math.sin((n - 1) / 100) ? [e?.message ?? 'values differ'] : [], `${ms.toFixed(0)} ms (${(big.length / 2 ** 20 / (ms / 1000)).toFixed(0)} MB/s)`);
}

export async function runTdmsChecks() {
  section('NI TDMS (N1c-2)');
  const set = tdmsSet();
  await syntheticChecks(set);
  await referenceChecks(set);
  await hostileChecks(set);
  await capsFftSpeed(set);
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/')}`) {
  const { printSummary } = await import('./lib.mjs');
  const t0 = performance.now();
  await runTdmsChecks();
  process.exit(printSummary(t0) ? 1 : 0);
}
