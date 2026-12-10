// Area `auto` of `npm run ui` (X2d-1, docs/fft/notes-X2d-1.md): the automatic choices as chips at the plot's lower
// right (components/Fft/AutoChips.tsx on lib/fft/autoChoices.ts). Each chip on its record: the example's Auto window
// (its value the Setup list's "Auto (…)"), Welch on a long WAV (noise-white-1M.wav: 31 segments), the rectangular
// window on tone-coh-ideal.wav (with one FFT of the record: under Welch its segments are not coherent), 1 MHz on a .npy without fs; the reason in the menu; Keep (the pick owned, one undo
// entry, the chip gone, the Results and the strip unchanged but for the window's name); Back to Auto from the palette
// and its undo; a kept choice remembered over a dataset switch and a reload; the palette's Keep and Back to Auto rows;
// the menu's keys (Enter, arrows, Escape giving the focus back to the chip) and Show in Setup (the field focused in its
// opened section); the chips clear of the band chips, the legend and the cursors' badges at 1440 and 1024 px; the
// Norwegian words; axe on an open chip menu. X2d-2 (notes-X2d-2.md): the Auto marks under the window, the estimator,
// fs and N in Setup (the reason, Keep and Back to Auto, one undo entry each, the Results unchanged by Keep, axe with a
// mark's menu open); on a 390 px phone one "Auto · n" chip whose menu lists the choices (English and Norwegian, 40 px
// targets, nothing sideways, Keep from it, axe with it open).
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
    // X2d-2: the phone's one chip is hidden above the phone layout (the row shows instead).
    const phoneShown = await page.evaluate(() => !!document.querySelector('[data-testid=fft-auto-phone]')?.getClientRects().length);
    check(A, 'the example: one chip, the Auto window, its value the Setup list\'s "Auto (…)"; no "Auto · n" chip above the phone layout', c.ids === 'window' && !!v && listText.includes(v) && !phoneShown,
      `chips "${c.ids}" ${c.texts.join(' | ')}; Setup shows "${listText}"; phone chip shown ${phoneShown}`);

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

/** Norwegian: the chip's name, the menu's words and the reason; then at 390 px the one "Auto · 1" chip with its menu (X2d-2). */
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
    await phoneChip(page, nb, 'Norwegian, dark');
    const bad2 = await axeBad(page);
    check(A, 'axe on the phone with the "Auto · 1" chip\'s choice menu open (Norwegian, dark, 390 px): no serious or critical violation', bad2 === '', bad2 || 'none');
  } finally {
    await closeArea(`${A}-nb`, context, page);
  }
}

/** X2d-2: in the page, the phone chip's targets under 40 px, the page's width and the open menu's sides. */
const phoneBoxes = () => {
  const vis = [...document.querySelectorAll('[data-testid=fft-auto] button')].filter((b) => b.getClientRects().length);
  const small = vis.map((b) => [b.dataset.testid || b.textContent.trim(), b.getBoundingClientRect()]).filter(([, r]) => r.width < 39.5 || r.height < 39.5).map(([n, r]) => `${n} ${r.width.toFixed(0)}×${r.height.toFixed(0)}`);
  const m = document.querySelector('[data-testid=fft-auto-menu]')?.getBoundingClientRect();
  return { small, page: document.documentElement.scrollWidth, left: m ? Math.round(m.left) : null, right: m ? Math.round(m.right) : null };
};
const fits = (b) => b.small.length === 0 && b.page <= 390 && b.left !== null && b.left >= 0 && b.right <= 390;

/**
 * X2d-2: at 390 px the plot shows one "Auto · n" chip (the row hidden); its menu lists every choice as the chips (their
 * test ids), a choice opens its menu (`menuOf`): 40 px targets, nothing sideways. Leaves the choice's menu open.
 */
async function phoneChip(page, w, what) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => document.querySelector('[data-testid=fft-shell]')?.dataset.mode === 'phone', null, { timeout: 10_000 });
  const chip = page.locator('[data-testid=fft-auto-phone]');
  await chip.waitFor({ timeout: 10_000 }).catch(() => {});
  const text = norm(await chip.textContent({ timeout: 2000 }).catch(() => ''));
  const row = await page.evaluate(() => [...document.querySelectorAll('[data-testid=fft-auto] > div:not([role]) > [data-testid^=fft-auto-chip-]')].filter((e) => e.getClientRects().length).length);
  await chip.click();
  const list = await waitFor(page, async () => { const m = await menu(page); return m?.id === 'all' ? m : null; }, 5000);
  const b1 = await page.evaluate(phoneBoxes);
  await page.locator('[data-testid=fft-auto-menu][data-id=all] [data-testid=fft-auto-chip-window]').click();
  const m = await waitFor(page, async () => { const x = await menu(page); return x?.id === 'window' ? x : null; }, 5000);
  const b2 = await page.evaluate(phoneBoxes);
  const want = w['fft.auto.phone'].replace('{count}', '1');
  const items = (m?.items ?? []).map(([id]) => id).join(' ');
  check(A, `on a 390 px phone (${what}): one "${want}" chip instead of the row; its menu lists the window as the chip "${w['fft.auto.name.window']} …", which opens the window's menu (reason, Keep, Show in Setup); every target 40 px, nothing sideways`,
    text === want && row === 0 && !!list && list.items.length === 1 && list.items[0][0] === 'fft-auto-chip-window' && norm(list.items[0][1]).startsWith(w['fft.auto.name.window']) && !!m && items === 'fft-auto-keep fft-auto-show' && fits(b1) && fits(b2),
    `chip "${text}", ${row} row chip(s); list ${list ? list.items.map(([, t]) => norm(t)).join(' | ') : 'none'}; menu ${m ? `"${norm(m.head)}" ${m.items.map(([, t]) => norm(t)).join(' | ')}` : 'none'}; list ${JSON.stringify(b1)}; menu ${JSON.stringify(b2)}`);
  return m;
}

/** In the page: field `id`'s Auto mark (its state "auto" or "own" and its words), or null. */
const markOf = (page, id) => page.evaluate((i) => {
  const b = document.querySelector(`[data-testid=fft-auto-mark-${i}]`);
  return b ? { state: b.dataset.state, text: (b.firstChild?.textContent ?? '').trim() } : null;
}, id);
/** In the page: field `id`'s open mark menu: its head, reason and items, or null. */
const markMenu = (page, id) => page.evaluate((i) => {
  const m = document.querySelector(`[data-testid=fft-auto-mark-menu][data-id=${i}]`);
  return m ? { head: m.firstElementChild?.textContent ?? '', reason: m.querySelector('[data-testid=fft-auto-reason]')?.textContent ?? '', items: [...m.querySelectorAll('[role=menuitem]')].map((b) => [b.dataset.testid, b.textContent]) } : null;
}, id);
async function openMark(page, id) {
  if (!(await markMenu(page, id))) await page.locator(`[data-testid=fft-auto-mark-${id}]`).click();
  return waitFor(page, () => markMenu(page, id), 5000);
}
const markIs = (page, id, state) => waitFor(page, async () => { const m = await markOf(page, id); return m?.state === state ? m : null; }, 20_000);

/**
 * X2d-2: the Auto marks under the window, the estimator, fs and N on the example at 1440 px: "Auto" with the reason and
 * Keep; Keep (one entry, "Own", the focus on the mark, no number changed); Back to Auto from the "Own" mark (one entry);
 * one Ctrl+Z each. Then the phone's chip in English with its Keep.
 */
async function marks(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-marks`, { viewport: VIEW, init: [stored('site.theme', 'light')] });
  try {
    const en = words(false);
    await chipsWith(page, (x) => x.ids === 'window');
    for (const b of await page.locator('[data-testid^=fft-setup-toggle-][aria-expanded=false]').all()) await b.click();
    const reasons = { window: [en['fft.auto.why.kaiser'], en['fft.auto.why.coherent']], estimator: [en['fft.auto.why.dftShort']], fs: [en['fft.auto.why.example']], n: [en['fft.auto.why.nRows']] };
    for (const id of ['window', 'estimator', 'fs', 'n']) {
      const name = en[`fft.auto.name.${id}`];
      const mk = await markIs(page, id, 'auto');
      const m = await openMark(page, id);
      const why = norm(m?.reason);
      const ids = (m?.items ?? []).map(([x]) => x).join(' ');
      check(A, `the ${id} mark: "Auto" under the field; its menu "${name}: …, picked by Auto", the reason and Keep with the pick (no Back to Auto while it is Auto)`,
        !!mk && mk.text === en['fft.auto.mark'] && !!m && norm(m.head).startsWith(`${name}:`) && reasons[id].some((r) => why.startsWith(norm(head(r)))) && ids === 'fft-auto-keep' && norm(m.items[0][1]).startsWith(head(en['fft.auto.keepPick'])),
        `mark ${JSON.stringify(mk)}; ${m ? `"${norm(m.head)}"; "${why}"; ${m.items.map(([, t]) => t).join(' | ')}` : 'no menu'}`);
      if (id === 'window') {
        const bad = m ? await axeBad(page) : 'no menu';
        check(A, 'axe with the window mark\'s menu open (1440 px): no serious or critical violation', bad === '', bad || 'none');
      }
      // Keep: the pick the visitor's own, one entry, the numbers unchanged.
      const before = await numbers(page);
      const u0 = await undoTitle(page);
      await page.locator('[data-testid=fft-auto-mark-menu] [data-testid=fft-auto-keep]').click();
      const own = await markIs(page, id, 'own');
      await idle(page, 30_000);
      await page.waitForTimeout(300);
      const after = await numbers(page);
      const u1 = await undoTitle(page);
      const diff = changed(before, after);
      const focus = await active(page);
      check(A, `the ${id} mark's Keep: the mark says "Own", one worded undo entry, the focus stays on the mark, the Results and the strip unchanged (but for the window's name)`,
        !!own && own.text === en['fft.auto.markOwn'] && u1 !== u0 && /keep/i.test(u1) && focus === `fft-auto-mark-${id}` && diff.length === 0 && before.rows.length > 5,
        `mark ${JSON.stringify(own)}; undo "${u0}" → "${u1}"; focus ${focus}; ${diff.join(' | ') || `${before.rows.length} rows and the strip equal`}`);
      // Back to Auto from the "Own" mark.
      const m2 = await openMark(page, id);
      const ids2 = (m2?.items ?? []).map(([x]) => x).join(' ');
      await page.locator('[data-testid=fft-auto-mark-menu] [data-testid=fft-auto-back]').click();
      const back = await markIs(page, id, 'auto');
      await idle(page, 30_000);
      const u2 = await undoTitle(page);
      check(A, `the ${id} mark's Back to Auto: while "Own" its menu is "${en['fft.auto.headOwn'].replace('{name}', name)}" with "${en[`fft.auto.back.${id}`]}" only; it gives "Auto" back in one worded undo entry`,
        !!m2 && norm(m2.head) === en['fft.auto.headOwn'].replace('{name}', name) && ids2 === 'fft-auto-back' && norm(m2.items[0][1]) === en[`fft.auto.back.${id}`] && !!back && u2 !== u1 && /auto/i.test(u2),
        `${m2 ? `"${norm(m2.head)}"; "${norm(m2.reason)}"; ${m2.items.map(([, t]) => t).join(' | ')}` : 'no menu'}; mark ${JSON.stringify(back)}; undo "${u1}" → "${u2}"`);
      // One entry each: Ctrl+Z gives "Own" back, again "Auto" and the undo title before Keep.
      await page.keyboard.press('Control+z');
      const z1 = await markIs(page, id, 'own');
      await idle(page, 30_000);
      await page.keyboard.press('Control+z');
      const z2 = await markIs(page, id, 'auto');
      await idle(page, 30_000);
      const u3 = await undoTitle(page);
      check(A, `the ${id} mark's Keep and Back to Auto are one undo entry each: Ctrl+Z gives "Own", Ctrl+Z again "Auto" and the undo as before Keep`, !!z1 && !!z2 && u3 === u0, `after one ${JSON.stringify(z1)}, two ${JSON.stringify(z2)}; undo "${u3}" (before Keep "${u0}")`);
    }

    // The phone in English: the one chip, its menu, Keep from it.
    const m = await phoneChip(page, en, 'English, light');
    if (m) await page.locator('[data-testid=fft-auto-menu] [data-testid=fft-auto-keep]').click();
    const kept = await idle(page, 30_000, (d) => d.window !== 'auto');
    const gone = await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid=fft-auto-phone]')), 5000);
    const u = await undoTitle(page);
    check(A, 'Keep from the phone\'s chip menu (390 px): the window is the visitor\'s own, one worded undo entry, the chip goes (no automatic choice left)', !!m && !!kept && !!gone && /keep/i.test(u), `window ${kept && kept.window}; chip gone ${!!gone}; undo "${u}"`);
  } finally {
    await closeArea(`${A}-marks`, context, page);
  }
}

export async function runAuto(browser, base) {
  await example(browser, base);
  await marks(browser, base);
  await files(browser, base);
  await norwegian(browser, base);
}
