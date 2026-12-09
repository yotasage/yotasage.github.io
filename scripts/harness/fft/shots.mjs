// The FFT tool's screenshot matrix (`npm run shots [base URL] [-- --step=<name>]`, docs/fft/design.md §7). Every
// state of STATES × widths 390, 1024, 1440 × themes Light, Dark, High Contrast in English, plus every state in
// Norwegian at 1440 Light: full-page PNGs (the page's own size at device scale 1, so a page that scrolls is shot whole;
// a dialog state is shot at the viewport, as a fixed backdrop covers only the first screen of a full-page shot)
// into out/shots/<step>/<state>-<width>-<theme>[-nb].png (git-ignored), with index.html (a grid by state and size)
// and index.json (what each state is, every shot's time and what the page said). The step defaults to S2; later steps
// write their own set with --step=U1b and compare it with S2's.
//
// Without a base URL the site is built and served by ui-lib's `startSite` (`next start -p 3029`) and stopped at the
// end; with one (e.g. a dev server on 3030) nothing is built. Each shot gets a fresh context (storage empty but for
// site.theme and site.lang, set before navigation: notes-S0 found that setting them after load does nothing), so no
// state leaks into the next; the four lanes (three themes, Norwegian) run side by side. Clicks go through the DOM so a
// control works at every width without Playwright's wait for it to scroll into reach. Exit 1 when a shot is missing.
//
// States are design.md §7's, mapped to today's page; the ones that do not exist yet are listed in the index as
// "not built (step)" and come with that step's own set.

import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HERE, OUT } from './lib.mjs';
import { idle, launchBrowser, pick, ROUTE, SHELL, startSite, waitFor } from './ui-lib.mjs';
import { wavFixture } from './fixtures/wav.mjs';

const args = process.argv.slice(2);
const step = args.find((a) => a.startsWith('--step='))?.slice(7) || 'S2';
const given = args.find((a) => /^https?:/.test(a));
const DIR = join(HERE, 'out', 'shots', step);

const WIDTHS = [[390, 844], [1024, 768], [1440, 900]];
const THEMES = [['light', 'Light'], ['dark', 'Dark'], ['hc', 'High Contrast']]; // [site.theme value, label]
// Four lanes run side by side: each theme in English at every width, and Norwegian at 1440 Light.
const LANES = [
  ...THEMES.map(([theme]) => ({ theme, lang: 'en', widths: WIDTHS })),
  { theme: 'light', lang: 'nb', widths: [WIDTHS[2]] },
];

// Words of the tabs the states click, per language (lib/ui/i18n/fft.ts).
const WORDS = {
  en: { analyzer: 'Analyzer', harmonics: 'Harmonics', window: 'Window', time: 'Time domain', intnoise: 'Int. noise' },
  nb: { analyzer: 'Analysator', harmonics: 'Harmoniske', window: 'Vindu', time: 'Tidsdomene', intnoise: 'Int. støy' },
};

// --- page helpers ---------------------------------------------------------------------------------------------------
const frames = (page, n = 2) => page.evaluate((k) => new Promise((r) => { const f = () => (--k <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
/** Clicks the first element matching `sel` through the DOM; false when there is none. */
const jsClick = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; e.click(); return true; }, sel);
/** U5a: below 768 px the page is in its phone layout (the top bar, the sheets). */
const isPhone = (page) => page.evaluate((s) => document.querySelector(s)?.dataset.mode === 'phone', SHELL);
/** U5a: on a phone, opens the bottom sheet `id` (left Data & Setup, right Results, dock) from the bottom bar. */
async function sheet(page, id) {
  if (!(await isPhone(page)) || (await page.evaluate((s) => document.querySelector(s)?.dataset.sheet, SHELL)) === id) return;
  await jsClick(page, `[data-testid=fft-toggle-${id}]`);
  await page.waitForTimeout(300);
}
/** Clicks the tab (workspace or plot tab) whose text is `name`, through the DOM (U5a: on a phone in the view menu). */
async function tab(page, name) {
  if ((await isPhone(page)) && !(await page.locator('[data-testid=fft-view-menu-panel]').count())) await jsClick(page, '[data-testid=fft-view-menu]');
  const ok = await page.evaluate((n) => {
    const t = [...document.querySelectorAll('[role=tab]')].find((e) => e.textContent.trim() === n);
    if (!t) return false;
    t.click();
    return true;
  }, name);
  if (!ok) throw new Error(`no tab "${name}"`);
  await frames(page, 2);
}
/** Waits for an analysis a change starts (if one starts within 400 ms) and for the page to be idle again. */
async function settle(page, ms = 60_000) {
  await waitFor(page, async () => (await page.evaluate((s) => document.querySelector(s)?.dataset.analysing, SHELL)) === '1', 400, 20);
  if (!(await idle(page, ms))) throw new Error('the analysis did not end');
}
/** Opens `file` through the Data panel's file input and waits until it is the active dataset and analysed. */
async function openFile(page, file, stem) {
  await page.locator('input[type=file]').first().setInputFiles(file);
  const ok = await waitFor(page, async () => (await page.evaluate((s) => document.querySelector(s)?.dataset.active ?? '', SHELL)).includes(stem), 30_000, 50);
  if (!ok) throw new Error(`${stem} did not become the active dataset`);
  await settle(page);
}
/** Chooses `value` in the setup's list with test id `id` (U1c-2a: the plotter's PlSelect) and waits for the analysis. */
async function choose(page, id, value) {
  if ((await page.locator(`[data-testid=${id}]`).getAttribute('data-value')) === value) return;
  await sheet(page, 'left');
  await pick(page, id, value);
  await settle(page);
}
async function type(page, sel, value) {
  await sheet(page, 'left');
  await page.locator(sel).fill(String(value));
  await page.locator(sel).press('Enter'); // D19: a field commits on Enter, Tab or blur
  await page.waitForTimeout(150);
  await settle(page);
}
const summary = (page) => page.evaluate((s) => {
  const d = document.querySelector(s)?.dataset ?? {};
  const p = document.querySelector('[data-testid=fft-plot]')?.dataset ?? {};
  return [d.active && `active ${d.active}`, d.estimator, d.n && `N ${d.n}`, d.window, p.tab && `tab ${p.tab}${p.view ? `/${p.view}` : ''}`].filter(Boolean).join(', ');
}, SHELL);

// --- fixtures (S1a's families, as WAV through fixtures/wav.mjs; made once in fixtures/out/) ---------------------------
let F = null;
function fixtures() {
  mkdirSync(OUT, { recursive: true });
  const broken = join(OUT, 'shots-broken.wav');
  // A RIFF header that promises a WAVE and then holds text: the read fails.
  writeFileSync(broken, Buffer.concat([Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt '), Buffer.from('this is not a wave file at all, only words\n'.repeat(4))]));
  F = { coh16: wavFixture('tone-coh-16'), nc: wavFixture('tone-nc-0.25-96'), welch: wavFixture('noise-white-1M'), broken };
}

// --- the states ------------------------------------------------------------------------------------------------------
// `how` says how today's page is brought to the state; `run(page, w)` does it (w: the language's words) and returns a
// short note of what the page shows. `later` marks a design.md §7 state that does not exist yet, with its step.
const STATES = {
  start: { later: 'X1', how: 'the start screen (Continue, drop zone, recent files, examples): not built; today the page opens on the example (arrival)' },
  arrival: { how: 'the page as it opens: the default 12-bit ADC example, analysed', run: async () => {} },
  'coherent-16': {
    how: 'tone-coh-16.wav (S1a: 2^16 samples, bin 4099, 16 bit, −0.5 dBFS, 1 MS/s) opened, DFT, N 65 536, bits 16, window as the page picks it',
    run: async (page) => {
      await openFile(page, F.coh16.file, 'tone-coh-16');
      await choose(page, 'fft-est', 'dft');
      await type(page, '#fft-n', 65536);
      await type(page, '#fft-bits', 16);
    },
  },
  'noncoherent-auto': {
    how: 'tone-nc-0.25-96.wav (S1a: 2^16 samples, 1001.25 cycles, SNR 96 dB) opened, DFT, N 65 536, window Auto',
    run: async (page) => {
      await openFile(page, F.nc.file, 'tone-nc-0.25-96');
      await choose(page, 'fft-est', 'dft');
      await type(page, '#fft-n', 65536);
      await choose(page, 'fft-window', 'auto');
    },
  },
  'welch-1M': {
    how: 'noise-white-1M.wav (S1a: 2^20 samples of white noise, 1 MS/s) opened, Welch with the page\'s segments and overlap',
    run: async (page) => {
      await openFile(page, F.welch.file, 'noise-white-1M');
      await choose(page, 'fft-est', 'welch');
    },
  },
  harmonics: { how: 'the example, plot tab Harmonics', run: (page, w) => tab(page, w.harmonics) },
  'window-shape': { how: 'the example, plot tab Window, view Shape', run: (page, w) => tab(page, w.window) },
  'window-response': {
    how: 'the example, plot tab Window, view Response (the tone\'s bins)',
    run: async (page, w) => { await tab(page, w.window); if (!(await jsClick(page, '[data-testid=fft-win-response]'))) throw new Error('no Response button'); await frames(page, 2); },
  },
  time: { how: 'the example, plot tab Time domain', run: (page, w) => tab(page, w.time) },
  intnoise: { how: 'the example, plot tab Integrated noise', run: (page, w) => tab(page, w.intnoise) },
  cursors: { later: 'U3', how: 'cursors A and B placed with Δf, ΔdB and band power: not built' },
  'coherent-setup': {
    // A viewport shot: in a full-page shot the panel's fixed backdrop covers only the first screen's height.
    viewport: true,
    how: 'the example, the Coherent setup panel opened from "Coherent setup…" by N, its f₀ fitted (viewport shot: a dialog)',
    run: async (page) => {
      if (!(await jsClick(page, '[data-testid=fft-open-coherent]'))) throw new Error('no Coherent setup button');
      await page.waitForSelector('[data-testid=fft-coherent]', { timeout: 10_000 });
      await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=fft-coh-f0]')?.dataset.f0 !== ''), 10_000, 50);
    },
  },
  'compare-3': {
    how: 'U1c-3a: the example and two more presets opened in the Datasets section, the Compare dock tab open with the overlays on (three spectra on the one plot)',
    run: async (page) => {
      for (const label of ['Non-coherent Audio', 'Two-Tone IMD3']) {
        const ok = await page.evaluate((l) => {
          const b = [...document.querySelectorAll('[data-testid=fft-left-pane] button')].find((e) => e.textContent.trim() === l);
          if (!b) return false;
          b.click();
          return true;
        }, label);
        if (!ok) throw new Error(`no "${label}" button in the Datasets section`);
        await settle(page);
      }
      if (!(await jsClick(page, '[data-testid=fft-status-tab-compare]'))) await jsClick(page, '[data-testid=fft-dock-tab-compare]');
      await sheet(page, 'dock'); // U5a: on a phone the Compare tab is in the dock's sheet, left open in the shot
      await page.waitForSelector('[data-testid=fft-compare-overlay]', { timeout: 15_000 });
      await jsClick(page, '[data-testid=fft-compare-overlay]');
      const drawn = await waitFor(page, () => page.evaluate(() => /cmp-1/.test(document.querySelector('[data-testid=fft-plot]')?.dataset.series ?? '')), 30_000, 50);
      await idle(page, 60_000);
      return drawn ? 'three spectra on the plot' : 'the overlays were not drawn within 30 s';
    },
  },
  error: {
    how: 'a broken file (shots-broken.wav: a RIFF header, then text) opened: the read error as the page shows it',
    run: async (page) => {
      await page.locator('input[type=file]').first().setInputFiles(F.broken);
      const seen = await waitFor(page, () => page.evaluate(() => !!document.querySelector('[data-testid=fft-read-error], [data-testid=fft-parse-error]')), 10_000, 50);
      await idle(page, 30_000);
      return seen ? 'error banner shown' : 'no error banner within 10 s';
    },
  },
  'export-dialog': { later: 'E1', how: 'the Export dialog with its live preview: not built; today export is three rows of buttons (P4)' },
  theory: {
    how: 'the Theory panel (U1c-3b) opened from the "i" of SNDR in Results, over the Results pane',
    run: async (page) => {
      await jsClick(page, '[data-testid=fft-results-list] [data-metric="M-SNDR"] [data-part=label] button');
      await page.waitForSelector('[data-testid=fft-theory-content] .katex', { timeout: 30_000 });
      await frames(page, 4);
      return 'Theory panel at SNDR';
    },
  },
};
const NAMES = Object.keys(STATES);
const BUILT = NAMES.filter((s) => !STATES[s].later);

// --- capture ---------------------------------------------------------------------------------------------------------
const shots = []; // { file, state, width, theme, lang, ms, w, h, info?, error? }

async function shoot(browser, base, state, [width, height], theme, lang) {
  const file = `${state}-${width}-${theme}${lang === 'en' ? '' : `-${lang}`}.png`;
  const t0 = Date.now();
  const phone = width < 600;
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone });
  try {
    await context.addInitScript(([t, l]) => { try { localStorage.setItem('site.theme', t); localStorage.setItem('site.lang', l); } catch { /* about:blank has no storage */ } }, [theme, lang]);
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    await page.goto(base + ROUTE, { waitUntil: 'load', timeout: 60_000 });
    if (!(await idle(page, 30_000))) throw new Error('the first analysis did not end within 30 s');
    await page.waitForFunction((l) => document.documentElement.lang === l, lang, { timeout: 10_000 });
    const note = await STATES[state].run(page, WORDS[lang]);
    // U5a: on a phone a sheet opened to set a field is closed again, so the shot shows the plot (Compare keeps its own).
    const open = await page.evaluate((s) => document.querySelector(s)?.dataset.sheet, SHELL);
    if (open && state !== 'compare-3') {
      await jsClick(page, `[data-testid=fft-toggle-${open}]`);
      await page.waitForTimeout(300);
    }
    await page.evaluate(() => document.fonts.ready);
    await frames(page, 3);
    await page.waitForTimeout(250); // CSS transitions of dialogs and tabs
    await page.evaluate(() => window.scrollTo(0, 0));
    const size = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]);
    writeFileSync(join(DIR, file), await page.screenshot({ fullPage: !STATES[state].viewport, scale: 'css' }));
    shots.push({ file, state, width, theme, lang, ms: Date.now() - t0, w: size[0], h: size[1], info: [note, await summary(page)].filter(Boolean).join('; ') });
  } catch (e) {
    shots.push({ file, state, width, theme, lang, ms: Date.now() - t0, error: String(e.message).split('\n')[0].slice(0, 200) });
    console.log(`  MISSING ${file}: ${shots.at(-1).error}`);
  } finally {
    await context.close().catch(() => {});
  }
}

// --- the index -------------------------------------------------------------------------------------------------------
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function indexHtml(meta) {
  const cols = [...WIDTHS.flatMap(([w]) => THEMES.map(([t, label]) => ({ w, t, lang: 'en', head: `${w} · ${label}` }))), { w: 1440, t: 'light', lang: 'nb', head: '1440 · Light · NB' }];
  const cell = (state, c) => {
    const s = shots.find((x) => x.state === state && x.width === c.w && x.theme === c.t && x.lang === c.lang);
    if (!s) return '<td></td>';
    if (s.error) return `<td class="miss">missing<br><small>${esc(s.error)}</small></td>`;
    return `<td><a href="${s.file}" title="${esc(`${s.file}: ${s.w}×${s.h} px, ${s.ms} ms; ${s.info ?? ''}`)}"><img loading="lazy" src="${s.file}" alt="${esc(s.file)}"></a><small>${s.w}×${s.h}</small></td>`;
  };
  const rows = NAMES.map((state) => {
    const st = STATES[state];
    const label = `<th><b>${esc(state)}</b><small>${esc(st.how)}</small></th>`;
    if (st.later) return `<tr class="later">${label}<td colspan="${cols.length}">not built (${st.later})</td></tr>`;
    return `<tr>${label}${cols.map((c) => cell(state, c)).join('')}</tr>`;
  }).join('\n');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>FFT shots ${esc(step)}</title><style>
body{margin:0;padding:12px;background:#666;color:#fff;font:13px/1.35 system-ui,sans-serif}
h1{font-size:18px;margin:0 0 4px}p{margin:0 0 10px}table{border-collapse:separate;border-spacing:6px}
th,td{vertical-align:top;background:#4a4a4a;padding:4px}thead th{position:sticky;top:0;background:#333;z-index:1}
tbody th{width:170px;text-align:left;font-weight:normal}tbody th small{display:block;color:#ccc;margin-top:4px}
td{width:150px}td img{width:150px;height:260px;object-fit:cover;object-position:top;display:block;background:#555}
td small{color:#ccc}tr.later td{color:#ffd27a;font-style:italic;width:auto}td.miss{color:#ff9a9a}
</style></head><body><h1>FFT &amp; Spectrum Analyzer · screenshots ${esc(step)}</h1>
<p>${esc(meta)}. Full-page PNGs at device scale 1; each cell shows the top of the page; click for the whole picture.</p>
<table><thead><tr><th>state</th>${cols.map((c) => `<th>${esc(c.head)}</th>`).join('')}</tr></thead><tbody>
${rows}
</tbody></table></body></html>
`;
}

// --- run -------------------------------------------------------------------------------------------------------------
const t0 = performance.now();
rmSync(DIR, { recursive: true, force: true });
mkdirSync(DIR, { recursive: true });
fixtures();
const site = await startSite(given);
const ts = performance.now();
const { browser, name, version } = await launchBrowser();
const total = LANES.reduce((a, l) => a + l.widths.length * BUILT.length, 0);
console.log(`=== ${name} ${version} against ${site.base}${ROUTE}: ${BUILT.length} states (${NAMES.length - BUILT.length} not built), ${total} shots into ${DIR}`);
try {
  await Promise.all(LANES.map(async ({ theme, lang, widths }) => {
    for (const s of BUILT) for (const w of widths) await shoot(browser, site.base, s, w, theme, lang);
  }));
} finally {
  await browser.close().catch(() => {});
  site.stop();
}
const order = (x) => NAMES.indexOf(x.state) * 1000 + WIDTHS.findIndex(([w]) => w === x.width) * 100 + THEMES.findIndex(([t]) => t === x.theme) * 10 + (x.lang === 'en' ? 0 : 1);
shots.sort((a, b) => order(a) - order(b));
const meta = `${name} ${version}, ${site.base}${ROUTE}, ${new Date().toISOString()}`;
writeFileSync(join(DIR, 'index.json'), JSON.stringify({ step, browser: `${name} ${version}`, at: new Date().toISOString(),
  states: Object.fromEntries(NAMES.map((s) => [s, STATES[s].later ? `not built (${STATES[s].later}): ${STATES[s].how}` : STATES[s].how])), shots }, null, 2) + '\n');
writeFileSync(join(DIR, 'index.html'), indexHtml(meta));

const ok = shots.filter((s) => !s.error && existsSync(join(DIR, s.file)));
const missing = shots.filter((s) => s.error);
console.log(`=== ${ok.length} of ${shots.length} shots; ${BUILT.map((s) => `${s} ${ok.filter((x) => x.state === s).length}`).join(', ')}`);
console.log(`    not built: ${NAMES.filter((s) => STATES[s].later).map((s) => `${s} (${STATES[s].later})`).join(', ')}`);
for (const m of missing) console.log(`    missing ${m.file}: ${m.error}`);
console.log(`=== shots in ${((performance.now() - ts) / 1000).toFixed(0)} s, ${((performance.now() - t0) / 1000).toFixed(0)} s in all; ${join(DIR, 'index.html')}`);
process.exit(missing.length ? 1 : 0);
