// A-WIN, A-FACTS and A-FFT: the tool's windows, window figures and FFTs against scipy, numpy and Harris (1978).

import * as importedWindows from '../../../lib/fft/dsp/windows.ts';
import * as importedFacts from '../../../lib/fft/dsp/windowFacts.ts';
import * as importedFft from '../../../lib/fft/dsp/fft.ts';
import { guard, ksum, loadRef, row, u01, unwrap } from './lib.mjs';

const WIN = unwrap(importedWindows);
const FACTS = unwrap(importedFacts);
const FFT = unwrap(importedFft);

const params = (p) => ({ ...WIN.DEFAULT_WINDOW_PARAMS, ...p });
const sameParams = (a, b) => Object.keys({ ...a, ...b }).every((k) => Math.abs((a[k] ?? NaN) - (b[k] ?? NaN)) < 1e-9);

/** Neumaier sum of c_k·v_k with c_k = u01(k, seed) − 0.5 (ref-*.py's projections). */
const project = (v, seed) => ksum(v.length, (k) => (u01(k, seed) - 0.5) * v[k]);

// Harris (1978) Table 1, the rows the tool has a window for: highest sidelobe (dB), coherent gain, ENBW (bins),
// 3.0 dB and 6.0 dB widths (bins), scalloping loss (dB). Kaiser α = β/π, Gaussian α = 1/σ, Dolph–Chebyshev α = dB/20.
const HARRIS = [
  ['rectangular', {}, -13, 1.0, 1.0, 0.89, 1.21, 3.92],
  ['bartlett', {}, -27, 0.5, 1.33, 1.28, 1.78, 1.82],
  ['hann', {}, -32, 0.5, 1.5, 1.44, 2.0, 1.42],
  ['hamming', {}, -43, 0.54, 1.36, 1.3, 1.81, 1.78],
  ['welch', {}, -21, 0.67, 1.2, 1.16, 1.59, 2.22],
  ['blackman', {}, -58, 0.42, 1.73, 1.68, 2.35, 1.1],
  ['blackman-harris', {}, -92, 0.36, 2.0, 1.9, 2.72, 0.83],
  ['kaiser', { kaiserBeta: 2 * Math.PI }, -46, 0.49, 1.5, 1.43, 1.99, 1.46],
  ['kaiser', { kaiserBeta: 3 * Math.PI }, -69, 0.4, 1.8, 1.71, 2.39, 1.02],
  ['gaussian', { gaussianSigma: 0.4 }, -42, 0.51, 1.39, 1.33, 1.86, 1.69],
  ['gaussian', { gaussianSigma: 1 / 3 }, -55, 0.43, 1.64, 1.55, 2.18, 1.25],
  ['tukey', { tukeyAlpha: 0.25 }, -14, 0.88, 1.1, 1.01, 1.38, 2.96],
  ['tukey', { tukeyAlpha: 0.5 }, -15, 0.75, 1.22, 1.15, 1.57, 2.24],
  ['chebyshev', { chebyshevDb: 60 }, -60, 0.48, 1.51, 1.44, 2.01, 1.44],
];

export async function runDspChecks() {
  const wref = loadRef('windows.json');
  if (!wref) row({ budget: 'A-WIN', fixture: 'ref/windows.json', status: 'SKIP', detail: 'reference missing: npm run refs' });
  else {
    // --- A-WIN: one row per window and parameter set, the worst N --------------------------------------------
    wref.configs.forEach((cfg, c) => {
      guard('A-WIN', cfg.label, () => {
        let worst = { d: 0, n: 0 };
        for (const e of wref.entries.filter((x) => x.c === c)) {
          const w = WIN.generateWindow(cfg.kind, e.n, params(cfg.params));
          let d = 0;
          if (e.full) e.full.forEach((v, i) => { d = Math.max(d, Math.abs(w[i] - v)); });
          else {
            const n = e.n;
            [0, 1, n >> 2, (n >> 1) - 1, n >> 1, n - 1].forEach((i, j) => { d = Math.max(d, Math.abs(w[i] - e.val[j])); });
            const dp = e.proj.map((p, j) => project(w, wref.projSeeds[j]) - p);
            d = Math.max(d, Math.sqrt((12 * dp.reduce((s, x) => s + x * x, 0)) / dp.length / n));
          }
          if (!(d <= worst.d)) worst = { d, n: e.n };
        }
        const xfail = cfg.kind === 'chebyshev' ? 'E1' : cfg.kind === 'kaiser' ? 'E9' : '';
        row({ budget: 'A-WIN', fixture: cfg.label, value: worst.d, truth: 'scipy', diff: worst.d, ok: worst.d <= 1e-12, xfail, detail: `max |Δ| at N = ${worst.n}${cfg.kind === 'welch' ? ' (numpy formula: scipy has no Welch window)' : ''}` });
      });
    });

    // --- A-FACTS: the exact figures (windowFacts.ts) against numpy's dense DTFT and Harris's printed digits ---
    for (const f of wref.facts) {
      const cfg = wref.configs[f.c];
      guard('A-FACTS', cfg.label, () => {
        const p = params(cfg.params);
        const w = WIN.generateWindow(cfg.kind, f.n, p);
        const t = FACTS.computeWindowFacts(cfg.kind, p, f.n, w);
        const cmp = [
          ['CG', t.coherentGain, f.cg, 1e-9 * f.cg],
          ['ENBW', t.enbwBins, f.enbw, 1e-9 * f.enbw],
          ['3 dB', t.bw3dBBins, f.bw3, 0.005],
          ['6 dB', t.bw6dBBins, f.bw6, 0.005],
          ['scallop', t.scallopLossDb, f.scallop, 0.005],
          ['sidelobe', t.highestSidelobeDb, f.hsl, 0.5],
        ];
        const bad = cmp.filter(([, a, b, tol]) => !(Math.abs(a - b) <= tol));
        const worst = cmp.reduce((m, [, a, b, tol]) => Math.max(m, Math.abs(a - b) / tol), 0);
        row({
          budget: 'A-FACTS', fixture: cfg.label, value: t.highestSidelobeDb, truth: f.hsl, diff: t.highestSidelobeDb - f.hsl,
          // Kaiser: E9's I0 polynomial moves CG and ENBW by about 1e-9; from β ≈ 14 the nulls at √(k² + (β/π)²)
          // crowd together and windowFacts.ts misses the first one (E46).
          ok: bad.length === 0, xfail: cfg.kind === 'chebyshev' ? 'E1' : cfg.kind === 'kaiser' ? (bad.some(([k]) => k === 'sidelobe') ? 'E46' : 'E9') : '',
          detail: bad.length ? bad.map(([k, a, b]) => `${k} ${a.toFixed(4)} vs ${b.toFixed(4)}`).join('; ') : `numpy DTFT, every figure within its printed digit (worst ${(worst * 100).toFixed(0)} % of the tolerance)`,
        });
        const h = HARRIS.find(([k, hp]) => k === cfg.kind && sameParams(params(hp), p));
        if (h) {
          const [, , hsl, cg, enbw, bw3, bw6, sc] = h;
          const vs = [['sidelobe', t.highestSidelobeDb, hsl, 1], ['CG', t.coherentGain, cg, 0.01], ['ENBW', t.enbwBins, enbw, 0.01], ['3 dB', t.bw3dBBins, bw3, 0.01], ['6 dB', t.bw6dBBins, bw6, 0.01], ['scallop', t.scallopLossDb, sc, 0.01]];
          // Equal to the printed digits: within one unit of the last digit (Harris rounded and truncated).
          const off = vs.filter(([, a, b, u]) => !(Math.abs(a - b) <= u * 1.0001));
          row({
            budget: 'A-FACTS', fixture: `${cfg.label} (Harris)`, value: t.highestSidelobeDb, truth: hsl, diff: t.highestSidelobeDb - hsl,
            ok: off.length === 0, status: off.length && !bad.length ? 'NOTE' : undefined, xfail: cfg.kind === 'chebyshev' ? 'E1' : '',
            detail: off.length ? `Harris prints ${off.map(([k, a, b]) => `${k} ${b} (here ${a.toFixed(3)})`).join(', ')}${bad.length ? '' : '; the tool equals numpy, so this is Harris\'s rounding or a misprint (A2a)'}` : 'to the printed digits',
          });
        }
      });
    }
    // E2: the metrics read the figures from a second implementation (windows.ts computeWindowMetrics, a 256-point
    // prototype), not from windowFacts.ts. One module for metrics and view is A1's.
    guard('A-FACTS', 'one module (E2)', () => {
      const diffs = wref.configs.map((cfg) => {
        const p = params(cfg.params);
        const w = WIN.generateWindow(cfg.kind, 4096, p);
        const m = WIN.computeWindowMetrics(cfg.kind, 4096, p, w);
        const t = FACTS.computeWindowFacts(cfg.kind, p, 4096, w);
        return { label: cfg.label, d: Math.max(Math.abs(m.scallopingLossDb - t.scallopLossDb), Math.abs(m.highestSidelobeDb - t.highestSidelobeDb) / 10) };
      });
      const worst = diffs.reduce((a, b) => (b.d > a.d ? b : a));
      const two = typeof WIN.computeWindowMetrics === 'function';
      row({ budget: 'A-FACTS', fixture: 'metrics vs view', value: worst.d, truth: 0, diff: worst.d, ok: !two, xfail: 'E2', detail: `two implementations; worst disagreement ${worst.label} (scalloping dB, or sidelobe dB/10)` });
    });
  }

  // --- A-FFT ----------------------------------------------------------------------------------------------------
  const fref = loadRef('fft.json');
  if (!fref) { row({ budget: 'A-FFT', fixture: 'ref/fft.json', status: 'SKIP', detail: 'reference missing: npm run refs' }); return; }
  for (const e of fref.entries) {
    const label = `${e.kind} N=${e.n}${e.prime ? ' (prime)' : ''}`;
    await guard('A-FFT', label, () => {
      const re0 = new Float64Array(e.n), im0 = new Float64Array(e.n);
      for (let i = 0; i < e.n; i++) re0[i] = u01(i, fref.seeds[0]) - 0.5;
      if (e.kind === 'complex') for (let i = 0; i < e.n; i++) im0[i] = u01(i, fref.seeds[1]) - 0.5;
      const t0 = performance.now();
      const X = e.kind === 'real' ? FFT.fftReal(re0) : FFT.fftComplex(re0, im0, false);
      const ms = performance.now() - t0;
      if (X.re.length !== e.len) { row({ budget: 'A-FFT', fixture: label, ok: false, detail: `length ${X.re.length}, numpy ${e.len}` }); return; }
      // ‖Δ‖² ≈ 12 · mean |ΔP_j|² over projections with weights uniform in (−½, ½).
      let s2 = 0;
      e.proj.forEach(([pr, pi], j) => {
        const seed = fref.projSeeds[j];
        const dr = project(X.re, seed) - pr;
        const di = project(X.im, seed) - pi;
        s2 += dr * dr + di * di;
      });
      const relErr = Math.sqrt((12 * s2) / e.proj.length / e.energy);
      let binErr = 0;
      e.idx.forEach((k, j) => { binErr = Math.max(binErr, Math.hypot(X.re[k] - e.re[j], X.im[k] - e.im[j])); });
      binErr /= Math.sqrt(e.energy / e.len);
      const budget = 1e-13 * Math.log2(e.n);
      const err = Math.max(relErr, binErr / Math.sqrt(e.len));
      row({ budget: 'A-FFT', fixture: label, value: relErr, truth: 'numpy', diff: budget, ok: relErr <= budget && binErr <= 1e-10, detail: `rms rel. error (diff column: the budget 1e-13·log2 N); ${ms.toFixed(0)} ms` + (err > relErr ? `; sampled bins ${binErr.toExponential(1)}` : '') });
    });
  }
}
