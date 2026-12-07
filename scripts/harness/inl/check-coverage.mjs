// Coverage study of the linearity stage's error bars (step L4b of docs/inl-dnl/milestones.md; D23 of decisions.md):
// owner-like synthetic pairs with run-to-run changes drawn at random for every long run (an offset, the top bit's weight
// and small changes of the other bits, as the owner's logs show), a temperature drift whose phase differs per run and
// 1/f noise. The truth is the DAC's expected transfer (the levels the run-to-run changes scatter about, zero mean), and
// a code counts as covered when its true INL (terminal and best-fit line, against the truth's own line) or DNL lies
// within the reported 95 % interval (the coverage factor `inlK`/`dnlK`, Student t; 2 when the stage gives none) and,
// for comparison, within ±2 standard uncertainties. Without drift the bars must not be grossly too wide.
// Called by check.mjs with the compiled modules; `--coverage N` sets the seeds per case (default 40).
import { createRequire } from 'node:module';
import { join } from 'node:path';

const pct = (x) => `${(100 * x).toFixed(1)} %`;

export async function checkCoverage({ build, ok, seeds = 40, quiet = false }) {
  const require = createRequire(import.meta.url);
  const St = require(join(build, 'lib', 'inl', 'steps.js'));
  const S = require(join(build, 'lib', 'inl', 'synth.js'));
  const Sel = require(join(build, 'lib', 'inl', 'selection.js'));
  const Lv = require(join(build, 'lib', 'inl', 'levels.js'));
  const Pr = require(join(build, 'lib', 'inl', 'pairs.js'));
  const Li = require(join(build, 'lib', 'inl', 'linearity.js'));
  const side = (view) => {
    const mask = Sel.selectionMask(view, Sel.defaultSelection());
    const steps = St.detectSteps(view, mask);
    return { view, steps, levels: Lv.findLevels(steps), mask };
  };
  // A run's change against the DAC's own levels: offset 0.5 mV, top bit 0.6 mV, other bits 0.05 mV (standard deviations).
  const randomShift = (g, bits) => ({ offsetV: 0.5e-3 * g(), bitsV: Array.from({ length: bits }, (_, b) => (b === bits - 1 ? 0.6e-3 : 0.05e-3) * g()) });

  const tally = () => ({ inlT: [0, 0, 0], inlB: [0, 0, 0], dnl: [0, 0, 0], one: [0, 0, 0] });
  const add = (t, key, err, u, k) => {
    if (!(u > 0)) return;
    t[key][0] += err <= k * u ? 1 : 0;
    t[key][1] += err <= 2 * u ? 1 : 0;
    t[key][2]++;
  };
  const count = (tl, table, truth) => {
    const T = table.terminal;
    const B = table.best;
    for (let i = 0; i < table.levels.length; i++) {
      const lv = table.levels[i];
      const c = lv.code;
      const kT = T.inlK ? T.inlK[i] : 2;
      add(tl, 'inlT', Math.abs(T.inl[i] - truth.inl[c]), T.inlU[i], kT);
      add(tl, 'inlB', Math.abs(B.inl[i] - truth.inlBest[c]), B.inlU[i], B.inlK ? B.inlK[i] : 2);
      if (lv.visits === 1) add(tl, 'one', Math.abs(T.inl[i] - truth.inl[c]), T.inlU[i], kT);
    }
    for (let i = 0; i < table.steps.length; i++) {
      if (table.steps[i].span !== 1) continue;
      add(tl, 'dnl', Math.abs(T.dnl[i] - truth.dnl[table.steps[i].code]), T.dnlU[i], T.dnlK ? T.dnlK[i] : 2);
    }
  };
  const share = (x) => (x[2] ? x[0] / x[2] : NaN);
  const share2 = (x) => (x[2] ? x[1] / x[2] : NaN);

  const cases = [
    { name: 'drift, 2 long runs', drift: true, runs: 2 },
    { name: 'drift, 3 long runs', drift: true, runs: 3 },
    { name: 'no drift, 2 long runs', drift: false, runs: 2 },
    { name: 'no drift, 3 long runs', drift: false, runs: 3 },
  ];
  const results = [];
  const t0 = performance.now();
  for (const cs of cases) {
    const P = tally();
    const D = tally();
    for (let s = 0; s < seeds; s++) {
      const seed = 7000 + 97 * s;
      const spec = S.ownerPairSpec({ runs: cs.runs, seed, filesPerLog: 1 });
      const g = S.normal(S.rng(seed ^ 0x5bd1e995));
      if (cs.drift) {
        // Run 0 is the fast trial run (another dwell class, left out of the result).
        spec.p.runShifts = [undefined, ...Array.from({ length: cs.runs }, () => randomShift(g, 6))];
        spec.n.runShifts = [undefined, ...Array.from({ length: cs.runs }, () => randomShift(g, 6))];
        spec.p.drift = { tempcoPpm: 3, tempAmpK: 2, tempPeriodH: 31 };
      } else {
        spec.p.runShifts = undefined;
        spec.n.runShifts = undefined;
        spec.p.drift = undefined;
      }
      const { p, n } = S.synthPair(spec);
      const sp = side(S.synthView(p.truth));
      const sn = side(S.synthView(n.truth));
      count(P, Li.analyseLinearity(sp.steps, sp.levels).table, p.truth.linearity);
      const pair = Pr.analysePair(sp, sn);
      const pl = Li.analysePairLinearity(sp, sn, pair);
      const diff = Float64Array.from(p.truth.levels, (v, k) => v - (2 * spec.cmV - n.truth.levels[k]));
      count(D, pl.matched.table, S.linearityTruth(diff));
    }
    results.push({ ...cs, P, D });
  }
  const ms = performance.now() - t0;
  if (!quiet) {
    console.log(`\ncoverage of the error bars (L4b): ${seeds} owner-like synth pairs per case, truth = the DAC's expected transfer; share of codes within the 95 % interval (within ±2 u)`);
    for (const r of results) {
      for (const [who, t] of [['P', r.P], ['A − B matched', r.D]]) {
        console.log(`    ${r.name.padEnd(22)} ${who.padEnd(14)} INL terminal ${pct(share(t.inlT))} (${pct(share2(t.inlT))}), best fit ${pct(share(t.inlB))} (${pct(share2(t.inlB))}), DNL ${pct(share(t.dnl))} (${pct(share2(t.dnl))}); codes with one visit ${pct(share(t.one))} of ${t.one[2]}`);
      }
    }
    console.log(`    ${(ms / 1000).toFixed(1)} s`);
  }
  return results.map((r) => ({
    name: r.name, drift: r.drift,
    shares: [r.P, r.D].flatMap((t) => [share(t.inlT), share(t.inlB), share(t.dnl)]),
  }));
}
