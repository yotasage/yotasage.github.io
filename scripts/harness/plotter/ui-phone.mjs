// Step U5a of docs/plotter/milestones-2.md: the phone layout below 768 px (design.md §9, F26). In the harness's mobile
// emulation (touch, isMobile, DPR 3) at 390×844 and 360×740: the plot is on the first screen and fills at least 60 %
// of its height, no sideways scroll; every control shown measures at least 40×40 px (the bars, the More panel, the
// plot-type menu, each sheet with each of its tabs, the Inspector on a trace, the floating bar of a selection); every
// toolbar action is in the top bar or the More panel; each sheet opens from the bottom bar, takes the focus, grows to
// full height and back, and closes by its button (focus back on the launcher), Escape and a swipe down (a scripted
// pointer swipe; in Chromium also a real touch swipe through CDP), one sheet at a time; a trace picked in Data &
// Layers opens the Inspector sheet, and a canvas selection offers it from the floating bar. `phonenb`: the same
// layout, targets and reach in Norwegian.

import { expect, note, section } from './lib.mjs';
import { BROWSER, CANVAS, closeArea, frames, openArea, waitFor } from './ui-lib.mjs';
import { screenFit } from '../kit/index.mjs';

const SHELL = '[data-testid=plotter-shell]';
const NAV = { left: 'plotter-toggle-left-drawer', right: 'plotter-toggle-right-drawer', dock: 'plotter-dock-toggle' };
const PANE = { left: '#plotter-left-pane', right: '#plotter-right-pane', dock: '#plotter-dock' };
const TOP = ['plotter-tb-open', 'plotter-mode-select', 'plotter-reset-view', 'plotter-toggle-ab', 'plotter-tb-more'];
// Every action of the desktop toolbar (PlotStageToolbar.tsx) but those already in the top bar and the side-panel
// toggles (the bottom bar's): the More panel's.
const MORE = [
  'plotter-tb-save', 'plotter-tb-paste', 'plotter-tb-open-workspace', 'plotter-tb-data-table', 'plotter-send-fft',
  'plotter-toggle-stacked', 'plotter-zoom-back', 'plotter-zoom-forward', 'plotter-toggle-fullscreen', 'plotter-save-bookmark',
  'plotter-tool-cursors', 'plotter-tool-pan', 'plotter-tool-zoom', 'plotter-tool-marker', 'plotter-tool-textbox', 'plotter-tool-arrow', 'plotter-tool-span',
  'plotter-toggle-y1y2', 'plotter-toggle-grid', 'plotter-snap-free', 'plotter-snap-selected', 'plotter-snap-closest',
  'plotter-log-x', 'plotter-log-y', 'plotter-undo', 'plotter-redo', 'plotter-open-export', 'plotter-copy-png',
  'plotter-paper-preview', 'plotter-clear-pins', 'plotter-open-shortcuts', 'plotter-open-palette',
];

/** Controls under `root` smaller than 40×40 px (a check box or radio by its label), as "name w×h". */
function smallTargets(page, root = SHELL) {
  return page.evaluate((root) => {
    const SEL = 'button, select, textarea, a[href], input:not([type=hidden]), [role=tab], [role=button], [role=option], [role=switch], [role=slider], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [tabindex="0"]';
    const out = [];
    for (const el of document.querySelectorAll(`${root} :is(${SEL})`)) {
      const st = getComputedStyle(el);
      if (st.visibility === 'hidden' || st.display === 'none') continue;
      const r0 = el.getBoundingClientRect();
      if (r0.width === 0 || r0.height === 0 || r0.bottom <= 0) continue; // not shown (the skip link waits above the window)
      const lab = (el.type === 'checkbox' || el.type === 'radio') ? el.closest('label') : null;
      const r = lab ? lab.getBoundingClientRect() : r0;
      if (r.width >= 39.5 && r.height >= 39.5) continue;
      const name = el.dataset.testid || el.getAttribute('aria-label') || el.title || (el.textContent || '').trim().slice(0, 24) || el.className;
      out.push(`${String(name).slice(0, 40)} ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    return [...new Set(out)];
  }, root);
}

const sheetState = (page) => page.evaluate(([PANE]) => {
  const shell = document.querySelector('[data-testid=plotter-shell]');
  const open = shell?.getAttribute('data-sheet') ?? null;
  const pane = open ? document.querySelector(PANE[open]) : null;
  const r = pane?.getBoundingClientRect();
  const shown = Object.entries(PANE).filter(([, s]) => (document.querySelector(s)?.getBoundingClientRect().height ?? 0) > 0).map(([k]) => k);
  return {
    open,
    size: shell?.getAttribute('data-sheet-size') ?? null,
    h: r ? r.height / innerHeight : 0,
    bottom: r ? r.bottom : 0,
    shown,
    focusIn: !!pane && pane.contains(document.activeElement),
    focus: document.activeElement?.dataset?.testid ?? document.activeElement?.tagName ?? '',
  };
}, [PANE]);

/** A scripted swipe on a sheet's head: pointer events from the title down (dy > 0) or up. */
async function swipe(page, id, dy) {
  await page.evaluate(([id, dy]) => {
    const head = document.querySelector(`[data-testid=plotter-sheet-head-${id}]`);
    const t = head.querySelector('[data-sheet-title]').getBoundingClientRect();
    const x = t.left + 10;
    const y = t.top + t.height / 2;
    const ev = (type, cy) => head.querySelector('[data-sheet-title]').dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 41, pointerType: 'touch', isPrimary: true, clientX: x, clientY: cy }));
    ev('pointerdown', y);
    for (let i = 1; i <= 6; i++) ev('pointermove', y + (dy * i) / 6);
    ev('pointerup', y + dy);
  }, [id, dy]);
  await page.waitForTimeout(150);
}

/** A real touch swipe (Chromium: CDP touch events, which the page sees as pointer events). */
async function touchSwipe(page, context, id, dy) {
  const t = await page.locator(`[data-testid=plotter-sheet-head-${id}] [data-sheet-title]`).boundingBox();
  const cdp = await context.newCDPSession(page);
  const x = t.x + 10;
  const y = t.y + t.height / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (dy * i) / 6 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
  await page.waitForTimeout(150);
}

const tap = (page, testId) => page.locator(`[data-testid=${testId}]`).first().click();
const waitSheet = (page, want) => waitFor(page, async () => ((await sheetState(page)).open === want ? true : null), 3000);

async function layout(page, L, size) {
  await page.setViewportSize(size);
  await frames(page);
  const m = await page.evaluate(([CANVAS]) => {
    const c = document.querySelector(CANVAS).getBoundingClientRect();
    return {
      mode: document.querySelector('[data-testid=plotter-shell]')?.getAttribute('data-mode'),
      top: c.top, bottom: c.bottom, w: c.width, h: c.height,
      share: c.height / innerHeight,
      scrollW: document.scrollingElement.scrollWidth, innerW: innerWidth, innerH: innerHeight,
      rows: [...document.querySelectorAll('[data-testid=plotter-title-bar], [data-testid=plotter-toolbar-row], [data-testid=plotter-status-line], [data-testid=plotter-phone-nav]')].map((e) => Math.round(e.getBoundingClientRect().height)),
    };
  }, [CANVAS]);
  // The kit's measure (BL723): the screen's width against what is on the page; the shell hides its overflow, so the
  // document's scrollWidth never grew.
  const screen = await screenFit(page);
  expect(`${L.tag}${size.width}×${size.height}: the plot first, at least 60 % of the height, no sideways scroll`, [
    m.mode === 'phone' ? '' : `mode ${m.mode}`,
    m.top >= 0 && m.bottom <= m.innerH + 0.5 ? '' : `canvas ${Math.round(m.top)}–${Math.round(m.bottom)} outside the first screen`,
    m.share >= 0.6 ? '' : `canvas ${Math.round(m.h)} px = ${(m.share * 100).toFixed(1)} %`,
    m.scrollW <= m.innerW + 1 && screen.fits ? '' : `page ${Math.max(m.scrollW, screen.pageWidth)} px wide${screen.fits ? '' : `: ${screen.problems.join('; ')}`}`,
  ], `canvas ${Math.round(m.w)}×${Math.round(m.h)} = ${(m.share * 100).toFixed(1)} % of the height; title bar, top bar, status line, bottom bar ${m.rows.join(', ')} px`);
  return m;
}

/**
 * BL739: every measurement chip is shown whole at 390, 360 and 320 px: inside its row, inside the plot and inside the
 * screen (the row cut the chip "Rise (10–90%)" off at the plot's edge; now the chips that do not fit go onto a row above).
 */
async function chipsShown(page, L) {
  const out = [];
  const seen = [];
  for (const width of [390, 360, 320]) {
    await page.setViewportSize({ width, height: 740 });
    await frames(page);
    const read = () => page.evaluate(([CANVAS]) => {
      const row = document.querySelector('[data-testid=plotter-meas-chips]');
      if (!row) return null;
      const box = row.getBoundingClientRect();
      const plot = document.querySelector(CANVAS).getBoundingClientRect();
      const chips = [...row.querySelectorAll('[data-testid^=plotter-chip-]')].map((c) => {
        const r = c.getBoundingClientRect();
        return { id: c.dataset.meas ?? c.dataset.testid, text: (c.textContent || '').trim(), left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      });
      return { box: { left: box.left, right: box.right, top: box.top, bottom: box.bottom }, plot: { left: plot.left, right: plot.right, top: plot.top, bottom: plot.bottom }, chips, innerW: innerWidth };
    }, [CANVAS]);
    // The chips follow the view 120 ms after it rests: wait until they are the measurements and stand still.
    let last = '';
    const m = await waitFor(page, async () => {
      const now = await read();
      if (!now || now.chips.length === 0 || now.chips.some((c) => c.id === 'plotter-chip-busy')) return null;
      const key = JSON.stringify(now);
      const still = key === last;
      last = key;
      return still ? now : null;
    }, 8000);
    if (!m) { out.push(`${width} px: no measurement chips`); continue; }
    seen.push(`${width} px: ${m.chips.length} chips in ${new Set(m.chips.map((c) => Math.round(c.top))).size} row(s)`);
    if (m.chips.length < 2) out.push(`${width} px: ${m.chips.length} chips (${m.chips.map((c) => c.id).join(', ')}), the demo's trace has 2 (amplitude and rise time)`);
    for (const c of m.chips) {
      const where = `${width} px: ${c.id} "${c.text}" ${Math.round(c.left)}–${Math.round(c.right)} px`;
      if (c.left < m.box.left - 0.5 || c.right > m.box.right + 0.5 || c.top < m.box.top - 0.5 || c.bottom > m.box.bottom + 0.5) out.push(`${where} reaches out of its row (${Math.round(m.box.left)}–${Math.round(m.box.right)} px), which cuts it off`);
      else if (c.right > m.innerW + 0.5 || c.left < -0.5) out.push(`${where} is off the ${m.innerW} px screen`);
      else if (c.right > m.plot.right + 0.5 || c.left < m.plot.left - 0.5 || c.top < m.plot.top - 0.5 || c.bottom > m.plot.bottom + 0.5) out.push(`${where} is outside the plot`);
    }
  }
  expect(`${L.tag}every measurement chip is shown whole at 390, 360 and 320 px (BL739)`, out, seen.join('; '));
}

async function targetsAndReach(page, L, size) {
  const small = [];
  small.push(...(await smallTargets(page)).map((x) => `bars: ${x}`));
  // The plot-type menu.
  await tap(page, 'plotter-mode-select');
  await waitFor(page, () => page.locator('[data-testid=plotter-mode-select-pop]').isVisible(), 2000);
  small.push(...(await smallTargets(page, '[data-testid=plotter-mode-select-pop]')).map((x) => `type menu: ${x}`));
  await page.keyboard.press('Escape');
  // The More panel: every other toolbar action, each a target.
  await tap(page, 'plotter-tb-more');
  await waitFor(page, () => page.locator('[data-testid=plotter-tb-more-pop]').isVisible(), 2000);
  const reach = await page.evaluate(([TOP, MORE]) => {
    const vis = (sel) => { const r = document.querySelector(sel)?.getBoundingClientRect(); return !!r && r.width > 0; };
    const top = TOP.filter((id) => !vis(`[data-testid=plotter-toolbar] > [data-testid=${id}], [data-testid=plotter-toolbar] [data-testid=${id}]:not([data-testid=plotter-tb-more-pop] *)`));
    const more = MORE.filter((id) => !vis(`[data-testid=plotter-tb-more-pop] [data-testid=${id}]`));
    const twice = [...TOP, ...MORE].filter((id) => document.querySelectorAll(`[data-testid=${id}]`).length > 1);
    return { top, more, twice };
  }, [TOP, MORE]);
  small.push(...(await smallTargets(page, '[data-testid=plotter-tb-more-pop]')).map((x) => `More: ${x}`));
  await page.keyboard.press('Escape');
  expect(`${L.tag}${size.width} px: every toolbar action is in the top bar or the More panel, once`, [
    ...reach.top.map((id) => `top bar lacks ${id}`),
    ...reach.more.map((id) => `More lacks ${id}`),
    ...reach.twice.map((id) => `${id} twice`),
  ], `${TOP.length} in the top bar, ${MORE.length} in More`);
  // Each sheet, full height so all of it is laid out, with each of its tabs.
  for (const id of ['left', 'right', 'dock']) {
    await tap(page, NAV[id]);
    await waitSheet(page, id);
    await tap(page, `plotter-sheet-size-${id}`);
    await page.waitForTimeout(300);
    const tabs = await page.locator(`${PANE[id]} [role=tab]`).count();
    small.push(...(await smallTargets(page, PANE[id])).map((x) => `${id}: ${x}`));
    for (let i = 0; i < tabs; i++) {
      const tab = page.locator(`${PANE[id]} [role=tab]`).nth(i);
      if ((await tab.getAttribute('aria-selected')) === 'true') continue;
      await tab.click();
      await page.waitForTimeout(400);
      small.push(...(await smallTargets(page, PANE[id])).map((x) => `${id} tab ${i + 1}: ${x}`));
    }
    await tap(page, `plotter-sheet-close-${id}`);
    await waitSheet(page, null);
  }
  if (small.length > 5) note(`${L.tag}${size.width} px: all small targets`, small.join('; '));
  expect(`${L.tag}${size.width} px: every control shown is at least 40×40 px (F26)`, small);
}

async function sheets(page, context, L) {
  const out = [];
  for (const id of ['left', 'right', 'dock']) {
    await tap(page, NAV[id]);
    await waitSheet(page, id);
    let s = await sheetState(page);
    if (s.open !== id) { out.push(`${id}: did not open`); continue; }
    if (!s.focusIn) out.push(`${id}: the focus is on ${s.focus}, not in the sheet`);
    if (s.size !== 'half' || s.h < 0.45 || s.h > 0.65) out.push(`${id}: opened ${s.size} at ${(s.h * 100).toFixed(0)} % of the height`);
    if (s.shown.length !== 1) out.push(`${id}: shown ${s.shown.join('+')}`);
    await tap(page, `plotter-sheet-size-${id}`);
    await page.waitForTimeout(250);
    s = await sheetState(page);
    if (s.size !== 'full' || s.h < 0.8) out.push(`${id}: full is ${(s.h * 100).toFixed(0)} %`);
    await tap(page, `plotter-sheet-size-${id}`);
    await tap(page, `plotter-sheet-close-${id}`);
    await waitSheet(page, null);
    const back = await page.evaluate(() => document.activeElement?.dataset?.testid ?? '');
    if (back !== NAV[id]) out.push(`${id}: the focus went back to "${back}", not the bottom bar's button`);
    // Escape.
    await tap(page, NAV[id]);
    await waitSheet(page, id);
    await page.keyboard.press('Escape');
    if (!(await waitSheet(page, null))) out.push(`${id}: Escape did not close it`);
    // Swipes: up to full, down to half, down to closed.
    await tap(page, NAV[id]);
    await waitSheet(page, id);
    await swipe(page, id, -90);
    if ((await sheetState(page)).size !== 'full') out.push(`${id}: a swipe up did not make it full`);
    await swipe(page, id, 90);
    if ((await sheetState(page)).size !== 'half') out.push(`${id}: a swipe down did not make it half`);
    await swipe(page, id, 20);
    if ((await sheetState(page)).open !== id) out.push(`${id}: a 20 px slip closed it`);
    await swipe(page, id, 120);
    if (!(await waitSheet(page, null))) out.push(`${id}: a swipe down did not close it`);
  }
  // One at a time.
  await tap(page, NAV.left);
  await waitSheet(page, 'left');
  await tap(page, NAV.dock);
  await waitSheet(page, 'dock');
  const one = await sheetState(page);
  if (one.open !== 'dock' || one.shown.join() !== 'dock') out.push(`two sheets: ${one.shown.join('+')}`);
  // A real touch swipe (Chromium only).
  if (BROWSER !== 'webkit') {
    await touchSwipe(page, context, 'dock', 140);
    if (!(await waitSheet(page, null))) out.push('a touch swipe down did not close the dock sheet');
  } else await tap(page, 'plotter-sheet-close-dock');
  await waitSheet(page, null);
  expect(`${L.tag}sheets: open from the bottom bar with the focus inside, full and half, close by button (focus back), Escape and swipe, one at a time`, out);
}

async function selection(page, L) {
  const out = [];
  // A trace picked in Data & Layers opens its Inspector sheet.
  await tap(page, NAV.left);
  await waitSheet(page, 'left');
  const traceTab = page.locator(`${PANE.left} [role=tab]`).filter({ hasText: L.traces });
  if (await traceTab.count()) await traceTab.first().click();
  const row = page.locator(`${PANE.left} [draggable=true]`).first();
  if (!(await waitFor(page, () => row.isVisible(), 3000))) out.push('no trace row in Data & Layers');
  else {
    await row.click();
    if (!(await waitSheet(page, 'right'))) out.push(`picking a trace left the sheet "${(await sheetState(page)).open}"`);
    const head = await page.locator(`${PANE.right} aside`).first().textContent().catch(() => '');
    if (!head.includes(L.traceHead)) out.push(`the Inspector shows "${head.slice(0, 40)}"`);
    const small = await smallTargets(page, PANE.right);
    if (small.length) out.push(...small.map((x) => `Inspector on a trace: ${x}`));
    await tap(page, 'plotter-sheet-close-right');
    await waitSheet(page, null);
  }
  // A canvas selection (cursor A by its line) offers the Inspector from the floating bar.
  const on = (await page.locator('[data-testid=plotter-toggle-ab]').getAttribute('aria-pressed')) === 'true';
  if (!on) await tap(page, 'plotter-toggle-ab');
  await frames(page);
  const a = await waitFor(page, async () => {
    const said = await page.locator(CANVAS).getAttribute('data-badges').catch(() => null);
    const b = (said || '').split(';').map((x) => x.split('|')).find((x) => x[0] === 'x' && x[1] === 'a');
    return b ? { x: +b[3], w: +b[5] } : null;
  }, 4000);
  const box = await page.locator(CANVAS).boundingBox();
  if (!a) out.push('no A badge');
  else {
    await page.mouse.click(box.x + a.x + a.w / 2, box.y + box.height * 0.3);
    const offer = page.locator('[data-testid=plotter-float-inspector]');
    if (!(await waitFor(page, () => offer.isVisible(), 3000))) out.push('the floating bar offers no Inspector');
    else {
      const small = await smallTargets(page, '[data-testid=plotter-floating-selection-bar]');
      out.push(...small.map((x) => `floating bar: ${x}`));
      const marked = await page.locator(`[data-testid=${NAV.right}]`).getAttribute('data-offer');
      if (marked === null) out.push('the bottom bar does not mark the Inspector');
      await offer.click();
      if (!(await waitSheet(page, 'right'))) out.push('the offer did not open the Inspector sheet');
      await tap(page, 'plotter-sheet-close-right');
      await waitSheet(page, null);
    }
    await page.keyboard.press('Escape');
  }
  expect(`${L.tag}a trace picked in Data & Layers opens the Inspector sheet; a canvas selection offers it`, out);
}

async function run(browser, base, area, L, full) {
  section(area);
  const size = { width: 390, height: 844 };
  const { context, page } = await openArea(browser, base, area, { viewport: size, layout: null, mobile: true });
  try {
    if (L.nb) {
      await page.locator('[data-testid=plotter-title-bar] button[aria-label^="Bytt til norsk"]').click();
      await waitFor(page, () => page.locator(`[data-testid=${NAV.right}]`).filter({ hasText: 'Inspektør' }).count(), 10000);
    }
    await layout(page, L, size);
    await targetsAndReach(page, L, size);
    if (full) {
      await sheets(page, context, L);
      await selection(page, L);
    }
    const small = { width: 360, height: 740 };
    await layout(page, L, small);
    if (full) await targetsAndReach(page, L, small);
    else expect(`${L.tag}360 px: the bars' controls are at least 40×40 px`, await smallTargets(page));
    await chipsShown(page, L);
    // 768 px and up keeps the overlays of U1b (ui-shell checks them): the bottom bar and the sheets' heads go.
    await page.setViewportSize({ width: 900, height: 800 });
    await frames(page);
    const gone = await page.evaluate(() => ({
      nav: !!document.querySelector('[data-testid=plotter-phone-nav]'),
      mode: document.querySelector('[data-testid=plotter-shell]')?.getAttribute('data-mode'),
      bar: !!document.querySelector('[data-testid=plotter-toolbar]:not([data-phone])'),
    }));
    expect(`${L.tag}900 px: the narrow layout again (no bottom bar, the full toolbar)`, [gone.nav ? 'the bottom bar stays' : '', gone.mode === 'narrow' ? '' : `mode ${gone.mode}`, gone.bar ? '' : 'no full toolbar']);
  } catch (e) {
    note(`${area}: stopped`, String(e.message).slice(0, 200));
    throw e;
  } finally {
    await closeArea(area, context, page);
  }
}

const EN = { tag: '', nb: false, traces: 'Traces', traceHead: 'Trace' };
const NB = { tag: 'nb: ', nb: true, traces: 'Kurver', traceHead: 'Kurve' };

export const runPhone = (browser, base) => run(browser, base, 'phone', EN, true);
export const runPhoneNb = (browser, base) => run(browser, base, 'phonenb', NB, false);
