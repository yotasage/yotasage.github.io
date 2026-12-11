// Area `values` (S5c3): the values strip, its tiles and the Tile Inspector, pins, "Values in these lines" and keep
// awake. From a selected 31.25 on the lab board "Log this value" → Start gives a temperature logger whose tile shows
// the device's own record (the last value and the window's min, max and mean equal to those computed from the board's
// record in exact decimals, D105); the logger and its tile are one undo entry; tile settings and pins undo and redo; a
// reload keeps the tiles; the weather station's `temp=…,hum=…` lines are offered in one click and their tiles fill;
// the terminal menu's "Values in these lines" over a selection; the screen is kept awake while a logger runs (through
// a stub of navigator.wakeLock), asked again when the tab is shown, released when none runs; the Web Lock and the leave
// warning only while a logger runs; Light, Dark, High Contrast and 390 px; B-LATENCY of area terminal with four tiles
// on the fire hose.

import { createRequire } from 'node:module';
import { join } from 'node:path';
import { compileDevices, record } from './lib.mjs';
import { drawnRows, f1, mirrorOf, openArea, pct, shot, startFrames, stopFrames, waitFor } from './ui-lib.mjs';

const G = 'values';
const LAB = 'dev-lab-board';
const WX = 'dev-weather-station';
const HOSE = 'dev-fire-hose';
const T1 = /T1 (-?\d+(?:\.\d+)?) C/;

/** The lab board's own record (S3a's recordingLabBoard) for `seconds`, from the worker's seed (as ui-loggers.mjs). */
async function labRecord(seconds) {
  const c = compileDevices();
  try {
    const req = createRequire(join(c.outDir, 'index.js'));
    const { simulate } = req('./simulate.js');
    const { recordingLabBoard } = req('./labBoard.js');
    const { deviceById } = req('./index.js');
    const lab = deviceById('lab-board');
    const rec = [];
    await simulate(recordingLabBoard((at, temp) => rec.push({ at, temp })), { seconds, seed: lab.seed, lineEnd: lab.lineEnd });
    return rec;
  } finally {
    c.cleanup();
  }
}

/** Where `values` (texts) sit in the record, in order, skipping its "not ready" ticks (ui-loggers.mjs's againstRecord). */
function inRecord(values, rec) {
  for (let o = 0; o < rec.length; o++) {
    if (rec[o].temp !== values[0]) continue;
    let k = o;
    let ok = true;
    for (const v of values) {
      while (k < rec.length && rec[k].temp === null) k++;
      if (k >= rec.length || rec[k].temp !== v) {
        ok = false;
        break;
      }
      k++;
    }
    if (ok) return o;
  }
  return -1;
}

/** Min, max and mean of decimal texts with two places, exactly (the mean rounded half away from zero). */
function exactStats(texts) {
  const h = texts.map((s) => {
    const m = /^(-?)(\d+)\.(\d\d)$/.exec(s);
    return m ? (m[1] ? -1 : 1) * (Number(m[2]) * 100 + Number(m[3])) : NaN;
  });
  const n = h.length;
  const sum = h.reduce((a, b) => a + b, 0);
  const r = sum >= 0 ? Math.floor((2 * sum + n) / (2 * n)) : -Math.floor((-2 * sum + n) / (2 * n));
  const txt = (x) => `${x < 0 ? '−' : ''}${Math.floor(Math.abs(x) / 100)}.${String(Math.abs(x) % 100).padStart(2, '0')}`;
  return { min: txt(Math.min(...h)), max: txt(Math.max(...h)), mean: txt(r), n };
}

const list = (page) => page.evaluate(() => window.__serial.hub.get().loggers.list);
const tiles = (page) => page.evaluate(() => window.__serial.hub.get().tiles);
const infos = (page) => page.evaluate(() => window.__serialLoggers.infos());
const idOf = async (page, name) => (await list(page)).find((e) => e.spec.name === name)?.id;
const tileSel = (id) => `[data-testid=serial-tile][data-id=${id}]`;
const undo = (page) => page.click('[data-testid=serial-undo]');
const redo = (page) => page.click('[data-testid=serial-redo]');
const wake = (page) => page.evaluate(() => ({ ...window.__wake, calls: window.__wake.calls.slice() }));
const leaveArmed = (page) => page.evaluate(() => {
  const e = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(e);
  return e.defaultPrevented;
});
const lockHeld = (page) => page.evaluate(async () => (await navigator.locks.query()).held.some((l) => l.name === 'serial-monitor-loggers'));

/** The tile's texts as drawn, painted now. */
const tileTexts = (page, id) => page.evaluate((i) => {
  window.__serialValues.paint();
  const el = document.querySelector(`[data-testid=serial-tile][data-id=${i}]`);
  if (!el) return null;
  const q = (k) => el.querySelector(`[data-testid=serial-tile-${k}]`)?.textContent ?? null;
  return { value: q('value'), unit: q('unit'), min: q('min'), max: q('max'), mean: q('mean'), age: q('age'), note: q('note'), state: el.getAttribute('data-state'), stale: el.hasAttribute('data-stale'), label: el.querySelector('span')?.textContent };
}, id);

/** The stub of the Screen Wake Lock (headless Edge has none that works) and a visibility the harness can set. */
function wakeStub() {
  const w = { calls: [], held: 0, last: null };
  window.__wake = w;
  window.__vis = 'visible';
  const sentinel = () => {
    const fns = [];
    const s = {
      type: 'screen',
      released: false,
      addEventListener: (_t, f) => fns.push(f),
      removeEventListener() {},
      release: async () => {
        if (s.released) return;
        s.released = true;
        w.held--;
        w.calls.push({ op: 'release', at: performance.now() });
        for (const f of fns) f();
      },
    };
    return s;
  };
  const stub = {
    request: async (type) => {
      w.calls.push({ op: 'request', type, at: performance.now(), vis: document.visibilityState });
      w.held++;
      w.last = sentinel();
      return w.last;
    },
  };
  Object.defineProperty(Navigator.prototype, 'wakeLock', { get: () => stub, configurable: true });
  Object.defineProperty(Document.prototype, 'visibilityState', { get: () => window.__vis, configurable: true });
  Object.defineProperty(Document.prototype, 'hidden', { get: () => window.__vis === 'hidden', configurable: true });
}

export async function runValues(browser, base, bundle) {
  const recP = labRecord(1800);
  const { context, page } = await openArea(browser, base, G, { bundle, probe: true });
  try {
    await context.addInitScript(wakeStub);
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    await page.click('[data-device=lab-board]');
    await waitFor(page, () => page.evaluate(([id, src]) => {
      const m = window.__serial?.client?.mirrors.get(id);
      let n = 0;
      if (m) for (let i = m.first; i < m.end; i++) if (m.has(i) && new RegExp(src).test(m.text(i))) n++;
      return n >= 3;
    }, [LAB, T1.source]), 25000);
    const rec = await recP;

    // No logger: nothing kept awake, no lock, no leave warning.
    const w0 = await wake(page);
    const idle0 = { calls: w0.calls.length, lock: await lockHeld(page), leave: await leaveArmed(page), chip: !!(await page.$('[data-testid=serial-awake]')) };

    // 1. "Log this value" on the newest temperature (S5c1's handler), then Start: its tile appears with the logger.
    const pick = await page.evaluate(([id, src]) => {
      const m = window.__serial.client.mirrors.get(id);
      for (let n = m.end - 1; n >= m.first; n--) {
        if (!m.has(n)) continue;
        const r = new RegExp(src).exec(m.text(n));
        if (r) return { source: id, line: n, text: m.text(n), start: r.index + 3, end: r.index + 3 + r[1].length, value: r[1] };
      }
      return null;
    }, [LAB, T1.source]);
    await page.evaluate((p) => window.__serialLoggers.logValue(p), pick);
    await page.waitForSelector('[data-testid=serial-logger-editor]', { timeout: 5000 });
    const pinShown = await page.getAttribute('[data-testid=serial-le-pin][data-column=temp]', 'aria-pressed').catch(() => null);
    await waitFor(page, () => page.isEnabled('[data-testid=serial-le-start]'), 6000);
    await page.click('[data-testid=serial-le-start]');
    const tempId = await waitFor(page, () => idOf(page, 'temp'), 3000);
    // V2a: the tile is the lab board's tile of the value temp (a capture of steps in the list)
    const tile1 = await waitFor(page, async () => (await tiles(page)).list.find((x) => x.kind === 'value' && x.port === 'device:lab-board' && x.value === 'temp'), 3000);
    const drawn1 = tile1 ? await waitFor(page, () => page.$(tileSel(tile1.id)), 2000) : null;
    // the logger and its tile are one undo entry
    await undo(page);
    const un = await waitFor(page, async () => !(await idOf(page, 'temp')) && (await tiles(page)).list.length === 0, 3000);
    await redo(page);
    const re = await waitFor(page, async () => !!(await idOf(page, 'temp')) && (await tiles(page)).list.length === 1 && (await infos(page))[tempId]?.state === 'running', 5000);
    record(G, '"Log this value" → Start adds the temperature logger with its tile, one undo entry', pinShown === 'true' && !!tempId && !!tile1 && !!drawn1 && !!un && !!re,
      `pin pressed ${pinShown}; logger ${tempId}, tile ${tile1?.id} drawn ${!!drawn1}; undo removes both ${!!un}, redo brings both back running ${!!re}`);
    // S6c1 (D281, finding 8): the unit the line writes after the value (`T1 25.63 C`) is the tile's, °C
    const unitDrawn = tile1 ? await waitFor(page, async () => {
      const x = await tileTexts(page, tile1.id);
      return x && /\d/.test(x.value ?? '') ? x : false;
    }, 6000) : null;
    const unitSpec = (await tiles(page)).list.find((x) => x.id === tile1?.id)?.unit;
    record(G, 'the tile from "Log this value" shows the unit of its line, °C (finding 8)', unitSpec === '°C' && unitDrawn?.unit === '°C',
      `tile unit "${unitSpec}"; drawn "${unitDrawn?.value} ${unitDrawn?.unit}"`);

    // Keep awake while it runs (D11): requested, Web Lock held, leave warning on, the chip on the status line.
    const runAwake = await waitFor(page, async () => (await page.evaluate(() => window.__serialValues.awake())) === 'held', 4000);
    const w1 = await wake(page);
    const chip1 = await page.textContent('[data-testid=serial-awake]').catch(() => null);
    const lock1 = await waitFor(page, () => lockHeld(page), 3000);
    const leave1 = await leaveArmed(page);
    record(G, 'keep awake, the Web Lock and the leave warning only while a logger runs', idle0.calls === 0 && !idle0.lock && !idle0.leave && !idle0.chip && !!runAwake &&
      w1.calls.filter((c) => c.op === 'request').length >= 1 && w1.held === 1 && chip1 === 'Screen kept awake' && !!lock1 && leave1,
      `idle: ${idle0.calls} requests, lock ${idle0.lock}, leave ${idle0.leave}, chip ${idle0.chip}; running: ${w1.calls.filter((c) => c.op === 'request').length} requests, ${w1.held} held, chip "${chip1}", lock ${!!lock1}, leave ${leave1}`);

    // The tab hidden (the browser lets go), then shown: asked again.
    const nReq = (w) => w.calls.filter((c) => c.op === 'request').length;
    const before = nReq(await wake(page));
    await page.evaluate(() => {
      window.__vis = 'hidden';
      void window.__wake.last?.release();
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(300);
    const whileHidden = nReq(await wake(page));
    await page.evaluate(() => {
      window.__vis = 'visible';
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const again = await waitFor(page, async () => nReq(await wake(page)) === before + 1 && (await wake(page)).held === 1, 3000);
    record(G, 'keep awake is asked again when the tab is shown', whileHidden === before && !!again, `requests ${before} → ${whileHidden} while hidden → ${nReq(await wake(page))} when shown`);

    // The chip turns it off (an undo entry); undo turns it on again.
    await page.click('[data-testid=serial-awake]');
    const offOk = await waitFor(page, async () => (await wake(page)).held === 0 && (await page.textContent('[data-testid=serial-awake]')) === 'Screen may sleep', 3000);
    const keptOff = await page.evaluate(() => localStorage.getItem('serial.awake'));
    await undo(page);
    const onAgain = await waitFor(page, async () => (await wake(page)).held === 1 && (await page.textContent('[data-testid=serial-awake]')) === 'Screen kept awake', 3000);
    record(G, 'the chip lets the screen sleep and undo keeps it awake again', !!offOk && keptOff === 'off' && !!onAgain, `off ${!!offOk} (kept "${keptOff}"), undone ${!!onAgain}`);

    // 2. The tile = the device's record: after about 14 values, the last value and the window's min, max and mean.
    await page.waitForTimeout(14000);
    const snap = await page.evaluate(([id, lab, src]) => {
      window.__serialValues.paint();
      const v = window.__serialValues.view(id);
      const el = document.querySelector(`[data-testid=serial-tile][data-id=${id}]`);
      const q = (k) => el?.querySelector(`[data-testid=serial-tile-${k}]`)?.textContent ?? null;
      const m = window.__serial.client.mirrors.get(lab);
      const re = new RegExp(src);
      const lines = [];
      for (let n = Math.max(m.first, m.end - 400); n < m.end; n++) {
        if (!m.has(n)) continue;
        const r = re.exec(m.text(n));
        if (r) lines.push({ time: m.time(n), value: r[1] });
      }
      return { samples: v?.samples ?? [], n: v?.n ?? 0, dom: { value: q('value'), unit: q('unit'), min: q('min'), max: q('max'), mean: q('mean'), age: q('age') }, lines };
    }, [tile1?.id, LAB, T1.source]);
    const texts = snap.samples.map((s) => {
      let best = null;
      for (const l of snap.lines) if (!best || Math.abs(l.time - s.time) < Math.abs(best.time - s.time)) best = l;
      return best && Math.abs(best.time - s.time) < 0.5 && Number(best.value) === s.num ? best.value : null;
    });
    const at = texts.every((x) => x !== null) && texts.length >= 8 ? inRecord(texts, rec) : -1;
    const want = at >= 0 ? exactStats(texts) : null;
    const d = snap.dom;
    record(G, 'the temperature tile shows the board\'s record: last value, min, max and mean of the window (exact decimals)', !!want && d.value === texts[texts.length - 1] && d.min === want.min && d.max === want.max && d.mean === want.mean && /ago|just now/.test(d.age ?? ''),
      want ? `${texts.length} values from tick ${at} of the record: last ${d.value} (${texts[texts.length - 1]}), min ${d.min} (${want.min}), max ${d.max} (${want.max}), mean ${d.mean} (${want.mean}); "${d.age}"; since start n ${snap.n}` : `${snap.samples.length} samples, ${texts.filter((x) => x === null).length} not matched to a line; record at ${at}`);

    // 3. Tile settings in the Inspector, each one undo entry.
    const id1 = tile1.id;
    await page.click(tileSel(id1));
    await page.waitForSelector('[data-testid=serial-tile-inspector]', { timeout: 3000 });
    // S6c1 (finding 19): every choice of the Tile Inspector's lists is shown whole in its field
    const cut = await page.evaluate(() => {
      const c = document.createElement('canvas').getContext('2d');
      const out = [];
      for (const sel of document.querySelectorAll('[data-testid=serial-tile-inspector] select')) {
        const cs = getComputedStyle(sel);
        c.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        const room = sel.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 20;
        for (const o of sel.options) {
          const w = c.measureText(o.text).width;
          if (w > room) out.push(`${sel.dataset.testid}: "${o.text}" ${Math.round(w)} > ${Math.round(room)} px`);
        }
      }
      return out;
    });
    record(G, 'the choices of the Tile Inspector fit their fields (finding 19)', cut.length === 0, cut.length ? cut.slice(0, 3).join('; ') : 'every option fits');
    const dec = async () => (await tileTexts(page, id1))?.value ?? '';
    const d0 = await dec();
    const labStart = (await tiles(page)).list[0].label;
    await page.selectOption('[data-testid=serial-ti-decimals]', '1');
    const d1 = await waitFor(page, async () => /^\d+\.\d$/.test(await dec()) && (await dec()), 2000);
    await page.selectOption('[data-testid=serial-ti-window]', '10000');
    await page.uncheck('[data-testid=serial-ti-show-mean]');
    const noMean = await waitFor(page, async () => !(await page.$(`${tileSel(id1)} [data-testid=serial-tile-mean]`)), 2000);
    await page.fill('[data-testid=serial-ti-label]', 'U10 temp');
    await page.click('[data-testid=serial-ti-unit]');
    const lab1 = (await tiles(page)).list[0].label;
    await undo(page); // label (typed as one entry)
    const lab0 = (await tiles(page)).list[0].label;
    await undo(page); // mean shown again
    const meanBack = await waitFor(page, () => page.$(`${tileSel(id1)} [data-testid=serial-tile-mean]`), 2000);
    await undo(page); // window
    const winBack = (await tiles(page)).list[0].windowMs === undefined;
    await undo(page); // decimals
    const decBack = await waitFor(page, async () => /^\d+\.\d\d$/.test(await dec()), 2000);
    await redo(page);
    const decRe = await waitFor(page, async () => /^\d+\.\d$/.test(await dec()), 2000);
    await redo(page);
    const winRe = (await tiles(page)).list[0].windowMs === 10000;
    record(G, 'tile settings (decimals, window, statistics, label) and their undo and redo', !!d1 && !!noMean && lab1 === 'U10 temp' && lab0 === labStart && !!meanBack && winBack && !!decBack && !!decRe && winRe,
      `value ${d0} → ${d1}; mean hidden ${!!noMean}; label "${labStart}" → "${lab1}" → undo "${lab0}"; undo brings back mean ${!!meanBack}, window ${winBack}, decimals ${!!decBack}; redo decimals ${!!decRe}, window ${winRe}`);
    await shot(page, 'values-1440-inspector');

    // 4. Pins in the logger editor: unpin, undo, redo, undo (V3a: "Edit the capture" opens the capture, so the editor
    // is opened from its logger).
    await page.evaluate(() => { const a = window.__serialLoggers.api; a.edit(a.list[0].id); });
    await page.waitForSelector('[data-testid=serial-logger-editor]', { timeout: 3000 });
    const pin = '[data-testid=serial-le-pin][data-column=temp]';
    const p0 = await page.getAttribute(pin, 'aria-pressed');
    await page.click(pin);
    const p1 = await waitFor(page, async () => (await tiles(page)).list.length === 0 && (await page.getAttribute(pin, 'aria-pressed')) === 'false', 2000);
    await undo(page);
    const p2 = await waitFor(page, async () => (await tiles(page)).list.length === 1 && (await page.getAttribute(pin, 'aria-pressed')) === 'true', 2000);
    await redo(page);
    const p3 = await waitFor(page, async () => (await tiles(page)).list.length === 0, 2000);
    await undo(page);
    const p4 = await waitFor(page, async () => (await tiles(page)).list.length === 1 && !!(await page.$(tileSel(id1))), 2000);
    record(G, 'the editor\'s pin takes the tile off and puts it back, with undo and redo', p0 === 'true' && !!p1 && !!p2 && !!p3 && !!p4, `pressed ${p0}; unpinned ${!!p1}, undo ${!!p2}, redo ${!!p3}, undo ${!!p4}`);
    await page.click('[data-testid=serial-le-close]').catch(() => undefined);

    // 5. A reload keeps the tiles (and the loggers; the leave warning is accepted as "Leave").
    const keep = JSON.stringify(await tiles(page));
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('[data-testid=serial-shell]', { timeout: 30000 });
    const back = JSON.stringify(await tiles(page));
    await page.click('[data-device=lab-board]').catch(() => undefined);
    const refill = await waitFor(page, async () => (await tileTexts(page, id1))?.state === 'number', 15000);
    record(G, 'a reload keeps the tiles, which fill again when the port opens', back === keep && !!refill, `${JSON.parse(back).list.length} tiles kept equal ${back === keep}; filled ${!!refill}`);

    // 6. Arduino-style lines: the weather station's offer, one click.
    await page.click('[data-testid=serial-port-menu]');
    await page.click('[data-testid=serial-menu-dev-weather-station]');
    const offered = await waitFor(page, () => page.isVisible('[data-testid=serial-values-offer]'), 12000);
    const offerText = offered ? await page.textContent('[data-testid=serial-values-offer]') : '';
    const nTiles = (await tiles(page)).list.length;
    const nLoggers = (await list(page)).length;
    if (offered) await page.click('[data-testid=serial-values-take]');
    // V2a (D509): a pairs capture of the labels and a tile of each on the port; no logger
    const wxLogger = await waitFor(page, async () => (await page.evaluate(() => window.__serial.hub.get().captures.list)).find((c) => c.kind === 'pairs'), 3000);
    const wxTiles = wxLogger ? (await tiles(page)).list.filter((x) => x.kind === 'value' && x.port === 'device:weather-station') : [];
    const filled = await waitFor(page, async () => {
      const all = await Promise.all(wxTiles.map((x) => tileTexts(page, x.id)));
      return all.every((x) => x?.state === 'number') && all;
    }, 8000);
    const lastWx = await page.evaluate((id) => {
      const m = window.__serial.client.mirrors.get(id);
      for (let n = m.end - 1; n >= m.first; n--) if (m.has(n) && /^temp=/.test(m.text(n))) return m.text(n);
      return '';
    }, WX);
    const lastVals = Object.fromEntries(lastWx.split(',').map((kv) => kv.split('=')));
    const matchWx = filled && wxTiles.every((x, i) => filled[i].value === lastVals[x.label]);
    const offerGone = !(await page.isVisible('[data-testid=serial-values-offer]').catch(() => false));
    const nLoggers2 = (await list(page)).length;
    record(G, 'Arduino-style lines offer their values in one click and their tiles fill (a pairs capture and tiles, no logger: D509)', !!offered && !!wxLogger && wxTiles.length === 3 && (await tiles(page)).list.length === nTiles + 3 && !!filled && !!matchWx && offerGone && nLoggers2 === nLoggers,
      `"${offerText}"; capture ${wxLogger?.id} (${wxLogger?.values?.map((v) => v.name).join(',')}), ${wxTiles.length} tiles, loggers ${nLoggers} → ${nLoggers2}; ${filled ? filled.map((x) => x.value).join(' ') : 'not filled'} vs "${lastWx}"; offer gone ${offerGone}`);
    await shot(page, 'values-1440-weather');

    // 7. The terminal menu over a selection: "Values in these lines" (one undo entry takes it back).
    // V2a (D509): the weather station's tiles from the offer go first (one undo entry), so the menu makes them again
    await page.evaluate(() => {
      const h = window.__serial.hub;
      h.set('tiles', { list: h.get().tiles.list.filter((t) => t.kind !== 'value' || t.port !== 'device:weather-station') }, 'clear');
    });
    const n7 = (await list(page)).length;
    const t7 = (await tiles(page)).list.length;
    await page.evaluate(() => window.__serial.view.selectAll());
    const row = await page.evaluate(() => {
      const r = [...document.querySelectorAll('[data-testid=serial-rows] > div')].filter((x) => !x.hidden && /temp=/.test(x.textContent)).pop();
      const b = r?.getBoundingClientRect();
      return b ? { x: b.left + 120, y: b.top + b.height / 2 } : null;
    });
    let menuOk = false, menuUndo = false;
    if (row) {
      await page.mouse.click(row.x, row.y, { button: 'right' });
      await page.waitForSelector('[data-testid=serial-menu-values-in]', { timeout: 3000 });
      await page.click('[data-testid=serial-menu-values-in]');
      menuOk = !!(await waitFor(page, async () => (await list(page)).length === n7 && (await tiles(page)).list.length === t7 + 3, 3000));
      await undo(page);
      menuUndo = !!(await waitFor(page, async () => (await list(page)).length === n7 && (await tiles(page)).list.length === t7, 3000));
    }
    await undo(page); // the tiles cleared above come back
    record(G, '"Values in these lines" from the terminal menu over a selection: 3 tiles, no logger (D509), one undo entry', menuOk && menuUndo, `row ${!!row}; added 3 tiles and no logger ${menuOk}; undone ${menuUndo}`);
    await page.keyboard.press('Escape');

    // 8. Themes and the phone width.
    for (const th of ['dark', 'hc']) {
      await page.click(`[data-testid=serial-theme-${th}]`);
      await page.waitForTimeout(400);
      await shot(page, `values-1440-${th}`);
    }
    const looks = await page.evaluate(() => {
      const el = document.querySelector('[data-testid=serial-tile]');
      const cs = getComputedStyle(el);
      return `${cs.backgroundColor}/${cs.color}`;
    });
    await page.click('[data-testid=serial-theme-light]');
    await page.waitForTimeout(300);
    const lightLook = await page.evaluate(() => {
      const cs = getComputedStyle(document.querySelector('[data-testid=serial-tile]'));
      return `${cs.backgroundColor}/${cs.color}`;
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(500);
    const phone = await page.evaluate(() => {
      const s = document.querySelector('[data-testid=serial-values]')?.getBoundingClientRect();
      const ul = document.querySelector('[data-testid=serial-values] ul');
      return { right: s?.right ?? NaN, vw: window.innerWidth, page: document.documentElement.scrollWidth, scrolls: ul ? ul.scrollWidth > ul.clientWidth : false, h: s?.height ?? NaN };
    });
    await shot(page, 'values-390');
    await page.setViewportSize({ width: 1440, height: 900 });
    record(G, 'tiles in Light, Dark and High Contrast; at 390 px the strip scrolls sideways inside the page', looks !== lightLook && phone.right <= phone.vw + 1 && phone.page <= phone.vw + 1 && phone.scrolls,
      `dark/hc ${looks} vs light ${lightLook}; 390 px: strip right ${f1(phone.right)} of ${phone.vw}, page ${phone.page} px wide, tiles scroll ${phone.scrolls}, ${f1(phone.h)} px high`);

    // 10. No logger runs: the screen lock is let go, no Web Lock, no leave warning, no chip.
    await page.evaluate(() => {
      const hub = window.__serial.hub;
      hub.set('loggers', { list: hub.get().loggers.list.map((e) => ({ ...e, on: false })) }, 'stop all');
    });
    const quiet = await waitFor(page, async () => (await page.evaluate(() => window.__serialValues.running())) === 0 && (await wake(page)).held === 0, 6000);
    const lockGone = await waitFor(page, async () => !(await lockHeld(page)), 3000);
    const leave2 = await leaveArmed(page);
    const chip2 = !!(await page.$('[data-testid=serial-awake]'));
    record(G, 'with every logger stopped the screen, the Web Lock and the leave warning are let go', !!quiet && !!lockGone && !leave2 && !chip2, `released ${!!quiet}, lock gone ${!!lockGone}, leave ${leave2}, chip ${chip2}`);
  } finally {
    await context.close();
  }
  await latencyRow(browser, base, bundle);
}

/** Frames with new lines over `ms`: chunk to frame (area terminal's B-LATENCY probe). */
async function latencyOver(page, ms) {
  await page.evaluate(() => {
    window.__serialProbe.lat = [];
    window.__serialProbe.last = -1;
  });
  await page.waitForTimeout(ms);
  return page.evaluate(() => window.__serialProbe.lat.slice());
}

const latText = (a) => `${a.length} frames: p50 ${f1(pct(a, 50))}, p95 ${f1(pct(a, 95))}, max ${f1(Math.max(...a))} ms`;

/**
 * 9. B-LATENCY of area terminal (the fire hose alone, followed) with four tiles: in a page of its own, first as area
 * terminal measures it, then with a watch logger of four captures on the hose, then with its four tiles shown.
 */
async function latencyRow(browser, base, bundle) {
  const { context, page } = await openArea(browser, base, G, { bundle, probe: true });
  try {
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    // as area terminal opens it: the lab board first, then the fire hose from the port menu
    await page.click('[data-device=lab-board]');
    await waitFor(page, async () => ((await mirrorOf(page, LAB))?.size ?? 0) > 5, 10000);
    await page.click('[data-testid=serial-port-menu]');
    await page.click('[data-testid=serial-menu-dev-fire-hose]');
    await waitFor(page, async () => ((await mirrorOf(page, HOSE))?.size ?? 0) > 20000, 15000);
    const base0 = await latencyOver(page, 8000);
    // V2a (D561): the hose's capture in the list and one tile of it: its port's watch runs the whole capture (as the
    // watch logger of four captures did before V2a); then its four tiles
    const hoseId = await page.evaluate(() => {
      const hub = window.__serial.hub;
      const list = hub.get().captures.list;
      const id = `c${list.length + 1}`;
      hub.set('captures', { list: [...list, { id, kind: 'regex', pattern: '^(?<seq>\\d{10}) (?<a>\\S)(?<b>\\S)(?<c>\\S)' }] }, 'hose capture');
      hub.set('tiles', { list: [{ kind: 'value', id: 'h0', port: 'device:fire-hose', portName: 'fire hose', value: 'seq', label: 'seq', unit: '', decimals: null, si: null, staleMs: null }] }, 'hose tile');
      return `w:device:fire-hose|${id}`;
    });
    await waitFor(page, async () => (await infos(page))[hoseId]?.state === 'running', 5000);
    await page.waitForTimeout(1000);
    const withLogger = await latencyOver(page, 8000);
    const lastDrawn = async () => {
      const rows = await drawnRows(page);
      const m = /^(\d{10}) /.exec(rows[rows.length - 1]?.text ?? '');
      return m ? Number(m[1]) : -1;
    };
    // the window made 95 px lower while following (as the strip appearing does): the view goes on following
    await page.setViewportSize({ width: 1440, height: 805 });
    await page.waitForTimeout(300);
    const r1 = await lastDrawn();
    await page.waitForTimeout(1000);
    const r2 = await lastDrawn();
    const f2 = await page.evaluate(() => window.__serial.view.following);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(500);
    await page.evaluate(() => {
      const add = ['seq', 'a', 'b', 'c'].map((c, i) => ({ kind: 'value', id: `h${i}`, port: 'device:fire-hose', portName: 'fire hose', value: c, label: c, unit: '', decimals: null, si: null, staleMs: null }));
      window.__serial.hub.set('tiles', { list: add }, 'hose tiles');
    });
    const hoseFilled = await waitFor(page, async () => (await tileTexts(page, 'h0'))?.state === 'number', 8000);
    const follows = await page.evaluate(() => window.__serial.view.following);
    const d1 = await lastDrawn();
    await page.waitForTimeout(1000);
    const d2 = await lastDrawn();
    const perf0 = await page.evaluate(() => window.__serialValues.perf());
    await startFrames(page);
    const lat = await latencyOver(page, 10000);
    const fr = await stopFrames(page);
    const perf1 = await page.evaluate(() => window.__serialValues.perf());
    const seq = await tileTexts(page, 'h0');
    const end = (await mirrorOf(page, HOSE)).end;
    const paints = perf1.paints - perf0.paints;
    const paintMs = paints ? (perf1.ms - perf0.ms) / paints : NaN;
    const seqNear = Math.abs(end - 1 - Number(String(seq?.value ?? '').replace(/\D/g, ''))) < 30000;
    record(G, 'the view goes on following the fire hose when the strip appears or the window changes size', follows && f2 && d2 - d1 > 5000 && r2 - r1 > 5000,
      `window 95 px lower: drawn ${r1} → ${r2} in 1 s, following ${f2}; the strip appearing: ${d1} → ${d2}, following ${follows}`);
    record(G, 'B-LATENCY at B-RATE (fire hose) with four tiles', !!hoseId && !!hoseFilled && lat.length > 100 && pct(lat, 95) <= 20 && seqNear,
      `with four tiles ${latText(lat)} (p95 ≤ 20); the hose alone ${latText(base0)}; with its watch and one tile ${latText(withLogger)}; frames p95 ${f1(pct(fr, 95))} ms; ${paints} paints of 4 tiles, ${paintMs.toFixed(2)} ms each (max ${f1(perf1.max)}); seq tile ${seq?.value} at store end ${end}`);
  } finally {
    await context.close();
  }
}
