// Step K7 of docs/inl-dnl/backlog-sweep.md: the engine halves of BL285, BL286, BL287, BL271 and BL272 against the
// numpy/scipy reference ref_k7.py: chi-squared quantiles (scipy chi2.ppf, 1e-6 relative; 1e-9 seen), Allan curves with
// their noise type, degrees of freedom and 95 % bounds, the steps stage's clipping off and on, on synthetic white noise
// and a random walk, the owner's A/B logs and their paired differential (1e-9; the bounds 1e-6), the weighted
// polynomial INL with its order by the F-test and AICc, the end constraint off and on (1e-9; F's 95 % point 1e-6 against
// scipy f.ppf), and up against down on a synthetic log with runs both ways (1e-9; t 1e-6). Called by check.mjs.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, 'out', 'k7');

function findPython() {
  for (const py of ['C:/Python314/python.exe', 'python3', 'python']) {
    const r = spawnSync(py, ['-c', 'import numpy, scipy; print(numpy.__version__, scipy.__version__)'], { encoding: 'utf8', timeout: 20_000, stdio: ['ignore', 'pipe', 'pipe'] });
    if (r.status === 0) return { py, ver: r.stdout.trim() };
  }
  return null;
}

/** Largest relative difference, floored at 1e-6 of the largest magnitude; NaN against NaN or null passes. */
function relDiff(a, b) {
  const xs = Array.from(a);
  if (xs.length !== b.length) return Infinity;
  const fin = (v) => typeof v === 'number' && Number.isFinite(v);
  const scale = Math.max(1e-300, ...xs.filter(fin).map(Math.abs), ...b.filter(fin).map(Math.abs));
  let worst = 0;
  for (let i = 0; i < xs.length; i++) {
    if (!fin(xs[i]) && !fin(b[i])) continue;
    if (fin(xs[i]) !== fin(b[i])) return Infinity;
    worst = Math.max(worst, Math.abs(xs[i] - b[i]) / Math.max(Math.abs(xs[i]), Math.abs(b[i]), 1e-6 * scale));
  }
  return worst;
}

export async function checkK7({ build, ok, ownerViews }) {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const R = (m) => require(join(build, 'lib', 'inl', `${m}.js`));
  const St = R('steps');
  const S = R('synth');
  const Sel = R('selection');
  const Lv = R('levels');
  const Pr = R('pairs');
  const Li = R('linearity');
  const A = R('arch');
  const C2 = R('chi2');
  const PA = R('pairAllan');
  const PC = R('polyChoice');
  const UD = R('updown');
  const Nz = R('noise');
  const python = findPython();
  console.log(`\nK7: Allan bounds, the differential's Allan curves, weighted polynomial INL, up − down${python ? ` (numpy, scipy ${python.ver})` : ' (Python with numpy and scipy not found: the comparison with ref_k7.py is skipped)'}`);
  mkdirSync(outDir, { recursive: true });
  const side = (view) => {
    const mask = Sel.selectionMask(view, Sel.defaultSelection());
    const steps = St.detectSteps(view, mask);
    return { view, steps, levels: Lv.findLevels(steps), mask };
  };

  const input = { chi2: [], series: [], poly: [], updown: [] };
  const ts = { chi2: [], series: [], poly: [], updown: [] };
  for (const df of [0.6, 1, 1.7, 3.2, 10, 47.5, 333.3, 2500, 49000]) {
    for (const p of [0.025, 0.16, 0.5, 0.975]) {
      input.chi2.push([p, df]);
      ts.chi2.push(C2.chi2Ppf(p, df));
    }
  }
  const addSeries = (label, y, intervalMs) => {
    for (const clip of [false, true]) {
      const c = A.allanOfSeries(y, { code: 0, visit: 0, run: 0, stretch: y.length }, intervalMs, { clip });
      input.series.push({ y: Array.from(y), m: Array.from(c.m), clip, clipSigma: 5, level: 0.95 });
      ts.series.push({ label: `${label}${clip ? ' (clipped)' : ''}`, c });
    }
  };
  const g = S.normal(S.rng(7_2026));
  const white = Float64Array.from({ length: 4096 }, () => 1 + 1e-5 * g());
  for (const i of [100, 2000, 3000]) white[i] += 3e-4;
  addSeries('synth white + 3 outliers', white, 100);
  let w = 0;
  addSeries('synth random walk + white', Float64Array.from({ length: 4096 }, () => (w += 2e-6 * g()) + 1e-5 * g()), 100);

  const addPoly = (label, table) => {
    const line = table.chosen ?? table.terminal;
    for (const select of ['ftest', 'aic']) {
      for (const endpoints of [false, true]) {
        const r = PC.polyChoice(table, { select, endpoints });
        if (!r) continue;
        input.poly.push({ codes: table.levels.map((l) => l.code), inl: Array.from(line.inl), u: Array.from(line.inlU), select, endpoints, maxDegree: r.settings.maxDegree });
        ts.poly.push({ label: `${label} ${select}${endpoints ? ' ends' : ''}`, r });
      }
    }
  };

  // Up against down: an owner-like synth whose runs go both ways.
  const spec = S.ownerPairSpec({ codes: 16, dwell: 150, runs: 4, filesPerLog: 1 });
  spec.p.steps = [0, 1, 2, 3, 4, 5].map((k) => ({ kind: 'run', dir: k % 2 ? 1 : -1, dwell: 150 }));
  const ud = side(S.synthView(S.synthPair(spec).p.truth));
  const udLin = Li.analyseLinearity(ud.steps, ud.levels);
  const dir = (r) => ud.levels.runs[r]?.codeDirection ?? 0;
  const runs = udLin.runs.filter((r) => r.included && (dir(r.run) === 1 || dir(r.run) === -1));
  const ups = runs.filter((r) => dir(r.run) === 1).length;
  ok(ups >= 2 && runs.length - ups >= 2, `up/down synth: ${ups} up and ${runs.length - ups} down runs`);
  for (const keepOffset of [false, true]) {
    const r = UD.upDown(udLin, dir, { keepOffset });
    const t = udLin.table;
    input.updown.push({
      codes: t.levels.map((l) => l.code), levels: t.levels.map((l) => l.value), inl: Array.from(t.chosen.inl), lsb: t.chosen.lsb, keepOffset,
      runs: runs.map((x) => ({ dir: dir(x.run), values: Object.fromEntries(x.table.levels.map((l) => [String(l.code), l.value])) })),
    });
    ts.updown.push({ label: `synth up/down${keepOffset ? ' keeping the offset' : ''}`, r });
    console.log(`    up − down${keepOffset ? ' (offset kept)' : ''}: ${r.up.runs} up, ${r.down.runs} down runs, largest |up − down| ${r.maxAbs.toFixed(4)} LSB at code ${r.maxCode}, offset between directions ${(r.offset.diffV * 1e6).toFixed(1)} ± ${(r.offset.k * r.offset.u * 1e6).toFixed(1)} µV`);
  }
  addPoly('up/down synth', udLin.table);

  // The owner's logs and their differential.
  const OA = ownerViews.find((o) => o.name === 'A');
  const OB = ownerViews.find((o) => o.name === 'B');
  if (OA && OB) {
    const sa = side(OA.view);
    const sb = side(OB.view);
    for (const [label, s] of [['A', sa], ['B', sb]]) {
      const plan = A.allanPlan(s.view, s.mask, s.steps, s.levels);
      const picks = plan.specs.filter((x, i) => x.code === plan.midCode || i % Math.max(1, Math.floor(plan.specs.length / 3)) === 0).slice(0, 4);
      for (const sp of picks) addSeries(`${label} code ${sp.code}`, s.view.values.subarray(sp.from, sp.to), s.view.intervalMs);
      const lin = Li.analyseLinearity(s.steps, s.levels);
      addPoly(label, lin.table);
      const mid = A.allanOf(s.view, plan.specs.find((x) => x.code === plan.midCode));
      const q = mid.m.length - 1;
      console.log(`    ${label} mid-scale code ${mid.code}: σ_A ${(mid.adev[0] * 1e6).toFixed(2)} µV at m 1 (α ${mid.ci.alpha[0]}, edf ${mid.ci.edf[0].toFixed(0)}), ${(mid.adev[q] * 1e6).toFixed(3)} µV at m ${mid.m[q]} (α ${mid.ci.alpha[q]}, edf ${mid.ci.edf[q].toFixed(1)}, 95 % ${(mid.ci.lo[q] * 1e6).toFixed(3)}…${(mid.ci.hi[q] * 1e6).toFixed(3)} µV); ${mid.ci.beyond} readings beyond the clipping`);
      const nz = Nz.noisePoints(s.steps, s.levels);
      const fr = Array.from(nz.codeRatio).filter(Number.isFinite).sort((x, y) => x - y);
      console.log(`    ${label} batch-means ratio per code (the 1/f part): median ${fr[fr.length >> 1].toFixed(2)}, ${fr[0].toFixed(2)}…${fr[fr.length - 1].toFixed(2)} over ${fr.length} codes`);
    }
    const pair = Pr.analysePair(sa, sb);
    const pl = Li.analysePairLinearity(sa, sb, pair);
    addPoly('A − B', pl.matched.table);
    const ctx = PA.pairAllanContext(sa, sb, pair);
    const plan = PA.pairAllanPlan(pair);
    const t0 = performance.now();
    const al = PA.pairAllan(sa, sb, pair);
    const ms = performance.now() - t0;
    const picks = plan.specs.filter((x, i) => x.code === plan.midCode || i % Math.max(1, Math.floor(plan.specs.length / 3)) === 0).slice(0, 4);
    for (const sp of picks) {
      const s = PA.pairSeries(ctx, sp);
      if (s) addSeries(`A − B code ${sp.code}`, s.y, sa.view.intervalMs);
    }
    const mid = al.codes.find((c) => c.code === al.midCode)?.curves[0];
    ok(al.codes.length > 0 && !!mid, 'A − B: differential Allan curves');
    if (mid) console.log(`    A − B: ${al.codes.length} codes, ${al.readings} paired readings in ${ms.toFixed(0)} ms; mid-scale code ${mid.code}: ${mid.n} of ${mid.stretch} contiguous paired readings, σ ${(mid.sigmaV * 1e6).toFixed(2)} µV, minimum ${(mid.min.adev * 1e6).toFixed(3)} µV at m ${mid.min.m}${mid.min.atEdge ? ' (at the largest τ)' : ''}`);
    const pn = Nz.pairNoise(pair);
    console.log(`    A − B noise: differential ${pn.diffFit ? `${(pn.diffFit.a * 1e6).toFixed(2)} µV + ${pn.diffFit.ppm.toFixed(1)} ppm·|V|` : '—'}, common mode ${pn.cmFit ? `${(pn.cmFit.a * 1e6).toFixed(2)} µV + ${pn.cmFit.ppm.toFixed(1)} ppm·|V|` : '—'}`);
  } else console.log("    the owner's A0/B0 not found: their cases skipped");

  for (const x of ts.poly) {
    const r = x.r;
    console.log(`    polynomial INL ${x.label}: order ${r.degree} of ${r.degrees.map((d) => d.degree).join(',')}, explains ${(100 * r.explained).toFixed(1)} % (weighted), reduced χ² ${r.reducedChi2.toFixed(2)} over ${r.n} codes`);
  }
  if (!python) return;
  const inPath = join(outDir, 'k7.in.json');
  const outPath = join(outDir, 'k7.ref.json');
  writeFileSync(inPath, JSON.stringify(input));
  const run = spawnSync(python.py, [join(here, 'ref_k7.py'), inPath, outPath], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (!ok(run.status === 0 && existsSync(outPath), `ref_k7.py failed: ${run.stderr}`)) return;
  const ref = JSON.parse(readFileSync(outPath, 'utf8').replace(/\bNaN\b|-?\bInfinity\b/g, 'null'));
  const worst = { closed: [0, ''], quant: [0, ''] };
  const take = (kind, d, what) => {
    if (d > worst[kind][0]) worst[kind] = [d, what];
  };
  take('quant', relDiff(ts.chi2, ref.chi2), 'chi2.ppf');
  ts.series.forEach(({ label, c }, i) => {
    const g2 = ref.series[i];
    take('closed', relDiff([c.sigmaV], [g2.sigma]), `${label} σ`);
    take('closed', relDiff(c.adev, g2.adev), `${label} Allan deviation`);
    take('closed', relDiff(c.bmSe, g2.bmSe), `${label} batch-means SE`);
    ok(c.ci.beyond === g2.beyond, `${label}: ${c.ci.beyond} beyond the clipping, numpy ${g2.beyond}`);
    ok(Array.from(c.ci.alpha).join() === g2.alpha.join(), `${label}: noise types ${Array.from(c.ci.alpha).join()} against ${g2.alpha.join()}`);
    take('closed', relDiff(c.ci.edf, g2.edf), `${label} edf`);
    take('quant', relDiff(c.ci.lo, g2.lo), `${label} lower bound`);
    take('quant', relDiff(c.ci.hi, g2.hi), `${label} upper bound`);
  });
  ts.poly.forEach(({ label, r }, i) => {
    const g2 = ref.poly[i];
    ok(r.degree === g2.degree, `${label}: order ${r.degree}, numpy ${g2.degree}`);
    ok(r.degrees.length === g2.degrees.length, `${label}: ${r.degrees.length} degrees tried, numpy ${g2.degrees.length}`);
    r.degrees.forEach((d, j) => {
      const e = g2.degrees[j];
      if (!e) return;
      take('closed', relDiff(d.coef, e.coef), `${label} degree ${d.degree} coefficients`);
      take('closed', relDiff([d.chi2, d.f, d.aicc], [e.chi2, e.f, e.aicc]), `${label} degree ${d.degree} χ², F, AICc`);
      take('quant', relDiff([d.fCrit], [e.fCrit]), `${label} degree ${d.degree} F's 95 % point`);
    });
  });
  ts.updown.forEach(({ label, r }, i) => {
    const g2 = ref.updown[i];
    take('closed', relDiff(r.up.mean, g2.upMean), `${label} up`);
    take('closed', relDiff(r.down.mean, g2.downMean), `${label} down`);
    take('closed', relDiff(r.diff, g2.diff), `${label} up − down`);
    take('closed', relDiff(r.diffU, g2.diffU), `${label} its u`);
    take('quant', relDiff(r.diffK, g2.diffK), `${label} its t`);
    take('closed', relDiff([r.offset.diffV, r.offset.u], g2.offset.slice(0, 2)), `${label} offset`);
    take('quant', relDiff([r.offset.k], [g2.offset[2]]), `${label} offset's t`);
  });
  console.log(`    ref_k7.py: ${ts.chi2.length} χ² quantiles, ${ts.series.length} Allan curves, ${ts.poly.length} polynomial choices, ${ts.updown.length} up/down cases; worst relative difference ${worst.closed[0].toExponential(2)} (${worst.closed[1]}), quantiles ${worst.quant[0].toExponential(2)} (${worst.quant[1]})`);
  ok(worst.closed[0] <= 1e-9, `K7: TS and numpy differ by ${worst.closed[0].toExponential(2)} in ${worst.closed[1]}`);
  ok(worst.quant[0] <= 1e-6, `K7: TS and scipy's quantiles differ by ${worst.quant[0].toExponential(2)} in ${worst.quant[1]}`);
}
