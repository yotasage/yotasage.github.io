// The time limit of the FFT analysis core's cached stages (P1a, E48), run by `npm run test:timing` on a quiet PC and
// never by `npm test` or CI (T2, docs/testing/guide.md): on 2^20 samples a band change over a cached Welch spectrum
// answers within 1 s. That it makes no new transform is counted in core.test.ts.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FftCore } from './core';
import { createDefaultSetup } from '../metrics/analyze';
import { spectrumCounter } from '../metrics/spectrumStage';
import { drain } from '../dsp/progress';
import type { ParsedDataset, SignalDef } from '../types';

function record(n: number, fs = 1e8): Float64Array {
  const d = new Float64Array(n);
  let seed = 7;
  for (let i = 0; i < n; i++) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    d[i] = 0.4 * Math.sin((2 * Math.PI * 1.234e6 * i) / fs) + 0.01 * Math.sin((2 * Math.PI * 2.468e6 * i) / fs) + 1e-4 * (seed / 2 ** 32 - 0.5);
  }
  return d;
}

const SIG: SignalDef = { kind: 'single', timeCol: null, colA: 0, colB: null, gain: 1, offset: 0, unit: 'V' };

describe('FFT analysis core (P1a): time', () => {
  it('a band change over the cached Welch spectrum of 2^20 samples answers within 1 s', () => {
    const n = 1 << 20;
    const ds: ParsedDataset = {
      id: 'd', name: 'd', format: 'csv', rows: n,
      columns: [{ index: 0, name: 'a', unit: 'V', kind: 'float', min: -1, max: 1, nonFiniteCount: 0, isMonotonic: false }],
      data: [record(n)],
      defaultTimeCol: null, defaultSigACol: 0, defaultSigBCol: null, defaultKind: 'single',
      defaultFs: 1e8, defaultFullScale: 1, defaultBits: null, defaultBand: null,
    };
    const core = new FftCore();
    core.hold(1, ds);
    const a = createDefaultSetup({ fs: 1e8, n, estimator: 'welch', welchSegments: 16, welchOverlap: 0.5, fullScale: 1, bits: null });
    drain(core.analyse(1, 'main', SIG, a));
    const before = spectrumCounter.transforms;
    const t0 = performance.now();
    drain(core.analyse(1, 'main', SIG, { ...a, band: [1e5, 5e6] }));
    const ms = performance.now() - t0;
    assert.equal(spectrumCounter.transforms, before, 'no new FFT or Welch for a band change');
    console.log(`band change over a cached Welch spectrum of 2^20 samples: ${ms.toFixed(1)} ms`);
    assert.ok(ms < 1000, `band change took ${ms.toFixed(0)} ms`);
  });
});
