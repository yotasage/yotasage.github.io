// Window figures against Harris (1978) Table 1 (DFT-even windows) and the exact response at fractional bins.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_WINDOW_PARAMS, generateWindow, type WindowKind as ResolvedWindowKind } from './windows';
import { computeWindowFacts, dtftMag, overlapCorrelation, windowResponseDb } from './windowFacts';
import { toneViewAt } from '../fft/metrics/windowView';

function approx(actual: number, expected: number, tol: number, label: string): void {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tol, `${label}: expected ${expected} ± ${tol}, got ${actual}`);
}

// Harris 1978, Table 1: CG, ENBW, 3 dB BW, 6 dB BW, scallop loss, worst-case processing loss, OC at 75 % and 50 %,
// highest sidelobe.
const HARRIS: { kind: ResolvedWindowKind; row: number[]; sidelobe: number }[] = [
  { kind: 'rectangular', row: [1.0, 1.0, 0.89, 1.21, 3.92, 3.92, 75.0, 50.0], sidelobe: -13.3 },
  { kind: 'hann', row: [0.5, 1.5, 1.44, 2.0, 1.42, 3.18, 65.9, 16.7], sidelobe: -31.5 },
  { kind: 'hamming', row: [0.54, 1.36, 1.3, 1.81, 1.78, 3.1, 70.7, 23.5], sidelobe: -43 },
  // Harris prints 2.72 bins for the 6 dB width; the exact DTFT of his coefficients gives 2.662 (checked with numpy:
  // bisection on |sum w[n] e^(-j 2 pi u n / N)| at N = 4096), so the test uses 2.66.
  { kind: 'blackman-harris', row: [0.36, 2.0, 1.9, 2.66, 0.83, 3.85, 46.0, 3.8], sidelobe: -92 },
];

describe('Window facts vs Harris (1978) Table 1', () => {
  for (const { kind, row, sidelobe } of HARRIS) {
    it(`${kind}: CG, ENBW, widths, scalloping and processing loss, overlap correlation, sidelobe`, () => {
      const f = computeWindowFacts(kind, DEFAULT_WINDOW_PARAMS, 1 << 16);
      assert.equal(f.protoN, 4096);
      approx(f.coherentGain, row[0], 0.02, `${kind} CG`);
      approx(f.enbwBins, row[1], 0.02, `${kind} ENBW`);
      approx(f.bw3dBBins, row[2], 0.02, `${kind} 3 dB BW`);
      approx(f.bw6dBBins, row[3], 0.02, `${kind} 6 dB BW`);
      approx(f.scallopLossDb, row[4], 0.1, `${kind} scallop loss`);
      approx(f.worstCaseLossDb, row[5], 0.1, `${kind} worst-case processing loss`);
      approx(100 * f.overlap75, row[6], 0.5, `${kind} OC 75 %`);
      approx(100 * f.overlap50, row[7], 0.5, `${kind} OC 50 %`);
      approx(f.highestSidelobeDb, sidelobe, 0.5, `${kind} highest sidelobe`);
    });
  }

  it('first null (main-lobe half width) at 1, 2, 2 and 4 bins', () => {
    const want: [ResolvedWindowKind, number][] = [['rectangular', 1], ['hann', 2], ['hamming', 2], ['blackman-harris', 4]];
    for (const [kind, nul] of want) approx(computeWindowFacts(kind, DEFAULT_WINDOW_PARAMS, 4096).firstNullBins, nul, 1e-4, `${kind} null`);
  });

  it('E46: Kaiser first null at sqrt(1 + (beta/pi)^2) bins up to beta 30, the sidelobe beyond it', () => {
    for (const beta of [6, 14, 24, 30]) {
      const f = computeWindowFacts('kaiser', { ...DEFAULT_WINDOW_PARAMS, kaiserBeta: beta }, 4096);
      approx(f.firstNullBins, Math.hypot(1, beta / Math.PI), 0.01, `beta ${beta} null`);
      assert.ok(f.highestSidelobeBins > f.firstNullBins, `beta ${beta}: sidelobe at ${f.highestSidelobeBins} beyond the null`);
    }
  });

  it('coherent gain, rms and ENBW come from the real window sums when given', () => {
    const n = 100_000;
    const w = generateWindow('hann', n, DEFAULT_WINDOW_PARAMS);
    let s1 = 0;
    let s2 = 0;
    for (let i = 0; i < n; i++) {
      s1 += w[i];
      s2 += w[i] * w[i];
    }
    const wm = { s1, s2, coherentGain: s1 / n, enbwBins: (n * s2) / (s1 * s1) };
    const f = computeWindowFacts('hann', DEFAULT_WINDOW_PARAMS, n, w, { s1: wm.s1, s2: wm.s2 });
    approx(f.coherentGain, wm.coherentGain, 1e-15, 'CG');
    approx(f.enbwBins, wm.enbwBins, 1e-12, 'ENBW');
    approx(f.rmsGain, Math.sqrt(wm.s2 / n), 1e-15, 'rms');
    approx(f.enbwBins, 1.5, 1e-9, 'Hann ENBW exact');
  });

  it('overlap correlation of Hann at 50 % is 1/6', () => {
    approx(overlapCorrelation(generateWindow('hann', 4096), 0.5), 1 / 6, 1e-6, 'Hann OC 50 %');
  });

  it('small N: rectangular ENBW 1 and the Dirichlet response', () => {
    const f = computeWindowFacts('rectangular', DEFAULT_WINDOW_PARAMS, 8);
    approx(f.enbwBins, 1, 1e-12, 'ENBW');
    approx(f.firstNullBins, 1, 1e-4, 'null');
    // |W(0.5)| / |W(0)| = 1 / (N sin(pi / 2N)) for the rectangular window
    approx(f.scallopLossDb, 20 * Math.log10(8 * Math.sin(Math.PI / 16)), 1e-9, 'scallop N = 8');
  });
});

describe('Exact response at fractional bins', () => {
  it('windowResponseDb matches the closed form of the rectangular window', () => {
    const n = 64;
    const w = generateWindow('rectangular', n);
    const offs = [0, 0.25, 0.5, 1.5, 3.3];
    const db = windowResponseDb(w, offs);
    offs.forEach((u, i) => {
      const exact = u === 0 ? 1 : Math.abs(Math.sin(Math.PI * u) / (n * Math.sin((Math.PI * u) / n)));
      approx(db[i], 20 * Math.log10(exact), 1e-9, `u = ${u}`);
    });
  });

  it('dtftMag matches a direct sum with cos and sin of every term', () => {
    const n = 3000;
    for (const kind of ['hann', 'blackman-harris', 'kaiser'] as const) {
      const w = generateWindow(kind, n, DEFAULT_WINDOW_PARAMS);
      for (const u of [0.3, 1.7, 5.25, 11.9, -7.4]) {
        let re = 0;
        let im = 0;
        for (let i = 0; i < n; i++) {
          re += w[i] * Math.cos((2 * Math.PI * u * i) / n);
          im -= w[i] * Math.sin((2 * Math.PI * u * i) / n);
        }
        const got = dtftMag(w, u);
        assert.ok(Math.abs(got - Math.hypot(re, im)) < 1e-9, `${kind} u = ${u}: ${got} vs ${Math.hypot(re, im)}`);
      }
    }
  });

  for (const kind of ['hann', 'blackman-harris', 'rectangular'] as const) {
    it(`${kind} tone-bin markers: delta = 0 puts every bin beyond the main lobe on a null, delta = 0.5 shows the scalloping loss`, () => {
      const w = generateWindow(kind, 4096);
      const coherent = toneViewAt(w, 1000, 1000, true);
      assert.equal(coherent.markerDb.length, 33);
      approx(coherent.markerDb[16], 0, 1e-12, 'centre');
      const f = computeWindowFacts(kind, DEFAULT_WINDOW_PARAMS, 4096);
      // Beyond the main lobe every bin is on a null; inside it (Hann +-1, Blackman-Harris +-1..3) the exact response.
      for (let i = 0; i < 33; i++) {
        const k = i - 16;
        if (Math.abs(k) >= Math.round(f.firstNullBins)) assert.ok(coherent.markerDb[i] < -200, `k = ${k}: ${coherent.markerDb[i]} dB`);
      }
      if (kind === 'hann') approx(coherent.markerDb[17], 20 * Math.log10(0.5), 1e-9, 'Hann k = 1 at -6.02 dB');
      const half = toneViewAt(w, 1000.5, 1000, true);
      approx(half.markerDb[16], -f.scallopLossDb, 1e-9, 'centre at delta = 0.5');
      // round(1000.5) = 1001, so delta = -0.5: the centre bin is at u = +0.5 and k = -1 at u = -0.5
      approx(half.delta, -0.5, 1e-12, 'delta');
      approx(half.markerU[16], 0.5, 1e-12, 'u at centre');
      approx(half.markerDb[15], -f.scallopLossDb, 1e-9, 'k = -1 at u = -0.5');
    });
  }
});
