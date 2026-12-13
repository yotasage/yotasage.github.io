// U1a's rows (the owner's feedback R13, R17's tabs, R21; docs/serial-monitor/notes-U1a.md), each in the area it
// belongs to and called at the end of that area's run: `start` (the start screen with no port, over an open one by the
// terminal's × since W6, and the Monitor tab from another tab, at 1440 px), `connect` (Ports folded: the lights of all ports and the open count, the fold kept across a
// reload), `loggers` (Loggers folded with the lab board's loggers running: the writing light and the running count,
// kept across a reload), `keys` (the tabs' keys, the tab kept, the Monitor's state kept across a switch, the Monitor's
// keys only on its tab) and `phone` (390 px: the title bar's two rows, the terminal's × with a port open (W6), folds in the sheets, the
// bottom bar from another tab).

import { record } from './lib.mjs';
import { mirrorOf, openArea, shot, waitFor } from './ui-lib.mjs';

const LAB = 'dev-lab-board';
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

const selectedTab = (page) => page.evaluate(() => document.querySelector('[data-testid=serial-ws-tabs] [role=tab][aria-selected=true]')?.dataset.testid ?? null);
const viewOf = (page) => page.evaluate(() => document.querySelector('[data-testid=serial-shell]')?.dataset.view ?? null);
const startShown = (page) => page.evaluate(() => {
  const el = document.querySelector('[data-testid=serial-start]');
  return !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
});

/** Samples `sel`'s data-on every 50 ms for `ms`: how many samples were lit. */
async function litCount(page, sel, ms) {
  return page.evaluate(([s, t]) => new Promise((done) => {
    let lit = 0;
    let n = 0;
    const id = setInterval(() => {
      n++;
      if (document.querySelector(s)?.hasAttribute('data-on')) lit++;
    }, 50);
    setTimeout(() => {
      clearInterval(id);
      done({ lit, n });
    }, t);
  }), [sel, ms]);
}

/** Area `start`: the start screen before a port and over an open one (R13, D354; since W6, R42, D700, the terminal's ×
 * in place of the title bar's Start). */
export async function u1aStart(browser, base, bundle) {
  const G = 'start';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
  try {
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    const startBtn = async () => page.locator('[data-testid=serial-start-button]').count();
    const before = await startBtn();
    const xBefore = await page.locator('[data-testid=serial-term-close]').count();
    await openLab(page);
    const after = await startBtn();
    const xAfter = await page.isVisible('[data-testid=serial-term-close]');
    await page.click('[data-testid=serial-term-close]');
    const opened = await waitFor(page, () => startShown(page), 3000);
    const hasAll = await page.evaluate(() => ['[data-device=lab-board]', '[data-testid=serial-start-open-log]', '[data-testid=serial-start-close]'].every((s) => !!document.querySelector(`[data-testid=serial-start] ${s}`)));
    await page.click('[data-testid=serial-start-close]');
    const closed = await waitFor(page, async () => !(await startShown(page)), 3000);
    const stillOpen = (await mirrorOf(page, LAB))?.state === 'open';
    record(G, '1440 px: no Start in the title bar (W6); the terminal\'s × (only with a port open) opens the start screen (examples, Open a saved log, Back to the terminal), Back closes it, the port stays open',
      before === 0 && after === 0 && xBefore === 0 && xAfter && !!opened && hasAll && !!closed && stillOpen,
      `Start buttons ${before}/${after}; × before a port ${xBefore}, with one ${xAfter}; opens ${!!opened} (examples, open-log and back ${hasAll}); closes ${!!closed}; port open ${stillOpen}`);

    await page.click('[data-testid=serial-term-close]');
    await waitFor(page, () => startShown(page), 3000);
    await page.click('[data-testid=serial-ws-logs]');
    await waitFor(page, async () => (await viewOf(page)) === 'logs', 2000);
    await page.click('[data-testid=serial-ws-monitor]');
    const back = await waitFor(page, async () => (await viewOf(page)) === 'monitor' && !(await startShown(page)), 3000);
    const sel = await selectedTab(page);
    record(G, 'the Monitor tab from the Logs tab, with the terminal closed, goes back to the Monitor with the terminal (W6, D703)', !!back && sel === 'serial-ws-monitor', `view ${await viewOf(page)}, tab ${sel}, start shown ${await startShown(page)}`);
  } finally {
    await shut(context);
  }
}

/** Area `connect`: Ports folded shows RX and TX of all ports and the open count; the fold is kept (R21, D350, D351). */
export async function u1aConnect(browser, base, bundle) {
  const G = 'connect';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
  try {
    await openLab(page);
    await page.click('[data-testid=serial-ports-fold]');
    const folded = await waitFor(page, async () => (await page.getAttribute('[data-testid=serial-ports-fold]', 'aria-expanded')) === 'false' && (await page.locator('[data-testid=serial-port-row]').count()) === 0, 2000);
    const count = (await page.textContent('[data-testid=serial-ports-open-count]').catch(() => '')).trim();
    const rx = await litCount(page, '[data-testid=serial-ports-rx-all]', 3000);
    const head = await page.evaluate(() => {
      const a = document.querySelector('[data-testid=serial-ports]').getBoundingClientRect();
      return Math.round(a.height);
    });
    await shot(page, 'u1a-ports-folded');
    record(G, 'Ports folds to its header: no rows, RX of all ports lit while the lab board sends, "1 open"',
      !!folded && count === '1 open' && rx.lit > 0 && head <= 48, `folded ${!!folded}; "${count}"; RX lit in ${rx.lit} of ${rx.n} samples; section ${head} px high`);
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('[data-testid=serial-shell]', { timeout: 30000 });
    const kept = await waitFor(page, async () => (await page.getAttribute('[data-testid=serial-ports-fold]', 'aria-expanded').catch(() => null)) === 'false', 5000);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('serial.layout') ?? '{}').folded ?? null);
    await page.click('[data-testid=serial-ports-fold]');
    const unfolded = await waitFor(page, async () => (await page.getAttribute('[data-testid=serial-ports-fold]', 'aria-expanded')) === 'true' && (await page.locator('[data-testid=serial-ports-open-count]').count()) === 0, 2000);
    record(G, 'the Ports fold is kept in serial.layout across a reload, and unfolds again', !!kept && stored?.ports === true && !!unfolded, `kept ${!!kept}; stored ${JSON.stringify(stored)}; unfolded ${!!unfolded}`);
  } finally {
    await shut(context);
  }
}

/** Area `loggers`: Loggers folded with the lab board's loggers running: the writing light and the running count. */
export async function u1aLoggers(browser, base, bundle) {
  const G = 'loggers';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', examples: true });
  try {
    await openLab(page);
    const n = await waitFor(page, async () => Number((await page.getAttribute('[data-testid=serial-status-loggers]', 'data-n').catch(() => '0')) ?? 0), 8000);
    await page.click('[data-testid=serial-loggers-fold]');
    const folded = await waitFor(page, async () => (await page.getAttribute('[data-testid=serial-loggers-fold]', 'aria-expanded')) === 'false' && (await page.locator('[data-testid=serial-logger-row]').count()) === 0, 2000);
    const running = (await page.textContent('[data-testid=serial-loggers-running]').catch(() => '')).trim();
    const lit = await litCount(page, '[data-testid=serial-loggers-light]', 4000);
    // U3a (R22): the saved logs left the column for the Logs tab
    const logs = (await page.locator('[data-testid=serial-logs-head], #serial-left-pane [data-testid=serial-log-row]').count()) === 0;
    await shot(page, 'u1a-loggers-folded');
    record(G, 'Loggers folds to its header with the lab board\'s loggers running: the writing light blinks, "N running" as the status line\'s chip, no Logs list in the column (U3a)',
      !!folded && n > 0 && running === `${n} running` && lit.lit > 0 && logs, `folded ${!!folded}; "${running}" (chip ${n}); lit in ${lit.lit} of ${lit.n} samples; no Logs list ${logs}`);
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('[data-testid=serial-shell]', { timeout: 30000 });
    const kept = await waitFor(page, async () => (await page.getAttribute('[data-testid=serial-loggers-fold]', 'aria-expanded').catch(() => null)) === 'false', 5000);
    await page.click('[data-testid=serial-loggers-fold]');
    const back = await waitFor(page, async () => (await page.getAttribute('[data-testid=serial-loggers-fold]', 'aria-expanded')) === 'true', 2000);
    record(G, 'the Loggers fold is kept across a reload, and unfolds again', !!kept && !!back, `kept ${!!kept}; unfolded ${!!back}`);
  } finally {
    await shut(context);
  }
}

/** Area `keys`: the tabs' keys, the tab kept, the Monitor kept across a switch, its keys only on its tab (D346–D349). */
export async function u1aKeys(browser, base, bundle) {
  const G = 'keys';
  // a low window, so the lab board's lines overflow the terminal soon and its scroll can be checked
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', viewport: { width: 1440, height: 560 } });
  try {
    await openLab(page);
    await waitFor(page, async () => page.evaluate(() => { const sc = document.querySelector('[data-testid=serial-scroller]'); return sc.scrollHeight > sc.clientHeight + 200; }), 20000, 250);
    // the keys inside the tab list
    await page.focus('[data-testid=serial-ws-monitor]');
    const seq = [];
    for (const k of ['ArrowRight', 'End', 'Home', 'ArrowLeft', 'ArrowRight']) {
      await page.keyboard.press(k);
      seq.push(`${k}:${(await selectedTab(page))?.slice(10)}/${await viewOf(page)}/${await page.evaluate(() => document.activeElement?.dataset.testid?.slice(10))}`);
    }
    // V3b (R31): Captures after the Monitor
    const want = ['ArrowRight:captures/captures/captures', 'End:guide/guide/guide', 'Home:monitor/monitor/monitor', 'ArrowLeft:guide/guide/guide', 'ArrowRight:monitor/monitor/monitor'];
    record(G, 'the tabs: arrows, Home and End move the choice and the focus within Monitor · Captures · Logs · Guide', seq.join(' ') === want.join(' '), seq.join(' '));

    // the Monitor kept across a switch: the same terminal node, its scroll, the port still reading
    await page.evaluate(() => {
      const sc = document.querySelector('[data-testid=serial-scroller]');
      sc.__u1a = 1;
      sc.scrollTop = Math.max(0, sc.scrollTop - 120);
    });
    await page.waitForTimeout(300);
    const undo0 = await page.evaluate(() => { const b = document.querySelector('[data-testid=serial-undo]'); return b ? `${b.disabled}|${b.title}` : null; });
    const s0 = await page.evaluate(() => ({ top: Math.round(document.querySelector('[data-testid=serial-scroller]').scrollTop), w: document.querySelector('[data-testid=serial-scroller]').clientWidth, h: document.querySelector('[data-testid=serial-scroller]').clientHeight }));
    const m0 = await mirrorOf(page, LAB);
    await page.click('[data-testid=serial-ws-logs]');
    const view = await waitFor(page, () => page.isVisible('[data-testid=serial-view-logs]'), 2000);
    const hidden = await page.evaluate(() => {
      const m = document.querySelector('[data-testid=serial-monitor-view]');
      return m.inert && getComputedStyle(m).visibility === 'hidden';
    });
    // Ctrl+F is the Monitor's: on the Logs tab it opens no find bar
    await page.keyboard.press('Control+f');
    await page.waitForTimeout(200);
    const findAway = await page.locator('[data-testid=serial-find]').count();
    await page.waitForTimeout(1200);
    await page.click('[data-testid=serial-ws-monitor]');
    await page.waitForTimeout(200);
    const s1 = await page.evaluate(() => {
      const sc = document.querySelector('[data-testid=serial-scroller]');
      return { same: sc.__u1a === 1, top: Math.round(sc.scrollTop), w: sc.clientWidth, h: sc.clientHeight };
    });
    const m1 = await mirrorOf(page, LAB);
    const undo1 = await page.evaluate(() => { const b = document.querySelector('[data-testid=serial-undo]'); return b ? `${b.disabled}|${b.title}` : null; });
    record(G, 'a switch to Logs and back keeps the Monitor: the same terminal, its size and scroll, the port reading on, no undo entry; Ctrl+F opens no find bar on the Logs tab',
      !!view && hidden && s1.same && s0.top > 0 && Math.abs(s1.top - s0.top) <= 1 && s1.w === s0.w && s1.h === s0.h && m1?.state === 'open' && (m1?.end ?? 0) > (m0?.end ?? 0) && undo1 === undo0 && findAway === 0,
      `view ${!!view}, Monitor hidden and inert ${hidden}; terminal same ${s1.same}, top ${s0.top}→${s1.top}, ${s0.w}×${s0.h}→${s1.w}×${s1.h}; lines ${m0?.end}→${m1?.end}; undo ${undo0}→${undo1}; find bar ${findAway}`);

    // the tab kept across a reload
    await page.click('[data-testid=serial-ws-guide]');
    await page.waitForTimeout(150);
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('[data-testid=serial-shell]', { timeout: 30000 });
    const kept = await waitFor(page, async () => (await selectedTab(page)) === 'serial-ws-guide' && (await page.isVisible('[data-testid=serial-view-guide]')), 5000);
    const note = (await page.textContent('[data-testid=serial-view-guide]').catch(() => '')).trim();
    await page.click('[data-testid=serial-ws-monitor]');
    record(G, 'the chosen tab is kept across a reload (Guide, with its first section, U4b)', !!kept && /The first minute/.test(note), `kept ${!!kept}; "${note.slice(0, 80)}"`);
  } finally {
    await shut(context);
  }
}

/** Area `phone`: 390 px: the title bar's two rows, the terminal's × with a port open (W6), the folds in the sheets, the bottom bar from the Logs tab. */
export async function u1aPhone(browser, base, bundle) {
  const G = 'phone';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', viewport: { width: 390, height: 844 } });
  try {
    await openLab(page);
    const tb = await page.evaluate(() => {
      const h = document.querySelector('[data-testid=serial-title-bar]');
      const t = h.querySelector('h1');
      const vis = (e) => e.getClientRects().length && getComputedStyle(e).display !== 'none';
      const kids = [...h.querySelectorAll('h1, a[href]:not([href^="#"]), button')].filter(vis);
      // rows: the items' middles, a new row where one lies more than 8 px below the last
      const mids = kids.map((e) => { const b = e.getBoundingClientRect(); return (b.top + b.bottom) / 2; }).sort((x, y) => x - y);
      const rows = { size: mids.filter((m, i) => i === 0 || m - mids[i - 1] > 8).length };
      const r = (sel) => { const e = h.querySelector(sel); return e && vis(e) ? e.getBoundingClientRect() : null; };
      const tabs = r('[data-testid=serial-ws-tabs]');
      const start = h.querySelector('[data-testid=serial-start-button]');
      const title = t.getBoundingClientRect();
      return {
        h: Math.round(h.getBoundingClientRect().height),
        cut: t.scrollWidth > t.clientWidth + 1,
        rows: rows.size,
        right: Math.round(Math.max(...kids.map((e) => e.getBoundingClientRect().right))),
        tabsBelow: !!tabs && tabs.top >= title.bottom - 1,
        noStart: !start,
        tabsWhole: [...h.querySelectorAll('[role=tab]')].every((e) => { const b = e.getBoundingClientRect(); return b.left >= 0 && b.right <= 390; }),
      };
    });
    await shot(page, 'u1a-phone-title');
    record(G, '390 px: the title bar in two rows, the title whole; the tabs in the second row (no Start since W6), every item within the width',
      tb.rows === 2 && !tb.cut && tb.h <= 96 && tb.right <= 390 && tb.tabsBelow && tb.noStart && tb.tabsWhole, JSON.stringify(tb));

    await page.click('[data-testid=serial-term-close]');
    const opened = await waitFor(page, () => startShown(page), 3000);
    const portOpen = (await mirrorOf(page, LAB))?.state === 'open';
    await page.click('[data-testid=serial-start-close]');
    const closed = await waitFor(page, async () => !(await startShown(page)), 3000);
    record(G, '390 px: the terminal\'s × with a port open opens the start screen, Back to the terminal closes it again (W6)', !!opened && !!closed && portOpen, `opened ${!!opened}, closed ${!!closed}, port open ${portOpen}`);

    // the folds in the Ports sheet; the bottom bar unfolds the part it opens (D353)
    await page.click('[data-testid=serial-nav-ports]');
    await waitFor(page, async () => (await page.evaluate(() => document.querySelector('[data-testid=serial-shell]').dataset.sheet)) === 'left', 3000);
    await page.click('#serial-left-pane [data-testid=serial-ports-fold]');
    const folded = await waitFor(page, async () => (await page.locator('#serial-left-pane [data-testid=serial-port-row]').count()) === 0 && (await page.isVisible('[data-testid=serial-ports-open-count]')), 2000);
    const lit = await litCount(page, '[data-testid=serial-ports-rx-all]', 2000);
    await shot(page, 'u1a-phone-ports-folded');
    await page.click('[data-testid=serial-sheet-close-left]');
    await waitFor(page, async () => !(await page.evaluate(() => document.querySelector('[data-testid=serial-shell]').dataset.sheet)), 2000);
    await page.click('[data-testid=serial-nav-ports]');
    const unfolded = await waitFor(page, async () => (await page.locator('#serial-left-pane [data-testid=serial-port-row]').count()) > 0, 3000);
    record(G, '390 px: Ports folds in its sheet with the lights lit; opening Ports from the bottom bar unfolds it', !!folded && lit.lit > 0 && !!unfolded, `folded ${!!folded} (RX lit ${lit.lit}/${lit.n}); unfolded on open ${!!unfolded}`);
    await page.click('[data-testid=serial-sheet-close-left]');
    await waitFor(page, async () => !(await page.evaluate(() => document.querySelector('[data-testid=serial-shell]').dataset.sheet)), 2000);

    // the Logs tab on a phone; the bottom bar goes back to the Monitor
    await page.click('[data-testid=serial-ws-logs]');
    const view = await waitFor(page, () => page.isVisible('[data-testid=serial-view-logs]'), 2000);
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    await shot(page, 'u1a-phone-logs');
    await page.click('[data-testid=serial-nav-loggers]');
    const backed = await waitFor(page, async () => (await viewOf(page)) === 'monitor' && (await page.evaluate(() => document.querySelector('[data-testid=serial-shell]').dataset.sheet)) === 'left' && (await page.isVisible('#serial-left-pane [data-testid=serial-loggers]')), 3000);
    record(G, '390 px: the Logs tab fills the width; the bottom bar\'s Loggers goes back to the Monitor and opens its sheet', !!view && sw <= 390 && !!backed, `view ${!!view}, page ${sw}; back with the sheet ${!!backed}`);
  } finally {
    await shut(context);
  }
}
