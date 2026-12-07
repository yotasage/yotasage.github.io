// N1d-2: the Tektronix IQ readers (lib/waveforms/stream/tekIq.ts): `.tiq`, `.siq` and `.siqh` + `.siqd`.
// 1. Synthetic files from the documented layouts (fixtures/tekiq.mjs: TIQ Int32/Int16 in both byte orders, SIQ
//    IQ-Int16/IQ-Int32/IQ-Single, padded headers, pairs): detected by content, read through `streamWaveform` in 4093-byte
//    chunks, I and Q equal to code × scale exactly, X equal to i / rate, the source record naming the instrument and the
//    centre frequency.
// 2. Hostile headers (samples past the end, zero samples, huge counts, an offset past the end, a header larger than the
//    file or over 1 MiB, unknown number formats, no sample rate) refused as `damaged` before any allocation; a `.siqh`
//    or `.siqd` alone refused naming the other file.
// 3. The public TIQ of iqtools (CC0; fixtures/public-manifest.json, a SKIP when not downloaded): count, rate and centre
//    equal its header; every sample equal to a plain DataView decode written here from the documented layout; and, when
//    `C:\Python314\python -E -P` has numpy, 1 000 samples and the sums of I² and Q² equal ref-tekiq.py's numpy reading.
//    The iqtools package itself (GPL-3.0) is not installed and not used.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import * as importedDetect from '../../../lib/waveforms/detect.ts';
import * as importedStream from '../../../lib/waveforms/stream/index.ts';
import { siqBytes, siqPairBytes, tekIqSet, tiqBytes } from './fixtures/tekiq.mjs';
import { publicFiles } from './fixtures/public.mjs';
import { expect, HERE, rel, section, skip } from './lib.mjs';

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

/** Problems of a dataset against the codes the generator wrote. */
function compare(ds, spec, label) {
  const p = [];
  const [I, Q] = ds.channels;
  const n = spec.n;
  if (ds.channels.length !== 2 || I.name !== 'I' || Q.name !== 'Q') return [`${label}: channels ${ds.channels.map((c) => c.name).join(', ')}`];
  if (I.unit !== 'V' || Q.unit !== 'V') p.push(`${label}: units ${I.unit}, ${Q.unit}`);
  if (ds.x.length !== n || I.values.length !== n) return [...p, `${label}: ${ds.x.length} points, want ${n}`];
  const s = spec.scale;
  let bad = 0;
  for (let k = 0; k < n; k++) {
    if (I.values[k] !== spec.codes.i[k] * s || Q.values[k] !== spec.codes.q[k] * s || ds.x[k] !== k / spec.rate) {
      if (bad++ < 2) p.push(`${label}: sample ${k} I ${I.values[k]} Q ${Q.values[k]} x ${ds.x[k]}, want ${spec.codes.i[k] * s}, ${spec.codes.q[k] * s}, ${k / spec.rate}`);
    }
  }
  if (bad > 2) p.push(`${label}: ${bad} samples differ`);
  if (ds.sampleRateHz !== spec.rate) p.push(`${label}: rate ${ds.sampleRateHz}`);
  const si = ds.sourceInfo;
  if (si?.reader !== 'tekIq' || si.instrument?.vendor !== 'Tektronix' || !si.instrument.model) p.push(`${label}: source ${JSON.stringify(si?.instrument)}`);
  const centre = si?.fields.find((f) => f.key === 'Frequency' || f.key === 'CenterFrequency');
  if (!centre || Number(centre.value) !== spec.centre || centre.unit !== 'Hz') p.push(`${label}: centre field ${JSON.stringify(centre)}`);
  if (si?.byteOrder !== (spec.little === false ? 'big' : 'little')) p.push(`${label}: byte order ${si?.byteOrder}`);
  return p;
}

async function synthetic() {
  const set = tekIqSet();
  const p = [];
  let points = 0;
  for (const e of set) {
    const pairName = { h: `${e.name}.siqh`, d: `${e.name}.siqd` };
    const main = e.kind === 'pair' ? e.h : e.bytes;
    const mainName = e.kind === 'pair' ? pairName.h : e.name;
    const d = det(main, mainName);
    const want = e.kind === 'tiq' ? ['tek-tiq', undefined] : ['tek-siq', e.kind === 'pair' ? 'siqh' : 'siq'];
    if (d.kind !== 'format' || d.format !== want[0] || d.family !== want[1]) p.push(`${mainName}: detected as ${d.kind} ${d.format ?? ''} ${d.family ?? ''}`);
    if (e.kind === 'pair') {
      // Either file may be the main one, as the page sends them.
      for (const [b, name, c] of [[e.h, pairName.h, { name: pairName.d, bytes: e.d }], [e.d, pairName.d, { name: pairName.h, bytes: e.h }]]) {
        const { r, e: err } = await read(b, name, c);
        if (err) p.push(`${name}: ${err.message}`);
        else {
          p.push(...compare(r.ds, e.spec, name));
          if (r.ds.name !== pairName.h) p.push(`${name}: dataset named ${r.ds.name}`);
          points += e.spec.n;
        }
      }
      continue;
    }
    const { r, e: err } = await read(e.bytes, e.name);
    if (err) p.push(`${e.name}: ${err.message}`);
    else {
      p.push(...compare(r.ds, e.spec, e.name));
      points += e.spec.n;
    }
    // At 32-bit the channels are the float32 of the same values.
    const f = await read(e.bytes, e.name, undefined, 'f32');
    if (f.e) p.push(`${e.name} f32: ${f.e.message}`);
    else if (!(f.r.ds.channels[0].values instanceof Float32Array) || f.r.ds.channels[1].values[7] !== Math.fround(e.spec.codes.q[7] * e.spec.scale)) p.push(`${e.name}: f32 read differs`);
  }
  expect('Tektronix IQ (N1d-2): synthetic .tiq (Int32/Int16, both byte orders), .siq (IQ-Int16/Int32/Single, padded) and .siqh + .siqd pairs are detected and read exactly (I, Q = code × scale, X = i / rate, instrument and centre in the source record)', p, `${set.length} files, ${points} IQ points`);
}

async function hostile() {
  const pair = siqPairBytes({ n: 100, type: 'int16' });
  const cases = [
    ['past-end.tiq', tiqBytes({ n: 500, cut: 1 }), /need 4000 bytes/],
    ['huge-count.tiq', tiqBytes({ n: 10, setN: '1000000000000000' }), /need 8000000000000000 bytes/],
    ['zero.tiq', tiqBytes({ n: 0 }), /holds no samples/],
    ['offset-past-end.tiq', tiqBytes({ n: 10, setOffset: '999999999' }), /data offset 999999999 is outside/],
    ['offset-short.tiq', tiqBytes({ n: 10, setOffset: '000000005' }), /data offset 5 is outside/],
    ['float.tiq', tiqBytes({ n: 10, numberFormat: 'Float64' }), /NumberFormat "Float64"/],
    ['real.tiq', tiqBytes({ n: 10, samplesType: 'RealOnly' }), /SamplesType "RealOnly"/],
    ['count-text.tiq', tiqBytes({ n: 10, setN: '12abc' }), /not a whole number/],
    ['no-rate.tiq', tiqBytes({ n: 10, rate: 0 }), /sample rate/],
    ['past-end.siq', siqBytes({ n: 500, cut: 1 }), /need 2000 bytes/],
    ['huge-count.siq', siqBytes({ n: 10, setN: '9000000000000000' }), /need 36000000000000000 bytes/],
    ['zero.siq', siqBytes({ n: 0 }), /holds no samples/],
    ['header-past-end.siq', siqBytes({ n: 10, setSize: 999999 }), /header of 999999 bytes ends past the end/],
    ['header-huge.siq', siqBytes({ n: 10, setSize: 50000000 }), /header size 50000000 is over/],
    ['int8.siq', siqBytes({ n: 10, numberFormat: 'IQ-Int8' }), /NumberFormat "IQ-Int8"/],
    ['no-rate.siq', siqBytes({ n: 10, rate: 'fast' }), /sample rate/],
  ];
  const p = [];
  let refused = 0;
  for (const [name, bytes, want] of cases) {
    const d = det(bytes, name);
    const fmt = /\.tiq$/.test(name) ? 'tek-tiq' : 'tek-siq';
    if (d.kind !== 'format' || d.format !== fmt) { p.push(`${name}: detected as ${d.kind} ${d.format ?? ''}`); continue; }
    const { e } = await read(bytes, name);
    if (!e) p.push(`${name}: not refused`);
    else if (e.params?.problem !== 'damaged' || !want.test(e.message)) p.push(`${name}: ${e.message}`);
    else refused++;
  }
  // A short .siqd, and either file of a pair alone.
  const short = await read(pair.h, 'rec.siqh', { name: 'rec.siqd', bytes: pair.d.subarray(0, 399) });
  if (short.e?.params?.problem !== 'damaged' || !/rec\.siqd/.test(short.e.message)) p.push(`short rec.siqd: ${short.e?.message ?? 'not refused'}`);
  else refused++;
  const lone = await read(pair.h, 'rec.siqh');
  if (lone.e?.code !== 'rsRtb' || lone.e.params.problem !== 'siq-missing-data' || lone.e.params.need !== 'rec.siqd') p.push(`lone rec.siqh: ${lone.e?.message ?? 'not refused'}`);
  else refused++;
  const loneD = await read(pair.d, 'REC.SIQD');
  if (loneD.e?.code !== 'rsRtb' || loneD.e.params.problem !== 'siq-missing-header' || loneD.e.params.need !== 'REC.SIQH') p.push(`lone REC.SIQD: ${loneD.e?.message ?? 'not refused'}`);
  else refused++;
  expect('Tektronix IQ (N1d-2): hostile headers are refused as damaged (samples past the end, huge counts, zero samples, offsets and header sizes out of range, unknown formats, no rate); a .siqh or .siqd alone names the other file', p, `${refused}/${cases.length + 3} refused`);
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

/** A plain decode of the documented TIQ layout, independent of the reader: header fields by regex, samples by DataView. */
function plainTiq(u8) {
  const text = new TextDecoder('latin1').decode(u8.subarray(0, 200000));
  const offset = Number(/^<DataFile offset="(\d{9})"/.exec(text)[1]);
  const head = text.slice(0, offset);
  const tag = (t) => new RegExp(`<${t}[^>]*>([^<]*)</${t}>`).exec(head)?.[1];
  const n = Number(tag('NumberSamples'));
  const int16 = tag('NumberFormat') === 'Int16';
  const le = tag('Endian') !== 'Big';
  const scale = Number(tag('Scaling'));
  const v = new DataView(u8.buffer, u8.byteOffset + offset);
  const b = int16 ? 2 : 4;
  const at = (k) => [(int16 ? v.getInt16(2 * k * b, le) : v.getInt32(2 * k * b, le)) * scale, (int16 ? v.getInt16((2 * k + 1) * b, le) : v.getInt32((2 * k + 1) * b, le)) * scale];
  return { n, rate: Number(tag('SamplingFrequency')), centre: Number(tag('Frequency')), model: /<ProductSpecific name="([^"]*)"/.exec(head)?.[1], at };
}

async function publicTiq() {
  const files = publicFiles().filter((e) => /\.tiq$/i.test(e.path));
  const ok = files.filter((e) => e.state === 'ok');
  if (ok.length === 0) return skip('Tektronix IQ (N1d-2): the public iqtools TIQ', `not downloaded (npm run public): ${files.map((e) => e.url).join(', ')}`);
  for (const e of ok) {
    const name = basename(e.path);
    const b = readFileSync(e.path);
    const u8 = new Uint8Array(b.buffer, b.byteOffset, b.length);
    const p = [];
    const d = det(u8, name);
    if (d.kind !== 'format' || d.format !== 'tek-tiq') p.push(`detected as ${d.kind} ${d.format ?? ''}`);
    const t0 = performance.now();
    const { r, e: err } = await read(u8, name);
    const ms = performance.now() - t0;
    if (err) {
      expect(`Tektronix IQ (N1d-2): ${name} is read and equals a plain decode of the documented layout`, [err.message]);
      continue;
    }
    const ds = r.ds;
    const ref = plainTiq(u8);
    const [I, Q] = ds.channels;
    if (ds.x.length !== ref.n) p.push(`${ds.x.length} points, header ${ref.n}`);
    if (ds.sampleRateHz !== ref.rate) p.push(`rate ${ds.sampleRateHz}, header ${ref.rate}`);
    const centre = ds.sourceInfo?.fields.find((f) => f.key === 'Frequency');
    if (Number(centre?.value) !== ref.centre) p.push(`centre ${centre?.value}, header ${ref.centre}`);
    if (ds.sourceInfo?.instrument?.model !== ref.model) p.push(`model ${ds.sourceInfo?.instrument?.model}`);
    let bad = 0;
    for (let k = 0; k < Math.min(ref.n, I.values.length); k++) {
      const [i, q] = ref.at(k);
      if (I.values[k] !== i || Q.values[k] !== q || ds.x[k] !== k / ref.rate) if (bad++ < 2) p.push(`sample ${k}: ${I.values[k]}, ${Q.values[k]}; plain ${i}, ${q}`);
    }
    if (bad > 2) p.push(`${bad} samples differ`);
    expect(`Tektronix IQ (N1d-2): ${name} (${ref.model}) has its header's count, rate and centre, and every sample equals a plain DataView decode`, p, `${ref.n} IQ pairs at ${ref.rate} S/s, centre ${ref.centre} Hz, read in ${ms.toFixed(0)} ms`);

    const py = findPython();
    if (!py) {
      skip(`Tektronix IQ (N1d-2): ${name} against numpy`, 'Python not found');
      continue;
    }
    const idx = Array.from({ length: 1000 }, (_, k) => Math.floor((k * (ref.n - 1)) / 999));
    const out = spawnSync(py[0], [...py[1], '-E', '-P', join(HERE, 'ref-tekiq.py'), e.path, ...idx.map(String)], { encoding: 'utf8', timeout: 120_000, windowsHide: true, maxBuffer: 1 << 24 });
    let j;
    try { j = JSON.parse((out.stdout ?? '').trim().split('\n').pop()); } catch { j = { missing: `ref-tekiq.py failed: ${(out.stderr ?? '').trim().split('\n').pop()}` }; }
    if (j.missing) {
      skip(`Tektronix IQ (N1d-2): ${name} against numpy`, j.missing);
      continue;
    }
    const q2 = [];
    if (j.n !== ref.n || j.rate !== ds.sampleRateHz || j.centre !== Number(centre?.value)) q2.push(`numpy header ${j.n}, ${j.rate}, ${j.centre}`);
    idx.forEach((k, m) => {
      const [i, q] = j.values[m].map(Number);
      if (I.values[k] !== i || Q.values[k] !== q) if (q2.length < 3) q2.push(`sample ${k}: ${I.values[k]}, ${Q.values[k]}; numpy ${i}, ${q}`);
    });
    let pi = 0;
    let pq = 0;
    for (let k = 0; k < I.values.length; k++) {
      pi += I.values[k] * I.values[k];
      pq += Q.values[k] * Q.values[k];
    }
    const ri = rel(pi, Number(j.powerI));
    const rq = rel(pq, Number(j.powerQ));
    if (ri > 1e-9 || rq > 1e-9) q2.push(`ΣI² ${pi} vs ${j.powerI}, ΣQ² ${pq} vs ${j.powerQ}`);
    expect(`Tektronix IQ (N1d-2): ${name} equals an independent numpy reading (ref-tekiq.py; iqtools itself is not installed)`, q2, `${idx.length} samples exact, ΣI² and ΣQ² within ${Math.max(ri, rq).toExponential(1)}`);
  }
}

export async function runTekIqChecks() {
  section('Tektronix IQ .tiq/.siq (N1d-2)');
  await synthetic();
  await hostile();
  await publicTiq();
}
