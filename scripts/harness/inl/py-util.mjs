// P6b-1: the helpers of check-py.mjs (split from it): the failure count, number comparisons, the script's `split`, the
// PNG's size, finding Python and running the scripts a few at a time.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

export const TIME_LIMIT_MS = 120_000;

/** matplotlib's warning for a glyph its font lacks, and mathtext's for one none of its fonts has. */
export const GLYPH_WARNING = /Glyph \d+ .*missing from font\(s\).*|does not have a glyph for .*substituting with a dummy symbol.*/;

let failures = 0;
export const failureCount = () => failures;
export const fail = (msg) => {
  failures++;
  if (failures <= 80) console.log(`  FAIL ${msg}`);
};
export const ok = (cond, msg) => (cond ? true : (fail(msg), false));

export const num = (v) => (typeof v === 'string' ? Number(v === 'nan' ? NaN : v === 'inf' ? Infinity : v === '-inf' ? -Infinity : v) : v === null ? NaN : v);
export const close = (a, b, rel = 1e-12) => {
  a = num(a);
  b = num(b);
  if (Number.isNaN(a) || Number.isNaN(b)) return Number.isNaN(a) && Number.isNaN(b);
  if (a === b) return true;
  return Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b), 1e-300);
};
/** Equal within `rel`, or within `abs` (bar centres built as x − w/2 + w/2). */
export const near = (a, b, abs) => close(a, b) || Math.abs(num(a) - num(b)) <= abs;
export function sameArr(a, b, what, rel = 1e-12) {
  if (!ok(a.length === b.length, `${what}: ${a.length} values, expected ${b.length}`)) return false;
  for (let i = 0; i < a.length; i++) if (!close(a[i], b[i], rel)) return ok(false, `${what}[${i}] = ${a[i]}, expected ${b[i]}`);
  return true;
}
/** The columns with NaN before each break, as the script's `split`. */
export function split(breaks, ...cols) {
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
export const r4 = (v) => Math.round(v * 1e4) / 1e4;
export const MK = { circle: 'o', square: 's', triangle: '^', diamond: 'D', cross: 'x' };
/** A series' value by its `src` key (`x`, `hist.values`, `rows.2`). */
export const at = (s, key) => key.split('.').reduce((o, p) => o?.[p], s);
export function pngSize(file) {
  const b = readFileSync(file);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

export function findPython() {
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

export function runPy(python, script, cwd, env = {}, limitMs = TIME_LIMIT_MS, args = []) {
  return new Promise((resolve) => {
    const child = spawn(python.py, [...python.flags, script, ...args], { cwd, env: { ...process.env, MPLBACKEND: 'Agg', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    const timer = setTimeout(() => child.kill(), limitMs);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, out, err });
    });
  });
}

export async function pool(jobs, n) {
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
