// N7a: the spectrogram and the harmonic table (docs/plotter/notes-N7.md). A linear chirp's ridge is at its frequency
// in every time slice (within one bin); two tones are two lines; a sine at a bin's centre reads its level in dB, dBFS
// and the PSD of white noise its variance over fs/2; the raster stays the view's size on 10 M samples; the colour
// picture puts the highest frequency on top; THD, SFDR and the harmonics of a signal with known harmonics match within
// 0.1 dB, SINAD and ENOB of a quantised sine the theory within 0.2 dB, and the FFT tool's runAnalysis gives the same
// numbers on the same samples; sliced = one step bit for bit; the jobs stop when cancelled.

import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import test from 'node:test';
import { createDefaultSetup, runAnalysis } from '../fft/metrics/analyze';
import { uniformAxis } from './data/timeAxis';
import { harmonics, harmonicsSl, type HarmonicTable } from './harmonics';
import { spectrogramImage, spectrogramLut } from './specImage';
import { rowEdgeFreq, rowOfFreq, spectrogram, spectrogramSl, type SpectrogramResult } from './spectrogram';
import { makeTrace } from './traceData';
import type { ResolvedTrace, TraceConfig } from './types';
import { analysisJob } from './worker/analysis';
import { JobQueue } from './worker/jobs';
import { drain, setSliceStep } from './worker/sliced';

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(r: () => number): () => number {
  return () => Math.sqrt(-2 * Math.log(r() + 1e-300)) * Math.cos(2 * Math.PI * r());
}

const times = (n: number, dt: number) => ({ t0: 0, dt, off: 0, length: n });

function trace(id: string, values: Float32Array | Float64Array, dt: number): ResolvedTrace {
  const cfg = { id, datasetId: id, channelId: id, label: id, visible: true, yAxis: 'left', subplot: 0, unit: 'V' } as unknown as TraceConfig;
  return makeTrace(cfg, uniformAxis(0, dt, values.length), values, { xOffset: 0, gain: 1, offset: 0 }, 'analog', undefined, '');
}

/** Column c's row with the largest value. */
function ridgeRow(res: SpectrogramResult, c: number): number {
  let best = -1;
  let bv = -Infinity;
  for (let r = 0; r < res.rows; r++) {
    const v = res.values[r * res.cols + c];
    if (v > bv) {
      bv = v;
      best = r;
    }
  }
  return best;
}


test('N7a: a linear chirp’s ridge is at its frequency in every time slice, linear and log rows', () => {
  const fs = 1e6;
  const n = 200_000;
  const f0 = 10e3;
  const f1 = 400e3;
  const T = n / fs;
  const k = (f1 - f0) / T;
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / fs;
    y[i] = Math.sin(2 * Math.PI * (f0 * t + (k * t * t) / 2));
  }
  for (const yLog of [false, true]) {
    const res = spectrogram(times(n, 1 / fs), y, undefined, undefined, { segment: 1024, overlap: 0.5, cols: 400, rows: 512, yLog });
    assert.equal(res.reason, null);
    assert.equal(res.cols, res.used, 'one segment per column');
    let worst = 0;
    for (let c = 0; c < res.cols; c++) {
      const tc = res.tStart + ((c + 0.5) * (res.tEnd - res.tStart)) / res.cols;
      const fi = f0 + k * tc;
      const r = ridgeRow(res, c);
      // The row holds the ridge's bin (a row narrower than a bin is the nearest bin).
      const lo = rowEdgeFreq(res, r);
      const hi = rowEdgeFreq(res, r + 1);
      const err = fi < lo ? lo - fi : fi > hi ? fi - hi : 0;
      worst = Math.max(worst, err / res.df);
    }
    assert.ok(worst <= 1, `${yLog ? 'log' : 'linear'}: worst ridge error ${worst.toFixed(3)} bins`);
  }
});

test('N7a: two tones are two lines; a sine reads its level in dB and dBFS, white noise its PSD', () => {
  const fs = 1e6;
  const n = 100_000;
  const df = fs / 1024;
  const fa = 50 * df;
  const fb = 200 * df;
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) y[i] = 0.5 * Math.sin((2 * Math.PI * fa * i) / fs) + 0.05 * Math.sin((2 * Math.PI * fb * i) / fs);
  const res = spectrogram(times(n, 1 / fs), y, undefined, undefined, { segment: 1024, overlap: 0.5, cols: 100, rows: 512 });
  const ra = rowOfFreq(res, fa);
  const rb = rowOfFreq(res, fb);
  for (let c = 0; c < res.cols; c++) {
    assert.equal(ridgeRow(res, c), ra);
    // The second line: the largest row away from the first's main lobe.
    let best = -1;
    let bv = -Infinity;
    for (let r = 0; r < res.rows; r++) {
      if (Math.abs(r - ra) <= 4) continue;
      const v = res.values[r * res.cols + c];
      if (v > bv) {
        bv = v;
        best = r;
      }
    }
    assert.equal(best, rb);
    assert.ok(Math.abs(res.values[ra * res.cols + c] - 20 * Math.log10(0.5 / Math.SQRT2)) < 0.01, `dB level ${res.values[ra * res.cols + c]}`);
    assert.ok(Math.abs(bv - 20 * Math.log10(0.05 / Math.SQRT2)) < 0.01);
  }
  const fsRes = spectrogram(times(n, 1 / fs), y, undefined, undefined, { segment: 1024, cols: 50, rows: 512, scale: 'dBFS', fullScale: 2 });
  assert.ok(Math.abs(fsRes.peak - 20 * Math.log10(0.5)) < 0.01, `dBFS peak ${fsRes.peak}`);
  assert.equal(fsRes.fullScale, 2);

  // White noise of variance 0.01 at fs = 1: PSD 0.01 / 0.5 = 0.02 unit²/Hz, averaged over the interior bins.
  const g = gauss(rng(5));
  const m = 1_000_000;
  const w = new Float32Array(m);
  for (let i = 0; i < m; i++) w[i] = 0.1 * g();
  const psd = spectrogram(times(m, 1), w, undefined, undefined, { segment: 256, overlap: 0, cols: 50, rows: 128, scale: 'psd', reduce: 'mean' });
  assert.ok(psd.hopUsed > psd.hop, 'the hop is raised past 32 segments per column');
  let sum = 0;
  let cnt = 0;
  for (let r = 2; r < psd.rows - 2; r++) {
    for (let c = 0; c < psd.cols; c++) {
      sum += Math.pow(10, psd.values[r * psd.cols + c] / 10);
      cnt++;
    }
  }
  const db = 10 * Math.log10(sum / cnt);
  assert.ok(Math.abs(db - 10 * Math.log10(0.02)) < 0.2, `PSD ${db.toFixed(3)} dB against ${(10 * Math.log10(0.02)).toFixed(3)}`);
});

test('N7a: the raster stays the view’s size on 10 M samples, and the picture puts high frequencies on top', () => {
  const n = 10_000_000;
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) y[i] = Math.sin(i * 0.01);
  const res = spectrogram(times(n, 1e-9), y, undefined, undefined, { segment: 64, overlap: 0.95, cols: 800, rows: 400 });
  assert.ok(res.segments > 3_000_000);
  assert.ok(res.used <= 800 * 32, `${res.used} segments computed`);
  assert.equal(res.values.length, res.cols * res.rows);
  assert.ok(res.cols <= 800 && res.rows <= 400);
  const big = spectrogram(times(n, 1e-9), y, undefined, undefined, { segment: 1 << 20, cols: 99999, rows: 99999 });
  assert.ok(big.cols <= 2048 && big.rows <= 1024 && big.segment === 1 << 15);

  const tiny = { cols: 2, rows: 3, values: Float32Array.from([0, 10, Number.NaN, 5, 10, 0]) };
  const pic = spectrogramImage(tiny, 'viridis', 0, 10);
  const lut = spectrogramLut('viridis');
  // Raster row 2 (highest) is the picture's row 0.
  assert.deepEqual([...pic.pixels.subarray(0, 4)], [...lut.subarray(255 * 4, 256 * 4)]);
  assert.deepEqual([...pic.pixels.subarray(4, 8)], [...lut.subarray(0, 4)]);
  assert.equal(pic.pixels[(2 * 2 + 0) * 4 + 3], 255);
  assert.equal(pic.pixels[(1 * 2 + 0) * 4 + 3], 0, 'NaN is transparent');
});

/** A signal of fundamental amplitude 1 with harmonics at the given dBc, and noise. */
function harmonicSignal(n: number, f: number, dbc: Record<number, number>, noise: number, seed = 1): Float64Array {
  const g = gauss(rng(seed));
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let v = Math.sin(2 * Math.PI * f * i + 0.3);
    for (const [h, d] of Object.entries(dbc)) v += Math.pow(10, d / 20) * Math.sin(2 * Math.PI * Number(h) * f * i + 0.7 * Number(h));
    y[i] = v + noise * g();
  }
  return y;
}

test('N7a: THD, SFDR and each harmonic of a signal with known harmonics within 0.1 dB; SINAD and ENOB of a quantised sine', () => {
  const n = 65536;
  const f = 1000.37 / n;
  const y = harmonicSignal(n, f, { 2: -40, 3: -50, 5: -60 }, 1e-6);
  const t = harmonics(times(n, 1), y, undefined, undefined, { harmonics: 7 }) as HarmonicTable;
  const thd = 10 * Math.log10(1e-4 + 1e-5 + 1e-6);
  assert.ok(Math.abs(t.thdDb - thd) < 0.1, `THD ${t.thdDb} against ${thd}`);
  assert.ok(Math.abs(t.thdPercent - 100 * Math.sqrt(1e-4 + 1e-5 + 1e-6)) < 0.012);
  assert.ok(Math.abs(t.harmonics[0].dbc + 40) < 0.1 && Math.abs(t.harmonics[1].dbc + 50) < 0.1 && Math.abs(t.harmonics[3].dbc + 60) < 0.1);
  assert.ok(Math.abs(t.sfdrDbc - 40) < 0.1, `SFDR ${t.sfdrDbc}`);
  assert.equal(t.spur?.order, 2);
  assert.ok(Math.abs(t.fundamental.freq - f) < 0.05 / n, `f0 ${t.fundamental.freq * n} bins`);
  assert.ok(Math.abs(t.fundamental.db - 10 * Math.log10(0.5)) < 0.05);

  // A sine of 0.99 of full scale quantised to 10 bits: SINAD 6.02·10 + 1.76 + 20·log10(0.99) dB, ENOB 10 (full-scale corrected).
  const bits = 10;
  const q = 2 / 2 ** bits;
  const a = 0.99;
  const fq = 2311.123 / n;
  const yq = new Float64Array(n);
  for (let i = 0; i < n; i++) yq[i] = Math.round((a * Math.sin(2 * Math.PI * fq * i)) / q) * q;
  const tq = harmonics(times(n, 1), yq, undefined, undefined, { fullScale: 2 }) as HarmonicTable;
  const sinad = 6.020599913279624 * bits + 1.7609125905568124 + 20 * Math.log10(a);
  assert.ok(Math.abs(tq.sinadDb - sinad) < 0.2, `SINAD ${tq.sinadDb} against ${sinad}`);
  assert.ok(Math.abs(tq.enob - bits) < 0.2 / 6.02, `ENOB ${tq.enob}`);
  assert.ok(tq.fundamental.dbfs !== null && Math.abs(tq.fundamental.dbfs - 20 * Math.log10(a)) < 0.05);

  // The FFT tool's analysis of the same samples (same window, one DFT, full scale): the same numbers.
  for (const [samples, fsc] of [[y, null], [yq, 2]] as const) {
    const ours = harmonics(times(n, 1), samples, undefined, undefined, { fullScale: fsc }) as HarmonicTable;
    const theirs = runAnalysis({
      datasetName: 'n7a',
      signalLabel: 's',
      unit: 'V' as never,
      time: null,
      samples,
      cmMonitor: null,
      setup: createDefaultSetup({ fs: 1, n, window: 'blackman-harris', estimator: 'dft', fullScale: fsc ?? 2 }),
    });
    const metric = (id: string) => theirs.metrics.find((m) => m.id === id)?.value ?? Number.NaN;
    const same = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} against the FFT tool's ${b}`);
    same(ours.thdDb, metric('M-THD'), 'THD');
    same(ours.sinadDb, metric('M-SNDR'), 'SINAD');
    same(ours.snrDb, metric('M-SNR'), 'SNR');
    same(ours.thdnDb, metric('M-THDN'), 'THD+N');
    same(ours.sfdrDbc, metric('M-SFDR'), 'SFDR');
    if (fsc !== null) same(ours.enob, metric('M-ENOB'), 'ENOB');
    for (let h = 0; h < ours.harmonics.length; h++) same(ours.harmonics[h].dbc, theirs.harmonics[h].dbc, `H${h + 2}`);
  }
});

test('N7a: sliced results equal one-step results bit for bit at any step size', () => {
  const r = rng(11);
  const n = 20_000;
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) y[i] = Math.sin(i * (0.01 + i * 2e-6)) + 0.1 * (r() - 0.5) + (i % 997 === 0 ? Number.NaN : 0);
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = i * 1e-3 + (r() - 0.5) * 1e-7;
  const cases = [
    { segment: 256, overlap: 0.5, cols: 60, rows: 90 },
    { segment: 300, overlap: 0.9, cols: 30, rows: 200, yLog: true, reduce: 'mean' as const, window: 'kaiser' as const },
    { segment: 64, overlap: 0.95, cols: 10, rows: 33, scale: 'psd' as const, perColumn: 4 },
  ];
  const plain = (s: SpectrogramResult) => ({ ...s, values: Buffer.from(s.values.buffer).toString('base64') });
  for (const c of cases) {
    const one = plain(spectrogram(x, y, 1.5, 18.2, c));
    const h1 = harmonics(x, y, 2, 19, { maxPoints: 4096 });
    for (const step of [1, 7, 1000]) {
      const was = setSliceStep(step);
      try {
        assert.ok(isDeepStrictEqual(plain(drain(spectrogramSl(x, y, 1.5, 18.2, c))), one), `spectrogram at step ${step}`);
        assert.ok(isDeepStrictEqual(drain(harmonicsSl(x, y, 2, 19, { maxPoints: 4096 })), h1), `harmonics at step ${step}`);
      } finally {
        setSliceStep(was);
      }
    }
  }
});

test('N7a: the spectrogram and harmonics jobs run on the queue, report progress and stop when cancelled', () => {
  const n = 400_000;
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) y[i] = Math.sin(i * 0.05);
  const was = setSliceStep(1024);
  try {
    for (const kind of ['spectrogram', 'harmonics'] as const) {
      let tick = 0;
      const q = new JobQueue(() => tick++, 6, 4, 0.5);
      let value: unknown = null;
      let ended = false;
      q.start(1, null, analysisJob({ key: { kind, traceId: 'a', dataRev: 0, range: [0.01, 0.3], params: { spectrogram: { cols: 300, rows: 200 } } }, trace: trace('a', y, 1e-6) }), (v) => ((ended = true), (value = v)), (e) => assert.fail(String(e)));
      for (let i = 0; i < 1_000_000 && !ended; i++) q.slice();
      assert.ok(ended && value && !('reason' in (value as object) && (value as { reason: unknown }).reason), `${kind} ended with a result`);
      assert.ok(q.finishedProgress >= 0.85, `${kind} progress ${q.finishedProgress}`);
      let tick2 = 0;
      const q2 = new JobQueue(() => tick2++, 6, 4, 0.5);
      let ended2 = false;
      q2.start(2, null, analysisJob({ key: { kind, traceId: 'a', dataRev: 0, range: null }, trace: trace('b', y, 1e-6) }), () => (ended2 = true), () => (ended2 = true));
      for (let i = 0; i < 5; i++) q2.slice();
      const steps = q2.steps;
      q2.cancel(2);
      for (let i = 0; i < 1000; i++) q2.slice();
      assert.equal(q2.steps, steps);
      assert.equal(ended2, false);
    }
  } finally {
    setSliceStep(was);
  }
});
