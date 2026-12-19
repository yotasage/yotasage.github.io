// The owner's A3/B3 (docs/inl-dnl/test-files.md, notes-A3-steps.md, notes-A3-pairs.md): 1.3 M readings each at 200 ms,
// a 64-code sawtooth with 5 readings per code and most edges inside a reading. Both files through the analysis core
// with default settings, as a pair: the steps stage (window, trims, edges), levels and runs, the terminal-line
// linearity of each side and of the matched differential, the pair's clock, suggestion and relation, and the time.
// The values are those of 2026-12-14; the bars are loose enough for a small change of a rule and catch the state the
// logs were first opened in (window 6 and 4 levels, INL of ±2.8 LSB, a pair that was not suggested, 294 s).
// K1: the A8 case (--a A8.CSV --b B8.CSV, notes-A8.md: 513 k readings each, the same sawtooth on −6.07 … 0 V, 28.5 h)
// with its own values, and the clock to the millisecond against the truth from Instrument control's PC-clock files.
// K3: the bench case (--a HMC8012_029970603_5.CSV --b HMC8012_029645241_5.CSV, Instrument control's PC-clock files of
// the same meters): paired at the PC clock with no vote (BL577), A8/B8's results.
// Every case: no "ambiguous" note for an offset whole runs away (BL517).
// K6b (BL291): the drift-corrected bars of A, B and A − B without → with the drift model's coefficient uncertainty,
// printed (check-drift.mjs's modelBars).
// Called by check.mjs with --only a3 (npm run a3: 45 s to 1.5 min and 2.5 GB of heap, so not part of npm run check);
// the files (owner-files.mjs: --a and --b, default A3.CSV and B3.CSV) are read by exact path from --a3-dir, else --dir.
import { readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { modelBars } from './check-drift.mjs';

const CASES = {
  A3: {
    seconds: 180, runs: 4072, full: 3950,
    A: { edges: 260592, lsbMv: 96.2386, dnl: -0.1791, inl: -0.0907 },
    B: { edges: 260563, lsbMv: 96.26, dnl: -0.1758, inl: -0.0894 },
    diff: { lsbMv: 192.4994, dnl: -0.1774, inl: 0.089 },
    // P and N step at the same instant; the meters' clocks were set 8 ms apart three days before the logs end.
    clock: { aheadMs: 700, tolMs: 300, ppm: -2.04, tolPpm: 0.2 },
  },
  A8: {
    seconds: 90, runs: 1609, full: 1580,
    A: { edges: 102886, lsbMv: 96.3184, dnl: -0.1721, inl: -0.0871 },
    B: { edges: 102888, lsbMv: 96.3377, dnl: -0.1688, inl: -0.0861 },
    diff: { lsbMv: 192.6563, dnl: -0.1704, inl: 0.0856 },
    // The truth from the bench's PC-clock files (notes-A8.md step 3): B 19.039 s ahead at the centre, −1.660 ppm.
    clock: { aheadMs: 19038.6, tolMs: 1, ppm: -1.663, tolPpm: 0.01 },
  },
  // K3, BL577: Instrument control's own files of the same two meters (notes-A8.md, notes-K0.md), stamped by the PC
  // clock: paired at that clock with no vote; the results are A8/B8's.
  bench: {
    seconds: 90, runs: 1608, full: 1580,
    A: { edges: 102876, lsbMv: 96.3184, dnl: -0.1721, inl: -0.0871 },
    B: { edges: 102877, lsbMv: 96.3377, dnl: -0.1688, inl: -0.0861 },
    diff: { lsbMv: 192.6559, dnl: -0.1705, inl: 0.0857 },
    clock: { known: true, aheadMs: 0, tolMs: 0, measuredTolMs: 20, ppm: 0, tolPpm: 0.05 },
  },
};

export async function checkA3({ build, ok, owner: ownerSet }) {
  const require = createRequire(import.meta.url);
  const { InlCore } = require(join(build, 'lib', 'inl', 'worker', 'core.js'));
  const owner = ownerSet.all;
  const name0 = owner.map((f) => f.name).join(' ');
  const C = /HMC8012_/i.test(name0) ? CASES.bench : /A8/i.test(name0) ? CASES.A8 : CASES.A3;
  const tag = C === CASES.bench ? 'bench files' : C === CASES.A8 ? 'A8/B8' : 'A3/B3';
  console.log(`\nthe owner's ${owner.map((f) => f.name).join(' + ')} through the core, default settings (${ownerSet.dir})`);
  if (ownerSet.missing.length) {
    console.log('  not found on this machine: skipped');
    return;
  }
  const t0 = performance.now();
  const core = new InlCore();
  const files = owner.map((f) => ({ name: f.name, data: new Uint8Array(readFileSync(f.path)), lastModified: statSync(f.path).mtimeMs }));
  const opened = await core.open(files);
  // The bench files' logs are named by their stems: A is the first file's, B the second's.
  const [a, b] = C === CASES.bench
    ? owner.map((f) => opened.logs.find((l) => l.parts.some((id) => id.startsWith(f.name)))?.id)
    : ['A', 'B'].map((n) => opened.logs.find((l) => l.name === n)?.id);
  if (!ok(a && b, `${tag}: logs A and B`)) return;
  const r = await core.analyse({ v: 1, pairs: [{ p: a, n: b }] });
  const s = (performance.now() - t0) / 1000;
  const st = r.stats.stages;
  console.log(`  open ${(opened.stats.ms / 1000).toFixed(1)} s, analyse ${(r.stats.ms / 1000).toFixed(1)} s (steps ${(st.steps.ms / 1000).toFixed(1)}, levels ${(st.levels.ms / 1000).toFixed(1)}, pairs ${(st.pairs.ms / 1000).toFixed(1)}, linearity ${(st.linearity.ms / 1000).toFixed(1)}, its longest step ${st.linearity.longestStepMs.toFixed(0)} ms; longest slice ${(r.stats.longestSliceMs / 1000).toFixed(1)} s)`);
  ok(s <= C.seconds, `${tag}: ${s.toFixed(0)} s from the files to the result, over ${C.seconds} s`);

  const line = (name, T, e, tolLsb) => {
    console.log(`  ${name}: LSB ${(T.lsb * 1e3).toFixed(4)} mV, max |DNL| ${T.maxDnl.value.toFixed(4)} LSB at ${T.maxDnl.code}, max |INL| ${T.maxInl.value.toFixed(4)} LSB at ${T.maxInl.code}`);
    ok(Math.abs(T.lsb * 1e3 - e.lsbMv) <= tolLsb, `${tag} ${name}: LSB ${(T.lsb * 1e3).toFixed(4)} mV, expected ${e.lsbMv} ± ${tolLsb}`);
    ok(Math.abs(T.maxDnl.value - e.dnl) <= 0.002 && [31, 32].includes(T.maxDnl.code), `${tag} ${name}: max |DNL| ${T.maxDnl.value} at ${T.maxDnl.code}, expected ${e.dnl} ± 0.002 at the step 31→32`);
    ok(Math.abs(T.maxInl.value - e.inl) <= 0.002 && [31, 32].includes(T.maxInl.code), `${tag} ${name}: max |INL| ${T.maxInl.value} at ${T.maxInl.code}, expected ${e.inl} ± 0.002 at mid-scale`);
  };

  const pair = r.pairs[0];
  const pl = pair.linearity.value.linearity;
  for (const [name, id, side] of [['A', a, pl.p], ['B', b, pl.n]]) {
    const log = r.logs.find((l) => l.log === id);
    const sr = log.steps.value;
    const lv = log.levels.value;
    const full = lv.runs.filter((q) => q.full).length;
    const ties = lv.notes.filter((n) => /near tie/.test(typeof n === 'string' ? n : JSON.stringify(n))).length;
    const e = C[name];
    console.log(`  ${name}: window ${sr.resolved.w}, trims ${sr.resolved.leadTrim}/${sr.resolved.trailTrim}, ${sr.edges.length} edges, ${sr.visits.length} visits; ${lv.levels.length} levels, ${lv.runs.length} runs (${full} full), ${ties} near-tie notes`);
    ok(sr.resolved.w === 2 && sr.resolved.leadTrim === 1 && sr.resolved.trailTrim === 0, `${tag} ${name}: window ${sr.resolved.w}, trims ${sr.resolved.leadTrim}/${sr.resolved.trailTrim}, expected 2 and 1/0`);
    ok(Math.abs(sr.edges.length - e.edges) <= 200, `${tag} ${name}: ${sr.edges.length} edges, expected ${e.edges} ± 200`);
    ok(lv.levels.length === 64, `${tag} ${name}: ${lv.levels.length} levels, expected 64`);
    ok(Math.abs(lv.runs.length - C.runs) <= 10 && full >= C.full, `${tag} ${name}: ${lv.runs.length} runs (${full} full), expected ${C.runs} ± 10 with at least ${C.full} full`);
    ok(ties <= 5, `${tag} ${name}: ${ties} runs placed with a near tie, expected at most 5`);
    line(name, side.table.terminal, e, 0.01);
  }

  const pr = pair.pair.value;
  const sg = pr.suggestion;
  const rel = pr.relation;
  console.log(`  pair: suggested ${sg.suggested}, edges coinciding ${JSON.stringify(sg.coincide)}; levels ${rel.kind} ${rel.constant} in ${(rel.share * 100).toFixed(3)} % of ${rel.pairs} paired visits`);
  // The clock: of the offsets a whole sawtooth apart, which all match the edges, the fit must find the true one.
  const f = pr.fit;
  const k = C.clock;
  console.log(`  clock: ${f.method}, edges ${f.relation}, reference ${pr.clocks?.ref}, B ${f.aheadMs.toFixed(1)} ms ahead at the centre, rate ${f.rate.ppm.toFixed(3)} ppm, ${f.edges.matched} of ${f.edges.other} edges matched; the fit's work took ${f.ms.toFixed(0)} ms, the pairs stage ${(st.pairs.ms / 1000).toFixed(2)} s with its longest step ${st.pairs.longestStepMs.toFixed(0)} ms`);
  ok(f.method === 'edges' && f.relation === 'opposite', `${tag}: clock by ${f.method}, edges ${f.relation}, expected edges and opposite`);
  if (k.known) {
    // BL577: the PC clock is kept (no vote); the edges' own offset is reported beside it.
    console.log(`  PC clocks: ${f.known ?? 'not recognised'}, vote peak ${f.vote.peak}; the matched edges put B ${f.diffMs.median.toFixed(1)} ms ahead (median; ${f.diffMs.min.toFixed(0)} … ${f.diffMs.max.toFixed(0)} ms), residual ${f.residual.rmsReadings.toFixed(3)} readings rms`);
    ok(f.known === 'pc-clock' && f.vote.peak === 0 && f.clock.offsetMs === 0 && f.clock.ratePpm === 0, `${tag}: the PC clocks are not kept with no vote (${f.known}, vote ${f.vote.peak}, clock ${JSON.stringify(f.clock)})`);
    ok(Math.abs(f.diffMs.median) <= k.measuredTolMs, `${tag}: the matched edges put B ${f.diffMs.median} ms ahead, expected within ${k.measuredTolMs} ms of the PC clocks`);
  }
  ok(Math.abs(f.aheadMs - k.aheadMs) <= k.tolMs, `${tag}: B ${f.aheadMs.toFixed(1)} ms ahead, expected ${k.aheadMs} ± ${k.tolMs} ms`);
  ok(Math.abs(f.rate.ppm - k.ppm) <= k.tolPpm, `${tag}: rate ${f.rate.ppm.toFixed(3)} ppm, expected ${k.ppm} ± ${k.tolPpm}`);
  console.log(`  clock notes: ${f.notes.length ? f.notes.join(' | ') : 'none'}`);
  // BL517: an offset whole runs (63.85 s) away pairs the same codes and is not "ambiguous" (A8 before K1: 510.8 s).
  const run = 63850;
  for (const n of f.notes.filter((x) => /ambiguous/.test(x))) {
    const away = Math.abs(Number(/offset (-?[\d.]+) s away/.exec(n)?.[1]) * 1000);
    const r = away % run;
    ok(Math.min(r, run - r) > 2000, `${tag}: an offset whole runs away is called ambiguous: ${n}`);
  }
  ok(f.edges.matched >= 0.999 * Math.min(f.edges.ref, f.edges.other), `${tag}: ${f.edges.matched} edges matched of ${f.edges.ref} and ${f.edges.other}, expected at least 99.9 %`);
  ok(sg.suggested === true, `${tag}: the pair is not suggested`);
  ok(rel.kind === 'mirror' && rel.constant === 63 && rel.share >= 0.999, `${tag}: levels ${rel.kind} ${rel.constant} in ${rel.share} of the paired visits, expected k ↔ 63 − k in at least 0.999`);
  if (ok(pl.matched, `${tag}: no matched differential`)) line('A − B (matched)', pl.matched.table.terminal, C.diff, 0.02);

  // K6b (BL291): the drift-corrected bars without → with the model's coefficient uncertainty (95 % half-widths, LSB).
  const Li = require(join(build, 'lib', 'inl', 'linearity.js'));
  const D = require(join(build, 'lib', 'inl', 'drift.js'));
  console.log("  K6b: the drift-corrected bars without → with the drift model's coefficient uncertainty (BL291)");
  for (const [name, id] of [['A', a], ['B', b]]) {
    const log = r.logs.find((l) => l.log === id);
    const lin = log.linearity.value;
    const sr = log.steps.value;
    const lv = log.levels.value;
    if (!lin.drift) continue;
    const recs = D.withTimes(Li.levelRecords(sr, lv), (v) => (sr.visits[v].startMs + sr.visits[v].endMs) / 2);
    console.log(`    ${modelBars({ Li, name, drift: lin.drift, recs, runs: Li.runMeta(lv), lset: lin.linearity.settings, fixed: lin.linearity.idealUsed }).text}`);
  }
  const pd = pair.linearity.value.drift;
  if (pd && pl.matched) {
    const pLv = r.logs.find((l) => l.log === a).levels.value;
    const recs = D.withTimes(Li.pairRecords(pr, pLv, 'diff'), (i) => (pr.pairs[i].startMs + pr.pairs[i].endMs) / 2);
    console.log(`    ${modelBars({ Li, name: 'A − B', drift: pd, recs, runs: Li.runMeta(pLv), lset: pl.matched.settings, fixed: pl.matched.idealUsed }).text}`);
  }
}
