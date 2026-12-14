// Step L2 of docs/inl-dnl/milestones.md: the steps stage (lib/inl/steps.ts, settling.ts) on the synth fixtures against
// their truth and on the owner's A0/B0 (when found), with a short table per log; `--perf` also times the detector on
// the 1 M and 10 M fixtures (performance.md). Called by check.mjs with the compiled modules.
import { join } from 'node:path';

const fmtV = (v) => {
  const a = Math.abs(v);
  if (!Number.isFinite(v)) return '—';
  if (a >= 1) return `${v.toFixed(3)} V`;
  if (a >= 1e-3) return `${(v * 1e3).toFixed(2)} mV`;
  return `${(v * 1e6).toFixed(1)} µV`;
};

/** One line per log: edges, visits by dwell class, lengths of the dominant class, schedule, trims, settling, noise, time. */
export function summarize(St, r, ms) {
  const dom = r.classes.findIndex((c) => c.dominant);
  const classes = r.classes.map((c) => `${c.visits}×${c.minLen === c.maxLen ? c.minLen : `${c.minLen}–${c.maxLen}`}`).join(', ');
  const dv = r.visits.filter((v) => v.dwellClass === dom && !(v.quality & St.VISIT_CUT));
  const lens = dv.map((v) => v.end - v.start);
  const sig = dv.map((v) => v.sigma).filter((s) => s > 0);
  const s = r.schedule;
  const st = r.settling;
  return {
    edges: r.edges.length,
    transitional: r.segments.filter((g) => g.kind !== 'visit').length,
    classes,
    lengths: lens.length ? `${lens.reduce((a, b) => (b < a ? b : a), Infinity)}–${lens.reduce((a, b) => (b > a ? b : a), -Infinity)}` : '—',
    schedule: s ? `${(s.periodMs / 1000).toFixed(2)} s, ${s.onSchedule} on, ${s.off.length} off, ${s.missingMs.length} missing` : 'none',
    trims: `${r.resolved.leadTrim} / ${r.resolved.trailTrim}`,
    settling: `rule ${st.leadRule}/${st.trailRule}${st.tauReadings !== null ? `, τ ${st.tauReadings.toFixed(2)} rd, ${st.settleS.toFixed(3)} s to ${st.tolLsb} LSB` : ', no exponential'}`,
    noise: sig.length ? `${fmtV(sig.reduce((a, b) => (b < a ? b : a), Infinity))} – ${fmtV(sig.reduce((a, b) => (b > a ? b : a), -Infinity))}` : '—',
    w: r.resolved.w,
    minStep: fmtV(r.resolved.minStep),
    time: `${ms.toFixed(0)} ms`,
  };
}

export function printTable(rows) {
  const head = ['log', 'w', 'edges', 'trans.', 'visits by class', 'dominant lengths', 'schedule', 'trims', 'settling', 'σ (dominant)', 'time'];
  const keys = ['log', 'w', 'edges', 'transitional', 'classes', 'lengths', 'schedule', 'trims', 'settling', 'noise', 'time'];
  const cells = [head, ...rows.map((r) => keys.map((k) => String(r[k])))];
  const wd = head.map((_, k) => Math.max(...cells.map((c) => c[k].length)));
  for (const c of cells) console.log(`  ${c.map((v, k) => v.padEnd(wd[k])).join('  ')}`);
}

const timed = (fn) => {
  const t = performance.now();
  const r = fn();
  return { r, ms: performance.now() - t };
};

export async function checkSteps({ build, ok, ownerViews, perf }) {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const St = require(join(build, 'lib', 'inl', 'steps.js'));
  const T = require(join(build, 'lib', 'inl', 'types.js'));
  const S = require(join(build, 'lib', 'inl', 'synth.js'));
  const Sel = require(join(build, 'lib', 'inl', 'selection.js'));
  const C = require(join(build, 'lib', 'inl', 'synthCheck.js'));
  const K = { ...St, ...T };

  console.log('\nsteps (L2) on the synth fixtures against their truth');
  const rows = [];
  const fixtures = [];
  {
    const { p, n } = S.synthPair(S.ownerPairSpec());
    fixtures.push(['owner A', p.truth, 1], ['owner B', n.truth, 1]);
  }
  for (const name of ['nonmono', 'flags']) fixtures.push([name, S.synthLog(S.fixtureSpec(name)).truth, 1]);
  // A 1-LSB staircase at noise 0.2 LSB (no false edge, every edge found) and a slow-settling fast log (τ = 8 readings).
  fixtures.push(['noise 0.2 LSB', S.synthLog({ name: 'N', seed: 5, startMs: Date.UTC(2026, 11, 1), intervalMs: 1000, noise: { whiteV: 0.2e-3, ppm: 0, flickerV: 0 }, settleTauS: 0.05, dac: { codes: 64, zeroV: 0, lsbV: 1e-3, randomLsb: 0.05, seed: 6 }, steps: [{ kind: 'run', dir: 1, dwell: 120 }, { kind: 'run', dir: -1, dwell: 120 }] }).truth, 0]);
  const slow = { name: 'T', seed: 9, startMs: Date.UTC(2026, 11, 1), intervalMs: 10, noise: { whiteV: 2e-6, ppm: 0, flickerV: 0 }, settleTauS: 0.08, edgePhase: 0.5, dac: { codes: 32, zeroV: 0, lsbV: 1e-3, randomLsb: 0.02, seed: 10 }, steps: [{ kind: 'run', dir: 1, dwell: 400 }, { kind: 'run', dir: -1, dwell: 400 }] };
  fixtures.push(['settling τ 8 rd', S.synthLog(slow).truth, 0]);
  for (const [label, truth, flicker] of fixtures) {
    truth.flicker = flicker;
    const view = S.synthView(truth);
    const mask = Sel.selectionMask(view, Sel.defaultSelection());
    const { r, ms } = timed(() => St.detectSteps(view, mask));
    const rep = C.stepsAgainstTruth(r, truth, view);
    rows.push({ log: label, ...summarize(K, r, ms) });
    const what = `${label}: ${rep.within1}/${rep.truthEdges} truth edges within one reading, ${rep.falseEdges.length} false, ${rep.within3se}/${rep.matched} means within 3 SE (worst ${rep.worstZ.toFixed(1)})`;
    console.log(`  ${what}`);
    ok(rep.missed.length === 0, `${label}: edges not found within one reading at ${rep.missed.slice(0, 8).join(', ')}`);
    ok(rep.falseEdges.length === 0, `${label}: false edges at ${rep.falseEdges.slice(0, 8).join(', ')}`);
    // Fixtures with 1/f noise (owner, nonmono, flags): the truth holds none of it, so their means are reported only.
    if (truth.flicker === 0) ok(rep.within3se >= 0.95 * rep.matched && rep.matched > 0, `${label}: means within 3 SE ${rep.within3se}/${rep.matched}`);
    if (label.startsWith('settling')) {
      const want = 0.08 * Math.log(1 / 0.1);
      const got = r.settling.settleS;
      console.log(`  ${label}: settling suggestion ${got === null ? '—' : got.toFixed(3)} s, expected τ·ln(1/0.1) = ${want.toFixed(3)} s; lead trim ${r.resolved.leadTrim} readings`);
      ok(got !== null && Math.abs(got - want) <= 0.2 * want, `${label}: settling ${got} s not within 20 % of ${want.toFixed(3)} s`);
    }
  }
  printTable(rows);

  console.log('\nsteps (L2) on the owner\'s logs');
  if (!ownerViews.length) console.log('  not found on this machine: skipped');
  else {
    const orows = [];
    for (const { name, view } of ownerViews) {
      for (const [how, sel] of [['all readings', { ...Sel.defaultSelection(), flagMask: 0 }], ['flags out', Sel.defaultSelection()]]) {
        const mask = Sel.selectionMask(view, sel);
        const { r, ms } = timed(() => St.detectSteps(view, mask));
        orows.push({ log: `${name} (${how})`, ...summarize(K, r, ms), r });
      }
    }
    printTable(orows);
    if (ownerViews.length === 2) {
      // docs/inl-dnl/test-files.md "Steps (L2)": edges 150 / 149 with every reading and 149 / 147 with flagged readings
      // left out, dwell 1349–1350 readings, steps every 1350 s, trims 1 and 1.
      const want = { A: [150, 149], B: [149, 147] };
      for (const row of orows) {
        const name = row.log[0];
        const r = row.r;
        const e = want[name][row.log.includes('all readings') ? 0 : 1];
        ok(r.edges.length === e, `${row.log}: ${r.edges.length} edges, test-files.md says ${e}`);
        ok(row.lengths === '1349–1350', `${row.log}: dominant visit lengths ${row.lengths}, test-files.md says 1349–1350`);
        ok(r.schedule && Math.abs(r.schedule.periodMs / 1000 - 1350) < 1, `${row.log}: schedule ${row.schedule}`);
        ok(r.resolved.leadTrim === 1 && r.resolved.trailTrim === 0, `${row.log}: trims ${row.trims}, test-files.md says 1 / 0`);
      }
    }
  }

  if (perf) {
    console.log('\nsteps (L2) timing on the 1M and 10M fixtures (performance.md: all stages ≤ 2 s and ≤ 20 s)');
    const prow = [];
    for (const name of ['1M', '10M']) {
      const tg = performance.now();
      const truth = S.synthLog(S.fixtureSpec(name)).truth;
      const view = S.synthView(truth);
      const gen = performance.now() - tg;
      const mask = Sel.selectionMask(view, Sel.defaultSelection());
      const times = [];
      let r = null;
      for (let k = 0; k < (name === '1M' ? 5 : 3); k++) {
        const t = timed(() => St.detectSteps(view, mask));
        times.push(t.ms);
        r = t.r;
      }
      times.sort((a, b) => a - b);
      const med = times[times.length >> 1];
      const rep = C.stepsAgainstTruth(r, truth, view);
      console.log(`  synth-${name}: ${view.n} readings (generated in ${(gen / 1000).toFixed(1)} s); detector median ${(med / 1000).toFixed(2)} s of ${times.length} (${Object.entries(r.timings).map(([k, v]) => `${k} ${v.toFixed(0)} ms`).join(', ')}); ${rep.within1}/${rep.truthEdges} edges within one reading, ${rep.falseEdges.length} false, ${rep.within3se}/${rep.matched} means within 3 SE`);
      prow.push({ log: `synth-${name}`, ...summarize(K, r, med) });
      ok(rep.missed.length === 0 && rep.falseEdges.length === 0, `synth-${name}: ${rep.missed.length} missed, ${rep.falseEdges.length} false edges`);
      ok(med <= (name === '1M' ? 2000 : 20000), `synth-${name}: detector ${med.toFixed(0)} ms over the whole-pipeline budget`);
    }
    printTable(prow);
  }
}
