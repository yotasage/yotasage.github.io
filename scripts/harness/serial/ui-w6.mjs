// W6's rows (feedback-3.md R42; D700–D706; docs/serial-monitor/notes-W6.md): the title bar's Start is gone; the
// terminal's head ends in an × that closes the terminal view to the start page, while the ports and loggers run on.
// Area `start` (1440 px): no Start, the × at the head's right end with a port open (none before), the start page with
// the lab board still streaming (its line count grows meanwhile, its loggers as they were), the focus on "Back to the
// terminal"; the terminal back with its lines by Back, by Escape, by the Monitor tab (pressed while chosen) and by a
// port's row; another example opened from the start page. Area `phone` (390 px): the same in the width, back by the
// Monitor tab. One screenshot each of the terminal with its × and of the start page reached by it, per width.

import { record } from './lib.mjs';
import { drawnRows, mirrorOf, openArea, shot, waitFor } from './ui-lib.mjs';

const LAB = 'dev-lab-board';
const T1 = /T1 \d+\.\d+ C/;

async function shut(context) {
  await context.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => undefined);
  await context.close();
}

const startShown = (page) => page.evaluate(() => {
  const el = document.querySelector('[data-testid=serial-start]');
  return !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
});
const sizeOf = async (page) => (await mirrorOf(page, LAB))?.size ?? 0;
/** The loggers' states (the harness has no folder, so the lab board's logger waits as it would without one). */
const logStates = (page) => page.evaluate(() => Object.values(window.__serialLoggers?.infos() ?? {}).map((i) => i.state).join(','));
const focusId = (page) => page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName ?? null);
const backWithLines = (page) => waitFor(page, async () => !(await startShown(page)) && (await drawnRows(page)).filter((r) => T1.test(r.text)).length >= 2, 4000);

async function openLab(page) {
  await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
  await page.click('[data-device=lab-board]');
  await waitFor(page, async () => (await mirrorOf(page, LAB))?.state === 'open', 8000);
  await waitFor(page, async () => (await drawnRows(page)).filter((r) => T1.test(r.text)).length >= 2, 10000);
}

/** The × and the head: where they sit, their words, and that the × lies outside the tabs' sideways scroll. */
const headOf = (page) => page.evaluate(() => {
  const head = document.querySelector('[data-testid=serial-term-head]');
  const x = document.querySelector('[data-testid=serial-term-close]');
  const tabs = document.querySelector('[data-testid=serial-tabs]');
  if (!head || !x) return null;
  const hb = head.getBoundingClientRect(), xb = x.getBoundingClientRect();
  return {
    label: x.getAttribute('aria-label'), title: x.getAttribute('title') ?? '',
    atEnd: Math.abs(hb.right - xb.right) <= 1, inTabs: !!tabs?.contains(x), tabs: tabs?.querySelectorAll('[role=tab]').length ?? 0,
    left: Math.round(xb.left), right: Math.round(xb.right), w: Math.round(xb.width), h: Math.round(xb.height),
  };
});

/** Area `start` (1440 px). */
export async function w6Start(browser, base, bundle) {
  const G = 'start';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
  try {
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    const xNone = await page.locator('[data-testid=serial-term-close]').count();
    await openLab(page);
    const startBtn = await page.locator('[data-testid=serial-start-button]').count();
    const titleWords = (await page.textContent('[data-testid=serial-title-bar]')) ?? '';
    const h = await headOf(page);
    await shot(page, 'w6-terminal-1440');
    record(G, 'W6: no Start in the title bar; with a port open the terminal\'s head ends in an × "Close the terminal" outside the tabs (none before a port)',
      startBtn === 0 && !/\bStart\b/.test(titleWords) && xNone === 0 && !!h && h.label === 'Close the terminal' && /start page/.test(h.title) && h.atEnd && !h.inTabs && h.tabs === 1,
      `Start buttons ${startBtn}; × before a port ${xNone}; ${JSON.stringify(h)}`);

    // the × shows the start page; the lab board streams on and its logger writes on meanwhile
    const size0 = await sizeOf(page);
    const logs0 = await logStates(page);
    await page.click('[data-testid=serial-term-close]');
    const opened = await waitFor(page, () => startShown(page), 3000);
    const focus = await focusId(page);
    const grown = await waitFor(page, async () => (await sizeOf(page)) >= size0 + 2, 6000);
    const size1 = await sizeOf(page);
    const logs1 = await logStates(page);
    const state = (await mirrorOf(page, LAB))?.state;
    const backHint = (await page.textContent('[data-testid=serial-start]')) ?? '';
    await shot(page, 'w6-start-1440');
    record(G, 'W6: the × shows the start page with "Back to the terminal" focused; the lab board stays open and streams (its lines grow meanwhile), its loggers as they were',
      !!opened && focus === 'serial-start-close' && !!grown && state === 'open' && /keep running/.test(backHint) && logs1 === logs0,
      `start ${!!opened}, focus ${focus}; lines ${size0} → ${size1}; loggers ${logs0 || 'none'} → ${logs1 || 'none'}; port ${state}`);

    // back by its button: the terminal with its lines, the focus in it
    await page.click('[data-testid=serial-start-close]');
    const back1 = await backWithLines(page);
    await page.waitForTimeout(100);
    const focus1 = await focusId(page);
    const size2 = await sizeOf(page);
    record(G, 'W6: Back to the terminal shows the terminal with its lines (more than before closing), the focus in it',
      !!back1 && focus1 === 'serial-scroller' && size2 > size0, `back ${!!back1}, focus ${focus1}, lines ${size0} → ${size2}`);

    // back by Escape, by the Monitor tab pressed while chosen, by a port's row
    const ways = {};
    await page.click('[data-testid=serial-term-close]');
    await waitFor(page, () => startShown(page), 3000);
    await page.keyboard.press('Escape');
    ways.escape = !!(await backWithLines(page));
    await page.click('[data-testid=serial-term-close]');
    await waitFor(page, () => startShown(page), 3000);
    await page.click('[data-testid=serial-ws-monitor]');
    ways.monitorTab = !!(await backWithLines(page));
    await page.click('[data-testid=serial-term-close]');
    await waitFor(page, () => startShown(page), 3000);
    await page.click('[data-testid=serial-ws-guide]');
    await waitFor(page, async () => (await page.evaluate(() => document.querySelector('[data-testid=serial-shell]')?.dataset.view)) === 'guide', 3000);
    await page.click('[data-testid=serial-ws-monitor]');
    ways.fromGuide = !!(await backWithLines(page));
    await page.click('[data-testid=serial-term-close]');
    await waitFor(page, () => startShown(page), 3000);
    await page.click('[data-testid=serial-port-row]').catch(() => undefined);
    ways.portRow = !!(await backWithLines(page));
    record(G, 'W6: the terminal comes back with its lines by Escape, by the Monitor tab (also from the Guide tab) and by a port\'s row',
      Object.values(ways).length === 4 && Object.values(ways).every(Boolean), JSON.stringify(ways));

    // another example from the start page: the terminal shows it, two tabs, the × still at the head's end
    await page.click('[data-testid=serial-term-close]');
    await waitFor(page, () => startShown(page), 3000);
    await page.click('[data-device=weather-station]');
    const two = await waitFor(page, async () => !(await startShown(page)) && (await page.locator('[data-testid=serial-tab]').count()) === 2, 6000);
    const h2 = await headOf(page);
    const labOpen = (await mirrorOf(page, LAB))?.state === 'open';
    record(G, 'W6: an example opened from the start page shows the terminal (two tabs, the × at the head\'s end), the lab board still open',
      !!two && !!h2 && h2.atEnd && !h2.inTabs && h2.tabs === 2 && labOpen, `${JSON.stringify(h2)}; lab open ${labOpen}`);
  } finally {
    await shut(context);
  }
}

/** Area `phone` (390 px). */
export async function w6Phone(browser, base, bundle) {
  const G = 'phone';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', viewport: { width: 390, height: 844 } });
  try {
    await openLab(page);
    const h = await headOf(page);
    await shot(page, 'w6-terminal-390');
    record(G, 'W6 390 px: the terminal\'s × at the head\'s right end within the width, a touch target of 30 px or more high',
      !!h && h.atEnd && !h.inTabs && h.right <= 390 && h.left >= 0 && h.h >= 30 && h.w >= 30, JSON.stringify(h));

    const size0 = await sizeOf(page);
    await page.click('[data-testid=serial-term-close]');
    const opened = await waitFor(page, () => startShown(page), 3000);
    const grown = await waitFor(page, async () => (await sizeOf(page)) >= size0 + 2, 6000);
    const fit = await page.evaluate(() => {
      const b = document.querySelector('[data-testid=serial-start-close]')?.getBoundingClientRect();
      return { sw: document.documentElement.scrollWidth, back: b ? [Math.round(b.left), Math.round(b.right), Math.round(b.top)] : null };
    });
    await shot(page, 'w6-start-390');
    record(G, 'W6 390 px: the × shows the start page within the width, "Back to the terminal" at its top, the lab board streaming on',
      !!opened && !!grown && fit.sw <= 390 && !!fit.back && fit.back[0] >= 0 && fit.back[1] <= 390, `start ${!!opened}; lines ${size0} → ${await sizeOf(page)}; ${JSON.stringify(fit)}`);

    await page.click('[data-testid=serial-ws-monitor]');
    const back = await backWithLines(page);
    const size2 = await sizeOf(page);
    record(G, 'W6 390 px: the Monitor tab brings the terminal back with its lines', !!back && size2 > size0, `back ${!!back}, lines ${size0} → ${size2}`);
  } finally {
    await shut(context);
  }
}
