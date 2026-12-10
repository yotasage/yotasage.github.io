// Step W4b-1 of docs/inl-dnl/milestones-5.md (D61): the Inspector is the right panel's second tab (`inl-results`, tabs
// `inl-right-tab-results|inspector`; on a phone the bottom bar's `inl-sheet-right` and `inl-sheet-inspector` open the
// right sheet at a tab). Its first sections are the opened target's: a log's Data, Test and Links (a press on the log's
// name), the pair's Pair (a press on `inl-pair-open`); Steps, Levels and codes, Linearity, Drift and Advanced are always
// there. The areas reach the Inspector and its sections through these helpers.

const LOG_SECTIONS = new Set(['data', 'test', 'links']);

const modeOf = (page) => page.evaluate(() => document.querySelector('[data-testid=inl-shell]')?.dataset.mode ?? 'wide');

/** The right panel (a phone's right sheet) shown at `tab` ('results' or 'inspector'). */
export async function showRight(page, tab) {
  if ((await modeOf(page)) === 'phone') {
    const id = tab === 'results' ? 'inl-sheet-right' : 'inl-sheet-inspector';
    if ((await page.getAttribute(`[data-testid=${id}]`, 'aria-expanded')) !== 'true') await page.evaluate((q) => document.querySelector(q).click(), `[data-testid=${id}]`);
    return;
  }
  const shown = await page.evaluate(() => document.querySelector('[data-testid=inl-results]')?.hasAttribute('data-shown') ?? false);
  if (!shown) await page.click('[data-testid=inl-toggle-right]');
  if ((await page.getAttribute(`[data-testid=inl-right-tab-${tab}]`, 'aria-selected')) !== 'true') await page.click(`[data-testid=inl-right-tab-${tab}]`);
}

export const showInspector = (page) => showRight(page, 'inspector');
export const showResults = (page) => showRight(page, 'results');

/** The Logs (left) panel shown, as a phone's Data sheet or an overlay below 1280 px. */
export async function showLogs(page) {
  const mode = await modeOf(page);
  if (mode === 'phone') {
    if ((await page.getAttribute('[data-testid=inl-sheet-left]', 'aria-expanded')) !== 'true') await page.evaluate(() => document.querySelector('[data-testid=inl-sheet-left]').click());
    return;
  }
  const shown = await page.evaluate(() => document.querySelector('[data-testid=inl-left]')?.hasAttribute('data-shown') ?? false);
  if (!shown) await page.click('[data-testid=inl-toggle-left]');
}

/** Opens a target in the Inspector: 'log' (the selected log, else the first) by its name, 'pair' by the pair's box. */
export async function openTarget(page, kind) {
  await showLogs(page);
  if (kind === 'pair') await page.click('[data-testid=inl-pair-open]');
  else {
    const sel = (await page.locator('[data-testid=inl-log][aria-current=true] [data-testid=inl-log-name]').count())
      ? '[data-testid=inl-log][aria-current=true] [data-testid=inl-log-name]'
      : '[data-testid=inl-log-name]';
    await page.locator(sel).first().click();
  }
  await page.waitForFunction((k) => document.querySelector('[data-testid=inl-inspector]')?.dataset.target === k, kind, { timeout: 8000 }).catch(() => {});
}

/** The Inspector shown and its section `id` open (a log's or the pair's opened first when the section is theirs). */
export async function openSection(page, id) {
  const sel = `[data-testid=inl-inspector] [data-section=${id}]`;
  if (!(await page.locator(sel).count()) && (LOG_SECTIONS.has(id) || id === 'pair')) {
    await openTarget(page, id === 'pair' ? 'pair' : 'log');
    await page.waitForSelector(sel, { state: 'attached', timeout: 8000 });
  }
  await showInspector(page);
  if (!(await page.evaluate((s) => document.querySelector(s)?.open ?? false, sel))) await page.click(`${sel} > summary`);
}

/** Every section open in the page (a log opened first, so its own sections are there too). */
export async function openAllSections(page) {
  if ((await page.evaluate(() => document.querySelector('[data-testid=inl-inspector]')?.dataset.target)) !== 'log') await openTarget(page, 'log');
  await showInspector(page);
  await page.evaluate(() => document.querySelectorAll('[data-testid=inl-inspector] details').forEach((d) => (d.open = true)));
}
