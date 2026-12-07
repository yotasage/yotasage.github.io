// O2a: the edge and period counter (edges.ts) on generated signals with known edges, and the eye's unit interval
// taken from it. Edge times are the mid-level crossings of noiseless trapezoids; with noise σ on a ramp of slope s the
// interpolated crossing moves by about σ / s, so the times are checked within 5 σ / s.

import assert from 'node:assert/strict';
import test from 'node:test';
import { countEdges, edgesSl, eyeUiFit, eyeUiFromEdges, type EdgeThreshold } from './edges';
import type { Times } from './measurements';
import { JobQueue } from './worker/jobs';
import { setSliceStep } from './worker/sliced';

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(r: () => number): () => number {
  return () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
}

/** A 0..1 trapezoid: rising mid crossing at `off + kP`, falling at `off + kP + duty·P`, ramps of `rise`. */
function trapezoid(t: number, period: number, duty: number, rise: number, off: number): number {
  const u = ((((t - off) % period) + period) % period);
  const f = duty * period;
  if (u < rise / 2) return 0.5 + u / rise;
  if (u < f - rise / 2) return 1;
  if (u < f + rise / 2) return 0.5 - (u - f) / rise;
  if (u < period - rise / 2) return 0;
  return 0.5 + (u - period) / rise;
}

const P = 2000;
const RISE = 200;
const OFF = 500.37;
const N = 100 * P + 700;
const SIGMA = 0.01;

function square(duty = 0.5, sigma = SIGMA, seed = 7): { x: Float64Array; y: Float32Array; rises: number[]; falls: number[] } {
  const g = gauss(rng(seed));
  const x = new Float64Array(N);
  const y = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    x[i] = i;
    y[i] = trapezoid(i, P, duty, RISE, OFF) + sigma * g();
  }
  const rises: number[] = [];
  const falls: number[] = [];
  // Edges whose ramps lie wholly inside the record (the record starts and ends on a plateau).
  for (let k = 0; OFF + k * P + RISE / 2 < N; k++) {
    rises.push(OFF + k * P);
    const f = OFF + k * P + duty * P;
    if (f + RISE / 2 < N) falls.push(f);
  }
  return { x, y, rises, falls };
}

test('a noisy square wave counts exactly with hysteresis and over-counts without', () => {
  const { x, y, rises, falls } = square();
  const exact: EdgeThreshold[] = [{ kind: 'auto' }, { kind: 'schmitt', high: 0.7, low: 0.3 }, { kind: 'single', level: 0.5, margin: 0.2 }];
  for (const threshold of exact) {
    const r = countEdges(x, y, { threshold });
    assert.equal(r.rising, rises.length, `${threshold.kind}: rising`);
    assert.equal(r.falling, falls.length, `${threshold.kind}: falling`);
    assert.equal(r.periods, rises.length - 1);
    // Edge times within 5 σ / slope (slope 1 / RISE per sample).
    const tol = 5 * SIGMA * RISE;
    for (let k = 0; k < rises.length; k++) assert.ok(Math.abs(r.risingTimes[k] - rises[k]) < tol, `${threshold.kind}: rising ${k} at ${r.risingTimes[k]}, want ${rises[k]}`);
    for (let k = 0; k < falls.length; k++) assert.ok(Math.abs(r.fallingTimes[k] - falls[k]) < tol, `${threshold.kind}: falling ${k}`);
    assert.ok(r.period && Math.abs(r.period.mean - P) < 0.5 && Math.abs(r.period.median - P) < 10, `${threshold.kind}: period ${JSON.stringify(r.period)}`);
    assert.ok(r.period.sd < 10 && r.period.min > P - 20 && r.period.max < P + 20);
    assert.ok(r.frequency !== null && Math.abs(r.frequency * P - 1) < 1e-3);
    assert.ok(r.dutyCyclePct !== null && Math.abs(r.dutyCyclePct - 50) < 0.2, `${threshold.kind}: duty ${r.dutyCyclePct}`);
    assert.equal(r.timesCapped, false);
  }
  const auto = countEdges(x, y, { threshold: { kind: 'auto' } });
  const lv = auto.levels;
  assert.ok(lv && lv.p5 !== null && lv.p95 !== null);
  assert.ok(Math.abs(lv.mid - 0.5 * (lv.p5 + lv.p95)) < 1e-12 && Math.abs(lv.high - lv.low - 0.1 * (lv.p95 - lv.p5)) < 1e-12);
  const plain = countEdges(x, y, { threshold: { kind: 'single', level: 0.5, margin: 0 } });
  assert.ok(plain.rising > rises.length && plain.falling > falls.length, `margin 0: ${plain.rising} rising, ${plain.falling} falling (true ${rises.length}, ${falls.length})`);
});

test('a sine: one rising and one falling edge per period, the period exact', () => {
  const f = 50e3;
  const dt = 1 / 100e6;
  const n = 80_000; // 40 periods
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) y[i] = 0.3 + 1.2 * Math.sin(2 * Math.PI * f * i * dt + 1);
  const x: Times = { t0: 0, dt, off: 0, length: n };
  const r = countEdges(x, y, { threshold: { kind: 'auto' } });
  assert.ok(r.rising >= 39 && r.rising <= 40 && Math.abs(r.rising - r.falling) <= 1, `${r.rising} / ${r.falling}`);
  assert.ok(r.period && Math.abs(r.period.mean * f - 1) < 1e-6 && r.period.sd * f < 1e-6, JSON.stringify(r.period));
  assert.ok(r.dutyCyclePct !== null && Math.abs(r.dutyCyclePct - 50) < 0.01);
  // The first rising crossing of the mid level (≈ 0.3): 2π f t + 1 = 2π.
  assert.ok(Math.abs(r.risingTimes[0] - (2 * Math.PI - 1) / (2 * Math.PI * f)) < 1e-9, `${r.risingTimes[0]}`);
});

test('the duty cycle of a 30 % pulse', () => {
  const { x, y } = square(0.3, 0.005, 11);
  const r = countEdges(x, y, { threshold: { kind: 'schmitt', high: 0.6, low: 0.4 } });
  assert.ok(r.dutyCyclePct !== null && Math.abs(r.dutyCyclePct - 30) < 0.1, `${r.dutyCyclePct}`);
});

test('gaps reset the state; ranges count the edges inside them; the cap keeps the counts', () => {
  const { x, y, rises, falls } = square();
  const base = countEdges(x, y, { threshold: { kind: 'auto' } });
  // A gap inside a high plateau (u = 0.25 P of period 10): the counts stay, the period across it is dropped.
  const yg = y.slice();
  const g0 = Math.round(OFF + 10.2 * P);
  for (let i = g0; i < g0 + 100; i++) yg[i] = NaN;
  const gap = countEdges(x, yg, { threshold: { kind: 'auto' } });
  assert.equal(gap.rising, base.rising);
  assert.equal(gap.falling, base.falling);
  assert.equal(gap.periods, base.periods - 1);
  // A gap in the times does the same; one over a rising edge loses it (the state after the gap arms at high).
  const xg = x.slice();
  for (let i = g0; i < g0 + 100; i++) xg[i] = NaN;
  assert.equal(countEdges(xg, y, { threshold: { kind: 'auto' } }).periods, base.periods - 1);
  const ye = y.slice();
  const e0 = Math.round(OFF + 20 * P - 300);
  for (let i = e0; i < e0 + 600; i++) ye[i] = NaN;
  const lost = countEdges(x, ye, { threshold: { kind: 'auto' } });
  assert.equal(lost.rising, base.rising - 1);
  assert.equal(lost.periods, base.periods - 2);
  // A range from a high plateau to a high plateau: periods 3..7 (the first edge counted is a falling one).
  const xMin = OFF + 2.25 * P;
  const xMax = OFF + 7.25 * P;
  const inside = (t: number) => t > xMin && t < xMax;
  const uni: Times = { t0: 0, dt: 1, off: 0, length: N };
  for (const xs of [x, uni] as Times[]) {
    const r = countEdges(xs, y, { threshold: { kind: 'auto' }, xMin, xMax });
    assert.equal(r.rising, rises.filter(inside).length);
    assert.equal(r.falling, falls.filter(inside).length);
    assert.ok(r.fallingTimes[0] < r.risingTimes[0]);
    assert.ok(r.samples === Math.floor(xMax) - Math.ceil(xMin) + 1, `${r.samples} samples`);
  }
  const capped = countEdges(x, y, { threshold: { kind: 'auto' }, cap: 3 });
  assert.equal(capped.rising, base.rising);
  assert.equal(capped.risingTimes.length, 3);
  assert.equal(capped.fallingTimes.length, 3);
  assert.equal(capped.timesCapped, true);
  assert.deepEqual(Array.from(capped.risingTimes), Array.from(base.risingTimes.subarray(0, 3)));
  assert.deepEqual(capped.period, base.period);
});

test('constant, empty and all-NaN input: no edges, no throw', () => {
  const x = Float64Array.from({ length: 100 }, (_, i) => i);
  for (const threshold of [{ kind: 'auto' }, { kind: 'single', level: 0, margin: 0 }, { kind: 'schmitt', high: 1, low: -1 }] as EdgeThreshold[]) {
    const c = countEdges(x, new Float64Array(100).fill(0.25), { threshold });
    assert.equal(c.rising + c.falling + c.periods, 0);
    assert.equal(c.period, null);
    assert.equal(c.dutyCyclePct, null);
    const e = countEdges(new Float64Array(0), new Float64Array(0), { threshold });
    assert.equal(e.rising + e.falling, 0);
    assert.equal(e.firstTime, null);
    const nan = countEdges(x, new Float64Array(100).fill(NaN), { threshold });
    assert.equal(nan.rising + nan.falling + nan.samples, 0);
  }
  const c = countEdges(x, new Float64Array(100).fill(0.25), { threshold: { kind: 'auto' } });
  assert.deepEqual(c.levels, { low: 0.25, mid: 0.25, high: 0.25, p5: 0.25, p95: 0.25 });
  assert.equal(countEdges(new Float64Array(0), new Float64Array(0), { threshold: { kind: 'auto' } }).levels, null);
});

test('the eye UI from the measured period: aligned, half-period, and a UI that does not fit', () => {
  const f = 50e3;
  const T = 1 / f;
  const dt = 1 / 100e6;
  const n = 80_000;
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) y[i] = Math.sin(2 * Math.PI * f * i * dt + 1);
  const x: Times = { t0: 3e-6, dt, off: 0, length: n };
  const r = countEdges(x, y, { threshold: { kind: 'auto' } });
  const full = eyeUiFromEdges(r);
  assert.ok(full && Math.abs(full.uiPeriod / T - 1) < 1e-6 && full.uiSpan === 2);
  // The first rising edge sits at 0.5 UI of the fold that starts at the first sample plus the offset.
  const ph = (r.risingTimes[0] - (3e-6 + full.triggerOffset)) % (full.uiSpan * full.uiPeriod);
  assert.ok(Math.abs(ph - 0.5 * full.uiPeriod) < 1e-12, `phase ${ph}`);
  const fit = eyeUiFit([r.risingTimes], full.uiPeriod, full.triggerOffset, 3e-6);
  assert.ok(fit && fit.matches && fit.coherence > 0.999 && Math.abs(fit.meanPhase - 0.5 * full.uiPeriod) < 1e-9, JSON.stringify(fit));
  const off = eyeUiFit([r.risingTimes], 1.02 * full.uiPeriod, full.triggerOffset, 3e-6);
  assert.ok(off && !off.matches && off.coherence < 0.5, JSON.stringify(off));
  // Half period: span rounded down to an odd number, edges at phase 0, rising and falling at one phase.
  const half = eyeUiFromEdges(r, { half: true, uiSpan: 2 });
  assert.ok(half && Math.abs(half.uiPeriod / (T / 2) - 1) < 1e-6 && half.uiSpan === 1);
  const hf = eyeUiFit([r.risingTimes, r.fallingTimes], half.uiPeriod, half.triggerOffset, 3e-6);
  assert.ok(hf && hf.matches && hf.edges === r.rising + r.falling, JSON.stringify(hf));
  // Rising and falling together at the full period are half a UI apart: smeared.
  const both = eyeUiFit([r.risingTimes, r.fallingTimes], full.uiPeriod, full.triggerOffset, 3e-6);
  assert.ok(both && !both.matches);
  assert.equal(eyeUiFromEdges(countEdges(x, new Float64Array(n), { threshold: { kind: 'auto' } })), null);
  assert.equal(eyeUiFit([[]], T, 0, 0), null);
});

test('O2b: the job reports its share done, never going back, to 90 % or more, through JobQueue.onProgress', () => {
  const { x, y } = square();
  const was = setSliceStep(1024);
  try {
    for (const threshold of [{ kind: 'auto' }, { kind: 'schmitt', high: 0.7, low: 0.3 }] as EdgeThreshold[]) {
      // Every clock read advances 1 ms, so a slice runs about two steps.
      let clock = 0;
      const q = new JobQueue(() => (clock += 1), 6, 4, 3);
      const seen: number[] = [];
      q.onProgress = (job, done) => {
        assert.equal(job, 5);
        seen.push(done);
      };
      let result: unknown = null;
      q.start(5, null, edgesSl(x, y, { threshold }), (v) => (result = v), (e) => assert.fail(String(e)));
      for (let i = 0; i < 100_000 && result === null; i++) q.slice();
      assert.ok(result, `${threshold.kind}: finished`);
      assert.ok(seen.length >= 10, `${threshold.kind}: ${seen.length} reports`);
      for (let i = 1; i < seen.length; i++) assert.ok(seen[i] >= seen[i - 1], `${threshold.kind}: progress went back at ${i}`);
      assert.ok(seen[seen.length - 1] >= 0.9 && seen[seen.length - 1] <= 1, `${threshold.kind}: last ${seen[seen.length - 1]}`);
      assert.deepEqual((result as { rising: number }).rising, countEdges(x, y, { threshold }).rising);
    }
  } finally {
    setSliceStep(was);
  }
});
