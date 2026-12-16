// Step W6 of docs/inl-dnl/milestones-5.md: area `shots`' sheets of phase 8's layout (D57–D65), called by areaShots
// after the P7 sheets (or alone with `npm run ui -- --area shots --w6`). With the owner's A0/B0 paired (the example when
// absent), in Light, Dark and High Contrast at 1440×900, 1024×768 and 390×844, in English and Norwegian (18 contexts):
// the toolbar first, then the left panel's Data tab (with the logs) and Traces tab, the right panel's Results tab, the
// Inspector with a log, the pair and the INL trace opened (a log's and the pair's press in the Data tab, the trace's
// inspect in the Traces tab, D58), and last the Data tab with nothing open (every log removed by its trash). On a
// desktop each view is the panel cropped at 1:1 to its content; on a phone the whole screen with the sheet open (the
// measures over the sheet only).
// Each view is measured: no sideways overflow, the panel inside the screen; text cut in its box and text over other
// text (the boxes of two elements' own text crossing by more than 2 px both ways) are printed as NOTEs and counted on
// the sheet. Sheets (out/v6b-sheet-<n>.png, at most 1400 px wide), from 20: per desktop width and language the left
// panel (3 views × 3 themes) and the right panel (4 views × 3 themes), then the toolbars of every context, then the
// phone's left and right sheets per language.
import { openAs, openPair, settle, sheet } from './ui-shots.mjs';

const THEMES = ['light', 'dark', 'hc'];
const LANGS = ['en', 'nb'];
const SIZES = [{ w: 1440, h: 900 }, { w: 1024, h: 768 }, { w: 390, h: 844 }];
const THEME_NAME = { light: 'Light', dark: 'Dark', hc: 'High Contrast' };
const LEFT_VIEWS = [['data', 'Data'], ['traces', 'Traces'], ['empty', 'Data, nothing open']];
const RIGHT_VIEWS = [['results', 'Results'], ['log', 'Inspector: log'], ['pair', 'Inspector: pair'], ['trace', 'Inspector: INL trace']];
const MAX = 1400;

const clickId = (page, id) => page.evaluate((id) => document.querySelector(`[data-testid=${id}]`)?.click(), id);
const expanded = (page, id) => page.evaluate((id) => document.querySelector(`[data-testid=${id}]`)?.getAttribute('aria-expanded') === 'true', id);

/** The left panel (a phone: the Data sheet) shown at tab `k`. */
export async function left(page, phone, k) {
  if (phone) {
    if (!(await expanded(page, 'inl-sheet-left'))) await clickId(page, 'inl-sheet-left');
  } else if (!(await page.locator('[data-testid=inl-left][data-shown]').count())) await clickId(page, 'inl-toggle-left');
  await page.waitForTimeout(150);
  await clickId(page, `inl-left-tab-${k}`);
  await page.waitForFunction((k) => {
    const e = document.querySelector(`[data-testid=inl-left-panel-${k}]`);
    return !!e && !e.hidden && e.getClientRects().length > 0;
  }, k, { timeout: 6000 }).catch(() => {});
}

/** The right panel (a phone: its sheet) shown at tab `k`. */
async function right(page, phone, k) {
  if (phone) {
    const id = k === 'results' ? 'inl-sheet-right' : 'inl-sheet-inspector';
    if (!(await expanded(page, id))) await clickId(page, id);
  } else {
    if (!(await page.locator('[data-testid=inl-results][data-shown]').count())) await clickId(page, 'inl-toggle-right');
    await page.waitForTimeout(150);
    await clickId(page, `inl-right-tab-${k}`);
  }
  await page.waitForTimeout(200);
}

/** The Inspector shows a section with its heading. */
const section = (page) =>
  page.waitForFunction(() => {
    const e = document.querySelector('#inl-right-panel-inspector');
    const r = e?.getBoundingClientRect();
    return !!e && !e.hidden && !!r && r.width > 0 && r.left >= 0 && r.right <= innerWidth + 0.5 && !!e.querySelector('[data-testid=inl-inspector-toggle-trace], [data-testid=inl-inspector-toggle-pair]');
  }, null, { timeout: 8000 }).then(() => true, () => false);

/** Measures under `sel` (or the page): the root's box, cut text and text over text; and the crop to its content. */
export const measure = (page, sel) =>
  page.evaluate((sel) => {
    const vw = innerWidth;
    const vh = innerHeight;
    const root = sel ? document.querySelector(sel) : document.querySelector('[data-testid=inl-shell]');
    const rb = root.getBoundingClientRect();
    const seen = (el) => {
      if (!el.getClientRects().length || el.closest('[aria-hidden=true], [hidden]')) return false;
      // A closed <details>' content keeps its boxes in Chromium (content-visibility on its slot): not seen.
      if (el.checkVisibility && !el.checkVisibility({ contentVisibilityAuto: true, opacityProperty: true, visibilityProperty: true })) return false;
      const cs = getComputedStyle(el);
      return cs.visibility !== 'hidden' && +cs.opacity > 0.05;
    };
    const cut = [];
    const texts = [];
    let bottom = rb.top;
    for (const el of root.querySelectorAll('*')) {
      if (!seen(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 1 && r.height <= 1) continue;
      if (r.bottom > bottom && r.top < Math.min(rb.bottom, vh)) bottom = Math.min(r.bottom, rb.bottom, vh);
      const nodes = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
      if (!nodes.length) continue;
      const cs = getComputedStyle(el);
      const name = el.dataset.testid || el.getAttribute('aria-label') || `${el.tagName.toLowerCase()} "${el.textContent.trim().slice(0, 24)}"`;
      if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && !['auto', 'scroll'].includes(cs.overflowX) && !(cs.textOverflow === 'ellipsis' && el.title) && cut.length < 12) cut.push(`${name} ${el.scrollWidth}>${el.clientWidth}`);
      // The text's own boxes, clipped by every ancestor that hides overflow.
      let clip = { l: 0, t: 0, r: vw, b: vh };
      for (let a = el; a && a !== document.body; a = a.parentElement) {
        const s = getComputedStyle(a);
        if (s.overflowX !== 'visible' || s.overflowY !== 'visible') {
          const q = a.getBoundingClientRect();
          clip = { l: Math.max(clip.l, q.left), t: Math.max(clip.t, q.top), r: Math.min(clip.r, q.right), b: Math.min(clip.b, q.bottom) };
        }
      }
      for (const n of nodes) {
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const b of range.getClientRects()) {
          const box = { l: Math.max(b.left, clip.l), t: Math.max(b.top, clip.t), r: Math.min(b.right, clip.r), b: Math.min(b.bottom, clip.b) };
          if (box.r - box.l > 1 && box.b - box.t > 1) texts.push({ el, name, box });
        }
      }
    }
    const over = [];
    for (let i = 0; i < texts.length && over.length < 8; i++) {
      for (let j = i + 1; j < texts.length; j++) {
        const a = texts[i];
        const b = texts[j];
        if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const dx = Math.min(a.box.r, b.box.r) - Math.max(a.box.l, b.box.l);
        const dy = Math.min(a.box.b, b.box.b) - Math.max(a.box.t, b.box.t);
        // Lines of wrapped text touch by a pixel or two: text over text crosses by 40 % of the lower box or more.
        if (dx > 2 && dy > Math.max(2, 0.4 * Math.min(a.box.b - a.box.t, b.box.b - b.box.t))) {
          over.push(`${a.name} × ${b.name}`);
          break;
        }
      }
    }
    const x = Math.max(0, Math.floor(rb.left));
    const y = Math.max(0, Math.floor(rb.top));
    const crop = { x, y, width: Math.min(vw, Math.ceil(rb.right)) - x, height: Math.max(40, Math.min(vh, Math.ceil(bottom + 8)) - y) };
    return { sw: document.documentElement.scrollWidth, vw, box: { l: Math.round(rb.left), r: Math.round(rb.right), w: Math.round(rb.width), h: Math.round(rb.height) }, cut, over, crop };
  }, sel);

/** One view: checks, NOTEs and the PNG (a desktop: the panel cropped; a phone: the screen). */
async function snap(h, page, label, sel, phone) {
  const { ok } = h;
  await settle(page, 400);
  const m = await measure(page, sel);
  ok(m.sw <= m.vw, `W6 ${label}: nothing overflows sideways`, `${m.sw} of ${m.vw}`);
  if (!phone) ok(m.box.w > 0 && m.box.l >= -0.5 && m.box.r <= m.vw + 0.5, `W6 ${label}: the panel shown and inside the screen`, JSON.stringify(m.box));
  if (m.cut.length) console.log(`NOTE W6 ${label}: text wider than its box: ${m.cut.join('; ')}`);
  if (m.over.length) console.log(`NOTE W6 ${label}: text over text: ${m.over.join('; ')}`);
  const png = phone ? await page.screenshot() : await page.screenshot({ clip: m.crop });
  const facts = `${phone ? 'screen' : `panel ${m.box.w} px`}${m.cut.length ? `, ${m.cut.length} cut` : ''}${m.over.length ? `, ${m.over.length} over` : ''}`;
  return { png, label, facts, w: phone ? m.vw : m.crop.width, h: phone ? 844 : m.crop.height };
}

/** The toolbar row at 1:1 across the screen. */
async function toolbarShot(h, page, label) {
  await settle(page, 300);
  const c = await page.evaluate(() => {
    const e = [...document.querySelectorAll('[data-testid=inl-toolbar]')].find((q) => q.getClientRects().length);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { x: 0, y: Math.max(0, Math.floor(r.top) - 2), width: innerWidth, height: Math.ceil(r.height) + 4, sw: e.scrollWidth, cw: e.clientWidth };
  });
  h.ok(!!c, `W6 ${label}: the toolbar row shown`);
  if (!c) return null;
  if (c.sw > c.cw + 1) console.log(`NOTE W6 ${label}: the toolbar scrolls (${c.sw} > ${c.cw})`);
  const { sw, cw, ...clip } = c;
  void sw;
  void cw;
  return { png: await page.screenshot({ clip }), label, facts: `${clip.width}×${clip.height}`, w: clip.width, h: clip.height };
}

export async function w6Shots(browser, base, h, files, src) {
  const { ok } = h;
  console.log('\n=== area shots: W6, phase 8\'s layout');
  const got = {};
  const put = (k, s) => s && (got[k] ??= []).push(s);
  const bars = [];
  for (const size of SIZES) {
    const phone = size.w < 600;
    for (const lang of LANGS) {
      for (const theme of THEMES) {
        const o = await openAs(h, browser, base, size, theme, lang);
        const p = o.page;
        await openPair(h, p, files);
        const label = `${THEME_NAME[theme]} ${size.w} ${lang.toUpperCase()}`;
        const at = (v) => `${size.w}-${lang}-${v}`;
        bars.push(await toolbarShot(h, p, `${label} toolbar`));
        await left(p, phone, 'data');
        put(at('data'), await snap(h, p, `${label} Data`, '[data-testid=inl-left]', phone));
        await left(p, phone, 'traces');
        put(at('traces'), await snap(h, p, `${label} Traces`, '[data-testid=inl-left]', phone));
        await right(p, phone, 'results');
        put(at('results'), await snap(h, p, `${label} Results`, '[data-testid=inl-results]', phone));
        // A row's press opens the Inspector (D58): a log, the pair, then the INL trace from the Traces tab.
        await left(p, phone, 'data');
        await p.click('[data-testid=inl-log] [data-testid=inl-log-name]');
        ok(await section(p), `W6 ${label}: a press on a log's name shows it in the Inspector`);
        put(at('log'), await snap(h, p, `${label} Inspector: log`, '[data-testid=inl-results]', phone));
        await left(p, phone, 'data');
        await p.click('[data-testid=inl-pair] p');
        ok(await section(p), `W6 ${label}: a press on the pair shows it in the Inspector`);
        put(at('pair'), await snap(h, p, `${label} Inspector: pair`, '[data-testid=inl-results]', phone));
        await left(p, phone, 'traces');
        await p.click('[data-testid=inl-trace-props-inl]');
        ok(await section(p), `W6 ${label}: the INL trace's inspect shows it in the Inspector`);
        put(at('trace'), await snap(h, p, `${label} Inspector: INL trace`, '[data-testid=inl-results]', phone));
        // Nothing open: every log removed by its trash.
        await left(p, phone, 'data');
        for (let i = 0; i < 6 && (await p.locator('[data-testid=inl-log]').count()); i++) {
          await clickId(p, 'inl-log-remove');
          await p.waitForTimeout(400);
        }
        await p.waitForFunction(() => !document.querySelector('[data-testid=inl-log]'), null, { timeout: 8000 }).catch(() => {});
        await left(p, phone, 'data');
        put(at('empty'), await snap(h, p, `${label} Data, nothing open`, '[data-testid=inl-left]', phone));
        ok(o.errors.length === 0, `W6 ${label}: no page errors`, o.errors.join(' | '));
        await o.context.close();
      }
    }
  }
  let n = 19;
  const rows = (w, lang, views) => THEMES.flatMap((_, ti) => views.map(([v]) => got[`${w}-${lang}-${v}`]?.[ti]).filter(Boolean));
  for (const s of SIZES.filter((q) => q.w >= 600)) {
    for (const lang of LANGS) {
      await sheet(browser, h, ++n, `W6 left panel (Data, Traces, nothing open), ${src}, ${s.w}×${s.h} ${lang.toUpperCase()}`, rows(s.w, lang, LEFT_VIEWS), 3, MAX);
      await sheet(browser, h, ++n, `W6 right panel (Results, Inspector: log, pair, INL trace), ${src}, ${s.w}×${s.h} ${lang.toUpperCase()}`, rows(s.w, lang, RIGHT_VIEWS), 4, MAX);
    }
  }
  await sheet(browser, h, ++n, `W6 the toolbar at 1440, 1024 and 390, ${src}`, bars.filter(Boolean), 1, MAX);
  for (const lang of LANGS) {
    await sheet(browser, h, ++n, `W6 phone 390×844: the Data sheet (Data, Traces, nothing open), ${src} ${lang.toUpperCase()}`, rows(390, lang, LEFT_VIEWS), 3, MAX);
    await sheet(browser, h, ++n, `W6 phone 390×844: the right sheets (Results, Inspector: log, pair, INL trace), ${src} ${lang.toUpperCase()}`, rows(390, lang, RIGHT_VIEWS), 4, MAX);
  }
}
