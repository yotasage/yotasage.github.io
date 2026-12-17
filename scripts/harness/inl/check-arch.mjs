// Step L13a of docs/inl-dnl/milestones.md: the DAC architecture view (lib/inl/arch.ts, lib/inl/hints.ts) against the
// numpy reference (`ref.py arch`: polynomial INL by least squares on the Vandermonde matrix, the overlapping Allan
// deviation from moving means and the batch-means SE from reshaped blocks) within 1e-9 relative, on the owner-like
// synth and on the owner's A0/B0 and their differential, whose major carries, effective resolution, mid-scale Allan
// minimum, polynomial shares and hints are printed. Called by check.mjs with the compiled modules.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, 'out', 'arch');
const sgn = (x, d = 3) => (Number.isFinite(x) ? `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(d)}` : '—');
const uV = (v) => `${(v * 1e6).toFixed(2)} µV`;

function findPython() {
  for (const py of ['C:/Python314/python.exe', 'python3', 'python']) {
    const r = spawnSync(py, ['-c', 'import numpy; print(numpy.__version__)'], { encoding: 'utf8', timeout: 20_000, stdio: ['ignore', 'pipe', 'pipe'] });
    if (r.status === 0) return { py, numpy: r.stdout.trim() };
  }
  return null;
}

/** Largest relative difference, floored at 1e-6 of the array's largest magnitude (coefficients near zero). */
function relDiff(a, b) {
  const xs = Array.from(a);
  if (xs.length !== b.length) return Infinity;
  const scale = Math.max(1e-300, ...xs.map(Math.abs), ...b.map(Math.abs));
  let worst = 0;
  for (let i = 0; i < xs.length; i++) {
    if (!Number.isFinite(xs[i]) && !Number.isFinite(b[i] ?? NaN)) continue;
    worst = Math.max(worst, Math.abs(xs[i] - b[i]) / Math.max(Math.abs(xs[i]), Math.abs(b[i]), 1e-6 * scale));
  }
  return worst;
}

const fmtParams = (p) => Object.entries(p).map(([k, v]) => `${k} ${typeof v === 'number' ? (Number.isInteger(v) ? v : Math.abs(v) < 1e-2 && v !== 0 ? v.toExponential(3) : v.toFixed(4)) : v}`).join(', ');

export async function checkArch({ build, ok, ownerViews }) {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const St = require(join(build, 'lib', 'inl', 'steps.js'));
  const S = require(join(build, 'lib', 'inl', 'synth.js'));
  const Sel = require(join(build, 'lib', 'inl', 'selection.js'));
  const Lv = require(join(build, 'lib', 'inl', 'levels.js'));
  const Pr = require(join(build, 'lib', 'inl', 'pairs.js'));
  const Li = require(join(build, 'lib', 'inl', 'linearity.js'));
  const Bw = require(join(build, 'lib', 'inl', 'bitweights.js'));
  const A = require(join(build, 'lib', 'inl', 'arch.js'));
  const python = findPython();
  mkdirSync(outDir, { recursive: true });

  const side = (view) => {
    const mask = Sel.selectionMask(view, Sel.defaultSelection());
    const steps = St.detectSteps(view, mask);
    return { view, steps, levels: Lv.findLevels(steps), mask };
  };
  const logArch = (s) => {
    const res = Li.analyseLinearity(s.steps, s.levels);
    const bw = Bw.analyseBitWeights(res);
    const plan = A.allanPlan(s.view, s.mask, s.steps, s.levels);
    const t0 = performance.now();
    const curves = plan.specs.map((sp) => A.allanOf(s.view, sp));
    const allanMs = performance.now() - t0;
    const arch = A.analyseArch({ table: res.table, bitWeights: bw, steps: s.steps, levels: s.levels, allan: A.allanResult(curves, plan) });
    return { res, bw, arch, allanMs };
  };

  /** numpy against the TS polynomial fits and a few Allan curves (the mid-scale code's and up to 4 more). */
  const reference = (name, sources) => {
    if (!python) return;
    const poly = sources.map((s) => ({ codes: s.table.levels.map((l) => l.code), inl: Array.from((s.table.chosen ?? s.table.terminal).inl) }));
    const curves = [];
    for (const s of sources) {
      const al = s.arch.allan;
      if (!al) continue;
      const pick = al.codes.filter((c, i) => c.code === al.midCode || i % Math.max(1, Math.floor(al.codes.length / 4)) === 0).slice(0, 6);
      for (const c of pick) curves.push({ curve: c.curves[0], view: s.view, spec: s.plan.specs.find((x) => x.visit === c.curves[0].visit && x.code === c.code) });
    }
    const series = curves.map(({ curve, view, spec }) => ({ y: Array.from(view.values.subarray(spec.from, spec.to)), m: Array.from(curve.m) }));
    const inPath = join(outDir, `${name}.in.json`);
    const outPath = join(outDir, `${name}.ref.json`);
    writeFileSync(inPath, JSON.stringify({ poly, series }));
    const r = spawnSync(python.py, [join(here, 'ref.py'), 'arch', inPath, outPath], { encoding: 'utf8' });
    if (!ok(r.status === 0 && existsSync(outPath), `ref.py arch failed on ${name}: ${r.stderr}`)) return;
    const ref = JSON.parse(readFileSync(outPath, 'utf8'));
    let worst = 0;
    let what = '';
    const take = (d, w) => {
      if (d > worst) {
        worst = d;
        what = w;
      }
    };
    sources.forEach((s, i) => {
      for (const f of s.arch.poly.fits) {
        const g = ref.poly[i].find((x) => x.degree === f.degree);
        if (!ok(!!g, `${name}: numpy has no degree ${f.degree} fit`)) continue;
        take(relDiff(f.coef, g.coef), `${s.label} degree ${f.degree} coefficients`);
        take(relDiff([f.rmsResidual, f.explained], [g.rmsResidual, g.explained]), `${s.label} degree ${f.degree} residual`);
      }
    });
    curves.forEach(({ curve }, i) => {
      const g = ref.series[i];
      take(relDiff([curve.sigmaV], [g.sigma]), `σ of code ${curve.code}`);
      take(relDiff(curve.adev, g.adev), `Allan deviation of code ${curve.code}`);
      take(relDiff(curve.bmSe, g.bmSe), `batch-means SE of code ${curve.code}`);
      take(relDiff(curve.bmRatio, g.bmRatio), `batch-means ratio of code ${curve.code}`);
    });
    console.log(`    numpy (ref.py arch) on ${name}: ${sources.length} polynomial INLs, ${curves.length} Allan curves, worst relative difference ${worst.toExponential(2)}${what ? ` (${what})` : ''}`);
    ok(worst <= 1e-9, `${name}: TS and numpy differ by ${worst.toExponential(2)} in ${what}`);
  };

  const print = (label, arch) => {
    const c = arch.carries;
    console.log(`    ${label}: ${c.bits} bits${c.thermometerMsbs ? `, ${c.thermometerMsbs} thermometer MSBs` : ''}, DNL on the ${c.line} line; major carries:`);
    for (const g of c.groups) {
      const w = g.worst;
      const mv = g.moves.map((m) => `run ${m.run + 1} − ${m.against + 1}: ${sgn(m.deltaV * 1e3, 3)} mV (z ${sgn(m.z, 1)})`).join('; ');
      console.log(`      ${g.kind} ${g.index} (order ${g.order}): ${g.measured}/${g.count} steps, worst ${w ? `${w.prevCode}→${w.code} DNL ${sgn(w.dnl, 4)} ± ${w.u.toFixed(4)} (k ${w.k.toFixed(1)})` : '—'}, mean ${sgn(g.meanDnl, 4)}, predicted ${sgn(g.predictedLsb, 4)}, weight error ${sgn(g.weightErrorLsb, 4)} LSB${mv ? `; ${mv}` : ''}`);
    }
    const r = arch.resolution;
    console.log(`      span ${r.spanV.toFixed(4)} V, σ (RMS over ${r.codes.length} codes) ${uV(r.sigmaV)}: effective resolution ${r.bits.toFixed(2)} bits, noise-free ${r.noiseFreeBits.toFixed(2)} bits, levels (median) ${r.levelBits.toFixed(2)} bits${r.fit ? `; σ = ${uV(r.fit.a)} + ${r.fit.ppm.toFixed(1)} ppm·|V| (R² ${r.fit.r2.toFixed(3)})` : ''}`);
    const al = arch.allan;
    if (al) {
      const mid = al.codes.find((x) => x.code === al.midCode)?.curves[0];
      if (mid) {
        const q = Array.from(mid.m).reduce((b, m, i) => (Math.abs(Math.log(m / 100)) < Math.abs(Math.log(mid.m[b] / 100)) ? i : b), 0);
        console.log(`      Allan (code ${mid.code}, longest visit ${mid.n} readings, τ₀ ${mid.tau0S.toFixed(3)} s): σ ${uV(mid.sigmaV)}, minimum ${uV(mid.min.adev)} at τ ${mid.min.tauS.toFixed(1)} s (m ${mid.min.m})${mid.min.atEdge ? ', at the largest τ: averaging still helps' : ''}; batch-means ratio ${mid.bmRatio[q].toFixed(2)} at m ${mid.m[q]}; ${al.readings} readings in ${al.codes.reduce((t, x) => t + x.curves.length, 0)} series${al.thinned ? `, ${al.thinned} codes thinned` : ''}`);
      }
    } else console.log('      Allan: none for the differential (BL285)');
    console.log(`      polynomial INL (${arch.poly.line} line): ${arch.poly.fits.map((f) => `order ${f.degree} explains ${(100 * f.explained).toFixed(1)} % (residual ${f.rmsResidual.toFixed(4)} of ${f.rmsInl.toFixed(4)} LSB rms)`).join(', ')}`);
    console.log('      hints:');
    for (const h of arch.hints) console.log(`        ${h.key}: ${fmtParams(h.params)}`);
  };

  // ── Synth (owner-like, top bit moving 0.85 mV between runs) ────────────────────────────────────────────────────
  console.log(`\narchitecture view (L13a) on the owner-like synth${python ? ` (numpy ${python.numpy})` : ' (Python with numpy not found: the comparison with ref.py is skipped)'}`);
  const spec = S.ownerPairSpec({ codes: 64, dwell: 60, runs: 2, filesPerLog: 1 });
  spec.p.drift = undefined;
  const sp = side(S.synthView(S.synthPair(spec).p.truth));
  const sx = logArch(sp);
  const top = sx.arch.carries.groups[0];
  ok(top.kind === 'carry' && top.index === 5 && top.steps[0].code === 32, 'synth: the top group is bit 5 at 31→32');
  ok(Math.abs(top.moves[0]?.deltaV - 0.85e-3) < 0.1e-3, `synth: bit 5 moved ${top.moves[0]?.deltaV}`);
  ok(sx.arch.hints.some((h) => h.key === 'carryLargest' && h.params.index === 5), 'synth: carryLargest at bit 5');
  reference('synth', [{ label: 'synth', table: sx.res.table, arch: sx.arch, view: sp.view, plan: A.allanPlan(sp.view, sp.mask, sp.steps, sp.levels) }]);

  // ── The owner's logs ─────────────────────────────────────────────────────────────────────────────────────────
  console.log("\narchitecture view (L13a) on the owner's logs (A = P, B = N; flagged readings left out)");
  const OA = ownerViews.find((o) => o.name === 'A');
  const OB = ownerViews.find((o) => o.name === 'B');
  if (!OA || !OB) {
    console.log('  not found on this machine: skipped');
    return;
  }
  const sa = side(OA.view);
  const sb = side(OB.view);
  const ra = logArch(sa);
  const rb = logArch(sb);
  const po = Pr.analysePair(sa, sb);
  const ol = Li.analysePairLinearity(sa, sb, po);
  const dbw = Bw.analyseBitWeights(ol.matched);
  const da = A.analysePairArch(ol.matched.table, dbw, po);
  print('A', ra.arch);
  print('B', rb.arch);
  print('A − B matched', da);
  console.log(`    Allan curves took ${ra.allanMs.toFixed(1)} ms (A) and ${rb.allanMs.toFixed(1)} ms (B); the rest ${ra.arch.ms.toFixed(1)} and ${rb.arch.ms.toFixed(1)} ms`);
  reference('owner', [
    { label: 'A', table: ra.res.table, arch: ra.arch, view: sa.view, plan: A.allanPlan(sa.view, sa.mask, sa.steps, sa.levels) },
    { label: 'B', table: rb.res.table, arch: rb.arch, view: sb.view, plan: A.allanPlan(sb.view, sb.mask, sb.steps, sb.levels) },
    { label: 'A − B', table: ol.matched.table, arch: da, view: null, plan: null },
  ]);
  // CPE and L8c numbers: the largest step error is bit 5's carry; bit 5 moved ≈ +0.96 mV (A), +0.63 mV (B), +1.59 mV (A − B);
  // the noise grows 81.0 ppm (A) and 77.1 ppm (B) of |V| (B 77.0 until the trail trim became 0, notes-A3-steps.md).
  for (const [name, r, moved, ppm] of [['A', ra.arch, 0.958e-3, 81.0], ['B', rb.arch, 0.632e-3, 77.1], ['A − B', da, 1.594e-3, null]]) {
    const m = r.carries.maxDnlAt;
    ok(m && m.kind === 'carry' && m.index === 5 && m.code === 32, `owner ${name}: largest |DNL| at bit 5's carry (${JSON.stringify(m)})`);
    const top5 = r.carries.groups.find((g) => g.kind === 'carry' && g.index === 5);
    ok(top5 && Math.abs(top5.moves[0]?.deltaV - moved) < 0.01e-3, `owner ${name}: bit 5 moved ${top5?.moves[0]?.deltaV}, expected ${moved}`);
    const keys = r.hints.map((h) => h.key);
    ok(keys.includes('carryLargest') && keys.includes('bitMoved') && keys.includes('bitWeightsExplain'), `owner ${name}: hints ${keys.join()}`);
    if (ppm !== null) ok(Math.abs(r.resolution.fit.ppm - ppm) < 0.1, `owner ${name}: noise ${r.resolution.fit.ppm} ppm, expected ${ppm}`);
  }
  ok(ra.allanMs < 200 && rb.allanMs < 200, `Allan curves ${ra.allanMs.toFixed(0)} / ${rb.allanMs.toFixed(0)} ms`);
}
