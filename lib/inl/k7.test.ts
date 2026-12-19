// Step K7 of docs/inl-dnl/backlog-sweep.md: the Allan deviation's bounds (BL286), a pair's differential Allan curves
// (BL285), the weighted polynomial INL with its order (BL287), up against down with bars (BL271), and the noise of a
// pair's differential and common mode with the 1/f part per code (BL272).
import assert from 'node:assert/strict';
import test from 'node:test';
import { allanCurve, allanGrid, allanOfSeries, pairDiffNoise } from './arch';
import { allanClip, allanCurveKept, allanEdf, allanNoiseId } from './allanStats';
import { runInl } from './chart/compareData';
import type { ResultsSeries } from './chart/results';
import { chi2Cdf, chi2Ppf } from './chi2';
import { findLevels } from './levels';
import type { LinearityResult, LinearityTable } from './linearityTypes';
import { noisePoints, pairNoise } from './noise';
import { contiguousStretch, pairAllan, pairAllanContext, pairAllanPlan, pairedReadings } from './pairAllan';
import { analysePair } from './pairs';
import { polyChoice } from './polyChoice';
import { defaultSelection, selectionMask } from './selection';
import { detectSteps } from './steps';
import { normal, ownerPairSpec, rng, synthPair, synthView, type SynthLogTruth } from './synth';
import { upDown } from './updown';

const gauss = normal(rng(20261219));

test('chi-squared quantiles: the tables\' values to 1e-10, and the CDF inverts them for real df', () => {
  const known: Array<[number, number, number]> = [
    [0.975, 1, 5.023886187314888], [0.025, 1, 9.820691171752e-4], [0.975, 10, 20.48317735080739], [0.025, 10, 3.246972780236841],
  ];
  for (const [p, df, x] of known) assert.ok(Math.abs(chi2Ppf(p, df) / x - 1) < 1e-10, `χ²(${p}; ${df}) ${chi2Ppf(p, df)} against ${x}`);
  for (const df of [0.7, 2.5, 13.3, 480.2, 49_000]) {
    for (const p of [0.025, 0.5, 0.975]) assert.ok(Math.abs(chi2Cdf(chi2Ppf(p, df), df) - p) < 1e-9, `CDF(ppf(${p}; ${df}))`);
  }
  assert.ok(Number.isNaN(chi2Ppf(0, 3)) && Number.isNaN(chi2Ppf(0.5, 0)));
});

test('white noise: Allan slope −½, noise type 0, degrees of freedom as SP 1065\'s and 95 % bounds that cover', () => {
  const n = 1024;
  const ms = allanGrid(n);
  const pick = [0, 4, 8, 12].filter((q) => q < ms.length);
  const vars: number[][] = pick.map(() => []);
  let covered = 0;
  let tried = 0;
  const all = new Float64Array(ms.length);
  for (let s = 0; s < 400; s++) {
    const y = Float64Array.from({ length: n }, () => 2 + 1e-4 * gauss());
    const c = allanOfSeries(y, { code: 0, visit: 0, run: 0, stretch: n }, 100);
    pick.forEach((q, i) => vars[i].push(c.adev[q] ** 2));
    for (const q of pick) {
      const truth = 1e-4 / Math.sqrt(ms[q]);
      tried++;
      if (c.ci!.lo[q] <= truth && truth <= c.ci!.hi[q]) covered++;
    }
    for (let q = 0; q < ms.length; q++) all[q] += c.adev[q] ** 2;
    if (s === 0) {
      for (let q = 0; q < ms.length; q++) if (n / ms[q] >= 128) assert.equal(c.ci!.alpha[q], 0, `α at m ${ms[q]}`);
      assert.equal(c.ci!.beyond, 0);
    }
  }
  // Slope of log σ_A (the mean Allan variance over the seeds) against log m over m ≤ 64.
  let sx = 0, sy = 0, sxx = 0, sxy = 0, k = 0;
  for (let q = 0; q < ms.length && ms[q] <= 64; q++) {
    const lx = Math.log(ms[q]);
    const ly = 0.5 * Math.log(all[q] / 400);
    (sx += lx), (sy += ly), (sxx += lx * lx), (sxy += lx * ly), k++;
  }
  const slope = (k * sxy - sx * sy) / (k * sxx - sx * sx);
  assert.ok(Math.abs(slope + 0.5) < 0.02, `slope ${slope}`);
  pick.forEach((q, i) => {
    const v = vars[i];
    const mean = v.reduce((a, b) => a + b, 0) / v.length;
    const vv = v.reduce((a, b) => a + (b - mean) ** 2, 0) / (v.length - 1);
    const edfMc = (2 * mean * mean) / vv;
    const edf = allanEdf(n + 1, ms[q], 0);
    assert.ok(Math.abs(edfMc / edf - 1) < 0.2, `m ${ms[q]}: Monte Carlo edf ${edfMc.toFixed(1)} against ${edf.toFixed(1)}`);
  });
  assert.ok(covered / tried > 0.92 && covered / tried < 0.98, `coverage ${covered / tried}`);
});

test('noise types: a random walk is −2, differenced white noise 2; SP 1065\'s white-noise edf at m = 1 is about 2N/3', () => {
  let w = 0;
  const walk = Float64Array.from({ length: 4096 }, () => (w += gauss()));
  const ms = allanGrid(walk.length);
  const a = allanNoiseId(walk, null, ms);
  assert.equal(a[0], -2);
  let prev = gauss();
  const dw = Float64Array.from({ length: 4096 }, () => {
    const g = gauss();
    const d = g - prev;
    prev = g;
    return d;
  });
  assert.equal(allanNoiseId(dw, null, ms)[0], 2);
  assert.ok(Math.abs(allanEdf(30001, 1, 0) / 20000 - 1) < 0.01);
});

test('the steps stage\'s clipping on a series: outliers counted, left out only when asked, gaps skip their terms', () => {
  const y = Float64Array.from({ length: 2000 }, () => 1 + 1e-5 * gauss());
  const clean = allanCurve(y, allanGrid(y.length));
  const kept = allanCurveKept(y, null, allanGrid(y.length));
  assert.deepEqual(Array.from(kept.adev), Array.from(clean.adev));
  assert.deepEqual(Array.from(kept.bmSe), Array.from(clean.bmSe));
  for (const i of [100, 900, 1500]) y[i] += 1e-3;
  const cl = allanClip(y, 5);
  assert.equal(cl.beyond, 3);
  const spec = { code: 3, visit: 1, run: 0, stretch: y.length };
  const off = allanOfSeries(y, spec, 100);
  const on = allanOfSeries(y, spec, 100, { clip: true });
  assert.equal(off.ci!.clipped, false);
  assert.equal(on.ci!.clipped, true);
  assert.equal(on.ci!.beyond, 3);
  assert.ok(off.adev[0] > 3 * clean.adev[0], 'unclipped: the outliers dominate');
  assert.ok(Math.abs(on.adev[0] / clean.adev[0] - 1) < 0.05, `clipped ${on.adev[0]} against ${clean.adev[0]}`);
});

function mockTable(codes: number[], inl: number[], u: number[], kind: 'terminal' | 'best' = 'best'): LinearityTable {
  const line = { kind, inl: Float64Array.from(inl), inlU: Float64Array.from(u) };
  return { levels: codes.map((code) => ({ code })), chosen: line, terminal: line } as unknown as LinearityTable;
}

test('weighted polynomial INL: a known cubic bend recovered with order 3 by the F-test and AICc; the end constraint', () => {
  const codes = Array.from({ length: 64 }, (_, i) => i);
  const x = codes.map((c) => (c - 31.5) / 31.5);
  const u: number[] = codes.map((c) => (c % 2 ? 0.004 : 0.008));
  const truth = x.map((v) => 0.05 + 0.02 * v - 0.08 * v * v + 0.12 * v ** 3);
  const inl = truth.map((t, i) => t + u[i] * gauss());
  // 60 noise draws: the F-test's backward steps at 5 % each, so order 3 most of the time and never below it.
  for (const select of ['ftest', 'aic'] as const) {
    let three = 0;
    for (let s = 0; s < 60; s++) {
      const y = truth.map((t, i) => t + u[i] * gauss());
      const r = polyChoice(mockTable(codes, y, u), { select })!;
      assert.ok(r.degree >= 3, `${select}: degree ${r.degree}`);
      if (r.degree !== 3) continue;
      three++;
      [0.05, 0.02, -0.08, 0.12].forEach((c, j) => assert.ok(Math.abs(r.coef[j] - c) < 0.03, `${select} coef ${j}: ${r.coef[j]}`));
      assert.ok(r.reducedChi2 > 0.5 && r.reducedChi2 < 1.6, `reduced χ² ${r.reducedChi2}`);
    }
    assert.ok(three >= (select === 'ftest' ? 48 : 42), `${select}: order 3 in ${three} of 60`);
  }
  // Weighting: a point with a huge u does not pull the fit; one with u = 0 is left out.
  const bad = inl.slice();
  bad[10] += 5;
  const ub: number[] = u.slice();
  ub[10] = 1e3;
  ub[0] = 0;
  const w = polyChoice(mockTable(codes, bad, ub), { maxDegree: 3 })!;
  assert.equal(w.n, 63);
  assert.ok(Number.isNaN(w.residual[0]));
  assert.ok(Math.abs(w.coef[3] - 0.12) < 0.01);
  // A terminal-like bend zero at both ends: (x² − 1)(0.1 − 0.2x).
  const tb = x.map((v) => (v * v - 1) * (0.1 - 0.2 * v));
  const ue = u.map((s, i) => (i === 0 || i === 63 ? 0 : s));
  const te = polyChoice(mockTable(codes, tb.map((t, i) => t + ue[i] * gauss()), ue, 'terminal'), { endpoints: true })!;
  assert.equal(te.degree, 3);
  const f = (v: number) => te.coef.reduce((s, c, j) => s + c * v ** j, 0);
  assert.ok(Math.abs(f(1)) < 1e-12 && Math.abs(f(-1)) < 1e-12, 'zero at both ends');
  assert.ok(Math.abs(te.coef[3] + 0.2) < 0.01 && Math.abs(te.coef[0] + 0.1) < 0.01);
});

function mockLinearity(dirs: number[], offsets: number[], noise: number): LinearityResult {
  const lsb = 1e-3;
  const codes = Array.from({ length: 32 }, (_, i) => i);
  const shape = codes.map((c) => 0.2 * Math.sin(c / 5));
  const P = codes.map((c, i) => c * lsb + shape[i] * lsb);
  const runs = dirs.map((_, r) => ({
    run: r, included: true, full: true, dwellClass: 0,
    table: { levels: codes.map((c, i) => ({ code: c, value: offsets[r] + (1 + 1e-4 * r) * P[i] + noise * gauss() })) },
    fit: { a: 0, b: 1, codes: 32, fitted: false },
  }));
  return {
    table: { levels: codes.map((c, i) => ({ code: c, value: P[i] })), chosen: { kind: 'best', lsb, inl: Float64Array.from(shape) } },
    runs,
  } as unknown as LinearityResult;
}

test('up − down: the runs\' own spread gives its bars; a pure offset between directions shows only with keepOffset', () => {
  const dirs = [1, -1, 1, -1, 1, -1];
  const delta = 0.3e-3;
  const lin = mockLinearity(dirs, dirs.map((d) => d * delta), 2e-5);
  const dir = (r: number) => dirs[r];
  const off = upDown(lin, dir)!;
  // Without the offset: the same mean INL as the Runs chart's runInl.
  const t = lin.table;
  const pooled = { codes: Float64Array.from(t.levels, (l) => l.code), levels: Float64Array.from(t.levels, (l) => l.value), inl: t.chosen!.inl, lsb: 1e-3 } as unknown as ResultsSeries;
  const ups = lin.runs.filter((r) => dir(r.run) === 1).map((r) => runInl(pooled, r));
  for (let i = 0; i < 32; i++) assert.ok(Math.abs(off.up.mean[i] - ups.reduce((s, v) => s + v[i], 0) / 3) < 1e-12);
  let inside = 0;
  for (let i = 0; i < 32; i++) if (Math.abs(off.diff[i]) <= off.diffK[i] * off.diffU[i]) inside++;
  assert.ok(inside >= 28, `no offset: ${inside} of 32 within their bars`);
  assert.ok(off.diffK.every((k) => k > 2.7 && k < 4.4), 'Welch df near 4');
  const keep = upDown(lin, dir, { keepOffset: true })!;
  let near = 0;
  for (let i = 0; i < 32; i++) if (Math.abs(keep.diff[i] - (2 * delta) / 1e-3) <= keep.diffK[i] * keep.diffU[i]) near++;
  assert.ok(near >= 28, `kept offset: ${near} of 32 hold 0.6 LSB`);
  assert.ok(Math.abs(keep.offset.diffV - 2 * delta) <= keep.offset.k * keep.offset.u, `offset ${keep.offset.diffV}`);
  assert.ok(Math.abs(keep.offset.diffV - 2 * delta) < 0.02e-3);
  const oneWay = upDown(lin, () => 1)!;
  assert.ok(Number.isNaN(oneWay.maxAbs) && oneWay.diff.every(Number.isNaN));
});

function side(truth: SynthLogTruth) {
  const view = synthView(truth);
  const mask = selectionMask(view, defaultSelection());
  const steps = detectSteps(view, mask);
  return { view, steps, levels: findLevels(steps), mask };
}

test('a pair\'s differential: paired readings made as the pairs stage makes them, Allan curves of P − N, the noise of the differential and common mode', () => {
  const spec = ownerPairSpec({ codes: 16, dwell: 200, runs: 2, filesPerLog: 1 });
  spec.p.drift = undefined;
  const { p, n } = synthPair(spec);
  const ps = side(p.truth);
  const ns = side(n.truth);
  const pair = analysePair(ps, ns);
  const ctx = pairAllanContext(ps, ns, pair);
  let checked = 0;
  for (let k = 0; k < pair.pairs.length; k++) {
    const q = pair.pairs[k];
    const r = pairedReadings(ctx, k);
    assert.equal(r.d.length, q.count + q.clipped, `paired visit ${k}`);
    if (q.clipped === 0 && q.count > 10) {
      const mean = r.d.reduce((a, b) => a + b, 0) / r.d.length;
      assert.ok(Math.abs(mean - q.diff) < 1e-12 * Math.max(1, Math.abs(q.diff)), `visit ${k} mean`);
      checked++;
    }
  }
  assert.ok(checked > 10);
  assert.deepEqual(contiguousStretch(Int32Array.of(3, 4, 5, 9, 10, 11, 12), Int32Array.of(1, 2, 3, 4, 5, 6, 7)), [3, 7]);
  const plan = pairAllanPlan(pair);
  assert.ok(plan.specs.length > 0 && plan.midCode !== null);
  const al = pairAllan(ps, ns, pair);
  assert.ok(al.codes.length >= 10, `${al.codes.length} codes`);
  for (const c of al.codes) {
    const cv = c.curves[0];
    assert.ok(cv.ci && cv.ci.edf[0] > 0 && cv.ci.lo[0] < cv.adev[0] && cv.adev[0] < cv.ci.hi[0]);
    assert.ok(cv.n >= 16 && cv.stretch >= cv.n);
  }
  const nz = pairNoise(pair);
  const old = pairDiffNoise(pair);
  assert.deepEqual(Array.from(nz.diff.codeSigma), Array.from(old.codeSigma));
  assert.deepEqual(Array.from(nz.diff.codes), Array.from(old.codes));
  assert.ok(nz.cm.codes.length === nz.diff.codes.length && nz.cmFit && nz.diffFit);
  // Each visit's point is its paired visit's (P + N)/2 and σ against its P − N, in the codes' order.
  const want: number[] = [];
  const wantX: number[] = [];
  const wantS: number[] = [];
  for (const pc of pair.codes) for (const i of pc.pairs) if (pair.pairs[i].count >= 3 && Number.isFinite(pair.pairs[i].cmSigma)) (want.push(pair.pairs[i].cm), wantX.push(pair.pairs[i].diff), wantS.push(pair.pairs[i].cmSigma));
  assert.deepEqual(Array.from(nz.cmValue), want);
  assert.deepEqual(Array.from(nz.cm.x), wantX);
  assert.deepEqual(Array.from(nz.cm.sigma), wantS);
  assert.deepEqual(Array.from(nz.cm.codeX), Array.from(nz.diff.codeX));
  assert.ok(nz.diff.codeRatio.every((r) => r >= 1 && r < 5), 'batch-means ratios of the differential (≥ 1 by the pairs stage\'s floor)');
  const lp = noisePoints(ps.steps, ps.levels);
  assert.equal(lp.codeRatio.length, lp.codes.length);
  assert.ok(lp.codeRatio.every((r) => Number.isNaN(r) || (r > 0.3 && r < 5)));
});
