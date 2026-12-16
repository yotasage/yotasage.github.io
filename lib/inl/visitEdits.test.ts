// Hand splits and merges (visitEdits.ts) measure a visit as the steps stage does: on a log of a few readings per code
// the visit an edit gives back equals the one the stage found (step S4, docs/inl-dnl/notes-A3-steps.md).
import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultSelection, selectionMask } from './selection';
import { detectSteps } from './steps';
import { synthLog, synthView } from './synth';
import { VISIT_CUT, type Visit, type VisitEdit } from './types';
import { applyVisitEdits } from './visitEdits';

/** As the owner's A3/B3: 64 codes of 96 mV, 5 readings a code at 200 ms, three edges in four inside a reading. */
function shortLog() {
  const s = synthLog({
    name: 'S', seed: 5, startMs: Date.UTC(2026, 11, 1), intervalMs: 200, settleTauS: 0.001, transitional: 0.75,
    noise: { whiteV: 1e-4, ppm: 0, flickerV: 0 }, dac: { codes: 64, zeroV: 0, lsbV: 0.096, randomLsb: 0.05, seed: 6 },
    steps: Array.from({ length: 40 }, () => ({ kind: 'run' as const, dir: -1 as const, dwell: 5 })),
  });
  const view = synthView(s.truth);
  const mask = selectionMask(view, defaultSelection());
  return { view, mask, r: detectSteps(view, mask) };
}

const stats = (v: Visit) => [v.start, v.end, v.settledStart, v.settledEnd, v.n, v.clipped, v.mean, v.sigma, v.se, v.slope, v.quality];

test('a short visit split or merged by hand is measured as the steps stage measures it: the clip floor and the noisy mark', () => {
  const { view, mask, r } = shortLog();
  const t = view.tMs;
  const whole = (i: number) => r.visits[i] && !(r.visits[i].quality & VISIT_CUT) && r.visits[i].end - r.visits[i].start === 5;
  // Merge two neighbours, then split them again at the stage's edge: both come back as found.
  const pairs: number[] = [];
  for (let i = 4; i + 5 < r.visits.length; i += 3) if (whole(i) && whole(i + 1) && r.visits[i].end === r.visits[i + 1].start) pairs.push(i);
  const edits: VisitEdit[] = [];
  for (const i of pairs) edits.push({ kind: 'merge', atMs: t[r.visits[i].start] }, { kind: 'split', atMs: t[r.visits[i + 1].start] });
  const a = applyVisitEdits(view, mask, r, {}, edits);
  assert.deepEqual(a.visitEdits, { applied: edits.length, missed: 0 });
  assert.equal(a.visits.length, r.visits.length);
  let bad = 0;
  for (const i of pairs) for (const j of [i, i + 1]) if (JSON.stringify(stats(a.visits[j])) !== JSON.stringify(stats(r.visits[j]))) bad++;
  assert.equal(bad, 0, `${bad} of ${2 * pairs.length} visits split again by hand differ from the stage's`);
  // Split a visit, then merge the halves: the visit comes back as found.
  const ones: number[] = [];
  for (let i = 4; i + 4 < r.visits.length; i += 2) if (whole(i)) ones.push(i);
  const edits2: VisitEdit[] = [];
  for (const i of ones) edits2.push({ kind: 'split', atMs: t[r.visits[i].start + 2] }, { kind: 'merge', atMs: t[r.visits[i].start] });
  const b = applyVisitEdits(view, mask, r, {}, edits2);
  assert.deepEqual(b.visitEdits, { applied: edits2.length, missed: 0 });
  assert.equal(b.visits.length, r.visits.length);
  bad = 0;
  for (const i of ones) if (JSON.stringify(stats(b.visits[i])) !== JSON.stringify(stats(r.visits[i]))) bad++;
  assert.equal(bad, 0, `${bad} of ${ones.length} visits merged again by hand differ from the stage's`);
  assert.ok(pairs.length > 500 && ones.length > 1000, `${pairs.length} pairs, ${ones.length} visits`);
});
