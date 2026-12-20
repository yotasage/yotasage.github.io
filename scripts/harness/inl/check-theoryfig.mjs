// Step T1a of docs/inl-dnl/milestones-6.md (D72): the theory figures' data (lib/inl/theory/) against the numpy reference
// ref.py, where ref.py takes that input as it is: Figure `allan`'s two series through `ref.py arch` (overlapping Allan
// deviation from moving means, batch means from reshaped blocks) and Figure `ramp`'s histogram at every slider
// position through `ref.py adc` (IEEE 1241 eq. 20: levels and terminal DNL), both within 1e-9 relative; β₉₉ = Z99/√H_ideal
// from the counts; T1b adds Figure `sine` through `ref.py adc` (IEEE 1241 eq. 27: levels, sine, DNL, ideal counts).
// Prints each figure's labelled numbers (EN) and the time the figures' data take on first use.
// Called by check.mjs with its build (7d2), or on its own: `node check-theoryfig.mjs` compiles lib/inl/theory into
// .build-theoryfig/. T2: `writeFigRef` writes out/theoryfig/ref.json, what browser area `theoryfig` (ui-theoryfig.mjs)
// compares the drawn figures with: per figure its labels (`data-v` and the text in EN and NB), caption and text
// alternatives, and for `sum` every slider position; `node check-theoryfig.mjs --ref` compiles and writes only that.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const outDir = join(here, 'out', 'theoryfig');
export const THEORY_FIG_FILES = ['theory/linesFig.ts', 'theory/poolFig.ts', 'theory/bitsFig.ts', 'theory/noiseFig.ts', 'theory/adcFig.ts', 'theory/fullscaleFig.ts', 'theory/driftFig.ts', 'theory/figures.ts', 'theory/figCheck.ts', '../ui/i18n/inlTheoryFig.ts', '../ui/i18n/inlTheoryFig2.ts', '../ui/i18n/inlTheoryFig3.ts'];
export const FIG_REF_FILE = join(outDir, 'ref.json');

/** The figures area `theoryfig` checks, in reading order (T3–T5 add theirs; K20b `drift`). */
export const DRAWN_FIGS = [
  'dacAdc', 'anatomy', 'lines', 'sum', 'offsetGain', 'nonMono', 'visits', 'blocks', 'runTerm', 'normalise', 'drift', 'topBit', 'weights', 'carry', 'allan',
  'resolution', 'ramp', 'sine', 'stepped', 'bit0', 'lsbDef',
];

/** T2: the reference the browser area compares with, from the engine and the words compiled under `build`. */
export function writeFigRef(build) {
  const require = createRequire(import.meta.url);
  const T = (f) => require(join(build, 'lib', 'inl', 'theory', f));
  const L = T('linesFig.js');
  const F = T('frame.js');
  const W1 = require(join(build, 'lib', 'ui', 'i18n', 'inlTheoryFig.js'));
  const W2 = require(join(build, 'lib', 'ui', 'i18n', 'inlTheoryFig2.js'));
  const W3 = require(join(build, 'lib', 'ui', 'i18n', 'inlTheoryFig3.js'));
  const W = { en: { ...W1.en, ...W2.en, ...W3.en }, nb: { ...W1.nb, ...W2.nb, ...W3.nb } };
  const word = (fig, key, vals) => {
    const k = `inl.th.fig.${fig.id}.${key}`;
    return { key, dv: F.dataV(W.en[k], fig, vals), en: F.fillWords(W.en[k], fig, 'en', vals), nb: F.fillWords(W.nb[k], fig, 'nb', vals) };
  };
  const figRef = (fig) => ({
    labels: fig.panels.flatMap((p) => p.items.filter((it) => it.t === 'text' && it.key).map((it) => word(fig, it.key, it.vals))),
    cap: word(fig, 'cap'),
    alts: fig.panels.map((p) => word(fig, fig.panels.length > 1 ? `alt${p.id.toUpperCase()}` : 'alt')),
  });
  const sum = {};
  for (let i = -32; i <= 20; i++) {
    const f = L.sumFig(i / 20);
    const mono = f.values.monotonic.v === 1;
    sum[i] = { ...figRef(f), value: word(f, 'value'), readout: word(f, 'readout'), state: word(f, mono ? 'mono' : 'nonMono') };
  }
  // T3: the static figures, and `ramp` at every slider position (its words with that position's numbers).
  const A = T('adcFig.js');
  const figs = {
    anatomy: figRef(L.anatomyFig()), lines: figRef(L.linesFig()), offsetGain: figRef(L.offsetGainFig()), visits: figRef(T('poolFig.js').visitsFig()),
    carry: figRef(T('bitsFig.js').carryFig()), allan: figRef(T('noiseFig.js').allanFig()),
    // T4.
    nonMono: figRef(L.nonMonoFig()), runTerm: figRef(T('poolFig.js').runTermFig()), topBit: figRef(T('poolFig.js').topBitFig()),
    weights: figRef(T('bitsFig.js').weightsFig()), sine: figRef(A.sineFig()), stepped: figRef(A.steppedFig()),
    // T5.
    dacAdc: figRef(L.dacAdcFig()), blocks: figRef(T('poolFig.js').blocksFig()), normalise: figRef(T('poolFig.js').normaliseFig()),
    resolution: figRef(T('noiseFig.js').resolutionFig()), bit0: figRef(T('fullscaleFig.js').bit0Fig()), lsbDef: figRef(T('fullscaleFig.js').lsbDefFig()),
    // K20b (BL475).
    drift: figRef(T('driftFig.js').driftFig()),
  };
  const ramp = {};
  for (let i = 0; i < A.RAMP_SAMPLES.length; i++) {
    const f = A.rampFig(i);
    ramp[i] = { ...figRef(f), value: word(f, 'value'), readout: word(f, 'readout') };
  }
  const ref = { ids: DRAWN_FIGS, figs, sum, slider: L.SUM_SLIDER, ramp, rampDefault: A.RAMP_DEFAULT, rampLast: A.RAMP_SAMPLES.length - 1 };
  mkdirSync(outDir, { recursive: true });
  writeFileSync(FIG_REF_FILE, JSON.stringify(ref, null, 1));
  return ref;
}

function findPython() {
  for (const py of ['C:/Python314/python.exe', 'python3', 'python']) {
    const r = spawnSync(py, ['-c', 'import numpy; print(numpy.__version__)'], { encoding: 'utf8', timeout: 20_000, stdio: ['ignore', 'pipe', 'pipe'] });
    if (r.status === 0) return { py, numpy: r.stdout.trim() };
  }
  return null;
}

/** Largest relative difference, floored at `floor` (DNL is a difference of levels up to M LSB). */
function relDiff(a, b, floor = 0) {
  const xs = Array.from(a);
  if (xs.length !== b.length) return Infinity;
  let worst = 0;
  for (let i = 0; i < xs.length; i++) {
    if (!Number.isFinite(xs[i]) && !Number.isFinite(b[i] ?? NaN)) continue;
    worst = Math.max(worst, Math.abs(xs[i] - b[i]) / Math.max(Math.abs(xs[i]), Math.abs(b[i]), floor, 1e-300));
  }
  return worst;
}

export async function checkTheoryFig({ build, ok }) {
  const require = createRequire(import.meta.url);
  const T = (f) => require(join(build, 'lib', 'inl', 'theory', f));
  const t0 = performance.now();
  const L = T('linesFig.js');
  const P = T('poolFig.js');
  const B = T('bitsFig.js');
  const N = T('noiseFig.js');
  const A = T('adcFig.js');
  const F = T('frame.js');
  const C = T('figCheck.js');
  const figs = [L.anatomyFig(), L.linesFig(), L.sumFig(0), L.offsetGainFig(), P.visitsFig(), P.runTermFig(), B.weightsFig(), B.carryFig(), N.allanFig(), A.rampFig(A.RAMP_DEFAULT)];
  const ms = performance.now() - t0;
  // T1b: ranks 11–20.
  const t1 = performance.now();
  const S = T('fullscaleFig.js');
  figs.push(L.dacAdcFig(), L.nonMonoFig(), P.blocksFig(), P.normaliseFig(), P.topBitFig(), N.resolutionFig(), A.sineFig(), A.steppedFig(), S.bit0Fig(), S.lsbDefFig());
  const ms2 = performance.now() - t1;
  // K20b (BL475): the drift model's figure, the analyser's drift engine on a made-up log.
  const t2 = performance.now();
  figs.push(T('driftFig.js').driftFig());
  const ms3 = performance.now() - t2;
  writeFigRef(build);
  const python = findPython();
  console.log(`\ntheory figures (T1a, T1b): ${figs.length} figures' data in ${ms.toFixed(1)} + ${ms2.toFixed(1)} + ${ms3.toFixed(1)} ms (modules loaded and computed once)${python ? ` (numpy ${python.numpy})` : ' (Python with numpy not found: the comparison with ref.py is skipped)'}`);
  // K20 (BL480): the axis words' checks find what they are for: a five-character Y tick word ("−0.25") into the rotated
  // axis word, and a word sitting on a grid line; every figure below passes both.
  {
    const sy = F.yScale(-0.5, 0.5);
    const pl = { rect: F.PLOT, x: null, y: { ticks: [-0.25, 0, 0.25].map((v) => ({ v, at: sy.at(v), d: 2 })), minor: [], key: 'axis', log: false } };
    const tw = C.tickWordProblems('synthetic/a', pl);
    const gw = C.gridProblems('synthetic', pl, F.text(100, sy.at(0.25) + 3, 'start', 'text', { key: 'w' }), 'synthetic/a/0');
    ok(tw.length === 1 && gw.length === 1, `BL480: the tick-word and grid-line checks find a synthetic "−0.25" tick and a word on a grid line (${tw.length}, ${gw.length})`);
    console.log(`    BL480 synthetic: ${tw[0] ?? 'none'}; ${gw[0] ?? 'none'}`);
  }
  // K20 (BL480): every slider position of the two sliders' figures, as the words reach their widest there.
  for (let i = 0; i < A.RAMP_SAMPLES.length; i++) ok(C.figProblems(A.rampFig(i)).length === 0, `ramp at slider ${i}: ${C.figProblems(A.rampFig(i)).slice(0, 2).join('; ')}`);
  for (let i = -32; i <= 20; i++) ok(C.figProblems(L.sumFig(i / 20)).length === 0, `sum at ${i / 20}: ${C.figProblems(L.sumFig(i / 20)).slice(0, 2).join("; ")}`);
  for (const f of figs) {
    const p = C.figProblems(f);
    ok(p.length === 0, `${f.id}: ${p.slice(0, 3).join('; ')}`);
    const nums = Object.entries(f.values).map(([k, v]) => `${k} ${F.valueText(v, 'en')}`).join(', ');
    console.log(`    ${f.id}: ${nums}`);
  }
  if (!python) return;
  mkdirSync(outDir, { recursive: true });

  // allan: ref.py arch on both series at the figure's averaging factors.
  const inp = N.allanInput();
  const fig = N.allanFig();
  const m = Array.from(inp.ms);
  const aIn = join(outDir, 'allan.in.json');
  const aOut = join(outDir, 'allan.ref.json');
  writeFileSync(aIn, JSON.stringify({ poly: [], series: [{ y: Array.from(inp.white), m }, { y: Array.from(inp.slow), m }] }));
  let r = spawnSync(python.py, [join(here, 'ref.py'), 'arch', aIn, aOut], { encoding: 'utf8' });
  if (ok(r.status === 0 && existsSync(aOut), `ref.py arch failed on the allan figure: ${r.stderr}`)) {
    const ref = JSON.parse(readFileSync(aOut, 'utf8'));
    const cv = N.allanCurves();
    const d = Math.max(
      relDiff(fig.series.white, ref.series[0].adev), relDiff(fig.series.slow, ref.series[1].adev),
      relDiff(fig.series.whiteRatio, ref.series[0].bmRatio), relDiff(fig.series.slowRatio, ref.series[1].bmRatio),
      relDiff([cv.white.sigma, cv.slow.sigma], [ref.series[0].sigma, ref.series[1].sigma]),
    );
    console.log(`    numpy (ref.py arch) on allan: 2 series × ${m.length} factors, worst relative difference ${d.toExponential(2)}`);
    ok(d <= 1e-9, `allan: TS and numpy differ by ${d.toExponential(2)}`);
  }

  // ramp: ref.py adc on the histogram of every slider position.
  const cases = A.RAMP_SAMPLES.map((n, p) => ({ name: `ramp-${n}`, kind: 'ramp', counts: A.rampFig(p).series.counts }));
  const rIn = join(outDir, 'ramp.in.json');
  const rOut = join(outDir, 'ramp.ref.json');
  writeFileSync(rIn, JSON.stringify({ cases }));
  r = spawnSync(python.py, [join(here, 'ref.py'), 'adc', rIn, rOut], { encoding: 'utf8' });
  if (ok(r.status === 0 && existsSync(rOut), `ref.py adc failed on the ramp figure: ${r.stderr}`)) {
    const ref = JSON.parse(readFileSync(rOut, 'utf8'));
    const Z99 = 2.5758293035489004;
    let worst = 0;
    const rows = [];
    A.RAMP_SAMPLES.forEach((n, p) => {
      const f = A.rampFig(p);
      const c = ref.cases[p];
      const M = f.series.counts.length;
      const dnl = c.terminal.dnl; // codes 1 … M − 2
      const d = relDiff(f.series.dnl.slice(1, M - 1), dnl, M);
      let inner = 0;
      for (let k = 1; k < M - 1; k++) inner += f.series.counts[k];
      const beta = Z99 / Math.sqrt(inner / (M - 2));
      const db = relDiff([f.values.beta99.v], [beta]);
      worst = Math.max(worst, d, db);
      rows.push(`n ${n}: max |DNL| ${f.values.maxDnl.v.toFixed(3)} (true ${f.values.trueMaxDnl.v.toFixed(3)}), largest error ${f.values.maxErr.v.toFixed(3)}, β₉₉ ${f.values.beta99.v.toFixed(3)} LSB`);
    });
    console.log(`    numpy (ref.py adc) on ramp: ${cases.length} slider positions, worst relative difference ${worst.toExponential(2)}`);
    for (const row of rows) console.log(`      ${row}`);
    ok(worst <= 1e-9, `ramp: TS and numpy differ by ${worst.toExponential(2)}`);
  }

  // T1b: sine through ref.py adc (IEEE 1241 eq. 27): the levels, the sine's amplitude and centre, the terminal DNL, and
  // the ideal counts (the arcsine CDF of that sine) recomputed here from numpy's amplitude and centre.
  const sd = A.sineData();
  const sf = A.sineFig();
  const sIn = join(outDir, 'sine.in.json');
  const sOut = join(outDir, 'sine.ref.json');
  writeFileSync(sIn, JSON.stringify({ cases: [{ name: 'sine', kind: 'sine', counts: sf.series.counts }] }));
  r = spawnSync(python.py, [join(here, 'ref.py'), 'adc', sIn, sOut], { encoding: 'utf8' });
  if (ok(r.status === 0 && existsSync(sOut), `ref.py adc failed on the sine figure: ${r.stderr}`)) {
    const c = JSON.parse(readFileSync(sOut, 'utf8')).cases[0];
    const M = sf.series.counts.length;
    const S = sf.series.counts.reduce((p, x) => p + x, 0);
    const a = c.sine.amplitude;
    const cc = c.sine.centre;
    const cdf = (x) => (x <= cc - a ? 0 : x >= cc + a ? 1 : 0.5 + Math.asin((x - cc) / a) / Math.PI);
    const ideal = Array.from({ length: M }, (_, k) => S * ((k === M - 1 ? 1 : cdf(k + 0.5)) - (k === 0 ? 0 : cdf(k - 0.5))));
    const dnl = Array.from({ length: M - 2 }, (_, i) => (sd.levels[i + 2] - sd.levels[i + 1]) / ((sd.levels[M - 1] - sd.levels[1]) / (M - 2)) - 1);
    const d = Math.max(
      relDiff(Array.from(sd.levels).slice(1), c.t), relDiff([sd.amplitude, sd.centre], [a, cc]), relDiff(dnl, c.terminal.dnl, M), relDiff(sf.series.ideal, ideal, 1),
    );
    console.log(`    numpy (ref.py adc) on sine: ${M} codes, ${S} samples, A ${a.toFixed(3)} C ${cc.toFixed(3)} LSB, worst relative difference ${d.toExponential(2)}`);
    ok(d <= 1e-9, `sine: TS and numpy differ by ${d.toExponential(2)}`);
  }

  // K20b (BL475): drift, the fit the figure draws through `ref.py drift` (the codes as dummy columns in one design
  // matrix, numpy least squares) at the degrees the engine chose: coefficients, covariance, L(code), τ and PRESS.
  {
    const DF = T('driftFig.js');
    const D = require(join(build, 'lib', 'inl', 'drift.js'));
    const di = DF.driftInput();
    const dr = DF.driftResult();
    const tb = { ...D.driftTable(di.records, () => true), dO: dr.offsetDegree, dG: dr.gainDegree, c0: dr.c0, tRef: dr.tRefMs, half: dr.halfSpanMs };
    const dIn = join(outDir, 'drift.in.json');
    const dOut = join(outDir, 'drift.ref.json');
    writeFileSync(dIn, JSON.stringify({ tables: [tb] }));
    const rd = spawnSync(python.py, [join(here, 'ref.py'), 'drift', dIn, dOut], { encoding: 'utf8' });
    if (ok(rd.status === 0 && existsSync(dOut), `ref.py drift failed on the drift figure: ${rd.stderr}`)) {
      const g = JSON.parse(readFileSync(dOut, 'utf8')).fits[0];
      const chosen = dr.models.find((x) => x.offsetDegree === dr.offsetDegree && x.gainDegree === dr.gainDegree);
      const levels = [...dr.levels].sort((x, y) => x.code - y.code).map((l) => l.value);
      // Floored at 1e-6 of each part's largest value, as check-drift.mjs does: the covariance's o–g terms are zero by the
      // span's symmetry, numerically 1e-28 on both sides.
      const rel = (x, y) => relDiff(x, y, 1e-6 * Math.max(...Array.from(x, Math.abs), ...y.map(Math.abs)));
      const d = Math.max(rel(dr.coef, g.coef), rel(dr.cov, g.cov), rel(levels, g.levels), rel([dr.tauV], [g.tau]), rel([chosen?.press ?? NaN], [g.press]));
      console.log(`    numpy (ref.py drift) on drift: ${tb.code.length} visits, degrees ${dr.offsetDegree} and ${dr.gainDegree}, worst relative difference ${d.toExponential(2)} (coefficients, covariance, L(code), τ, PRESS)`);
      ok(d <= 1e-9, `drift: TS and numpy differ by ${d.toExponential(2)}`);
    }
  }
}

// On its own: compile lib/inl/theory (and what it imports) into .build-theoryfig/ and run the check.
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const build = join(here, '.build-theoryfig');
  const tsc = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
  rmSync(build, { recursive: true, force: true });
  mkdirSync(build, { recursive: true });
  const cfg = join(build, 'tsconfig.json');
  writeFileSync(cfg, JSON.stringify({
    compilerOptions: {
      lib: ['dom', 'ES2022'], target: 'ES2022', module: 'node16', moduleResolution: 'node16', esModuleInterop: true, isolatedModules: true,
      skipLibCheck: true, strict: false, outDir: build, rootDir: root, typeRoots: [join(root, 'node_modules', '@types')], types: ['node'],
    },
    files: THEORY_FIG_FILES.map((f) => join(root, 'lib', 'inl', f)),
  }));
  const c = spawnSync(tsc, ['-p', cfg], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
  if (c.status !== 0) process.exit(c.status ?? 1);
  writeFileSync(join(build, 'package.json'), '{"type":"commonjs"}\n');
  if (process.argv.includes('--ref')) {
    writeFigRef(build);
    console.log(`wrote ${FIG_REF_FILE}`);
    process.exit(0);
  }
  let failures = 0;
  const ok = (cond, msg) => {
    if (!cond) {
      failures++;
      console.error(`  FAIL ${msg}`);
    }
    return !!cond;
  };
  await checkTheoryFig({ build, ok });
  console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
  process.exit(failures ? 1 : 0);
}
