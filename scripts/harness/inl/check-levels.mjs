// Step L3a of docs/inl-dnl/milestones.md: the levels stage (lib/inl/levels.ts) on the synth fixtures against their truth
// and on the owner's A0/B0 (when found): per log the levels, the runs (direction, full or partial and why, dwell,
// start and end), the codes and the non-monotonic and missing-code reports. Called by check.mjs with the compiled modules.
import { join } from 'node:path';

const p2 = (v) => String(v).padStart(2, '0');
const when = (ms) => {
  const d = new Date(ms);
  return `${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
};
const fmtV = (v) => (Math.abs(v) >= 0.1 ? `${v.toFixed(4)} V` : `${(v * 1e3).toFixed(2)} mV`);
const CAUSE = { 'log-start': 'log starts', 'log-end': 'log ends', gap: 'time gap', reset: 'reset', reversal: 'reversal', jump: 'jump', dwell: 'dwell change' };

/** Visits in runs whose code differs from the truth's (the first settled reading with a code). */
function codeErrors(steps, lv, truth, map = (c) => c) {
  const errs = [];
  steps.visits.forEach((v, i) => {
    const a = lv.visits[i];
    if (a.role !== 'run') return;
    let k = v.settledStart;
    while (k < v.settledEnd - 1 && truth.code[k + truth.loggedFrom] < 0) k++;
    const want = map(truth.code[k + truth.loggedFrom]);
    const got = lv.levels[a.level].code;
    if (want !== got) errs.push(`visit ${i}: ${got} (truth ${want})`);
  });
  return errs;
}

/** Lines describing one log's levels result. */
function describe(lv) {
  const lines = [];
  const c = lv.clustering;
  const measured = lv.levels.filter((l) => l.measured);
  const lo = measured[0];
  const hi = measured[measured.length - 1];
  lines.push(`levels ${lv.levels.length} (${measured.length} measured), codes ${lv.levels[0]?.code}…${lv.levels[lv.levels.length - 1]?.code}, ${lo ? `${fmtV(lo.value)} … ${fmtV(hi.value)}` : '—'}, median step ${fmtV(lv.levelStepV)}; clustering of ${c.long} long visits (≥ ${c.minLen} readings): ${c.centres.length} clusters, natural break ${Number.isFinite(c.ratio) ? c.ratio.toFixed(0) : '—'} at ${fmtV(c.threshold)}${c.clear ? '' : ' (ambiguous)'}; ${lv.ms.toFixed(1)} ms`);
  lv.runs.forEach((r, i) => {
    const cls = lv.runClasses[r.dwellClass];
    const part = r.full ? 'full' : `partial (${[r.missingAtStart ? `${r.missingAtStart} codes missing at the start: ${CAUSE[r.startCause]}` : '', r.missingAtEnd ? `${r.missingAtEnd} missing at the end: ${CAUSE[r.endCause]}` : ''].filter(Boolean).join('; ')})`;
    lines.push(`run ${i + 1}: codes ${r.firstCode} → ${r.lastCode}, ${r.direction > 0 ? 'rising' : 'falling'} in voltage, ${part}, ${r.members.length} visits × ${r.dwell} readings (${(r.dwellMs / 1000).toFixed(2)} s, class ${r.dwellClass}${cls.dominant ? ' dominant' : ''}), ${when(r.startMs)} → ${when(r.endMs)}, by ${r.align}${r.disorder ? `, ${r.disorder} steps against the run` : ''}${r.conflicts ? `, ${r.conflicts} conflicts` : ''}${r.sharedStart ? ', starts at a turnaround' : ''}`);
  });
  const roles = {};
  for (const a of lv.visits) if (a.role !== 'run') roles[a.role] = (roles[a.role] ?? 0) + 1;
  lines.push(`run classes: ${lv.runClasses.map((k) => `${k.runs}×${k.medianDwell}${k.dominant ? ' (dominant)' : ''}`).join(', ')}; outside the runs: ${Object.entries(roles).map(([k, n]) => `${n} ${k}`).join(', ') || 'none'}`);
  lines.push(`non-monotonic: ${lv.nonMonotonic.map((m) => `${m.code} below ${m.prevCode} by ${(-m.steps).toFixed(2)} steps`).join(', ') || 'none'}; missing: ${lv.missing.map((m) => `${m.kind} ${m.kind === 'gap' ? `${m.below}–${m.above} (${m.steps.toFixed(2)} steps)` : m.codes.join(', ')}`).join('; ') || 'none'}${lv.notes.length ? `; notes: ${lv.notes.join(' ')}` : ''}`);
  return lines;
}

export async function checkLevels({ build, ok, ownerViews }) {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const St = require(join(build, 'lib', 'inl', 'steps.js'));
  const S = require(join(build, 'lib', 'inl', 'synth.js'));
  const Sel = require(join(build, 'lib', 'inl', 'selection.js'));
  const Lv = require(join(build, 'lib', 'inl', 'levels.js'));

  console.log('\nlevels, runs and codes (L3a) on the synth fixtures against their truth');
  const { p, n } = S.synthPair(S.ownerPairSpec());
  const fixtures = [
    ['owner A', p.truth, {}, 64, 4],
    ['owner B', n.truth, { direction: 'down' }, 64, 4],
    ['nonmono (gaps filled)', S.synthLog(S.fixtureSpec('nonmono')).truth, { fillGaps: true }, 64, 2],
    ['flags', S.synthLog(S.fixtureSpec('flags')).truth, {}, 64, 2],
  ];
  for (const [label, truth, settings, levels, runs] of fixtures) {
    const view = S.synthView(truth);
    const steps = St.detectSteps(view, Sel.selectionMask(view, Sel.defaultSelection()));
    const lv = Lv.findLevels(steps, settings);
    console.log(`  ${label}`);
    for (const l of describe(lv)) console.log(`    ${l}`);
    const errs = codeErrors(steps, lv, truth);
    ok(errs.length === 0, `${label}: codes differ from the truth at ${errs.slice(0, 6).join(', ')}`);
    ok(lv.levels.length === levels, `${label}: ${lv.levels.length} levels, the truth has ${levels}`);
    ok(lv.runs.length === runs, `${label}: ${lv.runs.length} runs, the truth has ${runs}`);
    const truthRuns = truth.runs.map((r) => r.full).join();
    if (!label.startsWith('nonmono')) ok(lv.runs.map((r) => r.full).join() === truthRuns, `${label}: full runs ${lv.runs.map((r) => r.full).join()}, truth ${truthRuns}`);
    if (label.startsWith('nonmono')) ok(lv.nonMonotonic.length === 1 && lv.nonMonotonic[0].code === 40 && lv.missing.some((m) => m.kind === 'gap' && m.codes.join() === '20'), `${label}: the non-monotonic code 40 and the skipped code 20 are reported`);
  }

  console.log('\nlevels, runs and codes (L3a) on the owner\'s logs (flagged readings left out)');
  if (!ownerViews.length) {
    console.log('  not found on this machine: skipped');
    return;
  }
  const results = {};
  for (const { name, view } of ownerViews) {
    const steps = St.detectSteps(view, Sel.selectionMask(view, Sel.defaultSelection()));
    const lv = Lv.findLevels(steps);
    results[name] = lv;
    console.log(`  ${name}`);
    for (const l of describe(lv)) console.log(`    ${l}`);
  }
  if (ownerViews.length !== 2 || !results.A || !results.B) return;
  // docs/inl-dnl/test-files.md "Runs and the start of each log": 64 levels, a fast partial run (10 s), a full run and a
  // partial run (1350 s) per log, codes 0–63 from the most negative voltage, A falling and B rising. A's fast run ends
  // at 24: its last, 8-reading visit (code 23, where the run was stopped) is marked noisy by the steps stage.
  const want = {
    A: { dir: -1, fast: [63, 24], full: [63, 0], part: [63, 24] },
    B: { dir: 1, fast: [0, 40], full: [0, 63], part: [0, 39] },
  };
  for (const [name, lv] of Object.entries(results)) {
    const w = want[name];
    ok(lv.levels.length === 64 && lv.levels.every((l) => l.measured), `${name}: ${lv.levels.length} levels, test-files.md says 64`);
    ok(lv.levels[0].code === 0 && lv.levels[63].code === 63 && lv.levels[0].value < -6 && Math.abs(lv.levels[63].value) < 1e-3, `${name}: codes 0 (−6.06 V) … 63 (0 V)`);
    ok(lv.nonMonotonic.length === 0 && lv.missing.length === 0, `${name}: no non-monotonic or missing code expected`);
    const shape = lv.runs.map((r) => `${r.firstCode}→${r.lastCode} ${r.full ? 'full' : 'partial'} ×${r.dwell}`).join(', ');
    if (!ok(lv.runs.length === 3, `${name}: runs ${shape}, test-files.md says a fast partial, a full and a partial run`)) continue;
    const [fast, full, part] = lv.runs;
    ok(!fast.full && fast.dwell === 10 && fast.firstCode === w.fast[0] && fast.lastCode === w.fast[1], `${name}: fast run ${fast.firstCode}→${fast.lastCode} ×${fast.dwell}, expected ${w.fast.join('→')} ×10`);
    ok(full.full && full.firstCode === w.full[0] && full.lastCode === w.full[1] && full.dwell >= 1349 && full.dwell <= 1350, `${name}: run 1 ${full.firstCode}→${full.lastCode} ×${full.dwell}`);
    ok(!part.full && part.endCause === 'log-end' && part.firstCode === w.part[0] && part.lastCode === w.part[1], `${name}: run 2 ${part.firstCode}→${part.lastCode} ends by ${part.endCause}`);
    ok(lv.runs.every((r) => r.direction === w.dir), `${name}: runs ${name === 'A' ? 'falling' : 'rising'} in voltage`);
    ok(lv.runClasses.length === 2 && lv.runClasses[full.dwellClass].dominant && lv.runClasses[full.dwellClass] === lv.runClasses[part.dwellClass] && !lv.runClasses[fast.dwellClass].dominant, `${name}: dwell classes 10 s and 1350 s, the long one dominant`);
  }
}
