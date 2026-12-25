// Step L4a of docs/inl-dnl/milestones.md: the linearity stage (lib/inl/linearity.ts; D8, D9, D10, D18, D22) against an
// independent numpy reference (ref.py, from research-methods.md's definitions) on the same per-visit tables, against the
// synthetic truth (INL and DNL within 3 SE, the terminal line through the end codes), and the owner's A0/B0 and their
// differential summarised. Called by check.mjs with the compiled modules.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, 'out', 'linearity');
const mV = (v) => `${(v * 1e3).toFixed(4)} mV`;
const sgn = (x, d = 3) => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(d)}`;

/** A Python with numpy: the one on PATH, else the owner's install. */
function findPython() {
  // The owner's install first: `python` on PATH can be the Microsoft Store stub, which waits for input.
  for (const py of ['C:/Python314/python.exe', 'python3', 'python']) {
    const r = spawnSync(py, ['-c', 'import numpy; print(numpy.__version__)'], { encoding: 'utf8', timeout: 20_000, stdio: ['ignore', 'pipe', 'pipe'] });
    if (r.status === 0) return { py, numpy: r.stdout.trim() };
  }
  return null;
}

/** Largest relative difference between two arrays (relative to the larger of the two values, floored at 1e-3 × the array's largest magnitude, as values near zero (INL at the end codes) carry the rounding of volts). */
function relDiff(a, b) {
  const xs = Array.from(a);
  if (xs.length !== b.length) return Infinity;
  const scale = Math.max(1e-300, ...xs.map(Math.abs), ...b.map(Math.abs));
  let worst = 0;
  for (let i = 0; i < xs.length; i++) worst = Math.max(worst, Math.abs(xs[i] - b[i]) / Math.max(Math.abs(xs[i]), Math.abs(b[i]), 1e-3 * scale));
  return worst;
}

/** Every number ref.py computes, compared with the TS table (also check-drift.mjs's corrected tables, K6b). */
export function compareTable(t, ref, bw) {
  const parts = [];
  // K31 (BL887): a step's coverage factor comes from an integral that the page sums on a coarse grid (within about 1 %)
  // and ref_steps.py on a fine one.
  let bars = 0;
  const factor = (got, want) => (bars = Math.max(bars, got ? relDiff(got, want) : Infinity));
  parts.push(['codes', relDiff(t.levels.map((l) => l.code), ref.codes)]);
  parts.push(['levels', relDiff(t.levels.map((l) => l.value), ref.value)]);
  parts.push(['level u', relDiff(t.levels.map((l) => l.u), ref.u)]);
  parts.push(['level k95', relDiff(t.levels.map((l) => l.k95), ref.uK)]);
  for (const k of ['terminal', 'best', 'ideal']) {
    if (!ref[k]) continue;
    const L = t[k];
    if (!L) {
      parts.push([`${k} missing`, Infinity]);
      continue;
    }
    for (const f of ['dnl', 'dnlU', 'inl', 'inlU', 'inlK', 'inlPctFs']) parts.push([`${k} ${f}`, relDiff(L[f], ref[k][f])]);
    factor(L.dnlK, ref[k].dnlK);
    for (const f of ['lsb', 'offsetV', 'rmsDnl']) parts.push([`${k} ${f}`, relDiff([L[f]], [ref[k][f]])]);
    // K6c: with the run model, D23's bars kept beside its own.
    const d = ref[`${k}D23`];
    if (d) factor(L.dnlKD23, d.dnlK);
    if (d) for (const [f, g] of [['inlUD23', 'inlU'], ['inlKD23', 'inlK']]) parts.push([`${k} ${f}`, L[f] ? relDiff(L[f], d[g]) : Infinity]);
    else if (L.inlUD23) parts.push([`${k}: a run model numpy does not fit`, Infinity]);
  }
  if (ref.runModel) {
    const m = t.runToRun.runModel;
    if (!m) parts.push(['run model missing', Infinity]);
    else for (const f of ['runs', 'psiSdV', 'dfPsi', 'columnSdV']) parts.push([`run model ${f}`, relDiff([m[f]].flat(), [ref.runModel[f]].flat())]);
  }
  if (ref.idealErrors) for (const f of ['offsetV', 'offsetLsb', 'gainV', 'gainLsb', 'gainPctFs', 'offsetU', 'gainU']) parts.push([`ideal ${f}`, relDiff([t.idealErrors[f]], [ref.idealErrors[f]])]);
  if (ref.bitweights && bw) {
    const c = bw.combined;
    if (!c) parts.push(['bit weights missing', Infinity]);
    else {
      for (const f of ['weightV', 'errorLsb', 'uLevelsV', 'uV']) parts.push([`bit weights ${f}`, relDiff(c.weights.map((w) => w[f]), ref.bitweights[f])]);
      parts.push(['bit weights residual', relDiff(c.residualLsb, ref.bitweights.residualLsb)]);
      if (ref.bitweights.uModelV) for (const f of ['uModelV', 'k95']) parts.push([`bit weights ${f}`, relDiff(c.weights.map((w) => w[f] ?? NaN), ref.bitweights[f])]);
      for (const f of ['rmsResidualLsb', 'rmsInlLsb', 'explained']) parts.push([`bit weights ${f}`, relDiff([c[f]], [ref.bitweights[f]])]);
      for (const r of bw.runs) if (r.fit) parts.push([`run ${r.run} bit errors`, relDiff(r.fit.weights.map((w) => w.errorLsb), ref.bitweights.runs[String(r.run)] ?? [])]);
    }
  }
  let worst = ['', 0];
  for (const p of parts) if (!(p[1] <= worst[1])) worst = p;
  // K5: the worst apart from the Student t factors, which differ by 3–4e-9 between scipy versions (1.11 against 1.17).
  let rest = ['', 0];
  for (const p of parts) if (!/k95|dnlK|inlK/.test(p[0]) && !(p[1] <= rest[1])) rest = p;
  return [...worst, rest, bars];
}

function summary(name, t, res) {
  const lines = [];
  const T = t.terminal;
  const B = t.best;
  if (!T) return [`${name}: fewer than two codes`];
  const ext = (e) => (e ? `${sgn(e.value)} ± ${e.u.toFixed(4)} LSB (95 %: ± ${(e.k * e.u).toFixed(4)}, k ${e.k.toFixed(2)}) at ${e.prevCode !== e.code ? `${e.prevCode}→${e.code}` : `code ${e.code}`}` : '—');
  lines.push(`${name}: ${t.levels.length} codes ${t.levels[0].code}…${t.levels[t.levels.length - 1].code}, ${t.levels[0].value.toFixed(6)} … ${t.levels[t.levels.length - 1].value.toFixed(6)} V; ${t.monotonic}${t.nonMonotonicAt.length ? ` at ${t.nonMonotonicAt.join(', ')}` : ''}`);
  lines.push(`  LSB terminal ${mV(T.lsb)}, best fit ${mV(B.lsb)}; offset (line at code 0) terminal ${T.offsetV.toFixed(6)} V, best ${B.offsetV.toFixed(6)} V`);
  lines.push(`  max |DNL| ${ext(T.maxDnl)} (terminal), ${ext(B.maxDnl)} (best); RMS DNL ${T.rmsDnl.toFixed(4)} LSB`);
  lines.push(`  max |INL| terminal ${ext(T.maxInl)} (${(T.inlPctFs[t.levels.findIndex((l) => l.code === T.maxInl.code)]).toFixed(4)} % FS); best fit ${ext(B.maxInl)}`);
  const us = t.levels.map((l) => l.u).sort((a, b) => a - b);
  const r2r = t.levels.filter((l) => Number.isFinite(l.runToRun)).map((l) => l.runToRun);
  const ss = t.levels.map((l) => l.uShape).sort((a, b) => a - b);
  const rr = t.runToRun;
  const sdTxt = (x, df) => (Number.isFinite(x) ? `${(x * 1e6).toFixed(1)} µV (${df} df)` : '—');
  lines.push(`  level u median ${(us[us.length >> 1] * 1e6).toFixed(2)} µV, after each run's line ${(ss[ss.length >> 1] * 1e6).toFixed(2)} µV; ${r2r.length} codes with two visits, run to run up to ${(Math.max(0, ...r2r) * 1e6).toFixed(1)} µV`);
  lines.push(`  run to run per visit (D23): levels ${sdTxt(rr.levelSdV, rr.levelDf)}, after each run's line ${sdTxt(rr.shapeSdV, rr.shapeDf)}, steps ${sdTxt(rr.stepSdV, rr.stepDf)}; INL bars from the code's own visits ${rr.codesOwn}, pooled ${rr.codesPooled}, within only ${rr.codesWithinOnly}${rr.driftTerm ? '; with the pooled-minus-normalised term' : ''}`);
  if (t.idealErrors) {
    const e = t.idealErrors;
    lines.push(`  against the ideal line: offset ${sgn(e.offsetV * 1e3, 3)} mV = ${sgn(e.offsetLsb)} LSB at code ${e.atCode}, gain error ${sgn(e.gainV * 1e3, 3)} mV = ${sgn(e.gainLsb)} LSB = ${sgn(e.gainPctFs)} % FS; max |INL| ideal ${ext(t.ideal.maxInl)}`);
  }
  if (res) {
    for (const d of res.differences) lines.push(`  run ${d.run} − run ${d.against}: ${d.codes} codes, median ${sgn(d.medianV * 1e6, 1)} µV, max |difference| ${(d.maxAbsV * 1e6).toFixed(1)} µV = ${d.maxAbsLsb.toFixed(4)} LSB at code ${d.maxAbsCode}`);
    lines.push(`  spread per code over the included runs: up to ${(res.maxSpreadV * 1e6).toFixed(1)} µV = ${res.maxSpreadLsb.toFixed(4)} LSB; ${res.ms.toFixed(1)} ms`);
  }
  return lines;
}

function bitLines(name, bw) {
  const c = bw.combined;
  if (!c) return [`${name}: no bit weights (${bw.reason})`];
  const errs = (f) => f.weights.map((w) => sgn(w.errorLsb)).join(', ');
  const lines = [`${name}: ${c.bits}-bit binary weights, errors b0…b${c.bits - 1} ${errs(c)} LSB (± ${c.weights.map((w) => (2 * w.errorU).toFixed(3)).join(', ')} at 2 u); residual rms ${c.rmsResidualLsb.toExponential(2)} LSB (max ${c.maxResidual.lsb.toExponential(2)} at ${c.maxResidual.code}) against an INL rms of ${c.rmsInlLsb.toFixed(4)}: explains ${(100 * c.explained).toFixed(1)} %`];
  for (const r of bw.runs) lines.push(`  run ${r.run}: ${r.fit ? `${errs(r.fit)} LSB, explains ${(100 * r.fit.explained).toFixed(1)} % over ${r.fit.codes.length} codes` : r.reason}`);
  for (const d of bw.changes) {
    const top = d.largest;
    lines.push(`  run ${d.run} − run ${d.against}: weights moved ${d.changes.map((x) => `${sgn(x.deltaV * 1e3, 3)}`).join(', ')} mV, offset ${sgn(d.offsetDeltaV * 1e3, 3)} mV; most: ${top.kind} ${top.index} ${sgn(top.deltaV * 1e3, 3)} mV (z ${top.z.toFixed(0)})`);
  }
  return lines;
}

export async function checkLinearity({ build, ok, ownerViews }) {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const St = require(join(build, 'lib', 'inl', 'steps.js'));
  const S = require(join(build, 'lib', 'inl', 'synth.js'));
  const Sel = require(join(build, 'lib', 'inl', 'selection.js'));
  const Lv = require(join(build, 'lib', 'inl', 'levels.js'));
  const Pr = require(join(build, 'lib', 'inl', 'pairs.js'));
  const Li = require(join(build, 'lib', 'inl', 'linearity.js'));
  const Bw = require(join(build, 'lib', 'inl', 'bitweights.js'));
  const side = (view) => {
    const mask = Sel.selectionMask(view, Sel.defaultSelection());
    const steps = St.detectSteps(view, mask);
    return { view, steps, levels: Lv.findLevels(steps), mask };
  };

  // numpy reference: one JSON per table, compared within 1e-9 relative.
  const python = findPython();
  if (!python) console.log('\nlinearity (L4a): Python with numpy not found, the comparison with ref.py is skipped');
  mkdirSync(outDir, { recursive: true });
  const reference = (name, records, runs, set, codeStep, table, bw = null) => {
    if (!python) return;
    const inPath = join(outDir, `${name}.in.json`);
    const outPath = join(outDir, `${name}.ref.json`);
    writeFileSync(inPath, JSON.stringify({ records, runs, combine: set.combine ?? 'pooled', weights: set.weights ?? 'readings', codeStep, ideal: set.ideal ?? null, bitweights: bw ? bw.settings : null, bitModel: set.bitModel ?? null }));
    const r = spawnSync(python.py, [join(here, 'ref.py'), inPath, outPath], { encoding: 'utf8' });
    if (!ok(r.status === 0 && existsSync(outPath), `ref.py failed on ${name}: ${r.stderr}`)) return;
    const [what, worst, rest, bars] = compareTable(table, JSON.parse(readFileSync(outPath, 'utf8')), bw);
    console.log(`    numpy (ref.py) on ${name}: worst relative difference ${worst.toExponential(2)}${what ? ` (${what})` : ''}; without the t factors ${rest[1].toExponential(2)}${rest[0] ? ` (${rest[0]})` : ''}; the DNL's factors ${bars.toExponential(2)}`);
    ok(bars <= 2e-2, `${name}: the DNL's coverage factors differ by ${bars.toExponential(2)}`);
    ok(worst <= 1e-9, `${name}: TS and numpy differ by ${worst.toExponential(2)} in ${what}`);
  };
  const logCase = (name, s, set = {}) => {
    const res = Li.analyseLinearity(s.steps, s.levels, set);
    res.bitWeights = Bw.analyseBitWeights(res);
    reference(name, Li.levelRecords(s.steps, s.levels), Li.runMeta(s.levels), set, s.levels.settings.codeStep, res.table, res.bitWeights);
    return res;
  };

  // ── Synth against its truth ──────────────────────────────────────────────────────────────────────────────────────
  console.log(`\nlinearity (L4a) on the owner-like synth pair without drift against its truth${python ? ` (numpy ${python.numpy})` : ''}`);
  const spec = S.ownerPairSpec();
  spec.p.drift = undefined;
  spec.p.runShifts = undefined;
  spec.n.runShifts = undefined;
  const { p, n } = S.synthPair(spec);
  const sp = side(S.synthView(p.truth));
  const sn = side(S.synthView(n.truth));
  const zsOf = (t, truth) => {
    const zi = [];
    const zd = [];
    const T = t.terminal;
    for (let i = 0; i < t.levels.length; i++) {
      const c = t.levels[i].code;
      if (T.inlU[i] > 0) zi.push(Math.abs(T.inl[i] - truth.inl[c]) / T.inlU[i]);
    }
    for (let i = 0; i < t.steps.length; i++) if (t.steps[i].span === 1) zd.push(Math.abs(T.dnl[i] - truth.dnl[t.steps[i].code]) / T.dnlU[i]);
    const within = (zs) => zs.filter((z) => z <= 3).length / zs.length;
    return { inl: within(zi), dnl: within(zd), worst: Math.max(...zi, ...zd), n: zi.length + zd.length };
  };
  const rp = logCase('synth-P', sp);
  for (const l of summary('P', rp.table, rp)) console.log(`    ${l}`);
  const zp = zsOf(rp.table, p.truth.linearity);
  const T = rp.table.terminal;
  const ends = Math.abs(T.inl[0]) + Math.abs(T.inl[T.inl.length - 1]);
  console.log(`    against the truth: INL within 3 SE for ${(zp.inl * 100).toFixed(1)} %, DNL for ${(zp.dnl * 100).toFixed(1)} % (worst z ${zp.worst.toFixed(2)}); terminal INL at the end codes ${ends.toExponential(1)}`);
  ok(rp.table.levels.length === 64 && rp.table.levels[0].code === 0, `synth P: ${rp.table.levels.length} codes`);
  ok(zp.inl >= 0.95 && zp.dnl >= 0.95 && zp.worst < 5, `synth P: INL ${zp.inl}, DNL ${zp.dnl} within 3 SE, worst ${zp.worst}`);
  ok(ends === 0, `synth P: terminal INL at the end codes ${ends}`);
  logCase('synth-P-normalised', sp, { combine: 'normalised' });
  logCase('synth-P-ideal-visits', sp, { weights: 'visits', ideal: { bits: 6, fullScaleV: 6.25, divisor: 'codes', zeroV: -6.25, sign: null } });
  // With drift and three long runs (own, pooled and carry-order step terms, the pooled-minus-normalised term, D23).
  const dspec = S.ownerPairSpec({ runs: 3, filesPerLog: 1 });
  dspec.p.drift = { tempcoPpm: 3, tempAmpK: 2, tempPeriodH: 31 };
  const sd = side(S.synthView(S.synthPair(dspec).p.truth));
  const rd = logCase('synth-P-drift', sd);
  logCase('synth-P-drift-normalised', sd, { combine: 'normalised' });
  for (const l of bitLines('synth P with drift', rd.bitWeights)) console.log(`    ${l}`);

  const pair = Pr.analysePair(sp, sn);
  const pl = Li.analysePairLinearity(sp, sn, pair);
  const diffTruthLevels = Float64Array.from(p.truth.levels, (v, k) => v - (2 * spec.cmV - n.truth.levels[k]));
  const zd = zsOf(pl.matched.table, S.linearityTruth(diffTruthLevels));
  for (const l of summary('differential (matched)', pl.matched.table, pl.matched)) console.log(`    ${l}`);
  console.log(`    against the truth: INL within 3 SE for ${(zd.inl * 100).toFixed(1)} %, DNL for ${(zd.dnl * 100).toFixed(1)} % (worst z ${zd.worst.toFixed(2)}); N on P's codes ${pl.nOnP.monotonic}`);
  ok(zd.inl >= 0.95 && zd.dnl >= 0.95 && zd.worst < 5, `synth differential: INL ${zd.inl}, DNL ${zd.dnl} within 3 SE, worst ${zd.worst}`);
  ok(pl.nOnP.monotonic === 'monotonic-inverting' && pl.p.table.monotonic === 'monotonic', `synth: P ${pl.p.table.monotonic}, N on P's codes ${pl.nOnP.monotonic}`);
  reference('synth-diff-matched', Li.pairRecords(pair, sp.levels, 'diff'), Li.runMeta(sp.levels), {}, 1, pl.matched.table);

  // ── The owner's logs ─────────────────────────────────────────────────────────────────────────────────────────────
  console.log('\nlinearity (L4a) on the owner\'s logs (A = P, B = N; flagged readings left out)');
  const A = ownerViews.find((o) => o.name === 'A');
  const B = ownerViews.find((o) => o.name === 'B');
  if (!A || !B) {
    console.log('  not found on this machine: skipped');
    return;
  }
  const sa = side(A.view);
  const sb = side(B.view);
  // An assumption for the print only (test-files.md): 6 bits, full scale 6.25 V, code 63 at 0 V.
  const q0 = 6.25 / 64;
  const ra = logCase('owner-A', sa, { ideal: { bits: 6, fullScaleV: 6.25, divisor: 'codes', zeroV: -63 * q0, sign: 1 } });
  const rb = logCase('owner-B', sb);
  logCase('owner-A-normalised', sa, { combine: 'normalised' });
  const po = Pr.analysePair(sa, sb);
  const ol = Li.analysePairLinearity(sa, sb, po);
  ol.matched.bitWeights = Bw.analyseBitWeights(ol.matched);
  reference('owner-diff-matched', Li.pairRecords(po, sa.levels, 'diff'), Li.runMeta(sa.levels), {}, 1, ol.matched.table, ol.matched.bitWeights);
  for (const l of summary('A', ra.table, ra)) console.log(`    ${l}`);
  console.log('    (the ideal line is an assumption for this print: 6 bits, full scale 6.25 V, code 63 at 0 V)');
  for (const l of summary('B', rb.table, rb)) console.log(`    ${l}`);
  console.log(`    N (B) on P's (A's) codes: ${ol.nOnP.monotonic}, terminal LSB ${mV(ol.nOnP.terminal.lsb)}`);
  for (const l of summary('differential A − B, matched in time', ol.matched.table, ol.matched)) console.log(`    ${l}`);
  for (const l of summary('differential A − B, pooled separately', ol.pooled, null)) console.log(`    ${l}`);
  console.log("    bit weights (L4b; in the terminal line's LSB):");
  for (const l of bitLines('A', ra.bitWeights)) console.log(`      ${l}`);
  for (const l of bitLines('B', rb.bitWeights)) console.log(`      ${l}`);
  for (const l of bitLines('A − B matched', ol.matched.bitWeights)) console.log(`      ${l}`);
  // test-files.md "Levels, DNL and INL": L0's 6-bit fit (its own trims and pooling: within a few 0.001 LSB).
  for (const [name, bw, errs, rms, inlRms] of [['A', ra.bitWeights, [0.016, 0.024, 0.020, 0.030, 0.013, -0.105], 1.7e-3, 0.058], ['B', rb.bitWeights, [0.016, 0.022, 0.018, 0.031, 0.015, -0.103], 2.3e-3, 0.057]]) {
    const c = bw.combined;
    if (!ok(!!c, `owner ${name}: no bit weights (${bw.reason})`)) continue;
    const worst = Math.max(...c.weights.map((w, i) => Math.abs(w.errorLsb - errs[i])));
    ok(c.bits === 6 && worst <= 0.004, `owner ${name}: bit errors ${c.weights.map((w) => w.errorLsb.toFixed(4)).join(', ')}, test-files.md says ${errs.join(', ')} (worst ${worst.toFixed(4)})`);
    ok(Math.abs(c.rmsResidualLsb - rms) <= 1e-3 && Math.abs(c.rmsInlLsb - inlRms) <= 0.002 && c.explained >= 0.95 && c.explained <= 0.99, `owner ${name}: residual rms ${c.rmsResidualLsb}, INL rms ${c.rmsInlLsb}, explained ${c.explained}; test-files.md says ${rms}, ${inlRms}, about 97 %`);
  }
  let worstMP = 0;
  const pooledAt = new Map(ol.pooled.levels.map((l, i) => [l.code, i]));
  ol.matched.table.levels.forEach((l, i) => {
    const j = pooledAt.get(l.code);
    if (j !== undefined) worstMP = Math.max(worstMP, Math.abs(ol.matched.table.terminal.inl[i] - ol.pooled.terminal.inl[j]));
  });
  const cm = ol.commonMode;
  console.log(`    matched − pooled separately: INL within ${worstMP.toExponential(2)} LSB; common mode median ${cm.median.toFixed(5)} V, ${cm.min.toFixed(5)} … ${cm.max.toFixed(5)} V, slope ${(cm.slopeVPerCode * 1e6).toFixed(2)} µV per code; ${ol.ms.toFixed(1)} ms`);

  // docs/inl-dnl/test-files.md "Levels, DNL and INL" and "The pair" (L0 used its own trims: within a few 0.001 LSB).
  const near = (x, want, tol) => Math.abs(x - want) <= tol;
  const want = [
    ['A', ra.table, 0.0961762, 0.0959804, -0.208, 32, -0.106, 32, 0.105],
    ['B', rb.table, 0.0961895, 0.0959993, -0.204, 32, -0.108, 32, 0.105],
    ['differential', ol.matched.table, 0.1923658, NaN, -0.206, 32, 0.104, 31, NaN],
  ];
  for (const [name, t, lsbT, lsbB, dnl, dnlAt, inl, inlAt, inlBest] of want) {
    const Tt = t.terminal;
    ok(near(Tt.lsb, lsbT, 5e-5) && (Number.isNaN(lsbB) || near(t.best.lsb, lsbB, 5e-5)), `owner ${name}: LSB ${mV(Tt.lsb)} / ${mV(t.best.lsb)}, test-files.md says ${mV(lsbT)} / ${mV(lsbB)}`);
    ok(near(Tt.maxDnl.value, dnl, 0.004) && Tt.maxDnl.code === dnlAt, `owner ${name}: max |DNL| ${Tt.maxDnl.value} at ${Tt.maxDnl.code}, test-files.md says ${dnl} at ${dnlAt}`);
    ok(near(Tt.maxInl.value, inl, 0.004) && Tt.maxInl.code === inlAt, `owner ${name}: max |INL| ${Tt.maxInl.value} at ${Tt.maxInl.code}, test-files.md says ${inl} at ${inlAt}`);
    if (!Number.isNaN(inlBest)) ok(near(Math.abs(t.best.maxInl.value), inlBest, 0.004) && t.best.maxInl.code === 32, `owner ${name}: best-fit max |INL| ${t.best.maxInl.value} at ${t.best.maxInl.code}`);
    ok(t.monotonic === 'monotonic', `owner ${name}: ${t.monotonic}`);
  }
  ok(ol.nOnP.monotonic === 'monotonic-inverting', `owner: B on A's codes ${ol.nOnP.monotonic}`);
  ok(worstMP < 1e-3, `owner: matched and pooled-separately INL differ by ${worstMP} LSB`);

  // ── L13c (D25): the ideal line assumed from the data, as the core does when nothing is typed ─────────────────────
  console.log("\nfull scale assumed from the data (L13c, D25) on the owner's logs");
  const ga = Li.analyseLinearity(sa.steps, sa.levels, { assume: true });
  const gb = Li.analyseLinearity(sb.steps, sb.levels, { assume: true });
  const gp = Li.analysePairLinearity(sa, sb, po, { assume: true });
  const fsLine = (name, used, t) => {
    const g = used.guess;
    const r = g.reason;
    const why = r.key === 'levels'
      ? `${r.codes} codes → ${g.bits} bits; LSB ${mV(r.lsbV)} (${r.lsbFrom === 'bit0' ? `median of ${r.bit0Steps} bit-0 steps` : 'best fit'}) × ${2 ** g.bits} = ${r.rawV.toFixed(5)} V, ${r.fsFrom} by ${sgn(r.snapPct, 3)} %; code ${r.anchorCode} at ${(r.anchorV * 1e3).toFixed(3)} mV ${r.anchor === 'zero' ? 'anchored at 0 V' : 'anchored at its level'}`
      : `from the sides (${r.pFullScaleV} V and ${r.nFullScaleV} V, zeros ${r.pZeroV.toFixed(8)} and ${r.nZeroV.toFixed(8)} V) and the ${r.relation} relation, constant ${r.constant}`;
    const e = t.idealErrors;
    console.log(`  ${name}: ${g.bits} bits, full scale ${g.fullScaleV} V, ideal LSB ${mV(g.fullScaleV / 2 ** g.bits)}, zero ${g.zeroV.toFixed(8)} V at code 0 (${why})`);
    if (e) console.log(`    against it: offset ${sgn(e.offsetV * 1e3, 3)} mV at code ${e.atCode} (${sgn(e.offsetPctFs, 3)} % FS), gain error ${sgn(e.gainV * 1e3, 3)} mV = ${sgn(e.gainLsb, 3)} LSB = ${sgn(e.gainPctFs, 3)} % FS; full scale ${t.fullScaleFrom}`);
  };
  fsLine('A', ga.idealUsed, ga.table);
  fsLine('B', gb.idealUsed, gb.table);
  if (gp.diffIdealUsed) fsLine('A − B', gp.diffIdealUsed, gp.differential);
  for (const [name, u] of [['A', ga.idealUsed], ['B', gb.idealUsed]]) {
    const r = u?.guess?.reason;
    ok(!!u && u.spec.bits === 6 && u.spec.fullScaleV === 6.25 && r?.key === 'levels' && r.anchor === 'zero' && r.anchorCode === 63 && Math.abs(u.spec.zeroV + 6.15234375) < 1e-12,
      `owner ${name}: assumed ${u?.spec.bits} bits, ${u?.spec.fullScaleV} V, zero ${u?.spec.zeroV} (${JSON.stringify(r)}); D25 says 6 bits, 6.25 V, code 63 at 0 V`);
  }
  ok(ga.table.fullScaleFrom === 'assumed' && ga.table.chosen.kind === 'terminal', `owner A: full scale ${ga.table.fullScaleFrom}, headline line ${ga.table.chosen.kind}`);
  const d = gp.diffIdealUsed;
  ok(!!d && d.spec.bits === 6 && Math.abs(d.spec.fullScaleV - 12.5) < 1e-9 && Math.abs(d.spec.zeroV + 6.15234375) < 1e-9 && gp.differential.fullScaleFrom === 'assumed',
    `owner A − B: assumed ${d?.spec.bits} bits, ${d?.spec.fullScaleV} V, zero ${d?.spec.zeroV}; D25 says 12.5 V, zero −6.15234375 V at P's code 0`);
}
