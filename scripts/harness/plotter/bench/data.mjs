// Inputs of the benchmark tasks (research.md §6, D36), written deterministically into fixtures/out/bench/ with
// `truth.json` (what each file holds and the values the checks compare). T1 uses the generated fixture gen-raw-50MB
// (npm run fixtures); its V(out) is 0.7 sin(2π·10 kHz·t − 0.8), whose 10–90 % rise time is 2·asin(0.8)/(2π·10 kHz).
//   T2  t2-two-channels.csv  1001 rows, `t [ms],v_in [V],v_out [V]`: a 200 Hz input sine and an RC-filtered output
//       (gain 0.85, lag 0.55 rad) with 5 mV of noise, over 10 ms.
//   T3  t3-capture-a.csv, t3-capture-b.csv  two captures of the same step (`t [s],v [V]`, 1 GS/s, 4000 samples): a
//       damped ring-up A·[1 − e^(−τ'/40 ns)·cos(2π·20 MHz·τ')] from the edge on, 10 mV of noise. B's edge is
//       137.25 ns later, its gain 1.03 and its noise another seed.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gauss } from '../fixtures/signals.mjs';

export const BENCH = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'fixtures', 'out', 'bench');
export const RAW50 = join(BENCH, '..', 'gen-raw-50MB.raw');
const TAU = 2 * Math.PI;

export const T1 = { file: RAW50, trace: 'V(out)', rise1090: (2 * Math.asin(0.8)) / (TAU * 10e3) };
export const T2 = { file: 't2-two-channels.csv', rows: 1001, xUnit: 'ms', yUnit: 'V', widthIn: 3.5, fontPt: 8 };
export const T3 = {
  files: ['t3-capture-a.csv', 't3-capture-b.csv'],
  n: 4000, dt: 1e-9, edgeA: 1.0e-6, offset: 137.25e-9, gainB: 1.03, amp: 1.0, tau: 40e-9, ring: 20e6, noise: 0.01,
};

function t2Csv() {
  const lines = ['t [ms],v_in [V],v_out [V]'];
  for (let i = 0; i < T2.rows; i++) {
    const t = (i * 10) / (T2.rows - 1); // ms
    const vin = Math.sin(TAU * 0.2 * t) + 0.005 * gauss(301, i);
    const vout = 0.85 * Math.sin(TAU * 0.2 * t - 0.55) + 0.005 * gauss(302, i);
    lines.push(`${t.toFixed(3)},${vin.toFixed(6)},${vout.toFixed(6)}`);
  }
  return lines.join('\n') + '\n';
}

function t3Csv(edge, gain, seed) {
  const lines = ['t [s],v [V]'];
  for (let i = 0; i < T3.n; i++) {
    const t = i * T3.dt;
    const u = t - edge;
    const clean = u <= 0 ? 0 : T3.amp * (1 - Math.exp(-u / T3.tau) * Math.cos(TAU * T3.ring * u));
    lines.push(`${t.toExponential(6)},${(gain * clean + T3.noise * gauss(seed, i)).toFixed(6)}`);
  }
  return lines.join('\n') + '\n';
}

export function writeBenchData() {
  mkdirSync(BENCH, { recursive: true });
  writeFileSync(join(BENCH, T2.file), t2Csv());
  writeFileSync(join(BENCH, T3.files[0]), t3Csv(T3.edgeA, 1, 101));
  writeFileSync(join(BENCH, T3.files[1]), t3Csv(T3.edgeA + T3.offset, T3.gainB, 202));
  const truth = {
    T1: { file: 'gen-raw-50MB.raw', trace: T1.trace, rise1090_s: T1.rise1090, note: 'V(out) = 0.7 sin(2π·10 kHz·t − 0.8); 10/90 % of min..max' },
    T2: { file: T2.file, widthIn: T2.widthIn, fontPt: T2.fontPt, xUnit: T2.xUnit, yUnit: T2.yUnit },
    T3: { files: T3.files, offset_s: T3.offset, gainB: T3.gainB, edgeA_s: T3.edgeA, dt_s: T3.dt },
  };
  writeFileSync(join(BENCH, 'truth.json'), JSON.stringify(truth, null, 2));
  return truth;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const t = writeBenchData();
  console.log(`bench data in ${BENCH}: T1 rise ${(t.T1.rise1090_s * 1e6).toFixed(4)} µs, T3 offset ${t.T3.offset_s * 1e9} ns`);
}
