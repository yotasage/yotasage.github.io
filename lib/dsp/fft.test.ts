// lib/dsp/fft.ts against a direct DFT for small lengths of every kind the planner makes: powers of two, 3·2^k, 5·2^k,
// 15·2^k, primes (Bluestein) and smooth × non-smooth products (split); real, complex, inverse and the chirp-z.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  czt,
  fftComplex,
  fftPlan,
  fftInPlace,
  fftReal,
  fftShape,
  fftSmoothSl,
  fftSmoothSlSteps,
  isSmooth,
  nextSmooth,
  prevSmooth,
  realFftShape,
  setFftStageHook,
} from './fft';

/** Direct DFT with the angle reduced exactly (k t mod n) so the reference itself is accurate to rounding. */
function dft(re: Float64Array, im: Float64Array): { re: Float64Array; im: Float64Array } {
  const n = re.length;
  const outRe = new Float64Array(n);
  const outIm = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    let sr = 0;
    let si = 0;
    for (let t = 0; t < n; t++) {
      const a = (-2 * Math.PI * ((k * t) % n)) / n;
      const c = Math.cos(a);
      const s = Math.sin(a);
      sr += re[t] * c - im[t] * s;
      si += re[t] * s + im[t] * c;
    }
    outRe[k] = sr;
    outIm[k] = si;
  }
  return { re: outRe, im: outIm };
}

function signal(n: number, seed: number): Float64Array {
  const x = new Float64Array(n);
  let s = seed >>> 0;
  for (let i = 0; i < n; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    x[i] = s / 2 ** 32 - 0.5;
  }
  return x;
}

function relErr(aRe: ArrayLike<number>, aIm: ArrayLike<number>, bRe: ArrayLike<number>, bIm: ArrayLike<number>, len: number): number {
  let e = 0;
  let r = 0;
  for (let k = 0; k < len; k++) {
    e += (aRe[k] - bRe[k]) ** 2 + (aIm[k] - bIm[k]) ** 2;
    r += bRe[k] ** 2 + bIm[k] ** 2;
  }
  return Math.sqrt(e / (r || 1));
}

const POW2 = [1, 2, 4, 8, 16, 32, 64, 128, 256, 1024];
const THREE = [3, 6, 12, 24, 48, 96, 384];
const FIVE = [5, 10, 20, 40, 80, 320];
const FIFTEEN = [15, 30, 60, 120, 240, 960];
const PRIMES = [7, 11, 13, 17, 31, 127, 257, 509, 1009];
const SPLIT = [14, 21, 99, 388, 525, 1001 * 1, 3 * 7 * 11, 2 * 509];

describe('lib/dsp/fft: complex FFT equals the direct DFT', () => {
  for (const [label, ns] of [['2^k', POW2], ['3·2^k', THREE], ['5·2^k', FIVE], ['15·2^k', FIFTEEN], ['primes', PRIMES], ['split', SPLIT]] as const) {
    it(`${label}: ${ns.join(', ')}`, () => {
      for (const n of ns) {
        const re = signal(n, n);
        const im = signal(n, n + 7);
        const ref = dft(re, im);
        const got = fftComplex(re, im);
        const err = relErr(got.re, got.im, ref.re, ref.im, n);
        assert.ok(err < 1e-14 * Math.max(4, Math.log2(n)), `n=${n} (${fftPlan(n).kind}) rel err ${err}`);
        const back = fftComplex(got.re, got.im, true);
        assert.ok(relErr(back.re, back.im, re, im, n) < 1e-14 * Math.max(4, Math.log2(n)), `n=${n} inverse`);
      }
    });
  }

  it('plans: smooth lengths are mixed radix, others split or Bluestein', () => {
    assert.equal(fftPlan(960).kind, 'smooth');
    assert.equal(fftPlan(1009).kind, 'bluestein');
    assert.equal(fftPlan(525).kind, 'split');
    assert.equal(fftPlan(1001).kind, 'bluestein');
  });
});

describe('lib/dsp/fft: resumable smooth FFT', () => {
  it('equals fftInPlace bit for bit at any work, forward and inverse, and yields as counted', () => {
    for (const n of [2, 4, 8, 64, 96, 320, 960, 1024, 3 * 5 * 64]) {
      for (const inverse of [false, true]) {
        const re0 = signal(n, n + 1);
        const im0 = signal(n, n + 2);
        const a = re0.slice();
        const b = im0.slice();
        fftInPlace(fftPlan(n), a, b, inverse);
        for (const work of [1, 7, 64, 1 << 15]) {
          const c = re0.slice();
          const d = im0.slice();
          const expected = fftSmoothSlSteps(n, work, inverse);
          let yields = 0;
          const g = fftSmoothSl(c, d, inverse, work, () => yields++);
          let steps = 0;
          while (!g.next().done) steps++;
          assert.deepEqual([c, d], [a, b], `n=${n} work=${work} inverse=${inverse}`);
          assert.equal(yields, steps);
          assert.equal(steps, expected, `n=${n} work=${work} inverse=${inverse}: ${steps} yields, ${expected} counted`);
        }
      }
    }
  });

  it('makes a plan that is not kept in steps, and refuses lengths that are not smooth', () => {
    const n = 2 * 3 ** 7;
    const re = signal(n, 1);
    const im = signal(n, 2);
    const ref = dft(re, im);
    const counted = fftSmoothSlSteps(n, 64);
    let steps = 0;
    const g = fftSmoothSl(re, im, false, 64);
    while (!g.next().done) steps++;
    assert.ok(relErr(re, im, ref.re, ref.im, n) < 1e-13);
    assert.ok(Math.abs(steps - counted) <= 3 && steps > counted - 3, `${steps} yields, ${counted} counted`);
    assert.throws(() => fftSmoothSl(new Float64Array(14), new Float64Array(14), false, 64).next());
  });
});

describe('lib/dsp/fft: real FFT', () => {
  it('equals the direct DFT for even, odd, smooth, split and prime lengths', () => {
    for (const n of [1, 2, 3, 4, 5, 6, 8, 30, 96, 128, 525, 1050, 1001, 2002, 1009, 2018, 960]) {
      const x = signal(n, 3 * n + 1);
      const ref = dft(x, new Float64Array(n));
      const got = fftReal(x);
      const bins = Math.floor(n / 2) + 1;
      assert.equal(got.re.length, bins);
      const err = relErr(got.re, got.im, ref.re, ref.im, bins);
      assert.ok(err < 1e-14 * Math.max(4, Math.log2(n)), `n=${n} rel err ${err}`);
    }
  });

  it('reports exactly the passes realFftShape announces, with its points', () => {
    for (const n of [2, 4, 1000, 1024, 525, 1050, 1009, 4097]) {
      const heard: number[] = [];
      const prev = setFftStageHook((p) => heard.push(p));
      try {
        fftReal(signal(n, 5));
      } finally {
        setFftStageHook(prev);
      }
      const shape = realFftShape(n);
      assert.equal(heard.filter((p) => p >= shape.points).length, shape.stages, `n=${n}`);
    }
  });
});

describe('lib/dsp/fft: chirp-z and smooth lengths', () => {
  it('czt equals the DTFT at its points', () => {
    const n = 300;
    const fs = 1000;
    const x = signal(n, 11);
    const z = czt(x, fs, 110, 140, 64);
    for (const k of [0, 17, 40, 63]) {
      const f = z.freqs[k];
      let re = 0;
      let im = 0;
      for (let t = 0; t < n; t++) {
        const a = (-2 * Math.PI * f * t) / fs;
        re += x[t] * Math.cos(a);
        im += x[t] * Math.sin(a);
      }
      assert.ok(Math.hypot(z.re[k] - re, z.im[k] - im) < 1e-11 * Math.sqrt(n), `point ${k}`);
    }
    assert.ok(isSmooth(fftShape(nextSmooth(n + 64 - 1)).points));
  });

  it('nextSmooth and prevSmooth agree with a search', () => {
    for (let n = 1; n <= 3000; n++) {
      let up = n;
      while (!isSmooth(up)) up++;
      let down = n;
      while (!isSmooth(down)) down--;
      assert.equal(nextSmooth(n), up, `next ${n}`);
      assert.equal(prevSmooth(n), down, `prev ${n}`);
    }
    assert.equal(nextSmooth(2 * (2 ** 20 - 1) - 1), 2 ** 21);
  });
});
