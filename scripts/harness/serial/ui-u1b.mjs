// U1b's rows (the owner's feedback R16: the right sidebar's tabs; docs/serial-monitor/notes-U1b.md), each in the area
// it belongs to and called at the end of that area's run: `loggers` (the tabs appear only with content, opening a
// logger selects Logger with Port one click away, the fallback when the editor closes, the logger is deleted or the
// port is closed, a shot at 1440 px), `keys` (arrows, Home, End and one Tab stop in the tab list, Escape closes the
// shown part, the tab kept across a reload and a closed Colours not brought back) and `phone` (390 px: the tabs in the
// Inspector sheet's head, 40 px targets, a tab press shows its part, a shot).

import { record } from './lib.mjs';
import { mirrorOf, openArea, shot, SHOTS, waitFor } from './ui-lib.mjs';
import { join } from 'node:path';

const LAB = 'dev-lab-board';
async function shut(context) {
  await context.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => undefined);
  await context.close();
}

async function openLab(page) {
  await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
  await page.click('[data-device=lab-board]');
  await waitFor(page, async () => (await mirrorOf(page, LAB))?.state === 'open', 8000);
  await waitFor(page, async () => ((await mirrorOf(page, LAB))?.size ?? 0) > 5, 8000);
}

/** The right sidebar's tabs: their ids in order, the selected one, the focused one, the shown part. */
const tabsOf = (page) => page.evaluate(() => {
  const ids = [...document.querySelectorAll('#serial-right-pane [role=tab]')].filter((e) => e.getClientRects().length > 0);
  const id = (e) => e?.dataset.testid?.replace('serial-rt-', '') ?? null;
  const parts = ['serial-inspector', 'serial-logger-editor', 'serial-tile-inspector', 'serial-rules', 'serial-macro-editor'];
  const pane = document.getElementById('serial-right-pane');
  return {
    tabs: ids.map(id),
    selected: id(ids.find((e) => e.getAttribute('aria-selected') === 'true')),
    stops: ids.filter((e) => e.tabIndex === 0).length,
    focus: document.activeElement?.getAttribute('role') === 'tab' ? id(document.activeElement) : document.activeElement?.dataset?.testid ?? document.activeElement?.tagName ?? null,
    part: parts.find((p) => !!pane?.querySelector(`[data-testid=${p}]`)) ?? null,
    hidden: !pane || pane.hidden,
    kept: (() => { try { return JSON.parse(localStorage.getItem('serial.layout') ?? '{}').rightTab ?? null; } catch { return null; } })(),
  };
});
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const until = (page, fn, ms = 4000) => waitFor(page, async () => { const x = await tabsOf(page); return fn(x) ? x : false; }, ms);

async function showInspector(page) {
  if (await page.locator('[data-testid=serial-insp-show]').count()) await page.click('[data-testid=serial-insp-show]');
}

/** Area `loggers`: the tabs with content only, Logger selected with Port one click away, the fallbacks (D380–D382). */
export async function u1bLoggers(browser, base, bundle) {
  const G = 'loggers';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', examples: true });
  try {
    const none = await tabsOf(page);
    await openLab(page);
    await showInspector(page);
    const port = await until(page, (x) => same(x.tabs, ['port']) && x.part === 'serial-inspector');
    record(G, 'U1b: before a port the right sidebar has no tabs; with the lab board open only Port (the tabs with content only)',
      none.hidden && none.tabs.length === 0 && !!port, `before ${JSON.stringify(none.tabs)} hidden ${none.hidden}; after ${JSON.stringify(port || (await tabsOf(page)))}`);

    await page.locator('[data-testid=serial-logger-edit]').first().click();
    const lg = await until(page, (x) => same(x.tabs, ['port', 'logger']) && x.selected === 'logger' && x.part === 'serial-logger-editor');
    const name = await page.textContent('[data-testid=serial-logger-editor] [class*=title]').catch(() => '');
    await page.click('[data-testid=serial-rt-port]');
    const pt = await until(page, (x) => x.selected === 'port' && x.part === 'serial-inspector' && x.tabs.includes('logger'));
    await page.click('[data-testid=serial-rt-logger]');
    const back = await until(page, (x) => x.selected === 'logger' && x.part === 'serial-logger-editor');
    const name2 = await page.textContent('[data-testid=serial-logger-editor] [class*=title]').catch(() => '');
    record(G, 'U1b: opening a logger from the Loggers list selects Logger; Port is one click away and Logger one click back, the draft kept',
      !!lg && !!pt && !!back && !!name && name === name2, `logger ${JSON.stringify(lg)}; port ${!!pt}; back ${!!back}; "${name}" → "${name2}"`);
    await page.locator('[data-testid=serial-port-row]').first().click();
    const row = await until(page, (x) => x.selected === 'port' && x.part === 'serial-inspector' && same(x.tabs, ['port', 'logger']));
    await page.click('[data-testid=serial-rt-logger]');
    const back2 = await until(page, (x) => x.selected === 'logger' && x.part === 'serial-logger-editor');
    record(G, "U1b: a port row's press selects Port (the port's settings, howto.md); the logger stays one click away", !!row && !!back2, `${JSON.stringify(row || (await tabsOf(page)))}; back ${!!back2}`);

    await page.click('[data-testid=serial-tb-colours]');
    const three = await until(page, (x) => same(x.tabs, ['port', 'logger', 'colours']) && x.selected === 'colours' && x.part === 'serial-rules');
    await page.waitForTimeout(300);
    await shot(page, 'u1b-tabs-1440');
    await page.screenshot({ path: join(SHOTS, 'u1b-tabs-1440-right.png'), clip: { x: 940, y: 0, width: 500, height: 900 } });
    await page.click('[data-testid=serial-rt-logger]');
    await until(page, (x) => x.part === 'serial-logger-editor');
    await page.click('[data-testid=serial-le-close]');
    const fb1 = await until(page, (x) => same(x.tabs, ['port', 'colours']) && x.selected === 'colours' && x.part === 'serial-rules');
    const f1 = (await tabsOf(page)).focus;
    record(G, "U1b: Colours adds its tab and selects it; closing the logger editor falls back to the next tab with content (Colours), the focus on that tab",
      !!three && !!fb1 && f1 === 'colours', `three ${!!three}; after × ${JSON.stringify(fb1 || (await tabsOf(page)))}; focus ${f1}`);

    // deleting the logger that is open in its tab
    await page.locator('[data-testid=serial-logger-edit]').first().click();
    await until(page, (x) => x.selected === 'logger' && x.part === 'serial-logger-editor');
    const id = await page.evaluate(() => {
      const api = window.__serialLoggers.api;
      return api.draft?.entry.id ?? null;
    });
    await page.evaluate((i) => window.__serialLoggers.api.remove(i, true), id);
    const fb2 = await until(page, (x) => same(x.tabs, ['port', 'colours']) && x.selected === 'colours' && x.part === 'serial-rules');
    record(G, 'U1b: deleting the logger open in its tab drops the tab and shows the next one with content', !!id && !!fb2, `id ${id}; ${JSON.stringify(fb2 || (await tabsOf(page)))}`);

    // closing the port open in its tab
    await page.click('[data-testid=serial-rt-port]');
    await until(page, (x) => x.part === 'serial-inspector');
    await page.locator('[data-testid=serial-port-close]').first().click();
    const fb3 = await until(page, (x) => same(x.tabs, ['colours']) && x.selected === 'colours' && x.part === 'serial-rules', 6000);
    record(G, 'U1b: closing the port open in its tab drops Port and shows the next tab with content (Colours)', !!fb3, JSON.stringify(fb3 || (await tabsOf(page))));
  } finally {
    await shut(context);
  }
}

/** Area `keys`: the tab list's keys and its one Tab stop, Escape, the tab kept across a reload (D383, D384). */
export async function u1bKeys(browser, base, bundle) {
  const G = 'keys';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
  try {
    await openLab(page);
    await showInspector(page);
    await page.click('[data-testid=serial-tb-colours]');
    await until(page, (x) => x.part === 'serial-rules');
    await page.click('[data-testid=serial-macro-add]');
    const t0 = await until(page, (x) => same(x.tabs, ['port', 'colours', 'macro']) && x.selected === 'macro' && x.part === 'serial-macro-editor');
    await page.focus('[data-testid=serial-rt-macro]');
    const steps = [];
    for (const [key, want] of [['Home', 'port'], ['ArrowRight', 'colours'], ['End', 'macro'], ['ArrowRight', 'port'], ['ArrowLeft', 'macro']]) {
      await page.keyboard.press(key);
      const x = await until(page, (y) => y.selected === want && y.focus === want, 2000);
      steps.push(`${key}→${x ? want : JSON.stringify(await tabsOf(page))}`);
    }
    const okKeys = steps.every((s) => !s.includes('{'));
    const stops = (await tabsOf(page)).stops;
    await page.keyboard.press('Tab');
    const out = await page.evaluate(() => ({ role: document.activeElement?.getAttribute('role'), inPane: !!document.activeElement?.closest('#serial-right-pane') }));
    record(G, 'U1b: in the right tab list ←, →, Home and End move the choice and the focus (wrapping); one Tab stop, and Tab goes on into the shown part',
      !!t0 && okKeys && stops === 1 && out.role !== 'tab' && out.inPane, `${steps.join(' ')}; ${stops} stop(s); Tab → ${JSON.stringify(out)}`);

    // Escape closes the shown part, as before the tabs (the macro editor), and the next tab with content shows
    await page.focus('[data-testid=serial-rt-macro]');
    await page.keyboard.press('Escape');
    const esc = await until(page, (x) => same(x.tabs, ['port', 'colours']) && x.selected === 'colours' && x.part === 'serial-rules');
    record(G, 'U1b: Escape closes the shown part (the macro) and the nearest tab with content shows (Colours)', !!esc, JSON.stringify(esc || (await tabsOf(page))));

    // the chosen tab is kept across a reload; Colours comes back with it; a closed Colours does not
    const kept = await until(page, (x) => x.kept === 'colours', 2000);
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('[data-testid=serial-shell]', { timeout: 30000 });
    const after = await until(page, (x) => same(x.tabs, ['colours']) && x.selected === 'colours' && x.part === 'serial-rules', 6000);
    await page.click('[data-testid=serial-rules-close]');
    const closed = await until(page, (x) => x.tabs.length === 0 && x.kept === 'port', 3000);
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('[data-testid=serial-shell]', { timeout: 30000 });
    await page.waitForTimeout(800);
    const again = await tabsOf(page);
    record(G, 'U1b: the chosen tab (Colours) is kept in serial.layout across a reload and shows again; once closed it stays closed after the next reload',
      !!kept && !!after && !!closed && again.tabs.length === 0, `kept ${!!kept}; after reload ${JSON.stringify(after || (await tabsOf(page)))}; closed ${JSON.stringify(closed)}; again ${JSON.stringify(again.tabs)}`);
  } finally {
    await shut(context);
  }
}

/** Area `phone`: 390 px, the tabs in the Inspector sheet's head (D386). */
export async function u1bPhone(browser, base, bundle) {
  const G = 'phone';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', viewport: { width: 390, height: 844 } });
  try {
    await openLab(page);
    await page.locator('[data-testid=serial-tb-colours]').scrollIntoViewIfNeeded();
    await page.click('[data-testid=serial-tb-colours]');
    const sheet = await waitFor(page, async () => (await page.getAttribute('[data-testid=serial-shell]', 'data-sheet')) === 'right', 4000);
    const x = await until(page, (y) => same(y.tabs, ['port', 'colours']) && y.selected === 'colours' && y.part === 'serial-rules');
    const head = await page.evaluate(() => {
      const h = document.querySelector('[data-testid=serial-sheet-head-right]');
      const tabs = [...h.querySelectorAll('[role=tab]')].map((e) => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), l: Math.round(r.left), r: Math.round(r.right) }; });
      return { inHead: tabs.length, title: !!h.querySelector('h2'), paneHead: !!document.querySelector('[data-testid=serial-rt-head]'), tabs, sw: document.documentElement.scrollWidth };
    });
    await page.waitForTimeout(400);
    await shot(page, 'u1b-phone-390');
    record(G, "U1b: 390 px: Colours opens the Inspector sheet with the tabs Port · Colours in its head (in the title's place), each a 40 px target within the width",
      !!sheet && !!x && head.inHead === 2 && !head.title && !head.paneHead && head.tabs.every((r) => r.w >= 40 && r.h >= 40 && r.l >= 0 && r.r <= 390) && head.sw <= 390, JSON.stringify(head));
    await page.click('[data-testid=serial-rt-port]');
    const p = await until(page, (y) => y.selected === 'port' && y.part === 'serial-inspector');
    const still = await page.getAttribute('[data-testid=serial-shell]', 'data-sheet');
    record(G, 'U1b: 390 px: a tab press in the sheet shows its part (Port) and the sheet stays open', !!p && still === 'right', `${JSON.stringify(p || (await tabsOf(page)))}; sheet ${still}`);
  } finally {
    await shut(context);
  }
}
