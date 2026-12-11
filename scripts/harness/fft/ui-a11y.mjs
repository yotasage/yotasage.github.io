// npm run ui, area `a11y` (U6b-1, ux.md §9, P37–P40; after the plotter's ui-a11y.mjs). Four parts:
//
// 1. axe-core (harness only, MPL-2.0, never served; U7b: the Theory tab without a landmark violation) in every state of the screenshot matrix (R1a: its
//    state `status-note` has the status note open, every other state has it closed) (shots-states.mjs: each
//    built state at 390, 1024 and 1440 in Light, Dark and High Contrast, and at 1440 Light in Norwegian) and in the
//    states the matrix has no shot of: Customize…, a tile's menu, the meter view (with a pass and a fail limit), the
//    strip with those limits and collapsed to its tab,  the Show menu (E1d-1: Export is a dialog, scanned from E1d-2), the open dock, and on a phone the Data & Setup and Results sheets and More. A serious or critical violation fails its
//    state's row; colour contrast (U6b-2a) is a check over every scan in each theme with every failing pair in
//    out/a11y-contrast.json (ui-contrast.mjs), and the moderate and minor ones are a NOTE by rule.
//    Four lanes (the three themes and Norwegian) run side by side, each scan in a fresh context, as shots.mjs does.
// 2. The keyboard-only walk at 1440×900 with both panels and the dock open and every setup section expanded: Tab from
//    the top of the page to the footer in Light, Dark and High Contrast, every stop with a drawn focus ring (its
//    outline or box shadow, or its parent's for a :focus-within ring) at 3:1 or more against what it is drawn on
//    (U6b-2a, ringMeasure in ui-contrast.mjs) and the regions in ux.md §9's order (title bar,
//    toolbar, Data & Setup, headline strip, plot, Results, dock, status line); a tab list's tabs by the arrow keys. Then
//    the states of the onehome inventory reached by keys only (each view chosen with the arrows and Enter, the Show
//    menu opened with Enter, each dock tab by the arrows, the Theory tab, Paste data, the settings that ask
//    for more fields chosen in their lists by keys, undone with Ctrl+Z): every control of the inventory is reached.
// 3. The plot: one tab stop with role, name and text alternative (the tone, the rail's headline rows exactly, the
//    harmonics; renewed for another dataset), the arrow keys moving cursor A one bin and Shift ten, and the polite live
//    region (empty on load, then at most once a second, its last words the status line's cursor readout).
// 4. Dialogs and popovers by keys: the Coherent setup (focus in, Tab kept inside, Escape, focus back), Customize…, a
//    tile's menu, the meter view (the plot inert, Escape), the Show menu, and on a phone the three sheets and More.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { check, closeArea, idle, note, openArea, record, ROUTE, SHELL, startExample, stored, waitFor } from './ui-lib.mjs';
import { BUILT, fixtures, frames, jsClick, LANES, STATES, WORDS } from './shots-states.mjs';
import { CONDITIONS, controlsInPage, deskInventory, expandSections } from './ui-onehome.mjs';
import { runReadCardAxe } from './ui-start-error.mjs';
import { collapsedWithLimits, contrastByPair, installColour, limitMarks, ringMeasure, ringOf, withLimits } from './ui-contrast.mjs';

const require = createRequire(import.meta.url);
const AXE_SRC = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const A = 'a11y';
const DESK = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

// --- 1. axe ----------------------------------------------------------------------------------------------------------
/** axe-core on the whole document: each violation with its impact, count and first nodes (contrast by colour pair). */
export async function axeScan(page) {
  await page.evaluate(AXE_SRC);
  return page.evaluate(async () => {
    const r = await window.axe.run(document, { resultTypes: ['violations'] });
    const pairs = (v) => [...new Set(v.nodes.map((n) => {
      const d = n.any[0]?.data ?? {};
      return `${d.fgColor} on ${d.bgColor} ${d.contrastRatio}:1 (${n.target.join(' ').slice(-40)})`;
    }))];
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, where: v.id === 'color-contrast' ? pairs(v) : v.nodes.slice(0, 3).map((n) => n.target.join(' ').slice(-70)) }));
  });
}

const openPanel = async (page, btn, panel) => {
  if (!(await jsClick(page, `[data-testid=${btn}]`))) throw new Error(`no ${btn}`);
  await page.waitForSelector(`[data-testid=${panel}]:not([hidden])`, { timeout: 10_000 });
  await frames(page, 2);
};
const phoneMenu = async (page, menu) => {
  if (await page.evaluate((s) => document.querySelector(s)?.dataset.mode === 'phone', SHELL)) await jsClick(page, '[data-testid=fft-phone-more]');
  await openPanel(page, menu, `${menu}-panel`);
};
/** U8d-2b (D43): the Text tool (in More on a phone, closed again by its button), a note placed at 40 %, 35 % of the
 *  plot area once the notes part is here (up to 8 s), its editor open. */
const placeNote = async (page) => {
  const phone = await page.evaluate((s) => document.querySelector(s)?.dataset.mode === 'phone', SHELL);
  if (phone) await openPanel(page, 'fft-phone-more', 'fft-phone-more-panel');
  await jsClick(page, '[data-testid=fft-tool-text]');
  if (phone && (await page.getAttribute('[data-testid=fft-phone-more]', 'aria-expanded')) === 'true') await jsClick(page, '[data-testid=fft-phone-more]');
  await page.waitForFunction(() => 'notes' in (document.querySelector('[data-testid=fft-plot]')?.dataset ?? {}), null, { timeout: 8000 });
  await page.waitForTimeout(200);
  const p = await page.evaluate(() => {
    const d = document.querySelector('[data-testid=fft-plot]');
    const c = d.querySelector('canvas').getBoundingClientRect();
    const [x, y, w, h] = d.dataset.area.split(',').map(Number);
    return { x: c.left + x + w * 0.4, y: c.top + y + h * 0.35 };
  });
  await page.mouse.click(p.x, p.y);
  await page.waitForSelector('[data-testid=plotter-item-editor]', { timeout: 8000 });
};

/** The states axe scans besides the matrix's (kept open for the scan; `phone` only at 390; `marks`: the limit marks measured). */
const EXTRA = {
  'notes-editor': { run: placeNote },
  // X1b-1b: the start screen over the work with a recent file (its thumbnail drawn), Continue and the examples.
  'start-recent': {
    run: async (page) => {
      const rows = ['t,v'];
      for (let i = 0; i < 4096; i++) rows.push(`${i * 1e-6},${Math.sin((2 * Math.PI * 61 * i) / 4096).toFixed(6)}`);
      await jsClick(page, '[data-testid=fft-start-button]');
      await page.locator('[data-testid=fft-start-file]').setInputFiles({ name: 'a11y-recent.csv', mimeType: 'text/csv', buffer: Buffer.from(rows.join('\n')) });
      await idle(page, 30_000, (d) => d.result === 'a11y-recent.csv' && d.start === '0');
      // Its thumbnail is written after the first result: the start screen reads the list when it opens.
      await page.waitForFunction(() => new Promise((res) => {
        const rq = indexedDB.open('ys-fft');
        rq.onerror = () => res(false);
        rq.onsuccess = () => {
          const g = rq.result.transaction('recent').objectStore('recent').get('list');
          g.onsuccess = () => { rq.result.close(); res(!!g.result?.entries?.[0]?.thumb); };
          g.onerror = () => { rq.result.close(); res(false); };
        };
      }), null, { timeout: 10_000, polling: 200 });
      await jsClick(page, '[data-testid=fft-start-button]');
      await page.waitForSelector('[data-testid=fft-start-recent-0] svg path', { state: 'attached', timeout: 10_000 });
      await frames(page, 2);
    },
  },
  'notes-list': {
    run: async (page) => {
      await placeNote(page);
      await page.keyboard.press('Enter');
      await page.waitForSelector('[data-testid=plotter-item-editor]', { state: 'detached', timeout: 5000 });
      // The dock's Markers tab: from the status line's tab where it shows, else the dock opened (a sheet on a phone).
      const vis = (sel) => page.evaluate((x) => !!document.querySelector(x)?.getClientRects().length, sel);
      if (await vis('[data-testid=fft-status-tab-markers]')) await jsClick(page, '[data-testid=fft-status-tab-markers]');
      else {
        if (!(await vis('[data-testid=fft-dock-tab-markers]'))) await jsClick(page, '[data-testid=fft-toggle-dock]');
        await page.waitForSelector('[data-testid=fft-dock-tab-markers]', { state: 'visible', timeout: 5000 });
        await jsClick(page, '[data-testid=fft-dock-tab-markers]');
      }
      await page.waitForFunction(() => document.querySelector('[data-testid=fft-dock-panel]')?.dataset.tab === 'markers', null, { timeout: 5000 });
      // The Markers table and the Notes list are lazy chunks: waited for up to 8 s.
      await page.waitForSelector('[data-testid=fft-note-row]', { timeout: 8000 });
      await frames(page, 2);
    },
  },
  // U8d-3: the note's style popover open under its row (a chunk of its own: up to 8 s).
  'note-style': {
    run: async (page) => {
      await EXTRA['notes-list'].run(page);
      await jsClick(page, '[data-testid^=fft-note-style-n]');
      await page.waitForSelector('[data-testid=fft-note-style-panel]', { timeout: 8000 });
      await frames(page, 2);
    },
  },
  customize: { run: (page) => openPanel(page, 'fft-strip-customize', 'fft-strip-panel') },
  'tile-menu': {
    run: async (page) => {
      // U8d-2a: the strip is lazy: wait up to 5 s for a tile's ⋮.
      await page.waitForSelector('[data-testid^=fft-tile-menu-]', { state: 'attached', timeout: 5000 }).catch(() => {});
      const id = await page.evaluate(() => document.querySelector('[data-testid^=fft-tile-menu-]')?.dataset.testid);
      if (!id) throw new Error('no tile menu button');
      await openPanel(page, id, 'fft-tile-menu-panel');
    },
  },
  meter: { marks: true, run: async (page) => { await withLimits(page); await openPanel(page, 'fft-strip-meter', 'fft-meter'); } },
  limits: { marks: true, run: withLimits },
  'strip-collapsed': { marks: true, run: collapsedWithLimits },
  'show-menu': { run: (page) => phoneMenu(page, 'fft-show-menu') },
  'dock-open': {
    run: async (page) => {
      await jsClick(page, '[data-testid=fft-toggle-dock]');
      await page.waitForSelector(`${SHELL}[data-dock-open], ${SHELL}[data-sheet=dock]`, { timeout: 5000 });
      await frames(page, 2);
    },
  },
  'sheet-left': { phone: true, run: async (page) => { await jsClick(page, '[data-testid=fft-toggle-left]'); await page.waitForSelector(`${SHELL}[data-sheet=left]`); await page.waitForTimeout(300); } },
  'sheet-right': { phone: true, run: async (page) => { await jsClick(page, '[data-testid=fft-toggle-right]'); await page.waitForSelector(`${SHELL}[data-sheet=right]`); await page.waitForTimeout(300); } },
  more: { phone: true, run: (page) => openPanel(page, 'fft-phone-more', 'fft-phone-more-panel') },
  // E1d-2's 'export-dialog' state is a state of the matrix since E1e (shots-states.mjs, with 'export-data').
  // X2b-2: the shortcut sheet opened by `?` (a chunk of its own: up to 10 s).
  'key-sheet': {
    run: async (page) => {
      await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));
      await page.keyboard.press('?');
      await page.waitForSelector('[data-testid=fft-key-sheet]', { timeout: 10_000 });
    },
  },
};

async function scan(browser, base, state, [width, height], theme, lang, extra) {
  const phone = width < 600;
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone });
  const at = `${width}-${theme}${lang === 'en' ? '' : `-${lang}`}`;
  try {
    await context.addInitScript(([t, l]) => { try { localStorage.setItem('site.theme', t); localStorage.setItem('site.lang', l); } catch { /* about:blank */ } }, [theme, lang]);
    const page = await context.newPage();
    record(page, A);
    page.setDefaultTimeout(60_000);
    await page.goto(base + ROUTE, { waitUntil: 'load', timeout: 60_000 });
    if (!(await idle(page, 30_000))) throw new Error('the first analysis did not end');
    await page.waitForFunction((l) => document.documentElement.lang === l, lang, { timeout: 10_000 });
    if (extra) {
      await startExample(page); // X1b-1a: the extra states are on the 12-bit ADC example
      await EXTRA[state].run(page);
    }
    else {
      await STATES[state].run(page, WORDS[lang]);
      // As shots.mjs: a sheet opened to set a field is closed again (Compare keeps the dock's).
      const open = await page.evaluate((s) => document.querySelector(s)?.dataset.sheet, SHELL);
      if (open && state !== 'compare-3') {
        await jsClick(page, `[data-testid=fft-toggle-${open}]`);
        await page.waitForTimeout(300);
      }
    }
    await frames(page, 3);
    await page.waitForTimeout(250); // transitions
    const marks = extra && EXTRA[state].marks ? (await page.evaluate(installColour), await page.evaluate(limitMarks)) : null;
    return { state, at, v: await axeScan(page), marks };
  } catch (e) {
    return { state, at, error: String(e?.message ?? e).split('\n')[0].slice(0, 160) };
  } finally {
    await context.close().catch(() => {});
  }
}

async function axeMatrix(browser, base) {
  fixtures();
  const jobs = LANES.map((lane) => {
    const list = [];
    for (const size of lane.widths) {
      for (const s of BUILT) list.push([s, size, false]);
      for (const [s, x] of Object.entries(EXTRA)) if (!x.phone || size[0] < 600) list.push([s, size, true]);
    }
    return list.map(([s, size, extra]) => () => scan(browser, base, s, size, lane.theme, lane.lang, extra));
  });
  const results = (await Promise.all(jobs.map(async (lane) => { const out = []; for (const j of lane) out.push(await j()); return out; }))).flat();
  const states = [...BUILT, ...Object.keys(EXTRA)];
  const contrast = [];
  const minor = new Map(); // rule → scans
  for (const s of states) {
    const rs = results.filter((r) => r.state === s);
    const errors = rs.filter((r) => r.error);
    const bad = [];
    for (const r of rs.filter((x) => x.v)) {
      for (const v of r.v) {
        if (v.id === 'color-contrast') contrast.push({ state: s, at: r.at, where: v.where });
        else if (v.impact === 'serious' || v.impact === 'critical') bad.push(`${r.at} ${v.impact} ${v.id} ×${v.n}: ${v.where.join(' | ')}`);
        else {
          const m = minor.get(`${v.impact} ${v.id}`) ?? { n: 0, states: new Set(), where: v.where[0] };
          m.n += 1;
          m.states.add(s);
          minor.set(`${v.impact} ${v.id}`, m);
        }
      }
    }
    check(A, `axe ${s}: no serious or critical violation (${rs.length} scans${STATES[s] ? ', every shot of the matrix' : ''})`,
      bad.length === 0 && errors.length === 0 && rs.length > 0,
      [...errors.map((r) => `${r.at}: ${r.error}`), ...bad].slice(0, 4).join(' || ') || `${rs.length} scans clean`);
  }
  // U6b-2a: text 4.5:1 (large 3:1) in every scan of the three themes, Norwegian included; every pair in out/a11y-contrast.json.
  const { per, list } = contrastByPair(contrast);
  const scanned = (t) => results.filter((r) => r.v && r.at.split('-')[1] === t).length;
  for (const t of ['light', 'dark', 'hc']) {
    const mine = list.filter((p) => p.scans.some((x) => x.split(' ')[1].split('-')[1] === t));
    check(A, `axe: colour contrast, 0 violations in every ${t} scan (${scanned(t)} scans${t === 'light' ? ', Norwegian included' : ''})`, scanned(t) > 0 && per[t] === 0,
      per[t] ? `${per[t]} scans, ${mine.length} pairs: ${mine.slice(0, 3).map((p) => `${p.pair} ×${p.scans.length}`).join(' || ')}` : `${scanned(t)} scans clean`);
  }
  // U6b-2a: the pass and fail marks (border, stripe) at 3:1 against their tile and around it (WCAG 1.4.11).
  for (const t of ['light', 'dark', 'hc']) {
    const ms = results.filter((r) => r.marks && r.at.split('-')[1] === t).flatMap((r) => r.marks.map((m) => ({ ...m, at: `${r.state} ${r.at}` })));
    const low = ms.filter((m) => m.ratio < 3);
    const worst = ms.reduce((w, m) => (!w || m.ratio < w.ratio ? m : w), null);
    check(A, `${t}: every limit mark (pass, fail) is 3:1 or more against its tile and the strip (${ms.length} marks in the limits, collapsed and meter states)`, ms.length > 0 && low.length === 0 && ms.some((m) => m.verdict === 'pass') && ms.some((m) => m.verdict === 'fail'),
      low.length ? low.slice(0, 4).map((m) => `${m.at} ${m.id} ${m.verdict} ${m.mark} on ${m.bg} ${m.ratio}:1`).join(' || ') : worst ? `worst ${worst.ratio}:1 (${worst.verdict} ${worst.mark} on ${worst.bg}, ${worst.at})` : 'no marks');
  }
  // U7b (BL315): on the Theory tab its view is the page's one main landmark (the analyzer's is inert and hidden).
  const th = results.filter((r) => r.state === 'theory');
  const lm = th.flatMap((r) => (r.v ?? []).filter((v) => /^landmark-(one-main|no-duplicate-main|main-is-top-level)$/.test(v.id)).map((v) => `${r.at} ${v.id}`));
  check(A, `axe theory: no landmark-one-main, landmark-no-duplicate-main or landmark-main-is-top-level (${th.length} scans; BL315)`, th.length > 0 && th.every((r) => r.v) && lm.length === 0,
    lm.length ? lm.slice(0, 4).join(' || ') : `${th.length} scans clean`);
  // U7c (BL319): axe's region rule counts a named element as content; the tab panels carry no name, so nothing is outside a landmark.
  const rg = results.flatMap((r) => (r.v ?? []).filter((v) => v.id === 'region').map((v) => `${r.state} ${r.at}: ${v.where.join(' | ')}`));
  check(A, `axe: no moderate region violation (content outside a landmark) in any scan (${results.filter((r) => r.v).length} scans; BL319)`, results.some((r) => r.v) && rg.length === 0,
    rg.length ? `${rg.length} scans: ${rg.slice(0, 3).join(' || ')}` : 'none');
  note(A, 'axe: moderate and minor violations (scans per rule)', minor.size ? [...minor].map(([k, m]) => `${k} ${m.n} (${[...m.states].join(' ')}; ${m.where})`).join(' || ') : 'none');
  note(A, 'axe: scans', `${results.length} (${results.filter((r) => r.error).length} could not be made)`);
}

// --- 2. the keyboard walk --------------------------------------------------------------------------------------------
const ORDER = ['title', 'toolbar', 'setup', 'strip', 'plot', 'results', 'dock', 'status'];
/** In the page: what has the focus: its region, whether a ring is drawn, and whether it is past the shell. */
function focusInfo() {
  const a = document.activeElement;
  const shell = document.querySelector('[data-testid=fft-shell]');
  if (!a || a === document.body) return { body: true };
  const after = !shell.contains(a) && !!(shell.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING);
  const R = [['fft-splitter', 'splitter'], ['fft-title-bar', 'title'], ['fft-toolbar-row', 'toolbar'], ['fft-left-pane', 'setup'], ['fft-strip', 'strip'],
    ['fft-stage', 'plot'], ['fft-right-pane', 'results'], ['fft-theory', 'theory'], ['fft-dock', 'dock'], ['fft-status-line', 'status'], ['fft-export-dialog', 'export']];
  let region = shell.contains(a) ? 'other' : 'outside';
  for (let p = a; p && p !== shell; p = p.parentElement) {
    const id = p.dataset?.testid ?? '';
    const hit = R.find(([k]) => id === k || (k === 'fft-splitter' && id.startsWith(k)));
    if (hit) { region = hit[1]; break; }
  }
  // A number field's − and + are not Tab stops: the field's ArrowDown and ArrowUp do the same (NumField).
  const steps = a.tagName === 'INPUT' && a.id ? [...(a.parentElement?.parentElement?.querySelectorAll('button[tabindex="-1"][aria-label]') ?? [])].map((b) => `${a.id} ${b.getAttribute('aria-label')}`) : [];
  return { region, after, steps, id: a.dataset.a11yId ?? '', role: a.getAttribute('role') ?? '', type: a.type ?? '', name: a.name ?? '', tag: a.tagName, tabs: a.getAttribute('role') === 'tab' ? a.closest('[role=tablist]').querySelectorAll('[role=tab]').length : 0 };
}
const keyOf = async (page) => (await page.evaluate(controlsInPage, true))[0]?.[0] ?? null;

/**
 * The focus ring probe: each element's outline and box shadow (and its parent's, for a :focus-within ring) when it
 * gets the focus and again when it loses it; a ring is drawn when the focused look has an outline or a shadow that the
 * unfocused look has not (so a card's own shadow does not count).
 */
function installRingProbe() {
  if (window.__ring) return;
  window.__ring = {};
  let n = 0;
  const look = (e) => { if (!e) return ''; const c = getComputedStyle(e); return `${c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) > 0 ? `${c.outlineStyle} ${c.outlineWidth} ${c.outlineColor}` : ''}|${c.boxShadow === 'none' ? '' : c.boxShadow}`; };
  document.addEventListener('focusin', (e) => {
    const t = e.target;
    if (!(t instanceof HTMLElement)) return;
    t.dataset.a11yId ||= String(++n);
    window.__ring[t.dataset.a11yId] = { on: look(t), onP: look(t.parentElement) };
  }, true);
  document.addEventListener('focusout', (e) => {
    const r = window.__ring[e.target?.dataset?.a11yId];
    if (r) { r.off = look(e.target); r.offP = look(e.target.parentElement); }
  }, true);
}
const ringsOf = (page, ids) => page.evaluate((list) => list.map((id) => {
  const r = window.__ring[id];
  if (!r || r.off === undefined) return '?';
  const has = (x) => x !== '|';
  return has(r.on) && r.on !== r.off ? 'own' : has(r.onP) && r.onP !== r.offP ? 'parent' : '';
}), ids);

/**
 * Tabs from where the focus is (or the top of the page) while `inside(info)` holds, up to `max` presses: each stop's
 * key, region and ring; a tab list's tabs are walked with ArrowRight round to where they started. `reached` gets every
 * key with `state`.
 */
async function tabWalk(page, state, reached, { fromTop = false, inside = (f) => !f.after, max = 500 } = {}) {
  // From the top: a focusable start mark before everything (a blur alone keeps Tab's starting point where it was).
  if (fromTop) await page.evaluate(() => { const t = document.createElement('span'); t.tabIndex = -1; t.dataset.a11yStart = ''; document.body.prepend(t); t.focus(); window.scrollTo(0, 0); });
  const stops = [];
  await page.evaluate(installRingProbe);
  await page.evaluate(installColour);
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    if (fromTop && i === 0) await page.evaluate(() => document.querySelector('[data-a11y-start]')?.remove());
    const f = await page.evaluate(focusInfo);
    if (f.body || !inside(f)) break;
    const k = await keyOf(page);
    if (k && stops.length > 2 && k === stops[0].key) break; // round again (a walk inside a region that wraps)
    if (k && !reached.has(k)) reached.set(k, state);
    for (const sk of f.steps) if (!reached.has(sk)) reached.set(sk, `${state} (arrows)`);
    stops.push({ key: k, ...f, rm: await page.evaluate(ringMeasure) });
    if (f.tabs > 1) {
      for (let j = 1; j < f.tabs; j++) {
        await page.keyboard.press('ArrowRight');
        await page.waitForTimeout(40);
        const g = await page.evaluate(focusInfo);
        const tk = await keyOf(page);
        if (tk && !reached.has(tk)) reached.set(tk, `${state} (arrows)`);
        stops.push({ key: tk, ...g, arrow: true, rm: await page.evaluate(ringMeasure) });
      }
      await page.keyboard.press('ArrowRight'); // back to the tab it started on
      await page.waitForTimeout(60);
    }
    if (f.type === 'radio' && f.name) {
      // A radio group is one Tab stop; its other radios are reached by the arrows (which would choose them).
      for (const rk of await page.evaluate((n) => [...document.querySelectorAll(`input[type=radio][name="${n}"]`)].map((e) => e.dataset.testid || e.id), f.name)) if (rk && !reached.has(rk)) reached.set(rk, `${state} (arrows)`);
    }
  }
  const rings = await ringsOf(page, stops.map((x) => x.id));
  stops.forEach((x, i) => { x.ring = rings[i]; });
  return stops;
}

/** Chooses `value` in the list `id` by keys only: focus, Home opens it at the first option, ArrowDown moves, Enter chooses. */
async function kbPick(page, id, value) {
  const sel = `[data-testid=${id}]`;
  if ((await page.getAttribute(sel, 'data-value')) === value) return true;
  await page.focus(sel);
  await page.keyboard.press('Home'); // opens the list at its first option
  for (let i = 0; i < 40; i++) {
    const cur = await page.evaluate((s) => { const b = document.querySelector(s); const o = document.getElementById(b.getAttribute('aria-activedescendant') ?? ''); return o?.dataset.value ?? null; }, sel);
    if (cur === value) break;
    await page.keyboard.press('ArrowDown');
  }
  await page.keyboard.press('Enter');
  return !!(await waitFor(page, async () => (await page.getAttribute(sel, 'data-value')) === value, 5000));
}
const press = async (page, sel, key = 'Enter') => { await page.focus(sel); await page.keyboard.press(key); };
const ctrlZ = async (page) => { await page.keyboard.press('Control+z'); await page.waitForTimeout(150); await idle(page); };

/** Opens the walk's state: both panels and the dock open, every setup section expanded (by keys). */
async function deskState(page) {
  const shellHas = (a) => page.evaluate(([s, x]) => document.querySelector(s).hasAttribute(x), [SHELL, a]);
  if (!(await shellHas('data-dock-open'))) await press(page, '[data-testid=fft-toggle-dock]');
  for (const id of await page.evaluate(() => [...document.querySelectorAll('[data-testid^=fft-setup-toggle-][aria-expanded=false]')].map((e) => e.dataset.testid))) await press(page, `[data-testid=${id}]`);
  await waitFor(page, () => shellHas('data-dock-open'), 3000);
}

async function walkThemes(browser, base) {
  for (const theme of ['light', 'dark', 'hc']) {
    const { context, page } = await openArea(browser, base, A, { viewport: DESK, init: [[([t]) => { try { localStorage.setItem('site.theme', t); } catch { /* */ } }, [theme]]] });
    try {
      await deskState(page);
      const reached = new Map();
      const stops = await walkThemesStops(page, reached);
      const missing = stops.filter((s) => s.ring !== 'own' && s.ring !== 'parent' && s.region !== 'outside');
      check(A, `${theme}: every Tab stop of the page shows its focus ring (${stops.length} stops, the tabs' arrows included)`, stops.length > 60 && missing.length === 0,
        missing.length ? missing.slice(0, 6).map((s) => `${s.key ?? s.tag} (${s.region})`).join(', ') : `${stops.filter((s) => s.ring === 'parent').length} drawn on their parent`);
      // U6b-2a: WCAG 1.4.11, the ring against what it is drawn on, at every stop with a ring.
      const ringed = stops.filter((s) => s.region !== 'outside' && (s.ring === 'own' || s.ring === 'parent'));
      const low = ringed.filter((s) => !ringOf(s) || ringOf(s).ratio < 3);
      const worst = ringed.filter(ringOf).reduce((w, s) => (!w || ringOf(s).ratio < ringOf(w).ratio ? s : w), null);
      check(A, `${theme}: every focus ring is 3:1 or more against its background (${ringed.length} stops)`, ringed.length > 60 && low.length === 0,
        low.length ? low.slice(0, 5).map((s) => `${s.key ?? s.tag} ${ringOf(s) ? `${ringOf(s).ring} on ${ringOf(s).bg} ${ringOf(s).ratio}:1` : 'not measured'}`).join(', ')
          : worst ? `worst ${ringOf(worst).ratio}:1 (${worst.key ?? worst.tag}, ${ringOf(worst).ring} on ${ringOf(worst).bg})` : 'no ring measured');
      if (theme === 'light') {
        const seq = stops.filter((s) => !s.arrow && ORDER.includes(s.region)).map((s) => s.region);
        const runs = seq.filter((r, i) => r !== seq[i - 1]);
        const ok = runs.every((r, i) => i === 0 || ORDER.indexOf(r) > ORDER.indexOf(runs[i - 1]));
        check(A, 'the Tab order is title bar → toolbar → Data & Setup → headline strip → plot → Results → dock → status line (ux.md §9)', ok && ORDER.every((r) => runs.includes(r)), runs.join(' → '));
        // R1a: the status note's toggle is one Tab stop in the title bar; Enter opens its popover (named, its chunk loaded
        // at the press), Escape closes it with the focus kept on the toggle, Enter again opens it and Enter closes it.
        const ns = stops.filter((s) => s.key === 'fft-status-note-more');
        const T = '[data-testid=fft-status-note-more]';
        const D = '[data-testid=fft-status-note-detail]';
        await page.focus(T);
        await page.keyboard.press('Enter');
        const opened = await page.waitForSelector(D, { state: 'visible', timeout: 10_000 }).then(() => page.evaluate(([t, d]) => document.querySelector(t).getAttribute('aria-expanded') === 'true' && document.querySelector(t).getAttribute('aria-controls') === document.querySelector(d).id && !!document.querySelector(d).getAttribute('aria-label'), [T, D])).catch(() => false);
        await page.keyboard.press('Escape');
        const esc = await page.evaluate(([t, d]) => !document.querySelector(d) && document.activeElement === document.querySelector(t) && document.querySelector(t).getAttribute('aria-expanded') === 'false', [T, D]);
        await page.keyboard.press('Enter');
        const again = await page.waitForSelector(D, { state: 'visible', timeout: 5000 }).then(() => true).catch(() => false);
        await page.keyboard.press('Enter');
        const closed = await page.evaluate(([t, d]) => !document.querySelector(d) && document.querySelector(t).getAttribute('aria-expanded') === 'false', [T, D]);
        check(A, 'the status note’s "What is checked" is one Tab stop in the title bar with its ring; Enter opens its named popover, Escape closes it with the focus back, Enter opens and closes it again (R1a)',
          ns.length === 1 && (ns[0].ring === 'own' || ns[0].ring === 'parent') && ns[0].region === 'title' && opened && esc && again && closed,
          `stops ${ns.length}, ring ${ns[0]?.ring}, region ${ns[0]?.region}, opened ${opened}, Escape ${esc}, again ${again}, closed ${closed}`);
        const other = stops.filter((s) => s.region === 'other');
        if (other.length) note(A, 'Tab stops outside the named regions', other.map((s) => s.key ?? s.tag).join(', '));
      }
    } finally {
      await closeArea(A, context, page);
    }
  }
}
const walkThemesStops = (page, reached) => tabWalk(page, 'start', reached, { fromTop: true });

/** Every control of the onehome inventory, reached by keys only in the states the inventory walks. */
async function walkInventory(browser, base) {
  const inventory = await deskInventory(browser, base);
  const { context, page } = await openArea(browser, base, A, { viewport: DESK });
  const reached = new Map();
  const unchosen = [];
  try {
    await deskState(page);
    // Paste data (its box and buttons).
    const paste = await page.evaluate(() => { const b = [...document.querySelectorAll('[data-testid=fft-left-pane] button')].find((e) => e.textContent.trim() === 'Paste data'); if (b) b.dataset.a11yPaste = '1'; return !!b; });
    if (paste) await press(page, '[data-a11y-paste]');
    // The zoom history by its keys (Zoom to tone, Fit, Back), so Back and Forward are enabled and reachable.
    await page.focus('[data-testid=fft-toggle-left]');
    for (const k of ['t', 'r', 'b']) { await page.keyboard.press(k); await page.waitForTimeout(120); }
    const views = ['spectrum', 'time', 'harmonics', 'window', 'intnoise'];
    for (const v of views) {
      // The view by keys: the chosen tab, the arrows to this one, Enter.
      if (v !== 'spectrum') {
        await page.focus('[data-testid^=fft-plot-tab-][aria-selected=true]');
        for (let i = 0; i < 6 && (await page.evaluate(() => document.activeElement?.dataset.testid)) !== `fft-plot-tab-${v}`; i++) await page.keyboard.press('ArrowRight');
        await page.keyboard.press('Enter');
        await waitFor(page, () => page.evaluate((x) => document.querySelector('[data-testid=fft-plot]')?.dataset.tab === x, v), 3000);
        await idle(page);
      }
      await tabWalk(page, `view ${v}`, reached, { fromTop: true });
      for (const m of v === 'spectrum' ? ['fft-show-menu'] : []) {
        await press(page, `[data-testid=${m}]`);
        await page.waitForSelector(`[data-testid=${m}-panel]`, { timeout: 3000 });
        await tabWalk(page, `view ${v}, ${m}`, reached, { inside: (f) => f.region === 'toolbar', max: 40 });
        await page.focus(`[data-testid=${m}-panel] button, [data-testid=${m}-panel] input`).catch(() => {});
        await page.keyboard.press('Escape');
      }
      // E1d-2: the Export dialog by Enter on Export…, walked inside (its Tab wraps), closed by Escape.
      if (v === 'spectrum') {
        await press(page, '[data-testid=fft-export-open]');
        await page.waitForSelector('[data-testid=fft-export-dialog][data-figure=ready]', { timeout: 30_000 });
        await waitFor(page, () => page.evaluate(() => !!document.activeElement?.closest('[data-testid=fft-export-dialog]')), 3000);
        const k0 = await keyOf(page);
        if (k0 && !reached.has(k0)) reached.set(k0, 'the Export dialog');
        await tabWalk(page, 'the Export dialog', reached, { inside: (f) => f.region === 'export', max: 60 });
        // E2c-2: Report (PDF) by Enter, its paper walked, then back to PNG.
        await press(page, '[data-testid=fft-export-fmt-report-pdf]');
        await page.waitForSelector('[data-testid=fft-export-report][data-preview=ready]:not([data-file=""])', { timeout: 60_000 });
        await tabWalk(page, 'the Export dialog at Report (PDF)', reached, { inside: (f) => f.region === 'export', max: 60 });
        await press(page, '[data-testid=fft-export-fmt-png]');
        await page.focus('[data-testid=fft-export-close]');
        await page.keyboard.press('Escape');
        await page.waitForSelector('[data-testid=fft-export-dialog]', { state: 'detached', timeout: 5000 });
      }
    }
    // Back to the Spectrum by keys.
    await page.focus('[data-testid^=fft-plot-tab-][aria-selected=true]');
    await page.keyboard.press('Home');
    await page.keyboard.press('Enter');
    await idle(page);
    // Each dock tab, chosen by the arrows (they choose as they move), its panel walked.
    const dockWalk = async (state) => {
      const n = await page.evaluate(() => document.querySelectorAll('[data-testid^=fft-dock-tab-]').length);
      await page.focus('[data-testid^=fft-dock-tab-][aria-selected=true]');
      for (let i = 0; i < n; i++) {
        const tabId = await page.evaluate(() => document.activeElement?.dataset.testid);
        await page.waitForTimeout(120);
        await tabWalk(page, `${state}dock ${tabId?.slice(13)}`, reached, { inside: (f) => f.region === 'dock', max: 80 });
        await page.focus(`[data-testid=${tabId}]`);
        await page.keyboard.press('ArrowRight');
      }
    };
    await dockWalk('');
    // U7: the Theory tab (Enter on it from the title bar), walked from its Back link, left with Escape.
    await press(page, '[data-testid=fft-ws-tab-theory]');
    await page.waitForSelector('[data-testid=fft-theory-content]', { timeout: 15_000 });
    await page.focus('[data-testid=fft-theory-back]');
    const first = await keyOf(page);
    if (first && !reached.has(first)) reached.set(first, 'Theory');
    await tabWalk(page, 'Theory', reached, { inside: (f) => f.region === 'theory', max: 200 });
    await page.focus('[data-testid=fft-theory-back]').catch(() => {});
    await page.keyboard.press('Escape');
    await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid=fft-theory]')), 3000);
    // The settings that ask for more fields, chosen by keys, walked in Data & Setup, undone with Ctrl+Z.
    for (const [id, value, what] of CONDITIONS) {
      if (!(await kbPick(page, id, value))) { unchosen.push(what); continue; }
      await idle(page);
      await tabWalk(page, `condition ${what}`, reached, { fromTop: true });
      await page.focus('[data-testid=fft-toggle-left]');
      await ctrlZ(page);
    }
    const spice = await page.evaluate(() => { const b = [...document.querySelectorAll('[data-testid=fft-left-pane] button')].find((e) => e.textContent.trim() === 'SPICE Var-Step'); if (b) b.dataset.a11ySpice = '1'; return !!b; });
    if (spice) {
      await press(page, '[data-a11y-spice]');
      await idle(page);
      await tabWalk(page, 'condition SPICE record', reached, { fromTop: true });
      await dockWalk('condition SPICE record, ');
      // Undone by Ctrl+Z, Redo is enabled: the toolbar walked once more.
      await page.focus('[data-testid=fft-toggle-left]');
      await ctrlZ(page);
      await page.focus('[data-testid=fft-toggle-left]');
      await tabWalk(page, 'after an undo', reached, { inside: (f) => f.region === 'toolbar', max: 40 });
    }
  } finally {
    await closeArea(A, context, page);
  }
  // U8d-2b: the Notes list is in the inventory as a home (onehome's HOMES), not a control: its fields and buttons are walked in `notes-list`.
  const missing = [...inventory].filter(([k]) => k !== 'fft-notes-list' && !reached.has(k));
  check(A, `a keyboard-only walk reaches every control of the onehome inventory (${inventory.size} controls, in its states)`, missing.length === 0 && unchosen.length === 0 && inventory.size > 50,
    unchosen.length ? `could not choose ${unchosen.join(', ')} by keys` : missing.length ? `not reached: ${missing.slice(0, 20).map(([k, s]) => `${k} [${s}]`).join(', ')}${missing.length > 20 ? ` and ${missing.length - 20} more` : ''}` : `${reached.size} keys reached, ${[...reached.values()].filter((s) => s.endsWith('(arrows)')).length} of them by the arrows`);
}

// --- 3. the plot ------------------------------------------------------------------------------------------------------
const CANVAS = '[data-testid=fft-canvas]';
const cursorA = (page) => page.evaluate(() => { const v = document.querySelector('[data-testid=fft-cursors]')?.dataset.a; return v === undefined || v === '' ? null : Number(v); });
const flat = (s) => (s ?? '').replace(/\s+/g, '');

async function summaryMatches(page) {
  return page.evaluate(() => {
    const c = document.querySelector('[data-testid=fft-canvas]');
    const d = document.getElementById(c.getAttribute('aria-describedby') ?? '');
    const text = d?.textContent ?? '';
    const flatT = text.replace(/\s+/g, '');
    const rows = [...document.querySelectorAll('[data-testid=fft-results-list] [data-testid=fft-result-row][data-headline]')]
      .map((r) => [r.dataset.metric, (r.querySelector('[data-part=value]')?.textContent ?? '').replace(/\s+/g, '')]);
    const harm = [...document.querySelectorAll('[data-testid=fft-harmonics-table] tr[data-order]')].slice(0, 2).map((r) => `H${r.dataset.order}`);
    return { role: c.getAttribute('role'), label: c.getAttribute('aria-label') ?? '', title: document.querySelector('[data-testid=fft-plot]')?.dataset.title ?? '', tabIndex: c.tabIndex, text,
      rowsIn: rows.filter(([, v]) => v && flatT.includes(v)).length, rows: rows.length, missing: rows.filter(([, v]) => !flatT.includes(v)).map(([m]) => m), harm: harm.filter((h) => text.includes(h)).length, harmN: harm.length };
  });
}

async function plotChecks(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-plot`, { viewport: DESK });
  try {
    await page.locator('[data-testid=fft-toggle-dock]').click(); // the Harmonics table, for the check against it
    await page.waitForSelector('[data-testid=fft-harmonics-table]', { timeout: 5000 });
    let s = await summaryMatches(page);
    check(A, 'the plot is one Tab stop, role application, named "Plot: <its title>" and described by its text alternative (P37)',
      s.role === 'application' && s.tabIndex === 0 && s.title !== '' && s.label.endsWith(s.title) && s.text.length > 80, `${s.label}; ${s.text.slice(0, 140)}…`);
    check(A, 'the text alternative lists the tone, the rail\'s headline rows exactly as they read, and the harmonics',
      /Hz/.test(s.text) && s.rows >= 5 && s.rowsIn === s.rows && s.harmN > 0 && s.harm === s.harmN, `${s.rowsIn} of ${s.rows} rows${s.missing.length ? ` (missing ${s.missing.join(', ')})` : ''}, ${s.harm} of ${s.harmN} harmonics`);
    const before = s.text;
    const live0 = await page.evaluate(() => document.querySelector('[data-testid=fft-plot-live]')?.textContent ?? null);
    // Another dataset: the text follows it.
    await jsClick(page, '[data-testid=fft-example-two-tone]');
    await waitFor(page, async () => (await summaryMatches(page)).text !== before, 15_000, 100);
    await idle(page);
    s = await summaryMatches(page);
    check(A, 'the text alternative is kept current: another dataset opened, it reads that dataset\'s rows', s.text !== before && s.rowsIn === s.rows && s.rows >= 5, `${s.rowsIn} of ${s.rows}; ${s.text.slice(0, 100)}…`);

    // The arrow keys on the focused plot: cursor A one bin, Shift ten.
    await page.mouse.move(5, 5);
    await page.focus(CANVAS);
    await page.evaluate(() => {
      const el = document.querySelector('[data-testid=fft-plot-live]');
      window.__live = [];
      new MutationObserver(() => window.__live.push({ t: performance.now(), text: el.textContent })).observe(el, { childList: true, characterData: true, subtree: true });
    });
    await page.keyboard.press('c');
    await waitFor(page, async () => (await cursorA(page)) !== null, 3000);
    const a0 = await cursorA(page);
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(80);
    const a1 = await cursorA(page);
    await page.keyboard.press('Shift+ArrowRight');
    await page.waitForTimeout(80);
    const a2 = await cursorA(page);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Shift+ArrowLeft');
    await page.waitForTimeout(80);
    const a3 = await cursorA(page);
    check(A, 'with the plot focused, C places A and the arrow keys move it one bin, Shift ten (ux.md §5)', a0 !== null && a1 === a0 + 1 && a2 === a0 + 11 && a3 === a0,
      `A ${a0} → ${a1} → ${a2} → ${a3}`);
    // The live region: nothing on load, then at most once a second, ending on the cursors' readout.
    for (let i = 0; i < 12; i++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(110); }
    const box = await page.locator(CANVAS).boundingBox();
    for (let i = 0; i < 15; i++) { await page.mouse.move(box.x + box.width * (0.2 + i * 0.04), box.y + box.height * 0.5); await page.waitForTimeout(90); }
    await page.mouse.move(5, 5);
    for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(100); }
    await page.waitForTimeout(1600);
    const live = await page.evaluate(() => window.__live);
    const gaps = live.slice(1).map((x, i) => x.t - live[i].t);
    const status = await page.evaluate(() => { const e = document.querySelector('[data-testid=fft-status-cursors]'); return e && !e.hidden ? e.textContent.trim() : ''; });
    check(A, 'the polite live region says nothing on load, then the cursor and hover readouts at most once a second, its last words the status line\'s cursor readout',
      live0 === '' && live.length >= 3 && gaps.every((g) => g >= 990) && flat(live.at(-1)?.text) === flat(status) && status !== '',
      `on load "${live0}"; ${live.length} said, gaps ${gaps.map((g) => Math.round(g)).join(', ')} ms; last "${(live.at(-1)?.text ?? '').slice(0, 60)}"`);
    const attrs = await page.evaluate(() => { const e = document.querySelector('[data-testid=fft-plot-live]'); return `${e.getAttribute('role')} ${e.getAttribute('aria-live')} ${e.getAttribute('aria-atomic')}`; });
    check(A, 'the live region is role status, aria-live polite, atomic', attrs === 'status polite true', attrs);
  } finally {
    await closeArea(`${A}-plot`, context, page);
  }
}

// --- 4. dialogs and popovers ------------------------------------------------------------------------------------------
const within = (page, sel) => page.evaluate((s) => !!document.querySelector(s)?.contains(document.activeElement), sel);
const focused = (page) => page.evaluate(() => document.activeElement?.dataset?.testid ?? document.activeElement?.tagName ?? '');

/**
 * Opens with Enter on `opener`, the focus inside `panel` (`tabIn`: a disclosure, whose first Tab goes in); `trap`: 25
 * Tabs stay inside; Escape closes it (`closed`, else the panel is gone or hidden) and the focus is back on `opener`.
 */
async function dialogCheck(page, name, opener, panel, { trap = false, tabIn = false, closed: isClosed = null } = {}) {
  await page.focus(opener);
  await page.keyboard.press('Enter');
  if (tabIn) { await page.waitForSelector(panel, { timeout: 3000 }); await page.keyboard.press('Tab'); }
  const inAt = await waitFor(page, () => within(page, panel), 3000, 40);
  let kept = true;
  if (trap) for (let i = 0; i < 25 && kept; i++) { await page.keyboard.press(i % 7 === 6 ? 'Shift+Tab' : 'Tab'); kept = await within(page, panel); }
  await page.keyboard.press('Escape');
  const closed = await waitFor(page, isClosed ? () => isClosed(page) : () => page.evaluate((s) => !document.querySelector(s) || document.querySelector(s).hidden, panel), 3000, 40);
  const back = await waitFor(page, () => page.evaluate((s) => document.activeElement === document.querySelector(s), opener), 2000, 40);
  check(A, `${name}: Enter opens it with the focus inside${trap ? ', Tab and Shift+Tab stay inside' : ''}, Escape closes it and the focus is back on its button`,
    inAt && kept && closed && back, `inside ${inAt}${trap ? `, kept ${kept}` : ''}, closed ${closed}, focus on ${await focused(page)}`);
}

async function dialogChecks(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-dialogs`, { viewport: DESK });
  try {
    await dialogCheck(page, 'Coherent setup (modal)', '[data-testid=fft-open-coherent]', '[data-testid=fft-coherent]', { trap: true });
    await dialogCheck(page, 'Customize…', '[data-testid=fft-strip-customize]', '[data-testid=fft-strip-panel]');
    const menu = await page.evaluate(() => document.querySelector('[data-testid^=fft-tile-menu-]')?.dataset.testid);
    await dialogCheck(page, 'a tile\'s ⋮ menu', `[data-testid=${menu}]`, '[data-testid=fft-tile-menu-panel]');
    await dialogCheck(page, 'the Show menu (a disclosure: its first Tab goes in)', '[data-testid=fft-show-menu]', '[data-testid=fft-show-menu-panel]', { tabIn: true });
    // The meter view: the focus stays on its toggle, now in the meter view; the plot under it is inert; Escape.
    await page.focus('[data-testid=fft-strip-meter]');
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-testid=fft-meter]', { timeout: 3000 });
    await page.waitForTimeout(100);
    const m = await page.evaluate(() => ({ inStrip: !!document.activeElement?.closest('[data-testid=fft-strip]'), inert: !!document.querySelector('[data-testid=fft-plot]')?.closest('[inert]') }));
    await page.keyboard.press('Escape');
    const off = await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid=fft-meter]')), 3000);
    await page.waitForTimeout(100);
    const back = await focused(page);
    check(A, 'the meter view: Enter opens it with the focus in it and the plot inert, Escape gives the plot back with the focus on its toggle',
      m.inStrip && m.inert && off && back === 'fft-strip-meter', `focus in strip ${m.inStrip}, plot inert ${m.inert}, closed ${off}, focus on ${back}`);
  } finally {
    await closeArea(`${A}-dialogs`, context, page);
  }
  const ph = await openArea(browser, base, `${A}-phone`, { viewport: PHONE, device: { isMobile: true, hasTouch: true } });
  try {
    for (const [id, name] of [['left', 'Data & Setup'], ['right', 'Results'], ['dock', 'dock']]) {
      const pane = await ph.page.evaluate((x) => document.querySelector(`[data-testid=fft-toggle-${x}]`)?.getAttribute('aria-controls'), id);
      await dialogCheck(ph.page, `phone: the ${name} sheet`, `[data-testid=fft-toggle-${id}]`, `#${pane}`, { closed: (p) => p.evaluate((s) => !document.querySelector(s).dataset.sheet, SHELL) });
    }
    await dialogCheck(ph.page, 'phone: More', '[data-testid=fft-phone-more]', '[data-testid=fft-phone-more-panel]');
  } finally {
    await closeArea(`${A}-phone`, ph.context, ph.page);
  }
}

/**
 * U7b (from the INL & DNL analyser's matching step): the chosen Analyzer · Theory tab is told from the other at 3:1 or
 * more (WCAG 1.4.11) in each theme, by its fill or its border against the tabs' well, with either tab chosen.
 */
async function chosenTabs(browser, base) {
  const rows = [];
  for (const theme of ['light', 'dark', 'hc']) {
    const { context, page } = await openArea(browser, base, A, { viewport: DESK, init: [stored('site.theme', theme)] });
    try {
      if (!(await idle(page))) throw new Error('the first analysis did not end');
      await page.evaluate(installColour);
      for (const id of ['analyzer', 'theory']) {
        if (id === 'theory') {
          await page.locator('[data-testid=fft-ws-tab-theory]').click();
          await page.waitForSelector('[data-testid=fft-theory-content]', { timeout: 15_000 });
        }
        await frames(page, 2);
        // U7e: read after the tab's own transitions end (PillTabs' 0.14 s on the border and fill): two frames after a
        // click caught the Light Theory border mid-way at 2.59:1 once in U7d's whole run.
        const m = await page.evaluate(async (x) => {
          const { rgba, over, bgOf, ratio } = window.__col;
          const el = document.querySelector(`[data-testid=fft-ws-tab-${x}]`);
          if (el?.getAttribute('aria-selected') !== 'true') return null;
          await Promise.all(el.getAnimations().map((a) => a.finished.catch(() => null)));
          const well = bgOf(el.parentElement);
          const fill = bgOf(el);
          return { fill: ratio(fill, well), border: ratio(over(rgba(getComputedStyle(el).borderTopColor), well), well) };
        }, id);
        rows.push({ theme, id, m });
      }
    } finally {
      await closeArea(A, context, page);
    }
  }
  const cue = (m) => (m ? Math.max(m.fill, m.border) : 0);
  check(A, 'the chosen Analyzer · Theory tab is told from the other at 3:1 or more by its fill or border against the well, either tab chosen, Light, Dark and High Contrast (WCAG 1.4.11)',
    rows.length === 6 && rows.every((r) => cue(r.m) >= 3), rows.map((r) => `${r.theme} ${r.id} ${r.m ? `fill ${r.m.fill}, border ${r.m.border}` : 'not chosen'}`).join('; '));
}

/** A11Y_PARTS=plot,dialogs,walk,inventory,axe,tabs runs only those parts (all by default). */
export async function runA11y(browser, base) {
  const parts = (process.env.A11Y_PARTS || 'plot,dialogs,walk,inventory,axe,tabs,card').split(',');
  if (parts.includes('tabs')) await chosenTabs(browser, base);
  if (parts.includes('plot')) await plotChecks(browser, base);
  if (parts.includes('dialogs')) await dialogChecks(browser, base);
  if (parts.includes('walk')) await walkThemes(browser, base);
  if (parts.includes('inventory')) await walkInventory(browser, base);
  if (parts.includes('axe')) await axeMatrix(browser, base);
  if (parts.includes('card')) await runReadCardAxe(browser, base);
}
