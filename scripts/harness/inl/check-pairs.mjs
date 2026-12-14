// Step L3b of docs/inl-dnl/milestones.md: pairs and clocks (lib/inl/pairs.ts; D18, D19) on the owner-like synth pair
// against its truth and on the owner's A0/B0 (when found): B's clock (offset, rate and whether it is kept, residual,
// matched edges, the vote), the pair suggestion and the level relation, the paired visits, the common mode and the
// differential LSB, matched in time against pooled separately. Called by check.mjs with the compiled modules.
import { join } from 'node:path';

const hms = (ms) => {
  const s = Math.round(Math.abs(ms) / 1000);
  return `${ms < 0 ? '−' : ''}${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')} min ${String(s % 60).padStart(2, '0')} s`;
};
const mV = (v) => `${(v * 1e3).toFixed(4)} mV`;
const at = (t, c, first) => t + c.offsetMs + c.ratePpm * 1e-6 * (t - (c.refMs ?? first));
const med = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN;
};

/** Lines describing a pair result, and the numbers the checks use. */
function describe(r) {
  const f = r.fit;
  const lines = [];
  const nums = {};
  if (f.method === 'edges') {
    lines.push(`clock of N: ${hms(f.aheadMs)} ahead of P (offsetMs ${f.clock.offsetMs.toFixed(0)}), matched edges ${f.diffMs.min.toFixed(0)} … ${f.diffMs.max.toFixed(0)} ms apart, median ${f.diffMs.median.toFixed(0)} ms`);
    lines.push(`rate ${f.rate.ppm >= 0 ? '+' : ''}${f.rate.ppm.toFixed(2)} ± ${f.rate.sePpm.toFixed(2)} ppm (${f.rate.significant ? 'significant' : 'not significant'}), moves the alignment by ${f.rate.shiftReadings.toFixed(2)} readings over the log: ${f.rate.kept ? 'kept' : 'offset only'}; residual ${f.residual.rmsReadings.toFixed(2)} readings rms, ${f.residual.maxReadings.toFixed(2)} max (offset only ${f.residual.offsetOnlyRms.toFixed(2)})`);
    lines.push(`edges: ${f.edges.matched} matched of ${f.edges.ref} (P) and ${f.edges.other} (N), ${(f.edges.share * 100).toFixed(0)} %; steps ${f.relation}; vote ${f.vote.peak} against ${f.vote.next} (bins of ${f.vote.binMs.toFixed(0)} ms); candidates ${f.candidates.slice(0, 3).map((c) => `${hms(c.aheadMs)} ${c.matched}/${c.agree}`).join(', ')}; ${f.ms.toFixed(1)} ms`);
  } else lines.push(`clock of N: ${f.notes.join('; ')}`);
  const rel = r.relation;
  lines.push(`levels ${rel.kind} ${rel.kind === 'mirror' ? `k ↔ ${rel.constant} − k` : `k ↔ k + ${rel.constant}`} in ${(rel.share * 100).toFixed(1)} % of ${rel.pairs} paired visits (${rel.from}); ${r.suggestion.suggested ? 'suggested as a pair' : 'not suggested'}: ${r.suggestion.reasons.join('; ')}`);
  const dom = r.pairs.filter((q) => q.dominant && q.consistent);
  const cms = dom.map((q) => q.cm);
  const skews = r.pairs.map((q) => q.skewMs);
  nums.cmMedian = med(cms);
  nums.cmMin = cms.reduce((a, b) => (b < a ? b : a), Infinity);
  nums.cmMax = cms.reduce((a, b) => (b > a ? b : a), -Infinity);
  nums.rMedian = med(dom.map((q) => q.r));
  nums.sigmaRatio = med(dom.map((q) => q.diffSigma / Math.hypot(q.pSigma, q.nSigma)));
  lines.push(`paired visits ${r.pairs.length} (${dom.length} long, in the dominant run class), ${r.pairedReadings} readings paired, skew median ${med(skews).toFixed(0)} ms (max ${Math.max(...skews).toFixed(0)}); unpaired visits P ${r.unpairedP}, N ${r.unpairedN}`);
  lines.push(`common mode per long paired visit: median ${nums.cmMedian.toFixed(5)} V, ${nums.cmMin.toFixed(5)} … ${nums.cmMax.toFixed(5)} V (${mV(nums.cmMax - nums.cmMin)} range); r median ${nums.rMedian.toFixed(2)}; σ(P − N) = ${nums.sigmaRatio.toFixed(2)} × √(σP² + σN²)`);
  const c = r.codes;
  const lo = c[0];
  const hi = c[c.length - 1];
  if (lo.matched && hi.matched) {
    nums.lsb = (hi.matched.diff - lo.matched.diff) / (hi.code - lo.code);
    nums.lsbPooled = lo.pooled && hi.pooled ? (hi.pooled.diff - lo.pooled.diff) / (hi.code - lo.code) : NaN;
    let worst = 0;
    let worstZ = 0;
    for (const k of c) {
      if (!k.matched || !k.pooled) continue;
      worst = Math.max(worst, Math.abs(k.matched.diff - k.pooled.diff));
      worstZ = Math.max(worstZ, Math.abs(k.matched.diff - k.pooled.diff) / k.pooled.diffSe);
    }
    nums.worstMatchedPooled = worst;
    nums.worstMatchedPooledZ = worstZ;
    lines.push(`differential: code ${lo.code} ${lo.matched.diff.toFixed(5)} V … code ${hi.code} ${hi.matched.diff.toFixed(5)} V, end-point LSB ${mV(nums.lsb)} matched, ${mV(nums.lsbPooled)} pooled separately; matched − pooled within ${(worst * 1e6).toFixed(2)} µV over the codes (${worstZ.toFixed(2)} × the pooled SE); ${r.ms.toFixed(1)} ms`);
  }
  if (r.notes.length) lines.push(`notes: ${r.notes.join('; ')}`);
  return { lines, nums };
}

export async function checkPairs({ build, ok, ownerViews }) {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const St = require(join(build, 'lib', 'inl', 'steps.js'));
  const S = require(join(build, 'lib', 'inl', 'synth.js'));
  const Sel = require(join(build, 'lib', 'inl', 'selection.js'));
  const Lv = require(join(build, 'lib', 'inl', 'levels.js'));
  const Pr = require(join(build, 'lib', 'inl', 'pairs.js'));
  const side = (view) => {
    const mask = Sel.selectionMask(view, Sel.defaultSelection());
    const steps = St.detectSteps(view, mask);
    return { view, steps, levels: Lv.findLevels(steps), mask };
  };

  console.log('\npairs and clocks (L3b) on the owner-like synth pair against its truth');
  const { p, n } = S.synthPair(S.ownerPairSpec());
  const r = Pr.analysePair(side(S.synthView(p.truth)), side(S.synthView(n.truth)));
  for (const l of describe(r).lines) console.log(`    ${l}`);
  const tB = n.truth.tMeterMs.subarray(n.truth.loggedFrom);
  let worst = 0;
  for (let i = 0; i < tB.length; i++) worst = Math.max(worst, Math.abs(at(tB[i], r.fit.clock, tB[0]) - at(tB[i], n.truth.clock, tB[0])));
  const zs = [];
  for (const q of r.pairs) {
    if (!q.dominant || !q.consistent) continue;
    let sd = 0;
    for (let i = q.pFrom; i < q.pTo; i++) sd += p.truth.clean[i + p.truth.loggedFrom] - n.truth.clean[i + q.lag + n.truth.loggedFrom];
    zs.push(Math.abs(q.diff - sd / (q.pTo - q.pFrom)) / q.diffSe);
  }
  const within = zs.filter((z) => z <= 3).length / zs.length;
  console.log(`    against the truth: clock within ${(worst / n.truth.intervalMs).toFixed(2)} readings over all of B; differential within 3 SE for ${(within * 100).toFixed(1)} % of ${zs.length} long pairs (worst z ${Math.max(...zs).toFixed(2)})`);
  ok(r.fit.method === 'edges' && worst <= n.truth.intervalMs, `synth: B's clock off by ${(worst / 1000).toFixed(2)} s`);
  ok(r.relation.kind === 'mirror' && r.relation.constant === 63 && r.suggestion.suggested, `synth: relation ${r.relation.kind} ${r.relation.constant}, suggested ${r.suggestion.suggested}`);
  ok(within >= 0.95 && Math.max(...zs) < 5, `synth: differential within 3 SE for ${(within * 100).toFixed(1)} %`);

  console.log('\npairs and clocks (L3b) on the owner\'s logs (A = P, B = N; flagged readings left out)');
  const A = ownerViews.find((o) => o.name === 'A');
  const B = ownerViews.find((o) => o.name === 'B');
  if (!A || !B) {
    console.log('  not found on this machine: skipped');
    return;
  }
  const t0 = performance.now();
  const ro = Pr.analysePair(side(A.view), side(B.view));
  const total = performance.now() - t0;
  const { lines, nums } = describe(ro);
  for (const l of lines) console.log(`    ${l}`);
  console.log(`    steps, levels and pair together in ${(total / 1000).toFixed(2)} s`);
  // docs/inl-dnl/test-files.md "The pair": B's clock 28 973 s ahead, offset only (1.8 ± 0.7 ppm moves 0.25 readings),
  // levels k ↔ 63 − k, common mode −3.0299 V median (1.1 mV range), differential end-point LSB 192.3658 mV.
  const f = ro.fit;
  ok(f.method === 'edges' && Math.abs(f.aheadMs - 28_973_000) <= 1000 && Math.abs(f.clock.offsetMs + 28_973_000) <= 1000, `owner: B ${f.aheadMs} ms ahead, test-files.md says 28 973 ± 1 s`);
  ok(!f.rate.kept && f.rate.shiftReadings < 0.5, `owner: rate ${f.rate.ppm.toFixed(2)} ppm kept ${f.rate.kept}, test-files.md says offset only`);
  ok(f.residual.rmsReadings < 0.5, `owner: residual ${f.residual.rmsReadings.toFixed(2)} readings rms`);
  ok(ro.relation.kind === 'mirror' && ro.relation.constant === 63 && ro.relation.share >= 0.99 && ro.suggestion.suggested, `owner: levels ${ro.relation.kind} ${ro.relation.constant} (${ro.relation.share}), test-files.md says k ↔ 63 − k`);
  ok(Math.abs(nums.cmMedian + 3.0299) < 1e-4, `owner: common mode median ${nums.cmMedian.toFixed(5)} V, test-files.md says −3.0299 V`);
  ok(Math.abs(nums.lsb - 0.1923658) < 5e-5, `owner: differential LSB ${mV(nums.lsb)}, test-files.md says 192.3658 mV`);
  // Both use the same visits; the matched result keeps only the readings with a partner and clips the difference rather
  // than each side, so the two differ by a fraction of the pooled standard error (test-files.md: 0.3 µV with L0's trims).
  ok(nums.worstMatchedPooledZ < 1, `owner: matched and pooled differ by up to ${(nums.worstMatchedPooled * 1e6).toFixed(2)} µV, ${nums.worstMatchedPooledZ.toFixed(2)} SE`);
}
