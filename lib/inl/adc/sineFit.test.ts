// Step K21 (BL402): the sine fitted to the codes in time: amplitude and offset of an overdriven sine within their
// uncertainty, the end codes left out exactly (the fit's normal equations hold on the other readings), readings that
// are not a sine in time refused, off unless asked for, and the time a long record takes.
import assert from 'node:assert/strict';
import test from 'node:test';
import { analyseHistogram } from './histogram';
import { fitCodeSine, FIT_MAX } from './sineFit';
import { adcLevels, quantise, sineCodes } from './synth';
import { normal, rng } from '../synthBase';
import { DEFAULT_ADC_SETTINGS, type AdcSettings, type AdcSineFit } from './types';

const S = (o: Partial<AdcSettings> = {}): AdcSettings => ({ ...DEFAULT_ADC_SETTINGS, mode: 'histogram', input: 'sine', ...o });

/** Codes of a sine in time with noise on an ADC with the levels t. */
function timed(t: Float64Array, o: { n: number; a: number; c: number; f: number; phase: number; noise: number; seed: number }): Float64Array {
  const z = normal(rng(o.seed));
  return Float64Array.from({ length: o.n }, (_, i) => quantise(t, o.c + o.a * Math.sin(2 * Math.PI * o.f * i + o.phase) + o.noise * z()));
}
type Fit = Extract<AdcSineFit, { kind: 'fit' }>;
const fitted = (f: AdcSineFit | null): Fit => {
  assert.ok(f?.kind === 'fit', JSON.stringify(f));
  return f as Fit;
};

test('an overdriven sine: amplitude, offset and frequency within their uncertainty of the truth', () => {
  const ideal = Float64Array.from({ length: 256 }, (_, k) => (k ? k - 0.5 : NaN));
  let z2 = 0;
  let n = 0;
  for (let seed = 1; seed <= 12; seed++) for (const [a, count] of [[131, 5_000], [150, 40_000], [90, 5_000]] as const) {
    const f = 0.0123456 + 0.031 * seed;
    const x = timed(ideal, { n: count, a, c: 127.9, f, phase: seed, noise: 0.7, seed });
    const g = fitted(fitCodeSine(x, null, 0, 256));
    for (const z of [(g.amplitudeLsb - a) / g.amplitudeU, (g.offsetLsb - 0.4) / g.offsetU]) {
      assert.ok(Math.abs(z) < 4.5, `seed ${seed}, A ${a}: ${JSON.stringify(g)}`);
      z2 += z * z;
      n++;
    }
    assert.ok(Math.abs(g.cyclesPerSample - f) < 1e-3 / count, `${g.cyclesPerSample} against ${f}`);
    assert.equal(g.clipped > 0, a > 127);
    // The residual: the noise and the quantisation (1/√12 LSB).
    assert.ok(Math.abs(g.residualLsb - Math.hypot(0.7, Math.sqrt(1 / 12))) < 0.06, `${g.residualLsb}`);
  }
  assert.ok(z2 / n > 0.5 && z2 / n < 1.7, `mean z² ${z2 / n} over ${n}`);
});

test('the fit is the least-squares fit of the readings outside the end codes', () => {
  const t = adcLevels({ bits: 6, seed: 4, dnlSigma: 0.1, bowLsb: 0.5, missing: [20] });
  const x = timed(t, { n: 3000, a: 36, c: 31, f: 0.0371, phase: 1, noise: 0.2, seed: 5 });
  const g = fitted(fitCodeSine(x, null, 0, 64));
  // The readings used: where the fit lies more than half a code and four residuals inside the end codes.
  const inside = (p: number) => Array.from(x, (_, i) => g.centreLsb + g.amplitudeLsb * Math.sin(2 * Math.PI * g.cyclesPerSample * i + p)).map((v) => v >= 0.5 + 4 * g.residualLsb && v <= 62.5 - 4 * g.residualLsb);
  const used = inside(1);
  assert.ok(Math.abs(used.filter(Boolean).length - g.used) <= 6, `${used.filter(Boolean).length} against ${g.used}`);
  // Any small step away from the fit raises the sum of squares over the readings used.
  const phase = (() => {
    let best = [Infinity, 0];
    const rss = (p: number, a = g.amplitudeLsb, c = g.centreLsb, f = g.cyclesPerSample) => x.reduce((s, v, i) => (used[i] ? s + (v - c - a * Math.sin(2 * Math.PI * f * i + p)) ** 2 : s), 0);
    let lo = 0;
    let hi = 2 * Math.PI;
    for (let round = 0; round < 12; round++) {
      const step = (hi - lo) / 40;
      for (let p = lo; p <= hi; p += step) if (rss(p) < best[0]) best = [rss(p), p];
      [lo, hi] = [best[1] - step, best[1] + step];
    }
    for (const [da, dc, df] of [[1e-3, 0, 0], [-1e-3, 0, 0], [0, 1e-3, 0], [0, -1e-3, 0], [0, 0, 1e-8], [0, 0, -1e-8]]) {
      assert.ok(rss(best[1], g.amplitudeLsb + da, g.centreLsb + dc, g.cyclesPerSample + df) > best[0] - 1e-9 * best[0], JSON.stringify([da, dc, df]));
    }
    assert.ok(Math.abs(Math.sqrt(best[0] / g.used) / g.residualLsb - 1) < 1e-3);
    return best[1];
  })();
  assert.ok(Math.abs(phase - 1) < 0.01);
});

test('refused: random phases, noise, too few readings; a run with a gap uses its longest part; off by default', () => {
  const t = adcLevels({ bits: 8, seed: 3, dnlSigma: 0.05 });
  const random = sineCodes(t, { n: 20_000, amplitudeLsb: 130, centreLsb: 127.5, seed: 4 });
  const r = analyseHistogram(random, null, S({ sineFit: true }));
  assert.ok(r.histogram!.fit?.kind === 'none' && r.histogram!.fit.why.key === 'fit-no-sine');
  assert.equal(analyseHistogram(random, null, S()).histogram!.fit, null);
  assert.equal(analyseHistogram(random, null, S({ sineFit: true, input: 'ramp' })).histogram!.fit, null);
  const few = fitCodeSine(random.subarray(0, 40), null, 0, 256);
  assert.ok(few.kind === 'none' && few.why.key === 'fit-few');
  const x = timed(t, { n: 9000, a: 131, c: 127.5, f: 0.0123, phase: 0, noise: 0.3, seed: 5 });
  x[3000] = NaN;
  const g = fitted(fitCodeSine(x, null, 0, 256));
  assert.deepEqual([g.from, g.samples], [3001, 5999]);
  const h = fitted(fitCodeSine(x, { starts: Int32Array.from([100]), ends: Int32Array.from([2100]) }, 0, 256));
  assert.deepEqual([h.from, h.samples], [100, 2000]);
});

test('a long record is fitted at its start only', () => {
  const t = adcLevels({ bits: 10, seed: 3, dnlSigma: 0.05 });
  const x = timed(t, { n: FIT_MAX + 50_000, a: 516, c: 511.5, f: 0.01234567, phase: 0, noise: 0.3, seed: 5 });
  const t0 = performance.now();
  const g = fitted(fitCodeSine(x, null, 0, 1024));
  const ms = performance.now() - t0;
  assert.equal(g.samples, FIT_MAX);
  assert.ok(ms < 5000, `${ms} ms`);
  console.log(`# sine fit of ${FIT_MAX} readings: ${ms.toFixed(0)} ms`);
});
