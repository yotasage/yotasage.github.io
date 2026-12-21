// P6a/P6b-1 of docs/inl-dnl/milestones-4.md (D55): the Python figures. Compiles the spec builders
// (lib/inl/export/pyspec/, through index.ts) and the writer (lib/inl/export/python.ts) with the golden cases into
// .build-py/, then:
//   1. every golden case's spec (all 29 chart kinds): each series' arrays equal the chart input's arrays its `src` names;
//   2. each case's script at the Default, the IEEE one-column and (E4d) the thesis presets, run with INL_PY_CHECK=1 (Python from
//      INL_PY_PYTHON, else C:\Python314\python.exe, else PATH; `-I -E`, MPLBACKEND=Agg, 120 s each, six at a time;
//      skipped with a note without Python, numpy or matplotlib): every artist's data equal the spec's (relative 1e-12),
//      looks, limits, scales, labels and legend as the spec says, the figure's size in inches the preset's, the PNG at
//      its pixel size ± 1, the PDF written (py-case.mjs); P6b-1: the legend's box covers no data point or line vertex
//      drawn (the JSON's `px` of every data artist inside its panel, every one tested, no subsampling) and every note's
//      box lies inside the figure;
//   3. styled cases (a trace hidden, another in a colour, width, dash, marker, opacity and a hostile name with quotes,
//      `$` and a newline, a view, notes, the legend asked for bottom left) of every kind, the CSV form (data read back
//      from <stem>_data.csv) and an 11-bit ADC drawn as steps;
//   4. out/py/sheet.png: matplotlib's PNGs of every golden case at the three presets side by side, then the others three a
//      row, 1200 px wide;
//   5. E3 (D86): the look's golden set (lib/inl/export/lookCases.ts: INL, DNL, Runs and the ADC histogram at IEEE one
//      column and the thesis page in six looks): every check above, and the look in matplotlib's JSON (title, grid,
//      spines, tick direction, the legend right of or below the axes, its columns and box; py-case.mjs `checkLook`);
//      out/py/look-sheet-<n>.png: each case drawn (its SVG with the publication fonts, made a PNG by Edge through
//      playwright-core from scripts/harness/plotter/node_modules when it is there) beside matplotlib's PNG, 1000 px wide.
//   6. E4b: no script warns of a missing glyph (matplotlib's "Glyph … missing from font(s)" or mathtext's "substituting
//      with a dummy symbol"), and in the thesis cases (cmr10) every text outside mathtext is in the ASCII cmr10 maps
//      right; a batch (the Export tab's jobs and runner) of six figures in Python and CSV at the thesis page, unpacked
//      into out/py/batch/, whose make_all.py makes every figure's PDF and PNG.
// Usage: node check-py.mjs   (also run by check.mjs)
import { spawnSync } from 'node:child_process';
import { cpus } from 'node:os';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkCase, checkLook, checkSources } from './py-case.mjs';
import { failureCount, findPython, ok, pngSize, pool, runPy, TIME_LIMIT_MS } from './py-util.mjs';
import { unpackedBatch } from './batch-case.mjs';

/** matplotlib's warning for a glyph its font lacks, and mathtext's for one none of its fonts has. */
const GLYPH_WARNING = /Glyph \d+ .*missing from font\(s\).*|does not have a glyph for .*substituting with a dummy symbol.*/;

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const build = join(here, '.build-py');
const outDir = join(here, 'out', 'py');

// ── Compile ────────────────────────────────────────────────────────────────────────────────────────────────────────
const tsc = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
rmSync(build, { recursive: true, force: true });
mkdirSync(build, { recursive: true });
const cfg = join(build, 'tsconfig.json');
writeFileSync(cfg, JSON.stringify({
  compilerOptions: {
    lib: ['dom', 'dom.iterable', 'ES2022'], target: 'ES2022', module: 'node16', moduleResolution: 'node16', esModuleInterop: true,
    resolveJsonModule: true, isolatedModules: true, skipLibCheck: true, strict: false, outDir: build, rootDir: root,
    typeRoots: [join(root, 'node_modules', '@types')], types: ['node'],
  },
  files: ['lib/inl/plot/goldenCases.ts', 'lib/inl/export/pyspec/index.ts', 'lib/inl/export/settlingCases.ts', 'lib/inl/export/python.ts', 'lib/plotter/exportPresets.ts', 'lib/plotter/escape.ts', 'lib/inl/export/lookCases.ts', 'lib/inl/export/stackCases.ts', 'lib/plotter/fonts/svg.ts', 'lib/plotter/scene/svg.ts', 'components/Inl/export/files.ts', 'lib/inl/exportTab/batch.ts', 'lib/inl/exportTab/doc.ts', 'lib/inl/export/pySession.ts', 'lib/inl/export/theoryCases.ts'].map((f) => join(root, f)),
}));
const c = spawnSync(tsc, ['-p', cfg], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
if (c.status !== 0) process.exit(c.status ?? 1);
writeFileSync(join(build, 'package.json'), '{"type":"commonjs"}\n');
const require = createRequire(import.meta.url);
const lib = (f) => require(join(build, ...f.split('/')));
const G = lib('lib/inl/plot/goldenCases.js');
const X = lib('lib/inl/export/pyspec/index.js');
const W = lib('lib/inl/export/python.js');
const P = lib('lib/plotter/exportPresets.js');
const E = lib('lib/plotter/escape.js');
const Synth = lib('lib/inl/adc/synth.js');
const Hist = lib('lib/inl/adc/histogram.js');
const AdcT = lib('lib/inl/adc/types.js');
const Chart = lib('lib/inl/chart/adc.js');
const Theme = lib('lib/inl/chart/theme.js');

// ── Cases ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const HOSTILE = 'He said "hi" & it\'s $x$ \\n\nline two';
const NOTE_TEXT = 'Note: "q" $5 \\ end';

/** A style per chart kind: one trace hidden, another in every look with the hostile name, and a view. */
const STYLES = {
  transfer: { hide: 'line', look: 'residual', squares: true, view: { panels: { main: { x: [5, 50] }, res: { y: [-0.4, 0.4] } } } },
  inl: { hide: 'band', look: 'inl', squares: true, view: { panels: { main: { x: [8, 40], y: [-0.6, 0.6] } } } },
  dnl: { hide: 'bars', look: 'one', view: { panels: { main: { x: [10, 50] } } } },
  hist: { hide: 'half', look: 'one', view: { panels: { main: { y: [0, 30] } } } },
  'adc-hist': { hide: 'ideal', look: 'counts', view: { panels: { main: { x: [60, 120] } } } },
  'adc-trans': { hide: 'band', look: 'inl', squares: true, view: { panels: { dnl: { x: [70, 110] }, inl: { y: [-1, 1] } } } },
  'compare-runs': { hide: 'run:0', look: 'pooled', view: { panels: { main: { x: [10, 40] } } } },
  'compare-updown': { hide: 'down', look: 'up', view: { panels: { main: { y: [-1, 1] } } } },
  'compare-drift': { hide: 'outside', look: 'pooled' },
  'compare-logs': { hide: 'diff', look: 'log:A' },
  'compare-pair': { hide: 'cm', look: 'p', view: { panels: { main: { x: [5, 40] } } } },
  'compare-noise': { hide: 'fit:log:A', look: 'log:B' },
  bits: { hide: 'bars', look: 'residual', squares: true },
  allan: { hide: 'visits', look: 'adev', squares: true },
  'drift-model': { hide: 'band:g', look: 'o' },
  'drift-aux': { hide: 'fit', look: 'points' },
  overview: { hide: 'flags', look: 'log:A' },
};
const LOOK = { colour: '#12ab34', width: 3, dash: 'dashdot', marker: 'square', markerSize: 4, opacity: 0.6, label: HOSTILE };

const cases = [];
const presets = ['screen', 'ieee-single', 'thesis-a4'];
const lerp = (lim, f) => lim[0] + (lim[1] - lim[0]) * f;
for (const g of G.goldenCases()) {
  if (!ok(!!g.input, `${g.name}: no input for the Python spec`)) continue;
  const fi = g.input();
  for (const preset of presets) cases.push({ name: `${g.name}@${preset}`, golden: g.name, fi, input: fi.input, extra: {}, preset, opts: {} });
  const want = STYLES[g.kind];
  if (!ok(!!want, `${g.kind}: no style for the styled case`) || cases.some((k) => k.styled && k.kind === g.kind)) continue;
  // A run's trace id is the engine's run index: the first of the chart's runs stands for `run:0`.
  const ids = g.build().traces.map((t) => t.id);
  const idOf = (id) => (ids.includes(id) ? id : (ids.find((q) => q.startsWith(id.replace(/d+$/, ''))) ?? id));
  const st = { ...want, hide: idOf(want.hide), look: idOf(want.look) };
  const style = { traces: { [st.hide]: { hidden: true }, [st.look]: LOOK } };
  const sfi = g.input({ style, view: st.view });
  const hiddenLabel = g.build({ style, view: st.view }).traces.find((t) => t.id === st.hide)?.label;
  // Notes in the first panel's view: a text box, an arrow and (on the INL) a code marker.
  const p0 = X.figureSpec(sfi).panels[0];
  const lx = (f) => (p0.xLog ? 10 ** lerp(p0.xLim.map(Math.log10), f) : lerp(p0.xLim, f));
  const ly = (f) => (p0.yLog ? 10 ** lerp(p0.yLim.map(Math.log10), f) : lerp(p0.yLim, f));
  const notes = [
    { id: 'a', kind: 'textbox', subplot: p0.id, x: lx(0.3), y: ly(0.35), text: NOTE_TEXT, color: '#b42318' },
    { id: 'b', kind: 'arrow', subplot: p0.id, x: lx(0.55), y: ly(0.5), x2: lx(0.65), y2: ly(0.7), text: 'arrow "x"', color: '#0072B2' },
    { id: 'z', kind: 'textbox', subplot: p0.id, x: lx(-0.5), y: ly(0.5), text: 'out of view', color: '#b42318' },
  ];
  if (g.kind === 'inl') {
    notes.push({ id: 'c', kind: 'marker', subplot: 'main', trace: 'inl', code: 20, color: '#a21caf', text: 'peak' });
    notes.push({ id: 'd', kind: 'marker', subplot: 'main', trace: 'inl', code: 30, color: '#a21caf', text: 'moved', labelDx: -110, labelDy: -40 });
  }
  // K25a (BL433): code markers on the More ▾ comparisons and the ADC charts (an ADC's INL at the transition below its
  // code, x = code − 0.5), each in its view.
  const MORE_MARKERS = {
    'compare-runs': [['main', 'pooled', 25]], 'compare-updown': [['main', 'up', 30]], 'compare-logs': [['main', 'log:A', 30]],
    'compare-pair': [['main', 'p', 20]], 'adc-hist': [['main', 'counts', 90]], 'adc-trans': [['dnl', 'dnl', 90], ['inl', 'inl', 95]],
  };
  for (const [i, [subplot, trace, code]] of (MORE_MARKERS[g.kind] ?? []).entries()) notes.push({ id: `k${i}`, kind: 'marker', subplot, trace, code, color: '#a21caf', text: i ? 'moved' : 'here', ...(i ? { labelDx: -110, labelDy: -40 } : {}) });
  cases.push({ name: `${g.name}-styled@ieee-single`, golden: null, kind: g.kind, styled: st, hiddenLabel, fi: sfi, input: sfi.input, extra: { notes, legend: { corner: 'bl' } }, preset: 'ieee-single', opts: {} });
}
// The CSV form, and an 11-bit ramp ADC (more codes than STEP_CODES: steps).
const inlCase = cases.find((k) => k.name === 'inl-owner-all@ieee-single');
cases.push({ ...inlCase, name: 'inl-owner-all-csv@ieee-single', golden: null, opts: { embedLimit: 0 } });
// K26b (BL592): K7p's results in the figure scripts: the weighted polynomial on the INL (trace wpoly, dash-dot), the
// Averaging chart's 95 % bounds (trace ci, a fill under the curve), Up/down's bars on up − down (a band) and the pair's
// Noise as its differential and common mode, each on its golden input (`k26b` names the trace and its legend label).
{
  const gc = (name) => G.goldenCases().find((g) => g.name === name);
  const inl = gc('inl-owner-all');
  const ov = inl.input().input.poly ?? [];
  const w3 = ov.find((q) => q.degree === 3) ?? ov[0];
  const WPOLY = 'Weighted polynomial, order 3 (F-test), reduced χ² 205';
  const al = gc('allan-mid');
  const ad = al.input().input.data;
  const c0 = ad.curves[0];
  const bounds = { ...ad, bounds: true, curves: [{ ...c0, ci: { alpha: 0, edf: Float64Array.from(c0.adev, () => 10), lo: Float64Array.from(c0.adev, (v) => v * 0.8), hi: Float64Array.from(c0.adev, (v) => v * 1.25), level: 0.95, beyond: 0, clipped: false, clipSigma: 5 } }, ...ad.curves.slice(1)] };
  const ud = gc('compare-updown-both');
  const lines = ud.input().input.lines.map((l) => (l.id === 'diff' ? { ...l, bars: Float64Array.from(l.values, (_, i) => 0.02 + 0.001 * (i % 7)) } : l));
  const nz = gc('compare-noise-two');
  const nd = nz.input().input.noise;
  const noise = { series: nd.series.map((s, i) => ({ ...s, id: i ? 'cm' : 'diff', name: i ? 'Common mode' : 'A − B' })) };
  for (const [name, fi, trace, label] of [
    ['k26b-inl-wpoly', inl.input({ poly: [...ov, { ...w3, id: 'wpoly', label: WPOLY }] }), 'wpoly', WPOLY],
    ['k26b-allan-ci', al.input({ data: bounds }), 'ci', null],
    ['k26b-updown-bars', ud.input({ lines }), 'diff', null],
    ['k26b-noise-pair', nz.input({ noise }), 'cm', 'Common mode'],
  ]) for (const preset of ['ieee-single', 'thesis-a4']) cases.push({ name: `${name}@${preset}`, golden: null, k26b: { trace, label }, fi, input: fi.input, extra: {}, preset, opts: {} });
}
{
  const t = Synth.adcLevels({ bits: 11, seed: 5, dnlSigma: 0.05, bowLsb: 1.5 });
  const h = Hist.analyseHistogram(Synth.rampCodes(t, { n: 400_000, fromLsb: -1, toLsb: 2048, seed: 6 }), null, { ...AdcT.DEFAULT_ADC_SETTINGS, input: 'ramp' });
  const data = Chart.adcChartData(h, 'terminal', 1.96);
  const words = { code: 'Code', count: 'Samples', ideal: 'ideal density', dnl: 'DNL', inl: 'INL', missing: 'missing codes', line: 'end-point line' };
  for (const kind of ['hist', 'trans']) {
    const input = { width: 900, height: 360, kind, data, theme: Theme.LIGHT_THEME, colour: '#0072B2', words, pick: null, hover: null };
    cases.push({ name: `adc-${kind}-11bit@ieee-single`, golden: null, fi: { family: 'adc', input }, input, extra: {}, preset: 'ieee-single', opts: {} });
  }
}

// K18b (BL489): the settling chart, its own range and 12 offsets shown (BL455's band and run bars: the golden
// overview cases, whose lanes have both).
{
  const Sc = lib('lib/inl/export/settlingCases.js');
  for (const [nm, o, preset] of [['settling', {}, 'ieee-single'], ['settling', {}, 'screen'], ['settling-12', { shown: 12 }, 'thesis-a4']]) {
    const input = Sc.settlingCase(o);
    cases.push({ name: `${nm}@${preset}`, golden: null, fi: { family: 'settling', input }, input, extra: {}, preset, opts: {} });
  }
}

// E7a: the styled INL with its notes as the Export tab writes it on the Default preset (components/Inl/export/files.ts):
// at the drawn files' page (figures.ts `codeSetup`: 0.8 pt a unit, 180 DPI) with the page's marker words; its size, PNG
// and notes are read back below like every case's, and the size and PNG also against the drawn layout.
const Fg = lib('lib/inl/export/figures.js');
{
  const st = cases.find((k) => k.styled && k.kind === 'inl');
  const words = { unit: 'LSB', label: (c, v) => `code ${c}: ${v.toFixed(3)} LSB`, placeholder: 'Note' };
  cases.push({ ...st, name: `${st.name.replace(/@.*/, '')}-tab@screen`, extra: { ...st.extra, ...words }, preset: 'screen', tab: true });
}

// E3: the look's golden set.
const Look = lib('lib/inl/export/lookCases.js');
for (const lk of Look.lookCases()) cases.push({ name: lk.name.replace('/', '-'), golden: null, look: lk, fi: lk.fi, input: lk.fi.input, extra: {}, preset: lk.preset, opts: {} });

// K19a (BL488): the stacked figures (INL over DNL as (a) and (b) on one code axis), run and checked as look cases.
const Stack = lib('lib/inl/export/stackCases.js');
for (const sc of Stack.stackCases()) cases.push({ name: sc.name, golden: null, look: sc, stack: true, fi: sc.fi, input: sc.fi.input, extra: {}, preset: sc.preset, opts: {} });

// ── 1. Spec against the input ─────────────────────────────────────────────────────────────────────────────────────
console.log(`python figures (P6a, P6b-1): ${cases.length} cases, ${new Set(cases.map((k) => k.golden).filter(Boolean)).size} golden kinds`);
let srcArrays = 0;
let derived = 0;
for (const k of cases) {
  k.spec = X.figureSpec(k.fi, k.extra);
  const r = checkSources(k, (name) => X.figureField(k.fi, name));
  srcArrays += r.arrays;
  derived += r.derived;
}
console.log(`  ${srcArrays} spec arrays equal the input's fields; ${derived} derived series (lines through limits, fits, polynomials, bins, envelopes)`);
for (const k of cases.filter((q) => q.styled)) {
  const all = k.spec.panels.flatMap((p) => p.series);
  ok(!all.some((s) => s.trace === k.styled.hide), `${k.name}: hidden trace ${k.styled.hide} is in the spec`);
  const looked = all.filter((s) => s.trace === k.styled.look);
  ok(looked.length > 0, `${k.name}: no series of ${k.styled.look}`);
  ok(looked.some((s) => s.label === HOSTILE), `${k.name}: the styled trace's name is not the given one`);
  for (const s of looked) ok(E.colourHex(s.look.colour, '#000').slice(0, 7).toLowerCase() === '#12ab34' && s.look.alpha !== undefined && s.look.alpha <= 0.6 + 1e-12, `${k.name} ${s.id}: colour ${s.look.colour}, alpha ${s.look.alpha}`);
  ok(k.spec.notes.length === k.extra.notes.length - 1, `${k.name}: ${k.spec.notes.length} notes; the one out of view should be left out`);
}

// ── 2. Run the scripts ────────────────────────────────────────────────────────────────────────────────────────────
const python = findPython();
if (!python) {
  console.log('  Python with numpy and matplotlib not found (INL_PY_PYTHON, C:/Python314/python.exe, PATH): the scripts are not run');
  finish();
}
console.log(`  Python ${python.py} ${python.flags.join(' ')}: numpy ${python.numpy}, matplotlib ${python.mpl}`);
rmSync(outDir, { recursive: true, force: true });
for (const k of cases) {
  const dir = join(outDir, k.preset);
  mkdirSync(dir, { recursive: true });
  k.setup = k.tab ? Fg.codeSetup(P.presetSetup(k.preset), { width: k.input.width, height: k.input.height }, null, k.spec.tickSize) : k.stack ? lib('lib/inl/export/stack.js').stackPage(P.presetSetup(k.preset), k.input.parts.length) : P.presetSetup(k.preset);
  if (k.setup.pubFont === 'cmu') k.textOf = W.cmuText;
  k.stem = k.name.replace(/@.*/, '');
  k.file = W.pythonScript(k.spec, k.setup, { stem: k.stem, title: `golden case ${k.name}`, ...k.opts });
  k.dir = dir;
  writeFileSync(join(dir, `${k.stem}.py`), k.file.script);
  if (k.file.csv) writeFileSync(join(dir, k.file.csvName), k.file.csv);
}
const t0 = performance.now();
const workers = Math.max(2, Math.min(6, cpus().length - 1));
const runs = await pool(cases.map((k) => () => runPy(python, join(k.dir, `${k.stem}.py`), k.dir, { INL_PY_CHECK: '1' })), workers);
console.log(`  ran ${cases.length} scripts in ${((performance.now() - t0) / 1000).toFixed(1)} s, ${workers} at a time`);

const tally = { artists: 0, values: 0, points: 0, outside: [], notes: 0, looks: 0, cmTexts: 0, cmCases: 0 };
for (let i = 0; i < cases.length; i++) {
  const k = cases[i];
  const r = runs[i];
  const line = r.out.split(/\r?\n/).find((l) => l.startsWith('INL_PY_CHECK '));
  if (!ok(r.code === 0 && line, `${k.name}: the script stopped (${r.code}): ${r.err.trim().split('\n').slice(-3).join(' | ')}`)) continue;
  const J = JSON.parse(line.slice('INL_PY_CHECK '.length));
  const glyph = GLYPH_WARNING.exec(r.err);
  ok(!glyph, `${k.name}: ${glyph?.[0]}`);
  if (k.textOf) {
    const texts = cmTexts(J);
    tally.cmTexts += texts.length;
    tally.cmCases++;
    for (const t of texts) ok(cmOk(t), `${k.name}: "${t}" has a character cmr10 maps wrongly outside mathtext`);
  }
  const n = checkCase(k, J, E, HOSTILE);
  if (k.look) tally.looks += checkLook(k, J, E);
  if (k.k26b) {
    // K26b (BL592): the trace is in the spec (with its look) and drawn by the script under its id, named in the legend.
    const series = k.spec.panels.flatMap((p) => p.series).filter((s) => s.trace === k.k26b.trace);
    const ids = new Set(series.map((s) => s.id));
    const drawn = JSON.stringify(J);
    const label = k.k26b.label ?? series.find((s) => s.label)?.label ?? '';
    const wantKind = { ci: 'fill', wpoly: 'line', diff: 'band', cm: 'points' }[k.k26b.trace];
    ok(series.length > 0 && series.some((s) => s.kind === wantKind) && [...ids].every((id) => drawn.includes(`"${id}"`)) && (!label || drawn.includes(JSON.stringify(k.textOf ? k.textOf(label) : label).slice(1, -1))),
      `${k.name}: the trace ${k.k26b.trace} (${wantKind}) is in the spec and drawn, named "${label}"`);
    if (k.k26b.trace === 'wpoly') ok(series.some((s) => JSON.stringify(s.look?.dash) === '[9,3,2,3]'), `${k.name}: the weighted polynomial dash-dot`);
    tally.k26b = (tally.k26b ?? 0) + 1;
  }
  if (k.stack) {
    // K19a (BL488): the two charts as (a) over (b): one x range, the top one's x tick labels and label left out, each
    // letter at its axes' left above it, the axes apart and in order. K26b (BL597): the drift-model stacks' six axes
    // (three parts of o over g) in order, each part's title "(a) A − B" over its first, each part on its own clock.
    const [ta, tb] = J.axes;
    const shared = k.spec.panels[1].xFrom === k.spec.panels[0].id;
    // The thesis page's cmr10 writes its titles' minus as mathtext (python.ts `cmuText`).
    const letters = k.spec.panels.map((p) => (k.setup.pubFont === 'cmu' ? W.cmuText(p.title ?? '') : p.title ?? ''));
    const inOrder = J.axes.every((a, i) => i === 0 || J.axes[i - 1].box[1] >= a.box[3] - 0.5);
    ok(J.axes.length === k.spec.panels.length && inOrder, `${k.name}: ${J.axes.length} axes in order (${J.axes.map((a) => a.box.join(',')).join(' / ')})`);
    ok(J.axes.map((a) => a.title).join('|') === letters.join('|'), `${k.name}: titles ${J.axes.map((a) => a.title).join('|')}, expected ${letters.join('|')}`);
    if (k.look.golden === 'model-pn') {
      const parts = k.input.parts.length;
      ok(parts === 3 && J.axes.length === 6 && [0, 2, 4].every((i) => J.axes[i].title === letters[i] && letters[i].endsWith(k.setup.pubFont === 'cmu' ? W.cmuText(k.input.parts[i / 2].name) : k.input.parts[i / 2].name)), `${k.name}: three parts named ${J.axes.filter((a) => a.title).map((a) => a.title).join(', ')}`);
      ok(JSON.stringify(J.axes[2].xlim) !== JSON.stringify(J.axes[0].xlim) && J.axes[1].xlim.join() === J.axes[0].xlim.join(), `${k.name}: P on its own clock ${J.axes[2].xlim} against ${J.axes[0].xlim}; g with its o`);
      tally.pnStacks = (tally.pnStacks ?? 0) + 1;
    } else if (shared) ok(JSON.stringify(ta.xlim) === JSON.stringify(tb.xlim) && ta.ticks[0].length === 0 && !ta.xlabel && !!tb.xlabel && tb.ticks[0].length >= 3, `${k.name}: shared x ${ta.xlim} / ${tb.xlim}, top x labels ${ta.ticks[0].length} "${ta.xlabel}"`);
    else ok(ta.ticks[0].length >= 3 && !!ta.xlabel, `${k.name}: apart, the top axes keeps its x labels`);
    tally.stacks = (tally.stacks ?? 0) + 1;
  }
  tally.artists += n.artists;
  tally.values += n.values;
  tally.points += n.points;
  tally.notes += n.notes;
  tally.ylabels = (tally.ylabels ?? 0) + (n.ylabels ?? 0);
  tally.bars = (tally.bars ?? 0) + (n.bars ?? 0);
  tally.fitted = (tally.fitted ?? 0) + (n.fitted ?? 0);
  tally.corners = (tally.corners ?? 0) + (n.corners ?? 0);
  tally.clearTexts = (tally.clearTexts ?? 0) + (n.clearTexts ?? 0);
  tally.backedTexts = (tally.backedTexts ?? 0) + (n.backedTexts ?? 0);
  tally.tickPairs = (tally.tickPairs ?? 0) + (n.tickPairs ?? 0);
  tally.dropped = (tally.dropped ?? 0) + (n.dropped ?? 0);
  (tally.backedNames ??= []).push(...(n.backedNames ?? []));
  if (n.texts !== undefined) {
    tally.texts = (tally.texts ?? 0) + n.texts;
    tally.legends = (tally.legends ?? 0) + 1;
  }
  if (n.outside) tally.outside.push(k.name);
}
console.log(`  ${tally.artists} artists and ${tally.values} values checked against the specs`);
console.log(`  ${tally.points} data points drawn, none under a legend; ${tally.notes} note texts inside their figures`);
console.log(`  E4c: ${tally.ylabels} y labels none touching another and inside their figures, ${tally.bars} colour bars with apart labels, ${tally.fitted} major carry notes inside their panels`);
console.log(`  E4d: ${tally.legends} automatic legends over none of ${tally.texts} texts (tick and axis labels, titles, the charts' texts, notes); ${tally.corners} corner texts in a corner`);
console.log(`  K18c: ${tally.clearTexts} chart texts clear of the data drawn, ${tally.backedTexts} on a backing (no free place), ${tally.dropped} left out (the legend names them); ${tally.tickPairs} x/y tick label pairs apart`);
console.log(`    on a backing: ${[...new Set(tally.backedNames.map((t) => t.replace(/^\S+@\S+ /, '')))].join(', ')} (in ${new Set(tally.backedNames.map((t) => t.split(' ')[0])).size} cases)`);
console.log(`  legend above the top panel (no free place inside) in ${tally.outside.length} of ${cases.length} cases`);
console.log(`  E3: ${tally.looks} look options of ${cases.filter((q) => q.look).length} look cases found in matplotlib's JSON`);
console.log(`  K26b (BL592): ${tally.k26b ?? 0} figures with K7p's results (the weighted polynomial, the Averaging bounds, Up/down's bars, the pair's noise) drawn by their scripts`);
console.log(`  K19a: ${tally.stacks ?? 0} stacked figures (INL over DNL) checked: axes in order, letters, the shared x axis; K26b: ${tally.pnStacks ?? 0} of them the pair's drift model with P and N (six axes, named parts, own clocks)`);
{
  // E7a: the Export tab's script has the drawn files' size and DPI, and its marker labels in the page's words.
  const k = cases.find((q) => q.tab);
  const lay = Fg.figureLayout(P.presetSetup(k.preset), { width: k.input.width, height: k.input.height });
  const labels = k.spec.notes.filter((q) => q.kind === 'marker').map((q) => q.text);
  ok(Math.abs(k.file.widthIn * 72 - lay.widthPt) < 1e-6 && Math.abs(k.file.heightIn * 72 - lay.heightPt) < 1e-6 && k.file.dpi === lay.dpi && k.file.pngW === lay.pngW && k.file.pngH === lay.pngH && labels.length === 2 && labels.every((t) => / · code \d+: /.test(t)),
    `${k.name}: the script at ${k.file.widthIn * 72} × ${k.file.heightIn * 72} pt, ${k.file.dpi} dpi, ${k.file.pngW} × ${k.file.pngH} px, against the drawn ${lay.widthPt} × ${lay.heightPt} pt at ${lay.dpi} (${lay.pngW} × ${lay.pngH}); markers ${labels.join(' | ')}`);
  console.log(`  E7a: ${k.name} at the drawn ${lay.widthPt} × ${lay.heightPt} pt and ${lay.dpi} dpi, its ${k.spec.notes.length} notes read back`);
}
// K18c (BL452): the session scripts, one per source as the Export tab writes them (pySession.ts): the golden cases at
// the thesis page, the converter's charts in one and the ADC's in another. Each prints its numbers and every chart's
// check line, which must equal the line of that chart's own script run above; each chart's PDF and PNG are written;
// --list names them all and --only draws one.
{
  const Se = lib('lib/inl/export/pySession.js');
  const numbers = (source) => ({
    title: 'INL & DNL report', subtitle: 'INL & DNL analyser · 2026-12-20 · K18c', url: 'https://yotasage.github.io/inl-dnl/main', source,
    files: [{ name: 'A0.CSV', log: source, size: '1.2 MB', readings: '9 000 readings', times: '09:00 → 10:00', sha256: null }],
    setup: ['Line: end-point', HOSTILE], summary: [['Max |INL|', '−0.106 ± 0.032 LSB at 32'], ['Noise', '1 µV']], notes: ['an "ADC" note \\ $x$'],
    interval: '95 % bars', method: 'D23', words: { files: 'Files', setup: 'Setup', summary: 'Summary', method: 'Method', noHash: 'no SHA-256' },
  });
  const gold = cases.filter((k) => k.golden && k.preset === 'thesis-a4');
  const groups = [['A', gold.filter((k) => !k.golden.startsWith('adc-'))], ['ADC', gold.filter((k) => k.golden.startsWith('adc-'))]];
  const t0 = performance.now();
  let charts = 0;
  for (const [source, ks] of groups) {
    const dir = join(outDir, 'session', source);
    mkdirSync(dir, { recursive: true });
    const list = ks.map((k) => ({ kind: k.golden, title: `${source} · ${k.golden}`, file: W.pythonScript(k.spec, k.setup, { stem: `${source}_${k.golden}_matplotlib`, title: k.golden, embedLimit: Number.MAX_SAFE_INTEGER }) }));
    const stem = `${source}_all_charts_matplotlib`;
    writeFileSync(join(dir, `${stem}.py`), Se.sessionScript(list, numbers(source), stem));
    const r = await runPy(python, join(dir, `${stem}.py`), dir, { INL_PY_CHECK: '1' }, 600_000);
    if (!ok(r.code === 0, `session ${source}: the script stopped (${r.code}): ${r.err.trim().split('\n').slice(-3).join(' | ')}`)) continue;
    const lines = r.out.split(/\r?\n/).filter((l) => l.startsWith('INL_PY_CHECK '));
    ok(lines.length === ks.length, `session ${source}: ${lines.length} check lines for ${ks.length} charts`);
    ks.forEach((k, j) => {
      const own = runs[cases.indexOf(k)].out.split(/\r?\n/).find((l) => l.startsWith('INL_PY_CHECK '));
      ok(lines[j] === own, `session ${source} ${k.golden}: its check line differs from its own script's (${(lines[j] ?? '').length} and ${(own ?? '').length} characters)`);
      for (const ext of ['pdf', 'png']) ok(existsSync(join(dir, `${source}_${k.golden}_matplotlib.${ext}`)), `session ${source} ${k.golden}: no ${ext}`);
    });
    ok(r.out.includes('Max |INL|') && r.out.includes('−0.106 ± 0.032 LSB at 32') && r.out.includes('A0.CSV'), `session ${source}: the report's numbers are not printed`);
    const glyph = GLYPH_WARNING.exec(r.err);
    ok(!glyph, `session ${source}: ${glyph?.[0]}`);
    const ls = await runPy(python, join(dir, `${stem}.py`), dir, {}, 60_000, ['--list']);
    ok(ls.code === 0 && ks.every((k) => ls.out.includes(`${k.golden}: ${source} · ${k.golden}`)), `session ${source}: --list does not name every chart`);
    const one = await runPy(python, join(dir, `${stem}.py`), dir, { INL_PY_CHECK: '1' }, 120_000, ['--only', ks[0].golden]);
    ok(one.code === 0 && one.out.split(/\r?\n/).filter((l) => l.startsWith('INL_PY_CHECK ')).length === 1, `session ${source}: --only ${ks[0].golden} drew ${one.out.split('INL_PY_CHECK ').length - 1} charts`);
    const bad = await runPy(python, join(dir, `${stem}.py`), dir, {}, 60_000, ['--only', 'nothing']);
    ok(bad.code === 2, `session ${source}: --only nothing exits ${bad.code}`);
    charts += ks.length;
  }
  console.log(`  K18c session scripts: ${charts} charts in ${groups.length} scripts, each chart's check line equal to its own script's, PDF and PNG written, --list and --only (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
}
const csvCase = cases.find((q) => q.opts.embedLimit === 0);
ok(csvCase.file.csv && csvCase.file.script.includes(`read_data(os.path.join(HERE, "${csvCase.file.csvName}"))`) && !/^\w+ = np\.array\(/m.test(csvCase.file.script), 'the CSV form does not read its data from the CSV');
console.log(`  the CSV form: ${csvCase.file.csv.split('\r\n').length - 2} rows read back by the script, its artists equal the spec`);

// ── 4. Contact sheet ──────────────────────────────────────────────────────────────────────────────────────────────
const names = [...new Set(cases.filter((q) => q.golden && q.png).map((q) => q.golden))];
const grid = names.map((nm) => presets.map((p) => cases.find((q) => q.golden === nm && q.preset === p)?.png ?? ''));
const rest = cases.filter((q) => !q.golden && !q.look && q.png).map((q) => q.png);
for (let i = 0; i < rest.length; i += 3) grid.push([rest[i], rest[i + 1] ?? '', rest[i + 2] ?? '']);
const sheetPy = `import json, sys
import matplotlib.pyplot as plt
rows = json.loads(open(sys.argv[1]).read())
fig, axs = plt.subplots(len(rows), len(rows[0]), figsize=(12, 2.9 * len(rows)), dpi=100, squeeze=False)
for r, row in enumerate(rows):
    for c, path in enumerate(row):
        ax = axs[r][c]
        ax.axis("off")
        if path:
            ax.imshow(plt.imread(path))
            ax.set_title(path.replace("\\\\", "/").split("/py/")[-1], fontsize=8)
fig.tight_layout()
fig.savefig(sys.argv[2], dpi=100)
`;
writeFileSync(join(outDir, 'sheet.py'), sheetPy);
writeFileSync(join(outDir, 'sheet.json'), JSON.stringify(grid));
const sh = spawnSync(python.py, [...python.flags, join(outDir, 'sheet.py'), join(outDir, 'sheet.json'), join(outDir, 'sheet.png')], { cwd: outDir, env: { ...process.env, MPLBACKEND: 'Agg' }, encoding: 'utf8', timeout: TIME_LIMIT_MS * 2 });
if (ok(sh.status === 0, `contact sheet: ${sh.stderr?.split('\n').slice(-3).join(' | ')}`)) {
  const [w, h] = pngSize(join(outDir, 'sheet.png'));
  ok(w <= 1200, `contact sheet ${w} px wide`);
  console.log(`  contact sheet out/py/sheet.png (${w} × ${h}): ${names.length} golden cases at Default, IEEE one column and the thesis page, then ${rest.length} more three a row`);
}
console.log(`  E4b: no missing glyph in ${cases.length} scripts; ${tally.cmTexts} texts of ${tally.cmCases} thesis (cmr10) cases only in characters cmr10 maps right outside mathtext`);
await batchCheck();
await lookSheet();
await theoryChecks();
finish();

/**
 * K26b (BL596): the theory's figures as matplotlib shapes (theoryCode.ts, theoryCases.ts: the 21 at IEEE one column and
 * four with the Export tab's look): each script runs, saves its PDF and PNG, and its check line has the page's size in
 * inches, every shape and every word of the drawn list (in the order drawn; cmr10's through cmuText), only colours the
 * list has (the look's palette), and no missing glyph.
 */
async function theoryChecks() {
  const Tc = lib('lib/inl/export/theoryCases.js');
  const Code = lib('lib/inl/export/theoryCode.js');
  const Esc = lib('lib/plotter/escape.js');
  const cs = Tc.theoryCases();
  const dir = join(outDir, 'theory');
  mkdirSync(dir, { recursive: true });
  const t0 = performance.now();
  const runs = await pool(cs.map((c) => () => {
    const d = join(dir, c.name.replace(/[^\w@.-]+/g, '_'));
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, 'f_matplotlib.py'), c.python);
    return runPy(python, join(d, 'f_matplotlib.py'), d, { INL_PY_CHECK: '1' }).then((r) => ({ ...r, d }));
  }), workers);
  let shapes = 0;
  let words = 0;
  cs.forEach((c, i) => {
    const r = runs[i];
    if (!ok(r.code === 0, `theory ${c.name}: the script stopped (${r.code}): ${r.err.trim().split('\n').slice(-3).join(' | ')}`)) return;
    const line = r.out.split(/\r?\n/).find((l) => l.startsWith('INL_PY_CHECK '));
    if (!ok(!!line, `theory ${c.name}: no check line`)) return;
    const J = JSON.parse(line.slice('INL_PY_CHECK '.length));
    const want = Code.shapesOf(c.list);
    ok(Math.abs(J.size[0] - c.lay.widthPt / 72) < 0.01 && Math.abs(J.size[1] - c.lay.heightPt / 72) < 0.01, `theory ${c.name}: ${J.size} in, the page ${c.lay.widthPt / 72} × ${c.lay.heightPt / 72}`);
    ok(J.shapes === want.shapes, `theory ${c.name}: ${J.shapes} shapes, ${want.shapes} drawn`);
    const cmu = c.lay.font === 'cmu';
    const expect = want.texts.map((s) => (cmu ? W.cmuText(s) : Esc.mplText(s)));
    const diff = expect.findIndex((s, j) => J.texts[j] !== s);
    ok(J.texts.length === expect.length && diff < 0, `theory ${c.name}: text ${diff}: "${J.texts[diff]}" for "${expect[diff]}" (${J.texts.length} of ${expect.length})`);
    const listColours = new Set();
    const walk = (xs) => { for (const it of xs) { if (it.k === 'clip') walk(it.items); else { for (const v of [it.fill, it.stroke?.color, it.color]) if (v) listColours.add(Esc.colourHex6(v, '#000000').replace('#', '').toLowerCase()); } } };
    walk(c.list.items);
    const extra = J.colours.filter((h) => !listColours.has(h.replace('#', '').toLowerCase()));
    ok(extra.length === 0, `theory ${c.name}: colours ${extra.join(', ')} not in the drawn list`);
    if (c.look.palette === 'okabe-ito') ok(J.colours.some((h) => h.toLowerCase() === '#0072b2' || h.toLowerCase() === '#e69f00' || h.toLowerCase() === '#56b4e9' || h.toLowerCase() === '#009e73'), `theory ${c.name}: no Okabe–Ito colour in ${J.colours.join(', ')}`);
    const glyph = GLYPH_WARNING.exec(r.err);
    ok(!glyph, `theory ${c.name}: ${glyph?.[0]}`);
    ok(existsSync(join(r.d, 'f_matplotlib.pdf')) && existsSync(join(r.d, 'f_matplotlib.png')), `theory ${c.name}: no PDF or PNG`);
    shapes += J.shapes;
    words += J.texts.length;
  });
  console.log(`  K26b: ${cs.length} theory figures as matplotlib shapes (${cs.filter((c) => c.look.palette).length} with the look), ${shapes} shapes and ${words} words as drawn, in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}

/** E4b: the Export tab's batch in Python and CSV at the thesis page, unpacked, its make_all.py run. */
async function batchCheck() {
  const dir = join(outDir, 'batch');
  const names = ['inl-owner-all', 'dnl-owner-carries', 'compare-runs-diff', 'adc-hist-sine', 'inl-owner-all', 'transfer-owner'];
  const { r, paths, steps } = await unpackedBatch(lib, { names, preset: 'thesis-a4', formats: ['python', 'csv'], embedPoints: 0, dir });
  const scripts = paths.filter((p) => p.endsWith('.py') && p !== 'make_all.py');
  ok(scripts.length === names.length && paths.includes('make_all.py') && !paths.includes('figures.tex'), `batch: ${scripts.length} scripts, files ${paths.join(', ')}`);
  ok(scripts.every((p) => p.startsWith('python/')) && paths.filter((p) => p.endsWith('.csv') && !p.endsWith('_data.csv')).every((p) => p.startsWith('csv/')), 'batch: a folder per format');
  ok(scripts.some((p) => /_2_matplotlib\.py$/.test(p)), 'batch: the repeated figure has no _2 stem');
  ok(steps.at(-1) === names.length * 2 + 1, `batch: steps ${steps.join(',')}`);
  const t0 = performance.now();
  const run = spawnSync(python.py, [...python.flags, join(dir, 'make_all.py')], { cwd: dir, env: { ...process.env, MPLBACKEND: 'Agg' }, encoding: 'utf8', timeout: TIME_LIMIT_MS * 3 });
  const glyph = GLYPH_WARNING.exec(run.stderr ?? '');
  ok(run.status === 0 && !glyph, `batch: make_all.py exit ${run.status}: ${glyph?.[0] ?? run.stderr?.trim().split('\n').slice(-3).join(' | ')}`);
  const made = scripts.filter((p) => ['pdf', 'png'].every((x) => existsSync(join(dir, p.replace(/\.py$/, `.${x}`)))));
  ok(made.length === scripts.length, `batch: ${made.length} of ${scripts.length} scripts saved their PDF and PNG`);
  console.log(`  E4b batch: ${names.length} figures × Python and CSV at the thesis page, ${r.data.length} bytes, ${paths.length} files; make_all.py made ${made.length} PDFs and PNGs in ${((performance.now() - t0) / 1000).toFixed(1)} s, no glyph missing`);
}

/** The texts of a case's JSON: titles, labels, legend entries and annotations. */
function cmTexts(J) {
  return [J.title, J.figtitle, ...(J.axes ?? []).flatMap((a) => [a.xlabel, a.ylabel, ...(a.legend ?? [])]), ...(J.legend?.texts ?? []), ...(J.artists ?? []).map((a) => a.text)].filter((t) => typeof t === 'string' && t);
}
/** True when the text, outside its mathtext, holds only characters cmr10 maps to their own glyphs. */
function cmOk(t) {
  const plain = t.replace(/\\\$/g, '').replace(/\$[^$]*\$/g, '');
  return /^[A-Za-z0-9 !#%&'()*+,\-./:;=?@[\]^`~\n\r\t]*$/.test(plain);
}

/** E3: each look case drawn beside matplotlib's, eight a sheet, 1000 px wide. */
async function lookSheet() {
  const looks = cases.filter((q) => q.look && q.png);
  const pwPath = join(root, 'scripts', 'harness', 'plotter', 'node_modules', 'playwright-core');
  const dir = join(outDir, 'look');
  mkdirSync(dir, { recursive: true });
  let drawn = 0;
  if (existsSync(pwPath)) {
    const F = lib('lib/inl/export/figures.js');
    const Fl = lib('lib/plotter/fonts/load.js');
    const Sv = lib('lib/plotter/scene/svg.js');
    const Fs = lib('lib/plotter/fonts/svg.js');
    Fl.setFontFileLoader(async (f) => new Uint8Array(readFileSync(join(root, 'node_modules', ...f.pkg.split('/'), 'files', f.file))));
    const { chromium } = createRequire(import.meta.url)(pwPath);
    const browser = await chromium.launch({ channel: 'msedge', headless: true });
    try {
      const page = await browser.newPage({ deviceScaleFactor: 2 });
      for (const k of looks) {
        const set = await F.pubFont(k.look.lay.font);
        const th = { ...Theme.LIGHT_THEME, sans: set.css, mono: set.css };
        const m = set.measureWith(F.roughMeasure);
        const { list } = k.look.draw(th, (t) => m(t, `400 10px ${set.css}`));
        const pt = k.look.lay.ptPerUnit;
        const svg = join(dir, `${k.stem}@${k.preset}.svg`);
        writeFileSync(svg, Sv.displayListSvg(list, { measure: m, fonts: new Fs.SvgPubFonts(set), idPrefix: 'inl', sizePt: { w: list.width * pt, h: list.height * pt } }));
        await page.setViewportSize({ width: Math.ceil((list.width * pt * 4) / 3), height: Math.ceil((list.height * pt * 4) / 3) });
        await page.goto(pathToFileURL(svg).href);
        k.drawnPng = svg.replace(/\.svg$/, '.png');
        await page.screenshot({ path: k.drawnPng });
        drawn++;
      }
    } finally {
      await browser.close();
    }
  } else console.log(`  playwright-core not at ${pwPath}: the look sheets show matplotlib's PNGs alone`);
  const rows = looks.map((k) => [k.drawnPng ?? '', k.png]);
  const sheets = [];
  for (let i = 0; i < rows.length; i += 8) sheets.push(rows.slice(i, i + 8));
  const py = `import json, sys
import matplotlib.pyplot as plt
rows = json.loads(open(sys.argv[1]).read())
fig, axs = plt.subplots(len(rows), 2, figsize=(10, 2.6 * len(rows)), dpi=100, squeeze=False)
for r, row in enumerate(rows):
    for c, path in enumerate(row):
        ax = axs[r][c]
        ax.axis("off")
        if path:
            ax.imshow(plt.imread(path))
            ax.set_title(("drawn " if c == 0 else "matplotlib ") + path.replace("\\\\", "/").split("/")[-1], fontsize=7)
fig.tight_layout()
fig.savefig(sys.argv[2], dpi=100)
`;
  writeFileSync(join(outDir, 'look-sheet.py'), py);
  sheets.forEach((rs, j) => {
    writeFileSync(join(outDir, `look-sheet-${j + 1}.json`), JSON.stringify(rs));
    const r = spawnSync(python.py, [...python.flags, join(outDir, 'look-sheet.py'), join(outDir, `look-sheet-${j + 1}.json`), join(outDir, `look-sheet-${j + 1}.png`)], { cwd: outDir, env: { ...process.env, MPLBACKEND: 'Agg' }, encoding: 'utf8', timeout: TIME_LIMIT_MS * 2 });
    ok(r.status === 0, `look sheet ${j + 1}: ${r.stderr?.split('\n').slice(-3).join(' | ')}`);
  });
  console.log(`  E3: ${drawn} look cases drawn, out/py/look-sheet-1…${sheets.length}.png (drawn beside matplotlib, 1000 px wide)`);
}

function finish() {
  rmSync(build, { recursive: true, force: true });
  const failures = failureCount();
  console.log(failures ? `\n${failures} python figure check(s) failed` : '\nall python figure checks passed');
  process.exit(failures ? 1 : 0);
}
