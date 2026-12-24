// After a push (T5 of docs/testing/review-2026-12.md): is what was pushed what visitors get, and does it work?
//
//   npm run check:live                    waits for GitHub's runs of origin/main's commit, then checks the site
//   … -- --no-wait                        the site only
//   … -- --base http://127.0.0.1:3000     another address than https://yotasage.github.io (footers not compared)
//   … -- --only /hash/main,/chmod/main    these routes only
//
// 1. The deploy run of the commit ends well (asked with `gh`, at most 25 minutes); a failed one is shown with the
//    first lines that failed. The engine checks' run (checks.yml) is waited for too; its failure counts here.
// 2. Every route of page-meta.json is fetched past the cache and its footer must have the commit and the content hash
//    this checkout gives, so the checkout must be at the pushed commit with no other changes to the site's files.
//    The Python playground's own files must be gone (scripts/prune-main-export.mjs; that step of the deploy may fail
//    without stopping it) and its old service worker still there for returning visitors.
// 3. In a browser each tool opens without errors or requests elsewhere, and those of tasks.mjs do one task (the same
//    tasks as `npm run check:pages` does on the local export; one marked `notLive` waits until it is published).
//
// Exit code 1 when anything fails. The browser, the waits and the count come from the shared kit (scripts/harness/kit:
// Edge signed out, playwright-core from the plotter harness, `npm install` there first).

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { desktop, harness, launch, ROOT, settle, waitFor, watchPage } from '../kit/index.mjs';
import { REMOVED } from '../../prune-main-export.mjs';
import { doTask, TASKS } from './tasks.mjs';

const args = process.argv.slice(2);
const after = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
const LIVE = 'https://yotasage.github.io';
const base = (after('--base') ?? LIVE).replace(/\/$/, '');
const only = after('--only')?.split(',');
const isLive = base === LIVE;
const sh = (cmd, ...a) => execFileSync(cmd, a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
const elsewhere = isLive ? '' : ` --base ${base}`;
const h = harness('site-live', { alone: (name) => (name.startsWith('/') ? `npm run check:live -- --no-wait${elsewhere} --only ${name}` : `npm run check:live${elsewhere ? ` --${elsewhere}` : ''}`) });

// ---------------------------------------------------------------------------------------------------------------
// 1. GitHub's runs

const sha = isLive ? sh('git', 'ls-remote', 'origin', 'refs/heads/main').split(/\s/)[0] : '';
const DEPLOY = 'Deploy Next.js site to Pages';

async function waitForRuns() {
  let said = '';
  let runs = [];
  try {
    await waitFor(`GitHub's runs of ${sha.slice(0, 8)} to end`, () => {
      runs = JSON.parse(sh('gh', 'run', 'list', '--commit', sha, '--json', 'databaseId,workflowName,status,conclusion,attempt'));
      const line = runs.map((r) => `${r.workflowName}: ${r.conclusion || r.status}`).join(', ') || 'no run yet';
      if (line !== said) console.log(`${new Date().toTimeString().slice(0, 8)}  ${said = line}`);
      return runs.some((r) => r.workflowName === DEPLOY) && runs.every((r) => r.status === 'completed');
    }, { timeout: 25 * 60_000, every: 15_000, saw: () => said });
  } catch {
    h.check('GitHub\'s runs end within 25 minutes', false, said);
    return false;
  }
  for (const r of runs) {
    const detail = [];
    if (r.conclusion !== 'success') {
      detail.push(`ended with ${r.conclusion} (gh run view ${r.databaseId})`);
      const log = sh('gh', 'run', 'view', String(r.databaseId), '--log-failed').split('\n').map((l) => l.split('\t').pop().replace(/^\S+Z /, ''));
      for (const l of log.filter((x) => /^not ok|^\s+error: |FAIL|error TS|##\[error\]/.test(x)).slice(0, 12)) detail.push(l.slice(0, 240));
    }
    h.check(`GitHub: ${r.workflowName}`, r.conclusion === 'success', detail);
  }
  return runs.find((r) => r.workflowName === DEPLOY).conclusion === 'success';
}

if (isLive) {
  console.log(`origin/main is ${sha.slice(0, 8)}`);
  if (args.includes('--no-wait')) h.skip('GitHub\'s runs', 'not asked about: --no-wait');
  else if (!(await waitForRuns())) console.log('The site is still the deploy before; it is checked against this commit all the same.');
}

// ---------------------------------------------------------------------------------------------------------------
// 2. What is published

sh(process.execPath, 'scripts/generate-page-meta.mjs');
const meta = JSON.parse(readFileSync(join(ROOT, 'lib/generated/page-meta.json'), 'utf8'));
const routes = Object.keys(meta.routes).filter((r) => !only || only.includes(r)).sort();
if (routes.length === 0) h.check('there is a route to check', false, only ? `none of ${only.join(', ')} is a route` : 'page-meta.json has no route');

if (isLive) {
  const PAGES = `all ${routes.length} pages are the pushed ones (commit and content hash)`;
  const dirty = sh('git', 'status', '--porcelain', '--', 'pages', 'components', 'lib', 'styles', 'public');
  const pushed = sh('git', 'rev-parse', 'HEAD') === sha && dirty === '';
  h.check('this checkout is the pushed commit', pushed, 'it is not (or it has changes), so the footers cannot be told right from wrong: push or check out origin/main first');
  if (!pushed) h.skip(PAGES, 'this checkout is not the pushed commit');
  else {
    const old = [];
    for (let i = 0; i < routes.length; i += 8) {
      await Promise.all(routes.slice(i, i + 8).map(async (route) => {
        const want = meta.routes[route];
        const res = await fetch(`${base}${route}?check=${sha.slice(0, 8)}-${Date.now()}`, { signal: AbortSignal.timeout(30_000) }).catch((e) => ({ ok: false, status: e.message }));
        if (!res.ok) { old.push(`${route} (${res.status})`); return; }
        const html = await res.text();
        const commit = /\/commit\/([0-9a-f]+)/.exec(html)?.[1];
        if (commit !== want.commitShort || !html.includes(want.contentHash.slice(0, 8))) old.push(`${route} (${commit ?? 'no commit'}, wanted ${want.commitShort})`);
      }));
    }
    h.check(PAGES, old.length === 0, old.length ? `${old.length} are not: ${old.slice(0, 8).join('; ')}${old.length > 8 ? '; …' : ''}` : '');
  }
  if (!only) {
    const status = (path) => fetch(`${base}/${path}?check=${sha.slice(0, 8)}-${Date.now()}`, { method: 'HEAD', signal: AbortSignal.timeout(30_000) }).then((r) => r.status, (e) => e.message);
    const gone = ['pyodide/pyodide.asm.wasm', 'python/rt/runner.py', ...REMOVED.filter((p) => !p.endsWith('/'))];
    const wrong = [];
    for (const path of gone) { const s = await status(path); if (s !== 404) wrong.push(`/${path} answers ${s}, not 404`); }
    const sw = await status('python/coi-sw.js');
    if (sw !== 200) wrong.push(`/python/coi-sw.js answers ${sw}, not 200`);
    h.check('the Python playground\'s files are left out, its old service worker is there', wrong.length === 0, wrong.length ? [...wrong.slice(0, 4), 'see the step "Leave out the Python playground\'s files" of the deploy run'] : '');
  }
}

// ---------------------------------------------------------------------------------------------------------------
// 3. The tools

const { browser } = await launch();

async function openTool(route) {
  const context = await desktop(browser, { locale: 'en-GB' });
  const page = await context.newPage();
  const watch = watchPage(page, { base });
  const errors = [];
  const task = TASKS[route]?.notLive ? null : TASKS[route];
  let said = '';
  try {
    page.setDefaultTimeout(10_000);
    await page.goto(base + route, { waitUntil: 'load', timeout: 45_000 });
    await waitFor('the hydrated footer', () => page.evaluate(() => !!document.querySelector('footer') && !!window.next?.router?.isReady), { timeout: 20_000, every: 100 });
    if (task) said = (await doTask(page, task)) ?? '';
    else await settle('no error or request elsewhere just after the tool is up', 500);
  } catch (e) {
    errors.push(String(e.message).split('\n')[0]);
  } finally {
    await context.close();
  }
  const bad = [...watch.problems(), ...errors];
  h.check(route, bad.length === 0, bad.length ? bad.slice(0, 4) : task ? said : TASKS[route]?.notLive ? `(opened only; its task is not for the live site yet: ${TASKS[route].notLive})` : '(opened only)');
}

// The Python playground's old address forwards to its own site (scripts/harness/python has its checks).
// Every tool, and the other pages that have a task (the home page, two PDF tools).
const tools = routes.filter((r) => (r.endsWith('/main') || TASKS[r]) && r !== '/python/main');
if (!only) {
  const strays = Object.keys(TASKS).filter((t) => !tools.includes(t));
  h.check('every task of tasks.mjs is for a route', strays.length === 0, strays.map((t) => `tasks.mjs has ${t}, which is not a route`));
}
for (const route of tools) await openTool(route);

const { failed } = h.counts();
console.log(failed ? '' : `\nAll well: ${tools.length} pages opened (every tool, and the other pages with a task), ${tools.filter((t) => TASKS[t] && !TASKS[t].notLive).length} of them did a task.`);
await h.exit({ expect: tools.length });
