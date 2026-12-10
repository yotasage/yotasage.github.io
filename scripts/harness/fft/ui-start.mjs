// Area `start` of `npm run ui` (X1b-1a, ux.md §6; after the plotter's ui-start.mjs): the start screen. A first visit shows
// `fft-start` with no analysis run, the formats and the privacy line; an example card gives a spectrum in one click;
// Open and a picked file give a spectrum in two actions; a reload restores the session (no start screen); the title
// bar's Start button, then Continue or Escape, gives the work back unchanged; Paste data opens the paste text box;
// Norwegian words; at 390 px nothing is sideways and every control is a 40 px target. axe on the start screen in three
// themes is the `a11y` area's matrix (state `start`); its layout is the `layout` area's.
import { check, closeArea, idle, openArea, SHELL, shell, startExample, stored, waitFor } from './ui-lib.mjs';

const A = 'start';
const START = '[data-testid=fft-start]';
const visible = (page, sel) => page.locator(sel).first().isVisible().catch(() => false);
/** The analysis as the shell shows it (what "unchanged" compares). */
const work = async (page) => {
  const d = await shell(page);
  return d ? [d.result, d.active, d.n, d.estimator, d.window, d.full].join('|') : '';
};

/** A small CSV (4096 rows of a sine, under the worker's 4 MB). */
function smallCsv() {
  const rows = ['t,v'];
  for (let i = 0; i < 4096; i++) rows.push(`${(i * 1e-6).toExponential(6)},${Math.sin((2 * Math.PI * 101 * i) / 4096).toFixed(6)}`);
  return { name: 'start-open.csv', mimeType: 'text/csv', buffer: Buffer.from(rows.join('\n')) };
}

async function firstVisit(browser, base) {
  const { context, page } = await openArea(browser, base, A, { start: 'none' });
  try {
    await page.locator(START).waitFor({ state: 'visible', timeout: 30_000 });
    await page.waitForTimeout(800);
    const d = await shell(page);
    const plotted = await page.locator('[data-testid=fft-plot]').count();
    check(A, 'a first visit shows the start screen with no analysis run (no result, no plot, nothing analysing)',
      d?.start === '1' && d?.analysing === '0' && !d?.result && plotted === 0 && !(await visible(page, '[data-testid=fft-first]')),
      `start ${d?.start}, analysing ${d?.analysing}, result "${d?.result}", plots ${plotted}`);
    const parts = await page.evaluate((s) => {
      const root = document.querySelector(s);
      const q = (id) => root?.querySelector(`[data-testid=${id}]`);
      const cards = [...(root?.querySelectorAll('[data-testid=fft-start-examples] button') ?? [])];
      return {
        open: !!q('fft-start-open'), paste: !!q('fft-start-paste'), cont: !!q('fft-start-continue'),
        privacy: q('fft-start-privacy')?.textContent ?? '', formats: q('fft-start-formats')?.textContent ?? '',
        cards: cards.map((b) => b.dataset.testid), thumbs: cards.filter((b) => (b.querySelector('path')?.getAttribute('d') ?? '').length > 100).length,
      };
    }, START);
    check(A, 'the start screen has Open, Paste data, no Continue (nothing to go back to), the formats and the privacy line',
      parts.open && parts.paste && !parts.cont && /this device/.test(parts.privacy) && /\.csv/.test(parts.formats) && /\.wav/.test(parts.formats) && /\.h5/.test(parts.formats),
      `open ${parts.open}, paste ${parts.paste}, continue ${parts.cont}; "${parts.privacy}"; "${parts.formats.slice(0, 80)}…"`);
    check(A, 'the six examples are cards with their thumbnails, the 12-bit ADC first',
      parts.cards.length === 6 && parts.cards[0] === 'fft-start-example-adc-12bit' && parts.thumbs === 6, `${parts.cards.join(', ')}; ${parts.thumbs} thumbnails drawn`);

    // Paste data opens Data & Setup's paste text box, focused.
    await page.locator('[data-testid=fft-start-paste]').click();
    const pasted = await waitFor(page, () => page.evaluate(() => document.activeElement?.tagName === 'TEXTAREA' && !!document.activeElement.closest('[data-testid=fft-left-pane]')), 4000);
    check(A, 'Paste data opens the paste text box in Data & Setup and focuses it', !!pasted);

    // One click on the 12-bit ADC card: its spectrum.
    const clicked = await startExample(page);
    const after = await shell(page);
    check(A, 'an example card gives its spectrum in one click (the start screen goes)',
      clicked && after?.start === '0' && !!after?.result && (await page.locator('[data-testid=fft-plot]').count()) === 1 && !(await visible(page, START)),
      `result "${after?.result}", n ${after?.n}`);

    // A reload restores the session: no start screen.
    const before = await work(page);
    await page.reload({ waitUntil: 'load', timeout: 60_000 });
    await idle(page, 30_000, (x) => !!x.result);
    const back = await shell(page);
    check(A, 'a reload restores the session, with no start screen', back?.start === '0' && (await work(page)) === before && !(await visible(page, START)), `${await work(page)} vs ${before}`);

    // The Start button over the work, then Continue; then again with Escape: the work comes back unchanged.
    for (const how of ['Continue', 'Escape']) {
      const w0 = await work(page);
      await page.locator('[data-testid=fft-start-button]').click();
      await page.locator(START).waitFor({ state: 'visible', timeout: 15_000 });
      const shown = await shell(page);
      const kept = await page.locator('[data-testid=fft-plot]').count();
      const cont = await visible(page, '[data-testid=fft-start-continue]');
      if (how === 'Continue') await page.locator('[data-testid=fft-start-continue]').click();
      else await page.keyboard.press('Escape');
      const gone = await waitFor(page, async () => !(await visible(page, START)) && (await shell(page))?.start === '0', 4000);
      await idle(page, 10_000);
      check(A, `the Start button shows the start screen over the work with Continue; ${how} gives the work back unchanged`,
        shown?.start === '1' && kept === 1 && cont && !!gone && (await work(page)) === w0 && (await page.locator('[data-testid=fft-plot]').count()) === 1,
        `shown ${shown?.start}, plot kept ${kept}, continue ${cont}, gone ${!!gone}; ${await work(page)} vs ${w0}`);
    }
  } finally {
    await closeArea(A, context, page);
  }
}

async function openPick(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-open`, { start: 'none' });
  try {
    await page.locator('[data-testid=fft-start-open]').waitFor({ state: 'visible', timeout: 30_000 });
    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 10_000 }), page.locator('[data-testid=fft-start-open]').click()]);
    await chooser.setFiles(smallCsv());
    const d = await idle(page, 30_000, (x) => x.result === 'start-open.csv');
    check(A, 'Open and a picked file give its spectrum in two actions (the start screen goes)',
      !!d && d.start === '0' && (await page.locator('[data-testid=fft-plot]').count()) === 1 && !(await visible(page, START)), `result "${d?.result ?? (await shell(page))?.result}"`);
  } finally {
    await closeArea(`${A}-open`, context, page);
  }
}

async function norwegian(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-nb`, { start: 'none', init: [stored('site.lang', 'nb')] });
  try {
    await page.locator('[data-testid=fft-start-privacy]').waitFor({ state: 'visible', timeout: 30_000 });
    await page.waitForFunction(() => document.documentElement.lang === 'nb', null, { timeout: 10_000 });
    const w = await page.evaluate((s) => ({
      title: document.querySelector(`${s} h2`)?.textContent ?? '',
      open: document.querySelector('[data-testid=fft-start-open]')?.textContent ?? '',
      privacy: document.querySelector('[data-testid=fft-start-privacy]')?.textContent ?? '',
      card: document.querySelector('[data-testid=fft-start-example-adc-12bit]')?.textContent ?? '',
      button: document.querySelector('[data-testid=fft-start-button]')?.getAttribute('title') ?? '',
    }), START);
    check(A, 'Norwegian: the start screen, its cards and the Start button in Norwegian words',
      w.title === 'Åpne data for analyse' && w.open === 'Åpne filer…' && /denne enheten/.test(w.privacy) && /diff\./.test(w.card) && /^Startside/.test(w.button), JSON.stringify(w).slice(0, 220));
  } finally {
    await closeArea(`${A}-nb`, context, page);
  }
}

async function phone(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-phone`, { start: 'none', viewport: { width: 390, height: 844 }, device: { isMobile: true, hasTouch: true } });
  try {
    await page.locator('[data-testid=fft-start-privacy]').waitFor({ state: 'attached', timeout: 30_000 });
    await page.waitForTimeout(300);
    const r = await page.evaluate(([s, sh]) => {
      const root = document.querySelector(s);
      const small = [...root.querySelectorAll('button'), document.querySelector('[data-testid=fft-start-button]')]
        .filter((b) => b && b.getClientRects().length)
        .map((b) => [b.dataset.testid ?? b.textContent.trim().slice(0, 20), b.getBoundingClientRect()])
        .filter(([, q]) => q.width < 39.5 || q.height < 39.5)
        .map(([n, q]) => `${n} ${q.width.toFixed(0)}×${q.height.toFixed(0)}`);
      const wide = [...root.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 0.5).map((e) => e.className || e.tagName).slice(0, 4);
      return { mode: document.querySelector(sh)?.dataset.mode, page: document.documentElement.scrollWidth, start: root.scrollWidth - root.clientWidth, small, wide };
    }, [START, SHELL]);
    check(A, 'at 390 px: the start screen with nothing sideways and every control a 40 px target',
      r.mode === 'phone' && r.page <= 390 && r.start <= 0 && r.small.length === 0 && r.wide.length === 0,
      `mode ${r.mode}, page ${r.page} px, start over ${r.start} px; small ${r.small.join(', ') || 'none'}; wide ${r.wide.join(', ') || 'none'}`);
    const clicked = await startExample(page);
    const d = await shell(page);
    check(A, 'at 390 px: an example card gives its spectrum in one click', clicked && !!d?.result && (await page.locator('[data-testid=fft-plot]').count()) === 1, `result "${d?.result}"`);
  } finally {
    await closeArea(`${A}-phone`, context, page);
  }
}

export async function runStart(browser, base) {
  await firstVisit(browser, base);
  await openPick(browser, base);
  await norwegian(browser, base);
  await phone(browser, base);
}
