// The plotter's screenshot matrix (`npm run shots [step] [base URL]`, docs/plotter/design.md §12). Every state of the
// matrix × widths 390, 1024, 1440 × themes Light, Dark, High Contrast, each a viewport shot downscaled to at most
// 1000 px wide, into out/shots/<step>/<state>-<width>-<theme>.png (git-ignored), plus a full-page shot of the
// "example" state at 1440 and 390, and one contact sheet per theme (sheet-<theme>.png). Without a base URL the site
// is built and served by `startSite` (port 3026) and stopped at the end. Exit 1 when a shot could not be taken.
//
// States as they exist today (the target states come with the U-steps; STATES says how each is reached and which are
// stand-ins). Each shot gets a fresh context, so no state leaks into the next; the three themes run side by side.
// Downscaling is done in the browser: the PNG is drawn onto a canvas 1000 px wide and read back with toDataURL, so
// the page is always laid out at its real viewport width.

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HERE, OUT } from './lib.mjs';
import { CANVAS, ROUTE, START, frames, launchBrowser, readState, settle, startExample, startSite, waitFor } from './ui-lib.mjs';

const args = process.argv.slice(2);
const step = args.find((a) => !/^https?:/.test(a)) ?? 'S2';
const given = args.find((a) => /^https?:/.test(a));
const DIR = join(HERE, 'out', 'shots', step);
const MAX_W = 1000;

const WIDTHS = [[390, 844], [1024, 768], [1440, 900]];
const THEMES = [['light', 'light'], ['dark', 'dark'], ['hc', 'hc']]; // [file name, value of localStorage site.theme]

// --- page helpers: clicks and choices through the DOM, so a control works at every width even when a drawer or the
// phone layout puts it out of view (Playwright's actionability checks would wait for it to scroll into reach).
const jsClickOnce = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; e.click(); return true; }, sel);
// At phone width (U5a) the toolbar's other actions are in the top bar's More panel: opened when the action is not found.
const jsClick = async (page, sel) => {
  if (await jsClickOnce(page, sel)) return true;
  if (!(await jsClickOnce(page, '[data-testid=plotter-toolbar][data-phone] [data-testid=plotter-tb-more]'))) return false;
  await page.waitForTimeout(150);
  return jsClickOnce(page, sel);
};
// At phone width (U5a) Data & Layers is a sheet: opened from the bottom bar.
const phoneSheet = (page, id) => page.evaluate((id) => {
  const sh = document.querySelector('[data-testid=plotter-shell]');
  if (sh?.dataset.mode === 'phone' && sh.dataset.sheet !== id) document.querySelector(`[data-testid=${id === 'left' ? 'plotter-toggle-left-drawer' : 'plotter-dock-toggle'}]`)?.click();
}, id);
// The plotter's own select (U2b) and the toolbar's menus (U3a) open with a click and their item is clicked; native lists are set directly.
const choose = async (page, sel, value) => {
  const native = await page.evaluate((s0) => document.querySelector(s0)?.tagName === 'SELECT', sel);
  if (native) return page.locator(sel).first().selectOption(String(value), { force: true, timeout: 5000 });
  await jsClick(page, sel);
  // A toolbar menu (U3a) lists menuitemradio items; the plotter's own select lists options.
  const menu = await page.evaluate((s0) => document.querySelector(s0)?.getAttribute('aria-haspopup') === 'menu', sel);
  const item = menu ? `[role=menu] [role=menuitemradio][data-value="${value}"]` : `[role=listbox] [role=option][data-value="${value}"]`;
  await page.waitForSelector(item, { state: 'attached', timeout: 5000 });
  await jsClick(page, item);
};
const dataTab = async (page) => { await phoneSheet(page, 'left'); await jsClick(page, '[data-testid=sidebar-tab-data]'); await page.waitForSelector('[data-testid=plotter-data-panel]', { state: 'attached', timeout: 5000 }); };
const tracesTab = async (page) => { await phoneSheet(page, 'left'); await jsClick(page, '[data-testid=sidebar-tab-traces]'); await page.waitForSelector('[data-testid=plotter-traces-sidebar]', { state: 'attached', timeout: 5000 }); };
/** Clicks the i-th row of the trace list (the row's own click selects the trace; its first button is the eye). */
const selectRow = async (page, i) => {
  await tracesTab(page);
  const before = await readState(page);
  const ok = await page.evaluate((k) => {
    const rows = [...document.querySelectorAll('[data-testid=plotter-traces-sidebar] button[aria-label$="(Alt-click to solo)"]')].map((b) => b.parentElement);
    if (!rows[k]) return false;
    rows[k].querySelector('span:not([aria-hidden])')?.click() ?? rows[k].click();
    return true;
  }, i);
  if (!ok) throw new Error(`trace row ${i + 1} not found`);
  const want = before.traces[i]?.id;
  const st = await settle(page, before, (s) => s.selectedTraceId === want);
  if (!st.ok) throw new Error(`trace ${i + 1} not selected`);
};
/** Opens the right Inspector when the shell has it closed (U1b: closed on a first visit, an overlay below 1280 px). */
const openInspector = async (page) => {
  if (await page.$('[data-testid=plotter-right-inspector]')) return;
  await jsClick(page, '[data-testid=plotter-toggle-right-drawer]');
  await page.waitForSelector('[data-testid=plotter-right-inspector]', { state: 'attached', timeout: 5000 });
};
const LANE = '[data-testid=plotter-inspector-lane]';
const DATA_BUSY = () => [...(document.querySelector('[data-testid=plotter-data-panel]')?.querySelectorAll('button') ?? [])].some((b) => b.disabled);

/** name → { how, run(page) }. `how` goes into the notes; "stand-in" marks a state the page does not have yet. */
const STATES = {
  start: {
    how: 'the start screen of a fresh profile (X1): drop zone, no recent files yet, the example cards',
    async run(page) {
      await page.locator(`${START} [data-testid=plotter-start-examples] button`).first().waitFor({ timeout: 15000 });
    },
  },
  empty: {
    how: 'every run removed with the Data tab\'s "Remove run" (X1: the last one can go, and the start screen shows again)',
    async run(page) {
      await dataTab(page);
      const before = await readState(page);
      const n = await page.evaluate(() => { const bs = [...document.querySelectorAll('[data-testid=plotter-data-panel] button[aria-label^="Remove "]')]; bs.forEach((b) => b.click()); return bs.length; });
      if (!n) throw new Error('no "Remove run" button');
      if (!(await settle(page, before, (s) => s.traces.length === 0)).ok) throw new Error('traces left after Remove run');
    },
  },
  example: { how: 'the first example opened from the start screen (four traces), nothing else clicked', async run() {} },
  selected: {
    how: 'second row of the Traces tab clicked (the first trace is selected when the page opens)',
    async run(page) { await selectRow(page, 1); },
  },
  stacked: {
    how: 'traces 2 and 3 moved to lanes 2 and 3 with the right Inspector\'s lane list, then the Stacked toggle',
    async run(page) {
      for (const [row, lane] of [[1, '1'], [2, '2']]) {
        await selectRow(page, row);
        await openInspector(page);
        const before = await readState(page);
        await choose(page, LANE, lane);
        if (!(await settle(page, before, (s) => s.traces[row].subplot === Number(lane))).ok) throw new Error(`trace ${row + 1} not moved to lane ${Number(lane) + 1}`);
      }
      const b = await readState(page);
      if (b.figure.subplotMode !== 'stacked') await jsClick(page, '[data-testid=plotter-toggle-stacked]');
      if (!(await settle(page, b, (s) => s.figure.subplotMode === 'stacked')).ok) throw new Error('not stacked');
    },
  },
  eye: {
    how: 'the SerDes example (10 Gbps NRZ, which opens in Eye mode) chosen in the Quick example list of the Data tab; the Plot type list is set to Eye if it is not',
    async run(page) {
      await dataTab(page);
      const b = await readState(page);
      await choose(page, '[data-testid=quick-preset-select]', 'serdes-eye');
      const st = await settle(page, b, (s) => s.traces.some((t) => t.id === 'tr_eye'));
      if (!st.ok) throw new Error('SerDes example not loaded');
      if (st.state.figure.mode !== 'eye') {
        await choose(page, '[data-testid=plotter-mode-select]', 'eye');
        if (!(await settle(page, st.state, (s) => s.figure.mode === 'eye')).ok) throw new Error('mode is not eye');
      }
    },
  },
  analysis: {
    how: 'the Analysis dock (U1b) opened by its first tab on the status line (U3b), Cursors & scope',
    async run(page) {
      const ok = await page.evaluate(() => {
        const tab = document.querySelector('[data-testid=plotter-status-tab-measurements]') ?? document.querySelector('[data-testid=plotter-phone-nav] [data-testid=plotter-dock-toggle]');
        if (!tab) return false;
        tab.click();
        return true;
      });
      if (!ok) throw new Error('Analysis dock tab not found');
      await page.waitForSelector('[data-testid=plotter-shell][data-dock-open]', { state: 'attached', timeout: 5000 });
    },
  },
  inspector: {
    how: 'the right Inspector opened with the toolbar button (U1b: beside the canvas from 1280 px, over it at 1024)',
    async run(page) { await openInspector(page); },
  },
  fullscreen: {
    how: 'the fullscreen button of the toolbar (U1b: title bar, side panels and dock hidden)',
    async run(page) {
      if (!(await jsClick(page, '[data-testid=plotter-toggle-fullscreen]'))) throw new Error('no fullscreen button');
      await page.waitForSelector('[data-testid=plotter-shell][data-fullscreen]', { state: 'attached', timeout: 5000 });
    },
  },
  export: {
    how: 'Export button of the toolbar (plotter-open-export): the export dialog on its first format',
    async run(page) {
      if (!(await jsClick(page, '[data-testid=plotter-open-export]'))) throw new Error('no export button');
      await page.waitForSelector('[data-testid=plotter-export-modal]', { timeout: 5000 });
    },
  },
  loading: {
    how: 'gen-csv-100MB.csv given to the Data tab’s file input, shot once the load panel (P4b) shows its early overview, with bytes, rows and Cancel',
    async run(page) {
      await dataTab(page);
      const input = page.locator('[data-testid=plotter-data-panel] input[type=file][multiple]');
      await input.setInputFiles(join(OUT, 'gen-csv-100MB.csv'));
      const seen = await waitFor(page, () => page.evaluate(() => (document.querySelector('[data-testid=plotter-load-preview]') ? 'preview' : null)), 10000, 10);
      if (!seen && !(await page.evaluate(DATA_BUSY))) throw new Error('the load panel never showed (loaded too fast?)');
      return { busy: true, preview: !!seen };
    },
  },
  error: {
    how: 'gen-csv-messy.csv given to the Data tab’s file input: the load panel’s error card (P4b) with line 1042, column 3, what was found and the fix buttons',
    async run(page) {
      await dataTab(page);
      const input = page.locator('[data-testid=plotter-data-panel] input[type=file][multiple]');
      await input.setInputFiles(join(OUT, 'gen-csv-messy.csv'));
      const banner = await waitFor(page, async () => !(await page.evaluate(DATA_BUSY)) && page.evaluate(() => document.querySelector('[data-testid=plotter-load-error]')?.textContent ?? null), 10000, 50);
      if (!banner) throw new Error('no error card');
      return { banner };
    },
  },
};
const NAMES = Object.keys(STATES);

// --- capture ------------------------------------------------------------------------------------------------------

let scaler; // a blank page that downscales PNGs on a canvas
async function downscale(png) {
  return Buffer.from(await scaler.evaluate(async ([b64, max]) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    if (img.naturalWidth <= max) return b64;
    const c = document.createElement('canvas');
    c.width = max; c.height = Math.round((img.naturalHeight * max) / img.naturalWidth);
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/png').split(',')[1];
  }, [png.toString('base64'), MAX_W]), 'base64');
}

const shots = []; // { file, state, width, theme, ms, error?, info? }

async function shoot(browser, base, state, [width, height], [theme, value]) {
  const file = `${state}-${width}-${theme}.png`;
  const t0 = Date.now();
  const phone = width < 600;
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone });
  try {
    await context.addInitScript((v) => { try { localStorage.setItem('site.theme', v); } catch { /* storage off */ } }, value);
    const page = await context.newPage();
    await page.goto(base + ROUTE, { waitUntil: 'load', timeout: 30000 });
    await page.waitForSelector(CANVAS, { state: 'attached', timeout: 20000 });
    if (!(await waitFor(page, async () => (await readState(page)) !== null, 6000))) throw new Error('no autosave within 6 s');
    await page.evaluate(() => document.fonts.ready);
    // X1: every state but the start screen begins from the first example, as the page opened before.
    if (state !== 'start') await startExample(page);
    const info = await STATES[state].run(page);
    if (state !== 'loading') { await frames(page, 3); await page.waitForTimeout(250); } // CSS transitions of dialogs and tabs
    writeFileSync(join(DIR, file), await downscale(await page.screenshot({ scale: 'css' })));
    if (state === 'example' && width !== 1024) {
      writeFileSync(join(DIR, `${state}-${width}-${theme}-full.png`), await downscale(await page.screenshot({ scale: 'css', fullPage: true })));
    }
    shots.push({ file, state, width, theme, ms: Date.now() - t0, info });
  } catch (e) {
    shots.push({ file, state, width, theme, ms: Date.now() - t0, error: String(e.message).split('\n')[0].slice(0, 200) });
    console.log(`  MISSING ${file}: ${shots.at(-1).error}`);
  } finally {
    await context.close().catch(() => {});
  }
}

/** One contact sheet per theme: states as rows, widths as columns, each cell scaled to the row height. */
async function sheet(browser, theme) {
  const ROW = 500, LABEL = 110, GAP = 8;
  const cellW = (w, h) => Math.round((ROW * w) / h);
  const width = LABEL + WIDTHS.reduce((a, [w, h]) => a + cellW(w, h) + GAP, 0) + GAP;
  const { readFileSync, existsSync } = await import('node:fs');
  const img = (f) => (existsSync(join(DIR, f)) ? `data:image/png;base64,${readFileSync(join(DIR, f)).toString('base64')}` : null);
  const head = WIDTHS.map(([w, h]) => `<div class="h" style="width:${cellW(w, h)}px">${w} × ${h}</div>`).join('');
  const rows = NAMES.map((s) => `<div class="r"><div class="l">${s}${STATES[s].how.startsWith('stand-in') ? '<br><i>stand-in</i>' : ''}</div>${WIDTHS.map(([w, h]) => {
    const src = img(`${s}-${w}-${theme}.png`);
    return `<div class="c" style="width:${cellW(w, h)}px">${src ? `<img src="${src}">` : '<span>missing</span>'}</div>`;
  }).join('')}</div>`).join('');
  const html = `<!DOCTYPE html><html><head><style>
    body{margin:0;padding:${GAP}px;background:#777;font:13px/1.3 system-ui,sans-serif;color:#fff;width:${width - 2 * GAP}px}
    .r,.hr{display:flex;gap:${GAP}px;margin-bottom:${GAP}px}.l{width:${LABEL - GAP}px;flex:none;font-weight:600}
    .c{height:${ROW}px;flex:none;background:#555;display:flex;align-items:center;justify-content:center}.c img{max-width:100%;max-height:100%}
    .h{flex:none;text-align:center;font-weight:600}</style></head><body>
    <div class="hr"><div class="l">${step} · ${theme}</div>${head}</div>${rows}</body></html>`;
  const page = await browser.newPage({ viewport: { width, height: 800 }, deviceScaleFactor: 1 });
  try {
    await page.setContent(html, { waitUntil: 'load' });
    writeFileSync(join(DIR, `sheet-${theme}.png`), await page.screenshot({ fullPage: true }));
  } finally { await page.close(); }
  return width;
}

// --- run ------------------------------------------------------------------------------------------------------------

const t0 = performance.now();
rmSync(DIR, { recursive: true, force: true });
mkdirSync(DIR, { recursive: true });
const site = await startSite(given);
const ts = performance.now();
const { browser, name, version } = await launchBrowser();
console.log(`=== ${name} ${version} against ${site.base}${ROUTE}: ${NAMES.length} states × ${WIDTHS.length} widths × ${THEMES.length} themes into ${DIR}`);
let sheetW = 0;
try {
  scaler = await browser.newPage();
  await Promise.all(THEMES.map(async (th) => {
    for (const s of NAMES) for (const w of WIDTHS) await shoot(browser, site.base, s, w, th);
  }));
  for (const [theme] of THEMES) sheetW = await sheet(browser, theme);
} finally {
  await browser.close().catch(() => {});
  site.stop();
}
writeFileSync(join(DIR, 'index.json'), JSON.stringify({ step, browser: `${name} ${version}`, at: new Date().toISOString(), states: Object.fromEntries(NAMES.map((s) => [s, STATES[s].how])), shots }, null, 2) + '\n');

const ok = shots.filter((s) => !s.error);
const missing = shots.filter((s) => s.error);
const byState = NAMES.map((s) => `${s} ${ok.filter((x) => x.state === s).length}/${WIDTHS.length * THEMES.length}`).join(', ');
console.log(`=== ${ok.length} of ${shots.length} shots (+ ${ok.filter((s) => s.state === 'example' && s.width !== 1024).length} full-page), 3 sheets ${sheetW} px wide`);
console.log(`    ${byState}`);
for (const m of missing) console.log(`    missing ${m.file}: ${m.error}`);
console.log(`=== shots in ${((performance.now() - ts) / 1000).toFixed(0)} s, ${((performance.now() - t0) / 1000).toFixed(0)} s in all`);
process.exit(missing.length ? 1 : 0);
