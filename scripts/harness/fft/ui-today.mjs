// Area `today` of `npm run ui` (S1b): today's known page failures, each written as the wanted behaviour so that it
// passes once its finding is fixed (docs/fft/findings-page.md; the fixing step removes the finding id here and the
// row turns from XFAIL to PASS, an XPASS meanwhile), plus two checks that pass today: the plotter's Send to FFT into
// a new tab, and (in ui.mjs, over every area) no request leaving the origin.
import { wavFixture } from './fixtures/wav.mjs';
import { check, closeArea, idle, openArea, pick, plot, retry, shell, stored, waitFor } from './ui-lib.mjs';

const A = 'today';
const TAB = (page, name) => page.getByRole('tab', { name, exact: true });

/** Counts the analyses the page starts from now on (data-analysing going to 1 on the shell). */
const countAnalyses = (page) => page.evaluate(() => {
  const el = document.querySelector('[data-testid=fft-shell]');
  window.__ana = 0;
  let last = el.dataset.analysing;
  new MutationObserver(() => {
    const v = el.dataset.analysing;
    if (v === '1' && last !== '1') window.__ana++;
    last = v;
  }).observe(el, { attributes: true, attributeFilter: ['data-analysing'] });
});
const analyses = (page) => page.evaluate(() => window.__ana);

/** Selects the whole text of a field and types `text` key by key, then Tab (D19: Enter, Tab or blur commit). */
async function retype(page, sel, text) {
  await page.locator(sel).click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type(text, { delay: 30 });
  await page.keyboard.press('Tab');
}

/** P8 (fixed in U2b-1): a plain wheel over the plot leaves the X range alone; Ctrl+wheel zooms X (ux.md §2). */
async function wheel(browser, base) {
  const { context, page } = await openArea(browser, base, A);
  try {
    const box = await page.locator('[data-testid=fft-plot] canvas').boundingBox();
    const x0 = (await plot(page)).xlim;
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.mouse.wheel(0, 240);
    await page.waitForTimeout(300);
    const x1 = (await plot(page)).xlim;
    const box2 = await page.locator('[data-testid=fft-plot] canvas').boundingBox();
    await page.mouse.move(box2.x + box2.width * 0.5, box2.y + box2.height * 0.5);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -240);
    await page.keyboard.up('Control');
    await page.waitForTimeout(300);
    const x2 = (await plot(page)).xlim;
    const span = (s) => { const [a, b] = s.split(',').map(Number); return b - a; };
    check(A, 'a plain wheel over the plot leaves X alone; Ctrl+wheel zooms X in', x1 === x0 && span(x2) < span(x0) * 0.99,
      `X ${x0} → plain wheel ${x1} → Ctrl+wheel ${x2}`);
  } finally {
    await closeArea(A, context, page);
  }
}

/** P29 (A4, D19): "50e6" typed into fs commits 50 MHz on Tab with one analysis. P30: N retyped to 1024 sticks. */
async function fields(browser, base) {
  const { context, page } = await openArea(browser, base, A);
  try {
    const fs0 = Number(await page.locator('#fft-fs').inputValue());
    const tone0 = Number((await shell(page))['toneHz']);
    const r = await retry(async () => {
      await countAnalyses(page);
      await retype(page, '#fft-fs', '50e6');
      await page.waitForTimeout(400);
      const d = await idle(page, 30_000);
      const n = await analyses(page);
      // fs in use, from the tone's frequency (it scales with fs: the example is in samples), not the field's text.
      const fs = d ? (Number(d.toneHz) / tone0) * fs0 : NaN;
      return { ok: Math.abs(fs / 50e6 - 1) < 1e-6 && n === 1, detail: `fs in use ${fs.toPrecision(6)} Hz, field "${await page.locator('#fft-fs').inputValue()}", ${n} analyses` };
    });
    check(A, 'typing "50e6" into fs gives 50 MHz with one analysis', r.ok, r.detail);

    await pick(page, 'fft-est', 'dft');
    await idle(page, 30_000, (d) => d.estimator === 'dft');
    const nBefore = (await shell(page)).n;
    await retype(page, '#fft-n', '1024');
    await page.waitForTimeout(400);
    const d = await idle(page, 30_000);
    check(A, 'selecting N and typing 1024 gives N = 1024', d && d.n === '1024', `N ${nBefore} → ${d && d.n}, field "${await page.locator('#fft-n').inputValue()}"`);
  } finally {
    await closeArea(A, context, page);
  }
}

/** P22 (A4, D18): opening a file keeps the chosen window. */
async function keepWindow(browser, base) {
  const wav = wavFixture('tone-coh-ideal');
  const { context, page } = await openArea(browser, base, A);
  try {
    await pick(page, 'fft-window', 'blackman-harris');
    await idle(page, 30_000, (d) => d.window === 'blackman-harris');
    await page.locator('input[type=file]').first().setInputFiles(wav.file);
    const d = await idle(page, 60_000, (s) => s.active.includes('tone-coh-ideal') && Number(s.full) === wav.n);
    check(A, 'opening a file (1 M-sample WAV) keeps the chosen window (Blackman-Harris)', d && d.window === 'blackman-harris',
      d ? `window after the file: ${d.window}, ${d.full} samples` : 'the file was not analysed within 60 s');
  } finally {
    await closeArea(A, context, page);
  }
}

/** P25 (fixed in U1b): the window and the plot tab survive a reload. */
async function reload(browser, base) {
  const { context, page } = await openArea(browser, base, A);
  try {
    await pick(page, 'fft-window', 'blackman-harris');
    await idle(page, 30_000, (d) => d.window === 'blackman-harris');
    await TAB(page, 'Window').click();
    await waitFor(page, async () => (await plot(page))?.tab === 'window', 5000);
    await page.waitForTimeout(1500); // an autosave's debounce
    await page.reload({ waitUntil: 'load' });
    const d = await idle(page, 30_000);
    const p = await plot(page);
    check(A, 'the window (Blackman-Harris) and the plot tab (Window) survive a reload', d && d.window === 'blackman-harris' && p?.tab === 'window',
      `after the reload: window ${d && d.window}, tab ${p?.tab}`);
  } finally {
    await closeArea(A, context, page);
  }
}

/** P39 (fixed in A4b): the metric info dialog takes the focus, closes on Escape and gives the focus back. U1c-3b: the
 *  "i" opens the Theory instead (U7: the Theory tab's view, a tab panel); the same three hold for it (area `theory`
 *  checks every "i"). */
async function infoDialog(browser, base) {
  const { context, page } = await openArea(browser, base, A);
  try {
    const btn = page.locator('button[aria-label^="Formula and convention for"]').first();
    await btn.click();
    const dialog = page.locator('[data-testid=fft-theory]');
    const open = !!(await waitFor(page, () => dialog.first().isVisible().catch(() => false), 15_000));
    const focusIn = open && !!(await waitFor(page, () => page.evaluate(() => !!document.activeElement?.closest('[data-testid=fft-theory]')), 15_000));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const closed = (await dialog.count()) === 0;
    const back = await btn.evaluate((b) => document.activeElement === b).catch(() => false);
    check(A, 'the metric info (U7: the Theory tab from the "i") takes the focus, closes on Escape and gives the focus back', open && focusIn && closed && back,
      `open ${open}, focus inside ${focusIn}, closed by Escape ${closed}, focus back on its button ${back}`);
  } finally {
    await closeArea(A, context, page);
  }
}

/** P11 (fixed in U2a-3a): with the site's High Contrast theme (stored before the page loads, notes-S0) the plot is dark too. */
async function contrast(browser, base) {
  const { context, page } = await openArea(browser, base, A, { init: [stored('site.theme', 'hc')] });
  try {
    const px = await page.locator('[data-testid=fft-plot] canvas').evaluate((c) => {
      const g = c.getContext('2d');
      const at = (x, y) => [...g.getImageData(x, y, 1, 1).data].slice(0, 3);
      return { theme: document.documentElement.dataset.dsTheme, corner: at(3, 3), middle: at(Math.floor(c.width / 2), Math.floor(c.height / 2)) };
    });
    const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
    check(A, 'High Contrast draws a dark plot', lum(px.corner) < 64 && lum(px.middle) < 64,
      `theme ${px.theme}; canvas corner rgb(${px.corner}), middle rgb(${px.middle})`);
  } finally {
    await closeArea(A, context, page);
  }
}

/** The plotter's Quick send to FFT (passes today): a new FFT tab shows the received dataset with all its samples. */
async function send(browser, base) {
  const rows = ['time,a'];
  for (let i = 0; i < 20_000; i++) rows.push(`${(i * 1e-6).toPrecision(12)},${Math.sin((2 * Math.PI * i) / 50).toPrecision(10)}`);
  const csv = { name: 'today-send.csv', mimeType: 'text/csv', buffer: Buffer.from(rows.join('\n') + '\n') };
  const r = await retry(async () => {
    const { context, page } = await openArea(browser, base, `${A}-send`, { viewport: { width: 1440, height: 900 }, route: '/plotter/main' });
    try {
      // Its start screen, which hides the plot, or the plot (BL768).
      await page.waitForSelector('[data-testid=plotter-start]:visible, [data-testid=plotter-canvas]:visible', { timeout: 30_000 });
      await page.click('[data-testid=sidebar-tab-data]');
      await page.locator('[data-testid=plotter-data-panel] input[type=file][multiple]').setInputFiles(csv);
      const qb = page.locator('[data-testid=plotter-tb-send-quick]');
      const ready = await waitFor(page, async () => /\d/.test((await qb.getAttribute('title').catch(() => '')) ?? ''), 20_000, 100);
      if (!ready) return { ok: false, detail: 'the Quick send button never named its samples' };
      const ev = context.waitForEvent('page', { timeout: 15_000 }).catch(() => null);
      await qb.click();
      const fft = await ev;
      if (!fft) return { ok: false, detail: 'no new tab opened' };
      await fft.waitForLoadState('load').catch(() => {});
      const d = await waitFor(fft, async () => { const s = await shell(fft); return s && Number(s.received) >= 1 && Number(s.full) === 20_000 && s.analysing === '0' ? s : null; }, 30_000, 100);
      const note = await fft.locator('[data-testid=fft-received]').textContent().catch(() => '');
      const ok = !!d && new URL(fft.url()).pathname.startsWith('/fft/') && /From the Plotter/.test(note) && /\ba\b/.test(note);
      return { ok, detail: `${fft.url().replace(base, '')}; ${d ? `${d.full} samples, active "${d.active}"` : 'no dataset received'}; note "${note?.replace(/\s+/g, ' ').slice(0, 120)}"` };
    } finally {
      await closeArea(`${A}-send`, context, page);
    }
  });
  check(A, "the plotter's Quick send to FFT opens a new tab that shows the received dataset", r.ok, r.detail);
}

/** Area `today`. */
export async function runToday(browser, base) {
  for (const f of [wheel, fields, keepWindow, reload, infoDialog, contrast, send]) {
    try {
      await f(browser, base);
    } catch (e) {
      check(A, `${f.name}: ran to the end`, false, `threw ${String(e?.message ?? e).split('\n')[0]}`);
    }
  }
}
