// Area `find` of the serial monitor's `npm run ui` (S5b): B-FIND on 1 M lines of the fire hose while it streams (the
// first match on screen ≤ 100 ms, the whole scan ≤ 1 s, progress only after 150 ms, lines still arriving), next and
// previous, a filter (show only, hide; first rows ≤ 100 ms, all ≤ 1 s, the "N lines hidden" bars, the rows all
// matching), bookmarks (Ctrl+B, Alt+↑/↓, the list, undo).
import { record } from './lib.mjs';
import { drawnRows, f1, mirrorOf, openArea, shot, waitFor } from './ui-lib.mjs';

const G = 'find';
const ID = 'dev-fire-hose';

/** Sets a React-controlled field's value as typing would, at a known time (performance.now) in the page. */
function typeAt(page, sel, value) {
  return page.evaluate(([s, v]) => {
    const el = document.querySelector(s);
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    const t0 = performance.now();
    set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return t0;
  }, [sel, value]);
}

/** Polls in the page each frame until `done()` (a page-side test) or `ms`; returns the times the parts first held. */
function watch(page, t0, ms, which) {
  return page.evaluate(([t, limit, w]) => new Promise((resolve) => {
    const out = { cur: -1, progress: -1, done: -1, rowsOk: -1, ends: [] };
    // The progress note is seen when the page adds it (S6a, D270): under the 20× CPU slow-down frames come so seldom
    // that a note shown from 150 ms to the scan's end at ~450 ms could fall between two ticks.
    const sel = w === 'find' ? '[data-testid=serial-find-progress]' : '[data-testid=serial-filter-progress]';
    const mo = new MutationObserver(() => {
      if (out.progress < 0 && document.querySelector(sel)) out.progress = performance.now() - t;
    });
    mo.observe(document.body, { childList: true, subtree: true });
    const tick = () => {
      const now = performance.now() - t;
      const r = window.__serialReading;
      if (w === 'find') {
        const f = r.find();
        // the current row drawn (seen here), or the page's own mark: the frame after the one that scrolled to it
        if (out.cur < 0 && document.querySelector('[data-testid=serial-rows] > div[class*=r_cur]:not([hidden])')) out.cur = now;
        if (out.cur < 0 && f.firstMs >= 0 && f.t0 >= t) out.cur = f.t0 - t + f.firstMs;
        if (out.done < 0 && f.h?.done) out.done = now;
      } else {
        const f = r.filter('dev-fire-hose');
        if (out.done < 0 && f?.done) out.done = now;
        if (out.rowsOk < 0 && f && f.visible > 0) {
          const rows = [...document.querySelectorAll('[data-testid=serial-rows] > div')].filter((x) => !x.hidden);
          // the open line (a line still arriving) is drawn last whatever the filter says
          const done = rows.filter((x) => !/open/.test(x.className));
          if (done.length > 5 && done.every((x) => /7 /.test(x.children[2]?.textContent?.slice(0, 11) ?? ''))) out.rowsOk = now;
        }
      }
      if (out.progress < 0 && document.querySelector(sel)) out.progress = now;
      out.ends.push(window.__serial.client.mirrors.get('dev-fire-hose').end);
      if ((out.done >= 0 && (w !== 'find' || out.cur >= 0) && (w === 'find' || out.rowsOk >= 0)) || now > limit) {
        out.ends = [out.ends[0], out.ends[out.ends.length - 1]];
        mo.disconnect();
        resolve(out);
      } else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }), [t0, ms, which]);
}

export async function runFind(browser, base, bundle) {
  const { context, page } = await openArea(browser, base, G, { bundle });
  try {
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    await page.click('[data-device=fire-hose]');
    const full = await waitFor(page, async () => ((await mirrorOf(page, ID))?.end ?? 0) >= 1_000_000, 110000, 500);
    const m0 = await mirrorOf(page, ID);
    record(G, '1 M lines from the fire hose, still streaming', !!full && m0.size >= 990_000, `${m0.size} lines kept, end ${m0.end}`);

    // B-FIND: one line near the oldest (the view follows, so find looks back from the newest through all of them).
    // (far enough from the oldest that the stream does not drop it during the check)
    const target = String(m0.first + 200_000).padStart(10, '0');
    await page.keyboard.press('Control+f');
    await page.waitForSelector('[data-testid=serial-find-field]');
    let t0 = await typeAt(page, '[data-testid=serial-find-field]', target);
    let w = await watch(page, t0, 3000, 'find');
    const cur = await page.evaluate(() => window.__serialReading.find().current);
    record(G, 'B-FIND: the first match on screen (oldest of 1 M)', w.cur >= 0 && w.cur <= 100 && cur === Number(target), `shown at ${f1(w.cur)} ms (≤ 100), line ${cur}`);
    record(G, 'B-FIND: the whole scan', w.done >= 0 && w.done <= 1000, `done at ${f1(w.done)} ms (≤ 1000)`);
    record(G, 'B-FIND: progress only after 150 ms; lines kept arriving', (w.progress < 0 || w.progress >= 150) && w.ends[1] > w.ends[0], `progress ${w.progress < 0 ? 'not needed' : `at ${f1(w.progress)} ms`}; end ${w.ends[0]} → ${w.ends[1]}`);
    const count = await page.textContent('[data-testid=serial-find-count]');
    record(G, 'count of matching lines', /^1 of 1 lines$/.test(count ?? ''), `"${count}"`);

    // A common pattern: many matches; following, the newest comes first; Enter and Shift+Enter step.
    await page.press('[data-testid=serial-find-field]', 'Escape');
    await page.keyboard.press('End');
    await page.keyboard.press('Control+f');
    t0 = await typeAt(page, '[data-testid=serial-find-field]', 'ABCDE');
    w = await watch(page, t0, 3000, 'find');
    const a = await page.evaluate(() => window.__serialReading.find().current);
    await page.press('[data-testid=serial-find-field]', 'Shift+Enter');
    await waitFor(page, async () => (await page.evaluate(() => window.__serialReading.find().current)) !== a, 2000);
    const b = await page.evaluate(() => window.__serialReading.find().current);
    await page.press('[data-testid=serial-find-field]', 'Enter');
    await waitFor(page, async () => (await page.evaluate(() => window.__serialReading.find().current)) !== b, 2000);
    const c = await page.evaluate(() => window.__serialReading.find().current);
    const hl = await page.evaluate(() => (CSS.highlights?.get([...CSS.highlights.keys()].find((k) => k.endsWith('serial-find')) ?? 'serial-find')?.size ?? 0) + (CSS.highlights?.get([...CSS.highlights.keys()].find((k) => k.endsWith('serial-cur')) ?? 'serial-cur')?.size ?? 0));
    const curRow = await page.evaluate((n) => {
      const v = window.__serial.view;
      const rows = [...document.querySelectorAll('[data-testid=serial-rows] > div')].filter((x) => !x.hidden);
      return `view ${v.topLine()}…${v.bottomLine()}, cur rows ${rows.filter((x) => /r_cur/.test(x.className)).length}, ${n}`;
    }, a);
    record(G, 'many matches: newest first, Shift+Enter older, Enter back; highlights', w.cur >= 0 && w.cur <= 100 && b < a && c === a && hl > 0, `first at ${f1(w.cur)} ms; ${a} → ${b} → ${c}; ${hl} highlight ranges; scan ${f1(w.done)} ms; ${curRow}`);
    await shot(page, 'find-1440-light');
    await page.press('[data-testid=serial-find-field]', 'Escape');

    // A slow scan under a 6× CPU slow-down shows its progress after 150 ms and not before.
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 20 });
    await page.keyboard.press('Control+f');
    await page.click('[data-testid=serial-find-regex]');
    t0 = await typeAt(page, '[data-testid=serial-find-field]', '(?<=^\\d{9})3 [A-Z]{3}');
    w = await watch(page, t0, 15000, 'find');
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    record(G, 'a slow scan (20× slower CPU) shows its progress after 150 ms', w.done < 150 ? w.progress < 0 : w.progress >= 150 && w.progress <= w.done, `scan ${f1(w.done)} ms, progress at ${f1(w.progress)} ms`);
    await page.click('[data-testid=serial-find-regex]');
    await page.press('[data-testid=serial-find-field]', 'Escape');

    // Filter: show only the lines whose number ends in 7 (a tenth), then hide them.
    await page.keyboard.press('Control+Shift+f');
    await page.waitForSelector('[data-testid=serial-filter-field]');
    await page.click('[data-testid=serial-filter-regex]');
    t0 = await typeAt(page, '[data-testid=serial-filter-field]', '^\\d{9}7 ');
    w = await watch(page, t0, 5000, 'filter');
    const fs = await page.evaluate(() => window.__serialReading.filter('dev-fire-hose'));
    const bars = await page.$$eval('[data-testid=serial-rows] > div[data-hid]', (r) => r.map((x) => x.dataset.hid));
    record(G, 'B-FIND filter (show only): first rows ≤ 100 ms, all ≤ 1 s', w.rowsOk >= 0 && w.rowsOk <= 100 && w.done >= 0 && w.done <= 1000 && w.ends[1] > w.ends[0],
      `rows at ${f1(w.rowsOk)} ms, done ${f1(w.done)} ms, ${fs?.visible} visible; end ${w.ends[0]} → ${w.ends[1]}`);
    record(G, '"N lines hidden" bars between the rows', bars.length > 0 && bars.every((x) => /9 lines hidden/.test(x)), `${bars.length} bars: "${bars[0]}"`);
    await shot(page, 'filter-1440-light');
    await page.selectOption('[data-testid=serial-filter-mode]', 'hide');
    await waitFor(page, async () => (await page.evaluate(() => window.__serialReading.filter('dev-fire-hose')?.done)), 3000);
    const hidRows = (await drawnRows(page)).map((r) => r.text);
    record(G, 'hide: no drawn row matches', hidRows.length > 10 && hidRows.every((x) => !/^\d{9}7 /.test(x)), `${hidRows.length} rows`);
    await page.click('[data-testid=serial-filter-clear]');
    await page.waitForTimeout(200);
    const rowsBack = (await drawnRows(page)).length;
    record(G, 'clearing the filters shows every line', rowsBack > 10 && !(await page.$('[data-testid=serial-rows] > div[data-hid]')), `${rowsBack} rows`);

    // Bookmarks: Ctrl+B on the selected line, the list, Alt+↑/↓ from elsewhere, undo.
    await page.evaluate(() => window.__serial.client.closeSource('dev-fire-hose'));
    await page.waitForTimeout(300);
    const rows = await page.$$('[data-testid=serial-rows] > div:not([hidden])');
    await rows[5].click({ clickCount: 3 });
    const line = await page.evaluate(() => window.__serial.view.cursorLine());
    await page.keyboard.press('Control+b');
    const marked = await page.evaluate((n) => (window.__serial.client.mirrors.get('dev-fire-hose').flags(n) & 1) === 1, line);
    await page.click('[data-testid=serial-tb-marks]');
    const listed = await page.$$eval('[data-testid=serial-mark-item]', (x) => x.length);
    await page.keyboard.press('Escape');
    await page.locator('[data-testid=serial-scroller]').focus();
    await page.keyboard.press('End');
    await page.keyboard.press('Alt+ArrowUp');
    await page.waitForTimeout(200);
    const jumped = (await drawnRows(page)).some((r) => /bm|r_bm/.test(r.cls));
    await page.keyboard.press('Control+z');
    const unmarked = await page.evaluate((n) => (window.__serial.client.mirrors.get('dev-fire-hose').flags(n) & 1) === 0, line);
    record(G, 'bookmark: Ctrl+B, listed, Alt+↑ jumps, Ctrl+Z removes', marked && listed === 1 && jumped && unmarked, `line ${line}: marked ${marked}, ${listed} listed, jump ${jumped}, undone ${unmarked}`);
  } finally {
    await context.close();
  }
}
