// Shared helpers of the plotter harness checks: the result table, the site's modules loaded through tsx, the
// worker's file dispatch, fixture paths and a seeded random generator.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as importedLoaders from '../../../lib/waveforms/loaders.ts';
import * as importedRaw from '../../../lib/waveforms/spiceRaw.ts';
import * as importedVcd from '../../../lib/waveforms/vcd.ts';

const unwrap = (m) => m.default ?? m;
export const loaders = unwrap(importedLoaders);
export const spiceRaw = unwrap(importedRaw);
export const vcd = unwrap(importedVcd);

export const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(HERE, '..', '..', '..');
export const OUT = join(HERE, 'fixtures', 'out');
export const REAL = join(OUT, 'real');

// --- results -------------------------------------------------------------------------------------------------
// PASS, FAIL, XFAIL (expected failure, with its finding), XPASS (an expected failure that passes: the step that
// fixed it flips it), SKIP (a fixture or tool is missing), NOTE (today's behaviour, recorded, not judged).
export const results = [];
let group = '';
export function section(name) { group = name; }
export function record(status, name, detail = '', finding = '') {
  results.push({ group, status, name, detail, finding });
  const tag = status.padEnd(5);
  const f = finding ? ` [${finding}]` : '';
  console.log(`${tag} ${group} / ${name}${f}${detail ? `: ${detail}` : ''}`);
}
export const pass = (name, detail) => record('PASS', name, detail);
export const fail = (name, detail) => record('FAIL', name, detail);
export const note = (name, detail) => record('NOTE', name, detail);
export const skip = (name, detail) => record('SKIP', name, detail);
/** A check that should pass: PASS when `problems` is empty, else FAIL listing them. */
export function expect(name, problems, okDetail = '') {
  const list = problems.filter(Boolean);
  if (list.length === 0) pass(name, okDetail);
  else fail(name, list.slice(0, 5).join('; ') + (list.length > 5 ? ` (+${list.length - 5} more)` : ''));
}
/** A check expected to fail today because of `finding`: XFAIL while it fails, XPASS once it passes. */
export function expectFail(finding, name, problems, passDetail = 'now passes: flip this check to a plain one') {
  const list = problems.filter(Boolean);
  if (list.length === 0) record('XPASS', name, passDetail, finding);
  else record('XFAIL', name, list.slice(0, 3).join('; '), finding);
}
/** Run a check body; an exception is a FAIL of that check, not of the harness. */
export async function guard(name, fn) {
  try { await fn(); } catch (e) { fail(name, `threw ${e?.stack?.split('\n').slice(0, 3).join(' | ') ?? e}`); }
}

// --- files -------------------------------------------------------------------------------------------------
export function readAb(path) {
  const b = readFileSync(path);
  return b.byteOffset === 0 && b.buffer.byteLength === b.length ? b.buffer : b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
}
export function manifest() {
  const p = join(OUT, 'manifest.json');
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : { files: {} };
}

/** The plotter worker's `parseBuffer` dispatch (lib/plotter/worker.ts), which the page uses for every opened file. */
export async function parseLikeWorker(filename, buffer) {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.raw')) return spiceRaw.parseSpiceRawBuffer(buffer, filename, undefined);
  if (lower.endsWith('.npy')) return loaders.parseNpyBuffer(buffer, filename, {});
  if (lower.endsWith('.npz')) return loaders.parseNpzBufferAsync(buffer, filename, {});
  if (lower.endsWith('.wav')) return loaders.parseWavBuffer(buffer, filename, {});
  const text = new TextDecoder().decode(buffer);
  return lower.endsWith('.vcd') ? vcd.parseVcdText(text, filename, undefined) : loaders.parseWaveformText(text, filename, {});
}

// --- numbers -------------------------------------------------------------------------------------------------
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** `count` indices in [0, n): the ends plus seeded random ones. */
export function probes(n, count, seed = 7) {
  const r = rng(seed);
  const out = [0, 1, n - 2, n - 1];
  while (out.length < count) out.push(Math.floor(r() * n));
  return out;
}
export const rel = (a, b) => (a === b ? 0 : Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300));
