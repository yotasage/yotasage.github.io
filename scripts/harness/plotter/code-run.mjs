// The code exports run for real (E2c): every render fixture (lib/plotter/render/renderFixtures.ts), some again with
// every overlay item (A/B shown, Y1/Y2, an extra cursor, a marker, a text box, an arrow, a span and a reference line),
// is exported as a matplotlib script with its CSV beside it (as the ZIP bundle has them) and as a TikZ document. The
// script runs with Python (matplotlib's Agg backend; `-E -P`: no environment variables, no script folder on the path;
// matplotlib may be installed in the user's site packages, which `-I` would hide) and must write figure.png; the TikZ
// compiles with `pdflatex -no-shell-escape -halt-on-error`. Each is skipped with a note where Python with matplotlib
// and pandas, or pdflatex with pgfplots, is missing. Writes out/code-run/<case>/ (plotter_data.csv, figure.py,
// figure.png, figure.tex, figure.pdf, figure.log). The case `line+edge-callouts` (BL714) has three markers whose labels
// were never moved: one with room, one at the right edge of the plot and one under its top. Its boxes are read from a
// compile of a copy of the TikZ that prints each node's corners, its pin and the axis's corners, and from a run of the
// script that prints each callout's box patch and its axes: every box lies inside its plot, the one at the edge with
// its right edge 10 units left of its pin (the page's flip), the one under the top 4 units under it. The cases `family-…` (BL235) are families of runs. Run: `npx tsx code-run.mjs [case-name-filter]`.
// Python: PLOTTER_PYTHON, else C:\Python314\python.exe, else python3/python on PATH. pdflatex: PLOTTER_PDFLATEX, else
// pdflatex on PATH, else C:\texlive\2026\bin\windows\pdflatex.exe.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cpus } from 'node:os';
import * as importedCode from '../../../lib/plotter/exportCode.ts';
import * as importedExporters from '../../../lib/plotter/exporters.ts';
import * as importedFixtures from '../../../lib/plotter/render/renderFixtures.ts';
import * as importedTraceData from '../../../lib/plotter/traceData.ts';
import * as importedTimeAxis from '../../../lib/plotter/data/timeAxis.ts';
import * as importedSweep from '../../../lib/plotter/sweep.ts';
import * as importedSweepCache from '../../../lib/plotter/sweepCache.ts';
import { expect, HERE, note, printSummary, section, skip } from './lib.mjs';

const unwrap = (m) => m.default ?? m;
const code = unwrap(importedCode);
const exporters = unwrap(importedExporters);
const { renderFixtures } = unwrap(importedFixtures);
const [traceData, timeAxis, sweep, sweepCache] = [importedTraceData, importedTimeAxis, importedSweep, importedSweepCache].map(unwrap);
const OUT_DIR = join(HERE, 'out', 'code-run');
const FILTER = process.argv[2] ?? '';
const t0 = performance.now();

function findPython() {
  const cands = [process.env.PLOTTER_PYTHON, 'C:\\Python314\\python.exe', 'python3', 'python'].filter(Boolean);
  for (const cmd of cands) {
    if (/[\\/]/.test(cmd) && !existsSync(cmd)) continue;
    const r = spawnSync(cmd, ['-E', '-P', '-c', 'import matplotlib, pandas, numpy; print(matplotlib.__version__)'], { encoding: 'utf8', timeout: 60_000, windowsHide: true });
    if (r.status === 0) return { cmd, version: r.stdout.trim() };
  }
  return null;
}

function findPdflatex() {
  const cands = [process.env.PLOTTER_PDFLATEX, 'pdflatex', 'C:\\texlive\\2026\\bin\\windows\\pdflatex.exe'].filter(Boolean);
  for (const cmd of cands) {
    if (/[\\/]/.test(cmd) && !existsSync(cmd)) continue;
    const r = spawnSync(cmd, ['--version'], { encoding: 'utf8', timeout: 30_000, windowsHide: true });
    if (r.status === 0) {
      const kp = spawnSync(cmd.replace(/pdflatex(\.exe)?$/i, 'kpsewhich$1'), ['pgfplots.sty'], { encoding: 'utf8', timeout: 30_000, windowsHide: true });
      return { cmd, pgfplots: kp.status === 0 && kp.stdout.trim() !== '' };
    }
  }
  return null;
}

/** The figure with every overlay item, at places along the first analog trace. */
function withOverlay(c) {
  const tr = c.traces.find((t) => t.config.visible && t.kind !== 'digital') ?? c.traces[0];
  const xs = tr.x;
  const ys = tr.y;
  const at = (f) => xs[0] + (xs[xs.length - 1] - xs[0]) * f;
  const yAt = (f) => ys[Math.round((ys.length - 1) * f)];
  const sub = tr.config.subplot ?? 0;
  return {
    ...c,
    name: `${c.name}+overlay`,
    figure: {
      ...c.figure,
      exportShowCursors: true,
      markers: [{ id: 'm1', x: at(0.3), y: yAt(0.3), traceId: tr.config.id, label: 'Peak "1" $x$', color: '#dc2626', subplot: sub, yAxis: 'left' }],
      annotations: [
        { id: 't1', kind: 'textbox', x: at(0.45), y: yAt(0.45), text: 'Text box & 50 %\nsecond line \\ {x}', color: '#2563eb', bgColor: '#fef3c7', textAlign: 'center', padding: 10, borderWidth: 2, subplot: sub, yAxis: 'left' },
        { id: 'a1', kind: 'arrow', x: at(0.62), y: yAt(0.62), x2: at(0.72), y2: yAt(0.72), text: 'Arrow µs Ω', color: '#059669', subplot: sub, yAxis: 'left' },
      ],
      spans: [...(c.figure.spans ?? []), { id: 'sp1', orientation: 'v', min: at(0.05), max: at(0.12), label: 'Span #1', color: '#10b981', opacity: 0.2, subplot: sub }],
      refLines: [...(c.figure.refLines ?? []), { id: 'r1', orientation: 'h', value: yAt(0.5), label: 'Ref_{1} ~ ^', color: '#64748b', subplot: sub, yAxis: 'left' }],
    },
    cursors: { ...c.cursors, enabled: true, a: at(0.2), b: at(0.8), yEnabled: true, snapMode: 'selected', extraCursors: [{ id: 'c3', orientation: 'v', value: at(0.55), label: 'C3', color: '#0891b2' }, { id: 'h3', orientation: 'h', value: yAt(0.4), label: 'H3', color: '#be185d', subplot: sub }] },
  };
}

/** BL714: markers whose labels were never moved, with room, at the plot's right edge and just under its top. */
function edgeCallouts(c) {
  const tr = c.traces.find((t) => t.config.visible && t.kind !== 'digital') ?? c.traces[0];
  const at = (f) => Math.round((tr.x.length - 1) * f);
  let top = 0;
  for (let i = 1; i < tr.y.length; i++) if (tr.y[i] > tr.y[top]) top = i;
  const marker = (label, i) => ({ id: label, x: tr.x[i], y: tr.y[i], traceId: tr.config.id, label, color: '#dc2626', subplot: tr.config.subplot ?? 0, yAxis: 'left' });
  return { ...c, name: `${c.name}+edge-callouts`, callouts: ['Home', 'Edge', 'Top'], figure: { ...c.figure, yLeftLim: [Math.min(...tr.y), tr.y[top]], markers: [marker('Home', at(0.3)), marker('Edge', at(0.985)), marker('Top', top)] } };
}

/**
 * BL235: families of runs (RC charging, one run per resistor), each run drawn on its own: four runs with the envelope
 * band on, 200 runs of 1500 samples with a ripple (the TikZ's caps against pdflatex's memory, a ramp as colour scale) and a
 * family beside a trace on another X that comes first in the data file. BL752, BL754: that trace after the family, its
 * histogram, the areas between runs and a trace, and the X-Y view.
 */
function families(base) {
  const family = (rs, per, ripple = 0) => {
    const x = new Float64Array(rs.length * per);
    const y = new Float64Array(rs.length * per);
    const runs = rs.map((r, k) => {
      for (let i = 0; i < per; i++) {
        const t = 4e-3 * (i / (per - 1)) ** (1 + (k % 5) * 0.02);
        x[k * per + i] = t;
        y[k * per + i] = 1 - Math.exp(-t / (r * 1e-7)) + ripple * Math.sin(t * 2e4);
      }
      return { start: k * per, count: per, label: `r=${r}`, values: [r] };
    });
    const tr = traceData.makeTrace({ ...base.traces[0].config, id: 'fam', label: 'V(out)', unit: 'V', visible: true, yAxis: 'left', subplot: 0, sweepView: { envelope: true } }, timeAxis.detectTimeAxis(x), y, { xOffset: 0, gain: 1, offset: 0 }, 'analog', undefined, 'fam', { params: ['r'], runs, from: 'log' });
    const g = sweep.envelopeSl(tr.x, tr.y, runs, null);
    let s = g.next();
    while (!s.done) s = g.next();
    sweepCache.rememberEnvelope(tr, null, s.value);
    return tr;
  };
  const x = Float64Array.from({ length: 900 }, (_, i) => i * 5e-6);
  const other = traceData.makeTrace({ ...base.traces[0].config, id: 'other', label: 'Measured', color: '#0072b2', visible: true, yAxis: 'left', subplot: 0 }, timeAxis.detectTimeAxis(x), x.map((t) => 0.5 + 0.4 * Math.sin(3e3 * t)), { xOffset: 0, gain: 1, offset: 0 }, 'analog', undefined, 'other');
  const four = family([1000, 2000, 4700, 10000], 300);
  const figure = { ...base.figure, mode: 'line', subplotMode: 'single', subplotConfigs: {}, title: 'Family of runs', xLim: null, yLeftLim: null, yRightLim: null, spans: [], refLines: [], markers: [], annotations: [] };
  const c = (name, traces, over = {}) => ({ name, traces, figure: { ...figure, ...over }, cursors: base.cursors });
  const many = family(Array.from({ length: 200 }, (_, k) => 1000 + 50 * k), 1500, 0.1);
  const again = (tr, over, y = tr.values) => traceData.makeTrace({ ...tr.config, ...over }, tr.axis, y, tr.transform, 'analog', undefined, 'fam', tr.sweep);
  const filled = (tr) => again(tr, { fillBetweenTraceId: 'other' });
  const twin = again(four, { id: 'twin', label: 'V(out) squared', color: '#0072b2' }, Float64Array.from(four.values, (v) => v * v));
  return [c('family-envelope', [four]), c('family-200-runs', [many]), c('family-beside-trace', [other, four]),
    // BL752: the other trace on the family's X (its column, and its histogram from the plot's own counts).
    c('family-first', [four, other]), c('family-first-histogram', [four, other], { mode: 'histogram', histogram: { ...base.figure.histogram, traceId: 'other', moreTraceIds: ['fam'] } }),
    // BL754: the areas between each run and the other trace, and a curve per run in the X-Y view (200 runs too).
    c('family-fill', [filled(four), other]), c('family-fill-200-runs', [filled(many), other]), c('family-xy', [four, twin], { mode: 'xy', xyXTraceId: 'fam' }), c('family-xy-beside', [other, four, twin], { mode: 'xy', xyXTraceId: 'fam' })];
}

/** The Python that runs figure.py and prints each callout's box, its pin and its axes, in figure units (y down). */
const BOX_PY = `import json, runpy
import matplotlib
matplotlib.use("Agg")
ns = runpy.run_path("figure.py")
fig = ns["fig"]
fig.canvas.draw()
r = fig.canvas.get_renderer()
k = 100.0 / fig.dpi
out = []
for ax in fig.axes:
    a = ax.get_window_extent(r)
    for t in ax.texts:
        patch = t.get_bbox_patch()
        if patch is None or getattr(t, "arrow_patch", None) is None:
            continue
        b = patch.get_window_extent(r)
        px, py = ax.transData.transform(t.xy)
        out.append({"text": t.get_text(), "l": (b.x0 - px) * k, "r": (b.x1 - px) * k, "t": (py - b.y1) * k, "b": (py - b.y0) * k, "al": (a.x0 - px) * k, "ar": (a.x1 - px) * k, "at": (py - a.y1) * k, "ab": (py - a.y0) * k})
print("EXPBOX " + json.dumps(out))
`;

/** BL714: what is wrong with the measured callout boxes (from their pins, y down) of the edge-callouts case. */
function judgeCallouts(c, boxes) {
  const bad = [];
  for (const name of c.callouts) {
    const b = boxes.find((x) => x.text.startsWith(`${name} (`));
    if (!b) {
      bad.push(`${name}: no box read`);
      continue;
    }
    // One unit of slack: a TikZ node is its line width larger, matplotlib's box follows its font's line height.
    if (b.l < b.al - 1 || b.r > b.ar + 1 || b.t < b.at - 1 || b.b > b.ab + 1) bad.push(`${name}: box ${[b.l, b.t, b.r, b.b].map((v) => v.toFixed(1))} outside its plot ${[b.al, b.at, b.ar, b.ab].map((v) => v.toFixed(1))} (left, top, right, bottom from the pin)`);
    if (name === 'Home' && Math.abs(b.l - 10) > 1) bad.push(`Home: left edge ${b.l.toFixed(1)} from the pin, not 10`);
    if (name === 'Edge' && Math.abs(b.r + 10) > 1) bad.push(`Edge: right edge ${b.r.toFixed(1)} from the pin, not -10 (flipped to the left)`);
    if (name === 'Top' && Math.abs(b.t - (b.at + 4)) > 1) bad.push(`Top: top edge ${(b.t - b.at).toFixed(1)} under the plot's top, not 4`);
  }
  return bad;
}

function cases() {
  const out = [];
  for (const f of renderFixtures()) {
    const c = { name: f.name, traces: f.traces, figure: f.figure, cursors: f.cursors };
    out.push(c);
    if (f.name === 'line') out.push(edgeCallouts(c));
    if (['line', 'decoders', 'line-stacked-dual', 'fit-damped-sine-residuals', 'mini-fft-cursors', 'line-log'].includes(f.name)) out.push(withOverlay(c));
  }
  out.push(...families(out[0]));
  return out.filter((c) => c.name.includes(FILTER));
}

/** Runs a command in `cwd` with a time limit; resolves with its exit code and output. */
function run(cmd, args, cwd, env, timeoutMs) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { cwd, env, windowsHide: true });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    const timer = setTimeout(() => p.kill(), timeoutMs);
    p.on('close', (status) => {
      clearTimeout(timer);
      resolve({ status, out });
    });
    p.on('error', (e) => {
      clearTimeout(timer);
      resolve({ status: -1, out: String(e) });
    });
  });
}

async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]);
  }));
}

const py = findPython();
const tex = findPdflatex();
section('code-run');
if (!py) skip('matplotlib scripts run', 'no Python with matplotlib, pandas and numpy found (set PLOTTER_PYTHON)');
else note('Python', `${py.cmd}, matplotlib ${py.version}`);
if (!tex) skip('TikZ documents compile', 'no pdflatex found (set PLOTTER_PDFLATEX)');
else if (!tex.pgfplots) skip('TikZ documents compile', 'pdflatex has no pgfplots');

const list = cases();
mkdirSync(OUT_DIR, { recursive: true });
const sizes = { py: [], tex: [] };
const pyEnv = { ...process.env, MPLBACKEND: 'Agg' };
await pool(list, Math.max(2, Math.min(6, cpus().length - 1)), async (c) => {
  const dir = join(OUT_DIR, c.name.replace(/[^a-z0-9+_-]/gi, '_'));
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  let script;
  let doc;
  try {
    script = code.generateMatplotlibCode(c.traces, c.figure, c.cursors);
    doc = code.exportPlotTikz(c.traces, c.figure, c.cursors);
  } catch (e) {
    expect(`${c.name}: code generated`, [`threw ${e?.stack?.split('\n').slice(0, 3).join(' | ')}`]);
    return;
  }
  sizes.py.push(script.length);
  sizes.tex.push(doc.length);
  writeFileSync(join(dir, 'plotter_data.csv'), exporters.exportTracesDelimited(c.traces, ',', true));
  writeFileSync(join(dir, 'figure.py'), script);
  writeFileSync(join(dir, 'figure.tex'), doc);
  const jobs = [];
  if (py) {
    jobs.push((async () => {
      const r = await run(py.cmd, ['-E', '-P', 'figure.py'], dir, pyEnv, 300_000);
      const png = join(dir, 'figure.png');
      const ok = r.status === 0 && existsSync(png) && statSync(png).size > 1000;
      writeFileSync(join(dir, 'python.log'), r.out);
      expect(`${c.name}: matplotlib script runs and writes figure.png`, ok ? [] : [`exit ${r.status}: ${r.out.trim().split('\n').slice(-3).join(' | ')}`], `${(script.length / 1024).toFixed(1)} kB`);
      if (ok && c.callouts) {
        writeFileSync(join(dir, 'boxes.py'), BOX_PY);
        const b = await run(py.cmd, ['-E', '-P', 'boxes.py'], dir, pyEnv, 300_000);
        const m = /^EXPBOX (.*)$/m.exec(b.out);
        expect(`${c.name}: matplotlib callouts inside the plot, flipped and held as the page does (BL714)`, m ? judgeCallouts(c, JSON.parse(m[1])) : [`exit ${b.status}: ${b.out.trim().split('\n').slice(-2).join(' | ')}`]);
      }
    })());
  }
  if (tex?.pgfplots) {
    jobs.push((async () => {
      const r = await run(tex.cmd, ['-no-shell-escape', '-interaction=nonstopmode', '-halt-on-error', 'figure.tex'], dir, process.env, 300_000);
      const log = existsSync(join(dir, 'figure.log')) ? readFileSync(join(dir, 'figure.log'), 'latin1') : r.out;
      const err = /^! .*$/m.exec(log)?.[0];
      const ok = r.status === 0 && existsSync(join(dir, 'figure.pdf')) && !err;
      if (ok && c.callouts) {
        // A copy that prints, after each callout's leader, the node's corners, its pin and the axis's corners (pt).
        const texts = new Map([...doc.matchAll(/\((mk\d+)\) at \(axis cs:[^)]*\) \[[^\]]*\] \{(.*)\};$/gm)].map((m) => [m[1], m[2]]));
        const order = [];
        const probed = doc.replace('\\begin{document}', '\\usetikzlibrary{calc}\n\\begin{document}').replace(/^\\draw\[[^\]]*\] (\(axis cs:[^)]*\)) -- \((mk\d+)\);$/gm, (line, pin, node) => {
          order.push(texts.get(node) ?? '');
          return `${line}\n\\path let \\p1=(${node}.north west), \\p2=(${node}.south east), \\p3=${pin}, \\p4=(rel axis cs:0,1), \\p5=(rel axis cs:1,0) in \\pgfextra{\\typeout{EXPBOX \\x1 \\y1 \\x2 \\y2 \\x3 \\y3 \\x4 \\y4 \\x5 \\y5}};`;
        });
        writeFileSync(join(dir, 'probe.tex'), probed);
        const pr = await run(tex.cmd, ['-no-shell-escape', '-interaction=nonstopmode', '-halt-on-error', 'probe.tex'], dir, process.env, 300_000);
        const plog = existsSync(join(dir, 'probe.log')) ? readFileSync(join(dir, 'probe.log'), 'latin1') : pr.out;
        // The log breaks its lines at 79 characters: read without the line ends.
        const boxes = [...plog.replace(/\r?\n/g, '').matchAll(/EXPBOX ((?:[-\d.]+pt ?){10})/g)].map((m, i) => {
          const [x1, y1, x2, y2, x3, y3, x4, y4, x5, y5] = m[1].trim().split(' ').map((v) => parseFloat(v) / 0.75);
          return { text: order[i], l: x1 - x3, r: x2 - x3, t: y3 - y1, b: y3 - y2, al: x4 - x3, ar: x5 - x3, at: y3 - y4, ab: y3 - y5 };
        });
        expect(`${c.name}: TikZ callouts inside the plot, flipped and held as the page does (BL714)`, pr.status === 0 ? judgeCallouts(c, boxes) : [`the probe's pdflatex exit ${pr.status}`]);
      }
      expect(`${c.name}: TikZ compiles`, ok ? [] : [`exit ${r.status}: ${err ?? r.out.trim().split('\n').slice(-2).join(' | ')} ${err ? (log.slice(log.indexOf(err), log.indexOf(err) + 300).split('\n').slice(1, 4).join(' | ')) : ''}`], `${(doc.length / 1024).toFixed(1)} kB`);
    })());
  }
  await Promise.all(jobs);
});
const kb = (a) => (a.length ? `${(Math.min(...a) / 1024).toFixed(1)}–${(Math.max(...a) / 1024).toFixed(1)} kB` : 'none');
note('sizes', `${list.length} cases; scripts ${kb(sizes.py)}, TikZ ${kb(sizes.tex)}`);
process.exitCode = printSummary(t0) > 0 ? 1 : 0;
