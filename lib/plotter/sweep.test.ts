// N2a (docs/plotter/notes-N2a.md): the envelope of a family equals a brute-force min/max by its rule on random
// families (different X grids, descending runs, repeated X, non-finite samples, ranges, chosen runs, the evenly spaced
// grid), at tiny slice steps; the run table equals `computeWaveformMeasurements` run per run.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { SweepRun } from '../waveforms/spiceSweep';
import { computeWaveformMeasurements } from './measurements';
import { chosenRuns, envelopeSl, runSamples, runTimes, setEnvelopeWork, sweepTableSl } from './sweep';
import { setProgressSink, setSliceStep, type Sl } from './worker/sliced';

function drain<T>(g: Sl<T>): { value: T; steps: number } {
  let steps = 0;
  for (;;) {
    const s = g.next();
    if (s.done) return { value: s.value, steps };
    steps++;
  }
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0;
    s ^= s >>> 13;
    return (s >>> 0) / 4294967296;
  };
}

/** A random family: runs end to end with their own ascending (or descending) X grids. */
function family(r: () => number): { x: Float64Array; y: Float64Array; runs: SweepRun[] } {
  const nr = 1 + Math.floor(r() * 6);
  const xs: number[] = [];
  const ys: number[] = [];
  const runs: SweepRun[] = [];
  for (let k = 0; k < nr; k++) {
    const count = 1 + Math.floor(r() * 40);
    const start = xs.length;
    const a = r() * 3 - 1;
    const pts: number[] = [];
    let t = a;
    for (let i = 0; i < count; i++) {
      // Values on a shared grid across runs, and repeats; kept ascending (a run is monotonic in X).
      const v = r() < 0.5 ? Math.round(t * 4) / 4 : t;
      pts.push(Math.max(v, pts.length > 0 ? pts[pts.length - 1] : -Infinity));
      t += r() < 0.15 ? 0 : r() * 0.3;
    }
    if (r() < 0.25) pts.reverse();
    for (const p of pts) {
      xs.push(r() < 0.03 ? Number.NaN : p);
      ys.push(r() < 0.03 ? Number.NaN : Math.sin(p * (k + 1)) + k * 0.1 + r() * 0.01);
    }
    runs.push({ start, count, label: `run ${k + 1}`, values: [k] });
  }
  return { x: Float64Array.from(xs), y: Float64Array.from(ys), runs };
}

/** The rule, written plainly: every run's value(s) at every grid X by search from scratch. */
function brute(x: Float64Array, y: Float64Array, runs: SweepRun[], include: number[] | null, lo: number, hi: number, uniformCap: number | null) {
  const ids = chosenRuns(runs, include);
  const rs = ids
    .map((i) => {
      const r = runs[i];
      const px: number[] = [];
      const py: number[] = [];
      const idx = Array.from({ length: r.count }, (_, j) => r.start + j);
      const fx = idx.filter((i2) => Number.isFinite(x[i2]));
      if (fx.length > 0 && x[fx[fx.length - 1]] < x[fx[0]]) idx.reverse();
      for (const i2 of idx) if (Number.isFinite(x[i2]) && Number.isFinite(y[i2])) { px.push(x[i2]); py.push(y[i2]); }
      return { px, py };
    })
    .filter((q) => q.px.length > 0);
  let grid: number[];
  if (uniformCap === null) {
    grid = [...new Set(rs.flatMap((q) => q.px.filter((v) => v >= lo && v <= hi)))].sort((a, b) => a - b);
  } else {
    const inR = rs.flatMap((q) => q.px.filter((v) => v >= lo && v <= hi));
    const mn = Math.min(...inR);
    const mx = Math.max(...inR);
    grid = Array.from({ length: uniformCap }, (_, k) => (k === 0 ? mn : k === uniformCap - 1 ? mx : mn + ((mx - mn) * k) / (uniformCap - 1)));
  }
  return grid.map((g) => {
    let mn = Infinity;
    let mx = -Infinity;
    let cnt = 0;
    for (const { px, py } of rs) {
      if (!(g >= px[0] && g <= px[px.length - 1])) continue;
      const eq = px.map((v, i) => (v === g ? py[i] : null)).filter((v): v is number => v !== null);
      if (eq.length > 0) for (const v of eq) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
      else {
        const j = px.findIndex((v) => v > g);
        const v = py[j - 1] + ((py[j] - py[j - 1]) * (g - px[j - 1])) / (px[j] - px[j - 1]);
        mn = Math.min(mn, v);
        mx = Math.max(mx, v);
      }
      cnt++;
    }
    return { g, mn, mx, cnt };
  });
}

test('N2a: the envelope equals a brute-force min/max on random families', () => {
  const was = setSliceStep(3);
  const sink = setProgressSink(null);
  try {
    const r = rng(221);
    for (let c = 0; c < 400; c++) {
      const { x, y, runs } = family(r);
      const include = r() < 0.3 ? runs.map((_, i) => i).filter(() => r() < 0.6).concat([99, -1]) : null;
      const lo = r() < 0.4 ? r() * 2 - 1 : -Infinity;
      const hi = r() < 0.4 ? lo + r() * 3 : Infinity;
      const uniform = r() < 0.2;
      const prevWork = setEnvelopeWork(uniform ? 7 : 50_000_000);
      try {
        const { value: env } = drain(envelopeSl(x, y, runs, include, lo === -Infinity ? undefined : lo, hi === Infinity ? undefined : hi));
        const ids = chosenRuns(runs, include);
        const R = ids.filter((i) => {
          const q = runs[i];
          for (let j = q.start; j < q.start + q.count; j++) if (Number.isFinite(x[j]) && Number.isFinite(y[j])) return true;
          return false;
        }).length;
        const exp = brute(x, y, runs, include, lo, hi, env.uniform ? Math.max(2, Math.floor(7 / Math.max(1, R))) : null);
        if (env.uniform && exp.length > 0 && !Number.isFinite(exp[0].g)) continue; // nothing in range
        assert.equal(env.x.length, exp.length, `case ${c} length`);
        exp.forEach((e, i) => {
          assert.ok(env.x[i] === e.g, `case ${c} x ${i}`); // -0 and 0 are one grid X
          assert.equal(env.count[i], e.cnt, `case ${c} count ${i}`);
          if (e.cnt > 0) {
            assert.ok(Math.abs(env.min[i] - e.mn) <= 1e-12 * (1 + Math.abs(e.mn)), `case ${c} min ${i}: ${env.min[i]} vs ${e.mn}`);
            assert.ok(Math.abs(env.max[i] - e.mx) <= 1e-12 * (1 + Math.abs(e.mx)), `case ${c} max ${i}`);
            assert.ok(env.min[i] <= env.max[i]);
          }
        });
      } finally {
        setEnvelopeWork(prevWork);
      }
    }
  } finally {
    setSliceStep(was);
    setProgressSink(sink);
  }
});

test('N2a: the envelope of runs on one grid is the sample-wise min and max, and it reports progress', () => {
  const n = 500;
  const runs: SweepRun[] = [0, 1, 2, 3].map((k) => ({ start: k * n, count: n, label: `R${k}`, values: [k] }));
  const x = new Float64Array(4 * n);
  const y = new Float64Array(4 * n);
  for (let k = 0; k < 4; k++) for (let i = 0; i < n; i++) { x[k * n + i] = i * 1e-6; y[k * n + i] = 1 - Math.exp(-i / (20 * (k + 1))); }
  const shares: number[] = [];
  const was = setSliceStep(64);
  const sink = setProgressSink((f) => shares.push(f));
  try {
    const { value: env, steps } = drain(envelopeSl(x, y, runs));
    assert.ok(steps > 10);
    assert.equal(env.x.length, n);
    for (let i = 0; i < n; i++) {
      assert.equal(env.max[i], y[i]);
      assert.equal(env.min[i], y[3 * n + i]);
      assert.equal(env.count[i], 4);
    }
    assert.ok(shares.length > 5 && shares.every((f, i) => i === 0 || f >= shares[i - 1] - 1e-12), 'progress rises');
  } finally {
    setSliceStep(was);
    setProgressSink(sink);
  }
});

test('N2a: the run table equals computeWaveformMeasurements run per run', () => {
  const was = setSliceStep(17);
  try {
    const r = rng(7);
    for (let c = 0; c < 40; c++) {
      const runs: SweepRun[] = [];
      const xs: number[] = [];
      const ys: number[] = [];
      const nr = 1 + Math.floor(r() * 5);
      for (let k = 0; k < nr; k++) {
        const count = 3 + Math.floor(r() * 400);
        runs.push({ start: xs.length, count, label: `R=${k}k`, values: [k * 1000, r()] });
        const tau = 5 + r() * 40;
        let t = 0;
        for (let i = 0; i < count; i++) {
          xs.push(t);
          ys.push((Math.floor(i / 100) % 2 === 0 ? 1 - Math.exp(-(i % 100) / tau) : Math.exp(-(i % 100) / tau)) + 0.01 * Math.sin(i));
          t += 1e-6 * (0.5 + r());
        }
      }
      const x = Float64Array.from(xs);
      const yf = r() < 0.5 ? Float32Array.from(ys) : Float64Array.from(ys);
      const lo = r() < 0.3 ? 2e-5 : undefined;
      const hi = r() < 0.3 ? 2e-4 : undefined;
      const include = r() < 0.3 ? [nr - 1, 0] : null;
      const { value: rows } = drain(sweepTableSl(x, yf, runs, include, lo, hi));
      const ids = chosenRuns(runs, include);
      assert.equal(rows.length, ids.length);
      rows.forEach((row, i) => {
        const run = runs[ids[i]];
        assert.equal(row.run, ids[i]);
        assert.equal(row.label, run.label);
        assert.deepEqual(row.values, run.values);
        assert.deepEqual(row.m, computeWaveformMeasurements(runTimes(x, run), runSamples(yf, run), lo, hi), `case ${c} run ${i}`);
      });
    }
  } finally {
    setSliceStep(was);
  }
});

test('N2a: a uniform axis is cut per run without a copy', () => {
  const run: SweepRun = { start: 10, count: 5, label: '', values: [] };
  const t = runTimes({ t0: 1, dt: 0.5, off: 0.25, length: 100 }, run);
  assert.ok(!(t instanceof Float64Array));
  assert.equal((t as { t0: number }).t0, 6);
  assert.equal(t.length, 5);
});
