// Step K15 of docs/inl-dnl/backlog-sweep.md (notes-K15.md): the units (BL264) and the datasheet limits (BL273) against
// the numpy reference ref_k15.py, on the owner-like synth pair (P with an ideal line typed, and the differential) and
// the owner's A0/B0 and their differential when present: every line's DNL, INL and bars in V and % FS (the chart's
// series, divided by its volt prefix, and the Codes table's columns, each INL column on its own line), the core's
// INL in % FS (`inlPctFs`), and the pass/fail per code of limits in LSB, % FS and V, per code range with and without the
// one number, a curve, and the value alone (1e-12 relative; pass/fail exactly). Called by check.mjs (`--only k15`).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, 'out', 'k15');

function findPython() {
  for (const py of ['C:/Python314/python.exe', 'python3', 'python']) {
    const r = spawnSync(py, ['-c', 'import numpy; print(numpy.__version__)'], { encoding: 'utf8', timeout: 20_000, stdio: ['ignore', 'pipe', 'pipe'] });
    if (r.status === 0) return { py, ver: r.stdout.trim() };
  }
  return null;
}

function relDiff(a, b) {
  const xs = Array.from(a);
  if (xs.length !== b.length) return Infinity;
  const fin = (v) => typeof v === 'number' && Number.isFinite(v);
  let worst = 0;
  for (let i = 0; i < xs.length; i++) {
    if (!fin(xs[i]) && !fin(b[i])) continue;
    if (fin(xs[i]) !== fin(b[i])) return Infinity;
    worst = Math.max(worst, Math.abs(xs[i] - b[i]) / Math.max(Math.abs(xs[i]), Math.abs(b[i]), 1e-300));
  }
  return worst;
}

/** Limit specs over a table of `n` codes from `c0`: every form of BL273. */
function specs(c0, n) {
  const m = c0 + Math.floor(n / 2);
  const end = c0 + n - 1;
  return [
    { name: 'one number LSB', inl: 0.05, dnl: 0.05 },
    { name: 'one number % FS', inl: 0.08, dnl: 0.05, inlForm: { unit: 'pctfs' }, dnlForm: { unit: 'pctfs' } },
    { name: 'one number V', inl: 5e-3, dnl: 2e-3, inlForm: { unit: 'v' }, dnlForm: { unit: 'v' } },
    { name: 'ranges without a number', inl: null, dnl: null, inlForm: { rows: [{ from: c0, to: m, v: 0.02 }, { from: m + 1, to: end - 2, v: 0.2 }] }, dnlForm: { rows: [{ from: c0 + 2, to: end, v: 0.03 }] } },
    { name: 'ranges in % FS with a number', inl: 1, dnl: null, inlForm: { unit: 'pctfs', rows: [{ from: c0 + 3, to: m, v: 0.01 }, { from: m - 2, to: end, v: 0.5 }] } },
    { name: 'curve', inl: null, dnl: 0.01, inlForm: { curve: true, rows: [{ from: c0 + 1, to: c0 + 1, v: 0.01 }, { from: m, to: m, v: 0.1 }, { from: end - 1, to: end - 1, v: 0.02 }] } },
    { name: 'curve in V, value alone', inl: 3e-3, dnl: 0.04, check: 'value', inlForm: { unit: 'v', curve: true, rows: [{ from: c0, to: c0, v: 1e-4 }, { from: end, to: end, v: 9e-3 }] } },
    { name: 'value alone', inl: 0.03, dnl: 0.03, check: 'value' },
  ];
}

export async function checkK15({ build, ok, ownerViews }) {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const R = (m) => require(join(build, 'lib', 'inl', `${m}.js`));
  const St = R('steps');
  const S = R('synth');
  const Sel = R('selection');
  const Lv = R('levels');
  const Pr = R('pairs');
  const Li = R('linearity');
  const Lm = R('limits');
  const U = R('units');
  const Rs = require(join(build, 'lib', 'inl', 'chart', 'results.js'));
  const Tb = require(join(build, 'lib', 'inl', 'export', 'tables.js'));
  const python = findPython();
  console.log(`\nK15: units and datasheet limits${python ? ` (numpy ${python.ver})` : ' (Python with numpy not found: the comparison with ref_k15.py is skipped)'}`);
  mkdirSync(outDir, { recursive: true });
  const side = (view) => {
    const mask = Sel.selectionMask(view, Sel.defaultSelection());
    const steps = St.detectSteps(view, mask);
    return { view, steps, levels: Lv.findLevels(steps), mask };
  };

  const tables = [];
  const sp = S.synthPair(S.ownerPairSpec({ codes: 64, dwell: 300, runs: 3, filesPerLog: 1 }));
  const sa = side(S.synthView(sp.p.truth));
  const sb = side(S.synthView(sp.n.truth));
  tables.push(['synth P (ideal line typed)', Li.analyseLinearity(sa.steps, sa.levels, { ideal: { bits: 6, fullScaleV: 6.25, zeroV: -6.15234375, divisor: 'codes', sign: null }, line: 'ideal' }).table]);
  const pl = Li.analysePairLinearity(sa, sb, Pr.analysePair(sa, sb));
  if (pl?.differential) tables.push(['synth P − N', pl.differential]);
  const OA = ownerViews.find((o) => o.name === 'A');
  const OB = ownerViews.find((o) => o.name === 'B');
  if (OA && OB) {
    const a = side(OA.view);
    const b = side(OB.view);
    tables.push(['owner A0', Li.analyseLinearity(a.steps, a.levels).table]);
    const op = Li.analysePairLinearity(a, b, Pr.analysePair(a, b));
    if (op?.differential) tables.push(['owner A − B', op.differential]);
  } else console.log('    the owner\'s A0/B0 not opened: their cases are skipped');

  const input = [];
  for (const [name, t] of tables) {
    const lines = {};
    for (const k of ['terminal', 'best', 'ideal']) {
      const L = t[k];
      if (L) lines[k] = { lsb: L.lsb, dnl: Array.from(L.dnl), dnlU: Array.from(L.dnlU), dnlK: Array.from(L.dnlK), inl: Array.from(L.inl), inlU: Array.from(L.inlU), inlK: Array.from(L.inlK) };
    }
    const codes = t.levels.map((l) => l.code);
    input.push({ name, fs: t.fullScaleV, chosen: t.chosen.kind, bars: '95', lines, codes, stepCodes: t.steps.map((s) => s.code), limits: specs(codes[0], codes.length) });
  }
  if (!python) return;
  const inPath = join(outDir, 'k15.in.json');
  const outPath = join(outDir, 'k15.ref.json');
  writeFileSync(inPath, JSON.stringify(input));
  const r = spawnSync(python.py, [join(here, 'ref_k15.py'), inPath, outPath], { encoding: 'utf8' });
  if (!ok(r.status === 0 && existsSync(outPath), `ref_k15.py ran: ${r.stderr}`)) return;
  const ref = JSON.parse(readFileSync(outPath, 'utf8'));
  tables.forEach(([name, t], c) => {
    const rf = ref[c];
    const parts = [];
    for (const unit of ['v', 'pctfs']) {
      // The chart's series (the chosen line; V scaled to its prefix, taken back here).
      const s = Rs.resultsSeries(t, '95', unit);
      const f = unit === 'v' ? U.voltPrefix(t.chosen.lsb)[0] : 1;
      const want = rf.units[`${t.chosen.kind} ${unit}`];
      for (const k of ['dnl', 'dnlBar', 'inl', 'inlBar']) parts.push([`series ${unit} ${k}`, relDiff(Array.from(s[k], (x) => x / f), want[k])]);
      // The Codes table's columns, each INL on its own line.
      const rows = Tb.codeRows(t, new Map(), '95', { inl: null, dnl: null }, unit);
      const stepAt = new Map(t.steps.map((q, j) => [q.code, j]));
      const dnlRows = rows.map((q) => (stepAt.has(q.code) ? q.dnl : NaN));
      parts.push([`table ${unit} dnl`, relDiff(dnlRows.filter((_, i) => stepAt.has(rows[i].code)), t.steps.map((q) => want.dnl[stepAt.get(q.code)]).filter((_, j) => rows.some((x) => x.code === t.steps[j].code)))]);
      for (const [col, line] of [['inlT', 'terminal'], ['inlB', 'best'], ['inlI', 'ideal']]) if (rf.units[`${line} ${unit}`]) parts.push([`table ${unit} ${col}`, relDiff(rows.map((q) => q[col]), rf.units[`${line} ${unit}`].inl)]);
      parts.push([`table ${unit} inlBar`, relDiff(rows.map((q) => q.inlBar), want.inlBar)]);
    }
    for (const k of ['terminal', 'best', 'ideal']) if (t[k]) parts.push([`core inlPctFs ${k}`, relDiff(t[k].inlPctFs, rf.units[`${k} core pctfs`])]);
    let worst = ['', 0];
    for (const p of parts) if (!(p[1] <= worst[1])) worst = p;
    ok(worst[1] <= 1e-12, `K15 ${name}: V and % FS of every line (chart series, Codes table, core's inlPctFs) equal numpy's within 1e-12 (worst ${worst[1].toExponential(2)}${worst[0] ? ` in ${worst[0]}` : ''})`);
    const sp2 = input[c].limits;
    const bad = [];
    const counts = [];
    sp2.forEach((spec, j) => {
      const ch = Lm.checkLimits(t, spec);
      const w = rf.checks[j];
      const same = (a, b) => a.length === b.length && a.every((x, i) => (x ?? null) === (b[i] ?? null));
      if (!ch || !same(ch.inl, w.inl) || !same(ch.dnl, w.dnl)) bad.push(spec.name);
      counts.push(`${spec.name}: ${ch ? `${ch.inlFails}/${ch.dnlFails} fails of ${ch.checked}` : '—'}`);
    });
    ok(bad.length === 0, `K15 ${name}: pass/fail per code of ${sp2.length} limit forms equals numpy's exactly`, bad.join(', ') || counts.join('; '));
    console.log(`    ${name}: ${counts.join('; ')}`);
  });
}
