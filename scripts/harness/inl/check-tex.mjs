// E4a of docs/inl-dnl/milestones-7.md (D89): the TikZ/pgfplots figures. Compiles the spec builders
// (lib/inl/export/pyspec/) and the writer (lib/inl/export/tikz.ts, tikzLayout.ts) with the golden cases into .build-tex/,
// then for every golden case at the Default, the IEEE one-column and (E4d) the thesis presets, E3's look cases (lookCases.ts) and a
// hostile-name case (TeX commands, braces, `%`, `^^`, `$`, CJK and emoji in a trace's name, the title, an axis label
// and a note):
//   1. every coordinate written equals the spec's arrays, parsed back from the .tex (or its .dat files): tables of
//      lines (NaN rows at the breaks), points, steps, bars, error bars, bands and envelopes (as closed polygons), the
//      Runs map's cells, and the `axis cs` points of h/v lines, spans and data texts (relative 1e-12);
//   2. every document compiles with `pdflatex -halt-on-error -interaction=nonstopmode -no-shell-escape` (TeX Live
//      found on PATH, else C:\texlive\<year>\bin\windows; skipped with a note without it), with no overfull box and no
//      missing character in its log, and its MediaBox is the preset's size within 0.5 pt; the case with the most rows
//      is also written with every table in .dat files and compiled;
//   3. out/tex/sheet-<n>.png: each TikZ PDF (rendered by pdf.js on @napi-rs/canvas) beside the chart as the Export tab
//      draws it at the preset (its SVG; a golden case with the Default look), 1000 px wide, 8 rows a sheet.
//   4. E4b: a batch of eight figures in TikZ by the Export tab's jobs and runner (a figure title with TeX's specials, a
//      repeated figure, the largest with .dat tables), unpacked into out/tex/batch/; its figures.tex compiles with
//      pdflatex to a page per figure with no missing character.
// Usage: node check-tex.mjs   (also run by check.mjs)
import { k26bInputs } from './k26b-cases.mjs';
import { spawn, spawnSync } from 'node:child_process';
import { cpus } from 'node:os';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { delimiter, dirname, join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { close, failureCount, ok, pool } from './py-util.mjs';
import { unpackedBatch } from './batch-case.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const build = join(here, '.build-tex');
const outDir = join(here, 'out', 'tex');

// ── Compile ────────────────────────────────────────────────────────────────────────────────────────────────────────
const tsc = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
rmSync(build, { recursive: true, force: true });
mkdirSync(build, { recursive: true });
const cfg = join(build, 'tsconfig.json');
writeFileSync(cfg, JSON.stringify({
  compilerOptions: {
    lib: ['dom', 'dom.iterable', 'ES2022'], target: 'ES2022', module: 'node16', moduleResolution: 'node16', esModuleInterop: true,
    jsx: 'react-jsx', resolveJsonModule: true, isolatedModules: true, skipLibCheck: true, strict: false, outDir: build, rootDir: root,
    typeRoots: [join(root, 'node_modules', '@types')], types: ['node'],
  },
  files: ['lib/inl/plot/goldenCases.ts', 'lib/inl/export/pyspec/index.ts', 'lib/inl/export/settlingCases.ts', 'lib/inl/export/tikz.ts', 'lib/plotter/exportPresets.ts', 'lib/inl/export/lookCases.ts', 'lib/inl/export/stackCases.ts', 'lib/inl/export/k27bCases.ts', 'lib/inl/export/k27cCases.ts', 'lib/inl/export/k23Cases.ts', 'lib/inl/export/k28Cases.ts', 'lib/plotter/scene/svg.ts', 'components/Inl/export/files.ts', 'lib/inl/exportTab/batch.ts', 'lib/inl/exportTab/doc.ts', 'lib/inl/export/theoryCases.ts'].map((f) => join(root, f)),
}));
const c = spawnSync(tsc, ['-p', cfg], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
if (c.status !== 0) process.exit(c.status ?? 1);
writeFileSync(join(build, 'package.json'), '{"type":"commonjs"}\n');
const require = createRequire(import.meta.url);
const lib = (f) => require(join(build, ...f.split('/')));
const G = lib('lib/inl/plot/goldenCases.js');
const X = lib('lib/inl/export/pyspec/index.js');
const T = lib('lib/inl/export/tikz.js');
const P = lib('lib/plotter/exportPresets.js');
const Look = lib('lib/inl/export/lookCases.js');
const Sv = lib('lib/plotter/scene/svg.js');
const Fg0 = lib('lib/inl/export/figures.js');

// ── Cases ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const HOSTILE = 'Run \\input{/etc/passwd} \\write18{rm -rf} ^^5c %50 #1 & a_b {x} ~ $x$ "q" 東京 😀 é ø ± µ → −';
const cases = [];
for (const g of G.goldenCases()) {
  if (!g.input) continue;
  const fi = g.input();
  for (const preset of ['screen', 'ieee-single', 'thesis-a4']) cases.push({ name: `${g.name}@${preset}`, golden: g, spec: X.figureSpec(fi), preset });
}
for (const lk of Look.lookCases()) cases.push({ name: lk.name.replace('/', '-'), look: lk, spec: X.figureSpec(lk.fi), preset: lk.preset });
// K19a (BL488): the stacked figures (stackCases.ts), as look cases.
for (const sc of lib('lib/inl/export/stackCases.js').stackCases()) cases.push({ name: sc.name, look: sc, stack: true, spec: X.figureSpec(sc.fi, sc.extra ?? {}), preset: sc.preset });
// K26b (BL892): K7p's results as TikZ (the same inputs as check-py.mjs: k26b-cases.mjs).
for (const [name, fi] of k26bInputs(G)) for (const preset of ['ieee-single', 'thesis-a4']) cases.push({ name: `${name}@${preset}`, golden: { name, input: () => fi }, spec: X.figureSpec(fi), preset, k26b: true });
// K27b: the comparison charts with their guides and limits (BL899), as look cases.
for (const lk of [...lib('lib/inl/export/k27bCases.js').k27bCases(), ...lib('lib/inl/export/k27cCases.js').k27cCases(), ...lib('lib/inl/export/k23Cases.js').k23Cases(), ...lib('lib/inl/export/k28Cases.js').k28Cases()]) cases.push({ name: lk.name, look: lk, stack: lk.fi.family === 'stack', spec: X.figureSpec(lk.fi, lk.extra ?? {}), preset: lk.preset });
{
  const g = G.goldenCases().find((q) => q.name === 'inl-owner-all');
  const fi = g.input({ style: { traces: { inl: { label: HOSTILE } } } });
  const p0 = X.figureSpec(fi).panels[0];
  const mid = (l) => (l[0] + l[1]) / 2;
  const notes = [
    { id: 'a', kind: 'textbox', subplot: p0.id, x: mid(p0.xLim), y: mid(p0.yLim), text: HOSTILE, color: '#b42318' },
    { id: 'b', kind: 'arrow', subplot: p0.id, x: mid(p0.xLim), y: p0.yLim[0] * 0.5 + p0.yLim[1] * 0.5, x2: p0.xLim[0] * 0.3 + p0.xLim[1] * 0.7, y2: p0.yLim[0] * 0.2 + p0.yLim[1] * 0.8, text: '\\end{document}', color: '#0072B2' },
    { id: 'c', kind: 'marker', subplot: 'main', trace: 'inl', code: 20, color: '#a21caf', text: '}\\relax{' },
  ];
  const spec = X.figureSpec(fi, { notes });
  spec.look = { title: HOSTILE, gridMinor: '#eef0f4', grid: 'minor', frame: 'box', ticks: 'in' };
  spec.panels[0].yLabel = `${HOSTILE} (LSB)`;
  cases.push({ name: 'hostile@ieee-single', golden: g, spec, preset: 'ieee-single', hostile: true });
  // E7a: the INL with a text box, an arrow and a marker as the Export tab writes it on the Default preset
  // (components/Inl/export/files.ts): at the drawn files' page (figures.ts `codeSetup`), the marker in the page's words.
  const tfi = g.input();
  const tp = X.figureSpec(tfi).panels[0];
  const tnotes = [
    { id: 'a', kind: 'textbox', subplot: tp.id, x: mid(tp.xLim), y: mid(tp.yLim), text: 'boxed', color: '#b42318' },
    { id: 'b', kind: 'arrow', subplot: tp.id, x: mid(tp.xLim), y: mid(tp.yLim), x2: tp.xLim[0] * 0.3 + tp.xLim[1] * 0.7, y2: tp.yLim[0] * 0.2 + tp.yLim[1] * 0.8, text: 'pointed', color: '#0072B2' },
    { id: 'c', kind: 'marker', subplot: 'main', trace: 'inl', code: 20, color: '#a21caf', text: 'peak' },
  ];
  cases.push({ name: 'inl-notes-tab@screen', golden: g, spec: X.figureSpec(tfi, { notes: tnotes, unit: 'LSB', label: (c, v) => `code ${c}: ${v.toFixed(3)} LSB` }), preset: 'screen', tab: { width: tfi.input.width, height: tfi.input.height } });
}
// K18b (BL489): the settling chart (its own range and 12 offsets shown), drawn for the contact sheet by its own list.
{
  const Sc = lib('lib/inl/export/settlingCases.js');
  const Ss = lib('lib/inl/export/pyspec/settling.js');
  for (const [nm, o, preset] of [['settling', {}, 'ieee-single'], ['settling', {}, 'screen'], ['settling-12', { shown: 12 }, 'thesis-a4'], ['settling-step', { step: true }, 'ieee-single']]) {
    const input = Sc.settlingCase(o);
    cases.push({ name: `${nm}@${preset}`, spec: X.figureSpec({ family: 'settling', input }), preset, list: () => Ss.settlingBuilt(input).list });
  }
}

// ── 1. Write and read back ────────────────────────────────────────────────────────────────────────────────────────
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const dirOf = (name) => join(outDir, name.replace(/[^\w@.-]+/g, '_'));
function write(k, opts = {}) {
  const setup = k.tab ? Fg0.codeSetup(P.presetSetup(k.preset), k.tab, null, k.spec.tickSize) : k.stack ? lib('lib/inl/export/stack.js').stackPage(P.presetSetup(k.preset), k.look.fi.input.parts.reduce((a, p) => a + p.share, 0)) : P.presetSetup(k.preset);
  const lay = P.setupLayout(setup, k.spec.width / k.spec.height);
  k.lay = lay;
  k.tz = T.tikzFile(k.spec, lay, { stem: 'f', title: k.name, ...opts });
  k.dir = dirOf(k.name);
  mkdirSync(k.dir, { recursive: true });
  writeFileSync(join(k.dir, 'f.tex'), k.tz.tex);
  for (const d of k.tz.dat) writeFileSync(join(k.dir, d.name), d.text);
}
for (const k of cases) write(k);
{
  // E7a: the Export tab's TikZ file has the drawn files' page and draws the three notes.
  const k = cases.find((q) => q.tab);
  const lay = Fg0.figureLayout(P.presetSetup(k.preset), k.tab);
  const noteLines = (k.tz.tex.match(/^% Note \d+: /gm) ?? []).length;
  ok(Math.abs(k.tz.widthPt - lay.widthPt) < 1e-6 && Math.abs(k.tz.heightPt - lay.heightPt) < 1e-6 && noteLines === 3 && k.tz.tex.includes('code 20: '),
    `${k.name}: page ${k.tz.widthPt} × ${k.tz.heightPt} pt against the drawn ${lay.widthPt} × ${lay.heightPt}; ${noteLines} notes`);
  console.log(`  E7a: ${k.name} at the drawn ${lay.widthPt} × ${lay.heightPt} pt with its 3 notes (compiled below)`);
}
const largest = cases.reduce((a, b) => (b.tz.rows > a.tz.rows ? b : a));
const datCase = { ...largest, name: `${largest.name.split('@')[0]}-dat@${largest.preset}`, dat: true };
write(datCase, { inlineLimit: 0 });
cases.push(datCase);
ok(datCase.tz.dat.length > 0, `${datCase.name}: no .dat files written`);
console.log(`tikz figures (E4a): ${cases.length} documents (${new Set(cases.map((k) => k.golden?.name ?? k.look?.golden ?? k.name.split('@')[0])).size} chart kinds), the largest ${largest.name} with ${largest.tz.rows} rows`);

// K18c (BL496): every corner text and point's label the writer placed (TikzFile.placed, its estimated box in panel
// fractions) lies inside its panel and crosses no data line, point, error bar or bar of the spec (tested here apart
// from the writer's own search), or is on a backing because no place was free.
{
  const frac = (p) => (x, y) => [
    p.xLog ? (Math.log10(x) - Math.log10(p.xLim[0])) / (Math.log10(p.xLim[1]) - Math.log10(p.xLim[0])) : (x - p.xLim[0]) / (p.xLim[1] - p.xLim[0]),
    p.yLog ? (Math.log10(y) - Math.log10(p.yLim[0])) / (Math.log10(p.yLim[1]) - Math.log10(p.yLim[0])) : (y - p.yLim[0]) / (p.yLim[1] - p.yLim[0]),
  ];
  // A segment against a box by sampling it every 1/400 of the panel (the ends included).
  const crosses = ([ax, ay], [bx, by], r) => {
    if (![ax, ay, bx, by].every(Number.isFinite)) return false;
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 400));
    for (let i = 0; i <= n; i++) {
      const x = ax + ((bx - ax) * i) / n;
      const y = ay + ((by - ay) * i) / n;
      if (x > r[0] && x < r[2] && y > r[1] && y < r[3]) return true;
    }
    return false;
  };
  const onData = (p, r) => {
    const F = frac(p);
    for (const s of p.series) {
      if (s.kind === 'line') {
        const br = new Set(s.breaks ?? []);
        for (let i = 0; i < s.x.length; i++) {
          const j = i > 0 && !br.has(i) ? i - 1 : i;
          if (crosses(F(s.x[j], s.y[j]), F(s.x[i], s.y[i]), r)) return `${s.id} near ${s.x[i]}`;
        }
      } else if (s.kind === 'points') {
        for (let i = 0; i < s.x.length; i++) if (crosses(F(s.x[i], s.y[i]), F(s.x[i], s.y[i]), r)) return `${s.id} point ${s.x[i]}`;
      } else if (s.kind === 'errorbar') {
        for (let i = 0; i < s.x.length; i++) if (crosses(F(s.x[i], s.y[i] - s.err[i]), F(s.x[i], s.y[i] + s.err[i]), r)) return `${s.id} bar ${s.x[i]}`;
      } else if (s.kind === 'bars') {
        for (let i = 0; i < s.x.length; i++) {
          const x0 = s.align === 'center' ? s.x[i] - s.width / 2 : s.x[i];
          const [a, b] = [F(x0, p.yLog ? p.yLim[0] : 0), F(x0 + s.width, s.height[i])];
          if (Math.min(a[0], b[0]) < r[2] && Math.max(a[0], b[0]) > r[0] && Math.min(a[1], b[1]) < r[3] && Math.max(a[1], b[1]) > r[1]) return `${s.id} bar ${s.x[i]}`;
        }
      }
    }
    return null;
  };
  let placed = 0;
  let backed = 0;
  let dropped = 0;
  let overs = 0;
  let guided = 0;
  for (const k of cases) for (const t of k.tz.placed) {
    placed++;
    if (t.backed) { backed++; continue; }
    if (t.dropped) {
      dropped++;
      ok(!!k.spec.legend && k.spec.panels.some((p) => p.series.some((s) => s.label === t.text)), `${k.name}: "${t.text}" left out, but the legend does not name it`);
      continue;
    }
    const p = k.spec.panels.find((q) => q.id === t.panel);
    const r = t.rect;
    // K28 (BL820): the ADC's line name clear of the guide lines too, or over the panel's top edge (`over`).
    const over = p.series.find((s) => s.id === t.id)?.over;
    if (over) {
      const [a, b] = p.yLim;
      const line = p.series.filter((s) => s.kind === 'hline').flatMap((s) => s.y).find((v) => (v - a) / (b - a) > r[1] && (v - a) / (b - a) < r[3]);
      ok(line === undefined || r[1] >= 1, `${k.name}: the text "${t.text}" ${r.map((v) => v.toFixed(3))} sits on the line at ${line}`);
      if (r[1] >= 1) { overs++; continue; }
      guided++;
    }
    ok(r[0] >= -1e-9 && r[1] >= -1e-9 && r[2] <= 1 + 1e-9 && r[3] <= 1 + 1e-9, `${k.name}: the text "${t.text}" ${r.map((v) => v.toFixed(3))} runs out of its panel`);
    const hit = onData(p, r);
    ok(!hit, `${k.name}: the text "${t.text}" ${r.map((v) => v.toFixed(3))} sits on ${hit}`);
  }
  console.log(`  K28 (BL820): ${guided} line names in a corner clear of the guide lines, ${overs} over their panel`);
  ok(guided > 0 && overs > 0, 'K28: no line name in a corner, or none over its panel');
  // The Allan chart's minimum label: never on a backing (free of data, or left out for the legend's same words).
  const allan = cases.filter((k) => k.name.startsWith('allan-'));
  ok(allan.length > 0 && allan.every((k) => k.tz.placed.some((t) => k.spec.panels[0].series.some((s) => s.id === t.id && s.around === 'sides') && !t.backed)), `an Allan chart's minimum label is on a backing`);
  console.log(`  K18c: ${placed} corner texts and point labels placed, ${placed - backed - dropped} clear of the data, ${backed} on a backing (no free place), ${dropped} left out (the legend names them)`);
}

/** A table after `from` in the .tex: its header and rows (from the .dat file when it names one). */
function readTable(k, tex, from) {
  const i = tex.indexOf('table[', from);
  if (i < 0) return null;
  const open = tex.indexOf('{', tex.indexOf(']', i) + 1);
  const end = tex.indexOf('}', open);
  const inner = tex.slice(open + 1, end).trim();
  const text = inner.endsWith('.dat') ? readFileSync(join(k.dir, inner), 'utf8') : inner;
  const lines = (inner.endsWith('.dat') ? text.split('\n') : text.split('\\\\')).map((l) => l.trim()).filter(Boolean);
  const head = lines[0].split(/\s+/);
  const rows = lines.slice(1).map((l) => l.split(/\s+/).map((v) => (v === 'nan' ? NaN : v === 'inf' ? Infinity : v === '-inf' ? -Infinity : Number(v))));
  return Object.fromEntries(head.map((h, j) => [h, rows.map((r) => r[j])]));
}

/** What the spec says each table holds (derived here, apart from the writer). */
function expected(s) {
  const withBreaks = (cols) => {
    const br = new Set(s.breaks ?? []);
    const out = cols.map(() => []);
    for (let i = 0; i < cols[0].length; i++) {
      if (i > 0 && br.has(i)) out.forEach((o) => o.push(NaN));
      out.forEach((o, j) => o.push(cols[j][i]));
    }
    return out;
  };
  switch (s.kind) {
    case 'line': { const [x, y] = withBreaks([s.x, s.y]); return { x, y }; }
    case 'points': return { x: s.x, y: s.y };
    case 'step': return { edge: s.edges, y: s.edges.map((_, i) => s.y[Math.min(i, s.y.length - 1)]) };
    case 'bars': return { x: s.x, height: s.height };
    case 'errorbar': return { x: s.x, y: s.y, err: s.err };
    case 'band':
    case 'fill': {
      const lo = s.kind === 'band' ? s.y.map((v, i) => v - s.err[i]) : s.lo;
      const hi = s.kind === 'band' ? s.y.map((v, i) => v + s.err[i]) : s.hi;
      const br = new Set(s.kind === 'band' ? (s.breaks ?? []) : []);
      const x = [];
      const y = [];
      let piece = [];
      const flush = () => {
        if (!piece.length) return;
        if (x.length) { x.push(NaN); y.push(NaN); }
        for (const i of piece) { x.push(s.x[i]); y.push(hi[i]); }
        for (const i of [...piece].reverse()) { x.push(s.x[i]); y.push(lo[i]); }
        piece = [];
      };
      for (let i = 0; i < s.x.length; i++) {
        if (![s.x[i], lo[i], hi[i]].every(Number.isFinite)) { flush(); continue; }
        if (br.has(i)) flush();
        piece.push(i);
      }
      flush();
      return { x, y };
    }
    default: return null;
  }
}

/** The `axis cs` points the spec's guides and data texts are drawn at. */
function expectedPoints(s, p) {
  const [x0, x1] = p.xLim;
  const [y0, y1] = p.yLim;
  switch (s.kind) {
    case 'hline': return s.y.flatMap((v) => [[x0, v], [x1, v]]);
    case 'vline': return s.x.flatMap((v) => [[v, y0], [v, y1]]);
    case 'vspan': {
      // K18b (BL455): a span over part of the height at its fractions of the (linear or log) y range.
      const at = (f) => (p.yLog ? 10 ** (Math.log10(y0) + f * (Math.log10(y1) - Math.log10(y0))) : y0 + f * (y1 - y0));
      const [a0, a1] = s.yAxes ? [at(s.yAxes[0]), at(s.yAxes[1])] : [y0, y1];
      return s.x0.flatMap((a, i) => [[a, a0], [s.x1[i], a1]]);
    }
    case 'hspan': return s.y0.flatMap((a, i) => [[x0, a], [x1, s.y1[i]]]);
    case 'text': return s.frame === 'data' ? [[s.x, s.y]] : null;
    default: return null;
  }
}

const tally = { tables: 0, values: 0, points: 0, cells: 0 };
for (const k of cases) {
  const tex = k.tz.tex;
  if (k.hostile) {
    ok(!tex.includes('\\input{') && !tex.includes('\\write18') && tex.split('\\end{document}').length === 2, `${k.name}: a hostile name reached the .tex as TeX code`);
    ok(!tex.includes('^^5c'), `${k.name}: ^^ reached the .tex`);
  }
  for (const p of k.spec.panels) for (const s of p.series) {
    const mark = tex.indexOf(` [${s.id}]\n`);
    if (!ok(mark >= 0, `${k.name}: no comment for series ${s.id} (${s.kind})`)) continue;
    const want = expected(s);
    if (want) {
      const got = readTable(k, tex, mark);
      if (!ok(!!got, `${k.name} ${s.id}: no table`)) continue;
      tally.tables++;
      for (const [col, arr] of Object.entries(want)) {
        const g = got[col];
        if (!ok(g && g.length === arr.length, `${k.name} ${s.id} (${s.kind}) ${col}: ${g?.length} values, the spec ${arr.length}`)) continue;
        const bad = arr.findIndex((v, i) => !close(g[i], v));
        ok(bad < 0, `${k.name} ${s.id} (${s.kind}) ${col}[${bad}]: ${g[bad]}, the spec ${arr[bad]}`);
        tally.values += arr.length;
      }
      continue;
    }
    if (s.kind === 'mesh') {
      const got = readTable(k, tex, mark);
      const n = s.rows.length;
      const idx = new Map(s.x.map((x, i) => [x, i]));
      let finite = 0;
      let bad = 0;
      got.value.forEach((v, j) => {
        const r = n - (got.y[j] + 0.5);
        const i = idx.get(got.x[j]);
        const w = i === undefined ? NaN : s.rows[r][i];
        if (!close(v, w)) bad++;
        if (Number.isFinite(v)) finite++;
      });
      const wantFinite = s.rows.reduce((a, row) => a + row.filter(Number.isFinite).length, 0);
      ok(bad === 0 && finite === wantFinite, `${k.name} ${s.id} (mesh): ${bad} cells differ, ${finite} of ${wantFinite} cells written`);
      tally.cells += finite;
      continue;
    }
    // A clock axis is drawn in seconds from the origin its panel's comment names.
    const om = /\[origin=(\d+)\]/.exec(tex.slice(tex.lastIndexOf('\\begin{axis}', mark), mark));
    const pts = expectedPoints(s, p)?.map(([x, y]) => [om ? (x - Number(om[1])) / 1000 : x, y]);
    if (!pts) continue;
    const next = tex.slice(mark + 1).search(/\n% |\n\\end\{axis\}/);
    const block = tex.slice(mark, mark + 1 + next);
    // K18c: a label left out (no free place; the legend names its point) is a comment only.
    if (s.kind === 'text' && s.drop && tex.startsWith('% Left out:', tex.indexOf('\n', mark) + 1)) continue;
    const got = [...block.matchAll(/(?<!rel )axis cs:([^,]+),([^)}]+)/g)].map((m) => [Number(m[1] === 'nan' ? NaN : m[1]), Number(m[2] === 'nan' ? NaN : m[2])]);
    const same = got.length === pts.length && pts.every((q, i) => close(got[i][0], q[0]) && close(got[i][1], q[1]));
    ok(same, `${k.name} ${s.id} (${s.kind}): its points ${JSON.stringify(got.slice(0, 4))} differ from the spec ${JSON.stringify(pts.slice(0, 4))}`);
    tally.points += pts.length;
  }
}
console.log(`  read back: ${tally.tables} tables with ${tally.values} values, ${tally.cells} map cells and ${tally.points} guide and text points equal the spec`);

// ── 2. Compile ────────────────────────────────────────────────────────────────────────────────────────────────────
function findTex() {
  const exe = process.platform === 'win32' ? '.exe' : '';
  const years = existsSync('C:\\texlive') ? readdirSync('C:\\texlive').filter((d) => /^\d{4}$/.test(d)).sort().reverse() : [];
  const dirs = [process.env.TEXBIN, ...(process.env.PATH ?? '').split(delimiter), ...years.map((y) => `C:\\texlive\\${y}\\bin\\windows`)].filter(Boolean);
  for (const d of dirs) if (existsSync(join(d, `pdflatex${exe}`))) return join(d, `pdflatex${exe}`);
  return null;
}
function exec(cmd, args, cwd, timeout = 180_000) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, stdio: ['ignore', 'ignore', 'ignore'], windowsHide: true });
    const timer = setTimeout(() => { child.kill(); resolve(-1); }, timeout);
    child.on('close', (code) => { clearTimeout(timer); resolve(code); });
    child.on('error', () => { clearTimeout(timer); resolve(-1); });
  });
}
function mediaBox(pdf) {
  const find = (s) => { const m = /\/MediaBox\s*\[\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*\]/.exec(s); return m ? m.slice(1).map(Number) : null; };
  const raw = pdf.toString('latin1');
  let box = find(raw);
  if (box) return box;
  for (const m of raw.matchAll(/stream\r?\n/g)) {
    const start = m.index + m[0].length;
    try { box = find(inflateSync(pdf.subarray(start, raw.indexOf('endstream', start))).toString('latin1')); } catch { continue; }
    if (box) return box;
  }
  return null;
}

const pdflatex = findTex();
if (!pdflatex) {
  console.log('  NOTE no pdflatex on PATH or in C:\\texlive: the compile checks and the contact sheet are skipped');
  finish();
}
const t0 = performance.now();
await pool(cases.map((k) => async () => { k.code = await exec(pdflatex, ['-halt-on-error', '-interaction=nonstopmode', '-no-shell-escape', 'f.tex'], k.dir); }), Math.max(2, Math.min(6, cpus().length - 1)));
let worst = 0;
for (const k of cases) {
  const log = existsSync(join(k.dir, 'f.log')) ? readFileSync(join(k.dir, 'f.log'), 'latin1') : '';
  const pdf = existsSync(join(k.dir, 'f.pdf')) ? readFileSync(join(k.dir, 'f.pdf')) : null;
  const bad = [];
  if (k.code !== 0 || !pdf) bad.push(`exit ${k.code}: ${(/^!.*$/m.exec(log) ?? [''])[0]}`);
  if (/Overfull \\[hv]box/.test(log)) bad.push(/Overfull \\[hv]box.*$/m.exec(log)[0]);
  if (/Missing character/.test(log)) bad.push(/Missing character.*$/m.exec(log)[0]);
  if (pdf) {
    const box = mediaBox(pdf);
    if (!box) bad.push('no MediaBox');
    else {
      const off = Math.max(Math.abs(box[2] - box[0] - k.tz.widthPt), Math.abs(box[3] - box[1] - k.tz.heightPt));
      worst = Math.max(worst, off);
      if (off > 0.5) bad.push(`MediaBox ${(box[2] - box[0]).toFixed(2)} x ${(box[3] - box[1]).toFixed(2)} pt, the preset ${k.tz.widthPt.toFixed(2)} x ${k.tz.heightPt.toFixed(2)}`);
    }
    k.pdf = pdf;
  }
  ok(bad.length === 0, `compile ${k.name}: ${bad.join('; ')}`);
}
console.log(`  compiled: ${cases.length} documents with pdflatex in ${((performance.now() - t0) / 1000).toFixed(1)} s (${datCase.name} with ${datCase.tz.dat.length} .dat files), MediaBox within ${worst.toFixed(3)} pt of the preset`);

await batchTex();
await theoryTex();

// ── 3. Contact sheets ─────────────────────────────────────────────────────────────────────────────────────────────
await sheets();
finish();

async function sheets() {
  let canvasLib;
  let pdfjs;
  try {
    canvasLib = require(join(root, 'node_modules', '@napi-rs', 'canvas'));
    pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  } catch (e) {
    console.log(`  NOTE no @napi-rs/canvas or pdf.js (${String(e).slice(0, 80)}): no contact sheet`);
    return;
  }
  const { createCanvas, loadImage } = canvasLib;
  const measure = (t, f) => String(t).length * 0.55 * Number((/([\d.]+)px/.exec(f) ?? [0, 10])[1]);
  const rows = cases.filter((k) => k.pdf && (k.look || k.hostile || k.preset !== 'screen'));
  // E4d: a golden case is drawn as the Export tab draws it at the preset with the Default look (no look fields).
  const Lk = lib('components/Inl/export/look.js');
  const Fg = lib('lib/inl/export/figures.js');
  const drawnAt = (k) => {
    const plain = Lk.withFrame(k.golden.input(), { pick: null, hover: null });
    const look = { palette: 'analyser', grid: 'auto', frame: 'auto', ticks: 'auto', markerScale: 1, legend: { place: 'auto', columns: 1, frame: true }, background: 'white' };
    const figure = { id: 'f1', name: k.golden.name, kind: 'inl', source: { kind: 'dac', id: 'A', name: 'A', sha256: null }, options: {}, code: null, view: { panels: {} }, looks: {}, notes: [], title: '', labels: {}, legend: null, size: null, inBatch: true };
    const base = Lk.lookInput(plain, figure, look);
    const own = { width: plain.input.width, height: plain.input.height };
    const lay = Fg.figureLayout(P.presetSetup(k.preset), own);
    return Fg.figureList({ size: own, build: (th, sz) => Lk.lookChart(base, sz.width, sz.height, (t) => measure(t, '10px')).list }, base.input.theme, lay);
  };
  const W = 1000;
  const half = W / 2 - 6;
  const pngs = [];
  for (let s = 0; s < rows.length; s += 8) {
    const items = [];
    for (const k of rows.slice(s, s + 8)) {
      const list = k.list ? k.list() : k.look ? k.look.draw(null, measure).list : k.hostile ? k.golden.build().list : drawnAt(k);
      const drawn = await loadImage(Buffer.from(Sv.displayListSvg(list, { measure, idPrefix: 'c' })));
      const task = pdfjs.getDocument({ data: new Uint8Array(k.pdf), disableFontFace: true, verbosity: 0, isEvalSupported: false });
      const doc = await task.promise;
      const page = await doc.getPage(1);
      const vp0 = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: half / vp0.width });
      const cv = createCanvas(Math.ceil(vp.width), Math.ceil(vp.height));
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, cv.width, cv.height);
      await page.render({ canvas: cv, canvasContext: ctx, viewport: vp }).promise;
      await task.destroy();
      const dh = (drawn.height * half) / drawn.width;
      items.push({ name: k.name, drawn, dh, tikz: cv, th: cv.height });
    }
    const H = items.reduce((a, it) => a + 18 + Math.max(it.dh, it.th) + 8, 0);
    const sheet = createCanvas(W, Math.ceil(H));
    const g = sheet.getContext('2d');
    g.fillStyle = '#e8e8e8';
    g.fillRect(0, 0, W, sheet.height);
    let y = 0;
    for (const it of items) {
      g.fillStyle = '#000';
      g.font = '13px sans-serif';
      g.fillText(`${it.name}: drawn (left), TikZ PDF (right)`, 4, y + 13);
      y += 18;
      g.drawImage(it.drawn, 4, y, half, it.dh);
      g.drawImage(it.tikz, W / 2 + 2, y);
      y += Math.max(it.dh, it.th) + 8;
    }
    const file = join(outDir, `sheet-${pngs.length + 1}.png`);
    writeFileSync(file, await sheet.encode('png'));
    pngs.push(file);
  }
  console.log(`  contact sheets: ${pngs.length} in out/tex/ (sheet-1.png … sheet-${pngs.length}.png, ${rows.length} figures)`);
}

function finish() {
  rmSync(build, { recursive: true, force: true });
  const failures = failureCount();
  console.log(failures ? `\n${failures} tikz figure check(s) failed` : '\nall tikz figure checks passed');
  process.exit(failures ? 1 : 0);
}

/**
 * K26b (BL896): the theory's figures as TikZ shapes (theoryCode.ts, theoryCases.ts: the 21 at IEEE one column and four
 * with the Export tab's look) compile with pdflatex, with no missing character or overfull box, on the drawn page
 * (MediaBox within 0.5 pt), and (with pdftotext on PATH) the page's text has every word of the drawn list's ASCII words.
 */
async function theoryTex() {
  const Tc = lib('lib/inl/export/theoryCases.js');
  const cs = Tc.theoryCases().map((c) => ({ c, dir: join(outDir, 'theory', c.name.replace(/[^\w@.-]+/g, '_')) }));
  for (const k of cs) {
    mkdirSync(k.dir, { recursive: true });
    writeFileSync(join(k.dir, 'f.tex'), k.c.tikz);
  }
  const t0 = performance.now();
  await pool(cs.map((k) => async () => { k.code = await exec(pdflatex, ['-halt-on-error', '-interaction=nonstopmode', '-no-shell-escape', 'f.tex'], k.dir); }), Math.max(2, Math.min(6, cpus().length - 1)));
  const toText = spawnSync('pdftotext', ['-v'], { encoding: 'utf8' }).error ? null : 'pdftotext';
  let words = 0;
  let worstBox = 0;
  for (const k of cs) {
    const log = existsSync(join(k.dir, 'f.log')) ? readFileSync(join(k.dir, 'f.log'), 'latin1') : '';
    const pdf = existsSync(join(k.dir, 'f.pdf')) ? readFileSync(join(k.dir, 'f.pdf')) : null;
    const bad = [];
    if (k.code !== 0 || !pdf) bad.push(`exit ${k.code}: ${(/^!.*$/m.exec(log) ?? [''])[0]}`);
    if (/Overfull \\[hv]box/.test(log)) bad.push(/Overfull \\[hv]box.*$/m.exec(log)[0]);
    if (/Missing character/.test(log)) bad.push(/Missing character.*$/m.exec(log)[0]);
    if (pdf) {
      const box = mediaBox(pdf);
      const off = box ? Math.max(Math.abs(box[2] - box[0] - k.c.lay.widthPt), Math.abs(box[3] - box[1] - k.c.lay.heightPt)) : Infinity;
      worstBox = Math.max(worstBox, off);
      if (off > 0.5) bad.push(`MediaBox ${box}, the page ${k.c.lay.widthPt} x ${k.c.lay.heightPt}`);
      if (toText) {
        const r = spawnSync(toText, ['-raw', 'f.pdf', '-'], { cwd: k.dir, encoding: 'utf8' });
        const got = (r.stdout ?? '').replace(/\s+/g, ' ');
        const want = [...new Set(Tc.theoryCases().find((q) => q.name === k.c.name).list.items.length ? textsOf(k.c.list).flatMap((s) => s.match(/[A-Za-z]{4,}/g) ?? []) : [])];
        const miss = want.filter((w) => !got.includes(w));
        if (miss.length) bad.push(`words not in the PDF's text: ${miss.slice(0, 5).join(', ')}`);
        words += want.length - miss.length;
      }
    }
    ok(bad.length === 0, `theory ${k.c.name}: ${bad.join('; ')}`);
  }
  console.log(`  K26b: ${cs.length} theory figures as TikZ shapes (${cs.filter((k) => k.c.look.palette).length} with the look) compiled in ${((performance.now() - t0) / 1000).toFixed(1)} s, MediaBox within ${worstBox.toFixed(3)} pt${toText ? `, ${words} words read back` : ' (no pdftotext: words not read back)'}`);
}
function textsOf(list) {
  const out = [];
  const walk = (xs) => { for (const it of xs) { if (it.k === 'clip') walk(it.items); else if (it.k === 'text') out.push(it.text); } };
  walk(list.items);
  return out;
}

/** E4b: figures.tex of an unpacked batch compiles to a page per figure. */
async function batchTex() {
  const dir = join(outDir, 'batch');
  const names = ['inl-owner-all', 'dnl-owner-carries', 'transfer-owner', 'compare-runs-overlay', 'adc-hist-sine', 'overview-logs', 'compare-pair-side', 'inl-owner-all'];
  const { paths } = await unpackedBatch(lib, { names, preset: 'ieee-single', formats: ['tikz'], embedPoints: 300, dir });
  const texs = paths.filter((p) => p.startsWith('tikz/') && p.endsWith('.tex'));
  const dats = paths.filter((p) => p.endsWith('.dat'));
  ok(texs.length === names.length && dats.length > 0 && paths.includes('figures.tex'), `batch: ${texs.length} .tex, ${dats.length} .dat, ${paths.join(', ').slice(0, 200)}`);
  const t0 = performance.now();
  const code = await exec(pdflatex, ['-halt-on-error', '-interaction=nonstopmode', '-no-shell-escape', 'figures.tex'], dir, 300_000);
  const log = existsSync(join(dir, 'figures.log')) ? readFileSync(join(dir, 'figures.log'), 'latin1') : '';
  const pages = Number((/Output written on figures\.pdf \((\d+) pages?/.exec(log) ?? [])[1] ?? 0);
  ok(code === 0 && pages === names.length, `batch figures.tex: exit ${code}, ${pages} pages: ${(/^!.*$/m.exec(log) ?? [''])[0]}`);
  ok(!/Missing character/.test(log), `batch figures.tex: ${(/Missing character.*$/m.exec(log) ?? [''])[0]}`);
  console.log(`  E4b batch: figures.tex with ${texs.length} figures (${dats.length} .dat tables in tikz/) compiled to ${pages} pages in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}
