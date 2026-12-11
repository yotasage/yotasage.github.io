// V0's rows (the owner's R23: the right sidebar's toggle at the toolbar's right end, as in the plotter and the INL & DNL
// analyser; docs/serial-monitor/notes-V0.md): area `loggers` (the toggle is the toolbar's last control, disabled with
// nothing to show; it hides and shows the sidebar from the Port, Logger and Tile tabs and its pressed state follows;
// no hide button in an Inspector head and no rail, so a hidden sidebar takes no room; a tile or a logger opened while
// it is hidden shows it; Tab reaches it after Save ▾ and Space presses it; a reload keeps it hidden; 900 px overlays)
// and `phone` (390 px: no toolbar toggle, the bottom bar still opens the Inspector's sheet).

import { record } from './lib.mjs';
import { mirrorOf, openArea, shot, waitFor } from './ui-lib.mjs';

const LAB = 'dev-lab-board';
const TOGGLE = '[data-testid=serial-toggle-right]';
const TILE = '[data-testid=serial-tile][data-kind=value]';

async function shut(context) {
  await context.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => undefined);
  await context.close();
}

async function openLab(page) {
  await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
  await page.click('[data-device=lab-board]');
  await waitFor(page, async () => (await mirrorOf(page, LAB))?.state === 'open', 8000);
  await waitFor(page, async () => ((await mirrorOf(page, LAB))?.size ?? 0) > 5, 8000);
}

/** The toggle, the right pane and what it takes from the row. */
const stateOf = (page) => page.evaluate(() => {
  const b = document.querySelector('[data-testid=serial-toggle-right]');
  const pane = document.getElementById('serial-right-pane');
  const shell = document.querySelector('[data-testid=serial-shell]');
  // the stage: the main row's child that is neither side pane nor a splitter
  const stage = pane ? [...pane.parentElement.children].find((c) => c.id !== 'serial-left-pane' && c !== pane && c.getAttribute('role') !== 'separator') : null;
  const parts = ['serial-inspector', 'serial-logger-editor', 'serial-tile-inspector', 'serial-rules', 'serial-macro-editor'];
  const tab = [...(pane?.querySelectorAll('[role=tab]') ?? [])].find((e) => e.getAttribute('aria-selected') === 'true');
  const pr = pane?.getBoundingClientRect();
  return {
    toggle: !!b,
    seen: !!b && b.getClientRects().length > 0,
    pressed: b?.getAttribute('aria-pressed') ?? null,
    disabled: !!b?.disabled,
    controls: b?.getAttribute('aria-controls') ?? null,
    label: b?.getAttribute('aria-label') ?? null,
    hidden: !pane || pane.hidden || !pr || pr.width < 2,
    open: shell?.hasAttribute('data-right-open') ?? false,
    tab: tab?.dataset.testid?.replace('serial-rt-', '') ?? null,
    part: parts.find((p) => !!pane?.querySelector(`[data-testid=${p}]`)) ?? null,
    paneLeft: pr ? Math.round(pr.left) : null,
    paneRight: pr ? Math.round(pr.right) : null,
    stageRight: stage ? Math.round(stage.getBoundingClientRect().right) : null,
    width: window.innerWidth,
    old: document.querySelectorAll('[data-testid=serial-insp-hide], [data-testid=serial-insp-show]').length,
    kept: (() => { try { return JSON.parse(localStorage.getItem('serial.layout') ?? '{}').rightOpen ?? null; } catch { return null; } })(),
  };
});
const until = (page, fn, ms = 4000) => waitFor(page, async () => { const x = await stateOf(page); return fn(x) ? x : false; }, ms);
const brief = (x) => (x ? `pressed ${x.pressed}, ${x.hidden ? 'hidden' : `shows ${x.tab}/${x.part}`}, stage → ${x.stageRight}/${x.width}, old ${x.old}` : 'not reached');
const shows = (tab, part) => (x) => x.pressed === 'true' && !x.hidden && x.open && x.tab === tab && x.part === part;
const gone = (x) => x.pressed === 'false' && x.hidden && !x.open && x.old === 0 && x.stageRight !== null && x.stageRight >= x.width - 1;

/** Area `loggers`: the toggle from every tab, its pressed state, no rail, the openers, Tab and Space, a reload, 900 px. */
export async function v0Loggers(browser, base, bundle) {
  const G = 'loggers';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', examples: true });
  try {
    // 1. Before anything has a tab: the toggle is there, the toolbar's last control at its right end, disabled
    const end = await page.evaluate(() => {
      const bar = document.querySelector('[data-testid=serial-toolbar]');
      const ctrls = [...bar.querySelectorAll('button')].filter((e) => e.getClientRects().length > 0);
      const last = ctrls[ctrls.length - 1];
      const br = bar.getBoundingClientRect();
      const lr = last?.getBoundingClientRect();
      return { last: last?.dataset.testid ?? null, gap: lr ? Math.round(br.right - lr.right) : null };
    });
    const s0 = await stateOf(page);
    record(G, 'V0: the right sidebar toggle is the toolbar\'s last control at its right end, aria-controls the right pane, disabled and not pressed while no tab has anything to show',
      end.last === 'serial-toggle-right' && end.gap !== null && end.gap <= 12 && s0.disabled && s0.pressed === 'false' && s0.controls === 'serial-right-pane' && s0.old === 0,
      `last ${end.last}, ${end.gap} px from the end; ${JSON.stringify({ disabled: s0.disabled, pressed: s0.pressed, controls: s0.controls, old: s0.old })}`);

    // 2. The toggle from the Port, Logger and Tile tabs: hides (no rail, the terminal to the row's end), shows the same tab
    await openLab(page);
    // an example opened from the start screen leaves a hidden sidebar hidden (as before V0); the toggle is enabled now
    const ready = await until(page, (x) => !x.disabled, 6000);
    if (ready && ready.pressed !== 'true') await page.click(TOGGLE);
    const port = await until(page, shows('port', 'serial-inspector'));
    const portSays = `${ready ? 'enabled' : 'still disabled'}, then ${brief(port || (await stateOf(page)))}`;
    await page.locator('[data-testid=serial-logger-edit]').first().click();
    await until(page, shows('logger', 'serial-logger-editor'));
    await page.waitForSelector(TILE, { timeout: 10000 });
    await page.click(TILE);
    await until(page, shows('tile', 'serial-tile-inspector'));
    const parts = { port: 'serial-inspector', logger: 'serial-logger-editor', tile: 'serial-tile-inspector' };
    const per = [];
    for (const [tab, part] of Object.entries(parts)) {
      await page.click(`[data-testid=serial-rt-${tab}]`);
      const a = await until(page, shows(tab, part));
      const labelOn = a?.label;
      await page.click(TOGGLE);
      const h = await until(page, gone);
      const labelOff = h?.label;
      await page.click(TOGGLE);
      const b = await until(page, shows(tab, part));
      per.push({ tab, ok: !!a && !!h && !!b && labelOn === 'Hide the Inspector' && labelOff === 'Show the Inspector', h: brief(h || (await stateOf(page))) });
    }
    await shot(page, 'v0-toggle-1440');
    record(G, 'V0: from the Port, Logger and Tile tabs the toggle hides the sidebar (no hide button, no rail: the terminal reaches the row\'s end) and shows it again on the same tab; pressed and its words follow',
      !!port && per.every((x) => x.ok), `on open: ${portSays}; ${per.map((x) => `${x.tab} ${x.ok ? 'ok' : `failed (${x.h})`}`).join('; ')}`);

    // 3. Hidden, a tile click or a logger opened from the Loggers list shows it (as before V0)
    await page.click(TOGGLE);
    await until(page, gone);
    await page.click(TILE);
    const byTile = await until(page, shows('tile', 'serial-tile-inspector'));
    await page.click(TOGGLE);
    await until(page, gone);
    await page.locator('[data-testid=serial-logger-edit]').first().click();
    const byLogger = await until(page, shows('logger', 'serial-logger-editor'));
    record(G, 'V0: with the sidebar hidden, a tile click shows it on Tile and a logger\'s Edit on Logger, the toggle pressed again',
      !!byTile && !!byLogger, `tile ${brief(byTile || (await stateOf(page)))}; logger ${brief(byLogger)}`);

    // 4. Keyboard: Tab goes from Save ▾ to the toggle; Space presses it
    await page.focus('[data-testid=serial-save-menu]');
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => document.activeElement?.dataset?.testid ?? null);
    await page.keyboard.press('Space');
    const k1 = await until(page, gone, 2000);
    await page.keyboard.press('Space');
    const k2 = await until(page, (x) => x.pressed === 'true' && !x.hidden, 2000);
    record(G, 'V0: Tab reaches the toggle after Save ▾ (a toolbar button as the others) and Space hides and shows the sidebar',
      focus === 'serial-toggle-right' && !!k1 && !!k2, `focus ${focus}; hide ${!!k1}; show ${!!k2}`);

    // 5. A reload keeps the hidden state (serial.layout): Colours comes back as its tab without showing the sidebar
    await page.click('[data-testid=serial-tb-colours]');
    await until(page, shows('colours', 'serial-rules'));
    await page.click(TOGGLE);
    const kept = await until(page, (x) => gone(x) && x.kept === false);
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('[data-testid=serial-shell]', { timeout: 30000 });
    const after = await until(page, (x) => !x.disabled && x.pressed === 'false' && x.hidden && !x.open, 6000);
    await page.click(TOGGLE).catch(() => undefined);
    const back = await until(page, shows('colours', 'serial-rules'));
    record(G, 'V0: the hidden state is kept in serial.layout across a reload (the kept Colours tab waits behind the toggle), and the toggle shows it',
      !!kept && !!after && !!back, `kept ${kept ? kept.kept : 'no'}; after reload ${brief(after || (await stateOf(page)))}; shown ${!!back}`);

    // 6. 900 px (the overlay): hidden it takes no room; shown it lays over the terminal from the right edge
    await page.setViewportSize({ width: 900, height: 800 });
    await page.waitForTimeout(400);
    const n0 = await until(page, gone);
    await page.click(TOGGLE);
    const n1 = await until(page, (x) => x.pressed === 'true' && !x.hidden && x.paneRight !== null && Math.abs(x.paneRight - x.width) <= 1 && x.stageRight >= x.width - 1);
    await shot(page, 'v0-toggle-900');
    await page.click(TOGGLE);
    const n2 = await until(page, gone);
    record(G, 'V0: at 900 px the hidden sidebar takes no room and the toggle lays it over the terminal at the right edge, then hides it',
      !!n0 && !!n1 && !!n2, `hidden ${brief(n0 || (await stateOf(page)))}; shown ${n1 ? `${n1.paneLeft}–${n1.paneRight}` : 'no'}; hidden again ${!!n2}`);
  } finally {
    await shut(context);
  }
}

/** Area `phone`: 390 px keeps the bottom bar's Inspector sheet; the toolbar has no right toggle there. */
export async function v0Phone(browser, base, bundle) {
  const G = 'phone';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', viewport: { width: 390, height: 844 } });
  try {
    await openLab(page);
    const s0 = await stateOf(page);
    await page.click('[data-testid=serial-nav-inspector]');
    const sheet = await waitFor(page, async () => (await page.getAttribute('[data-testid=serial-shell]', 'data-sheet')) === 'right', 4000);
    const s1 = await until(page, (x) => !x.hidden && x.part === 'serial-inspector');
    await page.click('[data-testid=serial-sheet-close-right]');
    const closed = await waitFor(page, async () => !(await page.getAttribute('[data-testid=serial-shell]', 'data-sheet')), 3000);
    record(G, 'V0: 390 px: no right toggle in the toolbar (the bottom bar\'s Inspector is its place); the bottom bar opens the Inspector\'s sheet on Port and its × closes it; no hide or show button',
      !s0.toggle && !!sheet && !!s1 && !!closed && s1.old === 0, `toggle ${s0.toggle}; sheet ${!!sheet}; part ${s1 ? s1.part : JSON.stringify(await stateOf(page))}; closed ${!!closed}`);
  } finally {
    await shut(context);
  }
}
