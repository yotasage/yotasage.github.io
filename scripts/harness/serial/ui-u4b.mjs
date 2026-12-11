// U4b's rows (the owner's R18 and R20's words, BL607; docs/serial-monitor/notes-U4b.md): area `guide` (the Guide tab in
// English and Norwegian: every section of R18 with its heading, every contents link landing on its section without
// touching the address, the pausing table, the key table and its key map, every control the Guide names found on the
// page, 390 px with the contents folded, shots at 1440 and 390 px in Light, Dark and High Contrast), `values` (a tile's
// title and Inspector › Tile name its logger and column; Edit the logger opens Inspector › Logger with the Tile tab still
// offered, BL607; a click on the selected tile brings its tab forward, a second closes it, D487) and `loggers` (New
// logger with a tile selected keeps the Tile tab; Cancel brings it back).

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { record } from './lib.mjs';
import { mirrorOf, openArea, SHOTS, waitFor } from './ui-lib.mjs';

const LAB = 'dev-lab-board';
// V6a (D630): the chapter Captures, tiles and logs took the place of Tiles and their loggers, before Logging
const IDS = ['first', 'ports', 'captures', 'logging', 'reading', 'sessions', 'keys', 'signals'];
const HEADS = {
  en: ['The first minute', 'Ports', 'Captures, tiles and logs', 'Logging', 'Reading tools', 'Sessions and links', 'Keys', 'Pausing and signals'],
  nb: ['Det første minuttet', 'Porter', 'Fangster, fliser og logger', 'Logging', 'Leseverktøy', 'Økter og lenker', 'Taster', 'Pause og signaler'],
};
const TILE = '[data-testid=serial-tile][data-kind=value]';

async function shut(context) {
  await context.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => undefined);
  await context.close();
}

/** A shot at most 1000 px wide (the left part of a wide page, where the Guide's text is). */
async function shotW(page, name) {
  mkdirSync(SHOTS, { recursive: true });
  const { width, height } = page.viewportSize();
  await page.screenshot({ path: join(SHOTS, `${name}.png`), clip: { x: 0, y: 0, width: Math.min(width, 1000), height } });
}

async function openLab(page) {
  await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
  await page.click('[data-device=lab-board]');
  await waitFor(page, async () => (await mirrorOf(page, LAB))?.state === 'open', 8000);
}

async function toGuide(page) {
  await page.click('[data-testid=serial-ws-guide]');
  await page.waitForSelector('[data-testid=serial-view-guide] [data-testid=serial-guide-section][data-section=signals]', { timeout: 15000 });
}

const headings = (page) => page.$$eval('[data-testid=serial-guide-section]', (ss) => ss.map((s) => ({ id: s.dataset.section, h: s.querySelector('h3')?.textContent ?? '' })));

/** Clicks every contents link (opening the fold first where it is folded): the heading has the focus, lies at the top
 * of the view (or the view is scrolled to its end), and the address is unchanged. */
async function tocLands(page) {
  const ids = await page.$$eval('[data-testid=serial-guide-toc-link]', (as) => as.map((a) => a.dataset.target));
  const href0 = await page.evaluate(() => location.href);
  const y0 = await page.evaluate(() => Math.round(window.scrollY));
  const bad = [];
  let folded = 0;
  for (const id of ids) {
    if (await page.isVisible('[data-testid=serial-guide-toc-btn]')) {
      if ((await page.getAttribute('[data-testid=serial-guide-toc]', 'data-open')) === null) {
        folded++;
        await page.click('[data-testid=serial-guide-toc-btn]');
      }
    }
    await page.click(`[data-testid=serial-guide-toc-link][data-target=${id}]`);
    await page.waitForTimeout(80);
    const r = await page.evaluate((x) => {
      const v = document.querySelector('[data-testid=serial-view-guide]');
      const h = document.getElementById(`serial-guide-${x}-h`);
      const vr = v.getBoundingClientRect();
      const hr = h.getBoundingClientRect();
      return {
        focus: document.activeElement === h,
        off: Math.round(hr.top - vr.top),
        inView: hr.top >= vr.top - 1 && hr.bottom <= vr.bottom + 1,
        atEnd: v.scrollTop + v.clientHeight >= v.scrollHeight - 2,
        href: location.href,
        y: Math.round(window.scrollY),
        open: document.querySelector('[data-testid=serial-guide-toc]')?.hasAttribute('data-open') ?? null,
      };
    }, id);
    if (!(r.focus && r.inView && (r.off <= 40 || r.atEnd) && r.href === href0 && r.y === y0)) bad.push(`${id}: ${JSON.stringify(r)}`);
  }
  return { n: ids.length, bad, folded };
}

/** Area `guide`. */
export async function u4bGuide(browser, base, bundle) {
  const G = 'guide';
  // --- English, 1440 px, with the lab board's example open (its logger and tile) --------------------------------------
  {
    const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', examples: true });
    try {
      await openLab(page);
      await page.waitForSelector(TILE, { timeout: 10000 });
      await toGuide(page);
      const hs = await headings(page);
      record(G, 'U4b: the Guide has every section of R18 in its order, with its heading (English)',
        hs.map((x) => x.id).join() === IDS.join() && hs.every((x, i) => x.h === HEADS.en[i]), hs.map((x) => `${x.id}="${x.h}"`).join(' '));
      const toc = await page.evaluate(() => ({ shown: !!document.querySelector('[data-testid=serial-guide-toc-list], #serial-guide-toc-list')?.getClientRects().length, btn: !!document.querySelector('[data-testid=serial-guide-toc-btn]')?.getClientRects().length }));
      const lands = await tocLands(page);
      record(G, 'U4b: 1440 px: the contents list is shown beside the text, and each of its links lands on its section (the heading at the top with the focus; the address and the page’s own scroll unchanged)',
        toc.shown && !toc.btn && lands.n === IDS.length && lands.bad.length === 0, `list shown ${toc.shown}, fold button ${toc.btn}; ${lands.n} links; ${lands.bad.join(' | ') || 'all land'}`);

      // the pausing table (R20): Freeze, a logger's Stop, the port's Pause, Close, DTR and RTS, and their words below
      const sig = await page.evaluate(() => {
        const t = document.querySelector('[data-testid=serial-guide-signals]');
        const rows = [...(t?.querySelectorAll('tbody tr') ?? [])].map((r) => `${r.dataset.row}:${[...r.querySelectorAll('td')].map((c) => c.dataset.v).join('')}`);
        const sec = document.querySelector('[data-section=signals]');
        const ctl = [...(sec?.querySelectorAll('li [data-control]') ?? [])].map((b) => b.dataset.control);
        return { rows, ctl };
      });
      const wantCtl = ['serial-freeze', 'serial-logger-stop', 'serial-row-pause', 'serial-port-close', 'serial-row-dtr', 'serial-row-rts'];
      record(G, 'U4b: "Pausing and signals" tells Freeze, a logger\'s Stop, the port\'s Pause, Close, DTR and RTS apart (a table of what goes on meanwhile, then a line each)',
        sig.rows.join() === 'freeze:yyyn,stop:yynn,pause:ynnn,close:nnnm,dtr:yyym,rts:yyym' && wantCtl.every((c) => sig.ctl.includes(c)), `rows ${sig.rows.join(' ')}; controls named ${sig.ctl.join(' ')}`);

      // the key table is the key map's own (KEY_TABLE), and its button opens the key map
      const keyRows = await page.$$eval('[data-testid=serial-guide-keys] dt', (d) => d.length);
      await page.click('[data-testid=serial-guide-keymap]');
      const mapOpen = await waitFor(page, () => page.isVisible('[data-testid=serial-keys]'), 4000);
      const mapRows = mapOpen ? await page.$$eval('[data-testid=serial-keys] [data-key-id]', (d) => d.length) : -1;
      await page.click('[data-testid=serial-keys-close]').catch(() => undefined);
      const mapClosed = await waitFor(page, async () => !(await page.isVisible('[data-testid=serial-keys]')), 3000);
      record(G, 'U4b: the Keys section lists the key map\'s table (the same rows) and "Open the key map" opens it',
        keyRows > 30 && keyRows === mapRows && !!mapOpen && !!mapClosed, `${keyRows} rows in the Guide, ${mapRows} in the key map; opens ${!!mapOpen}, closes ${!!mapClosed}`);
      await page.evaluate(() => document.querySelector('[data-testid=serial-view-guide]').scrollTo(0, 0));
      await shotW(page, 'u4b-guide-1440');

      // every control the Guide names is on the page: the Monitor with the example, a tile selected, its logger opened
      const controls = await page.$$eval('[data-testid=serial-view-guide] [data-control]', (b) => [...new Set(b.map((x) => x.dataset.control))]);
      await page.click('[data-testid=serial-ws-monitor]');
      await waitFor(page, () => page.isVisible('[data-testid=serial-macro-add]'), 6000);
      const found = new Set();
      const look = async () => {
        for (const id of await page.evaluate((ids) => ids.filter((x) => !!document.querySelector(`[data-testid=${x}]`)), controls)) found.add(id);
      };
      await look();
      await page.click(TILE);
      await page.waitForSelector('[data-testid=serial-tile-inspector]', { timeout: 5000 }).catch(() => undefined);
      await look();
      // V3a (D584): "Edit the capture" opens the capture builder; the logger editor is opened from its logger
      await page.click('[data-testid=serial-ti-logger]').catch(() => undefined);
      await page.waitForSelector('[data-testid=serial-capture-builder]', { timeout: 5000 }).catch(() => undefined);
      await look();
      await page.evaluate(() => { const a = window.__serialLoggers.api; a.edit(a.list[0].id); });
      await page.waitForSelector('[data-testid=serial-logger-editor]', { timeout: 5000 }).catch(() => undefined);
      await look();
      const missing = controls.filter((c) => !found.has(c));
      record(G, 'U4b: every control the Guide names exists on the page (the Monitor with the lab board example, its tile and its logger opened)',
        controls.length >= 25 && missing.length === 0, `${controls.length} controls named, ${found.size} found${missing.length ? `; missing ${missing.join(' ')}` : ''}`);
    } finally {
      await shut(context);
    }
  }

  // --- Norwegian, 1440 px ---------------------------------------------------------------------------------------------
  {
    const { context, page } = await openArea(browser, base, G, { bundle, lang: 'nb' });
    try {
      await page.waitForSelector('[data-testid=serial-shell]', { timeout: 15000 });
      await toGuide(page);
      const ok = await waitFor(page, async () => (await headings(page))[0]?.h === HEADS.nb[0], 5000);
      const hs = await headings(page);
      const lands = await tocLands(page);
      const left = await page.evaluate(() => /serialGuide\./.test(document.querySelector('[data-testid=serial-view-guide]')?.textContent ?? ''));
      record(G, 'U4b: the Guide in Norwegian: every section with its heading, each contents link lands on its section, no word left as its key',
        !!ok && hs.map((x) => x.id).join() === IDS.join() && hs.every((x, i) => x.h === HEADS.nb[i]) && lands.n === IDS.length && lands.bad.length === 0 && !left,
        `${hs.map((x) => `${x.id}="${x.h}"`).join(' ')}; ${lands.n} links, ${lands.bad.join(' | ') || 'all land'}; keys left ${left}`);
    } finally {
      await shut(context);
    }
  }

  // --- 390 px: the contents folded, Light, Dark and High Contrast -------------------------------------------------------
  {
    const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', viewport: { width: 390, height: 844 } });
    try {
      await page.waitForSelector('[data-testid=serial-shell]', { timeout: 15000 });
      await toGuide(page);
      const fold = await page.evaluate(() => {
        const list = document.getElementById('serial-guide-toc-list');
        const btn = document.querySelector('[data-testid=serial-guide-toc-btn]');
        return { list: !!list?.getClientRects().length, btn: !!btn?.getClientRects().length, h: btn ? Math.round(btn.getBoundingClientRect().height) : 0, expanded: btn?.getAttribute('aria-expanded') };
      });
      const lands = await tocLands(page);
      const fit = await page.evaluate(() => {
        const v = document.querySelector('[data-testid=serial-view-guide]');
        const over = [...v.querySelectorAll('p, li, table, figure, h3, dl')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).length;
        return { sw: v.scrollWidth, cw: v.clientWidth, doc: document.documentElement.scrollWidth, over };
      });
      record(G, 'U4b: 390 px: the contents list is folded under a 40 px "Contents" button; each link opens from it, lands on its section (only the Guide scrolls) and folds the list again; nothing runs past the width',
        !fold.list && fold.btn && fold.h >= 40 && fold.expanded === 'false' && lands.n === IDS.length && lands.folded === IDS.length && lands.bad.length === 0 && fit.sw <= fit.cw + 1 && fit.doc <= 391 && fit.over === 0,
        `list shown ${fold.list}, button ${fold.btn} (${fold.h} px, expanded ${fold.expanded}); ${lands.n} links, opened from the fold ${lands.folded} times; ${lands.bad.join(' | ') || 'all land'}; view ${fit.sw}/${fit.cw} px, page ${fit.doc} px, ${fit.over} parts past the edge`);
      await page.evaluate(() => document.querySelector('[data-testid=serial-view-guide]').scrollTo(0, 0));
      await shotW(page, 'u4b-guide-390-light');
      for (const th of ['dark', 'hc']) {
        await page.click(`[data-testid=serial-theme-${th}]`).catch(() => undefined);
        await page.waitForTimeout(250);
        await shotW(page, `u4b-guide-390-${th}`);
      }
      // the pausing table in High Contrast, scrolled into view
      await page.evaluate(() => document.querySelector('[data-section=signals]')?.scrollIntoView());
      await page.waitForTimeout(100);
      await shotW(page, 'u4b-guide-390-hc-signals');
      await page.click('[data-testid=serial-theme-light]').catch(() => undefined);
    } finally {
      await shut(context);
    }
  }
}

/** The right sidebar's tabs (as ui-u1b.mjs's `tabsOf`): the tabs shown, the selected one and the part mounted. */
const tabsOf = (page) => page.evaluate(() => {
  const tabs = [...document.querySelectorAll('#serial-right-pane [role=tab]')].filter((e) => e.getClientRects().length > 0);
  const id = (e) => e?.dataset.testid?.replace('serial-rt-', '') ?? null;
  const pane = document.getElementById('serial-right-pane');
  const parts = ['serial-inspector', 'serial-logger-editor', 'serial-tile-inspector', 'serial-capture-builder', 'serial-rules', 'serial-macro-editor'];
  return { tabs: tabs.map(id), selected: id(tabs.find((e) => e.getAttribute('aria-selected') === 'true')), part: parts.find((p) => !!pane?.querySelector(`[data-testid=${p}]`)) ?? null };
});
const until = (page, fn, ms = 4000) => waitFor(page, async () => { const x = await tabsOf(page); return fn(x) ? x : false; }, ms);
const brief = (x) => (x ? `${x.selected} of [${x.tabs.join(',')}] (${x.part})` : 'not reached');

/** Area `values`: a tile names its logger and column (R18, D485); Edit the logger keeps the Tile tab (BL607, D486). */
export async function u4bValues(browser, base, bundle) {
  const G = 'values';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', examples: true });
  try {
    await openLab(page);
    await page.waitForSelector(TILE, { timeout: 10000 });
    const title = (await page.getAttribute(TILE, 'title')) ?? '';
    record(G, 'U4b, V2a: a tile\'s title (on hover) names its value and port', /^T1: temp on Lab board/.test(title), `"${title}"`);

    await page.click(TILE);
    const a = await until(page, (x) => x.selected === 'tile' && x.part === 'serial-tile-inspector');
    const ins = await page.evaluate(() => {
      const el = document.querySelector('[data-testid=serial-tile-inspector]');
      const first = el?.querySelector('section');
      const from = el?.querySelector('[data-testid=serial-ti-from]');
      return { first: first?.dataset.testid ?? null, text: from?.textContent ?? '', port: from?.dataset.port, value: from?.dataset.value, edit: el?.querySelector('[data-testid=serial-ti-logger]')?.textContent ?? null };
    });
    record(G, 'U4b, V2a: Inspector › Tile names the port, the value and its capture first (Comes from), with "Edit the capture"',
      !!a && ins.first === 'serial-ti-source' && /^temp on Lab board/.test(ins.text) && /capture/.test(ins.text) && ins.port === 'device:lab-board' && ins.value === 'temp' && ins.edit === 'Edit the capture',
      `${brief(a)}; first section ${ins.first}; "${ins.text}"; button "${ins.edit}"`);

    await page.click('[data-testid=serial-ti-logger]');
    const b = await until(page, (x) => x.selected === 'capture' && x.part === 'serial-capture-builder' && x.tabs.includes('tile'), 8000);
    const name = b ? await page.inputValue('[data-testid=serial-cb-name]').catch(() => null) : null;
    await page.click('[data-testid=serial-rt-tile]');
    const c = await until(page, (x) => x.selected === 'tile' && x.part === 'serial-tile-inspector' && x.tabs.includes('capture'));
    await page.click('[data-testid=serial-rt-capture]');
    const d = await until(page, (x) => x.selected === 'capture' && x.part === 'serial-capture-builder' && x.tabs.includes('tile'));
    const name2 = d ? await page.inputValue('[data-testid=serial-cb-name]').catch(() => null) : null;
    record(G, 'U4b (BL607), V3a: "Edit the capture" opens Inspector › Capture on the tile\'s value\'s capture with the Tile tab still offered; each tab is one click from the other and keeps its content',
      !!b && name === 'temp' && !!c && !!d && name2 === 'temp', `after Edit: ${brief(b)}, value "${name}"; Tile: ${brief(c)}; Capture again: ${brief(d)}, "${name2}"`);

    // D487: with another tab shown (V3a: the Capture tab "Edit the capture" opened), a click on the selected tile
    // brings its tab forward; a second click closes it
    await page.click(TILE);
    const e = await until(page, (x) => x.selected === 'tile' && x.tabs.includes('capture'));
    await page.click(TILE);
    const f = await until(page, (x) => !x.tabs.includes('tile') && x.tabs.includes('capture') && x.selected === 'capture');
    const pressed = await page.getAttribute(TILE, 'aria-pressed');
    record(G, 'U4b: a click on the selected tile while another tab shows brings the Tile tab forward; a click while it shows closes it (the capture builder stays)',
      !!e && !!f && pressed === 'false', `first click: ${brief(e)}; second: ${brief(f)}; tile pressed ${pressed}`);
  } finally {
    await shut(context);
  }
}

/** Area `loggers`: New logger with a tile selected keeps the Tile tab; Cancel brings it back (BL607). */
export async function u4bLoggers(browser, base, bundle) {
  const G = 'loggers';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', examples: true });
  try {
    await openLab(page);
    await page.waitForSelector(TILE, { timeout: 10000 });
    await page.click(TILE);
    const a = await until(page, (x) => x.selected === 'tile');
    await page.click('[data-testid=serial-logger-new]');
    const b = await until(page, (x) => x.selected === 'logger' && x.part === 'serial-logger-editor' && x.tabs.includes('tile'));
    const cancel = (await page.locator('[data-testid=serial-le-cancel]').count()) ? 'serial-le-cancel' : 'serial-le-close';
    await page.click(`[data-testid=${cancel}]`);
    const c = await until(page, (x) => !x.tabs.includes('logger') && x.selected === 'tile' && x.part === 'serial-tile-inspector');
    record(G, 'U4b (BL607): New logger with a tile selected opens Inspector › Logger beside the Tile tab; closing the new logger shows the tile again',
      !!a && !!b && !!c, `tile: ${brief(a)}; New logger: ${brief(b)}; after ${cancel}: ${brief(c)}`);
  } finally {
    await shut(context);
  }
}
