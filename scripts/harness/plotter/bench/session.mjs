// The plotter's side of the benchmark (research.md §6, D36): a session drives the page as a person would and counts
// each user action, and times only the page's own work: from the action that starts it to the condition that shows
// it done (polled in the page once per animation frame), never the script's own steps or reading.
//
// What counts as one action: a click (a list is two: open it, choose), a key or chord, a drag, a scroll that brings
// a panel into view, one typed entry (the text of one field; its characters are recorded), and in the system's file
// dialog a double-click on one file, or click + Ctrl+click + Open for two.

import { basename } from 'node:path';
import { CANVAS } from '../ui-lib.mjs';

export function newSession(page) {
  const s = {
    page,
    actions: [],
    work: [],
    act(kind, what, n = 1) { s.actions.push({ kind, what, n }); },
    count() { return s.actions.reduce((a, x) => a + x.n, 0); },
    /** Times `start()` (the action) until `done()` is truthy in the page (polled each frame), `limit` ms at most. */
    async timed(label, start, done, arg, limit = 60000) {
      const t0 = performance.now();
      await start();
      await page.waitForFunction(done, arg, { polling: 'raf', timeout: limit });
      const ms = performance.now() - t0;
      s.work.push({ label, ms });
      return ms;
    },
    workMs() { return s.work.reduce((a, x) => a + x.ms, 0); },
  };
  return s;
}

/** Clicks the Data tab and Open files, and chooses `files` in the file dialog (counted as a person would). */
export async function openThroughDialog(s, files, label) {
  const { page } = s;
  await page.click('[data-testid=sidebar-tab-data]');
  s.act('click', 'Data tab');
  const chooser = page.waitForEvent('filechooser', { timeout: 10000 });
  await page.locator('[data-testid=plotter-data-panel]').getByRole('button', { name: 'Open files', exact: true }).click();
  s.act('click', 'Open files');
  const fc = await chooser;
  if (files.length === 1) s.act('file', `double-click ${basename(files[0])}`);
  else s.act('file', `choose ${files.length} files (click, Ctrl+click, Open)`, files.length + 1);
  const want = files.length === 1 ? 'Loaded 1 file' : `Loaded ${files.length} files`;
  return s.timed(label, () => fc.setFiles(files), (w) => [...document.querySelectorAll('[role=status]')].some((e) => e.innerText.includes(w)), want);
}

/** Clicks `loc` and counts the click, plus a scroll first when the element is not wholly in the viewport (a person
 *  scrolls it into view; Playwright would do it silently). */
export async function clickCounted(s, loc, what) {
  await loc.waitFor({ state: 'visible', timeout: 15000 });
  const inView = await loc.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth;
  });
  if (!inView) {
    await loc.scrollIntoViewIfNeeded();
    s.act('scroll', `to ${what}`);
  }
  s.act('click', what);
  await loc.click();
}

/** The Analysis dock (the section holding the Measurements tab). */
export const card = (page) => page.locator('section', { has: page.locator('[data-testid=plotter-tab-measurements]') });

/** Text of a metric tile by its label, read in the page (e.g. "Rise (10–90%)" → "28.48 µs"), or null. */
export const tileText = (page, label) => page.evaluate((l) => {
  const el = [...document.querySelectorAll('section *')].find((e) => e.children.length === 0 && e.textContent.trim() === l);
  const v = el?.parentElement?.innerText.replace(l, '').trim();
  return v || null;
}, label);

/** In-page predicate source: the tile `label` shows a value other than "—". */
export const TILE_HAS_VALUE = (l) => {
  const el = [...document.querySelectorAll('section *')].find((e) => e.children.length === 0 && e.textContent.trim() === l);
  const v = el?.parentElement?.innerText.replace(l, '').trim();
  return !!v && v !== '—';
};

const SI = { f: 1e-15, p: 1e-12, n: 1e-9, 'µ': 1e-6, u: 1e-6, m: 1e-3, '': 1, k: 1e3, M: 1e6, G: 1e9 };
/** "28.48 µs" → 2.848e-5, "1.371e-7" → 1.371e-7; null when it is not a number. */
export function parseSi(text) {
  const m = /^(-?[\d.]+(?:e[-+]?\d+)?)\s*([fpnµumkMG]?)/.exec(String(text ?? '').trim());
  return m ? Number(m[1]) * SI[m[2]] : null;
}

export { CANVAS };
