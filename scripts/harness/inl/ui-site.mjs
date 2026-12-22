// The site and the browser of `npm run ui` (split from ui.mjs in K27c): `next build` + `next start`, Edge, a fresh page with
// recorders, and the page helpers the areas are given (the summary's wait, a drop, the logs' and the readout's rows).

import { spawn, spawnSync, execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(here, '..', '..', '..');
export const OUT = join(here, 'out');
// E2a: INL_UI_PORT moves the server (the phase 10 worktree runs on 3029 beside phase 9's 3028).
const PORT = Number(process.env.INL_UI_PORT) || 3028;
const ROUTE = '/inl-dnl/main';
const require = createRequire(import.meta.url);
const pwPath = join(ROOT, 'scripts', 'harness', 'plotter', 'node_modules', 'playwright-core');
if (!existsSync(pwPath)) {
  console.log(`playwright-core not found at ${pwPath}: run npm install in scripts/harness/plotter first (the plotter harness's own dependency).`);
  process.exit(1);
}
const { chromium } = require(pwPath);
mkdirSync(OUT, { recursive: true });

// Edge must not sign in to the Windows user's Microsoft account (BL506). The last --disable-features wins, so
// Playwright's own list (chromiumSwitches.ts, 1.65) is repeated here.
export const EDGE_ARGS = [
  '--disable-sync',
  `--disable-features=${[
    'msImplicitSignin', 'AvoidUnnecessaryBeforeUnloadCheckSync', 'DestroyProfileOnBrowserClose', 'HttpsUpgrades',
    'HttpsFirstBalancedModeAutoEnable', 'LensOverlay', 'MediaRouter', 'PaintHolding', 'ThirdPartyStoragePartitioning',
    'AvoidCorsURLLoaderRestartOnRedirect', 'TcpPortRandomizationWin', 'OptimizationHints', 'NetworkTimeServiceQuerying',
    'AimEnabled', 'PreconnectToSearch', 'msForceBrowserSignIn', 'msEdgeUpdateLaunchServicesPreferredVersion',
  ].join(',')}`,
];

// ── Site and browser ─────────────────────────────────────────────────────────────────────────────────────────────
async function up(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(2000) });
    return r.ok;
  } catch {
    return false;
  }
}

/** `given`: a base URL that is served already (no build then). */
export async function startSite(given) {
  if (given) return { base: given.replace(/\/$/, ''), stop: () => {} };
  const keep = ['next-env.d.ts', 'AGENTS.md'].map((f) => join(ROOT, f)).filter(existsSync).map((f) => [f, readFileSync(f, 'utf8')]);
  const build = () => spawnSync('npx next build', { cwd: ROOT, stdio: 'inherit', shell: true });
  console.log('=== next build');
  const tb = performance.now();
  let b = build();
  if (b.status !== 0) {
    console.log('=== next build failed once: retrying (Next.js stops the first build of an agent session on an advisory)');
    b = build();
  }
  for (const [f, text] of keep) if (readFileSync(f, 'utf8') !== text) writeFileSync(f, text);
  if (b.status !== 0) {
    console.log('FAILED next build');
    process.exit(1);
  }
  console.log(`=== built in ${((performance.now() - tb) / 1000).toFixed(0)} s`);
  const base = `http://localhost:${PORT}`;
  if (await up(base + ROUTE)) {
    console.log(`Port ${PORT} is taken: stop what serves it first.`);
    process.exit(1);
  }
  let server = spawn(`npx next start -p ${PORT}`, { cwd: ROOT, shell: true, stdio: 'ignore' });
  const stop = () => {
    if (!server) return;
    try {
      execSync(process.platform === 'win32' ? `taskkill /pid ${server.pid} /T /F` : `kill ${server.pid}`, { stdio: 'ignore' });
    } catch {
      /* gone */
    }
    server = null;
  };
  process.on('exit', stop);
  process.on('SIGINT', () => {
    stop();
    process.exit(130);
  });
  const until = Date.now() + 60000;
  while (!(await up(base + ROUTE))) {
    if (Date.now() > until) {
      console.log(`FAILED next start did not answer on ${PORT} within 60 s`);
      stop();
      process.exit(1);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return { base, stop };
}

export async function launch() {
  for (const channel of ['msedge', 'chrome']) {
    try {
      return { browser: await chromium.launch({ channel, headless: true, args: EDGE_ARGS }), name: channel };
    } catch {
      /* next */
    }
  }
  throw new Error('neither Edge nor Chrome could be started');
}

/** A fresh context and page with recorders: requests outside the site, page errors, console errors. */
export async function openPage(browser, base, ctxOpts = {}, query = '') {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...ctxOpts });
  const page = await context.newPage();
  const rec = { outside: [], errors: [], console: [] };
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(base) && !/^(data|blob):/.test(u)) rec.outside.push(u);
  });
  page.on('pageerror', (e) => rec.errors.push(String(e.message).slice(0, 200)));
  page.on('console', (m) => {
    if (m.type() === 'error') rec.console.push(m.text().slice(0, 200));
  });
  await page.goto(base + ROUTE + query, { waitUntil: 'load' });
  await page.locator('[data-testid=inl-shell]').waitFor({ timeout: 20000 });
  return { context, page, rec };
}

/** Waits until the summary shows `logs` log cards (and the pair or clock chip when asked), not busy; ms or null. */
export async function waitSummary(page, { logs = 2, chip = true, pair = false, ms = 30000 } = {}) {
  try {
    const h = await page.waitForFunction(
      ({ logs, chip, pair }) => {
        const sum = document.querySelector('[data-testid=inl-summary]');
        if (!sum || sum.dataset.busy !== 'false') return null;
        if (document.querySelectorAll('[data-testid=inl-summary-log]').length < logs) return null;
        if (chip && !document.querySelector('[data-testid=inl-clock-chip]')) return null;
        if (pair && !document.querySelector('[data-testid=inl-summary-pair]')) return null;
        return performance.now() - (window.__inlT0 ?? 0);
      },
      { logs, chip, pair },
      { timeout: ms, polling: 'raf' },
    );
    return await h.jsonValue();
  } catch {
    return null;
  }
}

/** Drops files on the canvas region as a browser does (DataTransfer with File objects); the drop time is __inlT0. */
export async function dropFiles(page, files) {
  await page.evaluate(async (list) => {
    const dt = new DataTransfer();
    for (const f of list) {
      const bin = atob(f.b64);
      const u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      dt.items.add(new File([u], f.name, { lastModified: f.lastModified ?? Date.now() }));
    }
    const target = document.querySelector('[data-testid=inl-stage]');
    window.__inlT0 = performance.now();
    target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, files);
}

export const readout = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-testid=inl-summary-pair], [data-testid=inl-summary-log]')].map((c) => {
      const rows = Object.fromEntries([...c.querySelectorAll('[data-k]')].map((r) => [r.dataset.k, r.querySelector('dd').textContent]));
      return { name: c.dataset.name, ...rows };
    }),
  );

export const logsInfo = (page) =>
  page.evaluate(() => ({
    logs: [...document.querySelectorAll('[data-testid=inl-log]')].map((l) => ({
      name: l.dataset.name,
      parts: [...l.querySelectorAll('[data-testid=inl-part]')].map((p) => p.dataset.part),
      reasons: [...l.querySelectorAll('[data-testid=inl-reason]')].map((r) => r.dataset.kind),
    })),
    pair: document.querySelector('[data-testid=inl-pair]')?.dataset.state ?? null,
    chip: document.querySelector('[data-testid=inl-clock-chip]')?.textContent ?? null,
    aheadMs: Number(document.querySelector('[data-testid=inl-clock-chip]')?.dataset.aheadMs ?? NaN),
  }));

export const noOverflow = (page) => page.evaluate(() => ({ sw: document.documentElement.scrollWidth, bw: document.body.scrollWidth, w: window.innerWidth }));
