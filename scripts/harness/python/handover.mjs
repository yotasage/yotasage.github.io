// The old address of the Python playground on the main site (docs/python/move.md PM4, M5 and M6):
//   node handover.mjs [--no-build]          (npm run handover; PYTHON_BROWSERS=edge,firefox to choose, default edge)
// Builds the main site's export (out/, no standalone switch) unless --no-build, serves it on http://localhost:3023 and
// checks in each browser that:
//   - the home card links to https://python.yotasage.com/python/main as a plain link;
//   - /python/main is the hand-over page (moved, files and settings start empty, a link to the new address), noindex;
//   - with the old playground's service worker (/python/coi-sw.js, scope /python/) registered and controlling the
//     page, /python/main unregisters it and forwards to the new address with the query and hash kept;
//   - without JavaScript the page still shows the link, and the link leads to the new address;
//   - /python/harness is the same hand-over page: it requests no Python (/pyodide/, /python/*.js) and leaves no
//     service worker registered (PM5; the engine harness is built only for the standalone site).
// The new address is answered by a stub page: nothing is fetched from python.yotasage.com.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium, firefox, webkit } from 'playwright-core';

import { startHarnessServers } from './servers.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '../../..');
const outDir = join(repoRoot, 'out');
const noBuild = process.argv.includes('--no-build');
const BROWSERS = (process.env.PYTHON_BROWSERS || 'edge').split(',').map((s) => s.trim()).filter(Boolean);
const NEW_URL = 'https://python.yotasage.com/python/main';
const STUB = '<!DOCTYPE html><title>python.yotasage.com stub</title><p>stub</p>';

let passed = 0;
const failures = [];
async function check(browserName, name, fn) {
  let result;
  try {
    result = await fn();
  } catch (err) {
    result = err instanceof Error ? err.message.split('\n')[0] : String(err);
  }
  if (result === true) {
    passed += 1;
    console.log(`  PASS [${browserName}] ${name}`);
  } else {
    failures.push(`[${browserName}] ${name}: ${result}`);
    console.log(`  FAIL [${browserName}] ${name}: ${result}`);
  }
}

function launch(name) {
  if (name === 'edge') return chromium.launch({ channel: 'msedge', args: ['--disable-sync', '--disable-features=msImplicitSignin'] });
  if (name === 'firefox') return firefox.launch();
  if (name === 'webkit') return webkit.launch();
  throw new Error(`Unknown browser: ${name}`);
}

/** Answers every request to the new origin with a stub page, and records them. */
async function stubNewOrigin(context) {
  const hits = [];
  await context.route('https://python.yotasage.com/**', (route) => {
    hits.push(route.request().url());
    return route.fulfill({ status: 200, contentType: 'text/html', body: STUB });
  });
  return hits;
}

async function pythonRegistrations(page) {
  return page.evaluate(async () => {
    const regs = await navigator.serviceWorker.getRegistrations();
    return regs.map((r) => new URL(r.scope).pathname);
  });
}

async function runBrowser(browserName, browser, baseUrl) {
  // 1. Home card and the hand-over page's HTML.
  {
    const context = await browser.newContext();
    await stubNewOrigin(context);
    const page = await context.newPage();
    await check(browserName, 'home card links to the new address as a plain link', async () => {
      await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
      const card = page.locator(`a[href="${NEW_URL}"]`).first();
      await card.waitFor({ state: 'visible', timeout: 10000 });
      if ((await page.locator('a[href="/python/main"]').count()) > 0) return 'a link to /python/main is still on the home page';
      return true;
    });
    await check(browserName, '/python/main is the hand-over page (moved, start empty, link, noindex)', async () => {
      const res = await page.request.get(`${baseUrl}/python/main`);
      const html = await res.text();
      const want = [
        'The Python Playground has moved',
        'Files and settings start empty at the new address',
        `href="${NEW_URL}"`,
        'data-testid="python-moved-link"',
        'name="robots" content="noindex',
      ];
      const missing = want.filter((w) => !html.includes(w));
      if (missing.length > 0) return `missing: ${missing.join(' | ')}`;
      if (html.includes('python-w1-dialog') || html.includes('data-testid="python-run"')) return 'the playground is rendered';
      return true;
    });
    await context.close();
  }

  // 2. The old service worker is unregistered and the visitor is forwarded with the query and hash.
  {
    const context = await browser.newContext();
    const hits = await stubNewOrigin(context);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await check(browserName, 'old /python/ service worker unregistered, forwarded with ?net= and #', async () => {
      await page.goto(`${baseUrl}/licenses`, { waitUntil: 'domcontentloaded' });
      const state = await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.register('/python/coi-sw.js', { scope: '/python/' });
        const deadline = Date.now() + 10000;
        while (!reg.active && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
        return { active: Boolean(reg.active), scope: new URL(reg.scope).pathname };
      });
      if (!state.active || state.scope !== '/python/') return `old service worker did not start: ${JSON.stringify(state)}`;

      // Served through the old worker, as a returning visitor's browser would.
      await page.goto(`${baseUrl}/python/main?net=off#keep`, { waitUntil: 'commit' });
      await page.waitForURL((u) => u.origin === 'https://python.yotasage.com', { timeout: 15000 });
      const landed = page.url();
      if (landed !== `${NEW_URL}?net=off#keep`) return `forwarded to ${landed}`;

      await page.goto(`${baseUrl}/licenses`, { waitUntil: 'domcontentloaded' });
      const left = await pythonRegistrations(page);
      if (left.includes('/python/')) return `the /python/ service worker is still registered: ${JSON.stringify(left)}`;
      if (errors.length > 0) return `page errors: ${errors.join(' | ')}`;
      return hits.length > 0 || 'the new address was never requested';
    });
    await context.close();
  }

  // 3. Without JavaScript the page still says where the playground is, and its link leads there.
  {
    const context = await browser.newContext({ javaScriptEnabled: false });
    await stubNewOrigin(context);
    const page = await context.newPage();
    await check(browserName, 'without JavaScript: the page stays and its link leads to the new address', async () => {
      await page.goto(`${baseUrl}/python/main`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1500);
      if (new URL(page.url()).pathname !== '/python/main') return `left the page: ${page.url()}`;
      const link = page.getByTestId('python-moved-link');
      await link.waitFor({ state: 'visible', timeout: 5000 });
      await Promise.all([page.waitForURL((u) => u.origin === 'https://python.yotasage.com', { timeout: 10000 }), link.click()]);
      return page.url() === NEW_URL || `the link went to ${page.url()}`;
    });
    await context.close();
  }

  // 4. /python/harness on this site is the hand-over page too: no engine, no Python, no service worker (PM5).
  {
    const context = await browser.newContext();
    await stubNewOrigin(context);
    const page = await context.newPage();
    const pythonRequests = [];
    page.on('request', (req) => {
      const u = new URL(req.url());
      if (u.origin !== baseUrl) return;
      if (u.pathname.startsWith('/pyodide/') || /^\/python\/.+\.js$/.test(u.pathname)) pythonRequests.push(u.pathname);
    });
    await check(browserName, '/python/harness: hand-over page, no Python loaded, no service worker left', async () => {
      const html = await (await page.request.get(`${baseUrl}/python/harness`)).text();
      if (!html.includes('The Python Playground has moved') || !html.includes('name="robots" content="noindex')) {
        return 'the HTML is not the noindex hand-over page';
      }
      if (html.includes('harness-status') || html.includes('Python Engine Harness')) return 'the engine harness is rendered';
      await page.goto(`${baseUrl}/python/harness`, { waitUntil: 'domcontentloaded' });
      await page.waitForURL((u) => u.origin === 'https://python.yotasage.com', { timeout: 15000 });
      if (page.url() !== NEW_URL) return `forwarded to ${page.url()}`;
      await page.goto(`${baseUrl}/licenses`, { waitUntil: 'domcontentloaded' });
      const regs = await pythonRegistrations(page);
      if (regs.length > 0) return `service workers registered: ${JSON.stringify(regs)}`;
      return pythonRequests.length === 0 || `Python files requested: ${pythonRequests.join(', ')}`;
    });
    await context.close();
  }

  // 5. On a phone the page has no sideways scroll.
  {
    const context = await browser.newContext({ viewport: { width: 375, height: 812 }, javaScriptEnabled: false });
    const page = await context.newPage();
    await check(browserName, 'phone width (375 px): no horizontal overflow', async () => {
      await page.goto(`${baseUrl}/python/main`, { waitUntil: 'domcontentloaded' });
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      return over <= 0 || `overflows by ${over} px`;
    });
    await context.close();
  }
}

if (!noBuild || !existsSync(join(outDir, 'python', 'main.html'))) {
  console.log('=== Building the main site export (npm run build:export, no standalone switch) ===');
  const env = { ...process.env };
  delete env.NEXT_PUBLIC_PYTHON_STANDALONE;
  const build = spawnSync(process.execPath, [join(repoRoot, 'scripts', 'build-export.mjs')], { cwd: repoRoot, stdio: 'inherit', env });
  if (build.status !== 0) {
    console.error('FAILED: build-export.mjs');
    process.exit(1);
  }
}

const servers = await startHarnessServers(outDir, { primaryPort: 3023, secondaryPort: 3024 });
try {
  for (const b of BROWSERS) {
    console.log(`\n=== Python hand-over page (${b}) ===`);
    const browser = await launch(b);
    try {
      await runBrowser(b, browser, servers.primaryOrigin);
    } finally {
      await browser.close().catch(() => {});
    }
  }
} finally {
  await servers.stop();
}

console.log(`\nhandover: ${passed} passed, ${failures.length} failed.`);
for (const f of failures) console.log(`  - ${f}`);
process.exit(failures.length > 0 ? 1 : 0);
