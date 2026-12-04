// npm run check, section "limits" (security.md §7 I3, and I2 for archives): every reader of lib/waveforms (and the
// CSV mapper of lib/plotter) at each of its caps and one past it, with small inputs made here. Caps that are small
// (columns and channels 4096, VCD signals 4096, .npy header 64 KiB, archive entries 256) are tried as they are; caps
// on rows, values, transitions, header bytes and archive sizes are lowered for the check with withWaveformLimits.
// At the cap the file loads; one past it the reader throws a WaveformLimitError with the cap's code and a message.

import * as importedCsv from '../../../lib/plotter/csvMapper.ts';
import * as importedLimits from '../../../lib/waveforms/limits.ts';
import * as importedLoaders from '../../../lib/waveforms/loaders.ts';
import * as importedRaw from '../../../lib/waveforms/spiceRaw.ts';
import * as importedVcd from '../../../lib/waveforms/vcd.ts';
import { npyHeader, zipBytes } from './fixtures/formats.mjs';
import { expect, guard, section } from './lib.mjs';

const csvMap = importedCsv.default ?? importedCsv;
const limits = importedLimits.default ?? importedLimits;
const L = importedLoaders.default ?? importedLoaders;
const raw = importedRaw.default ?? importedRaw;
const vcd = importedVcd.default ?? importedVcd;
const CAP = limits.WAVEFORM_LIMITS;

const ab = (buf) => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
const csv = (rows, cols) => [Array.from({ length: cols }, (_, c) => `c${c}`).join(','), ...Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => r + c).join(','))].join('\n');
const npy = (shape, bytes) => ab(Buffer.concat([npyHeader('<f8', shape), Buffer.alloc(bytes)]));
function npyV2(headerLen) {
  const dict = `{'descr': '<f8', 'fortran_order': False, 'shape': (2,), }`;
  const head = Buffer.alloc(12 + headerLen, 0x20);
  head[0] = 0x93; head.write('NUMPY', 1, 'latin1'); head[6] = 2; head[7] = 0;
  head.writeUInt32LE(headerLen, 8);
  head.write(dict, 12, 'latin1');
  head[12 + headerLen - 1] = 0x0a;
  return ab(Buffer.concat([head, Buffer.alloc(16)]));
}
function wav(channels, frames) {
  const b = Buffer.alloc(44 + channels * frames * 2);
  b.write('RIFF', 0); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20);
  b.writeUInt16LE(channels, 22); b.writeUInt32LE(1000, 24); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(channels * frames * 2, 40);
  return ab(b);
}
function spice(vars, points) {
  const head = ['Title: t', 'Plotname: Transient Analysis', 'Flags: real', `No. Variables: ${vars}`, `No. Points: ${points}`, 'Variables:',
    ...Array.from({ length: vars }, (_, v) => `\t${v}\t${v ? `v(n${v})` : 'time'}\t${v ? 'voltage' : 'time'}`), 'Values:'];
  const body = [];
  for (let p = 0; p < points; p++) for (let v = 0; v < vars; v++) body.push(v ? `\t${p + v}` : `${p}\t${p * 1e-6}`);
  return ab(Buffer.from(`${head.join('\n')}\n${body.join('\n')}\n`, 'latin1'));
}
function vcdText(signals, transitions, headerPad = 0) {
  const ids = Array.from({ length: signals }, (_, i) => `s${i}`);
  let head = `$timescale 1ns $end\n$scope module top $end\n${ids.map((id) => `$var wire 1 ${id} w_${id} $end`).join('\n')}\n$upscope $end\n`;
  if (headerPad) head += `$comment ${'x'.repeat(Math.max(0, headerPad - head.length - 15))} $end\n`;
  const body = Array.from({ length: transitions }, (_, i) => `#${i}\n${i % 2}s0`).join('\n');
  return `${head}$enddefinitions $end\n${body}\n`;
}
const s1p = (n) => `# Hz S MA R 50\n${Array.from({ length: n }, (_, i) => `${(i + 1) * 1e6} 0.5 -${i}`).join('\n')}\n`;
const npz = (entries) => ab(zipBytes(entries));
const entry = (name, method = 0, data = npyBytes8()) => ({ name, data, method });
/** A stored .npy entry of exactly `bytes` bytes (a 496-number array, padded or cut at the end). */
function sized(bytes) {
  const head = npyHeader('<f8', [496]);
  return { name: 'a.npy', data: Buffer.concat([head, Buffer.alloc(bytes - head.length)]), method: 0 };
}
function npyBytes8() { return Buffer.concat([npyHeader('<f8', [4]), Buffer.from(new Float64Array([1, 2, 3, 4]).buffer)]); }

/** Each: [name, limits to lower or null, at the cap, one past it, code]. */
const CASES = [
  ['CSV rows', { maxRows: 100 }, () => L.parseDelimitedText(csv(100, 3), 'a.csv'), () => L.parseDelimitedText(csv(101, 3), 'a.csv'), 'rows'],
  [`CSV columns (${CAP.maxChannels})`, null, () => L.parseDelimitedText(csv(2, CAP.maxChannels), 'a.csv'), () => L.parseDelimitedText(csv(2, CAP.maxChannels + 1), 'a.csv'), 'channels'],
  ['CSV array bytes at 64-bit (rows × columns × 8)', { maxArrayBytes: 8000 }, () => L.parseDelimitedText(csv(100, 10), 'a.csv'), () => L.parseDelimitedText(csv(101, 10), 'a.csv'), 'values'],
  ['CSV array bytes at 32-bit (X 8, others 4 bytes)', { maxArrayBytes: 8000, precision: 'f32' }, () => L.parseDelimitedText(csv(181, 10), 'a.csv'), () => L.parseDelimitedText(csv(182, 10), 'a.csv'), 'values'],
  ['SPICE .raw array bytes, Auto (64-bit up to 20M points)', { maxArrayBytes: 8000, precision: 'auto' }, () => raw.parseSpiceRawBuffer(spice(3, 333), 'a.raw'), () => raw.parseSpiceRawBuffer(spice(3, 334), 'a.raw'), 'values'],
  ['CSV header length', { maxTextHeaderBytes: 200 }, () => L.parseDelimitedText(`h,${'y'.repeat(198)}\n1,2\n3,4`, 'a.csv'), () => L.parseDelimitedText(`h,${'y'.repeat(199)}\n1,2\n3,4`, 'a.csv'), 'header'],
  ['CSV mapper rows', { maxRows: 100 }, () => csvMap.parseDelimitedWithMapping(csv(100, 3), 'a.csv', { xColumn: 0, includeColumns: [1, 2] }), () => csvMap.parseDelimitedWithMapping(csv(101, 3), 'a.csv', { xColumn: 0, includeColumns: [1, 2] }), 'rows'],
  ['JSON rows', { maxRows: 100 }, () => L.parseJsonWaveform(JSON.stringify(Array.from({ length: 100 }, (_, i) => ({ t: i, v: i }))), 'a.json'), () => L.parseJsonWaveform(JSON.stringify(Array.from({ length: 101 }, (_, i) => ({ t: i, v: i }))), 'a.json'), 'rows'],
  [`JSON columns (${CAP.maxChannels})`, null, () => L.parseJsonWaveform(JSON.stringify(Object.fromEntries(Array.from({ length: CAP.maxChannels }, (_, i) => [`k${i}`, [1, 2]]))), 'a.json'), () => L.parseJsonWaveform(JSON.stringify(Object.fromEntries(Array.from({ length: CAP.maxChannels + 1 }, (_, i) => [`k${i}`, [1, 2]]))), 'a.json'), 'channels'],
  ['Touchstone points', { maxRows: 100 }, () => L.parseTouchstoneText(s1p(100), 'a.s1p'), () => L.parseTouchstoneText(s1p(101), 'a.s1p'), 'rows'],
  ['.npy rows', { maxRows: 100 }, () => L.parseNpyBuffer(npy([100], 800), 'a.npy'), () => L.parseNpyBuffer(npy([101], 808), 'a.npy'), 'rows'],
  [`.npy columns (${CAP.maxChannels})`, null, () => L.parseNpyBuffer(npy([2, CAP.maxChannels], 16 * CAP.maxChannels), 'a.npy'), () => L.parseNpyBuffer(npy([2, CAP.maxChannels + 1], 16 * (CAP.maxChannels + 1)), 'a.npy'), 'channels'],
  [`.npy header length (${CAP.maxNpyHeaderBytes} bytes)`, null, () => L.parseNpyBuffer(npyV2(CAP.maxNpyHeaderBytes), 'a.npy'), () => L.parseNpyBuffer(npyV2(CAP.maxNpyHeaderBytes + 1), 'a.npy'), 'header'],
  ['.npy shape against the bytes present', null, () => L.parseNpyBuffer(npy([8], 64), 'a.npy'), () => L.parseNpyBuffer(npy([9], 64), 'a.npy'), 'npyShape'],
  ['WAV frames', { maxRows: 100 }, () => L.parseWavBuffer(wav(2, 100), 'a.wav'), () => L.parseWavBuffer(wav(2, 101), 'a.wav'), 'rows'],
  [`WAV channels (${CAP.maxChannels})`, null, () => L.parseWavBuffer(wav(CAP.maxChannels, 2), 'a.wav'), () => L.parseWavBuffer(wav(CAP.maxChannels + 1, 2), 'a.wav'), 'channels'],
  ['SPICE .raw points', { maxRows: 100 }, () => raw.parseSpiceRawBuffer(spice(3, 100), 'a.raw'), () => raw.parseSpiceRawBuffer(spice(3, 101), 'a.raw'), 'rows'],
  [`SPICE .raw variables (${CAP.maxChannels})`, null, () => raw.parseSpiceRawBuffer(spice(CAP.maxChannels, 2), 'a.raw'), () => raw.parseSpiceRawBuffer(spice(CAP.maxChannels + 1, 2), 'a.raw'), 'channels'],
  [`VCD signals (${CAP.maxSignals})`, null, () => vcd.parseVcdText(vcdText(CAP.maxSignals, 4), 'a.vcd'), () => vcd.parseVcdText(vcdText(CAP.maxSignals + 1, 4), 'a.vcd'), 'signals'],
  ['VCD value changes', { maxTransitions: 100 }, () => vcd.parseVcdText(vcdText(1, 100), 'a.vcd'), () => vcd.parseVcdText(vcdText(1, 101), 'a.vcd'), 'transitions'],
  ['VCD header length', { maxVcdHeaderBytes: 400 }, () => vcd.parseVcdText(vcdText(1, 4, 400), 'a.vcd'), () => vcd.parseVcdText(vcdText(1, 4, 401), 'a.vcd'), 'header'],
  [`.npz entries (${CAP.maxZipEntries})`, null, () => L.parseNpzBufferAsync(npz(Array.from({ length: CAP.maxZipEntries }, (_, i) => entry(`a${i}.npy`))), 'a.npz'), () => L.parseNpzBufferAsync(npz(Array.from({ length: CAP.maxZipEntries + 1 }, (_, i) => entry(`a${i}.npy`))), 'a.npz'), 'zipEntries'],
  ['.npz entry names', null, () => L.parseNpzBufferAsync(npz([entry('dir/a..b.npy')]), 'a.npz'), () => L.parseNpzBufferAsync(npz([entry('C:/evil/x.npy')]), 'a.npz'), 'zipName'],
  ['.npz declared size', { maxZipBytes: 4096 }, () => L.parseNpzBufferAsync(npz([sized(4096)]), 'a.npz'), () => L.parseNpzBufferAsync(npz([sized(4097)]), 'a.npz'), 'zipSize'],
  ['.npz unpacked ÷ packed size', null, () => L.parseNpzBufferAsync(npz([{ name: 'a.npy', data: npyBytes8(), method: 8 }]), 'a.npz'), () => L.parseNpzBufferAsync(npz([{ name: 'z.npy', data: Buffer.concat([npyHeader('<f8', [100_000]), Buffer.alloc(800_000)]), method: 8 }]), 'a.npz'), 'zipRatio'],
];

async function outcome(patch, fn) {
  try {
    await (patch ? limits.withWaveformLimits(patch, fn) : fn());
    return { loaded: true };
  } catch (e) {
    return { loaded: false, code: e?.name === 'WaveformLimitError' ? e.code : null, message: String(e?.message ?? e) };
  }
}

export async function runLimitChecks() {
  section('limits');
  for (const [name, patch, at, past, code] of CASES) {
    await guard(name, async () => {
      const a = await outcome(patch, at);
      const b = await outcome(patch, past);
      expect(`I3 ${name}: loads at the cap, refused one past it`, [
        a.loaded ? '' : `at the cap: ${a.message}`,
        b.loaded ? 'one past the cap: loaded' : b.code !== code ? `one past the cap: ${b.code ?? 'not a limit error'} (${b.message.slice(0, 120)})` : '',
        b.loaded || b.message.length > 20 ? '' : `message too short: ${b.message}`,
      ], b.loaded ? '' : b.message);
    });
  }
}
