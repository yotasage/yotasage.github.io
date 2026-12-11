// The fixtures of `npm run bench` (docs/fft/research.md §6, step S2b), written once to fixtures/out/bench/ (git-ignored)
// with a truth sidecar each (<file>.json) and reused while they exist. The truth is computed from the samples as made:
// the noise's power as added (sample by sample), never the nominal σ.
// - T1 bench-t1-adc16.csv: 65 536 signed 16-bit codes (one column "code"), 10 MS/s, a non-coherent tone (1001.3
//   cycles) at −1 dBFS with H2–H6 at known levels and 1.2 LSB of Gaussian noise before the quantiser. Full scale
//   65 536 codes peak to peak. Truth: SNR, SINAD, ENOB (with the full-scale correction, accuracy.md §1), SFDR, THD.
// - T2 bench-t2-noise10M.wav: 10 M float32 samples at 1 MS/s: white noise of 200 nV/√Hz (nominal) and one spur of
//   30 µV peak at 234 567.8 Hz. Truth: the density (one-sided ASD), the noise from 10 Hz to 100 kHz, the spur's
//   frequency and level (dBV, rms).
// - T3 bench-t3-scope.wav: 4 000 000 float32 samples at 1.25 GS/s (16 MB): a 50.0037 kHz tone of 0.4 V peak with
//   2 mV rms of white noise. Truth: SNR over the whole Nyquist band.
// - T4 bench-t4-before.csv, bench-t4-after.csv: `time,v` captures of 65 536 rows at 100 kS/s: a 1 kHz tone of 1 V
//   peak and a spur at 7.3 kHz, −70 dBc before and −76 dBc after (the change), 10 µV rms noise. Truth: the spur's
//   level difference, 6.000 dB as made, and each spur's level.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, gauss, ksum, u01 } from '../lib.mjs';

export const BENCH_DIR = join(OUT, 'bench');
const TWO_PI = 2 * Math.PI;
const db10 = (p) => 10 * Math.log10(p);
const VERSION = 2; // bump when a fixture changes, so old files are made again

export const T1 = { file: 'bench-t1-adc16.csv', n: 65536, fs: 10e6, cycles: 1001.3, dbfs: -1, bits: 16, fsCodes: 65536, sigmaLsb: 1.2, harmDbc: [-84, -79, -95, -91, -101], seed: 0x7101 };
export const T2 = { file: 'bench-t2-noise10M.wav', n: 10_000_000, fs: 1e6, asdNom: 200e-9, spurHz: 234567.8, spurPk: 30e-6, band: [10, 100e3], seed: 0x7202 };
export const T3 = { file: 'bench-t3-scope.wav', n: 4_000_000, fs: 1.25e9, f0: 50003.7, amp: 0.4, sigma: 2e-3, maxFftN: 1 << 20, seed: 0x7303 };
export const T4 = { files: ['bench-t4-before.csv', 'bench-t4-after.csv'], n: 65536, fs: 100e3, f0: 1000, amp: 1, spurHz: 7300, spurDbc: [-70, -76], sigma: 10e-6, seeds: [0x7404, 0x7405] };

/** Mono float32 WAV of `x` at `fs` (an integer rate). */
function writeWav(file, x, fs) {
  const n = x.length;
  const b = Buffer.alloc(44 + 4 * n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + 4 * n, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(3, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(fs, 24); b.writeUInt32LE((4 * fs) >>> 0, 28);
  b.writeUInt16LE(4, 32); b.writeUInt16LE(32, 34); b.write('data', 36); b.writeUInt32LE(4 * n, 40);
  for (let i = 0; i < n; i++) b.writeFloatLE(x[i], 44 + 4 * i);
  writeFileSync(file, b);
}
/** Variance (mean removed) of the float32-rounded `x` minus `clean`, with exact sums. */
function noisePower(x, clean, f32 = true) {
  const n = x.length;
  const r = (v) => (f32 ? Math.fround(v) : v);
  const mean = ksum(n, (i) => r(x[i]) - clean(i)) / n;
  return ksum(n, (i) => (r(x[i]) - clean(i) - mean) ** 2) / n;
}

function makeT1() {
  const { n, fs, cycles, dbfs, fsCodes, sigmaLsb, harmDbc, seed } = T1;
  const a1 = (fsCodes / 2) * 10 ** (dbfs / 20);
  const amps = [a1, ...harmDbc.map((d) => a1 * 10 ** (d / 20))];
  const phases = amps.map((_, k) => TWO_PI * u01(k, seed ^ 0x55));
  const clean = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (let k = 0; k < amps.length; k++) v += amps[k] * Math.sin(TWO_PI * (((k + 1) * cycles * i) / n) + phases[k]);
    clean[i] = v;
  }
  const codes = new Int32Array(n);
  for (let i = 0; i < n; i++) codes[i] = Math.max(-32768, Math.min(32767, Math.round(clean[i] + sigmaLsb * gauss(i, seed))));
  // Noise = everything the quantised record holds besides the tone and its harmonics (added noise + quantisation).
  const pn = noisePower(codes, (i) => clean[i], false);
  const ps = (a1 * a1) / 2;
  const ph = amps.slice(1).reduce((s, a) => s + (a * a) / 2, 0);
  const sinad = db10(ps / (pn + ph));
  const truth = {
    f0Hz: (cycles * fs) / n,
    snrDb: db10(ps / pn),
    sinadDb: sinad,
    enobBits: (sinad - 1.7609125905568124 + 20 * Math.log10(fsCodes / (2 * a1))) / 6.020599913279624,
    sfdrDbc: -Math.max(...harmDbc),
    thdDbc: db10(ph / ps),
    harmonicsDbc: Object.fromEntries(harmDbc.map((d, k) => [`H${k + 2}`, d])),
    fullScaleCodes: fsCodes,
    bits: T1.bits,
  };
  const file = join(BENCH_DIR, T1.file);
  let s = 'code\n';
  for (let i = 0; i < n; i++) s += `${codes[i]}\n`;
  writeFileSync(file, s);
  return { file, truth, meta: { n, fs, note: 'one column of signed 16-bit codes, no time column: fs is not in the file' } };
}

function makeT2() {
  const { n, fs, asdNom, spurHz, spurPk, band, seed } = T2;
  const sigma = asdNom * Math.sqrt(fs / 2);
  const ph = TWO_PI * u01(1, seed ^ 0x55);
  const spur = (i) => spurPk * Math.sin(TWO_PI * ((spurHz * i) / fs) + ph);
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = sigma * gauss(i, seed) + spur(i);
  const pn = noisePower(x, spur);
  const asd = Math.sqrt((2 * pn) / fs);
  const file = join(BENCH_DIR, T2.file);
  writeWav(file, x, fs);
  return {
    file,
    truth: {
      asdVrtHz: asd,
      intNoiseVrms: asd * Math.sqrt(band[1] - band[0]),
      band,
      spurHz,
      spurDbv: 20 * Math.log10(spurPk / Math.SQRT2),
      spurVpk: spurPk,
    },
    meta: { n, fs, sigmaNominal: sigma },
  };
}

function makeT3() {
  const { n, fs, f0, amp, sigma, maxFftN, seed } = T3;
  const ph = TWO_PI * u01(1, seed ^ 0x55);
  const tone = (i) => amp * Math.sin(TWO_PI * ((f0 * i) / fs) + ph);
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = tone(i) + sigma * gauss(i, seed);
  const pn = noisePower(x, tone);
  const pn1M = noisePower(x.subarray(0, maxFftN), tone);
  const file = join(BENCH_DIR, T3.file);
  writeWav(file, x, fs);
  return {
    file,
    truth: {
      f0Hz: f0,
      snrDb: db10((amp * amp) / 2 / pn),
      snrFirst1MDb: db10((amp * amp) / 2 / pn1M),
      samplesPerCycle: fs / f0,
      cyclesInMaxFft: (maxFftN * f0) / fs,
    },
    meta: { n, fs, note: 'no decimation in the tool today (N1): a single FFT holds at most 2^20 samples, 42 cycles' },
  };
}

function makeT4() {
  const { n, fs, f0, amp, spurHz, spurDbc, sigma, seeds } = T4;
  const out = [];
  for (let c = 0; c < 2; c++) {
    const sp = amp * 10 ** (spurDbc[c] / 20);
    const p1 = TWO_PI * u01(1, seeds[c] ^ 0x55), p2 = TWO_PI * u01(2, seeds[c] ^ 0x55);
    let s = 'time,v\n';
    for (let i = 0; i < n; i++) {
      const v = amp * Math.sin(TWO_PI * ((f0 * i) / fs) + p1) + sp * Math.sin(TWO_PI * ((spurHz * i) / fs) + p2) + sigma * gauss(i, seeds[c]);
      s += `${(i / fs).toPrecision(10)},${v.toPrecision(10)}\n`;
    }
    const file = join(BENCH_DIR, T4.files[c]);
    writeFileSync(file, s);
    out.push(file);
  }
  return {
    files: out,
    truth: { spurHz, spurDbcBefore: spurDbc[0], spurDbcAfter: spurDbc[1], deltaDb: spurDbc[0] - spurDbc[1], f0Hz: f0 },
    meta: { n, fs, note: 'before and after: the same tone, the spur 6 dB lower after; the noise of each its own' },
  };
}

const MAKERS = { T1: [makeT1, T1.file], T2: [makeT2, T2.file], T3: [makeT3, T3.file], T4: [makeT4, T4.files[0]] };

/** The bench fixtures, made when missing: `{ T1: { file, truth, meta }, …, T4: { files, truth, meta } }`. */
export function benchFixtures({ only = null, log = console.log } = {}) {
  mkdirSync(BENCH_DIR, { recursive: true });
  const res = {};
  for (const [task, [make, first]] of Object.entries(MAKERS)) {
    if (only && !only.includes(task)) continue;
    const side = join(BENCH_DIR, `${first}.json`);
    let fx = existsSync(side) ? JSON.parse(readFileSync(side, 'utf8')) : null;
    const files = fx ? fx.files ?? [fx.file] : [];
    if (!fx || fx.version !== VERSION || !files.every((f) => existsSync(f))) {
      const t0 = performance.now();
      fx = { version: VERSION, task, ...make() };
      writeFileSync(side, JSON.stringify(fx, null, 1));
      log(`bench fixture ${task} made in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    }
    res[task] = fx;
  }
  return res;
}
