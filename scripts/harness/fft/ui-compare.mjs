// Area `compare` of `npm run ui` (U1c-3a, D22, P45): Compare is the dock's Compare tab and overlays on the Analyzer's
// one plot, no longer a workspace. With the example and two presets opened in the Datasets section, the Compare tab
// has a row per dataset (fs, N, the metrics); the title bar has no Compare tab; the toggle draws the other shown
// datasets' spectra on the plot (the plot's series and its title, which names the count; the legend is drawn from the
// same series), and the plot keeps its full stage (P45: no page with an empty half); a row hidden in the table leaves
// the plot; each change is one undo entry, undone and redone; a reload restores the toggle and the rows; removing a
// dataset in the Datasets section (its one home since U4b-2, D36, P60: the Compare table has no remove button and says
// where it is) removes its row (one entry). A 10 M-sample record and a 2^20-sample one analysed for Compare show their wait on the
// status line and in the tab. An old session saved in the Compare workspace and a v2 link naming it open the Analyzer with the Compare
// tab and the overlays on, without error (the link on a fresh visit). At phone width the table scrolls inside the dock.
import { readFile } from 'node:fs/promises';
import { tsImport } from 'tsx/esm/api';
import { check, closeArea, closeExport, idle, note, openArea, openExportFrom, openSheet, ROUTE, stored, waitFor } from './ui-lib.mjs';
import { perfFixtures } from './fixtures/perf.mjs';

const A = 'compare';
const VIEW = { width: 1440, height: 900 };
const SESSION = 'ys.fft.session.v1';
const UNDO = '[data-testid=fft-undo]';
const REDO = '[data-testid=fft-redo]';

/** The Compare tab and the plot as the page shows them. */
const cmpState = (page) => page.evaluate(() => {
  const c = document.querySelector('[data-testid=fft-compare]');
  const p = document.querySelector('[data-testid=fft-plot]');
  const rows = [...document.querySelectorAll('[data-testid=fft-compare-row]')].map((r) => ({
    name: r.dataset.name, active: r.dataset.active === '1', shown: r.dataset.shown === '1', done: r.dataset.state === 'done', cells: r.cells.length,
    swatch: !!r.querySelector('span[aria-hidden=true]'), text: [...r.cells].map((td) => td.textContent.trim()),
  }));
  const series = (p?.dataset.series ?? '').split(' ').filter(Boolean);
  return {
    tab: document.querySelector('[data-testid=fft-dock-panel]')?.dataset.tab ?? '',
    dockOpen: document.querySelector('[data-testid=fft-shell]')?.hasAttribute('data-dock-open') ?? false,
    // U1c-3b: the Analyzer is the only workspace (the shell has no data-workspace); its toolbar row says it is shown.
    workspace: document.querySelector('[data-testid=fft-toolbar-row]') ? 'analyzer' : '',
    on: c ? c.dataset.on === '1' : null,
    toggle: document.querySelector('[data-testid=fft-compare-overlay]')?.checked ?? null,
    rows,
    overlays: series.filter((s) => s.startsWith('cmp-')).length,
    primary: series.includes('primary'),
    title: p?.dataset.title ?? '',
    datasets: document.querySelectorAll('[data-testid=fft-dataset-name]').length,
    undoTitle: document.querySelector('[data-testid=fft-undo]')?.title ?? '',
  };
});
const fmt = (s) => `tab ${s.tab}, on ${s.on}, rows ${s.rows.map((r) => `${r.name}${r.active ? '*' : ''}${r.shown ? '+' : ''}${r.done ? '' : '…'}`).join(' | ')}, overlays ${s.overlays}, title "${s.title}", datasets ${s.datasets}`;

async function openCompareTab(page) {
  const status = page.locator('[data-testid=fft-status-tab-compare]');
  if (await status.count()) await status.click();
  else await page.locator('[data-testid=fft-dock-tab-compare]').click();
  await page.waitForSelector('[data-testid=fft-compare]', { timeout: 15_000 });
}
const allDone = (n) => async (page) => { const s = await cmpState(page); return s.rows.length === n && s.rows.every((r) => r.done) ? s : null; };
async function clickStarter(page, label) {
  await page.locator('[data-testid=fft-left-pane]').getByRole('button', { name: label, exact: true }).click();
  await idle(page, 30_000);
}
const rowBox = (page, part) => page.locator('[data-testid=fft-compare-row]').filter({ hasText: part }).locator('input[type=checkbox]');

async function main(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW, downloads: true });
  let saved = null;
  try {
    await page.waitForSelector('[data-testid=fft-plot] canvas');
    await clickStarter(page, 'Non-coherent Audio');
    await clickStarter(page, 'Two-Tone IMD3');
    await openCompareTab(page);
    let s = await waitFor(page, () => allDone(3)(page), 30_000) || (await cmpState(page));
    const tabs = await page.locator('[data-testid=fft-title-bar] [role=tab]').allTextContents();
    const full = s.rows.every((r) => r.cells >= 11 && /S\/s/.test(r.text[2]) && /\d/.test(r.text[3]) && /\d/.test(r.text[5]));
    check(A, 'Compare is a dock tab: a row per dataset (fs, N, the metrics), the analysed one marked, the others shown; no Compare workspace in the title bar',
      s.tab === 'compare' && s.rows.length === 3 && s.rows.filter((r) => r.active).length === 1 && s.rows.filter((r) => r.shown).length === 2 && full && !tabs.some((x) => /Compare/.test(x)) && s.workspace === 'analyzer',
      `${fmt(s)}; title bar tabs ${tabs.join(', ')}; a row: ${s.rows[0]?.text.join(' · ')}`);
    check(A, 'the overlays start off: the plot has the analysed spectrum only', s.on === false && s.overlays === 0 && s.primary, fmt(s));

    // E1e (P4): the dock's one "Export…" link (no CSV or LaTeX button there) opens the Export dialog at Compare CSV,
    // its file named as before and holding a row per analysed dataset (area report compares the text with the writers'
    // and every cell with the dock's). E2c-1: a row's checks are one cell with a line each, so the file is read as CSV
    // (read-exports.mjs `parseCsv`), its rows the dock's datasets by name and its window and figures the dock's cells.
    const oldBtns = await page.locator('[data-testid=fft-compare]').getByRole('button', { name: /comparison|CSV|LaTeX/ }).count();
    await openExportFrom(page, 'compare');
    const ex = await page.evaluate(() => { const d = document.querySelector('[data-testid=fft-export-dialog]'); const f = d?.querySelector('[data-testid=fft-export-data]'); return { format: d?.dataset.format, compare: d?.dataset.compare, file: f?.dataset.file }; });
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30_000 }), page.locator('[data-testid=fft-export-download]').click()]);
    await closeExport(page);
    const { parseCsv, unguard } = await tsImport('./read-exports.mjs', import.meta.url);
    const rows = parseCsv(await readFile(await dl.path(), 'utf8')).map((r) => r.map(unguard));
    await dl.delete().catch(() => {});
    // The CSV's shown cells (every other one after the dataset: fs, N, window, the five figures) against the dock's.
    const same = s.rows.every((r, i) => rows[i + 1]?.[0] === r.name && [2, 3, 4, 5, 6, 7, 8, 9].every((c, k) => rows[i + 1]?.[1 + 2 * k] === r.text[c]));
    check(A, 'E1e (P4): the Compare tab has one "Export…" link and no CSV or LaTeX button; it opens the Export dialog at Compare CSV (fft_compare.csv, a row per dataset under the header, each with the dock\'s name, fs, N, window and figures as shown)',
      oldBtns === 0 && ex.format === 'compare-csv' && ex.compare === 'on' && ex.file === 'fft_compare.csv' && rows.length === s.rows.length + 1 && same,
      `old buttons ${oldBtns}; dialog at ${ex.format}, compare ${ex.compare}, file ${ex.file}, ${rows.length} rows; cells ${same ? 'equal to' : 'NOT equal to'} the dock's; ${rows[1]?.slice(0, 8).join(' · ')} / ${s.rows[0]?.text.join(' · ')}`);

    await page.locator('[data-testid=fft-compare-overlay]').check();
    s = await waitFor(page, async () => { const x = await cmpState(page); return x.overlays === 2 ? x : null; }, 30_000) || (await cmpState(page));
    const swatches = s.rows.filter((r) => r.swatch).length;
    check(A, "the toggle draws the other two datasets' spectra on the Analyzer's plot (series and the title's count), one undo entry",
      s.on && s.toggle && s.primary && s.overlays === 2 && /comparison \(3 datasets\)/.test(s.title) && swatches === 3 && /Compare overlays: off → on/.test(s.undoTitle),
      `${fmt(s)}; swatches ${swatches}; "${s.undoTitle}"`);

    // P45: the plot keeps its full stage (no separate page with an empty half); with the dock closed it takes ≥ 60 %.
    // U4d-1 (D38): the headline strip is the stage's first row; the plot fills the stage under it.
    const fill = await page.evaluate(() => {
      const st = document.querySelector('[data-testid=fft-stage]').getBoundingClientRect();
      const sp = document.querySelector('[data-testid=fft-strip]').getBoundingClientRect();
      const pl = document.querySelector('[data-testid=fft-plot]').getBoundingClientRect();
      return { share: (pl.width * pl.height) / (st.width * (st.bottom - sp.bottom)), rects: [st, sp, pl].map((r) => [r.x, r.y, r.width, r.height].map(Math.round).join(',')).join(' | ') };
    });
    await page.locator('[data-testid=fft-toggle-dock]').click();
    await page.waitForTimeout(400);
    const closed = await page.evaluate(() => {
      const pl = document.querySelector('[data-testid=fft-plot]').getBoundingClientRect();
      return { share: (pl.width * pl.height) / (innerWidth * innerHeight), series: document.querySelector('[data-testid=fft-plot]').dataset.series };
    });
    // D39 (U4d-2a): with the headline strip shown the plot takes ≥ 55 % of 1440×900, with it collapsed ≥ 60 %.
    check(A, 'P45: the overlays are on the one plot, which fills its stage; with the dock closed and the headline strip shown the plot takes ≥ 55 % of 1440×900 (D39) and keeps them',
      fill.share >= 0.95 && closed.share >= 0.55 && /cmp-1/.test(closed.series), `plot ${(fill.share * 100).toFixed(1)} % of the stage under the strip (${fill.rects}); dock closed: ${(closed.share * 100).toFixed(1)} % of the window, series ${closed.series}`);
    await page.locator('[data-testid=fft-strip-collapse]').click();
    await page.waitForTimeout(400);
    const folded = await page.evaluate(() => {
      const pl = document.querySelector('[data-testid=fft-plot]').getBoundingClientRect();
      return { share: (pl.width * pl.height) / (innerWidth * innerHeight), series: document.querySelector('[data-testid=fft-plot]').dataset.series };
    });
    check(A, 'P45: with the dock closed and the headline strip collapsed the plot takes ≥ 60 % of 1440×900 (D39) and keeps the overlays',
      folded.share >= 0.6 && /cmp-1/.test(folded.series), `${(folded.share * 100).toFixed(1)} % of the window, series ${folded.series}`);
    await page.keyboard.press('Control+z');
    await page.waitForSelector('[data-testid=fft-strip-row]');
    await openCompareTab(page);

    const hidden = rowBox(page, 'noncoherent');
    await hidden.uncheck();
    s = await waitFor(page, async () => { const x = await cmpState(page); return x.overlays === 1 ? x : null; }, 30_000) || (await cmpState(page));
    const h = s.rows.find((r) => /noncoherent/.test(r.name));
    check(A, 'a row hidden in the table leaves the plot (one overlay left, its swatch gone), one undo entry',
      s.overlays === 1 && h && !h.shown && !h.swatch && /^Undo Compare 2 datasets/.test(s.undoTitle), `${fmt(s)}; "${s.undoTitle}"`);

    await page.locator(UNDO).click();
    const u1 = await waitFor(page, async () => { const x = await cmpState(page); return x.overlays === 2 ? x : null; }, 30_000) || (await cmpState(page));
    await page.locator(UNDO).click();
    const u2 = await waitFor(page, async () => { const x = await cmpState(page); return x.overlays === 0 && x.toggle === false ? x : null; }, 30_000) || (await cmpState(page));
    await page.locator(REDO).click();
    await page.locator(REDO).click();
    const r2 = await waitFor(page, async () => { const x = await cmpState(page); return x.overlays === 1 && x.toggle ? x : null; }, 30_000) || (await cmpState(page));
    check(A, 'Undo shows the hidden row again, then turns the overlays off; Redo puts both back',
      u1.overlays === 2 && u1.rows.every((r) => r.active || r.shown) && u2.overlays === 0 && u2.toggle === false && r2.overlays === 1 && r2.toggle,
      `after one undo ${fmt(u1)}; after two ${fmt(u2)}; after two redos ${fmt(r2)}`);

    // The autosave writes 500 ms after the last change.
    await page.waitForTimeout(900);
    await page.reload({ waitUntil: 'load' });
    await idle(page, 30_000);
    s = await waitFor(page, async () => { const x = await cmpState(page); return x.tab === 'compare' && x.rows.length === 3 && x.overlays === 1 ? x : null; }, 30_000) || (await cmpState(page));
    const hr = s.rows.find((r) => /noncoherent/.test(r.name));
    check(A, 'a reload restores the toggle, the hidden row and the Compare tab (the autosave, ys.fft.dock.v1)', s.toggle === true && s.overlays === 1 && hr && !hr.shown && s.tab === 'compare', fmt(s));

    const n0 = s.datasets;
    const inTable = await page.locator('[data-testid=fft-compare-table] button').count();
    const where = (await page.locator('[data-testid=fft-compare-remove-note]').textContent().catch(() => '')) ?? '';
    check(A, 'the Compare table has no remove button and says a dataset is removed in the Datasets section (D36, P60)',
      inTable === 0 && /removed in the Datasets section/.test(where), `${inTable} buttons in the table; note "${where}"`);
    await page.locator('[data-testid=fft-setup-section-datasets]').getByRole('button', { name: /^Remove .*noncoherent/ }).click();
    const rm = await waitFor(page, async () => { const x = await cmpState(page); return x.rows.length === 2 ? x : null; }, 10_000) || (await cmpState(page));
    const rmTitle = rm.undoTitle;
    await page.locator(UNDO).click();
    const back = await waitFor(page, async () => { const x = await cmpState(page); return x.rows.length === 3 && x.datasets === n0 ? x : null; }, 30_000) || (await cmpState(page));
    check(A, 'removing a dataset in the Datasets section removes its Compare row, one undo entry that brings it back',
      rm.rows.length === 2 && rm.datasets === n0 - 1 && /^Undo Remove /.test(rmTitle) && back.rows.length === 3 && back.datasets === n0,
      `before ${n0} datasets; removed: ${fmt(rm)} ("${rmTitle}"); undone: ${fmt(back)}`);
    await page.waitForTimeout(900);
    saved = await page.evaluate((k) => localStorage.getItem(k), SESSION);
  } finally {
    await closeArea(A, context, page);
  }
  return saved;
}

/**
 * Times every analysis the page asks of its worker (init script): from the `analyse` post (the wait begins just before
 * it, in the same task) to the reply's arrival, stamped before the page's own `onmessage` runs (the wait ends just
 * after it), so a span is the wait's own length, to within the reply's unpacking. Armed by `window.__cmpJobs = new Map()`.
 */
const timeAnalyses = [() => {
  const W = window.Worker;
  if (!W) return;
  window.Worker = class extends W {
    postMessage(m, ...rest) {
      if (m && m.t === 'analyse' && window.__cmpJobs) window.__cmpJobs.set(m.job, { panel: m.panel, from: performance.now(), to: null });
      return super.postMessage(m, ...rest);
    }
    set onmessage(fn) {
      super.onmessage = typeof fn === 'function' ? (ev) => {
        const d = ev.data;
        const j = d && (d.t === 'result' || d.t === 'error' || d.t === 'cancelled') ? window.__cmpJobs?.get(d.job) : null;
        if (j && j.to === null) j.to = performance.now();
        return fn.call(this, ev);
      } : fn;
    }
    get onmessage() {
      return super.onmessage;
    }
  };
}, null];

/**
 * Compare's analyses of a 10 M-sample record (Welch over every sample) and a 2^20 one: their wait on the status line
 * and in the tab. The worker keeps the stages it computed while each record was the active one, so on a quiet machine
 * it answers in about 70 and 150 ms (measured at 7da243be), at or under the 150 ms (SHOW_AFTER_MS) a wait needs before
 * it shows: then nothing is shown, as the owner's rule wants. So the tab is opened with the page's thread slowed 20x
 * (CDP, as area export's slow wait), where the waits run 460 to 750 ms (180 to 350 at 10x), and the status line is
 * judged by each analysis's measured span (`timeAnalyses`): past 250 ms (150 plus 100 for a slowed page's timer) it
 * must name a record; under 140 ms it must show nothing; between, a NOTE.
 */
async function waits(browser, base) {
  const F = perfFixtures({ log: () => {} });
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW, init: [timeAnalyses] });
  const cdp = await context.newCDPSession(page);
  try {
    await page.locator('input[type=file]').first().setInputFiles([F.noiseWav.file, F.cmp[0].file]);
    await idle(page, 90_000, (d) => /perf-cmp|noise-white/.test(d.active ?? ''));
    // The example analysed again; the two records become Compare's other rows.
    await page.locator('[data-testid=fft-dataset-name]').filter({ hasNotText: /perf-cmp|noise-white/ }).first().click();
    await idle(page, 60_000, (d) => !/perf-cmp|noise-white/.test(d.active ?? ''));
    await page.evaluate(() => {
      const rec = { pending: new Set(), status: new Set(), rows: false };
      window.__cmpWaits = rec;
      window.__cmpJobs = new Map();
      const look = () => {
        const p = document.querySelector('[data-testid=fft-compare-pending]');
        if (p) rec.pending.add(p.textContent.trim());
        const w = document.querySelector('[data-testid=fft-status-wait]');
        if (w) rec.status.add(w.textContent.trim());
        if (document.querySelector('[data-testid=fft-compare-row][data-state=pending]')) rec.rows = true;
      };
      // Every DOM change is seen (a rAF loop misses what a slowed page shows between two frames).
      rec.obs = new MutationObserver(look);
      rec.obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
      look();
    });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 20 });
    let s;
    try {
      await openCompareTab(page);
      s = await waitFor(page, () => allDone(3)(page), 120_000) || (await cmpState(page));
    } finally {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }).catch(() => {});
    }
    const rec = await page.evaluate(() => {
      const r = window.__cmpWaits;
      r.obs.disconnect();
      const jobs = [...window.__cmpJobs.values()].filter((j) => String(j.panel).startsWith('compare:')).map((j) => (j.to === null ? null : Math.round(j.to - j.from)));
      window.__cmpJobs = null;
      return { pending: [...r.pending], status: [...r.status], rows: r.rows, jobs };
    });
    const named = rec.status.some((x) => /noise-white-10M\.wav|perf-cmp-1\.wav/.test(x));
    const tab = rec.pending.some((x) => /^Analysing for Compare: [12] left…$/.test(x)) && rec.rows && s.rows.every((r) => r.done);
    const spans = rec.jobs.filter((x) => x !== null);
    const ms = spans.length ? Math.max(...spans) : 0;
    const detail = `${rec.jobs.length} analyses ran ${rec.jobs.map((x) => (x === null ? 'unanswered' : `${x} ms`)).join(', ') || 'none'} (20x CPU); status line: ${rec.status.join(' | ') || 'nothing'}; tab: ${rec.pending.join(' | ') || 'nothing'}; pending rows seen ${rec.rows}; then ${fmt(s)}`;
    const ok = rec.jobs.length === 2 && spans.length === 2 && tab;
    if (ms >= 250) {
      check(A, "Compare's analyses show their wait: the status line names the record, the tab says how many are analysed and marks their rows", ok && named, detail);
    } else if (ms < 140) {
      check(A, "Compare's analyses under 140 ms show no wait on the status line (SHOW_AFTER_MS); the tab says how many are analysed and marks their rows", ok && rec.status.length === 0, detail);
      note(A, "Compare's analyses ran too briefly, even at 20x CPU, to check that the status line names the record", detail);
    } else {
      check(A, "Compare's analyses' wait: the tab says how many are analysed and marks their rows", ok, detail);
      note(A, "Compare's longest analysis ran 140 to 250 ms, within the page timer's slack: the status line may or may not name it", detail);
    }
  } finally {
    await cdp.detach().catch(() => {});
    await closeArea(A, context, page);
  }
}

/** An old session saved in the Compare workspace, and a v2 link naming it. */
async function old(browser, base, saved) {
  if (!saved) {
    check(A, 'an old session in the Compare workspace opens the Analyzer with the Compare tab and the overlays on', false, 'no session was saved by the first flow');
    return;
  }
  const rec = JSON.parse(saved);
  rec.ui.workspace = 'compare';
  delete rec.doc.plot.compare; // as saved before U1c-3a
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW, init: [stored(SESSION, JSON.stringify(rec))] });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  try {
    const s = await waitFor(page, async () => { const x = await cmpState(page); return x.tab === 'compare' && x.dockOpen && x.overlays >= 1 ? x : null; }, 30_000) || (await cmpState(page));
    check(A, 'an old session saved in the Compare workspace opens the Analyzer with the Compare tab open and the overlays on, without error',
      s.workspace === 'analyzer' && s.tab === 'compare' && s.dockOpen && s.toggle === true && s.overlays >= 1 && errors.length === 0, `${fmt(s)}; workspace ${s.workspace}, dock open ${s.dockOpen}; errors ${errors.join('; ') || 'none'}`);
  } finally {
    await closeArea(A, context, page);
  }
  const hash = `#s=${Buffer.from(JSON.stringify({ v: 2, setup: {}, workspace: 'compare' })).toString('base64url')}`;
  // A fresh visit (no session): the overlays come from the link alone.
  const l = await openArea(browser, base, A, { viewport: VIEW, route: `${ROUTE}${hash}` });
  try {
    await idle(l.page, 30_000);
    const s = await waitFor(l.page, async () => { const x = await cmpState(l.page); return x.tab === 'compare' && x.toggle === true ? x : null; }, 30_000) || (await cmpState(l.page));
    check(A, 'a v2 link naming the old Compare workspace opens the Compare tab with the overlays on', s.workspace === 'analyzer' && s.tab === 'compare' && s.dockOpen && s.toggle === true, `${fmt(s)}; dock open ${s.dockOpen}`);
  } finally {
    await closeArea(A, l.context, l.page);
  }
}

/** Phone width: the Compare tab's table scrolls inside the dock; the page does not widen. */
async function phone(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: { width: 390, height: 844 } });
  try {
    // U5a: Data & Setup and the dock are bottom sheets on a phone.
    await openSheet(page, 'left');
    await clickStarter(page, 'Non-coherent Audio');
    await openSheet(page, 'dock');
    await openCompareTab(page);
    await waitFor(page, () => allDone(2)(page), 30_000);
    // U5b-2: the overlay toggle is a 40 px target, clicked as a visitor would.
    await page.locator('[data-testid=fft-compare-overlay]').click();
    const s = await waitFor(page, async () => { const x = await cmpState(page); return x.overlays === 1 ? x : null; }, 30_000) || (await cmpState(page));
    const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, table: document.querySelector('[data-testid=fft-compare-table]')?.getBoundingClientRect().width ?? 0 }));
    check(A, 'phone width (390 px): the page does not widen with the Compare table (it scrolls inside the dock), the overlay is drawn', w.doc <= 390 && w.table <= 390 && s.overlays === 1, `page ${w.doc} px wide, table box ${Math.round(w.table)} px; ${fmt(s)}`);
  } finally {
    await closeArea(A, context, page);
  }
}

export async function runCompare(browser, base) {
  const saved = await main(browser, base);
  await waits(browser, base);
  await old(browser, base, saved);
  await phone(browser, base);
}
