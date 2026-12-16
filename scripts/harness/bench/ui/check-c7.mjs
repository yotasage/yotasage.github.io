// Instrument control, the page in a browser: the checks of step C7b (cx1–cx8 on `#sim`), the card experiments the
// owner asked for (docs/bench/ui-combine.md, "C7"): option Trends (`?cards=trends`, Fold and Flip on every card; the
// owner wanted both, 2026-12-16; `?cards=fold` and `?cards=flip` are its old links), option Sizes (`?cards=sizes`:
// Compact, Standard, Detailed), the floating switcher, and that a reading costs no React commit. `c7Checks` is called by
// check.mjs after C6b's checks (and alone with `--c7`); `c7Cost` (`--c7 --cost`) measures what each option costs.
// Step C7c adds cx9–cx12: how much a trend holds (the tool's length in Settings, an instrument's own in its inspector
// and from its trend's label) and an hour drawn from a ring the harness fills through the page's trend core
// (`window.__benchTrend`, there only on the simulated bench).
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
const STATE = `({ switcher: ${SWITCHER} !== null, pressed: ${SWITCHER} === null ? null : (${SWITCHER}.querySelector('[aria-pressed="true"]') || {}).dataset?.cards ?? null,
  sizes: ${SIZES} !== null, fold: document.querySelectorAll('[data-act="trend-fold"]').length, flip: document.querySelectorAll('[data-act="trend-flip"]').length,
  panels: document.querySelectorAll('[data-trend-panel]').length, sized: document.querySelectorAll('[data-testid="bench-panel"][data-size]').length,
  actions: ${PANELS}.filter((p) => p.querySelector('[data-act="flip"]') !== null && p.querySelector('[data-live="frows"], [data-act="stop"], [data-act="disconnect"]') !== null).length })`;

/** The page again at `query` (e.g. '?cards=trends', or '' for none), the experiments' storage cleared first. */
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
/** A card's own trend label (the fold row's, or Detailed's), not the one on the side turned away. */
const LEN = (i) => `[...${card(i)}.querySelectorAll('[data-act="trend-length"]')].find((b) => b.closest('[data-side]') === null)`;
const LABELS = `${PANELS}.map((p, i) => { const b = [...p.querySelectorAll('[data-act="trend-length"]')].find((x) => x.closest('[data-side]') === null); return b === undefined ? null : b.textContent.trim(); })`;
const AXIS = (i) => `(() => { const s = [...${card(i)}.querySelectorAll('[data-trend-panel] span')].find((e) => e.textContent.startsWith('−')); return s ? s.textContent : null; })()`;
const STORED = `(() => { try { const s = JSON.parse(localStorage.getItem('bench.settings')); const own = {}; for (const [k, v] of Object.entries(s.levels || {})) if (v.trend !== undefined) own[k] = v.trend; return { tool: s.tool.trend, own }; } catch { return null; } })()`;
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

/** cx9–cx12 (step C7c), on `?cards=trends` and `?cards=sizes` while the four simulated instruments log. */
async function lengthChecks(page, { check, boot, shot, shots }) {
  // ---- cx9: the tool's length in Settings' Display card: a choice and a custom length, kept, on every card's label ------
  await open(page, boot, '?cards=trends');
  await logging(page);
  await page.click(TAB('settings'));
  await until('the trend row', 3000, () => page.eval(`${SETTINGS}.querySelector('[data-set="trend-tool"] select') !== null`));
  const opts = await page.eval(`[...${SETTINGS}.querySelectorAll('[data-set="trend-tool"] select option')].map((o) => o.textContent)`);
  await choose(page, `${SETTINGS}.querySelector('[data-set="trend-tool"] select')`, '15');
  const s15 = await page.eval(STORED);
  await page.click(TAB('instruments'));
  await sleep(300);
  const l15 = await page.eval(LABELS);
  await page.click(TAB('settings'));
  await choose(page, `${SETTINGS}.querySelector('[data-set="trend-tool"] select')`, 'custom');
  await fill(page, `${SETTINGS}.querySelector('[data-act="trend-custom"]')`, '2');
  await choose(page, `${SETTINGS}.querySelector('[data-act="trend-unit"]')`, 'h');
  const s120 = await page.eval(STORED);
  await fill(page, `${SETTINGS}.querySelector('[data-act="trend-custom"]')`, '25');
  const bad = await page.eval(`({ invalid: ${SETTINGS}.querySelector('[data-act="trend-custom"]').getAttribute('aria-invalid'), alert: (${SETTINGS}.querySelector('[data-set="trend-tool"] [role="alert"]') || {}).textContent ?? null })`);
  const sBad = await page.eval(STORED);
  await fill(page, `${SETTINGS}.querySelector('[data-act="trend-custom"]')`, '2');
  await page.click(TAB('instruments'));
  await page.click(`${card(0)}.querySelector('[data-act="trend-fold"]')`);
  await until('the strip open', 3000, () => page.eval(`${STRIP(0)} !== null`));
  const l120 = await page.eval(LABELS);
  const ax120 = await page.eval(AXIS(0));
  await open(page, boot, '', { keep: true });
  const lKept = await page.eval(LABELS);
  check('cx9 Settings\' Display card sets every trend\'s length: a choice, a custom length in hours, refused out of range, kept over a reload',
    opts.join('|') === '1 min|5 min|15 min|30 min|60 min|Custom…' && s15.tool === 15 && l15.every((l) => l === 'Last 15 min') && s120.tool === 120 && bad.invalid === 'true' && bad.alert !== null && sBad.tool === 120
      && l120.every((l) => l === 'Last 2 h') && ax120 === '−2 h' && lKept.every((l) => l === 'Last 2 h'),
    `choices ${opts.join(', ')}; 15 → stored ${s15.tool}, labels ${l15.join(', ')}; custom 2 hours → stored ${s120.tool}, labels ${l120.join(', ')}, the time axis "${ax120}"; 25 hours: aria-invalid ${bad.invalid}, "${bad.alert}", stored ${sBad.tool}; after a reload ${lKept.join(', ')}`);

  // ---- cx10: one instrument's own length in its inspector, "Use the tool's setting" first ------------------------------
  await page.click(`${card(0)}.querySelector('[data-act="flip"]')`);
  await until('the inspector\'s row', 3000, () => page.eval(`document.querySelector('[data-own="trend"] select') !== null`));
  const first = await page.eval(`document.querySelector('[data-own="trend"] select').options[0].textContent`);
  await choose(page, `document.querySelector('[data-own="trend"] select')`, '5');
  const l5 = await page.eval(LABELS);
  const s5 = await page.eval(STORED);
  const differ = await page.eval(`(async () => { document.querySelector('[role="tab"][data-tab="settings"]').click(); await new Promise((r) => setTimeout(r, 300));
    const li = document.querySelector('[data-differ="trend"]'); const t = li ? li.innerText : null; document.querySelector('[role="tab"][data-tab="instruments"]').click(); return t; })()`);
  await sleep(300);
  // The inspector closed (it stands over the cards at the right), if it is still open.
  if (await page.eval(`${card(0)}.querySelector('[data-act="flip"]').getAttribute('aria-expanded')`) === 'true') await page.click(`${card(0)}.querySelector('[data-act="flip"]')`);
  await sleep(300);
  check('cx10 an instrument\'s own length in its inspector, with "Use the tool\'s setting" as the first choice, listed among the instruments that differ',
    first === 'Use the tool’s setting (2 h)' && l5[0] === 'Last 5 min' && l5.slice(1).every((l) => l === 'Last 2 h') && Object.values(s5.own).join() === '5' && differ !== null && /5 min/.test(differ),
    `first choice "${first}"; meter 1 at 5 min: labels ${l5.join(', ')}; stored ${JSON.stringify(s5.own)}; Settings lists "${String(differ).replace(/\s+/g, ' ')}"`);

  // ---- cx11: the label's menu (a supply), on the strip and on the turned side; Escape closes it -----------------------------
  await page.click(LEN(2));
  await until('the menu', 3000, () => page.eval(`${LEN(2)}.parentElement.querySelector('[data-set="trend-length-menu"] select') !== null`));
  const mFirst = await page.eval(`${LEN(2)}.parentElement.querySelector('[data-set="trend-length-menu"] select').options[0].textContent`);
  const t0 = Date.now();
  await choose(page, `${LEN(2)}.parentElement.querySelector('[data-set="trend-length-menu"] select')`, '30');
  await until('the label', 3000, () => page.eval(`${LABELS}[2] === 'Last 30 min'`));
  const ms = Date.now() - t0 - 250;
  const still = await page.eval(`${LEN(2)}.getAttribute('aria-expanded')`);
  await page.key('Escape', 'Escape', 27);
  await sleep(200);
  const closed = await page.eval(`${LEN(2)}.getAttribute('aria-expanded')`);
  await page.click(`${card(2)}.querySelector('[data-act="trend-flip"]')`);
  await sleep(700);
  const side = await page.eval(`(() => { const b = ${card(2)}.querySelector('[data-trend-panel][data-side] [data-act="trend-length"]'); return b ? b.textContent.trim() : null; })()`);
  await page.click(`${card(2)}.querySelector('[data-trend-panel][data-side] [data-act="trend-length"]')`);
  await sleep(300);
  const sideMenu = await page.eval(`(() => { const s = ${card(2)}.querySelector('[data-trend-panel][data-side] [data-set="trend-length-menu"] select'); if (!s) return null; const r = s.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { value: s.value, onTop: e === s || s.contains(e) }; })()`);
  await shot('c7c-menu-side');
  await page.key('Escape', 'Escape', 27);
  await page.click(`${card(2)}.querySelector('[data-act="trend-flip"]')`);
  await sleep(600);
  const l30 = await page.eval(LABELS);
  check('cx11 a trend\'s label opens a menu with the same choices for that instrument; the label follows at once; Escape closes it',
    mFirst === 'Use the tool’s setting (2 h)' && l30[2] === 'Last 30 min' && l30[3] === 'Last 2 h' && ms < 1000 && still === 'true' && closed === 'false' && side === 'Last 30 min' && sideMenu !== null && sideMenu.value === '30' && sideMenu.onTop,
    `first choice "${mFirst}"; supply 1 at 30 min in ${ms} ms: labels ${l30.join(', ')}; menu open after the choice ${still}, after Escape ${closed}; the turned side's label "${side}", its menu shows ${sideMenu === null ? 'nothing' : `${sideMenu.value}, on top ${sideMenu.onTop}`}`);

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
  // Detailed: the same hour's figures, from the switcher (no reload, the core keeps what it holds).
  await page.click(`${SWITCHER}.querySelector('[data-cards="sizes"]')`);
  await until('the size switch', 3000, () => page.eval(`${SIZES} !== null`));
  await size(page, 'detailed');
  await sleep(1200);
  const figs = await page.eval(FIGS(0));
  const hi = await page.eval(`(${card(0)}.querySelector('[data-trend-panel][data-variant="detail"] [data-tl="hiA"]') || {}).textContent ?? null`);
  await shot('c7c-hour-detailed');
  // Back to a minute: the ring gives its room back at once.
  await page.click(LEN(0));
  await until('the menu', 3000, () => page.eval(`${LEN(0)}.parentElement.querySelector('[data-set="trend-length-menu"] select') !== null`));
  await choose(page, `${LEN(0)}.parentElement.querySelector('[data-set="trend-length-menu"] select')`, '1');
  await page.key('Escape', 'Escape', 27);
  await sleep(500);
  const small = await page.eval(`(() => { const r = window.__benchTrend.rings(${JSON.stringify(key)})[0]; return { size: r.size, cap: r.capacity, bytes: r.bytes }; })()`);
  check('cx12 an hour of a meter at 5 readings a second is drawn as min–max per pixel column (a one-reading spike 25 min ago shows), Detailed\'s figures cover it, and a minute gives the room back',
    filled !== null && filled.n >= 17900 && lHour === 'Last hour' && axHour === '−60 min' && shape !== null && spikeSeen && shape.cols.length < shape.w * 0.1 && shape.left > 20
      && figs !== null && figs.max0 === hi && /^(4\.9\d|5\.0\d) \/s$/.test(figs.rate) && ring.size > 17900 && small.cap <= 1024 && small.bytes < ring.bytes / 16 && times.n > 0 && times.max < 8,
    `${filled === null ? 'no core' : `${filled.n} readings filled`}; label "${lHour}", axis "${axHour}"; the line in the top quarter at ${shape === null ? '–' : `${shape.cols.length} of ${shape.w} columns (spike expected at ${(want * 100).toFixed(1)} %, seen ${spikeSeen})`}, ${shape?.left ?? 0} pixels in the left tenth; ring ${ring.size} readings in ${ring.cap} (${(ring.bytes / 1024).toFixed(0)} KiB); a plot's draw ${times.median.toFixed(2)} ms median, ${times.max.toFixed(2)} ms at most over ${times.n} draws; Detailed: max ${figs?.max0} (the strip's ${hi}), mean ${figs?.mean0}, rate ${figs?.rate}; at a minute again ${small.size} readings in ${small.cap} (${(small.bytes / 1024).toFixed(1)} KiB)`);

  // Back to the tool's minute for what follows.
  await page.eval(`(() => { const s = JSON.parse(localStorage.getItem('bench.settings')); s.tool.trend = 1; for (const v of Object.values(s.levels || {})) delete v.trend; localStorage.setItem('bench.settings', JSON.stringify(s)); return 1; })()`);
}

export async function c7Checks(page, { check, boot, shots }) {
  const shot = async (name) => { if (shots !== null && shots !== undefined) await page.screenshot(`${shots}/${name}.png`); };
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: COMMIT_HOOK });
  await page.size(1366, 768);
  await page.eval(`localStorage.removeItem('bench.settings'); 1`);

  // ---- cx1: Trends' strip opens, is drawn while logging, is remembered over a reload, and folds -----------------------
  await open(page, boot, '?cards=trends');
  await logging(page);
  const s0 = await page.eval(STATE);
  await page.click(`${card(0)}.querySelector('[data-act="trend-fold"]')`);
  await until('the strip open', 3000, () => page.eval(`${STRIP(0)} !== null`));
  await sleep(1500);
  const px1 = await page.eval(PIX(STRIP(0)));
  const exp1 = await page.eval(`${card(0)}.querySelector('[data-act="trend-fold"]').getAttribute('aria-expanded')`);
  await open(page, boot, '', { keep: true });
  const kept = await page.eval(`${STRIP(0)} !== null && ${SWITCHER} !== null`);
  await page.click(`${card(0)}.querySelector('[data-act="trend-fold"]')`);
  await until('the strip folded', 3000, () => page.eval(`${STRIP(0)} === null`));
  const exp2 = await page.eval(`${card(0)}.querySelector('[data-act="trend-fold"]').getAttribute('aria-expanded')`);
  check('cx1 Trends: a card\'s strip opens, is drawn while logging, stays open over a reload, and folds', s0.fold === 4 && s0.flip === 4 && s0.pressed === 'trends' && exp1 === 'true' && px1 > 30 && kept && exp2 === 'false',
    `?cards=trends: ${s0.fold} fold rows and ${s0.flip} flip buttons (both on every card, the owner's choice), switcher on "${s0.pressed}"; meter 1's strip aria-expanded ${exp1}, ${px1} non-blank pixels after 1.5 s; after a reload (kept for the visit) open again: ${kept}; folded: aria-expanded ${exp2}`);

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
  const side = { v: await page.eval(PIX(SIDE(2), 'top')), a: await page.eval(PIX(SIDE(2), 'bottom')) };
  await page.click(`${card(2)}.querySelector('[data-act="trend-flip"]')`);
  await page.click(`${card(2)}.querySelector('[data-act="trend-fold"]')`);
  check('cx2 a supply\'s CH1 volts are drawn in their own lane above the amperes, in the strip and on the turned side', lane.v > 30 && lane.a > 30 && side.v > 30 && side.a > 30 && / V$/.test(lane.hi) && /A$/.test(lane.hiB),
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
  check('cx3 Trends: a card turns to its last minute and back, keeping its size', same(b0, b1) && same(b0, b2) && px3 > 30 && pressed === 'true',
    `meter 1 ${b0.w} × ${b0.h} px, turned ${b1.w} × ${b1.h} (aria-pressed ${pressed}, ${px3} non-blank pixels on its side), back ${b2.w} × ${b2.h}`);

  // ---- cx4: the switcher changes the option at once; the old links are Trends -----------------------------------------------
  const t0 = Date.now();
  await page.click(`${SWITCHER}.querySelector('[data-cards="sizes"]')`);
  await until('the size switch', 1000, () => page.eval(`${SIZES} !== null`));
  const msSizes = Date.now() - t0;
  const t1 = Date.now();
  await page.click(`${SWITCHER}.querySelector('[data-cards="none"]')`);
  await until('no trends', 1000, () => page.eval(`document.querySelectorAll('[data-act="trend-fold"], [data-act="trend-flip"], [data-trend-panel]').length === 0 && ${SIZES} === null`));
  const msNone = Date.now() - t1;
  const sNone = await page.eval(STATE);
  await open(page, boot, '?cards=fold');
  const sFold = await page.eval(STATE);
  await open(page, boot, '?cards=flip');
  const sFlip = await page.eval(STATE);
  check('cx4 the switcher changes the option at once; ?cards=fold and ?cards=flip open Trends', msSizes < 1000 && msNone < 1000 && sNone.switcher && sNone.fold === 0 && sNone.panels === 0
    && sFold.pressed === 'trends' && sFlip.pressed === 'trends' && sFold.fold === 4 && sFlip.flip === 4,
    `Sizes' switch shown ${msSizes} ms after the press, As now ${msNone} ms (no fold row, flip button or trend panel; the switcher stays); ?cards=fold gives "${sFold.pressed}" (${sFold.fold} fold rows), ?cards=flip "${sFlip.pressed}" (${sFlip.flip} flip buttons)`);

  // ---- cx5: Sizes, each of the three; Compact fits more in a row, two in a row on a phone ---------------------------------
  await open(page, boot, '?cards=sizes');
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
  check('cx5 Sizes: each size shows four cards; Compact is small with more in a row (two on a phone), Detailed has its strip open with figures',
    st.n === 4 && c.n === 4 && d.n === 4 && st.state.sized === 0 && c.state.sized === 4 && d.state.sized === 4 && c.compact === 4 && c.mini === 4 && c.state.fold === 0 && c.state.flip === 0
      && c.box.w < st.box.w && c.box.h < st.box.h * 0.75 && c.px > 0 && rows1000.standard > rows1000.compact && rows1000.compact === 1 && phone.rows === 2 && phone.o.scroll <= phone.o.inner
      && d.figs === 4 && d.state.flip === 4 && d.state.fold === 0 && d.box.h > st.box.h && [st, c, d].every((x) => x.o.scroll <= x.o.inner),
    `1366 × 768: Standard ${st.rows} row, card 1 ${st.box.w} × ${st.box.h}; Compact ${c.rows} row, ${c.box.w} × ${c.box.h} (${c.compact} compact readouts, ${c.mini} small lines, ${c.px} non-blank pixels, no fold row or flip button; room for ${fits(200)} a row against Standard's ${fits(300)}); Detailed ${d.box.w} × ${d.box.h}, ${d.figs} figure tables, ${d.state.flip} flip buttons; at 1000 px Standard ${rows1000.standard} rows, Compact ${rows1000.compact}; on a 390 px phone Compact ${phone.rows} rows of two (${phone.w} px wide), scrollWidth ${phone.o.scroll}`);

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
  await page.click(`${SWITCHER}.querySelector('[data-cards="none"]')`);
  await sleep(800);
  const asNow = await counts(page, 3000);
  check('cx7 a reading costs no React commit: over 3 s of logging Detailed commits no more than As now, and far fewer than its readings', det.draws > 0 && det.reads >= 6 && det.commits <= asNow.commits + 3 && det.commits * 2 <= det.reads,
    `Detailed: ${det.commits} commits, ${det.draws} trend draws, ${det.reads} readings of meter 1; As now: ${asNow.commits} commits, ${asNow.reads} readings`);

  await lengthChecks(page, { check, boot, shot, shots });

  // ---- cx8: without ?cards the page is as it was -------------------------------------------------------------------------------
  await open(page, boot, '');
  const plain = await page.eval(STATE);
  await page.click(TAB('settings'));
  await sleep(300);
  const noLength = await page.eval(`document.querySelector('[data-set="trend-tool"]') === null && document.querySelector('[data-own="trend"]') === null`);
  await page.click(TAB('instruments'));
  await sleep(300);
  const look = await page.eval(`${PANELS}.map((p) => p.querySelector('[data-act="card-more"]') !== null && p.querySelector('[data-act="flip"]') !== null).every(Boolean)`);
  check('cx8 without ?cards the page is as it was', !plain.switcher && plain.fold === 0 && plain.flip === 0 && plain.panels === 0 && plain.sized === 0 && !plain.sizes && look && noLength,
    `no switcher, ${plain.fold} fold rows, ${plain.flip} flip buttons, ${plain.panels} trend panels, ${plain.sized} sized cards, no size switch; every card has Details and ⋯; no trend length in Settings (C7c): ${noLength}`);
  if (await page.eval(`${PANELS}.some((p) => p.dataset.logging !== undefined)`)) await page.click(button(SESSION, 'Stop all'));
}

/** What each option costs (step C7b): main-thread task time over 20 s, four simulated instruments logging, two rounds. */
export async function c7Cost(page, { boot, log }) {
  await page.size(1366, 768);
  await page.send('Performance.enable', {});
  const metrics = async () => { const m = await page.send('Performance.getMetrics', {}); const o = {}; for (const x of m.metrics) o[x.name] = x.value; return o; };
  // C7c: the tool's trend length, written to the stored settings before the page is opened again.
  const tool = (m) => page.eval(`(() => { let s = null; try { s = JSON.parse(localStorage.getItem('bench.settings')); } catch {} if (s === null || typeof s !== 'object') return 0;
    s.tool.trend = ${m}; localStorage.setItem('bench.settings', JSON.stringify(s)); return 1; })()`);
  const setups = {
    none: async () => { await tool(1); await open(page, boot, ''); },
    'fold open': async () => { await tool(1); await open(page, boot, '?cards=trends'); for (let i = 0; i < 4; i++) await page.click(`${card(i)}.querySelector('[data-act="trend-fold"]')`); },
    flip: async () => { await tool(1); await open(page, boot, '?cards=trends'); for (let i = 0; i < 4; i++) await page.click(`${card(i)}.querySelector('[data-act="trend-flip"]')`); },
    compact: async () => { await tool(1); await open(page, boot, '?cards=sizes'); await size(page, 'compact'); },
    detailed: async () => { await tool(1); await open(page, boot, '?cards=sizes'); await size(page, 'detailed'); },
    // C7c: every strip open at 60 minutes, each instrument's hour filled through the core (meters 18 000 readings, a
    // supply's four series 3 600 each), so every plot draws a full hour as min–max per column.
    'fold open 60 min': async () => {
      await page.eval(`(() => { localStorage.setItem('bench.settings', localStorage.getItem('bench.settings') || JSON.stringify({ v: 1 })); return 1; })()`);
      await open(page, boot, '?cards=trends');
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
