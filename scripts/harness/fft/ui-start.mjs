// Area `start` of `npm run ui` (X1b-1a, ux.md §6; after the plotter's ui-start.mjs): the start screen. A first visit shows
// `fft-start` with no analysis run, the formats and the privacy line; an example card gives a spectrum in one click;
// Open and a picked file give a spectrum in two actions; a reload restores the session (no start screen); the title
// bar's Start button, then Continue or Escape, gives the work back unchanged; Paste data opens the paste text box;
// Norwegian words; at 390 px nothing is sideways and every control is a 40 px target. axe on the start screen in three
// themes is the `a11y` area's matrix (state `start`); its layout is the `layout` area's.
// X1b-1b: the recent files. A file opened is listed with its thumbnail and opens again in one click without being
// picked; the perf fixture's 40 MB WAV (held only by the worker) survives a reload and opens from the list; Remove and
// Clear all; a hostile `recent` or `files` record is skipped or said and forgotten; without IndexedDB the list says
// nothing is kept; 13 files keep 12; Norwegian words and 390 px with a list.
// X1b-2: opening from anywhere (drop, paste, Ctrl+O, Paste data reading the clipboard) in ui-start-open.mjs.
// R1a: the status note shows over the start screen too (EN, NB), and its toggle is a 40 px target at 390 px.
import { check, closeArea, idle, openArea, SHELL, shell, startExample, stored, waitFor } from './ui-lib.mjs';
import { perfFixtures } from './fixtures/perf.mjs';
import { runStartOpen } from './ui-start-open.mjs';
import { runStartError } from './ui-start-error.mjs';

const A = 'start';
const START = '[data-testid=fft-start]';
const visible = (page, sel) => page.locator(sel).first().isVisible().catch(() => false);
/** The analysis as the shell shows it (what "unchanged" compares). */
const work = async (page) => {
  const d = await shell(page);
  return d ? [d.result, d.active, d.n, d.estimator, d.window, d.full].join('|') : '';
};

/** A small CSV (4096 rows of a sine, under the worker's 4 MB). */
function smallCsv(name = 'start-open.csv', cycles = 101) {
  const rows = ['t,v'];
  for (let i = 0; i < 4096; i++) rows.push(`${(i * 1e-6).toExponential(6)},${Math.sin((2 * Math.PI * cycles * i) / 4096).toFixed(6)}`);
  return { name, mimeType: 'text/csv', buffer: Buffer.from(rows.join('\n')) };
}

/** The recent list and the kept files' keys as IndexedDB holds them (`ys-fft` v2), or null without the database. */
const kept = (page) => page.evaluate(() => new Promise((res) => {
  if (!window.indexedDB) return res(null);
  const rq = indexedDB.open('ys-fft');
  rq.onerror = () => res(null);
  rq.onsuccess = () => {
    const db = rq.result;
    try {
      const tx = db.transaction(['recent', 'files'], 'readonly');
      const g = tx.objectStore('recent').get('list');
      const k = tx.objectStore('files').getAllKeys();
      tx.oncomplete = () => {
        db.close();
        res({ list: (g.result?.entries ?? []).map((e) => ({ id: e.id, name: e.name, thumb: e.thumb?.length ?? 0 })), files: k.result.map(String) });
      };
    } catch (e) {
      db.close();
      res({ list: [], files: [], error: String(e) });
    }
  };
}));
/** Waits until the kept list satisfies `pred`. */
const keptUntil = (page, pred, ms = 20_000) => waitFor(page, async () => { const k = await kept(page); return k && pred(k) ? k : null; }, ms, 100);
/** The start screen's recent items as shown: name, the thumbnail's path length, the meta line. */
const recentShown = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid=fft-start-recent] li')].map((li) => ({
  name: li.querySelector('button span span')?.textContent ?? '',
  thumb: (li.querySelector('svg path')?.getAttribute('d') ?? '').length,
  open: li.querySelector('button')?.dataset.testid ?? '',
  meta: [...li.querySelectorAll('span span')].map((x) => x.textContent).slice(1).join(' | '),
})));
/** Shows the start screen over the work (the title bar's Start button) and waits for its recent list to be read. */
async function showStart(page) {
  await page.locator('[data-testid=fft-start-button]').click();
  await page.locator(START).waitFor({ state: 'visible', timeout: 15_000 });
  await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=fft-start-recent]')?.dataset.count !== undefined), 10_000);
}
/** Opens files through the start screen's own input (the page's opener; the screen shown first) and waits for `name`'s result. */
async function openThrough(page, files, name, ms = 60_000) {
  if ((await shell(page))?.start !== '1') await showStart(page);
  await page.locator('[data-testid=fft-start-file]').setInputFiles(files);
  return idle(page, ms, (d) => d.result === name && d.start === '0');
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
    // R1a: the status note under the title bar on the start screen too, above it and not covered, closed.
    const sn = await page.evaluate((s) => {
      const n = document.querySelector('[data-testid=fft-status-note]');
      const st = document.querySelector(s);
      if (!n || !n.getClientRects().length) return null;
      const b = n.getBoundingClientRect();
      const top = document.elementFromPoint(b.left + 8, b.top + b.height / 2);
      return { text: n.querySelector('p')?.textContent ?? '', above: b.bottom <= st.getBoundingClientRect().top + 1, seen: !!top?.closest('[data-testid=fft-status-note]'),
        open: n.querySelector('[data-testid=fft-status-note-more]')?.getAttribute('aria-expanded') };
    }, START);
    check(A, 'the status note shows on the start screen too: under the title bar, above the start screen, not covered, closed (R1a)',
      !!sn && sn.above && sn.seen && sn.open === 'false' && /^New\. .*browser/.test(sn.text), sn ? `"${sn.text.slice(0, 70)}…", above ${sn.above}, seen ${sn.seen}, open ${sn.open}` : 'no note');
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
      note: document.querySelector('[data-testid=fft-status-note]')?.textContent ?? '',
    }), START);
    check(A, 'Norwegian: the start screen, its cards and the Start button in Norwegian words',
      w.title === 'Åpne data for analyse' && w.open === 'Åpne filer…' && /denne enheten/.test(w.privacy) && /diff\./.test(w.card) && /^Startside/.test(w.button), JSON.stringify(w).slice(0, 220));
    // R1a: the status note in Norwegian on the start screen, its line and its toggle.
    check(A, 'Norwegian: the status note on the start screen in Norwegian words (R1a)', /^Nytt\. .*nettleseren/.test(w.note) && /Hva som er kontrollert/.test(w.note), w.note.slice(0, 160));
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
      const small = [...root.querySelectorAll('button'), document.querySelector('[data-testid=fft-start-button]'), document.querySelector('[data-testid=fft-status-note-more]')]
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

async function recentFiles(browser, base) {
  const area = `${A}-recent`;
  const { context, page } = await openArea(browser, base, area, { start: 'none' });
  const wav = perfFixtures({ log: () => {} }).noiseWav;
  try {
    await page.locator('[data-testid=fft-start-open]').waitFor({ state: 'visible', timeout: 30_000 });
    const none = await page.locator('[data-testid=fft-start-recent-none]').getAttribute('data-storage', { timeout: 10_000 }).catch(() => null);
    const opened = await openThrough(page, [smallCsv()], 'start-open.csv');
    const k1 = await keptUntil(page, (k) => k.list.length === 1 && k.list[0].thumb > 0);
    check(A, 'a file opened is kept as a recent file with its thumbnail (an empty list says files will be listed)',
      none === '1' && !!opened && !!k1 && k1.list[0].name === 'start-open.csv' && k1.files.includes(k1.list[0].id), `none ${none}; ${JSON.stringify(k1)}`);

    // The perf fixture's 40 MB WAV, read in the worker (the page holds none of its samples): kept, and back after a reload.
    const big = await openThrough(page, wav.file, wav.name, 90_000);
    const k2 = await keptUntil(page, (k) => k.list.length === 2 && k.list[0].name === wav.name && k.list[0].thumb > 0, 30_000);
    await page.waitForTimeout(700); // the session's autosave (500 ms after the open)
    const full = (await shell(page))?.full;
    await page.reload({ waitUntil: 'load', timeout: 60_000 });
    const back = await idle(page, 90_000, (d) => d.result === wav.name);
    const lostNote = await page.locator('[data-testid=fft-session-note]').count();
    check(A, 'the 40 MB WAV held only by the worker is kept and survives a reload, read again from its kept copy',
      !!big && !!k2 && !!back && back.start === '0' && back.full === full && lostNote === 0, `kept ${JSON.stringify(k2?.list)}; after the reload result "${back?.result}", full ${back?.full} of ${full}, lost note ${lostNote}`);

    // One click on a recent file opens it again: no file chooser, its thumbnail drawn.
    await showStart(page);
    const shown = await recentShown(page);
    let chooser = 0;
    page.on('filechooser', () => chooser++);
    await page.locator('[data-testid=fft-start-recent-1]').click();
    const again = await idle(page, 60_000, (d) => d.result === 'start-open.csv' && d.start === '0');
    check(A, 'a recent file opens again in one click without the file being picked, newest first, its thumbnail drawn',
      shown.length === 2 && shown[0].name === wav.name && shown[1].name === 'start-open.csv' && shown.every((x) => x.thumb > 100) && /rows/.test(shown[1].meta) && !!again && chooser === 0,
      `${JSON.stringify(shown).slice(0, 300)}; result "${again?.result}", choosers ${chooser}`);
    await showStart(page);
    await page.locator('[data-testid=fft-start-recent-1]').click();
    const wavAgain = await idle(page, 90_000, (d) => d.result === wav.name && d.start === '0');
    check(A, 'the 40 MB WAV opens from the recent list in one click', !!wavAgain && wavAgain.full === full, `result "${wavAgain?.result}", full ${wavAgain?.full}`);

    // Remove, then Clear all: the list and the kept copies go, except those the session still shows.
    await showStart(page);
    const before = (await recentShown(page)).map((x) => x.name);
    await page.locator('[data-testid=fft-start-recent-remove-0]').click();
    await waitFor(page, async () => (await recentShown(page)).length === 1, 4000);
    const afterRemove = (await recentShown(page)).map((x) => x.name);
    const kr = await keptUntil(page, (k) => k.list.length === 1, 5000);
    await page.locator('[data-testid=fft-start-recent-clear]').click();
    const cleared = await waitFor(page, () => page.locator('[data-testid=fft-start-recent-none]').isVisible(), 4000);
    const kc = await keptUntil(page, (k) => k.list.length === 0, 5000);
    const session = await page.evaluate(() => JSON.parse(localStorage.getItem('ys.fft.session.v1') ?? '{}'));
    const ids = JSON.stringify(session);
    check(A, 'Remove takes one recent file off and Clear all every one; only copies the session still shows stay',
      before.length === 2 && afterRemove.length === 1 && afterRemove[0] === before[1] && !!kr && !!cleared && !!kc && kc.files.every((f) => ids.includes(f)),
      `${before.join(', ')} → ${afterRemove.join(', ')} → none ${!!cleared}; files left ${JSON.stringify(kc?.files)}`);
  } finally {
    await closeArea(area, context, page);
  }
}

async function hostile(browser, base) {
  const area = `${A}-hostile`;
  const { context, page } = await openArea(browser, base, area, { start: 'none' });
  try {
    await page.locator('[data-testid=fft-start-open]').waitFor({ state: 'visible', timeout: 30_000 });
    // Written straight into the database: a good file, an entry with a bad field, a markup name, a file record whose blob
    // is a string, a repeated id and a record with an inherited field.
    const ok = await page.evaluate(() => new Promise((res) => {
      const rq = indexedDB.open('ys-fft', 2);
      rq.onupgradeneeded = () => { for (const n of ['datasets', 'recent', 'files']) if (!rq.result.objectStoreNames.contains(n)) rq.result.createObjectStore(n); };
      rq.onerror = () => res(String(rq.error));
      rq.onsuccess = () => {
        const db = rq.result;
        const rows = ['t,v'];
        for (let i = 0; i < 4096; i++) rows.push(`${i * 1e-6},${Math.sin((2 * Math.PI * 37 * i) / 4096)}`);
        const blob = new Blob([rows.join('\n')], { type: 'text/csv' });
        const entry = (id, name, extra = {}) => ({ id, name, format: 'csv', rows: 4096, bytes: blob.size, openedAt: Date.now() - 1000, size: blob.size, fileKey: id, lastModified: 1, ...extra });
        const file = (name, b = blob, extra = {}) => ({ format: 'ys-fft-file', v: 1, name, size: blob.size, lastModified: 1, blob: b, ...extra });
        const tx = db.transaction(['recent', 'files'], 'readwrite');
        tx.objectStore('files').put(file('good.csv'), 'good');
        tx.objectStore('files').put(file('<img src=x onerror="window.__xss=1">.csv'), 'markup');
        tx.objectStore('files').put(file('bad.csv', 'not a blob'), 'badblob');
        tx.objectStore('recent').put({ format: 'ys-fft-recent', v: 2, entries: [
          entry('good', 'good.csv'),
          entry('field', 'field.csv', { rows: -5 }),
          entry('markup', '<img src=x onerror="window.__xss=1">.csv'),
          entry('badblob', 'bad.csv'),
          entry('good', 'again.csv'),
          entry('toobig', 'toobig.csv', { bytes: 2 ** 40 }),
        ] }, 'list');
        tx.oncomplete = () => { db.close(); res(true); };
        tx.onerror = () => res(String(tx.error));
      };
    }));
    await page.reload({ waitUntil: 'load', timeout: 60_000 });
    await page.locator(START).waitFor({ state: 'visible', timeout: 30_000 });
    await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=fft-start-recent]')?.dataset.count !== undefined), 10_000);
    const shown = (await recentShown(page)).map((x) => x.name);
    const imgs = await page.locator(`${START} img`).count();
    check(A, 'hostile recent records are skipped (a bad field, a repeated id, too many bytes); a markup name is only text',
      ok === true && shown.length === 3 && shown.includes('good.csv') && shown.includes('bad.csv') && imgs === 0 && !(await page.evaluate(() => window.__xss)),
      `seeded ${ok}; shown ${shown.join(', ')}; img ${imgs}`);
    const bad = shown.indexOf('bad.csv');
    await page.locator(`[data-testid=fft-start-recent-${bad}]`).click();
    const said = await waitFor(page, () => page.locator('[data-testid=fft-start-recent-problem]').textContent().catch(() => ''), 5000);
    const k = await keptUntil(page, (x) => !x.list.some((e) => e.id === 'badblob'), 5000);
    check(A, 'a recent file whose kept record is bad says so and is forgotten (nothing is read)',
      /bad\.csv/.test(said || '') && !!k && (await recentShown(page)).length === 2 && (await shell(page))?.start === '1', `"${said}"; list ${JSON.stringify(k?.list.map((e) => e.id))}`);
    await page.locator(`[data-testid=fft-start-recent-${(await recentShown(page)).findIndex((x) => x.name === 'good.csv')}]`).click();
    const d = await idle(page, 30_000, (x) => x.result === 'good.csv' && x.start === '0');
    check(A, 'a recent file written by an earlier visit opens in one click', !!d, `result "${(await shell(page))?.result}"`);
  } finally {
    await closeArea(area, context, page);
  }
}

async function noStorage(browser, base) {
  const area = `${A}-noidb`;
  const gone = [() => { try { Object.defineProperty(window, 'indexedDB', { value: undefined, configurable: true }); } catch { /* kept */ } }, undefined];
  const { context, page } = await openArea(browser, base, area, { start: 'none', init: [gone] });
  try {
    const line = page.locator('[data-testid=fft-start-recent-none]');
    await line.waitFor({ state: 'visible', timeout: 30_000 });
    const text = await line.textContent();
    const storage = await line.getAttribute('data-storage');
    const opened = await openThrough(page, [smallCsv()], 'start-open.csv');
    check(A, 'without IndexedDB the recent list says files are not kept, and a file still opens',
      storage === '0' && /no storage/.test(text ?? '') && !!opened, `"${text}", storage ${storage}, opened ${!!opened}`);
  } finally {
    await closeArea(area, context, page);
  }
}

async function thirteen(browser, base) {
  const area = `${A}-13`;
  const { context, page } = await openArea(browser, base, area, { start: 'none' });
  try {
    await page.locator('[data-testid=fft-start-open]').waitFor({ state: 'visible', timeout: 30_000 });
    const files = Array.from({ length: 13 }, (_, i) => smallCsv(`r${String(i).padStart(2, '0')}.csv`, 50 + i));
    await page.locator('[data-testid=fft-start-file]').setInputFiles(files);
    await idle(page, 60_000, (d) => !!d.result && d.start === '0');
    const k = await keptUntil(page, (x) => x.list.length === 12 && x.list.some((e) => e.name === 'r12.csv'), 30_000);
    await page.waitForTimeout(300);
    const k2 = await kept(page);
    await showStart(page);
    const shown = await recentShown(page);
    check(A, '13 files opened keep the newest 12 recent files', !!k && k2.list.length === 12 && !k2.list.some((e) => e.name === 'r00.csv') && shown.length === 12,
      `kept ${k2?.list.length} (${k2?.list.map((e) => e.name).join(', ')}); shown ${shown.length}`);
  } finally {
    await closeArea(area, context, page);
  }
}

async function recentNbPhone(browser, base) {
  const area = `${A}-recent-nb`;
  const { context, page } = await openArea(browser, base, area, { start: 'none', viewport: { width: 390, height: 844 }, device: { isMobile: true, hasTouch: true }, init: [stored('site.lang', 'nb')] });
  try {
    await page.locator('[data-testid=fft-start-file]').waitFor({ state: 'attached', timeout: 30_000 });
    await page.waitForFunction(() => document.documentElement.lang === 'nb', null, { timeout: 10_000 });
    await openThrough(page, [smallCsv()], 'start-open.csv');
    await keptUntil(page, (k) => k.list.length === 1);
    await showStart(page);
    const r = await page.evaluate((s) => {
      const root = document.querySelector(s);
      const sec = document.querySelector('[data-testid=fft-start-recent]');
      const small = [...root.querySelectorAll('button')].filter((b) => b.getClientRects().length)
        .map((b) => [b.dataset.testid ?? '', b.getBoundingClientRect()]).filter(([, q]) => q.width < 39.5 || q.height < 39.5).map(([n, q]) => `${n} ${q.width.toFixed(0)}×${q.height.toFixed(0)}`);
      return {
        title: sec?.querySelector('h3')?.textContent ?? '', clear: document.querySelector('[data-testid=fft-start-recent-clear]')?.textContent ?? '',
        remove: document.querySelector('[data-testid=fft-start-recent-remove-0]')?.getAttribute('aria-label') ?? '',
        meta: sec?.querySelector('li')?.textContent ?? '', privacy: document.querySelector('[data-testid=fft-start-privacy]')?.textContent ?? '',
        page: document.documentElement.scrollWidth, over: root.scrollWidth - root.clientWidth, small,
      };
    }, START);
    check(A, 'Norwegian at 390 px: the recent list in Norwegian words, nothing sideways, every control a 40 px target',
      r.title === 'Nylige filer' && r.clear === 'Fjern alle' && /^Fjern start-open\.csv fra nylige filer$/.test(r.remove) && /rader/.test(r.meta) && /Nylige filer lagres/.test(r.privacy) && r.page <= 390 && r.over <= 0 && r.small.length === 0,
      JSON.stringify(r).slice(0, 300));
  } finally {
    await closeArea(area, context, page);
  }
}

export async function runStart(browser, base) {
  await firstVisit(browser, base);
  await openPick(browser, base);
  await norwegian(browser, base);
  await phone(browser, base);
  await recentFiles(browser, base);
  await hostile(browser, base);
  await noStorage(browser, base);
  await thirteen(browser, base);
  await recentNbPhone(browser, base);
  await runStartOpen(browser, base);
  await runStartError(browser, base);
}
