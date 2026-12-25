// Instrument control, the page in a browser: the checks of step C7b (cx1–cx8 on `#sim`), the cards' trends and sizes
// the owner asked for (docs/bench/ui-combine.md, "C7"): every Standard card has the strip that folds away and the turn
// to a second side (the owner wanted both, 2026-12-16), the size switch (Compact, Standard, Detailed), and a reading
// costs no React commit. Since BL567 the experiments' option Sizes is the cards' one design (the owner, 2026-12-18): no
// switcher, and a link with `?cards=…` opens the page as any other (cx4, cx8). `c7Checks` is called by check.mjs after
// C6b's checks (and alone with `--c7`); `c7Cost` (`--c7 --cost`) measures what each size and trend costs.
// Step C7c adds cx9–cx12: how much a trend shows (the tool's length in Settings, an instrument's own in its inspector
// and from its trend's label) and an hour drawn from a ring the harness fills through the page's trend core
// (`window.__benchTrend`, there only on the simulated bench). BL567 adds cx13–cx14 and gives cx9–cx12 two windows:
// the trend under the display (`trend`, a minute by default) and the one on the turned side (`trendBack`, 15 minutes),
// each set from its own label's menu, Settings' row and the inspector's, an old saved `trend` read as the one under
// the display, and the core keeping the longer of the two.
// React's commits are counted through a stand-in for the DevTools hook (`__REACT_DEVTOOLS_GLOBAL_HOOK__`, which React
// calls on every commit, production builds too), installed before the page's scripts; the trend's draws by a wrapper
// of `clearRect` on the trend canvases. Nothing is sent to a real instrument.

import { sleep, until } from './cdp.mjs';
import { button, OVERFLOW, PANELS, SESSION, TAB, THEME_GROUP } from './dom.mjs';
import { choose, fill } from './check-view.mjs';

export const COMMIT_HOOK = `(() => {
  if (window.__REACT_DEVTOOLS_GLOBAL_HOOK__ !== undefined) return;
  window.__commits = 0;
  window.__draws = 0;
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { isDisabled: false, supportsFiber: true, renderers: new Map(), inject() { return 1; },
    onCommitFiberRoot() { window.__commits++; }, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, onScheduleFiberRoot() {}, setStrictMode() {}, checkDCE() {} };
  const clear = CanvasRenderingContext2D.prototype.clearRect;
  CanvasRenderingContext2D.prototype.clearRect = function (...a) { if (this.canvas && this.canvas.hasAttribute('data-trend-plot')) window.__draws++; return clear.apply(this, a); };
})()`;

/** The experiments' switcher, gone since BL567 (the checks say it is not there). */
const SWITCHER = `document.querySelector('[data-testid="bench-cards-switch"]')`;
const SIZES = `document.querySelector('[data-act="card-size"]')`;
const card = (i) => `${PANELS}[${i}]`;
/** Non-blank pixels of a canvas, in its upper half, lower half or all of it (-1: no canvas, or not sized). */
const PIX = (canvas, part = 'all') => `(() => { const c = ${canvas}; if (!c || !c.width || !c.height) return -1; const h = c.height;
  const y0 = '${part}' === 'bottom' ? Math.ceil(h / 2) : 0; const hh = '${part}' === 'all' ? h : Math.floor(h / 2);
  const d = c.getContext('2d').getImageData(0, y0, c.width, hh).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; return n; })()`;
const STRIP = (i, plot = 0) => `${card(i)}.querySelector('[data-trend-panel]:not([data-side]) canvas[data-trend-plot="${plot}"]')`;
const SIDE = (i, plot = 0) => `${card(i)}.querySelector('[data-trend-panel][data-side] canvas[data-trend-plot="${plot}"]')`;
const BOX = (i) => `(() => { const r = ${card(i)}.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top) }; })()`;
const TOPS = `${PANELS}.map((p) => Math.round(p.getBoundingClientRect().top))`;
const FIGS = (i) => `(() => { const f = ${card(i)}.querySelector('[data-testid="trend-figures"]'); if (f === null) return null; const o = {};
  for (const e of f.querySelectorAll('[data-tf]')) o[e.dataset.tf] = e.textContent; return o; })()`;
const STATE = `({ switcher: ${SWITCHER} !== null, pressed: (document.querySelector('[data-act="card-size"] [aria-pressed="true"]') || {}).dataset?.size ?? null,
  sizes: ${SIZES} !== null, fold: document.querySelectorAll('[data-act="trend-fold"]').length, flip: document.querySelectorAll('[data-act="trend-flip"]').length,
  panels: document.querySelectorAll('[data-trend-panel]').length, sized: document.querySelectorAll('[data-testid="bench-panel"][data-size]').length,
  actions: ${PANELS}.filter((p) => p.querySelector('[data-act="flip"]') !== null && p.querySelector('[data-live="frows"], [data-act="stop"], [data-act="disconnect"]') !== null).length })`;

/** The page again at `query` ('' as a rule; an old `?cards=…` link in cx4), the cards' storage cleared first. */
async function open(page, boot, query, { keep = false } = {}) {
  await page.eval(`(() => { ${keep ? '' : `for (const k of ['bench.cards.fold', 'bench.cards.size']) localStorage.removeItem(k); for (const k of ['bench.cards', 'bench.cards.flip']) sessionStorage.removeItem(k);`}
    history.replaceState(null, '', location.pathname + ${JSON.stringify(query)} + '#sim'); return 1; })()`);
  await page.send('Page.reload', {}).catch(() => {});
  await sleep(300);
  await boot(page);
}

async function logging(page) {
  if (await page.eval(`${PANELS}.every((p) => p.dataset.logging !== undefined)`)) return;
  await page.click(button(SESSION, 'Start all'));
  await until('four logging', 8000, () => page.eval(`${PANELS}.every((p) => p.dataset.logging !== undefined)`));
}

async function size(page, s) {
  await page.click(`${SIZES}.querySelector('[data-size="${s}"]')`);
  await until(`cards ${s}`, 3000, () => page.eval(`${PANELS}.every((p) => (p.dataset.size ?? 'standard') === '${s}')`));
  await sleep(400);
}

/** Over `ms` of logging: React's commits, the trend's draws, and meter 1's readings (its value's text changes). */
async function counts(page, ms) {
  await page.eval(`(() => { window.__reads = 0; const v = ${card(0)}.querySelector('[data-live="value"]'); if (window.__mo) window.__mo.disconnect();
    window.__mo = new MutationObserver(() => { window.__reads++; }); if (v) window.__mo.observe(v, { childList: true, characterData: true, subtree: true }); return 1; })()`);
  const a = await page.eval(`({ c: window.__commits, d: window.__draws })`);
  await sleep(ms);
  const b = await page.eval(`({ c: window.__commits, d: window.__draws, r: window.__reads })`);
  await page.eval(`(window.__mo && window.__mo.disconnect(), 1)`);
  return { commits: b.c - a.c, draws: b.d - a.d, reads: b.r };
}

// ---- C7c: the trend's length ---------------------------------------------------------------------------------------------
const SETTINGS = `document.querySelector('[data-testid="bench-settings"]')`;
/** A card's label of the trend under the display (the fold row's, or Detailed's) and (BL567) of the turned side's. */
const LEN = (i) => `${card(i)}.querySelector('[data-testid="trend-length-under"]')`;
const LENB = (i) => `${card(i)}.querySelector('[data-testid="trend-length-back"]')`;
const LABELS = `${PANELS}.map((p) => { const b = p.querySelector('[data-testid="trend-length-under"]'); return b === null ? null : b.textContent.trim(); })`;
const BACKS = `${PANELS}.map((p) => { const b = p.querySelector('[data-testid="trend-length-back"]'); return b === null ? null : b.textContent.trim(); })`;
/** The time axis' left end on card i's turned side. */
const AXISB = (i) => `(() => { const s = [...${card(i)}.querySelectorAll('[data-trend-panel][data-side] span')].find((e) => e.textContent.startsWith('−')); return s ? s.textContent : null; })()`;
/** The span each of the core's instruments keeps (minutes), by key. */
const SPANS = `(() => { const c = window.__benchTrend; if (!c) return null; const o = {}; for (const [k, r] of c.byKey) o[k] = r[0].span / 60000; return o; })()`;
const AXIS = (i) => `(() => { const s = [...${card(i)}.querySelectorAll('[data-trend-panel]:not([data-side]) span')].find((e) => e.textContent.startsWith('−')); return s ? s.textContent : null; })()`;
const STORED = `(() => { try { const s = JSON.parse(localStorage.getItem('bench.settings')); const own = {}; const ownB = {}; for (const [k, v] of Object.entries(s.levels || {})) { if (v.trend !== undefined) own[k] = v.trend; if (v.trendBack !== undefined) ownB[k] = v.trendBack; }
  return { tool: s.tool.trend, back: s.tool.trendBack, own, ownB }; } catch { return null; } })()`;
/** The core's key of card `i` (its model and serial). */
const KEY = (i) => `(() => { const p = ${card(i)}; const c = window.__benchTrend; if (!c) return null; return [...c.byKey.keys()].find((k) => p.querySelector('h3').textContent === k.split(':')[0] && p.innerText.includes(k.split(':').slice(1).join(':'))) ?? null; })()`;
/**
 * Fills `minutes` of every instrument's trend (or of `key`'s alone) through the page's core, as if the page had been
 * open that long: a meter at 5 readings a second, a supply at one, each near its newest value with a slow wobble of
 * 0.2 %; with `spikeAgo` (ms) one reading of the meters three times its size higher that long ago. Returns the readings and the spike's
 * time.
 */
const FILL = (minutes, key = null, spikeAgo = 0) => `(() => { const core = window.__benchTrend; if (!core) return null; const now = Date.now(); let n = 0; let spike = 0;
  for (const [k, rings] of core.byKey) { if (${JSON.stringify(key)} !== null && k !== ${JSON.stringify(key)}) continue; const step = rings.length === 1 ? 200 : 1000;
    for (const r of rings) { const v0 = r.size > 0 ? r.v(0) : NaN; const base = Number.isFinite(v0) && v0 !== 0 ? v0 : 1; r.clear();
      const t0 = now - ${minutes} * 60000 + step; const ts = ${spikeAgo} > 0 && rings.length === 1 ? t0 + Math.round((${minutes} * 60000 - ${spikeAgo}) / step) * step : -1;
      for (let t = t0; t < now - 300; t += step) { r.push(t, t === ts ? base + 3 * Math.abs(base) : base * (1 + 0.002 * Math.sin(t / 47000))); n++; }
      if (ts > 0) spike = ts; } }
  return { n, spike, now }; })()`;
/** A strip's canvas: where the line is drawn in the top quarter of its height (columns), and in its left tenth. */
const SHAPE = (canvas) => `(() => { const c = ${canvas}; if (!c || !c.width) return null; const ctx = c.getContext('2d'); const w = c.width; const h = c.height;
  const top = ctx.getImageData(0, 0, w, Math.max(1, Math.floor(h / 4))).data; const cols = new Set();
  for (let i = 3; i < top.length; i += 4) if (top[i] > 40) cols.add(((i - 3) / 4) % w);
  const left = ctx.getImageData(0, 0, Math.floor(w / 10), h).data; let l = 0; for (let i = 3; i < left.length; i += 4) if (left[i] > 40) l++;
  return { w, cols: [...cols].sort((a, b) => a - b), left: l }; })()`;
/** Per trend plot drawn: the time from its clear to its last stroke or fill (the whole draw of that plot, the
 * window's min–max per column included), collected for `ms`. */
const DRAW_TIMES = (ms) => `new Promise((done) => { const P = CanvasRenderingContext2D.prototype; const clear = P.clearRect; const stroke = P.stroke; const fillF = P.fill;
  const t0 = new Map(); const last = new Map(); const out = [];
  P.clearRect = function (...a) { if (this.canvas.hasAttribute('data-trend-plot')) { if (last.has(this.canvas)) out.push(last.get(this.canvas) - t0.get(this.canvas)); t0.set(this.canvas, performance.now()); last.delete(this.canvas); } return clear.apply(this, a); };
  P.stroke = function (...a) { const r = stroke.apply(this, a); if (t0.has(this.canvas)) last.set(this.canvas, performance.now()); return r; };
  P.fill = function (...a) { const r = fillF.apply(this, a); if (t0.has(this.canvas)) last.set(this.canvas, performance.now()); return r; };
  setTimeout(() => { for (const [c, t] of last) out.push(t - t0.get(c)); P.clearRect = clear; P.stroke = stroke; P.fill = fillF; out.sort((a, b) => a - b);
    done({ n: out.length, median: out.length ? out[out.length >> 1] : NaN, max: out.length ? out[out.length - 1] : NaN }); }, ${ms}); })`;

/** cx9–cx14 (steps C7c and BL567) while the four simulated instruments log. */
async function lengthChecks(page, { check, boot, shot, shots }) {
  const sel = (set) => `${SETTINGS}.querySelector('[data-set="${set}"] select')`;
  // ---- cx13: the defaults: under the display a minute, on the turned side 15 minutes, the core keeping 15 ------------
  await page.eval(`localStorage.removeItem('bench.settings'); 1`);
  await open(page, boot, '');
  await logging(page);
  await page.click(`${card(0)}.querySelector('[data-act="trend-fold"]')`);
  await until('the strip open', 3000, () => page.eval(`${STRIP(0)} !== null`));
  await sleep(600);
  const d = { under: await page.eval(LABELS), back: await page.eval(BACKS), ax: await page.eval(AXIS(0)), axB: await page.eval(AXISB(0)), spans: await page.eval(SPANS) };
  await page.click(TAB('settings'));
  await until('the trend rows', 3000, () => page.eval(`${sel('trend-back-tool')} !== null`));
  d.tool = await page.eval(`[${sel('trend-tool')}.value, ${sel('trend-back-tool')}.value, ${SETTINGS}.querySelector('[data-set="trend-tool"] span').textContent, ${SETTINGS}.querySelector('[data-set="trend-back-tool"] span').textContent]`);
  await shot('bl567-settings');
  const spanVals = d.spans === null ? [] : Object.values(d.spans);
  check('cx13 by default the trend under the display shows the last minute and the turned side the last 15 minutes; the core keeps 15',
    d.under.every((l) => l === 'Last minute') && d.back.every((l) => l === 'Last 15 min') && d.ax === '−1 min' && d.axB === '−15 min' && d.tool.join('|') === '1|15|Trend under the display|Trend on the turned side'
      && spanVals.length === 4 && spanVals.every((m) => m === 15),
    `labels under the display ${d.under.join(', ')}; on the turned side ${d.back.join(', ')}; meter 1's axes "${d.ax}" and "${d.axB}"; Settings: "${d.tool[2]}" ${d.tool[0]}, "${d.tool[3]}" ${d.tool[1]}; the core keeps ${spanVals.join(', ')} min`);

  // ---- cx9: the tool's two lengths in Settings' Display card: a choice, a custom length, kept, on every card's labels ----
  const opts = await page.eval(`[...${sel('trend-tool')}.options].map((o) => o.textContent)`);
  await choose(page, sel('trend-tool'), '15');
  await choose(page, sel('trend-back-tool'), '30');
  const s15 = await page.eval(STORED);
  await page.click(TAB('instruments'));
  await sleep(300);
  const l15 = await page.eval(LABELS);
  const b30 = await page.eval(BACKS);
  const spans30 = Object.values(await page.eval(SPANS));
  await page.click(TAB('settings'));
  await choose(page, sel('trend-tool'), 'custom');
  await fill(page, `${SETTINGS}.querySelector('[data-set="trend-tool"] [data-act="trend-custom"]')`, '2');
  await choose(page, `${SETTINGS}.querySelector('[data-set="trend-tool"] [data-act="trend-unit"]')`, 'h');
  const s120 = await page.eval(STORED);
  await fill(page, `${SETTINGS}.querySelector('[data-set="trend-tool"] [data-act="trend-custom"]')`, '25');
  const bad = await page.eval(`({ invalid: ${SETTINGS}.querySelector('[data-set="trend-tool"] [data-act="trend-custom"]').getAttribute('aria-invalid'), alert: (${SETTINGS}.querySelector('[data-set="trend-tool"] [role="alert"]') || {}).textContent ?? null })`);
  const sBad = await page.eval(STORED);
  await fill(page, `${SETTINGS}.querySelector('[data-set="trend-tool"] [data-act="trend-custom"]')`, '2');
  await page.click(TAB('instruments'));
  await sleep(300);
  const l120 = await page.eval(LABELS);
  const ax120 = await page.eval(AXIS(0));
  const spans120 = Object.values(await page.eval(SPANS));
  await open(page, boot, '', { keep: true });
  const lKept = await page.eval(LABELS);
  const bKept = await page.eval(BACKS);
  check('cx9 Settings\' Display card sets each window of every card: a choice, a custom length in hours, refused out of range, kept over a reload',
    opts.join('|') === '1 min|5 min|15 min|30 min|60 min|Custom…' && s15.tool === 15 && s15.back === 30 && l15.every((l) => l === 'Last 15 min') && b30.every((l) => l === 'Last 30 min') && spans30.every((m) => m === 30)
      && s120.tool === 120 && s120.back === 30 && bad.invalid === 'true' && bad.alert !== null && sBad.tool === 120
      && l120.every((l) => l === 'Last 2 h') && ax120 === '−2 h' && spans120.every((m) => m === 120) && lKept.every((l) => l === 'Last 2 h') && bKept.every((l) => l === 'Last 30 min'),
    `choices ${opts.join(', ')}; 15 under and 30 on the turned side → stored ${s15.tool} and ${s15.back}, labels ${l15.join(', ')} and ${b30.join(', ')}, the core keeps ${spans30.join(', ')} min; custom 2 hours → stored ${s120.tool}, labels ${l120.join(', ')}, the time axis "${ax120}", the core ${spans120.join(', ')} min; 25 hours: aria-invalid ${bad.invalid}, "${bad.alert}", stored ${sBad.tool}; after a reload ${lKept.join(', ')} and ${bKept.join(', ')}`);

  // ---- cx10: one instrument's own lengths in its inspector, "Use the tool's setting" first in each ---------------------------
  await page.click(`${card(0)}.querySelector('[data-act="flip"]')`);
  await until('the inspector\'s rows', 3000, () => page.eval(`document.querySelector('[data-own="trendBack"] select') !== null`));
  const first = await page.eval(`[document.querySelector('[data-own="trend"] select').options[0].textContent, document.querySelector('[data-own="trendBack"] select').options[0].textContent,
    document.querySelector('[data-own="trend"] span').textContent, document.querySelector('[data-own="trendBack"] span').textContent]`);
  await choose(page, `document.querySelector('[data-own="trend"] select')`, '5');
  await choose(page, `document.querySelector('[data-own="trendBack"] select')`, '60');
  const l5 = await page.eval(LABELS);
  const b60 = await page.eval(BACKS);
  const s5 = await page.eval(STORED);
  const key0 = await page.eval(KEY(0));
  const span0 = (await page.eval(SPANS))[key0];
  const differ = await page.eval(`(async () => { document.querySelector('[role="tab"][data-tab="settings"]').click(); await new Promise((r) => setTimeout(r, 300));
    const a = document.querySelector('[data-differ="trend"]'); const b = document.querySelector('[data-differ="trendBack"]'); const t = [a ? a.innerText : null, b ? b.innerText : null];
    document.querySelector('[role="tab"][data-tab="instruments"]').click(); return t; })()`);
  await sleep(300);
  // The inspector closed (it stands over the cards at the right), if it is still open.
  if (await page.eval(`${card(0)}.querySelector('[data-act="flip"]').getAttribute('aria-expanded')`) === 'true') await page.click(`${card(0)}.querySelector('[data-act="flip"]')`);
  await sleep(300);
  check('cx10 an instrument\'s own lengths in its inspector, one per window, with "Use the tool\'s setting" first, listed among the instruments that differ',
    first.join('|') === 'Use the tool’s setting (2 h)|Use the tool’s setting (30 min)|This card’s trend under the display|This card’s trend on the turned side'
      && l5[0] === 'Last 5 min' && l5.slice(1).every((l) => l === 'Last 2 h') && b60[0] === 'Last hour' && b60.slice(1).every((l) => l === 'Last 30 min')
      && Object.values(s5.own).join() === '5' && Object.values(s5.ownB).join() === '60' && span0 === 60
      && differ[0] !== null && /under the display: 5 min/.test(differ[0].replace(/\s+/g, ' ')) && differ[1] !== null && /turned side: 60 min/.test(differ[1].replace(/\s+/g, ' ')),
    `first choices "${first[0]}" and "${first[1]}" ("${first[2]}", "${first[3]}"); meter 1 at 5 min under and 60 on the turned side: labels ${l5.join(', ')} and ${b60.join(', ')}; stored ${JSON.stringify(s5.own)} and ${JSON.stringify(s5.ownB)}; the core keeps ${span0} min of it; Settings lists "${String(differ[0]).replace(/\s+/g, ' ')}" and "${String(differ[1]).replace(/\s+/g, ' ')}"`);

  // ---- cx11: each label's menu sets its own window (a supply): the strip's, then the turned side's; Escape closes it --------
  await page.click(LEN(2));
  await until('the menu', 3000, () => page.eval(`${LEN(2)}.parentElement.querySelector('[data-set="trend-length-menu"] select') !== null`));
  const mFirst = await page.eval(`(() => { const s = ${LEN(2)}.parentElement.querySelector('[data-set="trend-length-menu"] select'); return [s.options[0].textContent, s.getAttribute('aria-label')]; })()`);
  const t0 = Date.now();
  await choose(page, `${LEN(2)}.parentElement.querySelector('[data-set="trend-length-menu"] select')`, '5');
  await until('the label', 3000, () => page.eval(`${LABELS}[2] === 'Last 5 min'`));
  const ms = Date.now() - t0 - 250;
  const still = await page.eval(`${LEN(2)}.getAttribute('aria-expanded')`);
  await page.key('Escape', 'Escape', 27);
  await sleep(200);
  const closed = await page.eval(`${LEN(2)}.getAttribute('aria-expanded')`);
  const afterUnder = { under: await page.eval(`${LABELS}[2]`), back: await page.eval(`${BACKS}[2]`) };
  await page.click(`${card(2)}.querySelector('[data-act="trend-flip"]')`);
  await sleep(700);
  await page.click(LENB(2));
  await sleep(300);
  const sideMenu = await page.eval(`(() => { const s = ${LENB(2)}.parentElement.querySelector('[data-set="trend-length-menu"] select'); if (!s) return null; const r = s.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { value: s.value, first: s.options[0].textContent, label: s.getAttribute('aria-label'), onTop: e === s || s.contains(e) }; })()`);
  await choose(page, `${LENB(2)}.parentElement.querySelector('[data-set="trend-length-menu"] select')`, '60');
  await until('the turned side\'s label', 3000, () => page.eval(`${BACKS}[2] === 'Last hour'`));
  await shot('c7c-menu-side');
  await page.key('Escape', 'Escape', 27);
  await sleep(200);
  const axB2 = await page.eval(AXISB(2));
  await page.click(`${card(2)}.querySelector('[data-act="trend-flip"]')`);
  await sleep(600);
  const l11 = await page.eval(LABELS);
  const b11 = await page.eval(BACKS);
  const s11 = await page.eval(STORED);
  const key2 = await page.eval(KEY(2));
  check('cx11 each trend label opens a menu for its own window of that instrument (under the display, on the turned side); the label follows at once; Escape closes it',
    mFirst[0] === 'Use the tool’s setting (2 h)' && mFirst[1] === 'Trend under the display' && afterUnder.under === 'Last 5 min' && afterUnder.back === 'Last 30 min' && ms < 1000 && still === 'true' && closed === 'false'
      && sideMenu !== null && sideMenu.value === '' && sideMenu.first === 'Use the tool’s setting (30 min)' && sideMenu.label === 'Trend on the turned side' && sideMenu.onTop
      && l11[2] === 'Last 5 min' && b11[2] === 'Last hour' && b11[3] === 'Last 30 min' && axB2 === '−60 min' && s11.own[`i:${key2}`] === 5 && s11.ownB[`i:${key2}`] === 60,
    `the strip's menu "${mFirst[1]}", first choice "${mFirst[0]}"; supply 1 under the display at 5 min in ${ms} ms: labels "${afterUnder.under}" and on the turned side "${afterUnder.back}"; menu open after the choice ${still}, after Escape ${closed}; the turned side's menu ${sideMenu === null ? 'not found' : `"${sideMenu.label}", "${sideMenu.first}", on top ${sideMenu.onTop}`}, set to 60: labels ${l11.join(', ')} and ${b11.join(', ')}, axis "${axB2}"; stored ${s11.own[`i:${key2}`]} and ${s11.ownB[`i:${key2}`]}`);

  // ---- cx12: an hour drawn: a ring filled through the core, the spike of one reading shows, Detailed's figures --------------
  await page.click(LEN(0));
  await until('the menu', 3000, () => page.eval(`${LEN(0)}.parentElement.querySelector('[data-set="trend-length-menu"] select') !== null`));
  await choose(page, `${LEN(0)}.parentElement.querySelector('[data-set="trend-length-menu"] select')`, '60');
  await page.key('Escape', 'Escape', 27);
  const key = await page.eval(KEY(0));
  const filled = await page.eval(FILL(60, key, 25 * 60000));
  await sleep(1500);
  const lHour = await page.eval(`${LABELS}[0]`);
  const axHour = await page.eval(AXIS(0));
  const shape = await page.eval(SHAPE(STRIP(0)));
  const ring = await page.eval(`(() => { const r = window.__benchTrend.rings(${JSON.stringify(key)})[0]; return { size: r.size, cap: r.capacity, bytes: r.bytes }; })()`);
  const times = await page.eval(DRAW_TIMES(3000));
  const want = (60 - 25) / 60;
  const at = shape === null ? [] : shape.cols.map((c) => c / shape.w);
  const spikeSeen = at.some((f) => Math.abs(f - want) < 0.02);
  await shot('c7c-hour-light');
  if (shots) {
    await page.click(`${THEME_GROUP}.querySelectorAll('button')[1]`);
    await sleep(2600);
    await shot('c7c-hour-dark');
    await page.click(`${THEME_GROUP}.querySelectorAll('button')[0]`);
    await sleep(300);
  }
  // Detailed: the same hour's figures (no reload, the core keeps what it holds).
  await size(page, 'detailed');
  await sleep(1200);
  const figs = await page.eval(FIGS(0));
  const hi = await page.eval(`(${card(0)}.querySelector('[data-trend-panel][data-variant="detail"] [data-tl="hiA"]') || {}).textContent ?? null`);
  await shot('c7c-hour-detailed');
  // BL567: a minute under the display: Detailed's figures follow it (the spike 25 min back leaves the max), while the
  // core keeps the turned side's hour; then a minute on the turned side too gives the ring's room back.
  await page.click(LEN(0));
  await until('the menu', 3000, () => page.eval(`${LEN(0)}.parentElement.querySelector('[data-set="trend-length-menu"] select') !== null`));
  await choose(page, `${LEN(0)}.parentElement.querySelector('[data-set="trend-length-menu"] select')`, '1');
  await page.key('Escape', 'Escape', 27);
  await sleep(1200);
  const figsMin = await page.eval(FIGS(0));
  const hiMin = await page.eval(`(${card(0)}.querySelector('[data-trend-panel][data-variant="detail"] [data-tl="hiA"]') || {}).textContent ?? null`);
  const kept = await page.eval(`(() => { const r = window.__benchTrend.rings(${JSON.stringify(key)})[0]; return { size: r.size, span: r.span / 60000 }; })()`);
  await page.click(`${card(0)}.querySelector('[data-act="trend-flip"]')`);
  await sleep(700);
  await page.click(LENB(0));
  await until('the turned side\'s menu', 3000, () => page.eval(`${LENB(0)}.parentElement.querySelector('[data-set="trend-length-menu"] select') !== null`));
  await choose(page, `${LENB(0)}.parentElement.querySelector('[data-set="trend-length-menu"] select')`, '1');
  await page.key('Escape', 'Escape', 27);
  await page.click(`${card(0)}.querySelector('[data-act="trend-flip"]')`);
  await sleep(600);
  const small = await page.eval(`(() => { const r = window.__benchTrend.rings(${JSON.stringify(key)})[0]; return { size: r.size, cap: r.capacity, bytes: r.bytes, span: r.span / 60000 }; })()`);
  check('cx12 an hour of a meter at 5 readings a second is drawn as min–max per pixel column (a one-reading spike 25 min ago shows) and Detailed\'s figures cover it; a minute under the display narrows the figures while the core keeps the turned side\'s hour, and a minute on both gives the room back',
    filled !== null && filled.n >= 17900 && lHour === 'Last hour' && axHour === '−60 min' && shape !== null && spikeSeen && shape.cols.length < shape.w * 0.1 && shape.left > 20
      && figs !== null && figs.max0 === hi && /^(4\.9\d|5\.0\d) \/s$/.test(figs.rate) && ring.size > 17900 && times.n > 0 && times.max < 8
      && figsMin !== null && figsMin.max0 !== figs.max0 && figsMin.max0 === hiMin && kept.span === 60 && kept.size > 17900 && small.span === 1 && small.cap <= 1024 && small.bytes < ring.bytes / 16,
    `${filled === null ? 'no core' : `${filled.n} readings filled`}; label "${lHour}", axis "${axHour}"; the line in the top quarter at ${shape === null ? '–' : `${shape.cols.length} of ${shape.w} columns (spike expected at ${(want * 100).toFixed(1)} %, seen ${spikeSeen})`}, ${shape?.left ?? 0} pixels in the left tenth; ring ${ring.size} readings in ${ring.cap} (${(ring.bytes / 1024).toFixed(0)} KiB); a plot's draw ${times.median.toFixed(2)} ms median, ${times.max.toFixed(2)} ms at most over ${times.n} draws; Detailed: max ${figs?.max0} (the strip's ${hi}), mean ${figs?.mean0}, rate ${figs?.rate}; a minute under the display: max ${figsMin?.max0} (the panel's ${hiMin}), the core keeps ${kept.span} min (${kept.size} readings, its own hour on the turned side); a minute on both: ${small.size} readings in ${small.cap} (${(small.bytes / 1024).toFixed(1)} KiB)`);

  // ---- cx14: settings saved before BL567: the one `trend` is the length under the display, the turned side takes 15 ------
  await size(page, 'standard');
  await page.eval(`localStorage.setItem('bench.settings', JSON.stringify({ v: 1, tool: { trend: 5 }, levels: { ${JSON.stringify(`i:${key}`)}: { trend: 30 } } })); 1`);
  await open(page, boot, '', { keep: true });
  await sleep(500);
  const o = { under: await page.eval(LABELS), back: await page.eval(BACKS), spans: await page.eval(SPANS) };
  await page.click(TAB('settings'));
  await until('the trend rows', 3000, () => page.eval(`${sel('trend-back-tool')} !== null`));
  o.tool = await page.eval(`[${sel('trend-tool')}.value, ${sel('trend-back-tool')}.value]`);
  await page.click(TAB('instruments'));
  await sleep(300);
  const others = o.spans === null ? [] : Object.entries(o.spans).filter(([k]) => k !== key).map(([, m]) => m);
  check('cx14 settings saved before BL567 load sensibly: their one trend length is the one under the display, the turned side takes its 15 minutes',
    o.under[0] === 'Last 30 min' && o.under.slice(1).every((l) => l === 'Last 5 min') && o.back.every((l) => l === 'Last 15 min') && o.tool.join('|') === '5|15'
      && o.spans !== null && o.spans[key] === 30 && others.length === 3 && others.every((m) => m === 15),
    `stored { tool: { trend: 5 }, meter 1: { trend: 30 } }: labels under the display ${o.under.join(', ')}, on the turned side ${o.back.join(', ')}; Settings ${o.tool[0]} and ${o.tool[1]}; the core keeps meter 1 ${o.spans?.[key]} min, the others ${others.join(', ')}`);

  // Back to the defaults for what follows.
  await page.eval(`(() => { const s = JSON.parse(localStorage.getItem('bench.settings')); s.tool.trend = 1; s.tool.trendBack = 15; for (const v of Object.values(s.levels || {})) { delete v.trend; delete v.trendBack; } localStorage.setItem('bench.settings', JSON.stringify(s)); return 1; })()`);
}

export async function c7Checks(page, { check, boot, shots }) {
  const shot = async (name) => { if (shots !== null && shots !== undefined) await page.screenshot(`${shots}/${name}.png`); };
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: COMMIT_HOOK });
  await page.size(1366, 768);
  await page.eval(`localStorage.removeItem('bench.settings'); 1`);

  // ---- cx1: a Standard card's strip opens, is drawn while logging, is remembered over a reload, and folds --------------
  await open(page, boot, '');
  await logging(page);
  const s0 = await page.eval(STATE);
  await page.click(`${card(0)}.querySelector('[data-act="trend-fold"]')`);
  await until('the strip open', 3000, () => page.eval(`${STRIP(0)} !== null`));
  await sleep(1500);
  const px1 = await page.eval(PIX(STRIP(0)));
  const exp1 = await page.eval(`${card(0)}.querySelector('[data-act="trend-fold"]').getAttribute('aria-expanded')`);
  await shot('bl567-standard-strip');
  await open(page, boot, '', { keep: true });
  const kept = await page.eval(`${STRIP(0)} !== null`);
  await page.click(`${card(0)}.querySelector('[data-act="trend-fold"]')`);
  await until('the strip folded', 3000, () => page.eval(`${STRIP(0)} === null`));
  const exp2 = await page.eval(`${card(0)}.querySelector('[data-act="trend-fold"]').getAttribute('aria-expanded')`);
  check('cx1 a Standard card\'s strip opens, is drawn while logging, stays open over a reload, and folds', s0.fold === 4 && s0.flip === 4 && !s0.switcher && s0.sizes && s0.pressed === 'standard' && exp1 === 'true' && px1 > 30 && kept && exp2 === 'false',
    `${s0.fold} fold rows and ${s0.flip} turn buttons (both on every card, the owner's choice), no experiments' switcher (${!s0.switcher}), the size switch on "${s0.pressed}"; meter 1's strip aria-expanded ${exp1}, ${px1} non-blank pixels after 1.5 s; after a reload open again: ${kept}; folded: aria-expanded ${exp2}`);

  // ---- cx2: a supply's volts and amperes in their own lanes, in the strip and on the turned side ------------------------
  await logging(page);
  await page.click(`${card(2)}.querySelector('[data-act="trend-fold"]')`);
  await until('the supply\'s strip', 3000, () => page.eval(`${STRIP(2)} !== null`));
  await sleep(2000);
  const lane = { v: await page.eval(PIX(STRIP(2), 'top')), a: await page.eval(PIX(STRIP(2), 'bottom')),
    hi: await page.eval(`${card(2)}.querySelector('[data-trend-panel]:not([data-side]) [data-tl="hiA"]').textContent`),
    hiB: await page.eval(`${card(2)}.querySelector('[data-trend-panel]:not([data-side]) [data-tl="hiB"]').textContent`) };
  await page.click(`${card(2)}.querySelector('[data-act="trend-flip"]')`);
  await sleep(1500);
  // BL567: the turned side shows 15 minutes, so the few seconds logged so far are a short line at its right.
  const side = { v: await page.eval(PIX(SIDE(2), 'top')), a: await page.eval(PIX(SIDE(2), 'bottom')) };
  await shot('bl567-standard-turned');
  await page.click(`${card(2)}.querySelector('[data-act="trend-flip"]')`);
  await page.click(`${card(2)}.querySelector('[data-act="trend-fold"]')`);
  check('cx2 a supply\'s CH1 volts are drawn in their own lane above the amperes, in the strip and on the turned side', lane.v > 30 && lane.a > 30 && side.v > 15 && side.a > 15 && / V$/.test(lane.hi) && /A$/.test(lane.hiB),
    `supply 1 logging, CH1: strip volts lane ${lane.v} and amperes lane ${lane.a} non-blank pixels, labels "${lane.hi}" and "${lane.hiB}"; turned side volts ${side.v}, amperes ${side.a}`);

  // ---- cx3: a card turns to its trends and back, keeping its size -------------------------------------------------------
  const b0 = await page.eval(BOX(0));
  await page.click(`${card(0)}.querySelector('[data-act="trend-flip"]')`);
  await until('turned', 3000, () => page.eval(`${card(0)}.querySelector('[data-turn]').dataset.turn === 'back'`));
  await sleep(1200);
  const b1 = await page.eval(BOX(0));
  const px3 = await page.eval(PIX(SIDE(0)));
  const pressed = await page.eval(`${card(0)}.querySelector('[data-act="trend-flip"]').getAttribute('aria-pressed')`);
  await page.click(`${card(0)}.querySelector('[data-act="trend-flip"]')`);
  await until('back', 3000, () => page.eval(`${card(0)}.querySelector('[data-turn]').dataset.turn === 'front'`));
  await sleep(600);
  const b2 = await page.eval(BOX(0));
  const same = (a, b) => Math.abs(a.w - b.w) <= 1 && Math.abs(a.h - b.h) <= 1;
  check('cx3 a card turns to its trend and back, keeping its size', same(b0, b1) && same(b0, b2) && px3 > 30 && pressed === 'true',
    `meter 1 ${b0.w} × ${b0.h} px, turned ${b1.w} × ${b1.h} (aria-pressed ${pressed}, ${px3} non-blank pixels on its side), back ${b2.w} × ${b2.h}`);

  // ---- cx4: the size switch changes the cards at once; the experiments' old links open the page as any other ---------------
  const t0 = Date.now();
  await page.click(`${SIZES}.querySelector('[data-size="detailed"]')`);
  await until('detailed', 1000, () => page.eval(`${PANELS}.every((p) => p.dataset.size === 'detailed')`));
  const msDetailed = Date.now() - t0;
  const t1 = Date.now();
  await page.click(`${SIZES}.querySelector('[data-size="standard"]')`);
  await until('standard', 1000, () => page.eval(`${PANELS}.every((p) => p.dataset.size === undefined)`));
  const msStandard = Date.now() - t1;
  const links = {};
  for (const q of ['?cards=none', '?cards=trends', '?cards=sizes', '?cards=fold']) {
    // A visit that kept the experiments' option in sessionStorage too.
    await page.eval(`sessionStorage.setItem('bench.cards', 'none'); 1`);
    await open(page, boot, q, { keep: true });
    links[q] = await page.eval(STATE);
  }
  const linksOk = Object.values(links).every((x) => !x.switcher && x.sizes && x.pressed === 'standard' && x.fold === 4 && x.flip === 4 && x.sized === 0);
  check('cx4 the size switch changes the cards at once; a link with ?cards=… (and a visit that kept an option) opens the one design', msDetailed < 1000 && msStandard < 1000 && linksOk,
    `Detailed ${msDetailed} ms after the press, Standard again ${msStandard} ms; ${Object.entries(links).map(([q, x]) => `${q}: switcher ${x.switcher}, size "${x.pressed}", ${x.fold} fold rows, ${x.flip} turn buttons`).join('; ')}`);

  // ---- cx5: the three sizes; Compact fits more in a row, two in a row on a phone ----------------------------------------
  await open(page, boot, '');
  await logging(page);
  const seen = {};
  for (const s of ['standard', 'compact', 'detailed']) {
    await size(page, s);
    await sleep(600);
    const tops = await page.eval(TOPS);
    seen[s] = { n: tops.length, rows: new Set(tops).size, box: await page.eval(BOX(0)), state: await page.eval(STATE),
      compact: await page.eval(`document.querySelectorAll('[data-compact]').length`), mini: await page.eval(`document.querySelectorAll('[data-trend-panel][data-variant="mini"]').length`),
      figs: await page.eval(`document.querySelectorAll('[data-testid="trend-figures"]').length`), px: await page.eval(PIX(STRIP(0))),
      o: await page.eval(OVERFLOW) };
    if (s !== 'detailed') await shot(`c7-${s}`);
  }
  // At 1000 px: Standard's four cards break into two rows, Compact's stay in one.
  await page.size(1000, 768);
  await size(page, 'standard');
  await sleep(500);
  const rows1000 = { standard: new Set(await page.eval(TOPS)).size };
  await size(page, 'compact');
  await sleep(500);
  rows1000.compact = new Set(await page.eval(TOPS)).size;
  await page.size(390, 844, true);
  await sleep(700);
  const phoneTops = await page.eval(TOPS);
  const phone = { rows: new Set(phoneTops).size, o: await page.eval(OVERFLOW), w: (await page.eval(BOX(0))).w };
  await shot('c7-compact-phone');
  await page.size(1366, 768);
  await size(page, 'detailed');
  const c = seen.compact;
  const d = seen.detailed;
  const st = seen.standard;
  const fits = (s) => Math.floor((1366 - 60 + 12) / (s + 12));
  check('cx5 the sizes: each shows four cards; Compact is small with more in a row (two on a phone), Detailed has its strip open with figures',
    st.n === 4 && c.n === 4 && d.n === 4 && st.state.sized === 0 && c.state.sized === 4 && d.state.sized === 4 && c.compact === 4 && c.mini === 4 && c.state.fold === 0 && c.state.flip === 0
      && c.box.w < st.box.w && c.box.h < st.box.h * 0.75 && c.px > 0 && rows1000.standard > rows1000.compact && rows1000.compact === 1 && phone.rows === 2 && phone.o.scroll <= phone.o.inner
      && d.figs === 4 && d.state.flip === 4 && d.state.fold === 0 && d.box.h > st.box.h && [st, c, d].every((x) => x.o.scroll <= x.o.inner),
    `1366 × 768: Standard ${st.rows} row, card 1 ${st.box.w} × ${st.box.h}; Compact ${c.rows} row, ${c.box.w} × ${c.box.h} (${c.compact} compact readouts, ${c.mini} small lines, ${c.px} non-blank pixels, no fold row or turn button; room for ${fits(200)} a row against Standard's ${fits(300)}); Detailed ${d.box.w} × ${d.box.h}, ${d.figs} figure tables, ${d.state.flip} turn buttons; at 1000 px Standard ${rows1000.standard} rows, Compact ${rows1000.compact}; on a 390 px phone Compact ${phone.rows} rows of two (${phone.w} px wide), scrollWidth ${phone.o.scroll}`);

  // ---- cx6: Detailed's figures change while logging -----------------------------------------------------------------------------
  await sleep(1500);
  const f1 = await page.eval(FIGS(0));
  const g1 = await page.eval(FIGS(2));
  await sleep(3000);
  const f2 = await page.eval(FIGS(0));
  const g2 = await page.eval(FIGS(2));
  const filled = (f, keys) => f !== null && keys.every((k) => f[k] !== undefined && f[k] !== '–' && f[k] !== '');
  const moved = ['min0', 'max0', 'mean0', 'rate'].some((k) => f1[k] !== f2[k]);
  check('cx6 Detailed: min, max, mean and rate of the last minute, changing while logging', filled(f2, ['min0', 'max0', 'mean0', 'rate']) && moved && /\/s$/.test(f2.rate) && filled(g2, ['min0', 'max0', 'mean0', 'min1', 'max1', 'mean1', 'rate']) && / V$/.test(g2.mean0) && /A$/.test(g2.mean1),
    `meter 1: min ${f1.min0} → ${f2.min0}, max ${f1.max0} → ${f2.max0}, mean ${f1.mean0} → ${f2.mean0}, rate ${f1.rate} → ${f2.rate}; supply 1 CH1: ${g2.mean0} and ${g2.mean1} (was ${g1.mean0}, ${g1.mean1}), rate ${g2.rate}`);
  await shot('c7-detailed');

  // ---- cx7: no React commit per reading -----------------------------------------------------------------------------------------
  const det = await counts(page, 3000);
  await size(page, 'standard');
  await sleep(800);
  const std = await counts(page, 3000);
  check('cx7 a reading costs no React commit: over 3 s of logging Detailed commits no more than Standard with its strips folded, and far fewer than its readings', det.draws > 0 && det.reads >= 6 && det.commits <= std.commits + 3 && det.commits * 2 <= det.reads,
    `Detailed: ${det.commits} commits, ${det.draws} trend draws, ${det.reads} readings of meter 1; Standard, folded: ${std.commits} commits, ${std.reads} readings`);

  await lengthChecks(page, { check, boot, shot, shots });

  // ---- cx8: the one design: no switcher, every card with Details, ⋯ and its trends, the lengths in Settings and the inspector ----
  await open(page, boot, '');
  const plain = await page.eval(STATE);
  await page.click(TAB('settings'));
  await sleep(300);
  const rows = await page.eval(`[...document.querySelectorAll('[data-set="trend-tool"], [data-set="trend-back-tool"]')].length`);
  await page.click(TAB('instruments'));
  await sleep(300);
  const look = await page.eval(`${PANELS}.map((p) => p.querySelector('[data-act="card-more"]') !== null && p.querySelector('[data-act="flip"]') !== null).every(Boolean)`);
  await page.click(`${card(1)}.querySelector('[data-act="flip"]')`);
  await until('the inspector\'s rows', 3000, () => page.eval(`document.querySelector('[data-own="trendBack"] select') !== null`));
  const own = await page.eval(`${card(1)}.querySelectorAll('[data-own="trend"] select, [data-own="trendBack"] select').length`);
  await page.click(`${card(1)}.querySelector('[data-act="flip"]')`);
  await sleep(300);
  check('cx8 the cards\' one design: no switcher; every card has Details, ⋯, its strip and its turn; both lengths in Settings and in the inspector', !plain.switcher && plain.sizes && plain.fold === 4 && plain.flip === 4 && plain.sized === 0 && look && rows === 2 && own === 2,
    `switcher ${plain.switcher}, size switch ${plain.sizes}, ${plain.fold} fold rows, ${plain.flip} turn buttons, ${plain.sized} cards of another size; every card has Details and ⋯: ${look}; Settings has ${rows} trend rows, meter 2's inspector ${own}`);
  if (await page.eval(`${PANELS}.some((p) => p.dataset.logging !== undefined)`)) await page.click(button(SESSION, 'Stop all'));
}

/** What each size and trend costs (step C7b): main-thread task time over 20 s, four simulated instruments logging, two rounds. */
export async function c7Cost(page, { boot, log }) {
  await page.size(1366, 768);
  await page.send('Performance.enable', {});
  const metrics = async () => { const m = await page.send('Performance.getMetrics', {}); const o = {}; for (const x of m.metrics) o[x.name] = x.value; return o; };
  // C7c: the tool's trend length, written to the stored settings before the page is opened again.
  const tool = (m) => page.eval(`(() => { let s = null; try { s = JSON.parse(localStorage.getItem('bench.settings')); } catch {} if (s === null || typeof s !== 'object') return 0;
    s.tool.trend = ${m}; localStorage.setItem('bench.settings', JSON.stringify(s)); return 1; })()`);
  const setups = {
    'standard folded': async () => { await tool(1); await open(page, boot, ''); },
    'fold open': async () => { await tool(1); await open(page, boot, ''); for (let i = 0; i < 4; i++) await page.click(`${card(i)}.querySelector('[data-act="trend-fold"]')`); },
    flip: async () => { await tool(1); await open(page, boot, ''); for (let i = 0; i < 4; i++) await page.click(`${card(i)}.querySelector('[data-act="trend-flip"]')`); },
    compact: async () => { await tool(1); await open(page, boot, ''); await size(page, 'compact'); },
    detailed: async () => { await tool(1); await open(page, boot, ''); await size(page, 'detailed'); },
    // C7c: every strip open at 60 minutes, each instrument's hour filled through the core (meters 18 000 readings, a
    // supply's four series 3 600 each), so every plot draws a full hour as min–max per column.
    'fold open 60 min': async () => {
      await page.eval(`(() => { localStorage.setItem('bench.settings', localStorage.getItem('bench.settings') || JSON.stringify({ v: 1 })); return 1; })()`);
      await open(page, boot, '');
      await page.click(TAB('settings'));
      await until('the trend row', 3000, () => page.eval(`document.querySelector('[data-set="trend-tool"] select') !== null`));
      await choose(page, `document.querySelector('[data-set="trend-tool"] select')`, '60');
      await page.click(TAB('instruments'));
      for (let i = 0; i < 4; i++) await page.click(`${card(i)}.querySelector('[data-act="trend-fold"]')`);
      await logging(page);
      await sleep(1500);
      const f = await page.eval(FILL(60));
      log(`filled ${f === null ? 'nothing (no core)' : f.n} readings; the core holds ${await page.eval(`(window.__benchTrend.bytes / 1048576).toFixed(2)`)} MiB`);
    },
  };
  const out = {};
  for (let round = 1; round <= 2; round++) {
    for (const [name, setup] of Object.entries(setups)) {
      await setup();
      await logging(page);
      await sleep(3000);
      const m0 = await metrics();
      const t0 = Date.now();
      await sleep(20000);
      const m1 = await metrics();
      const s = (Date.now() - t0) / 1000;
      const r = { task: (100 * (m1.TaskDuration - m0.TaskDuration)) / s, script: (100 * (m1.ScriptDuration - m0.ScriptDuration)) / s, layouts: (m1.LayoutCount - m0.LayoutCount) / s };
      (out[name] ??= []).push(r);
      log(`round ${round} ${name}: task ${r.task.toFixed(2)} %, script ${r.script.toFixed(2)} %, ${r.layouts.toFixed(1)} layouts/s`);
    }
  }
  await tool(1);
  await open(page, boot, '');
  return out;
}
