// D46 (FFT step X1d): Auto's probe on at most AUTO_PROBE_SEGMENTS evenly spaced Welch segments against the probe on
// every segment, on records of the A-table's Welch families (accuracy.md A-WELCH-TONE, A-WELCH-COH, A-NOISE-COH) and on
// random tones. The picked Kaiser β may differ; the window kind and the coherence call never do. On the families every
// reading stays within the A-table's tolerances (the tone's level ±0.2 dB, f0 ±0.1 bin, SNR and SINAD ±0.2 dB); on the
// random tones the old probe reads within 0.1 bin, at most 1 % may pass one (notes-X1d.md says which and why).

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createDefaultSetup } from './analyze';
import { measureSpectrum } from './measure';
import { probeSegments, spectrumCounter, spectrumStage } from './spectrumStage';
import { AUTO_PROBE_SEGMENTS, analysisPlan } from './analysisPlan';
import { computeWelchSpectrum } from '../dsp/spectrum';
import { welchLayout } from '../../dsp/welch';
import type { Setup } from '../types';

/** mulberry32: a small seeded generator, the same numbers on every machine. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(n: number, sigma: number, seed: number): Float64Array {
  const u = rng(seed);
  const x = new Float64Array(n);
  for (let i = 0; i < n; i += 2) {
    const r = Math.sqrt(-2 * Math.log(1 - u()));
    const th = 2 * Math.PI * u();
    x[i] = sigma * r * Math.cos(th);
    if (i + 1 < n) x[i + 1] = sigma * r * Math.sin(th);
  }
  return x;
}

interface Reading {
  kind: string;
  beta: number;
  coherent: boolean;
  f0Bins: number;
  levelDb: number;
  snrDb: number;
  sinadDb: number;
  df: number;
}

function read(x: Float64Array, setup: Setup, probeMax?: number): Reading {
  const s = spectrumStage(x, setup.fs, setup, null, probeMax);
  const m = measureSpectrum(s.raw, s.kind, s.params, s.est, setup);
  return {
    kind: s.kind,
    beta: s.params.kaiserBeta,
    coherent: s.est.coherent,
    f0Bins: s.est.f0Hz / s.raw.df,
    levelDb: 10 * Math.log10(m.tm.tone.power),
    snrDb: m.tm.snrDb,
    sinadDb: m.tm.sinadDb,
    df: s.raw.df,
  };
}

interface Diff {
  name: string;
  beta: number;
  snr: number;
  sinad: number;
  level: number;
  f0: number;
}

interface Tally {
  records: number;
  /** Records whose probe ran again on every segment (probeUnsure). */
  again: number;
  betaDiffers: number;
  maxBetaDiff: number;
  /** The readings' differences of every tone the probe on every segment reads within 0.1 bin of the truth. */
  diffs: Diff[];
  /**
   * Tones the probe on every segment reads outside A-WELCH-TONE's own f0 tolerance (0.1 bin from the truth): too weak
   * for the A-table's tolerances to hold either way, so their differences are only reported.
   */
  missed: number;
  missedSnr: number;
}

const tally = (): Tally => ({ records: 0, again: 0, betaDiffers: 0, maxBetaDiff: 0, diffs: [], missed: 0, missedSnr: 0 });

/** A-table tolerances (accuracy.md A-WELCH-TONE, A-SNR-NC, A-TWO's Welch row): level, SNR, SINAD ±0.2 dB, f0 ±0.1 bin. */
const within = (d: Diff) => d.snr <= 0.2 && d.sinad <= 0.2 && d.level <= 0.2 && d.f0 <= 0.1;

/**
 * Old (every segment) and new (D46) probe on one record: the window kind and the coherence call must be the same.
 * `f0Hz`: the tone's true frequency, or null for noise alone, whose "tone" is its largest noise bin and has no SNR the
 * A-table reads.
 */
function compare(t: Tally, name: string, x: Float64Array, setup: Setup, f0Hz: number | null): void {
  assert.equal(probeSegments(setup, x.length), AUTO_PROBE_SEGMENTS, `${name}: the probe takes a subset`);
  const all = read(x, setup, Infinity);
  const before = spectrumCounter.probeAgain;
  const few = read(x, setup);
  t.records++;
  t.again += spectrumCounter.probeAgain - before;
  assert.equal(few.kind, all.kind, `${name}: window kind`);
  assert.equal(few.coherent, all.coherent, `${name}: coherence`);
  const db = Math.abs(few.beta - all.beta);
  if (db > 0) t.betaDiffers++;
  t.maxBetaDiff = Math.max(t.maxBetaDiff, db);
  if (f0Hz === null) return;
  if (Math.abs(all.f0Bins - f0Hz / all.df) > 0.1) {
    t.missed++;
    t.missedSnr = Math.max(t.missedSnr, Math.abs(few.snrDb - all.snrDb));
    return;
  }
  t.diffs.push({
    name: `${name} (β ${all.beta} → ${few.beta})`,
    beta: db,
    snr: Math.abs(few.snrDb - all.snrDb),
    sinad: Math.abs(few.sinadDb - all.sinadDb),
    level: Math.abs(few.levelDb - all.levelDb),
    f0: Math.abs(few.f0Bins - all.f0Bins),
  });
}

/** The q-quantile of one difference over the tally's tones. */
function quantile(t: Tally, key: 'snr' | 'sinad' | 'level' | 'f0', q: number): number {
  const v = t.diffs.map((d) => d[key]).sort((a, b) => a - b);
  return v.length ? v[Math.min(v.length - 1, Math.floor(q * v.length))] : 0;
}

function report(label: string, t: Tally): void {
  const out = t.diffs.filter((d) => !within(d));
  const q = (k: 'snr' | 'sinad' | 'level' | 'f0', p: number, f = 3) => quantile(t, k, p).toFixed(f);
  console.log(
    `  D46 ${label}: ${t.records} records (probe run again on ${t.again}), β differs in ${t.betaDiffers} (by at most ${t.maxBetaDiff.toFixed(2)}); ` +
      `${t.diffs.length} tones read within 0.1 bin: differences median / p95 / max SNR ${q('snr', 0.5)} / ${q('snr', 0.95)} / ${q('snr', 1)} dB, ` +
      `SINAD ${q('sinad', 0.5)} / ${q('sinad', 0.95)} / ${q('sinad', 1)} dB, level max ${q('level', 1)} dB, f0 max ${q('f0', 1, 4)} bin; ` +
      `${out.length} over an A-table tolerance${out.length ? ` (${out.map((d) => d.name).join('; ')})` : ''}; ` +
      `${t.missed} read over 0.1 bin off by the old probe too (SNR within ${t.missedSnr.toFixed(2)} dB)`,
  );
}

describe('Auto probe on a subset of the Welch segments (D46)', () => {
  it('evenly spaced segments: the first and the last, the hop their spacing, the DFT path unchanged', () => {
    const x = gaussian(1 << 16, 1e-3, 3);
    const full = computeWelchSpectrum(x, 1e6, 'hann', createDefaultSetup().windowParams, 64, 0.5, 'mean');
    const l = welchLayout(x.length, 64, 0.5);
    assert.equal(full.segmentsUsed, l.count);
    const setup = createDefaultSetup({ fs: 1e6, n: x.length, estimator: 'welch', welchSegments: 64, welchOverlap: 0.5, window: 'auto' });
    const s = spectrumStage(x, 1e6, setup, null, AUTO_PROBE_SEGMENTS);
    assert.equal(s.raw.segmentsUsed, l.count, 'the analysed spectrum averages every segment');
    assert.equal(probeSegments({ ...setup, estimator: 'dft' }, x.length), Infinity);
    assert.equal(probeSegments({ ...setup, welchSegments: AUTO_PROBE_SEGMENTS }, x.length), Infinity);
    // The plan counts the probe at its share and the analysed pass in full.
    const plan = analysisPlan({ rows: x.length, resample: false, n: x.length, estimator: 'welch', probe: true, welchSegments: 64, welchOverlap: 0.5, cztPoints: 512 });
    const probe = plan.get('probe');
    const spectrum = plan.get('spectrum');
    assert.ok(probe && spectrum);
    const ratio = (probe.to - probe.from) / (spectrum.to - spectrum.from);
    assert.ok(Math.abs(ratio - AUTO_PROBE_SEGMENTS / l.count) < 1e-9, `probe/spectrum share ${ratio}`);
  });

  it("the A-table's Welch families: tone-welch (2^20 in 32 segments, weak and strong, δ 0, 0.23, 0.5) and noise alone", () => {
    const t = tally();
    const fs = 1e6;
    const n = 1 << 20;
    const segLen = 62500;
    const sigma = 200e-9 * Math.sqrt(fs / 2);
    for (const delta of [0, 0.23, 0.5])
      for (const [level, amp] of [['weak', 30e-6], ['strong', 30e-3]] as const)
        for (let seed = 1; seed <= 2; seed++) {
          const df = fs / segLen;
          const f0 = (Math.round(234567.8 / df) + delta) * df;
          const x = gaussian(n, sigma, 1000 * seed + Math.round(delta * 100) + (level === 'weak' ? 7 : 0));
          const ph = 2 * Math.PI * rng(seed + 99)();
          for (let i = 0; i < n; i++) x[i] += amp * Math.sin((2 * Math.PI * f0 * i) / fs + ph);
          const setup = createDefaultSetup({ fs, n, fullScale: 2, bits: null, estimator: 'welch', welchSegments: 32, welchOverlap: 0.5 });
          compare(t, `tone-welch-${delta}-${level} seed ${seed}`, x, setup, f0);
        }
    for (let seed = 1; seed <= 4; seed++) {
      const x = gaussian(1 << 16, 1e-3, 7919 * seed);
      const setup = createDefaultSetup({ fs, n: 1 << 16, fullScale: 2, bits: null, estimator: 'welch', welchSegments: 15, welchOverlap: 0.5 });
      compare(t, `noise-w-${seed}`, x, setup, null);
      assert.equal(read(x, setup).coherent, false, `noise-w-${seed}: no coherent claim`);
    }
    report('A-table families', t);
    assert.equal(t.missed, 0, 'the old probe reads every tone of the families within 0.1 bin');
    for (const d of t.diffs) assert.ok(within(d), `${d.name}: SNR ${d.snr}, SINAD ${d.sinad}, level ${d.level} dB, f0 ${d.f0} bin`);
  });

  // D46_RANDOM=1500 npm test -- lib/fft/metrics/spectrumStage.test.ts gives notes-X1d.md's statistics.
  it('random tones with harmonics in noise, 9 to 128 segments', () => {
    const t = tally();
    const u = rng(46);
    const fs = 1e6;
    for (let r = 0; r < Number(process.env.D46_RANDOM ?? 48); r++) {
      const n = 1 << (14 + Math.floor(u() * 4));
      const segments = 9 + Math.floor(u() * 120);
      const overlap = [0, 0.5, 0.75][Math.floor(u() * 3)];
      const amp = 10 ** (-(1 + u() * 59) / 20);
      const sigma = 10 ** (-2 - u() * 5);
      const f0 = fs * (0.01 + 0.2 * u());
      const h2 = amp * 10 ** (-(60 + 40 * u()) / 20);
      const h3 = amp * 10 ** (-(60 + 40 * u()) / 20);
      const ph = 2 * Math.PI * u();
      const x = gaussian(n, sigma, 5000 + r);
      for (let i = 0; i < n; i++) {
        const w = (2 * Math.PI * f0 * i) / fs + ph;
        x[i] += amp * Math.sin(w) + h2 * Math.sin(2 * w) + h3 * Math.sin(3 * w);
      }
      const setup = createDefaultSetup({ fs, n, fullScale: 2, bits: null, estimator: 'welch', welchSegments: segments, welchOverlap: overlap });
      if (probeSegments(setup, n) !== AUTO_PROBE_SEGMENTS) continue;
      compare(t, `random ${r} (n ${n}, K ${segments}, overlap ${overlap})`, x, setup, f0);
    }
    assert.ok(t.records >= 40, `${t.records} random records compared`);
    report('random', t);
    // A tone's discrete claims (a harmonic's bins) can turn on a β 0.02 apart, and a tone near the full average's
    // detection limit whose fit converges from neither probe is read from the subset's rougher peak (notes-X1d.md):
    // at most 1 % of the tones over a tolerance, and 95 % within 0.05 dB.
    const out = t.diffs.filter((d) => !within(d));
    assert.ok(out.length <= Math.floor(0.01 * t.diffs.length), `${out.length} of ${t.diffs.length} over a tolerance`);
    assert.ok(quantile(t, 'snr', 0.95) <= 0.05 && quantile(t, 'sinad', 0.95) <= 0.05, 'p95 of the SNR and SINAD differences');
  });
});
