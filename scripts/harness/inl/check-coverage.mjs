// Coverage study of the linearity stage's error bars (step L4b of docs/inl-dnl/milestones.md; D23 of decisions.md;
// widened by step K6b, BL246 and BL291, docs/inl-dnl/notes-K6b.md): owner-like synthetic pairs with run-to-run changes
// drawn at random for every long run (an offset, the top bit's weight and small changes of the other bits, as the
// owner's logs show), a temperature drift whose phase differs per run and 1/f noise; and K6b's cases: 4 and 6 long
// runs, a segmented DAC (2 thermometer MSBs over 4 binary bits) whose segments move between runs, a 7-bit DAC logged on
// its even codes only (code step 2), offset and gain changes alone between runs, and the drift path (the corrected
// levels of lib/inl/drift.ts with o(t) and g(t) drawn at random, alternating short runs and owner-like long ones). The
// truth is the DAC's expected transfer (the levels the run-to-run changes scatter about, zero mean) on the codes the
// table holds, and a code counts as covered when its true INL (terminal and best-fit line, against the truth's own
// line) or DNL lies within the reported 95 % interval (the coverage factor `inlK`/`dnlK`, Student t; 2 when the stage
// gives none) and, for comparison, within ±2 standard uncertainties. `focus` codes are where a moved bit or segment
// switches on (K6a: the average over the codes hides an under-coverage there, which K6c's run model is for).
// Called by check.mjs with the compiled modules; `--coverage N` sets the seeds per case; `--cases a,b` picks cases by
// their key; `--cov-first N` starts the seeds elsewhere (7000; K27d looked at others too).
import { createRequire } from 'node:module';
import { join } from 'node:path';

const pct = (x) => (Number.isFinite(x) ? `${(100 * x).toFixed(1)} %` : '—');

/** The INL (terminal and best fit) and DNL of `levels` (indexed by code) on the listed codes, per code (Maps). */
export function truthOn(levels, codes) {
  const c = [...codes].sort((a, b) => a - b);
  const L = c.length;
  const v = c.map((k) => levels[k]);
  const lsb = (v[L - 1] - v[0]) / (c[L - 1] - c[0]);
  const inl = new Map();
  const dnl = new Map();
  for (let i = 0; i < L; i++) {
    inl.set(c[i], (v[i] - (v[0] + (c[i] - c[0]) * lsb)) / lsb);
    if (i) dnl.set(c[i], (v[i] - v[i - 1]) / ((c[i] - c[i - 1]) * lsb) - 1);
  }
  const mc = c.reduce((s, x) => s + x, 0) / L;
  const mv = v.reduce((s, x) => s + x, 0) / L;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < L; i++) {
    sxx += (c[i] - mc) ** 2;
    sxy += (c[i] - mc) * (v[i] - mv);
  }
  const b = sxy / sxx;
  const inlBest = new Map(c.map((k, i) => [k, (v[i] - (mv + (k - mc) * b)) / b]));
  return { inl, inlBest, dnl };
}

export async function checkCoverage({ build, seeds = 40, quiet = false, only = null, first = 7000 }) {
  const require = createRequire(import.meta.url);
  const St = require(join(build, 'lib', 'inl', 'steps.js'));
  const S = require(join(build, 'lib', 'inl', 'synth.js'));
  const Sel = require(join(build, 'lib', 'inl', 'selection.js'));
  const Lv = require(join(build, 'lib', 'inl', 'levels.js'));
  const Pr = require(join(build, 'lib', 'inl', 'pairs.js'));
  const Li = require(join(build, 'lib', 'inl', 'linearity.js'));
  const D = require(join(build, 'lib', 'inl', 'drift.js'));
  const side = (view, lv = {}) => {
    const mask = Sel.selectionMask(view, Sel.defaultSelection());
    const steps = St.detectSteps(view, mask);
    return { view, steps, levels: Lv.findLevels(steps, lv), mask };
  };
  // A run's change against the DAC's own levels: offset 0.5 mV, top bit 0.6 mV, other bits 0.05 mV (standard deviations).
  const randomShift = (g, bits) => ({ offsetV: 0.5e-3 * g(), bitsV: Array.from({ length: bits }, (_, b) => (b === bits - 1 ? 0.6e-3 : 0.05e-3) * g()) });
  // Segmented: offset 0.5 mV, each of the 3 segments 0.4 mV, the 4 binary bits 0.05 mV.
  const segmentShift = (g) => ({ offsetV: 0.5e-3 * g(), bitsV: [0, 1, 2, 3].map(() => 0.05e-3 * g()), segmentsV: [0, 1, 2].map(() => 0.4e-3 * g()), thermometerMsbs: 2 });
  // Offset and gain alone: 0.5 mV and 50 ppm.
  const gainShift = (g) => ({ offsetV: 0.5e-3 * g(), gainPpm: 50 * g() });

  // K6c: the run model's INL bars (the stage's inlU) and D23's kept beside them (inlUD23, inlKD23, dnlKD23; the same
  // bars without a run model), tallied side by side; DNL keeps D23's variance with the drift term joined as for INL.
  const tally = () => ({ inlT: [0, 0, 0], inlB: [0, 0, 0], dnl: [0, 0, 0], one: [0, 0, 0], focus: [0, 0, 0], d23T: [0, 0, 0], d23B: [0, 0, 0], d23D: [0, 0, 0], d23F: [0, 0, 0] });
  const add = (t, key, err, u, k) => {
    if (!(u > 0)) return;
    t[key][0] += err <= k * u ? 1 : 0;
    t[key][1] += err <= 2 * u ? 1 : 0;
    t[key][2]++;
  };
  const count = (tl, table, levels, focus, codeStep) => {
    const T = table.terminal;
    const B = table.best;
    const truth = truthOn(levels, table.levels.map((l) => l.code));
    const fset = new Set(focus);
    for (let i = 0; i < table.levels.length; i++) {
      const lv = table.levels[i];
      const c = lv.code;
      const kT = T.inlK ? T.inlK[i] : 2;
      const e = Math.abs(T.inl[i] - truth.inl.get(c));
      const eB = Math.abs(B.inl[i] - truth.inlBest.get(c));
      add(tl, 'inlT', e, T.inlU[i], kT);
      add(tl, 'inlB', eB, B.inlU[i], B.inlK ? B.inlK[i] : 2);
      add(tl, 'd23T', e, (T.inlUD23 ?? T.inlU)[i], (T.inlKD23 ?? T.inlK)[i]);
      add(tl, 'd23B', eB, (B.inlUD23 ?? B.inlU)[i], (B.inlKD23 ?? B.inlK)[i]);
      if (lv.visits === 1) add(tl, 'one', e, T.inlU[i], kT);
      if (fset.has(c)) {
        add(tl, 'focus', e, T.inlU[i], kT);
        add(tl, 'd23F', e, (T.inlUD23 ?? T.inlU)[i], (T.inlKD23 ?? T.inlK)[i]);
      }
    }
    for (let i = 0; i < table.steps.length; i++) {
      if (table.steps[i].span !== codeStep) continue;
      const e = Math.abs(T.dnl[i] - truth.dnl.get(table.steps[i].code));
      add(tl, 'dnl', e, T.dnlU[i], T.dnlK ? T.dnlK[i] : 2);
      add(tl, 'd23D', e, T.dnlU[i], (T.dnlKD23 ?? T.dnlK)[i]);
    }
  };
  const share = (x) => (x[2] ? x[0] / x[2] : NaN);
  const share2 = (x) => (x[2] ? x[1] / x[2] : NaN);

  // The owner-like pair with a case's changes. `bounds`: the shares check.mjs asks of 24 seeds (notes-K6b.md and
  // notes-K6c.md have each case's 200-seed shares; with K6c's run model the owner-like drift path no longer
  // under-covers, and offset and gain alone, the 2-run drift case and the drift path cover up to 98–99 %).
  const owner = (o) => ({ kind: 'owner', focus: [31, 32], codeStep: 1, ...o });
  const cases = [
    owner({ key: 'temp2', name: 'drift, 2 long runs', drift: true, runs: 2, shift: 'bits', bounds: [0.88, 0.999] }),
    owner({ key: 'temp3', name: 'drift, 3 long runs', drift: true, runs: 3, shift: 'bits' }),
    owner({ key: 'none2', name: 'no drift, 2 long runs', drift: false, runs: 2 }),
    owner({ key: 'none3', name: 'no drift, 3 long runs', drift: false, runs: 3 }),
    owner({ key: 'runs4', name: '4 long runs', drift: true, runs: 4, shift: 'bits', bounds: [0.88, 0.999] }),
    owner({ key: 'runs6', name: '6 long runs', drift: true, runs: 6, shift: 'bits', bounds: [0.88, 0.999] }),
    owner({ key: 'seg3', name: 'segmented, 3 runs', drift: true, runs: 3, shift: 'segments', segmented: true, focus: [15, 16, 31, 32, 47, 48] }),
    owner({ key: 'step2', name: 'code step 2, 3 runs', drift: true, runs: 3, shift: 'bits', codes: 128, step2: true, focus: [62, 64] }),
    owner({ key: 'gain2', name: 'offset, gain alone, 2 runs', drift: true, runs: 2, shift: 'gain', focus: [], bounds: [0.9, 0.999] }),
    owner({ key: 'gain3', name: 'offset, gain alone, 3 runs', drift: true, runs: 3, shift: 'gain', focus: [], bounds: [0.9, 0.999] }),
    { key: 'path4', kind: 'path', name: 'drift path, 4 short runs', focus: [15, 16], codeStep: 1, bounds: [0.88, 0.999] },
    owner({ key: 'pathO', kind: 'pathOwner', name: 'drift path, owner 3 runs', drift: true, runs: 3, shift: 'bits', bounds: [0.88, 0.999] }),
  ].filter((c) => !only || only.includes(c.key));

  // One seed of an owner-like case: P and A − B (matched), or the drift path's corrected tables.
  const ownerSeed = (cs, seed) => {
    const codes = cs.codes ?? 64;
    const bits = Math.round(Math.log2(codes));
    const spec = S.ownerPairSpec({ runs: cs.runs, seed, filesPerLog: 1, codes });
    const g = S.normal(S.rng(seed ^ 0x5bd1e995));
    const shift = () => (cs.shift === 'segments' ? segmentShift(g) : cs.shift === 'gain' ? gainShift(g) : randomShift(g, bits));
    if (cs.segmented) {
      // 2 thermometer MSBs: the binary top bits' errors become the three segments' (the owner's −0.0198, −0.0069 V).
      for (const d of [spec.p.dac, spec.n.dac]) {
        d.thermometerMsbs = 2;
        d.segmentErrorsV = [-0.0069, -0.0198 + 0.0069, -0.0069];
        d.bitErrorsV = d.bitErrorsV.map((e, b) => (b >= bits - 2 ? 0 : e));
      }
    }
    if (cs.step2) {
      for (const st of spec.p.steps) {
        if (st.kind !== 'run') continue;
        st.skip = Array.from({ length: codes / 2 }, (_, j) => 2 * j + 1);
        if (st.stopAfter) st.stopAfter = Math.round(st.stopAfter / 2);
      }
    }
    if (cs.drift) {
      // Run 0 is the fast trial run (another dwell class, left out of the result).
      spec.p.runShifts = [undefined, ...Array.from({ length: cs.runs }, shift)];
      spec.n.runShifts = [undefined, ...Array.from({ length: cs.runs }, shift)];
      spec.p.drift = { tempcoPpm: 3, tempAmpK: 2, tempPeriodH: 31 };
    } else {
      spec.p.runShifts = undefined;
      spec.n.runShifts = undefined;
      spec.p.drift = undefined;
    }
    if (cs.kind === 'pathOwner') {
      // o(h) and g(h) in hours since the start: about ±1 mV and ±0.6 mV over the ~60 h of three runs.
      spec.p.drift.codePoly = { offsetV: [20e-6 * g(), 0.3e-6 * g()], gainV: [0.15e-6 * g()], c0: codes / 2 };
    }
    const { p, n } = S.synthPair(spec);
    const lv = cs.step2 ? { codeStep: 2 } : {};
    const sp = side(S.synthView(p.truth), lv);
    const sn = side(S.synthView(n.truth), lv);
    const diff = Float64Array.from(p.truth.levels, (v, k) => v - (2 * spec.cmV - n.truth.levels[k]));
    const pair = Pr.analysePair(sp, sn);
    // K6c: the run model's bit model as the page passes it (typed thermometer MSBs for the segmented DAC).
    const set = cs.segmented ? { bitModel: { bits: null, thermometerMsbs: 2 } } : {};
    if (cs.kind === 'pathOwner') {
      const pooled = Li.analyseLinearity(sp.steps, sp.levels, set);
      const recs = D.withTimes(Li.levelRecords(sp.steps, sp.levels), (v) => (sp.steps.visits[v].startMs + sp.steps.visits[v].endMs) / 2);
      const P = D.analyseDrift(recs, Li.runMeta(sp.levels), {}, pooled, { runChange: 'none' }, sp.levels.settings.codeStep).linearity.table;
      const pl = Li.analysePairLinearity(sp, sn, pair, set);
      const drec = D.withTimes(Li.pairRecords(pair, sp.levels, 'diff'), (i) => (pair.pairs[i].startMs + pair.pairs[i].endMs) / 2);
      const Dt = D.analyseDrift(drec, Li.runMeta(sp.levels), {}, pl.matched, { runChange: 'none' }, sp.levels.settings.codeStep).linearity.table;
      return [[P, p.truth.levels], [Dt, diff]];
    }
    const P = Li.analyseLinearity(sp.steps, sp.levels, set).table;
    const pl = Li.analysePairLinearity(sp, sn, pair, set);
    return [[P, p.truth.levels], [pl.matched.table, diff]];
  };
  // The drift path on short runs (check-drift.mjs's synth, but rising runs only: with a run-to-run change, an up and down
  // run share the turning code's visit and the change would split it): 32 codes, 4 runs of 40 readings a code, o(t) and
  // g(t) drawn at random, and run-to-run changes of the offset and the bits.
  const pathSeed = (seed) => {
    const g = S.normal(S.rng(seed ^ 0x5bd1e995));
    const spec = {
      name: 'D', seed, startMs: Date.UTC(2026, 11, 1, 8), intervalMs: 1000,
      dac: { codes: 32, zeroV: 0.1, lsbV: 0.02, bitErrorsV: [0.0004, -0.0003, 0.0006, -0.0005, 0.0012] },
      steps: [1, 1, 1, 1].map((dir) => ({ kind: 'run', dir, dwell: 40 })),
      runShifts: [0, 1, 2, 3].map(() => ({ offsetV: 20e-6 * g(), bitsV: [0, 1, 2, 3, 4].map((b) => (b === 4 ? 15e-6 : 3e-6) * g()) })),
      noise: { whiteV: 3e-6, ppm: 0, flickerV: 1e-6 }, settleTauS: 0.05,
      drift: { codePoly: { offsetV: [2e-3 * g(), 0.6e-3 * g()], gainV: [8e-6 * g()], c0: 15.5 } },
    };
    const log = S.synthLog(spec);
    const s = side(S.synthView(log.truth));
    const lin = { runs: 'all' };
    const pooled = Li.analyseLinearity(s.steps, s.levels, lin);
    const recs = D.withTimes(Li.levelRecords(s.steps, s.levels), (v) => (s.steps.visits[v].startMs + s.steps.visits[v].endMs) / 2);
    const d = D.analyseDrift(recs, Li.runMeta(s.levels), lin, pooled, { runChange: 'none' }, s.levels.settings.codeStep);
    return [[d.linearity.table, log.truth.levels]];
  };

  const results = [];
  const t0 = performance.now();
  for (const cs of cases) {
    const T = [tally(), tally()];
    const tc = performance.now();
    for (let s = 0; s < seeds; s++) {
      const seed = first + 97 * s;
      const got = cs.kind === 'path' ? pathSeed(seed) : ownerSeed(cs, seed);
      got.forEach(([table, levels], j) => count(T[j], table, levels, cs.focus, cs.codeStep * (cs.step2 ? 2 : 1)));
    }
    results.push({ ...cs, P: T[0], D: cs.kind === 'path' ? null : T[1], s: (performance.now() - tc) / 1000 });
  }
  const ms = performance.now() - t0;
  if (!quiet) {
    console.log(`\ncoverage of the error bars (L4b, K6b): ${seeds} synth seeds per case from ${first}, truth = the DAC's expected transfer; share of codes within the 95 % interval (within ±2 u)`);
    for (const r of results) {
      for (const [who, t] of [['P', r.P], ['A − B matched', r.D]]) {
        if (!t) continue;
        console.log(`    ${r.name.padEnd(26)} ${who.padEnd(14)} INL terminal ${pct(share(t.inlT))} (${pct(share2(t.inlT))}), best fit ${pct(share(t.inlB))} (${pct(share2(t.inlB))}), DNL ${pct(share(t.dnl))} (${pct(share2(t.dnl))}); at ${r.focus.length ? r.focus.join(', ') : '—'} ${pct(share(t.focus))}; one visit ${pct(share(t.one))} of ${t.one[2]}; D23 ${pct(share(t.d23T))}, ${pct(share(t.d23B))}, ${pct(share(t.d23D))}, at the focus ${pct(share(t.d23F))}`);
      }
    }
    console.log(`    ${(ms / 1000).toFixed(1)} s (${results.map((r) => `${r.key} ${r.s.toFixed(0)} s`).join(', ')})`);
  }
  return results.map((r) => ({
    key: r.key, name: r.name, drift: r.drift || r.kind !== 'owner', bounds: r.bounds ?? (r.drift || r.kind !== 'owner' ? [0.88, 0.99] : [0.9, 0.999]),
    shares: [r.P, r.D].filter(Boolean).flatMap((t) => [share(t.inlT), share(t.inlB), share(t.dnl)]),
    focus: [r.P, r.D].filter(Boolean).map((t) => share(t.focus)),
    d23: [r.P, r.D].filter(Boolean).flatMap((t) => [share(t.d23T), share(t.d23B), share(t.d23D), share(t.d23F)]),
  }));
}
