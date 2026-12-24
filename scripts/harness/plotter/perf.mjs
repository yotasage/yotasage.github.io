// The plotter's performance budgets (`npm run perf [base URL] [--only B-PAN,…] [--runs N] [--enforce]`;
// docs/plotter/performance.md §1 and §4). Without a base URL it builds and serves the site like `npm run ui`
// (`startSite` of ui-lib.mjs, port 3026). A COOP/COEP proxy on 3027 makes the page cross-origin isolated for the
// memory row. Each run starts a fresh Edge headless (else Chrome, else Playwright's Chromium) at 1440×900; every row
// has a hard limit, 180 s (300 s for B-LONG) (a row whose page does not finish is `OVER (> limit)` and the next row starts on a fresh page).
// `--runs` defaults to 3; the table shows the median of the runs and the spread of the judged value.
// Status: PASS, OVER (over a budget: the budgets are Proposed until the owner keeps or moves them, D13), NOTE (no
// budget to judge, or an extra row). With `--enforce` an OVER is FAIL and the exit code is 1.

import { statSync } from 'node:fs';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { devices } from 'playwright-core';
import { OUT } from './lib.mjs';
import { CANVAS, ROUTE, START, choose, launchBrowser, openFiles, showFigure, startExample, startSite } from './ui-lib.mjs';
import { PERF_INIT, driveFrames, firstLoadJs, frameStats, longTasks, median, memoryNow, ms, now, startIsolatedProxy, waitSave, withLimit } from './perf-lib.mjs';
import { fillFrames } from './perf-runs.mjs';

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
const ONLY = flag('--only')?.split(',').map((s) => s.trim().toUpperCase());
const RUNS = Math.max(1, Number(flag('--runs') ?? 3) | 0);
const ENFORCE = args.includes('--enforce') && !!args.splice(args.indexOf('--enforce'), 1);
const PROXY_PORT = Number(process.env.PLOTTER_PROXY_PORT) || 3027;
const LIMIT = 180000;
const VIEW = { width: 1440, height: 900 };
const F = {
  big: join(OUT, 'gen-10M-4ch.wav'), csv: join(OUT, 'gen-csv-100MB.csv'), raw: join(OUT, 'gen-raw-50MB.raw'), phone: join(OUT, 'gen-1M-2ch.npz'),
};
// 10M frames × 4 channels (WAV): samples per channel in millions, and channels.
const BIG_M = 10, BIG_CH = 4;

let browser, base, proxy;
const open = new Set();
let shared = null; // { context, page }: the gen-10M-4ch page shared by B-PAN, B-HOVER, B-PAN-W, B-EXPORT

async function newPage(b = base, { viewport = VIEW, device = null, watchDraw = false } = {}) {
  const context = await browser.newContext(device ? { ...device } : { viewport, acceptDownloads: true });
  open.add(context);
  await context.addInitScript(PERF_INIT, { watchDraw });
  const page = await context.newPage();
  page.on('crash', () => { page.__crashed = true; });
  return { context, page };
}
async function closePage(p) { if (!p) return; open.delete(p.context); await p.context.close().catch(() => {}); }
async function gotoPlotter(p, b = base) {
  await p.page.goto(b + ROUTE, { waitUntil: 'load', timeout: 30000 });
  await p.page.waitForSelector(CANVAS, { timeout: 20000 });
  await waitSave(p.page, 0, 10000); // the page's first autosave, 800 ms after it mounts
  // X1: the page opens on the start screen; the rows start from the first example, as the page did on load before.
  await startExample(p.page);
}
/** Opens `file` through the Data tab; returns `{ t0, loadedAt, drawnAt, wall, save }` in page time (loadedAt: the
 * "Loaded" toast appears; drawnAt: two animation frames later, when the base canvas effect of that commit has run),
 * and waits for the autosave that follows (`save`, null if none within 90 s). */
async function openTimed(page, file, limit = 150000) {
  await page.evaluate(() => { window.__loadedAt = null; window.__previewAt = null; });
  const t0 = await now(page);
  const w0 = Date.now();
  const r = await openFiles(page, [file], limit);
  if (!r.done?.ok) throw new Error(`not loaded: ${JSON.stringify(r.done) ?? `nothing after ${(r.ms / 1000).toFixed(0)} s`}`);
  await page.waitForFunction(() => window.__loadDrawnAt != null, null, { timeout: 60000, polling: 50 }).catch(() => {});
  const { loadedAt, drawnAt, previewAt } = await page.evaluate(() => ({ loadedAt: window.__loadedAt, drawnAt: window.__loadDrawnAt, previewAt: window.__previewAt }));
  if (loadedAt == null || drawnAt == null) throw new Error('the "Loaded" toast or the frames after it were not seen');
  const save = await waitSave(page, loadedAt, 90000);
  return { t0, loadedAt, drawnAt, previewAt, wall: Date.now() - w0, save };
}
async function bigPage() {
  if (shared && !shared.page.isClosed() && !shared.page.__crashed) return shared;
  await closePage(shared);
  shared = await newPage();
  await gotoPlotter(shared);
  shared.open = await openTimed(shared.page, F.big);
  return shared;
}

// --- rows -------------------------------------------------------------------------------------------------------
const FR = (v) =>
  `work p50 ${ms(v.work50)} p95 ${ms(v.work95)} p99 ${ms(v.work99)}; rAF p50 ${ms(v.raf50)} p95 ${ms(v.raf95)}; ${v.frames} frames in ${ms(v.wall)}` +
  (v.coreFrames ? `; ${v.host} frame.ms p50 ${ms(v.core50)} p95 ${ms(v.core95)} (${v.coreFrames} frames)` : '');
const ROWS = [
  {
    // X1: cold start → the start screen's first example card shows → clicked at once → the figure is drawn. Until X1
    // the preset was drawn on load (no start screen); `drawn` is page time from navigation, the click included.
    id: 'B-START', what: 'Cold start to an interactive example (start screen card clicked, figure drawn)', fixture: '—', budget: '≤ 1.5 s',
    key: 'drawn', judge: (v) => v.drawn <= 1500,
    show: (v) => `drawn ${ms(v.drawn)} (card shown ${ms(v.card)}, FCP ${ms(v.fcp)}, load ${ms(v.load)})`,
    async measure() {
      const p = await newPage(base, { watchDraw: true });
      try {
        await p.page.goto(base + ROUTE, { waitUntil: 'commit', timeout: 30000 });
        const sel = `${START} [data-testid=plotter-start-examples] button`;
        const card = p.page.locator(sel).first();
        // Polled every frame (X3a): a locator's own wait backs off to 500 ms between looks, which made a card shown at
        // 500 ms read as 1.0–1.2 s in about one run in three.
        const cardAt = await (await p.page.waitForFunction((q) => {
          const b = document.querySelector(q)?.getBoundingClientRect();
          return b && b.width > 0 && b.height > 0 ? performance.now() : 0;
        }, sel, { timeout: 30000, polling: 'raf' })).jsonValue();
        await card.click();
        await p.page.waitForFunction(() => window.__drawnAt !== null, null, { timeout: 30000, polling: 50 });
        return await p.page.evaluate((c) => ({
          drawn: window.__drawnAt,
          card: c,
          fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? NaN,
          load: performance.getEntriesByType('navigation')[0]?.loadEventEnd ?? NaN,
        }), cardAt);
      } finally { await closePage(p); }
    },
  },
  {
    id: 'B-JS', what: 'First-load JS of /plotter/main (gzip 9, from the served build)', fixture: '—', budget: '≤ 282 kB gzip (S1c 403.2 kB − 30 %; P5)',
    key: 'gzip', judge: (v) => v.gzip <= 282000, once: true,
    show: (v) => `${(v.gzip / 1000).toFixed(1)} kB gzip (${(v.raw / 1000).toFixed(1)} kB raw, ${v.scripts} scripts)`,
    measure: () => firstLoadJs(base, ROUTE),
  },
  {
    id: 'B-OPEN-CSV', what: 'Open a 100 MB CSV: drawn / loaded; long tasks while loading', fixture: 'gen-csv-100MB', budget: '≤ 3 s / ≤ 8 s; no task > 50 ms',
    key: 'loaded', judge: (v) => v.first <= 3000 && v.loaded <= 8000 && v.ltMax <= 50,
    show: (v) => `first overview ${ms(v.first)} / loaded ${ms(v.loaded)} (drawn ${ms(v.drawn)}); ${v.ltCount} long tasks, max ${ms(v.ltMax)}`,
    measure: () => openRow(F.csv),
  },
  {
    id: 'B-OPEN-RAW', what: 'Open a 50 MB LTspice-style binary .raw', fixture: 'gen-raw-50MB', budget: '≤ 2 s',
    key: 'drawn', judge: (v) => v.drawn <= 2000,
    show: (v) => `drawn ${ms(v.drawn)} / loaded ${ms(v.loaded)}; ${v.ltCount} long tasks, max ${ms(v.ltMax)}`,
    measure: () => openRow(F.raw),
  },
  {
    id: 'B-CANCEL', what: 'Cancel a 100 MB CSV half read: memory back to the baseline (P4b)', fixture: 'gen-csv-100MB', budget: '≤ 16 MB above',
    key: 'after', unit: (x) => `${(x / 1e6).toFixed(1)} MB`, judge: (v) => v.after <= 16e6 && v.same,
    show: (v) => `${(v.after / 1e6).toFixed(1)} MB above the baseline after Cancel at ${v.at} % (${v.how}); datasets ${v.listed}`,
    measure: () => cancelRow(),
  },
  {
    id: 'B-PAN', what: 'Pan frame (Shift+wheel per frame, main thread)', fixture: 'gen-10M-4ch', budget: 'p95 ≤ 8 ms, p99 ≤ 16 ms',
    key: 'work95', judge: (v) => v.work95 <= 8 && v.work99 <= 16, show: (v) => FR(v),
    async measure() { const p = await bigPage(); return { ...frameStats(await driveFrames(p.page, 'pan', 120, 40000)), openMs: p.open.loadedAt - p.open.t0 }; },
  },
  {
    id: 'B-PAN (preset)', what: 'Pan frame on the preset example (extra: shows the method on ≥ 100 frames)', fixture: 'preset', budget: '(p95 ≤ 8 ms)',
    key: 'work95', judge: () => null, show: (v) => FR(v),
    async measure() {
      const p = await newPage();
      try { await gotoPlotter(p); return frameStats(await driveFrames(p.page, 'pan', 120, 40000)); } finally { await closePage(p); }
    },
  },
  {
    id: 'B-HOVER', what: 'Pointer move to crosshair and readout (pointermove per frame)', fixture: 'gen-10M-4ch', budget: 'p95 ≤ 4 ms',
    key: 'work95', judge: (v) => v.work95 <= 4, show: (v) => FR(v),
    async measure() { const p = await bigPage(); return frameStats(await driveFrames(p.page, 'hover', 120, 40000)); },
  },
  {
    id: 'B-PAN-W', what: 'Pan frame with waterfall offset 1 (F6)', fixture: 'gen-10M-4ch', budget: 'p95 ≤ 8 ms',
    key: 'work95', judge: (v) => v.work95 <= 8, show: (v) => `${FR(v)}; offset field ${v.offset}`,
    async measure() {
      const p = await bigPage();
      await showFigure(p.page); // U2b: the waterfall offset is in the Inspector's Figure › Mode
      const input = p.page.locator('[data-testid=plotter-waterfall-offset]');
      await input.fill('1');
      const t = await now(p.page);
      await input.press('Enter');
      await waitSave(p.page, t, 120000);
      const v = await input.inputValue();
      return { ...frameStats(await driveFrames(p.page, 'pan', 120, 40000)), offset: v };
    },
  },
  {
    // N7b: the spectrogram of the view is made in steps by the core (specPrep) while the frames show the last one stretched.
    id: 'B-PAN-SPEC', what: 'Pan frame in Spectrogram mode (N7b; Shift+wheel per frame, main thread)', fixture: 'gen-10M-4ch', budget: 'p95 ≤ 8 ms, p99 ≤ 16 ms',
    key: 'work95', judge: (v) => v.work95 <= 8 && v.work99 <= 16, show: (v) => `${FR(v)}; the whole spectrogram ${ms(v.ready)} after the switch`,
    async measure() {
      const p = await bigPage();
      const pg = p.page;
      const t0 = Date.now();
      await choose(pg.locator('[data-testid=plotter-mode-select]'), 'spectrogram');
      await pg.waitForFunction(() => { const e = document.querySelector('[data-testid=plotter-spec-stage]'); return e?.dataset.pending === 'false' && !!e.dataset.df; }, null, { timeout: 60000, polling: 50 });
      const ready = Date.now() - t0;
      try {
        return { ...frameStats(await driveFrames(pg, 'pan', 120, 40000)), ready };
      } finally {
        await choose(pg.locator('[data-testid=plotter-mode-select]'), 'line');
        await pg.evaluate(() => window.__plotter.whenIdle());
      }
    },
  },
  // BL759: many filled runs; `work95` is the main thread's, the base frame itself is `frame.ms` of the worker.
  ...[20, 200].map((n) => ({
    id: `B-PAN-FILL (${n})`, what: `Pan frame of two families of ${n} runs, the area between them filled run by run`, fixture: `gen-runs-${n}x10k`, budget: '(p95 ≤ 8 ms)',
    key: 'work95', judge: () => null, show: (v) => `filled: ${FR(v)}; not filled: ${v.off}`,
    async measure() {
      const p = await newPage();
      try { const r = await fillFrames(p.page, base, n); return { ...r.on, off: FR(r.off) }; } finally { await closePage(p); }
    },
  })),
  {
    id: 'B-EXPORT', what: 'SVG and PDF export at the largest size offered (Slide 16:9: 1280 px, 720 pt; no 1600 px)', fixture: 'gen-10M-4ch', budget: '≤ 1.5 s, off the main thread',
    key: 'svg', judge: (v) => v.svg <= 1500 && v.pdf <= 1500 && v.svgLt <= 50 && v.pdfLt <= 50,
    show: (v) => `SVG ${ms(v.svg)} (${v.svgKb.toFixed(0)} kB, longest task ${ms(v.svgLt)}), PDF ${ms(v.pdf)} (${v.pdfKb.toFixed(0)} kB, longest task ${ms(v.pdfLt)}); dialog opens in ${ms(v.modal)}`,
    async measure() {
      const { page } = await bigPage();
      const out = {};
      let w = Date.now();
      await page.click('[data-testid=plotter-open-export]');
      await page.locator('[data-testid=plotter-export-modal]').waitFor({ timeout: 120000 });
      out.modal = Date.now() - w;
      for (const fmt of ['svg', 'pdf']) {
        await page.click(`[data-testid=export-fmt-${fmt}]`, { timeout: 120000 });
        await page.selectOption('#export-size-preset', 'slide-16x9', { timeout: 120000 });
        await page.waitForTimeout(300);
        const t = await now(page);
        w = Date.now();
        const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('[data-testid=export-download-btn]')]);
        out[fmt] = Date.now() - w;
        out[`${fmt}Kb`] = statSync(await dl.path()).size / 1000;
        out[`${fmt}Lt`] = (await longTasks(page, t)).max;
      }
      await page.keyboard.press('Escape');
      return out;
    },
  },
  {
    id: 'B-LONG', what: 'Long tasks in a session: pan, zoom, hover, select, marker drag, Analysis tabs, autosave', fixture: 'gen-10M-4ch', budget: 'none > 50 ms',
    key: 'max', judge: (v) => v.count === 0, limit: 300000,
    show: (v) => `${v.count} long tasks, max ${ms(v.max)}, total ${ms(v.total)}; steps done ${v.steps}`,
    measure: () => longRow(),
  },
  {
    id: 'B-SAVE', what: 'Main-thread time of one autosave (800 ms timer callback + IndexedDB put)', fixture: 'preset', budget: '≤ 2 ms',
    key: 'save', judge: (v) => v.save <= 2,
    show: (v) => `${ms(v.save)} (callback ${ms(v.cb)}, put ${ms(v.put)})`,
    async measure() {
      const p = await newPage();
      try {
        await gotoPlotter(p);
        await p.page.evaluate(() => document.activeElement?.blur?.());
        const t = await now(p.page);
        await p.page.keyboard.press('g');
        const s = await waitSave(p.page, t, 10000);
        await p.page.waitForTimeout(300);
        const put = await p.page.evaluate((at) => window.__puts.filter((x) => x.at >= at).reduce((a, x) => a + x.dur, 0), s.at);
        return { cb: s.dur, put, save: s.dur + put };
      } finally { await closePage(p); }
    },
  },
  {
    id: 'B-SAVE (10M)', what: 'The same autosave after opening gen-10M-4ch: the workspace JSON (judged), and the native dataset write apart', fixture: 'gen-10M-4ch', budget: '≤ 2 ms',
    key: 'save', judge: (v) => v.save <= 2,
    show: (v) => `${ms(v.save)} JSON (callback ${ms(v.cb)}, put ${ms(v.put)} of ${v.jsonLen} chars); data: ${v.chunks} chunk puts of ${(v.bytes / 1e6).toFixed(0)} MB, ${ms(v.dataPut)} in puts (longest ${ms(v.dataMax)}), written in ${ms(v.span)}`,
    async measure() {
      const { page, open: o } = await bigPage();
      if (!o.save) throw new Error('no autosave within 90 s of the load');
      // The datasets are written chunk by chunk after the callback: wait until no put came for 2 s (limit 90 s).
      const w0 = Date.now();
      let last = -1;
      for (;;) {
        await page.waitForTimeout(2000);
        const c = await page.evaluate(() => window.__puts.length);
        if (c === last || Date.now() - w0 > 90000) break;
        last = c;
      }
      const puts = await page.evaluate((at) => window.__puts.filter((x) => x.at >= at), o.save.at);
      const json = puts.filter((x) => x.len >= 0);
      const data = puts.filter((x) => x.len < 0);
      const put = json.reduce((a, x) => a + x.dur, 0);
      return {
        cb: o.save.dur, put, save: o.save.dur + put, jsonLen: json.reduce((a, x) => a + x.len, 0),
        chunks: data.filter((x) => x.bytes > 0).length, bytes: data.reduce((a, x) => a + x.bytes, 0),
        dataPut: data.reduce((a, x) => a + x.dur, 0), dataMax: data.reduce((a, x) => Math.max(a, x.dur), 0),
        span: puts.length ? puts[puts.length - 1].at + puts[puts.length - 1].dur - o.save.at : 0,
      };
    },
  },
  {
    id: 'B-MEM', what: 'Memory per M samples per channel (whole page + worker, after GC)', fixture: 'gen-10M-4ch', budget: '≤ 10.5 MB (64-bit)',
    key: 'perM', judge: (v) => v.perM <= 10.5,
    show: (v) => `${v.perM.toFixed(2)} MB (${v.how}; +${(v.delta / 1e6).toFixed(1)} MB: window ${(v.dWin / 1e6).toFixed(1)}, worker ${(v.dWorker / 1e6).toFixed(1)}; main heap +${(v.dHeap / 1e6).toFixed(0)} MB)`,
    measure: () => memRow(),
  },
  {
    id: 'B-MEM-32', what: 'B-MEM with the sample precision set to Always 32-bit (P2c)', fixture: 'gen-10M-4ch', budget: '≤ 5.5 MB (32-bit)',
    key: 'perM', judge: (v) => v.perM <= 5.5,
    show: (v) => `${v.perM.toFixed(2)} MB (${v.how}; +${(v.delta / 1e6).toFixed(1)} MB: window ${(v.dWin / 1e6).toFixed(1)}, worker ${(v.dWorker / 1e6).toFixed(1)}; main heap +${(v.dHeap / 1e6).toFixed(0)} MB)`,
    measure: () => memRow('f32'),
  },
  {
    id: 'B-PHONE', what: 'Two-finger pan frame, Pixel 7 emulation, 4× CPU slowdown', fixture: 'gen-1M-2ch', budget: 'p95 ≤ 16 ms',
    key: 'work95', judge: (v) => v.work95 <= 16, show: (v) => FR(v),
    async measure() {
      const p = await newPage(base, { device: devices['Pixel 7'] });
      try {
        await gotoPlotter(p);
        await openTimed(p.page, F.phone);
        const cdp = await p.context.newCDPSession(p.page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        try { return frameStats(await driveFrames(p.page, 'touchpan', 120, 40000)); } finally { await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }).catch(() => {}); }
      } finally { await closePage(p); }
    },
  },
];

async function openRow(file) {
  const p = await newPage();
  try {
    await gotoPlotter(p);
    const o = await openTimed(p.page, file);
    const lt = await longTasks(p.page, o.t0, o.drawnAt);
    // The first overview: the load panel's early picture (P4b) or, for a file read in one slice, the drawn plot.
    const first = Math.min(o.drawnAt, o.previewAt ?? Infinity) - o.t0;
    return { first, drawn: o.drawnAt - o.t0, loaded: o.loadedAt - o.t0, ltCount: lt.count, ltMax: lt.max };
  } finally { await closePage(p); }
}

/** B-LONG: a fresh gen-10M-4ch page; long tasks counted from the end of the load's autosave. The session has its
 * own 250 s (the row 300 s), so a slow page cuts it short (reported) instead of running into the row's limit. */
async function longRow() {
  const p = await newPage();
  try {
    await gotoPlotter(p);
    await openTimed(p.page, F.big);
    const { page } = p;
    const t0 = await now(page);
    const w0 = Date.now();
    const box = await page.locator(CANVAS).boundingBox();
    const at = (fx, fy) => ({ x: box.x + box.width * fx, y: box.y + box.height * fy });
    const c = at(0.5, 0.5);
    const steps = [
      ['pan', async () => { await page.mouse.move(c.x, c.y); await page.keyboard.down('Shift'); await page.mouse.wheel(0, 120); await page.keyboard.up('Shift'); }],
      ['zoom', async () => { await page.keyboard.down('Control'); await page.mouse.wheel(0, -120); await page.keyboard.up('Control'); }],
      ['hover', async () => { for (let i = 0; i < 10; i++) { const q = at(0.2 + i * 0.06, 0.45); await page.mouse.move(q.x, q.y); } }],
      ['select', async () => { await page.mouse.click(c.x, c.y); }],
      ['marker drag', async () => {
        const m = at(0.4, 0.5);
        await page.mouse.move(m.x, m.y);
        await page.keyboard.press('Shift+M');
        await page.mouse.down();
        for (let i = 1; i <= 2; i++) await page.mouse.move(m.x + i * 30, m.y);
        await page.mouse.up();
      }],
      ['Analysis tabs', async () => {
        // U3b: the closed dock's tabs are on the status line; the first opens the dock, whose own strip is then clicked.
        const opener = page.locator('[data-testid=plotter-status-tab-measurements]');
        if (await opener.count()) await opener.click({ timeout: 60000 });
        const list = page.locator('#plotter-dock [role=tablist]');
        const n = await list.getByRole('tab').count();
        for (let i = 0; i < n; i++) await list.getByRole('tab').nth(i).click({ timeout: 60000 });
        await list.getByRole('tab').first().click({ timeout: 60000 });
      }],
      ['autosave', async () => { const t = await now(page); await page.waitForTimeout(900); await waitSave(page, t - 900, 60000); }],
    ];
    // Long tasks are read after each finished step (a busy page cannot answer during one); a step still running when
    // the session's 250 s are up ends the session with what was read so far.
    const done = [];
    let lt = { count: 0, max: 0, total: 0 }, cut = '';
    for (const [name, fn] of steps) {
      const left = 250000 - (Date.now() - w0);
      if (left <= 0) { cut = `; cut before ${name}`; break; }
      const r = await withLimit(left, fn);
      if (r.timeout) { cut = `; cut: ${name} still running at ${((Date.now() - w0) / 1000).toFixed(0)} s`; break; }
      if (r.error) throw r.error;
      lt = await longTasks(page, t0);
      done.push(`${name} ${((Date.now() - w0) / 1000).toFixed(0)} s`);
    }
    return { ...lt, steps: done.length === steps.length ? `all ${steps.length} in ${((Date.now() - w0) / 1000).toFixed(0)} s` : `${done.length}/${steps.length} (${done.join(', ')}${cut})` };
  } finally { await closePage(p); }
}

/** B-MEM on the COOP/COEP proxy: memory after the preset, then after opening gen-10M-4ch and its autosave, each
 * after a forced GC. The page must still draw and open the file there. */
async function memRow(precision = null) {
  const p = await newPage(proxy.base);
  try {
    // The setting as the Data panel stores it (read when a file is opened); cleared again before the page closes.
    await p.page.goto(proxy.base + '/', { waitUntil: 'load', timeout: 30000 });
    await p.page.evaluate((v) => (v ? localStorage.setItem('ys.plotter.precision.v1', v) : localStorage.removeItem('ys.plotter.precision.v1')), precision);
    await gotoPlotter(p, proxy.base);
    const m0 = await memoryNow(p.page);
    await openTimed(p.page, F.big);
    const m1 = await memoryNow(p.page);
    const how = Number.isFinite(m1.uasm) ? 'measureUserAgentSpecificMemory, isolated' : `performance.memory (isolated ${m1.isolated})`;
    const delta = Number.isFinite(m1.uasm) ? m1.uasm - m0.uasm : m1.heap - m0.heap;
    await p.page.evaluate(() => localStorage.removeItem('ys.plotter.precision.v1'));
    return { perM: delta / 1e6 / (BIG_M * BIG_CH), delta, dWin: m1.window - m0.window, dWorker: m1.worker - m0.worker, dHeap: m1.heap - m0.heap, how, isolated: m1.isolated };
  } finally { await closePage(p); }
}

/** B-CANCEL on the COOP/COEP proxy: memory (after a forced GC) before, while gen-csv-100MB is half read, and after
 * Cancel; the dataset list must stay as it was. */
async function cancelRow() {
  const p = await newPage(proxy.base);
  try {
    await gotoPlotter(p, proxy.base);
    const page = p.page;
    const count = () => page.evaluate(() => document.querySelectorAll('[data-testid=dataset-precision]').length);
    await page.click('[data-testid=sidebar-tab-data]');
    // The example's datasets reach the Data panel a moment after the click: count them once the number holds for
    // 0.6 s (E2d: an early count of 0 made the unchanged list read "0 → 3" and the row OVER at 1.4 MB).
    let n0 = await count();
    for (let same = 0, t = Date.now(); same < 3 && Date.now() - t < 10000; ) {
      await page.waitForTimeout(200);
      const n = await count();
      same = n === n0 && n > 0 ? same + 1 : 0;
      n0 = n;
    }
    const m0 = await memoryNow(page);
    await page.locator('[data-testid=plotter-data-panel] input[type=file][multiple]').setInputFiles(F.csv);
    await page.waitForFunction(() => { const b = document.querySelector('[data-testid=plotter-load-progress] progress'); return b && b.value / b.max > 0.4; }, null, { timeout: 30000, polling: 10 });
    await page.evaluate(() => { const b = document.querySelector('[data-testid=plotter-load-progress] progress'); window.__cancelAt = Math.round((100 * b.value) / b.max); });
    await page.click('[data-testid=plotter-load-cancel]');
    await page.waitForFunction(() => !document.querySelector('[data-testid=plotter-load-progress]'), null, { timeout: 30000, polling: 20 });
    const at = await page.evaluate(() => window.__cancelAt ?? 0);
    const m2 = await memoryNow(page);
    const n2 = await count();
    const how = Number.isFinite(m2.uasm) ? 'measureUserAgentSpecificMemory' : 'performance.memory';
    const d = (a, b) => (Number.isFinite(a.uasm) ? a.uasm - b.uasm : a.heap - b.heap);
    return { after: d(m2, m0), at, how, same: n2 === n0, listed: n2 === n0 ? `unchanged (${n0})` : `${n0} → ${n2}` };
  } finally { await closePage(p); }
}

// --- run --------------------------------------------------------------------------------------------------------
const rows = ONLY ? ROWS.filter((r) => ONLY.includes(r.id.toUpperCase()) || ONLY.includes(r.id.split(' ')[0].toUpperCase())) : ROWS;
const t0 = Date.now();
const site = await startSite(args.find((a) => !a.startsWith('--')));
base = site.base;
proxy = await startIsolatedProxy(base, PROXY_PORT);
const runs = [];
let env = '';
try {
  for (let r = 0; r < RUNS; r++) {
    const tr = Date.now();
    const l = await launchBrowser(['--enable-precise-memory-info', '--enable-blink-features=ForceEagerMeasureMemory']);
    browser = l.browser;
    env = `${l.name} ${l.version}, ${cpus()[0].model.trim()} (${cpus().length} threads), ${VIEW.width}×${VIEW.height}`;
    console.log(`=== run ${r + 1}/${RUNS}: ${env}, against ${base}${ROUTE} (memory through ${proxy.base})`);
    const res = {};
    for (const row of rows) {
      if (row.once && r > 0) { res[row.id] = runs[0][row.id]; continue; }
      const tw = Date.now();
      const lim = row.limit ?? LIMIT;
      const out = await withLimit(lim, () => row.measure(), async () => { for (const c of [...open]) await c.close().catch(() => {}); open.clear(); shared = null; });
      if (out.timeout) res[row.id] = { problem: `OVER (> ${lim / 1000} s): the page did not finish` };
      else if (out.error) res[row.id] = { problem: String(out.error?.message ?? out.error).split('\n')[0].slice(0, 160) };
      else res[row.id] = { values: out.value };
      // A failed row may have left the shared page busy or broken: the next row starts on a fresh one.
      if (!res[row.id].values) { await closePage(shared); shared = null; }
      console.log(`  ${row.id.padEnd(15)} ${((Date.now() - tw) / 1000).toFixed(0).padStart(4)} s  ${res[row.id].values ? row.show(res[row.id].values) : res[row.id].problem}`);
    }
    await closePage(shared); shared = null;
    await browser.close().catch(() => {});
    console.log(`=== run ${r + 1} took ${((Date.now() - tr) / 1000).toFixed(0)} s`);
    runs.push(res);
  }
} finally {
  await browser?.close().catch(() => {});
  await proxy.close();
  site.stop();
}

// Median of the runs per value; the spread is the judged value's min–max over the runs.
let over = 0;
const table = [];
for (const row of rows) {
  const ok = runs.map((x) => x[row.id]).filter((x) => x?.values);
  let measured, status;
  if (!ok.length) { measured = runs.map((x) => x[row.id]?.problem).find(Boolean) ?? 'not measured'; status = /^OVER/.test(measured) ? 'OVER' : 'NOTE'; }
  else {
    const v = {};
    // Numbers: the median of the runs; booleans: true only when every run says so; text: each run's distinct value.
    for (const k of Object.keys(ok[0].values)) {
      const xs = ok.map((x) => x.values[k]);
      v[k] = typeof xs[0] === 'number' ? median(xs) : typeof xs[0] === 'boolean' ? xs.every(Boolean) : [...new Set(xs.map(String))].join(' / ');
    }
    const ks = ok.map((x) => x.values[row.key]).filter(Number.isFinite);
    // The spread in the row's own unit (B-CANCEL is bytes, shown as MB; it was printed as ms before E2d).
    const unit = row.unit ?? (row.key === 'perM' ? (x) => x.toFixed(1) : row.key === 'gzip' ? (x) => (x / 1000).toFixed(1) : ms);
    const spread = ks.length > 1 && !row.once ? ` [${row.key} over ${ks.length} runs: ${ks.map(unit).join(' / ')}]` : '';
    const failed = runs.length - ok.length;
    measured = row.show(v) + spread + (failed ? ` (${failed} run(s) failed: ${runs.map((x) => x[row.id]?.problem).find(Boolean)})` : '');
    const j = row.judge(v);
    status = j === null ? 'NOTE' : j ? 'PASS' : 'OVER';
  }
  if (status === 'OVER') { over++; if (ENFORCE) status = 'FAIL'; }
  table.push([row.id, row.what, row.fixture, row.budget, measured, status]);
}
console.log(`\n${env}; ${RUNS} run(s), median per value\n`);
console.log('| ID | What | Fixture | Budget | Measured | Status |\n|---|---|---|---|---|---|');
for (const t of table) console.log(`| ${t.join(' | ')} |`);
console.log(`\n${table.filter((t) => t[5] === 'PASS').length} PASS, ${over} OVER, ${table.filter((t) => t[5] === 'NOTE').length} NOTE; perf took ${((Date.now() - t0) / 60000).toFixed(1)} min${ENFORCE ? '' : ' (OVER does not fail the run without --enforce)'}`);
process.exit(ENFORCE && over ? 1 : 0);
