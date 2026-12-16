// The screenshot matrix's states (split from shots.mjs in U6b-1, so the a11y area of `npm run ui` scans the same
// states with axe-core): the widths, themes and lanes, the words of the tabs per language, the page helpers and STATES
// (design.md §7's states as today's page reaches them; see shots.mjs). `fixtures()` makes the WAV fixtures once.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUT } from './lib.mjs';
import { idle, pick, SHELL, startExample, waitFor } from './ui-lib.mjs';
import { wavFixture } from './fixtures/wav.mjs';

export const WIDTHS = [[390, 844], [1024, 768], [1440, 900]];
export const THEMES = [['light', 'Light'], ['dark', 'Dark'], ['hc', 'High Contrast']]; // [site.theme value, label]
// Four lanes run side by side: each theme in English at every width, and Norwegian at 1440 Light.
export const LANES = [
  ...THEMES.map(([theme]) => ({ theme, lang: 'en', widths: WIDTHS })),
  { theme: 'light', lang: 'nb', widths: [WIDTHS[2]] },
];

// Words of the tabs the states click, per language (lib/ui/i18n/fft.ts).
export const WORDS = {
  en: { analyzer: 'Analyzer', harmonics: 'Harmonics', window: 'Window', time: 'Time domain', intnoise: 'Int. noise' },
  nb: { analyzer: 'Analysator', harmonics: 'Harmoniske', window: 'Vindu', time: 'Tidsdomene', intnoise: 'Int. støy' },
};

// --- page helpers ---------------------------------------------------------------------------------------------------
export const frames = (page, n = 2) => page.evaluate((k) => new Promise((r) => { const f = () => (--k <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
/** Clicks the first element matching `sel` through the DOM; false when there is none. */
export const jsClick = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; e.click(); return true; }, sel);
/** U5a: below 768 px the page is in its phone layout (the top bar, the sheets). */
export const isPhone = (page) => page.evaluate((s) => document.querySelector(s)?.dataset.mode === 'phone', SHELL);
/** U5a: on a phone, opens the bottom sheet `id` (left Data & Setup, right Results, dock) from the bottom bar. */
export async function sheet(page, id) {
  if (!(await isPhone(page)) || (await page.evaluate((s) => document.querySelector(s)?.dataset.sheet, SHELL)) === id) return;
  await jsClick(page, `[data-testid=fft-toggle-${id}]`);
  await page.waitForTimeout(300);
}
/** Clicks the tab (workspace or plot tab) whose text is `name`, through the DOM (U5a: on a phone in the view menu). */
export async function tab(page, name) {
  // U8d-2a: the tab may come a moment later (the phone's view menu is lazy, idle loads compete): up to 5 s, the menu
  // opened again while it is not open.
  let ok = false;
  for (const t0 = Date.now(); !ok && Date.now() - t0 < 5000; ) {
    if ((await isPhone(page)) && !(await page.locator('[data-testid=fft-view-menu-panel]').count())) await jsClick(page, '[data-testid=fft-view-menu]');
    ok = await page.evaluate((n) => {
      const t = [...document.querySelectorAll('[role=tab]')].find((e) => e.textContent.trim() === n);
      if (!t) return false;
      t.click();
      return true;
    }, name);
    if (!ok) await page.waitForTimeout(100);
  }
  if (!ok) throw new Error(`no tab "${name}"`);
  await frames(page, 2);
}
/** Waits for an analysis a change starts (if one starts within 400 ms) and for the page to be idle again. */
export async function settle(page, ms = 60_000) {
  await waitFor(page, async () => (await page.evaluate((s) => document.querySelector(s)?.dataset.analysing, SHELL)) === '1', 400, 20);
  if (!(await idle(page, ms))) throw new Error('the analysis did not end');
}
/** Opens `file` through the Data panel's file input and waits until it is the active dataset and analysed. */
export async function openFile(page, file, stem) {
  await page.locator('input[type=file]').first().setInputFiles(file);
  const ok = await waitFor(page, async () => (await page.evaluate((s) => document.querySelector(s)?.dataset.active ?? '', SHELL)).includes(stem), 30_000, 50);
  if (!ok) throw new Error(`${stem} did not become the active dataset`);
  await settle(page);
}
/** Chooses `value` in the setup's list with test id `id` (U1c-2a: the plotter's PlSelect) and waits for the analysis. */
export async function choose(page, id, value) {
  if ((await page.locator(`[data-testid=${id}]`).getAttribute('data-value')) === value) return;
  await sheet(page, 'left');
  await pick(page, id, value);
  await settle(page);
}
export async function type(page, sel, value) {
  await sheet(page, 'left');
  await page.locator(sel).fill(String(value));
  await page.locator(sel).press('Enter'); // D19: a field commits on Enter, Tab or blur
  await page.waitForTimeout(150);
  await settle(page);
}
export const summary = (page) => page.evaluate((s) => {
  const d = document.querySelector(s)?.dataset ?? {};
  const p = document.querySelector('[data-testid=fft-plot]')?.dataset ?? {};
  return [d.active && `active ${d.active}`, d.estimator, d.n && `N ${d.n}`, d.window, p.tab && `tab ${p.tab}${p.view ? `/${p.view}` : ''}`].filter(Boolean).join(', ');
}, SHELL);

// --- fixtures (S1a's families, as WAV through fixtures/wav.mjs; made once in fixtures/out/) ---------------------------
let F = null;
export function fixtures() {
  mkdirSync(OUT, { recursive: true });
  const broken = join(OUT, 'shots-broken.wav');
  // A RIFF header that promises a WAVE and then holds text: the read fails.
  writeFileSync(broken, Buffer.concat([Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt '), Buffer.from('this is not a wave file at all, only words\n'.repeat(4))]));
  F = { coh16: wavFixture('tone-coh-16'), nc: wavFixture('tone-nc-0.25-96'), welch: wavFixture('noise-white-1M'), broken };
}

// --- the states ------------------------------------------------------------------------------------------------------
// `how` says how today's page is brought to the state; `run(page, w)` does it (w: the language's words) and returns a
// short note of what the page shows. `later` marks a design.md §7 state that does not exist yet, with its step.
export const STATES = {
  start: {
    how: 'X1b-1a: a first visit, the start screen (drop zone with Open and Paste data, the examples as cards, the formats, the privacy line); X1b-1b adds recent files',
    run: async (page) => {
      await page.locator('[data-testid=fft-start-privacy]').waitFor({ state: 'visible', timeout: 30_000 });
      await page.locator('[data-testid=fft-start-example-adc-12bit] svg path').first().waitFor({ state: 'attached', timeout: 10_000 });
      return 'start screen';
    },
  },
  arrival: { how: 'the 12-bit ADC example after one click on its start screen card, analysed', run: async () => {} },
  'status-note': {
    how: 'R1a: the example with the status note’s popover open (What is checked: how it is checked, what is not done yet; a chunk loaded at the press); closed in every other state',
    run: async (page) => {
      if (!(await jsClick(page, '[data-testid=fft-status-note-more]'))) throw new Error('no fft-status-note-more');
      await page.waitForSelector('[data-testid=fft-status-note-detail]', { state: 'visible', timeout: 10_000 });
      await frames(page, 2);
      return 'the status note opened';
    },
  },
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
      // U6b-1: by the examples' test ids, so the state is reached in Norwegian too (their names are translated).
      for (const id of ['non-coherent', 'two-tone']) {
        if (!(await jsClick(page, `[data-testid=fft-example-${id}]`))) throw new Error(`no fft-example-${id} button in the Datasets section`);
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
  // E1e: the one Export dialog (E1d-1, E1d-2; P4), on a phone the bottom sheet (its button in More, clicked in place).
  'export-dialog': {
    how: 'E1e: the Export dialog at PNG, the Default setup: the format groups, the setup, the caption part and the preview',
    run: async (page) => {
      if (!(await jsClick(page, '[data-testid=fft-export-open]'))) throw new Error('no fft-export-open');
      await page.waitForSelector('[data-testid=fft-export-dialog][data-figure=ready][data-preview=ready]', { timeout: 30_000 });
      return 'the Export dialog at PNG';
    },
  },
  'export-data': {
    how: "E1e: the Export dialog opened by the Results card's Export… link: the Data group at Results CSV with the file's name and first lines",
    run: async (page) => {
      if (!(await jsClick(page, '[data-testid=fft-results-export]'))) throw new Error('no fft-results-export');
      await page.waitForSelector('[data-testid=fft-export-dialog][data-format=results-csv] [data-testid=fft-export-data][data-file]', { timeout: 30_000 });
      return 'the Export dialog at Results CSV';
    },
  },
  // E2c-2: the report chosen (its chunk, the paper, the PDF's preview drawn), opened by the Results card's link.
  'export-report': {
    how: "E2c-2: the Export dialog at Report (PDF): the paper choice, the notes and the page's preview drawn",
    run: async (page) => {
      if (!(await jsClick(page, '[data-testid=fft-results-export]'))) throw new Error('no fft-results-export');
      await page.waitForSelector('[data-testid=fft-export-dialog][data-kind=data]', { timeout: 30_000 });
      if (!(await jsClick(page, '[data-testid=fft-export-fmt-report-pdf]'))) throw new Error('no fft-export-fmt-report-pdf');
      await page.waitForSelector('[data-testid=fft-export-report][data-format=report-pdf][data-preview=ready]:not([data-file=""])', { timeout: 60_000 });
      return 'the Export dialog at Report (PDF)';
    },
  },
  // X2d-2: the automatic choices' chip menu (on a phone the one "Auto · n" chip, then the window in its list).
  'auto-menu': {
    how: "X2d-2: the example, the Auto window chip's menu open at the plot's lower right (its reason, Keep, Show in Setup); on a phone through the one 'Auto · n' chip",
    run: async (page) => {
      const phone = await isPhone(page);
      await page.locator(phone ? '[data-testid=fft-auto-phone]' : '[data-testid=fft-auto] > div > [data-testid=fft-auto-chip-window]').click({ timeout: 15_000 });
      if (phone) await page.locator('[data-testid=fft-auto-menu][data-id=all] [data-testid=fft-auto-chip-window]').click({ timeout: 5000 });
      await page.locator('[data-testid=fft-auto-menu][data-id=window] [data-testid=fft-auto-reason]').waitFor({ timeout: 5000 });
      return "the window chip's menu open";
    },
  },
  // X2c-2's link card on the start screen, reached with a hand-made link (ui-link.mjs `handLink`, as its nbPhone).
  'link-card': {
    bare: true,
    how: 'X2c-2: a hand-made settings link (N 4096, made with a long-named bench file) opened in a fresh tab: the start screen with the link card',
    run: async (page) => {
      const { handLink } = await import('./ui-link.mjs');
      const url = page.url().split('#')[0];
      await page.goto('about:blank');
      await page.goto(url + handLink(), { waitUntil: 'load', timeout: 60_000 });
      await page.locator('[data-testid=fft-start-link]').waitFor({ timeout: 15_000 });
      await idle(page, 30_000);
      return 'start screen with the link card';
    },
  },
  theory: {
    how: 'the Theory tab (U7, D40) opened from the "i" of SNDR in Results, a full-width view over the analyzer',
    run: async (page) => {
      await jsClick(page, '[data-testid=fft-results-list] [data-metric="M-SNDR"] [data-part=info]');
      await page.waitForSelector('[data-testid=fft-theory-content] .katex', { timeout: 30_000 });
      await frames(page, 4);
      return 'Theory tab at SNDR';
    },
  },
};
// X1b-1a: every state but `start` (and a `bare` one, which opens its own page) begins with one click on the start
// screen's 12-bit ADC card (the page opened on that example until then), so the states read as before.
for (const [name, st] of Object.entries(STATES)) {
  if (name === 'start' || st.bare || !st.run) continue;
  const run = st.run;
  st.run = async (page, w) => {
    await startExample(page);
    return run(page, w);
  };
}
export const NAMES = Object.keys(STATES);
export const BUILT = NAMES.filter((s) => !STATES[s].later);

