// W5's rows (feedback-3.md R38–R40; D690–D699; docs/serial-monitor/notes-W5.md). Area `loggers`: a CSV logger's
// "Name in the file" field under its row (labelled, the capture's name as placeholder) sets the header the preview
// shows at once and the file writes; in JSON lines the same field is labelled as the key and the preview's rows use
// it. Area `values`: a double-click on a tile opens Inspector › Tile with the focus in "Name on the tile" (empty,
// the value's name as placeholder); the typed name reaches the strip, is one undo entry, and F2 on the tile reaches the
// field again; the line "A capture belongs to no port…" shows in Inspector › Capture and in the Captures view (with a
// capture open and with none). Area `phone`: at 390 px a double-click on a tile shows the field focused within the width.

import { record } from './lib.mjs';
import { mirrorOf, openArea, shot, waitFor } from './ui-lib.mjs';
import { addCaptures } from './ui-v4.mjs';

const ED = '[data-testid=serial-logger-editor]';
const TEMP = { id: 'w5c', kind: 'steps', steps: [{ kind: 'between', text: 'T1 ', until: ' C' }, { kind: 'read', as: 'number' }], name: 'temp' };
const TILE = { kind: 'value', id: 'w5t', port: 'device:lab-board', portName: 'Lab board', value: 'temp', label: 'temp', unit: '°C', decimals: null, si: null, staleMs: null };
const NO_PORT = /A capture belongs to no port: tiles and loggers each choose their port and pick it by name\./;

async function shut(context) {
  await context.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => undefined);
  await context.close();
}

/** The kept tiles the area starts with, set once per context (the capture is put in the list once the page runs). */
function seedTiles(tiles) {
  try {
    if (sessionStorage.getItem('w5.seeded')) return;
    sessionStorage.setItem('w5.seeded', '1');
    if (tiles) localStorage.setItem('serial.tiles', JSON.stringify({ list: tiles, collapsed: false }));
  } catch {
    // opaque origin
  }
}
const init = (withTile) => ({ content: `(${seedTiles})(${JSON.stringify(withTile ? [TILE] : null)})` });

async function openLab(page) {
  if (!(await page.isVisible('[data-testid=serial-start]'))) await page.click('[data-testid=serial-term-close]');
  await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
  await page.click('[data-device=lab-board]');
  await waitFor(page, async () => (await mirrorOf(page, 'dev-lab-board'))?.state === 'open', 8000);
  await addCaptures(page, [TEMP]);
}

const head = (page) => page.textContent(`${ED} [data-testid=serial-le-head]`).catch(() => '');
const tiles = (page) => page.evaluate(() => window.__serial.hub.get().tiles.list);
const active = (page) => page.evaluate(() => document.activeElement?.dataset?.testid ?? null);

export async function w5Loggers(browser, base, bundle) {
  const G = 'loggers';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', init: init(false) });
  try {
    await openLab(page);
    await waitFor(page, async () => ((await page.evaluate(() => window.__serial.client.mirrors.get('dev-lab-board')?.end ?? 0)) > 4), 10000);
    await page.click('[data-testid=serial-logger-new]');
    await page.waitForSelector(ED, { timeout: 8000 });
    await page.fill('[data-testid=serial-le-name]', 'w5csv');
    await page.selectOption('[data-testid=serial-le-format]', 'csv');
    await page.check('[data-testid=serial-le-value][data-value=temp]');
    const F = `${ED} [data-testid=serial-le-col-header][data-column=temp]`;
    await page.waitForSelector(F, { timeout: 6000 });
    const label = await page.textContent(`${ED} [data-testid=serial-le-names] #serial-le-names-label`);
    const ph = await page.getAttribute(F, 'placeholder');
    const empty = await page.inputValue(F);
    const vis = await page.isVisible(F);
    await page.fill(F, 'temperature');
    const csvHead = await waitFor(page, async () => (/(^|\n)time,temperature(\n|$)/.test((await head(page)) ?? '') ? head(page) : null), 6000);
    const chip = await page.getAttribute(`${ED} [data-testid=serial-le-col][data-column=temp]`, 'data-header');
    await page.$eval(`${ED} [data-testid=serial-le-names]`, (e) => e.scrollIntoView({ block: 'center' }));
    await shot(page, 'w5-names-csv');
    record(G, 'W5 (R38): the CSV logger\'s "Name in the file (CSV header)" field under its row, empty with the capture\'s name as placeholder, sets the preview\'s header at once (time,temperature)',
      vis && /Name in the file \(CSV header\)/.test(label ?? '') && ph === 'temp' && empty === '' && !!csvHead && chip === 'temperature',
      `label "${label}"; placeholder ${ph}; value "${empty}"; preview ${csvHead ? 'time,temperature' : (await head(page))?.split('\n').slice(0, 3).join(' | ')}; chip ${chip}`);

    // the file writes it
    await waitFor(page, () => page.isEnabled('[data-testid=serial-le-start]'), 6000);
    await page.click('[data-testid=serial-le-start]');
    const e = await waitFor(page, async () => (await page.evaluate(() => window.__serial.hub.get().loggers.list)).find((x) => x.spec.name === 'w5csv'), 3000);
    await waitFor(page, async () => ((await page.evaluate(() => window.__serialLoggers.infos()))[e?.id]?.records ?? 0) > 1, 10000);
    await page.evaluate((id) => window.__serialLoggers.api.stop(id), e.id);
    const text = await waitFor(page, async () => {
      const f = ((await page.evaluate(() => window.__serialLoggers.files()))['w5csv'] ?? []).find((x) => x.state === 'closed');
      if (!f) return null;
      const t = await page.evaluate(async (id) => {
        try {
          const root = await navigator.storage.getDirectory();
          const dir = await (await root.getDirectoryHandle('serial')).getDirectoryHandle(window.__serial.client.session);
          return await (await (await dir.getFileHandle(id)).getFile()).text();
        } catch {
          return null;
        }
      }, f.id);
      return t;
    }, 8000);
    const first = (text || '').split(/\r?\n/).filter((l) => l && !l.startsWith('#'))[0];
    record(G, 'W5 (R38): the file of that logger has the header time,temperature and the logger keeps the name (headers.temp)',
      first === 'time,temperature' && e?.headers?.temp === 'temperature', `first line "${first}"; headers ${JSON.stringify(e?.headers)}`);

    // JSON lines: the field is the key
    await page.evaluate((id) => window.__serialLoggers.api.edit(id), e.id);
    await page.waitForSelector(ED, { timeout: 6000 });
    await page.selectOption('[data-testid=serial-le-format]', 'json');
    const jsonOk = await waitFor(page, async () => {
      const l = await page.textContent(`${ED} [data-testid=serial-le-names] #serial-le-names-label`).catch(() => '');
      const h = (await head(page)) ?? '';
      return /JSON key/.test(l ?? '') && /"temperature":/.test(h) && !/"temp":/.test(h) ? { l, h } : null;
    }, 6000);
    record(G, 'W5 (R38): in JSON lines the field is "Name in the file (JSON key)" and the preview\'s rows use the key "temperature"',
      !!jsonOk, jsonOk ? jsonOk.l : (await head(page))?.split('\n').slice(0, 2).join(' | '));
    await page.click('[data-testid=serial-le-close]').catch(() => undefined);
  } finally {
    await shut(context);
  }
}

export async function w5Values(browser, base, bundle) {
  const G = 'values';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', init: init(true) });
  try {
    await openLab(page);
    const T = '[data-testid=serial-tile][data-id=w5t]';
    await page.waitForSelector(T, { timeout: 10000 });
    // a double-click on the tile: Inspector › Tile with the focus in "Name on the tile"
    await page.dblclick(T);
    const F = '[data-testid=serial-tile-inspector] [data-testid=serial-ti-label]';
    const focused = await waitFor(page, async () => ((await active(page)) === 'serial-ti-label' ? true : null), 4000);
    const ph = await page.getAttribute(F, 'placeholder').catch(() => null);
    const val = await page.inputValue(F).catch(() => null);
    const first = await page.evaluate(() => document.querySelector('[data-testid=serial-tile-inspector] [data-testid]:not([data-testid=serial-ti-close])')?.dataset.testid ?? null);
    const fieldLabel = await page.textContent('[data-testid=serial-ti-name] label').catch(() => '');
    await page.keyboard.type('Board T');
    const strip = await waitFor(page, async () => ((await page.textContent(`${T} span`))?.trim() === 'Board T' ? true : null), 3000);
    await shot(page, 'w5-tile-name');
    await page.keyboard.press('Tab');
    const kept = (await tiles(page)).find((x) => x.id === 'w5t')?.label;
    record(G, 'W5 (R39): a double-click on a tile opens Inspector › Tile with the focus in "Name on the tile" (first, empty, the value\'s name as placeholder); the typed name reaches the strip',
      !!focused && ph === 'temp' && val === '' && first === 'serial-ti-name' && /Name on the tile/.test(fieldLabel ?? '') && !!strip && kept === 'Board T',
      `focus ${await active(page)}; placeholder ${ph}; value "${val}"; first ${first}; strip ${!!strip}; kept ${kept}`);
    // one undo entry; F2 on the tile reaches the field again
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press('Control+z');
    const undone = await waitFor(page, async () => ((await tiles(page)).find((x) => x.id === 'w5t')?.label === 'temp' ? true : null), 3000);
    const stripBack = (await page.textContent(`${T} span`))?.trim();
    await page.focus(T);
    await page.keyboard.press('F2');
    const f2 = await waitFor(page, async () => ((await active(page)) === 'serial-ti-label' ? true : null), 3000);
    const title = await page.getAttribute(T, 'title');
    record(G, 'W5 (R39): the name is one undo entry (Ctrl+Z gives back the value\'s name in the strip), F2 on the tile reaches the field, and the tile\'s tooltip says so',
      !!undone && stripBack === 'temp' && !!f2 && /Double-click or F2 to rename it/.test(title ?? ''), `undone ${!!undone} (${stripBack}); F2 ${!!f2}; title "${title}"`);
    await page.keyboard.press('Escape').catch(() => undefined);

    // R40: the line in the Captures view (with none open, then with the capture open) and in Inspector › Capture
    const V = '[data-testid=serial-view-captures]';
    await page.click('[data-testid=serial-ws-captures]');
    const intro = await waitFor(page, async () => page.textContent(`${V} [data-testid=serial-cb-intro] [data-testid=serial-cb-noport]`).catch(() => null), 6000);
    await page.click(`${V} [data-testid=serial-capture-open]`);
    const viewOpen = await waitFor(page, async () => page.textContent(`${V} [data-testid=serial-cb] [data-testid=serial-cb-noport]`).catch(() => null), 6000);
    await shot(page, 'w5-capview-noport');
    await page.click('[data-testid=serial-ws-monitor]');
    await page.click('[data-testid=serial-captures] [data-testid=serial-capture-open]');
    const insLine = await waitFor(page, async () => page.textContent('[data-testid=serial-capture-builder] [data-testid=serial-cb-noport]').catch(() => null), 6000);
    record(G, 'W5 (R40): "A capture belongs to no port…" shows in Inspector › Capture and in the Captures view, with a capture open and with none',
      NO_PORT.test(insLine || '') && NO_PORT.test(viewOpen || '') && NO_PORT.test(intro || ''), `inspector ${!!insLine}; view ${!!viewOpen}; intro ${!!intro}`);
  } finally {
    await shut(context);
  }
}

export async function w5Phone(browser, base, bundle) {
  const G = 'phone';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', init: init(true), viewport: { width: 390, height: 844 } });
  try {
    await openLab(page);
    const T = '[data-testid=serial-tile][data-id=w5t]';
    await page.waitForSelector(T, { timeout: 10000 });
    await page.dblclick(T);
    const F = '[data-testid=serial-ti-label]';
    const focused = await waitFor(page, async () => ((await active(page)) === 'serial-ti-label' ? true : null), 4000);
    const box = await page.evaluate((s) => {
      const r = document.querySelector(s)?.getBoundingClientRect();
      return r ? { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom) } : null;
    }, F);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    await shot(page, 'w5-phone-tile-name');
    record(G, 'W5 (R39): 390 px: a double-click on a tile shows "Name on the tile" focused, within the width',
      !!focused && !!box && box.left >= 0 && box.right <= 390 && box.bottom <= 844 && wide <= 390, `focus ${await active(page)}; field ${JSON.stringify(box)}; page width ${wide}`);
  } finally {
    await shut(context);
  }
}
