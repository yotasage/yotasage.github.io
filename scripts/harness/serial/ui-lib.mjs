// Browser helpers of the serial monitor's `npm run ui` (S5a1): the site (next build, then next start on 3050, or a given
// base URL), one browser context per area with the fake Web Serial and the session recorders (page errors, console
// errors, requests), waits that each end at a time limit, frame-time recording and percentiles. After the plotter's
// ui-lib.mjs (copied, not imported: research-reuse.md "Harness").

import { execSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { installFakeSerial, PORT, ROOT } from './lib.mjs';

export const ROUTE = '/serial-monitor/main';
export const session = { requests: [], pageErrors: [], consoleErrors: [] };
/** Screenshots go here (SERIAL_SHOTS, else .local/serial-shots in the worktree, git-ignored). */
export const SHOTS = process.env.SERIAL_SHOTS || join(ROOT, '.local', 'serial-shots');

const up = async (url) => {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(3000) })).ok;
  } catch {
    return false;
  }
};

/** `given` as it is, else `next build` (retried once: an agent session's first build may stop on an advisory;
 * next-env.d.ts and AGENTS.md written back) and `next start -p 3050`. Returns `{ base, stop }`. */
export async function startSite(given) {
  if (given) return { base: given.replace(/\/$/, ''), stop: () => {} };
  const keep = ['next-env.d.ts', 'AGENTS.md'].map((f) => join(ROOT, f)).filter(existsSync).map((f) => [f, readFileSync(f, 'utf8')]);
  const build = () => spawnSync('npx next build', { cwd: ROOT, stdio: 'inherit', shell: true });
  const tb = performance.now();
  console.log('=== next build');
  let b = build();
  if (b.status !== 0) {
    console.log('=== next build failed once: retrying');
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
      // gone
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

/**
 * A fresh context and page on the serial monitor with the fake Web Serial (unless `serial: false`, which also takes
 * the browser's own away), the latency probe, the clipboard and the recorders. `probe`: installs
 * `window.__serialProbe` before the page's scripts (terminalView.ts reads it once).
 */
export async function openArea(browser, base, area, { viewport = { width: 1440, height: 900 }, serial = true, probe = false, theme = 'light', bundle, init, lang, examples = false, fake = {} } = {}) {
  // UI_LOCALE (BL565): the browser's language for numbers and dates (`nb-NO` writes 16 318), as on a computer whose
  // Edge is not in English; without it Playwright's own (en-US)
  const context = await browser.newContext({ viewport, ...(process.env.UI_LOCALE ? { locale: process.env.UI_LOCALE } : {}) });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  if (serial) await installFakeSerial(context, { bundle, ...fake });
  else await context.addInitScript(() => {
    delete Navigator.prototype.serial;
  });
  await context.addInitScript(([th, pr]) => {
    try {
      localStorage.setItem('site.theme', th);
    } catch {
      // opaque origin
    }
    if (pr) window.__serialProbe = { lat: [], last: -1 };
  }, [theme, probe]);
  // S6a: the language the page starts in (the site's `site.lang`), set once per context so a switch the area makes
  // lasts through its reloads; without it the page starts in its default, English
  if (lang) await context.addInitScript((l) => {
    try {
      if (!sessionStorage.getItem('harness.lang')) {
        localStorage.setItem('site.lang', l);
        sessionStorage.setItem('harness.lang', l);
      }
    } catch {
      // opaque origin
    }
  }, lang);
  // S6c1 (D280): an example sets up its loggers and tiles on its first open; the areas written before that open the
  // examples as already set up (their rows count the loggers and tiles they make), unless they ask for `examples`.
  if (!examples) await context.addInitScript(() => {
    try {
      if (localStorage.getItem('serial.examplesSeen') === null) {
        localStorage.setItem('serial.examplesSeen', JSON.stringify(['lab-board', 'weather-station', 'gps-receiver', 'booting-gadget', 'command-console', 'flaky-sensor', 'fire-hose']));
      }
    } catch {
      // opaque origin
    }
  });
  // S5e1: a script of the area's own before the page's (`logs` hides the folder picker as Firefox has none).
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  page.on('pageerror', (e) => session.pageErrors.push({ area, text: String(e.message).slice(0, 300) }));
  page.on('console', (m) => {
    if (m.type() === 'error') session.consoleErrors.push({ area, text: m.text().slice(0, 300) });
  });
  page.on('request', (r) => session.requests.push({ area, url: r.url() }));
  // S5c3: the leave warning while a logger runs (D11) is accepted, so a reload goes on as a visitor's "Leave" would
  page.on('dialog', (d) => void (d.type() === 'beforeunload' ? d.accept() : d.dismiss()).catch(() => undefined));
  await page.goto(base + ROUTE, { waitUntil: 'load', timeout: 60000 });
  await page.waitForSelector('[data-testid=serial-shell]', { timeout: 30000 });
  return { context, page };
}

/** Polls `cond` every `every` ms until truthy or `ms` passes; returns its last value or false. */
export async function waitFor(page, cond, ms = 5000, every = 50) {
  const until = Date.now() + ms;
  for (;;) {
    const v = await cond();
    if (v) return v;
    if (Date.now() > until) return false;
    await page.waitForTimeout(every);
  }
}

/** V0 (R23): shows the right sidebar with the toolbar's toggle when it is hidden and has a tab to show (the Inspector
 * head's hide button and the closed rail's show button are gone). Returns whether the sidebar shows. */
export async function showRight(page) {
  const sel = '[data-testid=serial-toggle-right]';
  if (!(await page.locator(sel).count())) return false;
  if ((await page.getAttribute(sel, 'aria-pressed')) !== 'true' && (await page.isEnabled(sel))) await page.click(sel);
  return (await page.getAttribute(sel, 'aria-pressed')) === 'true';
}

/** The mirror's counts of a source (null before it exists). */
export function mirrorOf(page, id) {
  return page.evaluate((i) => {
    const m = window.__serial?.client?.mirrors.get(i);
    return m ? { first: m.first, end: m.end, size: m.size, state: m.state.kind } : null;
  }, id);
}

/** The rows drawn: [line text in the time-less text span] of visible rows, top to bottom. */
export function drawnRows(page) {
  return page.evaluate(() => {
    const rows = [...document.querySelectorAll('[data-testid=serial-rows] > div')].filter((r) => !r.hidden);
    const layer = document.querySelector('[data-testid=serial-layer]').getBoundingClientRect();
    return rows
      .map((r) => ({ rect: r.getBoundingClientRect(), text: r.children[2]?.textContent ?? '', time: r.children[0]?.textContent ?? '', cls: r.className }))
      .filter((r) => r.rect.bottom > layer.top + 1 && r.rect.top < layer.bottom - 1)
      .map((r) => ({ text: r.text, time: r.time, cls: r.cls, top: r.rect.top - layer.top, h: r.rect.height }));
  });
}

/** Starts recording animation-frame intervals in the page; `stopFrames` returns them (ms). */
export function startFrames(page) {
  return page.evaluate(() => {
    const f = { ts: [], on: true };
    window.__frames = f;
    const step = (t) => {
      if (!f.on) return;
      f.ts.push(t);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

export function stopFrames(page) {
  return page.evaluate(() => {
    const f = window.__frames;
    f.on = false;
    return f.ts.slice(1).map((t, i) => t - f.ts[i]);
  });
}

export function pct(a, p) {
  if (a.length === 0) return NaN;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
}

export const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : String(x));

/** A screenshot under SHOTS. */
export async function shot(page, name) {
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
}
