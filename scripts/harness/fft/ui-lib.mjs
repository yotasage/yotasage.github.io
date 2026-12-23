// Browser helpers of the FFT harness's `npm run ui`: the site (next build + next start on 3029, or a given base URL),
// the browser, one context per area with the session recorders (requests, page and console errors, storage keys),
// the FFT page's state from its own data-* attributes, waits that each end at a time limit, and the UI table.
//
// The plotter's ui-lib.mjs has the same site and browser helpers, but it fixes the plotter's port and route and loads
// playwright-core from the plotter harness's own node_modules, so importing it would make this harness need the
// plotter's install too; the few generic lines are kept here instead (same behaviour: build retried once, next-env.d.ts
// and AGENTS.md written back, Edge, else Chrome, else Playwright's Chromium).

import { spawn, spawnSync, execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { ROOT } from './lib.mjs';

export const PORT = Number(process.env.FFT_PORT) || 3029;
export const ROUTE = '/fft/main';
export const SHELL = '[data-testid=fft-shell]';

// --- the UI table ---------------------------------------------------------------------------------------------
// PASS, FAIL, XFAIL [finding] (an expected failure: the check states the wanted behaviour and fails today), XPASS (an
// expected failure that passes: the step that fixed it removes the finding), SKIP (with its reason), NOTE.
export const uiRows = [];
const VERBOSE = process.argv.includes('--verbose');

export function check(area, name, ok, detail = '', xfail = '') {
  const status = ok ? (xfail ? 'XPASS' : 'PASS') : xfail ? 'XFAIL' : 'FAIL';
  const r = { area, name, status, finding: xfail, detail: String(detail ?? '') };
  uiRows.push(r);
  if (VERBOSE || status === 'FAIL' || status === 'XPASS') console.log(`  ${status} ${area}: ${name}${r.detail ? ` (${r.detail.slice(0, 200)})` : ''}`);
  return ok;
}
export const skip = (area, name, reason) => uiRows.push({ area, name, status: 'SKIP', finding: '', detail: reason });
export const note = (area, name, detail) => uiRows.push({ area, name, status: 'NOTE', finding: '', detail: String(detail) });

/** An area (or one flow of it) that throws is a FAIL row of that area, not the end of the run. */
export async function guard(area, name, fn) {
  try {
    await fn();
  } catch (e) {
    check(area, `${name}: ran to the end`, false, `threw ${String(e?.message ?? e).split('\n')[0]}`);
  }
}

/**
 * A wait-based check gets one retry (CLAUDE.md, the step brief: no chasing flaky timing). `fn` returns
 * `{ ok, detail }`; the second result counts and the detail says it was retried.
 */
export async function retry(fn) {
  const a = await fn();
  if (a.ok) return a;
  const b = await fn();
  return { ...b, detail: `${b.detail} (retried; first: ${a.detail})` };
}

const COL = { area: 9, name: 72, status: 6 };
export function printUiTable(t0) {
  console.log(`\n${'area'.padEnd(COL.area)} ${'check'.padEnd(COL.name)} status`);
  for (const r of uiRows) {
    const name = r.name.length > COL.name ? r.name.slice(0, COL.name - 1) + '…' : r.name;
    console.log(`${r.area.padEnd(COL.area)} ${name.padEnd(COL.name)} ${r.status}${r.finding ? ` [${r.finding}]` : ''}${r.detail && r.status !== 'PASS' ? `  ${r.detail.slice(0, 160)}` : ''}`);
  }
  const S = ['PASS', 'FAIL', 'XFAIL', 'XPASS', 'SKIP', 'NOTE'];
  const count = (s) => uiRows.filter((r) => r.status === s).length;
  console.log(`\n${S.map((s) => `${s} ${count(s)}`).join('  ')}   (${uiRows.length} rows in ${((performance.now() - t0) / 1000).toFixed(0)} s)`);
  for (const r of uiRows.filter((x) => x.status === 'FAIL' || x.status === 'XPASS')) console.log(`!! ${r.status} ${r.area}: ${r.name}: ${r.detail}`);
  return count('FAIL');
}

// --- the site and the browser ---------------------------------------------------------------------------------
const up = async (url) => { try { return (await fetch(url, { signal: AbortSignal.timeout(3000) })).ok; } catch { return false; } };

/**
 * The site to test: `given` (a base URL) as it is, else `next build` in the worktree (retried once: Next.js may stop
 * the first build of an agent session on an advisory; next-env.d.ts and AGENTS.md written back if the build changed
 * them) and `next start` on PORT. Returns `{ base, stop }`; exits when the build fails or the port is taken.
 */
export async function startSite(given) {
  if (given) return { base: given.replace(/\/$/, ''), stop: () => {} };
  const keep = ['next-env.d.ts', 'AGENTS.md'].map((f) => join(ROOT, f)).filter(existsSync).map((f) => [f, readFileSync(f, 'utf8')]);
  const build = () => spawnSync('npx next build', { cwd: ROOT, stdio: 'inherit', shell: true });
  const tb = performance.now();
  console.log('=== next build');
  let b = build();
  if (b.status !== 0) { console.log('=== next build failed once: retrying (Next.js stops the first build of an agent session on an advisory)'); b = build(); }
  for (const [f, text] of keep) if (readFileSync(f, 'utf8') !== text) writeFileSync(f, text);
  if (b.status !== 0) { console.log('FAILED next build'); process.exit(1); }
  console.log(`=== built in ${((performance.now() - tb) / 1000).toFixed(0)} s`);
  const base = `http://localhost:${PORT}`;
  if (await up(base + ROUTE)) { console.log(`Port ${PORT} is taken: stop what serves it first.`); process.exit(1); }
  let server = spawn(`npx next start -p ${PORT}`, { cwd: ROOT, shell: true, stdio: 'ignore' });
  const stop = () => {
    if (!server) return;
    try { execSync(process.platform === 'win32' ? `taskkill /pid ${server.pid} /T /F` : `kill ${server.pid}`, { stdio: 'ignore' }); } catch { /* gone */ }
    server = null;
  };
  process.on('exit', stop);
  process.on('SIGINT', () => { stop(); process.exit(130); });
  const until = Date.now() + 60000;
  while (!(await up(base + ROUTE))) {
    if (Date.now() > until) { console.log(`FAILED next start did not answer on ${PORT} within 60 s`); stop(); process.exit(1); }
    await new Promise((r) => setTimeout(r, 250));
  }
  return { base, stop };
}

/** Edge headless, else Chrome, else Playwright's Chromium; signed out and without sync (a new Edge profile otherwise
 * signs in to the Microsoft account of the machine, docs/agent-workflow.md). */
export async function launchBrowser(args = []) {
  const tried = [];
  for (const channel of ['msedge', 'chrome', undefined]) {
    try {
      const browser = await chromium.launch({ channel, headless: true, args: ['--disable-sync', '--disable-features=msImplicitSignin', ...args] });
      return { browser, name: channel ?? 'playwright chromium', version: browser.version() };
    } catch (e) { tried.push(`${channel ?? 'chromium'}: ${String(e.message).split('\n')[0]}`); }
  }
  throw new Error(`no browser: ${tried.join('; ')}`);
}

// --- one area -------------------------------------------------------------------------------------------------
/** What the whole session saw; ui.mjs judges it at the end. */
export const session = { requests: [], pageErrors: [], consoleErrors: [], storage: [] };

/** Attaches the session recorders to a page (also a page an area opens later, e.g. a tab a send opens). */
export function record(page, area) {
  page.on('pageerror', (e) => session.pageErrors.push({ area, text: String(e.message).slice(0, 300) }));
  page.on('console', (m) => { if (m.type() === 'error') session.consoleErrors.push({ area, text: m.text().slice(0, 300) }); });
  page.on('request', (r) => session.requests.push({ area, url: r.url() }));
}

/** An `init` entry of openArea that stores `key` = `value` in localStorage before the page's scripts (not on about:blank). */
export const stored = (key, value) => [([k, v]) => { try { localStorage.setItem(k, v); } catch { /* about:blank has no storage */ } }, [key, value]];

/**
 * A fresh context (empty storage) on `route` (the FFT page unless given), with the recorders; `init` scripts run before
 * the page's own (e.g. a stored theme or language); waits until the shell is there and the first analysis is over.
 * X1b-1a: a page without data shows the start screen; `start: 'example'` (the default) clicks its 12-bit ADC card then,
 * as the page opened on that example until then (not when a seeded session was restored); `start: 'none'` leaves it.
 */
export async function openArea(browser, base, area, { viewport = { width: 1280, height: 900 }, init = [], route = ROUTE, downloads = false, device = {}, start = 'example' } = {}) {
  // `device` (U5b-1): more context options, e.g. a phone's { isMobile, hasTouch, deviceScaleFactor }.
  const context = await browser.newContext({ viewport, acceptDownloads: downloads, ...device });
  for (const [fn, arg] of init) await context.addInitScript(fn, arg);
  context.on('page', (p) => record(p, area));
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  await page.goto(base + route, { waitUntil: 'load', timeout: 60_000 });
  if (route === ROUTE) await idle(page, 30_000);
  // X1b-1a: also on the FFT page with a hash or a query (a link, a test switch), which the page used to open on the example.
  if (route.startsWith(ROUTE) && start === 'example') await startExample(page);
  return { context, page };
}

/**
 * X1b-1a: when the start screen shows (the shell's data-start), clicks the card of example `id` and waits until it is
 * analysed and drawn; false when no start screen shows (a restored session), true after the click.
 */
export async function startExample(page, id = 'adc-12bit', ms = 60_000) {
  if (!(await idle(page, 30_000))) throw new Error('the page did not start');
  const d = await shell(page);
  if (d?.start !== '1') return false;
  if ('theory' in d) throw new Error("the start screen is under the Theory tab: open the area with start: 'none'");
  const card = page.locator(`[data-testid=fft-start-example-${id}]`);
  await card.waitFor({ state: 'visible', timeout: 30_000 });
  await card.click();
  if (!(await idle(page, ms, (d) => d.start !== '1' && !!d.result))) throw new Error(`the example ${id} was not analysed within ${ms / 1000} s`);
  // Its session is written 500 ms after the open (D21), so an area's reload right after restores it.
  await waitFor(page, () => page.evaluate(() => { try { return !!localStorage.getItem('ys.fft.session.v1'); } catch { return true; } }), 3000);
  return true;
}

/** Records the storage keys the area left, then closes its context. UI_SHOTS=<folder> keeps a picture of the end. */
export async function closeArea(area, context, page) {
  try {
    if (process.env.UI_SHOTS && !page.isClosed()) await page.screenshot({ path: join(process.env.UI_SHOTS, `fft-${area}.png`) });
    if (!page.isClosed()) {
      const s = await page.evaluate(async () => ({
        local: Object.keys(localStorage),
        session: Object.keys(sessionStorage),
        idb: indexedDB.databases ? (await indexedDB.databases()).map((d) => d.name) : [],
      }));
      session.storage.push({ area, ...s });
    }
  } catch { /* page gone */ }
  await context.close().catch(() => {});
}

// --- the page's state -----------------------------------------------------------------------------------------
/** The shell's data-* (result name, full, n, estimator, window, analysing, df, tone, received…) or null. */
export const shell = (page) => page.evaluate((sel) => { const e = document.querySelector(sel); return e ? { ...e.dataset } : null; }, SHELL);
/** The plot's data-* (tab, view, series, markers, xlim, title) or null. */
export const plot = (page) => page.evaluate(() => { const e = document.querySelector('[data-testid=fft-plot]'); return e ? { ...e.dataset } : null; });

/** Polls `cond` (sync or async) every `every` ms until it is truthy or `ms` passes; returns its last value or false. */
export async function waitFor(page, cond, ms = 4000, every = 50) {
  const until = Date.now() + ms;
  for (;;) {
    const v = await cond();
    if (v) return v;
    if (Date.now() > until) return false;
    await page.waitForTimeout(every);
  }
}

/** U2a-3a: true when the page shows no plot or its plot is drawn through the scene (its chunk is loaded). */
const sceneDrawn = (page) => page.evaluate(() => { const e = document.querySelector('[data-testid=fft-plot]'); return !e || (e.dataset.scene === 'ready' && !!e.dataset.drawn); });

/**
 * Waits until the shell is there with no analysis running (and `pred(shell)` holds) and the plot, if any, is drawn
 * through the scene (U2a-3a); the shell's data or false.
 */
export const idle = (page, ms = 30_000, pred = () => true) =>
  waitFor(page, async () => { const d = await shell(page); return d && d.analysing === '0' && pred(d) && (await sceneDrawn(page)) ? d : null; }, ms, 50);

/**
 * U1c-2a: chooses `value` in the setup's list with test id `id` (the plotter's PlSelect: a button that opens a listbox)
 * as a visitor would, by clicking it and the option; nothing when it already holds the value.
 */
export async function pick(page, id, value) {
  const btn = page.locator(`[data-testid=${id}]`);
  if ((await btn.getAttribute('data-value')) === String(value)) return;
  await btn.scrollIntoViewIfNeeded();
  await btn.click();
  await page.locator(`[data-testid=${id}-list] [role=option][data-value="${value}"]`).click();
}

/** Opens the toolbar menu with test id `id` (U1c-2b: `fft-export-menu`, `fft-show-menu`) unless it is open. */
export async function openMenu(page, id) {
  const btn = page.locator(`[data-testid=${id}]`);
  if ((await btn.getAttribute('aria-expanded')) !== 'true') await btn.click();
  await page.locator(`[data-testid=${id}-panel]`).waitFor();
}

// --- the phone layout (U5a) ------------------------------------------------------------------------------------
/** The open phone sheet ('left' Data & Setup, 'right' Results, 'dock'), or null. */
export const openSheetId = (page) => page.evaluate(() => document.querySelector('[data-testid=fft-shell]')?.dataset.sheet ?? null);

/** At phone width: opens the bottom sheet `id` from the bottom bar unless it is open, and waits out its entrance. */
export async function openSheet(page, id) {
  if ((await openSheetId(page)) !== id) await page.locator(`[data-testid=fft-toggle-${id}]`).click();
  await page.waitForFunction((s) => document.querySelector('[data-testid=fft-shell]')?.dataset.sheet === s, id, { timeout: 5000 });
  await page.waitForTimeout(250);
}

/** At phone width: opens the top bar's More panel unless it is open. */
export async function openMore(page) {
  const btn = page.locator('[data-testid=fft-phone-more]');
  if ((await btn.getAttribute('aria-expanded')) !== 'true') await btn.click();
  await page.locator('[data-testid=fft-phone-more-panel]').waitFor();
}

/** At phone width: chooses the plot view `id` (spectrum, time, harmonics, window, intnoise) in the top bar's view menu. */
export async function phoneView(page, id) {
  await openMenu(page, 'fft-view-menu');
  await page.locator(`[data-testid=fft-plot-tab-${id}]`).click();
}

// --- the Export dialog (E1d-1) ------------------------------------------------------------------------------------
/** The dialog's format of a label the areas used with the old Export menu ("SVG", "Vector PDF", …), or the format itself. */
export const EXPORT_FORMAT = { 'PNG (300 dpi)': 'png', PNG: 'png', SVG: 'svg', 'Vector PDF': 'pdf', 'Publication bundle': 'bundle', 'TikZ (.tex)': 'tikz', TikZ: 'tikz', 'Matplotlib (.zip)': 'mpl', 'Matplotlib ZIP': 'mpl' };
export const EXPORT_DIALOG = '[data-testid=fft-export-dialog]';

/** Opens the Export dialog with the toolbar's Export button (on a phone in More) unless it is open; waits for its figure. */
export async function openExport(page) {
  if (!(await page.locator(EXPORT_DIALOG).count())) {
    const btn = page.locator('[data-testid=fft-export-open]');
    if (!(await btn.isVisible()) && (await page.locator('[data-testid=fft-phone-more]').isVisible())) await openMore(page);
    await btn.click();
  }
  await page.waitForSelector(`${EXPORT_DIALOG}[data-figure=ready]`, { timeout: 60_000 });
}

/** Closes the Export dialog with its close button (when open) and waits until it is gone. */
export async function closeExport(page) {
  if (!(await page.locator(EXPORT_DIALOG).count())) return;
  await page.locator('[data-testid=fft-export-close]').click();
  await page.waitForSelector(EXPORT_DIALOG, { state: 'detached', timeout: 10_000 });
}

/**
 * Saves the figure as `label` ("SVG", "Vector PDF", … or a format id: png, svg, pdf, bundle, tikz, mpl) through the
 * Export dialog (E1d-1, in place of U1c-2b's menu): opens it, picks the format, presses Download, waits for the file,
 * and closes the dialog (`keep` leaves it open). Returns the download.
 */
export async function exportFigure(page, label, { keep = false } = {}) {
  const fmt = EXPORT_FORMAT[label] ?? label;
  await openExport(page);
  await page.locator(`[data-testid=fft-export-fmt-${fmt}]`).click();
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.locator('[data-testid=fft-export-download]').click()]);
  if (!keep) await closeExport(page);
  return dl;
}

/**
 * E1e: opens the Export dialog through a card's one "Export…" link (`card` 'results': the Results card, at Results
 * CSV; 'compare': the Compare dock, at Compare CSV) and waits until the Data file it opened at is shown.
 */
export async function openExportFrom(page, card) {
  await page.locator(`[data-testid=fft-${card}-export]`).click();
  await page.waitForSelector(`${EXPORT_DIALOG}[data-kind=data] [data-testid=fft-export-data][data-file]`, { timeout: 30_000 });
}

/**
 * E1e: saves the Data format `fmt` (results-csv, results-json, results-tex, results-md, compare-csv, compare-tex)
 * through the Export dialog (open, or opened by the toolbar): picks it, waits for its file, presses Download and
 * returns the download (`keep` leaves the dialog open).
 */
export async function exportData(page, fmt, { keep = false } = {}) {
  await openExport(page);
  await page.locator(`[data-testid=fft-export-fmt-${fmt}]`).click();
  await page.waitForSelector(`${EXPORT_DIALOG}[data-format=${fmt}] [data-testid=fft-export-data][data-file]`, { timeout: 30_000 });
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.locator('[data-testid=fft-export-download]').click()]);
  if (!keep) await closeExport(page);
  return dl;
}

/** The option texts of the setup's list with test id `id` (opens it, reads them, closes it with Escape). */
export async function pickOptions(page, id) {
  await page.locator(`[data-testid=${id}]`).click();
  const list = page.locator(`[data-testid=${id}-list] [role=option]`);
  await list.first().waitFor();
  const texts = await list.allTextContents();
  await page.keyboard.press('Escape');
  return texts;
}

/** A screenshot of the page, at most 1000 px wide, into UI_SHOTS when set (never into the repo). */
export async function shot(page, name) {
  if (!process.env.UI_SHOTS) return;
  const w = page.viewportSize().width;
  if (w <= 1000) { await page.screenshot({ path: join(process.env.UI_SHOTS, name) }); return; }
  const png = await page.screenshot();
  const view = await page.context().newPage();
  await view.setViewportSize({ width: 1000, height: 100 });
  await view.setContent(`<body style="margin:0"><img id="i" style="width:1000px;display:block" src="data:image/png;base64,${png.toString('base64')}"></body>`);
  await view.waitForFunction(() => document.getElementById('i').complete);
  await view.locator('#i').screenshot({ path: join(process.env.UI_SHOTS, name) });
  await view.close();
}

/** A float64 `.npy` of `values` (a Float64Array), as the moved window and coherent checks open. */
export function npyFloat64(values) {
  let header = `{'descr': '<f8', 'fortran_order': False, 'shape': (${values.length},), }`;
  const pre = 10;
  while ((pre + header.length + 1) % 64 !== 0) header += ' ';
  header += '\n';
  const out = Buffer.alloc(pre + header.length + values.length * 8);
  out.write('\x93NUMPY', 0, 'latin1');
  out[6] = 1;
  out[7] = 0;
  out.writeUInt16LE(header.length, 8);
  out.write(header, pre, 'latin1');
  Buffer.from(values.buffer, values.byteOffset, values.byteLength).copy(out, pre + header.length);
  return out;
}
