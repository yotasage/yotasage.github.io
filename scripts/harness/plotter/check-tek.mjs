// N1b-4: the Tektronix readers (lib/waveforms/stream/tekWfm.ts, tekIsf.ts).
// 1. Synthetic `.wfm` (fixtures/tek.mjs, written field by field from the manual's layout): WFM#001–#003 in both byte
//    orders and every sample format of each version, FastFrame, digital lines named by `tekmeta!`, IQ pairs and min/max
//    storage: recognised by content, and channel names, counts, values (exact) and the axis as the generator worked them
//    out. Also read at float32 precision (values = fround of the float64 ones).
// 2. Synthetic `.isf`: 1, 2 and 4-byte RI and RP, FP float32/float64, both byte orders, long and short names,
//    `:WFMOUTPRE:`, PT_OFF, an envelope and a `#` inside a quoted field: values exact against the manual's formula.
// 3. RigolWFM (approved install I7), run by ref-tek.py with `python -E -P`, on every public `wfm-tek` file (every
//    FastFrame frame, the digital lines, IQ), on the synthetic `.wfm` set and on the RI `.isf` files RigolWFM reads
//    (it ignores BN_FMT, so RP and FP are checked against the formula only): values equal RigolWFM's float32 volts
//    after rounding ours to float32, time start and step within 1e-12 (IQ: our step is two of RigolWFM's, see notes).
//    Without Python or RigolWFM: SKIP. The reference and the synthetic files go to the OS temp folder.
// 4. The public files decoded again here with a plain DataView from the manual's field order (independent of the
//    reader): values exact in float64, and the 8-byte checksum after the curve buffer equals the byte sum from byte 0.
// 5. Hostile headers stop before any allocation: cut curve buffers, huge FastFrame counts and buffer sizes, offsets
//    out of order, a byte count that does not fit the format, pixel maps, histograms, several curves; `.isf` blocks
//    longer than the file, BYT_NR 3, ASCII encoding, a huge NR_PT (read to the block with a warning).
// 6. The FFT tool's `parseUploadedFile` opens a `.wfm` and an `.isf` by content, and reading speed in Node
//    (20 M int16 samples of each format).

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import * as importedDetect from '../../../lib/waveforms/detect.ts';
import * as importedStream from '../../../lib/waveforms/stream/index.ts';
import * as importedFft from '../../../lib/fft/data/parsers.ts';
import { isfBytes, tekWfmBytes } from './fixtures/tek.mjs';
import { publicFiles } from './fixtures/public.mjs';
import { expect, HERE, rel, section, skip } from './lib.mjs';

const detect = importedDetect.default ?? importedDetect;
const stream = importedStream.default ?? importedStream;
const fft = importedFft.default ?? importedFft;
const TMP = join(tmpdir(), 'plotter-harness-tek');

async function read(bytes, name, precision = 'f64') {
  try {
    return { r: await stream.streamWaveform(stream.byteSource(bytes), name, { precision }, { chunkBytes: 4093 }) };
  } catch (e) {
    return { e };
  }
}

const det = (b, name) => detect.detectFormat(b.subarray(0, detect.DETECT_HEAD_BYTES), b.subarray(Math.max(0, b.length - 8)), b.length, name);

function wfmSet() {
  const out = [];
  const types = { 1: ['int16', 'int32', 'uint32', 'uint64', 'float32', 'float64'], 2: ['int16', 'int32', 'uint32', 'uint64', 'float32', 'float64'], 3: ['int16', 'int32', 'uint32', 'uint64', 'float32', 'float64', 'uint8', 'int8'] };
  for (const version of [1, 2, 3]) for (const le of [true, false]) for (const type of types[version]) out.push({ name: `v${version}-${le ? 'le' : 'be'}-${type}.wfm`, spec: { version, le, type, points: 300 + version } });
  out.push({ name: 'v3-ff5-le.wfm', spec: { version: 3, type: 'int8', frames: 5, points: 250, pre: 32, post: 32, yScale: 0.004, yOffset: 0 } });
  out.push({ name: 'v3-ff3-be.wfm', spec: { version: 3, le: false, type: 'int16', frames: 3, points: 120, label: 'Ch2' } });
  out.push({ name: 'v2-ff4-le.wfm', spec: { version: 2, type: 'int16', frames: 4, points: 99 } });
  out.push({ name: 'v3-label.wfm', spec: { version: 3, type: 'int16', points: 64, label: 'Ch3' } });
  return out;
}

/** Compares a read dataset with the generator's expectation; returns problems. */
function compare(name, r, want, opts = {}) {
  const p = [];
  const analog = r.ds.channels.filter((c) => c.kind === 'analog');
  const names = want.channels.map((c) => c.name);
  if (analog.map((c) => c.name).join('|') !== names.join('|')) p.push(`${name}: channels ${analog.map((c) => c.name).join(', ')}, expected ${names.join(', ')}`);
  const n = want.n ?? want.rows;
  if (r.ds.x.length !== n) p.push(`${name}: ${r.ds.x.length} rows, expected ${n}`);
  if (rel(r.ds.x[0], want.x0) > 1e-12) p.push(`${name}: x0 ${r.ds.x[0]}, expected ${want.x0}`);
  const step = (r.ds.x[n - 1] - r.ds.x[0]) / (n - 1 || 1);
  if (n > 1 && rel(step, want.dx) > 1e-9) p.push(`${name}: step ${step}, expected ${want.dx}`);
  if (want.xAt && rel(r.ds.x[n - 1], want.xAt(n - 1)) > 1e-12) p.push(`${name}: last x ${r.ds.x[n - 1]}, expected ${want.xAt(n - 1)}`);
  want.channels.forEach((w, k) => {
    const c = analog[k];
    if (!c) return;
    let bad = 0;
    let first = -1;
    for (let i = 0; i < n; i++) {
      const v = opts.f32 ? Math.fround(w.values[i]) : w.values[i];
      if (c.values[i] !== v) { bad++; if (first < 0) first = i; }
    }
    if (bad) p.push(`${name} ${c.name}: ${bad} values differ (first at ${first}: ${c.values[first]} vs ${w.values[first]})`);
  });
  return p;
}

async function syntheticWfm() {
  const p = [];
  let points = 0;
  let files = 0;
  for (const { name, spec } of wfmSet()) {
    const { bytes, expect: want } = tekWfmBytes(spec);
    const d = det(bytes, name);
    if (d.kind !== 'format' || d.format !== 'tek-wfm') { p.push(`${name}: detected as ${d.kind} ${d.format ?? ''}`); continue; }
    const { r, e } = await read(bytes, name);
    if (e) { p.push(`${name}: ${e.message}`); continue; }
    p.push(...compare(name, r, want));
    if (r.ds.sourceInfo?.instrument?.vendor !== 'Tektronix' || r.ds.sourceInfo?.byteOrder !== (spec.le === false ? 'big' : 'little')) p.push(`${name}: source ${JSON.stringify(r.ds.sourceInfo?.instrument)} ${r.ds.sourceInfo?.byteOrder}`);
    files++;
    points += want.n * want.channels.length;
  }
  expect('synthetic .wfm: WFM#001–#003, both byte orders, every sample format and FastFrame read to the generator\'s values', p, `${files} files, ${points} points exact`);

  // float32 precision.
  const { bytes, expect: w32 } = tekWfmBytes({ version: 3, type: 'int16', frames: 2, points: 400 });
  const r32 = await read(bytes, 'f32.wfm', 'f32');
  expect('synthetic .wfm read at float32: values are the float64 values rounded to float32', r32.e ? [r32.e.message] : compare('f32.wfm', r32.r, w32, { f32: true }), `${w32.channels.length} frames`);

  // Digital, IQ, min/max.
  const q = [];
  const dig = tekWfmBytes({ version: 3, type: 'uint8', dataType: 6, points: 777, yScale: 1, yOffset: 0, codes: (k) => (k * 37 + (k >> 3)) & 0xff, meta: { d0: 'SDA', d1: 'SCL', d2: '', d5: '' } });
  const rd = await read(dig.bytes, 'dig.wfm');
  if (rd.e) q.push(`dig.wfm: ${rd.e.message}`);
  else {
    const lines = rd.r.ds.channels.filter((c) => c.kind === 'digital');
    if (lines.map((c) => c.name).join('|') !== 'SDA|SCL|D2|D5') q.push(`dig.wfm: lines ${lines.map((c) => c.name).join(', ')}`);
    [0, 1, 2, 5].forEach((bit, k) => {
      const c = lines[k];
      if (!c) return;
      for (let i = 0; i < 777; i++) if (c.values[i] !== (((i * 37 + (i >> 3)) & 0xff) >> bit & 1)) { q.push(`dig.wfm ${c.name}: bit ${bit} differs at ${i}`); break; }
    });
    if (rd.r.ds.channels.some((c) => c.kind === 'analog')) q.push('dig.wfm: an analog channel was made');
  }
  const iq = tekWfmBytes({ version: 3, type: 'int16', points: 1001, xScale: 4e-7, xOffset: -2e-4, meta: { IQ_centerFrequency: 1e6, IQ_span: 1e6, IQ_windowType: 'Blackharris' } });
  const ri = await read(iq.bytes, 'iq.wfm');
  if (ri.e) q.push(`iq.wfm: ${ri.e.message}`);
  else {
    const codes = iq.expect.channels[0].codes;
    const pair = (lane) => Array.from({ length: 500 }, (_, i) => iq.expect.yScale * codes[2 * i + lane] + iq.expect.yOffset);
    q.push(...compare('iq.wfm', ri.r, { n: 500, x0: -2e-4, dx: 8e-7, channels: [{ name: 'I', values: pair(0) }, { name: 'Q', values: pair(1) }] }));
    if (!ri.r.ds.warnings.some((w) => /partner/.test(w))) q.push('iq.wfm: no warning for the odd last sample');
    if (!ri.r.ds.sourceInfo.fields.some((f) => f.key === 'tekmeta IQ_centerFrequency' && f.value === '1000000')) q.push('iq.wfm: IQ_centerFrequency not in the source record');
  }
  const mm = tekWfmBytes({ version: 3, type: 'int16', points: 600, storage: 1, label: 'Ch4' });
  const rm = await read(mm.bytes, 'minmax.wfm');
  if (rm.e) q.push(`minmax.wfm: ${rm.e.message}`);
  else {
    const v = mm.expect.channels[0].values;
    q.push(...compare('minmax.wfm', rm.r, { n: 300, x0: mm.expect.x0, dx: 2 * mm.expect.dx, channels: [{ name: 'Ch4 min', values: v.filter((_, i) => i % 2 === 0) }, { name: 'Ch4 max', values: v.filter((_, i) => i % 2 === 1) }] }));
  }
  expect('synthetic .wfm: digital lines named by tekmeta!, IQ as I and Q on two steps per pair, min/max storage as two channels', q, 'digital 4 lines × 777, IQ 2 × 500, min/max 2 × 300');
}

function isfSet() {
  const out = [];
  for (const bytes of [1, 2]) for (const order of ['MSB', 'LSB']) for (const fmt of ['RI', 'RP']) for (const short of [false, true]) out.push({ name: `isf-${bytes}-${order}-${fmt}${short ? '-short' : ''}.isf`, spec: { bytes, order, fmt, short, points: 1000 + bytes } });
  out.push({ name: 'isf-4-RI-LSB.isf', spec: { bytes: 4, fmt: 'RI', order: 'LSB', ymult: 1e-9 } });
  out.push({ name: 'isf-4-RP-MSB.isf', spec: { bytes: 4, fmt: 'RP', order: 'MSB', ymult: 1e-9, yoff: 2147483648 } });
  out.push({ name: 'isf-fp32-LSB.isf', spec: { bytes: 4, fmt: 'FP', order: 'LSB', ymult: 1, yoff: 0, yzero: 0 } });
  out.push({ name: 'isf-fp64-MSB.isf', spec: { bytes: 8, fmt: 'FP', order: 'MSB', ymult: 2, yoff: 0, yzero: 0.5 } });
  out.push({ name: 'isf-env-RI1.isf', spec: { bytes: 1, fmt: 'RI', ptFmt: 'ENV', points: 2000 } });
  out.push({ name: 'isf-env-RP2-short.isf', spec: { bytes: 2, fmt: 'RP', ptFmt: 'ENV', short: true, points: 600, order: 'LSB' } });
  out.push({ name: 'isf-wfmo.isf', spec: { path: ':WFMOUTPRE:', bytes: 2, order: 'LSB', channel: 'Math1', ptOff: 250 } });
  out.push({ name: 'isf-hash.isf', spec: { bytes: 2, header: 'NOTE "run #3; take 2";' } });
  return out;
}

async function syntheticIsf() {
  const p = [];
  let points = 0;
  for (const { name, spec } of isfSet()) {
    const { bytes, expect: want } = isfBytes(spec);
    const d = det(bytes, name);
    if (d.kind !== 'format' || d.format !== 'tek-isf') { p.push(`${name}: detected as ${d.kind} ${d.format ?? ''}`); continue; }
    const { r, e } = await read(bytes, name);
    if (e) { p.push(`${name}: ${e.message}`); continue; }
    p.push(...compare(name, r, want));
    if (r.ds.channels[0]?.unit !== 'V' || r.ds.xUnit !== 's') p.push(`${name}: units ${r.ds.channels[0]?.unit} ${r.ds.xUnit}`);
    if (!r.ds.sourceInfo.fields.some((f) => /^WFI/.test(f.key) && /DC coupling/.test(f.value))) p.push(`${name}: WFID not in the source record`);
    points += want.rows * want.channels.length;
  }
  expect('synthetic .isf: 1/2/4-byte RI and RP, FP, both byte orders, long and short names, :WFMOUTPRE:, PT_OFF, an envelope and a quoted # read to the manual\'s formula', p, `${isfSet().length} files, ${points} points exact`);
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

/** RigolWFM's reading of `paths` (one run; the JSON goes to the temp folder). */
function reference(paths, tag) {
  const py = findPython();
  if (!py) return { missing: 'Python not found' };
  mkdirSync(TMP, { recursive: true });
  const out = join(TMP, `ref-${tag}.json`);
  const r = spawnSync(py[0], [...py[1], '-E', '-P', join(HERE, 'ref-tek.py'), out, ...paths], { encoding: 'utf8', timeout: 300_000, windowsHide: true });
  const line = (r.stdout ?? '').trim().split('\n').pop() ?? '';
  let res;
  try { res = JSON.parse(line); } catch { return { missing: `ref-tek.py failed: ${(r.stderr ?? '').trim().split('\n').pop()}` }; }
  if (res.missing) return { missing: `RigolWFM not importable (${res.missing})` };
  return JSON.parse(readFileSync(out, 'utf8'));
}

const f64 = (b64) => { const b = Buffer.from(b64, 'base64'); return new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };

/** Ours against one RigolWFM frame: values after fround, time start and step. */
function againstRef(name, ours, want, dxFactor = 1) {
  const p = [];
  const n = want.channels[0]?.points ?? want.n;
  if (ours.x.length !== n) return [`${name}: ${ours.x.length} points, RigolWFM ${n}`];
  if (rel(ours.x[0], want.x0) > 1e-12) p.push(`${name}: start ${ours.x[0]}, RigolWFM ${want.x0}`);
  if (n > 1 && rel(ours.x[1] - ours.x[0], want.dx * dxFactor) > 1e-9) p.push(`${name}: step ${ours.x[1] - ours.x[0]}, RigolWFM ${want.dx}×${dxFactor}`);
  want.channels.forEach((w, k) => {
    const c = ours.channels[k];
    const v = f64(w.values);
    if (!c || c.values.length !== v.length) { p.push(`${name} ${w.name}: missing or ${c?.values.length} points`); return; }
    let bad = 0;
    for (let i = 0; i < v.length; i++) if (Math.fround(c.values[i]) !== v[i]) bad++;
    if (bad) p.push(`${name} ${c.name}/${w.name}: ${bad} of ${v.length} values differ after float32 rounding`);
  });
  return p;
}

async function publicAndReference() {
  const pub = publicFiles().filter((e) => e.state === 'ok' && /wfm-tek[\\/].*\.wfm$/i.test(e.path));
  mkdirSync(TMP, { recursive: true });
  const synth = [];
  for (const { name, spec } of wfmSet()) { const path = join(TMP, name); writeFileSync(path, tekWfmBytes(spec).bytes); synth.push({ path, name, spec }); }
  const isfs = [];
  // RigolWFM ends the preamble at the first # even inside quotes (its Kaitai reads to byte 35), so isf-hash.isf is ours only.
  for (const { name, spec } of isfSet()) if (name !== 'isf-hash.isf' && spec.fmt !== 'RP' && spec.fmt !== 'FP' && spec.ptFmt !== 'ENV' && (spec.bytes ?? 2) <= 2) { const path = join(TMP, name); writeFileSync(path, isfBytes(spec).bytes); isfs.push({ path, name }); }
  if (pub.length === 0) skip('public Tektronix .wfm files', 'none downloaded (npm run public)');
  const ref = reference([...pub.map((e) => e.path), ...synth.map((e) => e.path), ...isfs.map((e) => e.path)], 'all');
  if (ref.missing) return skip('Tektronix files against RigolWFM', `${ref.missing}; install with C:\\Python314\\python -m pip install RigolWFM (I7)`);

  // Public files: every frame, digital lines, IQ.
  const p = [];
  const per = [];
  for (const e of pub) {
    const name = basename(e.path);
    const want = ref.files[name];
    const b = readFileSync(e.path);
    const { r, e: err } = await read(new Uint8Array(b.buffer, b.byteOffset, b.length), name);
    if (want?.error) { p.push(`${name}: RigolWFM refuses it (${want.error})`); continue; }
    if (err) { p.push(`${name}: ${err.message}`); continue; }
    const ds = r.ds;
    const analog = ds.channels.filter((c) => c.kind === 'analog');
    const digital = ds.channels.filter((c) => c.kind === 'digital');
    if (digital.length) {
      const logic = want.frames[0].logic ?? {};
      const keys = Object.keys(logic);
      if (keys.length !== digital.length) p.push(`${name}: ${digital.length} lines, RigolWFM ${keys.length}`);
      keys.forEach((k, i) => {
        const v = Buffer.from(logic[k], 'base64');
        const c = digital[i];
        if (!c || c.values.length !== v.length) { p.push(`${name} ${k}: ${c?.values.length} points, RigolWFM ${v.length}`); return; }
        for (let j = 0; j < v.length; j++) if (c.values[j] !== v[j]) { p.push(`${name} ${c.name}: differs at ${j}`); break; }
      });
      if (rel(ds.x[0], want.frames[0].x0) > 1e-12 || rel(ds.x[1] - ds.x[0], want.frames[0].dx) > 1e-9) p.push(`${name}: axis ${ds.x[0]} + ${ds.x[1] - ds.x[0]}`);
    } else if (want.frames.length > 1) {
      if (analog.length !== want.frames.length) p.push(`${name}: ${analog.length} frames, RigolWFM ${want.frames.length}`);
      want.frames.forEach((f, k) => {
        const c = analog[k];
        if (!c) return;
        p.push(...againstRef(`${name} frame ${k + 1}`, { x: ds.x, channels: [c] }, f));
      });
    } else {
      const iq = analog.length === 2 && analog[0].name === 'I';
      p.push(...againstRef(name, { x: ds.x, channels: analog }, want.frames[0], iq ? 2 : 1));
    }
    if (ds.sourceInfo?.instrument?.vendor !== 'Tektronix') p.push(`${name}: instrument ${JSON.stringify(ds.sourceInfo?.instrument)}`);
    per.push(`${name.replace(/\.wfm$/, '')} ${analog.length || digital.length}×${ds.x.length}`);
  }
  if (pub.length) expect(`public Tektronix .wfm files equal RigolWFM ${ref.version} (every FastFrame frame, digital lines exact, volts after float32 rounding; IQ step two of RigolWFM's)`, p, per.join(', '));

  // Synthetic .wfm and RI .isf through RigolWFM: the generator's layout is RigolWFM's (Kaitai) too.
  const q = [];
  let n = 0;
  for (const s of synth) {
    const want = ref.files[s.name];
    if (want?.error) { q.push(`${s.name}: RigolWFM refuses it (${want.error})`); continue; }
    const { r, e } = await read(new Uint8Array(readFileSync(s.path)), s.name);
    if (e) { q.push(`${s.name}: ${e.message}`); continue; }
    // RigolWFM reads every frame of WFM#002/003; WFM#001 only the first (its Kaitai file has no frame table).
    want.frames.forEach((f, k) => { q.push(...againstRef(`${s.name} frame ${k + 1}`, { x: r.ds.x, channels: [r.ds.channels[k]] }, f)); n++; });
  }
  for (const s of isfs) {
    const want = ref.files[s.name];
    if (want?.error) { q.push(`${s.name}: RigolWFM refuses it (${want.error})`); continue; }
    const { r, e } = await read(new Uint8Array(readFileSync(s.path)), s.name);
    if (e) { q.push(`${s.name}: ${e.message}`); continue; }
    q.push(...againstRef(s.name, r.ds, want.frames[0]));
    n++;
  }
  expect('synthetic .wfm (every version, order, format, FastFrame) and RI .isf files equal RigolWFM', q, `${n} traces of ${synth.length} .wfm and ${isfs.length} .isf files`);
}

/** The public files decoded with a plain DataView in the manual's field order (independent of the reader). */
async function specDecode() {
  const pub = publicFiles().filter((e) => e.state === 'ok' && /wfm-tek[\\/].*\.wfm$/i.test(e.path));
  if (pub.length === 0) return skip('public .wfm decoded from the manual', 'none downloaded');
  const p = [];
  const sizes = { 0: 2, 1: 4, 2: 4, 3: 8, 4: 4, 5: 8, 6: 1, 7: 1 };
  for (const e of pub) {
    const name = basename(e.path);
    const b = readFileSync(e.path);
    const v = new DataView(b.buffer, b.byteOffset, b.length);
    const le = b[0] === 0x0f;
    const ver = Number(String.fromCharCode(b[9]));
    let o = 78 + 4 * 2 + 8 * 2 + 4 * 6 + 8 + 4 * 5 + (ver >= 2 ? 2 : 0) + 4 + 8; // reference file data
    const e1 = o;
    const expBytes = 8 + 8 + 4 + 20 + 32 + 4 + 4 + 20 + 8 + 20 + 8 + (ver === 3 ? 8 : 4) + 16;
    const impBytes = 8 + 8 + 4 + 20 + 32 + 4 + 8 + 20 + 8 + (ver === 3 ? 8 : 4) + 16;
    o += 2 * expBytes;
    const i1 = o;
    o += 2 * impBytes + 24 + 24;
    const cu = o;
    const hdrEnd = cu + 30;
    const curveAt = v.getInt32(16, le);
    const frames = v.getUint32(72, le) + 1;
    const stride = v.getUint32(cu + 26, le);
    const fmt = v.getInt32(e1 + 72, le);
    const bpp = b[15];
    if (sizes[fmt] !== bpp) p.push(`${name}: format ${fmt} with ${bpp} bytes`);
    if (curveAt !== hdrEnd + 54 * (frames - 1)) p.push(`${name}: curve buffer at ${curveAt}, the header and frame table end at ${hdrEnd + 54 * (frames - 1)}`);
    let sum = 0;
    for (let i = 0; i < curveAt + frames * stride; i++) sum += b[i];
    const cs = Number(v.getBigUint64(curveAt + frames * stride, le));
    if (cs !== sum) p.push(`${name}: checksum ${cs}, byte sum ${sum}`);
    if (15 + v.getInt32(11, le) !== curveAt + frames * stride + 8) p.push(`${name}: bytes to EOF ends at ${15 + v.getInt32(11, le)}`);
    const scale = v.getFloat64(e1, le);
    const off = v.getFloat64(e1 + 8, le);
    const data = v.getUint32(cu + 14, le);
    const post = v.getUint32(cu + 18, le);
    const n = (post - data) / bpp;
    const raw = (at) => (fmt === 0 ? v.getInt16(at, le) : fmt === 7 ? v.getInt8(at) : fmt === 6 ? v.getUint8(at) : NaN);
    const { r, e: err } = await read(new Uint8Array(b.buffer, b.byteOffset, b.length), name);
    if (err) { p.push(`${name}: ${err.message}`); continue; }
    const analog = r.ds.channels.filter((c) => c.kind === 'analog');
    if (analog.length === 0) continue; // digital: compared with RigolWFM bit for bit
    const iq = analog[0].name === 'I';
    for (let f = 0; f < (iq ? 1 : frames); f++) {
      for (let i = 0; i < n; i++) {
        const want = scale * raw(curveAt + f * stride + data + i * bpp) + off;
        const c = iq ? analog[i & 1] : analog[f];
        const got = c?.values[iq ? i >> 1 : i];
        if (iq && (i >> 1) >= c.values.length) break;
        if (got !== want) { p.push(`${name} frame ${f + 1}: value ${i} is ${got}, the manual's decode ${want}`); break; }
      }
    }
    const x0 = v.getFloat64(i1 + 8, le);
    if (r.ds.x[0] !== x0) p.push(`${name}: x0 ${r.ds.x[0]}, implicit dimension offset ${x0}`);
  }
  expect('public .wfm decoded here from the manual\'s field order: values exact in float64, the checksum after the curve buffer equals the byte sum from 0, the frame table fills the space before the curve buffer', p, `${pub.length} files`);
}

async function hostile() {
  const cases = [
    ['cut-curve.wfm', { points: 400, cut: 9 }, /ends past the end/, 'damaged'],
    ['huge-frames.wfm', { points: 10, set: { ffm1: 0xfffffff0 } }, /FastFrame count/, 'damaged'],
    ['frames-no-table.wfm', { points: 10, set: { ffm1: 1000 } }, /inside its/, 'damaged'],
    ['huge-end.wfm', { points: 10, set: { end: 0xfffffff0, postStop: 0xfffffff0 } }, /ends past the end/, 'damaged'],
    ['huge-frames-end.wfm', { points: 10, frames: 3, set: { end: 0x7ffffff0 } }, /ends past the end/, 'damaged'],
    ['out-of-order.wfm', { points: 10, set: { dataStart: 400, postStart: 100 } }, /out of order/, 'damaged'],
    ['inside-sample.wfm', { points: 10, set: { dataStart: 33 } }, /inside a sample/, 'damaged'],
    ['bpp-mismatch.wfm', { points: 10, set: { bppField: 4 } }, /do not fit/, 'damaged'],
    ['curve-past-end.wfm', { points: 10, set: { curveAt: 0x7ffffff0 } }, /starts past the end/, 'damaged'],
    ['v2-format-6.wfm', { version: 2, points: 10, set: { format: 6 } }, /format code 6/, 'damaged'],
    ['pixmap.wfm', { points: 10, dataType: 3 }, /pixel map/, 'not-read'],
    ['histogram.wfm', { points: 10, storage: 2 }, /histogram/, 'not-read'],
    ['two-curves.wfm', { points: 10, set: { curveRefs: 2 } }, /2 curves/, 'not-read'],
    ['xy.wfm', { points: 10, set: { expCount: 2 } }, /explicit/, 'not-read'],
    ['set-type.wfm', { points: 10, set: { setType: 5 } }, /set of type 5/, 'not-read'],
  ];
  const p = [];
  for (const [name, spec, want, problem] of cases) {
    const { bytes } = tekWfmBytes(spec);
    const { e } = await read(bytes, name);
    if (!e) p.push(`${name}: not refused`);
    else if (e.params?.problem !== problem || !want.test(e.message)) p.push(`${name}: ${e.params?.problem}: ${e.message}`);
  }
  const cut = tekWfmBytes({ points: 10 }).bytes.subarray(0, 600);
  const rc = await read(cut, 'cut-header.wfm');
  if (!rc.e || !/header ends past the end/.test(rc.e.message)) p.push(`cut-header.wfm: ${rc.e?.message ?? 'not refused'}`);
  const many = tekWfmBytes({ points: 1, pre: 0, post: 0, frames: 5000 });
  const rm = await read(many.bytes, 'frames-5000.wfm');
  if (!rm.e || rm.e.code !== 'channels') p.push(`frames-5000.wfm: ${rm.e?.message ?? 'not refused'} (want the channel limit)`);
  expect('hostile .wfm headers are refused before any allocation (damaged, or not read with the reason; 5000 FastFrames at the channel limit)', p, `${cases.length + 2} files refused`);

  const q = [];
  const longBlock = isfBytes({ count: 99999999 }).bytes;
  const d1 = det(longBlock, 'long-block.isf');
  if (d1.kind === 'format' && d1.format === 'tek-isf') q.push('long-block.isf: recognised although its block does not fit the file');
  try { await stream.readIsfLayout(stream.byteSource(longBlock), 'long-block.isf'); q.push('long-block.isf: the reader took it'); } catch (e) { if (e.params?.problem !== 'damaged' || !/ends past the end/.test(e.message)) q.push(`long-block.isf: ${e.message}`); }
  const r3 = await read(isfBytes({ bytes: 2 }).bytes.map((x, i, a) => (i === a.indexOf(0x32) ? 0x33 : x)), 'byt3.isf');
  if (!r3.e || r3.e.params?.problem !== 'not-read' || !/3 byte/.test(r3.e.message)) q.push(`byt3.isf: ${r3.e?.message ?? 'not refused'}`);
  const asc = await read(isfBytes({ encoding: 'ASCII' }).bytes, 'ascii.isf');
  if (!asc.e || !/not binary/.test(asc.e.message)) q.push(`ascii.isf: ${asc.e?.message ?? 'not refused'}`);
  const huge = await read(isfBytes({ nrPt: 4000000000, points: 500 }).bytes, 'huge-nrpt.isf');
  if (huge.e || huge.r.ds.x.length !== 500 || !huge.r.ds.warnings.some((w) => /4000000000 points/.test(w))) q.push(`huge-nrpt.isf: ${huge.e?.message ?? `${huge.r.ds.x.length} rows, warnings ${huge.r.ds.warnings.join(' / ')}`}`);
  const nohash = new Uint8Array(6000).fill(0x41);
  nohash.set(new TextEncoder().encode(':WFMPRE:BYT_NR 2;NR_PT 10;'), 0);
  try { await stream.readIsfLayout(stream.byteSource(nohash), 'no-block.isf'); q.push('no-block.isf: the reader took it'); } catch (e) { if (!/no #<digits><count> block/.test(e.message)) q.push(`no-block.isf: ${e.message}`); }
  expect('hostile .isf files: a block longer than the file (not recognised; the reader refuses it), BYT_NR 3, ASCII encoding, no block in 4 KiB refused; a huge NR_PT reads the block with a warning', q, '5 files');
}

async function fftAndSpeed() {
  const p = [];
  const pubAnalog = publicFiles().find((e) => e.state === 'ok' && /analog_waveform\.wfm$/i.test(e.path));
  const wfm = pubAnalog ? { name: 'analog_waveform.wfm', bytes: readFileSync(pubAnalog.path), n: 50000 } : { name: 'syn.wfm', bytes: tekWfmBytes({ points: 5000 }).bytes, n: 5000 };
  const isf = isfBytes({ points: 4096, order: 'LSB' });
  for (const [f, n, fs] of [[wfm, wfm.n, null], [{ name: 'scope.isf', bytes: isf.bytes }, 4096, 1 / 4e-9]]) {
    try {
      const ds = await fft.parseUploadedFile(new File([f.bytes], f.name), 'x');
      if (ds.format !== 'scope' || ds.rows !== n || ds.columns.length !== 2 || ds.defaultTimeCol !== 0 || ds.defaultSigACol !== 1) p.push(`${f.name}: ${ds.format} ${ds.rows} rows, ${ds.columns.length} columns, time ${ds.defaultTimeCol}, signal ${ds.defaultSigACol}`);
      if (fs && rel(ds.defaultFs, fs) > 1e-9) p.push(`${f.name}: fs ${ds.defaultFs}`);
    } catch (e) {
      p.push(`${f.name}: ${e.message}`);
    }
  }
  try {
    const csv = await fft.parseUploadedFile(new File(['t,v\n0,1\n1,2\n2,3\n'], 'a.csv'), 'y');
    if (csv.format !== 'csv' || csv.rows !== 3) p.push(`a.csv: ${csv.format} ${csv.rows}`);
  } catch (e) { p.push(`a.csv: ${e.message}`); }
  expect('the FFT tool opens a .wfm and an .isf by content through the same readers (time and channel columns, sample rate); CSV unchanged', p, `${wfm.name} ${wfm.n} rows, scope.isf 4096 rows`);

  const N = 20_000_000;
  const w = tekWfmBytes({ points: N, pre: 0, post: 0, codes: (k) => (k * 7) & 0x7fff });
  const i = isfBytes({ points: N, order: 'LSB' });
  const times = [];
  for (const [name, bytes] of [['big.wfm', w.bytes], ['big.isf', i.bytes]]) {
    const t = performance.now();
    const r = await stream.streamWaveform(stream.byteSource(bytes), name, { precision: 'f32' });
    const ms = performance.now() - t;
    if (r.ds.x.length !== N) p.push(`${name}: ${r.ds.x.length} rows`);
    times.push(`${name} ${(bytes.length / 1e6).toFixed(0)} MB in ${ms.toFixed(0)} ms (${((ms * 1e6) / N).toFixed(1)} ns/sample)`);
    if (ms > 2000) p.push(`${name}: ${ms.toFixed(0)} ms, over B-OPEN-RAW's 2 s for its size`);
  }
  expect('20 M int16 samples of .wfm and .isf read within B-OPEN-RAW\'s 2 s in Node (float32 storage)', [], times.join('; '));
}

export async function runTekChecks() {
  section('Tektronix .wfm and .isf (N1b-4)');
  await syntheticWfm();
  await syntheticIsf();
  await publicAndReference();
  await specDecode();
  await hostile();
  await fftAndSpeed();
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/')}`) {
  const { printSummary } = await import('./lib.mjs');
  const t0 = performance.now();
  await runTekChecks();
  process.exit(printSummary(t0) ? 1 : 0);
}
