// N1b-5: the LeCroy `.trc` reader (lib/waveforms/stream/lecroyTrc.ts).
// 1. Synthetic files (fixtures/lecroy.mjs, written field by field from LeCroy's template text): LECROY_2_3 and
//    LECROY_1_0, both byte orders, int8 and int16, with and without the `#9` SCPI prefix, sequence segments, extrema
//    (two arrays): recognised by content, channel names, values (exact) and the axis as the generator worked them
//    out; also at float32 precision; a long single record gets the trigger time as its clock origin.
// 2. RigolWFM 1.6.0 (approved install I7), run by ref-lecroy.py with `python -E -P`, on every public `.trc` file and
//    the synthetic set: values equal RigolWFM's float32 volts after rounding ours to float32 (a sequence file's
//    segments one after another, as RigolWFM reads one run; array 1 only), time start and step within 1e-12. Files
//    RigolWFM refuses (lecroy_1.trc: a header without its 800 800 data bytes) must be refused by ours too.
//    Without Python or RigolWFM: SKIP.
// 3. The public files decoded again here with a plain DataView from the template's offsets (independent of the
//    reader): the blocks add up to the file's size (after the `#9` prefix), values exact in float64.
// 4. Hostile headers stop before any allocation: short descriptors, negative or huge block lengths, arrays past the
//    end, a second array of another size, segment counts that do not split the points or pass the channel limit,
//    unknown templates and COMM_TYPE, complex results and histograms (not read, with the reason).
// 5. The FFT tool's `parseUploadedFile` opens a `.trc` by content, and reading speed in Node (20 M int16 samples).

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import * as importedDetect from '../../../lib/waveforms/detect.ts';
import * as importedStream from '../../../lib/waveforms/stream/index.ts';
import * as importedFft from '../../../lib/fft/data/parsers.ts';
import { lecroyBytes } from './fixtures/lecroy.mjs';
import { publicFiles } from './fixtures/public.mjs';
import { expect, HERE, rel, section, skip } from './lib.mjs';

const detect = importedDetect.default ?? importedDetect;
const stream = importedStream.default ?? importedStream;
const fft = importedFft.default ?? importedFft;
const TMP = join(tmpdir(), 'plotter-harness-lecroy');

async function read(bytes, name, precision = 'f64') {
  try {
    return { r: await stream.streamWaveform(stream.byteSource(bytes), name, { precision }, { chunkBytes: 4093 }) };
  } catch (e) {
    return { e };
  }
}

const det = (b, name) => detect.detectFormat(b.subarray(0, detect.DETECT_HEAD_BYTES), b.subarray(Math.max(0, b.length - 8)), b.length, name);
const pubTrc = () => publicFiles().filter((e) => e.state === 'ok' && /[\\/]trc[\\/]/i.test(e.path));

function trcSet() {
  const out = [];
  for (const template of ['2_3', '1_0']) for (const le of [true, false]) for (const type of ['int8', 'int16']) out.push({ name: `${template}-${le ? 'le' : 'be'}-${type}.trc`, spec: { template, le, type, points: 400 + (type === 'int8' ? 1 : 0), prefix: !le } });
  out.push({ name: 'seq5-le.trc', spec: { segments: 5, points: 120, type: 'int8' } });
  out.push({ name: 'seq3-be-1_0.trc', spec: { template: '1_0', le: false, segments: 3, points: 77, prefix: true } });
  out.push({ name: 'extrema.trc', spec: { dual: true, points: 333, waveSource: 3 } });
  out.push({ name: 'math.trc', spec: { points: 64, waveSource: 9, label: 'F1', userText: 'note from the scope' } });
  out.push({ name: 'freq.trc', spec: { points: 256, horUnit: 'Hz', vertUnit: 'dBm', interval: 1e3, horizOffset: 0 } });
  return out;
}

/** A read dataset against the generator's expectation; returns problems. */
function compare(name, r, want, f32 = false) {
  const p = [];
  const ds = r.ds;
  if (ds.x.length !== want.n) return [`${name}: ${ds.x.length} points, want ${want.n}`];
  if (ds.x[0] !== want.x0 || ds.x[want.n - 1] !== want.x0 + (want.n - 1) * want.dx) p.push(`${name}: axis ${ds.x[0]} … ${ds.x[want.n - 1]}`);
  if (ds.channels.map((c) => c.name).join('|') !== want.channels.map((c) => c.name).join('|')) p.push(`${name}: channels ${ds.channels.map((c) => c.name).join(', ')}`);
  want.channels.forEach((w, k) => {
    const c = ds.channels[k];
    if (!c) return;
    for (let i = 0; i < want.n; i++) {
      const v = f32 ? Math.fround(w.values[i]) : w.values[i];
      if (c.values[i] !== v) { p.push(`${name} ${c.name}: value ${i} is ${c.values[i]}, want ${v}`); break; }
    }
  });
  return p;
}

async function synthetic() {
  const p = [];
  let points = 0;
  for (const { name, spec } of trcSet()) {
    const { bytes, expect: want } = lecroyBytes(spec);
    const d = det(bytes, name);
    if (d.kind !== 'format' || d.format !== 'lecroy-trc') { p.push(`${name}: detected as ${d.kind} ${d.format ?? ''}`); continue; }
    const { r, e } = await read(bytes, name);
    if (e) { p.push(`${name}: ${e.message}`); continue; }
    p.push(...compare(name, r, want));
    const si = r.ds.sourceInfo;
    if (si?.instrument?.vendor !== 'Teledyne LeCroy' || si?.instrument?.model !== 'WR64Xi-A' || si?.instrument?.family !== 'WaveRunner' || si?.byteOrder !== (spec.le === false ? 'big' : 'little')) p.push(`${name}: source ${JSON.stringify(si?.instrument)} ${si?.byteOrder}`);
    if (spec.userText && !si.fields.some((f) => f.key === 'User text' && f.value === spec.userText)) p.push(`${name}: user text not in the source record`);
    if (spec.horUnit === 'Hz' && (r.ds.xName !== 'Frequency' || r.ds.xUnit !== 'Hz' || r.ds.channels[0].unit !== 'dBm')) p.push(`${name}: X ${r.ds.xName} ${r.ds.xUnit}, Y ${r.ds.channels[0].unit}`);
    points += want.n * want.channels.length;
  }
  expect('synthetic .trc: LECROY_2_3 and 1_0, both byte orders, int8 and int16, #9 prefix, sequence segments, extrema, a math trace by its label and a frequency axis read to the generator\'s values', p, `${trcSet().length} files, ${points} points exact`);

  const q = [];
  const s = lecroyBytes({ segments: 2, points: 300 });
  const r32 = await read(s.bytes, 'f32.trc', 'f32');
  q.push(...(r32.e ? [r32.e.message] : compare('f32.trc', r32.r, s.expect, true)));
  const long = lecroyBytes({ points: 2000, interval: 1e-4 });
  const rl = await read(long.bytes, 'long.trc');
  const origin = new Date(2023, 4, 16, 18, 51, 19).getTime() / 1000 + (19.888565341 - 19);
  if (rl.e || rl.r.ds.timeOrigin !== origin) q.push(`long.trc: timeOrigin ${rl.e?.message ?? rl.r.ds.timeOrigin}, want ${origin}`);
  const short = await read(lecroyBytes({ points: 2000 }).bytes, 'short.trc');
  if (short.e || short.r.ds.timeOrigin !== undefined) q.push(`short.trc: timeOrigin ${short.e?.message ?? short.r.ds.timeOrigin}`);
  const seq = await read(lecroyBytes({ points: 2000, interval: 1e-4, segments: 2 }).bytes, 'seq.trc');
  if (seq.e || seq.r.ds.timeOrigin !== undefined) q.push(`seq.trc: timeOrigin ${seq.e?.message ?? seq.r.ds.timeOrigin}`);
  const unset = await read(lecroyBytes({ points: 2000, interval: 1e-4, stamp: { seconds: 0, minutes: 0, hours: 0, days: 0, months: 0, year: 0 } }).bytes, 'unset.trc');
  if (unset.e || unset.r.ds.timeOrigin !== undefined) q.push(`unset.trc: timeOrigin ${unset.e?.message ?? unset.r.ds.timeOrigin}`);
  expect('synthetic .trc at float32 (values rounded); the trigger time is the clock origin of a single record of 0.1 s or more only (not of a short record, a sequence, or an unset clock)', q, 'f32 2 × 300; 0.2 s record dated');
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

function reference(paths) {
  const py = findPython();
  if (!py) return { missing: 'Python not found' };
  mkdirSync(TMP, { recursive: true });
  const out = join(TMP, 'ref-lecroy.json');
  const r = spawnSync(py[0], [...py[1], '-E', '-P', join(HERE, 'ref-lecroy.py'), out, ...paths], { encoding: 'utf8', timeout: 300_000, windowsHide: true });
  const line = (r.stdout ?? '').trim().split('\n').pop() ?? '';
  let res;
  try { res = JSON.parse(line); } catch { return { missing: `ref-lecroy.py failed: ${(r.stderr ?? '').trim().split('\n').pop()}` }; }
  if (res.missing) return { missing: `RigolWFM not importable (${res.missing})` };
  return JSON.parse(readFileSync(out, 'utf8'));
}

const f64 = (b64) => { const b = Buffer.from(b64, 'base64'); return new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };

/** Ours (array 1's channels one after another) against RigolWFM's one run. */
function againstRef(name, ds, want) {
  const w = want.channels[0];
  const v = f64(w.values);
  const segs = ds.channels.filter((c) => !/ min$/.test(c.name));
  const n = ds.x.length;
  if (segs.length * n !== v.length) return [`${name}: ${segs.length} × ${n} points, RigolWFM ${v.length}`];
  const p = [];
  if (rel(ds.x[0], want.x0) > 1e-12) p.push(`${name}: start ${ds.x[0]}, RigolWFM ${want.x0}`);
  if (n > 1 && rel(ds.x[1] - ds.x[0], want.dx) > 1e-9) p.push(`${name}: step ${ds.x[1] - ds.x[0]}, RigolWFM ${want.dx}`);
  let bad = 0;
  segs.forEach((c, s) => { for (let i = 0; i < n; i++) if (Math.fround(c.values[i]) !== v[s * n + i]) bad++; });
  if (bad) p.push(`${name}: ${bad} of ${v.length} values differ after float32 rounding`);
  return p;
}

async function againstRigolWfm() {
  const pub = pubTrc();
  if (pub.length === 0) skip('public .trc files', 'none downloaded (npm run public)');
  mkdirSync(TMP, { recursive: true });
  const synth = trcSet().map(({ name, spec }) => { const path = join(TMP, name); writeFileSync(path, lecroyBytes(spec).bytes); return { path, name }; });
  const ref = reference([...pub.map((e) => e.path), ...synth.map((e) => e.path)]);
  if (ref.missing) return skip('LeCroy files against RigolWFM', `${ref.missing}; install with C:\\Python314\\python -m pip install RigolWFM (I7)`);
  for (const [label, list] of [['public', pub.map((e) => ({ path: e.path, name: basename(e.path) }))], ['synthetic', synth]]) {
    const p = [];
    const per = [];
    for (const f of list) {
      const want = ref.files[f.name];
      const { r, e } = await read(new Uint8Array(readFileSync(f.path)), f.name);
      if (want?.error) {
        if (!e || e.params?.problem !== 'damaged') p.push(`${f.name}: RigolWFM refuses it (${want.error}), ours ${e ? e.message : 'reads it'}`);
        else per.push(`${f.name} refused by both`);
        continue;
      }
      if (e) { p.push(`${f.name}: ${e.message}`); continue; }
      p.push(...againstRef(f.name, r.ds, want));
      if (label === 'public' && r.ds.sourceInfo?.instrument?.vendor !== 'Teledyne LeCroy') p.push(`${f.name}: instrument ${JSON.stringify(r.ds.sourceInfo?.instrument)}`);
      per.push(`${f.name} ${r.ds.channels.length}×${r.ds.x.length} (${r.ds.sourceInfo?.instrument?.model ?? '?'})`);
    }
    expect(`${label} .trc files equal RigolWFM ${ref.version} (volts after float32 rounding, sequence segments in a row, start and step; files it refuses refused as damaged)`, p, per.join(', '));
  }
}

/** The public files decoded with a plain DataView from the template's offsets (independent of the reader). */
async function templateDecode() {
  const pub = pubTrc();
  if (pub.length === 0) return skip('public .trc decoded from the template', 'none downloaded');
  const p = [];
  let n = 0;
  for (const e of pub) {
    const name = basename(e.path);
    const b = readFileSync(e.path);
    const at = b[0] === 0x23 ? 11 : 0;
    const v = new DataView(b.buffer, b.byteOffset + at, b.length - at);
    const le = v.getUint8(34) === 1;
    const v1 = b.toString('latin1', at + 16, at + 26) === 'LECROY_1_0';
    // LECROY_2_3: blocks at 36…64, gain 156, offset 160, count 116; LECROY_1_0: 36…52, gain 120, ACQ_VERT_OFFSET 290, count 92.
    const desc = v.getInt32(36, le);
    const blocks = v1 ? [40, 44].map((o) => v.getInt32(o, le)) : [40, 48, 52].map((o) => v.getInt32(o, le));
    const a1 = v.getInt32(v1 ? 48 : 60, le);
    const a2 = v.getInt32(v1 ? 52 : 64, le);
    const dataAt = desc + blocks.reduce((s, x) => s + x, 0);
    const end = at + dataAt + a1 + a2;
    const { r, e: err } = await read(new Uint8Array(b.buffer, b.byteOffset, b.length), name);
    if (end > b.length) {
      if (!err || err.params?.problem !== 'damaged') p.push(`${name}: its blocks end at ${end} past ${b.length}, yet ${err ? err.message : 'it was read'}`);
      continue;
    }
    if (b.length - end > 1 || (at && Number(b.toString('latin1', 2, 11)) !== dataAt + a1 + a2)) p.push(`${name}: blocks end at ${end} of ${b.length} (prefix count ${b.toString('latin1', 2, 11)})`);
    if (err) { p.push(`${name}: ${err.message}`); continue; }
    const word = v.getUint16(32, le) === 1;
    const gain = v.getFloat32(v1 ? 120 : 156, le);
    const off = v.getFloat32(v1 ? 290 : 160, le);
    const count = v.getInt32(v1 ? 92 : 116, le);
    const chans = r.ds.channels;
    const per = r.ds.x.length;
    for (let i = 0; i < count; i++) {
      const raw = word ? v.getInt16(dataAt + 2 * i, le) : v.getInt8(dataAt + i);
      const want = gain * raw - off;
      const got = chans[Math.floor(i / per)]?.values[i % per];
      if (got !== want) { p.push(`${name}: point ${i} is ${got}, the template's decode ${want}`); break; }
    }
    const x0 = v.getFloat64(v1 ? 138 : 180, le);
    const dx = v.getFloat32(v1 ? 134 : 176, le);
    if (r.ds.x[0] !== x0 || r.ds.x[per - 1] !== x0 + (per - 1) * dx) p.push(`${name}: axis ${r.ds.x[0]} … ${r.ds.x[per - 1]}`);
    n++;
  }
  expect('public .trc decoded here from the template\'s offsets: the blocks add up to the file (and the #9 count), values and axis exact in float64; a file whose blocks pass its end is refused', p, `${n} of ${pub.length} files read, the rest refused`);
}

async function hostile() {
  const cases = [
    ['short-desc.trc', { set: { desc: 100 } }, /WAVE_DESCRIPTOR/, 'damaged'],
    ['neg-text.trc', { set: { userText: -5 } }, /negative/, 'damaged'],
    ['huge-text.trc', { set: { userText: 0x7fff0000 } }, /ends past the end/, 'damaged'],
    ['huge-trig.trc', { set: { trigTime: 0x7fff0000 } }, /ends past the end/, 'damaged'],
    ['huge-array.trc', { set: { array1: 0x7ffffff0 } }, /ends past the end/, 'damaged'],
    ['huge-array2.trc', { set: { array2: 0x7ffffff0 } }, /WAVE_ARRAY_2 .* ends past the end/, 'damaged'],
    ['odd-array.trc', { points: 10, set: { array1: 19 } }, /inside a sample/, 'damaged'],
    ['array2-size.trc', { points: 10, dual: true, set: { array2: 10 } }, /does not match/, 'damaged'],
    ['seg-split.trc', { points: 10, set: { subarray: 3 } }, /equal segments/, 'damaged'],
    ['seg-huge.trc', { points: 10, set: { subarray: 0x7fffffff } }, /do not split/, 'damaged'],
    ['comm-type.trc', { set: { commType: 7 } }, /COMM_TYPE 7/, 'damaged'],
    ['template.trc', { set: { template: 'LECROY_3_1' } }, /template LECROY_3_1/, 'not-read'],
    ['complex.trc', { dual: true, recordType: 5 }, /complex/, 'not-read'],
    ['histogram.trc', { recordType: 2 }, /histogram/, 'not-read'],
    ['filter.trc', { recordType: 4 }, /filter coefficient/, 'not-read'],
    ['trend-1_0.trc', { template: '1_0', recordType: 3 }, /trend/, 'not-read'],
  ];
  const p = [];
  for (const [name, spec, want, problem] of cases) {
    const { e } = await read(lecroyBytes({ points: 100, ...spec }).bytes, name);
    if (!e) p.push(`${name}: not refused`);
    else if (e.params?.problem !== problem || !want.test(e.message)) p.push(`${name}: ${e.params?.problem}: ${e.message}`);
  }
  const full = lecroyBytes({ points: 1000 }).bytes;
  const cut = await read(full.subarray(0, full.length - 1), 'cut.trc');
  if (!cut.e || !/ends past the end/.test(cut.e.message)) p.push(`cut.trc: ${cut.e?.message ?? 'not refused'}`);
  const head = await read(full.subarray(0, 200), 'cut-header.trc');
  if (!head.e || !/WAVEDESC block ends past/.test(head.e.message)) p.push(`cut-header.trc: ${head.e?.message ?? 'not refused'}`);
  const many = await read(lecroyBytes({ points: 1, segments: 5000, type: 'int8' }).bytes, 'seg-5000.trc');
  if (!many.e || many.e.code !== 'channels') p.push(`seg-5000.trc: ${many.e?.message ?? 'not refused'} (want the channel limit)`);
  const order = lecroyBytes({ set: { commOrder: 2 } }).bytes;
  if (det(order, 'order.trc').kind === 'format') p.push('order.trc: COMM_ORDER 2 recognised');
  const count = await read(lecroyBytes({ points: 100, set: { count: 60 } }).bytes, 'count.trc');
  if (count.e || count.r.ds.x.length !== 60 || !count.r.ds.warnings.some((w) => /names 60 points and holds 100/.test(w))) p.push(`count.trc: ${count.e?.message ?? `${count.r.ds.x.length} rows`}`);
  expect('hostile .trc headers are refused before any allocation (damaged, or not read with the reason; 5000 segments at the channel limit; COMM_ORDER 2 not recognised); a smaller WAVE_ARRAY_COUNT reads that many with a warning', p, `${cases.length + 5} files`);
}

async function fftAndSpeed() {
  const p = [];
  const pub = pubTrc().find((e) => /lecroy_2\.trc$/i.test(e.path));
  const f = pub ? { name: 'lecroy_2.trc', bytes: readFileSync(pub.path), n: 100002 } : { name: 'syn.trc', bytes: lecroyBytes({ points: 5000 }).bytes, n: 5000 };
  try {
    const ds = await fft.parseUploadedFile(new File([f.bytes], f.name), 'x');
    if (ds.format !== 'scope' || ds.rows !== f.n || ds.columns.length !== 2 || ds.defaultTimeCol !== 0 || ds.defaultSigACol !== 1) p.push(`${f.name}: ${ds.format} ${ds.rows} rows, ${ds.columns.length} columns`);
  } catch (e) {
    p.push(`${f.name}: ${e.message}`);
  }
  const seq = lecroyBytes({ segments: 3, points: 1000 });
  try {
    const ds = await fft.parseUploadedFile(new File([seq.bytes], 'seq.trc'), 'y');
    if (ds.rows !== 1000 || ds.columns.length !== 4 || rel(ds.defaultFs, 1 / seq.expect.dx) > 1e-9) p.push(`seq.trc: ${ds.rows} rows, ${ds.columns.length} columns, fs ${ds.defaultFs}`);
  } catch (e) { p.push(`seq.trc: ${e.message}`); }
  expect('the FFT tool opens a .trc by content through the same reader (time and channel columns, a sequence as one column per segment, sample rate)', p, `${f.name} ${f.n} rows, seq.trc 3 segments`);

  const N = 20_000_000;
  const big = lecroyBytes({ points: N, codes: (k) => ((k * 7) & 0x7fff) - 16384 });
  const t = performance.now();
  const r = await stream.streamWaveform(stream.byteSource(big.bytes), 'big.trc', { precision: 'f32' });
  const ms = performance.now() - t;
  const q = [];
  if (r.ds.x.length !== N) q.push(`big.trc: ${r.ds.x.length} rows`);
  if (ms > 2000) q.push(`big.trc: ${ms.toFixed(0)} ms, over B-OPEN-RAW's 2 s for its size`);
  expect('20 M int16 samples of .trc read within B-OPEN-RAW\'s 2 s in Node (float32 storage)', q, `${(big.bytes.length / 1e6).toFixed(0)} MB in ${ms.toFixed(0)} ms (${((ms * 1e6) / N).toFixed(1)} ns/sample)`);
}

export async function runLecroyChecks() {
  section('LeCroy .trc (N1b-5)');
  await synthetic();
  await againstRigolWfm();
  await templateDecode();
  await hostile();
  await fftAndSpeed();
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/')}`) {
  const { printSummary } = await import('./lib.mjs');
  const t0 = performance.now();
  await runLecroyChecks();
  process.exit(printSummary(t0) ? 1 : 0);
}
