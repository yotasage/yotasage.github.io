// The large fixtures of `npm run perf` (docs/fft/performance.md §3), written once to fixtures/out/ (git-ignored) and
// reused while they exist: `node fixtures/generate.mjs --perf` makes them ahead, perf.mjs makes what is missing.
// - noise-white-10M.wav: the families.mjs fixture `noise-white-10M` (10 M samples, σ = 1 mV, 1 MS/s) as a mono float32
//   WAV of 40 MB (fixtures/wav.mjs);
// - perf-noise-white.csv: the same samples as `time,v` rows until the file reaches 100 MB (about 4.8 M rows; the
//   plotter's gen-csv-100MB is not reused: generating into the plotter's fixtures/out breaks a site unit test, notes-S1b);
// - perf-tone-coh-16-1M.wav: a coherent tone of 2^20 samples at −0.5 dBFS (bin 100 003, the tone-coh-ideal bin),
//   quantised to 16 bits, the 2^20-point DFT of B-SETTING, B-HOVER, B-EXPORT and B-LONG;
// - perf-cmp-1..4.wav: four 2^20-sample tones (bins 50 021, 100 003, 150 011, 200 003, a little noise) for B-COMPARE;
// - tone-coh-16.wav (families.mjs, 2^16 samples): the phone's 2^16-point DFT.

import { closeSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, gauss } from '../lib.mjs';
import { fixture, forget } from './families.mjs';
import { wavFixture } from './wav.mjs';

const FS = 1e6;
const N1M = 1 << 20;
const CSV_BYTES = 100e6;

/** Writes `x` (Float64Array) as a mono float32 WAV at `fs`. */
function writeWav(file, x, fs) {
  const n = x.length;
  const b = Buffer.alloc(44 + 4 * n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + 4 * n, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(3, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(fs, 24); b.writeUInt32LE(4 * fs, 28);
  b.writeUInt16LE(4, 32); b.writeUInt16LE(32, 34); b.write('data', 36); b.writeUInt32LE(4 * n, 40);
  for (let i = 0; i < n; i++) b.writeFloatLE(x[i], 44 + 4 * i);
  writeFileSync(file, b);
}

/** A tone at bin `m` of `n`, amplitude `amp`, optional noise σ and quantisation to `bits` over ±1. */
function tone(n, m, amp, { sigma = 0, bits = null, seed = 1 } = {}) {
  const x = new Float64Array(n);
  const q = bits ? 2 / 2 ** bits : 0;
  for (let i = 0; i < n; i++) {
    let v = amp * Math.sin((2 * Math.PI * m * i) / n + 0.3) + (sigma ? sigma * gauss(i, seed) : 0);
    if (q) v = Math.max(-1, Math.min(1 - q, Math.round(v / q) * q));
    x[i] = v;
  }
  return x;
}

/** The noise of `noise-white-10M` as `time,v` rows until `CSV_BYTES`; returns the number of rows. */
function writeCsv(file) {
  const f = fixture('noise-white-10M');
  const fd = openSync(file, 'w');
  let bytes = 0, rows = 0;
  try {
    const head = 'time,v\n';
    writeSync(fd, head);
    bytes += head.length;
    const CHUNK = 50_000;
    while (bytes < CSV_BYTES && rows < f.samples.length) {
      let s = '';
      for (let k = 0; k < CHUNK && rows < f.samples.length; k++, rows++) s += `${(rows / FS).toFixed(6)},${f.samples[rows].toPrecision(6)}\n`;
      writeSync(fd, s);
      bytes += s.length;
    }
  } finally { closeSync(fd); }
  forget('noise-white-10M');
  writeFileSync(`${file}.json`, JSON.stringify({ rows, bytes }));
  return rows;
}

/** Paths and sizes of every perf fixture, made when missing: `{ noiseWav, noiseCsv, tone1M, phone, cmp[] }` with `{ file, name, n }`. */
export function perfFixtures({ log = console.log } = {}) {
  mkdirSync(OUT, { recursive: true });
  const t0 = performance.now();
  const made = [];
  const noise = wavFixture('noise-white-10M');
  const phone = wavFixture('tone-coh-16');
  const csv = join(OUT, 'perf-noise-white.csv');
  if (!existsSync(csv) || !existsSync(`${csv}.json`)) { writeCsv(csv); made.push('perf-noise-white.csv'); }
  const csvRows = JSON.parse(readFileSync(`${csv}.json`, 'utf8')).rows;
  const one = (name, make) => {
    const file = join(OUT, name);
    if (!existsSync(file)) { writeWav(file, make(), FS); made.push(name); }
    return { file, name, n: N1M };
  };
  const amp = 10 ** (-0.5 / 20);
  const tone1M = one('perf-tone-coh-16-1M.wav', () => tone(N1M, 100003, amp, { bits: 16 }));
  const cmp = [50021, 100003, 150011, 200003].map((m, k) => one(`perf-cmp-${k + 1}.wav`, () => tone(N1M, m, 0.5, { sigma: 1e-4, seed: 11 + k })));
  if (made.length) log(`perf fixtures made: ${made.join(', ')} (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
  return {
    noiseWav: { file: noise.file, name: 'noise-white-10M.wav', n: noise.n },
    noiseCsv: { file: csv, name: 'perf-noise-white.csv', n: csvRows },
    tone1M,
    phone: { file: phone.file, name: 'tone-coh-16.wav', n: phone.n },
    cmp,
  };
}

