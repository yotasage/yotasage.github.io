// Step K2 of docs/inl-dnl/backlog-sweep.md: the settling trims per band of visit lengths (BL518) and the long-dwell
// rule's bar under a visit's own σ (BL519), on the synthetic logs of notes-A3-steps.md "Step S4".
import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultSelection, selectionMask } from './selection';
import { tBar } from './settling';
import { lengthBands, MIN_BAND, trimsAt } from './settlingBands';
import { detectSteps } from './steps';
import { synthLog, synthView, type SynthStep } from './synth';
import { VISIT_CUT, type Visit, type VisitEdit } from './types';
import { applyVisitEdits } from './visitEdits';

/** As the owner's A3/B3: 64 codes of 96 mV read every 200 ms, 0.1 mV of white noise, three edges in four inside a reading. */
function log(seed: number, steps: SynthStep[]) {
  const s = synthLog({
    name: 'K', seed, startMs: Date.UTC(2026, 11, 1), intervalMs: 200, settleTauS: 0.001, transitional: 0.75,
    noise: { whiteV: 1e-4, ppm: 0, flickerV: 0 }, dac: { codes: 64, zeroV: 0, lsbV: 0.096, randomLsb: 0.05, seed: 6 }, steps,
  });
  const view = synthView(s.truth);
  const mask = selectionMask(view, defaultSelection());
  return { view, mask, r: detectSteps(view, mask) };
}
const runs = (n: number, dwell: number, alternate = false): SynthStep[] => Array.from({ length: n }, (_, k) => ({ kind: 'run', dir: alternate && k % 2 ? 1 : -1, dwell }));
const whole = (vs: Visit[]) => vs.filter((v) => !(v.quality & VISIT_CUT));

test('tBar: the t quantile of a two-sided 0.27 % within 1 % from ν = 4 (scipy 1.11)', () => {
  for (const [nu, t] of [[4, 6.6202], [6, 4.9041], [8, 4.2766], [14, 3.6358], [58, 3.1346], [200, 3.0379]]) {
    assert.ok(Math.abs(tBar(nu) / t - 1) < (nu >= 8 ? 1e-3 : 1e-2), `ν ${nu}: ${tBar(nu)} against ${t}`);
  }
  assert.equal(tBar(2), tBar(4));
});

test('lengthBands: one band for a dwell of 5 with its 4s, 6s and a few merged codes; two for 5 and 120', () => {
  const span = (len: number) => ({ start: 0, end: len, stepIn: 1, stepOut: 1 });
  const a3 = [...Array(200).fill(5), ...Array(20).fill(4), ...Array(20).fill(6), ...Array(MIN_BAND - 1).fill(10)].map(span);
  assert.deepEqual(lengthBands(a3), [0]);
  // A fast run of 41 visits of 10 among 103 of 1350 (as the owner's A0) is a band of its own; 31 would not be.
  assert.deepEqual(lengthBands([...Array(41).fill(10), ...Array(103).fill(1350)].map(span)), [0, 117]);
  assert.deepEqual(lengthBands([...Array(31).fill(10), ...Array(103).fill(1350)].map(span)), [0]);
  // Medians within a factor of 3 join; cut visits (no edge on one side) do not make a band.
  assert.deepEqual(lengthBands([...Array(100).fill(5), ...Array(100).fill(12)].map(span)), [0]);
  assert.deepEqual(lengthBands([...Array(100).fill(5), ...Array(100).fill(120).map((L) => ({ ...span(L), stepOut: NaN }))].map((s) => (typeof s === 'number' ? span(s) : s))), [0]);
  const t = { leadTrim: 1, trailTrim: 1, bands: [{ from: 0, medianLen: 5, visits: 9, lead: 1, trail: 0 }, { from: 25, medianLen: 120, visits: 9, lead: 2, trail: 1 }] };
  assert.deepEqual([trimsAt(t, 5), trimsAt(t, 24), trimsAt(t, 25), trimsAt({ leadTrim: 3, trailTrim: 2 }, 5)], [[1, 0], [1, 0], [2, 1], [3, 2]]);
});

test('BL518: 5 readings a code for 4 runs and 120 for 6, in either order: each band its trims, every short visit keeps 4 of 4', () => {
  for (const order of ['short first', 'long first']) {
    const steps = order === 'short first' ? [...runs(4, 5), ...runs(6, 120, true)] : [...runs(6, 120, true), ...runs(4, 5)];
    const { r } = log(5, steps);
    const bands = r.resolved.bands;
    assert.ok(bands && bands.length === 2, `${order}: bands ${JSON.stringify(bands)}`);
    assert.deepEqual(bands.map((b) => [b.medianLen, b.lead, b.trail]), [[5, 1, 0], [120, 1, 0]], order);
    // The trims shown are the band's with the most readings (the long one), and the profile shown is its own.
    assert.deepEqual([r.resolved.leadTrim, r.resolved.trailTrim, r.settling.J], [1, 0, 60], order);
    const short = whole(r.visits).filter((v) => v.end - v.start < 16);
    const four = short.filter((v) => v.n === 4).length;
    assert.ok(short.length >= 250 && four >= short.length - 2, `${order}: ${four} of ${short.length} short visits keep 4 settled readings`);
    const long = whole(r.visits).filter((v) => v.end - v.start >= 100 && v.end - v.start <= 130);
    assert.ok(long.every((v) => v.n >= v.end - v.start - 3), `${order}: the long visits keep all but the reading on the edge`);
  }
});

test('BL519: 30 readings a code keeps 28 or more settled, at 16 and 60 all but one or two (seeds 5 and 7)', () => {
  for (const seed of [5, 7]) {
    for (const dwell of [16, 30, 60]) {
      const { r } = log(seed, runs(dwell === 60 ? 6 : 10, dwell, true));
      const vs = whole(r.visits).filter((v) => v.end - v.start >= dwell - 1 && v.end - v.start <= dwell + 1);
      const kept = vs.filter((v) => v.n >= v.end - v.start - 2).length;
      assert.ok(vs.length > 300 && kept >= 0.97 * vs.length, `dwell ${dwell}, seed ${seed}: trims ${r.resolved.leadTrim}/${r.resolved.trailTrim}, ${kept} of ${vs.length} keep all but two`);
      assert.ok(r.resolved.leadTrim <= 2 && r.resolved.trailTrim <= 1, `dwell ${dwell}, seed ${seed}: trims ${r.resolved.leadTrim}/${r.resolved.trailTrim}`);
    }
  }
});

test('BL518: a short visit merged and split again by hand in a log of two dwells comes back with its band trims', () => {
  const { view, mask, r } = log(5, [...runs(4, 5), ...runs(6, 120, true)]);
  const t = view.tMs;
  const i = r.visits.findIndex((v, k) => k > 10 && !(v.quality & VISIT_CUT) && v.end - v.start === 5 && r.visits[k + 1]?.end - r.visits[k + 1]?.start === 5);
  assert.ok(i > 0);
  const a = r.visits[i];
  const b = r.visits[i + 1];
  const edits: VisitEdit[] = [{ kind: 'merge', atMs: t[a.start] }, { kind: 'split', atMs: t[b.start] }];
  const e = applyVisitEdits(view, mask, r, {}, edits);
  assert.deepEqual(e.visitEdits, { applied: 2, missed: 0 });
  const back = e.visits.find((v) => v.start === a.start)!;
  assert.deepEqual([back.end, back.settledStart, back.settledEnd, back.n, back.mean], [a.end, a.settledStart, a.settledEnd, a.n, a.mean]);
  assert.equal(back.n, 4);
});
