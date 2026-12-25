// Browser helpers of the plotter's `npm run ui`: the browser, one context per area with the session recorders
// (page errors, console errors, requests, storage keys), the page's state read from its own autosave, canvas pixels,
// and waits that each end at a time limit. Every wait polls a condition; none sleeps blindly.

import { spawn, spawnSync, execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright-core';
import { launch } from '../kit/index.mjs';
import { ROOT } from './lib.mjs';

export const PORT = Number(process.env.PLOTTER_PORT) || 3026;
// PLOTTER_HOST=local runs every check on the page's own data core (`?plotterHost=local`, P3c1); otherwise the worker.
// PLOTTER_BROWSER=webkit runs Playwright's WebKit, which has no `OffscreenCanvas`: the page takes `LocalHost` by itself
// (P3c3b, the fallback), so the host checked is `local` without the query flag.
export const BROWSER = process.env.PLOTTER_BROWSER === 'webkit' ? 'webkit' : 'chromium';
export const HOST = process.env.PLOTTER_HOST === 'local' || BROWSER === 'webkit' ? 'local' : 'worker';
export const ROUTE = '/plotter/main' + (process.env.PLOTTER_HOST === 'local' ? '?plotterHost=local' : '');
export const CANVAS = '[data-testid=plotter-canvas]';
export const STAGE = '[data-testid=plotter-canvas-stage]';

/** What the whole session saw; ui.mjs judges it at the end (security.md §7 L1, L3). */
export const session = { requests: [], pageErrors: [], consoleErrors: [], storage: [], downloads: [] };

const up = async (url) => { try { return (await fetch(url, { signal: AbortSignal.timeout(3000) })).ok; } catch { return false; } };

/**
 * The site to test: `given` (a base URL) as it is, else `next build` at the repo root (retried once: Next.js may stop
 * the first build of an agent session when the installed version has an advisory; next-env.d.ts and AGENTS.md are
 * written back if the build changed them) and `next start` on PORT. Returns `{ base, stop }`; `stop` ends the server
 * (also on exit and Ctrl+C). Exits the process when the build fails or the port is taken.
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

/**
 * Edge headless, else Chrome, else Playwright's Chromium; `args` are extra command-line switches. Always signed out
 * and without sync (docs/agent-workflow.md: an Edge profile started directly signs in to the Windows user's account).
 */
export async function launchBrowser(args = []) {
  if (BROWSER === 'webkit') {
    const browser = await webkit.launch({ headless: true });
    return { browser, name: 'playwright webkit', version: browser.version() };
  }
  // Through the shared kit (scripts/harness/kit): one --disable-features that holds Playwright's own list,
  // msImplicitSignin and any of `args`, seen on the browser's own command line before the kit hands the browser over.
  const { browser, channel, version } = await launch({ chromium, args });
  return { browser, name: channel ?? 'playwright chromium', version };
}

/** A fresh context (empty storage) and page on the plotter, with the recorders attached; waits for the first autosave. */
// The studio shell's stored layout (U1b) each area starts from: the Inspector open, as every area before U1b was
// written for (the shell opens it only on a selection when no layout is stored). `layout: null` starts with none.
export const LAYOUT_KEY = 'ys.plotter.layout.v1';
export const INSPECTOR_OPEN = '{"rightOpen":true}';

export async function openArea(browser, base, area, { viewport = { width: 1440, height: 900 }, prepare = null, layout = INSPECTOR_OPEN, mobile = false, start = 'example' } = {}) {
  // `mobile` (U5a): a phone as the shots emulate it: touch, `isMobile` and DPR 3.
  const context = await browser.newContext({ viewport, acceptDownloads: true, ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : {}) });
  if (layout) await context.addInitScript(([k, v]) => { try { if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch { /* opaque origin */ } }, [LAYOUT_KEY, layout]);
  // WebKit knows no clipboard permissions (asking breaks the context): not asked there.
  if (BROWSER !== 'webkit') await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  const page = await context.newPage();
  page.on('pageerror', (e) => session.pageErrors.push({ area, text: String(e.message).slice(0, 300) }));
  page.on('console', (m) => {
    if (m.type() === 'error') session.consoleErrors.push({ area, text: m.text().slice(0, 300), url: m.location()?.url ?? '' });
  });
  page.on('request', (r) => session.requests.push({ area, url: r.url() }));
  page.on('download', (d) => session.downloads.push({ area, name: d.suggestedFilename() }));
  // `prepare(page)`: runs on the site's home page first (same origin), e.g. to leave storage an older page wrote.
  if (prepare) {
    await page.goto(base + '/', { waitUntil: 'load', timeout: 30000 });
    await prepare(page);
  }
  await page.goto(base + ROUTE, { waitUntil: 'load', timeout: 30000 });
  await pageShown(page);
  if (!(await waitFor(page, async () => (await readState(page)) !== null, 6000))) throw new Error('the page wrote no autosave within 6 s');
  const kind = await waitFor(page, () => page.evaluate(() => window.__plotter?.kind ?? null), 12000);
  if (kind !== HOST) throw new Error(`the page runs its data core on ${kind || 'no host'}, not ${HOST}`);
  await whenIdle(page);
  // X1: a page without data shows the start screen; the areas written before it start from the first example, as the
  // page did on load until then (`start: 'keep'` leaves the start screen).
  if (start === 'example') await startExample(page);
  return { context, page };
}

export const START = '[data-testid=plotter-start]';

/**
 * Waits until the page shows its plot or, without data, its start screen. The start screen comes 200 ms after the page on
 * a first visit and hides the plot, so a wait for the plot alone saw it only when the check looked in between: on a busy PC
 * it often waited its 20 s beside a page that was ready (BL768).
 */
export const pageShown = (page, timeout = 20000) => page.waitForSelector(`${START}:visible, ${CANVAS}:visible`, { timeout });

/** Clicks the start screen's first example card when the start screen shows, and waits until it is drawn. */
export async function startExample(page, index = 0) {
  if (!(await page.locator(START).isVisible().catch(() => false))) return false;
  const card = page.locator(`${START} [data-testid=plotter-start-examples] button`).nth(index);
  await card.waitFor({ state: 'visible', timeout: 15000 });
  const before = await readState(page);
  await card.click();
  await page.locator(START).waitFor({ state: 'detached', timeout: 10000 });
  await settle(page, before, (st) => (st?.traces?.length ?? 0) > 0, 4000);
  await whenIdle(page);
  // The page moved the focus to the plot; the areas start as before X1, with nothing focused and the keyboard's
  // starting point at the top (a click on the title bar's heading, then blur).
  await page.locator('[data-testid=plotter-title-bar] h1').click().catch(() => {});
  await page.evaluate(() => document.activeElement?.blur?.());
  return true;
}

/** Records the storage the area left (localStorage, sessionStorage, IndexedDB names), then closes the context. */
export async function closeArea(area, context, page) {
  try {
    // UI_SHOTS=<folder>: a screenshot of each area's last state, for debugging (never into the repo).
    if (process.env.UI_SHOTS && !page.isClosed()) await page.screenshot({ path: `${process.env.UI_SHOTS}/${area.replace(/[^\w.-]+/g, '_')}.png`, scale: 'css' });
    if (!page.isClosed()) {
      const s = await page.evaluate(async () => ({
        local: Object.keys(localStorage),
        session: Object.keys(sessionStorage),
        idb: indexedDB.databases ? (await indexedDB.databases()).map((d) => d.name) : [],
      }));
      session.storage.push({ area, ...s });
    }
  } catch { /* page gone: nothing to record */ }
  await context.close().catch(() => {});
}

/** Polls `cond` (sync or async) every 50 ms until it is truthy or `ms` passes; returns its last value or false. */
export async function waitFor(page, cond, ms = 4000, every = 50) {
  const until = Date.now() + ms;
  for (;;) {
    const v = await cond();
    if (v) return v;
    if (Date.now() > until) return false;
    await page.waitForTimeout(every);
  }
}

// --- state: the page's own autosave (PlotterTool writes it 800 ms after any change of traces, figure or cursors) ---

/**
 * A v2 autosave (`ysplot-v2`, B2b) as the v1 shape the checks read: the active figure's document with its view merged
 * in (as `withView` in lib/plotter/figureView.ts does), its traces, cursors and selected trace. v1 text passes through.
 */
export function autosaveAsV1(w) {
  if (!w || w.schema !== 'ysplot-v2') return w;
  const f = w.figures.find((x) => x.id === w.activeFigureId) ?? w.figures[0];
  const v = f.view ?? {};
  const subs = { ...(f.figure.subplotConfigs ?? {}) };
  for (const [k, lim] of Object.entries(v.subplotYLimits ?? {})) subs[k] = { ...(subs[k] ?? {}), yLeftLim: lim };
  for (const [k, lim] of Object.entries(v.subplotYRightLimits ?? {})) subs[k] = { ...(subs[k] ?? {}), yRightLim: lim };
  const figure = { ...f.figure, xLim: v.xLim ?? null, yLeftLim: v.yLeftLim ?? null, yRightLim: v.yRightLim ?? null };
  if (Object.keys(subs).length) figure.subplotConfigs = subs;
  return { schema: 'ysplot-v1', savedAt: w.savedAt, datasets: w.datasets, traces: f.traces, figure, cursors: f.cursors, selectedTraceId: f.selectedTraceId };
}

/**
 * The page's autosave as it is in IndexedDB (P1b, lib/plotter/idbAutosave.ts): the workspace JSON text (no samples),
 * or with `data` that workspace with its stored datasets put back, samples as number lists (NaN as null, as JSON
 * writes them; 32-bit arrays (`t: 'f32'`) widened, a uniform time axis stored as `time` (P2c) written out as `x`). `null` when there is none. The connection is closed at once, so the page can upgrade the database.
 */
export async function readAutosave(page, data = false) {
  // A save that runs meanwhile may replace the workspace and delete the datasets it no longer names between the reads
  // (each read is its own transaction): such a read is tried again (O3b; the info area met it after the O3a merge).
  for (let attempt = 0; ; attempt++) {
    const r = await readAutosaveOnce(page, data);
    if (r !== RACED) return r;
    if (attempt >= 20) throw new Error('readAutosave: the autosave kept changing while it was read');
    await new Promise((res) => setTimeout(res, 100));
  }
}

const RACED = '<raced>';

async function readAutosaveOnce(page, data) {
  return page.evaluate(async ({ data, RACED }) => {
    const db = await new Promise((res) => {
      const r = indexedDB.open('yotasage_plotter_studio_v1');
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    });
    if (!db) return null;
    const get = (store, q, all = false) => new Promise((res, rej) => {
      const os = db.transaction(store, 'readonly').objectStore(store);
      const r = all ? os.getAll(q) : os.get(q);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    try {
      if (!db.objectStoreNames.contains('sessions')) return null;
      const text = await get('sessions', 'workspace');
      if (typeof text !== 'string' || !data) return text ?? null;
      const w = JSON.parse(text);
      const arr = async (ref) => {
        const chunks = await get('chunks', IDBKeyRange.bound([ref.$a, 0], [ref.$a, Infinity]), true);
        const out = [];
        for (const c of chunks) for (const v of ref.t === 'f32' ? new Float32Array(c) : new Float64Array(c)) out.push(Number.isNaN(v) ? null : v);
        return out;
      };
      w.datasets = [];
      for (const k of w.datasetKeys ?? []) {
        const m = await get('datasets', k);
        if (!m) return RACED;
        if (m.time && !m.x) m.x = Array.from({ length: m.time.n }, (_, i) => m.time.t0 + i * m.time.dt);
        else m.x = await arr(m.x);
        for (const ch of m.channels) {
          ch.values = await arr(ch.values);
          if (ch.digital) ch.digital.times = await arr(ch.digital.times);
        }
        w.datasets.push(m);
      }
      return JSON.stringify(w);
    } finally {
      db.close();
    }
  }, { data, RACED });
}

/** The page's autosave as v1 workspace text, datasets included. */
export async function autosaveText(page) {
  const raw = await readAutosave(page, true);
  return raw === null ? null : JSON.stringify(autosaveAsV1(JSON.parse(raw)));
}

/** `{ savedAt, figure, cursors, traces, selectedTraceId }` of the page's autosave, without the data. */
export async function readState(page) {
  // Parsed here from the text, so own keys such as `__proto__` (a hostile workspace) survive the trip.
  const raw = await readAutosave(page);
  if (raw === null) return null;
  const w = JSON.parse(raw);
  if (w.schema !== 'ysplot-v2') return { savedAt: w.savedAt, figure: w.figure, cursors: w.cursors, traces: w.traces, selectedTraceId: w.selectedTraceId };
  const f = w.figures.find((x) => x.id === w.activeFigureId) ?? w.figures[0];
  const { figure } = autosaveAsV1({ schema: 'ysplot-v2', activeFigureId: 'x', figures: [{ id: 'x', figure: f.figure, view: f.view, traces: [] }] });
  return { savedAt: w.savedAt, figure, view: f.view, cursors: f.cursors, traces: f.traces, selectedTraceId: f.selectedTraceId };
}

/**
 * After an action: waits until the autosave is newer than `before` (the debounce is 800 ms, so 2 s is the limit for
 * "nothing changed"), then until `pred(state)` holds (another `ms`). Returns `{ ok, state }`.
 */
export async function settle(page, before, pred = () => true, ms = 2500) {
  const prev = before?.savedAt;
  await waitFor(page, async () => (await readState(page))?.savedAt !== prev, 2000);
  let last = await readState(page);
  const ok = await waitFor(page, async () => { last = await readState(page); return pred(last); }, ms);
  return { ok: !!ok, state: last };
}

/**
 * Waits for the page's data host (P3c1): `window.__plotter.whenIdle()` resolves once the core has no frame, query or
 * job left and the newest frame is presented (bounded here at 15 s; a page without the hook passes at once).
 */
export async function whenIdle(page, ms = 15000) {
  await page.evaluate((ms) => Promise.race([window.__plotter?.whenIdle(), new Promise((res) => setTimeout(res, ms))]), ms).catch(() => {});
}

/** Runs `n` animation frames after the host is idle, so a redraw scheduled by the last state change has been painted. */
export async function frames(page, n = 3) {
  await frames0(page, 1);
  await whenIdle(page);
  await frames0(page, n);
}

async function frames0(page, n) {
  await page.evaluate((k) => new Promise((res) => { let i = 0; const f = () => (++i >= k ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
}

// --- canvas -----------------------------------------------------------------------------------------------------

export async function canvasBox(page) {
  return page.locator(CANVAS).boundingBox();
}

/**
 * Stores the composite pixels of the stage's base and overlay canvases under `name` in the page, and returns their
 * statistics: `chromatic` counts pixels whose channels differ by more than 60 (trace colours; grid, axes and text are
 * grey), `ink` counts pixels that are not the most common colour (the background).
 */
export async function snap(page, name) {
  await whenIdle(page);
  return page.evaluate((key) => {
    const cs = [...document.querySelectorAll('[data-testid=plotter-canvas-stage] canvas')].slice(0, 2);
    const w = cs[0].width, h = cs[0].height;
    const out = new Uint8ClampedArray(w * h * 4);
    for (const c of cs) {
      const d = c.getContext('2d').getImageData(0, 0, w, h).data;
      for (let i = 0; i < d.length; i += 4) {
        const a = d[i + 3] / 255;
        if (a === 0) continue;
        out[i] = d[i] * a + out[i] * (1 - a); out[i + 1] = d[i + 1] * a + out[i + 1] * (1 - a);
        out[i + 2] = d[i + 2] * a + out[i + 2] * (1 - a); out[i + 3] = 255;
      }
    }
    (window.__snaps ??= {})[key] = { w, h, data: out };
    const counts = new Map();
    let chromatic = 0;
    for (let i = 0; i < out.length; i += 4) {
      const r = out[i], g = out[i + 1], b = out[i + 2];
      if (Math.max(r, g, b) - Math.min(r, g, b) > 60) chromatic++;
      const k = (r << 16) | (g << 8) | b;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const bg = Math.max(...counts.values());
    return { w, h, chromatic, ink: w * h - bg };
  }, name);
}

/**
 * Pixels that differ between two snaps by more than `min` (sum of the three channels; redraws at another sub-pixel
 * offset differ by less, a legend's text and frame by more): their count, bounding box (canvas px), the count in
 * each quadrant (`tl`, `tr`, `bl`, `br`, split at the canvas centre) and the quadrant holding most of them.
 */
export async function diffBox(page, a, b, min = 150) {
  return page.evaluate(([ka, kb, m]) => {
    const A = window.__snaps[ka], B = window.__snaps[kb];
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1, count = 0;
    const q = { tl: 0, tr: 0, bl: 0, br: 0 };
    for (let y = 0; y < A.h; y++) {
      for (let x = 0; x < A.w; x++) {
        const i = (y * A.w + x) * 4;
        const d = Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2]);
        if (d <= m) continue;
        count++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        q[(y < A.h / 2 ? 't' : 'b') + (x < A.w / 2 ? 'l' : 'r')]++;
      }
    }
    const top = Object.entries(q).sort((u, v) => v[1] - u[1])[0];
    return { count, x0, y0, x1, y1, w: A.w, h: A.h, q, quadrant: count ? top[0] : null, share: count ? top[1] / count : 0 };
  }, [a, b, min]);
}

// --- page bits ----------------------------------------------------------------------------------------------------

/** Text of the toasts (role=status in the stage row). */
export async function toasts(page) {
  return page.evaluate(() => [...document.querySelectorAll('[role=status]')].map((e) => e.innerText).join(' | '));
}

/** Pressed tool of the rail (aria-pressed), e.g. 'cursors'. */
export async function activeTool(page) {
  return page.evaluate(() => document.querySelector('[data-testid=plotter-tools] [aria-pressed=true]')?.getAttribute('data-testid')?.replace('plotter-tool-', '') ?? null);
}

/** Opens files through the Data tab's hidden file input; waits for the "Loaded" toast or the busy state to end. */
export async function openFiles(page, paths, ms = 60000) {
  // `paths`: file paths, or `{ name, mimeType, buffer }` payloads (Playwright's setInputFiles takes both).
  // At phone width (U5a) Data & Layers is a sheet: opened from the bottom bar, closed again once the file is open.
  const sheet = !(await page.locator('[data-testid=sidebar-tab-data]').isVisible()) && (await page.locator('[data-testid=plotter-toggle-left-drawer]').isVisible());
  if (sheet) await page.click('[data-testid=plotter-toggle-left-drawer]');
  await page.click('[data-testid=sidebar-tab-data]');
  const input = page.locator('[data-testid=plotter-data-panel] input[type=file][multiple]');
  await input.waitFor({ state: 'attached', timeout: 5000 });
  const t0 = Date.now();
  await input.setInputFiles(paths);
  // A toast says "Loaded …" or "Restored session …"; a refusal shows the load panel's error card (P4b) or the data
  // panel's error banner (a CSS-module class ending in `_errorBanner`) once the open button is no longer busy.
  const done = await waitFor(page, async () => page.evaluate(() => {
    const panel = document.querySelector('[data-testid=plotter-data-panel]');
    const busy = !!panel && [...panel.querySelectorAll('button')].some((b) => b.disabled);
    const toast = [...document.querySelectorAll('[role=status]')].map((e) => e.innerText).join(' | ');
    if (/Loaded|Restored/.test(toast)) return { ok: true, toast };
    // A render error unmounts the whole page (Next.js "Application error"): the canvas is gone.
    if (!document.querySelector('[data-testid=plotter-canvas]')) return { ok: false, crashed: true, error: document.body.innerText.slice(0, 120) };
    // P4b: a file that cannot be read leaves the load panel's error card over the plot (with its fixes).
    const banner = document.querySelector('[data-testid=plotter-load-error]') ?? panel?.querySelector('[class$="_errorBanner"], [class*="_errorBanner "]');
    return banner && !busy ? { ok: false, error: banner.textContent.slice(0, 200), fixes: [...banner.querySelectorAll('[data-fix]')].map((b) => b.dataset.fix) } : null;
  }), ms, 100);
  if (sheet) await page.locator('[data-testid=plotter-sheet-close-left]').click().catch(() => {});
  return { ms: Date.now() - t0, done };
}

/** Text of the Traces tab (the trace list). */
export async function traceListText(page) {
  await page.click('[data-testid=sidebar-tab-traces]');
  await page.waitForSelector('[data-testid=plotter-traces-sidebar]', { timeout: 5000 });
  return page.locator('[data-testid=plotter-traces-sidebar]').innerText();
}

/** Moves the pointer to a point of the canvas given as fractions of its size. */
export async function hover(page, fx, fy) {
  await page.locator(CANVAS).scrollIntoViewIfNeeded();
  const b = await canvasBox(page);
  const p = { x: b.x + b.width * fx, y: b.y + b.height * fy };
  await page.mouse.move(p.x, p.y);
  return p;
}

/** Clicks a fix of the load panel's error card (`data-fix`) and waits as `openFiles` does (P4b). */
export async function applyFix(page, fix, ms = 60000) {
  const t0 = Date.now();
  await page.click(`[data-testid=plotter-load-error] [data-fix="${fix}"]`);
  const done = await waitFor(page, async () => page.evaluate(() => {
    const toast = [...document.querySelectorAll('[role=status]')].map((e) => e.innerText).join(' | ');
    if (/Loaded/.test(toast)) return { ok: true, toast };
    const card = document.querySelector('[data-testid=plotter-load-error]');
    return card ? { ok: false, error: card.textContent.slice(0, 200) } : null;
  }), ms, 100);
  return { ms: Date.now() - t0, done };
}

/** The one Inspector (U2a): opens it on the selected trace with the trace row's Inspect button, then waits for the lane list. */
export async function inspectSelectedTrace(page) {
  const st = await readState(page);
  const i = Math.max(0, st.traces.findIndex((t) => t.id === st.selectedTraceId));
  await page.evaluate(() => document.querySelector('[data-testid=sidebar-tab-traces]')?.click());
  await page.locator('[data-testid=plotter-trace-inspect]').nth(i).click();
  await page.waitForSelector('[data-testid=plotter-inspector-lane]', { timeout: 8000 });
}

/** The lane list of the trace in the Inspector (U2a). */
export const INSPECTOR_LANE = '[data-testid=plotter-inspector-lane]';

/**
 * Chooses `value` in a list (U2b): the plotter's own select (a button with role=combobox, its options in a listbox
 * while open, the value in `data-value`) a toolbar menu (U3a: role=menu, items with `data-value`) or a native `<select>` (the dialogs').
 */
export async function choose(locator, value, opts = {}) {
  const el = locator.first();
  const tag = await el.evaluate((e) => e.tagName);
  if (tag === 'SELECT') return el.selectOption(String(value), opts);
  if ((await el.getAttribute('data-value')) === String(value)) return;
  await el.click(opts);
  // The toolbar's menus (U3a): a button with aria-haspopup=menu, its items menuitemradio with data-value.
  const list = (await el.getAttribute('aria-haspopup')) === 'menu' ? '[role=menu] [role=menuitemradio]' : '[role=listbox] [role=option]';
  await el.page().locator(`${list}[data-value="${String(value)}"]`).first().click(opts);
}

/** The value a list shows: `data-value` of the plotter's own select, else the native select's value. */
export async function valueOf(locator) {
  return locator.first().evaluate((e) => (e.tagName === 'SELECT' ? e.value : e.getAttribute('data-value')));
}

/** The options of the plotter's own select ({ value, label }), read by opening it and closing it with Escape. */
export async function optionsOf(locator) {
  const el = locator.first();
  if ((await el.evaluate((e) => e.tagName)) === 'SELECT') return el.evaluate((e) => [...e.options].map((o) => ({ value: o.value, label: o.textContent })));
  await el.click();
  const opts = await el.page().locator('[role=listbox] [role=option]').evaluateAll((os) => os.map((o) => ({ value: o.dataset.value, label: o.textContent })));
  await el.press('Escape');
  return opts;
}

/** Shows the Figure in the Inspector (U2b: its fields left the dock): Escape clears the selection, the Inspector opens. */
export async function showFigure(page) {
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press('Escape');
  if (!(await page.locator('[data-testid=plotter-right-inspector]').count())) {
    await page.evaluate(() => document.querySelector('[data-testid=plotter-toggle-right-drawer]')?.click());
  }
  await page.waitForSelector('[data-testid=plotter-right-inspector][data-target=figure] [data-testid=plotter-legend-position]', { timeout: 8000 });
}
