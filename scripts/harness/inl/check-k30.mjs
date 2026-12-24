// Step K30's engine checks against numpy (ref_k30.py): BL714, what a pair's edges say against chance (pairChance.ts);
// BL716, what a bend of the drift could hide in the INL (driftAlias.ts).
// Called by check.mjs, or alone with `node check-k30.mjs` after a build (`.build`).
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, 'out', 'k30');

const run = (job) => {
  let r = job.next();
  while (!r.done) r = job.next();
  return r.value;
};

export async function checkK30({ build, ok }) {
  const require = createRequire(import.meta.url);
  const M = (name) => require(join(build, 'lib', 'inl', `${name}.js`));
  const [F, C, V] = [M('k30PairFixture'), M('pairChance'), M('pairVote')];
  mkdirSync(outDir, { recursive: true });
  console.log('\nK30 a match against chance (pairChance.ts) against ref_k30.py');
  const jobs = { evidence: [], alias: [] };
  const got = { evidence: [], alias: [] };
  const list = (e) => ({ t: [...e.t], s: [...e.s] });
  // Made pairs that match, at the truth and a few seconds off it, and pairs that share nothing.
  for (const [family, seed, off] of [['whole-noisy', 7, 0], ['partial-noisy', 7, 0], ['whole', 3, 0], ['whole', 3, 9000], ['same-dwell', 4, 0], ['any', 6, 0], ['long-dwell', 9, 0]]) {
    const p = F.madePair(family, seed);
    const [a, b] = [V.edgeList(p.a.steps), V.edgeList(p.b.steps)];
    // Every second map leaves a stretch out of each log, as an exclusion does.
    const span = (v, cut) => (seed % 2 ? [[v.tMs[0], v.tMs[v.n - 1]]] : [[v.tMs[0], v.tMs[Math.floor(cut * v.n)]], [v.tMs[Math.floor((cut + 0.1) * v.n)], v.tMs[v.n - 1]]]);
    const map = { x0: a.t[0], at: a.t[0] + (p.truth?.aheadMs ?? b.t[0] - a.t[0]) + off, rate: 1 + (p.truth?.ppm ?? 300) * 1e-6 };
    for (const rel of [1, -1]) {
      const q = { a: list(a), b: list(b), sa: span(p.a.view, 0.3), sb: span(p.b.view, 0.55), map, rel, iv: F.K30_IV, trials: 1234 };
      got.evidence.push(run(C.evidenceJob(a, q.sa, b, q.sb, map, rel, q.iv, q.trials)));
      jobs.evidence.push(q);
    }
  }
  driftLogs(M, (d, a) => {
    jobs.alias.push(d);
    got.alias.push(a);
  });
  const [inPath, outPath] = [join(outDir, 'in.json'), join(outDir, 'out.json')];
  writeFileSync(inPath, JSON.stringify(jobs));
  const r = spawnSync('python', [join(here, 'ref_k30.py'), inPath, outPath], { encoding: 'utf8' });
  if (r.error || /No module named 'numpy'/.test(r.stderr)) return console.log('  numpy not found: the comparison is skipped');
  if (!ok(r.status === 0, `ref_k30.py failed: ${r.stderr}`)) return;
  const ref = JSON.parse(readFileSync(outPath, 'utf8'));
  let worst = 0;
  ref.evidence.forEach((g, i) => {
    const e = got.evidence[i];
    for (const k of ['ln', 'cls', 'need']) worst = Math.max(worst, Math.abs(e[k] - g[k]) / Math.max(1, Math.abs(g[k])));
    ok(e.met === g.met && e.of === g.of, `evidence ${i}: ${e.met} of ${e.of} met, numpy ${g.met} of ${g.of}`);
  });
  ok(worst <= 1e-9, `the evidence differs from numpy's by ${worst.toExponential(1)}`);
  console.log(`  ${ref.evidence.length} maps, ln ${Math.min(...ref.evidence.map((g) => g.ln)).toFixed(0)} to ${Math.max(...ref.evidence.map((g) => g.ln)).toFixed(0)}: numpy within ${worst.toExponential(1)}`);
  let far = 0;
  ref.alias.forEach((g, i) => { for (const k of ['ratio', 'hiddenV', 'sizeV']) far = Math.max(far, Math.abs(got.alias[i][k] - g[k]) / Math.max(1e-9, Math.abs(g[k]))); });
  ok(far <= 1e-6, `what a bend could hide differs from numpy's by ${far.toExponential(1)}`);
  console.log(`  a bend of the drift: figures ${got.alias.map((a) => a.ratio.toFixed(3)).join(' ')}: numpy within ${far.toExponential(1)}`);
}

/** Hands on what the engine asked of driftAlias.ts and what it got, for logs of a few layouts under a bending drift. */
function driftLogs(M, take) {
  const [St, S, Sel, Lv, Li, D, A] = ['steps', 'synth', 'selection', 'levels', 'linearity', 'drift', 'driftAlias'].map(M);
  const own = A.driftAliasJob;
  A.driftAliasJob = function* (d) {
    const a = yield* own(d);
    take(Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'number' ? v : Array.from(v)])), a);
    return a;
  };
  try {
    const r = (dir, more = {}) => ({ kind: 'run', dir, dwell: 40, ...more });
    const updown = [r(1), r(-1, { from: 30, to: 0 }), r(1, { from: 1, to: 31 })];
    for (const [steps, offsetV, gainV] of [[[r(-1), r(-1)], [5e-4, 3e-4], []], [[r(-1), r(-1)], [5e-4, 3e-4], [4e-6]], [[r(-1), r(-1), r(-1, { stopAfter: 800 })], [4e-4, -3e-4], [5e-6]], [updown, [5e-4, 3e-4], [4e-6, 3e-6]], [updown, [5e-4], []]]) {
      const t = S.synthLog({
        name: 'D', seed: 4, startMs: Date.UTC(2026, 11, 1, 8), intervalMs: 1000, noText: true, steps, settleTauS: 0.05,
        dac: { codes: 32, zeroV: 0.1, lsbV: 0.02, bitErrorsV: [0.0004, -0.0003, 0.0006, -0.0005, 0.0012] },
        noise: { whiteV: 3e-6, ppm: 0, flickerV: 0 }, drift: { codePoly: { offsetV, gainV, c0: 15.5 } },
      }).truth;
      const view = S.synthView(t);
      const st = St.detectSteps(view, Sel.selectionMask(view, Sel.defaultSelection()));
      const levels = Lv.findLevels(st);
      const recs = D.withTimes(Li.levelRecords(st, levels), (v) => (st.visits[v].startMs + st.visits[v].endMs) / 2);
      D.analyseDrift(recs, Li.runMeta(levels), { runs: 'all' }, Li.analyseLinearity(st, levels, { runs: 'all' }), { runChange: 'none' }, 1);
    }
  } finally {
    A.driftAliasJob = own;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  let bad = 0;
  await checkK30({ build: join(here, '.build'), ok: (c, m) => { if (!c) { bad++; console.log(`  FAIL ${m}`); } return c; } });
  process.exit(bad ? 1 : 0);
}
