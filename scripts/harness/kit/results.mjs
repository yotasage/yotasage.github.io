// The results list (T7 of docs/testing/review-2026-12.md): every harness run that ends through the kit adds one
// JSON line to .local/harness-results.jsonl (git-ignored), and
//   node scripts/harness/kit/results.mjs [tool] [--last 20]
// prints, per tool, the checks whose outcome changed between runs, so that an unreliable check is seen and not
// remembered. HARNESS_RESULTS=<file> writes and reads another file; HARNESS_RESULTS=off writes none.

import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { cpus, loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './cleanup.mjs';

export const resultsFile = () => (process.env.HARNESS_RESULTS && process.env.HARNESS_RESULTS !== 'off' ? process.env.HARNESS_RESULTS : join(ROOT, '.local', 'harness-results.jsonl'));

/** What this run used, filled in by the kit as it goes: the browser's name and version. */
export const run = { browser: '' };

let sample = null;
/**
 * How busy the PC was when the run began, as a share of all its processors (0 to 1) and the time it was taken over.
 * Where the system keeps a load average, that of the last minute; Windows keeps none, so there it is what all other
 * programs used during 0.4 s. The kit waits for it before it starts a browser or a server, so those are not in it.
 */
export function loadSample() {
  return (sample ??= (async () => {
    const n = cpus().length || 1;
    if (process.platform !== 'win32') return { load: +Math.min(1, loadavg()[0] / n).toFixed(3), loadOver: '1 min' };
    const read = () => cpus().reduce((a, c) => { const t = c.times; a.idle += t.idle; a.all += t.user + t.nice + t.sys + t.idle + t.irq; return a; }, { idle: 0, all: 0 });
    const a = read(), own = process.cpuUsage();
    await new Promise((done) => setTimeout(done, 400));
    const b = read(), mine = process.cpuUsage(own);
    const all = b.all - a.all;
    const busy = all - (b.idle - a.idle) - (mine.user + mine.system) / 1000;
    return { load: all > 0 ? +Math.max(0, Math.min(1, busy / all)).toFixed(3) : null, loadOver: '0.4 s' };
  })());
}

function commit() {
  const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', timeout: 15_000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  try { return { commit: git('rev-parse', '--short=8', 'HEAD'), dirty: git('status', '--porcelain', '-uno') !== '' }; } catch { return { commit: null, dirty: null }; }
}

/** Adds one line for a run. Never throws: a list that cannot be written must not fail a harness. */
export async function appendResult({ tool, args, passed, failed, skipped, seconds, failedNames, skippedNames }) {
  if (process.env.HARNESS_RESULTS === 'off') return null;
  const line = {
    date: new Date().toISOString(), ...commit(), tool, args, passed, failed, skipped, seconds,
    ...(await loadSample()), browser: run.browser, node: process.version, failedNames, skippedNames,
  };
  try {
    mkdirSync(dirname(resultsFile()), { recursive: true });
    appendFileSync(resultsFile(), `${JSON.stringify(line)}\n`);
  } catch (e) {
    console.log(`(results line not saved: ${e.message})`);
  }
  return line;
}

/** The runs in the file, oldest first; lines that do not parse are left out. */
export function readResults() {
  if (!existsSync(resultsFile())) return [];
  return readFileSync(resultsFile(), 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
}

/**
 * Per tool (and arguments), over its last `last` runs: the checks that did not have the same outcome every time,
 * each with one letter per run (`.` passed, `F` failed, `s` skipped), the number of changes, and how many of them
 * came between two runs of the same commit (the code did not change, so the check or the PC did).
 */
export function changes(runs, { last = 20, tool = null } = {}) {
  const groups = new Map();
  for (const r of runs) {
    if (tool && r.tool !== tool) continue;
    const key = `${r.tool}${r.args ? ` ${r.args}` : ''}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const out = [];
  for (const [key, all] of groups) {
    const rs = all.slice(-last);
    const names = new Set(rs.flatMap((r) => [...(r.failedNames ?? []), ...(r.skippedNames ?? [])]));
    const rows = [];
    for (const name of names) {
      const marks = rs.map((r) => ((r.failedNames ?? []).includes(name) ? 'F' : (r.skippedNames ?? []).includes(name) ? 's' : '.'));
      let changed = 0, sameCommit = 0;
      for (let i = 1; i < marks.length; i++) {
        if (marks[i] === marks[i - 1]) continue;
        changed++;
        if (rs[i].commit && rs[i].commit === rs[i - 1].commit && !rs[i].dirty && !rs[i - 1].dirty) sameCommit++;
      }
      if (changed) rows.push({ name, marks: marks.join(''), changed, sameCommit });
    }
    rows.sort((a, b) => b.sameCommit - a.sameCommit || b.changed - a.changed || a.name.localeCompare(b.name));
    out.push({ key, runs: rs.length, latest: rs[rs.length - 1], rows });
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const lastAt = args.indexOf('--last');
  const last = lastAt >= 0 ? Number(args[lastAt + 1]) || 20 : 20;
  const tool = args.find((a, i) => !a.startsWith('--') && (lastAt < 0 || i !== lastAt + 1)) ?? null;
  const runs = readResults();
  if (runs.length === 0) console.log(`No runs in ${resultsFile()} yet.`);
  for (const g of changes(runs, { last, tool })) {
    const l = g.latest;
    console.log(`\n${g.key}: ${g.runs} run${g.runs === 1 ? '' : 's'}; the last on ${new Date(l.date).toLocaleString('sv-SE').slice(0, 16)} at ${l.commit ?? '?'}${l.dirty ? '+' : ''}: ${l.passed} passed, ${l.failed} failed, ${l.skipped} skipped in ${l.seconds} s (load ${l.load === null ? '?' : `${Math.round(l.load * 100)} %`}, ${l.browser || 'no browser'})`);
    if (g.rows.length === 0) console.log('  no check changed between these runs');
    for (const r of g.rows) console.log(`  ${r.marks}  ${r.changed} change${r.changed === 1 ? '' : 's'}${r.sameCommit ? `, ${r.sameCommit} with the same code` : ''}  ${r.name}`);
  }
}
