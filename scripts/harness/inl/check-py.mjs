// P6a of docs/inl-dnl/milestones-4.md (D55): the Python figures. Compiles the spec builders (lib/inl/export/pyspec/)
// and the writer (lib/inl/export/python.ts) with the golden cases into .build-py/, then:
//   1. every results and ADC golden case's spec: each series' arrays equal the chart input's arrays its `src` names;
//   2. each case's script at the Default and the IEEE one-column presets, run with INL_PY_CHECK=1 (Python from
//      INL_PY_PYTHON, else C:\Python314\python.exe, else PATH; `-I -E`, MPLBACKEND=Agg, 120 s each; skipped with a
//      note without Python, numpy or matplotlib): every artist's data equal the spec's (relative 1e-12), looks (colour,
//      width, dash, marker, size, alpha), limits, scales, labels and legend as the spec says, the figure's size in
//      inches the preset's, the PNG at its pixel size ± 1, the PDF written;
//   3. styled cases (a hidden trace, a colour, width, dash, marker, opacity, a hostile name with quotes, `$` and a
//      newline, a view, notes), the CSV form (data read back from <stem>_data.csv) and an 11-bit ADC drawn as steps;
//   4. out/py/sheet.png: matplotlib's PNGs of every golden case at both presets side by side, 1200 px wide.
// Usage: node check-py.mjs   (also run by check.mjs)
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const build = join(here, '.build-py');
const outDir = join(here, 'out', 'py');
const TIME_LIMIT_MS = 120_000;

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
  files: ['lib/inl/plot/goldenCases.ts', 'lib/inl/export/pyspec/results.ts', 'lib/inl/export/pyspec/adc.ts', 'lib/inl/export/python.ts', 'lib/plotter/exportPresets.ts', 'lib/plotter/escape.ts'].map((f) => join(root, f)),
}));
const c = spawnSync(tsc, ['-p', cfg], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
if (c.status !== 0) process.exit(c.status ?? 1);
writeFileSync(join(build, 'package.json'), '{"type":"commonjs"}\n');
const require = createRequire(import.meta.url);
const lib = (f) => require(join(build, ...f.split('/')));
const G = lib('lib/inl/plot/goldenCases.js');
const R = lib('lib/inl/export/pyspec/results.js');
const A = lib('lib/inl/export/pyspec/adc.js');
const W = lib('lib/inl/export/python.js');
const P = lib('lib/plotter/exportPresets.js');
const E = lib('lib/plotter/escape.js');
const Synth = lib('lib/inl/adc/synth.js');
const Hist = lib('lib/inl/adc/histogram.js');
const AdcT = lib('lib/inl/adc/types.js');
const Chart = lib('lib/inl/chart/adc.js');
const Theme = lib('lib/inl/chart/theme.js');

let failures = 0;
const fail = (msg) => {
  failures++;
  if (failures <= 60) console.log(`  FAIL ${msg}`);
};
const ok = (cond, msg) => (cond ? true : (fail(msg), false));

// ── Helpers ────────────────────────────────────────────────────────────────────────────────────────────────────────
const num = (v) => (typeof v === 'string' ? Number(v === 'nan' ? NaN : v === 'inf' ? Infinity : v === '-inf' ? -Infinity : v) : v === null ? NaN : v);
const close = (a, b, rel = 1e-12) => {
  a = num(a);
  b = num(b);
  if (Number.isNaN(a) || Number.isNaN(b)) return Number.isNaN(a) && Number.isNaN(b);
  if (a === b) return true;
  return Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b), 1e-300);
};
/** Equal within `rel`, or within `abs` (bar centres built as x − w/2 + w/2). */
const near = (a, b, abs) => close(a, b) || Math.abs(num(a) - num(b)) <= abs;
function sameArr(a, b, what, rel = 1e-12) {
  if (!ok(a.length === b.length, `${what}: ${a.length} values, expected ${b.length}`)) return false;
  for (let i = 0; i < a.length; i++) if (!close(a[i], b[i], rel)) return ok(false, `${what}[${i}] = ${a[i]}, expected ${b[i]}`);
  return true;
}
/** The columns with NaN before each break, as the script's `split`. */
function split(breaks, ...cols) {
  return cols.map((col) => {
    const out = [];
    let b = 0;
    const br = [...(breaks ?? [])].sort((x, y) => x - y);
    for (let i = 0; i <= col.length; i++) {
      while (b < br.length && br[b] === i) (out.push(NaN), b++);
      if (i < col.length) out.push(col[i]);
    }
    return out;
  });
}
const hex = (c) => E.colourHex(c, '#000000').slice(0, 7).toLowerCase();
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const MK = { circle: 'o', square: 's', triangle: '^', diamond: 'D', cross: 'x' };
const shown = (t) => E.mplText(t.startsWith('_') ? ` ${t}` : t);
function pngSize(file) {
  const b = readFileSync(file);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

// ── Python ─────────────────────────────────────────────────────────────────────────────────────────────────────────
function findPython() {
  const tries = [process.env.INL_PY_PYTHON, 'C:/Python314/python.exe', 'python3', 'python'].filter(Boolean);
  // Isolated first. numpy and matplotlib installed for the user (user site-packages, which -I turns off) need -E -P:
  // still no environment variables and no script folder on the path; only the user's own site-packages are kept.
  for (const py of tries) {
    if ((py.includes('/') || py.includes('\\')) && !existsSync(py)) continue;
    for (const flags of [['-I', '-E'], ['-E', '-P']]) {
      const r = spawnSync(py, [...flags, '-c', 'import numpy, matplotlib; print(numpy.__version__, matplotlib.__version__)'], { encoding: 'utf8', timeout: 30_000, stdio: ['ignore', 'pipe', 'pipe'] });
      if (r.status === 0) {
        const [np, mpl] = r.stdout.trim().split(/\s+/);
        return { py, flags, numpy: np, mpl };
      }
    }
  }
  return null;
}

function runPy(python, script, cwd, env = {}) {
  return new Promise((resolve) => {
    const child = spawn(python.py, [...python.flags, script], { cwd, env: { ...process.env, MPLBACKEND: 'Agg', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    const timer = setTimeout(() => child.kill(), TIME_LIMIT_MS);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, out, err });
    });
  });
}

async function pool(jobs, n) {
  const results = new Array(jobs.length);
  let next = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (next < jobs.length) {
      const i = next++;
      results[i] = await jobs[i]();
    }
  }));
  return results;
}

// ── Cases ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const specOf = (fam, input, extra) => (fam === 'results' ? R.resultsSpec(input, extra) : A.adcSpec(input, extra));
const fieldOf = (fam, input, name) => (fam === 'results' ? R.resultsField(input, name) : A.adcField(input, name));
const HOSTILE = 'He said "hi" & it\'s $x$ \\n\nline two';
const NOTE_TEXT = 'Note: "q" $5 \\ end';

/** A style per family kind: one trace hidden, another in every look with the hostile name. */
const STYLES = {
  transfer: { hide: 'line', look: 'residual', view: { panels: { main: { x: [5, 50] }, res: { y: [-0.4, 0.4] } } } },
  inl: { hide: 'band', look: 'inl', view: { panels: { main: { x: [8, 40], y: [-0.6, 0.6] } } } },
  dnl: { hide: 'bars', look: 'one', view: { panels: { main: { x: [10, 50] } } } },
  hist: { hide: 'half', look: 'one', view: { panels: { main: { y: [0, 30] } } } },
  'adc-hist': { hide: 'ideal', look: 'counts', view: { panels: { main: { x: [60, 120] } } } },
  'adc-trans': { hide: 'band', look: 'inl', view: { panels: { dnl: { x: [70, 110] }, inl: { y: [-1, 1] } } } },
};
const LOOK = { colour: '#12ab34', width: 3, dash: 'dashdot', marker: 'square', markerSize: 4, opacity: 0.6, label: HOSTILE };

const cases = [];
const presets = ['screen', 'ieee-single'];
for (const g of G.goldenCases()) {
  if (!g.input) continue;
  const base = g.input();
  for (const preset of presets) cases.push({ name: `${g.name}@${preset}`, golden: g.name, fam: base.family, input: base.input, extra: {}, preset, opts: {} });
  const st = STYLES[g.kind];
  if (st && !cases.some((k) => k.styled && k.kind === g.kind)) {
    const style = { traces: { [st.hide]: { hidden: true }, [st.look]: LOOK } };
    const inp = g.input({ style, view: st.view }).input;
    const hiddenLabel = g.build({ style, view: st.view }).traces.find((t) => t.id === st.hide)?.label;
    const panel = g.kind === 'adc-trans' ? 'inl' : 'main';
    const notes = [
      { id: 'a', kind: 'textbox', subplot: panel, x: inp.kind === 'hist' ? 0 : 20, y: 0.1, text: NOTE_TEXT, color: '#b42318' },
      { id: 'b', kind: 'arrow', subplot: panel, x: inp.kind === 'hist' ? 0.1 : 30, y: 0.2, x2: inp.kind === 'hist' ? 0.2 : 35, y2: 0.3, text: 'arrow "x"', color: '#0072B2' },
    ];
    if (g.kind === 'inl') notes.push({ id: 'c', kind: 'marker', subplot: 'main', trace: 'inl', code: 20, color: '#a21caf', text: 'peak' });
    cases.push({ name: `${g.name}-styled@ieee-single`, golden: null, kind: g.kind, styled: st, hiddenLabel, fam: base.family, input: inp, extra: { notes, legend: { corner: 'bl' } }, preset: 'ieee-single', opts: {} });
  }
}
// The CSV form, and an 11-bit ramp ADC (more codes than STEP_CODES: steps).
const inlCase = cases.find((k) => k.name === 'inl-owner-all@ieee-single');
cases.push({ ...inlCase, name: 'inl-owner-all-csv@ieee-single', golden: null, opts: { embedLimit: 0 } });
{
  const t = Synth.adcLevels({ bits: 11, seed: 5, dnlSigma: 0.05, bowLsb: 1.5 });
  const h = Hist.analyseHistogram(Synth.rampCodes(t, { n: 400_000, fromLsb: -1, toLsb: 2048, seed: 6 }), null, { ...AdcT.DEFAULT_ADC_SETTINGS, input: 'ramp' });
  const data = Chart.adcChartData(h, 'terminal', 1.96);
  const words = { code: 'Code', count: 'Samples', ideal: 'ideal density', dnl: 'DNL', inl: 'INL', missing: 'missing codes', line: 'end-point line' };
  for (const kind of ['hist', 'trans']) cases.push({ name: `adc-${kind}-11bit@ieee-single`, golden: null, fam: 'adc', input: { width: 900, height: 360, kind, data, theme: Theme.LIGHT_THEME, colour: '#0072B2', words, pick: null, hover: null }, extra: {}, preset: 'ieee-single', opts: {} });
}

// ── 1. Spec against the input ─────────────────────────────────────────────────────────────────────────────────────
console.log(`python figures (P6a): ${cases.length} cases`);
let srcArrays = 0;
let derived = 0;
for (const k of cases) {
  k.spec = specOf(k.fam, k.input, k.extra);
  for (const p of k.spec.panels)
    for (const s of p.series) {
      if (!s.src) {
        if (s.kind !== 'text' && s.kind !== 'hline' && s.kind !== 'vline') derived++;
        continue;
      }
      for (const [key, field] of Object.entries(s.src.fields)) {
        const mine = key === 'hist.values' ? s.hist.values : s[key];
        const from = fieldOf(k.fam, k.input, field);
        const want = s.src.idx ? s.src.idx.map((i) => from[i]) : Array.from(from);
        if (sameArr(mine, want, `${k.name} ${s.id} (${s.trace}) ${key} from ${field}`, 0)) srcArrays++;
      }
      if (s.hist) {
        const finite = s.hist.values.filter(Number.isFinite).length;
        ok(s.height.reduce((a, b) => a + b, 0) === finite, `${k.name}: the bins hold ${finite} steps`);
      }
    }
}
console.log(`  ${srcArrays} spec arrays equal the input's series; ${derived} derived series (line through the limits, polynomials, bins, triangles)`);
// Hidden traces and looks in the spec.
for (const k of cases.filter((q) => q.styled)) {
  const all = k.spec.panels.flatMap((p) => p.series);
  ok(!all.some((s) => s.trace === k.styled.hide), `${k.name}: hidden trace ${k.styled.hide} is in the spec`);
  const looked = all.filter((s) => s.trace === k.styled.look);
  ok(looked.length > 0, `${k.name}: no series of ${k.styled.look}`);
  ok(looked.some((s) => s.label === HOSTILE), `${k.name}: the styled trace's name is not the given one`);
  for (const s of looked) ok(hex(s.look.colour) === '#12ab34' && s.look.alpha !== undefined && s.look.alpha <= 0.6 + 1e-12, `${k.name} ${s.id}: colour ${s.look.colour}, alpha ${s.look.alpha}`);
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
  k.setup = P.presetSetup(k.preset);
  k.stem = k.name.replace(/@.*/, '');
  k.file = W.pythonScript(k.spec, k.setup, { stem: k.stem, title: `golden case ${k.name}`, ...k.opts });
  k.dir = dir;
  writeFileSync(join(dir, `${k.stem}.py`), k.file.script);
  if (k.file.csv) writeFileSync(join(dir, k.file.csvName), k.file.csv);
}
const t0 = performance.now();
const runs = await pool(cases.map((k) => () => runPy(python, join(k.dir, `${k.stem}.py`), k.dir, { INL_PY_CHECK: '1' })), 4);
console.log(`  ran ${cases.length} scripts in ${((performance.now() - t0) / 1000).toFixed(1)} s`);

let artistsChecked = 0;
let valuesChecked = 0;
for (let i = 0; i < cases.length; i++) {
  const k = cases[i];
  const r = runs[i];
  const line = r.out.split(/\r?\n/).find((l) => l.startsWith('INL_PY_CHECK '));
  if (!ok(r.code === 0 && line, `${k.name}: the script stopped (${r.code}): ${r.err.trim().split('\n').slice(-3).join(' | ')}`)) continue;
  const J = JSON.parse(line.slice('INL_PY_CHECK '.length));
  const f = k.file;
  const S = { k: f.ptPerUnit, lf: f.linePt };
  // Figure, PNG, PDF.
  ok(close(J.size[0], f.widthIn, 1e-9) && close(J.size[1], f.heightIn, 1e-9), `${k.name}: figure ${J.size} in, expected ${f.widthIn} × ${f.heightIn}`);
  ok(close(f.widthIn, k.setup.widthPt / 72, 1e-12) && (k.setup.heightPt === null || close(f.heightIn, k.setup.heightPt / 72, 1e-12)), `${k.name}: the script's size is not the preset's`);
  const png = join(k.dir, `${k.stem}.png`);
  if (ok(existsSync(png), `${k.name}: no PNG`)) {
    const [w, h] = pngSize(png);
    ok(Math.abs(w - f.pngW) <= 1 && Math.abs(h - f.pngH) <= 1, `${k.name}: PNG ${w} × ${h}, expected ${f.pngW} × ${f.pngH}`);
    k.png = png;
    k.pngSize = [w, h];
  }
  ok(existsSync(join(k.dir, `${k.stem}.pdf`)), `${k.name}: no PDF`);
  ok(J.font === (k.setup.pubFont === 'cmu' ? 'cmr10' : 'STIXGeneral'), `${k.name}: font ${J.font}`);
  // Axes.
  const spec = k.spec;
  ok(J.axes.length === spec.panels.length, `${k.name}: ${J.axes.length} axes, expected ${spec.panels.length}`);
  spec.panels.forEach((p, a) => {
    const ax = J.axes[a];
    if (!ax) return;
    ok(close(ax.xlim[0], p.xLim[0]) && close(ax.xlim[1], p.xLim[1]) && close(ax.ylim[0], p.yLim[0]) && close(ax.ylim[1], p.yLim[1]), `${k.name} ${p.id}: limits ${ax.xlim} ${ax.ylim}, expected ${p.xLim} ${p.yLim}`);
    ok(ax.xscale === (p.xLog ? 'log' : 'linear') && ax.yscale === (p.yLog ? 'log' : 'linear'), `${k.name} ${p.id}: scales`);
    ok(ax.ylabel === shown(p.yLabel) && ax.xlabel === (p.xLabel === null ? '' : shown(p.xLabel)), `${k.name} ${p.id}: labels "${ax.xlabel}" "${ax.ylabel}"`);
    const view = k.input.view?.panels?.[p.id];
    if (view?.x) ok(close(ax.xlim[0], view.x[0]) && close(ax.xlim[1], view.x[1]), `${k.name} ${p.id}: the view's x is not applied`);
    if (view?.y) ok(close(ax.ylim[0], view.y[0]) && close(ax.ylim[1], view.y[1]), `${k.name} ${p.id}: the view's y is not applied`);
  });
  const legendAx = spec.legend ? spec.panels.findIndex((p) => p.id === spec.legend.panel) : -1;
  const wantLegend = spec.panels.flatMap((p) => p.series.filter((s) => s.label !== null).map((s) => shown(s.label))).sort();
  const gotLegend = (J.axes[legendAx]?.legend ?? []).slice().sort();
  ok(JSON.stringify(gotLegend) === JSON.stringify(wantLegend), `${k.name}: legend ${JSON.stringify(gotLegend)}, expected ${JSON.stringify(wantLegend)}`);
  if (k.styled) {
    ok(!J.artists.some((a) => a.label && a.label === k.hiddenLabel), `${k.name}: an artist of the hidden trace is drawn`);
    ok(!gotLegend.includes(k.hiddenLabel), `${k.name}: the hidden trace is in the legend`);
    ok(gotLegend.includes(shown(HOSTILE)), `${k.name}: the hostile name is not in the legend as text`);
  }
  // Artists.
  const byGid = new Map();
  for (const a of J.artists) (byGid.get(a.gid) ?? byGid.set(a.gid, []).get(a.gid)).push(a);
  const lookOk = (s, a, what, o = {}) => {
    ok(hex(a.color) === hex(s.look.colour), `${what}: colour ${a.color}, expected ${s.look.colour}`);
    const al = s.look.alpha !== undefined && s.look.alpha !== 1 ? r4(s.look.alpha) : null;
    ok(al === null ? a.alpha === null : close(a.alpha, al, 1e-9), `${what}: alpha ${a.alpha}, expected ${al}`);
    if (o.lines && s.look.width !== undefined) ok(close(a.lw, r4(s.look.width * S.lf), 1e-9), `${what}: width ${a.lw}, expected ${r4(s.look.width * S.lf)}`);
    if (o.lines) {
      const d = s.look.dash?.length ? s.look.dash.map((v) => r4(v * S.k)) : null;
      ok(d === null ? a.dash === null : !!a.dash && sameArr(a.dash, d, `${what} dash`, 1e-9), `${what}: dash ${JSON.stringify(a.dash)}, expected ${JSON.stringify(d)}`);
    }
    if (o.markers) {
      const m = s.look.marker && s.look.marker !== 'none' ? s.look.marker : o.points ? 'circle' : null;
      ok(m === null ? a.marker === 'None' : a.marker === MK[m], `${what}: marker ${a.marker}, expected ${m}`);
      if (m) ok(close(a.ms, r4(2 * (s.look.markerSize ?? 3) * S.k), 1e-9), `${what}: marker size ${a.ms}`);
    }
  };
  for (const p of spec.panels)
    for (const s of p.series) {
      const what = `${k.name} ${s.id} ${s.kind} (${s.trace})`;
      const arts = byGid.get(s.id) ?? [];
      if (!ok(arts.length > 0, `${what}: no artist drawn`)) continue;
      artistsChecked += arts.length;
      const lines = arts.filter((a) => a.type === 'Line2D');
      if (s.kind === 'line' || s.kind === 'points') {
        const a = lines[0];
        const [x, y] = s.kind === 'line' ? split(s.breaks, s.x, s.y) : [s.x, s.y];
        if (sameArr(a.x, x, `${what} x`) && sameArr(a.y, y, `${what} y`)) valuesChecked += x.length * 2;
        ok(a.data === !(s.kind === 'points' && s.yAxes), `${what}: transform`);
        lookOk(s, a, what, { lines: s.kind === 'line', markers: true, points: s.kind === 'points' });
      } else if (s.kind === 'hline' || s.kind === 'vline') {
        const vs = s.kind === 'hline' ? s.y : s.x;
        ok(lines.length === vs.length, `${what}: ${lines.length} lines, expected ${vs.length}`);
        vs.forEach((v, j) => lines[j] && ok(close((s.kind === 'hline' ? lines[j].y : lines[j].x)[0], v), `${what}: at ${v}`));
        valuesChecked += vs.length;
        if (lines[0]) lookOk(s, lines[0], what, { lines: true });
      } else if (s.kind === 'step') {
        const a = arts[0];
        if (sameArr(a.y, s.y, `${what} y`) && sameArr(a.edges, s.edges, `${what} edges`)) valuesChecked += s.y.length + s.edges.length;
        lookOk(s, a, what);
      } else if (s.kind === 'bars') {
        const rects = arts.filter((a) => a.type === 'Rectangle');
        if (!ok(rects.length === s.x.length, `${what}: ${rects.length} bars, expected ${s.x.length}`)) continue;
        for (let j = 0; j < rects.length; j++) {
          const a = rects[j];
          const at = s.align === 'edge' ? a.x : a.x + a.w / 2;
          ok(near(at, s.x[j], 1e-12 * Math.max(1, Math.abs(s.x[j]))) && close(a.h, s.height[j]), `${what}[${j}]: bar at ${at} of ${a.h}, expected ${s.x[j]} of ${s.height[j]}`);
          ok(s.hist ? true : close(a.w, s.width), `${what}[${j}]: width ${a.w}`);
        }
        valuesChecked += 2 * rects.length;
        lookOk(s, rects[0], what);
      } else if (s.kind === 'errorbar') {
        const lc = arts.find((a) => a.type === 'LineCollection');
        if (!ok(lc && lc.segments.length === s.x.length, `${what}: ${lc?.segments.length} error bars, expected ${s.x.length}`)) continue;
        lc.segments.forEach((sg, j) => {
          ok(close(sg[0][0], s.x[j]) && close(sg[0][1], s.y[j] - s.err[j]) && close(sg[1][1], s.y[j] + s.err[j]), `${what}[${j}]: ${JSON.stringify(sg)}`);
        });
        valuesChecked += 3 * s.x.length;
        lookOk(s, lc, what, { lines: true });
      } else if (s.kind === 'band') {
        const pc = arts.find((a) => a.type.includes('PolyCollection'));
        if (!ok(pc, `${what}: no band`)) continue;
        const keys = new Set(pc.paths.flat().map(([x, y]) => `${num(x)}|${num(y)}`));
        let missing = 0;
        let n = 0;
        for (let j = 0; j < s.x.length; j++) {
          if (!Number.isFinite(s.y[j]) || !Number.isFinite(s.err[j])) continue;
          n++;
          if (!keys.has(`${s.x[j]}|${s.y[j] - s.err[j]}`) || !keys.has(`${s.x[j]}|${s.y[j] + s.err[j]}`)) missing++;
        }
        ok(missing === 0, `${what}: ${missing} of ${n} band points not among the polygon's vertices`);
        // A break leaves the band in pieces: as many polygons as pieces with points.
        valuesChecked += 3 * n;
        lookOk(s, pc, what);
      } else if (s.kind === 'vspan') {
        const rs = arts.filter((a) => a.type === 'Rectangle' || a.type === 'Polygon');
        ok(rs.length === s.x0.length, `${what}: ${rs.length} spans, expected ${s.x0.length}`);
        rs.forEach((a, j) => {
          const x0 = a.type === 'Rectangle' ? a.x : num(a.xy[0][0]);
          const x1 = a.type === 'Rectangle' ? a.x + a.w : num(a.xy[2][0]);
          ok(close(x0, s.x0[j]) && close(x1, s.x1[j]), `${what}[${j}]: ${x0}…${x1}`);
        });
        valuesChecked += 2 * rs.length;
        if (rs[0]) lookOk(s, rs[0], what);
      } else if (s.kind === 'text') {
        const a = arts[0];
        ok(a.text === shown(s.text) && close(a.xy[0], s.x) && close(a.xy[1], s.y), `${what}: "${a.text}" at ${a.xy}, expected "${shown(s.text)}" at ${s.x}, ${s.y}`);
        ok(hex(a.color) === hex(s.look.colour), `${what}: colour`);
        valuesChecked += 2;
      }
    }
  spec.notes.forEach((n, j) => {
    const arts = byGid.get(`n${j}`) ?? [];
    const t = arts.find((a) => a.type === 'Text' || a.type === 'Annotation');
    if (n.kind === 'marker') {
      const m = arts.find((a) => a.type === 'Line2D');
      ok(m && close(m.x[0], n.x) && close(m.y[0], n.y), `${k.name} note ${j}: the marker is not at ${n.x}, ${n.y}`);
    } else ok(t && close(t.xy[0], n.x) && close(t.xy[1], n.y), `${k.name} note ${j}: not at ${n.x}, ${n.y}`);
    if (n.text) ok(t && t.text === shown(n.text), `${k.name} note ${j}: text "${t?.text}", expected "${shown(n.text)}"`);
    artistsChecked += arts.length;
  });
  // No artist of a hidden trace, nothing drawn that the spec has not.
  const ids = new Set(spec.panels.flatMap((p) => p.series.map((s) => s.id)).concat(spec.notes.map((_, j) => `n${j}`)));
  const extra = J.artists.filter((a) => !ids.has(a.gid));
  ok(extra.length === 0, `${k.name}: ${extra.length} artists not in the spec (${[...new Set(extra.map((a) => a.gid))].join(', ')})`);
  if (k.styled) {
    const looked = spec.panels.flatMap((p) => p.series).filter((s) => s.trace === k.styled.look);
    for (const s of looked) {
      const a = (byGid.get(s.id) ?? [])[0];
      if (!a) continue;
      ok(hex(a.color) === '#12ab34', `${k.name} ${s.id}: the look's colour is not drawn`);
      ok(a.alpha !== null && close(a.alpha, r4(s.look.alpha), 1e-9) && s.look.alpha <= 0.6 + 1e-12, `${k.name} ${s.id}: the opacity is not drawn (${a.alpha})`);
      if (a.type === 'Line2D' && s.kind !== 'points') {
        ok(close(a.lw, r4(3 * S.lf), 1e-9), `${k.name} ${s.id}: width ${a.lw}`);
        ok(a.dash && a.dash.length === 4, `${k.name} ${s.id}: dash-dot not drawn (${JSON.stringify(a.dash)})`);
        if (s.trace === 'inl' || s.trace === 'residual') ok(a.marker === 's' && close(a.ms, r4(8 * S.k), 1e-9), `${k.name} ${s.id}: square markers of 4 not drawn`);
      }
    }
  }
}
console.log(`  ${artistsChecked} artists and ${valuesChecked} values checked against the specs`);
const csvCase = cases.find((q) => q.opts.embedLimit === 0);
ok(csvCase.file.csv && csvCase.file.script.includes(`read_data(os.path.join(HERE, "${csvCase.file.csvName}"))`) && !/^\w+ = np\.array\(/m.test(csvCase.file.script), 'the CSV form does not read its data from the CSV');
console.log(`  the CSV form: ${csvCase.file.csv.split('\r\n').length - 2} rows read back by the script, its artists equal the spec`);

// ── 4. Contact sheet ──────────────────────────────────────────────────────────────────────────────────────────────
const sheet = cases.filter((q) => q.golden && q.png);
const names = [...new Set(sheet.map((q) => q.golden))];
const grid = names.map((n) => presets.map((p) => sheet.find((q) => q.golden === n && q.preset === p)?.png ?? ''));
const extraRows = cases.filter((q) => !q.golden && q.png).map((q) => [q.png, '']);
const sheetPy = `import json, sys
import matplotlib.pyplot as plt
rows = json.loads(sys.argv[1])
fig, axs = plt.subplots(len(rows), 2, figsize=(12, 2.9 * len(rows)), dpi=100, squeeze=False)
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
const rowsJson = JSON.stringify([...grid, ...extraRows]);
const sh = spawnSync(python.py, [...python.flags, join(outDir, 'sheet.py'), rowsJson, join(outDir, 'sheet.png')], { cwd: outDir, env: { ...process.env, MPLBACKEND: 'Agg' }, encoding: 'utf8', timeout: TIME_LIMIT_MS });
if (ok(sh.status === 0, `contact sheet: ${sh.stderr?.split('\n').slice(-3).join(' | ')}`)) {
  const [w, h] = pngSize(join(outDir, 'sheet.png'));
  ok(w <= 1200, `contact sheet ${w} px wide`);
  console.log(`  contact sheet out/py/sheet.png (${w} × ${h}): ${names.length} golden cases at Default and IEEE one column, then ${extraRows.length} more`);
}
finish();

function finish() {
  rmSync(build, { recursive: true, force: true });
  console.log(failures ? `\n${failures} python figure check(s) failed` : '\nall python figure checks passed');
  process.exit(failures ? 1 : 0);
}
