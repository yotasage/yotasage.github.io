// Step E7 of docs/inl-dnl/milestones-7.md: area `shots`' sheets of the Export tab (phase 10, R28), called by areaShots
// after the W6 sheets (or alone with `npm run ui -- --area shots --e7`). With the owner's A0/B0 paired (the example when
// absent), in Light, Dark and High Contrast at 1440×900, 1024×768 and 390×844, in English and Norwegian (18 contexts):
// three figures added (the pair's INL from the Analyser, its DNL, the first log's histogram), then the views
//   figures  the whole tab with the Figures list, the preview and the Figure tab (a phone: the screen at the top);
//   figure, look, files  each settings tab (a desktop: the settings panel cropped at 1:1; a phone: scrolled to it);
//   code     the preview's Python view (a desktop: the stage cropped);
//   wait     Save all ▾ ZIP of PNG and JPG at 1200 dpi while it runs (its step, bar, time left and Cancel), then Cancel;
//   gone     the pair's INL after log A was removed in the Analyser ("its source is gone").
// Each view is measured with ui-shots-w6.mjs' `measure`: no sideways overflow, the view's state reached; text cut in
// its box and text over text are printed as NOTEs and counted on the sheet. Sheets out/v6b-sheet-<n>.png from 33: per
// desktop width and language the whole tab (3 themes), the settings tabs (3 × 3) and code, wait, gone (3 × 3); per
// language the phone's figures, Figure, Look and Files (4 × 3), then code, wait, gone (3 × 3).
import { openAs, openPair, settle, sheet } from './ui-shots.mjs';
import { left, measure } from './ui-shots-w6.mjs';
import { toAnalyser } from './ui-exports.mjs';
import { openAdd, openExport } from './ui-exporttab.mjs';
import { setFormats, waitDrawn } from './ui-exporttab-c.mjs';

const THEMES = ['light', 'dark', 'hc'];
const LANGS = ['en', 'nb'];
const SIZES = [{ w: 1440, h: 900 }, { w: 1024, h: 768 }, { w: 390, h: 844 }];
const THEME_NAME = { light: 'Light', dark: 'Dark', hc: 'High Contrast' };
const SETTINGS = [['figure', 'Figure tab'], ['look', 'Look tab'], ['files', 'Files tab']];
const STATES = [['code', 'Python view'], ['wait', 'a save under way'], ['gone', 'source gone']];
const MAX = 1400;
const MARK = 'data-e7-crop';

/** Marks the element `sel` finds (or its parent) for `measure`. */
const mark = (page, sel, parent = false) =>
  page.evaluate(({ sel, parent, MARK }) => {
    for (const e of document.querySelectorAll(`[${MARK}]`)) e.removeAttribute(MARK);
    let e = document.querySelector(sel);
    if (e && parent) e = e.parentElement;
    e?.setAttribute(MARK, '');
    e?.scrollIntoView({ block: 'start' });
    return !!e;
  }, { sel, parent, MARK });

/** One view: checks, NOTEs and the PNG (a desktop: `crop` or the screen; a phone: the screen scrolled to `sel`). */
async function snap(h, page, label, { sel = null, parent = false, phone, whole = false, clip = null }) {
  const { ok } = h;
  if (sel) await mark(page, sel, parent);
  await settle(page, 400);
  const m = await measure(page, sel ? `[${MARK}]` : '[data-testid=inl-export-view]');
  ok(m.sw <= m.vw, `E7 ${label}: nothing overflows sideways`, `${m.sw} of ${m.vw}`);
  if (m.cut.length) console.log(`NOTE E7 ${label}: text wider than its box: ${m.cut.join('; ')}`);
  if (m.over.length) console.log(`NOTE E7 ${label}: text over text: ${m.over.join('; ')}`);
  const box = phone || whole ? null : clip ?? m.crop;
  const png = box ? await page.screenshot({ clip: box }) : await page.screenshot();
  const facts = `${box ? `${box.width}×${box.height}` : 'screen'}${m.cut.length ? `, ${m.cut.length} cut` : ''}${m.over.length ? `, ${m.over.length} over` : ''}`;
  return { png, label, facts, w: box ? box.width : m.vw, h: box ? box.height : page.viewportSize().height };
}

/** Adds kind `kind` of source `key` when it is offered. */
async function add(page, key, kind) {
  await openAdd(page, key).catch(() => {});
  const b = page.locator(`[data-testid=inl-xt-kind][data-kind="${kind}"]:not(:disabled)`);
  if (await b.count()) await b.first().click();
  else await page.keyboard.press('Escape');
  await waitDrawn(page, 30000);
}

/** Every scroller above the tab's toolbar back at its top (a phone's settings scroll the page). */
const top = (page) =>
  page.evaluate(() => {
    for (let a = document.querySelector('[data-testid=inl-xt-toolbar]'); a; a = a.parentElement) a.scrollTop = 0;
    document.scrollingElement.scrollTop = 0;
  });

const pane = (page, k) =>
  page.click(`[data-testid=inl-xt-tab-${k}]`).then(() => page.waitForSelector(`[data-testid=inl-xt-right][data-pane=${k}]`, { timeout: 6000 })).then(() => true, () => false);

export async function e7Shots(browser, base, h, files, src) {
  const { ok } = h;
  console.log("\n=== area shots: E7, the Export tab");
  const got = {};
  const put = (k, s) => s && (got[k] ??= []).push(s);
  for (const size of SIZES) {
    const phone = size.w < 600;
    for (const lang of LANGS) {
      for (const theme of THEMES) {
        const o = await openAs(h, browser, base, size, theme, lang);
        const p = o.page;
        await openPair(h, p, files);
        const label = `${THEME_NAME[theme]} ${size.w} ${lang.toUpperCase()}`;
        const at = (v) => `${size.w}-${lang}-${v}`;
        await openExport(p);
        await p.evaluate(() => (document.querySelector('[data-testid=inl-xt-add-shown]') ?? document.querySelector('[data-testid=inl-xt-empty-shown]'))?.click());
        await waitDrawn(p, 30000);
        const keys = await (async () => {
          await openAdd(p, null);
          await p.click('[data-testid=inl-xt-add-source]');
          const k = await p.evaluate(() => [...document.querySelectorAll('[data-testid=inl-xt-add-source-list] [role=option]')].map((e) => e.dataset.value));
          await p.keyboard.press('Escape');
          await p.keyboard.press('Escape');
          return k;
        })().catch(() => []);
        await add(p, 'dac:pair', 'dnl');
        const logKey = keys.find((k) => k.startsWith('dac:') && k !== 'dac:pair');
        if (logKey) await add(p, logKey, 'hist');
        const rows = await p.locator('[data-testid=inl-xt-row]').count();
        ok(rows === 3, `E7 ${label}: three figures in the list`, `${rows}`);
        await p.click('[data-testid=inl-xt-row] [data-testid=inl-xt-name]');
        await waitDrawn(p, 30000);
        ok(await pane(p, 'figure'), `E7 ${label}: the Figure tab shows`);
        await top(p);
        put(at('figures'), await snap(h, p, `${label} Export tab`, { phone, whole: true }));
        for (const [k, what] of SETTINGS) {
          ok(await pane(p, k), `E7 ${label}: the ${what} shows`);
          put(at(k), await snap(h, p, `${label} ${what}`, { sel: '[data-testid=inl-xt-right]', phone }));
        }
        await pane(p, 'figure');
        // The preview's Python view.
        await top(p);
        await p.click('[data-testid=inl-xt-mode]');
        await p.click('[data-testid=inl-xt-mode-python]');
        const code = await p.waitForFunction(() => document.querySelector('[data-testid=inl-xt-code]')?.dataset.state === 'text', null, { timeout: 60000, polling: 50 }).then(() => true, () => false);
        ok(code, `E7 ${label}: the Python view shows the script`);
        put(at('code'), await snap(h, p, `${label} Python view`, { sel: '[data-testid=inl-xt-code]', parent: true, phone }));
        await p.click('[data-testid=inl-xt-mode]');
        await p.click('[data-testid=inl-xt-mode-figure]');
        await waitDrawn(p, 30000);
        // A wait: PNG and JPG at 1200 dpi of three figures, caught while it runs, then cancelled.
        await setFormats(p, ['png', 'jpg']);
        await p.locator('[data-testid=inl-xt-x-dpi]').fill('1200');
        await p.locator('[data-testid=inl-xt-x-dpi]').press('Enter');
        await top(p);
        await p.click('[data-testid=inl-xt-save-all]');
        await p.click('[data-testid=inl-xt-save-zip]');
        const busy = await p.waitForSelector('[data-testid=inl-xt-cancel]', { timeout: 20000 }).then(() => true, () => false);
        if (busy) await p.waitForFunction(() => /\d/.test(document.querySelector('[data-testid=inl-xt-wait-left]')?.textContent ?? ''), null, { timeout: 8000 }).catch(() => {});
        ok(busy, `E7 ${label}: a long save shows Cancel`);
        const clip = phone
          ? null
          : await p.evaluate(() => {
              const a = document.querySelector('[data-testid=inl-xt-toolbar]')?.getBoundingClientRect();
              const b = document.querySelector('[data-testid=inl-xt-out]')?.getBoundingClientRect();
              if (!a || !b) return null;
              const y = Math.max(0, Math.floor(a.top) - 2);
              return { x: 0, y, width: innerWidth, height: Math.ceil(Math.max(a.bottom, b.bottom)) + 8 - y };
            });
        put(at('wait'), await snap(h, p, `${label} a save under way`, { phone, clip, whole: !clip && !phone }));
        await p.click('[data-testid=inl-xt-cancel]').catch(() => {});
        await p.waitForFunction(() => document.querySelector('[data-testid=inl-xt-out]')?.dataset.out === 'cancelled', null, { timeout: 30000 }).catch(() => {});
        // Gone: log A removed in the Analyser, the pair's INL chosen again.
        await toAnalyser(p);
        await left(p, phone, 'data');
        await p.evaluate(() => document.querySelector('[data-testid=inl-log-remove]')?.click());
        await p.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length < 2, null, { timeout: 8000 }).catch(() => {});
        if (phone) await p.keyboard.press('Escape');
        await openExport(p);
        await p.click('[data-testid=inl-xt-row] [data-testid=inl-xt-name]');
        const gone = await p.waitForFunction(() => document.querySelector('[data-testid=inl-xt-preview]')?.dataset.state === 'miss', null, { timeout: 15000 }).then(() => true, () => false);
        ok(gone, `E7 ${label}: the pair's figure says its source is gone`);
        put(at('gone'), await snap(h, p, `${label} source gone`, { sel: '[data-testid=inl-xt-preview]', parent: true, phone }));
        ok(o.errors.length === 0, `E7 ${label}: no page errors`, o.errors.join(' | '));
        await o.context.close();
      }
    }
  }
  let n = 32;
  const rows = (w, lang, views) => THEMES.flatMap((_, ti) => views.map(([v]) => got[`${w}-${lang}-${v}`]?.[ti]).filter(Boolean));
  for (const s of SIZES.filter((q) => q.w >= 600)) {
    for (const lang of LANGS) {
      const L = `${src}, ${s.w}×${s.h} ${lang.toUpperCase()}`;
      await sheet(browser, h, ++n, `E7 the Export tab (Figures, preview, Figure tab), ${L}`, rows(s.w, lang, [['figures']]), 1, MAX);
      await sheet(browser, h, ++n, `E7 the Export tab's settings (Figure, Look, Files), ${L}`, rows(s.w, lang, SETTINGS), 3, MAX);
      await sheet(browser, h, ++n, `E7 the Export tab's Python view, a save under way, a figure whose source is gone, ${L}`, rows(s.w, lang, STATES), 3, 2400);
    }
  }
  for (const lang of LANGS) {
    await sheet(browser, h, ++n, `E7 phone 390×844: the Export tab, Figure, Look and Files, ${src} ${lang.toUpperCase()}`, rows(390, lang, [['figures'], ...SETTINGS]), 4, MAX);
    await sheet(browser, h, ++n, `E7 phone 390×844: Python view, a save under way, source gone, ${src} ${lang.toUpperCase()}`, rows(390, lang, STATES), 3, MAX);
  }
}
