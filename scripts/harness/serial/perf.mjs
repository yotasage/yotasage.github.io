// The serial monitor's `npm run perf` (S6b): every budget of docs/serial-monitor/performance.md with its limit, what was
// measured and PASS/FAIL, in one table. It measures nothing of its own: the rows come from the checks that already
// measure each budget, which it runs in turn (each saves its rows in .local/serial-results/, lib.mjs saveResults):
//   bench-lines.mjs and bench-loggers.mjs (B-MEM's worker share, B-FIND and B-RATE-LOG in Node),
//   check.mjs --worker (B-RATE and B-RATE-LOG at full speed and 4×, B-LATENCY's worker part),
//   check.mjs --storage (B-JOURNAL, B-COPY on the real test folder), check.mjs --s4c (B-PREVIEW),
//   ui.mjs with areas bjs, terminal, find, wrap and perf (B-JS, B-LATENCY, B-SCROLL, B-FIND, B-START, B-RATE in the page
//   at 1× and 4×, B-TYPE, B-MEM, B-TIME);
// B-SOAK and B-TIME hidden come from soak.mjs and background.mjs, which run for hours and are not started here.
//   node perf.mjs             runs the checks above, then prints the table (about 25 minutes)
//   node perf.mjs --long      the same with B-RATE's 10 minutes (check-worker --long, area perf PERF_SECONDS=600)
//   node perf.mjs --collect   prints the table from the rows the last runs left (npm run check / ui / bench included)
// Hold the harness lock (.local/harness.lock) around it, as around every harness run. Exit 1 on a FAIL or a missing row.

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HERE, RESULTS_DIR, results, saveResults } from './lib.mjs';

const BUDGETS = [
  ['B-RATE', '1 MB/s for 10 min: no byte lost, frames ≤ 20 ms p95, backlog < 1 s', /^worker \/ B-RATE: (no byte|worker backlog|page receiving)|^terminal \/ frames while following at B-RATE|^perf \/ B-RATE in the page/],
  ['B-RATE 4×', 'CPU slowed 4×: no byte lost, backlog < 1 s, frames ≤ 33 ms p95', /^worker \/ (CPU 4×|B-RATE 4×: )|^perf \/ B-RATE 4× in the page/],
  ['B-RATE-LOG', 'B-RATE with 4 loggers: the same limits, every journal complete', /B-RATE-LOG/],
  ['B-LATENCY', 'a line on screen ≤ 20 ms after its chunk, at 1 line/s and at B-RATE', /B-LATENCY/],
  ['B-TIME', 'shown: ≤ 1 ms resolution, ≤ 2 ms p99 added; hidden: late by seconds, no line lost', /B-TIME/],
  ['B-SCROLL', '1 M lines: frames ≤ 16 ms p95 (17 ms as vsync)', /B-SCROLL/],
  ['B-FIND', '1 M lines: first match ≤ 100 ms, all ≤ 1 s, progress after 150 ms', /B-FIND/],
  ['B-TYPE', 'typing at B-RATE: input to paint ≤ 16 ms', /B-TYPE/],
  ['B-PREVIEW', 'the logger preview over 200 lines ≤ 50 ms a keystroke', /B-PREVIEW/],
  ['B-MEM', '1 M lines ≤ 400 MB page and worker; 24 h at 1 line/s grows ≤ 50 MB', /B-MEM/],
  ['B-JOURNAL', 'flush ≤ 100 ms apart and ≤ 2 ms at B-RATE; a killed tab loses ≤ 1 batch', /B-JOURNAL|journal: flush/],
  ['B-COPY', 'a disk copy ≤ 150 ms wall at any size; the join ≤ 2 s per 100 MB', /B-COPY/],
  ['B-SOAK', '2 h at 100 kB/s and 12 h at 1 line/s: memory flat, frames steady, logs complete', /B-SOAK/],
  ['B-JS', 'first-load JavaScript ≤ 120 kB gzip', /B-JS/],
  ['B-START', 'interactive ≤ 1.5 s; an example streams ≤ 300 ms after its click', /B-START/],
];

const args = process.argv.slice(2);
const long = args.includes('--long');
const collectOnly = args.includes('--collect');
const t0 = performance.now();

function run(label, cmd, env = {}) {
  console.log(`=== ${label}: ${cmd}`);
  const r = spawnSync(cmd, { cwd: HERE, shell: true, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 64 << 20 });
  process.stdout.write(r.stdout ?? '');
  return r;
}

if (!collectOnly) {
  // The benches print their rows as one `BENCH [...]` line; kept as bench.json.
  for (const cmd of ['node --expose-gc bench-lines.mjs', 'node bench-loggers.mjs']) {
    const r = run('bench', cmd);
    const line = (r.stdout ?? '').split('\n').find((l) => l.startsWith('BENCH '));
    for (const x of line ? JSON.parse(line.slice(6)) : [{ row: `${cmd} ran`, ok: false, detail: `exit ${r.status}` }]) {
      results.push({ group: 'bench', row: x.row, status: x.ok === null ? 'SKIP' : x.ok ? 'PASS' : 'FAIL', detail: x.detail });
    }
  }
  saveResults('bench');
  run('worker', `node check.mjs --worker${long ? ' --long' : ''}`);
  run('storage', 'node check.mjs --storage');
  run('s4c', 'node check.mjs --s4c');
  run('ui', 'node ui.mjs', { UI_ONLY: 'bjs,terminal,find,wrap,perf', ...(long ? { PERF_SECONDS: '600' } : {}) });
}

// The newest row of each name across every saved run.
const rows = new Map();
const files = existsSync(RESULTS_DIR) ? readdirSync(RESULTS_DIR).filter((f) => f.endsWith('.json')) : [];
for (const f of files) {
  const j = JSON.parse(readFileSync(join(RESULTS_DIR, f), 'utf8'));
  for (const r of j.results) {
    // A row's name may carry its run's numbers ("70 s", "120 min"): the newest of a name with any numbers wins.
    const key = `${r.group} / ${r.row}`.replace(/\d+(\.\d+)?/g, '#');
    const had = rows.get(key);
    if (!had || had.at < j.at) rows.set(key, { ...r, at: j.at, from: j.tag });
  }
}

const short = (s, n = 150) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
let bad = 0;
console.log('\n=== Budgets (performance.md): each budget\'s rows, newest of each\n');
for (const [id, limit, re] of BUDGETS) {
  const mine = [...rows.values()].map((r) => ({ k: `${r.group} / ${r.row}`, ...r })).filter((r) => re.test(r.k));
  const fail = mine.filter((r) => r.status === 'FAIL');
  const status = mine.length === 0 ? 'MISSING' : fail.length ? 'FAIL' : mine.every((r) => r.status === 'SKIP') ? 'SKIP' : 'PASS';
  if (status === 'FAIL' || status === 'MISSING') bad++;
  console.log(`${id.padEnd(11)} ${status.padEnd(7)} ${limit}`);
  for (const r of mine) console.log(`    ${r.status.padEnd(4)} ${short(r.k, 90)}: ${short(r.detail ?? '')}  [${r.from}, ${r.at.slice(0, 16)}]`);
}
console.log(`\n${BUDGETS.length} budgets, ${bad} FAIL or missing, in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
process.exit(bad ? 1 : 0);
