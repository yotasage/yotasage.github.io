// The FFT tool's sessions of the benchmark (research.md §6), one per task, on today's page: each opens a fresh context,
// does what a person would (session.mjs counts it and times the page's work), reads the numbers the page shows and
// returns them with the session. bench.mjs checks them against the fixtures' truth.

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROUTE, SHELL } from '../ui-lib.mjs';
import { BENCH_INIT, clickCounted, newSession, resultsRail, num, openFile, typeField } from './session.mjs';

const VIEW = { width: 1440, height: 900 };

async function context(browser, init = true) {
  const ctx = await browser.newContext({ viewport: VIEW, acceptDownloads: true });
  if (init) await ctx.addInitScript(...BENCH_INIT);
  return ctx;
}
/** Opens the FFT page and waits for its example's first analysis (not timed: the page as it opens). */
async function fftPage(ctx, base) {
  const page = await ctx.newPage();
  page.setDefaultTimeout(60_000);
  await page.goto(base + ROUTE, { waitUntil: 'load', timeout: 60_000 });
  await page.waitForFunction((sel) => document.querySelector(sel)?.dataset.analysing === '0', SHELL, { timeout: 60_000 });
  return page;
}
const row = (t, id) => t[id] ?? { label: '', value: '', more: '' };
const shownRow = (t, id) => `${row(t, id).value}${row(t, id).more ? ` (${row(t, id).more})` : ''}`;

/** T1: the 16-bit codes CSV; fs, full scale and bits typed; SNR, SINAD, ENOB, SFDR, THD read in the Results rail;
 *  the spectrum as PDF from the toolbar's Export dialog (E1d-1: Export…, the IEEE one column preset (CP3), Vector PDF,
 *  Download). */
export async function fftT1(browser, base, fx, outDir) {
  const ctx = await context(browser);
  const t0 = performance.now();
  try {
    const page = await fftPage(ctx, base);
    const s = newSession(page);
    await openFile(s, fx.file);
    await s.analysed('fs', () => typeField(s, '#fft-fs', 10000000, 'Sample rate'));
    await s.analysed('full scale', () => typeField(s, '#fft-fs-scale', 65536, 'Full scale'));
    await s.analysed('bits', () => typeField(s, '#fft-bits', 16, 'Bits'));
    const t = await resultsRail(page);
    const shell = await page.evaluate((sel) => ({ ...document.querySelector(sel).dataset }), SHELL);
    // The figure: Export… in the toolbar opens the Export dialog (E1d-1), then the preset, Vector PDF and Download (the
    // Spectrum view is the one open; a fresh browser starts at the Default preset).
    await clickCounted(s, page.locator('[data-testid=fft-export-open]'), 'Export…');
    await page.waitForSelector('[data-testid=fft-export-dialog][data-figure=ready]', { timeout: 30_000 });
    // CP3: the task asks for an IEEE single column, so the size preset is chosen (a native select: open it and pick,
    // two actions; a scroll counted when it is out of view). The Default preset is the plotter's 10 × 7.5 in.
    const preset = page.locator('#export-size-preset');
    await preset.waitFor({ state: 'visible', timeout: 15_000 });
    if (!(await preset.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }))) {
      await preset.scrollIntoViewIfNeeded();
      s.act('scroll', 'to Size preset');
    }
    s.act('click', 'Size preset');
    s.act('pick', 'IEEE one column');
    await preset.selectOption('ieee-single');
    await page.waitForSelector('[data-testid=fft-export-dialog][data-preset=ieee-single][data-figure=ready]', { timeout: 30_000 });
    await clickCounted(s, page.locator('[data-testid=fft-export-fmt-pdf]'), 'Vector PDF');
    const dl = page.waitForEvent('download', { timeout: 30_000 });
    const t1 = performance.now();
    await clickCounted(s, page.locator('[data-testid=fft-export-download]'), 'Download');
    const d = await dl;
    s.work.push({ label: 'PDF', ms: performance.now() - t1 });
    mkdirSync(outDir, { recursive: true });
    const pdf = join(outDir, 't1-fft.pdf');
    await d.saveAs(pdf);
    const ids = ['M-SNR', 'M-SNDR', 'M-ENOB', 'M-SFDR', 'M-THD'];
    return {
      s, wallMs: performance.now() - t0, pdf, shell,
      read: {
        snr: num(row(t, 'M-SNR').value), sinad: num(row(t, 'M-SNDR').value), enob: num(row(t, 'M-ENOB').value),
        sfdr: num(row(t, 'M-SFDR').value), thd: num(row(t, 'M-THD').value),
      },
      shown: Object.fromEntries(ids.map((k) => [row(t, k).label || k, shownRow(t, k)])),
      thdLabel: row(t, 'M-THD').label,
    };
  } finally { await ctx.close(); }
}

/** T2: the 10 M-sample WAV (Welch by default); the spur read from the full band (the Fundamental row, its level in
 *  dBV on the sub-line); band 10 Hz–100 kHz typed; ASD (the Mean floor / NSD row's sub-line) and integrated noise read. */
export async function fftT2(browser, base, fx) {
  const ctx = await context(browser);
  const t0 = performance.now();
  try {
    const page = await fftPage(ctx, base);
    const s = newSession(page);
    await openFile(s, fx.file);
    const full = await resultsRail(page);
    const shell = await page.evaluate((sel) => ({ ...document.querySelector(sel).dataset }), SHELL);
    await s.analysed('band f1', () => typeField(s, '#fft-band-lo', 10, 'Band f1'));
    await s.analysed('band f2', () => typeField(s, '#fft-band-hi', 100000, 'Band f2'));
    const t = await resultsRail(page);
    const fund = row(full, 'M-FUND');
    const asdText = /ASD:\s*([^·]+)/.exec(row(t, 'M-NF').more)?.[1]?.trim() ?? '';
    const dbvText = /([-−]?[\d.]+)\s*dBV\b/.exec(fund.more)?.[0] ?? '';
    return {
      s, wallMs: performance.now() - t0, shell,
      texts: { spurHz: fund.value, spurDbv: dbvText, asd: asdText, vint: row(t, 'M-NINT').value },
      read: {
        spurHz: num(fund.value, true), spurDbv: dbvText ? num(dbvText) : null,
        asd: num(asdText, true), vint: num(row(t, 'M-NINT').value, true),
      },
      shown: { Fundamental: shownRow(full, 'M-FUND'), 'ASD (band)': asdText, 'Integrated noise (band)': shownRow(t, 'M-NINT'), estimator: `${shell.estimator}, N ${shell.n}, df ${Number(shell.df).toPrecision(4)} Hz` },
    };
  } finally { await ctx.close(); }
}

/** T3: the 1.25 GS/s WAV; "Coherent setup…", the row with the most cycles, Done; SNR read; then N = 2^20 typed (one
 *  non-coherent FFT, Auto window); SNR read. No decimation (N1 not built). */
export async function fftT3(browser, base, fx) {
  const ctx = await context(browser);
  const t0 = performance.now();
  try {
    const page = await fftPage(ctx, base);
    const s = newSession(page);
    await openFile(s, fx.file);
    const opened = await page.evaluate((sel) => ({ ...document.querySelector(sel).dataset }), SHELL);
    await s.timed('coherent setup: fit and candidates', () => clickCounted(s, page.locator('[data-testid=fft-open-coherent]'), 'Coherent setup…'),
      () => !!document.querySelector('[data-testid=fft-coh-table] tbody tr[data-n]'));
    // The candidate with the most cycles (finest bins) that fits the record: the person picks it from the table.
    const best = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('[data-testid=fft-coh-table] tbody tr[data-n]')].map((r, i) => ({ i, m: Number(r.dataset.m), n: Number(r.dataset.n) }));
      return rows.sort((a, b) => b.m - a.m)[0] ?? null;
    });
    if (!best) throw new Error('no coherent candidate');
    const f0Shown = await page.locator('[data-testid=fft-coh-fit]').innerText().catch(() => '');
    await s.analysed(`apply M = ${best.m}, N = ${best.n}`, () => clickCounted(s, page.locator(`[data-testid=fft-coh-table] tbody tr[data-m="${best.m}"]`), `the row M = ${best.m}`), { n: String(best.n) });
    await clickCounted(s, page.locator('[data-testid=fft-coh-done]'), 'Done');
    await page.waitForSelector('[data-testid=fft-coherent]', { state: 'detached', timeout: 10_000 });
    const coh = await resultsRail(page);
    const cohShell = await page.evaluate((sel) => ({ ...document.querySelector(sel).dataset }), SHELL);
    await s.analysed('N = 2^20 (non-coherent)', () => typeField(s, '#fft-n', 1048576, 'N'), { n: '1048576' });
    const nc = await resultsRail(page);
    const ncShell = await page.evaluate((sel) => ({ ...document.querySelector(sel).dataset }), SHELL);
    return {
      s, wallMs: performance.now() - t0,
      read: {
        m: best.m, n: best.n, cycles: num(row(coh, 'M-CYCLES').value), coherent: row(coh, 'M-CYCLES').value,
        snrCoh: num(row(coh, 'M-SNR').value), snrNc: num(row(nc, 'M-SNR').value), cyclesNc: num(row(nc, 'M-CYCLES').value),
      },
      shown: {
        opened: `${opened.estimator}, N ${opened.n}`, fit: f0Shown.replace(/\s+/g, ' ').slice(0, 120),
        coherent: `${cohShell.estimator} N ${cohShell.n} ${cohShell.window}: cycles ${shownRow(coh, 'M-CYCLES')}, SNR ${row(coh, 'M-SNR').value}`,
        nonCoherent: `${ncShell.estimator} N ${ncShell.n} ${ncShell.window}: cycles ${shownRow(nc, 'M-CYCLES')}, SNR ${row(nc, 'M-SNR').value}`,
      },
    };
  } finally { await ctx.close(); }
}

/** T4: in the plotter, both CSVs opened; each trace sent with Quick send (Q) to the FFT tab; there, Compare; the
 *  example unticked; the two rows' SFDR read (the spur is the largest component besides the tone). */
export async function fftT4(browser, base, fx) {
  const ctx = await context(browser);
  const t0 = performance.now();
  try {
    const plotter = await ctx.newPage();
    plotter.setDefaultTimeout(60_000);
    await plotter.goto(`${base}/plotter/main`, { waitUntil: 'load', timeout: 60_000 });
    // Its start screen, which hides the plot, or the plot (BL768).
    await plotter.waitForSelector('[data-testid=plotter-start]:visible, [data-testid=plotter-canvas]:visible', { timeout: 60_000 });
    const s = newSession(plotter);
    // Open both files (Data tab, Open files, two files in the dialog).
    await clickCounted(s, plotter.locator('[data-testid=sidebar-tab-data]'), 'Data tab');
    const chooser = plotter.waitForEvent('filechooser', { timeout: 10_000 });
    await clickCounted(s, plotter.locator('[data-testid=plotter-data-panel]').getByRole('button', { name: 'Open files', exact: true }), 'Open files');
    const fc = await chooser;
    s.act('file', 'choose 2 files (click, Ctrl+click, Open)', 3);
    await s.timed('plotter: open both files', () => fc.setFiles(fx.files),
      () => [...document.querySelectorAll('[role=status]')].some((e) => e.innerText.includes('Loaded 2 files')));
    const qb = plotter.locator('[data-testid=plotter-tb-send-quick]');
    await plotter.waitForFunction(() => /\d/.test(document.querySelector('[data-testid=plotter-tb-send-quick]')?.getAttribute('title') ?? ''), null, { timeout: 30_000 });
    const firstTitle = await qb.getAttribute('title');
    // Q: the first send opens the FFT tab.
    const pageEv = ctx.waitForEvent('page', { timeout: 30_000 });
    await plotter.locator('body').click({ position: { x: 2, y: 2 } }).catch(() => {});
    s.act('key', 'Q (Quick send to FFT)');
    const tq = performance.now();
    await plotter.keyboard.press('q');
    const fft = await pageEv;
    fft.setDefaultTimeout(60_000);
    await fft.waitForFunction((sel) => { const d = document.querySelector(sel)?.dataset; return !!d && Number(d.received) >= 1 && d.analysing === '0'; }, SHELL, { polling: 'raf', timeout: 60_000 });
    s.work.push({ label: 'send 1 → new FFT tab analysed', ms: performance.now() - tq });
    // Back to the plotter, the other trace made active (Traces tab, its row), Q again.
    s.act('tab', 'switch to the plotter tab');
    await plotter.bringToFront();
    await clickCounted(s, plotter.locator('[data-testid=sidebar-tab-traces]'), 'Traces tab');
    const rows = plotter.locator('[data-testid=plotter-trace-row]');
    await clickCounted(s, rows.nth(1).locator('[class*=traceLabel]').first(), 'the second trace');
    await plotter.waitForFunction((t) => (document.querySelector('[data-testid=plotter-tb-send-quick]')?.getAttribute('title') ?? '') !== t, firstTitle, { timeout: 10_000 });
    s.page = fft;
    await s.analysed('send 2 → FFT tab analysed', async () => { s.act('key', 'Q (Quick send to FFT)'); await plotter.keyboard.press('q'); }, { received: '2' });
    s.act('tab', 'switch to the FFT tab');
    await fft.bringToFront();
    // U1c-3a (D22): Compare is the dock's tab; the example (the page's first dataset) is a shown row too, so it is
    // unticked there, then the toggle draws the other send over the analysed one.
    await clickCounted(s, fft.locator('[data-testid=fft-status-tab-compare]'), 'Compare (its dock tab on the status line)');
    await fft.waitForSelector('[data-testid=fft-compare]');
    const ex = fft.locator('[data-testid=fft-compare-row]').filter({ hasNotText: '(from Plotter)' }).locator('input[type=checkbox]');
    if (await ex.count()) await clickCounted(s, ex.first(), 'untick the example (its Compare row)');
    await s.timed('Compare: table and overlay', () => clickCounted(s, fft.locator('[data-testid=fft-compare-overlay]'), 'Show on the plot'),
      (k) => (document.querySelector('[data-testid=fft-plot]')?.dataset.series ?? '').split(' ').filter((x) => x.startsWith('cmp-')).length === k, 1);
    const tbl = await compareTable(fft);
    const shell = await fft.evaluate((sel) => ({ ...document.querySelector(sel).dataset }), SHELL);
    return { s, wallMs: performance.now() - t0, table: tbl, shell, firstTitle };
  } finally { await ctx.close(); }
}

/** Compare's table (U1c-3a: the dock tab), its analysed and shown rows: [{ dataset, window, sndr, enob, snr, thd, sfdr }]. */
const compareTable = (page) => page.evaluate(() =>
  [...document.querySelectorAll('[data-testid=fft-compare-row]')].filter((r) => r.dataset.active === '1' || r.dataset.shown === '1').map((r) => {
    const c = [...r.querySelectorAll('td')].map((d) => d.innerText.trim());
    return { dataset: c[1], window: c[4], sndr: c[5], enob: c[6], snr: c[7], thd: c[8], sfdr: c[9] };
  }));

