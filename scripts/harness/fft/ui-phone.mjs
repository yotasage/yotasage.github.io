// Area `phone` of `npm run ui` (U5a, docs/fft/design.md §5, findings P34 and R5, notes-U5a.md): the phone layout at
// 390×844. On arrival the plot comes first (at least 60 % of the screen, all of it on the first screen) under the title
// bar and the top bar (the view menu, Undo, Redo, More), with the status line and the bottom bar under it. Each sheet
// (Data & Setup, Results, the dock) opens from the bottom bar over the plot and above the status line with the focus on
// its title, scrolls only down, and closes on Escape, a tap on the plot, its × and its bottom-bar button with the focus
// back; one sheet at a time; full height and back. More with its Show menu and Export button, and the view menu, stay within
// the screen. Every control of the 1440×900 inventory (area `onehome`'s walk) is reached on a first visit through the
// top bar, More, the view menu, the sheets and Theory, within two taps of opening its sheet or menu, with no sideways
// scroll in any state walked. The Shape view's legend with a long compare window fits the plot (R5). Back at 1440 px the
// desktop toolbar and toggles return. U5b-2 (P36, BL307, BL308, notes-U5b-2.md): every target shown in every state of
// the walk is at least 40 × 40 px (check boxes through their label), a table scrolling inside its own box counts as
// sideways scroll, and the dock's Harmonics and Compare tables are stacked rows at 390 px with Compare's Checks in words.
// X2d-2: the walk opens the plot's one "Auto · n" chip and a choice in its list, where the 1440 inventory's chips
// (`fft-auto-chip-*`) are reached; the Setup fields' Auto marks are reached in Data & Setup. R1a: the status note under
// the title bar is one line, and its toggle opens its popover inside the screen (statusNote).
import { check, closeArea, closeExport, idle, note, openArea, openExport, openMenu, openMore, openSheet, openSheetId, phoneView, pick, stored, waitFor } from './ui-lib.mjs';
import { reportPhone } from './ui-report-files.mjs';
import { CONDITIONS, DOCK_TABS, VIEWS, controlsInPage, deskInventory, expandSections } from './ui-onehome.mjs';
import { CHECK_IDS } from './ui-numbers.mjs';
import { screenFit } from '../kit/index.mjs';

const A = 'phone';
const PHONE = { width: 390, height: 844 };
const SHEETS = ['left', 'right', 'dock'];
const NAME = { left: 'Data & Setup', right: 'Results', dock: 'the dock' };
/** Each sheet's scrolling body (the part under its head). */
const BODY = { left: '[data-testid=fft-left-pane] > :last-child', right: '[data-testid=fft-results-pane]', dock: '[data-testid=fft-dock-panel]' };

/**
 * In the page: what sideways scroll there is: the page, the open sheet and its body, More's panel, and inner scrollers
 * (U4d-1: also in the plot's stage, where the headline strip's row of tiles, `fft-strip-row`, is the one element that
 * may scroll sideways: it is swiped for more, D38).
 */
function sideways(body) {
  const over = (e) => (e ? Math.max(0, e.scrollWidth - e.clientWidth) : 0);
  const sheetId = document.querySelector('[data-testid=fft-shell]')?.dataset.sheet;
  const pane = sheetId ? document.getElementById({ left: 'fft-left-pane', right: 'fft-right-pane', dock: 'fft-dock' }[sheetId]) : null;
  const more = document.querySelector('[data-testid=fft-phone-more-panel]:not([hidden])');
  const stage = document.querySelector('[data-testid=fft-stage]');
  const inner = [];
  for (const root of [pane, more, stage]) {
    if (!root) continue;
    for (const e of root.querySelectorAll('*')) {
      if (e.dataset.testid === 'fft-strip-row') continue;
      const ox = getComputedStyle(e).overflowX;
      if ((ox === 'auto' || ox === 'scroll') && over(e) > 1 && e.getClientRects().length) inner.push(`${e.dataset.testid || e.parentElement?.dataset.testid || e.tagName.toLowerCase()} ${e.scrollWidth}/${e.clientWidth}`);
    }
  }
  return {
    page: Math.max(over(document.documentElement), document.documentElement.scrollWidth - innerWidth),
    sheet: over(pane),
    body: sheetId ? over(document.querySelector(body[sheetId])) : 0,
    more: over(more),
    inner,
  };
}

/** In the page (U5b-2, P36): every visible target under 40 px in either dimension (the plotter's rule, design.md §9):
 * buttons, links, fields, tabs, options, menu items, switches, `tabindex=0`, and a check box or radio by its label,
 * in the shell (title bar, top bar, More, the plot's chips and legend, the sheets, the status line, the bottom bar) and
 * its menus, lists and dialogs. Each as "name w×h". */
function smallTargets() {
  const SEL = 'button, select, textarea, summary, a[href], input:not([type=hidden]), [role=tab], [role=button], [role=option], [role=switch], [role=slider], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [tabindex="0"]';
  const out = [];
  let total = 0;
  for (const el of document.querySelectorAll(`:is([data-testid=fft-shell], [role=dialog], [role=listbox], [role=menu]) :is(${SEL})`)) {
    if (!el.checkVisibility({ visibilityProperty: true })) continue;
    const r0 = el.getBoundingClientRect();
    if (r0.width === 0 || r0.height === 0 || r0.bottom <= 0) continue; // not shown (the skip link waits above the window)
    if (el.type === 'file') continue; // a hidden file input behind its button
    const lab = el.type === 'checkbox' || el.type === 'radio' ? el.closest('label') : null;
    const r = lab ? lab.getBoundingClientRect() : r0;
    total++;
    if (r.width >= 39.5 && r.height >= 39.5) continue;
    const name = el.dataset.testid || el.getAttribute('aria-label') || el.title || (lab ?? el).textContent.trim().slice(0, 24) || el.tagName.toLowerCase();
    out.push(`${String(name).replace(/\s+/g, ' ').slice(0, 40)} ${Math.round(r.width)}×${Math.round(r.height)}`);
  }
  return { small: [...new Set(out)], total };
}

const shellData = (page) => page.evaluate(() => ({ ...document.querySelector('[data-testid=fft-shell]').dataset }));
const box = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, sel);
const focusIn = (page) => page.evaluate(() => { const a = document.activeElement; return { id: a?.dataset?.testid ?? '', title: a?.hasAttribute('data-sheet-title') ?? false, pane: a?.closest('#fft-left-pane, #fft-right-pane, #fft-dock')?.id ?? '' }; });
// U5b-2 (BL308): a table scrolling sideways inside its own box counts too (it was a NOTE until then).
/**
 * `sideways` with the kit's measure of the page (BL723): the screen's width against what is on the page, so a part
 * that a box cuts off counts too (the shell hides its overflow, so the document's scrollWidth never grew).
 */
async function sidewaysOf(page) {
  const s = await page.evaluate(sideways, BODY);
  const fit = await screenFit(page);
  if (!fit.fits) { s.page = Math.max(s.page, fit.over); s.why = fit.problems.join('; '); }
  return s;
}
const isSideways = (s) => s.page > 0 || s.sheet > 1 || s.body > 1 || s.more > 1 || s.inner.length > 0;
const fmtSide = (s) => `page +${s.page}${s.why ? ` (${s.why})` : ''}, sheet +${s.sheet}, body +${s.body}, More +${s.more}${s.inner.length ? `, inside ${s.inner.join(', ')}` : ''}`;
async function closedWithFocus(page, id) {
  const gone = await waitFor(page, async () => (await openSheetId(page)) === null, 3000);
  const f = await focusIn(page);
  return gone && f.id === `fft-toggle-${id}`;
}

/** On arrival: the plot's share of the screen, the bars, no sheet and no sideways scroll. */
async function arrival(page) {
  const m = await page.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); if (!e || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return { t: b.top, b: b.bottom, w: b.width, h: b.height }; };
    return {
      stage: r('[data-testid=fft-stage]'), strip: r('[data-testid=fft-strip]'), canvas: r('[data-testid=fft-plot] canvas'), bar: r('[data-testid=fft-toolbar-row]'), status: r('[data-testid=fft-status-line]'),
      nav: r('[data-testid=fft-phone-nav]'), title: r('[data-testid=fft-title-bar]'),
      barItems: ['fft-ws-tab-analyzer', 'fft-ws-tab-theory', 'fft-view-menu', 'fft-undo', 'fft-redo', 'fft-phone-more'].filter((id) => document.querySelector(`[data-testid=fft-toolbar-row] [data-testid=${id}]`)?.getClientRects().length),
      navItems: [...document.querySelectorAll('[data-testid=fft-phone-nav] button')].map((b) => b.dataset.testid),
      desk: ['fft-show-menu', 'fft-export-open', 'fft-plot-tab-time', 'fft-view-fit'].filter((id) => document.querySelector(`[data-testid=${id}]`)?.getClientRects().length),
      vh: innerHeight, vw: innerWidth,
    };
  });
  const s = await sidewaysOf(page);
  const d = await shellData(page);
  const area = m.vw * m.vh;
  // U4d-1: the plot is the stage under the headline strip (the strip is the stage's first row).
  const plotTop = Math.max(m.stage?.t ?? 0, m.strip?.b ?? 0, 0);
  const share = m.stage ? (m.stage.w * (Math.min(m.stage.b, m.vh) - plotTop)) / area : 0;
  const canvas = m.canvas ? (m.canvas.w * m.canvas.h) / area : 0;
  check(A, 'arrival (390×844): the plot first: it takes at least 60 % of the screen, all of it on the first screen (P34)',
    share >= 0.6 && !!m.stage && m.stage.t >= 0 && m.stage.b <= m.vh, `plot ${(share * 100).toFixed(1)} % (${Math.round(m.stage?.w)}×${Math.round((m.stage?.b ?? 0) - plotTop)} at ${Math.round(plotTop)} px, under the headline strip of ${Math.round(m.strip?.h ?? 0)} px), canvas ${(canvas * 100).toFixed(1)} %`);
  check(A, 'arrival: a title bar of two rows, the top bar in one row (the Analyzer · Theory tabs (U7), view menu, Undo, Redo, More; the rest in More), the status line and the bottom bar (Data & Setup, Results, the dock) on the first screen; no sheet open and nothing wider than 390 px',
    // U5b-2: two rows of 40 px targets (P36) and the bar's border: at most 88 px (a third row would be 120).
    m.title?.h <= 88 && m.bar?.h <= 48 && m.barItems.length === 6 && m.desk.length === 0 && m.navItems.join() === 'fft-toggle-left,fft-toggle-right,fft-toggle-dock' &&
    m.status && m.status.b <= m.nav?.t + 1 && m.nav?.b <= m.vh && d.mode === 'phone' && !d.sheet && !isSideways(s),
    `title ${Math.round(m.title?.h)} px, top bar ${Math.round(m.bar?.h)} px with ${m.barItems.join(' ')}; outside More ${m.desk.join(' ') || 'none'}; status ${Math.round(m.status?.t)}–${Math.round(m.status?.b)}, bottom bar ${Math.round(m.nav?.t)}–${Math.round(m.nav?.b)}; sheet ${d.sheet ?? 'none'}; ${fmtSide(s)}`);
  note(A, "the plot's share on arrival", `${(share * 100).toFixed(1)} % of 390×844 (the canvas ${(canvas * 100).toFixed(1)} %)`);
}

/** R1a: the status note under the title bar: one line, its toggle a 40 px target; a press opens its popover inside the
 *  screen with nothing moved or sideways, a press outside closes it. */
async function statusNote(page) {
  const m = async () => page.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); if (!e || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return { t: b.top, b: b.bottom, w: b.width, h: b.height, l: b.left, r: b.right }; };
    const line = document.querySelector('[data-testid=fft-status-note] p');
    return { note: r('[data-testid=fft-status-note]'), btn: r('[data-testid=fft-status-note-more]'), title: r('[data-testid=fft-title-bar]'), bar: r('[data-testid=fft-toolbar-row]'), pop: r('[data-testid=fft-status-note-detail]'),
      lineH: line ? Math.round(line.getBoundingClientRect().height) : 0, lh: line ? parseFloat(getComputedStyle(line).lineHeight) : 0, vw: innerWidth, vh: innerHeight,
      open: document.querySelector('[data-testid=fft-status-note-more]')?.getAttribute('aria-expanded') };
  });
  const a = await m();
  await page.locator('[data-testid=fft-status-note-more]').click();
  await page.waitForSelector('[data-testid=fft-status-note-detail]', { state: 'visible', timeout: 10_000 }).catch(() => {});
  const b = await m();
  const s = await sidewaysOf(page);
  await page.locator('[data-testid=fft-title-bar] h1').click();
  await page.waitForSelector('[data-testid=fft-status-note-detail]', { state: 'detached', timeout: 3000 }).catch(() => {});
  const c = await m();
  const one = (x) => x.note && x.lineH <= Math.ceil(x.lh) + 1 && x.note.h <= 42;
  check(A, 'the status note (R1a): one line under the title bar and above the top bar, its "What is checked" a 40 px target; a press opens its popover inside the screen with nothing moved or sideways, a press outside closes it',
    one(a) && a.note.t >= a.title.b - 1 && a.note.b <= a.bar.t + 1 && a.note.r <= 391 && a.btn.w >= 40 && a.btn.h >= 40 && a.open === 'false' && !a.pop &&
      b.open === 'true' && !!b.pop && b.pop.l >= 0 && b.pop.r <= b.vw && b.pop.b <= b.vh && Math.abs(b.bar.t - a.bar.t) <= 0.5 && !isSideways(s) && c.open === 'false' && !c.pop,
    `closed ${Math.round(a.note?.h)} px (line ${a.lineH}/${a.lh} px) at ${Math.round(a.note?.t)}, toggle ${Math.round(a.btn?.w)}×${Math.round(a.btn?.h)}; popover ${b.pop ? `${Math.round(b.pop.l)}–${Math.round(b.pop.r)} × ${Math.round(b.pop.t)}–${Math.round(b.pop.b)}` : 'none'}, top bar moved ${b.bar && a.bar ? (b.bar.t - a.bar.t).toFixed(1) : '?'} px, ${fmtSide(s)}; after a press outside ${c.open}`);
}

/** Each sheet: opens over the plot with the focus on its title, nothing sideways, the four ways to close it, full height. */
async function sheets(page) {
  const inner = new Set();
  for (const id of SHEETS) {
    const bad = [];
    const got = [];
    await openSheet(page, id);
    const f = await focusIn(page);
    const sb = await box(page, `#fft-${id === 'dock' ? 'dock' : `${id}-pane`}`);
    const st = await box(page, '[data-testid=fft-status-line]');
    const stage = await box(page, '[data-testid=fft-stage]');
    // U4d-1: the plot starts under the headline strip (the stage's first row); a tap there is a tap on the plot.
    const plotTop = Math.max(stage?.t ?? 0, (await box(page, '[data-testid=fft-strip]'))?.b ?? 0);
    const statusSeen = await page.evaluate(() => { const r = document.querySelector('[data-testid=fft-status-line]').getBoundingClientRect(); const e = document.elementFromPoint(r.left + 40, r.top + r.height / 2); return !!e?.closest('[data-testid=fft-status-line]'); });
    if (!f.title || f.pane !== (id === 'dock' ? 'fft-dock' : `fft-${id}-pane`)) bad.push(`focus on ${f.id || '?'} in ${f.pane || 'no sheet'}`);
    if (!sb || sb.l !== 0 || Math.round(sb.r) !== PHONE.width || sb.b > st.t + 1 || sb.t < stage.t) bad.push(`sheet at ${sb ? `${Math.round(sb.t)}–${Math.round(sb.b)} × ${Math.round(sb.l)}–${Math.round(sb.r)}` : 'not shown'}`);
    if (!statusSeen) bad.push('the status line is covered');
    got.push(`half ${Math.round(sb?.h)} px over ${Math.round(sb?.t)}–${Math.round(sb?.b)}`);
    // Its content in every state: each section open and Paste data (Data & Setup), each tab (the dock).
    const states = [];
    if (id === 'left') {
      await expandSections(page);
      await page.getByRole('button', { name: 'Paste data', exact: true }).click();
      states.push('every section open, Paste data');
    }
    const tabs = id === 'dock' ? DOCK_TABS : [null];
    for (const tab of tabs) {
      if (tab) {
        await page.locator(`[data-testid=fft-dock-tab-${tab}]`).click();
        await page.waitForTimeout(250);
      }
      const s = await sidewaysOf(page);
      s.inner.forEach((x) => inner.add(`${NAME[id]}${tab ? ` ${tab}` : ''}: ${x}`));
      if (isSideways(s)) bad.push(`${tab ?? 'content'}: ${fmtSide(s)}`);
      states.push(tab ?? 'content');
    }
    if (id === 'left') await page.getByRole('button', { name: 'Paste data', exact: true }).click();
    // Escape.
    await page.keyboard.press('Escape');
    if (!(await closedWithFocus(page, id))) bad.push('Escape left it open or the focus elsewhere');
    // A tap on the plot.
    await openSheet(page, id);
    await page.mouse.click(PHONE.width / 2, plotTop + 30);
    if (!(await waitFor(page, async () => (await openSheetId(page)) === null, 3000))) bad.push('a tap on the plot left it open');
    // Its ×.
    await openSheet(page, id);
    await page.locator(`[data-testid=fft-sheet-close-${id}]`).click();
    if (!(await closedWithFocus(page, id))) bad.push('its × left it open or the focus elsewhere');
    // Full height, then its bottom-bar button.
    await openSheet(page, id);
    await page.locator(`[data-testid=fft-sheet-size-${id}]`).click();
    await page.waitForTimeout(300);
    const full = await box(page, `#fft-${id === 'dock' ? 'dock' : `${id}-pane`}`);
    const d = await shellData(page);
    if (d.sheetSize !== 'full' || !full || full.h < PHONE.height * 0.8 || full.t < 0) bad.push(`full: ${d.sheetSize}, ${Math.round(full?.h)} px at ${Math.round(full?.t)}`);
    got.push(`full ${Math.round(full?.h)} px`);
    await page.locator(`[data-testid=fft-toggle-${id}]`).click();
    if (!(await closedWithFocus(page, id))) bad.push('its bottom-bar button left it open or the focus elsewhere');
    check(A, `sheet ${NAME[id]}: opens from the bottom bar over the plot and above the status line (still in sight) with the focus on its title; nothing in it scrolls sideways (${states.join(', ')}); Escape, a tap on the plot, its × and its button close it with the focus back on the button; full height and back`,
      bad.length === 0, bad.join('; ') || got.join(', '));
  }
  // One at a time.
  await openSheet(page, 'left');
  await page.locator('[data-testid=fft-toggle-right]').click();
  await page.waitForTimeout(300);
  const one = await page.evaluate(() => ['fft-left-pane', 'fft-right-pane', 'fft-dock'].filter((id) => document.getElementById(id).getClientRects().length));
  const d = await shellData(page);
  check(A, 'one sheet at a time: Results opened over Data & Setup closes it', d.sheet === 'right' && one.join() === 'fft-right-pane', `sheet ${d.sheet}, shown ${one.join(' ')}`);
  await page.keyboard.press('Escape');
  await waitFor(page, async () => (await openSheetId(page)) === null, 3000);
}

/** U5b-2 (BL308, BL307): with three datasets (the example and two starters with checks), the dock's Harmonics and
 * Compare tables at 390 px: stacked rows inside the sheet, nothing scrolling sideways, every value under its column's
 * name, Compare's Checks in words; their targets at 40 px. */
async function tables(page) {
  await openSheet(page, 'left');
  for (const label of ['Non-coherent Audio', 'Two-Tone IMD3']) {
    await page.locator('[data-testid=fft-left-pane]').getByRole('button', { name: label, exact: true }).click();
    await idle(page, 30_000);
  }
  await openSheet(page, 'dock');
  const got = [];
  const bad = [];
  for (const tab of ['harmonics', 'compare']) {
    await page.locator(`[data-testid=fft-dock-tab-${tab}]`).click();
    await waitFor(page, () => page.evaluate((t) => document.querySelector('[data-testid=fft-dock-panel]')?.dataset.tab === t, tab), 3000);
    if (tab === 'compare') {
      await waitFor(page, () => page.evaluate(() => { const r = [...document.querySelectorAll('[data-testid=fft-compare-row]')]; return r.length === 3 && r.every((x) => x.dataset.state === 'done'); }), 30_000);
    }
    await page.waitForTimeout(250);
    const m = await page.evaluate((tab) => {
      const box = document.querySelector(`[data-testid=fft-${tab}-table]`);
      const rows = [...box.querySelectorAll('tbody tr')];
      const pane = document.getElementById('fft-dock').getBoundingClientRect();
      // Every value shown with its column's name (the row's name cells have none), inside the sheet.
      const cells = rows.flatMap((r) => [...r.cells]);
      const named = cells.filter((c) => c.hasAttribute('data-label')).every((c) => getComputedStyle(c, '::before').content.replace(/"/g, '') === c.dataset.label);
      const inside = cells.every((c) => { const b = c.getBoundingClientRect(); return b.left >= pane.left - 0.5 && b.right <= pane.right + 0.5; });
      return {
        table: Math.round(box.querySelector('table').getBoundingClientRect().width), scroll: box.scrollWidth, client: box.clientWidth,
        rows: rows.length, cells: cells.length, named, inside, head: getComputedStyle(box.querySelector('thead')).position,
        checks: [...box.querySelectorAll('[data-testid=fft-compare-checks]')].map((c) => c.textContent.replace(/\s+/g, ' ').trim()),
      };
    }, tab);
    const s = await sidewaysOf(page);
    if (isSideways(s) || m.scroll > m.client + 1 || !m.named || !m.inside || m.head !== 'absolute' || m.rows < 3) bad.push(`${tab}: ${JSON.stringify(m)}; ${fmtSide(s)}`);
    if (tab === 'compare' && (m.checks.length !== 3 || m.checks.some((c) => new RegExp(CHECK_IDS.source).test(c)) || !m.checks.some((c) => /to look at/.test(c)))) bad.push(`compare checks: ${m.checks.join(' | ')}`);
    got.push(`${tab} ${m.rows} stacked rows in ${m.table} px (box ${m.scroll}/${m.client})`);
    if (tab === 'compare') got.push(`Checks: ${m.checks.map((c) => c.slice(0, 60)).join(' | ')}`);
    const small = (await page.evaluate(smallTargets)).small;
    if (small.length) bad.push(`${tab} targets under 40 px: ${small.join(', ')}`);
  }
  check(A, "the dock's Harmonics and Compare tables at 390 px with three datasets: stacked rows that do not scroll sideways, every value under its column's name, Compare's Checks in words (no ids), every target 40 px (BL308, BL307)",
    bad.length === 0, bad.join('; ') || got.join('; '));
  await page.keyboard.press('Escape');
  await waitFor(page, async () => (await openSheetId(page)) === null, 3000);
}

/** More, its Show menu and Export button, and the view menu: within the screen; Escape and a tap outside close them. */
async function menus(page) {
  const bad = [];
  const got = [];
  await openMore(page);
  let mb = await box(page, '[data-testid=fft-phone-more-panel]');
  if (!mb || mb.l < 0 || mb.r > PHONE.width + 0.5 || mb.b > PHONE.height) bad.push(`More at ${JSON.stringify(mb)}`);
  got.push(`More ${Math.round(mb?.w)}×${Math.round(mb?.h)}`);
  // U8d-2b (D43): the notes' Text and Arrow tools are in More's view bar at 40 px or more, and More does not scroll sideways.
  const tools = await page.evaluate(() => ['text', 'arrow'].map((id) => {
    const e = document.querySelector(`[data-testid=fft-phone-more-panel] [data-testid=fft-tool-${id}]`);
    const r = e?.getClientRects().length ? e.getBoundingClientRect() : null;
    return r ? { id, w: r.width, h: r.height, r: r.right } : { id, missing: true };
  }));
  const ms = await sidewaysOf(page);
  const toolsOk = tools.every((x) => !x.missing && x.w >= 39.5 && x.h >= 39.5 && x.r <= PHONE.width + 0.5) && ms.more <= 1 && ms.page === 0;
  check(A, 'More holds the notes’ Text and Arrow tools at 40 px or more within the screen, and More does not scroll sideways (D43)', toolsOk,
    `${tools.map((x) => (x.missing ? `${x.id} missing` : `${x.id} ${Math.round(x.w)}×${Math.round(x.h)}`)).join(', ')}; ${fmtSide(ms)}`);
  // E1d-1: More's Export is the button that opens the Export dialog (the dialog at 390 px is E1d-2's).
  const eb = await box(page, '[data-testid=fft-phone-more-panel] [data-testid=fft-export-open]');
  if (!eb || eb.l < 0 || eb.r > PHONE.width + 0.5) bad.push(`Export in More at ${JSON.stringify(eb)}`);
  for (const m of ['fft-show-menu']) {
    await openMenu(page, m);
    const pb = await box(page, `[data-testid=${m}-panel]`);
    const s = await sidewaysOf(page);
    if (!pb || pb.l < 0 || pb.r > PHONE.width + 0.5 || isSideways(s)) bad.push(`${m}: ${JSON.stringify(pb)}, ${fmtSide(s)}`);
    got.push(`${m.slice(4, -5)} ${Math.round(pb?.w)} px`);
    await page.keyboard.press('Escape');
    if ((await page.locator(`[data-testid=${m}-panel]`).count()) || (await page.locator('[data-testid=fft-phone-more]').getAttribute('aria-expanded')) !== 'true') bad.push(`Escape in ${m} did not close it alone`);
  }
  await page.keyboard.press('Escape');
  const f = await focusIn(page);
  if ((await page.locator('[data-testid=fft-phone-more]').getAttribute('aria-expanded')) !== 'false' || f.id !== 'fft-phone-more') bad.push(`Escape: More ${await page.locator('[data-testid=fft-phone-more]').getAttribute('aria-expanded')}, focus ${f.id}`);
  await openMore(page);
  await page.mouse.click(PHONE.width / 2, 600);
  if ((await page.locator('[data-testid=fft-phone-more]').getAttribute('aria-expanded')) !== 'false') bad.push('a tap on the plot left More open');
  // The view menu.
  await openMenu(page, 'fft-view-menu');
  mb = await box(page, '[data-testid=fft-view-menu-panel]');
  const views = await page.locator('[data-testid=fft-view-menu-panel] [role=tab]').count();
  if (!mb || mb.r > PHONE.width + 0.5 || views !== VIEWS.length) bad.push(`view menu ${JSON.stringify(mb)} with ${views} views`);
  await page.locator('[data-testid=fft-plot-tab-time]').click();
  await page.waitForTimeout(300);
  const label = (await page.locator('[data-testid=fft-view-menu]').innerText()).trim();
  const tab = (await page.evaluate(() => document.querySelector('[data-testid=fft-plot]')?.dataset.tab)) ?? '';
  if (await page.locator('[data-testid=fft-view-menu-panel]').count()) bad.push('the view menu stayed open after a choice');
  if (tab !== 'time' || !/time/i.test(label)) bad.push(`after Time: tab ${tab}, button "${label}"`);
  got.push(`view menu ${views} views, then "${label}"`);
  await phoneView(page, 'spectrum');
  check(A, 'More (its Show menu open in place, its Export button) and the view menu stay within the screen; Escape closes the inner menu first, then More with the focus back on it; a tap on the plot closes More; a view chosen closes the view menu, which then names it',
    bad.length === 0, bad.join('; ') || got.join(', '));
}

/** Every control of the 1440 inventory on a first visit at 390×844: the route that showed it, and sideways scroll on the way. */
async function reach(page, want) {
  const how = new Map();
  const side = [];
  const small = new Map();
  let states = 0;
  let targets = 0;
  const take = async (route) => {
    states++;
    for (const [k] of await page.evaluate(controlsInPage)) if (want.has(k) && !how.has(k)) how.set(k, route);
    const s = await sidewaysOf(page);
    if (isSideways(s)) side.push(`${route}: ${fmtSide(s)}`);
    // U5b-2 (P36): every target shown in this state at least 40 px both ways.
    const t = await page.evaluate(smallTargets);
    targets += t.total;
    for (const x of t.small) if (!small.has(x)) small.set(x, route);
  };
  const escape = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(120); };
  const undoInSheet = async () => { await page.locator('[data-testid=fft-undo]').click(); await idle(page); await openSheet(page, 'left'); };
  await take('at once');
  // X2d-2: the one "Auto · n" chip at the plot's lower right: its list holds the chips, a choice's menu Keep and Show in Setup.
  const autoChip = page.locator('[data-testid=fft-auto-phone]');
  if (await autoChip.waitFor({ timeout: 10_000 }).then(() => true, () => false)) {
    await autoChip.click();
    await page.locator('[data-testid=fft-auto-menu][data-id=all]').waitFor({ timeout: 5000 });
    await take('the Auto chip');
    await page.locator('[data-testid=fft-auto-menu][data-id=all] [data-testid^=fft-auto-chip-]').first().click();
    await page.locator('[data-testid=fft-auto-menu]:not([data-id=all])').waitFor({ timeout: 5000 });
    await take('the Auto chip, a choice');
    await escape();
  }
  await openMore(page);
  await take('More');
  for (const m of ['fft-show-menu']) { await openMenu(page, m); await take(`More, ${m.slice(4, -5)}`); await escape(); }
  await escape();
  // E1d-2: the Export dialog, a sheet at this width, opened from More.
  await openExport(page);
  await take('More, the Export dialog');
  // E2c-2: the report's paper, with Report (PDF) chosen in the sheet.
  await page.locator('[data-testid=fft-export-fmt-report-pdf]').click();
  await page.waitForSelector('[data-testid=fft-export-report][data-preview=ready]:not([data-file=""])', { timeout: 60_000 });
  await take('More, the Export dialog at Report (PDF)');
  await page.locator('[data-testid=fft-export-fmt-png]').click();
  await closeExport(page);
  await openMenu(page, 'fft-view-menu');
  await take('view menu');
  await escape();
  for (const v of VIEWS.slice(1)) {
    await phoneView(page, v);
    await page.waitForTimeout(200);
    await take(`view ${v}`);
    await openMore(page);
    await take(`view ${v}, More`);
    await escape();
  }
  await phoneView(page, 'spectrum');
  // Data & Setup: as opened, each closed section's header, Paste data; then the settings that ask for more fields.
  await openSheet(page, 'left');
  await take('Data & Setup');
  for (const id of await page.evaluate(() => [...document.querySelectorAll('[data-testid^=fft-setup-toggle-][aria-expanded=false]')].map((b) => b.dataset.testid))) {
    await page.locator(`[data-testid=${id}]`).click();
    await take(`Data & Setup, ${id.slice(17)}`);
  }
  await page.getByRole('button', { name: 'Paste data', exact: true }).click();
  await take('Data & Setup, Paste data');
  await page.getByRole('button', { name: 'Paste data', exact: true }).click();
  // U5b-2: a list open (the Window field's options) and the Coherent setup dialog.
  // X2d-2: the Setup marks moved the field below the sheet's fold; PlSelect closes on any scroll, so the sheet is scrolled
  // to it and left to settle before the press (a press during the scroll's event closed the list again).
  await page.locator('[data-testid=fft-window]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  await page.locator('[data-testid=fft-window]').click();
  await page.locator('[data-testid=fft-window-list] [role=option]').first().waitFor({ timeout: 10_000 });
  await take('Data & Setup, the Window list');
  await escape();
  await page.locator('[data-testid=fft-open-coherent]').first().click();
  await page.waitForSelector('[data-testid=fft-coherent]');
  await take('Data & Setup, Coherent setup');
  await page.locator('[data-testid=fft-coh-cancel]').click();
  await openSheet(page, 'left');
  // A setting's fields show in Data & Setup, and the checks it raises (with their fix buttons) in Results.
  for (const [id, value, what] of CONDITIONS) {
    await pick(page, id, value);
    await idle(page);
    await take(`choosing ${what}`);
    await openSheet(page, 'right');
    await take(`choosing ${what}, Results`);
    await undoInSheet();
  }
  await page.getByRole('button', { name: 'SPICE Var-Step', exact: true }).click();
  await idle(page);
  await take('opening a non-uniform record');
  await openSheet(page, 'right');
  await take('opening a non-uniform record, Results');
  await undoInSheet();
  await openSheet(page, 'right');
  await take('Results');
  await openSheet(page, 'dock');
  for (const d of DOCK_TABS) {
    await page.locator(`[data-testid=fft-dock-tab-${d}]`).click();
    await waitFor(page, () => page.evaluate((t) => document.querySelector('[data-testid=fft-dock-panel]')?.dataset.tab === t, d), 3000);
    // Compare's table and its buttons come once its analysis is in.
    if (d === 'compare') await waitFor(page, () => page.evaluate(() => !!document.querySelector('[data-testid=fft-compare-overlay]')), 15_000);
    // U8d-2b: the Markers tab's Notes list is a lazy chunk of its own (up to 5 s).
    if (d === 'markers') await page.waitForSelector('[data-testid=fft-notes-list]', { timeout: 5000 }).catch(() => {});
    await take(`the dock, ${d}`);
  }
  await escape();
  await page.locator('[data-testid=fft-ws-tab-theory]').click();
  await page.waitForSelector('[data-testid=fft-theory-content]', { timeout: 15_000 });
  await take('Theory');
  await escape();
  return { how, side, states, small, targets };
}

/**
 * E1d-2: the Export dialog at 390×844 in `lang`: a sheet at the screen's bottom and its whole width, scrolling inside
 * (its body), nothing in it wider than the screen or scrolling sideways (the preview's frame with its 290 px minimum
 * height included), every target at least 40 px, the footer within the screen when the body is scrolled to its end.
 */
async function exportSheet(browser, base, lang) {
  const { context, page } = await openArea(browser, base, `${A}-export-${lang}`, { viewport: PHONE, init: [stored('site.lang', lang)] });
  try {
    await page.waitForFunction((l) => document.documentElement.lang === l, lang, { timeout: 10_000 });
    await openExport(page);
    await page.waitForSelector('[data-testid=fft-export-dialog][data-preview=ready]', { timeout: 30_000 });
    const m = await page.evaluate(() => {
      const d = document.querySelector('[data-testid=fft-export-dialog]');
      const r = d.getBoundingClientRect();
      const body = d.children[1];
      let right = 0;
      let left = Infinity;
      const inner = [];
      for (const e of d.querySelectorAll('*')) {
        if (!e.getClientRects().length) continue;
        const b = e.getBoundingClientRect();
        right = Math.max(right, b.right);
        left = Math.min(left, b.left);
        const ox = getComputedStyle(e).overflowX;
        if ((ox === 'auto' || ox === 'scroll') && e.scrollWidth - e.clientWidth > 1) inner.push(`${e.dataset.testid || e.className || e.tagName} ${e.scrollWidth}/${e.clientWidth}`);
      }
      const frame = document.querySelector('[data-testid=fft-export-preview]').parentElement.getBoundingClientRect();
      const oy = getComputedStyle(body).overflowY;
      const scrolls = (oy === 'auto' || oy === 'scroll') && body.scrollHeight > body.clientHeight + 1;
      body.scrollTop = body.scrollHeight;
      return {
        l: r.left, r: r.right, b: r.bottom, w: innerWidth, h: innerHeight, right, left, inner, frame: { l: frame.left, r: frame.right, h: frame.height },
        page: document.documentElement.scrollWidth - innerWidth, scrolls, title: document.getElementById('fft-export-title')?.textContent ?? '',
      };
    });
    m.page = Math.max(m.page, (await screenFit(page)).over); // the kit's measure (BL723), as sidewaysOf
    await page.waitForTimeout(150);
    const foot = await page.evaluate(() => { const f = document.querySelector('[data-testid=fft-export-download]').getBoundingClientRect(); return f.bottom <= innerHeight + 0.5 && f.top >= 0; });
    const smallHere = await page.evaluate(() => {
      const out = [];
      for (const el of document.querySelectorAll('[data-testid=fft-export-dialog] :is(button, select, input, textarea, a[href])')) {
        if (!el.checkVisibility({ visibilityProperty: true })) continue;
        const lab = el.type === 'checkbox' || el.type === 'radio' ? el.closest('label') : null;
        const r = (lab ?? el).getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.width < 39.5 || r.height < 39.5) out.push(`${el.dataset.testid || el.id || el.getAttribute('aria-label') || el.textContent.trim().slice(0, 20)} ${Math.round(r.width)}×${Math.round(r.height)}`);
      }
      return out;
    });
    const ok = Math.abs(m.l) <= 0.5 && Math.abs(m.r - m.w) <= 0.5 && Math.abs(m.b - m.h) <= 0.5 && m.right <= m.w + 0.5 && m.left >= -0.5 && m.inner.length === 0 && m.page <= 0
      && m.frame.l >= 0 && m.frame.r <= m.w + 0.5 && m.frame.h >= 290 && m.scrolls && foot && smallHere.length === 0 && m.title === (lang === 'nb' ? 'Eksporter' : 'Export');
    check(A, `the Export dialog at 390×844 in ${lang === 'nb' ? 'Norwegian' : 'English'}: a sheet at the bottom across the whole width, scrolling inside, nothing wider than the screen or sideways (the preview's frame too), every target 40 px, the footer reached`,
      ok, `sheet ${Math.round(m.l)}–${Math.round(m.r)} of ${m.w}, bottom ${Math.round(m.b)} of ${m.h}; its parts ${Math.round(m.left)}–${Math.round(m.right)}; page +${m.page}; sideways inside ${m.inner.join(', ') || 'none'}; preview frame ${Math.round(m.frame.l)}–${Math.round(m.frame.r)}, ${Math.round(m.frame.h)} px high; body scrolls ${m.scrolls}; footer in view ${foot}; small ${smallHere.join(', ') || 'none'}; title "${m.title}"`);
    // E2c-2: the report formats and their previews in the sheet (ui-report-files.mjs).
    const rp = await reportPhone(page, lang);
    check(A, `the Export sheet at 390×844 in ${lang === 'nb' ? 'Norwegian' : 'English'} with Report (PDF) and Report (HTML): first in the Data group, the preview and every part no wider than the screen, nothing sideways, the paper's buttons 40 px`, rp.ok, rp.detail);
    await closeExport(page);
  } finally {
    await closeArea(`${A}-export-${lang}`, context, page);
  }
}

/** R5: the Shape view's legend with a long compare window, at 390 px: inside the plot, every name whole. */
async function shapeLegend(page) {
  await openSheet(page, 'left');
  await pick(page, 'fft-window', 'flattop');
  await idle(page);
  await phoneView(page, 'window');
  await openMore(page);
  await page.locator('[data-testid=fft-win-shape]').click();
  await openMore(page);
  await pick(page, 'fft-win-compare', 'blackman-harris');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  const m = await page.evaluate(() => {
    const lg = document.querySelector('[data-testid=fft-legend]');
    const cv = document.querySelector('[data-testid=fft-plot] canvas');
    if (!lg || !cv) return null;
    const a = lg.getBoundingClientRect();
    const c = cv.getBoundingClientRect();
    const labels = [...lg.querySelectorAll('[aria-pressed] > span:last-child')].map((s) => ({ text: s.textContent, cut: s.scrollWidth > s.clientWidth + 1 || s.scrollHeight > s.clientHeight + 1 }));
    return { inside: a.left >= c.left - 0.5 && a.right <= c.right + 0.5 && a.top >= c.top - 0.5 && a.bottom <= c.bottom + 0.5, w: a.width, labels };
  });
  const cut = m?.labels.filter((l) => l.cut).map((l) => l.text) ?? [];
  check(A, 'the Shape view\'s legend fits the plot at 390 px with every name whole (Flat-Top compared with 4-term Blackman–Harris; R5)',
    !!m && m.inside && m.labels.length >= 3 && cut.length === 0 && m.labels.some((l) => /Blackman/.test(l.text)), m ? `${Math.round(m.w)} px wide, inside ${m.inside}; ${m.labels.map((l) => `"${l.text}"${l.cut ? ' cut' : ''}`).join(', ')}` : 'no legend');
  await phoneView(page, 'spectrum');
}

/** Back at 1440 px: the desktop toolbar and its toggles, no bottom bar, no sheet. */
async function wide(page) {
  await openSheet(page, 'right');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(500);
  const m = await page.evaluate(() => ({
    mode: document.querySelector('[data-testid=fft-shell]').dataset.mode,
    sheet: document.querySelector('[data-testid=fft-shell]').dataset.sheet ?? null,
    nav: !!document.querySelector('[data-testid=fft-phone-nav]'),
    more: !!document.querySelector('[data-testid=fft-phone-more]'),
    row: ['fft-toggle-left', 'fft-plot-tab-spectrum', 'fft-show-menu', 'fft-export-open', 'fft-undo', 'fft-toggle-right'].filter((id) => document.querySelector(`[data-testid=fft-toolbar-row] [data-testid=${id}]`)?.getClientRects().length),
    dock: !!document.querySelector('[data-testid=fft-status-line] [data-testid=fft-toggle-dock]'),
  }));
  check(A, 'widened to 1440 px: the desktop toolbar row with its toggles and the status line\'s dock toggle are back, no bottom bar, More or sheet',
    m.mode === 'wide' && !m.sheet && !m.nav && !m.more && m.row.length === 6 && m.dock, JSON.stringify(m));
}

/** Area `phone`. */
export async function runPhone(browser, base) {
  const seen = await deskInventory(browser, base);
  // X2d-2: the automatic choices' chips are reached on a phone in the one "Auto · n" chip's list (their own test ids).
  const want = new Set([...seen.keys()].filter((k) => !/^fft-dataset-name |^input "Show .* on the plot"$|^button "Remove /.test(k)));
  let { context, page } = await openArea(browser, base, A, { viewport: PHONE });
  try {
    await arrival(page);
    await statusNote(page);
    await sheets(page);
    await menus(page);
    await shapeLegend(page);
    await tables(page);
    await wide(page);
  } finally {
    await closeArea(A, context, page);
  }
  for (const lang of ['en', 'nb']) await exportSheet(browser, base, lang);
  ({ context, page } = await openArea(browser, base, A, { viewport: PHONE }));
  try {
    const { how, side, states, small, targets } = await reach(page, want);
    const missing = [...want].filter((k) => !how.has(k));
    const by = {};
    for (const v of how.values()) by[v] = (by[v] ?? 0) + 1;
    check(A, `every control of the 1440×900 inventory (${want.size}) reached on a first visit at 390×844 through the top bar, More, the view menu, the sheets and Theory, within two taps of opening its sheet or menu`,
      missing.length === 0, missing.length ? `not reached: ${missing.map((k) => `${k} (seen at 1440 in ${seen.get(k)})`).join('; ')}` : Object.entries(by).map(([w, n]) => `${w} ${n}`).join(', '));
    check(A, `every target at least 40 px in both dimensions (check boxes through their label) in every state walked (${states}; the title bar, the top bar, More with its menus, the view menu, the plot's chips and legend, each sheet with every section, list and dock tab, the bottom bar, Theory; P36)`,
      small.size === 0, small.size ? `${small.size} under 40 px: ${[...small].slice(0, 40).map(([x, w]) => `${x} (${w})`).join('; ')}` : `${targets} targets measured, none under 40 px`);
    check(A, `nothing scrolls sideways in any state walked (${states}: each view with More and Export, every sheet and section, each dock tab, the settings that ask for fields, Theory)`, side.length === 0, side.join('; ') || 'none');
  } finally {
    await closeArea(A, context, page);
  }
}
