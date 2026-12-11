// npm run ui, area `layout` (U6b-2b, milestones.md U6b-2: "the NB matrix shows nothing cut off or overlapping"). Every
// built state of the screenshot matrix (shots-states.mjs) in Norwegian and in English (so a fix for NB does not break
// EN) at 390×844, 1024×768 and 1440×900 in Light (the themes do not change the layout), each in a fresh context, the six
// lanes (language × width) side by side. In each state the page is probed (`probe` below) for
//  - text cut by a box that hides its overflow (each text node's box against every ancestor with overflow hidden or
//    clip up to the first scroller; text cut by the viewport's right edge; text-overflow ellipsis that cuts its text),
//  - in-flow siblings whose boxes overlap (one of them with text),
//  - sideways page scroll (document.documentElement.scrollWidth > innerWidth).
// A finding fails its state's row unless an entry of ALLOW (by selector, with its reason) covers it; the allowed ones
// are named in the row. Sideways scrollers inside the page (overflow-x auto, wider content) are a NOTE: tables and
// formulas meant to scroll. More rows: the Theory's window table fits its panel at 390 px with no sideways scroll
// (EN and NB), and the Compare table's show column header has words of its own (BL310); U7b: the Shape view's legend
// clear of its plot's coherent-gain and rms notes (BL313) and the headline strip not sideways at 1024 and 1440 (BL312). LAYOUT_SHOTS=<folder> keeps a
// picture (at most 1000 px wide) of every shot with a finding, and of the Theory's table at 390.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, idle, note, record, ROUTE, SHELL } from './ui-lib.mjs';
import { BUILT, fixtures, frames, jsClick, STATES, WIDTHS, WORDS } from './shots-states.mjs';

const A = 'layout';
const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), 'out');
const LANGS = ['nb', 'en'];

// Exceptions, each by kind and selector (matched with closest() on the element, or on either sibling of an overlap),
// with the reason it is not a fault.
const ALLOW = [
  { kind: 'ellipsis', sel: '[class*=datasetName]', reason: 'a file name shortened with an ellipsis (the title bar’s dataset; its whole name in the Datasets list)' },
  { kind: 'overlap', sel: '[data-mode=phone] [data-testid=fft-theory-content] a[href]', reason: 'P36: on a phone a link in running text (a citation, a DOI) has a 40 px hit area by padding that a negative margin takes back out of the line, so its box overlaps its neighbours and its text does not' },
  { kind: 'ellipsis', sel: '[data-testid=fft-status-note] p', reason: 'R1a: the status note is one line (in the title bar from 1360 px), ending in an ellipsis where it is too long, with its whole text as its title' },
  { kind: 'ellipsis', sel: '[data-tile] [class*=sub], [data-tile] [class*=label]', reason: 'D38: the headline strip is one row, a tile’s sub-line or label ends in an ellipsis with its whole text in the tile’s tooltip and in Results' },
];

/** In the page: the findings of one state. */
function probe(allow) {
  const vw = innerWidth;
  const out = [];
  const skipIn = 'svg, .katex, script, style, noscript, canvas';
  const vis = (el) => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const local = (c) => String(c).split(/\s+/).filter(Boolean).map((k) => k.replace(/^[A-Za-z]+(?:-module)?_+(?:[A-Za-z0-9]+_+)?/, '').replace(/_+[A-Za-z0-9-]{4,}$/, '')).slice(0, 2).join('.');
  const desc = (el) => {
    const id = el.closest('[data-testid]')?.dataset.testid;
    return `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? `.${local(el.className)}` : ''}${id ? ` in ${id}` : ''}`;
  };
  const words = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const allowed = (kind, ...els) => allow.find((a) => a.kind === kind && els.some((e) => e?.closest(a.sel)))?.reason ?? null;
  const seen = new Set();
  const add = (kind, el, detail, other = null) => {
    const key = `${kind} ${desc(el)} ${other ? desc(other) : ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ kind, where: other ? `${desc(el)} × ${desc(other)}` : desc(el), text: other ? `"${words(el)}" × "${words(other)}"` : `"${words(el)}"`, detail, allowed: allowed(kind, el, other) });
  };

  // 1. Sideways page scroll.
  const root = document.documentElement;
  if (root.scrollWidth > vw) out.push({ kind: 'page', where: 'html', text: '', detail: `scrollWidth ${root.scrollWidth} > ${vw}`, allowed: null });

  // 2. Text cut by its box (or by the viewport's right edge).
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.nodeValue.trim()) continue;
    const el = n.parentElement;
    if (!el || el.closest(skipIn) || !vis(el)) continue;
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    let scroller = false;
    for (let a = el; a && a !== root; a = a.parentElement) {
      const cs = getComputedStyle(a);
      const clipX = cs.overflowX === 'hidden' || cs.overflowX === 'clip';
      const clipY = cs.overflowY === 'hidden' || cs.overflowY === 'clip';
      if (clipX || clipY) {
        if (a.clientWidth <= 2 || a.clientHeight <= 2) { scroller = true; break; } // visually hidden on purpose
        const b = a.getBoundingClientRect();
        const left = b.left + a.clientLeft, top = b.top + a.clientTop, right = left + a.clientWidth, bottom = top + a.clientHeight;
        if (r.right <= left || r.left >= right || r.bottom <= top || r.top >= bottom) { scroller = true; break; } // wholly out of sight: hidden on purpose
        const dx = clipX ? Math.max(left - r.left, r.right - right) : 0;
        const dy = clipY ? Math.max(top - r.top, r.bottom - bottom) : 0;
        if (dx > 1 || dy > 1) {
          const ell = getComputedStyle(el).textOverflow === 'ellipsis' || cs.textOverflow === 'ellipsis';
          add(ell ? 'ellipsis' : 'clip', el, `${dx > 1 ? `${Math.round(dx)} px sideways` : ''}${dx > 1 && dy > 1 ? ', ' : ''}${dy > 1 ? `${Math.round(dy)} px up/down` : ''} by ${a === el ? 'its own box' : desc(a)}`);
          scroller = true;
          break;
        }
      }
      if (/auto|scroll/.test(cs.overflowX) || /auto|scroll/.test(cs.overflowY) || cs.position === 'fixed') { scroller = true; break; }
    }
    if (!scroller && (r.right > vw + 1 || r.left < -1) && r.left < vw && r.right > 0) add('clip', el, `cut by the viewport's edge (${Math.round(r.left)}–${Math.round(r.right)} of ${vw})`);
  }
  // Ellipsis on an element whose text is wider than its box (also when the text node's box is the element's).
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest(skipIn)) continue;
    const cs = getComputedStyle(el);
    if (cs.textOverflow !== 'ellipsis' || el.scrollWidth <= el.clientWidth + 1 || !vis(el) || !words(el)) continue;
    add('ellipsis', el, `${el.scrollWidth} px of text in ${el.clientWidth} px`);
  }

  // 3. In-flow siblings that overlap.
  const flow = (el) => {
    if (el.closest(skipIn) || !vis(el)) return null;
    const cs = getComputedStyle(el);
    if (cs.position === 'absolute' || cs.position === 'fixed' || cs.float !== 'none' || cs.display === 'contents') return null;
    // Each line box of an inline element (a link that wraps spans two lines: its bounding box would be both).
    const rs = [...el.getClientRects()].filter((r) => r.width >= 3 && r.height >= 3);
    return rs.length ? rs : null;
  };
  const meet = (as, bs) => {
    for (const a of as) for (const b of bs) {
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (w > 1 && h > 1) return [w, h];
    }
    return null;
  };
  for (const p of document.querySelectorAll('body, body *')) {
    if (p.childElementCount < 2 || p.closest(skipIn)) continue;
    const kids = [...p.children].map((e) => [e, flow(e)]).filter(([, r]) => r);
    for (let i = 0; i < kids.length; i++) {
      for (let j = i + 1; j < kids.length; j++) {
        const [e1, a] = kids[i], [e2, b] = kids[j];
        const m = meet(a, b);
        if (m && (words(e1) || words(e2))) add('overlap', e1, `${Math.round(m[0])}×${Math.round(m[1])} px`, e2);
      }
    }
  }

  // 4. Sideways scrollers inside the page (a NOTE).
  const scrollers = [];
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (/auto|scroll/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && vis(el)) scrollers.push(`${desc(el)} ${el.scrollWidth}/${el.clientWidth}`);
  }

  // The Theory's window table and the Compare table's show column header (BL310).
  const tw = document.querySelector('[data-testid=fft-theory-windows]');
  const table = tw?.querySelector('table')?.getBoundingClientRect();
  const theory = tw ? { scroll: tw.scrollWidth, client: tw.clientWidth, tableRight: Math.round(table.right), boxRight: Math.round(tw.getBoundingClientRect().right), vw, cells: tw.querySelectorAll('tbody td').length, heads: tw.querySelectorAll('thead th').length } : null;
  const ch = document.querySelector('[data-testid=fft-compare-table] thead th');
  const cmpHead = ch ? ch.textContent.trim() : null;
  // U7b (BL313): the page's legend against the band its plot's reference-line notes take (data-notes, canvas px).
  const lg = document.querySelector('[data-testid=fft-legend]');
  const cv = document.querySelector('[data-testid=fft-plot] canvas');
  const nb = lg?.dataset.notes?.split(',').map(Number);
  const lr = lg?.getBoundingClientRect();
  const legend = lr && cv ? { top: Math.round(lr.top), bottom: Math.round(lr.bottom), notes: nb ? nb.map((y) => Math.round(cv.getBoundingClientRect().top + y)) : null } : null;
  return { out, scrollers, theory, cmpHead, legend };
}

async function downscaled(context, png, path) {
  const p = await context.newPage();
  try {
    await p.setViewportSize({ width: 1000, height: 800 });
    await p.setContent(`<body style="margin:0"><img id="i" style="display:block;max-width:1000px" src="data:image/png;base64,${png.toString('base64')}"></body>`);
    await p.waitForFunction(() => document.getElementById('i').complete);
    writeFileSync(path, await p.locator('#i').screenshot());
  } finally {
    await p.close();
  }
}

async function shot(browser, base, state, [width, height], lang) {
  const phone = width < 600;
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone });
  const at = `${width}-${lang}`;
  try {
    await context.addInitScript((l) => { try { localStorage.setItem('site.theme', 'light'); localStorage.setItem('site.lang', l); } catch { /* about:blank */ } }, lang);
    const page = await context.newPage();
    record(page, A);
    page.setDefaultTimeout(60_000);
    await page.goto(base + ROUTE, { waitUntil: 'load', timeout: 60_000 });
    if (!(await idle(page, 30_000))) throw new Error('the first analysis did not end');
    await page.waitForFunction((l) => document.documentElement.lang === l, lang, { timeout: 10_000 });
    await STATES[state].run(page, WORDS[lang]);
    const open = await page.evaluate((s) => document.querySelector(s)?.dataset.sheet, SHELL);
    if (open && state !== 'compare-3') { await jsClick(page, `[data-testid=fft-toggle-${open}]`); await page.waitForTimeout(300); }
    if (state === 'theory') await page.evaluate(() => document.querySelector('[data-testid=fft-theory-windows]')?.scrollIntoView({ block: 'center' }));
    await frames(page, 3);
    await page.waitForTimeout(250); // transitions
    const res = await page.evaluate(probe, ALLOW);
    const dir = process.env.LAYOUT_SHOTS;
    if (dir && (res.out.length || (state === 'theory' && phone))) {
      mkdirSync(dir, { recursive: true });
      const png = await page.screenshot({ fullPage: !STATES[state].viewport && !phone });
      await downscaled(context, png, join(dir, `${state}-${at}.png`));
    }
    return { state, at, lang, width, ...res };
  } catch (e) {
    return { state, at, lang, width, error: String(e?.message ?? e).split('\n')[0].slice(0, 160) };
  } finally {
    await context.close().catch(() => {});
  }
}

export async function runLayout(browser, base) {
  fixtures();
  const only = process.env.LAYOUT_STATES?.split(',');
  const states = only ? BUILT.filter((s) => only.includes(s)) : BUILT;
  const lanes = LANGS.flatMap((lang) => WIDTHS.map((size) => states.map((s) => () => shot(browser, base, s, size, lang))));
  const results = (await Promise.all(lanes.map(async (lane) => { const out = []; for (const j of lane) out.push(await j()); return out; }))).flat();
  // Every finding, allowed or not, and every sideways scroller, whole (the table shows the first few), in out/layout.json.
  try { mkdirSync(OUT_DIR, { recursive: true }); writeFileSync(join(OUT_DIR, 'layout.json'), JSON.stringify(results.map(({ state, at, out, scrollers, error }) => ({ state, at, out, scrollers, error })), null, 1)); } catch { /* report only */ }
  const named = new Map(); // reason → shots
  for (const s of states) {
    for (const lang of LANGS) {
      const rs = results.filter((r) => r.state === s && r.lang === lang);
      const bad = rs.flatMap((r) => (r.error ? [`${r.at}: ${r.error}`] : r.out.filter((f) => !f.allowed).map((f) => `${r.at} ${f.kind} ${f.where} ${f.text} ${f.detail}`)));
      const ok = rs.flatMap((r) => (r.out ?? []).filter((f) => f.allowed).map((f) => { named.set(f.allowed, (named.get(f.allowed) ?? 0) + 1); return `${f.kind} ${f.where}`; }));
      check(A, `${s} in ${lang.toUpperCase()}: nothing cut off, overlapping or sideways at 390, 1024 and 1440`, rs.length === WIDTHS.length && bad.length === 0,
        bad.length ? `${bad.length}: ${bad.slice(0, 4).join(' || ')}` : `${rs.length} shots clean${ok.length ? `; allowed: ${[...new Set(ok)].join(', ')}` : ''}`);
    }
  }
  if (states.includes('theory')) {
    const ts = results.filter((r) => r.state === 'theory' && r.width === 390);
    const fit = (t) => t && t.scroll <= t.client + 1 && t.tableRight <= t.boxRight + 1 && t.boxRight <= t.vw && t.cells > 0 && t.heads === 5;
    check(A, 'theory at 390×844: the window table fits its box and the screen with no sideways scroll, real th and td (EN, NB)', ts.length === 2 && ts.every((r) => fit(r.theory)),
      ts.map((r) => (r.theory ? `${r.lang} ${r.theory.scroll}/${r.theory.client} px, table to ${r.theory.tableRight} of its box's ${r.theory.boxRight}, ${r.theory.heads} th, ${r.theory.cells} td` : `${r.lang} no table${r.error ? ` (${r.error})` : ''}`)).join('; '));
  }
  if (states.includes('compare-3')) {
    const cs = results.filter((r) => r.state === 'compare-3');
    check(A, 'compare-3: the show column\'s header has words of its own, EN and NB (BL310)', cs.length > 0 && cs.every((r) => r.cmpHead),
      [...new Set(cs.map((r) => `${r.lang} "${r.cmpHead}"`))].join('; '));
  }
  if (states.includes('window-shape')) {
    const ws = results.filter((r) => r.state === 'window-shape');
    const apart = (l) => l && l.notes && (l.bottom <= l.notes[0] || l.top >= l.notes[1]);
    check(A, "window-shape: the legend and the plot's coherent-gain and rms notes apart at 390, 1024 and 1440, EN and NB (BL313)", ws.length === 2 * WIDTHS.length && ws.every((r) => apart(r.legend)),
      ws.map((r) => (r.legend ? `${r.at} legend ${r.legend.top}–${r.legend.bottom}, notes ${r.legend.notes?.join('–') ?? 'none'}` : `${r.at} no legend${r.error ? ` (${r.error})` : ''}`)).join('; '));
    // U7c (BL317): Rectangular's coherent gain 1 and rms 1 sit at one height; their 15 px notes are stacked one under
    // the other (the plotter's stackLabel), so the band is two notes and the 2 px gap tall, not one note's 15 px.
    const stacked = (l) => l && l.notes && l.notes[1] - l.notes[0] >= 31;
    check(A, "window-shape: Rectangular's coherent-gain and rms notes, at one height, are stacked apart (a band of two notes) at 390, 1024 and 1440, EN and NB (BL317)", ws.length === 2 * WIDTHS.length && ws.every((r) => stacked(r.legend)),
      ws.map((r) => `${r.at} ${r.legend?.notes ? r.legend.notes[1] - r.legend.notes[0] : 'no'} px`).join('; '));
  }
  const stripScroll = results.filter((r) => r.width >= 1024).flatMap((r) => (r.scrollers ?? []).filter((x) => / in fft-strip/.test(x)).map((x) => `${r.state} ${r.at}: ${x}`));
  check(A, 'the headline strip scrolls sideways in no state at 1024 and 1440, EN and NB (BL312)', stripScroll.length === 0,
    stripScroll.length ? `${stripScroll.length}: ${stripScroll.slice(0, 4).join(' || ')}` : `${results.filter((r) => r.width >= 1024).length} shots`);
  note(A, 'allowed exceptions (shots)', named.size ? [...named].map(([k, n]) => `${k}: ${n}`).join(' || ') : 'none used');
  const sc = new Map();
  for (const r of results) for (const x of r.scrollers ?? []) { const k = x.replace(/ \d+\/\d+$/, ''); const v = sc.get(k) ?? new Set(); v.add(`${r.state} ${r.at}`); sc.set(k, v); }
  note(A, 'sideways scrollers inside the page (tables and formulas meant to scroll)', sc.size ? [...sc].map(([k, v]) => `${k} (${v.size}: ${[...v].slice(0, 3).join(', ')})`).join(' || ') : 'none');
}
