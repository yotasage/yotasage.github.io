// Area `auto` of `npm run ui` (X2d-1, docs/fft/notes-X2d-1.md): the automatic choices as chips at the plot's lower
// right (components/Fft/AutoChips.tsx on lib/fft/autoChoices.ts). Each chip on its record: the example's Auto window
// (its value the Setup list's "Auto (…)"), Welch on a long WAV (noise-white-1M.wav: 31 segments), the rectangular
// window on tone-coh-ideal.wav (with one FFT of the record: under Welch its segments are not coherent), 1 MHz on a .npy without fs; the reason in the menu; Keep (the pick owned, one undo
// entry, the chip gone, the Results and the strip unchanged but for the window's name); Back to Auto from the palette
// and its undo; a kept choice remembered over a dataset switch and a reload; the palette's Keep and Back to Auto rows;
// the menu's keys (Enter, arrows, Escape giving the focus back to the chip) and Show in Setup (the field focused in its
// opened section); the chips clear of the band chips, the legend and the cursors' badges at 1440 and 1024 px; the
// Norwegian words; none on a 390 px phone (X2d-2 folds them into one); axe on an open chip menu.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, ROOT } from './lib.mjs';
import { check, closeArea, idle, npyFloat64, openArea, pick, plot, stored, waitFor } from './ui-lib.mjs';
import { axeScan } from './ui-a11y.mjs';
import { wavFixture } from './fixtures/wav.mjs';

const A = 'auto';
const VIEW = { width: 1440, height: 900 };
const CANVAS = '[data-testid=fft-plot] canvas';
const PALETTE = '[data-testid=site-command-palette]';
const norm = (s) => String(s ?? '').replace(/[   ]/g, ' ').replace(/\s+/g, ' ').trim();

/** The words of lib/ui/i18n/fftAuto.ts (EN) or fftAutoNb.ts (NB), read from their source. */
function words(nb) {
  const src = readFileSync(join(ROOT, 'lib', 'ui', 'i18n', nb ? 'fftAutoNb.ts' : 'fftAuto.ts'), 'utf8');
  const out = {};
  for (const m of src.matchAll(/'(fft\.auto\.[\w.]+)':\s*'((?:[^'\\]|\\.)*)'/g)) out[m[1]] = m[2].replace(/\\'/g, "'");
  return out;
}
/** A word's text before its first {parameter}. */
const head = (w) => w.split('{')[0];

/** A .npy of a tone with no sample rate (the file gives none: 1 MHz assumed). */
function npyNoFs() {
  mkdirSync(OUT, { recursive: true });
  const n = 4096;
  const v = new Float64Array(n);
  for (let i = 0; i < n; i++) v[i] = 0.5 * Math.sin((2 * Math.PI * 101.3 * i) / n);
  const file = join(OUT, 'auto-nofs.npy');
  writeFileSync(file, npyFloat64(v));
  return file;
}

const chips = (page) => page.evaluate(() => {
  const w = document.querySelector('[data-testid=fft-auto]');
  const list = w ? [...w.querySelectorAll('[data-testid^=fft-auto-chip-]')] : [];
  return { ids: list.map((b) => b.dataset.testid.slice('fft-auto-chip-'.length)).join(' '), values: Object.fromEntries(list.map((b) => [b.dataset.testid.slice(14), b.dataset.value])), texts: list.map((b) => b.textContent) };
});
const chipsWith = (page, pred, ms = 20_000) => waitFor(page, async () => { const c = await chips(page); return pred(c) ? c : null; }, ms).then(async (c) => c || chips(page));
const menu = (page) => page.evaluate(() => {
  const m = document.querySelector('[data-testid=fft-auto-menu]');
  if (!m) return null;
  return { id: m.dataset.id, reason: m.querySelector('[data-testid=fft-auto-reason]')?.textContent ?? '', items: [...m.querySelectorAll('[role=menuitem]')].map((b) => [b.dataset.testid, b.textContent]), head: m.firstElementChild?.textContent ?? '' };
});
async function openChip(page, id) {
  if ((await menu(page))?.id !== id) await page.locator(`[data-testid=fft-auto-chip-${id}]`).click();
  return waitFor(page, async () => { const m = await menu(page); return m?.id === id ? m : null; }, 5000);
}
const undoTitle = (page) => page.evaluate(() => document.querySelector('[data-testid=fft-undo]')?.title ?? '');
const active = (page) => page.evaluate(() => document.activeElement?.dataset?.testid ?? document.activeElement?.id ?? document.activeElement?.tagName ?? '');
/** The Results list's rows and the headline strip as text. */
const numbers = (page) => page.evaluate(() => ({
  rows: [...document.querySelectorAll('[data-testid=fft-result-row]')].map((r) => (r.textContent ?? '').replace(/\s+/g, ' ').trim()),
  strip: (document.querySelector('[data-testid=fft-strip]')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
}));
/** The rows that differ, but for those naming the window (its name changes from "Auto (…)" to the kept one). */
function changed(a, b) {
  const out = [];
  if (a.strip !== b.strip) out.push(`strip "${a.strip.slice(0, 80)}" vs "${b.strip.slice(0, 80)}"`);
  if (a.rows.length !== b.rows.length) out.push(`${a.rows.length} rows vs ${b.rows.length}`);
  for (let i = 0; i < Math.min(a.rows.length, b.rows.length); i++) {
    if (a.rows[i] !== b.rows[i] && !/window|kaiser|rectangular/i.test(a.rows[i] + b.rows[i])) out.push(`"${a.rows[i]}" vs "${b.rows[i]}"`);
  }
  return out;
}
const axeBad = async (page) => (await axeScan(page)).filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id} ${v.n} (${v.where.join('; ').slice(0, 160)})`).join(' | ');

async function openPalette(page) {
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press('Control+k');
    if (await page.locator(`${PALETTE} [data-section=page]`).waitFor({ timeout: 1000 }).then(() => true, () => false)) return true;
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
  }
  return false;
}
const paletteTitles = (page) => page.$$eval(`${PALETTE} [data-section=page] [role=option]`, (bs) => bs.map((b) => b.textContent.slice(0, b.textContent.length - (b.querySelector('kbd')?.textContent.length ?? 0))));
async function runPalette(page, title) {
  if (!(await openPalette(page))) return false;
  const hit = await page.$$eval(`${PALETTE} [data-section=page] [role=option]`, (bs, t) => {
    const b = bs.find((x) => x.textContent.slice(0, x.textContent.length - (x.querySelector('kbd')?.textContent.length ?? 0)) === t);
    b?.click();
    return !!b;
  }, title);
  await page.locator(PALETTE).waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
  return hit;
}

/** The plot area in page pixels. */
async function area(page) {
  const d = await plot(page);
  const box = await page.locator(CANVAS).boundingBox();
  const [x, y, w, h] = d.area.split(',').map(Number);
  return { x: box.x + x, y: box.y + y, w, h };
}
/** The auto chips against the band chips, the legend and the cursors' badges: what meets, and what is outside the plot area. */
async function overlaps(page) {
  const ar = await area(page);
  return page.evaluate((ar) => {
    const r = (e) => e.getBoundingClientRect();
    const seen = (e) => { const b = r(e); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[hidden]'); };
    const mine = [...document.querySelectorAll('[data-testid=fft-auto] [data-testid^=fft-auto-chip-], [data-testid=fft-auto-more]')].filter(seen);
    const others = [
      ...[...document.querySelectorAll('[data-testid=fft-chips] button')].map((e) => ['band chip', e]),
      ...[...document.querySelectorAll('[data-testid=fft-legend]')].map((e) => ['legend', e]),
      ...[...document.querySelectorAll('[data-testid=fft-cursors] > span, [data-testid=fft-hover] > span')].filter((e) => (e.textContent ?? '').trim()).map((e) => ['badge', e]),
    ].filter(([, e]) => seen(e));
    const bad = [];
    for (const m of mine) {
      const a = r(m);
      if (a.left < ar.x - 1 || a.right > ar.x + ar.w + 1 || a.top < ar.y - 1 || a.bottom > ar.y + ar.h + 1) bad.push(`${m.dataset.testid} outside the plot area`);
      for (const [what, e] of others) {
        const b = r(e);
        if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) bad.push(`${m.dataset.testid} meets the ${what} "${(e.textContent ?? '').slice(0, 30)}"`);
      }
    }
    return { bad, mine: mine.length, band: others.filter(([w]) => w === 'band chip').length, legend: others.some(([w]) => w === 'legend'), badges: others.filter(([w]) => w === 'badge').length };
  }, ar);
}
/** Cursors A and B on the spectrum (C and Shift+C with the pointer over the plot), so the band chips show. */
async function placeCursors(page) {
  const ar = await area(page);
  for (const [fx, k] of [[0.2, 'c'], [0.7, 'Shift+C']]) {
    await page.mouse.move(ar.x + fx * ar.w, ar.y + 0.6 * ar.h);
    await page.waitForTimeout(120);
    await page.keyboard.press(k);
    await page.waitForTimeout(200);
  }
  await page.mouse.move(ar.x + ar.w + 200, ar.y - 60);
  return waitFor(page, () => page.evaluate(() => !!document.querySelector('[data-testid=fft-chips] button')), 6000);
}

/** The example: its window chip, the menu, its keys, Show in Setup, Keep, undo, the palette, the overlays, axe. */
async function example(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-example`, { viewport: VIEW, init: [stored('site.theme', 'light')] });
  try {
    const en = words(false);
    const c = await chipsWith(page, (x) => x.ids === 'window');
    const listText = norm(await page.locator('[data-testid=fft-window]').textContent());
    const v = norm(c.values.window);
    check(A, 'the example: one chip, the Auto window, its value the Setup list\'s "Auto (…)"', c.ids === 'window' && !!v && listText.includes(v), `chips "${c.ids}" ${c.texts.join(' | ')}; Setup shows "${listText}"`);

    let m = await openChip(page, 'window');
    const ids = (m?.items ?? []).map(([id]) => id).join(' ');
    const why = norm(m?.reason);
    const whyOk = why.startsWith(norm(head(en['fft.auto.why.kaiser']))) || why.startsWith(norm(head(en['fft.auto.why.coherent'])));
    check(A, 'its menu: the reason sentence, Keep with the pick, Show in Setup, no Back to Auto while it is Auto', !!m && whyOk && ids === 'fft-auto-keep fft-auto-show' && norm(m.items[0][1]) === `Keep ${v}`,
      m ? `"${norm(m.head)}"; "${why}"; ${m.items.map(([, t]) => t).join(' | ')}` : 'no menu');
    const bad = m ? await axeBad(page) : 'no menu';
    check(A, 'axe with the chip menu open (1440 px): no serious or critical violation', bad === '', bad || 'none');

    // Keys: Escape gives the focus back to the chip; Enter opens with the focus on Keep; the arrows move round.
    await page.keyboard.press('Escape');
    const gone = await waitFor(page, async () => !(await menu(page)), 2000);
    const back = (await waitFor(page, async () => ((await active(page)) === 'fft-auto-chip-window' ? 'fft-auto-chip-window' : null), 2000)) || (await active(page));
    await page.keyboard.press('Enter');
    await waitFor(page, () => menu(page), 2000);
    const first = (await waitFor(page, async () => ((await active(page)) === 'fft-auto-keep' ? 'fft-auto-keep' : null), 2000)) || (await active(page));
    await page.keyboard.press('ArrowDown');
    const second = await active(page);
    await page.keyboard.press('ArrowDown');
    const round = await active(page);
    await page.keyboard.press('Escape');
    await waitFor(page, async () => !(await menu(page)), 2000);
    const back2 = (await waitFor(page, async () => ((await active(page)) === 'fft-auto-chip-window' ? 'fft-auto-chip-window' : null), 2000)) || (await active(page));
    check(A, 'the menu by keys: Escape closes it and the focus is on the chip; Enter opens it on Keep; ↓ goes to Show in Setup and round', gone && back === 'fft-auto-chip-window' && first === 'fft-auto-keep' && second === 'fft-auto-show' && round === 'fft-auto-keep' && back2 === 'fft-auto-chip-window',
      `after Escape ${back}; Enter ${first}; ↓ ${second}; ↓ ${round}; Escape ${back2}`);

    // Show in Setup: the Window section open and its list focused.
    const toggle = page.locator('[data-testid=fft-setup-toggle-window]');
    if ((await toggle.getAttribute('aria-expanded')) === 'true') await toggle.click();
    await openChip(page, 'window');
    await page.locator('[data-testid=fft-auto-show]').click();
    const focused = await waitFor(page, async () => ((await active(page)) === 'fft-window' ? 'fft-window' : null), 4000);
    check(A, 'Show in Setup opens the Window section and focuses its list (D35: the chip is a pointer)', focused === 'fft-window' && (await toggle.getAttribute('aria-expanded')) === 'true', `focus on ${await active(page)}, section ${await toggle.getAttribute('aria-expanded')}`);

    // Keep: owned, one undo entry, the chip gone, the numbers unchanged for the window.
    const before = await numbers(page);
    const u0 = await undoTitle(page);
    await openChip(page, 'window');
    await page.locator('[data-testid=fft-auto-keep]').click();
    const kept = await idle(page, 30_000, (d) => d.window !== 'auto');
    await page.waitForTimeout(300);
    const after = await numbers(page);
    const u1 = await undoTitle(page);
    const left = await chips(page);
    const list = await page.locator('[data-testid=fft-window]').getAttribute('data-value');
    const diff = changed(before, after);
    const focusAfter = await active(page);
    check(A, 'Keep: the window is the visitor\'s own (Setup holds it), the chip goes, one worded undo entry, the focus on the plot', !!kept && left.ids === '' && list === kept.window && u1 !== u0 && /keep/i.test(u1) && focusAfter === 'fft-canvas',
      `window ${kept && kept.window}, Setup ${list}; chips "${left.ids}"; undo "${u0}" → "${u1}"; focus ${focusAfter}`);
    check(A, 'Keep changes no number: the Results list and the headline strip equal, but for the window\'s name', diff.length === 0 && before.rows.length > 5, diff.join(' | ') || `${before.rows.length} rows and the strip equal`);
    await page.keyboard.press('Control+z');
    const undone = await idle(page, 30_000, (d) => d.window === 'auto');
    const c2 = await chipsWith(page, (x) => x.ids === 'window');
    const u2 = await undoTitle(page);
    await page.keyboard.press('Control+y');
    const redone = await idle(page, 30_000, (d) => d.window !== 'auto');
    const c3 = await chipsWith(page, (x) => x.ids === '');
    check(A, 'Keep is one entry: one Ctrl+Z gives Auto and the chip back, Ctrl+Y keeps it again', !!undone && c2.ids === 'window' && u2 === u0 && !!redone && c3.ids === '', `undo: ${undone && undone.window}, chips "${c2.ids}", "${u2}"; redo: ${redone && redone.window}, chips "${c3.ids}"`);

    // The palette: Back to Auto for the kept window, its undo, then Keep from the palette.
    const backTitle = en['fft.auto.back.window'];
    let titles = (await openPalette(page)) ? await paletteTitles(page) : [];
    await page.keyboard.press('Escape');
    const ranBack = await runPalette(page, backTitle);
    const auto = await idle(page, 30_000, (d) => d.window === 'auto');
    const c4 = await chipsWith(page, (x) => x.ids === 'window');
    const listAuto = await page.locator('[data-testid=fft-window]').getAttribute('data-value');
    check(A, 'the palette lists "Window back to Auto" while the window is kept, and it gives Auto and the chip back', titles.includes(backTitle) && ranBack && !!auto && c4.ids === 'window' && listAuto === 'auto',
      `listed ${titles.includes(backTitle)}, ran ${ranBack}; window ${auto && auto.window}, Setup ${listAuto}, chips "${c4.ids}"`);
    await page.keyboard.press('Control+z');
    const re = await idle(page, 30_000, (d) => d.window !== 'auto');
    const c5 = await chipsWith(page, (x) => x.ids === '');
    check(A, 'Back to Auto is one undo entry: Ctrl+Z keeps the window again and the chip goes', !!re && c5.ids === '', `window ${re && re.window}, chips "${c5.ids}"`);
    await page.keyboard.press('Control+z');
    await idle(page, 30_000, (d) => d.window === 'auto');
    const c6 = await chipsWith(page, (x) => x.ids === 'window');
    const keepTitle = `${en['fft.auto.keep.window']}: ${c6.values.window}`;
    titles = (await openPalette(page)) ? await paletteTitles(page) : [];
    await page.keyboard.press('Escape');
    const ranKeep = await runPalette(page, keepTitle);
    const k2 = await idle(page, 30_000, (d) => d.window !== 'auto');
    const c7 = await chipsWith(page, (x) => x.ids === '');
    check(A, 'the palette lists "Keep the window: …" while it is Auto, with no Back to Auto row, and it keeps the window as the chip does', titles.includes(keepTitle) && !titles.includes(backTitle) && ranKeep && !!k2 && c7.ids === '',
      `listed ${titles.includes(keepTitle)} (back ${titles.includes(backTitle)}), ran ${ranKeep}; window ${k2 && k2.window}, chips "${c7.ids}"`);
    await page.keyboard.press('Control+z');
    await idle(page, 30_000, (d) => d.window === 'auto');
    await chipsWith(page, (x) => x.ids === 'window');

    // The overlays: with cursors A and B the band chips show at the lower left; nothing meets at 1440 and 1024 px.
    const placed = await placeCursors(page);
    for (const w of [1440, 1024]) {
      if (w !== 1440) { await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(800); await idle(page, 30_000); }
      const o = await overlaps(page);
      check(A, `at ${w} px the chips meet neither the band chips, the legend nor the cursors' badges, inside the plot area`, placed && o.mine > 0 && o.band > 0 && o.bad.length === 0,
        `${o.mine} chip(s), ${o.band} band chip(s), legend ${o.legend}, ${o.badges} badge(s); ${o.bad.join('; ') || 'clear'}`);
    }
  } finally {
    await closeArea(`${A}-example`, context, page);
  }
}

/** Files: the rectangular window, Welch on a long WAV, an assumed fs; a kept choice over a switch and a reload. */
async function files(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-files`, { viewport: VIEW, init: [stored('site.theme', 'light')], start: 'none' });
  try {
    const en = words(false);
    const ideal = wavFixture('tone-coh-ideal');
    await page.locator('[data-testid=fft-start-file]').setInputFiles(ideal.file);
    await idle(page, 90_000, (d) => d.active.includes('tone-coh-ideal') && d.start === '0' && !!d.result);
    // Its 2^20 samples get Welch by default, whose segments are not coherent: one FFT of the record, as the visitor would choose.
    const t0 = page.locator('[data-testid=fft-setup-toggle-estimator][aria-expanded=false]');
    if (await t0.count()) await t0.click();
    await pick(page, 'fft-est', 'dft');
    await idle(page, 90_000, (d) => d.estimator === 'dft');
    let c = await chipsWith(page, (x) => norm(x.values.window) === 'Rectangular');
    let m = await openChip(page, 'window');
    check(A, 'tone-coh-ideal.wav (one FFT of the record): the window chip says Rectangular, with the coherent reason', norm(c.values.window) === en['fft.auto.v.rectangular'] && norm(m?.reason).startsWith(norm(head(en['fft.auto.why.coherent']))),
      `chips "${c.ids}" ${c.texts.join(' | ')}; "${norm(m?.reason)}"`);
    await page.locator('[data-testid=fft-auto-keep]').click();
    await idle(page, 30_000, (d) => d.window === 'rectangular');
    await chipsWith(page, (x) => !x.ids.includes('window'));

    // A file without fs: the window stays kept (no window chip), fs 1 MHz assumed.
    await page.locator('[data-testid=fft-file-input]').setInputFiles(npyNoFs());
    const d = await idle(page, 60_000, (s) => s.active.includes('auto-nofs') && !!s.result);
    c = await chipsWith(page, (x) => x.ids === 'fs');
    m = await openChip(page, 'fs');
    const fsWhy = en['fft.auto.why.fsAssumed'].replace('{hz}', '1 MHz');
    check(A, 'a .npy without fs: the fs chip says 1 MHz with the assumption; the kept window stays (no window chip) over the switch', c.ids === 'fs' && norm(c.values.fs) === '1 MHz' && norm(m?.reason) === fsWhy && d && d.window === 'rectangular',
      `chips "${c.ids}" ${c.texts.join(' | ')}; "${norm(m?.reason)}"; window ${d && d.window}`);
    await page.keyboard.press('Escape');

    // A reload: the same.
    await page.waitForTimeout(800);
    await page.reload({ waitUntil: 'load' });
    const r = await idle(page, 60_000, (s) => s.active.includes('auto-nofs') && !!s.result);
    c = await chipsWith(page, (x) => x.ids === 'fs');
    check(A, 'after a reload the window is still kept and the fs chip still shows', !!r && r.window === 'rectangular' && c.ids === 'fs', `window ${r && r.window}; chips "${c.ids}"`);

    // A long WAV: Welch with its segments, once the estimator chosen above is back to Auto (from the palette).
    const estBack = await runPalette(page, en['fft.auto.back.estimator']);
    await idle(page, 60_000);
    const noise = wavFixture('noise-white-1M');
    await page.locator('[data-testid=fft-file-input]').setInputFiles(noise.file);
    const s = await idle(page, 90_000, (x) => x.active.includes('noise-white-1M') && !!x.result);
    c = await chipsWith(page, (x) => x.ids.includes('estimator'));
    m = c.ids.includes('estimator') ? await openChip(page, 'estimator') : null;
    const want = en['fft.auto.v.welch'].replace('{segments}', '31');
    const reason = en['fft.auto.why.welchLong'].replace('{rows}', '1 048 576').replace('{limit}', '65 536');
    check(A, 'after "Estimator back to Auto" from the palette, noise-white-1M.wav (1 048 576 samples): the estimator chip says Welch with 31 segments, and why', estBack && c.ids === 'estimator' && norm(c.values.estimator) === want && norm(m?.reason) === reason && s && s.estimator === 'welch',
      `palette ran ${estBack}; chips "${c.ids}" ${c.texts.join(' | ')}; "${norm(m?.reason)}"; estimator ${s && s.estimator}`);
    await page.keyboard.press('Escape');
  } finally {
    await closeArea(`${A}-files`, context, page);
  }
}

/** Norwegian: the chip's name, the menu's words and the reason; then a 390 px phone shows no chip (X2d-2 folds them). */
async function norwegian(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-nb`, { viewport: { width: 1024, height: 800 }, init: [stored('site.theme', 'dark'), stored('site.lang', 'nb')] });
  try {
    await page.waitForFunction(() => document.documentElement.lang === 'nb', null, { timeout: 10_000 });
    const nb = words(true);
    const c = await chipsWith(page, (x) => x.ids === 'window' && x.texts[0]?.startsWith(nb['fft.auto.name.window']));
    const m = await openChip(page, 'window');
    const why = norm(m?.reason);
    const texts = (m?.items ?? []).map(([, t]) => norm(t));
    check(A, 'Norwegian: the chip "Vindu …", the reason, "Behold …" and "Vis i oppsettet"', c.texts[0]?.startsWith(nb['fft.auto.name.window']) && (why.startsWith(norm(head(nb['fft.auto.why.kaiser']))) || why.startsWith(norm(head(nb['fft.auto.why.coherent'])))) &&
      texts[0]?.startsWith(head(nb['fft.auto.keepPick'])) && texts.includes(nb['fft.auto.showSetup']), `${c.texts.join(' | ')}; "${why}"; ${texts.join(' | ')}`);
    const bad = m ? await axeBad(page) : 'no menu';
    check(A, 'axe with the chip menu open (Norwegian, dark, 1024 px): no serious or critical violation', bad === '', bad || 'none');
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => document.querySelector('[data-testid=fft-shell]')?.dataset.mode === 'phone', null, { timeout: 10_000 });
    await page.waitForTimeout(400);
    const shown = await page.evaluate(() => [...document.querySelectorAll('[data-testid^=fft-auto-chip-]')].filter((e) => e.getBoundingClientRect().width > 0).length);
    check(A, 'on a 390 px phone no chip shows (X2d-2 brings the one folded chip)', shown === 0, `${shown} chip(s) shown`);
  } finally {
    await closeArea(`${A}-nb`, context, page);
  }
}

export async function runAuto(browser, base) {
  await example(browser, base);
  await files(browser, base);
  await norwegian(browser, base);
}
