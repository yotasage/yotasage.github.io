// Step K21 (BL403): the stepped test's ½ crossing for skewed noise, its uncertainty, the covariance of neighbouring levels
// against the scatter of many runs and against the dense matrix, hysteresis from up and down sweeps, and the defaults.
import assert from 'node:assert/strict';
import test from 'node:test';
import { halfLevels } from './crossing';
import { bandedCov } from './levelCov';
import { analyseStepped } from './stepped';
import { stepGroups, steppedLevels } from './stepLevels';
import { adcLevels, steppedAdc } from './synth';
import { SKEW_MEAN, skewed, sweptAdc, type SweepSpec } from './synthSweep';
import { bestFitLine, covEntry, terminalLine, type LevelCov } from './transitions';
import { DEFAULT_ADC_SETTINGS, type AdcHysteresis, type AdcSettings } from './types';

const S = (o: Partial<AdcSettings> = {}): AdcSettings => ({ ...DEFAULT_ADC_SETTINGS, mode: 'stepped', ...o });
const run = (up: Float64Array, down: Float64Array, bits: number, o: Partial<SweepSpec>, s: Partial<AdcSettings> = {}) => {
  const r = sweptAdc(up, down, { fromLsb: -2, toLsb: 2 ** bits + 1, stepLsb: 0.1, perStep: 40, sweeps: [1], noise: (z) => 0.4 * z, seed: 1, lsbV: 0.01, zeroV: 0.2, ...o });
  return analyseStepped(r.input, (i) => r.codes[i], null, S({ bits, ...s }));
};
type Found = Extract<AdcHysteresis, { kind: 'hysteresis' }>;

test('skewed noise: the ½ crossing finds the levels, the balance point lies off by the noise\'s mean less its median', () => {
  let z2 = 0;
  let n = 0;
  let shift = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const t = adcLevels({ bits: 5, seed, dnlSigma: 0.1, bowLsb: 0.3, missing: [12] });
    const half = run(t, t, 5, { noise: skewed(0.6), seed: seed + 40 }, { level: 'half' }).transitions;
    const mean = run(t, t, 5, { noise: skewed(0.6), seed: seed + 40 }).transitions;
    for (let k = 1; k < 32; k++) {
      const z = (half.t[k] - (0.2 + 0.01 * t[k])) / half.tU[k];
      assert.ok(Math.abs(z) < 4.8, `seed ${seed}, T[${k}]: ${half.t[k]} ± ${half.tU[k]} against ${0.2 + 0.01 * t[k]}`);
      z2 += z * z;
      n++;
      shift += (mean.t[k] - (0.2 + 0.01 * t[k])) / 0.01;
      assert.ok(half.tU[k] > 0.3 * mean.tU[k] && half.tU[k] < 3 * mean.tU[k], `${half.tU[k]} against ${mean.tU[k]}`);
    }
    assert.deepEqual(half.missing, [12]);
  }
  assert.ok(z2 / n > 0.7 && z2 / n < 1.4, `mean z² ${z2 / n} over ${n}`);
  assert.ok(Math.abs(shift / n + 0.6 * SKEW_MEAN) < 0.01, `the balance point is off by ${shift / n} LSB, ${-0.6 * SKEW_MEAN} expected`);
});

test('the ½ crossing with coarse steps: between the two steps about it, the step\'s width in its u; an exact crossing', () => {
  const t = adcLevels({ bits: 4, seed: 3, dnlSigma: 0.1 });
  const r = run(t, t, 4, { stepLsb: 0.25, noise: (z) => 0.02 * z }, { level: 'half' });
  assert.equal(r.transitions.notFound.length, 0);
  assert.ok(r.stepped!.unresolved > 10);
  for (let k = 1; k < 16; k++) {
    assert.ok(Math.abs(r.transitions.t[k] - (0.2 + 0.01 * t[k])) < 0.0025, `T[${k}]`);
    assert.ok(r.transitions.tU[k] >= 0.0025 / Math.sqrt(12) - 1e-12);
  }
  // Shares on a logistic curve through ½ at 0.35, rounded to whole readings: the fit gives it back.
  const x: number[] = [];
  const k: number[] = [];
  for (let j = 0; j < 14; j++) {
    const at = 0.04 + 0.05 * j;
    const count = Math.round(4000 / (1 + Math.exp(-(at - 0.35) / 0.05)));
    for (let i = 0; i < 4000; i++) {
      x.push(at);
      k.push(i < count ? 1 : 0);
    }
  }
  const found = halfLevels(stepGroups(Float64Array.from(x), Int32Array.from(k), 0.01).groups, 4).t[1];
  assert.ok(Math.abs(found - 0.35) < 3e-5, String(found));
});

test('correlated levels: the DNL and INL uncertainties match the scatter of 300 runs, independent ones overstate the DNL', () => {
  const t = adcLevels({ bits: 4, seed: 7, dnlSigma: 0.1 });
  for (const level of ['mean', 'half'] as const) {
    const dnl: Record<string, number[]> = { var: [], corr: [], ind: [] };
    const all: Array<ReturnType<typeof run>> = [];
    for (let seed = 1; seed <= 300; seed++) all.push(run(t, t, 4, { noise: (z) => 0.8 * z, perStep: 20, seed }, { level, correlated: true }));
    const ind = run(t, t, 4, { noise: (z) => 0.8 * z, perStep: 20, seed: 1 }, { level, correlated: false }).transitions;
    assert.deepEqual(Array.from(ind.t), Array.from(all[0].transitions.t), 'the levels are the same');
    assert.ok(Array.from(ind.tU).every((u, k) => k === 0 || Math.abs(u / all[0].transitions.tU[k] - 1) < 1e-12), 'and their own u');
    const spread = (f: (r: (typeof all)[0]) => number) => {
      const v = all.map(f);
      const m = v.reduce((a, b) => a + b, 0) / v.length;
      return v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1);
    };
    const meanSq = (f: (r: (typeof all)[0]) => number) => all.reduce((a, r) => a + f(r) ** 2, 0) / all.length;
    let ratio = 0;
    let ratioInl = 0;
    for (let k = 2; k < 14; k++) {
      dnl.var.push(spread((r) => r.transitions.terminal.dnl[k]));
      dnl.corr.push(meanSq((r) => r.transitions.terminal.dnlU[k]));
      ratio += dnl.var[k - 2] / dnl.corr[k - 2] / 12;
      ratioInl += spread((r) => r.transitions.bestFit.inl[k]) / meanSq((r) => r.transitions.bestFit.inlU[k]) / 12;
    }
    assert.ok(ratio > 0.8 && ratio < 1.25, `${level}: DNL variance over u² ${ratio}`);
    assert.ok(ratioInl > 0.8 && ratioInl < 1.25, `${level}: INL variance over u² ${ratioInl}`);
    if (level === 'mean') assert.ok(ind.terminal.dnlU[7] > 1.15 * all[0].transitions.terminal.dnlU[7], `${level}: ${ind.terminal.dnlU[7]} against ${all[0].transitions.terminal.dnlU[7]}`);
  }
});

test('the band matrix: lines\' uncertainties equal the dense ones, also with a level not found', () => {
  const t = adcLevels({ bits: 4, seed: 9, dnlSigma: 0.2 });
  const st = steppedAdc(t, { fromLsb: -3, toLsb: 18, stepLsb: 0.2, perStep: 15, noiseLsb: 0.9, seed: 10, lsbV: 1, zeroV: 0 });
  const { groups } = stepGroups(st.input, Int32Array.from(st.codes), 'auto');
  const lv = steppedLevels(groups, 16);
  const { cov, cut } = bandedCov(lv.gs, lv.weights, lv.u);
  assert.equal(cut, false);
  assert.equal(cov.kind, 'banded');
  const gap = Float64Array.from(lv.t, (v, k) => (k === 6 ? NaN : v));
  for (const tt of [lv.t, gap]) {
    const idx = [...Array(16).keys()].filter((k) => k >= 1 && tt[k] === tt[k]);
    const dense = idx.map((i) => idx.map((j) => covEntry(cov, i, j)));
    const xm = idx.reduce((a, b) => a + b, 0) / idx.length;
    const sxx = idx.reduce((a, k) => a + (k - xm) ** 2, 0);
    const [a, b] = [idx[0], idx[idx.length - 1]];
    const residual: Array<[ReturnType<typeof bestFitLine>, (k: number, j: number) => number]> = [
      [bestFitLine(tt, cov as LevelCov, 0), (k, j) => 1 / idx.length + ((k - xm) * (j - xm)) / sxx],
      [terminalLine(tt, cov as LevelCov, 0), (k, j) => (j === a ? (b - k) / (b - a) : j === b ? (k - a) / (b - a) : 0)],
    ];
    for (const [line, L] of residual) for (const k of idx) {
      const r = idx.map((j) => (j === k ? 1 : 0) - L(k, j));
      let v = 0;
      r.forEach((ri, i) => r.forEach((rj, j) => (v += ri * rj * dense[i][j])));
      assert.ok(Math.abs(line.inlU[k] - Math.sqrt(Math.max(0, v)) / line.lsb) < 1e-7, `${line.kind} ${k}`);
    }
  }
});

test('hysteresis: up and down sweeps apart give H within its uncertainty; one way gives none; the result is the same', () => {
  const mid = adcLevels({ bits: 5, seed: 4, dnlSigma: 0.1, missing: [20] });
  const h = (k: number) => 0.3 + 0.2 * Math.sin(k / 5);
  const up = mid.map((v, k) => v + h(k) / 2);
  const down = mid.map((v, k) => v - h(k) / 2);
  for (const level of ['mean', 'half'] as const) for (const sweeps of [[1, -1], [-1, 1, -1, 1]] as const) {
    let z2 = 0;
    let n = 0;
    let zm = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const r = run(up, down, 5, { sweeps, seed, perStep: 20 }, { level });
      const g = r.stepped!.hysteresis as Found;
      assert.equal(g.kind, 'hysteresis', JSON.stringify(g));
      assert.equal(g.compared, 31);
      for (let k = 1; k < 32; k++) {
        const z = (g.h[k] - 0.01 * h(k)) / g.hU[k];
        assert.ok(Math.abs(z) < 4.8, `${level} ${sweeps} seed ${seed} H[${k}]: ${g.h[k]} ± ${g.hU[k]} against ${0.01 * h(k)}`);
        assert.ok(Math.abs(g.h[k] - (g.up.t[k] - g.down.t[k])) < 1e-15);
        z2 += z * z;
        n++;
      }
      assert.equal(g.max.value, g.h[g.max.k]);
      const want = Array.from({ length: 31 }, (_, i) => 0.01 * h(i + 1)).reduce((a, b) => a + b, 0) / 31;
      zm += ((g.mean - want) / g.meanU) ** 2 / 6;
      assert.ok(Math.abs(g.lsb - 0.01) < 0.0005);
      assert.deepEqual(r.transitions.missing, [20]);
    }
    assert.ok(z2 / n > 0.6 && z2 / n < 1.5, `${level}: mean z² ${z2 / n} over ${n}`);
    assert.ok(zm < 3.5, `${level}: the mean H's z² ${zm}`);
  }
  const one = run(mid, mid, 5, {}).stepped!.hysteresis;
  assert.ok(one.kind === 'none' && one.why.key === 'hyst-one-way');
  // Sweeps that only go up, from the start again each time: the jumps back are steps down, but find no transition.
  const saw = run(mid, mid, 5, { sweeps: [1, 1, 1] }).stepped!.hysteresis;
  assert.ok(saw.kind === 'none' && saw.why.key === 'hyst-no-common', JSON.stringify(saw));
});

test('an inverting ADC: hysteresis and ½ crossing in the input\'s own direction', () => {
  const mid = adcLevels({ bits: 4, seed: 4, dnlSigma: 0.05 });
  // Input = −0.01·x: a rising x is a falling input, so the levels met going up in x are those of the falling input.
  const r = run(mid.map((v) => v + 0.2), mid.map((v) => v - 0.2), 4, { sweeps: [1, -1], lsbV: -0.01, zeroV: 0, perStep: 60 }, { level: 'half' });
  const g = r.stepped!.hysteresis as Found;
  // Input rising (x falling): changes at x = mid − 0.2, input −0.01·mid + 0.002; falling at −0.01·mid − 0.002: H = +4 mV.
  assert.ok(Math.abs(g.mean - 0.004) < 4 * g.meanU + 1e-5, `${g.mean} ± ${g.meanU}`);
  assert.ok(r.transitions.terminal.lsb < 0);
});
