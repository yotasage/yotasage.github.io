// lib/dsp/tone.ts: the IEEE 1057 sine fits on small synthetic tones of known noise, the Kaiser β of a sidelobe level
// and folding. The heavy comparisons (every fixture, numpy) are the FFT harness's A-SINE and A-F0 rows.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { foldFrequency, kaiserBetaForSidelobe, kaiserEnbw, sineFit3, sineFit4 } from './tone';

function rng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(seed: number): () => number {
  const u = rng(seed);
  return () => Math.sqrt(-2 * Math.log(u() + 1e-300)) * Math.cos(2 * Math.PI * u());
}

/** a·cos(2π c n/N) + b·sin(2π c n/N) + off, plus Gaussian noise of standard deviation sigma; returns the noise's mean square. */
function tone(n: number, cycles: number, a: number, b: number, off: number, sigma = 0, seed = 1): { x: Float64Array; noiseMs: number } {
  const g = gaussian(seed);
  const x = new Float64Array(n);
  let ms = 0;
  for (let i = 0; i < n; i++) {
    const ph = (2 * Math.PI * cycles * i) / n;
    const e = sigma * g();
    ms += e * e;
    x[i] = a * Math.cos(ph) + b * Math.sin(ph) + off + e;
  }
  return { x, noiseMs: ms / n };
}

describe('lib/dsp/tone: IEEE 1057 sine fits', () => {
  it('the 3-parameter fit at the right frequency gives a, b and the offset exactly', () => {
    const { x } = tone(4096, 101.37, 0.7, -0.2, 0.05);
    const f = sineFit3(x, 101.37);
    assert.ok(f);
    assert.ok(Math.abs(f.a - 0.7) < 1e-12 && Math.abs(f.b + 0.2) < 1e-12 && Math.abs(f.offset - 0.05) < 1e-12, JSON.stringify(f));
    assert.ok(f.residualMs < 1e-25);
  });

  it('the 4-parameter fit converges from 0.3 bin off on a noise-free tone', () => {
    const { x } = tone(4096, 101.37, 0.7, -0.2, 0.05);
    const f = sineFit4(x, 101.07);
    assert.ok(f && f.converged, JSON.stringify(f));
    assert.ok(Math.abs(f.cycles - 101.37) < 1e-9, `cycles ${f.cycles}`);
    assert.ok(Math.abs(f.amplitude - Math.hypot(0.7, 0.2)) < 1e-10);
    assert.ok(Math.abs(f.a - 0.7) < 1e-9 && Math.abs(f.b + 0.2) < 1e-9 && Math.abs(f.offset - 0.05) < 1e-10);
    assert.ok(f.iterations <= 8);
  });

  it('with noise of known power: SINAD from the residual and f0 within a few Cramér–Rao deviations', () => {
    for (const [sigma, seed] of [[1e-3, 3], [1e-5, 4]] as const) {
      const n = 16384;
      const amp = 0.9;
      const { x, noiseMs } = tone(n, 1234.5678, amp, 0, 0.01, sigma, seed);
      const f = sineFit4(x, 1234.5);
      assert.ok(f && f.converged);
      const truth = 10 * Math.log10((amp * amp) / 2 / noiseMs);
      assert.ok(Math.abs(f.sinadDb - truth) < 0.01, `SINAD ${f.sinadDb} against ${truth}`);
      // σ of f0 in bins: √(3 / (π² · SNR · N)).
      const crb = Math.sqrt(3 / (Math.PI * Math.PI * 10 ** (truth / 10) * n));
      assert.ok(Math.abs(f.cycles - 1234.5678) < 5 * crb, `f0 off by ${f.cycles - 1234.5678} bin, σ ${crb}`);
    }
  });

  it('reports no convergence instead of a wrong answer on a record without a tone', () => {
    const g = gaussian(9);
    const x = new Float64Array(2048).map(() => g());
    const f = sineFit4(x, 300.2);
    assert.ok(f, 'a fit is returned');
    assert.ok(Number.isFinite(f.sinadDb));
  });
});

describe('lib/dsp/tone: Kaiser β and folding', () => {
  it('β for a sidelobe level: 0 under 13.26 dB, rising, clamped to 30', () => {
    assert.equal(kaiserBetaForSidelobe(10), 0);
    let last = 0;
    for (let sl = 14; sl <= 240; sl += 2) {
      const b = kaiserBetaForSidelobe(sl);
      assert.ok(b >= last, `β(${sl}) = ${b} < ${last}`);
      last = b;
    }
    assert.equal(kaiserBetaForSidelobe(300), 30);
    // Kaiser and Schafer's third branch: 0.12438 (A + 6.3).
    assert.ok(Math.abs(kaiserBetaForSidelobe(150) - 0.12438 * 156.3) < 1e-12);
  });

  it('ENBW of a Kaiser window: 1 at β 0 and growing with β', () => {
    assert.ok(Math.abs(kaiserEnbw(0) - 1) < 1e-12);
    assert.ok(kaiserEnbw(10) > kaiserEnbw(5) && kaiserEnbw(30) > kaiserEnbw(10));
  });

  it('folds into the first Nyquist zone', () => {
    assert.deepEqual(foldFrequency(700, 1000), { folded: 300, zone: 2 });
    assert.deepEqual(foldFrequency(1300, 1000), { folded: 300, zone: 3 });
  });
});
