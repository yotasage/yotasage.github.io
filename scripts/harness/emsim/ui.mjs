// Runs the EM simulation page's browser checks (npm run ui): `next build` (next-env.d.ts written back as it was),
// size.mjs on it, then `next start` on port 3022 and every page script against it, the server stopped in `finally`.
// A script that fails does not stop the others; the failures are listed at the end and the exit code is 1 if any failed.
// A script fails by its exit code, and also (BL711) when it ends with exit code 0 but printed no count of its rows, or
// checked fewer rows than it declares (rows.mjs: a script that ends early must not pass). The run ends with a table
// of every script's rows: passed, failed, skipped, declared.
//   node ui.mjs [screenshot folder | -] [--no-build] [--base http://…] [--only ui-via.mjs,ui-data.mjs]
// With --base the build and server are skipped and the scripts run against that address; --only runs the named scripts.

import { spawn, spawnSync, execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { readRows } from './rows.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../..');
const ALL = ['ui-stackup.mjs', 'ui-trace.mjs', 'ui-jlcpcb.mjs', 'ui-drag.mjs', 'ui-general.mjs', 'ui-fields.mjs', 'ui-tools.mjs', 'ui-calc.mjs', 'ui-theory.mjs', 'ui-via.mjs', 'ui-viadrag.mjs', 'ui-viascroll.mjs', 'ui-viaplots.mjs', 'ui-viafields.mjs', 'ui-viafeeds.mjs', 'ui-export.mjs', 'ui-data.mjs', 'ui-report.mjs', 'ui-equations.mjs', 'ui-examples.mjs', 'ui-via3d.mjs', 'ui-why.mjs', 'ui-release.mjs', 'ui-waves.mjs', 'ui-player.mjs', 'ui-waves3d.mjs', 'ui-access.mjs', 'ui-browsers.mjs', 'ui-perf.mjs', 'ui-session.mjs'];
const PORT = 3022;
const argv = process.argv.slice(2);
const noBuild = argv.includes('--no-build');
const bi = argv.indexOf('--base'), oi = argv.indexOf('--only');
const given = bi >= 0 ? argv[bi + 1] : null;
const only = oi >= 0 ? (argv[oi + 1] ?? '').split(',').filter(Boolean) : null;
const unknown = (only ?? []).filter((s) => !ALL.includes(s));
if (only && (!only.length || unknown.length)) { console.log(`--only takes script names of this list, with commas between (${unknown.join(', ') || 'none given'}): ${ALL.join(', ')}`); process.exit(1); }
const SCRIPTS = only ? ALL.filter((s) => only.includes(s)) : ALL;
const shots = argv.find((a, i) => !a.startsWith('--') && (bi < 0 || i !== bi + 1) && (oi < 0 || i !== oi + 1)) ?? '-';
const failed = [];
const table = [];

/** Runs one script with its output shown as it comes and kept for its count of rows. */
const run = (script, base) => new Promise((done) => {
  const child = spawn('npx', ['tsx', script, shots, base], { cwd: here, stdio: ['ignore', 'pipe', 'inherit'], shell: true });
  let out = '';
  child.stdout.on('data', (d) => { out += d; process.stdout.write(d); });
  child.on('error', () => done({ status: null, out }));
  child.on('close', (status, signal) => done({ status: status ?? signal, out }));
});

let server = null;
const stopServer = () => {
  if (!server) return;
  try { execSync(process.platform === 'win32' ? `taskkill /pid ${server.pid} /T /F` : `kill ${server.pid}`, { stdio: 'ignore' }); } catch { /* gone */ }
  server = null;
};

try {
  let base = given;
  if (!base) {
    if (!noBuild) {
      const envFile = join(repo, 'next-env.d.ts'), env = readFileSync(envFile, 'utf8');
      console.log('=== next build');
      const b = spawnSync('npm', ['run', 'build'], { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'], shell: true, encoding: 'utf8' });
      writeFileSync(envFile, env);
      if (b.status !== 0) { console.log(`${b.stdout}\n${b.stderr}`.slice(-4000)); console.log('FAILED next build'); process.exit(1); }
    }
    console.log('=== size.mjs');
    if (spawnSync('node', ['size.mjs'], { cwd: here, stdio: 'inherit', shell: true }).status !== 0) failed.push('size.mjs (over budget)');
    base = `http://localhost:${PORT}`;
    const up = async () => { try { return (await fetch(`${base}/em-sim/main`)).ok; } catch { return false; } };
    if (await up()) { console.log(`Port ${PORT} is taken: stop what serves it first.`); process.exit(1); }
    server = spawn('npx', ['next', 'start', '-p', String(PORT)], { cwd: repo, shell: true, stdio: 'ignore' });
    const until = Date.now() + 60000;
    while (!(await up())) {
      if (Date.now() > until) { console.log('FAILED next start did not answer'); stopServer(); process.exit(1); }
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  for (const script of SCRIPTS) {
    console.log(`=== ${script}`);
    const t = Date.now();
    const r = await run(script, base);
    const s = ((Date.now() - t) / 1000).toFixed(0);
    const rows = readRows(r.out);
    const ran = rows ? rows.passed + rows.failed + rows.skipped : 0;
    // Exit code 0 is not enough: no count means the script ended before its last line, and fewer rows than declared
    // means a part of it ran over nothing.
    const why = r.status !== 0 ? `exit ${r.status}`
      : !rows ? 'exit 0 without a count of its rows: it ended early'
        : rows.failed ? `exit 0 with ${rows.failed} rows failed`
          : rows.declared !== null && ran < rows.declared ? `${ran} rows checked, fewer than the ${rows.declared} it declares`
            : ran === 0 ? 'no rows checked' : '';
    table.push({ script, rows, s, why });
    if (why) { failed.push(`${script} (${why}, ${s} s)`); console.log(`=== ${script} FAILED in ${s} s: ${why}`); }
    else console.log(`=== ${script} passed in ${s} s`);
  }
} finally {
  stopServer();
}
console.log('\n| script | passed | failed | skipped | declared | time | result |\n| --- | ---: | ---: | ---: | ---: | ---: | --- |');
for (const { script, rows, s, why } of table) console.log(`| ${script} | ${rows?.passed ?? '–'} | ${rows?.failed ?? '–'} | ${rows?.skipped ?? '–'} | ${rows?.declared ?? '–'} | ${s} s | ${why ? `FAILED: ${why}` : 'passed'} |`);
console.log(`\n${SCRIPTS.length - failed.filter((f) => f.startsWith('ui-')).length} of ${SCRIPTS.length} UI scripts passed.`);
for (const f of failed) console.log(`FAILED ${f}`);
process.exit(failed.length ? 1 : 0);
