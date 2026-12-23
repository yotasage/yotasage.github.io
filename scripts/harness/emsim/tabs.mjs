// The EM simulation page's parts since it got tabs (1d9f5878, 2026-11-21): the header's three workspaces (Workbench,
// Examples, Theory & References), the Workbench's Stackup / Trace / Via / Waves / Export and the Theory workspace's
// Theory / References. Only the open part is shown, the others are `hidden`; Via, Waves, Export, Examples and Theory
// load their chunk when first shown (`data-loaded`). A page script opens a part here, by the tabs as a visitor does,
// or by a link's hash (`…/em-sim/main#via`), which the page routes to the same tabs; nothing else knows the selectors.
// The workspace tabs carry no ids: they are found by their place in the header's tab list.

const WORKBENCH = 0, EXAMPLES = 1, THEORY = 2;
const PARTS = {
  stackup: { ws: WORKBENCH, tab: '#emsim-wb-tab-stackup', panel: '#emsim-wb-panel-stackup' },
  trace: { ws: WORKBENCH, tab: '#emsim-wb-tab-trace', panel: '#emsim-wb-panel-trace' },
  via: { ws: WORKBENCH, tab: '#emsim-wb-tab-via', panel: '#via', loaded: '#via' },
  waves: { ws: WORKBENCH, tab: '#emsim-wb-tab-waves', panel: '#waves', loaded: '#waves' },
  export: { ws: WORKBENCH, tab: '#emsim-wb-tab-export', panel: '#export', loaded: '#export' },
  examples: { ws: EXAMPLES, tab: null, panel: '#examples', loaded: '#examples' },
  theory: { ws: THEORY, tab: '#emsim-theory-tab-theory', panel: '#theory', loaded: '#theory' },
  references: { ws: THEORY, tab: '#emsim-theory-tab-references', panel: '#references', loaded: '#theory' },
};
export const PART_NAMES = Object.keys(PARTS);
const part = (name) => { const p = PARTS[name]; if (!p) throw new Error(`tabs.mjs: no part "${name}" (${PART_NAMES.join(', ')})`); return p; };

/** The header's tab of a part's workspace, and the part's own tab (null for Examples, which has none). */
export const workspaceTab = (page, name) => page.locator('header [role="tablist"] [role="tab"]').nth(part(name).ws);
export const partTab = (page, name) => (part(name).tab ? page.locator(part(name).tab) : null);
/** The selector of a part's panel (the element that is `hidden` while another part is open). */
export const panelOf = (name) => part(name).panel;

/** True when the part is the one shown: its panel and every ancestor without `hidden`. */
export const isOpen = (page, name) => page.evaluate((sel) => { const el = document.querySelector(sel); return !!el && !el.closest('[hidden]'); }, part(name).panel);

/** The names of the parts shown now (one, unless the page is wrong). */
export const openParts = (page) => page.evaluate((parts) => parts.filter(([, sel]) => { const el = document.querySelector(sel); return !!el && !el.closest('[hidden]'); }).map(([n]) => n), PART_NAMES.map((n) => [n, PARTS[n].panel]));

/** Waits until the part is shown and its chunk is loaded. */
export async function waitOpen(page, name, timeout = 30000) {
  const p = part(name);
  await page.waitForFunction(([panel, loaded]) => {
    const el = document.querySelector(panel);
    if (!el || el.closest('[hidden]')) return false;
    return !loaded || document.querySelector(loaded)?.getAttribute('data-loaded') === 'true';
  }, [p.panel, p.loaded ?? null], { timeout });
}

/** Opens a part by its tabs, as a visitor does (the workspace in the header first when another is open), and waits for it. */
export async function openTab(page, name, timeout = 30000) {
  const p = part(name);
  const ws = workspaceTab(page, name);
  if (await ws.getAttribute('aria-selected') !== 'true') await ws.click();
  if (p.tab && await page.locator(p.tab).getAttribute('aria-selected') !== 'true') await page.click(p.tab);
  await waitOpen(page, name, timeout);
}
