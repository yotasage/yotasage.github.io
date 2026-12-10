// INL step W4a (D63): the plotter's Inspector draws through `InspectorFrame` (components/Plotter/inspector/Frame.tsx)
// and its DOM must not change. `npx tsx seam-dom.mjs before|after [base URL]`: on the first example, the right pane's
// outerHTML, compared with every CSS-module class reduced to its local name (the rail's classes moved module) and the computed style of its frame, in five states:
// nothing selected, a trace, a marker, collapsed, and open again on the marker. `before` saves out/seam-dom.json;
// `after` compares against it and exits 1 on any difference. Both also print the B-JS of /plotter/main (gzip 9). Without
// a base URL it builds and serves the site as `npm run ui` does (port 3026, stopped at the end).

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HERE, expect, printSummary, section } from './lib.mjs';
import { ROUTE, closeArea, hover, launchBrowser, openArea, readState, settle, startSite } from './ui-lib.mjs';
import { firstLoadJs } from './perf-lib.mjs';

const mode = process.argv[2];
if (mode !== 'before' && mode !== 'after') { console.log('usage: seam-dom.mjs before|after [base URL]'); process.exit(2); }
const OUT_DIR = join(HERE, 'out');
const FILE = join(OUT_DIR, 'seam-dom.json');
const PANE = '#plotter-right-pane';
const INS = '[data-testid=plotter-right-inspector]';

/**
 * The pane's outerHTML as served (class hashes kept; `before` saves it so), and the computed style of the frame's own
 * elements (the aside, its head or rail, their buttons and icons, the dot and title), so CSS that moved module is checked.
 */
async function capture(page) {
  // No hover or running transition in the picture: the pointer leaves for the window's corner, animations finish.
  await page.mouse.move(0, 0);
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'), null, { timeout: 5000, polling: 'raf' }).catch(() => {});
  return page.evaluate((sel) => {
    const pane = document.querySelector(sel);
    const aside = pane.querySelector(':scope > aside');
    const own = [aside, ...aside.querySelectorAll(':scope > button, :scope > button > svg, :scope > div:first-child, :scope > div:first-child > *, :scope > div:first-child > button > svg')];
    const style = own.map((el) => {
      const cs = getComputedStyle(el);
      return Object.fromEntries([...cs].map((p) => [p, cs.getPropertyValue(p)]));
    });
    return { html: pane.outerHTML, style };
  }, PANE);
}

/**
 * Each class token reduced to its local name: the export's `<hash>_<name>` (a hash of 6, `_` first when it starts with
 * a digit), Turbopack dev's `<Module>-module__<hash>__<name>`, webpack's `<Module>_<name>__<hash>`.
 */
const localName = (c) => /^[\w.]+?-module__[\w-]+?__([\w-]+)$/.exec(c)?.[1] ?? /^_?[\w-]{6}_([A-Za-z][\w-]*)$/.exec(c)?.[1] ?? /^[A-Za-z0-9]+_([A-Za-z0-9-]+)__[\w-]{5}$/.exec(c)?.[1] ?? c;
const normalise = (html) => html.replace(/ class="([^"]*)"/g, (_, cls) => ` class="${cls.split(/\s+/).map(localName).join(' ')}"`);

async function waitTarget(page, kind) {
  await page.waitForSelector(`${INS}[data-target=${kind}]`, { timeout: 8000 });
  await page.waitForSelector(`${INS} [data-testid^=plotter-inspector-section-]`, { timeout: 8000 });
}

const t0 = performance.now();
const site = await startSite(process.argv[3]);
const { browser } = await launchBrowser();
const states = {};
let bjs = null;
try {
  bjs = await firstLoadJs(site.base, ROUTE);
  const { context, page } = await openArea(browser, site.base, 'seamdom');
  try {
    await waitTarget(page, 'figure');
    states.nothing = await capture(page);

    await page.evaluate(() => document.querySelector('[data-testid=sidebar-tab-traces]')?.click());
    await page.locator('[data-testid=plotter-trace-inspect]').first().click();
    await waitTarget(page, 'trace');
    states.trace = await capture(page);

    await page.click('[data-testid=plotter-tool-marker]');
    const pm = await hover(page, 0.5, 0.5);
    const b = await readState(page);
    await page.mouse.click(pm.x, pm.y);
    const st = await settle(page, b, (s) => s.figure.markers.length > b.figure.markers.length);
    await page.click('[data-testid=plotter-tool-cursors]');
    const marker = st.state.figure.markers.at(-1);
    if (!marker) throw new Error('the Marker tool placed no marker');
    await page.evaluate(() => document.querySelector('[data-testid=sidebar-tab-traces]')?.click());
    await page.click(`[data-testid=sidebar-marker-item-${marker.id}]`);
    await waitTarget(page, 'marker');
    states.marker = await capture(page);

    await page.click(`${INS} button[aria-label="Hide the Inspector"]`);
    await page.waitForSelector(INS, { state: 'detached', timeout: 8000 });
    states.collapsed = await capture(page);

    await page.locator(`${PANE} aside button`).last().click();
    await waitTarget(page, 'marker');
    states.reopened = await capture(page);
  } finally { await closeArea('seamdom', context, page); }
} finally {
  await browser.close().catch(() => {});
  site.stop();
}

section('seam-dom');
console.log(`=== B-JS of ${ROUTE}: ${(bjs.gzip / 1000).toFixed(2)} kB gzip (${bjs.scripts} scripts)`);
if (mode === 'before') {
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(FILE, JSON.stringify({ bjs, states }, null, 1));
  expect('W4a before: five states captured', Object.entries(states).filter(([, v]) => !v).map(([k]) => k), `${Object.keys(states).join(', ')} → ${FILE}`);
} else {
  const was = JSON.parse(readFileSync(FILE, 'utf8'));
  writeFileSync(FILE.replace('.json', '-after.json'), JSON.stringify({ bjs, states }, null, 1));
  for (const [k, w] of Object.entries(was.states)) {
    const v = normalise(w.html);
    const now = normalise(states[k]?.html ?? '');
    let at = 0;
    while (at < v.length && v[at] === now[at]) at++;
    expect(`W4a the Inspector's DOM is unchanged: ${k}`, v === now ? [] : [`differs at ${at}: was …${v.slice(Math.max(0, at - 80), at + 80)}… now …${now.slice(Math.max(0, at - 80), at + 80)}…`], `${v.length} characters`);
    const ns = states[k]?.style ?? [];
    const bad = ns.length === w.style.length ? [] : [`${w.style.length} elements before, ${ns.length} now`];
    w.style.forEach((cs, i) => {
      for (const p of new Set([...Object.keys(cs), ...Object.keys(ns[i] ?? {})])) if (cs[p] !== ns[i]?.[p]) bad.push(`element ${i} ${p}: ${cs[p]} → ${ns[i]?.[p]}`);
    });
    expect(`W4a the frame's computed style is unchanged: ${k}`, bad.slice(0, 8), `${w.style.length} elements`);
  }
  const d = (bjs.gzip - was.bjs.gzip) / 1000;
  expect('W4a B-JS unchanged within ±0.1 kB', Math.abs(d) <= 0.1 ? [] : [`${d.toFixed(2)} kB`], `${(was.bjs.gzip / 1000).toFixed(2)} → ${(bjs.gzip / 1000).toFixed(2)} kB (${d >= 0 ? '+' : ''}${d.toFixed(2)})`);
}
process.exit(printSummary(t0) ? 1 : 0);
