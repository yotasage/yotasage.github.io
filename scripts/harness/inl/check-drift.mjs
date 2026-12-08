// Step L12a of docs/inl-dnl/milestones.md: the joint drift model (lib/inl/drift.ts) against the numpy reference
// (`ref.py drift`: dummy columns for the codes in one design matrix) within 1e-9 relative, on a synth log with a known
// o(t) and g(t) (recovered within their intervals, corrected INL against the truth) and on the owner's A0/B0 and their
// differential (degrees, o and g ranges, run-to-run spread per code before and after, corrected max |INL| and |DNL|).
// Also BL300 of the `fft` branch: space-separated numbers with decimal commas read through the analyser's open path.
// Called by check.mjs with the compiled modules.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, 'out', 'drift');
const uV = (v) => (Number.isFinite(v) ? `${(v * 1e6).toFixed(1)} µV` : '—');
const lsb = (x) => (x ? `${x.value >= 0 ? '+' : '−'}${Math.abs(x.value).toFixed(4)} LSB at ${x.code}` : '—');

function findPython() {
  for (const py of ['C:/Python314/python.exe', 'python3', 'python']) {
    const r = spawnSync(py, ['-c', 'import numpy'], { encoding: 'utf8', timeout: 20_000, stdio: ['ignore', 'pipe', 'pipe'] });
    if (r.status === 0) return py;
  }
  return null;
}

function relDiff(a, b) {
  const xs = Array.from(a);
  if (xs.length !== b.length) return Infinity;
  const scale = Math.max(1e-300, ...xs.map(Math.abs), ...b.map(Math.abs));
  let worst = 0;
  for (let i = 0; i < xs.length; i++) worst = Math.max(worst, Math.abs(xs[i] - b[i]) / Math.max(Math.abs(xs[i]), Math.abs(b[i]), 1e-6 * scale));
  return worst;
}

export async function checkDrift({ build, ok, ownerViews }) {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const M = (name) => require(join(build, 'lib', 'inl', `${name}.js`));
  const [St, S, Sel, Lv, Pr, Li, D, L] = ['steps', 'synth', 'selection', 'levels', 'pairs', 'linearity', 'drift', 'logs'].map(M);
  const python = findPython();
  mkdirSync(outDir, { recursive: true });
  console.log('\nL12a drift model (lib/inl/drift.ts) against ref.py drift');

  const side = (view) => {
    const mask = Sel.selectionMask(view, Sel.defaultSelection());
    const steps = St.detectSteps(view, mask);
    return { view, steps, levels: Lv.findLevels(steps), mask };
  };
  const logDrift = (s, lin = {}) => {
    const pooled = Li.analyseLinearity(s.steps, s.levels, lin);
    const recs = D.withTimes(Li.levelRecords(s.steps, s.levels), (v) => (s.steps.visits[v].startMs + s.steps.visits[v].endMs) / 2);
    const runs = Li.runMeta(s.levels);
    return { pooled, recs, runs, drift: D.analyseDrift(recs, runs, lin, pooled, {}, s.levels.settings.codeStep), lin };
  };
  const cases = [];

  // ── Synth with a known drift ──
  const spec = {
    name: 'D', seed: 7, startMs: Date.UTC(2026, 11, 1, 8), intervalMs: 1000,
    dac: { codes: 32, zeroV: 0.1, lsbV: 0.02, bitErrorsV: [0.0004, -0.0003, 0.0006, -0.0005, 0.0012] },
    steps: [1, -1, 1, -1].map((dir) => ({ kind: 'run', dir, dwell: 40 })),
    noise: { whiteV: 3e-6, ppm: 0, flickerV: 0 }, drift: { codePoly: { offsetV: [2e-3, -6e-4], gainV: [8e-6], c0: 15.5 } }, settleTauS: 0.05,
  };
  const log = S.synthLog(spec);
  const sy = logDrift(side(S.synthView(log.truth)), { runs: 'all' });
  {
    const d = sy.drift;
    const h = (t) => (t - log.truth.startMs) / 3_600_000;
    const oT = (t) => 2e-3 * h(t) - 6e-4 * h(t) ** 2;
    const gT = (t) => 8e-6 * h(t);
    let zo = 0;
    let zg = 0;
    for (let k = 0; k < d.curve.tMs.length; k++) {
      const t = d.curve.tMs[k];
      if (d.curve.oU[k] > 0) zo = Math.max(zo, Math.abs(d.curve.o[k] - (oT(t) - oT(d.tRefMs))) / d.curve.oU[k]);
      if (d.curve.gU[k] > 0) zg = Math.max(zg, Math.abs(d.curve.g[k] - (gT(t) - gT(d.tRefMs))) / d.curve.gU[k]);
    }
    const inlErr = (tb) => {
      let worst = 0;
      let inside = 0;
      tb.levels.forEach((l, i) => {
        const e = Math.abs(tb.terminal.inl[i] - log.truth.linearity.inl[l.code]);
        worst = Math.max(worst, e / Math.abs(tb.terminal.lsb));
        if (e <= tb.terminal.inlK[i] * tb.terminal.inlU[i] || tb.terminal.inlU[i] === 0) inside++;
      });
      return { worst, share: inside / tb.levels.length };
    };
    const b = inlErr(sy.pooled.table);
    const a = inlErr(d.linearity.table);
    console.log(`  synth (o 2 mV/h − 0.6 mV/h², g 8 µV/code/h, 4 alternating runs): degrees o ${d.offsetDegree}, g ${d.gainDegree}; o, g within ${zo.toFixed(2)}, ${zg.toFixed(2)} u of the truth`);
    console.log(`    run-to-run spread RMS ${uV(d.before.rmsV)} → ${uV(d.after.rmsV)}; INL error max ${b.worst.toFixed(4)} → ${a.worst.toFixed(4)} LSB; corrected INL inside its 95 % interval at ${(a.share * 100).toFixed(0)} % of codes`);
    ok(d.offsetDegree >= 2 && d.gainDegree >= 1, 'synth: the drift degrees found');
    ok(zo <= 4 && zg <= 4, `synth: o, g off the truth by ${zo.toFixed(2)}, ${zg.toFixed(2)} u`);
    ok(a.worst < b.worst / 3 && a.share >= 0.9, 'synth: the corrected INL meets the truth');
  }
  cases.push({ name: 'synth', ...sy });

  // ── The owner's logs ──
  const OA = ownerViews.find((o) => o.name === 'A');
  const OB = ownerViews.find((o) => o.name === 'B');
  if (!OA || !OB) console.log("  the owner's A0/B0 not found: skipped");
  else {
    const sa = side(OA.view);
    const sb = side(OB.view);
    cases.push({ name: 'A', ...logDrift(sa) }, { name: 'B', ...logDrift(sb) });
    const po = Pr.analysePair(sa, sb);
    const ol = Li.analysePairLinearity(sa, sb, po);
    const recs = D.withTimes(Li.pairRecords(po, sa.levels, 'diff'), (i) => (po.pairs[i].startMs + po.pairs[i].endMs) / 2);
    const runs = Li.runMeta(sa.levels);
    cases.push({ name: 'A − B', pooled: ol.matched, recs, runs, lin: {}, drift: D.analyseDrift(recs, runs, {}, ol.matched, {}, sa.levels.settings.codeStep) });
    for (const c of cases.slice(1)) {
      const d = c.drift;
      const T0 = c.pooled.table.terminal;
      const T1 = d.linearity.table.terminal;
      console.log(`  ${c.name}: ${d.records} visits, degrees o ${d.offsetDegree}, g ${d.gainDegree} (${d.models.filter((m) => m.singular).length} singular of ${d.models.length}); o ${uV(d.oRangeV[0])} … ${uV(d.oRangeV[1])}, g ${(d.gRangeV[0] * 1e9).toFixed(1)} … ${(d.gRangeV[1] * 1e9).toFixed(1)} nV/code; τ ${uV(d.tauNoneV)} → ${uV(d.tauV)}`);
      console.log(`    run-to-run spread per code: max ${uV(d.before.maxV)} → ${uV(d.after.maxV)}, RMS ${uV(d.before.rmsV)} → ${uV(d.after.rmsV)} (${d.after.codes} codes); max |INL| ${lsb(T0.maxInl)} → ${lsb(T1.maxInl)}, max |DNL| ${lsb(T0.maxDnl)} → ${lsb(T1.maxDnl)}`);
      ok(Number.isFinite(d.after.rmsV) && d.after.rmsV <= d.before.rmsV * 1.05, `${c.name}: the spread after the model is not larger`);
    }
    console.log('    (the owner\'s run change is mostly bit 5\'s weight, not a smooth offset or gain: o(t) and g(t) take what they can of it; the bit-weight change is in L4b/L13a)');
  }

  // ── numpy ──
  if (!python) console.log('  numpy not found: the comparison is skipped');
  else {
    const tables = cases.map((c) => {
      const t = D.driftTable(c.recs, Li.includeFn(c.runs, c.drift.linearity.settings.runs));
      return { ...t, dO: c.drift.offsetDegree, dG: c.drift.gainDegree, c0: c.drift.c0, tRef: c.drift.tRefMs, half: c.drift.halfSpanMs };
    });
    const inPath = join(outDir, 'in.json');
    const outPath = join(outDir, 'out.json');
    writeFileSync(inPath, JSON.stringify({ tables }));
    const r = spawnSync(python, [join(here, 'ref.py'), 'drift', inPath, outPath], { encoding: 'utf8' });
    if (ok(r.status === 0 && existsSync(outPath), `ref.py drift failed: ${r.stderr}`)) {
      const ref = JSON.parse(readFileSync(outPath, 'utf8')).fits;
      cases.forEach((c, i) => {
        const d = c.drift;
        const g = ref[i];
        const chosen = d.models.find((m) => m.offsetDegree === d.offsetDegree && m.gainDegree === d.gainDegree);
        const levels = [...d.levels].sort((a, b) => a.code - b.code).map((l) => l.value);
        const parts = [['coef', d.coef, g.coef], ['cov', d.cov, g.cov], ['levels', levels, g.levels], ['tau', [d.tauV], [g.tau]], ['press', [chosen?.press ?? NaN], [g.press]]];
        const worst = Math.max(...parts.map(([, a, b]) => relDiff(a, b)));
        console.log(`  numpy ${c.name}: worst relative difference ${worst.toExponential(2)} (coefficients, covariance, L(code), τ, PRESS)`);
        ok(worst <= 1e-9, `${c.name}: TS and numpy differ by ${worst.toExponential(2)}`);
      });
    }
  }

  // ── BL300: space-separated numbers with decimal commas ──
  const rows = [];
  for (let k = 0; k < 40; k++) rows.push(`${k} ${(1.5 + 0.25 * Math.floor(k / 10)).toFixed(2).replace('.', ',')}`);
  const text = `${rows.join('\n')}\n`;
  writeFileSync(join(outDir, 'bl300.txt'), text);
  let verdict;
  try {
    const part = await L.readPart({ name: 'bl300.txt', data: new TextEncoder().encode(text), lastModified: null });
    const logs = L.groupParts([part]);
    const v = L.joinLog(logs[0], [part]);
    const want = rows.map((r) => Number(r.split(' ')[1].replace(',', '.')));
    const right = v.n === want.length && want.every((x, i) => Math.abs(v.values[i] - x) < 1e-12);
    verdict = right ? 'values come back right' : `values come back wrong (${v.n} readings, first ${Array.from(v.values.slice(0, 3)).join(', ')}; want ${want.slice(0, 3).join(', ')})`;
  } catch (e) {
    verdict = `not read: ${String(e?.message ?? e).slice(0, 160)}`;
  }
  console.log(`  BL300 (fft branch): "0 1,50" space-separated with decimal commas through the open path: ${verdict}`);
}
