// Area `phone` (S5d1): the page at 390×844 and 360×740. The bottom bar opens Ports, Loggers and the Inspector as
// bottom sheets one at a time (focus in and back, Escape, the size button and a drag on the handle), the terminal
// behind keeps following; an example connects, "Log this value" by the long press's context menu opens the logger
// editor in the Inspector's sheet, the logger starts, stops and starts again from the Loggers sheet, its tile opens
// the tile settings, Save ▾ opens within the width; the send bar, find bar, values strip and status line fit with no
// sideways scroll of the page; every visible control is a 40 px target; text on the accent (D208) in Light, Dark
// and High Contrast; screenshots at 390 in Light and Dark.

import { record } from './lib.mjs';
import { f1, mirrorOf, openArea, shot, waitFor } from './ui-lib.mjs';
import { worstContrast } from './ui-logs.mjs';
import { screenFit } from '../kit/index.mjs';

const G = 'phone';
// The weather station: short lines (`temp=21.4,hum=48.2,press=1013.2` every 2 s) whose first value is in sight at a
// phone's width (the lab board's temperature sits past 390 px at the end of a long line; the terminal does not wrap).
const LAB = 'dev-weather-station';
const T1 = /temp=(-?\d+\.\d)/;

const open = (page, id) => page.evaluate((i) => {
  const el = document.getElementById(i);
  if (!el || el.hidden) return null;
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  return cs.display === 'none' || r.height < 10 ? null : { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), h: Math.round(r.height), pos: cs.position };
}, id);
const sheetOf = (page) => page.$eval('[data-testid=serial-shell]', (s) => ({ sheet: s.dataset.sheet ?? null, size: s.dataset.sheetSize ?? null }));
const focusIn = (page) => page.evaluate(() => {
  const a = document.activeElement;
  return a ? (a.getAttribute('data-testid') ?? (a.hasAttribute('data-sheet-title') ? `title:${a.textContent}` : a.tagName)) : null;
});
// The kit's measure (BL723): the screen's width against what is on the page, so a part that a box cuts off counts too
// (the shell hides its overflow, so the document's scrollWidth never grew). `sw` and `bw` are the width the page needs.
const pageWidth = (page) => screenFit(page).then((f) => ({ sw: f.pageWidth, bw: f.pageWidth, vw: f.width, ...(f.fits ? {} : { why: f.problems.join('; ') }) }));

/** Each bar's box and its own overflow (the toolbar row and the values strip scroll sideways by design, D232). */
function bars(page) {
  return page.evaluate(() => {
    const out = {};
    for (const [k, sel] of Object.entries({ send: '[data-testid=serial-send]', find: '[data-testid=serial-find]', values: '[data-testid=serial-values]', status: '[data-testid=serial-status-line]', nav: '[data-testid=serial-phone-nav]', toolbar: '[data-testid=serial-toolbar]' })) {
      const el = document.querySelector(sel);
      if (!el || el.getClientRects().length === 0) continue;
      const r = el.getBoundingClientRect();
      out[k] = { left: Math.round(r.left), right: Math.round(r.right), over: el.scrollWidth - el.clientWidth };
    }
    return out;
  });
}

/** Visible controls smaller than 40 × 40 px (a check box counts through its label). */
function smallTargets(page, scope = 'body') {
  return page.evaluate((sc) => {
    const out = [];
    const root = document.querySelector(sc) ?? document.body;
    for (const el of root.querySelectorAll('button, select, summary, a[href], [role=tab], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [role=option], input:not([type=hidden]):not([type=file]), textarea')) {
      if (el.closest('footer, [hidden], [inert]') || el.getClientRects().length === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      let r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) continue;
      if (el.matches('input[type=checkbox], input[type=radio]')) {
        const l = el.closest('label');
        if (!l) continue;
        r = l.getBoundingClientRect();
      }
      if (Math.round(r.width) < 40 || Math.round(r.height) < 40) out.push(`${el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? el.textContent.trim().slice(0, 14) ?? el.tagName} ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    return out;
  }, scope);
}

/** The centre of the newest drawn temperature (where a long press would land). */
function valueAt(page) {
  return page.evaluate((src) => {
    const re = new RegExp(src);
    const layer = document.querySelector('[data-testid=serial-layer]').getBoundingClientRect();
    const rows = [...document.querySelectorAll('[data-testid=serial-rows] > div')].filter((x) => !x.hidden && re.test(x.children[2]?.textContent ?? ''));
    const inSight = rows.filter((x) => { const b = x.getBoundingClientRect(); return b.top >= layer.top && b.bottom <= layer.bottom; });
    const r = inSight[inSight.length - 1];
    if (!r) return null;
    const x = r.children[2];
    const m = re.exec(x.textContent);
    const walker = document.createTreeWalker(x, NodeFilter.SHOW_TEXT);
    let off = m.index + 5, node = walker.nextNode();
    while (node && off >= node.length) { off -= node.length; node = walker.nextNode(); }
    if (!node) return null;
    const rg = document.createRange();
    rg.setStart(node, off);
    rg.setEnd(node, Math.min(node.length, off + 2));
    let b = rg.getBoundingClientRect();
    // a long line runs past a phone's width: the terminal scrolls sideways to the value (as a finger would)
    if (b.right > window.innerWidth - 24 || b.left < 0) {
      const sc = document.querySelector('[data-testid=serial-scroller]');
      sc.scrollLeft += b.left - window.innerWidth / 2;
      b = rg.getBoundingClientRect();
    }
    return { x: b.left + b.width / 2, y: b.top + b.height / 2, value: m[1], text: x.textContent };
  }, T1.source);
}

async function following(page) {
  const a = await mirrorOf(page, LAB);
  await page.waitForTimeout(2600);
  const b = await mirrorOf(page, LAB);
  const f = await page.evaluate(() => window.__serial.view?.following ?? null);
  return { grew: (b?.end ?? 0) - (a?.end ?? 0), following: f };
}

export async function runPhone(browser, base, bundle) {
  const { context, page } = await openArea(browser, base, G, { bundle, viewport: { width: 390, height: 844 } });
  try {
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    const w0 = await pageWidth(page);
    await shot(page, 'phone-390-start-light');
    record(G, '390 px: the start screen without sideways scroll', w0.sw <= 390 && w0.bw <= 390, JSON.stringify(w0));

    // 1. An example connects; the bottom bar is there.
    await page.click('[data-device=weather-station]');
    await waitFor(page, async () => (await mirrorOf(page, LAB))?.state === 'open', 8000);
    await waitFor(page, async () => !!(await valueAt(page)), 15000, 200);
    const navBtns = await page.$$eval('[data-testid=serial-phone-nav] button', (bs) => bs.map((b) => { const r = b.getBoundingClientRect(); return `${b.dataset.testid?.replace('serial-nav-', '')} ${Math.round(r.width)}×${Math.round(r.height)}`; }));
    const b1 = await bars(page);
    const w1 = await pageWidth(page);
    const fit = (k) => !b1[k] || (b1[k].left >= 0 && b1[k].right <= 390);
    record(G, '390 px: an example connects; the bottom bar holds Ports, Loggers and Inspector', navBtns.length === 3 && navBtns.every((s) => +s.split(' ')[1].split('×')[1] >= 40), navBtns.join(', '));
    record(G, '390 px: send bar, values strip, status line and toolbar within the width; no sideways scroll', ['send', 'status', 'toolbar', 'nav'].every(fit) && b1.send?.over <= 1 && b1.status?.over <= 1 && w1.sw <= 390,
      `${JSON.stringify(b1)}; page ${w1.sw}`);
    await shot(page, 'phone-390-terminal-light');

    // 2. Ports: a sheet over the terminal, the focus on its title; the terminal behind still follows; Escape closes
    // and the focus goes back to the bar's button.
    await page.click('[data-testid=serial-nav-ports]');
    const p1 = await waitFor(page, () => open(page, 'serial-left-pane'), 2000);
    const s1 = await sheetOf(page);
    const f1st = await focusIn(page);
    const portsRow = await page.isVisible('#serial-left-pane [data-testid=serial-ports]');
    const fol = await following(page);
    record(G, 'Ports opens as a half sheet above the bar, the focus on its title, the terminal behind following',
      !!p1 && p1.pos === 'fixed' && s1.sheet === 'left' && s1.size === 'half' && String(f1st).startsWith('title:') && portsRow && fol.grew > 0 && fol.following === true,
      `${JSON.stringify(p1)} ${JSON.stringify(s1)}; focus ${f1st}; ${fol.grew} new lines, following ${fol.following}`);
    await shot(page, 'phone-390-ports-light');
    await page.keyboard.press('Escape');
    const closed1 = await waitFor(page, async () => !(await open(page, 'serial-left-pane')), 2000);
    const back1 = await focusIn(page);
    record(G, 'Escape closes the sheet; the focus goes back to the bar\'s button', !!closed1 && back1 === 'serial-nav-ports', `closed ${!!closed1}; focus ${back1}`);

    // 3. "Log this value" by the long press (Chromium fires contextmenu at the finger), from the terminal's menu: the
    // logger editor opens in the Inspector's sheet; Start runs it.
    const at = await valueAt(page);
    const hitEl = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? `${e.tagName}.${e.className} ${e.getAttribute('data-testid') ?? ''}` : null; }, [at.x, at.y]);
    await page.mouse.click(at.x, at.y, { button: 'right' });
    if (!(await waitFor(page, () => page.isVisible('[data-testid=serial-term-menu]'), 3000))) throw new Error(`no menu at ${Math.round(at.x)},${Math.round(at.y)} on ${hitEl}`);
    const menuBox = await page.locator('[data-testid=serial-term-menu]').boundingBox();
    await page.click('[data-testid=serial-menu-log-value]');
    const ed = await waitFor(page, async () => (await page.isVisible('#serial-right-pane [data-testid=serial-logger-editor]')) && open(page, 'serial-right-pane'), 6000);
    const s2 = await sheetOf(page);
    const edFit = await page.evaluate(() => { const e = document.querySelector('[data-testid=serial-logger-editor]'); return { over: e.scrollWidth - e.clientWidth, right: Math.round(e.getBoundingClientRect().right) }; });
    const ready = await waitFor(page, () => page.isEnabled('[data-testid=serial-le-start]'), 8000);
    // V2a (D563): the value is picked (a capture of steps in the list)
    const pattern = await page.getAttribute('[data-testid=serial-le-value]:checked', 'data-value').catch(() => '') ?? '';
    await shot(page, 'phone-390-editor-light');
    record(G, '"Log this value" by the long press\'s menu opens the logger editor in the Inspector\'s sheet, within the width',
      !!ed && s2.sheet === 'right' && edFit.over <= 1 && edFit.right <= 390 && !!ready && /temp/.test(pattern) && !!menuBox && menuBox.x >= 0 && menuBox.x + menuBox.width <= 390,
      `value ${at.value}; ${JSON.stringify(ed)}; editor ${JSON.stringify(edFit)}; "${pattern}"; menu ${menuBox ? `${Math.round(menuBox.x)}–${Math.round(menuBox.x + menuBox.width)}` : '?'}`);
    await page.click('[data-testid=serial-le-start]');
    const running = await waitFor(page, () => page.evaluate(() => {
      const l = window.__serialLoggers?.infos?.() ?? null;
      return l ? Object.values(l).some((i) => i.state === 'running') : !!document.querySelector('[data-testid=serial-logger-row][data-state=running], [data-testid=serial-logger-row][data-state=writing]');
    }), 6000);

    // 4. Loggers: the sheet shows the logger; Stop, then Start again.
    if (await open(page, 'serial-right-pane')) await page.click('[data-testid=serial-sheet-close-right]');
    await page.click('[data-testid=serial-nav-loggers]');
    await waitFor(page, () => open(page, 'serial-left-pane'), 2000);
    const lgVisible = await page.isVisible('#serial-left-pane [data-testid=serial-loggers]');
    const rowSel = '#serial-left-pane [data-testid=serial-logger-row]';
    await page.waitForSelector(`${rowSel} [data-testid=serial-logger-stop]`, { timeout: 5000 }).catch(() => undefined);
    const st0 = await page.getAttribute(rowSel, 'data-state').catch(() => null);
    await page.click(`${rowSel} [data-testid=serial-logger-stop]`).catch(() => undefined);
    const stopped = await waitFor(page, () => page.$(`${rowSel} [data-testid=serial-logger-start]`), 5000);
    const st1 = await page.getAttribute(rowSel, 'data-state').catch(() => null);
    await page.click(`${rowSel} [data-testid=serial-logger-start]`).catch(() => undefined);
    const again = await waitFor(page, () => page.$(`${rowSel} [data-testid=serial-logger-stop]`), 5000);
    const st2 = await page.getAttribute(rowSel, 'data-state').catch(() => null);
    const lgSmall = await smallTargets(page, '#serial-left-pane');
    await shot(page, 'phone-390-loggers-light');
    record(G, 'the logger runs; the Loggers sheet stops it and starts it again', !!running && lgVisible && !!stopped && !!again,
      `states ${st0} → ${st1} → ${st2}`);
    record(G, 'every control in the Ports and Loggers sheet is a 40 px target', lgSmall.length === 0, lgSmall.slice(0, 6).join('; ') || 'all ≥ 40 px');
    await page.click('[data-testid=serial-sheet-close-left]');

    // 5. A tile opens the tile settings in the Inspector's sheet.
    const tile = await waitFor(page, () => page.$('[data-testid=serial-tile]'), 5000);
    if (tile) await tile.click();
    const ti = await waitFor(page, async () => (await page.isVisible('#serial-right-pane [data-testid=serial-tile-inspector]')) && open(page, 'serial-right-pane'), 6000);
    const tiFit = await page.evaluate(() => { const e = document.querySelector('[data-testid=serial-tile-inspector]'); return e ? e.scrollWidth - e.clientWidth : null; });
    const tiSmall = await smallTargets(page, '#serial-right-pane');
    await shot(page, 'phone-390-tile-light');
    record(G, 'a tile opens its settings in the Inspector\'s sheet, within the width, 40 px targets', !!tile && !!ti && tiFit <= 1 && tiSmall.length === 0,
      `tile ${!!tile}; ${JSON.stringify(ti)}; overflow ${tiFit}; small: ${tiSmall.slice(0, 5).join('; ') || 'none'}`);

    // 6. The size button and a drag on the handle: full, then half, then down to closed.
    await page.click('[data-testid=serial-sheet-size-right]');
    const full = await open(page, 'serial-right-pane');
    const head = await page.locator('[data-testid=serial-sheet-head-right]').boundingBox();
    // U1b (D386): the tabs fill the head's middle, so the drag starts on the grip's strip at the head's top
    await page.mouse.move(head.x + head.width / 2, head.y + 4);
    await page.mouse.down();
    await page.mouse.move(head.x + 40, head.y + 130, { steps: 5 });
    await page.mouse.up();
    const half = await sheetOf(page);
    const hb = await page.locator('[data-testid=serial-sheet-head-right]').boundingBox();
    await page.mouse.move(hb.x + hb.width / 2, hb.y + 4);
    await page.mouse.down();
    await page.mouse.move(hb.x + 40, hb.y + 160, { steps: 5 });
    await page.mouse.up();
    const gone = await waitFor(page, async () => !(await open(page, 'serial-right-pane')), 2000);
    record(G, 'the size button makes the sheet full height; a drag down makes it half, another closes it', !!full && full.h > 600 && half.size === 'half' && !!gone,
      `full ${full?.h} px; after the first drag ${half.size}; closed ${!!gone}`);

    // 7. The Inspector's own button: the port (after the tile is let go).
    await page.evaluate(() => window.__serialValues?.api?.select?.(null));
    // U4b (BL607): the tile no longer closes the logger editor, so the editor that step 3 opened is closed here too
    await page.evaluate(() => window.__serialLoggers?.api?.closeEditor?.());
    await page.click('[data-testid=serial-nav-inspector]');
    const port = await waitFor(page, async () => (await page.isVisible('#serial-right-pane [data-testid=serial-inspector]')) && open(page, 'serial-right-pane'), 6000);
    const portSmall = await smallTargets(page, '#serial-right-pane');
    await shot(page, 'phone-390-inspector-light');
    record(G, 'Inspector opens the port\'s settings as a sheet', !!port, JSON.stringify(port));
    record(G, 'every control in the port Inspector\'s sheet is a 40 px target', portSmall.length === 0, portSmall.slice(0, 6).join('; ') || 'all ≥ 40 px');
    await page.click('[data-testid=serial-nav-inspector]');
    await waitFor(page, async () => !(await open(page, 'serial-right-pane')), 2000);

    // 8. Save ▾ within the width; Find opens a bar that fits.
    await page.click('[data-testid=serial-save-menu]');
    const menu = await waitFor(page, () => page.evaluate(() => {
      const m = [...document.querySelectorAll('[role=menu]')].find((x) => x.getClientRects().length);
      if (!m) return null;
      const r = m.getBoundingClientRect();
      return { left: Math.round(r.left), right: Math.round(r.right), items: m.querySelectorAll('[role^=menuitem]').length };
    }), 3000);
    const menuSmall = await smallTargets(page, '[role=menu]');
    await shot(page, 'phone-390-save-light');
    await page.keyboard.press('Escape');
    record(G, 'Save ▾ opens within the width with 40 px items', !!menu && menu.left >= 0 && menu.right <= 390 && menu.items >= 3 && menuSmall.length === 0,
      `${JSON.stringify(menu)}; small: ${menuSmall.slice(0, 4).join('; ') || 'none'}`);
    await page.click('[data-testid=serial-tb-find]');
    await page.waitForSelector('[data-testid=serial-find]', { timeout: 3000 });
    await page.fill('[data-testid=serial-find-field]', 'temp');
    await page.waitForTimeout(300);
    const b2 = await bars(page);
    const w2 = await pageWidth(page);
    const small = await smallTargets(page, '[data-testid=serial-shell]');
    await shot(page, 'phone-390-find-light');
    record(G, '390 px: the find bar, send bar, values strip and status line fit; no sideways scroll', ['find', 'send', 'status', 'values'].every((k) => b2[k] && b2[k].left >= 0 && b2[k].right <= 390) && b2.find.over <= 1 && b2.send.over <= 1 && b2.status.over <= 1 && w2.sw <= 390,
      `${JSON.stringify(b2)}; page ${w2.sw}`);
    record(G, '390 px: every visible control of the page is a 40 px target', small.length === 0, small.slice(0, 8).join('; ') || 'all ≥ 40 px');
    await page.click('[data-testid=serial-find-close]');

    // 9. Text on the accent (D208): Send, typing on, "Log this value" and the new-lines pill in the three themes.
    await page.fill('[data-testid=serial-send-field]', 'help').catch(() => undefined);
    const cs = [];
    for (const th of ['light', 'dark', 'hc']) {
      await page.click(`[data-testid=serial-theme-${th}]`);
      await page.click('[data-testid=serial-type]').catch(() => undefined);
      // V3a: the selection's bar (Log this value, Capture this value) of the theme before goes first, so it covers no value
      await page.evaluate(() => window.__serial.view?.clearSelection?.());
      await waitFor(page, () => page.$eval('[data-testid=serial-pick-bar]', (b) => b.hidden).catch(() => true), 1500);
      const at2 = await valueAt(page);
      if (at2) await page.evaluate(([x, y]) => (window.__v3aHit = document.elementFromPoint(x, y)?.closest('[data-testid]')?.dataset.testid ?? null), [at2.x, at2.y]);
      if (at2) await page.mouse.dblclick(at2.x, at2.y);
      await page.evaluate(() => { const s = document.querySelector('[data-testid=serial-scroller]'); s.scrollTop = 0; s.dispatchEvent(new Event('scroll')); });
      await waitFor(page, () => page.isVisible('[data-testid=serial-pill]'), 3000);
      await page.waitForTimeout(150);
      const wc = await worstContrast(page, '[data-testid=serial-send-btn], [data-testid=serial-type][aria-pressed=true], [data-testid=serial-log-value]:not([hidden]), [data-testid=serial-pill]:not([hidden])');
      const seen = await page.evaluate(() => ['serial-send-btn', 'serial-log-value', 'serial-pill'].filter((k) => { const e = document.querySelector(`[data-testid=${k}]`); return e && !e.hidden && e.getClientRects().length; }).concat(document.querySelector('[data-testid=serial-type][aria-pressed=true]') ? ['serial-type'] : []));
      // text in the accent's own colour on the soft accent or the panel: the pressed \n and Echo, the toolbar's pressed
      // buttons, the prompt and the start screen's way back
      const soft = await worstContrast(page, '[data-testid=serial-send] [aria-pressed=true]:not([data-testid=serial-type]), [data-testid=serial-toolbar] [aria-pressed=true]');
      cs.push({ th, worst: wc.worst, at: wc.at, seen, soft, hit: await page.evaluate(() => window.__v3aHit) });
      if (th === 'hc') await shot(page, 'phone-390-accent-hc');
      await page.click('[data-testid=serial-type]').catch(() => undefined);
      await page.keyboard.press('Escape');
      await page.evaluate(() => window.__serial.view?.follow?.());
    }
    record(G, 'text on the accent (Send, typing on, Log this value, the new-lines pill) ≥ 4.5 in Light, Dark and High Contrast', cs.every((c) => c.worst >= 4.5 && c.seen.length >= 3),
      cs.map((c) => `${c.th} ${f1(c.worst)} ("${c.at}"; ${c.seen.join(',')}; at ${c.hit})`).join('; '));
    record(G, 'pressed toggles of the send bar and the toolbar (text on the soft accent) ≥ 4.5 in Light, Dark and High Contrast', cs.every((c) => c.soft.worst >= 4.5 && Number.isFinite(c.soft.worst)),
      cs.map((c) => `${c.th} ${f1(c.soft.worst)} ("${c.soft.at}")`).join('; '));

    // 10. Dark at 390: the terminal and the Ports sheet.
    await page.click('[data-testid=serial-theme-dark]');
    await page.waitForTimeout(200);
    await shot(page, 'phone-390-terminal-dark');
    await page.click('[data-testid=serial-nav-ports]');
    await page.waitForTimeout(300);
    await shot(page, 'phone-390-ports-dark');
    await page.click('[data-testid=serial-nav-ports]');
    await page.click('[data-testid=serial-theme-light]');

    // 11. 360×740: each sheet opens within the width; no sideways scroll.
    await page.setViewportSize({ width: 360, height: 740 });
    await page.waitForTimeout(300);
    const res = [];
    for (const [btn, pane] of [['ports', 'serial-left-pane'], ['loggers', 'serial-left-pane'], ['inspector', 'serial-right-pane']]) {
      await page.click(`[data-testid=serial-nav-${btn}]`);
      const o = await waitFor(page, () => open(page, pane), 3000);
      const w = await pageWidth(page);
      const sm = await smallTargets(page, `#${pane}`);
      res.push({ btn, ok: !!o && o.left >= 0 && o.right <= 360 && w.sw <= 360, h: o?.h, sw: w.sw, small: sm.length });
      await page.keyboard.press('Escape');
      await waitFor(page, async () => !(await open(page, pane)), 2000);
    }
    const b3 = await bars(page);
    const w3 = await pageWidth(page);
    await shot(page, 'phone-360-terminal-light');
    record(G, '360×740: Ports, Loggers and Inspector open within the width; the bars fit; no sideways scroll',
      res.every((r) => r.ok && r.small === 0) && ['send', 'status', 'nav'].every((k) => b3[k] && b3[k].right <= 360) && b3.send.over <= 1 && w3.sw <= 360,
      `${res.map((r) => `${r.btn} ${r.ok ? r.h : 'NO'} (${r.small} small)`).join(', ')}; ${JSON.stringify(b3)}; page ${w3.sw}`);

    // 12. Back to a wide window: no sheet, no bar, the panels where they were.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(300);
    const wide = await page.evaluate(() => ({ nav: !!document.querySelector('[data-testid=serial-phone-nav]'), sheet: document.querySelector('[data-testid=serial-shell]').dataset.sheet ?? null, mode: document.querySelector('[data-testid=serial-shell]').dataset.mode }));
    record(G, 'back at 1440 px: no bottom bar and no sheet', !wide.nav && wide.sheet === null && wide.mode === 'wide', JSON.stringify(wide));
  } finally {
    await context.close();
  }
}
