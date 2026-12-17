// The owner's A3/B3 (docs/inl-dnl/test-files.md, notes-A3-steps.md, notes-A3-pairs.md): 1.3 M readings each at 200 ms,
// a 64-code sawtooth with 5 readings per code and most edges inside a reading. Both files through the analysis core
// with default settings, as a pair: the steps stage (window, trims, edges), levels and runs, the terminal-line
// linearity of each side and of the matched differential, the pair's clock, suggestion and relation, and the time.
// The values are those of 2026-12-14; the bars are loose enough for a small change of a rule and catch the state the
// logs were first opened in (window 6 and 4 levels, INL of ±2.8 LSB, a pair that was not suggested, 294 s).
// Called by check.mjs with --only a3 (npm run a3: 45 s to 1.5 min and 2.5 GB of heap, so not part of npm run check);
// the files (owner-files.mjs: --a and --b, default A3.CSV and B3.CSV) are read by exact path from --a3-dir, else --dir.
import { readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const EXPECT = {
  A: { edges: 260592, lsbMv: 96.2386, dnl: -0.1791, inl: -0.0907 },
  B: { edges: 260563, lsbMv: 96.26, dnl: -0.1758, inl: -0.0894 },
  diff: { lsbMv: 192.4994, dnl: -0.1774, inl: 0.089 },
};

export async function checkA3({ build, ok, owner: ownerSet }) {
  const require = createRequire(import.meta.url);
  const { InlCore } = require(join(build, 'lib', 'inl', 'worker', 'core.js'));
  const owner = ownerSet.all;
  console.log(`\nthe owner's ${owner.map((f) => f.name).join(' + ')} through the core, default settings (${ownerSet.dir})`);
  if (ownerSet.missing.length) {
    console.log('  not found on this machine: skipped');
    return;
  }
  const t0 = performance.now();
  const core = new InlCore();
  const files = owner.map((f) => ({ name: f.name, data: new Uint8Array(readFileSync(f.path)), lastModified: statSync(f.path).mtimeMs }));
  const opened = await core.open(files);
  const [a, b] = ['A', 'B'].map((n) => opened.logs.find((l) => l.name === n)?.id);
  if (!ok(a && b, 'A3/B3: logs A and B')) return;
  const r = await core.analyse({ v: 1, pairs: [{ p: a, n: b }] });
  const s = (performance.now() - t0) / 1000;
  const st = r.stats.stages;
  console.log(`  open ${(opened.stats.ms / 1000).toFixed(1)} s, analyse ${(r.stats.ms / 1000).toFixed(1)} s (steps ${(st.steps.ms / 1000).toFixed(1)}, levels ${(st.levels.ms / 1000).toFixed(1)}, pairs ${(st.pairs.ms / 1000).toFixed(1)}, linearity ${(st.linearity.ms / 1000).toFixed(1)}; longest slice ${(r.stats.longestSliceMs / 1000).toFixed(1)} s)`);
  ok(s <= 180, `A3/B3: ${s.toFixed(0)} s from the files to the result, over 180 s`);

  const line = (name, T, e, tolLsb) => {
    console.log(`  ${name}: LSB ${(T.lsb * 1e3).toFixed(4)} mV, max |DNL| ${T.maxDnl.value.toFixed(4)} LSB at ${T.maxDnl.code}, max |INL| ${T.maxInl.value.toFixed(4)} LSB at ${T.maxInl.code}`);
    ok(Math.abs(T.lsb * 1e3 - e.lsbMv) <= tolLsb, `A3/B3 ${name}: LSB ${(T.lsb * 1e3).toFixed(4)} mV, expected ${e.lsbMv} ± ${tolLsb}`);
    ok(Math.abs(T.maxDnl.value - e.dnl) <= 0.002 && [31, 32].includes(T.maxDnl.code), `A3/B3 ${name}: max |DNL| ${T.maxDnl.value} at ${T.maxDnl.code}, expected ${e.dnl} ± 0.002 at the step 31→32`);
    ok(Math.abs(T.maxInl.value - e.inl) <= 0.002 && [31, 32].includes(T.maxInl.code), `A3/B3 ${name}: max |INL| ${T.maxInl.value} at ${T.maxInl.code}, expected ${e.inl} ± 0.002 at mid-scale`);
  };

  const pair = r.pairs[0];
  const pl = pair.linearity.value.linearity;
  for (const [name, id, side] of [['A', a, pl.p], ['B', b, pl.n]]) {
    const log = r.logs.find((l) => l.log === id);
    const sr = log.steps.value;
    const lv = log.levels.value;
    const full = lv.runs.filter((q) => q.full).length;
    const ties = lv.notes.filter((n) => /near tie/.test(typeof n === 'string' ? n : JSON.stringify(n))).length;
    const e = EXPECT[name];
    console.log(`  ${name}: window ${sr.resolved.w}, trims ${sr.resolved.leadTrim}/${sr.resolved.trailTrim}, ${sr.edges.length} edges, ${sr.visits.length} visits; ${lv.levels.length} levels, ${lv.runs.length} runs (${full} full), ${ties} near-tie notes`);
    ok(sr.resolved.w === 2 && sr.resolved.leadTrim === 1 && sr.resolved.trailTrim === 0, `A3/B3 ${name}: window ${sr.resolved.w}, trims ${sr.resolved.leadTrim}/${sr.resolved.trailTrim}, expected 2 and 1/0`);
    ok(Math.abs(sr.edges.length - e.edges) <= 200, `A3/B3 ${name}: ${sr.edges.length} edges, expected ${e.edges} ± 200`);
    ok(lv.levels.length === 64, `A3/B3 ${name}: ${lv.levels.length} levels, expected 64`);
    ok(Math.abs(lv.runs.length - 4072) <= 10 && full >= 3950, `A3/B3 ${name}: ${lv.runs.length} runs (${full} full), expected 4072 ± 10 with at least 3950 full`);
    ok(ties <= 5, `A3/B3 ${name}: ${ties} runs placed with a near tie, expected at most 5`);
    line(name, side.table.terminal, e, 0.01);
  }

  const pr = pair.pair.value;
  const sg = pr.suggestion;
  const rel = pr.relation;
  console.log(`  pair: suggested ${sg.suggested}, edges coinciding ${JSON.stringify(sg.coincide)}; levels ${rel.kind} ${rel.constant} in ${(rel.share * 100).toFixed(3)} % of ${rel.pairs} paired visits`);
  // The clock: P and N step at the same instant, and the meters' clocks were set 8 ms apart three days before the
  // logs end; of the offsets a whole sawtooth apart, which all match the edges, the fit must find the one near zero.
  const f = pr.fit;
  console.log(`  clock: ${f.method}, edges ${f.relation}, B ${f.aheadMs.toFixed(1)} ms ahead at the centre, rate ${f.rate.ppm.toFixed(3)} ppm, ${f.edges.matched} of ${f.edges.other} edges matched; the fit's work took ${f.ms.toFixed(0)} ms, the pairs stage ${(st.pairs.ms / 1000).toFixed(2)} s with its longest step ${st.pairs.longestStepMs.toFixed(0)} ms`);
  ok(f.method === 'edges' && f.relation === 'opposite', `A3/B3: clock by ${f.method}, edges ${f.relation}, expected edges and opposite`);
  ok(f.aheadMs >= 400 && f.aheadMs <= 1000, `A3/B3: B ${f.aheadMs.toFixed(1)} ms ahead, expected 700 ± 300 ms`);
  ok(Math.abs(f.rate.ppm + 2.04) <= 0.2, `A3/B3: rate ${f.rate.ppm.toFixed(3)} ppm, expected −2.04 ± 0.2`);
  ok(f.edges.matched >= 0.999 * Math.min(f.edges.ref, f.edges.other), `A3/B3: ${f.edges.matched} edges matched of ${f.edges.ref} and ${f.edges.other}, expected at least 99.9 %`);
  ok(sg.suggested === true, 'A3/B3: the pair is not suggested');
  ok(rel.kind === 'mirror' && rel.constant === 63 && rel.share >= 0.999, `A3/B3: levels ${rel.kind} ${rel.constant} in ${rel.share} of the paired visits, expected k ↔ 63 − k in at least 0.999`);
  if (ok(pl.matched, 'A3/B3: no matched differential')) line('A − B (matched)', pl.matched.table.terminal, EXPECT.diff, 0.02);
}
