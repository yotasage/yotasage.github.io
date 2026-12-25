// Shared helpers of the FFT harness: the A-table (one row per budget and fixture), the site's modules loaded through
// tsx, a counter-based random generator that Python and MATLAB reproduce bit for bit, and small numeric helpers.

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync } from 'node:fs';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(HERE, '..', '..', '..');
export const OUT = join(HERE, 'fixtures', 'out');
export const REF = join(HERE, 'ref');
export const ARGS = new Set(process.argv.slice(2));
export const ALL = ARGS.has('--all');

// --- the A-table ----------------------------------------------------------------------------------------------
// PASS, FAIL, XFAIL (an expected failure: its finding or the step that builds the feature), XPASS (an expected
// failure that passes: the step that fixed it flips the row to a plain check), SKIP (a reference or file is
// missing), NOTE (recorded, not judged).
export const rows = [];

const fmt = (v) => {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'string') return v;
  if (!Number.isFinite(v)) return String(v);
  const a = Math.abs(v);
  if (a !== 0 && (a < 1e-3 || a >= 1e6)) return v.toExponential(2);
  return v.toFixed(a >= 100 ? 2 : a >= 10 ? 3 : 4);
};

/**
 * One row. `ok` decides PASS/FAIL; with `xfail` (a finding id like 'E11' or a step like 'A2b') a failing row is
 * XFAIL and a passing one XPASS. `status` forces SKIP or NOTE.
 */
export function row({ budget, fixture, value, truth, diff, ok, xfail = '', status, detail = '' }) {
  let s = status;
  if (!s) s = ok ? (xfail ? 'XPASS' : 'PASS') : xfail ? 'XFAIL' : 'FAIL';
  const r = { budget, fixture, value: fmt(value), truth: fmt(truth), diff: fmt(diff), status: s, finding: xfail, detail };
  rows.push(r);
  if (ARGS.has('--verbose')) console.log(line(r));
  return r;
}

/** A check that throws is a FAIL of that row, not of the harness. */
export async function guard(budget, fixture, fn) {
  try {
    await fn();
  } catch (e) {
    row({ budget, fixture, ok: false, detail: `threw ${String(e?.stack ?? e).split('\n').slice(0, 3).join(' | ')}` });
  }
}

const W = { budget: 10, fixture: 26, value: 11, truth: 11, diff: 10, status: 5 };
const line = (r) =>
  `${r.budget.padEnd(W.budget)} ${r.fixture.slice(0, W.fixture).padEnd(W.fixture)} ${r.value.padStart(W.value)} ${r.truth.padStart(W.truth)} ${r.diff.padStart(W.diff)}  ${r.status.padEnd(W.status)} ${r.finding ? `[${r.finding}] ` : ''}${r.detail}`;

/** Prints the table (all rows, or with --summary only FAIL, XPASS and the counts) and returns the number of FAILs. */
export function printTable(t0) {
  const order = ['A-WIN', 'A-FACTS', 'A-FFT', 'A-SNR-C', 'A-SNR-NC', 'A-SNR-W', 'A-HARM', 'A-NAD', 'A-NOSPUR', 'A-F0', 'A-SINE', 'A-DENS', 'A-LEVEL', 'A-IMD', 'A-RESAMPLE', 'A-MATLAB', 'A-PLOTTER', 'A-READ', 'A-EXPORT', 'A-ILV', 'REF', 'HOSTILE', 'SEC', 'CUR', 'FIG', 'FIG-T'];
  const rank = (b) => { const i = order.indexOf(b); return i < 0 ? order.length : i; };
  const sorted = rows.map((r, i) => [r, i]).sort((a, b) => rank(a[0].budget) - rank(b[0].budget) || a[1] - b[1]).map((x) => x[0]);
  const summary = ARGS.has('--summary');
  console.log(`\n${'budget'.padEnd(W.budget)} ${'fixture'.padEnd(W.fixture)} ${'value'.padStart(W.value)} ${'truth/ref'.padStart(W.truth)} ${'diff'.padStart(W.diff)}  status`);
  for (const r of sorted) if (!summary || r.status === 'FAIL' || r.status === 'XPASS') console.log(line(r));
  const S = ['PASS', 'FAIL', 'XFAIL', 'XPASS', 'SKIP', 'NOTE'];
  const count = (s) => rows.filter((r) => r.status === s).length;
  console.log(`\n${S.map((s) => `${s} ${count(s)}`).join('  ')}   (${rows.length} rows in ${((performance.now() - t0) / 1000).toFixed(1)} s)`);
  const byF = {};
  for (const r of rows.filter((x) => x.status === 'XFAIL' || x.status === 'XPASS')) byF[r.finding] = (byF[r.finding] ?? 0) + 1;
  console.log(`expected failures by finding or step: ${Object.entries(byF).map(([f, n]) => `${f} ×${n}`).join(', ') || 'none'}`);
  const budgets = new Set(rows.map((r) => r.budget));
  // A full run must give every budget of accuracy.md §4 a row (a run with --only checks a part).
  const partial = [...ARGS].some((a) => a.startsWith('--only='));
  const missing = partial ? [] : order.filter((b) => b.startsWith('A-') && !budgets.has(b));
  if (missing.length) console.log(`!! budgets without a row: ${missing.join(', ')}`);
  for (const r of rows.filter((x) => x.status === 'FAIL' || x.status === 'XPASS')) console.log(`!! ${r.status} ${r.budget} ${r.fixture}: ${r.detail}`);
  return count('FAIL') + missing.length;
}

// --- the site's modules ---------------------------------------------------------------------------------------
export const unwrap = (m) => m.default ?? m;

// --- references -----------------------------------------------------------------------------------------------
export function loadRef(name) {
  const p = join(REF, name);
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
}

// --- random numbers -------------------------------------------------------------------------------------------
// lowbias32 (C. Wellons) over a counter: value i of stream `seed`. ref-*.py and ref-matlab.m compute the same
// integers, so inputs and projection weights need not be stored.
export function h32(i, seed) {
  let x = (Math.imul(i, 0x9e3779b1) + Math.imul(seed, 0x85ebca77)) | 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x21f0aaad);
  x ^= x >>> 15;
  x = Math.imul(x, 0x735a2d97);
  x ^= x >>> 15;
  return x >>> 0;
}
/** Uniform in (0, 1), exactly (h + 0.5) / 2^32. */
export const u01 = (i, seed) => (h32(i, seed) + 0.5) / 4294967296;
/** Standard normal by Box–Muller from values 2i and 2i+1. */
export const gauss = (i, seed) => Math.sqrt(-2 * Math.log(u01(2 * i, seed))) * Math.cos(2 * Math.PI * u01(2 * i + 1, seed));

// --- numbers --------------------------------------------------------------------------------------------------
/** Neumaier-compensated sum of f(i) for i in [0, n). */
export function ksum(n, f) {
  let s = 0;
  let c = 0;
  for (let i = 0; i < n; i++) {
    const v = f(i);
    const t = s + v;
    c += Math.abs(s) >= Math.abs(v) ? s - t + v : v - t + s;
    s = t;
  }
  return s + c;
}
export const db10 = (p) => 10 * Math.log10(p);
export const db20 = (a) => 20 * Math.log10(a);
/** Relative difference |a − b| / |b|. */
export const rel = (a, b) => Math.abs(a - b) / Math.max(1e-300, Math.abs(b));
