// Runs every browser check of the Smith chart in turn (npm run ui with --prod, npm run ui:dev without): a script that fails does not stop the others; the
// failures are listed at the end and the exit code is 1 if any failed. Arguments are passed on to every script.
//   node ui.mjs [--prod] [screenshot folder] [base URL]
// --prod (M9.3): `next build`, then size.mjs on it (the script size per route against its budget), then every script
// against `next start` on port 3021, stopped at the end; next-env.d.ts is written back as it was before the build.
// The timing checks then hold the production budgets of timing.mjs (on a dev server they are × devFactor).

import { spawn, spawnSync, execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../..');
const SCRIPTS = ['ui-grid.mjs', 'ui-chart.mjs', 'ui-strip.mjs', 'ui-path.mjs', 'ui-drag.mjs', 'ui-trace.mjs', 'ui-plot.mjs', 'ui-report.mjs', 'ui-export.mjs', 'ui-files.mjs', 'ui-lazy.mjs', 'ui-edit.mjs', 'ui-theory.mjs', 'ui-why.mjs', 'ui-solve.mjs', 'ui-math.mjs', 'ui-math-link.mjs', 'ui-derive.mjs', 'ui-explain.mjs', 'ui-learn.mjs', 'ui-challenge.mjs', 'ui-a11y.mjs', 'ui-browsers.mjs'];
// The rows each script checks when it runs to its end (passed and failed together, on a PC with Edge, Firefox and
// WebKit and TeX Live's pdftotext), recorded on 2026-12-23. A script that checks fewer fails the run: between
// 2026-11-21, when the page got its tabs, and that day most of these scripts stopped at their first hidden part and
// nobody ran them. Rows added: raise the number here (the run says so). Rows removed on purpose: lower it, and say
// why in the commit. ui-math.mjs checks 1990 when its timing passes at the first attempt and 207 more for each further one (three at most).
const ROWS = {
  'ui-grid.mjs': 21425, 'ui-chart.mjs': 309, 'ui-strip.mjs': 347, 'ui-path.mjs': 1114, 'ui-drag.mjs': 145, 'ui-trace.mjs': 64, 'ui-plot.mjs': 96,
  'ui-report.mjs': 114, 'ui-export.mjs': 220, 'ui-files.mjs': 65, 'ui-lazy.mjs': 35, 'ui-edit.mjs': 3735, 'ui-theory.mjs': 7997, 'ui-why.mjs': 1124, 'ui-solve.mjs': 587,
  'ui-math.mjs': 1990, 'ui-math-link.mjs': 2778, 'ui-derive.mjs': 38893, 'ui-explain.mjs': 77, 'ui-learn.mjs': 197, 'ui-challenge.mjs': 344,
  'ui-a11y.mjs': 445, 'ui-browsers.mjs': 377,
};
const PROD_PORT = 3021;
let args = process.argv.slice(2);
const prod = args.includes('--prod');
args = args.filter((a) => a !== '--prod');
const failed = [], table = [];

/** Runs one script with its output shown as it comes and kept, for its count of rows. */
const run = (script, extra) => new Promise((done) => {
  const child = spawn('npx', ['tsx', script, ...extra], { cwd: here, shell: true, stdio: ['inherit', 'pipe', 'inherit'] });
  let text = '';
  child.stdout.on('data', (d) => { text += d; process.stdout.write(d); });
  child.on('close', (status, signal) => done({ status: status ?? signal, text }));
});
/** The last count a script printed: "N of M checks passed", "N of M browser checks passed" or "N passed, M failed". */
function rowsOf(text) {
  let last = null;
  for (const m of text.matchAll(/(\d+) of (\d+) (?:browser )?checks passed|(\d+) passed, (\d+) failed/g)) last = m;
  if (!last) return null;
  return last[1] !== undefined ? { passed: Number(last[1]), failed: Number(last[2]) - Number(last[1]) } : { passed: Number(last[3]), failed: Number(last[4]) };
}

let server = null;
const stopServer = () => {
  if (!server) return;
  try { execSync(process.platform === 'win32' ? `taskkill /pid ${server.pid} /T /F` : `kill ${server.pid}`, { stdio: 'ignore' }); } catch { /* gone */ }
  server = null;
};
if (prod) {
  const envFile = join(repo, 'next-env.d.ts'), env = readFileSync(envFile, 'utf8');
  console.log('\n=== next build');
  const b = spawnSync('npm', ['run', 'build'], { cwd: repo, stdio: 'inherit', shell: true });
  writeFileSync(envFile, env);
  if (b.status !== 0) { console.log('FAILED next build'); process.exit(1); }
  console.log('\n=== size.mjs');
  if (spawnSync('node', ['size.mjs'], { cwd: here, stdio: 'inherit', shell: true }).status !== 0) failed.push('size.mjs (script size over budget)');
  const base = `http://localhost:${PROD_PORT}`;
  const up = async () => { try { return (await fetch(`${base}/smith-chart/main`)).ok; } catch { return false; } };
  if (await up()) { console.log(`Port ${PROD_PORT} is taken: stop what serves it first.`); process.exit(1); }
  server = spawn('npx', ['next', 'start', '-p', String(PROD_PORT)], { cwd: repo, shell: true, stdio: 'ignore' });
  const until = Date.now() + 60000;
  while (!(await up())) {
    if (Date.now() > until) { console.log('FAILED next start did not answer'); stopServer(); process.exit(1); }
    await new Promise((r) => setTimeout(r, 500));
  }
  args = [args[0] ?? '-', base];
}

for (const script of SCRIPTS) {
  // ui-grid and ui-strip take a screenshot folder as their first argument; '-' means none.
  const extra = args.length ? args : (script === 'ui-grid.mjs' || script === 'ui-strip.mjs' ? ['-'] : []);
  console.log(`\n=== ${script}`);
  const t = Date.now();
  const r = await run(script, extra);
  const s = ((Date.now() - t) / 1000).toFixed(0);
  // The script's own count of rows, against the count it is known to check (ROWS): a script that ends early, or whose
  // loop runs over nothing, checks fewer and fails here even when every row it reached passed.
  const got = rowsOf(r.text), want = ROWS[script];
  const row = got ? `${got.passed} passed, ${got.failed} failed of ${want} rows` : `no count of rows printed, ${want} expected`;
  table.push(`${script.padEnd(20)} ${row}${r.status === 0 ? '' : `; exit ${r.status}`}; ${s} s`);
  if (!got) failed.push(`${script} (it printed no count of its rows: it stopped before its end; exit ${r.status}, ${s} s)`);
  else if (got.passed + got.failed < want) failed.push(`${script} (it checked ${got.passed + got.failed} rows, fewer than the ${want} it is known to check: it ended early, or a part of it ran over nothing; exit ${r.status}, ${s} s)`);
  else if (r.status !== 0) failed.push(`${script} (${got.failed} of ${got.passed + got.failed} rows failed; exit ${r.status}, ${s} s)`);
  else {
    if (got.passed + got.failed > want) console.log(`=== ${script} checked ${got.passed + got.failed} rows, more than the ${want} recorded: raise ROWS in ui.mjs`);
    console.log(`=== ${script} passed in ${s} s`);
  }
}
stopServer();
console.log('\nRows per script:');
for (const line of table) console.log(`  ${line}`);
console.log(`\n${SCRIPTS.length - failed.filter((f) => f.startsWith('ui-')).length} of ${SCRIPTS.length} UI scripts passed${prod ? ` on a production build (port ${PROD_PORT})` : ''}.`);
for (const f of failed) console.log(`FAILED ${f}`);
process.exit(failed.length ? 1 : 0);
