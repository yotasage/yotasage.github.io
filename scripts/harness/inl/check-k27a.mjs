// Step K27a, BL581: a typed time correction. A log whose stamps are wrong by a known factor and offset (whole ms, as a
// meter writes them) is corrected in the core; ref_k27a.py corrects the raw stamps on its own and works out the visits'
// times and drift rates and the drift model from them; both are held to the log's true drift. Called by check.mjs, or
// alone with `node check-k27a.mjs` after a build (`.build`).
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, 'out', 'k27a');

export async function checkK27a({ build, ok }) {
  const require = createRequire(import.meta.url);
  const M = (name) => require(join(build, 'lib', 'inl', `${name}.js`));
  const [S, C, D, Li] = [M('synth'), M(join('worker', 'core')), M('drift'), M('linearity')];
  mkdirSync(outDir, { recursive: true });
  console.log('\nK27a time correction (lib/inl/timeCorrection.ts) against ref_k27a.py');
  const spec = {
    name: 'T', seed: 7, startMs: Date.UTC(2026, 11, 1, 8), intervalMs: 1000,
    dac: { codes: 32, zeroV: 0.1, lsbV: 0.02, bitErrorsV: [0.0004, -0.0003, 0.0006, -0.0005, 0.0012] },
    steps: [1, -1, 1, -1].map((dir) => ({ kind: 'run', dir, dwell: 40 })),
    noise: { whiteV: 3e-6, ppm: 0, flickerV: 0 }, drift: { codePoly: { offsetV: [2e-3, -6e-4], gainV: [8e-6], c0: 15.5 } }, settleTauS: 0.05,
  };
  const part = S.synthPart(S.synthLog(spec).truth);
  const logs = [];
  const got = [];
  for (const [factor, offsetMs] of [[1.002342, 5000], [0.5, -3_600_000]]) {
    const t0 = part.tAbsMs[0];
    const t = Float64Array.from(part.tAbsMs, (v) => Math.round(t0 - offsetMs + (v - t0) / factor));
    const core = new C.InlCore({ budgetMs: Infinity });
    const id = core.addParts([{ ...part, tAbsMs: t, startMs: t[0], endMs: t[t.length - 1] }]).logs[0].id;
    const info = core.group([], { [id]: { factor, offsetMs } }).logs[0];
    const r = (await core.analyse({ v: 1, defaults: { steps: { clipSigma: 1000 } }, linearity: { runs: 'all' } })).logs[0];
    const steps = r.steps.value;
    const levels = r.levels.value;
    const d = r.linearity.value.drift;
    const recs = D.withTimes(Li.levelRecords(steps, levels), (v) => v);
    const tb = D.driftTable(recs, Li.includeFn(Li.runMeta(levels), 'all'));
    logs.push({
      t: [...t], v: [...part.values], factor, offsetMs, visits: steps.visits.map((v) => [v.start, v.end, v.settledStart, v.settledEnd, 0]),
      drift: { visit: tb.tMs, code: tb.code, mean: tb.mean, se: tb.se, dO: d.offsetDegree, dG: d.gainDegree, c0: d.c0, tRef: d.tRefMs, half: d.halfSpanMs },
    });
    got.push({ info, steps, d, factor });
  }
  const inPath = join(outDir, 'in.json');
  const outPath = join(outDir, 'out.json');
  writeFileSync(inPath, JSON.stringify({ logs }));
  const r = spawnSync('python', [join(here, 'ref_k27a.py'), inPath, outPath], { encoding: 'utf8' });
  if (r.error || /No module named 'numpy'/.test(r.stderr)) return console.log('  numpy not found: the comparison is skipped');
  if (!ok(r.status === 0, `ref_k27a.py failed: ${r.stderr}`)) return;
  JSON.parse(readFileSync(outPath, 'utf8')).logs.forEach((g, i) => {
    const { info, steps, d, factor } = got[i];
    const max = (xs) => xs.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
    const tMs = max([info.startMs - g.first, info.endMs - g.last, ...steps.visits.flatMap((v, k) => [v.startMs - g.visits[k][0], v.endMs - g.visits[k][1]])]);
    // A rate is judged against its own uncertainty and the largest rate: a visit's rate is noise about zero for some.
    const full = steps.visits.map((v, k) => [v, g.visits[k][2]]).filter(([v]) => v.n === v.settledEnd - v.settledStart);
    const big = max(full.map(([, s]) => s));
    const rate = max(full.map(([v, s]) => (v.slope - s) / big));
    const coef = max(d.coef.map((c, k) => (c - g.coef[k]) / Math.max(Math.abs(c), Math.sqrt(d.cov[k * d.coef.length + k]))));
    const truth = 2e-3 - 2 * 6e-4 * ((d.tRefMs - part.tAbsMs[0]) / 3.6e6);
    console.log(`  × ${factor}: times within ${tMs.toExponential(1)} ms, ${full.length} of ${steps.visits.length} visits' rates within ${rate.toExponential(1)} of the largest, drift coefficients within ${coef.toExponential(1)}; o′ at the middle ${(g.perHour[0] * 1e3).toFixed(4)} mV/h, true ${(truth * 1e3).toFixed(4)}`);
    ok(tMs <= 1e-3, `× ${factor}: a corrected time is ${tMs} ms off numpy's`);
    ok(full.length > 0 && rate <= 1e-6, `× ${factor}: a visit's rate is ${rate} off numpy's`);
    ok(coef <= 1e-6, `× ${factor}: a drift coefficient is ${coef} off numpy's`);
    ok(Math.abs(g.perHour[0] / truth - 1) <= 0.01, `× ${factor}: the drift per hour is ${g.perHour[0]} V, ${truth} true`);
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  let bad = 0;
  await checkK27a({ build: join(here, '.build'), ok: (c, m) => { if (!c) { bad++; console.log(`  FAIL ${m}`); } return c; } });
  process.exit(bad ? 1 : 0);
}
