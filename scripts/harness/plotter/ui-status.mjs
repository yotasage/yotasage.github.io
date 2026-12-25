// npm run ui, areas "status" and "statusnb" (U3b, design.md §3, F24): the one status line under the studio. The tool
// hint follows the active tool with its keys from the key table; with A and B on, the A/B readout and ΔX, ΔY, ΔY/ΔX
// and 1/ΔX appear (the readout bar is gone) and leave with them; the saved state reads "Saving…" after an edit and
// "Saved" once the autosave holds it; the closed dock takes no row and its tabs on the status line open it (by mouse
// and by keyboard) on that tab; the minimap is 28 px; the line stays one 24 px row at 1024 and at 390 px (U5a) it keeps one short line while the bottom bar opens the dock as a sheet.
// "statusnb" repeats the hint, readout, saved state and dock tabs in Norwegian.

import { expect, section } from './lib.mjs';
import { closeArea, openArea, readState, waitFor } from './ui-lib.mjs';

const LINE = '[data-testid=plotter-status-line]';
const HINT = '[data-testid=plotter-status-hint]';
const SAVE = '[data-testid=plotter-save-state]';
const text = (page, sel) => page.locator(sel).first().textContent({ timeout: 3000 }).then((s) => (s ?? '').trim(), () => '');
const count = (page, sel) => page.locator(sel).count();
const rect = (page, sel) => page.evaluate((s) => {
  const r = document.querySelector(s)?.getBoundingClientRect();
  return r ? { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom } : null;
}, sel);

/** The status line's parts; `L` holds the language's words. */
async function checkLine(page, L) {
  // --- the tool hint (the cursors tool on a first visit), then the box zoom tool ---
  const h0 = await text(page, HINT);
  await page.click('[data-testid=plotter-tool-zoom]');
  await waitFor(page, async () => ((await page.locator(HINT).getAttribute('data-tool')) === 'zoom' ? true : null), 2000);
  const h1 = await text(page, HINT);
  await page.click('[data-testid=plotter-tool-cursors]');
  expect(`${L.tag}the tool hint follows the tool, with its keys from the key table`, [
    h0.startsWith(L.cursorsHint) ? '' : `cursors: "${h0.slice(0, 90)}"`,
    h1.startsWith(L.zoomHint) ? '' : `box zoom: "${h1.slice(0, 90)}"`,
    h0.includes('Space: ') && h0.includes('Ctrl+Wheel: ') && h0.includes('Alt+Wheel: ') ? '' : `the gestures missing in "${h0}"`,
  ], `"${h1.slice(0, 70)}…"`);

  // --- the A/B readout with the deltas ---
  const on = (await page.locator('[data-testid=plotter-toggle-ab]').getAttribute('aria-pressed')) === 'true';
  if (!on) await page.click('[data-testid=plotter-toggle-ab]');
  const shown = await waitFor(page, async () => ((await count(page, '[data-testid=plotter-status-dy]')) ? true : null), 4000);
  const parts = {};
  for (const k of ['dx', 'dy', 'slope', 'invdx']) parts[k] = await text(page, `[data-testid=plotter-status-${k}]`);
  const st = await readState(page);
  await page.click('[data-testid=plotter-toggle-ab]');
  const gone = await waitFor(page, async () => ((await count(page, '[data-testid=plotter-status-cursors]')) === 0 ? true : null), 2000);
  expect(`${L.tag}A and B on: ΔX, ΔY, ΔY/ΔX and 1/ΔX on the status line (their own values are axis badges, U4b); off: gone`, [
    shown ? '' : 'no ΔY within 4 s',
    (await count(page, '[data-testid=plotter-status-a], [data-testid=plotter-status-b]')) ? 'the A/B values are still on the status line (one home: the axis badges)' : '',
    /^ΔX -?\d/.test(parts.dx) && /^ΔY -?\d/.test(parts.dy) && /^ΔY\/ΔX -?\d/.test(parts.slope) && /^1\/ΔX \d/.test(parts.invdx) ? '' : `deltas ${JSON.stringify(parts)}`,
    st && /Hz$/.test(parts.invdx) === (st.traces?.length > 0) ? '' : `1/ΔX "${parts.invdx}" (time axis: Hz)`,
    gone ? '' : 'the readout stayed after A and B were turned off',
    (await count(page, '[data-testid=plotter-readout-bar]')) ? 'the readout bar is still there' : '',
  ], `${parts.dx}; ${parts.dy}; ${parts.slope}; ${parts.invdx}`);

  // --- the saved state after an edit (the last click's save first; "Saving…" shows with the edit itself since BL465) ---
  await waitFor(page, async () => ((await page.locator(SAVE).getAttribute('data-state')) === 'saved' ? true : null), 5000);
  const before = (await readState(page))?.savedAt ?? 0;
  const idle = await text(page, SAVE);
  await page.click('[data-testid=plotter-toggle-grid]');
  const saving = await waitFor(page, async () => ((await page.locator(SAVE).getAttribute('data-state')) === 'saving' ? true : null), 1000, 20);
  const savingText = await text(page, SAVE);
  const saved = await waitFor(page, async () => ((await page.locator(SAVE).getAttribute('data-state')) === 'saved' ? true : null), 5000);
  const after = (await readState(page))?.savedAt ?? 0;
  // Read before the grid is put back: that edit says "Saving…" again at once.
  const savedText = await text(page, SAVE);
  await page.click('[data-testid=plotter-toggle-grid]');
  expect(`${L.tag}the saved state: "${L.saving}" after an edit, "${L.saved}" once the autosave holds it`, [
    idle === L.saved ? '' : `before the edit "${idle}"`,
    saving && savingText === L.saving ? '' : `after the edit "${savingText}"`,
    saved && savedText === L.saved ? '' : `then "${savedText}"`,
    after > before ? '' : 'the autosave was not newer',
  ]);
  const pts = await text(page, '[data-testid=plotter-status-points]');
  expect(`${L.tag}the active trace's points on the status line`, [L.points.test(pts) ? '' : `"${pts}"`], pts);

  // --- the dock's tabs on the status line ---
  const dock0 = (await rect(page, '#plotter-dock'))?.h ?? -1;
  const tabs = await page.locator(`${LINE} [role=tab]`).evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  await page.locator(`${LINE} [role=tab][aria-label="${L.calc}"]`).click();
  const opened = await waitFor(page, async () => ((await page.locator('#plotter-dock [role=tab][aria-selected=true]').count()) ? true : null), 3000);
  const sel = await text(page, '#plotter-dock [role=tab][aria-selected=true]');
  const tabsOpen = await count(page, `${LINE} [role=tab]`);
  await page.click('#plotter-dock [data-testid=plotter-dock-toggle]');
  await waitFor(page, async () => ((await count(page, `${LINE} [role=tab]`)) ? true : null), 2000);
  await page.locator(`${LINE} [data-testid=plotter-status-tab-stats]`).focus();
  await page.keyboard.press('Enter');
  const byKey = await waitFor(page, async () => ((await text(page, '#plotter-dock [role=tab][aria-selected=true]')) === L.stats ? true : null), 3000);
  await page.click('#plotter-dock [data-testid=plotter-dock-toggle]');
  await waitFor(page, async () => ((await count(page, `${LINE} [role=tab]`)) ? true : null), 2000);
  expect(`${L.tag}the closed dock takes no row; its tabs on the status line open it on that tab, by mouse and by keyboard`, [
    dock0 === 0 ? '' : `closed dock ${dock0} px high`,
    tabs.length === 6 && tabs.includes(L.calc) ? '' : `tabs ${tabs.join(', ')}`,
    opened && sel === L.calc ? '' : `opened ${opened}, selected "${sel}"`,
    tabsOpen === 0 ? '' : `${tabsOpen} tab(s) left on the status line with the dock open`,
    byKey ? '' : `Enter on Stats did not open the dock on Stats`,
  ], tabs.join(' · '));
}

export async function runStatus(browser, base) {
  section('status');
  const { context, page } = await openArea(browser, base, 'status', { layout: null });
  try {
    const line = await rect(page, LINE);
    const mini = await rect(page, '[data-testid=plotter-overview-minimap]');
    expect('one status line, 24 px at the bottom; the minimap 28 px', [
      line && Math.abs(line.h - 24) <= 1.5 && Math.abs(line.bottom - 900) <= 1 ? '' : `status line ${JSON.stringify(line)}`,
      mini && Math.abs(mini.h - 28) <= 1 ? '' : `minimap ${mini?.h} px`,
      (await count(page, LINE)) === 1 ? '' : 'more than one status line',
    ], `status line ${line?.h} px, minimap ${mini?.h} px`);
    await checkLine(page, EN);

    // --- 1024×768 with A and B on: still one 24 px row, nothing pushed out of the window ---
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.click('[data-testid=plotter-toggle-ab]');
    await waitFor(page, async () => ((await count(page, '[data-testid=plotter-status-dy]')) ? true : null), 4000);
    await page.waitForTimeout(200);
    const l2 = await rect(page, LINE);
    const ends = await page.evaluate((s) => [...document.querySelectorAll(`${s} > *`)].map((e) => Math.round(e.getBoundingClientRect().right)), LINE);
    await page.click('[data-testid=plotter-toggle-ab]');
    expect('at 1024 with A and B on the status line is one 24 px row and its parts stay in the window', [
      l2 && Math.abs(l2.h - 24) <= 1.5 ? '' : `status line ${l2?.h} px`,
      ends.every((r) => r <= 1024) ? '' : `parts end at ${ends.join(', ')}`,
    ]);

    // --- 390 px (U5a): one short line; the bottom bar's Analysis opens the dock as a sheet ---
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await page.locator('[data-testid=plotter-phone-nav] [data-testid=plotter-dock-toggle]').click();
    const phone = await waitFor(page, async () => ((await page.locator('#plotter-dock [role=tab][aria-selected=true]').count()) ? true : null), 3000);
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    const lh = await page.locator(LINE).evaluate((e) => e.getBoundingClientRect().height);
    expect('at 390 px the status line is one row and the bottom bar opens the dock', [phone ? '' : 'the dock did not open', w <= 391 ? '' : `page ${w} px wide`, lh <= 25 ? '' : `line ${lh} px`]);
  } finally {
    await closeArea('status', context, page);
  }
}

export async function runStatusNb(browser, base) {
  section('statusnb');
  const { context, page } = await openArea(browser, base, 'statusnb', { layout: null });
  try {
    await page.locator('[data-testid=plotter-title-bar] button[aria-label^="Bytt til norsk"]').click();
    await waitFor(page, async () => ((await text(page, HINT)).startsWith(NB.cursorsHint) ? true : null), 10000);
    await checkLine(page, NB);
  } finally {
    await closeArea('statusnb', context, page);
  }
}

const EN = {
  tag: '',
  cursorsHint: 'Cursors and selection (V / 1): drag A or B to measure',
  zoomHint: 'Box zoom (Z / 2): drag a box to zoom · Middle-drag: Pan in X and Y',
  saving: 'Saving…',
  saved: 'Saved',
  points: /^[\d,.   ]+ pts$/,
  calc: 'Calculator',
  stats: 'Statistics & fit',
};
const NB = {
  tag: 'nb: ',
  cursorsHint: 'Markører og utvalg (V / 1): dra A eller B for å måle',
  zoomHint: 'Rammezoom (Z / 2): dra en ramme for å zoome · Middle-drag: Panorer i X og Y',
  saving: 'Lagrer…',
  saved: 'Lagret',
  points: /^[\d,.   ]+ pkt$/,
  calc: 'Kalkulator',
  stats: 'Statistikk og tilpasning',
};
