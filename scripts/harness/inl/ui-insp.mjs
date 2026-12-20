// Step W4b-1 of docs/inl-dnl/milestones-5.md (D61): the Inspector is the right panel's second tab (`inl-results`, tabs
// `inl-right-tab-results|inspector`; on a phone the bottom bar's `inl-sheet-right` and `inl-sheet-inspector` open the
// right sheet at a tab). Its first sections are the opened target's: a log's Data, Test and Links (a press on the log's
// name), the pair's Pair (a press on `inl-pair-open`); Steps, Levels and codes, Linearity, Drift and Advanced are always
// there. The areas reach the Inspector and its sections through these helpers.

// W4b-2 (BL466): the sections are the plotter's `Section`: `inl-inspector-section-<id>`, its head button
// `inl-inspector-toggle-<id>` with `aria-expanded` (a closed section's body is not in the DOM).

const LOG_SECTIONS = new Set(['data', 'test', 'links']);

/** The selector of the Inspector's section `id`, and of its head button. */
export const sectionSel = (id) => `[data-testid=inl-inspector] [data-testid=inl-inspector-section-${id}]`;
export const toggleSel = (id) => `[data-testid=inl-inspector] [data-testid=inl-inspector-toggle-${id}]`;

/** In the page: opens every closed section of the Inspector (a click on each closed head). */
export const openAllInPage = () => document.querySelectorAll('[data-testid=inl-inspector] [data-testid^=inl-inspector-toggle-][aria-expanded=false]').forEach((b) => b.click());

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
    await dataTab(page);
    return;
  }
  const shown = await page.evaluate(() => document.querySelector('[data-testid=inl-left]')?.hasAttribute('data-shown') ?? false);
  if (!shown) await page.click('[data-testid=inl-toggle-left]');
  await dataTab(page);
}

/** W5a: the left panel's Data tab chosen (the logs are in it). */
async function dataTab(page) {
  await page.evaluate(() => {
    const t = document.querySelector('[data-testid=inl-left-tab-data]');
    if (t && t.getAttribute('aria-selected') !== 'true') t.click();
  });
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
  const sel = sectionSel(id);
  await showInspector(page);
  await page.waitForSelector('[data-testid=inl-inspector]', { state: 'attached', timeout: 8000 }).catch(() => {});
  if (!(await page.locator(sel).count()) && (LOG_SECTIONS.has(id) || id === 'pair')) {
    await openTarget(page, id === 'pair' ? 'pair' : 'log');
    await page.waitForSelector(sel, { state: 'attached', timeout: 8000 });
  }
  await showInspector(page);
  // W4d: a target just opened may still open its own first section (the pair's Pair) after the head was read, and a
  // click then would close it again: read, click, and check that it stayed open, up to three times.
  for (let k = 0; k < 3; k++) {
    if ((await page.getAttribute(toggleSel(id), 'aria-expanded')) !== 'true') await page.click(toggleSel(id));
    const open = await page.waitForFunction((s) => document.querySelector(s)?.getAttribute('aria-expanded') === 'true', toggleSel(id), { timeout: 1500 }).then(() => true, () => false);
    if (open) {
      await page.waitForTimeout(k === 0 ? 0 : 100);
      if ((await page.getAttribute(toggleSel(id), 'aria-expanded')) === 'true') return;
    }
  }
}

/** Every section open in the page (a log opened first, so its own sections are there too). */
export async function openAllSections(page) {
  if ((await page.evaluate(() => document.querySelector('[data-testid=inl-inspector]')?.dataset.target)) !== 'log') await openTarget(page, 'log');
  await showInspector(page);
  await page.waitForSelector('[data-testid=inl-inspector]', { state: 'attached', timeout: 8000 }).catch(() => {});
  await page.evaluate(openAllInPage);
}

// W4d (BL468): the Inspector's choices are the plotter's PlSelect (components/Plotter/PlSelect.tsx): a role=combobox
// button with the test id and `data-value`, its text the chosen option's; a press opens a listbox `<testid>-list` of
// role=option rows with `data-value`. The areas choose through pickChoice and read through choiceValue/choiceText.

/**
 * Chooses `value` in the PlSelect `testId` under `scope` (a page or a locator): opens its list and clicks the option,
 * as a visitor does (nothing when it is already chosen). Throws when the option is not there (the list closed again).
 * Returns the chosen value read back from the button.
 */
export async function pickChoice(scope, testId, value, { timeout = 5000 } = {}) {
  const page = typeof scope.page === 'function' ? scope.page() : scope;
  const btn = scope.locator(`[data-testid=${testId}]`).first();
  await btn.scrollIntoViewIfNeeded({ timeout: Math.max(timeout, 8000) });
  const want = String(value);
  if ((await btn.getAttribute('data-value')) === want) return want;
  if ((await btn.getAttribute('aria-expanded')) !== 'true') await btn.click({ timeout });
  const opt = page.locator(`[data-testid=${testId}-list] [role=option][data-value=${JSON.stringify(want)}]`);
  try {
    await opt.click({ timeout });
  } catch (e) {
    if ((await btn.getAttribute('aria-expanded').catch(() => null)) === 'true') await btn.press('Escape').catch(() => {});
    throw e;
  }
  await page.waitForFunction(([id, v]) => document.querySelector(`[data-testid=${id}]`)?.dataset.value === v, [testId, want], { timeout }).catch(() => {});
  return btn.getAttribute('data-value');
}

/**
 * K13b (BL469): the options of the PlSelect `testId` under `scope` as `{ value, text }`, read as a visitor sees them:
 * its list opened, read and closed again with Escape (left open when it was). [] when the select does not show within
 * `timeout` (a source switch with one source).
 */
export async function choiceOptions(scope, testId, { timeout = 8000 } = {}) {
  const page = typeof scope.page === 'function' ? scope.page() : scope;
  const btn = scope.locator(`[data-testid=${testId}]`).first();
  if (!(await btn.waitFor({ state: 'visible', timeout }).then(() => true, () => false))) return [];
  const was = (await btn.getAttribute('aria-expanded')) === 'true';
  if (!was) await btn.click({ timeout });
  const opts = page.locator(`[data-testid=${testId}-list] [role=option]`);
  await opts.first().waitFor({ timeout }).catch(() => {});
  const out = await opts.evaluateAll((os) => os.map((o) => ({ value: o.dataset.value ?? '', text: o.textContent ?? '' })));
  if (!was) await btn.press('Escape').catch(() => {});
  return out;
}

/** In the page: the ids of the ADC logs in the toolbar's source switch (its wrapper's `data-adc`; [] without one). */
export const adcSourceIds = () => (document.querySelector('[data-testid=inl-source-switch]')?.dataset.adc ?? '').split(' ').filter(Boolean);

/** K13b (BL469): the toolbar's source switch's options, `adc` true on an ADC log's (`choiceOptions`). */
export async function sourceOptions(page, opts) {
  const adc = new Set(await page.evaluate(adcSourceIds));
  return (await choiceOptions(page, 'inl-chart-source', opts)).map((o) => ({ ...o, adc: adc.has(o.value) }));
}

/** K13b (BL469): the first ADC log's id in the source switch once one is there (null after `timeout`). */
export const firstAdcSource = (page, timeout = 90000) =>
  page.waitForFunction(() => (document.querySelector('[data-testid=inl-source-switch]')?.dataset.adc ?? '').split(' ').filter(Boolean)[0] ?? null, null, { timeout }).then((x) => x.jsonValue(), () => null);

/** In the page: the chosen value and text of the PlSelect `testId` (null when it is not there). */
export const choiceValue = (testId) => document.querySelector(`[data-testid=${testId}]`)?.dataset.value ?? null;
export const choiceText = (testId) => document.querySelector(`[data-testid=${testId}]`)?.textContent ?? null;

/**
 * W5b (D60): the left panel's Traces tab, opened by the toolbar's Traces button (`inl-chart-traces`; a phone's Data
 * sheet at Traces), its list `inl-traces-list` waited for (the part `traces`). Returns whether the list showed.
 */
export async function openTraces(page, ms = 8000) {
  await page.click('[data-testid=inl-chart-traces]');
  return page.locator('[data-testid=inl-left-panel-traces] [data-testid=inl-traces-list]').waitFor({ state: 'visible', timeout: ms }).then(() => true, () => false);
}
