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
// 3. In a browser each tool opens without errors or requests elsewhere, and those of tasks.mjs do one task.
//
// Exit code 1 when anything fails. Uses playwright-core from the plotter harness (`npm install` there first).

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './serve.mjs';
import { TASKS } from './tasks.mjs';

const args = process.argv.slice(2);
const after = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
const LIVE = 'https://yotasage.github.io';
const base = (after('--base') ?? LIVE).replace(/\/$/, '');
const only = after('--only')?.split(',');
const isLive = base === LIVE;
const sh = (cmd, ...a) => execFileSync(cmd, a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const failures = [];
const fail = (what) => { failures.push(what); console.log(`FAIL  ${what}`); };

// ---------------------------------------------------------------------------------------------------------------
// 1. GitHub's runs

const sha = isLive ? sh('git', 'ls-remote', 'origin', 'refs/heads/main').split(/\s/)[0] : '';
const DEPLOY = 'Deploy Next.js site to Pages';

async function waitForRuns() {
  const limit = Date.now() + 25 * 60_000;
  let said = '';
  for (;;) {
    const runs = JSON.parse(sh('gh', 'run', 'list', '--commit', sha, '--json', 'databaseId,workflowName,status,conclusion,attempt'));
    const deploy = runs.find((r) => r.workflowName === DEPLOY);
    const line = runs.map((r) => `${r.workflowName}: ${r.conclusion || r.status}`).join(', ') || 'no run yet';
    if (line !== said) console.log(`${new Date().toTimeString().slice(0, 8)}  ${said = line}`);
    if (deploy && runs.every((r) => r.status === 'completed')) {
      for (const r of runs.filter((x) => x.conclusion !== 'success')) {
        fail(`${r.workflowName} ended with ${r.conclusion} (gh run view ${r.databaseId})`);
        const log = sh('gh', 'run', 'view', String(r.databaseId), '--log-failed').split('\n').map((l) => l.split('\t').pop().replace(/^\S+Z /, ''));
        for (const l of log.filter((x) => /^not ok|^\s+error: |FAIL|error TS|##\[error\]/.test(x)).slice(0, 12)) console.log(`        ${l.slice(0, 240)}`);
      }
      return deploy.conclusion === 'success';
    }
    if (Date.now() > limit) { fail('the runs did not end within 25 minutes'); return false; }
    await sleep(15_000);
  }
}

if (isLive) {
  console.log(`origin/main is ${sha.slice(0, 8)}`);
  if (!args.includes('--no-wait') && !(await waitForRuns())) console.log('The site is still the deploy before; it is checked against this commit all the same.');
}

// ---------------------------------------------------------------------------------------------------------------
// 2. What is published

sh(process.execPath, 'scripts/generate-page-meta.mjs');
const meta = JSON.parse(readFileSync(join(ROOT, 'lib/generated/page-meta.json'), 'utf8'));
const routes = Object.keys(meta.routes).filter((r) => !only || only.includes(r)).sort();
if (routes.length === 0) fail('no route to check');

if (isLive) {
  const dirty = sh('git', 'status', '--porcelain', '--', 'pages', 'components', 'lib', 'styles', 'public');
  if (sh('git', 'rev-parse', 'HEAD') !== sha || dirty !== '') fail('this checkout is not the pushed commit (or has changes), so the footers cannot be told right from wrong: push or check out origin/main first');
  else {
    const old = [];
    for (let i = 0; i < routes.length; i += 8) {
      await Promise.all(routes.slice(i, i + 8).map(async (route) => {
        const want = meta.routes[route];
        const res = await fetch(`${base}${route}?check=${sha.slice(0, 8)}-${Date.now()}`, { signal: AbortSignal.timeout(30_000) }).catch((e) => ({ ok: false, status: e.message }));
        if (!res.ok) { fail(`${route}: ${res.status}`); return; }
        const html = await res.text();
        const commit = /\/commit\/([0-9a-f]+)/.exec(html)?.[1];
        if (commit !== want.commitShort || !html.includes(want.contentHash.slice(0, 8))) old.push(`${route} (${commit ?? 'no commit'}, wanted ${want.commitShort})`);
      }));
    }
    if (old.length) fail(`${old.length} of ${routes.length} pages are not the pushed ones: ${old.slice(0, 8).join('; ')}${old.length > 8 ? '; …' : ''}`);
    else console.log(`ok    all ${routes.length} pages are the pushed ones (commit and content hash)`);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// 3. The tools

const { chromium } = await import(pathToFileURL(join(ROOT, 'scripts/harness/plotter/node_modules/playwright-core/index.mjs')).href);
let browser = null;
for (const channel of ['msedge', 'chrome', undefined]) {
  try { browser = await chromium.launch({ channel, headless: true, args: ['--disable-sync', '--disable-features=msImplicitSignin'] }); break; } catch { /* the next one */ }
}
if (!browser) { fail('no browser'); process.exit(1); }

/** The page's text and its fields' values. */
const shown = (page) => page.evaluate(() => [document.body.innerText, ...[...document.querySelectorAll('input,textarea,output')].map((e) => e.value)].join('\n'));
const has = (text, answer) => (typeof answer === 'string' ? text.includes(answer) : answer.test(text));

async function openTool(route) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-GB' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`error: ${String(e.message).split('\n')[0]}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text().split('\n')[0].slice(0, 200)}`); });
  page.on('request', (r) => { if (!r.url().startsWith(`${base}/`) && !/^(data|blob):/.test(r.url())) errors.push(`request elsewhere: ${r.url().slice(0, 120)}`); });
  const task = TASKS[route];
  try {
    page.setDefaultTimeout(10_000);
    await page.goto(base + route, { waitUntil: 'load', timeout: 45_000 });
    await page.waitForFunction(() => !!document.querySelector('footer') && !!window.next?.router?.isReady, null, { timeout: 20_000 });
    if (task) {
      if (has(await shown(page), task.answer)) errors.push(`the answer ${task.answer} was there before the task`);
      await task.run(page);
      const limit = Date.now() + 10_000;
      while (!has(await shown(page), task.answer)) {
        if (Date.now() > limit) throw new Error(`the answer ${task.answer} did not come`);
        await sleep(100);
      }
    } else await sleep(500);
  } catch (e) {
    errors.push(String(e.message).split('\n')[0]);
  } finally {
    await context.close();
  }
  if (errors.length) fail(`${route}: ${[...new Set(errors)].slice(0, 4).join('; ')}`);
  else console.log(`ok    ${route}${task ? '' : ' (opened only)'}`);
}

// The Python playground's old address forwards to its own site (scripts/harness/python has its checks).
const tools = routes.filter((r) => r.endsWith('/main') && r !== '/python/main');
for (const t of Object.keys(TASKS)) if (!only && !tools.includes(t)) fail(`tasks.mjs has ${t}, which is not a route`);
for (const route of tools) await openTool(route);
await browser.close();

console.log(failures.length ? `\n${failures.length} FAILED:\n  ${failures.join('\n  ')}` : `\nAll well: ${tools.length} tools opened, ${tools.filter((t) => TASKS[t]).length} of them did a task.`);
process.exit(failures.length ? 1 : 0);
