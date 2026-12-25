// BL758: a formula's functions on a family of runs, whose X goes back at every run start, start anew at each run. Two
// ways to know the right answer: by hand on runs of a few samples, and each run opened alone (the formula on its samples
// only), which the family must equal. On the old code every function here but norm() carried one run into the next.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { SweepInfo } from '../waveforms/spiceSweep';
import type { PlotDataset } from './data/dataset';
import { detectTimeAxis } from './data/timeAxis';
import { evaluateCatalogFormula } from './worker/studioJobs';

type Run = [x: number[], y: number[]];
function dataset(runs: Run[]): PlotDataset {
  const x = Float64Array.from(runs.flatMap((r) => r[0]));
  let start = 0;
  const sweep: SweepInfo = { params: ['r'], from: 'log', runs: runs.map((r, k) => ({ start: (start += r[0].length) - r[0].length, count: r[0].length, label: `r=${k}`, values: [k] })) };
  return {
    id: 'd', name: 'd', runLabel: 'd', time: detectTimeAxis(x), xName: 'Time', xUnit: 's', warnings: [], precisionSetting: 'f64', precision: 'f64', maxError: 0, source: { format: 'csv' },
    channels: [{ id: 'v', name: 'v', unit: 'V', kind: 'analog', values: Float64Array.from(runs.flatMap((r) => r[1])), precision: 'f64' }], ...(runs.length > 1 ? { sweep } : {}),
  } as unknown as PlotDataset;
}
const run = (f: string, runs: Run[]) => {
  const d = dataset(runs);
  return [...evaluateCatalogFormula(f, [d], [], d)];
};

test('by hand: slopes, integrals, means, phase and lines of two short runs', () => {
  // Run 1: y = 2x on 0…3. Run 2: y = 100 + 5x on 0…2.
  const two: Run[] = [[[0, 1, 2, 3], [0, 2, 4, 6]], [[0, 1, 2], [100, 105, 110]]];
  assert.deepEqual(run('diff(v)', two), [2, 2, 2, 2, 5, 5, 5]);
  assert.deepEqual(run('integ(v)', two), [0, 1, 4, 9, 0, 102.5, 210]);
  // Three samples about each, fewer at a run's end.
  assert.deepEqual(run('movavg(v, 3)', two), [2, 2, 4, 5, 105, 105, 107.5]);
  assert.deepEqual(run('rms(v, 1)', two), [0, 2, 4, 6, 100, 105, 110]);
  run('detrend(v)', two).forEach((v, i) => assert.ok(Math.abs(v) < 1e-12, `detrend, row ${i + 1}: ${v}`));
  // A phase of 170, −170 is 170, 190; the next run's −170 is itself.
  assert.deepEqual(run('unwrap(v)', [[[1, 2], [170, -170]], [[1, 2, 3], [-170, 170, 160]]]), [170, 190, -170, -190, -200]);
  // Runs that follow each other in X are runs too: 1 s later, a run holds its first value before its start.
  assert.deepEqual(run('delay(v, 1)', [[[0, 1], [1, 2]], [[2, 3], [7, 8]]]), [1, 1, 7, 7]);
  // One common scale for the family: the runs keep their sizes beside each other.
  assert.deepEqual(run('norm(v)', [[[0, 1], [0, 5]], [[0, 1], [0, -10]]]), [0, 0.5, 0, -1]);
});

test('each run is what it is alone, at every size', () => {
  let seed = 11;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (const scale of [1e-15, 1, 1e9]) {
    const runs: Run[] = [60, 1, 4, 200, 37].map((n, k) => {
      const x = Array.from({ length: n }, (_, i) => (i + 0.4 * rnd()) * scale);
      return [x, x.map((v) => (k + 1) * 200 * Math.sin(v / scale / (3 + k)) + 40 * rnd())];
    });
    const fc = 0.05 / scale;
    const names = ['diff(v)', 'integ(v)', 'movavg(v, 9)', 'smooth(v)', 'rms(v, 15)', 'envelope(v)', 'detrend(v)', 'unwrap(v)', 'savgol(v, 7)', `lowpass(v, ${fc})`, `highpass(v, ${fc})`, `bandpass(v, ${fc}, ${3 * fc})`, `delay(v, ${2.5 * scale})`, `diff(lowpass(v, ${fc})) + 2 * movavg(v, 5)`];
    for (const f of names) assert.deepEqual(run(f, runs), runs.flatMap((r) => run(f, [r])), `${f} at ${scale}`);
  }
});
