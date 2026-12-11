// Step V2a of docs/inl-dnl/milestones-2.md: the pair's differential sweep (D34) on the owner-like synth pair.
import assert from 'node:assert/strict';
import test from 'node:test';
import { findLevels } from './levels';
import type { PairSide } from './pairTypes';
import { analysePair, correctedTimes } from './pairs';
import { pairLaneId, pairPartners, pairSweepViews, pairWithinMs, parsePairLaneId } from './pairSweep';
import { medianSigma } from './robust';
import { defaultSelection, maskBits, selectionMask } from './selection';
import { detectSteps } from './steps';
import { ownerPairSpec, synthPair, synthView, type SynthLogTruth } from './synth';
import { InlCore, InlError } from './worker/core';

function side(truth: SynthLogTruth): PairSide {
  const view = synthView(truth);
  const mask = selectionMask(view, defaultSelection());
  const steps = detectSteps(view, mask);
  return { view, steps, levels: findLevels(steps), mask };
}

test('lane ids: made and read back; other ids are not pair lanes', () => {
  const id = pairLaneId('diff', 'log:A "x"', 'log:B');
  assert.deepEqual(parsePairLaneId(id), { kind: 'diff', p: 'log:A "x"', n: 'log:B' });
  assert.deepEqual(parsePairLaneId(pairLaneId('cm', 'a', 'b')), { kind: 'cm', p: 'a', n: 'b' });
  for (const s of ['log:A', 'pair:diff:', 'pair:diff:["a"]', 'pair:sum:["a","b"]', 'pair:diff:not json']) assert.equal(parsePairLaneId(s), null, s);
});

test('synth-owner: each paired visit\'s mean of pair:diff over its P range is the visit\'s diff within 1e-12 (over its unclipped readings when clipped)', () => {
  const { p, n } = synthPair(ownerPairSpec({ filesPerLog: 1 }));
  const ps = side(p.truth);
  const ns = side(n.truth);
  const r = analysePair(ps, ns);
  assert.ok(r.pairs.length > 100, `${r.pairs.length} paired visits`);
  const s = pairSweepViews(ps.view, ns.view, r.clock, r.settings.pairWithin, 'both');
  const diff = s.diff!.values;
  const cm = s.cm!.values;
  assert.equal(s.diff!.tMs, ps.view.tMs, 'P\'s times shared');
  const partner = pairPartners(ps.view, correctedTimes(ns.view, r.clock), ns.view.n, pairWithinMs(ps.view, ns.view, r.settings.pairWithin));
  const keepP = maskBits(ps.mask!);
  const keepN = maskBits(ns.mask!);
  let exact = 0;
  let clipped = 0;
  let rawWithin = 0;
  for (const q of r.pairs) {
    // The readings the visit pairs: P's in its range whose partner is kept by both selections.
    const ds: number[] = [];
    const cs: number[] = [];
    for (let i = q.pFrom; i < q.pTo; i++) {
      const j = partner[i];
      if (j < 0 || !keepP[i] || !keepN[j]) continue;
      assert.equal(diff[i], ps.view.values[i] - ns.view.values[j]);
      ds.push(diff[i]);
      cs.push(cm[i]);
    }
    const m = ds.length;
    const mean = (xs: number[]) => xs.reduce((x, y) => x + y, 0) / xs.length;
    assert.equal(m, q.count + q.clipped, `visit ${q.p}: ${m} readings paired, the pairs stage ${q.count} + ${q.clipped} clipped`);
    const scale = Math.max(Math.abs(q.pMean), Math.abs(q.nMean), Math.abs(q.diff));
    if (q.clipped === 0) {
      assert.ok(Math.abs(mean(ds) - q.diff) <= 1e-12 * scale, `visit ${q.p}: ${mean(ds)} against ${q.diff}`);
      assert.ok(Math.abs(mean(cs) - q.cm) <= 1e-12 * scale, `visit ${q.p}: cm ${mean(cs)} against ${q.cm}`);
      exact++;
    } else {
      // The pairs stage's clipping (beyond clipSigma robust σ in the difference or the common mode) applied to the
      // sweep's readings leaves the visit's own readings: the same count and the same mean. (The raw mean is off by
      // more than diffSe when a clipped reading is far out, so the check is on the clipped readings, a stronger one.)
      const rd = medianSigma(Float64Array.from(ds), m);
      const rc = medianSigma(Float64Array.from(cs), m);
      const k = r.settings.clipSigma;
      const keep = ds.map((d, x) => !((rd.sigma > 0 && Math.abs(d - rd.median) > k * rd.sigma) || (rc.sigma > 0 && Math.abs(cs[x] - rc.median) > k * rc.sigma)));
      assert.equal(keep.filter((x) => !x).length, q.clipped, `visit ${q.p}: clipped`);
      const kd = ds.filter((_, x) => keep[x]);
      assert.ok(Math.abs(mean(kd) - q.diff) <= 1e-12 * scale, `visit ${q.p} (${q.clipped} clipped): ${mean(kd)} against ${q.diff}`);
      if (Math.abs(mean(ds) - q.diff) <= q.diffSe) rawWithin++;
      clipped++;
    }
  }
  assert.ok(exact > 0.8 * r.pairs.length, `${exact} visits without clipping, ${clipped} with`);
  assert.ok(clipped > 0 && rawWithin <= clipped, `${clipped} clipped visits`);
  // Unpaired readings are NaN; flags are joined (a reading flagged on either side is flagged).
  for (let i = 0; i < ps.view.n; i++) {
    const j = partner[i];
    if (j < 0) assert.ok(Number.isNaN(diff[i]));
    else if (ns.view.flags[j] || ps.view.flags[i]) assert.ok(s.diff!.flags[i] !== 0, `reading ${i} flagged`);
    else assert.equal(s.diff!.flags[i], 0);
  }
  assert.ok(s.paired > 0.9 * (ps.view.n - 973), `${s.paired} of ${ps.view.n} readings paired`);
});

test('the core serves pair:diff and pair:cm as overview lanes, rebuilt when the clock or pairWithin changes and not otherwise', async () => {
  const { p, n } = synthPair(ownerPairSpec({ codes: 16, dwell: 120, runs: 3, filesPerLog: 1 }));
  const files = [...p.files, ...n.files].map((f) => ({ name: f.name, data: new TextEncoder().encode(f.text), lastModified: 1_700_000_000_000 }));
  const core = new InlCore({ budgetMs: 1000 });
  const [a, b] = (await core.open(files)).logs.map((l) => l.id);
  const lane = pairLaneId('diff', a, b);
  const ask = (log: string) => core.overview({ fromMs: 0, toMs: 4e12, width: 400, lanes: [{ log, clock: null }] }).lanes[0];
  assert.throws(() => ask(lane), (e: unknown) => e instanceof InlError && e.code === 'no-data', 'not analysed yet');
  assert.throws(() => ask(pairLaneId('diff', a, 'log:nope')), (e: unknown) => e instanceof InlError && e.code === 'unknown-log');
  const run = (settings: object = {}, lin: object = {}) => core.analyse({ v: 1, pairs: [{ p: a, n: b, settings }], linearity: lin });
  const first = await run();
  const o = ask(lane);
  assert.equal(o.log, lane);
  assert.equal(core.ov.sweepBuilds, 1);
  const pair = first.pairs[0].pair.value!;
  const pv = core.ov.laneView(a);
  const direct = pairSweepViews(pv, core.ov.laneView(b), pair.clock, pair.settings.pairWithin);
  assert.deepEqual(core.ov.laneView(lane).values, direct.diff!.values, 'the same values as pairSweepViews');
  ask(lane);
  ask(pairLaneId('cm', a, b));
  assert.equal(core.ov.sweepBuilds, 1, 'kept; cm added to the kept sweep');
  const cm = core.ov.laneView(pairLaneId('cm', a, b)).values;
  const k = core.ov.laneView(lane).values.findIndex((x) => Number.isFinite(x));
  assert.ok(Number.isFinite(cm[k]));
  // A later stage's change keeps the pair's clock and pairWithin: kept.
  await run({}, { line: 'best' });
  ask(lane);
  assert.equal(core.ov.sweepBuilds, 1, 'a linearity change keeps the sweep');
  await run({ pairWithin: 0.3 });
  ask(lane);
  assert.equal(core.ov.sweepBuilds, 2, 'pairWithin changed: rebuilt');
  ask(lane);
  assert.equal(core.ov.sweepBuilds, 2);
  await run({ pairWithin: 0.3, useClock: { offsetMs: pair.clock.offsetMs + 1, ratePpm: 0, refMs: null, auto: false } });
  ask(lane);
  assert.equal(core.ov.sweepBuilds, 3, 'clock changed: rebuilt');
  // Closing N drops the kept sweep with the pair's results.
  core.close([core.currentLogs().find((l) => l.id === b)!.parts[0]]);
  assert.throws(() => ask(lane), (e: unknown) => e instanceof InlError && e.code === 'unknown-log');
});
