// The FFT tool's side of the benchmark (research.md §6): a session drives the page as a person would, counts each user
// action and times only the page's own work: from the action that starts it to the condition that shows it done
// (polled in the page once per animation frame), never the script's own steps or reading. The pattern is the plotter's
// bench/session.mjs; the generic parts are copied, not imported (the plotter's harness has its own install).
//
// What counts as one action: a click (a list is two: open it, choose), a key or chord, a drag, a scroll that brings
// something into view, one typed entry (the text of one field), a switch to another browser tab, and in the system's
// file dialog a double-click on one file, or click + Ctrl+click + Open for two. A form field is two: click it, type.

import { basename } from 'node:path';
import { SHELL } from '../ui-lib.mjs';

/** Init script: window.__fftSig() is the analysis shown (the shell's data and the Results rail's text, U4). A small
 *  analysis runs on the page and its busy flag never reaches the DOM, so a change is seen by this signature. */
export const BENCH_INIT = [() => {
  window.__fftSig = () => {
    const d = document.querySelector('[data-testid=fft-shell]');
    const t = document.querySelector('[data-testid=fft-results-list]');
    return d ? JSON.stringify({ ...d.dataset, analysing: '' }) + (t?.innerText ?? '') : '';
  };
}, undefined];

export function newSession(page) {
  const s = {
    page,
    actions: [],
    work: [],
    act(kind, what, n = 1) { s.actions.push({ kind, what, n }); },
    count() { return s.actions.reduce((a, x) => a + x.n, 0); },
    /** Times `start()` (the action) until `done(arg)` is truthy in the page (polled each frame), `limit` ms at most. */
    async timed(label, start, done, arg, limit = 120_000) {
      const t0 = performance.now();
      await start();
      await s.page.waitForFunction(done, arg, { polling: 'raf', timeout: limit });
      const ms = performance.now() - t0;
      s.work.push({ label, ms });
      return ms;
    },
    /** Times `start()` until the analysis shown has changed and none runs, on the shell with `want` in its data (substrings). */
    async analysed(label, start, want = {}, limit = 120_000) {
      const c = await s.page.evaluate(() => window.__fftSig());
      const p = s.page;
      const t0 = performance.now();
      await start();
      await p.waitForFunction(({ c, want, sel }) => {
        const d = document.querySelector(sel)?.dataset;
        return !!d && window.__fftSig() !== c && d.analysing === '0' && Object.entries(want).every(([k, v]) => String(d[k] ?? '').includes(v));
      }, { c, want, sel: SHELL }, { polling: 'raf', timeout: limit });
      const ms = performance.now() - t0;
      s.work.push({ label, ms });
      return ms;
    },
    workMs() { return s.work.reduce((a, x) => a + x.ms, 0); },
  };
  return s;
}

/** Clicks `loc` and counts the click, plus a scroll first when the element is not wholly in the viewport. */
export async function clickCounted(s, loc, what) {
  await loc.waitFor({ state: 'visible', timeout: 15_000 });
  if (!(await inView(loc))) {
    await loc.scrollIntoViewIfNeeded();
    s.act('scroll', `to ${what}`);
  }
  s.act('click', what);
  await loc.click();
}
const inView = (loc) => loc.evaluate((el) => {
  const r = el.getBoundingClientRect();
  return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth;
});

/** A form field: click it (a scroll first when out of view), type `value` over what it holds: two actions. */
export async function typeField(s, sel, value, what) {
  const loc = s.page.locator(sel);
  await clickCounted(s, loc, what);
  s.act('type', `${what}: "${value}"`);
  await loc.fill(String(value));
  await loc.press('Enter'); // D19 (A4a): a field commits on Enter, Tab or blur
}

/** The drop zone (click to browse) and the file dialog: two actions; timed until the file is the active, analysed dataset. */
export async function openFile(s, file, label = `open ${basename(file)}`) {
  const { page } = s;
  const zone = page.locator('[role=button]', { hasText: 'or click to browse' }).first();
  const chooser = page.waitForEvent('filechooser', { timeout: 10_000 });
  await clickCounted(s, zone, 'the drop zone (click to browse)');
  const fc = await chooser;
  s.act('file', `double-click ${basename(file)}`);
  const stem = basename(file).replace(/\.[^.]+$/, '');
  return s.analysed(label, () => fc.setFiles(file), { active: stem });
}

/** The Results rail (U4: every metric's one row) as the page shows it: { metricId: { label, value, more } } (value: the
 *  row's value with its unit, more: its sub-line). Ids as M-SNR, M-SNDR, M-ENOB, M-SFDR, M-THD, M-FUND, M-NF, M-NINT. */
export const resultsRail = (page) => page.evaluate(() => {
  const out = {};
  const txt = (e) => (e?.innerText ?? '').replace(/\s+/g, ' ').trim();
  for (const r of document.querySelectorAll('[data-testid=fft-results-list] [data-testid=fft-result-row]')) {
    const l = r.querySelector('[data-part=label]');
    out[r.dataset.metric] = { label: txt(l).slice(0, txt(l).length - txt(l?.querySelector('[data-part=info]')).length).trim(), value: txt(r.querySelector('[data-part=value]')), more: txt(r.querySelector('[data-part=sub]')) };
  }
  return out;
});

const SI = { f: 1e-15, p: 1e-12, n: 1e-9, 'µ': 1e-6, u: 1e-6, m: 1e-3, '': 1, k: 1e3, M: 1e6, G: 1e9 };
/** "84.53 dB" → 84.53, "63.2 µVrms" → 6.32e-5, "−93.4" → −93.4 (with SI prefix only when `si`); null when no number. */
export function num(text, si = false) {
  const m = /([-−]?[\d.]+(?:e[-+]?\d+)?)\s*([fpnµumkMG]?)/.exec(String(text ?? '').replace(/−/g, '-').trim());
  if (!m) return null;
  const v = Number(m[1].replace('−', '-'));
  return si ? v * SI[m[2]] : v;
}
