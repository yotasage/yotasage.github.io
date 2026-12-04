// T3 on the plotter (research.md §6): two captures of the same signal (t3-capture-a/b.csv), aligned on the rising
// edge, their difference shown. Today there is no alignment (N4): the nearest a person can do is read the delay
// between the two with the Analysis card's "Delay ref (t_pd)" (both captures are listed as "v [V]", in file order),
// type it into the Calculator as `c1 - delay(c2, -<delay>)` (until B1 the signal chips inserted "v [V]", which the
// formula reader refused; since B1 they insert "v [V]" quoted, at the caret; the session still types the formula
// so the counts stay comparable with S2b), and type it again into the right Inspector's
// Deskew field of capture B so the two are drawn on top of each other. Returns the actions, the work, the delay read
// and the difference trace's RMS from the Statistics tab (read for the check only, not counted).

import { join } from 'node:path';
import { openArea, readState, waitFor } from '../ui-lib.mjs';
import { BENCH, T3 } from './data.mjs';
import { TILE_HAS_VALUE, card, newSession, openThroughDialog, parseSi, tileText } from './session.mjs';

export async function plotterT3(browser, base) {
  const { context, page } = await openArea(browser, base, 'bench:T3');
  const s = newSession(page);
  const tw = performance.now();
  try {
    await openThroughDialog(s, T3.files.map((f) => join(BENCH, f)), 'open both captures and draw them');
    const c = card(page);
    await c.scrollIntoViewIfNeeded();
    s.act('scroll', 'down to the Analysis card');
    const [active, ref] = [c.locator('select').nth(0), c.locator('select').nth(1)];
    const ids = await active.evaluate((el) => [...el.options].map((o) => o.value));
    s.act('click', 'Active trace list'); s.act('click', 'the second "v [V]" (capture B)');
    await active.selectOption(ids[1]);
    s.act('click', 'Delay ref list'); s.act('click', 'the first "v [V]" (capture A)');
    await s.timed('delay between the captures', () => ref.selectOption(ids[0]), TILE_HAS_VALUE, 'Delay t_pd (rise)');
    const delayText = await tileText(page, 'Delay t_pd (rise)');
    const delay = parseSi(delayText);
    const typed = String(Number((-delay).toPrecision(4)));

    await page.getByRole('tab', { name: 'Calculator' }).click();
    s.act('click', 'Calculator tab');
    const expr = c.locator('input[placeholder^="e.g. V(outp)"]');
    await expr.click();
    s.act('click', 'formula field');
    const formula = `c1 - delay(c2, ${typed})`;
    await expr.fill(formula);
    s.act('type', `"${formula}" (${formula.length} characters)`);
    s.act('click', 'Plot derived trace');
    await s.timed('difference trace', () => c.getByRole('button', { name: 'Plot derived trace' }).click(),
      // Done when the card lists the new derived trace ("<label> = <formula>"), or shows the formula's error.
      (f) => [...document.querySelectorAll('section button')].some((b) => b.textContent.includes(`= ${f}`))
        || /Unknown signal|Unexpected|requires/.test(document.querySelector('section')?.innerText ?? ''), formula);
    const calcError = await c.evaluate((el) => el.innerText.match(/(Unknown signal|Unexpected|requires)[^\n]*/)?.[0] ?? null);
    if (calcError) throw new Error(`the Calculator refused "${formula}": ${calcError}`);

    await page.click('[data-testid=sidebar-tab-traces]');
    s.act('click', 'Traces tab');
    const rows = page.locator('[data-testid=plotter-traces-sidebar] [class*=traceLabel]');
    await rows.nth(1).click();
    s.act('click', 'capture B in the trace list');
    const deskew = page.locator('[data-testid=plotter-inspector-xoffset]');
    await deskew.scrollIntoViewIfNeeded();
    await deskew.click();
    s.act('click', 'Deskew field in the right Inspector');
    const before = await readState(page);
    await s.timed('deskew capture B', async () => { await deskew.fill(typed); await deskew.press('Enter'); }, () => true);
    s.act('type', `"${typed}" + Enter`);
    const t0 = performance.now();
    const moved = await waitFor(page, async () => (await readState(page))?.traces?.some((t) => Math.abs((t.xOffset ?? 0) - Number(typed)) < 1e-12 && t.savedAt !== before?.savedAt), 5000);
    s.work[s.work.length - 1].ms += moved ? 0 : performance.now() - t0; // the autosave's 800 ms debounce is not page work

    // For the check only (not counted): the difference trace's RMS from the Statistics tab.
    const st = await readState(page);
    const diffId = st.traces.find((t) => t.expression)?.id;
    await page.getByRole('tab', { name: 'Statistics & fit' }).click();
    if (diffId) await c.locator('select').first().selectOption(diffId).catch(() => {});
    await page.waitForFunction(TILE_HAS_VALUE, 'RMS', { timeout: 10000 }).catch(() => {});
    const rms = parseSi(await tileText(page, 'RMS'));
    const traces = st.traces.map((t) => ({ label: t.label, xOffset: t.xOffset ?? 0, expression: t.expression ?? null }));
    return { s, wallMs: performance.now() - tw, delayText, delay, typed, formula, rms, traces, deskewed: !!moved };
  } finally {
    await context.close().catch(() => {});
  }
}
