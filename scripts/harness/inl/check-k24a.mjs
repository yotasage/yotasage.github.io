// Step K24a (BL292): the drift model with a change per run (lib/inl/drift.ts, driftRuns.ts, `runChange: 'auto'`)
// against ref_k24a.py, which builds its own dense design: every model's PRESS and the one chosen, the coefficients,
// their covariance, L(code), τ, the changes per run, and the variance the coefficients and the runs' scatter add to the
// corrected table's INL and DNL (the table's own u² less that of the same visits' table without the model's terms).
// Synthetic logs (a partial last run, up and down runs, thermometer MSBs) and the owner's A0, B0 and A0 − B0.
// Called by check-drift.mjs. The study of the bases is check-driftbasis.mjs.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, 'out', 'k24a');

// Tolerance 1e-9, with two exceptions: PRESS of models near singular (see `allowed`), and the changes' covariance, whose
// 1e-9 is of its largest element (a product of two changes of nanovolts has no nine digits to agree on).

/** Worst difference, relative to the larger of the two or to 1e-6 of the list's largest. */
function relDiff(a, b) {
  const x = Array.from(a);
  if (x.length !== b?.length) return Infinity;
  const top = Math.max(1e-300, ...x.map(Math.abs), ...b.map(Math.abs));
  return Math.max(0, ...x.map((v, i) => Math.abs(v - b[i]) / Math.max(Math.abs(v), Math.abs(b[i]), 1e-6 * top)));
}

export function checkK24a({ build, ok, python, cases: owner }) {
  const require = createRequire(import.meta.url);
  const M = (name) => require(join(build, 'lib', 'inl', `${name}.js`));
  const [St, S, Sel, Lv, Li, D] = ['steps', 'synth', 'selection', 'levels', 'linearity', 'drift'].map(M);
  console.log('\nK24a the drift model with a change per run (lib/inl/driftRuns.ts) against ref_k24a.py');
  if (!python) {
    console.log('  numpy not found: the comparison is skipped');
    return;
  }
  const synth = (name, steps, more = {}) => {
    const g = S.normal(S.rng(more.seed ?? 5));
    const log = S.synthLog({
      name: 'S', seed: more.seed ?? 5, startMs: Date.UTC(2026, 11, 1, 8), intervalMs: 1000, noText: true,
      dac: { codes: 32, zeroV: 0.1, lsbV: 0.02, bitErrorsV: [0.0004, -0.0003, 0.0006, -0.0005, 0.0012] },
      steps: steps.map((s) => ({ kind: 'run', dwell: 40, ...s })), noise: { whiteV: 3e-6, ppm: 0, flickerV: 1e-6 }, settleTauS: 0.05,
      runShifts: more.bend ? undefined : steps.map(() => ({ offsetV: 80e-6 * g(), bitsV: [0, 1, 2, 3, 4].map((b) => (b === 4 ? 90e-6 : 8e-6) * g()) })),
      drift: { codePoly: { offsetV: [2e-4, -1e-4], gainV: [6e-6, -3e-6], c0: 15.5 } },
    });
    if (more.bend) {
      // K31 (BL834): a new slope of o and g from every run's start, and no change per run.
      const { truth } = log;
      const slopes = truth.runs.map(() => [1.5e-3 * g(), 4e-5 * g()]);
      const from = truth.runs.map((r) => truth.visits[r.visits[0]].start / truth.n);
      let code = 16;
      for (let i = 0; i < truth.n; i++) {
        if (truth.code[i] >= 0) code = truth.code[i];
        from.forEach((f, r) => (truth.values[i] += Math.max(0, Math.min(i / truth.n, from[r + 1] ?? 1) - f) * (slopes[r][0] + slopes[r][1] * (code - 15.5))));
      }
    }
    const view = S.synthView(log.truth);
    const steps2 = St.detectSteps(view, Sel.selectionMask(view, Sel.defaultSelection()));
    const levels = Lv.findLevels(steps2);
    const lin = { runs: 'all', ...(more.bitModel ? { bitModel: more.bitModel } : {}) };
    const recs = D.withTimes(Li.levelRecords(steps2, levels), (v) => (steps2.visits[v].startMs + steps2.visits[v].endMs) / 2);
    return { name, recs, runs: Li.runMeta(levels), lin, pooled: Li.analyseLinearity(steps2, levels, lin) };
  };
  const cases = [
    synth('synth, 3 runs up, the last partial', [{ dir: 1 }, { dir: 1 }, { dir: 1, stopAfter: 21 * 40 }]),
    synth('synth, up and down', [{ dir: 1 }, { dir: -1, from: 30, to: 0 }, { dir: 1, from: 1, to: 31 }, { dir: -1, from: 30, to: 0 }], { seed: 6 }),
    synth('synth, 2 thermometer MSBs', [{ dir: 1 }, { dir: 1 }, { dir: 1 }], { seed: 7, bitModel: { bits: 5, thermometerMsbs: 2 } }),
    synth('synth, 4 runs up, a drift that bends at their starts', [{ dir: 1 }, { dir: 1 }, { dir: 1 }, { dir: 1 }], { seed: 8, bend: true }),
    ...owner.filter((c) => !c.name.startsWith('synth')),
  ];
  const inputs = [];
  for (const c of cases) {
    c.d = D.analyseDrift(c.recs, c.runs, c.lin, c.pooled, { runChange: 'auto' }, 1);
    const inc = Li.includeFn(c.runs, c.d.linearity.settings.runs);
    const t = D.driftTable(c.recs, inc);
    const seen = new Set();
    const n = [];
    for (const r of c.recs) {
      if (!inc(r.run) || seen.has(`${r.visit}:${r.code}`)) continue;
      seen.add(`${r.visit}:${r.code}`);
      n.push(r.n);
    }
    const bits = c.lin.bitModel?.bits ?? Math.ceil(Math.log2(Math.max(...t.code) + 1));
    const thermometerMsbs = c.lin.bitModel?.thermometerMsbs ?? 0;
    inputs.push({ ...t, n, binary: bits - thermometerMsbs, thermometerMsbs, maxO: 4, maxG: 2, c0: c.d.c0, tRef: c.d.tRefMs, half: c.d.halfSpanMs });
  }
  mkdirSync(outDir, { recursive: true });
  const inPath = join(outDir, 'in.json');
  const outPath = join(outDir, 'out.json');
  writeFileSync(inPath, JSON.stringify({ cases: inputs }));
  const r = spawnSync(python, [join(here, 'ref_k24a.py'), inPath, outPath], { encoding: 'utf8' });
  if (!ok(r.status === 0 && existsSync(outPath), `ref_k24a.py failed: ${r.stderr}`)) return;
  const ref = JSON.parse(readFileSync(outPath, 'utf8')).cases;
  cases.forEach((c, i) => {
    const { d } = c;
    const g = ref[i];
    const t = d.runTerm;
    // K31 (BL834): the drift that bends at the runs' starts, the witness against a change per run.
    const wit = d.bendsPress === undefined && g.witness === null ? 0 : Math.abs(d.bendsPress / g.witness - 1);
    ok(wit <= 1e-8, `${c.name}: PRESS of a drift that bends ${d.bendsPress}, numpy ${g.witness}`);
    const same = d.offsetDegree === g.dO && d.gainDegree === g.dG && !!t === g.changes;
    const bent = c.name.includes('bends');
    ok(same && !!t !== bent && (d.runLeft?.why === 'bends') === bent, `${c.name}: o ${d.offsetDegree}, g ${d.gainDegree}${t ? ' with' : ' without'} the changes; numpy o ${g.dO}, g ${g.dG}${g.changes ? ' with' : ' without'}`);
    if (bent) console.log(`  ${c.name}: a change per run left out, PRESS ${Math.min(...d.models.filter((m) => m.runChange && Number.isFinite(m.press)).map((m) => m.press)).toExponential(3)} against ${d.bendsPress.toExponential(3)} for the drift that bends; the witness within ${wit.toExponential(2)} of numpy`);
    if (!same || !t) return;
    // PRESS of every model both could fit.
    let press = 0;
    let both = 0;
    let near = 0;
    const bad = [];
    for (const m of d.models) {
      const q = g.models.find((x) => x.dO === m.offsetDegree && x.dG === m.gainDegree && x.changes === !!m.runChange);
      if (!Number.isFinite(m.press) || q.press === null) continue;
      both++;
      const e = Math.abs(m.press - q.press) / q.press;
      // The engine solves normal equations, which lose the square of the condition number; a visit that alone fixes a
      // term (leverage h near 1) magnifies that by 1/(1 − h). Such a model's PRESS is far too large to be chosen.
      const allowed = Math.max(1e-9, (10 * Number.EPSILON * q.cond ** 2) / q.free);
      if (allowed > 1e-9) near = Math.max(near, e);
      else press = Math.max(press, e);
      if (e > allowed) bad.push(`o ${m.offsetDegree}, g ${m.gainDegree}: ${e.toExponential(2)} (${allowed.toExponential(2)} allowed)`);
    }
    // The table's own variance less that of the same visits' table without the model's terms.
    const p = d.coef.length;
    const last = t.runs.length - 1;
    const q = t.beta[0].length;
    const corrected = c.recs.map((x) => {
      const s = (x.tMs - d.tRefMs) / d.halfSpanMs;
      let v = 0;
      for (let j = 0; j < d.offsetDegree; j++) v += d.coef[j] * s ** (j + 1);
      for (let j = 0; j < d.gainDegree; j++) v += d.coef[d.offsetDegree + j] * s ** (j + 1) * (x.code - d.c0);
      const at = t.runs.indexOf(x.run);
      if (at >= 0) {
        const seg = Math.floor(x.code / 2 ** t.binary);
        for (let k = 0; k < q; k++) if (k === 0 || (k <= t.binary ? (x.code >> (k - 1)) & 1 : seg >= k - t.binary)) v += t.beta[at][k];
      }
      return { ...x, mean: x.mean - v };
    });
    const smooth = d.offsetDegree + d.gainDegree ? Math.max(d.offsetDegree, d.gainDegree + 1) : 0;
    const t0 = Li.linearityOfRecords(corrected, c.runs, { ...c.pooled.settings, ...c.lin }, 1, c.pooled.idealUsed, null, smooth).table;
    const t1 = d.linearity.table;
    let bars = 0;
    for (const [line, key, want] of [['terminal', 'inlU', g.terminal], ['best', 'inlU', g.best], ['terminal', 'dnlU', g.dnl]]) {
      const q2 = t1[line].lsb ** 2;
      const u2 = (T) => Array.from(T[line][key], (u) => u * u * q2);
      const a = u2(t1);
      const b = u2(t0);
      a.forEach((v, k) => {
        if (v > 0) bars = Math.max(bars, Math.abs(v - b[k] - want[k]) / v);
      });
    }
    const parts = {
      PRESS: press, coefficients: relDiff(d.coef, g.coef), covariance: relDiff(d.cov, g.cov), levels: relDiff(d.levels.map((l) => l.value), g.levels), tau: relDiff([d.tauV], [g.tau]),
      changes: relDiff(t.beta.flat(), g.beta), 'their u': relDiff(t.u.flat(), g.u), 'their covariance': Math.max(...t.sigma.map((v, k) => Math.abs(v - g.sigma[k]))) / Math.max(...t.sigma), 'bars (u²)': bars,
    };
    const [what, worst] = Object.entries(parts).sort((a, b) => b[1] - a[1])[0];
    console.log(`  ${c.name}: ${d.records} visits, ${last + 1} runs, o ${d.offsetDegree}, g ${d.gainDegree} with the changes (${p} coefficients; held by them: o ${t.heldOffset.join() || '—'}, g ${t.heldGain.join() || '—'}); worst relative difference ${worst.toExponential(2)} (${what}; ${both} models' PRESS${near ? `, the near-singular ones ${near.toExponential(2)}` : ''})`);
    ok(!bad.length, `${c.name}: PRESS of ${bad.join('; ')}`);
    ok(worst <= 1e-9, `${c.name}: ${Object.entries(parts).filter(([, v]) => v > 1e-9).map(([k, v]) => `${k} ${v.toExponential(2)}`).join(', ')}`);
  });
}
