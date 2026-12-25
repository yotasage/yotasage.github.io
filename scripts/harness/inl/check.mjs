// Engine checks of the INL & DNL analyser (docs/inl-dnl/milestones.md; step L1: logs). Compiles lib/inl with the repo's
// own TypeScript into .build/ (git-ignored), then:
//   1. synth: the owner-like pair (64 codes, 1350-reading dwell, 3 long runs, two files per log) written as HMC8012 text
//      into out/ (git-ignored), read back through lib/waveforms, grouped into logs A and B and joined back sample for
//      sample; A's log split into three files joins back too; the nonmono and flags fixtures read back.
//   3. step L2: the steps stage on the synth fixtures against their truth and on the owner's logs (check-steps.mjs);
//      `--perf` also times it on the 1 M and 10 M fixtures.
//   4. step L3a: levels, runs and codes on the synth fixtures against their truth and on the owner's logs (check-levels.mjs);
//   5. step L3b: pairs and clocks on the owner-like synth pair against its truth and on the owner's A0/B0 (check-pairs.mjs);
//   6. step L4a: linearity against the numpy reference ref.py, the synth truth, and the owner's A0/B0 and their
//      differential (check-linearity.mjs; the numpy comparison is skipped with a note without Python and numpy);
//      step L4b adds the D23 error bars and the bit weights to both, and prints the owner's bars and weights per run;
//   7. step L4b: the coverage study of the error bars (check-coverage.mjs): `--coverage N` seeds per case (default 24),
//      K6b's cases (`--cov-cases key,key`: 4 and 6 runs, segmented, code step 2, offset and gain alone, the drift path);
//   7b. step L13a: the architecture view against `ref.py arch` (numpy), and on the owner's A0/B0 and differential (check-arch.mjs);
//   7b3. step K15: the units (V, % FS) and the datasheet limits against `ref_k15.py` (check-k15.mjs; `--only k15` alone);
//   7b2. step K7: Allan bounds (EDF, χ²), the differential's Allan curves, weighted polynomial INL, up − down against `ref_k7.py` (check-k7.mjs; `--only k7` alone);
//   7c. step L12a: the drift model against `ref.py drift` (numpy), on a synth drift and the owner's A0/B0 and differential, and BL300 (check-drift.mjs);
//   7d. step L11a: the ADC tests against `ref.py adc` (numpy), on synth ADCs with a known transfer, and the owner's A0/B0 mode (check-adc.mjs);
//   7d2. step T1a: the theory figures' data, `allan` against `ref.py arch` and `ramp` against `ref.py adc` (check-theoryfig.mjs);
//   7e. step V3a: the chart goldens (golden-charts.mjs): every chart kind's default display list against its hash;
//   7f. steps P6a, P6b-1: the Python figures (check-py.mjs): every golden chart's matplotlib script run and read back;
//   7g. step E4a: the TikZ/pgfplots figures (check-tex.mjs): every golden and look case read back and compiled with pdflatex;
//   8. step L5: the analysis core, sliced and cached, in this thread and in a worker_threads worker (check-core.mjs);
//      `--only core` compiles and runs this part alone.
//   2. the owner's logs (owner-files.mjs, BL511): exactly the files of --a and --b in --dir (default A0.CSV and B0.CSV),
//      read by exact path and never by listing the folder, so A1–A3 and B1–B3 beside them are not read; skipped with a
//      note when absent. With the default two, the counts and times of docs/inl-dnl/test-files.md are checked; the
//      figures every later owner check holds to are those of A0 and B0 alone.
// Usage: npm run check [-- --dir <folder of the owner's logs>] [-- --a A0.CSV[,A1.CSV…]] [-- --b B0.CSV[,…]] [-- --perf]
//        [-- --coverage N] [-- --cov-cases key,key] [-- --only core]; npm run a3 [-- --dir <folder>] [-- --a3-dir <folder>] [-- --a A3.CSV] [-- --b B3.CSV]
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { THEORY_FIG_FILES } from './check-theoryfig.mjs';
import { ownerFiles, printOwnerFiles } from './owner-files.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const build = join(here, '.build');
const out = join(here, 'out');
const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
// npm run a3 reads A3.CSV and B3.CSV, from --a3-dir when given, else --dir.
const owner = only === 'a3'
  ? ownerFiles(args, { a: 'A3.CSV', b: 'B3.CSV', dir: args.includes('--a3-dir') ? args[args.indexOf('--a3-dir') + 1] : null })
  : ownerFiles(args);
printOwnerFiles(owner, args);

// ── Compile ────────────────────────────────────────────────────────────────────────────────────────────────────────
const tsc = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
if (!existsSync(tsc)) {
  console.error('TypeScript not found at node_modules/.bin/tsc: run npm install in the repo first.');
  process.exit(1);
}
rmSync(build, { recursive: true, force: true });
mkdirSync(build, { recursive: true });
const cfg = join(build, 'tsconfig.json');
writeFileSync(cfg, JSON.stringify({
  compilerOptions: {
    lib: ['dom', 'dom.iterable', 'ES2022'], target: 'ES2022', module: 'node16', moduleResolution: 'node16', esModuleInterop: true,
    resolveJsonModule: true, isolatedModules: true, skipLibCheck: true, strict: false, outDir: build, rootDir: root,
    typeRoots: [join(root, 'node_modules', '@types')], types: ['node'],
  },
  files: ['types.ts', 'logs.ts', 'selection.ts', 'synth.ts', 'robust.ts', 'settling.ts', 'steps.ts', 'synthCheck.ts', 'levelTypes.ts', 'levels.ts', 'pairTypes.ts', 'pairs.ts', 'k30PairFixture.ts', 'pairSweep.ts', 'overview.ts', 'overviewLane.ts', 'linearityTypes.ts', 'linearity.ts', 'bitweights.ts', 'noise.ts', 'limits.ts', 'limitPath.ts', 'units.ts', 'limitRows.ts', 'chart/results.ts', 'export/tables.ts', 'hints.ts', 'arch.ts', 'pairAllan.ts', 'updown.ts', 'waits.ts', 'worker/protocol.ts', 'worker/core.ts', 'worker/serve.ts', 'worker/client.ts', 'worker/local.ts', 'adc/analyse.ts', 'adc/synth.ts', 'adc/synthSweep.ts', 'adc/limits.ts', ...THEORY_FIG_FILES].map((f) => join(root, 'lib', 'inl', f)),
}));
const t0 = performance.now();
const c = spawnSync(tsc, ['-p', cfg], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
if (c.status !== 0) process.exit(c.status ?? 1);
writeFileSync(join(build, 'package.json'), '{"type":"commonjs"}\n');
console.log(`compiled lib/inl in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
const require = createRequire(import.meta.url);
const L = require(join(build, 'lib', 'inl', 'logs.js'));
const S = require(join(build, 'lib', 'inl', 'synth.js'));
const Sel = require(join(build, 'lib', 'inl', 'selection.js'));

// ── Helpers ────────────────────────────────────────────────────────────────────────────────────────────────────────
let failures = 0;
const fail = (msg) => {
  failures++;
  console.log(`  FAIL ${msg}`);
};
const ok = (cond, msg) => (cond ? true : (fail(msg), false));
const p2 = (v) => String(v).padStart(2, '0');
const when = (ms) => {
  if (!Number.isFinite(ms)) return '—';
  const d = new Date(Math.floor(ms / 1000) * 1000);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
};
function table(rows) {
  const head = ['log', 'parts', 'readings', 'start', 'end', 'flagged'];
  const cells = [head, ...rows.map((r) => [r.log, r.parts, String(r.n), when(r.startMs), when(r.endMs), `${r.flagged}${r.detail ? ` (${r.detail})` : ''}`])];
  const w = head.map((_, k) => Math.max(...cells.map((r) => r[k].length)));
  for (const r of cells) console.log(`  ${r.map((v, k) => v.padEnd(w[k])).join('  ')}`);
}
async function readFiles(list) {
  const parts = [];
  for (const f of list) parts.push(await L.readPart({ name: f.name, data: f.bytes, lastModified: f.lastModified ?? null }));
  return parts;
}
function summaryRows(logs, parts) {
  return logs.map((log) => {
    const v = L.joinLog(log, parts);
    const s = L.viewSummary(v);
    const detail = Object.entries(s.flagCounts).map(([k, n]) => `${k} ${n}`).join(', ');
    return { log: log.name, parts: log.parts.map((id) => id.split(':')[0]).join('+'), n: s.n, startMs: s.startMs, endMs: s.endMs, flagged: s.flagged, detail, view: v };
  });
}
/** Joined view against a synth truth, sample for sample: value, stamp and flag names. */
function sameAsTruth(view, truth, label) {
  const from = truth.loggedFrom;
  if (!ok(view.n === truth.n - from, `${label}: ${view.n} readings, expected ${truth.n - from}`)) return false;
  for (let i = 0; i < view.n; i++) {
    const k = i + from;
    if (view.values[i] !== truth.values[k] || view.tMs[i] !== truth.tMeterMs[k]) return ok(false, `${label}: sample ${i} is ${view.values[i]} at ${view.tMs[i]}, expected ${truth.values[k]} at ${truth.tMeterMs[k]}`);
    const a = view.flags[i] ? view.flagNames.filter((_, b) => view.flags[i] & (1 << b)).join() : '';
    const b = truth.flags[k] ? truth.flagNames.filter((_, q) => truth.flags[k] & (1 << q)).join() : '';
    if (a !== b) return ok(false, `${label}: flags of sample ${i} are "${a}", expected "${b}"`);
  }
  return true;
}
const enc = new TextEncoder();
function writeOut(dir, files) {
  mkdirSync(dir, { recursive: true });
  for (const f of files) writeFileSync(join(dir, f.name), f.text);
  return files.map((f) => ({ name: f.name, bytes: new Uint8Array(readFileSync(join(dir, f.name))) }));
}

// The owner's A3/B3 alone (npm run a3: 1.5 min and 2.5 GB of heap); the files by exact path from --a3-dir, else --dir.
if (only === 'a3') {
  const { checkA3 } = await import('./check-a3.mjs');
  await checkA3({ build, ok, owner });
  console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
  process.exit(failures ? 1 : 0);
}

if (only === 'core') {
  const { checkCore } = await import('./check-core.mjs');
  await checkCore({ build, ok, owner });
  console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
  process.exit(failures ? 1 : 0);
}

// ── 1. Synth ───────────────────────────────────────────────────────────────────────────────────────────────────────
console.log('\nsynth-owner: the owner-like pair, two files per log, written to out/synth-owner and read back');
{
  const t = performance.now();
  const spec = S.ownerPairSpec();
  const { p, n } = S.synthPair(spec);
  const gen = performance.now() - t;
  const files = writeOut(join(out, 'synth-owner'), [...p.files, ...n.files]);
  const tr = performance.now();
  const parts = await readFiles(files);
  const readMs = performance.now() - tr;
  const logs = L.groupParts(parts);
  const rows = summaryRows(logs, parts);
  table(rows);
  console.log(`  generated in ${(gen / 1000).toFixed(2)} s, read ${files.length} files (${(files.reduce((a, f) => a + f.bytes.length, 0) / 1e6).toFixed(1)} MB) in ${(readMs / 1000).toFixed(2)} s`);
  if (ok(logs.length === 2 && logs[0].name === 'A' && logs[1].name === 'B', `logs ${logs.map((l) => l.name)}`)) {
    if (sameAsTruth(rows[0].view, p.truth, 'A') && sameAsTruth(rows[1].view, n.truth, 'B')) console.log('  A and B join back sample for sample');
    ok(logs.every((l) => l.reasons[1]?.kind === 'continues'), 'the second file continues each log');
    const m = Sel.selectionMask(rows[0].view, Sel.defaultSelection());
    ok(m.kept + m.dropped.flagged + m.dropped.nan === rows[0].view.n, 'the default selection keeps all but flagged readings');
    console.log(`  default selection of A: ${m.kept} kept, ${m.dropped.flagged} flagged left out, ${m.starts.length} ranges`);
  }
  const t3 = S.synthLog({ ...spec.p, files: 3 });
  const f3 = writeOut(join(out, 'synth-split3'), t3.files);
  const parts3 = await readFiles(f3);
  const logs3 = L.groupParts(parts3);
  if (ok(logs3.length === 1 && logs3[0].parts.length === 3, 'three files make one log') && sameAsTruth(L.joinLog(logs3[0], parts3), t3.truth, 'A split in three')) {
    console.log(`  A split into ${f3.map((f) => f.name).join(', ')} joins back sample for sample (${t3.truth.n} readings)`);
  }
}
for (const name of ['nonmono', 'flags']) {
  const s = S.synthLog(S.fixtureSpec(name));
  const parts = await readFiles(writeOut(join(out, `synth-${name}`), s.files));
  const logs = L.groupParts(parts);
  const v = L.joinLog(logs[0], parts);
  if (sameAsTruth(v, s.truth, name)) console.log(`synth-${name}: ${v.n} readings, ${s.truth.visits.length} visits, ${s.truth.runs.length} runs, ${L.viewSummary(v).flagged} flagged; reads back sample for sample`);
}

// ── 2. The owner's logs ──────────────────────────────────────────────────────────────────────────────────────────
console.log(`\nowner's logs: ${owner.all.map((f) => f.name).join(', ')} in ${owner.dir} (by exact path)`);
const ownerViews = [];
if (owner.missing.length) console.log(`  ${owner.missing.map((f) => f.name).join(', ')} not found on this machine: skipped (the generated fixtures above are the required set)`);
else {
  const t = performance.now();
  const parts = await readFiles(owner.all.map((f) => ({ name: f.name, bytes: new Uint8Array(readFileSync(f.path)), lastModified: statSync(f.path).mtimeMs })));
  const readMs = performance.now() - t;
  const logs = L.groupParts(parts);
  const rows = summaryRows(logs, parts);
  table(rows);
  console.log(`  read ${owner.all.length} file(s) in ${(readMs / 1000).toFixed(2)} s`);
  for (const p of parts) for (const w of p.source.warnings) if (!/flagged/.test(w)) console.log(`  note ${p.fileName}: ${w}`);
  // L11a: the channel and unit of each log's first file, for check-adc.mjs's mode detection.
  const first = (log) => (parts instanceof Map ? parts.get(log.parts[0]) : parts.find((p) => p.id === log.parts[0]));
  rows.forEach((r, i) => ownerViews.push({ name: r.log, view: r.view, channel: first(logs[i])?.channel, unit: first(logs[i])?.unit }));
  if (owner.defaults) {
    // docs/inl-dnl/test-files.md "Per file".
    const want = {
      A: { n: 141046, start: '2026-12-05 14:59:32', end: '2026-12-07 06:10:17', flagged: 706 },
      B: { n: 140074, start: '2026-12-05 23:18:38', end: '2026-12-07 14:13:11', flagged: 39 },
    };
    for (const r of rows) {
      const w = want[r.log];
      if (!ok(!!w, `unexpected log ${r.log}`)) continue;
      ok(r.n === w.n && when(r.startMs) === w.start && when(r.endMs) === w.end && r.flagged === w.flagged, `${r.log}: ${r.n} readings ${when(r.startMs)} → ${when(r.endMs)}, ${r.flagged} flagged; test-files.md says ${w.n}, ${w.start} → ${w.end}, ${w.flagged}`);
    }
    if (rows.length === 2) console.log('  counts, first and last reading and flagged readings agree with test-files.md');
  } else console.log('  not the default A0.CSV and B0.CSV: the numbers of test-files.md are not checked here, and the later owner checks, which hold to A0 and B0\'s figures, may fail');
}

// K7 alone (npm run check -- --only k7): the Allan bounds, the differential's Allan curves, the weighted polynomial
// INL and up − down against ref_k7.py.
if (only === 'k7') {
  const { checkK7 } = await import('./check-k7.mjs');
  await checkK7({ build, ok, ownerViews });
  console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
  process.exit(failures ? 1 : 0);
}

// K15 alone (npm run check -- --only k15): the units and the datasheet limits against ref_k15.py.
if (only === 'k15') {
  const { checkK15 } = await import('./check-k15.mjs');
  await checkK15({ build, ok, ownerViews });
  console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
  process.exit(failures ? 1 : 0);
}

// ── 3. Steps (L2) ────────────────────────────────────────────────────────────────────────────────────────────────
const { checkSteps } = await import('./check-steps.mjs');
await checkSteps({ build, ok, ownerViews, perf: args.includes('--perf') });

// ── 4. Levels, runs and codes (L3a) ────────────────────────────────────────────────────────────────────────────────
const { checkLevels } = await import('./check-levels.mjs');
await checkLevels({ build, ok, ownerViews });

// ── 5. Pairs and clocks (L3b) ──────────────────────────────────────────────────────────────────────────────────────
const { checkPairs } = await import('./check-pairs.mjs');
await checkPairs({ build, ok, ownerViews });

// ── 5b. The differential sweep (V2a) ──────────────────────────────────────────────────────────────────────────────
const { checkSweep } = await import('./check-sweep.mjs');
await checkSweep({ build, ok, ownerViews, perf: args.includes('--perf') });

// ── 6. Linearity (L4a) ─────────────────────────────────────────────────────────────────────────────────────────────
const { checkLinearity } = await import('./check-linearity.mjs');
await checkLinearity({ build, ok, ownerViews });

// ── 7. Coverage of the error bars (L4b, K6b) ───────────────────────────────────────────────────────────────────────
// Codes of one seed share its run-to-run changes, so the shares move by a few per cent between seed sets: each case's
// INL and DNL shares must lie in its `bounds` here (with drift 88–99 %, without below 99.9 %; K6b's cases where D23's
// bars cover too little, the baseline of K6c's run model, from their 200-seed share less 4 %: notes-K6b.md).
// `--coverage N` seeds per case, `--cov-cases key,key` some of them (keys in check-coverage.mjs), `--cov-first N` other seeds.
const { checkCoverage } = await import('./check-coverage.mjs');
const argCov = process.argv.indexOf('--coverage');
const argCovCases = process.argv.indexOf('--cov-cases');
const cov = await checkCoverage({ build, ok, seeds: argCov > 0 ? Number(process.argv[argCov + 1]) : 24, only: argCovCases > 0 ? process.argv[argCovCases + 1].split(',') : null, first: process.argv.includes('--cov-first') ? Number(process.argv[process.argv.indexOf('--cov-first') + 1]) : 7000 });
for (const r of cov) {
  const [lo, hi] = r.bounds;
  ok(r.shares.every((x) => x >= lo && x < hi), `coverage ${r.name}: ${r.shares.map((x) => (100 * x).toFixed(1)).join(', ')} % outside ${100 * lo}–${100 * hi} %`);
}

// ── 7b. The DAC architecture view (L13a) ─────────────────────────────────────────────────────────────────────────
const { checkArch } = await import('./check-arch.mjs');
await checkArch({ build, ok, ownerViews });
// K7: the Allan bounds, the differential's Allan curves, the weighted polynomial INL and up − down (ref_k7.py).
const { checkK7 } = await import('./check-k7.mjs');
await checkK7({ build, ok, ownerViews });
// K15: the units and the datasheet limits (ref_k15.py).
const { checkK15 } = await import('./check-k15.mjs');
await checkK15({ build, ok, ownerViews });

// ── 7c. The drift model (L12a) and BL300's decimal commas ────────────────────────────────────────────────────────
const { checkDrift } = await import('./check-drift.mjs');
await checkDrift({ build, ok, ownerViews });
// K27a (BL881): a typed time correction (ref_k27a.py).
const { checkK27a } = await import('./check-k27a.mjs');
await checkK27a({ build, ok });
// K27d (BL804): the pair's clock at a large rate difference (ref_k27d.py).
const { checkK27d } = await import('./check-k27d.mjs');
await checkK27d({ build, ok });
// K30: a pair's match against chance (BL814) (ref_k30.py).
const { checkK30 } = await import('./check-k30.mjs');
await checkK30({ build, ok });

// ── 7d. ADC tests (L11a) ──────────────────────────────────────────────────────────────────────────────────────────
const { checkAdc } = await import('./check-adc.mjs');
await checkAdc({ build, ok, ownerViews });

// ── 7d2. The theory figures' data (T1a) against ref.py's numpy: allan and ramp ────────────────────────────────────
const { checkTheoryFig } = await import('./check-theoryfig.mjs');
await checkTheoryFig({ build, ok });

// ── 7e. The chart goldens (V3a): every chart kind's default list against lib/inl/plot/golden-charts.json ──────────
console.log('\nchart goldens (V3a): golden-charts.mjs');
const golden = spawnSync(process.execPath, [join(here, 'golden-charts.mjs')], { cwd: here, stdio: 'inherit' });
ok(golden.status === 0, 'chart goldens: a default display list differs from its hash (see the lines above)');

// ── 7f. The Python figures (P6a): every results and ADC chart as a matplotlib script, run and read back ───────────
console.log('\npython figures (P6a, P6b-1): check-py.mjs');
const py = spawnSync(process.execPath, [join(here, 'check-py.mjs')], { cwd: here, stdio: 'inherit', timeout: 2_400_000 });
ok(py.status === 0, py.error?.code === 'ETIMEDOUT' ? 'python figures: stopped at the time limit, not finished' : 'python figures: a script differs from its spec (see the lines above)');

// ── 7g. The TikZ figures (E4a): every golden chart and look case as pgfplots, read back and compiled ──────────────
console.log('\ntikz figures (E4a): check-tex.mjs');
const tz = spawnSync(process.execPath, [join(here, 'check-tex.mjs')], { cwd: here, stdio: 'inherit', timeout: 2_400_000 });
ok(tz.status === 0, 'tikz figures: a document differs from its spec or does not compile (see the lines above)');

// ── 8. The analysis core (L5) ─────────────────────────────────────────────────────────────────────────────────────
const { checkCore } = await import('./check-core.mjs');
await checkCore({ build, ok, owner });

console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
