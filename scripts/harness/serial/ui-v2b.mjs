// V2b's rows (feedback-2.md "The model": Used by; D570–D576; docs/serial-monitor/notes-V2b.md): area `values` (the lab
// board shows a Captures section with temp's capture in words, its live reading and "Used by" tile T1 and logger
// temperature, whose links select the tile and open the logger; Inspector › Tile's capture link and "+" call
// openCapture; deleting the capture asks, names the tile and the logger, removes the tile, and Ctrl+Z puts all back; the
// section folds and its fold survives a reload; every example device opens with captures made of steps) and `phone`
// (390 px: the section is in the Loggers sheet, not in the Ports sheet). W1 (R35, D652): the Monitor's section is
// compact (names only), so the rows' words, readings, links, pin and delete are checked in the Captures view's list
// (the same CaptureRows), and the Monitor's compact row for opening its capture.

import { record } from './lib.mjs';
import { mirrorOf, openArea, shot, waitFor } from './ui-lib.mjs';

const ROW = '[data-testid=serial-capture-row]';
const VIEW = '[data-testid=serial-view-captures]';
/** The Captures view (its full rows); from there "Used by" links go back to the Monitor. */
async function toView(page) {
  if (!(await page.isVisible(VIEW))) await page.click('[data-testid=serial-ws-captures]');
  await page.waitForSelector(`${VIEW} ${ROW}`, { timeout: 8000 });
}
async function toMonitor(page) {
  if (await page.isVisible(VIEW)) await page.click('[data-testid=serial-ws-monitor]');
  await waitFor(page, async () => !(await page.isVisible(VIEW)), 5000);
}

async function shut(context) {
  await context.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => undefined);
  await context.close();
}

async function openDevice(page, id) {
  if (!(await page.isVisible('[data-testid=serial-start]'))) await page.click('[data-testid=serial-start-button]');
  await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
  await page.click(`[data-device=${id}]`);
  await waitFor(page, async () => (await mirrorOf(page, `dev-${id}`))?.state === 'open', 8000);
}

const hubParts = (page) => page.evaluate(() => {
  const s = window.__serial.hub.get();
  return { captures: s.captures.list, loggers: s.loggers.list, tiles: s.tiles.list };
});
const rowOf = (page, value) => page.locator(`${VIEW} ${ROW}:has([data-testid=serial-capture-value][data-value="${value}"])`);
const rowInfo = (page, value) => page.evaluate((v) => {
  const li = [...document.querySelectorAll('[data-testid=serial-view-captures] [data-testid=serial-capture-row]')].find((r) => r.querySelector(`[data-testid=serial-capture-value][data-value="${v}"]`));
  if (!li) return null;
  const val = li.querySelector(`[data-testid=serial-capture-value][data-value="${v}"]`);
  return {
    id: li.getAttribute('data-id'),
    kind: li.getAttribute('data-kind'),
    text: li.querySelector('[data-testid=serial-capture-text]')?.textContent ?? '',
    reading: val.querySelector('[data-testid=serial-capture-reading]')?.textContent ?? '',
    unit: val.textContent ?? '',
    used: li.querySelector('[data-testid=serial-capture-usedby]')?.textContent ?? '',
    links: [...li.querySelectorAll('[data-testid=serial-capture-use]')].map((a) => `${a.getAttribute('data-kind')}:${a.textContent}`),
  };
}, value);
const opened = (page) => page.evaluate(() => window.__serialCaptureOpened);
const rightTab = (page) => page.evaluate(() => document.querySelector('[data-testid=serial-right-tabs]')?.getAttribute('data-tab') ?? null);

/** Area `values`: the Captures section on the lab board and every example. */
export async function v2bValues(browser, base, bundle) {
  const G = 'values';
  {
    const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', examples: true });
    try {
      await openDevice(page, 'lab-board');
      await waitFor(page, async () => (await page.locator(ROW).count()) > 0, 8000);
      // the section sits between Ports and Loggers
      const order = await page.evaluate(() => {
        const col = document.querySelector('[data-testid=serial-captures]')?.parentElement;
        return col ? [...col.children].map((e) => e.getAttribute('data-testid') ?? e.tagName.toLowerCase()) : [];
      });
      await toView(page);
      const live = await waitFor(page, async () => {
        const r = await rowInfo(page, 'temp');
        return r && /^-?\d+(\.\d+)?$/.test(r.reading) ? r : null;
      }, 8000);
      const r = live ?? (await rowInfo(page, 'temp'));
      await shot(page, 'v2b-captures');
      record(G, 'V2b: the lab board shows a Captures section between Ports and Loggers with temp\'s capture in words (no regex), its live reading in °C and "Used by: tile T1 (SCOM1), logger temperature"',
        !!live && r.kind === 'steps' && !r.text.startsWith('/') && /T1/.test(r.text) && /°C/.test(r.unit)
          && order.indexOf('serial-captures') > order.indexOf('serial-ports') && order.indexOf('serial-captures') < order.indexOf('serial-loggers')
          && /^Used by:/.test(r.used) && r.links.some((x) => /^tile:tile T1 \(SCOM1\)/.test(x)) && r.links.includes('logger:logger temperature'),
        `${JSON.stringify(r)}; order ${order.join(' ')}`);

      // the links: the tile in Inspector › Tile, the logger in its editor
      await rowOf(page, 'temp').locator('[data-testid=serial-capture-use][data-kind=tile]').click();
      const tileShown = await waitFor(page, async () => (await page.isVisible('[data-testid=serial-tile-inspector]')) && (await page.evaluate(() => window.__serialValues.api.selected)) === 't1', 5000);
      await toView(page);
      await rowOf(page, 'temp').locator('[data-testid=serial-capture-use][data-kind=logger]').click();
      const lid = (await hubParts(page)).loggers.find((e) => e.spec.name === 'temperature')?.id;
      const loggerShown = await waitFor(page, async () => (await page.isVisible('[data-testid=serial-logger-editor]'))
        && (await page.getAttribute(`[data-testid=serial-logger-row][data-id="${lid}"]`, 'data-selected')) === '', 5000);
      const edName = lid;
      record(G, 'V2b: "Used by" links select the tile T1 in Inspector › Tile and open the logger temperature\'s editor',
        !!tileShown && !!loggerShown, `tile ${!!tileShown}, logger ${!!loggerShown} (${edName})`);

      // Inspector › Tile's "Comes from" names the capture as a link to it; "+" asks for a new capture
      await toView(page);
      await rowOf(page, 'temp').locator('[data-testid=serial-capture-use][data-kind=tile]').click();
      await page.waitForSelector('[data-testid=serial-ti-capture]', { timeout: 5000 });
      await page.evaluate(() => { window.__serialCaptureOpened = 'none'; });
      await page.click('[data-testid=serial-ti-capture]');
      const fromTile = await waitFor(page, async () => (await opened(page)) === r.id || (await rightTab(page)) === 'capture', 3000);
      const via = await opened(page);
      await page.evaluate(() => { window.__serialCaptureOpened = 'none'; });
      await page.click('[data-testid=serial-capture-new]');
      const fresh = await waitFor(page, async () => (await opened(page)) === null || (await rightTab(page)) === 'capture', 3000);
      await page.evaluate(() => { window.__serialCaptureOpened = 'none'; });
      // the Monitor's compact row (W1): its name opens the capture
      await page.click(`[data-testid=serial-captures] ${ROW}[data-id="${r.id}"] [data-testid=serial-capture-open]`);
      const fromRow = await waitFor(page, async () => (await opened(page)) === r.id || (await rightTab(page)) === 'capture', 3000);
      record(G, 'V2b: Inspector › Tile\'s "Comes from" links to the capture, a row opens its capture and "+" a new one (openCapture)',
        !!fromTile && !!fresh && !!fromRow, `tile link → ${via}; + ${!!fresh}; row ${!!fromRow}`);

      // delete: a question names the tile and the logger; one undo entry puts all back
      const before = await hubParts(page);
      const tid = before.tiles.find((x) => x.kind === 'value' && x.value === 'temp')?.id;
      await toView(page);
      await rowOf(page, 'temp').locator('[data-testid=serial-capture-delete]').click();
      await page.waitForSelector('[data-testid=serial-capture-remove-dialog][open]', { timeout: 3000 });
      const DLG = '[data-testid=serial-capture-remove-dialog][open]';
      const text = await page.textContent(`${DLG} [data-testid=serial-capture-remove-text]`);
      const title = await page.textContent(`${DLG} h2`);
      await page.click(`${DLG} [data-testid=serial-capture-remove-go]`);
      const after = await waitFor(page, async () => {
        const p = await hubParts(page);
        return p.captures.some((c) => c.id === r.id) ? null : p;
      }, 3000);
      const waits = await waitFor(page, async () => {
        const row = page.locator('[data-testid=serial-logger-row]').filter({ hasText: 'temperature' });
        const s = await row.locator('[data-testid=serial-logger-state]').textContent().catch(() => '');
        return /Not started: no value temp/.test(s ?? '') ? s : null;
      }, 3000);
      record(G, 'V2b: deleting temp\'s capture asks first, naming tile T1 (SCOM1) and logger temperature, and says loggers that pick nothing else wait',
        /Delete the capture temp\?/.test(title ?? '') && /Tile T1 \(SCOM1\) and logger temperature use its values/.test(text ?? '') && /Not started/.test(text ?? ''),
        `"${title}" "${text}"`);
      record(G, 'V2b: the delete removes the capture and the tile T1; the logger temperature says "Not started: no value temp in the captures"',
        !!after && !after.tiles.some((x) => x.id === tid) && !!waits && after.loggers.length === before.loggers.length, `${after ? `${after.captures.length} captures, tiles ${after.tiles.map((x) => x.id)}` : 'not deleted'}; "${waits}"`);
      await toMonitor(page);
      await page.locator('[data-testid=serial-scroller]').focus();
      await page.keyboard.press('Control+z');
      const back = await waitFor(page, async () => {
        const p = await hubParts(page);
        return JSON.stringify(p) === JSON.stringify(before) ? p : null;
      }, 3000);
      await toView(page);
      const backRow = await waitFor(page, async () => (await rowInfo(page, 'temp'))?.links.length === 2, 3000);
      record(G, 'V2b: one Ctrl+Z puts the capture, the tile T1 and the logger\'s picks all back', !!back && !!backRow, back ? 'all back' : JSON.stringify(await hubParts(page)).slice(0, 300));

      // the pin: a tile of the port shown and the value, one undo entry each way
      const pin = rowOf(page, 'temp').locator('[data-testid=serial-capture-pin]');
      const pressed0 = await pin.getAttribute('aria-pressed');
      await pin.click();
      const unpinned = await waitFor(page, async () => !(await hubParts(page)).tiles.some((x) => x.kind === 'value' && x.value === 'temp'), 3000);
      await pin.click();
      const repinned = await waitFor(page, async () => (await hubParts(page)).tiles.some((x) => x.kind === 'value' && x.value === 'temp' && x.port === 'device:lab-board'), 3000);
      const label = await page.evaluate(() => window.__serialReading.history.undoLabel);
      record(G, 'V2b: a value\'s pin takes its tile of the port shown off the strip and makes it again, each one undo entry',
        pressed0 === 'true' && !!unpinned && !!repinned && /^Pinned temp$/.test(label ?? ''), `pressed ${pressed0}, off ${!!unpinned}, on ${!!repinned}, "${label}"`);

      // the fold: folded it shows the count; it survives a reload
      await toMonitor(page);
      await page.click('[data-testid=serial-captures-fold]');
      const folded = await waitFor(page, async () => (await page.locator(ROW).count()) === 0 && /^1 capture$/.test((await page.textContent('[data-testid=serial-captures-count]').catch(() => '')) ?? ''), 3000);
      await page.reload();
      await page.waitForSelector('[data-testid=serial-captures]', { timeout: 15000 });
      const kept = await waitFor(page, async () => (await page.getAttribute('[data-testid=serial-captures]', 'data-folded')) === '' && (await page.getAttribute('[data-testid=serial-captures-fold]', 'aria-expanded')) === 'false', 5000);
      await page.click('[data-testid=serial-captures-fold]');
      const unfolded = await waitFor(page, async () => (await page.locator(ROW).count()) === 1, 5000);
      record(G, 'V2b: the Captures section folds to its header with "1 capture", stays folded after a reload and unfolds again', !!folded && !!kept && !!unfolded, `folded ${!!folded}, after reload ${!!kept}, unfolded ${!!unfolded}`);
    } finally {
      await shut(context);
    }
  }

  // --- every example device opens with captures made of steps -------------------------------------------------------
  {
    const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', examples: true });
    try {
      for (const d of ['lab-board', 'weather-station', 'gps-receiver', 'flaky-sensor']) await openDevice(page, d);
      const want = ['temp', 'temp_2', 'hum', 'press', 'lat', 'ns', 'lon', 'ew', 'fix', 'sats'];
      const rows = await waitFor(page, async () => ((await page.locator(ROW).count()) === want.length ? page.locator(ROW).count() : null), 8000);
      const p = await hubParts(page);
      await toView(page);
      await waitFor(page, async () => (await page.locator(`${VIEW} ${ROW}`).count()) === want.length, 8000);
      const infos = [];
      for (const v of want) infos.push(await rowInfo(page, v));
      const weather = p.loggers.filter((e) => e.spec.name.startsWith('weather'));
      record(G, 'V2b: the lab board, weather station, GPS receiver and flaky sensor open with captures made of steps (no regex shown for temp, hum, press or the GPS fields); the flaky sensor shares the weather station\'s',
        !!rows && p.captures.length === want.length && p.captures.every((c) => c.kind === 'steps') && infos.every((x) => x && x.kind === 'steps' && !x.text.startsWith('/'))
          && weather.length === 2 && weather.every((e) => JSON.stringify(e.values) === '["temp_2","hum","press"]' && e.headers?.temp_2 === 'temp'),
        `${p.captures.map((c) => `${c.kind}:${c.name ?? '?'}`).join(' ')}; texts ${infos.map((x) => x?.text.slice(0, 24)).join(' | ')}`);
    } finally {
      await shut(context);
    }
  }
}

/** Area `phone`: at 390 px the Captures section is in the Loggers sheet, above the loggers, and not in the Ports sheet. */
export async function v2bPhone(browser, base, bundle) {
  const G = 'phone';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', examples: true, viewport: { width: 390, height: 844 } });
  try {
    await openDevice(page, 'lab-board');
    await waitFor(page, async () => (await hubParts(page)).captures.length > 0, 8000);
    const vis = (sel) => page.evaluate((s) => {
      const e = document.querySelector(`#serial-left-pane ${s}`);
      return !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
    }, sel);
    await page.click('[data-testid=serial-nav-loggers]');
    await waitFor(page, async () => (await page.evaluate(() => document.querySelector('[data-testid=serial-shell]').dataset.sheet)) === 'left', 3000);
    const inLoggers = await waitFor(page, async () => (await vis('[data-testid=serial-captures]')) && (await vis(ROW)), 4000);
    const above = await page.evaluate(() => {
      const a = document.querySelector('#serial-left-pane [data-testid=serial-captures]')?.getBoundingClientRect();
      const b = document.querySelector('#serial-left-pane [data-testid=serial-loggers]')?.getBoundingClientRect();
      return !!a && !!b && a.bottom <= b.top + 1 && a.right <= 391;
    });
    await shot(page, 'v2b-phone-loggers');
    await page.click('[data-testid=serial-sheet-close-left]');
    await page.click('[data-testid=serial-nav-ports]');
    await waitFor(page, async () => (await page.evaluate(() => document.querySelector('[data-testid=serial-shell]').dataset.sheet)) === 'left', 3000);
    const inPorts = await vis('[data-testid=serial-captures]');
    record(G, 'V2b: 390 px: the Captures section with its rows is in the Loggers sheet above the loggers, within the width, and not in the Ports sheet',
      !!inLoggers && above && !inPorts, `loggers sheet ${!!inLoggers}, above ${above}, ports sheet ${inPorts}`);
  } finally {
    await shut(context);
  }
}
