// Rows of routes.mjs that need nothing of the run but the page they look at: the Tab key's way to the page's content
// (`tabToContent`), the page's tabs on a phone (`tabsRow`, BL724) and the elements its attributes name (`namesRow`,
// BL733). `tabsMeasure` and `namesMeasure` are handed to `page.evaluate`, so they run in the browser and can use
// nothing from this file but their own argument.

import { click, waitFor } from '../kit/index.mjs';
import { focusState } from './pagechecks.mjs';

const MOST_TABS = 60;

/** Tab from the top of the page to the first control of its content: what is wrong on the way. */
export async function tabToContent(page, notes) {
  const bad = [];
  let state = await page.evaluate(focusState);
  let tabs = 0;
  let before = '';
  const unseen = [];
  // A page may put the focus in its first field itself: then no Tab is needed.
  while (state.lost || !state.inContent) {
    if (tabs === MOST_TABS) return [...bad, `${MOST_TABS} Tabs from the top did not reach a control of the page's content; the last stop was ${state.lost ? 'nowhere' : state.what}`];
    await page.keyboard.press('Tab');
    tabs++;
    // A stop may slide or scroll into view: wait for it to be on the screen before judging.
    try { state = await waitFor('the focused element on the screen', async () => { const s = await page.evaluate(focusState); return !s.lost && s.onScreen ? s : null; }, { timeout: 1500, every: 60 }); } catch { state = await page.evaluate(focusState); }
    if (state.lost) return [...bad, `the focus was lost after ${tabs} Tab${tabs === 1 ? '' : 's'} (after ${before || 'the top of the page'})`];
    if (state.what === before) return [...bad, `Tab ${tabs} did not leave ${state.what}`];
    if (!state.onScreen) bad.push(`Tab ${tabs} went to ${state.what}, which a person cannot see (${state.size.join(' × ')} px at ${state.at.join(', ')})`);
    else if (state.covered) bad.push(`Tab ${tabs} went to ${state.what}, which is covered by ${state.covered}`);
    else if (!state.shown) unseen.push(state.what);
    before = state.what;
  }
  if (tabs === 0) {
    if (!state.onScreen) bad.push(`the page starts with the focus in ${state.what}, which is not on the screen`);
    else if (!state.shown) unseen.push(state.what);
  }
  if (unseen.length) bad.push(`the focus does not show on ${unseen.length} stop${unseen.length === 1 ? '' : 's'}: ${unseen.slice(0, 4).join(', ')}`);
  notes.push(`${tabs} Tab${tabs === 1 ? '' : 's'} to ${state.what}`);
  return bad;
}

// --- the tabs on a phone (BL724) --------------------------------------------------------------------------------

/**
 * Runs in the page. Every tab (`role="tab"`) that is shown: at least `need` px high for a finger, and inside the
 * screen's width, or inside a box of its own that scrolls sideways and is itself inside the screen. A tab that a box
 * cuts off with no way to scroll to it (sideways, or its top or bottom) is named. `screen` is the screen's own width:
 * a phone shows a page that is wider zoomed out, so innerWidth is not the measure.
 */
export function tabsMeasure({ screen, need = 44 } = {}) {
  const width = screen ?? innerWidth;
  const bad = [];
  let tabs = 0;
  let scrolled = 0;
  let lowest = Infinity;
  for (const tab of document.querySelectorAll('[role="tab"]')) {
    if (tab.closest('[aria-hidden="true"],[inert]')) continue;
    if (typeof tab.checkVisibility === 'function' && !tab.checkVisibility({ checkVisibilityCSS: true })) continue;
    const b = tab.getBoundingClientRect();
    if (b.width <= 0 || b.height <= 0) continue;
    tabs++;
    const list = tab.closest('[role="tablist"]');
    const what = `the tab "${(tab.getAttribute('aria-label') || tab.innerText || tab.getAttribute('title') || tab.id || '').trim().replace(/\s+/g, ' ').slice(0, 30)}"${list?.getAttribute('aria-label') ? ` of "${list.getAttribute('aria-label').slice(0, 30)}"` : ''}`;
    lowest = Math.min(lowest, b.height);
    if (b.height < need - 0.5) bad.push(`${what} is ${+b.height.toFixed(1)} px high`);
    // What must be on the screen: the tab, or the box it scrolls sideways in.
    let box = { left: b.left, right: b.right, top: b.top, bottom: b.bottom };
    let inScroller = false;
    let cut = '';
    for (let p = tab.parentElement; p && p !== document.documentElement && !cut; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const pb = p.getBoundingClientRect();
      const name = `${p.tagName.toLowerCase()}${typeof p.className === 'string' && p.className ? `.${p.className.trim().split(/\s+/)[0]}` : ''}`;
      if (s.overflowX !== 'visible' && (box.left < pb.left - 1 || box.right > pb.right + 1)) {
        if ((s.overflowX === 'auto' || s.overflowX === 'scroll') && p.scrollWidth > p.clientWidth + 1) { inScroller = true; box = { left: pb.left, right: pb.right, top: Math.max(box.top, pb.top), bottom: Math.min(box.bottom, pb.bottom) }; }
        else cut = `is cut off sideways by ${name} (${Math.round(box.left)} to ${Math.round(box.right)} px in a box from ${Math.round(pb.left)} to ${Math.round(pb.right)})`;
      }
      if (!cut && s.overflowY !== 'visible' && !inScroller && (box.top < pb.top - 1 || box.bottom > pb.bottom + 1) && !((s.overflowY === 'auto' || s.overflowY === 'scroll') && p.scrollHeight > p.clientHeight + 1)) {
        cut = `is cut off at its top or bottom by ${name} (${Math.round(box.top)} to ${Math.round(box.bottom)} px in a box from ${Math.round(pb.top)} to ${Math.round(pb.bottom)})`;
      }
    }
    if (inScroller) scrolled++;
    if (cut) bad.push(`${what} ${cut}`);
    else if (box.left < -1 || box.right > width + 1) bad.push(`${what}${inScroller ? '\'s scrolling row' : ''} reaches from ${Math.round(box.left)} to ${Math.round(box.right)} px on a ${width} px screen`);
  }
  return { tabs, scrolled, lowest: tabs ? +lowest.toFixed(1) : null, bad };
}

/**
 * The page's tabs at each of `widths` (the phone's own first): what is wrong, said once per width. `left` is a named,
 * dated exception for this page ({ since, why }): its faults are noted and the row passes. With `need` in it the
 * exception is only another height asked of the page's tabs, and every fault still fails the row.
 */
export async function tabsRow(page, notes, { widths = [390, 320], left } = {}) {
  const bad = [];
  const height = page.viewportSize()?.height ?? 844;
  let said = '';
  for (const width of widths) {
    if (page.viewportSize()?.width !== width) {
      await page.setViewportSize({ width, height });
      await waitFor(`the page laid out ${width} px wide`, () => page.evaluate((w) => Math.abs(document.documentElement.clientWidth - w) <= 1 || innerWidth > w + 1, width), { timeout: 5000, every: 60 });
    }
    // Twice the same, a frame apart: a row of tabs that is still being laid out is not judged.
    let last = '';
    const m = await waitFor(`the tabs at ${width} px to come to rest`, async () => { const now = await page.evaluate(tabsMeasure, { screen: width, need: left?.need ?? 44 }); const key = JSON.stringify(now); const same = key === last; last = key; return same ? now : null; }, { timeout: 4000, every: 120 });
    if (m.bad.length) bad.push(`at ${width} px: ${m.bad.slice(0, 4).join('; ')}${m.bad.length > 4 ? `; and ${m.bad.length - 4} more` : ''}`);
    said += `${said ? ', ' : ''}${m.tabs} tab${m.tabs === 1 ? '' : 's'} at ${width} px${m.tabs ? ` (lowest ${m.lowest} px${m.scrolled ? `, ${m.scrolled} in a row that scrolls` : ''})` : ''}`;
  }
  notes.push(said);
  if (left?.need) notes.push(`${left.need} px asked since ${left.since} (${left.why})`);
  else if (left) {
    notes.push(bad.length ? `LEFT since ${left.since} (${left.why}): ${bad.join(' | ').slice(0, 400)}` : 'TABS_LEFT still names this page, whose tabs are right now: take it out');
    return [];
  }
  return bad;
}

// --- the elements the page's attributes name (BL733) -------------------------------------------------------------

/**
 * Runs in the page. Every `aria-controls`, `aria-labelledby`, `aria-describedby` and `for` of an element that a
 * person or a screen reader meets (not hidden, not inert) names elements that exist: an id that is not in the page
 * points a screen reader at nothing.
 */
export function namesMeasure() {
  const bad = [];
  let named = 0;
  for (const attr of ['aria-controls', 'aria-labelledby', 'aria-describedby', 'for']) {
    for (const e of document.querySelectorAll(`[${attr}]`)) {
      const ids = (e.getAttribute(attr) ?? '').split(/\s+/).filter(Boolean);
      if (!ids.length || e.closest('[aria-hidden="true"],[inert]')) continue;
      // A label is met through its field, so it counts also when it is drawn as nothing itself.
      if (attr !== 'for' && typeof e.checkVisibility === 'function' && !e.checkVisibility({ checkVisibilityCSS: true })) continue;
      for (const id of ids) {
        named++;
        if (document.getElementById(id)) continue;
        const text = (e.getAttribute('aria-label') || e.innerText || e.getAttribute('title') || '').trim().replace(/\s+/g, ' ').slice(0, 30);
        bad.push(`${e.tagName.toLowerCase()}${e.getAttribute('role') ? `[role=${e.getAttribute('role')}]` : ''}${text ? ` "${text}"` : ''} has ${attr}="${id}", and the page has no element with that id`);
      }
    }
  }
  return { named, bad };
}

/**
 * The names as the page opens, then with each of the header's workspaces open in turn (their panels and the tabs in
 * them are made only while shown). `left` is a named, dated exception for this page ({ since, why }).
 */
export async function namesRow(page, notes, { left } = {}) {
  const bad = new Set();
  let named = 0;
  const look = async (where) => {
    const m = await page.evaluate(namesMeasure);
    named = Math.max(named, m.named);
    for (const b of m.bad) bad.add(`${b}${where ? ` (with ${where} open)` : ''}`);
  };
  await look('');
  const tabs = page.locator('header [role="tablist"] [role="tab"]:not([disabled])');
  const count = await tabs.count();
  let opened = 0;
  for (let i = 1; i <= count; i++) {
    const tab = tabs.nth(i % count); // the first one last, so the page ends as it opened
    if (count === 1 || !(await tab.isVisible())) continue;
    const label = ((await tab.innerText()) ?? '').trim().replace(/\s+/g, ' ');
    // A workspace with a whole theory in it takes seconds to come up while other pages load beside it.
    await click(page, tab, { timeout: 20_000 });
    await waitFor(`the workspace "${label}" open`, async () => (await tab.getAttribute('aria-selected')) === 'true', { timeout: 20_000, every: 60 });
    await look(`"${label}"`);
    opened++;
  }
  // The same fault in several workspaces is said once.
  const seen = new Set();
  const once = [...bad].filter((b) => { const k = b.replace(/ \(with .* open\)$/, ''); if (seen.has(k)) return false; seen.add(k); return true; });
  notes.push(`${named} names${opened ? `, ${opened} workspaces opened` : ''}`);
  if (left) {
    notes.push(once.length ? `LEFT since ${left.since} (${left.why}): ${once.slice(0, 3).join('; ').slice(0, 400)}` : 'NAMES_LEFT still names this page, whose names are right now: take it out');
    return [];
  }
  return once.length > 5 ? [...once.slice(0, 5), `and ${once.length - 5} more names of elements that are not there`] : once;
}
