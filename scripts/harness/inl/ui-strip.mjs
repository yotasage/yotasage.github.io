// V1b: the stage's tab strip for the areas. The primary tabs (and the extra chart chosen last) are tabs in the strip;
// the other extras are items of More ▾ (`inl-chart-more`, offered kinds in `inl-chart-more-wrap`'s data-kinds); the
// chart's check boxes are in Show ▾ (`inl-chart-show`, a dialog that exists only while open).

/** In the page: whether the chart `k` can be reached from the strip (a tab, or offered by More ▾). */
export const offeredIn = (k) =>
  !!document.querySelector(`[data-testid=inl-charts] [role=tablist] [data-testid=inl-chart-tab-${k}]`) ||
  (document.querySelector('[data-testid=inl-chart-more-wrap]')?.dataset.kinds ?? '').split(' ').includes(k);

/** Whether the chart `k` is offered (a tab or a More ▾ item). */
export const offered = (page, k) => page.evaluate(offeredIn, k);

/** Every chart kind the strip offers: its tabs (without Sweep) and More ▾'s items. */
export const stripKinds = (page) =>
  page.evaluate(() => [
    ...[...document.querySelectorAll('[data-testid=inl-charts] [role=tablist] [data-testid^=inl-chart-tab-]')].map((b) => b.dataset.testid.slice('inl-chart-tab-'.length)),
    ...(document.querySelector('[data-testid=inl-chart-more-wrap]')?.dataset.kinds ?? '').split(' ').filter(Boolean),
  ].filter((k, i, a) => k !== 'sweep' && a.indexOf(k) === i));

/** Opens the chart `k`: its tab when the strip shows one, else through More ▾. False when it is not offered. */
export async function chartTab(page, k) {
  const tab = page.locator(`[data-testid=inl-charts] [role=tablist] [data-testid=inl-chart-tab-${k}]`);
  if (await tab.count()) {
    await tab.click();
    return true;
  }
  if (!(await offered(page, k))) return false;
  const item = page.locator(`[data-testid=inl-chart-more-pop] [data-testid=inl-chart-tab-${k}]`);
  if (!(await item.count())) await page.click('[data-testid=inl-chart-more]');
  await item.click({ timeout: 5000 });
  return true;
}

/** Sets the Show ▾ check box `inl-chart-<id>` (`on` true or false; toggles when left out), then closes Show ▾. */
export async function chartShow(page, id, on) {
  const sel = `[data-testid=inl-chart-show-pop] [data-testid=inl-chart-${id}]`;
  if (!(await page.locator(sel).count())) await page.click('[data-testid=inl-chart-show]');
  const el = page.locator(sel);
  await el.waitFor({ timeout: 5000 });
  if (on === undefined) await el.click();
  else if (on) await el.check();
  else await el.uncheck();
  if (await page.locator('[data-testid=inl-chart-show-pop]').count()) await page.click('[data-testid=inl-chart-show]');
}

/** Whether Show ▾ offers the check box `inl-chart-<id>` for the chart shown (opens and closes it to look). */
export async function showHas(page, id) {
  if (!(await page.locator('[data-testid=inl-chart-show]').count())) return false;
  const open = await page.locator('[data-testid=inl-chart-show-pop]').count();
  if (!open) await page.click('[data-testid=inl-chart-show]');
  const has = (await page.locator(`[data-testid=inl-chart-show-pop] [data-testid=inl-chart-${id}]`).count()) > 0;
  if (!open) await page.click('[data-testid=inl-chart-show]');
  return has;
}

/** Waits until the chart `k` is offered (`present`) or not; false at the time limit. */
export async function untilOffered(page, k, present, ms = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if ((await offered(page, k)) === present) return true;
    await page.waitForTimeout(80);
  }
  return false;
}
