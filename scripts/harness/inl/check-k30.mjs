// Step K30's engine checks against numpy (ref_k30.py): BL714, what a pair's edges say against chance (pairChance.ts).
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
  const jobs = { evidence: [] };
  const got = { evidence: [] };
  const list = (e) => ({ t: [...e.t], s: [...e.s] });
  // Made pairs that match, at the truth and a few seconds off it, and pairs that share nothing.
  for (const [family, seed, off] of [['whole-noisy', 7, 0], ['partial-noisy', 7, 0], ['whole', 3, 0], ['whole', 3, 9000], ['same-dwell', 4, 0], ['any', 6, 0], ['long-dwell', 9, 0]]) {
    const p = F.madePair(family, seed);
    const [a, b] = [V.edgeList(p.a.steps), V.edgeList(p.b.steps)];
    const span = (v) => [v.tMs[0], v.tMs[v.n - 1]];
    const map = { x0: a.t[0], at: a.t[0] + (p.truth?.aheadMs ?? b.t[0] - a.t[0]) + off, rate: 1 + (p.truth?.ppm ?? 300) * 1e-6 };
    for (const rel of [1, -1]) {
      const q = { a: list(a), b: list(b), sa: span(p.a.view), sb: span(p.b.view), map, rel, iv: F.K30_IV, trials: 1234 };
      got.evidence.push(run(C.evidenceJob(a, q.sa, b, q.sb, map, rel, q.iv, q.trials)));
      jobs.evidence.push(q);
    }
  }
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
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  let bad = 0;
  await checkK30({ build: join(here, '.build'), ok: (c, m) => { if (!c) { bad++; console.log(`  FAIL ${m}`); } return c; } });
  process.exit(bad ? 1 : 0);
}
