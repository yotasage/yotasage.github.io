// Area `link` of `npm run ui` (X2c-1, docs/fft/notes-X2c-1.md, research notes-X2-research.md §6): a settings link
// reproduces the analysis when the visitor opens the file it was made with. On a two-column CSV made from the fixtures
// (fixtures/out/link-ab.csv: tone-harm and two-tone), the sender types fs, N and Start, picks column B, a gain and an
// offset, Welch with typed segments, a fixed window, a band, places cursors A and B and two markers, shows the
// Harmonics view and copies the link. (a) A new context with no session opens the link and then the same file through
// the file input: the whole Results list, the headline strip and the Cursors tab equal the sender's text, and the open
// with the link is one entry; (f) Undo takes that entry back in one step. (b) A new tab of the sender's context (the
// session restored, another dataset shown) selects the file and gives the same text. (c) A different file of the same
// name opens as usual with a note naming what differs and the signal not applied; "Use the link's settings anyway"
// applies it as one entry. (e) A raw float32 file read with the raw form: the link carries the read options, and after
// a reload before the file is opened (the pending link kept) the same file opens with no read card and the same text.
// X2c-2 (notes-X2c-2.md): the start screen's link card. (a) opens the file through the card's Open…; (d) a file kept in
// recent files opens from the card in one click with the sender's text; a pasted-data link's words; × forgets the link,
// also over a reload; Norwegian at 390 px with nothing cut off; axe on the start screen with the card.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { check, closeArea, idle, openArea, pick, plot, ROUTE, shell, stored, waitFor } from './ui-lib.mjs';
import { axeScan } from './ui-a11y.mjs';
import { OUT } from './lib.mjs';
import { fixture } from './fixtures/families.mjs';

const A = 'link';
const VIEW = { width: 1440, height: 900 };
const CANVAS = '[data-testid=fft-plot] canvas';
const PENDING = 'ys.fft.link.v1';
const CLIP = [() => {
  window.__copied = '';
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copied = t; } } });
}, null];

/** The two-column CSV (and, with `other`, a file of the same name with other samples in a folder of its own). */
function csvFile(other = false) {
  const a = fixture('tone-harm').samples;
  const b = fixture('two-tone').samples;
  const n = Math.min(a.length, b.length);
  const rows = ['a,b'];
  for (let i = 0; i < n; i++) rows.push(`${(other ? 0.5 : 1) * a[i]},${b[other ? (i + 7) % n : i]}`);
  const dir = other ? join(OUT, 'link-other') : OUT;
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'link-ab.csv');
  writeFileSync(file, rows.join('\n') + '\n');
  return file;
}
/** tone-harm as raw float32 LE samples with no header (only the raw form reads it). */
function rawFile() {
  const a = fixture('tone-harm').samples;
  const buf = Buffer.alloc(4 * a.length);
  for (let i = 0; i < a.length; i++) buf.writeFloatLE(a[i], 4 * i);
  mkdirSync(OUT, { recursive: true });
  const file = join(OUT, 'link-raw.f32');
  writeFileSync(file, buf);
  return file;
}

async function retype(page, sel, text) {
  await page.locator(sel).scrollIntoViewIfNeeded();
  await page.locator(sel).click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type(text, { delay: 10 });
  await page.keyboard.press('Tab');
  await idle(page, 60_000);
}
async function section(page, id) {
  const t = page.locator(`[data-testid=fft-setup-toggle-${id}][aria-expanded=false]`);
  if (await t.count()) await t.click();
}
async function geom(page) {
  const d = await plot(page);
  const box = await page.locator(CANVAS).boundingBox();
  const [x, y, w, h] = d.area.split(',').map(Number);
  return { box, area: { x, y, w, h } };
}
const at = (g, fx, fy) => [g.box.x + g.area.x + fx * g.area.w, g.box.y + g.area.y + fy * g.area.h];
async function key(page, g, fx, k) {
  const [x, y] = at(g, fx, 0.6);
  await page.mouse.move(x, y);
  await page.waitForTimeout(120);
  await page.keyboard.press(k);
  await page.waitForTimeout(150);
}
const undoTitle = (page) => page.evaluate(() => document.querySelector('[data-testid=fft-undo]')?.title ?? '');
const noteText = (page) => page.evaluate(() => document.querySelector('[data-testid=fft-link-note]')?.textContent ?? '');
/** X2c-2: the start screen's link card as text (null when none shows). */
const cardOf = (page) => page.evaluate(() => {
  const c = document.querySelector('[data-testid=fft-start-link]');
  if (!c) return null;
  const q = (id) => c.querySelector(`[data-testid=${id}]`);
  return {
    text: q('fft-start-link-text')?.textContent ?? '', head: c.querySelector('h3')?.textContent ?? '', hit: c.dataset.hit, src: c.dataset.src ?? '',
    recent: q('fft-start-link-recent')?.textContent ?? null, open: q('fft-start-link-open')?.textContent ?? null,
    forget: q('fft-start-link-forget')?.getAttribute('aria-label') ?? null, bold: c.querySelector('strong')?.textContent ?? '',
  };
});
/**
 * X2c-2: serious or critical axe violations of the page as one line ('' when none). F3: after the page's finite CSS
 * transitions have ended (at most 5 s), so no colour is read halfway (the dock tabs' ink was, at 4.48:1).
 */
const axeBad = async (page) => (await waitFor(page, () => page.evaluate(() => !document.getAnimations().some((a) => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime))), 5000), await axeScan(page)).filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id} ${v.n} (${v.where.join('; ').slice(0, 160)})`).join(' | ');

/** The text the done-when compares: the Results list, the headline strip and the Cursors tab (opened, fresh). */
async function texts(page) {
  const tab = page.locator('[data-testid=fft-status-tab-cursors]');
  if (await tab.count()) await tab.click();
  else await page.locator('[data-testid=fft-dock-tab-cursors]').click();
  await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=fft-cursors-tab]')?.dataset.fresh === '1'), 15_000);
  await page.waitForTimeout(400);
  return page.evaluate(() => {
    const txt = (sel) => (document.querySelector(sel)?.textContent ?? '').replace(/\s+/g, ' ').trim();
    return { results: txt('[data-testid=fft-results-list]'), strip: txt('[data-testid=fft-strip]'), cursors: txt('[data-testid=fft-cursors-tab]') };
  });
}
const same = (a, b) => !!a && !!b && a.results.length > 20 && a.cursors.length > 20 && a.strip.length > 5 && a.results === b.results && a.strip === b.strip && a.cursors === b.cursors;
function differ(a, b) {
  if (!a || !b) return 'no text';
  const out = [];
  for (const k of ['results', 'strip', 'cursors']) {
    if (a[k] === b[k]) continue;
    let i = 0;
    while (i < a[k].length && a[k][i] === b[k][i]) i++;
    out.push(`${k} differs at ${i}: "${a[k].slice(Math.max(0, i - 30), i + 40)}" vs "${b[k].slice(Math.max(0, i - 30), i + 40)}"`);
  }
  return out.join(' | ') || `equal (${a.results.length}, ${a.strip.length}, ${a.cursors.length} characters)`;
}
const linkJson = (link) => {
  try { return JSON.parse(Buffer.from(String(link).split('#s=')[1] ?? '', 'base64url').toString('utf8')); } catch { return null; }
};
async function copyLink(page) {
  await page.evaluate(() => { window.__copied = ''; });
  // E1e (P4): Copy settings link is in the Setup panel's head (it was in the Results card).
  await page.locator('[data-testid=fft-left-pane] [data-testid=fft-setup-head]').getByRole('button', { name: 'Copy settings link' }).click();
  return waitFor(page, () => page.evaluate(() => window.__copied || null), 8000);
}
const started = (page, name, ms = 60_000) => idle(page, ms, (d) => d.result === name && d.start === '0');
const hashOf = (link) => '#' + String(link).split('#')[1];
/** A fresh context on the link (no session), the start screen. */
async function receiver(browser, base, area, link) {
  const r = await openArea(browser, base, area, { viewport: VIEW, init: [CLIP], route: ROUTE + hashOf(link), start: 'none' });
  await idle(r.page, 30_000);
  await waitFor(r.page, () => noteText(r.page), 8000);
  return r;
}

/** The sender's state on link-ab.csv; returns its link, its text and its page (kept open for (b)). */
async function send(browser, base) {
  const file = csvFile();
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW, init: [CLIP], start: 'none' });
  await page.locator('[data-testid=fft-start-file]').setInputFiles(file);
  await started(page, 'link-ab.csv');
  await section(page, 'record');
  await retype(page, '#fft-fs', '2.5M');
  await retype(page, '#fft-n', '12000');
  await retype(page, '#fft-start', '1000');
  await section(page, 'signal');
  await pick(page, 'fft-col-a', '1');
  await idle(page, 60_000);
  await retype(page, '#fft-gain', '2');
  await retype(page, '#fft-offset', '0.001');
  await section(page, 'estimator');
  await pick(page, 'fft-est', 'welch');
  await idle(page, 60_000);
  await retype(page, '#fft-w-seg', '4');
  await section(page, 'window');
  await pick(page, 'fft-window', 'blackman-harris');
  await idle(page, 60_000);
  await section(page, 'band');
  await retype(page, '#fft-band-lo', '20k');
  await retype(page, '#fft-band-hi', '900k');
  await page.waitForTimeout(400);
  const g = await geom(page);
  await key(page, g, 0.22, 'c');
  await key(page, g, 0.61, 'Shift+C');
  await key(page, g, 0.35, 'm');
  await key(page, g, 0.48, 'm');
  await page.locator('[data-testid=fft-plot-tab-harmonics]').click();
  await idle(page, 60_000);
  const text = await texts(page);
  const link = await copyLink(page);
  return { context, page, link, text, file };
}

async function run(browser, base) {
  let s;
  try {
    s = await send(browser, base);
    const j = linkJson(s.link);
    check(A, 'X2c-1: the sender\'s link is v3 and names link-ab.csv with its rows, size and fingerprint, the signal (column B, gain, offset), fs, N, Start, Welch, the window, the band, the Harmonics view, cursors and two markers',
      !!j && j.v === 3 && j.data?.name === 'link-ab.csv' && j.data.rows === 16384 && j.data.bytes > 0 && !!j.data.fp && j.signal?.colA === 1 && j.signal.gain === 2 && j.signal.offset === 0.001
        && j.setup?.fs === 2.5e6 && j.setup.n === 12000 && j.setup.start === 1000 && j.setup.estimator === 'welch' && j.setup.window === 'blackman-harris' && j.plot?.tab === 'harmonics'
        && j.marks?.markers?.length === 2 && j.marks.cursors?.a !== undefined && j.marks.cursors?.b !== undefined,
      j ? JSON.stringify({ data: j.data, signal: j.signal, setup: j.setup, tab: j.plot?.tab, marks: j.marks }).slice(0, 600) : `no link (${String(s.link).slice(0, 60)})`);

    // (a) A new context with no session: the link waits, then the same file through the file input.
    const ra = await receiver(browser, base, `${A}-a`, s.link);
    try {
      const wait = await noteText(ra.page);
      const kept = await ra.page.evaluate((k) => localStorage.getItem(k), PENDING);
      check(A, 'X2c-1 (a): with no session the link waits for link-ab.csv: the note names it, the start screen shows, the pending link is kept',
        /link-ab\.csv/.test(wait) && (await shell(ra.page))?.start === '1' && !!kept && kept === hashOf(s.link), `note "${wait.slice(0, 160)}"; kept ${kept ? kept.length : 'none'} characters`);
      await ra.page.locator('[data-testid=fft-start-recent][data-count]').waitFor({ timeout: 15_000 });
      const card = await cardOf(ra.page);
      check(A, 'X2c-2: the start screen\'s card names link-ab.csv in bold with its rows and size ("16 384 rows, … kB") and offers Open…; with no recent file there is no "Open from recent files"',
        !!card && card.bold === 'link-ab.csv' && /^This link was made with link-ab\.csv \(16.384 rows, [\d.]+.kB\)\. Open it to see the same numbers\.$/.test(card.text) && card.head === 'Settings link'
          && card.open === 'Open…' && card.recent === null && card.hit === '0' && card.forget === 'Forget this settings link', JSON.stringify(card));
      // X2c-2: the file through the card's Open… (the screen's file picker).
      const [chooser] = await Promise.all([ra.page.waitForEvent('filechooser', { timeout: 10_000 }), ra.page.locator('[data-testid=fft-start-link-open]').click()]);
      await chooser.setFiles(s.file);
      await started(ra.page, 'link-ab.csv');
      const got = await texts(ra.page);
      check(A, 'X2c-1 (a), the done-when (X2c-2: opened through the card\'s Open…): the same file opened after the link gives the sender\'s whole Results list, headline strip and Cursors tab to the last digit shown',
        same(s.text, got), differ(s.text, got));
      const title = await undoTitle(ra.page);
      const left = await ra.page.evaluate((k) => localStorage.getItem(k), PENDING);
      check(A, 'X2c-1 (a): the open and the link\'s parts are one entry, "Open link-ab.csv with the link\'s settings", and the pending link is cleared',
        /Open link-ab\.csv with the link.s settings/.test(title) && left === null && /link-ab\.csv/.test(await noteText(ra.page)), `undo "${title}"; pending ${left}`);
      // (f) Undo takes the whole entry back: no dataset again.
      await ra.page.locator('[data-testid=fft-undo]').click();
      const back = await waitFor(ra.page, async () => ((await shell(ra.page))?.start === '1' ? await shell(ra.page) : null), 8000);
      const redo = await ra.page.evaluate(() => document.querySelector('[data-testid=fft-redo]')?.title ?? '');
      check(A, 'X2c-1 (f): one Undo takes the open with the link back in one step (the start screen; Redo names the entry)',
        !!back && /Open link-ab\.csv with the link.s settings/.test(redo), `start ${back?.start}; redo "${redo}"`);
    } finally {
      await closeArea(`${A}-a`, ra.context, ra.page);
    }

    // (b) A new tab of the sender's context, its session restored with another dataset shown.
    await s.page.locator('[data-testid=fft-start-button]').click();
    await s.page.locator('[data-testid=fft-start-example-adc-12bit]').click({ timeout: 15_000 });
    await idle(s.page, 60_000, (d) => d.result !== 'link-ab.csv' && !!d.result && d.start === '0');
    await s.page.waitForTimeout(1200);
    const tab = await s.context.newPage();
    tab.setDefaultTimeout(60_000);
    await tab.goto(base + ROUTE + hashOf(s.link), { waitUntil: 'load' });
    await started(tab, 'link-ab.csv');
    const gotB = await texts(tab);
    check(A, 'X2c-1 (b): in a new tab with the session restored (an example shown), the link selects link-ab.csv and gives the sender\'s text to the last digit shown',
      same(s.text, gotB) && (await tab.evaluate((k) => localStorage.getItem(k), PENDING)) === null, differ(s.text, gotB));
    await tab.close();

    // (c) A different file of the same name: opened as usual, the note says what differs, "anyway" applies the link.
    const rc = await receiver(browser, base, `${A}-c`, s.link);
    try {
      await rc.page.locator('[data-testid=fft-start-file]').setInputFiles(csvFile(true));
      await started(rc.page, 'link-ab.csv');
      await waitFor(rc.page, async () => /differ/.test(await noteText(rc.page)), 8000);
      const note = await noteText(rc.page);
      const col = await rc.page.locator('[data-testid=fft-col-a]').getAttribute('data-value');
      const fs = (await shell(rc.page))?.df;
      check(A, 'X2c-1 (c): a different file of the same name opens as usual: the note says the data differ and offers the link\'s settings anyway; the signal is not applied',
        /differ/.test(note) && /data/.test(note) && col === '0' && (await rc.page.locator('[data-testid=fft-link-anyway]').count()) === 1, `note "${note.slice(0, 200)}"; column ${col}; df ${fs}`);
      await rc.page.locator('[data-testid=fft-link-anyway]').click();
      await idle(rc.page, 60_000);
      await section(rc.page, 'signal');
      const col2 = await rc.page.locator('[data-testid=fft-col-a]').getAttribute('data-value');
      const gain = await rc.page.locator('#fft-gain').inputValue();
      const title = await undoTitle(rc.page);
      check(A, 'X2c-1 (c): "Use the link\'s settings anyway" applies the signal (column B, gain 2) as one entry and the note goes',
        col2 === '1' && Number(gain) === 2 && /The link.s settings on link-ab\.csv/.test(title) && !(await noteText(rc.page)), `column ${col2}, gain ${gain}; undo "${title}"`);
    } finally {
      await closeArea(`${A}-c`, rc.context, rc.page);
    }
  } finally {
    if (s) await closeArea(A, s.context, s.page);
  }
}

/** (e) A raw float32 read: the link carries the read options; a reload before the file keeps the link waiting. */
async function raw(browser, base) {
  const file = rawFile();
  const area = `${A}-raw`;
  const { context, page } = await openArea(browser, base, area, { viewport: VIEW, init: [CLIP], start: 'none' });
  let r;
  try {
    await page.locator('[data-testid=fft-start-file]').setInputFiles(file);
    await page.locator('[data-testid=plotter-raw-form]').waitFor({ timeout: 30_000 });
    await page.selectOption('[data-testid=plotter-raw-type]', 'float32');
    await page.selectOption('[data-testid=plotter-raw-order]', 'le');
    await page.fill('[data-testid=plotter-raw-channels]', '1');
    await page.fill('[data-testid=plotter-raw-interval]', '1e-6');
    await page.click('[data-testid=plotter-raw-read]');
    await started(page, 'link-raw.f32');
    await section(page, 'record');
    await retype(page, '#fft-n', '10000');
    await section(page, 'signal');
    await retype(page, '#fft-gain', '0.5');
    const text = await texts(page);
    const link = await copyLink(page);
    const j = linkJson(link);
    check(A, 'X2c-1 (e): the link of a raw read carries its read options (float32, little-endian, 1 channel, 1 µs)',
      j?.data?.fix?.raw?.sampleType === 'float32' && j.data.fix.raw.interval === 1e-6 && j.data.bytes === 4 * 16384 && j.setup?.n === 10000, JSON.stringify(j?.data ?? null).slice(0, 300));
    r = await receiver(browser, base, `${area}-to`, link);
    await r.page.reload({ waitUntil: 'load' });
    await idle(r.page, 30_000);
    const note = await waitFor(r.page, () => noteText(r.page), 8000);
    check(A, 'X2c-1: a reload before the file is opened keeps the link waiting (its note again, the pending link kept, the start screen)',
      /link-raw\.f32/.test(String(note)) && (await r.page.evaluate((k) => localStorage.getItem(k), PENDING)) === hashOf(link) && (await shell(r.page))?.start === '1', `note "${String(note).slice(0, 160)}"`);
    await r.page.locator('[data-testid=fft-start-file]').setInputFiles(file);
    await started(r.page, 'link-raw.f32');
    const card = await r.page.locator('[data-testid=fft-read-card]').count();
    const got = await texts(r.page);
    check(A, 'X2c-1 (e): after the reload the same raw file opens with the link\'s read options (no read card) and gives the sender\'s text to the last digit shown',
      card === 0 && same(text, got), `read card ${card}; ${differ(text, got)}`);
  } finally {
    if (r) await closeArea(`${area}-to`, r.context, r.page);
    await closeArea(area, context, page);
  }
}

/** A link made with pasted text: the note says the page cannot match it with a file; the link waits for "anyway". */
async function pasted(browser, base) {
  const area = `${A}-pasted`;
  const link = `#s=${Buffer.from(JSON.stringify({ v: 3, setup: { n: 4096 }, data: { name: 'Pasted (12:00:00)', rows: 5000, src: 'pasted' } })).toString('base64url')}`;
  const r = await receiver(browser, base, area, link);
  try {
    const note = await noteText(r.page);
    const kept = await r.page.evaluate((k) => localStorage.getItem(k), PENDING);
    check(A, 'X2c-1: a link made with pasted text says the page cannot match its data with a file, and waits for "Use the link’s settings anyway"',
      /pasted text/.test(note) && /cannot match/.test(note) && kept === link, `note "${note.slice(0, 200)}"; kept ${!!kept}`);
    const card = await cardOf(r.page);
    check(A, 'X2c-2: a pasted-data link\'s card says the data was pasted text, not a file, and that its settings apply to the data opened next with "Use the link’s settings anyway"; Open… and no recent match',
      !!card && card.src === 'pasted' && card.bold === 'Pasted (12:00:00)' && /made with pasted text \(Pasted \(12:00:00\)\), not a file/.test(card.text) && /apply to the data you open next/.test(card.text)
        && /“Use the link’s settings anyway”/.test(card.text) && card.open === 'Open…' && card.recent === null, JSON.stringify(card));
    await r.page.locator('[data-testid=fft-start-link-forget]').click();
    await waitFor(r.page, async () => !(await cardOf(r.page)), 5000);
    const gone = { card: await cardOf(r.page), note: await noteText(r.page), kept: await r.page.evaluate((k) => localStorage.getItem(k), PENDING), focus: await r.page.evaluate(() => document.activeElement?.dataset.testid ?? '') };
    await r.page.reload({ waitUntil: 'load' });
    await idle(r.page, 30_000);
    await r.page.locator('[data-testid=fft-start-recent][data-count]').waitFor({ timeout: 15_000 });
    const after = { card: await cardOf(r.page), note: await noteText(r.page), kept: await r.page.evaluate((k) => localStorage.getItem(k), PENDING), start: (await shell(r.page))?.start };
    check(A, 'X2c-2: the card\'s × forgets the link (the card and its note go, the kept link is removed, the focus on Open files…), and after a reload no card or note comes back',
      !gone.card && !gone.note && gone.kept === null && gone.focus === 'fft-start-open' && !after.card && !after.note && after.kept === null && after.start === '1', JSON.stringify({ gone, after }));
  } finally {
    await closeArea(area, r.context, r.page);
  }
}

/** F3: the recent list's names as stored, read straight from the page's IndexedDB (the write committed), or null. */
const storedNames = (page) => page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('ys-fft');
  r.onerror = () => res(null);
  r.onsuccess = () => {
    const db = r.result;
    const done = (v) => { db.close(); res(v); };
    try {
      const g = db.transaction('recent', 'readonly').objectStore('recent').get('list');
      g.onsuccess = () => done((g.result?.entries ?? []).map((e) => e.name));
      g.onerror = () => done(null);
    } catch { done(null); }
  };
}));
/** F3: records each value the link card's `data-hit` takes from the page's start (`window.__hits`, with ms). */
const HITS = () => {
  window.__hits = [];
  const t0 = performance.now();
  new MutationObserver(() => {
    const c = document.querySelector('[data-testid=fft-start-link]');
    const h = c ? c.dataset.hit : 'none';
    if (window.__hits[window.__hits.length - 1]?.h !== h) window.__hits.push({ h, t: Math.round(performance.now() - t0) });
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-hit'] });
};
const hitsOf = (page) => page.evaluate(() => (window.__hits ?? []).map((x) => x.h));
/** F3: the hits after the first '1' that are not '1' (the button went away after it was offered). */
const lost = (hits) => { const i = hits.indexOf('1'); return i < 0 ? [] : hits.slice(i + 1).filter((h) => h !== '1'); };

/** X2c-2 (d): a file kept in recent files opens from the link's card in one click, with the sender's text. */
async function fromRecent(browser, base) {
  const area = `${A}-recent`;
  const file = csvFile();
  const { context, page } = await openArea(browser, base, area, { viewport: VIEW, init: [CLIP], start: 'none' });
  let tab;
  try {
    await page.locator('[data-testid=fft-start-file]').setInputFiles(file);
    await started(page, 'link-ab.csv');
    await section(page, 'record');
    await retype(page, '#fft-n', '8000');
    await section(page, 'signal');
    await pick(page, 'fft-col-a', '1');
    await idle(page, 60_000);
    await retype(page, '#fft-gain', '3');
    await page.waitForTimeout(400);
    const g = await geom(page);
    await key(page, g, 0.3, 'c');
    await key(page, g, 0.55, 'Shift+C');
    const text = await texts(page);
    const link = await copyLink(page);
    // F3: the file's write committed (read from the database itself) before the second tab starts.
    await waitFor(page, async () => (await storedNames(page))?.includes('link-ab.csv'), 15_000);
    // A tab of the same context (its recent files) with no session: the session is removed before the page starts.
    tab = await context.newPage();
    tab.setDefaultTimeout(60_000);
    await tab.addInitScript(() => { try { localStorage.removeItem('ys.fft.session.v1'); } catch { /* none */ } });
    await tab.addInitScript(HITS);
    await tab.goto(base + ROUTE + hashOf(link), { waitUntil: 'load' });
    await idle(tab, 30_000);
    await waitFor(tab, () => noteText(tab), 8000);
    await waitFor(tab, () => tab.evaluate(() => document.querySelector('[data-testid=fft-start-link]')?.dataset.hit === '1' || null), 15_000);
    const card = await cardOf(tab);
    const start = (await shell(tab))?.start;
    check(A, 'X2c-2 (d): with link-ab.csv in recent files and no session, the start screen\'s card names it and offers "Open from recent files" first, then Open…',
      !!card && start === '1' && card.bold === 'link-ab.csv' && card.hit === '1' && card.recent === 'Open from recent files' && card.open === 'Open…', JSON.stringify({ start, card }));
    const bad = await axeBad(tab);
    check(A, 'X2c-2: axe on the start screen with the link card (a recent match, 1440 px): no serious or critical violation', bad === '', bad || 'none');
    // BL345: the page rebuilds the card's `recent` callbacks while its first state settles; the card cleared its match
    // on each and read it again, so the button went and came back within ~100 ms (seen through the axe scan's time).
    const hits = await hitsOf(tab);
    check(A, `F3 (BL345): the card's "Open from recent files", once offered, stays (its data-hit never goes back to 0 from the page's start through the axe scan)`,
      hits.includes('1') && lost(hits).length === 0, hits.join(' → '));
    await tab.locator('[data-testid=fft-start-link-recent]').click();
    await started(tab, 'link-ab.csv');
    const got = await texts(tab);
    const title = await undoTitle(tab);
    const left = await tab.evaluate((k) => localStorage.getItem(k), PENDING);
    check(A, 'X2c-2 (d), the done-when: one click on "Open from recent files" opens link-ab.csv with the link (one entry "Open link-ab.csv with the link\'s settings") and gives the sender\'s Results list, headline strip and Cursors tab to the last digit shown',
      same(text, got) && /Open link-ab\.csv with the link.s settings/.test(title) && left === null, `undo "${title}"; pending ${left}; ${differ(text, got)}`);
    return link;
  } finally {
    if (tab) await tab.close().catch(() => {});
    await closeArea(area, context, page);
  }
}

/**
 * F3 (BL345): the link opened first (no recent match), then its file opened in another tab of the same browser; when
 * the link's tab is shown again its card finds the file without a reload.
 */
async function shownAgain(browser, base, link) {
  const area = `${A}-again`;
  const r = await receiver(browser, base, area, link);
  let other;
  try {
    const before = await cardOf(r.page);
    other = await r.context.newPage();
    other.setDefaultTimeout(60_000);
    await other.goto(base + ROUTE, { waitUntil: 'load' });
    await idle(other, 30_000);
    await other.locator('[data-testid=fft-start-file]').setInputFiles(csvFile());
    await started(other, 'link-ab.csv');
    const kept = await waitFor(other, async () => (await storedNames(other))?.includes('link-ab.csv'), 15_000);
    const still = await cardOf(r.page);
    await r.page.bringToFront();
    // A headless browser may not change visibility on bringToFront: the events a visitor's tab switch gives.
    await r.page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); });
    await waitFor(r.page, () => r.page.evaluate(() => document.querySelector('[data-testid=fft-start-link]')?.dataset.hit === '1' || null), 8000);
    const after = await cardOf(r.page);
    check(A, `F3 (BL345): a link opened before its file: no recent match; the file opened in another tab of the same browser; the link's tab shown again finds it ("Open from recent files" first, no reload)`,
      !!before && before.hit === '0' && before.recent === null && !!kept && still?.hit === '0' && after?.hit === '1' && after.recent === 'Open from recent files', JSON.stringify({ before: before?.hit, kept, still: still?.hit, after }));
  } finally {
    if (other) await other.close().catch(() => {});
    await closeArea(area, r.context, r.page);
  }
}

/** X2c-2: the card in Norwegian at 390 px (a phone): its words, nothing cut off or sideways, 40 px targets, axe. */
/**
 * X2d-2: a hand-made settings link's hash, as a visitor receives one (`#s=` and the JSON in base64url): by default N 4096
 * made with a long-named bench file. For nbPhone and the shots' `link-card` state (shots-states.mjs).
 */
export const handLink = (json = { v: 3, setup: { n: 4096 }, data: { name: 'a-rather-long-measurement-file-name-from-the-bench.csv', rows: 1234567, bytes: 45678901 } }) =>
  `#s=${Buffer.from(JSON.stringify(json)).toString('base64url')}`;

async function nbPhone(browser, base) {
  const area = `${A}-nb-phone`;
  const link = handLink();
  const { context, page } = await openArea(browser, base, area, {
    viewport: { width: 390, height: 844 }, device: { isMobile: true, hasTouch: true }, init: [CLIP, stored('site.lang', 'nb')], route: ROUTE + link, start: 'none',
  });
  try {
    await page.waitForFunction(() => document.documentElement.lang === 'nb', null, { timeout: 10_000 });
    await idle(page, 30_000);
    await page.locator('[data-testid=fft-start-link]').waitFor({ timeout: 15_000 });
    await page.locator('[data-testid=fft-start-recent][data-count]').waitFor({ timeout: 15_000 });
    const card = await cardOf(page);
    const box = await page.evaluate(() => {
      const root = document.querySelector('[data-testid=fft-start]');
      const c = document.querySelector('[data-testid=fft-start-link]');
      const r = c.getBoundingClientRect();
      const out = [...c.querySelectorAll('*')].filter((e) => e.getClientRects().length).map((e) => [e.dataset.testid || e.tagName, e.getBoundingClientRect()])
        .filter(([, q]) => q.left < r.left - 0.5 || q.right > r.right + 0.5).map(([n]) => n);
      const small = [...c.querySelectorAll('button')].map((b) => [b.dataset.testid, b.getBoundingClientRect()]).filter(([, q]) => q.width < 39.5 || q.height < 39.5).map(([n, q]) => `${n} ${q.width.toFixed(0)}×${q.height.toFixed(0)}`);
      const over = [c, ...c.querySelectorAll('p, h3, strong')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.tagName);
      return { page: document.documentElement.scrollWidth, root: root.scrollWidth - root.clientWidth, left: r.left, right: r.right, out, small, over };
    });
    check(A, 'X2c-2: Norwegian at 390 px: the card\'s words ("Oppsettlenke", "ble laget med", "1,23 M rader", the size, "Åpne…", "Glem denne oppsettlenken"), nothing cut off or sideways, every button a 40 px target',
      !!card && card.head === 'Oppsettlenke' && /^Denne lenken ble laget med a-rather-long-measurement-file-name-from-the-bench\.csv \(1.23.M rader, 45.7.MB\)\. Åpne den for å se de samme tallene\.$/.test(card.text)
        && card.open === 'Åpne…' && card.forget === 'Glem denne oppsettlenken' && box.page <= 390 && box.root <= 0 && box.left >= 0 && box.right <= 390 && box.out.length === 0 && box.small.length === 0 && box.over.length === 0,
      JSON.stringify({ card, box }).slice(0, 600));
    const bad = await axeBad(page);
    check(A, 'X2c-2: axe on the start screen with the link card (Norwegian, 390 px): no serious or critical violation', bad === '', bad || 'none');
  } finally {
    await closeArea(area, context, page);
  }
}

export async function runLink(browser, base) {
  await run(browser, base);
  await raw(browser, base);
  await pasted(browser, base);
  const link = await fromRecent(browser, base);
  if (link) await shownAgain(browser, base, link);
  await nbPhone(browser, base);
}
