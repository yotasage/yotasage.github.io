// Instrument control, the page in a browser: the checks of step C7e (dr1–dr14 on `#sim`): the cards and the bench
// view's fronts moved by dragging (a mouse, and a long press by touch emulation), with Alt+arrow keys and from a menu
// or a front's buttons; the two orders kept apart and over a reload, the rail's roster following the cards; and BL550:
// Connect and Disconnect, and Pause reading and Resume reading, keep one box (the same x, y and width) on the cards in
// both looks and in the sizes Standard, Detailed and Compact (its menu), and on the fronts. `c7eChecks` is called
// by check.mjs after C7b's checks (and alone with `--c7e`); it leaves the page as it found it (the page's own order,
// cards, the Screen look, 1280 × 900). Nothing is sent to a real instrument.

import { sleep, until } from './cdp.mjs';
import { PANELS, READ_PANELS } from './dom.mjs';

const FRONTS = `[...document.querySelectorAll('[data-testid="bench-front"]')]`;
const CARD_KEYS = `${PANELS}.map((p) => p.dataset.orderKey)`;
const FRONT_KEYS = `${FRONTS}.map((p) => p.dataset.orderKey)`;
const ROSTER = `[...document.querySelectorAll('[data-roster]')].map((b) => b.dataset.roster)`;
const SAVED = `(() => { const s = JSON.parse(localStorage.getItem('bench.settings') || '{}'); return { cards: s.cardOrder ?? null, fronts: s.frontOrder ?? null }; })()`;
const SAID = `(document.querySelector('[data-testid="bench-order-said"]') || { textContent: '' }).textContent`;
const LIFTED = `document.querySelectorAll('[data-lifted]').length`;
const card = (i) => `${PANELS}[${i}]`;
const front = (i) => `${FRONTS}[${i}]`;
/** A point on an item's head away from its buttons: the middle of its model's name. */
const GRIP = (item) => `(() => { const e = ${item}; if (!e) return null; const h = e.querySelector('h3'); h.scrollIntoView({ block: 'nearest' }); const r = h.getBoundingClientRect(); return { x: r.left + Math.min(20, r.width / 2), y: r.top + r.height / 2 }; })()`;
const MIDDLE = (item) => `(() => { const r = ${item}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`;
const BOX = (sel) => `(() => { const e = ${sel}; if (!e) return null; const r = e.getBoundingClientRect(); return { x: +r.left.toFixed(1), y: +r.top.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) }; })()`;
/** A button's box relative to `rel` (its card, front or menu), so a scroll between two looks changes nothing. */
const REL = (sel, rel) => `(() => { const e = ${sel}; if (!e) return null; const r = e.getBoundingClientRect(); const o = ${rel}.getBoundingClientRect(); return { x: +(r.left - o.left).toFixed(1), y: +(r.top - o.top).toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) }; })()`;
const same = (a, b) => a !== null && b !== null && Math.abs(a.x - b.x) <= 0.5 && Math.abs(a.y - b.y) <= 0.5 && Math.abs(a.w - b.w) <= 0.5;
const box = (b) => (b === null ? 'none' : `${b.x},${b.y} ${b.w}×${b.h}`);

async function mouse(page, type, p, extra = {}) {
  await page.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra });
}

/** A mouse drag from an item's head to `to`, in steps; `mid` runs while it is held over the target. */
async function drag(page, item, to, { mid = null, steps = 12 } = {}) {
  const from = await page.eval(GRIP(item));
  if (typeof to === 'function') to = await to();
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y });
  await mouse(page, 'mousePressed', from);
  for (let i = 1; i <= steps; i++) {
    await mouse(page, 'mouseMoved', { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps });
    await sleep(16);
  }
  await sleep(250);
  if (mid !== null) await mid();
  await mouse(page, 'mouseReleased', to);
  await sleep(450);
}

async function altKey(page, key) {
  const vk = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 }[key];
  const k = { key, code: key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: 1 };
  await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...k });
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
  await sleep(350);
}

async function shot(page, shots, name) {
  if (shots === null || shots === undefined) return;
  const { writeFileSync } = await import('node:fs');
  const path = await import('node:path');
  const m = await page.eval('({ w: innerWidth, h: innerHeight })');
  const scale = Math.min(1, 1000 / m.w);
  const r = await page.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: m.w, height: m.h, scale } });
  writeFileSync(path.join(shots, name), Buffer.from(r.data, 'base64'));
}

/** Cards or the bench view; the bench view at one front a row (the density an earlier part chose is put back at the end). */
async function view(page, v) {
  await page.click(`document.querySelector('[data-act="page-view"] [data-view="${v}"]')`);
  await until(`the ${v} view`, 4000, () => page.eval(v === 'bench' ? `document.querySelector('[data-testid="bench-deck"]') !== null` : `${PANELS}.length === 4`));
  if (v === 'bench' && await page.eval(`document.querySelector('[data-testid="bench-deck"]').dataset.density !== 'one'`)) {
    await page.click(`document.querySelector('[data-act="density"][data-density="one"]')`);
  }
  if (v === 'bench') await until('four fronts, one a row', 4000, () => page.eval(`${FRONTS}.length === 4 && document.querySelector('[data-testid="bench-deck"]').dataset.density === 'one'`));
  await sleep(300);
}

/** As check.mjs's `boot`, but in any order of the cards: four connected, the meters and one supply with a value. */
async function ready(page) {
  await until('four panels with a live value (any order)', 10000, async () => {
    const p = await page.eval(READ_PANELS);
    const v = (x) => /\d/.test((x.face === 'back' ? x.live.latency : x.model === 'HMC8012' ? x.live.value : x.live.u1) ?? '');
    return p.length === 4 && p.every((x) => x.status === 'connected') && p.filter((x) => x.model === 'HMC8012').every(v) && p.some((x) => x.model !== 'HMC8012' && v(x));
  });
}

async function reload(page, query = '') {
  await page.eval(`(() => { history.replaceState(null, '', location.pathname + ${JSON.stringify(query)} + '#sim'); return 1; })()`);
  await page.send('Page.reload', {}).catch(() => {});
  await sleep(300);
  await ready(page);
  await sleep(300);
}

/** The orders as the page had them before (none), as a reload finds them. */
async function clearOrders(page, density) {
  await page.eval(`(() => { const s = JSON.parse(localStorage.getItem('bench.settings') || '{"v":1}'); s.cardOrder = []; s.frontOrder = []; s.view = 'cards'; s.density = ${JSON.stringify(density)};
    localStorage.setItem('bench.settings', JSON.stringify(s)); localStorage.removeItem('bench.cards.size'); return 1; })()`);
}

/**
 * BL550 on one card or front (`item`, an expression; `scope` where its buttons are, the item itself or its open menu):
 * Pause reading then Resume reading, Disconnect then Connect, each pair's box before and after. `reopen` opens the
 * menu again where the buttons are in one (Compact).
 */
async function slots(page, item, { scope = item, reopen = null, linkToo = true } = {}) {
  const at = (act) => REL(`${scope}.querySelector('[data-act="${act}"]')`, scope);
  const status = (s) => until(`status ${s}`, 8000, () => page.eval(`${item}.dataset.status === '${s}'`));
  const out = {};
  if (reopen !== null) await reopen();
  const logging = await page.eval(`${item}.dataset.logging !== undefined`);
  out.give = await page.eval(at('give'));
  await page.click(`${scope}.querySelector('[data-act="give"]')`);
  await status('paused');
  if (reopen !== null) await reopen();
  out.take = await page.eval(at('take'));
  await page.click(`${scope}.querySelector('[data-act="take"]')`);
  await status('connected');
  if (linkToo) {
    if (reopen !== null) await reopen();
    out.disconnect = await page.eval(at('disconnect'));
    await page.click(`${scope}.querySelector('[data-act="disconnect"]')`);
    await sleep(150);
    if (await page.eval(`document.querySelector('[data-act="disconnect-yes"]') !== null`)) await page.click(`document.querySelector('[data-act="disconnect-yes"]')`);
    await status('disconnected');
    if (reopen !== null) await reopen();
    out.connect = await page.eval(at('connect'));
    await page.click(`${scope}.querySelector('[data-act="connect"]')`);
    await status('connected');
    if (reopen !== null) await reopen();
    out.disconnect2 = await page.eval(at('disconnect'));
    if (logging && await page.eval(`${item}.dataset.logging === undefined`)) {
      const start = await page.eval(`${item}.querySelector('[data-act="start"]') !== null`);
      if (start) await page.click(`${item}.querySelector('[data-act="start"]')`);
    }
  }
  out.ok = same(out.give, out.take) && (!linkToo || (same(out.disconnect, out.connect) && same(out.connect, out.disconnect2)));
  out.text = `Pause ${box(out.give)} → Resume ${box(out.take)}${linkToo ? `; Disconnect ${box(out.disconnect)} → Connect ${box(out.connect)} → Disconnect ${box(out.disconnect2)}` : ''}`;
  return out;
}

export async function c7eChecks(page, { check, boot, shots }) {
  await page.size(1366, 768);
  const density0 = await page.eval(`(JSON.parse(localStorage.getItem('bench.settings') || '{}').density ?? null)`);
  await clearOrders(page, density0);
  await reload(page);
  const base = await page.eval(CARD_KEYS);
  const baseFronts = base.slice();

  // ---- dr1–dr3: meter 2 dragged to the end of the cards; the roster follows, the fronts do not ----------------------
  await drag(page, card(1), await page.eval(MIDDLE(card(3))), { mid: () => shot(page, shots, 'c7e-drag-mid.png') });
  await shot(page, shots, 'c7e-drag-after.png');
  const k1 = await page.eval(CARD_KEYS);
  const want1 = [base[0], base[2], base[3], base[1]];
  const saved1 = await page.eval(SAVED);
  const said1 = await page.eval(SAID);
  const lifted1 = await page.eval(LIFTED);
  const transforms = await page.eval(`${PANELS}.filter((p) => p.style.transform !== '').length`);
  check('dr1 meter 2 dragged by its head to the end of the cards takes place 4 of 4, kept in the settings, said, and every card settles',
    k1.join() === want1.join() && (saved1.cards ?? []).join() === want1.join() && /place 4 of 4/.test(said1) && lifted1 === 0 && transforms === 0,
    `cards ${k1.join(', ')} (from ${base.join(', ')}); saved ${JSON.stringify(saved1.cards)}; said "${said1}"; lifted ${lifted1}, transformed ${transforms}`);
  const roster1 = await page.eval(ROSTER);
  check('dr2 the rail\'s roster follows the cards\' order', roster1.join() === want1.join(), `roster ${roster1.join(', ')}`);
  await view(page, 'bench');
  const f1 = await page.eval(FRONT_KEYS);
  check('dr3 the bench view\'s fronts keep their own order (a card moved moves no front)', f1.join() === baseFronts.join() && (saved1.fronts ?? []).length === 0,
    `fronts ${f1.join(', ')}; saved front order ${JSON.stringify(saved1.fronts)}`);

  // ---- dr4: a front dragged in the bench view (a taller window: a front is about 500 px tall at one in a row) --------
  await page.size(1366, 1100);
  await sleep(400);
  await drag(page, front(0), () => page.eval(`(() => { const r = ${front(1)}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 40 }; })()`), { mid: () => shot(page, shots, 'c7e-front-mid.png') });
  const f4 = await page.eval(FRONT_KEYS);
  const want4 = [baseFronts[1], baseFronts[0], baseFronts[2], baseFronts[3]];
  const saved4 = await page.eval(SAVED);
  check('dr4 a front dragged by its head into the next one\'s place takes it; the cards\' order is untouched',
    f4.join() === want4.join() && (saved4.fronts ?? []).join() === want4.join() && (saved4.cards ?? []).join() === want1.join(),
    `fronts ${f4.join(', ')}; saved fronts ${JSON.stringify(saved4.fronts)}, cards ${JSON.stringify(saved4.cards)}; density ${await page.eval(`document.querySelector('[data-testid="bench-deck"]').dataset.density`)}`);
  await page.size(1366, 768);
  await sleep(300);

  // ---- dr5: a front's Move later, then Alt+ArrowUp on it; the focus stays on the moved front -------------------------
  const moved5 = await page.eval(`${front(0)}.dataset.orderKey`);
  await page.click(`${front(0)}.querySelector('[data-act="front-later"]')`);
  await sleep(350);
  const f5 = await page.eval(FRONT_KEYS);
  const FOCUS = `(() => { const a = document.activeElement; const f = a && a.closest('[data-order-key]'); return { act: a ? a.dataset.act : null, key: f ? f.dataset.orderKey : null }; })()`;
  const focus5 = await page.eval(FOCUS);
  await altKey(page, 'ArrowUp');
  const f5b = await page.eval(FRONT_KEYS);
  const focus5b = await page.eval(FOCUS);
  check('dr5 a front\'s Move later moves it one place later and Alt+ArrowUp on it back, the focus staying on it each time',
    f5[1] === moved5 && focus5.key === moved5 && focus5.act === 'front-later' && f5b.join() === want4.join() && focus5b.key === moved5 && focus5b.act === 'front-later',
    `after Move later ${f5.join(', ')} (focus ${JSON.stringify(focus5)}); after Alt+ArrowUp ${f5b.join(', ')} (focus ${JSON.stringify(focus5b)})`);

  // ---- dr6: BL550 on a front ----------------------------------------------------------------------------------------------
  // BL568: at 768 px of height Fit makes a front about 1 035 px wide, where its line wraps once logging stops (it needs
  // about 1 040 px for one line in every state; BL592): BL550's boxes are checked at the width they were made for.
  await page.size(1366, 900);
  await sleep(400);
  const s6 = await slots(page, front(0));
  await page.size(1366, 768);
  await sleep(400);
  check('dr6 BL550 on a front: Pause reading and Resume reading, and Disconnect and Connect, keep one box', s6.ok, s6.text);
  await view(page, 'cards');

  // ---- dr7: kept over a reload -------------------------------------------------------------------------------------------
  await reload(page);
  const k7 = await page.eval(CARD_KEYS);
  const r7 = await page.eval(ROSTER);
  await view(page, 'bench');
  const f7 = await page.eval(FRONT_KEYS);
  await view(page, 'cards');
  check('dr7 both orders are kept over a reload (cards, roster, fronts)', k7.join() === want1.join() && r7.join() === want1.join() && f7.join() === want4.join(),
    `cards ${k7.join(', ')}; roster ${r7.join(', ')}; fronts ${f7.join(', ')}`);

  // ---- dr8: Alt+ArrowLeft on a focused card, and Move earlier in its menu ------------------------------------------------
  const last = await page.eval(`${card(3)}.dataset.orderKey`);
  await page.eval(`${card(3)}.querySelector('[data-act="flip"]').focus()`);
  await altKey(page, 'ArrowLeft');
  const k8 = await page.eval(CARD_KEYS);
  const focus8 = await page.eval(`(() => { const a = document.activeElement; const f = a && a.closest('[data-order-key]'); return { act: a ? a.dataset.act : null, key: f ? f.dataset.orderKey : null }; })()`);
  const said8 = await page.eval(SAID);
  await page.click(`${card(2)}.querySelector('[data-act="card-more"]')`);
  await until('the card\'s menu', 3000, () => page.eval(`document.querySelector('[data-act="card-earlier"]') !== null`));
  const menu8 = await page.eval(`({ earlier: !document.querySelector('[data-act="card-earlier"]').disabled, later: !document.querySelector('[data-act="card-later"]').disabled })`);
  await page.click(`document.querySelector('[data-act="card-earlier"]')`);
  await sleep(400);
  const k8b = await page.eval(CARD_KEYS);
  const focus8b = await page.eval(`(() => { const a = document.activeElement; const f = a && a.closest('[data-order-key]'); return { act: a ? a.dataset.act : null, key: f ? f.dataset.orderKey : null }; })()`);
  check('dr8 Alt+ArrowLeft on a focused card moves it one place earlier, and Move earlier in its ⋯ menu once more; the focus stays on it (Details, then ⋯)',
    k8[2] === last && focus8.key === last && focus8.act === 'flip' && /place 3 of 4/.test(said8) && menu8.earlier && menu8.later && k8b[1] === last && focus8b.key === last && focus8b.act === 'card-more',
    `after Alt+ArrowLeft ${k8.join(', ')} (focus ${JSON.stringify(focus8)}, said "${said8}"); menu ${JSON.stringify(menu8)}; after Move earlier ${k8b.join(', ')} (focus ${JSON.stringify(focus8b)})`);

  // ---- dr9: held near the area's lower edge the area scrolls; Escape puts the drag back (the bench view: it scrolls) -
  await view(page, 'bench');
  const k9 = await page.eval(FRONT_KEYS);
  const SCROLLER = `document.querySelector('[data-testid="bench-deck"]')`;
  await page.eval(`(() => { ${SCROLLER}.scrollTop = 0; return 1; })()`);
  const edge = await page.eval(`(() => { const r = ${SCROLLER}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: Math.min(innerHeight, r.bottom) - 12, room: ${SCROLLER}.scrollHeight - ${SCROLLER}.clientHeight }; })()`);
  let scrolled = 0;
  await drag(page, front(0), { x: edge.x, y: edge.y }, {
    mid: async () => {
      const a = await page.eval(`${SCROLLER}.scrollTop`);
      await sleep(600);
      scrolled = (await page.eval(`${SCROLLER}.scrollTop`)) - a;
      await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
      await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
      await sleep(300);
    },
  });
  const k9b = await page.eval(FRONT_KEYS);
  const t9 = await page.eval(`${FRONTS}.filter((p) => p.style.transform !== '' || p.dataset.lifted !== undefined).length`);
  const said9 = await page.eval(SAID);
  await view(page, 'cards');
  check('dr9 a front held near the area\'s lower edge scrolls the area; Escape then puts it back: nothing moves, nothing is left lifted',
    scrolled > 40 && k9b.join() === k9.join() && t9 === 0 && /stays at place 1 of 4/.test(said9),
    `scrolled ${scrolled} px in 600 ms (room ${edge.room} px); before ${k9.join(', ')}, after ${k9b.join(', ')}; left transformed or lifted ${t9}; said "${said9}"`);

  // ---- dr10: by touch, a long press lifts; a quick swipe does not ----------------------------------------------------------
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  const touch = (type, p) => page.send('Input.dispatchTouchEvent', { type, touchPoints: p === null ? [] : [{ x: p.x, y: p.y, id: 1 }] });
  const k10 = await page.eval(CARD_KEYS);
  const g = await page.eval(GRIP(card(0)));
  await touch('touchStart', g);
  await touch('touchMove', { x: g.x, y: g.y + 40 });
  await sleep(500);
  const swipeLifted = await page.eval(LIFTED);
  await touch('touchEnd', null);
  await sleep(300);
  const k10a = await page.eval(CARD_KEYS);
  const g2 = await page.eval(GRIP(card(0)));
  const to10 = await page.eval(MIDDLE(card(1)));
  await touch('touchStart', g2);
  await sleep(250);
  const early = await page.eval(LIFTED);
  await sleep(350);
  const lifted10 = await page.eval(LIFTED);
  for (let i = 1; i <= 10; i++) {
    await touch('touchMove', { x: g2.x + ((to10.x - g2.x) * i) / 10, y: g2.y + ((to10.y - g2.y) * i) / 10 });
    await sleep(16);
  }
  await sleep(250);
  await touch('touchEnd', null);
  await sleep(450);
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  const k10b = await page.eval(CARD_KEYS);
  check('dr10 by touch a long press (400 ms) lifts the card and the finger moves it; a quick swipe lifts nothing',
    swipeLifted === 0 && k10a.join() === k10.join() && early === 0 && lifted10 === 1 && k10b[1] === k10[0] && k10b[0] === k10[1],
    `swipe: lifted ${swipeLifted}, order ${k10a.join(', ')}; press: lifted at 250 ms ${early}, at 600 ms ${lifted10}; after ${k10b.join(', ')}`);

  // ---- dr11–dr13: BL550 on the cards ------------------------------------------------------------------------------------------
  const looks = {};
  for (const look of ['screen', 'standard']) {
    await page.click(`document.querySelector('[data-act="look-tool"] [data-look="${look}"]')`);
    await sleep(400);
    looks[look] = await slots(page, card(0));
  }
  await page.click(`document.querySelector('[data-act="look-tool"] [data-look="screen"]')`);
  await sleep(300);
  check('dr11 BL550 on a Standard card (four in a row at 1366 px): Pause reading and Resume reading, and Disconnect and Connect, keep one box in the Screen and the Standard look',
    looks.screen.ok && looks.standard.ok, `Screen: ${looks.screen.text}; Standard: ${looks.standard.text}`);
  const icons = await page.eval(`(() => { const b = ${card(0)}.querySelector('[data-act="disconnect"] [data-lbl]'); return b ? b.getBoundingClientRect().width : -1; })()`);
  const cols = await page.eval(`getComputedStyle(document.querySelector('[data-testid="bench-card-grid"]')).getPropertyValue('--cols').trim()`);
  // Two in a row at 1000 px: each card over 400 px, the labels shown.
  await page.size(1000, 768);
  await sleep(600);
  const wide = await slots(page, card(0));
  const labelled = await page.eval(`(() => { const b = ${card(0)}.querySelector('[data-act="disconnect"] [data-lbl]'); return b ? b.getBoundingClientRect().width : 0; })()`);
  const cols2 = await page.eval(`getComputedStyle(document.querySelector('[data-testid="bench-card-grid"]')).getPropertyValue('--cols').trim()`);
  // Nothing of the row sticks out of the card (run 2: Start's size an hour pushed Disconnect 28.5 px past its edge).
  const over = await page.eval(`(() => { const a = ${card(0)}.querySelector('[data-slot="link"]').parentElement.parentElement; const r = a.getBoundingClientRect(); let o = 0; for (const e of a.querySelectorAll('button, [data-slot], [data-bytes]')) { const b = e.getBoundingClientRect(); if (b.width > 0) o = Math.max(o, b.right - r.right); } return +o.toFixed(1); })()`);
  await page.size(1366, 768);
  await sleep(300);
  check('dr12 BL550 on wider cards (two in a row at 1000 px, the labels shown, none past the card\'s edge): the same boxes; at 1366 px four in a row show the icons',
    wide.ok && labelled > 20 && over <= 0.5 && cols2 === '2' && icons >= 0 && icons <= 1 && cols === '4', `${wide.text}; columns ${cols2}, label width ${labelled.toFixed(1)} px, past the row's end ${over} px; at 1366 px columns ${cols}, label width ${icons} px`);

  await reload(page, '');
  const sizes = {};
  for (const s of ['standard', 'detailed', 'compact']) {
    await page.click(`document.querySelector('[data-act="card-size"] [data-size="${s}"]')`);
    await until(`cards ${s}`, 3000, () => page.eval(`${PANELS}.every((p) => (p.dataset.size ?? 'standard') === '${s}')`));
    await sleep(400);
    if (s !== 'compact') sizes[s] = await slots(page, card(0), { linkToo: s === 'detailed' });
    else {
      const reopen = async () => {
        if (await page.eval(`document.querySelector('[data-testid="card-acts"]') === null`)) await page.click(`${card(0)}.querySelector('[data-act="card-more"]')`);
        await until('the Compact card\'s menu', 3000, () => page.eval(`document.querySelector('[data-testid="card-acts"]') !== null`));
        await sleep(150);
      };
      sizes[s] = await slots(page, card(0), { scope: `document.querySelector('[data-testid="card-acts"]')`, reopen });
      await page.eval(`(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return 1; })()`);
    }
  }
  const order13 = await page.eval(CARD_KEYS);
  check('dr13 BL550 in the three sizes: Standard and Detailed on the card, Compact in its ⋯ menu, each pair keeps one box; the cards keep their order there too',
    sizes.standard.ok && sizes.detailed.ok && sizes.compact.ok && order13.join() === k10b.join(),
    `Standard: ${sizes.standard.text}; Detailed: ${sizes.detailed.text}; Compact: ${sizes.compact.text}; order ${order13.join(', ')}`);

  // ---- dr14: back to the page's own order -------------------------------------------------------------------------------------
  await clearOrders(page, density0);
  await reload(page, '');
  await page.size(1280, 900);
  await sleep(300);
  const k14 = await page.eval(CARD_KEYS);
  check('dr14 with the orders cleared the page has its own order again (meters first, each kind by serial)', k14.join() === base.join(), `cards ${k14.join(', ')}`);
}
