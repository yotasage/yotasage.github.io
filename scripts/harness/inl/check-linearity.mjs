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

/** Every number ref.py computes, compared with the TS table. */
function compareTable(t, ref) {
  const parts = [];
  parts.push(['codes', relDiff(t.levels.map((l) => l.code), ref.codes)]);
  parts.push(['levels', relDiff(t.levels.map((l) => l.value), ref.value)]);
  parts.push(['level u', relDiff(t.levels.map((l) => l.u), ref.u)]);
  for (const k of ['terminal', 'best', 'ideal']) {
    if (!ref[k]) continue;
    const L = t[k];
    if (!L) {
      parts.push([`${k} missing`, Infinity]);
      continue;
    }
    for (const f of ['dnl', 'dnlU', 'inl', 'inlU', 'inlPctFs']) parts.push([`${k} ${f}`, relDiff(L[f], ref[k][f])]);
    for (const f of ['lsb', 'offsetV', 'rmsDnl']) parts.push([`${k} ${f}`, relDiff([L[f]], [ref[k][f]])]);
  }
  if (ref.idealErrors) for (const f of ['offsetV', 'offsetLsb', 'gainV', 'gainLsb', 'gainPctFs']) parts.push([`ideal ${f}`, relDiff([t.idealErrors[f]], [ref.idealErrors[f]])]);
  let worst = ['', 0];
  for (const p of parts) if (!(p[1] <= worst[1])) worst = p;
  return worst;
}

function summary(name, t, res) {
  const lines = [];
  const T = t.terminal;
  const B = t.best;
  if (!T) return [`${name}: fewer than two codes`];
  const ext = (e) => (e ? `${sgn(e.value)} ± ${e.u.toFixed(4)} LSB at ${e.prevCode !== e.code ? `${e.prevCode}→${e.code}` : `code ${e.code}`}` : '—');
  lines.push(`${name}: ${t.levels.length} codes ${t.levels[0].code}…${t.levels[t.levels.length - 1].code}, ${t.levels[0].value.toFixed(6)} … ${t.levels[t.levels.length - 1].value.toFixed(6)} V; ${t.monotonic}${t.nonMonotonicAt.length ? ` at ${t.nonMonotonicAt.join(', ')}` : ''}`);
  lines.push(`  LSB terminal ${mV(T.lsb)}, best fit ${mV(B.lsb)}; offset (line at code 0) terminal ${T.offsetV.toFixed(6)} V, best ${B.offsetV.toFixed(6)} V`);
  lines.push(`  max |DNL| ${ext(T.maxDnl)} (terminal), ${ext(B.maxDnl)} (best); RMS DNL ${T.rmsDnl.toFixed(4)} LSB`);
  lines.push(`  max |INL| terminal ${ext(T.maxInl)} (${(T.inlPctFs[t.levels.findIndex((l) => l.code === T.maxInl.code)]).toFixed(4)} % FS); best fit ${ext(B.maxInl)}`);
  const us = t.levels.map((l) => l.u).sort((a, b) => a - b);
  const r2r = t.levels.filter((l) => Number.isFinite(l.runToRun)).map((l) => l.runToRun);
  lines.push(`  level u median ${(us[us.length >> 1] * 1e6).toFixed(2)} µV (${t.levels.filter((l) => l.uFrom === 'between').length} codes from the between-visit spread); ${r2r.length} codes with two visits, run to run up to ${(Math.max(0, ...r2r) * 1e6).toFixed(1)} µV`);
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

export async function checkLinearity({ build, ok, ownerViews }) {
  const { createRequire } = await import('node:module');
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

  // numpy reference: one JSON per table, compared within 1e-9 relative.
  const python = findPython();
  if (!python) console.log('\nlinearity (L4a): Python with numpy not found, the comparison with ref.py is skipped');
  mkdirSync(outDir, { recursive: true });
  const reference = (name, records, runs, set, codeStep, table) => {
    if (!python) return;
    const inPath = join(outDir, `${name}.in.json`);
    const outPath = join(outDir, `${name}.ref.json`);
    writeFileSync(inPath, JSON.stringify({ records, runs, combine: set.combine ?? 'pooled', weights: set.weights ?? 'readings', codeStep, ideal: set.ideal ?? null }));
    const r = spawnSync(python.py, [join(here, 'ref.py'), inPath, outPath], { encoding: 'utf8' });
    if (!ok(r.status === 0 && existsSync(outPath), `ref.py failed on ${name}: ${r.stderr}`)) return;
    const [what, worst] = compareTable(table, JSON.parse(readFileSync(outPath, 'utf8')));
    console.log(`    numpy (ref.py) on ${name}: worst relative difference ${worst.toExponential(2)}${what ? ` (${what})` : ''}`);
    ok(worst <= 1e-9, `${name}: TS and numpy differ by ${worst.toExponential(2)} in ${what}`);
  };
  const logCase = (name, s, set = {}) => {
    const res = Li.analyseLinearity(s.steps, s.levels, set);
    reference(name, Li.levelRecords(s.steps, s.levels), Li.runMeta(s.levels), set, s.levels.settings.codeStep, res.table);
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
  reference('owner-diff-matched', Li.pairRecords(po, sa.levels, 'diff'), Li.runMeta(sa.levels), {}, 1, ol.matched.table);
  for (const l of summary('A', ra.table, ra)) console.log(`    ${l}`);
  console.log('    (the ideal line is an assumption for this print: 6 bits, full scale 6.25 V, code 63 at 0 V)');
  for (const l of summary('B', rb.table, rb)) console.log(`    ${l}`);
  console.log(`    N (B) on P's (A's) codes: ${ol.nOnP.monotonic}, terminal LSB ${mV(ol.nOnP.terminal.lsb)}`);
  for (const l of summary('differential A − B, matched in time', ol.matched.table, ol.matched)) console.log(`    ${l}`);
  for (const l of summary('differential A − B, pooled separately', ol.pooled, null)) console.log(`    ${l}`);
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
}
