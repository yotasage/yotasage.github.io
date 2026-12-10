// X1c (P23): the read error card, rows of area `start` (and `a11y`'s part `card`). A bad file opened by the start
// screen's Open, by a drop on it and by a recent entry shows the card over the start screen with its file, line,
// column, message and excerpt; × and Escape close it with the focus back on the opener; a fix button reads the file
// again. A binary file no reader claims offers "Read as raw samples" with the plotter's form, which gives a spectrum,
// and its recent entry opens again with the same raw settings. A lone RTB data file offers "Choose <header>…", and the
// pair opens. Norwegian at 390 px. axe on the card (three files: a fix, the raw form and a pick) in the three themes.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, closeArea, idle, openArea, shell, stored, waitFor } from './ui-lib.mjs';

const A = 'start';
const CARD = '[data-testid=fft-read-card]';
const START = '[data-testid=fft-start]';
const RTB = join(dirname(fileURLToPath(import.meta.url)), '..', 'plotter', 'fixtures', 'real', 'rtb2004');
const require = createRequire(import.meta.url);

/** A CSV whose line 22 is short (the files area's). */
function badCsv() {
  const rows = Array.from({ length: 64 }, (_, i) => `${i * 1e-6},${Math.sin(i / 3)}`);
  rows.splice(20, 1, '2e-5');
  return `t,v\n${rows.join('\n')}\n`;
}
const badFile = () => ({ name: 'bad.csv', mimeType: 'text/csv', buffer: Buffer.from(badCsv()) });
/** float32 LE samples of a sine, which no reader claims (the plotter's formats area's). */
const N = 16384;
function samples() {
  const b = Buffer.alloc(4 * N);
  for (let i = 0; i < N; i++) b.writeFloatLE(Math.sin((2 * Math.PI * 101 * i) / N), 4 * i);
  return { name: 'capture.f32', mimeType: 'application/octet-stream', buffer: b };
}
const rtb = (name) => ({ name, mimeType: 'application/octet-stream', buffer: readFileSync(join(RTB, name)) });

/** The card as shown: each problem's key, line, column and text, the title, whether it is on top, the focus. */
const card = (page) => page.evaluate((sel) => {
  const c = document.querySelector(sel);
  if (!c) return null;
  const sec = c.querySelector('section');
  const r = sec.getBoundingClientRect();
  const top = document.elementFromPoint(r.x + r.width / 2, r.y + Math.min(r.height / 2, 20));
  return {
    title: c.querySelector('h2')?.textContent ?? '',
    problems: [...c.querySelectorAll('[data-testid=fft-read-error]')].map((e) => ({ key: e.dataset.key, line: e.dataset.line, column: e.dataset.column, text: e.textContent ?? '' })),
    excerpt: c.querySelector('[data-testid=fft-read-excerpt]')?.textContent ?? '',
    fixes: [...c.querySelectorAll('button[data-fix]')].map((b) => b.dataset.fix),
    form: !!c.querySelector('[data-testid=plotter-raw-form]'),
    pick: c.querySelector('[data-testid=fft-read-pick]')?.textContent ?? '',
    onTop: !!top && sec.contains(top),
    focus: sec.contains(document.activeElement),
    rect: { left: r.left, right: r.right },
  };
}, CARD);
const waitCard = (page, ms = 30_000) => waitFor(page, async () => { const c = await card(page); return c?.problems.length ? c : null; }, ms);
const gone = (page) => waitFor(page, () => page.evaluate((s) => !document.querySelector(s), CARD), 4000);
const focused = (page) => page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName ?? '');
const one = (c) => (c ? `"${c.title}"; ${c.problems.map((p) => `${p.key} ${p.line}:${p.column} "${p.text.replace(/\s+/g, ' ').slice(0, 120)}"`).join(' | ')}; on top ${c.onTop}` : 'no card within 30 s');

/** Open with a file chooser (the start screen's Open button keeps the focus). */
async function openWith(page, files) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 10_000 }), page.locator('[data-testid=fft-start-open]').click()]);
  await chooser.setFiles(files);
}

async function openBad(browser, base) {
  const area = `${A}-error`;
  const { context, page } = await openArea(browser, base, area, { start: 'none' });
  try {
    await page.locator('[data-testid=fft-start-open]').waitFor({ state: 'visible', timeout: 30_000 });
    await openWith(page, badFile());
    let c = await waitCard(page);
    const p = c?.problems[0];
    check(A, 'X1c: a bad file from Open shows the error card over the start screen: file, line 22, column, message and excerpt',
      !!p && p.key === 'lineColumns' && p.line === '22' && p.column !== '' && /bad\.csv/.test(p.text) && /22/.test(p.text) && /2e-5/.test(c.excerpt) && c.onTop && c.focus && (await shell(page))?.start === '1' && (await page.locator(START).isVisible()),
      `${one(c)}; excerpt "${c?.excerpt}"; focus in card ${c?.focus}`);
    await page.keyboard.press('Escape');
    const esc = await gone(page);
    const escFocus = await focused(page);
    check(A, 'X1c: Escape closes the card, the focus back on Open and the start screen kept', esc && escFocus === 'fft-start-open' && (await page.locator(START).isVisible()), `closed ${esc}, focus ${escFocus}`);
    await openWith(page, badFile());
    c = await waitCard(page);
    await page.locator('[data-testid=fft-read-close]').click();
    const x = await gone(page);
    const xFocus = await focused(page);
    check(A, 'X1c: × closes the card, the focus back on Open', !!c && x && xFocus === 'fft-start-open', `closed ${x}, focus ${xFocus}`);
    await openWith(page, badFile());
    c = await waitCard(page);
    if (c?.fixes.includes('skip-bad-lines')) await page.locator(`${CARD} button[data-fix=skip-bad-lines]`).click();
    const d = await idle(page, 30_000, (s) => s.result === 'bad.csv' && s.start === '0');
    check(A, "X1c: the card's fix (skip unreadable lines) reads the file again: its spectrum, the card and start screen gone",
      !!d && Number(d.full) > 0 && !(await page.locator(CARD).count()), `fixes ${c?.fixes.join(', ')}; result "${d?.result ?? (await shell(page))?.result}"`);
  } finally {
    await closeArea(area, context, page);
  }
}

async function dropBad(browser, base) {
  const area = `${A}-error-drop`;
  const { context, page } = await openArea(browser, base, area, { start: 'none' });
  try {
    await page.locator('[data-testid=fft-start-drop]').waitFor({ state: 'visible', timeout: 30_000 });
    await page.evaluate((text) => {
      const el = document.querySelector('[data-testid=fft-start-drop]');
      const dt = new DataTransfer();
      dt.items.add(new File([text], 'bad.csv', { type: 'text/csv' }));
      const o = { bubbles: true, cancelable: true, composed: true, dataTransfer: dt };
      for (const k of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(k, o));
    }, badCsv());
    const c = await waitCard(page);
    const p = c?.problems[0];
    check(A, 'X1c: a bad file dropped on the start screen shows the card over it with its file, line and column',
      !!p && p.line === '22' && /bad\.csv/.test(p.text) && c.onTop && (await shell(page))?.start === '1', one(c));
  } finally {
    await closeArea(area, context, page);
  }
}

async function recentBad(browser, base) {
  const area = `${A}-error-recent`;
  const { context, page } = await openArea(browser, base, area, { start: 'none' });
  try {
    await page.locator('[data-testid=fft-start-open]').waitFor({ state: 'visible', timeout: 30_000 });
    // A kept file whose copy reads with a short line (as if read with a fix once): written into the database.
    const ok = await page.evaluate((text) => new Promise((res) => {
      const rq = indexedDB.open('ys-fft', 2);
      rq.onupgradeneeded = () => { for (const n of ['datasets', 'recent', 'files']) if (!rq.result.objectStoreNames.contains(n)) rq.result.createObjectStore(n); };
      rq.onerror = () => res(String(rq.error));
      rq.onsuccess = () => {
        const db = rq.result;
        const blob = new Blob([text], { type: 'text/csv' });
        const tx = db.transaction(['recent', 'files'], 'readwrite');
        tx.objectStore('files').put({ format: 'ys-fft-file', v: 1, name: 'bad.csv', size: blob.size, lastModified: 1, blob }, 'bad');
        tx.objectStore('recent').put({ format: 'ys-fft-recent', v: 2, entries: [
          { id: 'bad', name: 'bad.csv', format: 'csv', rows: 63, bytes: blob.size, openedAt: Date.now() - 1000, size: blob.size, fileKey: 'bad', lastModified: 1 },
        ] }, 'list');
        tx.oncomplete = () => { db.close(); res(true); };
        tx.onerror = () => res(String(tx.error));
      };
    }), badCsv());
    await page.reload({ waitUntil: 'load', timeout: 60_000 });
    await page.locator('[data-testid=fft-start-recent-0]').click({ timeout: 30_000 });
    const c = await waitCard(page);
    const p = c?.problems[0];
    const back = c ? (await page.keyboard.press('Escape'), await gone(page), await focused(page)) : '';
    check(A, 'X1c: a recent file that fails to read shows the card over the start screen; Escape gives the focus back to its entry',
      ok === true && !!p && p.line === '22' && /bad\.csv/.test(p.text) && c.onTop && back === 'fft-start-recent-0', `${ok}; ${one(c)}; focus after Escape ${back}`);
  } finally {
    await closeArea(area, context, page);
  }
}

/** The kept file's raw settings in the database (`files`, by the recent entry's key). */
const keptRaw = (page) => page.evaluate(() => new Promise((res) => {
  const rq = indexedDB.open('ys-fft');
  rq.onerror = () => res(null);
  rq.onsuccess = () => {
    const db = rq.result;
    try {
      const tx = db.transaction(['recent', 'files'], 'readonly');
      const g = tx.objectStore('recent').get('list');
      g.onsuccess = () => {
        const e = g.result?.entries?.find((x) => x.name === 'capture.f32');
        if (!e) return (db.close(), res(null));
        const f = tx.objectStore('files').get(e.fileKey);
        f.onsuccess = () => { db.close(); res(f.result?.fix?.raw ?? null); };
      };
    } catch { db.close(); res(null); }
  };
}));

async function rawSamples(browser, base) {
  const area = `${A}-error-raw`;
  const { context, page } = await openArea(browser, base, area, { start: 'none' });
  try {
    await page.locator('[data-testid=fft-start-file]').setInputFiles(samples());
    const c = await waitCard(page);
    check(A, 'X1c: a binary file no reader claims shows the card with "Read as raw samples" (the plotter\'s form)', !!c && c.problems[0].key === 'format.unknown' && c.form, one(c));
    if (!c?.form) return;
    await page.selectOption('[data-testid=plotter-raw-type]', 'float32');
    await page.selectOption('[data-testid=plotter-raw-order]', 'le');
    await page.fill('[data-testid=plotter-raw-channels]', '1');
    await page.fill('[data-testid=plotter-raw-interval]', '1e-6');
    await page.click('[data-testid=plotter-raw-read]');
    const d = await idle(page, 30_000, (s) => s.result === 'capture.f32' && s.start === '0');
    const raw = d ? await waitFor(page, () => keptRaw(page), 10_000, 100) : null;
    check(A, 'X1c: the form reads it as samples: a spectrum of 16 384 samples at 1 MHz, the card gone, the raw settings kept with the recent file',
      !!d && Number(d.full) === N && !(await page.locator(CARD).count()) && raw?.sampleType === 'float32' && raw?.interval === 1e-6,
      `result "${d?.result}", full ${d?.full}, df ${d?.df}; kept ${JSON.stringify(raw)}`);
    if (!d) return;
    // Another dataset, then the recent entry: it reads only with the kept settings (else the card would show again).
    await page.locator('[data-testid=fft-start-button]').click();
    await page.locator('[data-testid=fft-start-example-adc-12bit]').click({ timeout: 15_000 });
    await idle(page, 60_000, (s) => s.result !== 'capture.f32' && !!s.result && s.start === '0');
    await page.locator('[data-testid=fft-start-button]').click();
    await page.locator('[data-testid=fft-start-recent-0]').click({ timeout: 15_000 });
    const again = await idle(page, 30_000, (s) => s.active === 'capture.f32' && s.result === 'capture.f32' && s.start === '0');
    check(A, 'X1c: the recent entry opens capture.f32 again with the same raw settings (no card, the same samples and bin width)',
      !!again && again.full === d.full && again.df === d.df && !(await page.locator(CARD).count()), `again "${again?.result}", full ${again?.full}, df ${again?.df} (was ${d.df})`);
  } finally {
    await closeArea(area, context, page);
  }
}

async function pair(browser, base) {
  const area = `${A}-error-pair`;
  const { context, page } = await openArea(browser, base, area, { start: 'none' });
  try {
    await page.locator('[data-testid=fft-start-file]').setInputFiles(rtb('WFMSS01.FLT'));
    const c = await waitCard(page);
    check(A, 'X1c: a lone RTB data file shows the card with "Choose WFMSS01.FXM…"', !!c && c.problems[0].key === 'pair' && /WFMSS01\.FXM/i.test(c.pick), `${one(c)}; pick "${c?.pick}"`);
    if (!c?.pick) return;
    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 10_000 }), page.locator('[data-testid=fft-read-pick]').click()]);
    await chooser.setFiles(rtb('WFMSS01.FXM'));
    const d = await idle(page, 30_000, (s) => /WFMSS01/i.test(s.result) && s.start === '0');
    const files = await page.locator('[data-testid=fft-dataset-name]').allTextContents();
    check(A, 'X1c: the chosen header and the data file open as one dataset, the card gone',
      !!d && Number(d.full) > 0 && files.length === 1 && !(await page.locator(CARD).count()), `result "${d?.result}", ${d?.full} samples, files ${files.join(', ')}`);
  } finally {
    await closeArea(area, context, page);
  }
}

async function nbPhone(browser, base) {
  const area = `${A}-error-nb`;
  const { context, page } = await openArea(browser, base, area, { start: 'none', viewport: { width: 390, height: 844 }, device: { isMobile: true, hasTouch: true }, init: [stored('site.lang', 'nb')] });
  try {
    await page.waitForFunction(() => document.documentElement.lang === 'nb', null, { timeout: 30_000 });
    await page.locator('[data-testid=fft-start-file]').setInputFiles([samples(), badFile(), rtb('WFMSS01.FLT')]);
    const c = await waitCard(page);
    const w = await page.evaluate((sel) => ({
      close: document.querySelector('[data-testid=fft-read-close]')?.getAttribute('aria-label') ?? '',
      form: document.querySelector(`${sel} [data-testid=plotter-raw-form]`)?.getAttribute('aria-label') ?? '',
      fix: document.querySelector(`${sel} button[data-fix=skip-bad-lines]`)?.textContent ?? '',
      page: document.documentElement.scrollWidth,
    }), CARD);
    const text = c?.problems.map((p) => p.text).join(' | ') ?? '';
    check(A, 'X1c: Norwegian at 390 px: the card\'s title, messages, fix, raw form, Choose and Lukk in Norwegian, nothing sideways',
      !!c && c.problems.length === 3 && /^3 filer kunne ikke leses$/.test(c.title) && /linje 22/.test(text) && /ikke i et format/.test(text) && /Velg WFMSS01\.FXM/.test(c.pick)
        && w.close === 'Lukk' && w.form === 'Les som rå målepunkter' && /Hopp over/.test(w.fix) && c.rect.left >= 0 && c.rect.right <= 390 && w.page <= 390,
      `${one(c)}; ${JSON.stringify(w)}; pick "${c?.pick}"; x ${c?.rect.left}–${c?.rect.right}`);
  } finally {
    await closeArea(area, context, page);
  }
}

/** Area `a11y`, part `card`: axe on the card with a fix, the raw form and a pick, in the three themes. */
export async function runReadCardAxe(browser, base) {
  const AXE_SRC = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
  for (const theme of ['light', 'dark', 'hc']) {
    const area = `a11y-card-${theme}`;
    const { context, page } = await openArea(browser, base, area, { start: 'none', init: [stored('site.theme', theme)] });
    try {
      await page.locator('[data-testid=fft-start-file]').setInputFiles([samples(), badFile(), rtb('WFMSS01.FLT')]);
      const c = await waitCard(page);
      await page.evaluate(AXE_SRC);
      const v = await page.evaluate(async (sel) => {
        const r = await window.axe.run(document.querySelector(sel), { resultTypes: ['violations'] });
        return r.violations.map((x) => `${x.id} ${x.impact} ×${x.nodes.length} (${x.nodes[0]?.target.join(' ').slice(-50)})`);
      }, CARD);
      check('a11y', `X1c: axe on the read error card (a fix, the raw form, a pick), ${theme}: no violation`, !!c && c.problems.length === 3 && v.length === 0, c ? v.join(' || ') || 'none' : 'no card within 30 s');
    } finally {
      await closeArea(area, context, page);
    }
  }
}

/** Rows of area `start`. */
export async function runStartError(browser, base) {
  for (const f of [openBad, dropBad, recentBad, rawSamples, pair, nbPhone]) {
    try {
      await f(browser, base);
    } catch (e) {
      check(A, `${f.name}: ran to the end`, false, `threw ${String(e?.message ?? e).split('\n')[0]}`);
    }
  }
}
