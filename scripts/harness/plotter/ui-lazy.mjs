// P5: every part the page loads on first use (components/Plotter/lazy.tsx, the workspace module, the Norwegian
// strings) opened once on a fresh page: it shows within 8 s, no "Loading…" placeholder is left behind, and a new
// script was fetched for it (so it really was not in the first load). Then the same page in Norwegian.
// P5c: the first-load scripts (every /_next/static/**.js the served HTML names, as B-JS counts them) hold none of the
// code and words that load on first use since P5c, found by a string literal of each (FIRST_USE).

import { expect, section } from './lib.mjs';
import { ROUTE, closeArea, openArea, waitFor } from './ui-lib.mjs';

const LIMIT = 8000;

/** P5c: a string literal of each module that must stay out of the first load, and the module. */
const FIRST_USE = [
  ['ys-fft-handoff', 'lib/waveforms/fftChannel.ts (Send to FFT tab protocol)'],
  ['ys_fft_handoff_v1', 'lib/waveforms/handoffStore.ts'],
  ['The range holds no samples', 'lib/waveforms/handoff.ts (with decimate.ts)'],
  ['resampled to a uniform grid by linear', 'lib/ui/i18n/plotterSend.ts (Advanced dialog words; the toolbar ones are in plotterToolbar.ts)'],
  ['Your choices are kept for this session', 'lib/ui/i18n/plotterSend.ts'],
  ['draws differently', 'lib/ui/i18n/plotterExport.ts (Export parity notes)'],
  // O3a: the status line's words (plotterWaits.ts, first load) also say "gain and phase margins of" and "Counting
  // edges of", so these two modules are found by strings of their own.
  ['a cursor at each crossover', 'lib/ui/i18n/plotterBode.ts'],
  ['Teller stigende og fallende kanter', 'lib/ui/i18n/plotterEdges.ts (the edge counter)'],
  ['Measuring the unit interval of', 'lib/ui/i18n/plotterEye.ts (the eye unit interval, O2c)'],
  ['Largest (keeps transients)', 'lib/ui/i18n/plotterSpec.ts (Spectrogram mode and the harmonic table, N7b)'],
  ['Fit Y to the selected trace', 'lib/ui/i18n/plotterFit.ts'],
  ['ensuremath', 'lib/plotter/escape.ts (code and TeX escapes)'],
];

/** The first-load scripts of the plotter page, as text. */
async function firstLoadText(base) {
  const html = await (await fetch(base + ROUTE)).text();
  const srcs = [...new Set([...html.matchAll(/["'](\/_next\/static\/[^"']+?\.js)["']/g)].map((m) => m[1]))];
  const texts = await Promise.all(srcs.map(async (src) => (await fetch(base + src)).text()));
  return { count: srcs.length, text: texts.join('\n') };
}

export async function runLazy(browser, base) {
  section('lazy');
  const first = await firstLoadText(base);
  const crept = FIRST_USE.filter(([mark]) => first.text.includes(mark)).map(([, mod]) => `${mod} is in the first load`);
  expect('code and words of first use stay out of the first load (P5c)', first.count > 0 ? crept : ['no first-load script found'], `${FIRST_USE.length} modules checked in ${first.count} scripts`);
  const { context, page } = await openArea(browser, base, 'lazy');
  const scripts = [];
  page.on('request', (r) => { if (/\/_next\/static\/.+\.js(\?|$)/.test(r.url())) scripts.push(r.url()); });
  const shows = (sel) => page.locator(sel).first().waitFor({ timeout: LIMIT }).then(() => '', () => `${sel} did not show within ${LIMIT / 1000} s`);
  const noPlaceholder = async () => ((await waitFor(page, async () => ((await page.locator('[data-testid=plotter-lazy-loading]').count()) === 0 ? true : null), LIMIT)) ? '' : 'a "Loading…" placeholder stayed');
  const blur = () => page.evaluate(() => document.activeElement?.blur?.());
  const open = async (name, click, sel, after = null) => {
    const n0 = scripts.length;
    const t0 = Date.now();
    await click();
    const problems = [await shows(sel), await noPlaceholder()];
    if (after) problems.push(...(await after()));
    expect(`${name} works on first use`, problems, `${Date.now() - t0} ms, ${scripts.length - n0} script(s) fetched`);
    return scripts.length - n0;
  };
  const escape = async (sel) => { await page.keyboard.press('Escape'); await page.locator(sel).waitFor({ state: 'detached', timeout: 3000 }).catch(() => {}); };
  try {
    let lazyFetched = 0;
    // U3b: the closed dock takes no row; its first tab on the status line opens it on the loaded panel.
    lazyFetched += await open('analysis panel (under the plot)', () => page.click('[data-testid=plotter-status-tab-measurements]'), '#plotter-dock [data-testid=plotter-tab-matrix]');
    await page.click('#plotter-dock [data-testid=plotter-dock-toggle]');
    lazyFetched += await open('Shortcuts sheet', () => page.click('[data-testid=plotter-open-shortcuts]'), '[data-testid=plotter-shortcuts-modal]');
    await escape('[data-testid=plotter-shortcuts-modal]');
    lazyFetched += await open('Export dialog', () => page.click('[data-testid=plotter-open-export]'), '[data-testid=export-download-btn]');
    await escape('[data-testid=plotter-export-modal]');
    // P5c: Send to FFT's Advanced dialog (O1d-2) and its words arrive on its first opening.
    lazyFetched += await open('Send to FFT, Advanced dialog', () => page.click('[data-testid=plotter-tb-send-advanced]'), '[data-testid=plotter-send-modal]', async () => {
      const title = (await page.locator('#plotter-send-title').textContent().catch(() => '')) ?? '';
      return [title && !title.includes('plotter.send') ? '' : `the dialog's title reads "${title}"`];
    });
    await escape('[data-testid=plotter-send-modal]');
    // U2a: the Inspector (open in this layout) shows the Figure with nothing selected: its body and the Style panel load at once.
    lazyFetched += await open('Inspector (Figure)', async () => {}, '[data-testid=plotter-right-inspector] [data-testid=plotter-legend-position]');
    lazyFetched += await open('Data tab', () => page.click('[data-testid=sidebar-tab-data]'), '[data-testid=plotter-data-panel]');
    lazyFetched += await open('data table', () => page.click('[data-testid=plotter-open-data-table]'), '[data-testid=plotter-data-table-modal]');
    await page.click('[data-testid=plotter-data-table-modal] button[aria-label=Close]');
    await page.locator('[data-testid=plotter-data-table-modal]').waitFor({ state: 'detached', timeout: 3000 }).catch(() => {});
    await page.click('[data-testid=sidebar-tab-traces]');
    lazyFetched += await open('Inspector on a trace', () => page.locator('[data-testid=plotter-trace-inspect]').first().click(), '[data-testid=plotter-inspector-section-data]');
    await blur();
    lazyFetched += await open('Guide (KaTeX)', () => page.getByRole('tab', { name: 'Guide' }).click(), '.katex');
    lazyFetched += await open('Examples', () => page.getByRole('tab', { name: 'Examples' }).click(), 'main button');
    expect('the parts above were not in the first load', [lazyFetched >= 5 ? '' : `only ${lazyFetched} scripts were fetched on first use`], `${lazyFetched} scripts fetched on first use`);
  } finally {
    await closeArea('lazy', context, page);
  }

  // Norwegian: the plotter's Norwegian strings arrive after the first paint (registerI18nNbLoader).
  const prepare = (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb'));
  const nb = await openArea(browser, base, 'lazynb', { prepare });
  try {
    const got = await nb.page.getByRole('tab', { name: 'Veiledning' }).first().waitFor({ timeout: LIMIT }).then(() => true, () => false);
    expect('Norwegian plotter strings load when Norwegian is chosen', [got ? '' : 'no "Veiledning" tab within 8 s']);
  } finally {
    await closeArea('lazynb', nb.context, nb.page);
  }
}
