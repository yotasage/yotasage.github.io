// Instrument control, the page in a browser: the checks of step C7f (rc1–rc8 on `#sim`, BL547's page part): Connect
// on a lost or not-answering instrument's card and front, in BL550's slot (the box Disconnect had while the link was
// up), with Disconnect in Pause reading's; "Next try 00:20" counting down from `InstrumentView.nextTry`; "Trying to connect…"
// and a disabled Connect while its port is tried; one press, one `connect` to the worker; the card back with
// Disconnect in the same box; the Standard look, option Sizes' Compact ⋯ menu, the bench view's front (the countdown
// on its plate), Bokmål and a phone's 390 px. The simulated bench cannot lose a link on the page's command, so the
// worker's state messages are made to say it (hook.mjs, as check-x4.mjs's x8 does); the worker's own side (the port's
// tries set back, `connect(key)` trying at once, the retry spacing) is checked by lib/bench/worker/reconnect.test.ts.
// `c7fChecks` is called by check.mjs after C7e's checks (and alone with `--c7f`); it leaves the page as it found it
// (cards, the Screen look, 1280 × 900, English). Nothing is sent to a real instrument.

import { sleep, until } from './cdp.mjs';
import { LANGUAGE, OVERFLOW, PANELS, THEME_GROUP } from './dom.mjs';
import { MESSAGE_HOOK } from './hook.mjs';

const M2 = 'HMC8012:SIM0002';
const CARD = `document.querySelector('[data-testid="bench-panel"][data-order-key="${M2}"]')`;
const FRONT = `document.querySelector('[data-testid="bench-front"][data-order-key="${M2}"]')`;
const MENU = `document.querySelector('[data-testid="card-acts"]')`;
const NEXT = (item) => `((${item}) && (${item}).querySelector('[data-testid="bench-next-try"]') ? (${item}).querySelector('[data-testid="bench-next-try"]').textContent.trim() : '')`;
const REL = (sel, rel) => `(() => { const e = ${sel}; if (!e) return null; const r = e.getBoundingClientRect(); const o = ${rel}.getBoundingClientRect(); return { x: +(r.left - o.left).toFixed(1), y: +(r.top - o.top).toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) }; })()`;
const same = (a, b) => a !== null && b !== null && Math.abs(a.x - b.x) <= 0.5 && Math.abs(a.y - b.y) <= 0.5 && Math.abs(a.w - b.w) <= 0.5;
const box = (b) => (b === null ? 'none' : `${b.x},${b.y} ${b.w}×${b.h}`);
/** The link's slot of `scope` and what is in it, and Disconnect beside it (outside the slot). */
const LINK = (scope) => `(() => { const s = ${scope}; if (!s) return null; const slot = s.querySelector('[data-slot="link"]'); const inSlot = slot ? slot.querySelector('button') : null;
  const beside = [...s.querySelectorAll('[data-act="disconnect"]')].filter((b) => !b.closest('[data-slot="link"]')).length;
  return { act: inSlot ? inSlot.dataset.act : '', disabled: inSlot ? inSlot.disabled : null, busy: inSlot ? inSlot.getAttribute('aria-busy') : null, beside }; })()`;

/** The worker's messages, made to say meter 2 is not answering (`window.__c7f`), and the page's `connect` commands. */
const RECORD = `(() => { if (window.__c7fSent) return; const sent = []; window.__c7fSent = sent; const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (m, ...rest) { try { if (m !== null && typeof m === 'object' && m.type === 'connect') sent.push(String(m.key)); } catch {} return post.call(this, m, ...rest); }; })()`;
const SETUP = `(() => {
  window.__c7f = { on: false, at: null, scanning: false };
  window.__patch = (m) => {
    const s = window.__c7f;
    if (m.type !== 'state' || !s.on) return;
    for (const i of m.state.instruments) if (i.key === ${JSON.stringify(M2)}) { i.status = 'notAnswering'; i.reason = 'noAnswer'; i.message = ''; i.nextTry = s.at; }
    if (s.scanning) m.state.busy = [...m.state.busy, { id: 990001, what: 'connecting', key: null, done: 0, total: 1, since: Date.now() }];
  };
  return true;
})()`;

async function fake(page, o) {
  await page.eval(`(() => { Object.assign(window.__c7f, ${JSON.stringify(o)}); return window.__replay(); })()`);
  await sleep(250);
}
const lost = (page, secs) => fake(page, { on: true, at: Date.now() + secs * 1000, scanning: false });
const back = (page) => fake(page, { on: false, at: null, scanning: false });

/** A picture of the window (at most 1000 px wide) with `item` in sight. */
async function shot(page, shots, name, item = null) {
  if (shots === null || shots === undefined) return;
  if (item !== null) {
    await page.eval(`(() => { (${item}).scrollIntoView({ block: 'center' }); return 1; })()`);
    await sleep(200);
  }
  const { writeFileSync } = await import('node:fs');
  const path = await import('node:path');
  const m = await page.eval('({ w: innerWidth, h: innerHeight })');
  const scale = Math.min(1, 1000 / m.w);
  const r = await page.send('Page.captureScreenshot', scale < 1 ? { format: 'png', clip: { x: 0, y: 0, width: m.w, height: m.h, scale } } : { format: 'png' });
  writeFileSync(path.join(shots, name), Buffer.from(r.data, 'base64'));
}

async function reload(page, query = '') {
  // Out of option Sizes: the page as C7e left it (no card option kept for the tab).
  if (query === '') await page.eval(`(() => { sessionStorage.removeItem('bench.cards'); localStorage.removeItem('bench.cards.size'); return 1; })()`);
  await page.eval(`(() => { history.replaceState(null, '', location.pathname + ${JSON.stringify(query)} + '#sim'); return 1; })()`);
  await page.send('Page.reload', {}).catch(() => {});
  await sleep(300);
  await until('four connected cards', 12000, () => page.eval(`${PANELS}.length === 4 && ${PANELS}.every((p) => p.dataset.status === 'connected')`));
  await page.eval(SETUP);
  await sleep(400);
}

/** The two slots' buttons before, while not answering and after, on one card, front or menu: Pause reading then
 * Disconnect then Pause reading in the read slot's place, Disconnect then Connect then Disconnect in the link's. */
async function round(page, item, { scope = item, reopen = null } = {}) {
  const at = (slot, act) => REL(`${scope}.querySelector('[data-slot="${slot}"] [data-act="${act}"]')`, scope);
  if (reopen) await reopen();
  const before = await page.eval(at('link', 'disconnect'));
  const give = await page.eval(at('read', 'give'));
  await lost(page, 20);
  if (reopen) await reopen();
  const during = await page.eval(at('link', 'connect'));
  const dis = await page.eval(at('read', 'disconnect'));
  const link = await page.eval(LINK(scope));
  const next = await page.eval(NEXT(item));
  await back(page);
  if (reopen) await reopen();
  const after = await page.eval(at('link', 'disconnect'));
  const give2 = await page.eval(at('read', 'give'));
  const gone = await page.eval(NEXT(item));
  const ok = same(before, during) && same(during, after) && same(give, dis) && same(dis, give2) && link !== null && link.act === 'connect' && link.beside === 1
    && /^(Next try|Neste forsøk) 00:(19|20)$/.test(next) && gone === '';
  return { ok, text: `link: Disconnect ${box(before)} → Connect ${box(during)} → Disconnect ${box(after)}; read: Pause ${box(give)} → Disconnect ${box(dis)} → Pause ${box(give2)}; "${next}"${gone !== '' ? `, still "${gone}"` : ''}` };
}

export async function c7fChecks(page, { check, shots }) {
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: MESSAGE_HOOK });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: RECORD });
  await page.size(1366, 768);
  await reload(page);

  // ---- rc1: Connect in the slot's box, Disconnect beside it, the next try under the row ------------------------------
  const r1 = await round(page, CARD);
  await lost(page, 20);
  const live = await page.eval(`(() => { const e = ${CARD}.querySelector('[data-testid="bench-next-try"]'); return e ? e.closest('[role="status"], [aria-live]') === null : null; })()`);
  const others = await page.eval(`${PANELS}.filter((p) => p.dataset.orderKey !== ${JSON.stringify(M2)}).map((p) => p.dataset.status).join()`);
  await shot(page, shots, 'c7f-lost-card.png');
  check('rc1 a not-answering card has Connect in the box Disconnect had (BL550), Disconnect in Pause reading\'s, "Next try 00:20" under the row (not read out every second); back, Disconnect in the same box',
    r1.ok && live === true && others === 'connected,connected,connected', `${r1.text}; the countdown outside any live region: ${live}; the other cards ${others}`);

  // ---- rc2: the countdown counts, mm:ss and hh:mm:ss -------------------------------------------------------------------
  const t1 = await page.eval(NEXT(CARD));
  await sleep(2000);
  const t2 = await page.eval(NEXT(CARD));
  const secs = (s) => { const m = /(\d\d):(\d\d)$/.exec(s); return m ? +m[1] * 60 + +m[2] : NaN; };
  const fell = secs(t1) - secs(t2);
  await lost(page, 3700);
  const hour = await page.eval(NEXT(CARD));
  check('rc2 "Next try" counts down each second (mm:ss), and past an hour as hh:mm:ss',
    fell >= 1 && fell <= 3 && /^Next try 01:01:(39|40)$/.test(hour), `"${t1}", 2 s later "${t2}" (${fell} s less); 3 700 s ahead: "${hour}"`);

  // ---- rc3: while its port is tried, Connect waits and says so; one press, one connect -------------------------------
  await fake(page, { at: null, scanning: true });
  const wait = await page.eval(LINK(CARD));
  const waitText = await page.eval(NEXT(CARD));
  await lost(page, 20);
  const sent0 = await page.eval('window.__c7fSent.length');
  await page.eval(`(() => { const b = ${CARD}.querySelector('[data-slot="link"] [data-act="connect"]'); b.click(); b.click(); return 1; })()`);
  await sleep(600);
  const sent = await page.eval(`window.__c7fSent.slice(${sent0})`);
  check('rc3 while its port is tried Connect is disabled and "Trying to connect…" shown; a double press sends one connect, for this instrument only',
    wait.act === 'connect' && wait.disabled === true && wait.busy === 'true' && waitText === 'Trying to connect…' && sent.length === 1 && sent[0] === M2,
    `while tried: Connect ${wait.disabled ? 'disabled' : 'enabled'} (aria-busy ${wait.busy}), "${waitText}"; two clicks sent ${JSON.stringify(sent)}`);

  // ---- rc4: the card comes back -----------------------------------------------------------------------------------------
  await back(page);
  const came = await page.eval(`({ status: ${CARD}.dataset.status, link: ${LINK(CARD)}, next: ${NEXT(CARD)} })`);
  check('rc4 the card comes back: connected, Disconnect in the slot, nothing beside it, no next try',
    came.status === 'connected' && came.link.act === 'disconnect' && came.link.beside === 0 && came.next === '', `status ${came.status}, slot ${came.link.act}, beside ${came.link.beside}, "${came.next}"`);

  // ---- rc5: the Standard look, and option Sizes' Detailed card and Compact ⋯ menu ---------------------------------------
  await page.click(`document.querySelector('[data-act="look-tool"] [data-look="standard"]')`);
  await sleep(500);
  const std = await round(page, CARD);
  await page.click(`document.querySelector('[data-act="look-tool"] [data-look="screen"]')`);
  await sleep(300);
  await reload(page, '?cards=sizes');
  const sizes = {};
  for (const s of ['detailed', 'compact']) {
    await page.click(`document.querySelector('[data-act="card-size"] [data-size="${s}"]')`);
    await until(`cards ${s}`, 3000, () => page.eval(`${PANELS}.every((p) => (p.dataset.size ?? 'standard') === '${s}')`));
    await sleep(400);
    if (s === 'detailed') sizes[s] = await round(page, CARD);
    else {
      const reopen = async () => {
        if (await page.eval(`${MENU} === null`)) await page.click(`${CARD}.querySelector('[data-act="card-more"]')`);
        await until('the Compact card\'s menu', 3000, () => page.eval(`${MENU} !== null`));
        await sleep(150);
      };
      sizes[s] = await round(page, CARD, { scope: MENU, reopen });
      await page.eval(`(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return 1; })()`);
    }
  }
  await page.click(`document.querySelector('[data-act="card-size"] [data-size="standard"]')`);
  await sleep(300);
  check('rc5 the same in the Standard look, in option Sizes\' Detailed card and in a Compact card\'s ⋯ menu (Disconnect in the second row, Connect in the third)',
    std.ok && sizes.detailed.ok && sizes.compact.ok, `Standard: ${std.text}; Detailed: ${sizes.detailed.text}; Compact: ${sizes.compact.text}`);
  await reload(page, '');

  // ---- rc6: a front: the same slot, the countdown on its plate -----------------------------------------------------------
  await page.click(`document.querySelector('[data-act="page-view"] [data-view="bench"]')`);
  await until('the bench view', 4000, () => page.eval(`${FRONT} !== null`));
  await sleep(500);
  const fr = await round(page, FRONT);
  await lost(page, 20);
  const plate = await page.eval(`(() => { const p = ${FRONT}.querySelector('[data-reason]'); return p ? p.innerText.replace(/\\s+/g, ' ').trim() : ''; })()`);
  await shot(page, shots, 'c7f-lost-front.png', FRONT);
  check('rc6 a not-answering front: Connect in the box Disconnect had, Disconnect in Pause reading\'s, "Next try" on its display\'s plate',
    fr.ok && /It stopped answering questions\. ?Next try 00:(19|20)$/.test(plate), `${fr.text}; the plate "${plate}"`);

  // ---- rc7: Bokmål ---------------------------------------------------------------------------------------------------------
  await page.click(LANGUAGE);
  await sleep(600);
  const nb = await page.eval(NEXT(FRONT));
  await page.click(`document.querySelector('[data-act="page-view"] [data-view="cards"]')`);
  await sleep(500);
  const nbCard = await page.eval(NEXT(CARD));
  await page.click(LANGUAGE);
  await sleep(500);
  check('rc7 in Bokmål "Neste forsøk 00:20"', /^Neste forsøk 00:(1\d|20)$/.test(nb) && /^Neste forsøk 00:(1\d|20)$/.test(nbCard), `front "${nb}", card "${nbCard}"`);

  // ---- rc8: a phone, 390 px: nothing overflows, the row stays inside the card ---------------------------------------------
  const phone = {};
  await back(page);
  await page.size(390, 844, true);
  await sleep(600);
  await page.eval(`(() => { ${CARD}.scrollIntoView({ block: 'center' }); return 1; })()`);
  await sleep(200);
  phone.cardRound = await round(page, CARD);
  await lost(page, 20);
  phone.cards = await page.eval(OVERFLOW);
  phone.over = await page.eval(`(() => { const c = ${CARD}; const r = c.getBoundingClientRect(); let o = 0; for (const e of c.querySelectorAll('button, [data-slot], [data-testid="bench-next-try"]')) { const b = e.getBoundingClientRect(); if (b.width > 0 && !e.closest('[aria-hidden="true"]')) o = Math.max(o, b.right - r.right, r.left - b.left); } return +o.toFixed(1); })()`);
  phone.link = await page.eval(LINK(CARD));
  const theme0 = await page.eval(`[...${THEME_GROUP}.querySelectorAll('button')].findIndex((b) => b.getAttribute('aria-pressed') === 'true')`);
  // The theme is picked at desktop width (at a phone's the app bar folds its switches away).
  for (const theme of ['light', 'dark']) {
    await page.size(1280, 900);
    await sleep(300);
    await page.click(`${THEME_GROUP}.querySelectorAll('button')[${theme === 'dark' ? 1 : 0}]`);
    await page.size(390, 844, true);
    await sleep(500);
    await shot(page, shots, `c7f-lost-phone-${theme}.png`, CARD);
  }
  await page.size(1280, 900);
  await sleep(300);
  if (theme0 >= 0) await page.click(`${THEME_GROUP}.querySelectorAll('button')[${theme0}]`);
  await page.click(`document.querySelector('[data-act="page-view"] [data-view="bench"]')`);
  await page.size(390, 844, true);
  await sleep(600);
  // At a phone's width the bench view shows one front at a time: meter 2's tab.
  if (await page.eval(`${FRONT} === null`)) {
    await page.click(`document.querySelector('[data-tab="${M2}"]')`);
    await until('meter 2\'s front', 3000, () => page.eval(`${FRONT} !== null`));
    await sleep(400);
  }
  await back(page);
  phone.frontRound = await round(page, FRONT);
  await lost(page, 20);
  phone.bench = await page.eval(OVERFLOW);
  phone.front = await page.eval(`(() => { const f = ${FRONT}; const r = f.getBoundingClientRect(); let o = 0; for (const e of f.querySelectorAll('button, [data-slot]')) { const b = e.getBoundingClientRect(); if (b.width > 0) o = Math.max(o, b.right - r.right, r.left - b.left); } return +o.toFixed(1); })()`);
  phone.frontLink = await page.eval(LINK(FRONT));
  await shot(page, shots, 'c7f-lost-front-phone.png', `${FRONT}.querySelector('h3')`);
  await page.size(1280, 900);
  await sleep(300);
  await page.click(`document.querySelector('[data-act="page-view"] [data-view="cards"]')`);
  await back(page);
  await sleep(300);
  check('rc8 at 390 px a not-answering card and front stick out nowhere (the page does not scroll sideways, the buttons inside them) and keep their slots\' boxes (the front\'s row wraps)',
    phone.cards.scroll <= phone.cards.inner && phone.bench.scroll <= phone.bench.inner && phone.over <= 0.5 && phone.link.act === 'connect' && phone.front <= 0.5 && phone.frontLink.act === 'connect' && phone.cardRound.ok && phone.frontRound.ok,
    `cards: scrollWidth ${phone.cards.scroll} in ${phone.cards.inner}, past the card's edge ${phone.over} px, slot ${phone.link.act}; bench view: scrollWidth ${phone.bench.scroll}, meter 2's front: past its edge ${phone.front} px, slot ${phone.frontLink.act}; the card's slots: ${phone.cardRound.text}; the front's: ${phone.frontRound.text}`);
  await page.eval(`(() => { window.__patch = null; return 1; })()`);
}
