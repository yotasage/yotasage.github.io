// Step K27d, BL804: the pair's clock when the two meters' rates differ by far more than one offset can follow
// (lib/inl/pairRate.ts), on owner-like synth pairs with a known rate: the rate, its standard error, the clocks'
// difference and the matched edges against ref_k27d.py, which tries every rate over the whole logs with numpy alone,
// and the clock against the truth. Called by check.mjs, or alone with `node check-k27d.mjs` after a build (`.build`).
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, 'out', 'k27d');

export async function checkK27d({ build, ok }) {
  const require = createRequire(import.meta.url);
  const M = (name) => require(join(build, 'lib', 'inl', `${name}.js`));
  const [S, Sel, St, P] = [M('synth'), M('selection'), M('steps'), M('pairs')];
  mkdirSync(outDir, { recursive: true });
  console.log('\nK27d the clock at a large rate difference (lib/inl/pairRate.ts) against ref_k27d.py and the truth');
  const side = (truth) => {
    const view = S.synthView(truth);
    return { view, steps: St.detectSteps(view, Sel.selectionMask(view, Sel.defaultSelection())) };
  };
  const edges = (steps) => {
    const es = steps.edges.filter((e) => !e.placed && Number.isFinite(e.stepV) && e.stepV !== 0).sort((x, y) => x.tMs - y.tMs);
    return { t: es.map((e) => e.tMs), s: es.map((e) => e.stepV) };
  };
  const got = [];
  const pairs = [];
  for (const [ppm, aheadMs, dwell, runs] of [[2342, 28_973_000, 300, 3], [-600, 4000, 600, 3], [-15_000, -3_600_000, 120, 4], [19_000, 500, 90, 4]]) {
    const spec = S.ownerPairSpec({ dwell, runs, filesPerLog: 1 });
    spec.n.meter = { aheadMs, ratePpm: ppm };
    const { p, n } = S.synthPair(spec);
    const [a, b] = [side(p.truth), side(n.truth)];
    const f = P.fitClock(a, b);
    const t = n.truth.tMeterMs.subarray(n.truth.loggedFrom);
    const at = (v, c) => v + c.offsetMs + c.ratePpm * 1e-6 * (v - (c.refMs ?? t[0]));
    let worst = 0;
    for (const v of [t[0], t[t.length - 1]]) worst = Math.max(worst, Math.abs(at(v, f.clock) - at(v, n.truth.clock)) / n.truth.intervalMs);
    got.push({ f, worst, ppm });
    pairs.push({ a: edges(a.steps), b: edges(b.steps), iv: Math.max(a.view.intervalMs, b.view.intervalMs) });
  }
  const [inPath, outPath] = [join(outDir, 'in.json'), join(outDir, 'out.json')];
  writeFileSync(inPath, JSON.stringify({ pairs }));
  const r = spawnSync('python', [join(here, 'ref_k27d.py'), inPath, outPath], { encoding: 'utf8' });
  if (r.error || /No module named 'numpy'/.test(r.stderr)) return console.log('  numpy not found: the comparison is skipped');
  if (!ok(r.status === 0, `ref_k27d.py failed: ${r.stderr}`)) return;
  JSON.parse(readFileSync(outPath, 'utf8')).pairs.forEach((g, i) => {
    const { f, worst, ppm } = got[i];
    console.log(`  ${ppm} ppm: ${f.method}, rate ${f.rate.ppm.toFixed(4)} ± ${f.rate.sePpm.toFixed(4)} ppm (numpy ${g.ppm.toFixed(4)} ± ${g.sePpm.toFixed(4)}), ${f.edges.matched} edges (numpy ${g.matched}), the clock within ${worst.toFixed(2)} readings of the truth over the whole log; ${f.ms.toFixed(0)} ms`);
    ok(f.method === 'edges' && f.rate.kept, `${ppm} ppm: no rate found (${f.notes.join('; ')})`);
    ok(f.edges.matched === g.matched, `${ppm} ppm: ${f.edges.matched} edges, numpy matches ${g.matched}`);
    ok(Math.abs(f.rate.ppm - g.ppm) <= 1e-6 * Math.abs(g.ppm) && Math.abs(f.rate.sePpm - g.sePpm) <= 1e-6 * g.sePpm, `${ppm} ppm: rate ${f.rate.ppm} ± ${f.rate.sePpm}, numpy ${g.ppm} ± ${g.sePpm}`);
    ok(Math.abs(f.aheadMs - g.aheadMs) <= 1e-3, `${ppm} ppm: ${f.aheadMs} ms ahead, numpy ${g.aheadMs}`);
    ok(worst <= 1, `${ppm} ppm: the clock is ${worst.toFixed(2)} readings off the truth`);
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  let bad = 0;
  await checkK27d({ build: join(here, '.build'), ok: (c, m) => { if (!c) { bad++; console.log(`  FAIL ${m}`); } return c; } });
  process.exit(bad ? 1 : 0);
}
