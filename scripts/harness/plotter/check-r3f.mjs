// N1d-3: the Tektronix RSA306B IF streaming reader (lib/waveforms/stream/tekR3f.ts): `.r3f` and `.r3h` + `.r3a`.
// 1. Synthetic files from Table 5 of the RSA API reference (fixtures/r3f.mjs: the RSA API's own frame layout and one of
//    its own, a counter gap and repeat, a cut last frame, a version 1.0 header, frames without a footer, 1400 frames (0.1 s, so the
//    start time becomes the clock origin of X), and
//    a .r3h + .r3a pair of the same samples): detected by content, read through `streamWaveform` in 4093-byte chunks;
//    the IF channel equals code × gain exactly and is within one int16 step (one gain) of the generator's sine; X is the
//    time the frame counter gives (k / fs within a frame, the time step 1/fs), the source record names the RSA306B,
//    the IF and RF centre, and the gaps and triggers; a plain DFT (Hann window) of the reader's samples peaks at the
//    tone (at the IF when the tone is the IF centre).
// 2. Hostile headers (wrong endian check, other data type, zero, negative or huge descriptors, frames past the end or
//    inside the header, samples or footer outside the frame, no whole frame, no sample rate, no gain, a cut header)
//    refused as `damaged`; a .r3h or .r3a alone refused naming the other file; 600 files with random bytes changed in
//    the header or cut anywhere either read or stop with a FormatError or a limit error, never another error.

import * as importedDetect from '../../../lib/waveforms/detect.ts';
import * as importedStream from '../../../lib/waveforms/stream/index.ts';
import { r3fFile, r3fSet } from './fixtures/r3f.mjs';
import { expect, section } from './lib.mjs';

const detect = importedDetect.default ?? importedDetect;
const stream = importedStream.default ?? importedStream;

async function read(bytes, name, companion, precision = 'f64') {
  try {
    const opts = { precision };
    if (companion) opts.companion = { name: companion.name, source: stream.byteSource(companion.bytes) };
    return { r: await stream.streamWaveform(stream.byteSource(bytes), name, opts, { chunkBytes: 4093 }) };
  } catch (e) {
    return { e };
  }
}

const det = (b, name) => detect.detectFormat(b.subarray(0, detect.DETECT_HEAD_BYTES), b.length >= 8 ? b.subarray(b.length - 8) : null, b.length, name);

/** The frequency of the largest bin of a plain DFT (Hann window) of the first `m` samples. */
function peak(y, rate, m = 4096) {
  let best = -1;
  let at = 0;
  const w = Float64Array.from({ length: m }, (_, k) => 0.5 - 0.5 * Math.cos((2 * Math.PI * k) / m));
  for (let b = 1; b < m / 2; b++) {
    let re = 0;
    let im = 0;
    const step = (2 * Math.PI * b) / m;
    for (let k = 0; k < m; k++) {
      const a = y[k] * w[k];
      re += a * Math.cos(step * k);
      im -= a * Math.sin(step * k);
    }
    const p = re * re + im * im;
    if (p > best) {
      best = p;
      at = b;
    }
  }
  return (at * rate) / m;
}

/** Problems of a dataset against the generator's codes, times and sine. */
function compare(ds, e, label) {
  const p = [];
  const o = e.o;
  const n = e.codes.length;
  const ch = ds.channels[0];
  if (ds.channels.length !== 1 || ch.name !== 'IF' || ch.unit !== 'V') return [`${label}: channels ${ds.channels.map((c) => `${c.name} ${c.unit}`).join(', ')}`];
  if (ds.format !== 'tek-r3f' || ds.xName !== 'Time' || ds.xUnit !== 's') p.push(`${label}: format ${ds.format}, X ${ds.xName} ${ds.xUnit}`);
  if (ds.x.length !== n || ch.values.length !== n) return [...p, `${label}: ${ds.x.length} points, want ${n}`];
  let bad = 0;
  let worst = 0;
  for (let k = 0; k < n; k++) {
    const v = ch.values[k];
    const sine = o.amp * Math.sin(2 * Math.PI * o.tone * e.t[k] + o.phase);
    worst = Math.max(worst, Math.abs(v - sine) / o.gain);
    if (v !== e.codes[k] * o.gain || ds.x[k] !== e.t[k]) if (bad++ < 2) p.push(`${label}: sample ${k} = ${v} at ${ds.x[k]}, want ${e.codes[k] * o.gain} at ${e.t[k]}`);
  }
  if (bad > 2) p.push(`${label}: ${bad} samples differ`);
  if (worst > 0.5 + 1e-9) p.push(`${label}: ${worst.toFixed(3)} steps from the sine`);
  // Within a frame the time step is 1/fs.
  for (let k = 1; k < Math.min(n, o.spf); k++) if (Math.abs(ds.x[k] - ds.x[k - 1] - 1 / o.rate) > 1e-9 / o.rate) { p.push(`${label}: step ${ds.x[k] - ds.x[k - 1]} at ${k}`); break; }
  if (ds.sampleRateHz !== o.rate) p.push(`${label}: rate ${ds.sampleRateHz}`);
  const si = ds.sourceInfo;
  const fields = Object.fromEntries((si?.fields ?? []).map((f) => [f.key, f]));
  if (si?.reader !== 'tekR3f' || si.instrument?.vendor !== 'Tektronix') p.push(`${label}: source ${JSON.stringify(si?.instrument)}`);
  if (o.nomenclature ? si?.instrument?.model !== o.nomenclature : si?.instrument?.family !== 'RSA300') p.push(`${label}: instrument ${JSON.stringify(si?.instrument)}`);
  if (si?.instrument?.serial !== o.serial) p.push(`${label}: serial ${si?.instrument?.serial}`);
  if (Number(fields['IF centre frequency']?.value) !== o.ifCentre || fields['IF centre frequency']?.unit !== 'Hz') p.push(`${label}: IF centre ${JSON.stringify(fields['IF centre frequency'])}`);
  if (Number(fields['RF centre frequency']?.value) !== o.rfCentre) p.push(`${label}: RF centre ${JSON.stringify(fields['RF centre frequency'])}`);
  if (Number(fields['Gain scaling factor']?.value) !== o.gain) p.push(`${label}: gain ${JSON.stringify(fields['Gain scaling factor'])}`);
  if (Number(fields['Reference level']?.value) !== o.refLevel || Number(fields.Temperature?.value) !== o.temperature) p.push(`${label}: reference level or temperature`);
  if (!/^Real IF samples at [\d.]+ MS\/s around [\d.]+ MHz/.test(fields.Content?.value ?? '')) p.push(`${label}: content "${fields.Content?.value}"`);
  // The start time: UTC moved by (start count − reference count) / ticks, else the local wall time.
  const want = o.utc ? Date.UTC(o.utc[0], o.utc[1] - 1, o.utc[2], o.utc[3], o.utc[4], o.utc[5]) / 1000 + o.utc[6] / 1e9 + (o.startCount ? Number(o.startCount - o.refCount) / Number(o.ticks) : 0) : new Date(o.wall[0], o.wall[1] - 1, o.wall[2], o.wall[3], o.wall[4], o.wall[5]).getTime() / 1000 + o.wall[6] / 1e9;
  const startField = fields['Start time']?.value;
  if (!startField || Math.abs(Date.parse(startField) / 1000 - want) > 1e-3) p.push(`${label}: start ${startField}, want ${new Date(want * 1000).toISOString()}`);
  const span = ds.x[n - 1];
  if (span >= 0.1 ? Math.abs(ds.timeOrigin - want) > 1e-6 : ds.timeOrigin !== undefined) p.push(`${label}: timeOrigin ${ds.timeOrigin} over ${span} s`);
  return p;
}

async function synthetic() {
  const p = [];
  let points = 0;
  let ms = 0;
  const notes = [];
  for (const e of r3fSet()) {
    const d = det(e.bytes, e.name);
    if (d.kind !== 'format' || d.format !== 'tek-r3f' || d.family !== 'r3f') { p.push(`${e.name}: detected as ${d.kind} ${d.format ?? ''} ${d.family ?? ''}`); continue; }
    const t0 = performance.now();
    const { r, e: err } = await read(e.bytes, e.name);
    ms += performance.now() - t0;
    if (err) { p.push(`${e.name}: ${err.message}`); continue; }
    const ds = r.ds;
    p.push(...compare(ds, e, e.name));
    points += ds.x.length;
    const f = peak(ds.channels[0].values, e.o.rate);
    if (Math.abs(f - e.o.tone) > e.o.rate / 4096) p.push(`${e.name}: DFT peak at ${f} Hz, tone ${e.o.tone} Hz`);
    const w = ds.warnings.join(' ');
    const fields = Object.fromEntries(ds.sourceInfo.fields.map((x) => [x.key, x.value]));
    if (e.name === 'tone-28MHz.r3f') {
      if (f !== 28e6) p.push(`${e.name}: DFT peak ${f}, not at the 28 MHz IF`);
      if (fields['Trigger 1 indicators'] !== '1 of 6 frames: frame 2 sample 100') p.push(`${e.name}: trigger 1 "${fields['Trigger 1 indicators']}"`);
      if (fields['Trigger 2 indicators'] !== '1 of 6 frames: frame 4 sample 8000') p.push(`${e.name}: trigger 2 "${fields['Trigger 2 indicators']}"`);
      if (fields['Frame counter'] !== '1 to 6' || fields['Frames read'] !== '6' || ds.warnings.length) p.push(`${e.name}: counter ${fields['Frame counter']}, frames ${fields['Frames read']}, warnings ${w}`);
      notes.push(`28 MHz tone → DFT peak ${f / 1e6} MHz`);
    }
    if (e.name === 'gap.r3f') {
      if (!/skips 2 frame\(s\) in 1 place/.test(w) || !/repeats or steps back in 1 place/.test(w)) p.push(`${e.name}: warnings "${w}"`);
      if (!/^counter 11 → 14: 2 frame\(s\) missing, at /.test(fields['Frame 2'] ?? '') || !/^counter 15 → 15: repeat or step back/.test(fields['Frame 4'] ?? '')) p.push(`${e.name}: fields ${fields['Frame 2']} / ${fields['Frame 4']}`);
      const o = e.o;
      const jump = ds.x[2 * o.spf] - ds.x[2 * o.spf - 1];
      if (Math.abs(jump - (2 * o.spf + 1) / o.rate) > 1e-15) p.push(`${e.name}: X jumps ${jump} s over the gap, want ${(2 * o.spf + 1) / o.rate}`);
      notes.push(`gap: X jumps ${(jump * 1e6).toFixed(3)} µs`);
    }
    if (e.name === 'cut.r3f' && !/last 5000 byte\(s\) of cut\.r3f are a frame cut short; only the 3 whole frames/.test(w)) p.push(`${e.name}: warnings "${w}"`);
    if (e.name === 'no-footer.r3f' && !/frame footer of 0 bytes/.test(w)) p.push(`${e.name}: warnings "${w}"`);
    if (e.name === 'v10.r3f' && (fields.Nomenclature !== undefined || fields['File format version'] !== '1.0.0')) p.push(`${e.name}: nomenclature ${fields.Nomenclature}, version ${fields['File format version']}`);
  }
  // The pair, in either order and case, equals the .r3f of the same samples.
  const pair = r3fFile({ pair: true });
  for (const [main, mainName, comp, compName] of [[pair.h, 'rec.r3h', pair.d, 'rec.r3a'], [pair.d, 'REC.R3A', pair.h, 'REC.R3H']]) {
    const d = det(pair.h, 'rec.r3h');
    if (d.kind !== 'format' || d.format !== 'tek-r3f' || d.family !== 'r3h') p.push(`rec.r3h: detected as ${d.kind} ${d.format} ${d.family}`);
    const { r, e: err } = await read(main, mainName, { name: compName, bytes: comp });
    if (err) { p.push(`${mainName} + ${compName}: ${err.message}`); continue; }
    p.push(...compare(r.ds, { ...pair, t: Float64Array.from({ length: pair.codes.length }, (_, k) => k / pair.o.rate) }, `${mainName} + ${compName}`));
    if (r.ds.name !== (mainName.endsWith('3h') || mainName.endsWith('3H') ? mainName : compName)) p.push(`pair named ${r.ds.name}`);
    points += r.ds.x.length;
  }
  // Float32 storage keeps every code × gain as the nearest float.
  const e = r3fSet()[1];
  const { r } = await read(e.bytes, e.name, null, 'f32');
  const v = r?.ds.channels[0].values;
  if (!(v instanceof Float32Array) || v.some((x, k) => x !== Math.fround(e.codes[k] * e.o.gain))) p.push(`f32: ${v?.constructor.name}`);
  expect('Tektronix R3F (N1d-3): synthetic .r3f files (two frame layouts, gap and repeat, cut frame, v1.0 header, no footer, 1400 frames) and a .r3h + .r3a pair read to code × gain on the counter\'s time, within one int16 step of the sine, with the source record; a DFT of the samples peaks at the tone', p, `${points} samples in ${ms.toFixed(0)} ms; ${notes.join('; ')}`);
}

/** Byte patches on a default file: [name, patch(view, bytes) or bytes, problem regex]. */
async function hostile() {
  const base = () => r3fFile({ frames: 2 }).bytes;
  const patch = (fn) => {
    const b = base();
    fn(new DataView(b.buffer), b);
    return b;
  };
  const cases = [
    ['endian.r3f', patch((v) => v.setUint32(512, 0x12345678, false)), /endian check at byte 512 is 0x78563412/],
    ['type.r3f', patch((v) => v.setInt32(2048, 160, true)), /file data type is 160/],
    ['zero-frame.r3f', patch((v) => v.setInt32(2056, 0, true)), /0 bytes per frame/],
    ['zero-spf.r3f', patch((v) => v.setInt32(2064, 0, true)), /0 samples per frame/],
    ['negative-frame.r3f', patch((v) => v.setInt32(2056, -5, true)), /-5 bytes per frame/],
    ['huge-frame.r3f', patch((v) => v.setInt32(2056, 1 << 30, true)), /frame size 1073741824 is over/],
    ['first-inside.r3f', patch((v) => v.setInt32(2052, 100, true)), /first frame at byte 100 is inside/],
    ['first-past-end.r3f', patch((v) => v.setInt32(2052, 2_000_000_000, true)), /first frame at byte 2000000000 is past the end/],
    ['samples-overflow.r3f', patch((v) => v.setInt32(2064, 9000, true)), /9000 samples at byte 0 of a frame do not fit/],
    ['footer-outside.r3f', patch((v) => v.setInt32(2068, 16380, true)), /footer of 28 bytes at byte 16380 does not fit/],
    ['no-frame.r3f', base().subarray(0, 16384 + 16000), /no whole frame of 16384 bytes/],
    ['no-rate.r3f', patch((v) => v.setFloat64(2084, 0, true)), /sample rate 0 is not/],
    ['nan-rate.r3f', patch((v) => v.setFloat64(2084, NaN, true)), /sample rate NaN/],
    ['nan-gain.r3f', patch((v) => v.setFloat64(3072, NaN, true)), /gain scaling factor is not a number/],
    ['cut-header.r3f', base().subarray(0, 8000), /ends after 8000 bytes, inside its 16384-byte header/],
  ];
  const p = [];
  let refused = 0;
  for (const [name, bytes, want] of cases) {
    const d = det(bytes, name);
    if (d.kind !== 'format' || d.format !== 'tek-r3f') { p.push(`${name}: detected as ${d.kind} ${d.format ?? ''}`); continue; }
    const { e } = await read(bytes, name);
    if (!e) p.push(`${name}: not refused`);
    else if (e.params?.problem !== 'damaged' || !want.test(e.message)) p.push(`${name}: ${e.message}`);
    else refused++;
  }
  const pair = r3fFile({ frames: 1, pair: true });
  const lone = await read(pair.h, 'rec.r3h');
  if (lone.e?.code !== 'rsRtb' || lone.e.params.problem !== 'r3-missing-data' || lone.e.params.need !== 'rec.r3a') p.push(`lone rec.r3h: ${lone.e?.message ?? 'not refused'}`);
  else refused++;
  const loneD = await read(pair.d, 'REC.R3A');
  if (loneD.e?.code !== 'rsRtb' || loneD.e.params.problem !== 'r3-missing-header' || loneD.e.params.need !== 'REC.R3H') p.push(`lone REC.R3A: ${loneD.e?.message ?? 'not refused'}`);
  else refused++;
  const empty = await read(pair.h, 'rec.r3h', { name: 'rec.r3a', bytes: new Uint8Array(1) });
  if (empty.e?.params?.problem !== 'damaged' || !/rec\.r3a .*holds no samples/.test(empty.e.message)) p.push(`empty rec.r3a: ${empty.e?.message ?? 'not refused'}`);
  else refused++;
  expect('Tektronix R3F (N1d-3): hostile headers are refused as damaged (endian check, data type, zero, negative and huge descriptors, frames inside the header or past the end, samples or footer outside the frame, no whole frame, no rate or gain, a cut header); a .r3h or .r3a alone names the other file', p, `${refused}/${cases.length + 3} refused`);

  // Random changes in the header and cuts: a FormatError or a limit error, or a dataset, never another error.
  let seed = 12345;
  const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);
  const q = [];
  let read0 = 0;
  let stopped = 0;
  for (let k = 0; k < 600; k++) {
    let b = base();
    if (k % 3 === 2) b = b.subarray(0, Math.floor(rnd() * b.length));
    else for (let m = 0; m < 1 + Math.floor(rnd() * 8); m++) b[k % 3 === 0 ? 2048 + Math.floor(rnd() * 64) : 512 + Math.floor(rnd() * 2700)] = Math.floor(rnd() * 256);
    const { r, e } = await read(b, `fuzz${k}.r3f`);
    if (r) read0++;
    else if (e?.name === 'FormatError' || e?.name === 'WaveformLimitError' || e?.code === 'rsRtb') stopped++;
    else if (q.length < 3) q.push(`fuzz${k}: ${e?.name}: ${e?.message}`);
  }
  expect('Tektronix R3F (N1d-3): 600 headers with random bytes changed or cut anywhere read or stop with a reason', q, `${read0} read, ${stopped} stopped`);
}

export async function runR3fChecks() {
  section('Tektronix R3F .r3f/.r3h + .r3a (N1d-3)');
  await synthetic();
  await hostile();
}
