// Runs the engine checks (`npm run check` in scripts/harness/<tool>/) of the tools named, one after the other, and
// prints one line for each at the end; the exit code is 1 when one of them failed.
//
//   npm run check:engines                      the quick ones (about 10 s): calculator, resistor, QR code reader
//   npm run check:engines -- smith             the ones named
//   --install     `npm ci` in a harness folder first, where it has packages of its own (GitHub's runner)
//   --no-timing   times are measured and printed but not judged (GitHub's computers are shared): CHECKS_NO_TIMING=1
//
// .github/workflows/checks.yml runs the quick ones at each push to main and Smith as well once a night, beside the
// deploy and never in its way. A tool whose checks judge times without looking at CHECKS_NO_TIMING does not belong
// there (EM simulation: docs/testing/review-2026-12.md, T2).

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const QUICK = ['calc', 'resistor', 'qr-reader'];
const harness = join(dirname(fileURLToPath(import.meta.url)), 'harness');
const args = process.argv.slice(2);
const flags = args.filter((a) => a.startsWith('--'));
const tools = args.filter((a) => !a.startsWith('--'));
if (tools.length === 0) tools.push(...QUICK);

const unknown = [...flags.filter((f) => f !== '--install' && f !== '--no-timing'), ...tools.filter((t) => !/^[a-z0-9-]+$/.test(t) || !existsSync(join(harness, t, 'package.json')))];
if (unknown.length > 0) {
  console.error(`Not a flag or a folder of scripts/harness/ with a package.json: ${unknown.join(', ')}`);
  process.exit(1);
}

// The workstation's time zone, as the unit tests' runner.
const env = { ...process.env, TZ: 'Europe/Oslo', NODE_NO_WARNINGS: '1', ...(flags.includes('--no-timing') ? { CHECKS_NO_TIMING: '1' } : {}) };
const run = (command, cwd) => spawnSync(command, { cwd, env, stdio: 'inherit', shell: true }).status ?? 1;

const results = tools.map((tool) => {
  const cwd = join(harness, tool);
  console.log(`\n=== ${tool} ===`);
  const t0 = Date.now();
  let what = 'passed';
  if (existsSync(join(cwd, 'package-lock.json'))) {
    if (flags.includes('--install')) {
      if (run('npm ci --no-audit --no-fund', cwd) !== 0) what = 'FAILED (npm ci)';
    } else if (!existsSync(join(cwd, 'node_modules'))) what = `FAILED (no node_modules: run npm ci in scripts/harness/${tool})`;
  }
  if (what === 'passed' && run('npm run --silent check', cwd) !== 0) what = 'FAILED';
  return { tool, what, s: Math.round((Date.now() - t0) / 1000) };
});

console.log('\nEngine checks:');
for (const r of results) console.log(`  ${r.tool.padEnd(12)}${r.what} (${r.s} s)`);
process.exit(results.every((r) => r.what === 'passed') ? 0 : 1);
