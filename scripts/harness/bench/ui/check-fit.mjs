// Instrument control, the page in a browser: the checks of BL568 (fit1–fit10 on `#sim`), the cards and the bench
// view's fronts fitted to the stage's height and the zoom (the owner's answers of 2026-12-18; docs/bench/notes-BL568.md).
// With four instruments the layout is as before (no needless shrinking); with two and with one (the others removed
// with Remove, shown again at the end) every card of the first row is whole within the stage at 1366 × 768 and
// 1280 × 720 in Detailed, Standard with its strip open and Compact; the zoom at 70 % and 130 % from Settings' Display
// card and the bar's button, Auto back to Fit, the zoom kept over a reload; the bench view's One per row and Two per
// row; 390 × 844 as before; no layout swinging (widths and the grid's style over 2 s). `fitChecks` is called by
// check.mjs alone with `--fit`. Nothing is sent to a real instrument.

import { sleep, until } from './cdp.mjs';
import { button, OVERFLOW, PANELS, READ_PANELS, TAB } from './dom.mjs';

const CONNECT = `document.querySelector('[data-testid="bench-connect"]')`;
const DIALOG = `document.querySelector('[data-testid="bench-remove"]')`;
const LIST = `document.querySelector('[data-testid="hidden-list"]')`;
const SIZES = `document.querySelector('[data-act="card-size"]')`;
const VIEW = (v) => `document.querySelector('[data-act="page-view"] [data-view="${v}"]')`;
const DENSITY = (d) => `document.querySelector('[data-act="density"][data-density="${d}"]')`;
const cardOf = (serial) => `${PANELS}.find((p) => p.querySelector('header b') !== null && p.querySelector('header b').textContent === ${JSON.stringify(serial)})`;
const RANGE = (where) => `document.querySelector('[data-testid="zoom-${where}"] [data-act="zoom-range"]')`;
const AUTO = (where) => `document.querySelector('[data-testid="zoom-${where}"] [data-act="zoom-auto"]')`;
const BAR = `document.querySelector('[data-testid="bench-connect"] [data-act="zoom"]')`;

/** The grid's (cards' or fronts') geometry, the scroller at its top. */
const READ = (grid) => `(() => { const g = document.querySelector('[data-testid="${grid}"]'); if (g === null) return null; const sc = g.dataset.testid === 'bench-card-grid' ? g.parentElement : g.closest('[data-testid="bench-deck"]'); sc.scrollTop = 0;
  const st = getComputedStyle(sc); const r = sc.getBoundingClientRect(); const pl = parseFloat(st.paddingLeft); const pr = parseFloat(st.paddingRight);
  const ps = [...g.children].filter((e) => e.getBoundingClientRect().height > 0); if (ps.length === 0) return null; const t0 = ps[0].getBoundingClientRect().top;
  const first = ps.filter((p) => Math.abs(p.getBoundingClientRect().top - t0) < 2); const gr = g.getBoundingClientRect(); const r1 = (x) => Math.round(x * 10) / 10;
  return { vis: r1(r.top + sc.clientTop + sc.clientHeight), bottom: r1(Math.max(...first.map((p) => p.getBoundingClientRect().bottom))), top: r1(t0),
    widths: ps.map((p) => r1(p.getBoundingClientRect().width)), lefts: ps.map((p) => r1(p.getBoundingClientRect().left)), n: ps.length, inRow: first.length,
    cols: Number(g.style.getPropertyValue('--cols') || 0), cap: g.style.getPropertyValue('--bn-card-w').trim(), room: sc.clientWidth - pl - pr,
    ml: r1(gr.left - (r.left + sc.clientLeft + pl)), mr: r1(r.left + sc.clientLeft + sc.clientWidth - pr - gr.right) }; })()`;
const CARDS = READ('bench-card-grid');
const FRONTS = READ('bench-front-grid');

/** useColumns before BL568 (lib/bench/view/fit.ts's columnsFor): as many as fit at `least`, evened out. */
function columns(count, room, least) {
  const most = Math.max(1, Math.floor((room + 12) / (least + 12)));
  return Math.max(1, Math.ceil(count / Math.ceil(count / most)));
}
const share = (room, cols) => (room - (cols - 1) * 12) / cols;
const near = (a, b, tol = 1.5) => Math.abs(a - b) <= tol;

export async function fitChecks(page, { check, shots }) {
  const shot = async (name) => {
    if (shots === null || shots === undefined) return;
    const m = await page.eval(`({ w: window.innerWidth, h: window.innerHeight })`);
    const scale = Math.min(1, 1000 / m.w);
    const r = await page.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: m.w, height: m.h, scale } });
    const { writeFileSync } = await import('node:fs');
    writeFileSync(`${shots}/${name}.png`, Buffer.from(r.data, 'base64'));
  };
  const settle = () => sleep(500);
  const cards = async (n) => {
    await until(`${n} connected cards with a value`, 20000, async () => {
      const p = await page.eval(READ_PANELS);
      return p.length === n && p.every((x) => x.status === 'connected') && /\d/.test(p[0].live.value ?? p[0].live.u1 ?? '');
    });
  };
  const reload = async (n) => {
    await page.send('Page.reload', {}).catch(() => {});
    await sleep(400);
    await cards(n);
    await settle();
  };
  const size = async (s) => {
    await page.click(`${SIZES}.querySelector('[data-size="${s}"]')`);
    await until(`cards ${s}`, 3000, () => page.eval(`${PANELS}.every((p) => (p.dataset.size ?? 'standard') === '${s}')`));
    await settle();
  };
  const folds = async (open) => {
    await page.eval(`(${PANELS}.forEach((p) => { const b = p.querySelector('[data-act="trend-fold"]'); if (b !== null && (b.getAttribute('aria-expanded') === 'true') !== ${open}) b.click(); }), 1)`);
    await settle();
  };
  const view = async (v) => {
    await page.click(VIEW(v));
    await until(`view ${v}`, 3000, () => page.eval(`document.querySelector('[data-testid="${v === 'bench' ? 'bench-deck' : 'bench-card-grid'}"]') !== null`));
    await settle();
  };
  const zoomFromSettings = async (z) => {
    await page.click(TAB('settings'));
    await until('the zoom row', 3000, () => page.eval(`${RANGE('settings')} !== null`));
    if (z === null) await page.click(AUTO('settings'));
    else await page.eval(`(() => { const e = ${RANGE('settings')}; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, '${z}'); e.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    await until(`zoom ${z}`, 3000, () => page.eval(`document.querySelector('[data-testid="zoom-settings"]').dataset.zoom === '${z === null ? 'fit' : z}'`));
    await page.click(TAB('instruments'));
    await settle();
  };
  const remove = async (serial, n) => {
    await page.click(`${cardOf(serial)}.querySelector('[data-act="card-more"]')`);
    await until('the card\'s menu', 3000, () => page.eval(`${cardOf(serial)}.querySelector('[data-act="remove"]') !== null`));
    await page.click(`${cardOf(serial)}.querySelector('[data-act="remove"]')`);
    await until('Remove\'s dialog', 3000, () => page.eval(`${DIALOG} !== null && ${DIALOG}.open`));
    await page.click(`${DIALOG}.querySelector('[data-act="remove-confirm"]')`);
    await until(`${n} cards`, 10000, () => page.eval(`${DIALOG} === null && ${PANELS}.length === ${n}`));
    await settle();
  };
  /** Every card (or front) of the first row whole within the stage, and Fit not narrower than needed. Where no
   * readable width is whole (a supply's Detailed card has about 400 px that do not scale), the narrowest card (`lo`);
   * where narrower is taller (a front flows under 706 px), the width as before. */
  const fits = (g, most, lo) => {
    const whole = g.bottom <= g.vis + 0.5;
    const full = near(g.widths[0], Math.min(most, share(g.room, g.inRow)), 2);
    const tight = g.vis - g.bottom < 40;
    const atLo = !whole && near(g.widths[0], lo, 1);
    const flows = !whole && lo === 720 && g.cap === '' && g.widths[0] < 706;
    const why = atLo ? ` (cannot be whole: ${(g.bottom - g.vis).toFixed(1)} px over at the narrowest)` : flows ? ' (cannot be whole: the front flows at this width; as before)' : '';
    return { ok: (whole && (full || tight)) || atLo || flows, whole,
      text: `bottom ${g.bottom} of ${g.vis} (${(g.vis - g.bottom).toFixed(1)} px left), width ${g.widths[0]}${full ? ' (the widest)' : ''}, cap ${g.cap || 'none'}, ${g.inRow} in the row${why}` };
  };
  /** The cards as they were before BL568 (no cap), read in the same frame, the cap put back. */
  const OLD = `(() => { const g = document.querySelector('[data-testid="bench-card-grid"]'); const cap = g.style.getPropertyValue('--bn-card-w'); g.style.removeProperty('--bn-card-w');
    const r = ${CARDS}; if (cap !== '') g.style.setProperty('--bn-card-w', cap); return r; })()`;

  await page.size(1366, 768);
  await page.eval(`(() => { localStorage.removeItem('bench.settings'); for (const k of ['bench.cards.fold', 'bench.cards.size']) localStorage.removeItem(k); sessionStorage.removeItem('bench.cards.flip'); sessionStorage.removeItem('bench.tab'); history.replaceState(null, '', location.pathname + '#sim'); return 1; })()`);
  await reload(4);
  const serials = (await page.eval(READ_PANELS)).map((p) => p.serial);

  // ---- fit1: four instruments: where the first row was whole before BL568, as before (no cap); where not, capped -----
  {
    const out = [];
    let ok = true;
    for (const [w, h] of [[1366, 768], [1280, 720]]) {
      await page.size(w, h);
      for (const s of ['standard', 'detailed', 'compact']) {
        await size(s);
        const g = await page.eval(CARDS);
        const old = await page.eval(OLD);
        const least = s === 'compact' ? 200 : 300;
        const cols = columns(4, old.room, least);
        const want = Math.min(s === 'compact' ? 260 : 720, share(old.room, cols));
        const wasWhole = old.bottom <= old.vis - 4;
        const f = fits(g, s === 'compact' ? 260 : 720, s === 'compact' ? 160 : 280);
        const good = g.cols === cols && old.widths.every((x) => near(x, want)) && (wasWhole ? g.cap === '' && g.widths.every((x) => near(x, want)) : g.cap !== '' && f.ok);
        ok = ok && good;
        out.push(`${w}×${h} ${s}: ${g.cols} a row; before ${old.widths[0]} px, bottom ${old.bottom}/${old.vis}${wasWhole ? ' (whole)' : ''}; now ${f.text}${good ? '' : ' FAILED'}`);
      }
    }
    check('fit1 four instruments: as before where the first row was whole, capped where not', ok, out.join('; '));
    await page.size(1366, 768);
    await size('standard');
  }

  // ---- fit2, fit3: two, then one instrument, in every size, at both laptop sizes -------------------------------------------
  const sizesFit = async (n, id) => {
    const out = [];
    let ok = true;
    for (const [w, h] of [[1366, 768], [1280, 720]]) {
      await page.size(w, h);
      for (const s of ['detailed', 'standard-open', 'compact']) {
        await size(s === 'standard-open' ? 'standard' : s);
        if (s === 'standard-open') await folds(true);
        const g = await page.eval(CARDS);
        const f = fits(g, s === 'compact' ? 260 : 720, s === 'compact' ? 160 : 280);
        const centred = Math.abs(g.ml - g.mr) <= 2;
        ok = ok && f.ok && centred && g.n === n;
        out.push(`${w}×${h} ${s}: ${f.text}, margins ${g.ml}/${g.mr}${f.ok && centred ? '' : ' FAILED'}`);
        if (w === 1366 && s === 'detailed') await shot(`fit-${n}-detailed-1366`);
        if (s === 'standard-open') await folds(false);
      }
    }
    await page.size(1366, 768);
    check(id, ok, out.join('; '));
  };
  await remove(serials[1], 3);
  await remove(serials[3], 2);
  await sizesFit(2, 'fit2 two instruments: the first row whole in the stage, centred');

  // ---- fit4: the zoom from Settings (70 %, 130 %), the bar's button, kept over a reload, Auto back to Fit ------------------
  {
    await size('standard');
    await folds(true);
    const fit = await page.eval(CARDS);
    const fitW = fit.widths[0];
    await zoomFromSettings(70);
    const z70 = await page.eval(CARDS);
    const want70 = Math.max(280, Math.floor(fitW * 0.7));
    await zoomFromSettings(130);
    const z130 = await page.eval(CARDS);
    const t130 = Math.floor(fitW * 1.3);
    const want130 = Math.min(t130, share(z130.room, columns(2, z130.room, t130)));
    const bar = await page.eval(`(() => { const b = ${BAR}; return b === null ? null : b.textContent.trim(); })()`);
    await shot('fit-zoom-130');
    await reload(2);
    const again = await page.eval(CARDS);
    const stored = await page.eval(`JSON.parse(localStorage.getItem('bench.settings') || '{}').zoom ?? null`);
    // Auto from the bar's own panel.
    await page.click(BAR);
    await until('the bar\'s zoom panel', 3000, () => page.eval(`${AUTO('bar')} !== null && ${AUTO('bar')}.offsetParent !== null`));
    const barValue = await page.eval(`${RANGE('bar')}.value`);
    await page.click(AUTO('bar'));
    await page.key('Escape', 'Escape', 27);
    await settle();
    const back = await page.eval(CARDS);
    const okZ = near(z70.widths[0], want70, 1.5) && near(z130.widths[0], want130, 1.5) && z130.widths[0] > fitW && bar === '130 %'
      && stored === 130 && near(again.widths[0], z130.widths[0], 1) && barValue === '130' && near(back.widths[0], fitW, 1) && back.cap === fit.cap;
    await folds(false);
    check('fit4 the zoom: 70 % and 130 % of the fitted width, kept over a reload, Auto back to Fit', okZ,
      `Fit ${fitW} px (cap ${fit.cap || 'none'}); 70 %: ${z70.widths[0]} (want ${want70}); 130 %: ${z130.widths[0]} (want ${want130.toFixed(1)}), bar says "${bar}"; after a reload stored ${stored}, ${again.widths[0]} px, the bar's slider at ${barValue}; Auto: ${back.widths[0]} px, cap ${back.cap || 'none'}`);
  }

  // ---- fit5: no swinging: over 2 s of readings the widths stay and the grid's style is not written ------------------------
  {
    await page.eval(`(() => { const g = document.querySelector('[data-testid="bench-card-grid"]'); window.__fitWrites = 0; window.__fitMo = new MutationObserver((l) => { window.__fitWrites += l.length; }); window.__fitMo.observe(g, { attributes: true, attributeFilter: ['style'] }); window.__fitW = []; window.__fitT = setInterval(() => window.__fitW.push(Math.round(g.firstElementChild.getBoundingClientRect().width * 10) / 10), 100); return 1; })()`);
    await sleep(2000);
    const r = await page.eval(`(() => { clearInterval(window.__fitT); window.__fitMo.disconnect(); return { writes: window.__fitWrites, widths: window.__fitW }; })()`);
    const set = [...new Set(r.widths)];
    check('fit5 no layout swinging', set.length === 1 && r.widths.length >= 15 && r.writes === 0, `${r.widths.length} samples over 2 s: width ${set.join(', ')} px; ${r.writes} writes of the grid's style`);
  }

  // ---- fit6: the bench view's One per row and Two per row with two instruments, and the zoom there ---------------------
  const deckFit = async (n, id) => {
    await view('bench');
    const out = [];
    let ok = true;
    for (const [w, h] of [[1366, 768], [1280, 720]]) {
      await page.size(w, h);
      for (const d of ['one', 'two']) {
        await page.click(DENSITY(d));
        await settle();
        const g = await page.eval(FRONTS);
        const f = fits(g, d === 'one' ? 1080 : Infinity, 720);
        const centred = Math.abs(g.ml - g.mr) <= 2;
        ok = ok && f.ok && centred && g.n === n;
        out.push(`${w}×${h} ${d}: ${f.text}, margins ${g.ml}/${g.mr}`);
        if (w === 1366 && d === 'one') await shot(`fit-${n}-deck-one-1366`);
      }
    }
    await page.size(1366, 768);
    await page.click(DENSITY('one'));
    await settle();
    const fitD = await page.eval(FRONTS);
    await zoomFromSettings(130);
    await view('bench');
    const zD = await page.eval(FRONTS);
    const wantD = Math.min(Math.floor(fitD.widths[0] * 1.3), fitD.room);
    await zoomFromSettings(null);
    await view('bench');
    const backD = await page.eval(FRONTS);
    const okZ = near(zD.widths[0], wantD, 1.5) && near(backD.widths[0], fitD.widths[0], 1);
    check(id, ok && okZ, `${out.join('; ')}; One at 130 %: ${zD.widths[0]} px (want ${wantD}), Auto: ${backD.widths[0]} (Fit ${fitD.widths[0]})`);
    await page.click(DENSITY('one'));
    await view('cards');
  };
  await deckFit(2, 'fit6 the bench view\'s fronts with two instruments: the first row whole, the zoom');

  await remove(serials[2], 1);
  await sizesFit(1, 'fit3 one instrument: the card whole in the stage, centred');
  await deckFit(1, 'fit7 the bench view\'s front with one instrument: whole, the zoom');

  // ---- fit8: Settings' row, its words in both looks of the page --------------------------------------------------------
  {
    await page.click(TAB('settings'));
    await until('the zoom row', 3000, () => page.eval(`${RANGE('settings')} !== null`));
    await page.eval(`(document.querySelector('[data-set="zoom-tool"]').scrollIntoView({ block: 'center' }), 1)`);
    await sleep(200);
    await shot('fit-settings');
    const row = await page.eval(`(() => { const r = document.querySelector('[data-set="zoom-tool"]'); const i = ${RANGE('settings')}; const a = ${AUTO('settings')};
      return { text: r.innerText.replace(/\\s+/g, ' '), min: i.min, max: i.max, step: i.step, value: i.value, pressed: a.getAttribute('aria-pressed'), label: i.getAttribute('aria-label'), valuetext: i.getAttribute('aria-valuetext') }; })()`);
    check('fit8 Settings\' Display card: the zoom row', row.min === '50' && row.max === '150' && row.step === '5' && row.value === '100' && row.pressed === 'true' && /Fit/.test(row.text) && row.label !== '' && /Fit/.test(row.valuetext),
      `"${row.text}", ${row.min}–${row.max} % by ${row.step}, at ${row.value}, Auto pressed ${row.pressed}, "${row.valuetext}"`);
    await page.click(TAB('instruments'));
    await settle();
  }

  // ---- fit9: a phone as before: one column, no sideways scroll, no cap; the bar's button hidden -------------------------
  {
    await size('standard');
    await page.size(390, 844, true);
    await settle();
    const g = await page.eval(CARDS);
    const o = await page.eval(OVERFLOW);
    const barShown = await page.eval(`${BAR} !== null && ${BAR}.getBoundingClientRect().width > 0`);
    check('fit9 390 × 844 as before', g.cap === '' && g.widths.every((w) => near(w, g.room, 2)) && o.scroll <= o.inner && !barShown,
      `card ${g.widths.join(', ')} px of ${g.room}, cap ${g.cap || 'none'}, page ${o.scroll} of ${o.inner} px wide, bar's zoom ${barShown ? 'shown' : 'hidden'}`);
    await page.size(1366, 768);
    await settle();
  }

  // ---- the three shown again, connected; four cards as at the start ---------------------------------------------------
  await page.click(TAB('settings'));
  for (const s of [serials[1], serials[2], serials[3]]) {
    await until('the hidden list', 5000, () => page.eval(`${LIST} !== null && ${LIST}.innerText.includes(${JSON.stringify(s)})`));
    await page.click(`[...${LIST}.querySelectorAll('li')].find((li) => li.innerText.includes(${JSON.stringify(s)})).querySelector('[data-act="hidden-show"]')`);
    await until('the row gone', 5000, () => page.eval(`${LIST} !== null && !${LIST}.innerText.includes(${JSON.stringify(s)})`));
  }
  await page.click(TAB('instruments'));
  await page.click(button(CONNECT, 'Connect all'));
  await cards(4);
  await settle();
  const g4 = await page.eval(CARDS);
  check('fit10 four again: as before', g4.n === 4 && g4.cap === '', `${g4.n} cards, ${g4.cols} a row, ${g4.widths[0]} px, cap ${g4.cap || 'none'}`);
  await page.eval(`(localStorage.removeItem('bench.settings'), localStorage.removeItem('bench.cards.size'), localStorage.removeItem('bench.cards.fold'), 1)`);
}
