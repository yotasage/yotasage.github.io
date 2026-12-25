// The Smith chart page's parts since it got tabs (0e12806e, 2026-11-21): the header's three workspaces (Workbench,
// Learn & Challenges, Theory & References), the Workbench's inspector tabs Circuit / Solver / Sweep / Equations /
// Export beside the chart, and the Theory workspace's Theory / References. Only the open part is shown, the others
// are `hidden` (they stay in the DOM, so a script can read them but a visitor cannot press them). The chart, its
// toolbar, the plot under it and the lesson, guide and challenge boxes belong to the Workbench and show with every
// inspector tab; the readout shows with Circuit only. The tabs are not in the link: every load starts on Circuit.
// A page script opens a part here, by the tabs as a visitor does; nothing else knows the selectors.
// The workspace tabs carry no ids: they are found by their place in the header's tab list.
// Quick mode (the header's experience switch) has only Circuit and Export; a "read this point" challenge has no
// Equations and Export, any challenge no Solver: `openTab` then fails with the tab's name.

const WORKBENCH = 0, LEARN = 1, THEORY = 2;
const PARTS = {
  workbench: { ws: WORKBENCH, tab: null, panel: '#tool' },
  circuit: { ws: WORKBENCH, tab: '#smith-inspector-tab-circuit', panel: '[data-tab-panel="circuit"]' },
  solver: { ws: WORKBENCH, tab: '#smith-inspector-tab-solver', panel: '[data-tab-panel="solver"]' },
  sweep: { ws: WORKBENCH, tab: '#smith-inspector-tab-sweep', panel: '[data-tab-panel="sweep"]' },
  equations: { ws: WORKBENCH, tab: '#smith-inspector-tab-equations', panel: '[data-tab-panel="equations"]' },
  export: { ws: WORKBENCH, tab: '#smith-inspector-tab-export', panel: '[data-tab-panel="export"]', content: '[data-export]' },
  learn: { ws: LEARN, tab: null, panel: '#learn' },
  theory: { ws: THEORY, tab: '#smith-theory-tab-theory', panel: '#theory' },
  references: { ws: THEORY, tab: '#smith-theory-tab-references', panel: '#references' },
};
export const PART_NAMES = Object.keys(PARTS);
const part = (name) => { const p = PARTS[name]; if (!p) throw new Error(`tabs.mjs: no part "${name}" (${PART_NAMES.join(', ')})`); return p; };

/** The header's tab of a part's workspace, and the part's own tab (null for the workbench as a whole and for Learn). */
export const workspaceTab = (page, name) => page.locator('header [role="tablist"] [role="tab"]').nth(part(name).ws);
export const partTab = (page, name) => (part(name).tab ? page.locator(part(name).tab) : null);
/** The selector of a part's panel (the element that is `hidden`, or inside a hidden one, while another part is open). */
export const panelOf = (name) => part(name).panel;

/** True when the part is shown: its panel and every ancestor without `hidden`. */
export const isOpen = (page, name) => page.evaluate((sel) => { const el = document.querySelector(sel); return !!el && !el.closest('[hidden]'); }, part(name).panel);

/** The names of the parts shown now (the workbench with one inspector tab, or Learn, or one of Theory and References). */
export const openParts = (page) => page.evaluate((parts) => parts.filter(([, sel]) => { const el = document.querySelector(sel); return !!el && !el.closest('[hidden]'); }).map(([n]) => n), PART_NAMES.map((n) => [n, PARTS[n].panel]));

/** Waits until the part is shown. */
export const waitOpen = (page, name, timeout = 15000) => page.waitForFunction((sel) => { const el = document.querySelector(sel); return !!el && !el.closest('[hidden]'); }, part(name).panel, { timeout })
  .catch((e) => { throw new Error(`tabs.mjs: the part "${name}" did not open (${String(e.message).split('\n')[0]})`); });

/** Waits for what a part loads when it is first shown (the Export tab's panel, BL727). */
const waitContent = async (page, name, timeout) => { if (part(name).content) await page.waitForSelector(part(name).content, { state: 'attached', timeout }); };

/**
 * Opens a part by its tabs, as a visitor does (the workspace in the header first when another is open), and waits
 * for it. `{ tap: true }` presses with a finger (a context with `hasTouch`), else with the mouse. Returns true when
 * a tab was pressed, false when the part was open already. A part that loads when it is first shown is waited for
 * too, unless `content` is false.
 */
export async function openTab(page, name, { tap = false, timeout = 15000, content = true } = {}) {
  const p = part(name);
  let pressed = false;
  const press = async (tab, what) => {
    if (await tab.getAttribute('aria-selected', { timeout }).catch(() => { throw new Error(`tabs.mjs: the page has no ${what} now (quick mode, or a challenge that hides it?)`); }) === 'true') return;
    if (tap) await tab.tap({ timeout }); else await tab.click({ timeout });
    pressed = true;
  };
  await press(workspaceTab(page, name), `workspace tab for "${name}"`);
  if (p.tab) await press(page.locator(p.tab), `tab "${name}"`);
  await waitOpen(page, name, timeout);
  if (content) await waitContent(page, name, timeout);
  return pressed;
}

/** The part that holds the first element of a selector (the innermost one), or null when the page has no such element. */
export const partOf = (page, selector) => page.evaluate(([sel, parts]) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  let best = null, depth = -1;
  for (const [name, panel] of parts) {
    const box = el.closest(panel);
    if (!box) continue;
    let d = 0;
    for (let n = box; n; n = n.parentElement) d++;
    if (d > depth) { depth = d; best = name; }
  }
  return best;
}, [selector, PART_NAMES.map((n) => [n, PARTS[n].panel])]);

/**
 * Opens the part that holds the first element of a selector, so a visitor could press it; the part's name, or null
 * for an element in no part (the header, a dialog, the report under the workspaces), which needs no tab.
 */
export async function reveal(page, selector, options) {
  const name = await partOf(page, selector);
  if (!name) {
    if (!(await page.$(selector))) throw new Error(`tabs.mjs: nothing on the page matches ${selector}`);
    return null;
  }
  await openTab(page, name, options);
  return name;
}

const ACTIONS = ['click', 'dblclick', 'tap', 'fill', 'type', 'press', 'focus', 'hover', 'check', 'uncheck', 'selectOption', 'dispatchEvent'];
/**
 * For a script written before the tabs: makes the page's own actions on a selector (`page.click(sel)`, `fill`,
 * `focus`, `tap`, … and `page.locator`-free code only) open the part that holds the element first, by its tabs, when
 * that part is not the one shown; an element in no part (the header, a dialog, the report) or not on the page yet
 * is left to the action itself. `tap: true` presses the tabs with a finger. Keyboard walks (Tab, arrows) and
 * `page.locator(…)` chains do not go through here: they open their part with `openTab` or `reveal`. Returns the page.
 */
export function followTabs(page, { tap = false } = {}) {
  if (page.smithFollowsTabs) return page;
  page.smithFollowsTabs = true;
  for (const action of ACTIONS) {
    const original = page[action].bind(page);
    page[action] = async (selector, ...rest) => {
      let name = null;
      try { name = await partOf(page, selector); } catch { /* Not a CSS selector, or the page is navigating: the action decides. */ }
      if (name && !(await isOpen(page, name))) await openTab(page, name, { tap });
      return original(selector, ...rest);
    };
  }
  return page;
}

/**
 * Opens a part of the Workbench or of the Theory workspace by the keyboard alone, from wherever the focus is: Tab
 * (or Shift+Tab when the tab list lies before the focus) until the focus is in the part's tab list, then the arrow
 * keys until its tab is the selected one. The next Tab goes into the part. Returns the keys pressed.
 */
export async function openTabByKeys(page, name, { max = 150 } = {}) {
  const p = part(name);
  if (!p.tab) throw new Error(`tabs.mjs: "${name}" has no tab of its own to reach by keys`);
  // -1: the focus is before the list, 1: after it, 0: in it.
  const where = () => page.evaluate((sel) => {
    const list = document.querySelector(sel)?.closest('[role="tablist"]'), at = document.activeElement;
    if (!list) return null;
    if (list.contains(at)) return 0;
    return !at || at === document.body || (list.compareDocumentPosition(at) & Node.DOCUMENT_POSITION_PRECEDING) ? -1 : 1;
  }, p.tab);
  let keys = 0, side = await where();
  if (side === null) throw new Error(`tabs.mjs: the page has no tab "${name}" now`);
  const key = side < 0 ? 'Tab' : 'Shift+Tab';
  while (side !== 0 && keys < max) { await page.keyboard.press(key); keys++; side = await where(); }
  if (side !== 0) throw new Error(`tabs.mjs: ${max} presses of ${key} did not reach the tab list of "${name}"`);
  for (let i = 0; i < 8 && await page.getAttribute(p.tab, 'aria-selected') !== 'true'; i++) { await page.keyboard.press('ArrowRight'); keys++; }
  await waitOpen(page, name);
  await waitContent(page, name, 15000);
  return keys;
}

/**
 * Opens any part by the keyboard alone: the workspace's tab in the header first when another workspace is open
 * (Tab or Shift+Tab to the header's tab list, the arrow keys to the tab), then the part's own tab as `openTabByKeys`
 * does. Returns the keys pressed.
 */
export async function openPartByKeys(page, name, { max = 150 } = {}) {
  const p = part(name);
  let keys = 0;
  const tab = workspaceTab(page, name);
  if (await tab.getAttribute('aria-selected') !== 'true') {
    const inList = () => page.evaluate(() => !!document.activeElement?.closest('header [role="tablist"]'));
    // The header is the first thing on the page: back from wherever the focus is (forward from the page's top).
    const key = await page.evaluate(() => (!document.activeElement || document.activeElement === document.body ? 'Tab' : 'Shift+Tab'));
    while (!(await inList()) && keys < max) { await page.keyboard.press(key); keys++; }
    if (!(await inList())) throw new Error(`tabs.mjs: ${max} presses of ${key} did not reach the header's tabs`);
    for (let i = 0; i < 4 && await tab.getAttribute('aria-selected') !== 'true'; i++) { await page.keyboard.press('ArrowRight'); keys++; }
  }
  if (p.tab) keys += await openTabByKeys(page, name, { max });
  await waitOpen(page, name);
  await waitContent(page, name, 15000);
  return keys;
}
