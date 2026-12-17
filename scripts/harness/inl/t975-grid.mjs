// The check of studentT975 (lib/inl/robust.ts, its table in lib/inl/t975.ts; BL513) on the verification grid of
// gen-t975.py: relative error and ulp against the 50-digit reference, monotonicity over the grid and on both sides of
// every segment join, and the time of 4 M calls with distinct random df in [1, 200].
// Usage: python gen-t975.py grid <file>, then node t975-grid.mjs <file> [--module <a compiled robust.js to check instead>]
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const gridFile = process.argv[2];
if (!gridFile || !existsSync(gridFile)) {
  console.error('usage: node t975-grid.mjs <grid file from gen-t975.py grid> [--module <compiled robust.js>]');
  process.exit(2);
}
const require = createRequire(import.meta.url);
const argMod = process.argv.indexOf('--module');
let modPath;
if (argMod > 0) modPath = resolve(process.argv[argMod + 1]);
else {
  const build = join(here, '.build-t975');
  rmSync(build, { recursive: true, force: true });
  mkdirSync(build, { recursive: true });
  const cfg = join(build, 'tsconfig.json');
  writeFileSync(cfg, JSON.stringify({
    compilerOptions: { target: 'ES2022', module: 'node16', moduleResolution: 'node16', skipLibCheck: true, strict: true, outDir: build, rootDir: root, types: [] },
    files: [join(root, 'lib', 'inl', 'robust.ts')],
  }));
  const tsc = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
  const c = spawnSync(tsc, ['-p', cfg], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
  if (c.status !== 0) process.exit(c.status ?? 1);
  writeFileSync(join(build, 'package.json'), '{"type":"commonjs"}');
  modPath = join(build, 'lib', 'inl', 'robust.js');
}
const { studentT975 } = require(modPath);

// ulp of a double x in [2^k, 2^(k+1)): 2^(k-52).
const ulpExp = (x) => {
  let k = Math.floor(Math.log2(x));
  if (2 ** k > x) k--;
  if (2 ** (k + 1) <= x) k++;
  return k - 52;
};

/** |got − ref| in ulp of the reference's nearest double, exactly (BigInt): ref is the reference's decimal string. Every
 *  value here is in [1.9, 12.8], so got is a whole multiple of half that ulp. */
function errUlp(got, refs, want) {
  const e = ulpExp(want) - 1;
  const [ip, fp = ''] = refs.split('.');
  const digits = BigInt(ip + fp);
  const ten = 10n ** BigInt(fp.length);
  const g = BigInt(got / 2 ** e);
  const num = g * ten - digits * 2n ** BigInt(-e);
  const q = (num < 0n ? -num : num) * 1000000n / ten;
  return Number(q) / 1e6 / 2;
}

const rows = readFileSync(gridFile, 'utf8').trim().split('\n').map((l) => l.trim().split(' '));
let worstRel = 0;
let worstUlp = 0;
let sumUlp = 0;
let at = 0;
let prev = Infinity;
let rises = 0;
for (const [dfs, refs] of rows) {
  const df = Number(dfs);
  const want = Number(refs);
  const got = studentT975(df);
  const eu = errUlp(got, refs, want);
  const rel = (eu * 2 ** ulpExp(want)) / want;
  if (rel > worstRel) {
    worstRel = rel;
    at = df;
  }
  if (eu > worstUlp) worstUlp = eu;
  sumUlp += eu;
  if (got > prev) rises++;
  prev = got;
}

// Both sides of every join of the table (u = i/16): t must not rise across it.
let joinBad = 0;
for (let i = 1; i < 16; i++) {
  const df = 16 / i;
  let x = df;
  const below = [];
  const above = [];
  for (let k = 0; k < 8; k++) below.push((x = nextDown(x)));
  x = df;
  for (let k = 0; k < 8; k++) above.push((x = nextUp(x)));
  const seq = [...below.reverse(), df, ...above].map(studentT975);
  for (let k = 1; k < seq.length; k++) if (seq[k] > seq[k - 1]) joinBad++;
}

function nextUp(x) {
  const b = new Float64Array([x]);
  const u = new BigUint64Array(b.buffer);
  u[0] += 1n;
  return b[0];
}
function nextDown(x) {
  const b = new Float64Array([x]);
  const u = new BigUint64Array(b.buffer);
  u[0] -= 1n;
  return b[0];
}

// 4 M calls with distinct random df in [1, 200].
const n = 4_000_000;
const dfs = new Float64Array(n);
let seed = 12345;
for (let i = 0; i < n; i++) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  dfs[i] = 1 + 199 * ((seed + 0.5) / 4294967296);
}
let sink = 0;
for (let i = 0; i < 100000; i++) sink += studentT975(dfs[i]);
const t0 = performance.now();
for (let i = 0; i < n; i++) sink += studentT975(dfs[i]);
const ms = performance.now() - t0;

console.log(`studentT975 on ${rows.length} df of the grid: max relative error ${worstRel.toExponential(2)} at df ${at}, max ${worstUlp.toFixed(2)} ulp, mean ${(sumUlp / rows.length).toFixed(3)} ulp`);
console.log(`  rises between neighbouring grid df: ${rises}; rises within 8 doubles of the 15 joins: ${joinBad}`);
console.log(`  4 M calls, distinct df in [1, 200]: ${(ms / 1000).toFixed(2)} s, ${((ms * 1e6) / n).toFixed(1)} ns a call (checksum ${sink.toFixed(3)})`);
const ok = worstRel <= 1e-15 && rises === 0 && joinBad === 0;
console.log(ok ? 'passed' : 'FAILED');
process.exit(ok ? 0 : 1);
