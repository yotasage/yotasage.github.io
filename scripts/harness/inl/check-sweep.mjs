// Step V2a of docs/inl-dnl/milestones-2.md: the pair's differential sweep (lib/inl/pairSweep.ts, D34). On the
// owner's A0/B0 (when found) as P and N: the sweep's paired readings, its range, and every paired visit's mean over
// its P range against the pairs stage's diff (exact over the visit's readings when nothing is clipped). With --perf:
// B-SWEEP, the first build of pair:diff at 10 M readings per side (≤ 300 ms, performance.md), and the first overview
// of it (its pyramid). Called by check.mjs with the compiled modules.
import { createRequire } from 'node:module';
import { join } from 'node:path';

export async function checkSweep({ build, ok, ownerViews, perf }) {
  console.log('\ndifferential sweep (V2a)');
  const require = createRequire(import.meta.url);
  const St = require(join(build, 'lib', 'inl', 'steps.js'));
  const S = require(join(build, 'lib', 'inl', 'synth.js'));
  const Sel = require(join(build, 'lib', 'inl', 'selection.js'));
  const Lv = require(join(build, 'lib', 'inl', 'levels.js'));
  const Pr = require(join(build, 'lib', 'inl', 'pairs.js'));
  const Sw = require(join(build, 'lib', 'inl', 'pairSweep.js'));
  const Ov = require(join(build, 'lib', 'inl', 'overviewLane.js'));
  const side = (view) => {
    const mask = Sel.selectionMask(view, Sel.defaultSelection());
    const steps = St.detectSteps(view, mask);
    return { view, steps, levels: Lv.findLevels(steps), mask };
  };

  const A = ownerViews.find((o) => o.name === 'A');
  const B = ownerViews.find((o) => o.name === 'B');
  if (!A || !B) console.log('  the owner\'s A0/B0 not found on this machine: skipped');
  else {
    const ps = side(A.view);
    const ns = side(B.view);
    const r = Pr.analysePair(ps, ns);
    const t = performance.now();
    const s = Sw.pairSweepViews(ps.view, ns.view, r.clock, r.settings.pairWithin, 'diff');
    const ms = performance.now() - t;
    const d = s.diff.values;
    let lo = Infinity;
    let hi = -Infinity;
    let flagged = 0;
    for (let i = 0; i < d.length; i++) {
      if (d[i] < lo) lo = d[i];
      if (d[i] > hi) hi = d[i];
      if (s.diff.flags[i]) flagged++;
    }
    const partner = Sw.pairPartners(ps.view, Pr.correctedTimes(ns.view, r.clock), ns.view.n, Sw.pairWithinMs(ps.view, ns.view, r.settings.pairWithin));
    const keepP = Sel.maskBits(ps.mask);
    const keepN = Sel.maskBits(ns.mask);
    let exact = 0;
    let worst = 0;
    let countsAgree = 0;
    for (const q of r.pairs) {
      let sum = 0;
      let m = 0;
      for (let i = q.pFrom; i < q.pTo; i++) {
        const j = partner[i];
        if (j < 0 || !keepP[i] || !keepN[j]) continue;
        sum += d[i];
        m++;
      }
      if (m === q.count + q.clipped) countsAgree++;
      if (q.clipped) continue;
      const rel = Math.abs(sum / m - q.diff) / Math.max(Math.abs(q.pMean), Math.abs(q.nMean), Math.abs(q.diff));
      worst = Math.max(worst, rel);
      if (rel <= 1e-12) exact++;
    }
    const unclipped = r.pairs.filter((q) => !q.clipped).length;
    console.log(`  owner A − B: ${s.paired} of ${ps.view.n} readings of A paired (${ps.view.n - s.paired} NaN), ${lo.toFixed(4)} … ${hi.toFixed(4)} V, ${flagged} flagged; built in ${ms.toFixed(1)} ms`);
    console.log(`  paired visits ${r.pairs.length}: readings agree for ${countsAgree}; ${exact} of ${unclipped} unclipped visits' means equal their diff within 1e-12 (worst ${worst.toExponential(1)})`);
    ok(countsAgree === r.pairs.length, `owner sweep: readings of ${r.pairs.length - countsAgree} paired visits differ from the pairs stage's`);
    ok(exact === unclipped, `owner sweep: ${unclipped - exact} unclipped visits' means differ from their diff`);
    ok(hi - lo > 11 && hi - lo < 13.5, `owner sweep: range ${lo} … ${hi} V, about ±6.1 V expected`);
  }

  if (!perf) return;
  // B-SWEEP: two 10 M logs (the 10M fixture as P, its readings negated as N on a clock 0.3 readings ahead).
  const { truth } = S.synthLog(S.fixtureSpec('10M'));
  const pv = S.synthView(truth);
  const nv = { ...pv, log: 'N', values: pv.values.map((x) => -x) };
  const clock = { offsetMs: 0.3 * pv.intervalMs, ratePpm: 0, refMs: null, auto: false };
  const times = [];
  let sw = null;
  for (let k = 0; k < 3; k++) {
    const t = performance.now();
    sw = Sw.pairSweepViews(pv, nv, clock, 0.5, 'diff');
    times.push(performance.now() - t);
  }
  const t1 = performance.now();
  const lane = Ov.overviewLane(sw.diff, null, pv.tMs[0], pv.tMs[pv.n - 1], 1600);
  const ovMs = performance.now() - t1;
  const tc = performance.now();
  Sw.pairSweepViews(pv, nv, clock, 0.5, 'both');
  const bothMs = performance.now() - tc;
  console.log(`  B-SWEEP at ${pv.n} readings per side: first build ${times[0].toFixed(0)} ms (then ${times.slice(1).map((x) => x.toFixed(0)).join(', ')} ms), ${sw.paired} paired; with cm ${bothMs.toFixed(0)} ms; its first overview (pyramid) ${ovMs.toFixed(0)} ms, ${lane.kind}`);
  ok(times[0] <= 300, `B-SWEEP ${times[0].toFixed(0)} ms > 300 ms`);
  ok(sw.paired >= 0.999 * pv.n, `B-SWEEP: ${sw.paired} of ${pv.n} paired`);
}
