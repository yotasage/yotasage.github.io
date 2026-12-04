// Step P2a of docs/plotter/milestones.md: time axes, uniform detection, the precision setting, the conversion of a
// reader's WaveformDataset and the readers' memory cap (lib/plotter/data/, lib/waveforms/limits.ts).
import assert from 'node:assert/strict';
import test from 'node:test';
import { parseDelimitedText } from '../../waveforms/loaders';
import {
  arrayBytes,
  checkValues,
  setReaderPrecision,
  WAVEFORM_LIMITS,
  WaveformLimitError,
  waveformLimits,
  withWaveformLimits,
} from '../../waveforms/limits';
import type { WaveformDataset } from '../../waveforms/types';
import { analogPrecision, datasetBytes, datasetTransferables, fromWaveformDataset, toWaveformDataset } from './dataset';
import {
  getPrecisionSetting,
  PRECISION_STORAGE_KEY,
  resolvePrecision,
  setPrecisionSetting,
  toPrecision,
} from './precision';
import {
  axisRange,
  axisTimes,
  detectTimeAxis,
  indexWindow,
  lowerBound,
  measureSpacing,
  nearestIndex,
  timeAt,
  upperBound,
  type TimeAxis,
} from './timeAxis';

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const filled = (n: number, f: (i: number) => number) => Float64Array.from({ length: n }, (_, i) => f(i));

test('uniform detection: evenly sampled axes are uniform, jittered, unsorted and broken ones are not', () => {
  const u = detectTimeAxis(filled(1000, (i) => -5e-4 + i * 1e-6));
  assert.equal(u.kind, 'uniform');
  if (u.kind === 'uniform') {
    assert.equal(u.n, 1000);
    assert.ok(Math.abs(u.dt - 1e-6) < 1e-18 && u.maxError < 1e-15);
  }
  // Time stored as float32 (a scope's float32 time column): quantisation stays far below 1 % of a step.
  assert.equal(detectTimeAxis(Float64Array.from(new Float32Array(filled(1000, (i) => i * 1e-6)))).kind, 'uniform');
  // Text times with 9 significant digits on 1e5 samples.
  assert.equal(detectTimeAxis(filled(100_000, (i) => Number((i * 1e-8).toPrecision(9)))).kind, 'uniform');
  // ±5 % jitter around the grid (a SPICE-like transient), a single late sample, a time going back, NaN.
  const r = rng(3);
  assert.equal(detectTimeAxis(filled(1000, (i) => (i + 0.1 * (r() - 0.5)) * 1e-9)).kind, 'samples');
  const late = filled(1000, (i) => i);
  late[500] += 0.02;
  assert.equal(detectTimeAxis(late).kind, 'samples');
  const back = filled(10, (i) => (i === 5 ? 3 : i));
  const b = detectTimeAxis(back);
  assert.ok(b.kind === 'samples' && !b.ascending);
  const nan = filled(10, (i) => (i === 4 ? NaN : i));
  const c = detectTimeAxis(nan);
  assert.ok(c.kind === 'samples' && !c.ascending);
  // Too short for a step; descending; constant.
  assert.equal(detectTimeAxis(new Float64Array([1])).kind, 'samples');
  assert.equal(detectTimeAxis(new Float64Array(0)).kind, 'samples');
  assert.equal(detectTimeAxis(filled(10, (i) => -i)).kind, 'samples');
  assert.equal(detectTimeAxis(filled(10, () => 2)).kind, 'samples');
  // The tolerance is a parameter: the 0.02 step error passes at 5 %.
  assert.equal(detectTimeAxis(late, 0.05).kind, 'uniform');
  // A sampled axis shares the input, not a copy.
  const s = detectTimeAxis(late);
  assert.ok(s.kind === 'samples' && s.values === late);
  const m = measureSpacing(late);
  assert.ok(m.ascending && m.finite && Math.abs(m.maxErrorSteps - 0.02) < 1e-9 && Math.abs(m.maxStepDeviation - 0.02) < 1e-9);
});

function bruteLower(axis: TimeAxis, n: number, t: number, strict: boolean): number {
  for (let i = 0; i < n; i++) if (strict ? timeAt(axis, i) > t : timeAt(axis, i) >= t) return i;
  return n;
}
function bruteNearest(axis: TimeAxis, n: number, t: number): number {
  let best = -1;
  let d = Infinity;
  for (let i = 0; i < n; i++) {
    const e = Math.abs(timeAt(axis, i) - t);
    if (e < d) {
      d = e;
      best = i;
    }
  }
  return best;
}

test('index lookup equals a brute-force scan on 3000 random queries per axis kind', () => {
  const r = rng(11);
  const n = 997;
  const axes: TimeAxis[] = [
    { kind: 'uniform', t0: -1.25e-3, dt: 3.3e-7, n, maxError: 0 },
    { kind: 'uniform', t0: 1e9, dt: 0.1, n, maxError: 0 },
  ];
  let acc = 0;
  const asc = filled(n, () => (acc += 0.1 + r()));
  axes.push(detectTimeAxis(asc));
  axes.push({ kind: 'samples', values: filled(n, () => r() * 100), ascending: false });
  assert.equal(axes[2].kind, 'samples');
  for (const axis of axes) {
    const { min, max } = axisRange(axis);
    const span = max - min;
    for (let q = 0; q < 3000; q++) {
      // Queries inside, outside, and exactly on samples.
      const t = q % 3 === 0 ? timeAt(axis, Math.floor(r() * n)) : min - 0.1 * span + r() * 1.2 * span;
      assert.equal(lowerBound(axis, t), bruteLower(axis, n, t, false));
      assert.equal(upperBound(axis, t), bruteLower(axis, n, t, true));
      assert.equal(nearestIndex(axis, t), bruteNearest(axis, n, t));
      const t2 = t + r() * 0.2 * span;
      const pad = q % 2;
      const w = indexWindow(axis, t, t2, pad);
      if (axis.kind === 'samples' && !axis.ascending) {
        assert.deepEqual(w, { start: 0, end: n });
      } else {
        let start = bruteLower(axis, n, t, false);
        let end = bruteLower(axis, n, t2, true);
        start = Math.max(0, start - pad);
        end = Math.min(n, end + pad);
        assert.deepEqual(w, { start, end }, `window ${t}..${t2}`);
        for (let i = w.start + pad; i < w.end - pad; i++) assert.ok(timeAt(axis, i) >= t && timeAt(axis, i) <= t2);
      }
    }
  }
  assert.equal(nearestIndex({ kind: 'uniform', t0: 0, dt: 1, n: 0, maxError: 0 }, 1), -1);
  assert.equal(lowerBound(axes[0], NaN), n);
  assert.deepEqual(axisTimes({ kind: 'uniform', t0: 1, dt: 0.5, n: 3, maxError: 0 }), new Float64Array([1, 1.5, 2]));
});

test('precision setting: Auto switches above 20M samples, the setting is kept in localStorage when there is one', () => {
  assert.equal(resolvePrecision('auto', 20_000_000), 'f64');
  assert.equal(resolvePrecision('auto', 20_000_001), 'f32');
  assert.equal(resolvePrecision('f64', 1e9), 'f64');
  assert.equal(resolvePrecision('f32', 10), 'f32');
  const g = globalThis as { localStorage?: unknown };
  const before = g.localStorage;
  try {
    delete g.localStorage;
    assert.equal(getPrecisionSetting(), 'auto');
    assert.equal(setPrecisionSetting('f32'), false);
    const store = new Map<string, string>();
    g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    assert.equal(setPrecisionSetting('f32'), true);
    assert.equal(store.get(PRECISION_STORAGE_KEY), 'f32');
    assert.equal(getPrecisionSetting(), 'f32');
    store.set(PRECISION_STORAGE_KEY, 'f16');
    assert.equal(getPrecisionSetting(), 'auto');
    g.localStorage = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('quota'); } };
    assert.equal(getPrecisionSetting(), 'auto');
    assert.equal(setPrecisionSetting('f64'), false);
  } finally {
    if (before === undefined) delete g.localStorage;
    else g.localStorage = before;
  }
  const a = new Float64Array([1, 0.1]);
  assert.equal(toPrecision(a, 'f64'), a);
  const f = toPrecision(a, 'f32');
  assert.ok(f instanceof Float32Array && f[1] === Math.fround(0.1));
});

function sample(n: number, uniform: boolean): WaveformDataset {
  const r = rng(5);
  const x = filled(n, (i) => (uniform ? i * 1e-6 : (i + 0.4 * r()) * 1e-6));
  return {
    id: 'd', name: 'd', runLabel: 'd', format: 'csv', x, xName: 'time', xUnit: 's', sampleRateHz: 1e6,
    channels: [
      { id: 'a', name: 'a', unit: 'V', kind: 'analog', values: filled(n, (i) => Math.sin(i / 7)) },
      { id: 'b', name: 'b', unit: 'V', kind: 'analog', values: filled(n, (i) => i * 0.001) },
      { id: 'q', name: 'q', unit: 'bit', kind: 'digital', values: filled(n, (i) => (i >> 4) & 1), digital: { times: new Float64Array([0, 1e-5]), values: ['0', '1'], width: 1, scope: 'tb', radix: 'bin' } },
    ],
    warnings: ['w'],
  };
}

test('conversion: uniform axes drop X, each precision gives its array types and bytes, the input stays as it was', () => {
  const n = 10_000;
  const ds = sample(n, true);
  const x0 = ds.x;
  const p64 = fromWaveformDataset(ds, { precision: 'f64', filename: 'a.csv', bytes: 123 });
  assert.equal(p64.time.kind, 'uniform');
  assert.equal(p64.precision, 'f64');
  assert.equal(p64.channels[0].values, ds.channels[0].values); // shared, not copied
  assert.deepEqual(datasetBytes(p64), { time: 0, values: 3 * 8 * n, digital: 16, total: 3 * 8 * n + 16 });
  assert.deepEqual(p64.source, { format: 'csv', filename: 'a.csv', bytes: 123 });
  const p32 = fromWaveformDataset(ds, { precision: 'f32' });
  assert.equal(analogPrecision(p32), 'f32');
  assert.ok(p32.channels[0].values instanceof Float32Array && p32.channels[2].values instanceof Float64Array);
  assert.equal(p32.channels[2].precision, 'f64');
  assert.equal(datasetBytes(p32).values, 2 * 4 * n + 8 * n);
  assert.equal(fromWaveformDataset(ds).precision, 'f64'); // auto, 10k samples
  assert.equal(ds.x, x0);
  assert.ok(ds.channels[0].values instanceof Float64Array);
  // Non-uniform time stays float64 samples, also at 32-bit.
  const nu = fromWaveformDataset(sample(n, false), { precision: 'f32' });
  assert.ok(nu.time.kind === 'samples' && nu.time.values instanceof Float64Array && nu.time.ascending);
  assert.equal(datasetBytes(nu).time, 8 * n);
  // Transferables: every distinct buffer once.
  assert.equal(datasetTransferables(nu).length, 1 + 3 + 1);
  assert.equal(datasetTransferables(p64).length, 3 + 1);
  // Back to a WaveformDataset: reconstructed times, widened values.
  const back = toWaveformDataset(p32);
  assert.equal(back.x.length, n);
  assert.ok(Math.abs(back.x[n - 1] - ds.x[n - 1]) < 1e-15);
  assert.ok(back.channels[1].values instanceof Float64Array && back.channels[1].values[3] === Math.fround(0.003));
  assert.equal(back.channels[2].digital, ds.channels[2].digital);
});

test('reader cap: a byte budget at the precision in force instead of a fixed count of rows and numbers', async () => {
  assert.equal(WAVEFORM_LIMITS.maxArrayBytes, 1.5 * 2 ** 30);
  assert.equal(WAVEFORM_LIMITS.precision, 'f64');
  assert.equal(arrayBytes(10, 5, 'f64'), 10 * 5 * 8);
  assert.equal(arrayBytes(10, 5, 'f32'), 10 * (8 + 4 * 4));
  assert.equal(arrayBytes(30_000_000, 5, 'auto'), 30_000_000 * (8 + 4 * 4));
  // 10M × 4 channels plus X: 400 MB at 64-bit; 100M × 2 + X does not fit at 64-bit, fits at 32-bit.
  checkValues(10_000_000, 5);
  assert.throws(() => checkValues(100_000_000, 3), (e: unknown) => e instanceof WaveformLimitError && e.code === 'values' && /numbers in all/.test(e.message));
  await withWaveformLimits({ precision: 'f32' }, () => checkValues(100_000_000, 3));
  await withWaveformLimits({ precision: 'auto' }, () => checkValues(100_000_000, 3));
  assert.equal(setReaderPrecision('f32'), 'f64');
  try {
    checkValues(100_000_000, 3);
  } finally {
    setReaderPrecision('f64');
  }
  assert.equal(waveformLimits().precision, 'f64');
  const csv = (rows: number, cols: number) => Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => r + c).join(',')).join('\n');
  await withWaveformLimits({ maxArrayBytes: 100 * 3 * 8 }, async () => {
    assert.equal(parseDelimitedText(csv(100, 3), 'a.csv').x.length, 100);
    assert.throws(() => parseDelimitedText(csv(101, 3), 'a.csv'), (e: unknown) => e instanceof WaveformLimitError && e.code === 'values');
  });
  // The same budget holds more rows when the values are stored at 32-bit.
  await withWaveformLimits({ maxArrayBytes: 100 * 3 * 8, precision: 'f32' }, async () => {
    assert.equal(parseDelimitedText(csv(150, 3), 'a.csv').x.length, 150);
  });
});
