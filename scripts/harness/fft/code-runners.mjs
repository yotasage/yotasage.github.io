// E1c: the pdflatex and Python runners of the check group `exp` (check-exp.mjs), copied from the plotter harness's
// code-run.mjs (`findPython`, `findPdflatex`, `run`, `pool`; a copy, as the FFT harness keeps its own ui-lib.mjs, so no
// plotter harness file changes). Python runs with `-E -P` (no environment variables, no script folder on the path;
// matplotlib may be in the user's site packages, which `-I` would hide) and the Agg backend; pdflatex with
// `-no-shell-escape -halt-on-error`. Python: FFT_PYTHON, else PLOTTER_PYTHON, else C:\Python314\python.exe, else
// python3/python on PATH. pdflatex: FFT_PDFLATEX, else PLOTTER_PDFLATEX, else pdflatex on PATH, else
// C:\texlive\2026\bin\windows\pdflatex.exe. Either missing: the caller skips its rows with the reason.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

/** Python with matplotlib, pandas and numpy, or null. */
export function findPython() {
  const cands = [process.env.FFT_PYTHON, process.env.PLOTTER_PYTHON, 'C:\\Python314\\python.exe', 'python3', 'python'].filter(Boolean);
  for (const cmd of cands) {
    if (/[\\/]/.test(cmd) && !existsSync(cmd)) continue;
    const r = spawnSync(cmd, ['-E', '-P', '-c', 'import matplotlib, pandas, numpy; print(matplotlib.__version__)'], { encoding: 'utf8', timeout: 60_000, windowsHide: true });
    if (r.status === 0) return { cmd, version: r.stdout.trim() };
  }
  return null;
}

/** pdflatex and whether it has pgfplots, or null. */
export function findPdflatex() {
  const cands = [process.env.FFT_PDFLATEX, process.env.PLOTTER_PDFLATEX, 'pdflatex', 'C:\\texlive\\2026\\bin\\windows\\pdflatex.exe'].filter(Boolean);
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

/** Runs a command in `cwd` with a time limit; resolves with its exit code and output. */
export function run(cmd, args, cwd, env, timeoutMs) {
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

/** Runs `fn` over `items`, `n` at a time. */
export async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]);
  }));
}
