// Step L2 of docs/inl-dnl/milestones.md: the edge-aligned settling profile and the suggested trims (research-steps.md §4).
import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultSelection, selectionMask } from './selection';
import { settlingProfile, type SettlingSpan } from './settling';
import { detectSteps } from './steps';
import { ownerPairSpec, rng, synthLog, synthPair, synthView } from './synth';

test('an exponential edge: τ and the settling time to 0.1 LSB within 20 % of the truth', () => {
  // 10 ms readings, τ = 80 ms (8 readings), 1 mV steps, 2 µV noise.
  const s = synthLog({
    name: 'T', seed: 9, startMs: Date.UTC(2026, 11, 1), intervalMs: 10, noise: { whiteV: 2e-6, ppm: 0, flickerV: 0 }, settleTauS: 0.08, edgePhase: 0.5,
    dac: { codes: 32, zeroV: 0, lsbV: 1e-3, randomLsb: 0.02, seed: 10 }, steps: [{ kind: 'run', dir: 1, dwell: 400 }, { kind: 'run', dir: -1, dwell: 400 }],
  });
  const view = synthView(s.truth);
  const r = detectSteps(view, selectionMask(view, defaultSelection()));
  const st = r.settling;
  const want = 0.08 * Math.log(1 / 0.1);
  assert.ok(st.tauReadings !== null && Math.abs(st.tauReadings - 8) < 0.8, `τ ${st.tauReadings} readings`);
  assert.ok(st.settleS !== null && Math.abs(st.settleS - want) <= 0.2 * want, `${st.settleS} s against ${want} s`);
  // The z rule waits until the edge is within the noise (2 µV of 1 mV: about τ·ln(500) ≈ 50 readings), so it sets the trim.
  assert.ok(st.leadRule > 40 && st.leadRule < 70, `rule ${st.leadRule}`);
  assert.equal(r.resolved.leadTrim, Math.max(st.leadRule, Math.ceil(st.settleReadings ?? 0)));
  // The normalised response starts near e^(−0.5/8) and falls.
  assert.ok(st.lead.median[0] > 0.8 && st.lead.median[0] < 1 && st.lead.median[16] < 0.15, `${st.lead.median[0]} ${st.lead.median[16]}`);
  assert.ok(st.lead.p10[4] <= st.lead.median[4] && st.lead.median[4] <= st.lead.p90[4]);
});

test('readings that settle within one reading: no exponential, one reading trimmed for the transitional ones', () => {
  const { p } = synthPair(ownerPairSpec({ codes: 16, dwell: 200, runs: 3, filesPerLog: 1 }));
  const view = synthView(p.truth);
  const r = detectSteps(view, selectionMask(view, defaultSelection()));
  assert.equal(r.settling.tauReadings, null);
  assert.equal(r.settling.settleS, null);
  assert.equal(r.resolved.leadTrim, 1, 'transitional first readings at 10 % of the edges');
  assert.ok(r.settling.lead.outside[0] > 0.05 && r.settling.lead.outside[1] < 0.03);
});

test('settlingProfile on hand-made spans: drift is followed, quiet visits are not over-trimmed', () => {
  const n = 40 * 300;
  const x = new Float64Array(n);
  const r = rng(21);
  const spans: SettlingSpan[] = [];
  for (let v = 0; v < 40; v++) {
    const level = (v % 2) * 1e-3;
    for (let j = 0; j < 300; j++) {
      const i = v * 300 + j;
      // 1 µV noise and a drift of 20 µV over the visit (20 σ): the line through the middle follows it.
      x[i] = level + 20e-6 * (j / 300) + 1e-6 * Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
    }
    spans.push({ start: v * 300, end: v * 300 + 300, stepIn: v ? (v % 2 ? 1e-3 : -1e-3) : NaN, stepOut: v < 39 ? (v % 2 ? -1e-3 : 1e-3) : NaN });
  }
  const st = settlingProfile(x, spans, { intervalMs: 1000 });
  assert.equal(st.J, 150);
  assert.equal(st.lead.visits, 39);
  assert.equal(st.trail.visits, 39);
  assert.equal(st.leadTrim, 0);
  assert.equal(st.trailTrim, 0);
  assert.equal(st.tauReadings, null);
});
