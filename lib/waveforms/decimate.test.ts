// O1d-1: decimation with an anti-alias filter (lib/waveforms/decimate.ts). A tone in the passband keeps its amplitude
// within 0.1 dB; a tone above the new Nyquist frequency is ≥ 60 dB down after decimation (no alias); DC passes
// exactly; factor 1 is the identity; plans, stages and slices.
import assert from 'node:assert/strict';
import test from 'node:test';
import { chainResponseDb, decimate, decimateSteps, decimationPlan, kaiserLowpass, smoothAtLeast, MACS_PER_SLICE } from './decimate';

/** The amplitude of the tone at `f` cycles per sample in `y` (least squares on sin and cos, the middle 80 %). */
function toneAmp(y: Float64Array, f: number): number {
  const a = Math.floor(y.length * 0.1);
  const b = Math.ceil(y.length * 0.9);
  let ss = 0;
  let cc = 0;
  let sc = 0;
  let ys = 0;
  let yc = 0;
  for (let i = a; i < b; i++) {
    const s = Math.sin(2 * Math.PI * f * i);
    const c = Math.cos(2 * Math.PI * f * i);
    ss += s * s;
    cc += c * c;
    sc += s * c;
    ys += y[i] * s;
    yc += y[i] * c;
  }
  const det = ss * cc - sc * sc;
  const ka = (ys * cc - yc * sc) / det;
  const kb = (yc * ss - ys * sc) / det;
  return Math.hypot(ka, kb);
}

const tone = (n: number, f: number, amp = 1) => Float64Array.from({ length: n }, (_, i) => amp * Math.sin(2 * Math.PI * f * i + 0.3));
const db = (x: number) => 20 * Math.log10(x);

test('plans: the smallest 7-smooth factor, stages largest first and the smallest last, the samples left', () => {
  assert.equal(smoothAtLeast(152.6), 160);
  assert.equal(smoothAtLeast(151), 160);
  assert.equal(smoothAtLeast(7), 7);
  assert.equal(smoothAtLeast(11), 12);
  assert.deepEqual(decimationPlan(1000, null), { factor: 1, stages: [], out: 1000 });
  assert.deepEqual(decimationPlan(1000, 2000), { factor: 1, stages: [], out: 1000 });
  const p = decimationPlan(10_000_000, 65_536);
  assert.equal(p.factor, 160);
  assert.deepEqual(p.stages, [5, 2, 2, 2, 2, 2]);
  assert.equal(p.out, 62_500);
  assert.ok(p.out <= 65_536);
  assert.deepEqual(decimationPlan(100, 1).factor, smoothAtLeast(100 / 16));
});

test('factor 1 is the identity; DC passes exactly to the ends', () => {
  const x = Float32Array.from({ length: 1000 }, (_, i) => Math.sin(i) * 3);
  const y = decimate(x, decimationPlan(1000, null));
  assert.ok(y.every((v, i) => v === x[i]));
  const dc = new Float64Array(100_000).fill(2.5);
  for (const target of [50_000, 6_000, 777]) {
    const out = decimate(dc, decimationPlan(dc.length, target));
    assert.ok(out.length <= target);
    for (const v of out) assert.ok(Math.abs(v - 2.5) < 1e-12, `${target}: ${v}`);
  }
  // The taps of one filter sum to 1.
  const h = kaiserLowpass(0.04, 0.05);
  assert.ok(Math.abs(h.reduce((a, b) => a + b, 0) - 1) < 1e-12);
});

test('a tone in the passband keeps its amplitude within 0.1 dB; one above the new Nyquist is ≥ 60 dB down (no alias)', () => {
  const n = 400_000;
  for (const target of [40_000, 6_250, 2_000]) {
    const plan = decimationPlan(n, target);
    const k = plan.factor;
    const nu = 1 / (2 * k); // the new Nyquist, in cycles per input sample
    // Passband: 0.1, 0.5 and 0.8 of the new Nyquist.
    for (const frac of [0.1, 0.5, 0.8]) {
      const f = frac * nu;
      const y = decimate(tone(n, f), plan);
      const g = db(toneAmp(y, f * k));
      assert.ok(Math.abs(g) < 0.1, `×${k}: tone at ${frac} × Nyquist: ${g.toFixed(4)} dB`);
    }
    // Stopband: tones above the new Nyquist (just above, and far above) leave nothing at their alias.
    for (const frac of [1.02, 1.3, 2.7, 9.1]) {
      const f = frac * nu;
      if (f >= 0.5) continue;
      const y = decimate(tone(n, f), plan);
      // Where the tone folds to in the output (cycles per output sample).
      let fa = (f * k) % 1;
      if (fa > 0.5) fa = 1 - fa;
      const g = db(toneAmp(y, fa) + 1e-300);
      assert.ok(g <= -60, `×${k}: tone at ${frac} × Nyquist aliases at ${g.toFixed(1)} dB`);
    }
    assert.ok(Math.abs(chainResponseDb(plan, 0.5 * nu)) < 0.1);
  }
});

test('slices stay under MACS_PER_SLICE multiply-adds and give the same samples as one run', () => {
  const x = tone(1_000_000, 0.001);
  const plan = decimationPlan(x.length, 10_000);
  const g = decimateSteps(x, plan);
  let slices = 0;
  let r = g.next();
  while (!r.done) {
    slices++;
    r = g.next();
  }
  const whole = decimate(x, plan);
  assert.equal(r.value.length, whole.length);
  assert.ok(r.value.every((v, i) => v === whole[i]));
  assert.ok(slices >= Math.floor((x.length * 4) / MACS_PER_SLICE), `${slices} slices`);
});
