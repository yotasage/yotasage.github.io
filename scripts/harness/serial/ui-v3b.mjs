// V3b's rows (feedback-2.md "Where it lives", R31, D503, BL626; D590–D594; docs/serial-monitor/notes-V3b.md): area
// `values` (the title bar's Captures view on the lab board: the temp capture in its list and the intro with the
// examples; a row opens the builder wide in three columns with several sample lines, the T1 lines giving their value
// and the others "no value"; a step changed in the view shows in Inspector › Capture on the Monitor (one draft); Apply
// is one undo entry; "Used by" links in the list and the builder go to the Monitor and select tile T1; the tab survives
// a reload; Ctrl+F there does nothing) and `phone` (390 px: the list first, the builder after a choice, a way back).

import { record } from './lib.mjs';
import { mirrorOf, openArea, shot, waitFor } from './ui-lib.mjs';

const VIEW = '[data-testid=serial-view-captures]';
const CB = `${VIEW} [data-testid=serial-cb]`;
const SIDE = '[data-testid=serial-capture-builder]';

async function shut(context) {
  await context.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => undefined);
  await context.close();
}

async function openLab(page) {
  if (!(await page.isVisible('[data-testid=serial-start]'))) await page.click('[data-testid=serial-term-close]');
  await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
  await page.click('[data-device=lab-board]');
  await waitFor(page, async () => (await mirrorOf(page, 'dev-lab-board'))?.state === 'open', 8000);
  await waitFor(page, async () => (await captures(page)).length > 0, 8000);
}

const captures = (page) => page.evaluate(() => window.__serial.hub.get().captures.list);
const viewOf = (page) => page.evaluate(() => document.querySelector('[data-testid=serial-shell]')?.dataset.view ?? null);
const selectedTab = (page) => page.evaluate(() => document.querySelector('[data-testid=serial-ws-tabs] [role=tab][aria-selected=true]')?.dataset.testid ?? null);
const tempRow = (page) => page.locator(`${VIEW} [data-testid=serial-capture-row]:has([data-testid=serial-capture-value][data-value="temp"])`);
const toCaptures = async (page) => {
  await page.click('[data-testid=serial-ws-captures]');
  await page.waitForSelector(VIEW, { timeout: 8000 });
};
const firstKind = (page, scope) => page.$eval(`${scope} [data-testid=serial-cb-step] [data-testid=serial-cb-kind]`, (e) => e.value).catch(() => null);
/** The wide builder's listed lines: text, value shown, found, selected. */
const lines = (page) => page.$$eval(`${CB} [data-testid=serial-cb-line]`, (els) => els.map((e) => ({
  text: e.querySelector('span')?.textContent ?? '',
  value: e.querySelector('[data-testid=serial-cb-line-value]')?.textContent ?? '',
  ok: e.hasAttribute('data-ok'),
  sel: e.hasAttribute('data-selected'),
})));

/** Area `values`: the Captures view at 1440 px. */
export async function v3bValues(browser, base, bundle) {
  const G = 'values';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', examples: true });
  try {
    await openLab(page);
    const cap = (await captures(page)).find((c) => c.kind === 'steps' && c.name === 'temp');
    await toCaptures(page);
    const listed = await waitFor(page, async () => (await tempRow(page).count()) === 1, 8000);
    const intro = await waitFor(page, () => page.isVisible(`${VIEW} [data-testid=serial-cb-intro] [data-testid=serial-cb-examples]`).catch(() => false), 8000);
    const tabs = await page.$$eval('[data-testid=serial-ws-tabs] [role=tab]', (els) => els.map((e) => e.textContent).join(' · '));
    record(G, 'V3b: the title bar has Monitor · Captures · Logs · Guide; Captures shows the lab board\'s temp capture in its list and, with none open, what a capture is and the examples',
      !!cap && !!listed && !!intro && tabs === 'Monitor · Captures · Logs · Guide' && (await viewOf(page)) === 'captures', `tabs ${tabs}; temp ${!!cap}; row ${!!listed}; intro ${!!intro}`);

    // a row opens the builder wide: three columns, several lines, the T1 lines giving their value, the others none
    await tempRow(page).locator('[data-testid=serial-capture-open]').click();
    await page.waitForSelector(`${CB}[data-wide][data-capture="${cap?.id}"]`, { timeout: 8000 });
    const ls = await waitFor(page, async () => { const l = await lines(page); return l.length >= 6 && l.some((x) => x.ok) && l.some((x) => !x.ok) ? l : false; }, 10000);
    const l = ls || (await lines(page));
    const t1 = /T1 (-?\d+\.\d\d) C$/;
    const right = l.every((x) => { const m = t1.exec(x.text); return m ? x.ok && x.value === `${m[1]} °C` : !x.ok && x.value === 'no value'; });
    const geo = await page.evaluate((cb) => {
      const r = (s) => document.querySelector(s)?.getBoundingClientRect();
      const list = r('[data-testid=serial-capview-list]');
      const cols = [...document.querySelectorAll(`${cb} > div:last-child > div`)].map((e) => e.getBoundingClientRect());
      return list && cols.length === 2 ? { list: [Math.round(list.left), Math.round(list.right)], mid: [Math.round(cols[0].left), Math.round(cols[0].right)], side: [Math.round(cols[1].left), Math.round(cols[1].right)], top: Math.round(Math.abs(cols[0].top - cols[1].top)) } : null;
    }, CB);
    const rowMarked = await tempRow(page).getAttribute('data-selected');
    const title = await page.textContent(`${VIEW} [data-testid=serial-capview-title]`);
    const sideHas = await page.isVisible(`${VIEW} [data-testid=serial-cb-used-tile]`).catch(() => false);
    const exHas = await page.isVisible(`${CB} [data-testid=serial-cb-examples]`).catch(() => false);
    await shot(page, 'v3b-1440-captures');
    record(G, 'V3b: a row opens the builder wide in three columns (list, steps with several sample lines, value with Used by and the examples), the T1 lines giving their value in °C and the others "no value", one marked as the sample',
      !!ls && right && l.filter((x) => x.sel).length === 1 && !!geo && geo.list[1] <= geo.mid[0] + 1 && geo.mid[1] <= geo.side[0] && geo.top <= 2 && rowMarked === '' && title === 'temp' && sideHas && exHas,
      `${l.length} lines (${l.filter((x) => x.ok).length} found): ${l.slice(-3).map((x) => `${x.text} → ${x.value}`).join(' | ')}; cols ${JSON.stringify(geo)}; row marked ${rowMarked === ''}; title ${title}`);

    // a press on a line that gives nothing makes it the sample
    const miss = l.findIndex((x) => !x.ok);
    if (miss >= 0) await page.click(`${CB} [data-testid=serial-cb-lines] > li:nth-child(${miss + 1}) [data-testid=serial-cb-line]`);
    const picked = await waitFor(page, async () => { const x = await lines(page); const s = x.find((y) => y.sel); return s && !s.ok ? s : false; }, 3000);
    record(G, 'V3b: a press on a line that gives nothing makes it the sample (the steps then show where it fails)', !!picked, picked ? picked.text : 'not picked');

    // one draft: a step changed in the view shows in Inspector › Capture on the Monitor
    await page.selectOption(`${CB} [data-testid=serial-cb-step]:nth-child(1) [data-testid=serial-cb-kind]`, 'after');
    await waitFor(page, async () => (await firstKind(page, CB)) === 'after', 3000);
    await page.click('[data-testid=serial-ws-monitor]');
    if ((await page.getAttribute('[data-testid=serial-toggle-right]', 'aria-pressed')) !== 'true') await page.click('[data-testid=serial-toggle-right]');
    await page.click('[data-testid=serial-rt-capture]').catch(() => undefined);
    const inSide = await waitFor(page, async () => (await firstKind(page, SIDE)) === 'after', 5000);
    // and back: Revert in the Inspector shows in the view
    await page.click(`${SIDE} [data-testid=serial-cb-revert]`);
    await toCaptures(page);
    const back = await waitFor(page, async () => (await firstKind(page, CB)) === 'between', 5000);
    record(G, 'V3b: one draft: a step changed in the Captures view shows in Inspector › Capture on the Monitor, and Revert there shows in the view',
      !!inSide && !!back, `Inspector ${inSide ? 'after' : await firstKind(page, SIDE)}; view after Revert ${back ? 'between' : await firstKind(page, CB)}`);

    // Apply is one undo entry (Ctrl+Z on the Monitor takes it back whole)
    const undoBefore = await page.getAttribute('[data-testid=serial-undo]', 'title').catch(() => null);
    await page.fill(`${CB} [data-testid=serial-cb-unit]`, 'K');
    await page.click(`${CB} [data-testid=serial-cb-apply]`);
    const applied = await waitFor(page, async () => (await captures(page)).find((c) => c.id === cap?.id)?.unit === 'K', 3000);
    const undoAfter = await page.getAttribute('[data-testid=serial-undo]', 'title').catch(() => null);
    await page.click('[data-testid=serial-ws-monitor]');
    await page.focus('[data-testid=serial-scroller]');
    await page.keyboard.press('Control+z');
    const undone = await waitFor(page, async () => (await captures(page)).find((c) => c.id === cap?.id)?.unit === '°C', 3000);
    const undoThen = await page.getAttribute('[data-testid=serial-undo]', 'title').catch(() => null);
    record(G, 'V3b: Apply in the view is one undo entry: "Changed the capture temp", and one Ctrl+Z on the Monitor takes it back',
      !!applied && /Changed the capture temp/.test(undoAfter ?? '') && !!undone && undoThen === undoBefore, `"${undoBefore}" → "${undoAfter}" → "${undoThen}"`);

    // the numbers of a modifier follow Revert and a row taken away (BL629): one scale is applied, then changed
    await toCaptures(page);
    const nums = (n) => page.locator(`${CB} [data-testid=serial-cb-mods] > li:nth-child(${n}) input[type=number]`).evaluateAll((l) => l.map((x) => x.value).join(' '));
    const type = (n, i, v) => page.locator(`${CB} [data-testid=serial-cb-mods] > li:nth-child(${n}) input[type=number]`).nth(i).fill(v);
    await page.selectOption(`${CB} [data-testid=serial-cb-addmod]`, 'scale');
    await type(1, 0, '2');
    await type(1, 2, '10');
    await page.click(`${CB} [data-testid=serial-cb-apply]`);
    await waitFor(page, async () => page.isDisabled(`${CB} [data-testid=serial-cb-revert]`), 3000);
    await type(1, 0, '7.5');
    await type(1, 1, '4');
    await type(1, 2, '');
    const typed = await nums(1);
    await page.click(`${CB} [data-testid=serial-cb-revert]`);
    await waitFor(page, async () => page.isDisabled(`${CB} [data-testid=serial-cb-revert]`), 3000);
    const reverted = await nums(1);
    await page.selectOption(`${CB} [data-testid=serial-cb-addmod]`, 'scale');
    await type(2, 0, '3');
    await page.click(`${CB} [data-testid=serial-cb-mods] > li:nth-child(1) button`);
    await waitFor(page, async () => (await page.locator(`${CB} [data-testid=serial-cb-mods] > li`).count()) === 1, 3000);
    const left = await nums(1);
    record(G, 'V3b: Revert puts the numbers of a modifier back, and a row taken away leaves the other row its own numbers (BL629)',
      typed === '7.5 4 ' && reverted === '2  10' && left === '3  ', `typed "${typed}", after Revert "${reverted}" (2, empty, 10), after the first row went "${left}" (3, empty, empty)`);
    await page.click(`${CB} [data-testid=serial-cb-mods] > li:nth-child(1) button`);
    await page.click(`${CB} [data-testid=serial-cb-apply]`);
    await waitFor(page, async () => page.isDisabled(`${CB} [data-testid=serial-cb-revert]`), 3000);

    // Used by: the list's link and the builder's go to the Monitor and select tile T1
    await toCaptures(page);
    await tempRow(page).locator('[data-testid=serial-capture-use][data-kind=tile]').click();
    const fromList = await waitFor(page, async () => (await viewOf(page)) === 'monitor' && (await page.evaluate(() => window.__serialValues.api.selected)) === 't1' && (await page.isVisible('[data-testid=serial-tile-inspector]')), 5000);
    await page.evaluate(() => window.__serialValues.api.select(null));
    await toCaptures(page);
    await page.click(`${CB} [data-testid=serial-cb-used-tile]`);
    const fromBuilder = await waitFor(page, async () => (await viewOf(page)) === 'monitor' && (await page.evaluate(() => window.__serialValues.api.selected)) === 't1', 5000);
    record(G, 'V3b: "Used by" in the list and in the builder go to the Monitor and select tile T1 (D347)', !!fromList && !!fromBuilder, `list ${!!fromList}; builder ${!!fromBuilder}`);

    // the tab survives a reload
    await toCaptures(page);
    await page.waitForTimeout(400);
    await page.reload();
    const kept = await waitFor(page, async () => (await selectedTab(page)) === 'serial-ws-captures' && (await page.isVisible(VIEW)), 15000);
    record(G, 'V3b: the Captures tab survives a reload', !!kept, `${await selectedTab(page)}, view ${await viewOf(page)}`);

    // Ctrl+F on the Captures view does nothing (D349)
    await page.click(`${VIEW} [data-testid=serial-capview-count]`);
    await page.keyboard.press('Control+f');
    await page.waitForTimeout(400);
    const find = await page.$('[data-testid=serial-find]');
    record(G, 'V3b: Ctrl+F on the Captures view opens no find bar and keeps the view (D349)', !find && (await viewOf(page)) === 'captures', `find bar ${!!find}; view ${await viewOf(page)}`);
  } finally {
    await shut(context);
  }
}

/** Area `phone`: at 390 px the list first, the builder after a choice, a way back. */
export async function v3bPhone(browser, base, bundle) {
  const G = 'phone';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', examples: true, viewport: { width: 390, height: 844 } });
  try {
    await openLab(page);
    await toCaptures(page);
    const vis = (sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none'; }, sel);
    await waitFor(page, async () => (await tempRow(page).count()) === 1, 8000);
    const first = { list: await vis('[data-testid=serial-capview-list]'), main: await vis('[data-testid=serial-capview-main]') };
    await tempRow(page).locator('[data-testid=serial-capture-open]').click();
    const opened = await waitFor(page, async () => (await vis('[data-testid=serial-capview-main]')) && !(await vis('[data-testid=serial-capview-list]')) && (await page.locator(`${CB} [data-testid=serial-cb-line]`).count()) > 0, 8000);
    const fit = await page.evaluate(() => {
      const v = document.querySelector('[data-testid=serial-view-captures]');
      const els = [...v.querySelectorAll('button, input, select, [data-testid=serial-cb-line]')].filter((e) => e.getClientRects().length);
      const out = els.filter((e) => e.getBoundingClientRect().right > 391);
      const main = v.querySelector('[data-testid=serial-capview-main]');
      // the widest box inside the builder, to tell what pushes it out
      const wide = [...main.querySelectorAll('*')].reduce((w, e) => (e.getBoundingClientRect().width > (w?.getBoundingClientRect().width ?? 0) + 1 ? e : w), null);
      const who = (e) => e && `${e.tagName.toLowerCase()}${e.dataset.testid ? `[${e.dataset.testid}]` : ''}.${String(e.className).slice(0, 30)} ${Math.round(e.getBoundingClientRect().width)}`;
      return { over: Math.max(v.scrollWidth - v.clientWidth, main.scrollWidth - main.clientWidth), out: out.length, first: out.slice(0, 3).map(who), wide: who(wide), focus: document.activeElement?.dataset.testid ?? null };
    });
    await shot(page, 'v3b-390-builder');
    await page.click('[data-testid=serial-capview-back]');
    const backed = await waitFor(page, async () => (await vis('[data-testid=serial-capview-list]')) && !(await vis('[data-testid=serial-capview-main]')), 3000);
    record(G, 'V3b: 390 px: the Captures view shows the list first, the builder after a choice (within the width), and a way back',
      first.list && !first.main && !!opened && fit.over <= 1 && fit.out === 0 && fit.focus === 'serial-capview-title' && !!backed, `first ${JSON.stringify(first)}; opened ${!!opened}; ${JSON.stringify(fit)}; back ${!!backed}`);
  } finally {
    await shut(context);
  }
}
