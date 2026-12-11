// The FFT tool's performance budgets: `npm run perf [base URL] [-- --budget=B-SETTING,B-HOVER] [--runs=5]`
// (docs/fft/performance.md, step S1c). Without a base URL: `next build` in the worktree (retried once; next-env.d.ts and
// AGENTS.md written back) and `next start` on 3029, stopped at the end; with one, the build is skipped. Every budget
// of performance.md §1 has a row; each measured budget runs `--runs` times (default 5), every run in a fresh Edge
// (headless, 1440×900, phone rows in mobile emulation with 4× CPU slowdown), and the table gives the median and the
// p95 over the runs of the judged value with the budget and PASS / OVER / XFAIL [finding] / XPASS / SKIP [reason] /
// FAIL (the measurement itself broke). A budget whose feature does not exist yet is XFAIL naming its finding; a
// measured XFAIL that meets its budget prints XPASS (the step that fixed it removes the finding). Exit 1 only on FAIL;
// OVER is today's baseline until a step sets the budget as a gate.
//
// Measurements: long tasks from PerformanceObserver('longtask'); the time of a setting or a file to its result from the
// shell's data-* changes (perf-lib PERF_INIT `__sh`, to the next animation frame after the settled result); hover
// frames from a Chromium trace (main-thread work per frame); memory through a COOP/COEP proxy
// (`measureUserAgentSpecificMemory`); first-load JS as scripts/harness/site/firstload.mjs (gzip level 9). The large
// fixtures are made once in fixtures/out/ (fixtures/perf.mjs; `npm run fixtures -- --perf` ahead).

import { cpus } from 'node:os';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './lib.mjs';
import { closeExport, EXPORT_DIALOG, EXPORT_FORMAT, idle, launchBrowser, openExport, ROUTE, startExample, startSite } from './ui-lib.mjs';
import { perfFixtures } from './fixtures/perf.mjs';
import {
  PERF_INIT, traced, drivePan, driveHover, driveTouchPan, firstLoadJs, frameStats, longTasks, mainThreadBusy, median, memoryNow, ms, now, q, settledAfter,
  startIsolatedProxy, withLimit,
} from './perf-lib.mjs';

const args = process.argv.slice(2);
const given = args.find((a) => !a.startsWith('--'));
const ONLY = args.find((a) => a.startsWith('--budget='))?.slice(9).split(',').map((s) => s.trim().toUpperCase()).map((s) => (s.startsWith('B-') ? s : `B-${s}`));
const RUNS = Number(args.find((a) => a.startsWith('--runs='))?.slice(7)) || 5;
const VIEW = { width: 1440, height: 900 };
const PROXY_PORT = 3031;
const LIMIT = 180_000;
const N1M = 1 << 20;
const N10M = 10_000_000;
/** B-JS: the compressed first-load JavaScript of /fft/main measured in S1c (notes-S1c.md); the budget is 75 % of it. */
const JS_BASELINE_KB = 335.3;

const F = perfFixtures();
let browser = null;
let base = '';
let proxy = null;
const open = new Set();

// --- pages ----------------------------------------------------------------------------------------------------
/**
 * A fresh context on the FFT page (or `url`), with PERF_INIT, after the example's first analysis. X1b-1a: the page
 * starts on the start screen; `start: 'example'` (the default) clicks its 12-bit ADC card, `start: 'none'` leaves it.
 */
async function newPage({ url = base, mobile = false, downloads = false, start = 'example' } = {}) {
  const context = await browser.newContext(mobile
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, acceptDownloads: downloads }
    : { viewport: VIEW, acceptDownloads: downloads });
  open.add(context);
  await context.addInitScript(PERF_INIT);
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  await page.goto(url + ROUTE, { waitUntil: 'load', timeout: 60_000 });
  if (!(await idle(page, 30_000))) throw new Error('the page did not start');
  if (start === 'example') await startExample(page);
  await page.waitForTimeout(300);
  return { context, page };
}
async function closePage(p) {
  if (!p) return;
  open.delete(p.context);
  await p.context.close().catch(() => {});
}

/**
 * Sets a list or an input as a visitor's one change would; returns the page time before it. A list is the setup's
 * PlSelect (U1c-2a): it is opened first and the time taken just before the option's click, as a native select's change
 * was; an input gets one input event and a blur (D19, A4a: a field commits on blur).
 */
const setField = (page, sel, val) => page.evaluate(async ([s, v]) => {
  const el = document.querySelector(s);
  if (!el) throw new Error(`no ${s}`);
  if (el.getAttribute('role') === 'combobox') {
    el.click();
    const list = `[data-testid="${el.dataset.testid}-list"] [role=option][data-value="${v}"]`;
    let opt = null;
    for (let i = 0; i < 200 && !(opt = document.querySelector(list)); i++) await new Promise((r) => setTimeout(r, 10));
    if (!opt) throw new Error(`no option ${v} in ${s}`);
    const t = performance.now();
    opt.click();
    return t;
  }
  const t = performance.now();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  return t;
}, [sel, String(val)]);

/** One committed change and its settled result: `{ ms, worker, task, rec }` (null `rec` when it did not settle). */
async function apply(page, sel, val, pred = 'true', limit = 120_000) {
  const t0 = await setField(page, sel, val);
  const rec = await settledAfter(page, t0, { pred, limit });
  if (!rec) throw new Error(`${sel} = ${val} did not settle within ${limit / 1000} s`);
  const lt = await longTasks(page, t0, rec.painted);
  return { ms: rec.painted - t0, worker: rec.ms, task: lt.max, tasks: lt.count, rec };
}
const fieldValue = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return e ? (e.dataset.value ?? e.value) : null; }, sel);
/** Applies `val` only when the field holds something else. */
async function ensure(page, sel, val, pred) {
  if ((await fieldValue(page, sel)) === String(val)) return null;
  return apply(page, sel, val, pred);
}

/** Opens a fixture file and waits for its spectrum: `{ ms, worker, task, tasks }`. */
async function openFile(page, fx, limit = 120_000) {
  const t0 = await now(page);
  await page.locator('input[type=file]').first().setInputFiles(fx.file);
  const rec = await settledAfter(page, t0, { pred: `r.full === ${fx.n}`, needBusy: false, limit });
  if (!rec) throw new Error(`${fx.name} was not shown within ${limit / 1000} s`);
  const lt = await longTasks(page, t0, rec.painted);
  return { ms: rec.painted - t0, worker: rec.ms, task: lt.max, tasks: lt.count };
}

/** The 2^20-point DFT of the coherent 16-bit tone with Hann (B-SETTING, B-HOVER, B-EXPORT, B-LONG). */
async function toneDft(page) {
  await openFile(page, F.tone1M);
  await ensure(page, '[data-testid=fft-est]', 'dft', "r.est === 'dft'");
  await ensure(page, '#fft-n', N1M, `r.n === ${N1M}`);
  await ensure(page, '[data-testid=fft-window]', 'hann', "r.window === 'hann'");
}
/** Welch over all 10 M samples with `k` segments. */
async function noiseWelch(page, k) {
  await ensure(page, '[data-testid=fft-est]', 'welch', "r.est === 'welch'");
  await ensure(page, '#fft-n', N10M, `r.n === ${N10M}`);
  await ensure(page, '#fft-w-seg', k);
}

/**
 * Saves the figure as `label` (a format id or the old menu's label) and waits for its download: `{ ms, task }` (page
 * clock, Download pressed to the file). E1d-1: through the Export dialog, opened, at `preset` when given (a preset id of
 * lib/plotter/exportPresets.ts, chosen in its setup) and with the format and the preview ready before the clock
 * starts; closed after the file.
 */
async function exportTimed(page, label, preset) {
  const fmt = EXPORT_FORMAT[label] ?? label;
  await openExport(page);
  if (preset && (await page.locator(EXPORT_DIALOG).getAttribute('data-preset')) !== preset) {
    await page.locator('#export-size-preset').selectOption(preset);
    await page.waitForSelector(`${EXPORT_DIALOG}[data-preset="${preset}"][data-figure=ready]`, { timeout: 60_000 });
  }
  await page.locator(`[data-testid=fft-export-fmt-${fmt}]`).click();
  await page.waitForSelector(`${EXPORT_DIALOG}[data-preview=ready]`, { timeout: 60_000 });
  await page.waitForTimeout(100);
  const { out, busy } = await mainThreadBusy(page, async () => {
    const t0 = await now(page);
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.locator('[data-testid=fft-export-download]').click()]);
    const t1 = await now(page);
    await dl.delete().catch(() => {});
    return { t0, t1 };
  });
  const lt = await longTasks(page, out.t0, out.t1);
  await closeExport(page);
  return { ms: out.t1 - out.t0, task: lt.max, busy, t0: out.t0, t1: out.t1 };
}

/**
 * E1d-2: the Export dialog's opening on the open spectrum: `{ build, task, prepared }`: the figure's build (the dialog's
 * `data-build-ms`, with the caption as stored), the longest main-thread task from Export… to the figure, and whether
 * the dialog showed "Preparing the figure" before that build (`fft-export-wait[data-what=figure]`).
 */
async function exportOpenTimed(page) {
  await closeExport(page);
  await page.evaluate(() => {
    window.__prep = false;
    const mo = new MutationObserver(() => { if (document.querySelector('[data-testid=fft-export-wait][data-what=figure]')) window.__prep = true; });
    mo.observe(document.body, { childList: true, subtree: true });
    window.__prepMo = mo;
  });
  const t0 = await now(page);
  await openExport(page);
  const t1 = await now(page);
  const build = Number(await page.locator(EXPORT_DIALOG).getAttribute('data-build-ms'));
  const prepared = await page.evaluate(() => { window.__prepMo?.disconnect(); return window.__prep; });
  const lt = await longTasks(page, t0, t1);
  return { build, task: lt.max, prepared };
}

/**
 * E2c-2: a report format chosen in the open dialog (a fresh page: its chunk, pdf-lib and STIX Two arrive first), from
 * its click until its file is made (both timed in the page): `{ ms, task, shown }`, `shown` whether a wait was on screen (the dialog's wait row, the page's
 * floating wait or the chunk's "Loading…"), watched by a MutationObserver (a slowed or busy page skips frames).
 */
async function reportTimed(page, fmt) {
  await page.evaluate((f) => {
    window.__rep = { wait: false, clickAt: 0, doneAt: 0 };
    const sel = `[data-testid=fft-export-report][data-format=${f}]`;
    const seen = () => {
      if (document.querySelector('[data-testid=fft-export-wait], [data-testid=fft-wait][data-shown=true], [data-testid=fft-lazy-loading]')) window.__rep.wait = true;
      if (!window.__rep.doneAt && document.querySelector(sel)?.dataset.file) window.__rep.doneAt = performance.now();
    };
    const mo = new MutationObserver(seen);
    mo.observe(document.body, { childList: true, subtree: true, attributes: true });
    window.__repMo = mo;
    // The click itself (Playwright's own checks before it are not the visitor's wait).
    document.querySelector(`[data-testid=fft-export-fmt-${f}]`).addEventListener('click', () => { window.__rep.clickAt = performance.now(); }, { capture: true, once: true });
  }, fmt);
  await page.locator(`[data-testid=fft-export-fmt-${fmt}]`).click();
  await page.waitForSelector(`[data-testid=fft-export-report][data-format=${fmt}]:not([data-file=""])`, { timeout: 60_000 });
  const r = await page.evaluate(() => { window.__repMo?.disconnect(); return window.__rep; });
  const lt = await longTasks(page, r.clickAt, r.doneAt);
  return { ms: r.doneAt - r.clickAt, task: lt.max, shown: r.wait };
}

let shared = null;
/** The run's page with the tone's 2^20-point DFT, made once per run for B-SETTING, B-HOVER and B-EXPORT. */
async function tonePage() {
  if (shared) return shared;
  shared = await newPage({ downloads: true });
  await toneDft(shared.page);
  return shared;
}

// --- the budgets, in the order of performance.md §1 -------------------------------------------------------------
const ROWS = [
  {
    // F3 (BL344): measured since A4a's draft and commit (P29). "50e6" typed into fs key by key at a visitor's pace
    // (120 ms apart) with the field's text selected first, then 600 ms more of the field held (a pause before the
    // commit); the analyses are the shell's busy records in that time and the tasks the renderer main thread's
    // `RunTask` in a Chromium trace (the longtask API reports only tasks over 50 ms). Tab then commits it: one analysis.
    id: 'B-TYPE', fixture: 'the first example', budget: '0 analyses while typing; no task > 16 ms', key: 'task',
    judge: (v) => v.analyses === 0 && v.task <= 16 && v.commits >= 1 && v.fs === 1,
    show: (v) => `${v.analyses} analyses while typing, max task ${ms(v.task)} (${v.over} over 16 ms) over ${v.keys} keys; Tab: ${v.commits} analysis, settled ${ms(v.ms)} after it${v.fs ? ', fs 50 MHz' : ', fs not 50 MHz'}`,
    async measure() {
      const p = await newPage();
      try {
        const { page } = p;
        const t = page.locator('[data-testid=fft-setup-toggle-record][aria-expanded=false]');
        if (await t.count()) await t.click();
        await page.locator('#fft-fs').scrollIntoViewIfNeeded();
        await page.locator('#fft-fs').click();
        await page.keyboard.press('Control+A');
        await idle(page, 30_000);
        const text = '50e6';
        const { out, events } = await traced(page, async () => {
          const t0 = await page.evaluate(() => { performance.mark('ty:0'); return performance.now(); });
          for (const k of text) {
            await page.keyboard.type(k);
            await page.waitForTimeout(120);
          }
          await page.waitForTimeout(600);
          const t1 = await page.evaluate(() => { performance.mark('ty:1'); return performance.now(); });
          return { t0, t1 };
        });
        const m0 = events.find((e) => e.name === 'ty:0');
        const m1 = events.find((e) => e.name === 'ty:1');
        if (!m0 || !m1) throw new Error('the trace has no typing marks');
        const tasks = events.filter((e) => e.name === 'RunTask' && e.ph === 'X' && e.pid === m0.pid && e.tid === m0.tid && e.ts + (e.dur ?? 0) > m0.ts && e.ts < m1.ts).map((e) => (e.dur ?? 0) / 1000);
        const analyses = await page.evaluate(([a, b]) => window.__sh.filter((r) => r.t > a && r.t <= b && r.a === '1').length, [out.t0, out.t1]);
        const tc = await now(page);
        await page.keyboard.press('Tab');
        const rec = await settledAfter(page, tc, { limit: 60_000 });
        const commits = await page.evaluate((a) => window.__sh.filter((r) => r.t > a && r.a === '1').length, tc);
        const fsText = String(await page.evaluate(() => document.querySelector('#fft-fs')?.value ?? ''));
        const fs = /^50(?:e6|\s*M|000000)/i.test(fsText.trim()) ? 1 : 0;
        return { analyses, task: tasks.length ? Math.max(...tasks) : 0, over: tasks.filter((d) => d > 16).length, keys: text.length, commits, ms: rec ? rec.painted - tc : NaN, fs };
      } finally { await closePage(p); }
    },
  },
  {
    id: 'B-SETTING', fixture: 'tone 2^20, 16 bit, DFT', budget: '≤ 250 ms; no task > 50 ms', key: 'ms',
    judge: (v) => v.ms <= 250 && v.task <= 50,
    show: (v) => `${ms(v.ms)} (worker ${ms(v.worker)}, page ${ms(v.ms - v.worker)}), max task ${ms(v.task)}`,
    async measure() {
      const { page } = await tonePage();
      const r = await apply(page, '[data-testid=fft-window]', 'blackman-harris', "r.window === 'blackman-harris'");
      await apply(page, '[data-testid=fft-window]', 'hann', "r.window === 'hann'");
      return { ms: r.ms, worker: r.worker, task: r.task };
    },
  },
  {
    id: 'B-WELCH', fixture: 'noise-white 10 M, K = 64', budget: '≤ 1.5 s; share and time left shown', key: 'ms',
    // The site's rule (lib/waits, D32) shows a time left once a wait has run 1 s with at least 0.5 s left: a Welch that
    // ends before 1.5 s may show none (P1a's cost model no longer over-estimates it).
    judge: (v) => v.ms <= 1500 && Number.isFinite(v.shareAt) && (Number.isFinite(v.leftAt) || v.ms < 1500),
    show: (v) => `${ms(v.ms)} (worker ${ms(v.worker)}), share at ${ms(v.shareAt)}, time left at ${ms(v.leftAt)}, max task ${ms(v.task)}`,
    async measure() {
      const p = await newPage();
      try {
        await openFile(p.page, F.noiseWav);
        await noiseWelch(p.page, 32);
        await p.page.evaluate(() => {
          window.__wt = { share: null, left: null };
          window.__wi = setInterval(() => {
            const w = document.querySelector('[data-testid=fft-wait]');
            if (!w || w.dataset.shown !== 'true') return;
            const t = performance.now();
            if (window.__wt.share === null && w.dataset.progress) window.__wt.share = t;
            if (window.__wt.left === null && w.dataset.left) window.__wt.left = t;
          }, 10);
        });
        const r = await apply(p.page, '#fft-w-seg', 64);
        const w = await p.page.evaluate(() => { clearInterval(window.__wi); return window.__wt; });
        const t0 = r.rec.painted - r.ms;
        return { ms: r.ms, worker: r.worker, task: r.task, shareAt: w.share === null ? NaN : w.share - t0, leftAt: w.left === null ? NaN : w.left - t0 };
      } finally { await closePage(p); }
    },
  },
  {
    id: 'B-CANCEL', fixture: 'noise-white 10 M, Welch', budget: 'old work stops ≤ 50 ms', key: 'stop',
    judge: (v) => v.stop <= 50 && v.ok === 1,
    show: (v) => `old job stopped ${ms(v.stop)} after the newer setting (the worker's word), newer result ${ms(v.ms)} after it${v.ok ? '' : ', newer result missing'}`,
    async measure() {
      // P1a (E34): a setting while a Welch runs; the client marks the newer request (`fft-cancel-asked`) and the
      // worker's word that the old job stopped at its next slice (`fft-cancel-done`).
      const p = await newPage();
      try {
        await openFile(p.page, F.noiseWav);
        await noiseWelch(p.page, 32);
        await p.page.evaluate(() => performance.clearMarks());
        await setField(p.page, '#fft-w-seg', 64);
        await p.page.waitForFunction(() => document.querySelector('[data-testid=fft-shell]')?.getAttribute('data-analysing') === '1', null, { timeout: 5000 });
        await p.page.waitForTimeout(250);
        const t0 = await setField(p.page, '#fft-w-seg', 48);
        // Busy already (the cancelled job's wait): the next settled state after the newer setting is its result.
        const rec = await settledAfter(p.page, t0, { needBusy: false, limit: 60_000 });
        const marks = await p.page.evaluate(() => {
          const at = (n) => performance.getEntriesByName(n, 'mark').map((e) => e.startTime);
          return { asked: at('fft-cancel-asked'), done: at('fft-cancel-done') };
        });
        const asked = marks.asked.at(-1);
        const done = marks.done.find((t) => t >= (asked ?? Infinity));
        return { stop: asked !== undefined && done !== undefined ? done - asked : NaN, ms: rec ? rec.painted - t0 : NaN, ok: rec ? 1 : 0 };
      } finally { await closePage(p); }
    },
  },
  {
    id: 'B-LONG', fixture: 'noise-white 10 M + tone 2^20', budget: 'no task > 50 ms (first PDF export apart)', key: 'task',
    judge: (v) => v.task <= 50,
    show: (v) => `max task ${ms(v.task)}, ${v.count} long tasks, ${ms(v.total)} in all over ${ms(v.ms)} (open, window, estimator, N, hover, views, export; no pan, zoom or cursors yet); the first PDF export's ${ms(v.pdfTask)} is B-LONG-PDF's`,
    async measure() {
      const p = await newPage({ downloads: true });
      const { page } = p;
      try {
        const t0 = await now(page);
        const hover = async () => {
          const b = await page.locator('[data-testid=fft-plot] canvas').boundingBox();
          for (let i = 0; i < 40; i++) await page.mouse.move(b.x + b.width * (0.1 + 0.02 * i), b.y + b.height * 0.45);
          await page.mouse.move(0, 0);
        };
        const tab = async (name) => { await page.getByRole('tab', { name, exact: true }).click(); await page.waitForTimeout(300); };
        await openFile(page, F.noiseWav);
        await noiseWelch(page, 64);
        await apply(page, '[data-testid=fft-window]', 'blackman-harris', "r.window === 'blackman-harris'");
        await apply(page, '[data-testid=fft-est]', 'dft', "r.est === 'dft'");
        await ensure(page, '#fft-n', N1M, `r.n === ${N1M}`);
        await hover();
        await tab('Time domain');
        await tab('Window');
        await tab('Spectrum');
        await exportTimed(page, 'SVG');
        await toneDft(page);
        await hover();
        const pdf = await exportTimed(page, 'Vector PDF');
        await page.waitForTimeout(500);
        const t1 = await now(page);
        // D34: the tasks of the first PDF export (its library's first load) are B-LONG-PDF's, an expected failure owned
        // by E1; every other task of the session is judged here.
        const all = await page.evaluate(() => window.__lt);
        const inPdf = (e) => e.s >= pdf.t0 && e.s <= pdf.t1;
        const rest = all.filter((e) => e.s >= t0 && e.s <= t1 && !inPdf(e)).map((e) => e.d);
        const lib = all.filter(inPdf).map((e) => e.d);
        return {
          task: rest.length ? Math.max(...rest) : 0, count: rest.length, total: rest.reduce((a, b) => a + b, 0), ms: t1 - t0,
          pdfTask: lib.length ? Math.max(...lib) : 0, pdfCount: lib.length,
        };
      } finally { await closePage(p); }
    },
  },
  {
    // D34: B-LONG's first PDF export, measured in B-LONG's session (counted, not skipped) until E1 moves exports off the page.
    id: 'B-LONG-PDF', fixture: 'B-LONG, the first Vector PDF export', budget: 'no task > 50 ms', key: 'pdfTask', from: 'B-LONG',
    judge: (v) => v.pdfTask <= 50,
    show: (v) => `max task ${ms(v.pdfTask)} (${v.pdfCount} long) from the click to the download (@cantoo/pdf-lib's first load)`,
  },
  {
    // U2b-1: one wheel step a frame (Ctrl zoom in and out, Shift pan, Alt: Y; U8b, D41: Alt pans Y), each drawn outside React.
    id: 'B-PAN', fixture: 'tone 2^20, DFT', budget: 'p95 ≤ 8 ms, p99 ≤ 16 ms', key: 'work95',
    judge: (v) => v.work95 <= 8 && v.work99 <= 16,
    show: (v) => `p95 ${ms(v.work95)} (p50 ${ms(v.work50)}, p99 ${ms(v.work99)}) main-thread work a frame, ${v.frames} frames, ${v.draws} drawn`,
    async measure() {
      const { page } = await tonePage();
      const d = await drivePan(page, 120);
      const r = { ...frameStats(d), draws: d.draws };
      // Back to Fit for the budgets after it on the same page.
      await page.keyboard.press('r');
      await page.waitForTimeout(300);
      return r;
    },
  },
  {
    id: 'B-HOVER', fixture: 'tone 2^20, DFT', budget: 'p95 ≤ 4 ms', key: 'work95',
    judge: (v) => v.work95 <= 4,
    show: (v) => `p95 ${ms(v.work95)} (p50 ${ms(v.work50)}, p99 ${ms(v.work99)}) main-thread work a frame, ${v.frames} frames`,
    async measure() {
      const { page } = await tonePage();
      return frameStats(await driveHover(page, 120));
    },
  },
  {
    id: 'B-OPEN-CSV', fixture: `CSV 101 MB (${(F.noiseCsv.n / 1e6).toFixed(2)} M rows)`, budget: '≤ 3 s first / ≤ 8 s read; no task > 50 ms', key: 'ms',
    judge: (v) => v.ms <= 3000 && v.task <= 50,
    show: (v) => `${ms(v.ms)} to the spectrum (first = fully read today), max task ${ms(v.task)} (${v.tasks} long)`,
    async measure() {
      const p = await newPage();
      try { return await openFile(p.page, F.noiseCsv, 170_000); } finally { await closePage(p); }
    },
  },
  {
    id: 'B-OPEN-WAV', fixture: 'noise-white 10 M, WAV 40 MB', budget: '≤ 1.5 s', key: 'ms',
    judge: (v) => v.ms <= 1500,
    show: (v) => `${ms(v.ms)} (analysis ${ms(v.worker)}), max task ${ms(v.task)}`,
    async measure() {
      const p = await newPage();
      try { return await openFile(p.page, F.noiseWav); } finally { await closePage(p); }
    },
  },
  {
    id: 'B-RECEIVE', fixture: 'gen-10M-4ch (plotter)', budget: 'no task > 50 ms on either page',
    skip: "measured by the plotter's npm run perf (O1e); a 10 M send needs the plotter's fixtures, which this harness does not generate",
  },
  {
    id: 'B-MEM', fixture: 'noise-white 10 M, Welch K = 64', budget: '≤ 80 MB + 25 MB', key: 'delta',
    judge: (v) => v.delta <= 105e6,
    show: (v) => `+${(v.delta / 1e6).toFixed(0)} MB (window +${(v.dWin / 1e6).toFixed(0)}, worker +${(v.dWorker / 1e6).toFixed(0)}; main heap +${(v.dHeap / 1e6).toFixed(0)} MB)`,
    unit: (x) => `${(x / 1e6).toFixed(0)} MB`,
    async measure() {
      const p = await newPage({ url: proxy.base });
      try {
        const m0 = await memoryNow(p.page);
        if (!m0.isolated || !Number.isFinite(m0.uasm)) return { skip: `measureUserAgentSpecificMemory not available (isolated ${m0.isolated})` };
        await openFile(p.page, F.noiseWav);
        await noiseWelch(p.page, 64);
        const m1 = await memoryNow(p.page);
        return { delta: m1.uasm - m0.uasm, dWin: m1.window - m0.window, dWorker: m1.worker - m0.worker, dHeap: m1.heap - m0.heap };
      } finally { await closePage(p); }
    },
  },
  {
    // X1b-1a (the plotter's definition): cold start → the start screen's first card (the 12-bit ADC) shows → clicked at
    // once → the example's result settled and painted. Page time from navigation, the click included.
    id: 'B-START', fixture: '— (the example)', budget: '≤ 1.0 s; no task > 50 ms', key: 'ms',
    judge: (v) => v.ms <= 1000 && v.task <= 50,
    show: (v) => `${ms(v.ms)} to the example's settled result (card shown ${ms(v.card)}), max task ${ms(v.task)} (${v.count} long)`,
    async measure() {
      const context = await browser.newContext({ viewport: VIEW });
      open.add(context);
      try {
        await context.addInitScript(PERF_INIT);
        const page = await context.newPage();
        await page.goto(base + ROUTE, { waitUntil: 'load', timeout: 60_000 });
        // Polled every frame: a locator's own wait backs off to 500 ms between looks.
        const sel = '[data-testid=fft-start-example-adc-12bit]';
        const card = await (await page.waitForFunction((q) => {
          const e = document.querySelector(q);
          return e && e.getClientRects().length ? performance.now() : null;
        }, sel, { polling: 'raf', timeout: 20_000 })).jsonValue();
        await page.locator(sel).click();
        const rec = await settledAfter(page, card, { pred: "r.active !== ''", limit: 20_000 });
        if (!rec) throw new Error('the example did not settle');
        await page.waitForTimeout(1500);
        const lt = await longTasks(page, 0, rec.painted + 1000);
        return { ms: rec.painted, card, task: lt.max, count: lt.count };
      } finally { open.delete(context); await context.close().catch(() => {}); }
    },
  },
  {
    // A plain budget since U5c (P2, which set it, is long done): every later step keeps the first load under it.
    id: 'B-JS', fixture: '—', budget: `≤ ${(0.75 * JS_BASELINE_KB).toFixed(1)} kB (S1c's ${JS_BASELINE_KB} − 25 %)`, key: 'kB',
    judge: (v) => v.kB <= 0.75 * JS_BASELINE_KB,
    show: (v) => `${v.kB.toFixed(1)} kB gzip (${(v.raw / 1000).toFixed(0)} kB raw, ${v.scripts} scripts)`,
    unit: (x) => `${x.toFixed(1)} kB`,
    async measure() {
      const r = await firstLoadJs(base, ROUTE);
      return { kB: r.gzip / 1000, raw: r.raw, scripts: r.scripts };
    },
  },
  {
    id: 'B-PHONE', fixture: 'tone-coh-16, 2^16 DFT, 390 px, 4× CPU', budget: 'p95 ≤ 16 ms (pan)', key: 'work95',
    judge: (v) => v.work95 <= 16,
    show: (v) => `two-finger pan (U5b-1): p95 ${ms(v.work95)} (p50 ${ms(v.work50)}, p99 ${ms(v.work99)}) main-thread work a frame, ${v.frames} frames, ${v.draws} drawn`,
    async measure() {
      const p = await newPage({ mobile: true });
      try {
        await openFile(p.page, F.phone);
        await ensure(p.page, '[data-testid=fft-est]', 'dft', "r.est === 'dft'");
        await ensure(p.page, '#fft-n', F.phone.n, `r.n === ${F.phone.n}`);
        const cdp = await p.context.newCDPSession(p.page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        try { const d = await driveTouchPan(p.page, 120); return { ...frameStats(d), draws: d.draws }; } finally { await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }).catch(() => {}); }
      } finally { await closePage(p); }
    },
  },
  {
    id: 'B-EXPORT', fixture: 'tone 2^20, DFT; Default and IEEE + STIX', budget: '≤ 1 s, no task > 50 ms', key: 'ms',
    judge: (v) => v.ms <= 1000 && v.task <= 50,
    show: (v) => `opening (E1d-2, not judged): the figure built in ${ms(v.openBuild)}, task ${ms(v.openTask)}, ${v.openPrepared ? '"Preparing the figure" shown first' : 'no wait shown'}; Default: SVG ${ms(v.svg)} (task ${ms(v.svgTask)}), PDF ${ms(v.pdf)} (task ${ms(v.pdfTask)}); IEEE one column with STIX Two (its first export): PDF ${ms(v.ieeePdf)} (task ${ms(v.ieeePdfTask)}), SVG ${ms(v.ieeeSvg)} (task ${ms(v.ieeeSvgTask)}), PNG 600 dpi ${ms(v.ieeePng)} (task ${ms(v.ieeePngTask)}); on the page in slices, through the Export dialog (E1d-1)`,
    async measure() {
      const { page } = await tonePage();
      const o = await exportOpenTimed(page);
      const s = await exportTimed(page, 'svg', 'screen');
      const d = await exportTimed(page, 'pdf');
      const ip = await exportTimed(page, 'pdf', 'ieee-single');
      const is = await exportTimed(page, 'svg');
      const ig = await exportTimed(page, 'png');
      const all = [s, d, ip, is, ig];
      return {
        ms: Math.max(...all.map((x) => x.ms)), task: Math.max(...all.map((x) => x.task)), svg: s.ms, pdf: d.ms, svgTask: s.task, pdfTask: d.task,
        ieeePdf: ip.ms, ieeePdfTask: ip.task, ieeeSvg: is.ms, ieeeSvgTask: is.task, ieeePng: ig.ms, ieeePngTask: ig.task,
        openBuild: o.build, openTask: o.task, openPrepared: o.prepared,
      };
    },
  },
  {
    // E2c-2: a note row of B-EXPORT for the one-page report (performance.md §1): on a fresh page, so the first report
    // also loads its chunk, pdf-lib and the font. A span over 250 ms must show a wait, one under 140 ms none.
    id: 'B-EXPORT-REPORT', fixture: 'tone 2^20, DFT; Report (PDF), then (HTML), fresh page', budget: '≤ 1 s, no task > 50 ms, wait shown', key: 'ms',
    judge: (v) => v.ms <= 1000 && v.task <= 50 && v.waitOk === 1,
    show: (v) => `PDF ${ms(v.pdf)} (task ${ms(v.pdfTask)}, wait ${v.pdfShown ? 'shown' : 'not shown'}), HTML ${ms(v.html)} (task ${ms(v.htmlTask)}, wait ${v.htmlShown ? 'shown' : 'not shown'}), from the format's click to the file made, its preview after; ${v.waitOk === 1 ? 'each wait as its span asks' : 'a span past 250 ms without its wait, or one under 140 ms with one'}; the PDF left ${v.cut} rows out`,
    async measure() {
      const p = await newPage({ downloads: true });
      try {
        const { page } = p;
        await toneDft(page);
        await openExport(page);
        const d = await reportTimed(page, 'report-pdf');
        const cut = await page.evaluate(() => (document.querySelector('[data-testid=fft-export-report]')?.dataset.cut ?? '').split(',').reduce((a, x) => a + (Number(x) || 0), 0));
        const h = await reportTimed(page, 'report-html');
        await page.locator('[data-testid=fft-export-fmt-png]').click();
        await closeExport(page);
        const ok = (x) => (x.ms > 250 ? x.shown : x.ms < 140 ? !x.shown : true);
        return { ms: Math.max(d.ms, h.ms), task: Math.max(d.task, h.task), pdf: d.ms, pdfTask: d.task, pdfShown: d.shown ? 1 : 0, html: h.ms, htmlTask: h.task, htmlShown: h.shown ? 1 : 0, waitOk: ok(d) && ok(h) ? 1 : 0, cut };
      } finally { await closePage(p); }
    },
  },
  {
    id: 'B-COMPARE', fixture: '4 × tone 2^20 (perf-cmp)', budget: 'each analysis in the worker; no task > 50 ms', key: 'task',
    judge: (v) => v.task <= 50,
    show: (v) => `max task ${ms(v.task)} (${v.count} long, ${ms(v.total)} in all) opening the Compare dock tab and its overlays with 4 + the example (U1c-3a; was the Compare workspace)`,
    async measure() {
      const p = await newPage();
      const { page } = p;
      try {
        const t0 = await now(page);
        await page.locator('input[type=file]').first().setInputFiles(F.cmp.map((c) => c.file));
        if (!(await settledAfter(page, t0, { pred: `r.full === ${N1M} && r.active === '${F.cmp[0].name}'`, needBusy: false }))) throw new Error('the four files were not shown');
        await page.waitForTimeout(500);
        const t1 = await now(page);
        // U1c-3a (D22): Compare is the dock's tab; its toggle draws the other four over the analysed one.
        await page.locator('[data-testid=fft-status-tab-compare]').click();
        await page.locator('[data-testid=fft-compare-overlay]').check();
        await page.waitForTimeout(3000);
        const lt = await longTasks(page, t1, await now(page));
        return { task: lt.max, count: lt.count, total: lt.total };
      } finally { await closePage(p); }
    },
  },
];

// The order the rows run in: the shared tone page's rows first, then the rest.
const ORDER = ['B-TYPE', 'B-SETTING', 'B-HOVER', 'B-PAN', 'B-EXPORT', 'B-EXPORT-REPORT', 'B-WELCH', 'B-CANCEL', 'B-LONG', 'B-OPEN-WAV', 'B-OPEN-CSV', 'B-MEM', 'B-START', 'B-JS', 'B-PHONE', 'B-COMPARE'];

// --- run --------------------------------------------------------------------------------------------------------
const unknown = (ONLY ?? []).filter((id) => !ROWS.some((r) => r.id === id));
if (unknown.length) { console.log(`unknown budget ${unknown.join(', ')}; budgets: ${ROWS.map((r) => r.id).join(', ')}`); process.exit(1); }
const rows = ONLY ? ROWS.filter((r) => ONLY.includes(r.id)) : ROWS;
// A row `from` another (B-LONG-PDF) is read from that row's session, which is measured when either is asked for.
const asked = new Set(rows.map((r) => r.from ?? r.id));
const measured = ORDER.filter((id) => asked.has(id)).map((id) => ROWS.find((r) => r.id === id)).filter(Boolean);

const t0 = Date.now();
const site = await startSite(given);
base = site.base;
proxy = await startIsolatedProxy(base, PROXY_PORT);
const runs = [];
let env = '';
try {
  for (let r = 0; r < (measured.length ? RUNS : 0); r++) {
    const tr = Date.now();
    const l = await launchBrowser(['--enable-precise-memory-info', '--enable-blink-features=ForceEagerMeasureMemory']);
    browser = l.browser;
    env = `${l.name} ${l.version}, ${cpus()[0].model.trim()} (${cpus().length} threads), Node ${process.version}, ${VIEW.width}×${VIEW.height}`;
    console.log(`=== run ${r + 1}/${RUNS}: ${env}, against ${base}${ROUTE}`);
    const res = {};
    for (const row of measured) {
      const tw = Date.now();
      const out = await withLimit(LIMIT, () => row.measure(), async () => { for (const c of [...open]) await c.close().catch(() => {}); open.clear(); shared = null; });
      if (out.timeout) res[row.id] = { problem: `did not finish within ${LIMIT / 1000} s` };
      else if (out.error) res[row.id] = { problem: String(out.error?.message ?? out.error).split('\n')[0].slice(0, 160) };
      else if (out.value?.skip) res[row.id] = { skip: out.value.skip };
      else res[row.id] = { values: out.value };
      if (!res[row.id].values && shared) { await closePage(shared); shared = null; }
      if (row.id === 'B-EXPORT' || (shared && !['B-SETTING', 'B-HOVER', 'B-PAN'].includes(row.id))) { await closePage(shared); shared = null; }
      const v = res[row.id];
      console.log(`  ${row.id.padEnd(11)} ${((Date.now() - tw) / 1000).toFixed(0).padStart(4)} s  ${v.values ? row.show(v.values) : v.skip ? `SKIP ${v.skip}` : `FAIL ${v.problem}`}`);
    }
    await closePage(shared); shared = null;
    await browser.close().catch(() => {});
    browser = null;
    console.log(`=== run ${r + 1} took ${((Date.now() - tr) / 1000).toFixed(0)} s`);
    runs.push(res);
  }
} finally {
  for (const c of [...open]) await c.close().catch(() => {});
  await browser?.close().catch(() => {});
  await proxy.close();
  site.stop();
}

// --- the table --------------------------------------------------------------------------------------------------
const table = [];
for (const row of rows) {
  if (row.absent) { table.push({ id: row.id, fixture: row.fixture, measured: row.absent, budget: row.budget, status: `XFAIL [${row.xfail}]` }); continue; }
  if (row.skip && !row.measure) { table.push({ id: row.id, fixture: row.fixture, measured: '–', budget: row.budget, status: `SKIP [${row.skip}]` }); continue; }
  const got = runs.map((x) => x[row.from ?? row.id]).filter(Boolean);
  const ok = got.filter((x) => x.values);
  if (!ok.length) {
    const skipped = got.find((x) => x.skip);
    if (skipped) table.push({ id: row.id, fixture: row.fixture, measured: '–', budget: row.budget, status: `SKIP [${skipped.skip}]` });
    else table.push({ id: row.id, fixture: row.fixture, measured: got.map((x) => x.problem).find(Boolean) ?? 'not measured', budget: row.budget, status: 'FAIL' });
    continue;
  }
  const v = {};
  for (const k of Object.keys(ok[0].values)) v[k] = median(ok.map((x) => x.values[k]));
  const keys = ok.map((x) => x.values[row.key]);
  const unit = row.unit ?? ms;
  const med = median(keys), p95 = q(keys, 0.95);
  const spread = Math.min(...keys) > 0 ? Math.max(...keys) / Math.min(...keys) : NaN;
  const pass = row.judge(v);
  const status = row.xfail ? (pass ? 'XPASS' : `XFAIL [${row.xfail}]`) : pass ? 'PASS' : 'OVER';
  const failed = got.length - ok.length;
  table.push({
    id: row.id, fixture: row.fixture, budget: row.budget, status,
    measured: `median ${unit(med)}, p95 ${unit(p95)} (${ok.length} runs${failed ? `, ${failed} failed` : ''}, max/min ${Number.isFinite(spread) ? spread.toFixed(2) : '–'}): ${row.show(v)}`,
  });
}

let build = '';
try {
  const next = JSON.parse(readFileSync(join(ROOT, 'node_modules', 'next', 'package.json'), 'utf8')).version;
  build = `next ${next} (next build + next start), commit ${execSync('git rev-parse --short HEAD', { cwd: ROOT }).toString().trim()}`;
} catch { /* not shown */ }
console.log(`\n${env}\n${given ? `site ${base}` : build}\n`);
const W = { id: 11, fixture: 38, status: 11, budget: 42 };
console.log(`${'budget'.padEnd(W.id)} ${'fixture'.padEnd(W.fixture)} ${'status'.padEnd(W.status)} ${'budget'.padEnd(W.budget)} measured`);
for (const t of table) {
  const [st, ...why] = t.status.split(' ');
  console.log(`${t.id.padEnd(W.id)} ${t.fixture.slice(0, W.fixture).padEnd(W.fixture)} ${st.padEnd(W.status)} ${t.budget.slice(0, W.budget).padEnd(W.budget)} ${why.length ? `${why.join(' ')} ` : ''}${t.measured}`);
}
const count = (s) => table.filter((t) => t.status.split(' ')[0] === s).length;
console.log(`\n${['PASS', 'OVER', 'XFAIL', 'XPASS', 'SKIP', 'FAIL'].map((s) => `${s} ${count(s)}`).join('  ')}   (${table.length} budgets, ${RUNS} runs, ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
process.exit(count('FAIL') ? 1 : 0);
