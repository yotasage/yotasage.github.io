import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { countStages, setAnalysisSink, type AnalysisCount } from './progress';
import { fftReal, realFftShape } from '../../dsp/fft';
import { welchLayout } from '../../dsp/welch';
import { DEFAULT_WINDOW_PARAMS } from '../../dsp/windows';
import { computeWelchSpectrum } from './spectrum';
import { analyzeDataset, createDefaultSetup } from '../metrics/analyze';
import { analysisPlan } from '../metrics/analysisPlan';
import type { ParsedDataset, SignalDef } from '../types';

function record(n: number): Float64Array {
  const d = new Float64Array(n);
  let seed = 1;
  for (let i = 0; i < n; i++) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    d[i] = Math.sin(2 * Math.PI * 0.01234567 * i) + 1e-3 * (seed / 2 ** 32 - 0.5);
  }
  return d;
}

function dataset(n: number): ParsedDataset {
  return {
    id: 'p', name: 'p', format: 'csv', rows: n,
    columns: [{ index: 0, name: 'a', unit: 'V', kind: 'float', min: -1, max: 1, nonFiniteCount: 0, isMonotonic: false }],
    data: [record(n)], defaultTimeCol: null, defaultSigACol: 0, defaultSigBCol: null, defaultKind: 'single',
    defaultFs: 1e8, defaultFullScale: 1, defaultBits: null, defaultBand: null,
  };
}
const SIG: SignalDef = { kind: 'single', timeCol: null, colA: 0, colB: null, gain: 1, offset: 0, unit: 'V' };

/**
 * The time a report is stamped with: this thread's CPU time in ms (the process's on Node 22, which lacks
 * `threadCpuUsage`), not the wall clock, so other processes taking the CPU (a full `npm test` runs files in parallel)
 * do not stretch the gaps between reports.
 */
const cpuThread = (process as unknown as { threadCpuUsage?: () => NodeJS.CpuUsage }).threadCpuUsage;
function cpuMs(): number {
  const u = cpuThread ? cpuThread.call(process) : process.cpuUsage();
  return (u.user + u.system) / 1000;
}

/** Runs `fn` with a sink that records every report with its time. */
function counted<T>(fn: () => T): { value: T; reports: { at: number; done: number; count?: AnalysisCount }[]; t0: number; t1: number } {
  const reports: { at: number; done: number; count?: AnalysisCount }[] = [];
  const prev = setAnalysisSink((done, count) => reports.push({ at: cpuMs(), done, count }));
  const t0 = cpuMs();
  try {
    const value = fn();
    return { value, reports, t0, t1: cpuMs() };
  } finally {
    setAnalysisSink(prev);
  }
}

const realFftStages = (n: number): number => realFftShape(n).stages;

describe('O3c: FFT analysis progress', () => {
  it('counts every pass of a real FFT (power of two, even, odd, prime, smooth and split lengths)', () => {
    for (const n of [4, 1024, 65536, 1000, 4097, 2, 3, 8191, 75 * 13981, 2 * 4097]) {
      const r = counted(() => {
        countStages(realFftStages(n), realFftShape(n).points);
        return fftReal(record(n));
      });
      const stages = r.reports.filter((x) => x.count?.unit === 'stages');
      assert.equal(stages.length, realFftStages(n), `n=${n}`);
      assert.equal(stages.at(-1)?.count?.n, stages.at(-1)?.count?.of);
      assert.equal(stages.at(-1)?.done, 1);
    }
  });

  it('Welch reports its segments done of the total, rising to all of them', () => {
    const n = 300_000;
    const L = welchLayout(n, 8, 0.5);
    const r = counted(() => computeWelchSpectrum(record(n), 1e6, 'hann', DEFAULT_WINDOW_PARAMS, 8, 0.5, 'mean'));
    const segs = r.reports.filter((x) => x.count?.unit === 'segments');
    assert.equal(segs.length, L.count);
    assert.equal(r.value.segmentsUsed, L.count);
    segs.forEach((s, i) => {
      assert.equal(s.count?.n, i + 1);
      assert.equal(s.count?.of, L.count);
    });
    assert.equal(segs.at(-1)?.done, 1);
  });

  it('the plan has shares in order that sum to 1, and counts stages only where one FFT runs', () => {
    for (const estimator of ['dft', 'welch', 'czt'] as const) {
      const plan = analysisPlan({ rows: 2_000_000, resample: true, n: estimator === 'welch' ? 2_000_000 : 1 << 20, estimator, probe: true, welchSegments: 60, welchOverlap: 0.5, cztPoints: 512 });
      let at = 0;
      for (const [, ph] of plan) {
        assert.ok(Math.abs(ph.from - at) < 1e-12 && ph.to >= ph.from);
        at = ph.to;
      }
      assert.ok(Math.abs(at - 1) < 1e-9, estimator);
      // Auto's first pass (Kaiser β 30) runs for every estimator (notes-A2a §4).
      assert.equal(plan.has('probe'), true);
      assert.equal(plan.has('czt'), estimator === 'czt');
      assert.equal(plan.get('spectrum')!.stages > 0, estimator !== 'welch');
    }
  });

  it('a counted analysis rises steadily to the end, with the same result as an uncounted one', () => {
    const n = 4_000_000;
    const ds = dataset(n);
    const setup = createDefaultSetup({ fs: 1e8, n, estimator: 'welch', welchSegments: Math.round((2 * n) / 65536 - 1) > 64 ? 64 : Math.round((2 * n) / 65536 - 1) });
    analyzeDataset(ds, SIG, setup); // warm the JIT
    const plain = analyzeDataset(ds, SIG, setup);
    const shares: number[] = [];
    for (let k = 0; k < 3; k++) {
      const r = counted(() => analyzeDataset(ds, SIG, setup));
      assert.equal(r.value.tone.refinedFreqHz, plain.tone.refinedFreqHz);
      assert.equal(r.value.spectrum.df, plain.spectrum.df);
      let last = -1;
      for (const x of r.reports) {
        assert.ok(x.done >= last - 1e-12, 'never goes back');
        last = x.done;
      }
      assert.ok(r.reports.length >= 20, `${r.reports.length} reports`);
      assert.ok(last >= 0.95, `last ${last}`);
      const half = (r.t0 + r.t1) / 2;
      shares.push(r.reports.filter((x) => x.at <= half).at(-1)?.done ?? 0);
    }
    // The share follows the time: at half the call's CPU time it is between 25 % and 75 % (a time left within a factor
    // of two), in the median of three runs, so one run slowed by a collection or a coarse clock tick does not decide.
    const at = shares.sort((p, q) => p - q)[1];
    assert.ok(at > 0.25 && at < 0.75, `share at half time ${at.toFixed(3)} (runs ${shares.map((v) => v.toFixed(3)).join(', ')})`);
  });

  it('a counted DFT reports its FFT stages', () => {
    const n = 1 << 18;
    const ds = dataset(n);
    const r = counted(() => analyzeDataset(ds, SIG, createDefaultSetup({ fs: 1e8, n, estimator: 'dft' })));
    const stages = r.reports.filter((x) => x.count?.unit === 'stages');
    // Auto's first pass (Kaiser β 30) and the spectrum, a real FFT each; one when Auto keeps the first pass (β 30).
    const ffts = r.value.conditions.kaiserBeta === 30 ? 1 : 2;
    assert.equal(stages.length, ffts * realFftStages(n));
    assert.ok(r.reports.at(-1)!.done >= 0.95);
  });
});
