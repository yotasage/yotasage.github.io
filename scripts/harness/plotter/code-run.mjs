// The code exports run for real (E2c): every render fixture (lib/plotter/render/renderFixtures.ts), some again with
// every overlay item (A/B shown, Y1/Y2, an extra cursor, a marker, a text box, an arrow, a span and a reference line),
// is exported as a matplotlib script with its CSV beside it (as the ZIP bundle has them) and as a TikZ document. The
// script runs with Python (matplotlib's Agg backend; `-E -P`: no environment variables, no script folder on the path;
// matplotlib may be installed in the user's site packages, which `-I` would hide) and must write figure.png; the TikZ
// compiles with `pdflatex -no-shell-escape -halt-on-error`. Each is skipped with a note where Python with matplotlib
// and pandas, or pdflatex with pgfplots, is missing. Writes out/code-run/<case>/ (plotter_data.csv, figure.py,
// figure.png, figure.tex, figure.pdf, figure.log). Run: `npx tsx code-run.mjs [case-name-filter]`.
// Python: PLOTTER_PYTHON, else C:\Python314\python.exe, else python3/python on PATH. pdflatex: PLOTTER_PDFLATEX, else
// pdflatex on PATH, else C:\texlive\2026\bin\windows\pdflatex.exe.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cpus } from 'node:os';
import * as importedCode from '../../../lib/plotter/exportCode.ts';
import * as importedExporters from '../../../lib/plotter/exporters.ts';
import * as importedFixtures from '../../../lib/plotter/render/renderFixtures.ts';
import { expect, HERE, note, printSummary, section, skip } from './lib.mjs';

const unwrap = (m) => m.default ?? m;
const code = unwrap(importedCode);
const exporters = unwrap(importedExporters);
const { renderFixtures } = unwrap(importedFixtures);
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

function cases() {
  const out = [];
  for (const f of renderFixtures()) {
    const c = { name: f.name, traces: f.traces, figure: f.figure, cursors: f.cursors };
    out.push(c);
    if (['line', 'decoders', 'line-stacked-dual', 'fit-damped-sine-residuals', 'mini-fft-cursors', 'line-log'].includes(f.name)) out.push(withOverlay(c));
  }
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
    })());
  }
  if (tex?.pgfplots) {
    jobs.push((async () => {
      const r = await run(tex.cmd, ['-no-shell-escape', '-interaction=nonstopmode', '-halt-on-error', 'figure.tex'], dir, process.env, 300_000);
      const log = existsSync(join(dir, 'figure.log')) ? readFileSync(join(dir, 'figure.log'), 'latin1') : r.out;
      const err = /^! .*$/m.exec(log)?.[0];
      const ok = r.status === 0 && existsSync(join(dir, 'figure.pdf')) && !err;
      expect(`${c.name}: TikZ compiles`, ok ? [] : [`exit ${r.status}: ${err ?? r.out.trim().split('\n').slice(-2).join(' | ')} ${err ? (log.slice(log.indexOf(err), log.indexOf(err) + 300).split('\n').slice(1, 4).join(' | ')) : ''}`], `${(doc.length / 1024).toFixed(1)} kB`);
    })());
  }
  await Promise.all(jobs);
});
const kb = (a) => (a.length ? `${(Math.min(...a) / 1024).toFixed(1)}–${(Math.max(...a) / 1024).toFixed(1)} kB` : 'none');
note('sizes', `${list.length} cases; scripts ${kb(sizes.py)}, TikZ ${kb(sizes.tex)}`);
process.exitCode = printSummary(t0) > 0 ? 1 : 0;
