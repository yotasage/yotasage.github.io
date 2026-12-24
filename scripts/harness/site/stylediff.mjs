// Two builds of the site side by side: does any element of any page look different? For changes that should not be
// seen (a stylesheet moved, a bundler or a package updated): the order of the rules can change with the chunks they
// are in, and then a rule wins or loses without a word (BL755, docs/hygiene/notes-first-load-css.md).
//
//   npm run build:export; copy out/ to <before>; make the change; npm run build:export
//   node scripts/harness/site/stylediff.mjs --before <before> [--after <out>] [route …]
//       --quick        the page as it opens only      --jobs n    routes at a time (3 unless said)
//       --json file    every difference               --theirs    differences are listed, but exit 0
//       --openers f    after the task the steps of this module's OPENERS ({ route: [[name, open(page)], …] }), in
//                      place of openers.mjs: for the states of one tool
//
// Every page is opened from both builds and the computed style (every property) of every element, its ::before and its
// ::after compared:
//   - as it opens: light at 1280, 900 and 390 px and in print, dark and high contrast at 1280 px;
//   - with the rules of :hover, of :focus, :focus-visible and :focus-within, and of :active holding for every element at
//     once (each such rule gets a copy of itself just after it, with an attribute of the same weight for the state);
//   - each of the header's workspaces, light at 1280 and 390 px, dark, and hover;
//   - the same in Teaching mode;
//   - after the page's task (tasks.mjs) and after each of its openers (openers.mjs), light and dark: dialogs, panels and
//     parts that load late.
// Transitions and animations are off. A difference is looked at again twice before it counts, so a page that is still
// loading is not one. Sizes and places are told apart from the rest ("size only"): they follow from any text that is
// not the same in both, such as a time or a commit.

import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { click, launch, OUT, serveStatic, settle, waitFor, withLimit } from '../kit/index.mjs';
import { closeDialog, OPENERS as EVERYDAY } from './openers.mjs';
import { exportedRoutes } from './serve.mjs';
import { TASKS } from './tasks.mjs';

const args = process.argv.slice(2);
const option = (name) => { const i = args.indexOf(name); return i < 0 ? undefined : args.splice(i, 2)[1]; };
const flag = (name) => { const i = args.indexOf(name); if (i >= 0) args.splice(i, 1); return i >= 0; };
const before = option('--before'), after = resolve(option('--after') ?? OUT), json = option('--json');
const jobs = Number(option('--jobs') ?? 3), quick = flag('--quick'), theirs = flag('--theirs');
const steps = option('--openers');
const OPENERS = steps ? (await import(pathToFileURL(resolve(steps)).href)).OPENERS : EVERYDAY;
if (!before) { console.error('stylediff.mjs: --before <a copy of the other build\'s out/> is missing'); process.exit(1); }
const routes = args.length ? args : exportedRoutes(after).filter((r) => !/^\/python\//.test(r)); // those forward to another site

const [a, b] = await Promise.all([serveStatic({ dir: resolve(before) }), serveStatic({ dir: after })]);
const { browser } = await launch();

/** In the page: for every element a hash of what it looks like and one of its size and place; with `ask`, the values. */
function look(ask) {
  const SIZE = /^(width|height|inline-size|block-size|top|left|right|bottom|inset|transform-origin|perspective-origin|(min-|max-)?(width|height)|grid-template|x$|y$|r$|rx|ry|cx|cy|d$|transform$)/;
  const props = (window.__props ??= [...getComputedStyle(document.documentElement)].filter((p) => !p.startsWith('--')));
  const hash = (h, s) => { for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return h; };
  const els = [document.documentElement, ...document.querySelectorAll('body, body *')].filter((e) => !/^(SCRIPT|STYLE|NOSCRIPT|LINK|TEMPLATE)$/.test(e.tagName));
  const read = (e, pseudo) => { const cs = getComputedStyle(e, pseudo); return pseudo && (cs.content === 'none' || cs.content === 'normal') ? null : cs; };
  if (ask) {
    return ask.map((i) => {
      const e = els[i];
      const name = `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${e.getAttribute('class') ? `.${e.getAttribute('class').trim().split(/\s+/).join('.')}` : ''}`;
      const values = {};
      for (const pseudo of [null, '::before', '::after']) { const cs = read(e, pseudo); if (cs) for (const p of props) values[(pseudo ?? '') + p] = cs.getPropertyValue(p); else values[`${pseudo}`] = 'none'; }
      return { name, text: (e.textContent ?? '').trim().slice(0, 40), values };
    });
  }
  return els.map((e) => {
    let style = hash(7, e.tagName), size = 7;
    for (const pseudo of [null, '::before', '::after']) {
      const cs = read(e, pseudo);
      if (!cs) { style = hash(style, 'none'); continue; }
      for (const p of props) { const v = cs.getPropertyValue(p); if (SIZE.test(p)) size = hash(size, v); else style = hash(style, v); }
    }
    return [style, size];
  });
}

/** In the page: a copy of every rule of a state, just after the rule, with attributes (which React leaves alone) in place of the pseudo-classes. */
function stateRules() {
  const swap = (s) => s.replace(/:hover\b/g, '[data-x-hover]').replace(/:focus(-visible|-within)?(?![\w-])/g, '[data-x-focus]').replace(/:active\b/g, '[data-x-active]');
  const walk = (owner) => {
    let list; try { list = owner.cssRules; } catch { return; }
    for (let i = list.length - 1; i >= 0; i--) {
      const r = list[i];
      if (r.selectorText && /:(hover|focus|active)\b/.test(r.selectorText)) { try { owner.insertRule(r.cssText.replace(r.selectorText, swap(r.selectorText)), i + 1); } catch { /* a pseudo-element that takes no class */ } }
      else if (r.cssRules && !r.selectorText) walk(r);
    }
  };
  for (const sheet of document.styleSheets) { if (sheet.__done) continue; sheet.__done = true; walk(sheet); }
}
const states = (on) => { for (const x of document.querySelectorAll('html, body, body *')) for (const c of ['x-hover', 'x-focus', 'x-active']) x.toggleAttribute(`data-${c}`, on.includes(c)); };

const found = [];
let compared = 0, elements = 0;
/**
 * Compares the two pages as they stand; what differs three times, 0.5 s apart, is a difference. `held`: the states of
 * the rules that hold for every element, put on again each time for the elements that are new.
 */
async function compare(pages, route, state, held = []) {
  let diff = null;
  for (let tries = 0; tries < 3; tries++) {
    if (tries) await settle('what a page was still doing', 500);
    if (held.length) await Promise.all(pages.map((p) => p.evaluate(stateRules).then(() => p.evaluate(states, held))));
    const [x, y] = await Promise.all(pages.map((p) => withLimit(`${route} ${state}: the styles`, p.evaluate(look), 60_000)));
    if (x.length !== y.length) { diff = { route, state, kind: 'elements', note: `${x.length} elements before, ${y.length} after` }; continue; }
    const style = [], size = [];
    for (let i = 0; i < x.length; i++) { if (x[i][0] !== y[i][0]) style.push(i); else if (x[i][1] !== y[i][1]) size.push(i); }
    if (!style.length && !size.length) { diff = null; elements += x.length; break; }
    const ask = [...style.slice(0, 12), ...size.slice(0, style.length ? 0 : 6)];
    const [v, w] = await Promise.all(pages.map((p) => p.evaluate(look, ask)));
    diff = { route, state, kind: style.length ? 'style' : 'size', note: `${style.length} elements look different, ${size.length} by size or place only`, elements: v.map((e, k) => ({ name: e.name, after: w[k].name, text: e.text, was: w[k].text === e.text ? undefined : w[k].text, props: Object.keys({ ...e.values, ...w[k].values }).filter((p) => e.values[p] !== w[k].values[p]).slice(0, 14).map((p) => `${p}: ${String(e.values[p]).slice(0, 70)} -> ${String(w[k].values[p]).slice(0, 70)}`) })) };
  }
  compared++;
  if (diff) found.push(diff);
}

const STILL = '*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}html{scroll-behavior:auto!important}';
async function openPair(route, mode = 'standard') {
  const pages = await Promise.all([a, b].map(async ({ base }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-GB', reducedMotion: 'reduce', colorScheme: 'light' });
    await context.addInitScript((m) => { try { localStorage.setItem('site.theme', 'light'); localStorage.setItem('site.mode', m); } catch { /* no storage */ } }, mode);
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    await page.goto(base + route, { waitUntil: 'load', timeout: 45_000 });
    await waitFor('the hydrated page', () => page.evaluate(() => !!document.querySelector('footer') && !!window.next?.router?.isReady), { timeout: 30_000, every: 100 });
    await page.addStyleTag({ content: STILL });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    return page;
  }));
  return { pages, close: () => Promise.all(pages.map((p) => p.context().close())) };
}
const both = (pages, fn) => Promise.all(pages.map(fn));
const theme = (pages, t) => both(pages, (p) => p.evaluate((v) => { document.documentElement.dataset.dsTheme = v; }, t));
const width = (pages, w) => both(pages, (p) => p.setViewportSize({ width: w, height: 900 }));
async function themes(pages, route, state, list) { for (const t of list) { await theme(pages, t); await compare(pages, route, `${state}, ${t}`); } await theme(pages, 'light'); }
async function pressed(pages, route, state, list) {
  for (const s of list) {
    await compare(pages, route, `${state}, ${s.map((x) => x.slice(2)).join(' + ')}`, s);
    await both(pages, (p) => p.evaluate(states, []));
  }
}
const workspaces = (page) => page.locator('header [role="tab"]:visible');

async function checkRoute(route) {
  for (const mode of quick ? ['standard'] : ['standard', 'teaching']) {
    const { pages, close } = await openPair(route, mode);
    try {
      const at = mode === 'teaching' ? 'teaching' : 'as it opens';
      await compare(pages, route, `${at}, light`);
      if (mode === 'standard') {
        for (const w of [900, 390]) { await width(pages, w); await compare(pages, route, `${at}, ${w} px`); }
        await width(pages, 1280);
        await both(pages, (p) => p.emulateMedia({ media: 'print' }));
        await compare(pages, route, `${at}, print`);
        await both(pages, (p) => p.emulateMedia({ media: null }));
        await pressed(pages, route, at, [['x-hover'], ['x-focus'], ['x-hover', 'x-active']]);
      }
      await themes(pages, route, at, mode === 'standard' ? ['dark', 'hc'] : ['dark']);
      if (quick) continue;
      const n = Math.min(...await both(pages, (p) => workspaces(p).count()));
      for (let i = 1; i < n; i++) {
        await both(pages, (p) => click(p, workspaces(p).nth(i), { timeout: 20_000 }));
        await both(pages, (p) => waitFor(`workspace ${i + 1} open`, async () => (await workspaces(p).nth(i).getAttribute('aria-selected')) === 'true', { timeout: 20_000 }));
        await both(pages, (p) => p.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {}));
        const state = `${at}, workspace ${i + 1}`;
        await compare(pages, route, state);
        if (mode === 'teaching') continue;
        await width(pages, 390); await compare(pages, route, `${state}, 390 px`); await width(pages, 1280);
        await pressed(pages, route, state, [['x-hover']]);
        await themes(pages, route, state, ['dark']);
      }
    } finally { await close(); }
  }
  if (quick || (!TASKS[route] && !OPENERS[route])) return;
  const { pages, close } = await openPair(route);
  try {
    const steps = [...(TASKS[route] ? [['the task', (p) => TASKS[route].run(p)]] : [])];
    for (const [name, run] of steps) {
      await both(pages, run);
      await compare(pages, route, name);
      await pressed(pages, route, name, [['x-hover']]);
      await themes(pages, route, name, ['dark']);
      await width(pages, 390); await compare(pages, route, `${name}, 390 px`); await width(pages, 1280);
    }
  } finally { await close(); }
  if (!OPENERS[route]) return;
  const again = await openPair(route);
  try {
    for (const [name, run] of OPENERS[route]) {
      await both(again.pages, run);
      await compare(again.pages, route, name);
      await pressed(again.pages, route, name, [['x-hover']]);
      await themes(again.pages, route, name, ['dark']);
      await both(again.pages, closeDialog);
    }
  } finally { await again.close(); }
}

const t0 = Date.now();
const left = [...routes];
let broken = 0;
await Promise.all(Array.from({ length: jobs }, async () => {
  while (left.length) {
    const route = left.shift(), from = found.length, t = Date.now();
    let said = '';
    try { await withLimit(route, checkRoute(route), 900_000); } catch (e) { broken++; said = `  STOPPED: ${String(e?.message ?? e).split('\n')[0]}`; }
    const mine = found.slice(from).filter((d) => d.route === route);
    console.log(`${said || mine.some((d) => d.kind !== 'size') ? 'DIFF' : mine.length ? 'size' : 'same'}  ${route.padEnd(28)} ${((Date.now() - t) / 1000).toFixed(0)} s${said}`);
    for (const d of mine) { console.log(`      ${d.state}: ${d.note}`); for (const e of (d.elements ?? []).slice(0, 3)) console.log(`        ${e.name.slice(0, 110)} "${e.text}"${e.was === undefined ? '' : ` / "${e.was}"`}: ${e.props.slice(0, 5).join('; ')}`); }
  }
}));
await browser.close();
await Promise.all([a.stop(), b.stop()]);
if (json) writeFileSync(json, JSON.stringify(found, null, 1));
const real = found.filter((d) => d.kind !== 'size');
console.log(`\n${routes.length} pages, ${compared} comparisons, ${elements} elements the same; ${real.length} comparisons with a difference, ${found.length - real.length} by size only, ${broken} pages not finished; ${((Date.now() - t0) / 1000).toFixed(0)} s`);
process.exit((real.length || broken) && !theirs ? 1 : 0);
