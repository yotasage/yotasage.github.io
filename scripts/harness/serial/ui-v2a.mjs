// V2a's rows (feedback-2.md "The model", D560–D569; docs/serial-monitor/notes-V2a.md): area `values` (a tile of `temp`
// made for the lab board before it opens waits for it and shows the value once it opens; moving a tile to another port
// is one undo entry; deleting the `temperature` logger leaves the T1 tile live; a second tile of another capture on the
// same port leaves the first tile's watch and statistics as they were) and `session` (an old kept setup in
// localStorage opens with the same loggers, tiles and file names; a session file and a link from before open the same).

import { record } from './lib.mjs';
import { mirrorOf, openArea, waitFor } from './ui-lib.mjs';

const LAB = 'dev-lab-board';
const LAB_KEY = 'device:lab-board';
const W_KEY = 'device:weather-station';
const T1 = 'T1 (?<temp>-?\\d+(?:\\.\\d+)?) C';
const RATE = '(?<rate>\\d+) samples/s';
const tileSel = (id) => `[data-testid=serial-tile][data-id="${id}"]`;

async function shut(context) {
  await context.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => undefined);
  await context.close();
}

async function openDevice(page, id) {
  if (!(await page.isVisible('[data-testid=serial-start]'))) await page.click('[data-testid=serial-term-close]');
  await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
  await page.click(`[data-device=${id}]`);
  await waitFor(page, async () => (await mirrorOf(page, `dev-${id}`))?.state === 'open', 8000);
}

const hubParts = (page) => page.evaluate(() => {
  const s = window.__serial.hub.get();
  return { captures: s.captures.list, loggers: s.loggers.list, tiles: s.tiles.list };
});
const tileView = (page, id) => page.evaluate((x) => window.__serialValues.view(x), id);
const note = (page, id) => page.textContent(`${tileSel(id)} [data-testid=serial-tile-note]`).catch(() => null);

/** An init script running `fn(args)` before the page's own (Playwright's addInitScript keeps no closure). */
const script = (fn, args) => ({ content: `(${fn.toString()})(${JSON.stringify(args)})` });

export async function v2aValues(browser, base, bundle) {
  const G = 'values';
  const init = ([t1, rate, tiles]) => {
    try {
      if (sessionStorage.getItem('v2a.seeded')) return;
      sessionStorage.setItem('v2a.seeded', '1');
      localStorage.setItem('serial.captures', JSON.stringify({ v: 1, list: [{ id: 'c1', kind: 'regex', pattern: t1 }, { id: 'c2', kind: 'regex', pattern: rate }] }));
      localStorage.setItem('serial.tiles', JSON.stringify({ list: tiles, collapsed: false }));
    } catch {
      // opaque origin
    }
  };
  // --- a tile made before its port opens waits for it, then shows the value; moving it is one undo entry -------------
  {
    const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', init: script(init, [T1, RATE, []]) });
    try {
      await openDevice(page, 'weather-station');
      await page.waitForSelector('[data-testid=serial-values-tile]', { timeout: 10000 });
      await page.click('[data-testid=serial-values-tile]');
      await page.waitForSelector('[data-testid=serial-tile-inspector] [data-testid=serial-ti-port]', { timeout: 10000 });
      const made = (await hubParts(page)).tiles;
      const id = made[0]?.id;
      const h0 = await page.evaluate(() => window.__serialReading.history.undoLabel);
      await page.selectOption('[data-testid=serial-ti-port]', LAB_KEY);
      await page.selectOption('[data-testid=serial-ti-pick]', 'temp');
      const t = (await hubParts(page)).tiles.find((x) => x.id === id);
      const waits = await waitFor(page, async () => /Waits for SCOM1/.test((await note(page, id)) ?? ''), 4000);
      const insWaits = await page.textContent('[data-testid=serial-ti-waits]').catch(() => null);
      record(G, 'V2a: "+ Tile" makes a tile without a logger; set to the lab board (not open) and temp it says "Waits for SCOM1" in the tile and the Inspector',
        made.length === 1 && !!t && t.port === LAB_KEY && t.value === 'temp' && !!waits && /Waits for SCOM1/.test(insWaits ?? '') && (await hubParts(page)).loggers.length === 0,
        `tiles ${JSON.stringify((await hubParts(page)).tiles.map((x) => `${x.port}|${x.value}`))}; note "${await note(page, id)}"; Inspector "${insWaits}"; before "${h0}"`);

      // moving is one undo entry: undo puts the tile back on the weather station, redo moves it again
      const moveLabel = await page.evaluate(() => window.__serialReading.history.undoLabel);
      const undone = await page.evaluate(() => {
        const h = window.__serialReading.history;
        h.undo();
        const s = window.__serial.hub.get().tiles.list[0];
        const r = s ? `${s.port}|${s.value}` : 'none';
        h.redo();
        const a = window.__serial.hub.get().tiles.list[0];
        return { r, again: a ? `${a.port}|${a.value}` : 'none' };
      });
      // its value is one undo entry too (the label follows a label that was the value's name)
      await page.selectOption('[data-testid=serial-ti-pick]', 'rate');
      const valueLabel = await page.evaluate(() => window.__serialReading.history.undoLabel);
      await page.evaluate(() => window.__serialReading.history.undo());
      const back = (await hubParts(page)).tiles.find((x) => x.id === id);
      record(G, 'V2a: moving a tile to another port is one undo entry ("Moved the tile … to …"), and so is its value',
        /^Moved the tile temp to SCOM1/.test(moveLabel ?? '') && undone.r === `${W_KEY}|temp` && undone.again === `${LAB_KEY}|temp` && /^The tile rate shows rate$/.test(valueLabel ?? '') && back?.value === 'temp' && back?.label === 'temp',
        `"${moveLabel}"; undo → ${undone.r}, redo → ${undone.again}; "${valueLabel}", undone → ${back?.value} (${back?.label})`);

      await openDevice(page, 'lab-board');
      const shown = await waitFor(page, async () => {
        const v = await tileView(page, id);
        return v && v.state === 'number' ? v : null;
      }, 8000);
      record(G, 'V2a: once the lab board opens the waiting tile shows its temperature', !!shown, shown ? `${shown.value?.text} ${shown.unit}` : `note "${await note(page, id)}"`);
    } finally {
      await shut(context);
    }
  }

  // --- a second tile of another capture leaves the first tile's watch and statistics alone (D561) ----------------------
  {
    const t1 = { kind: 'value', id: 't1', port: LAB_KEY, portName: 'Lab board', value: 'temp', label: 'T1', unit: '°C', decimals: null, si: null, staleMs: null };
    const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', init: script(init, [T1, RATE, [t1]]) });
    try {
      await openDevice(page, 'lab-board');
      const first = await waitFor(page, async () => {
        const v = await tileView(page, 't1');
        return v && v.n >= 3 ? v : null;
      }, 10000);
      const watch = async () => (await page.evaluate(() => window.__serialLoggers.placed())).find((p) => p.id === `w:device:lab-board|c1`)?.key ?? null;
      const k0 = await watch();
      const n0 = first ? first.n : 0;
      const samples0 = first ? first.samples.length : 0;
      await page.click('[data-testid=serial-values-tile]');
      const second = await waitFor(page, async () => (await hubParts(page)).tiles.find((x) => x.kind === 'value' && x.value === 'rate'), 4000);
      const fed = await waitFor(page, async () => {
        const v = second ? await tileView(page, second.id) : null;
        return v && v.state === 'number' ? v : null;
      }, 6000);
      const after = await tileView(page, 't1');
      const k1 = await watch();
      record(G, 'V2a: adding a tile of another capture on the same port keeps the first tile\'s watch, statistics and sparkline (one watch per port and capture)',
        !!first && k0 !== null && k1 === k0 && !!after && after.n >= n0 && after.samples.length >= samples0 && !!fed,
        `T1 n ${n0} → ${after?.n}, samples ${samples0} → ${after?.samples.length}; watch key ${k0} → ${k1}; rate tile ${fed ? fed.value?.text : 'none'}`);
    } finally {
      await shut(context);
    }
  }

  // --- deleting the example's temperature logger leaves the T1 tile live (a tile no longer depends on a logger) ---------
  {
    const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', examples: true });
    try {
      await openDevice(page, 'lab-board');
      await waitFor(page, async () => (await hubParts(page)).tiles.some((x) => x.kind === 'value'), 8000);
      const parts = await hubParts(page);
      const tile = parts.tiles.find((x) => x.kind === 'value');
      const lg = parts.loggers.find((e) => e.spec.name === 'temperature');
      await page.evaluate((id) => window.__serialLoggers.api.remove(id, true), lg?.id);
      await waitFor(page, async () => !(await hubParts(page)).loggers.some((e) => e.spec.name === 'temperature'), 4000);
      const n0 = (await tileView(page, tile.id))?.n ?? 0;
      const live = await waitFor(page, async () => {
        const v = await tileView(page, tile.id);
        return v && v.state === 'number' && v.n > n0 + 1 ? v : null;
      }, 8000);
      record(G, 'V2a: deleting the temperature logger leaves the T1 tile live (fed by its port\'s watch)',
        !!tile && tile.port === LAB_KEY && !!lg && !!live, `tile ${tile?.label} ${tile?.port}|${tile?.value}; after delete n ${n0} → ${live?.n}; note "${await note(page, tile?.id)}"`);
    } finally {
      await shut(context);
    }
  }

  // --- BL667 (D730): a tile reads every line of its port; when a logger of that port that picks its value takes only
  // some lines (an include step), the tile's Inspector says so, naming the logger, and so does the editor at the pin ---
  {
    const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', examples: true });
    try {
      await openDevice(page, 'lab-board');
      await waitFor(page, async () => (await hubParts(page)).tiles.some((x) => x.kind === 'value'), 8000);
      const tile = (await hubParts(page)).tiles.find((x) => x.kind === 'value');
      const every = () => page.locator('[data-testid=serial-ti-every]');
      await page.click(tileSel(tile.id));
      await page.waitForSelector('[data-testid=serial-tile-inspector] [data-testid=serial-ti-from]', { timeout: 10000 });
      const before = await every().count();
      // the temperature logger gets an include step; its pinned value says in the editor what the tile reads
      const lg = (await hubParts(page)).loggers.find((e) => e.port === tile.port && e.values?.includes(tile.value));
      await page.click(`[data-testid=serial-logger-row][data-id="${lg?.id}"] [data-testid=serial-logger-edit]`);
      await page.waitForSelector('[data-testid=serial-logger-editor]', { timeout: 5000 });
      const name = await page.inputValue('[data-testid=serial-le-name]');
      const hintBefore = await page.locator('[data-testid=serial-le-pin-every]').count();
      await page.click('[data-testid=serial-le-add-include]');
      await page.fill('[data-testid=serial-le-step-text]', 'clock locked');
      const hint = await waitFor(page, async () => ((await page.locator('[data-testid=serial-le-pin-every]').count()) ? page.textContent('[data-testid=serial-le-pin-every]') : null), 4000);
      await waitFor(page, () => page.isEnabled('[data-testid=serial-le-apply]'), 6000);
      await page.click('[data-testid=serial-le-apply]');
      await waitFor(page, async () => (await hubParts(page)).loggers.some((e) => e.spec.name === name && e.spec.rule?.steps?.length === 1), 4000);
      await page.click(tileSel(tile.id));
      await page.waitForSelector('[data-testid=serial-tile-inspector] [data-testid=serial-ti-from]', { timeout: 10000 });
      const said = await waitFor(page, async () => ((await every().count()) ? every().textContent() : null), 4000);
      record(G, 'BL667: a tile of a port whose logger takes only some lines says that it reads every line and names the logger; the editor says so at the pin',
        !!tile && before === 0 && hintBefore === 0 && /reads every line of the port/.test(hint ?? '') && /reads every line of /.test(said ?? '') && (said ?? '').includes(`(${name})`),
        `tile ${tile?.label} of ${tile?.value}; before the step: ${before} notes on the tile, ${hintBefore} in the editor; editor "${(hint ?? '').slice(0, 50)}"; tile "${(said ?? '').slice(0, 110)}"`);
    } finally {
      await shut(context);
    }
  }
}

/** A tile and a logger as the page kept them before V2a (a logger with its own capture, a tile of its column). */
const OLD_LOGGER = { id: 'l1', port: LAB_KEY, portName: 'Lab board', spec: { name: 'temperature', format: 'csv', captures: [{ kind: 'regex', pattern: T1, columns: [{ name: 'temp', unit: '°C' }] }] }, on: true, colour: '#0072b2', dest: 'browser' };
const OLD_TILE = { kind: 'value', id: 't1', logger: 'temperature', column: 'temp', label: 'T1', unit: '°C', decimals: null, si: null, staleMs: null };

function b64url(s) {
  return Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function v2aSession(browser, base, bundle) {
  const G = 'session';
  const want = (p) => {
    const l = p.loggers.find((e) => e.spec.name === 'temperature');
    const t = p.tiles.find((x) => x.kind === 'value' && x.label === 'T1');
    return !!l && JSON.stringify(l.values) === '["temp"]' && !l.spec.captures && !!t && t.port === LAB_KEY && t.value === 'temp' && p.captures.length === 1;
  };
  const brief = (p) => JSON.stringify({ c: p.captures.map((c) => c.pattern ?? c.kind), l: p.loggers.map((e) => [e.spec.name, e.values]), t: p.tiles.map((x) => `${x.port}|${x.value}|${x.label}`) });
  // --- an old kept setup ------------------------------------------------------------------------------------------------
  {
    const init = ([lg, tile]) => {
      try {
        if (sessionStorage.getItem('v2a.kept')) return;
        sessionStorage.setItem('v2a.kept', '1');
        localStorage.setItem('serial.loggers', JSON.stringify({ v: 1, list: [lg] }));
        localStorage.setItem('serial.tiles', JSON.stringify({ list: [tile], collapsed: false }));
      } catch {
        // opaque origin
      }
    };
    const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', init: script(init, [OLD_LOGGER, OLD_TILE]) });
    try {
      const read = await waitFor(page, async () => (want(await hubParts(page)) ? hubParts(page) : null), 8000);
      const kept = await page.evaluate(() => ({ c: localStorage.getItem('serial.captures'), t: localStorage.getItem('serial.tiles') }));
      await openDevice(page, 'lab-board');
      const files = await waitFor(page, async () => {
        const f = await page.evaluate(() => window.__serialLoggers.files());
        return f.temperature?.length ? f.temperature : null;
      }, 10000);
      const tile = await waitFor(page, async () => {
        const v = await tileView(page, 't1');
        return v && v.state === 'number' ? v : null;
      }, 8000);
      const rows = await page.evaluate(() => Object.values(window.__serialLoggers.infos()).filter((i) => i.name === 'temperature').map((i) => i.columns));
      record(G, 'V2a: an old kept setup (a logger with its own capture, a tile of its column) opens with the same logger, tile and file names, written back in the new form',
        !!read && !!files && /^temperature/.test(files[0].name) && !!tile && JSON.stringify(rows[0]) === JSON.stringify(['time', 'temp [°C]']) && !!kept.c && JSON.parse(kept.t).list[0].port === LAB_KEY,
        `${read ? brief(read) : 'not read'}; file ${files?.[0]?.name}; columns ${JSON.stringify(rows[0])}; T1 ${tile?.value?.text}`);
    } finally {
      await shut(context);
    }
  }

  // --- BL666 (D731): an old watch of label=value pairs that left some lines out keeps leaving them out; the builder
  // shows the condition, and taking it away lets the tile read every line, one undo entry ---------------------------------
  {
    const watch = { id: 'l1', port: W_KEY, portName: 'Weather station', spec: { name: 'air', format: 'csv', save: false, rule: { steps: [{ kind: 'exclude', text: 'hum=' }] }, captures: [{ kind: 'values', names: ['temp', 'hum'] }] }, on: true, colour: '#0072b2', dest: 'browser' };
    const init = ([lg, tile]) => {
      try {
        if (sessionStorage.getItem('v2a.kept')) return;
        sessionStorage.setItem('v2a.kept', '1');
        localStorage.setItem('serial.loggers', JSON.stringify({ v: 1, list: [lg] }));
        localStorage.setItem('serial.tiles', JSON.stringify({ list: [tile], collapsed: false }));
      } catch {
        // opaque origin
      }
    };
    const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', init: script(init, [watch, { ...OLD_TILE, logger: 'air' }]) });
    try {
      await openDevice(page, 'weather-station');
      const cap = await waitFor(page, async () => (await hubParts(page)).captures[0] ?? null, 8000);
      // three of its lines have come (each holds hum=) and the tile, as the watch did, shows none of them
      await page.waitForFunction(() => !!window.__serialValues, null, { timeout: 10000 });
      const came = await waitFor(page, async () => {
        const m = await mirrorOf(page, 'dev-weather-station');
        return m && m.end >= 3 ? m.end : null;
      }, 12000);
      const before = await tileView(page, 't1');
      const row = `[data-testid=serial-captures] [data-testid=serial-capture-row][data-id="${cap?.id}"] [data-testid=serial-capture-open]`;
      const title = await page.getAttribute(row, 'title');
      await page.click(row);
      await page.waitForSelector('[data-testid=serial-cb-line]', { timeout: 10000 });
      const said = await page.textContent('[data-testid=serial-cb-line] span');
      await page.click('[data-testid=serial-cb-line-remove]');
      await page.click('[data-testid=serial-cb-apply]');
      const after = await waitFor(page, async () => {
        const v = await tileView(page, 't1');
        return v?.state === 'number' ? v : null;
      }, 10000);
      const free = (await hubParts(page)).captures[0];
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press('Control+z');
      const back = await waitFor(page, async () => (await hubParts(page)).captures[0]?.lines ?? null, 4000);
      record(G, 'BL666: an old watch of pairs that left some lines out still does; the builder shows which, and taking it away is one undo entry',
        cap?.kind === 'pairs' && cap.lines?.length === 1 && !!came && !!before && before.state !== 'number' && /do not contain “hum=”/.test(title ?? '') && said === 'Lines that do not contain “hum=”' && !!after && !free?.lines && back?.length === 1,
        `${came} lines, the tile ${before?.state}; "${said}"; without it ${after?.value?.text ?? 'nothing'}; after undo ${back?.length ?? 0} condition(s)`);
    } finally {
      await shut(context);
    }
  }

  // --- a session file and a link from before ----------------------------------------------------------------------------
  {
    const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
    try {
      const old = {
        format: 'serial-monitor-session', v: 1, saved: '2026-12-09T10:00:00.000Z', sources: [{ kind: 'device', device: 'lab-board' }], profiles: [],
        loggers: [{ spec: { name: 'temperature', format: 'csv', capture: { kind: 'regex', pattern: T1, columns: [{ name: 'temp', unit: '°C' }] } }, on: true, port: LAB_KEY, portName: 'lab-board', colour: '#0072b2', dest: 'browser' }],
        macros: [], colours: [], tiles: [OLD_TILE], filters: [], view: null,
      };
      await page.waitForFunction(() => !!window.__serialSession, null, { timeout: 10000 });
      await page.evaluate((x) => window.__serialSession.open(x, 'old.serial.json'), JSON.stringify(old));
      await waitFor(page, async () => !!(await page.evaluate(() => window.__serialSession.review()?.session)), 8000);
      await page.evaluate(() => window.__serialSession.confirm());
      const s = await waitFor(page, async () => (want(await hubParts(page)) ? hubParts(page) : null), 8000);
      const tile = await waitFor(page, async () => {
        const t = (await hubParts(page)).tiles.find((x) => x.label === 'T1');
        const v = t ? await tileView(page, t.id) : null;
        return v && v.state === 'number' ? v : null;
      }, 10000);
      const text = await page.evaluate(() => window.__serialSession.text());
      const again = JSON.parse(text);
      record(G, 'V2a: a session file from before opens the same (its logger picks temp from the list, its tile is the lab board\'s) and is saved again with its captures',
        !!s && !!tile && Array.isArray(again.captures) && again.captures.length === 1 && JSON.stringify(again.loggers[0].values) === '["temp"]' && again.tiles[0].port === LAB_KEY,
        `${s ? brief(s) : 'not opened'}; T1 ${tile?.value?.text}; saved captures ${again.captures?.length}, logger values ${JSON.stringify(again.loggers?.[0]?.values)}`);

      // a link written before V2a: the example and its logger's spec with its own capture, a tile of its column
      const link = `1j${b64url(JSON.stringify({ v: 1, e: 'lab-board', l: [{ name: 'temperature', format: 'csv', capture: { kind: 'regex', pattern: T1, columns: [{ name: 'temp', unit: '°C' }] } }], t: [OLD_TILE] }))}`;
      await page.evaluate((v) => window.__serialSession.openLink(`#cfg=${v}`), link);
      await waitFor(page, async () => !!(await page.evaluate(() => window.__serialSession.review()?.session)), 8000);
      await page.evaluate(() => window.__serialSession.confirm());
      const l = await waitFor(page, async () => (want(await hubParts(page)) ? hubParts(page) : null), 8000);
      record(G, 'V2a: a settings link from before opens the same (logger picking temp, the T1 tile on the lab board)', !!l, l ? brief(l) : brief(await hubParts(page)));
    } finally {
      await shut(context);
    }
  }
}
