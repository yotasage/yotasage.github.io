// N1b-3a/3b: the Rigol .wfm readers (lib/waveforms/stream/rigolWfm.ts, rigolWfmOld.ts, rigolDho.ts), every family.
// 1. Hostile synthetic headers (fixtures/formats.mjs `rigolWfmBytes`, `rigolOldBytes`): samples past the end, a huge
//    memory depth, no channel enabled, a cut header, a DS2000 block past the end, and per N1b-3b family (DS1000E/D,
//    DS1000C, DS1000B, DS4000, DS6000, DHO) a block past the end or a cut header: each refused with the `damaged`
//    error before any allocation.
// 2. Every downloaded public Rigol `.wfm`, compared with RigolWFM (approved install I7) run
//    once by ref-keysight-bin.py (it dumps any file RigolWFM reads) with `python -E -P` and cached in
//    fixtures/out/rigolwfm-ref.json: channel names and point counts exact, volts exact (RigolWFM's float64
//    computation; the check allows 1 ulp), time start, step and last point within 1e-12 relative; the source record
//    names Rigol and the family (and the firmware where the family stores one). Without Python or RigolWFM the
//    comparison is a SKIP.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import * as importedDetect from '../../../lib/waveforms/detect.ts';
import * as importedStream from '../../../lib/waveforms/stream/index.ts';
import { rigolOldBytes, rigolWfmBytes } from './fixtures/formats.mjs';
import { publicFiles } from './fixtures/public.mjs';
import { expect, HERE, OUT, rel, section, skip } from './lib.mjs';

const detect = importedDetect.default ?? importedDetect;
const stream = importedStream.default ?? importedStream;
const REF = join(OUT, 'rigolwfm-ref.json');
const READ = new Set(['ds1000z', 'ds2000', 'ds1000e', 'ds1000c', 'ds1000b', 'ds4000', 'ds6000', 'dho']);
const FIRMWARE = new Set(['ds1000z', 'ds2000', 'ds4000', 'ds6000']);

async function read(bytes, name, precision = 'f64') {
  try {
    return { r: await stream.streamWaveform(stream.byteSource(bytes), name, { precision }, { chunkBytes: 4093 }) };
  } catch (e) {
    return { e };
  }
}

const ulp64 = (v) => {
  const a = Math.abs(v);
  return a === 0 ? 2 ** -1074 : 2 ** (Math.floor(Math.log2(a)) - 52);
};

async function hostile() {
  const codes = (n) => Uint8Array.from({ length: n }, (_, i) => (i * 37) & 255);
  const cases = [
    ['past-end.wfm', { family: 'ds1000z', channels: [1, 2], depth: 4000, data: codes(4000), cut: 1 }, /end past the end/],
    ['huge-depth.wfm', { family: 'ds1000z', channels: [1], depth: 0xfffffff0, data: codes(64) }, /end past the end/],
    ['no-channel.wfm', { family: 'ds1000z', channels: [], depth: 0, data: codes(0) }, /no channel is enabled/],
    ['cut-header.wfm', { family: 'ds1000z', channels: [1], depth: 8, data: codes(8), hSize: 0, cut: 200 }, /header ends past the end/],
    ['d2-past-end.wfm', { family: 'ds2000', heads: [{ on: true }], blocks: [codes(500)], len: 5000 }, /end past the end/],
    ['d2-no-channel.wfm', { family: 'ds2000', heads: [], blocks: [codes(100)] }, /no channel is enabled/],
    ['e-past-end.wfm', { old: 'ds1000e', points: 600, cut: 1 }, /end past the end/],
    ['e-roll-past-end.wfm', { old: 'ds1000e', points: 600, roll: 0xfffffff0 }, /end past the end/],
    ['c-past-end.wfm', { old: 'ds1000c', points: 700, two: true, cut: 1 }, /end past the end/],
    ['b-past-end.wfm', { old: 'ds1000b', points: 300, cut: 1 }, /end past the end/],
    ['b-huge-points.wfm', { old: 'ds1000b', points: 300, setPoints: 0x7ffffff0 }, /end past the end/],
    ['d4-past-end.wfm', { old: 'ds4000', points: 400, cut: 1 }, /end past the end/],
    ['d4-cut-header.wfm', { old: 'ds4000', points: 400, header: 590 }, /header ends past the end/],
    ['d6-past-end.wfm', { old: 'ds6000', points: 400, cut: 1 }, /end past the end/],
    ['dho-past-end.wfm', { old: 'dho', points: 500, cut: 1 }, /end past the end/],
    ['dho-no-end.wfm', { old: 'dho', points: 500, noEnd: true }, /metadata blocks end past the end/],
    ['dho-huge-count.wfm', { old: 'dho', points: 500, total: 3000000001 }, /sample count/],
  ];
  const p = [];
  let refused = 0;
  for (const [name, spec, want] of cases) {
    const bytes = spec.old ? rigolOldBytes(spec) : rigolWfmBytes(spec);
    const d = detect.detectFormat(bytes.subarray(0, detect.DETECT_HEAD_BYTES), bytes.subarray(bytes.length - 8), bytes.length, name);
    if (d.kind !== 'format' || d.format !== 'rigol-wfm') { p.push(`${name}: detected as ${d.kind} ${d.format ?? ''}`); continue; }
    const { e } = await read(bytes, name);
    if (!e) p.push(`${name}: not refused`);
    else if (e.params?.problem !== 'damaged' || !want.test(e.message)) p.push(`${name}: ${e.message}`);
    else refused++;
  }
  expect('hostile Rigol .wfm headers of every family are refused as damaged (samples past the end, huge depth, no channel, cut header)', p, `${refused}/${cases.length} refused`);
}

function findPython() {
  const cands = process.platform === 'win32' ? [['C:/Python314/python.exe', []], ['py', ['-3.14']], ['py', ['-3']], ['python', []]] : [['python3', []], ['python', []]];
  for (const [cmd, pre] of cands) {
    if (cmd.includes('/') && !existsSync(cmd)) continue;
    const r = spawnSync(cmd, [...pre, '-E', '-P', '-c', 'import sys'], { encoding: 'utf8', timeout: 20_000, windowsHide: true });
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
  const r = spawnSync(py[0], [...py[1], '-E', '-P', join(HERE, 'ref-keysight-bin.py'), REF, ...files.map((f) => f.path)], { encoding: 'utf8', timeout: 180_000, windowsHide: true });
  const line = (r.stdout ?? '').trim().split('\n').pop() ?? '';
  let out;
  try { out = JSON.parse(line); } catch { return { missing: `ref-keysight-bin.py failed: ${(r.stderr ?? '').trim().split('\n').pop()}` }; }
  if (out.missing) return { missing: `RigolWFM not importable (${out.missing})` };
  return JSON.parse(readFileSync(REF, 'utf8'));
}

async function publicSet() {
  const files = publicFiles().filter((e) => e.state === 'ok' && /\.wfm$/i.test(e.path));
  const ours = [];
  const others = [];
  for (const e of files) {
    const b = readFileSync(e.path);
    const u8 = new Uint8Array(b.buffer, b.byteOffset, b.length);
    const d = detect.detectFormat(u8.subarray(0, detect.DETECT_HEAD_BYTES), u8.subarray(u8.length - 8), u8.length, basename(e.path));
    if (d.kind !== 'format' || d.format !== 'rigol-wfm') continue;
    (READ.has(d.family) ? ours : others).push({ ...e, bytes: u8, family: d.family });
  }
  expect('every public Rigol .wfm is of a family the plotter reads', others.map((e) => `${basename(e.path)} (${e.family})`), `${ours.length} files: ${[...new Set(ours.map((e) => e.family))].join(', ')}`);
  if (ours.length === 0) return skip('public Rigol .wfm files against RigolWFM', 'none downloaded (npm run public)');
  const ref = reference(ours);
  if (ref.missing) return skip('public Rigol .wfm files against RigolWFM', `${ref.missing}; install with C:\\Python314\\python -m pip install RigolWFM (I7)`);
  const p = [];
  let points = 0;
  let channels = 0;
  let maxUlp = 0;
  let maxT = 0;
  for (const e of ours) {
    const name = basename(e.path);
    const want = ref.files[name];
    const { r, e: err } = await read(e.bytes, name);
    if (want.error) { p.push(`${name}: RigolWFM refuses it (${want.error})`); continue; }
    if (err) { p.push(`${name}: ${err.message}`); continue; }
    const analog = r.ds.channels.filter((c) => c.kind === 'analog');
    const names = want.channels.map((w) => w.name.replace(/\s+/g, ''));
    if (analog.map((c) => c.name).join('|') !== names.join('|')) p.push(`${name}: channels ${analog.map((c) => c.name).join(', ')}, RigolWFM ${names.join(', ')}`);
    want.channels.forEach((w, k) => {
      const c = analog[k];
      if (!c) return;
      channels++;
      if (c.values.length !== w.points) { p.push(`${name} ${c.name}: ${c.values.length} points, RigolWFM ${w.points}`); return; }
      points += w.points;
      const rb = Buffer.from(w.values, 'base64');
      const rv = new Float64Array(rb.buffer.slice(rb.byteOffset, rb.byteOffset + rb.length));
      for (let i = 0; i < rv.length; i++) {
        const d = Math.abs(c.values[i] - rv[i]);
        if (d === 0) continue;
        const u = d / ulp64(rv[i]);
        if (u > maxUlp) maxUlp = u;
        if (u > 1) { p.push(`${name} ${c.name}[${i}]: ${c.values[i]} vs ${rv[i]}`); break; }
      }
      const x = r.ds.x;
      const dt = w.points > 1 ? (w.tLast - w.t0) / (w.points - 1) : 0;
      const oursDt = x.length > 1 ? (x[x.length - 1] - x[0]) / (x.length - 1) : 0;
      const t0err = Math.abs(x[0] - w.t0) / Math.max(Math.abs(w.t0), Math.abs(dt) * w.points);
      maxT = Math.max(maxT, t0err, rel(oursDt, dt));
      if (t0err > 1e-12) p.push(`${name}: start ${x[0]} vs ${w.t0}`);
      if (rel(oursDt, dt) > 1e-12) p.push(`${name}: step ${oursDt} vs ${dt}`);
      const tl = Math.abs(x[x.length - 1] - w.tLast) / Math.max(Math.abs(w.tLast), Math.abs(dt) * w.points);
      maxT = Math.max(maxT, tl);
      if (tl > 1e-12) p.push(`${name}: last ${x[x.length - 1]} vs ${w.tLast}`);
    });
    const ins = r.ds.sourceInfo?.instrument;
    if (!ins || ins.vendor !== 'Rigol' || !ins.family || (FIRMWARE.has(e.family) && !ins.firmware)) p.push(`${name}: source record ${JSON.stringify(ins)}`);
  }
  expect(`public Rigol .wfm files of every family against RigolWFM ${ref.version ?? ''}`.trim(), p, `${ours.length} files: ${channels} channels, ${points} points; volts within ${maxUlp} ulp, time within ${maxT.toExponential(1)} relative`);
}

export async function runRigolWfmChecks() {
  section('Rigol .wfm, every family (N1b-3a, N1b-3b)');
  await hostile();
  await publicSet();
}
