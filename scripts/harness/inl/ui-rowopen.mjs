// Step W2 of docs/inl-dnl/milestones-5.md (R23, D58), part of area `plotlooks` (alias `traceinsp`) of npm run ui: a
// press on a log's box or on the pair's box opens it in the Inspector, as the plotter's trace rows do. On the example
// pair at 1440×900 in Dark:
// - the log's colour square is a plain mark (a span, not focusable), its test id `inl-log-swatch` kept;
// - a press on the name, on the card's empty space and on the mark each selects the log and opens its trace (kind `*`)
//   with the section's heading focused; × gives the focus back to the log's name; a press on the ⋯ menu opens nothing;
// - the keyboard path: Tab from "Open files…" reaches the first log's name, Enter opens it, Space on the second;
// - the pair's box opens the Pair section and the Sweep's A − B (`diff`, kind `sweep`);
// - no opening makes an undo entry (Undo's label and state unchanged);
// - a double-click on a name still renames (an input, focused, one undo entry);
// - a phone (390×844): a press on a log in the Data sheet shows the section in the Inspector sheet, no sideways overflow;
// - the shot out/w2-row-open-1440.png (≤ 1000 px wide).
import { example, section, untilSection, smallShot } from './ui-traceinsp.mjs';

const SEC = '[data-testid=inl-trace-inspector]';
const LOG = '[data-testid=inl-log]';

/** Undo's label and whether it can be pressed. */
const undoState = (page) => page.evaluate(() => {
  const u = document.querySelector('[data-testid=inl-undo]');
  return `${u?.getAttribute('aria-label') ?? ''}|${u?.hasAttribute('disabled') || u?.getAttribute('aria-disabled') === 'true'}`;
});
/** The focused element's test id and the log it is in. */
const focusOf = (page) => page.evaluate(() => {
  const a = document.activeElement;
  return { id: a?.dataset?.testid ?? a?.id ?? a?.tagName ?? null, log: a?.closest('[data-testid=inl-log]')?.dataset.logId ?? null, tag: a?.tagName ?? null };
});
const selectedLog = (page) => page.evaluate(() => document.querySelector('[data-testid=inl-log][aria-current=true]')?.dataset.logId ?? null);
async function closeSection(page) {
  if (await page.locator(SEC).count()) await page.click('[data-testid=inl-inspector-back]');
  await page.waitForFunction((sel) => !document.querySelector(sel), SEC, { timeout: 4000 }).catch(() => {});
}

export async function areaRowOpen(browser, base, h) {
  console.log('\n=== area plotlooks: W2 (D58), a row\'s press opens the Inspector');
  const { ok, openPage, OUT, join } = h;
  const o = await openPage(browser, base);
  const page = o.page;
  await page.evaluate(() => localStorage.setItem('site.theme', 'dark'));
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.dsTheme === 'dark', null, { timeout: 10000 });
  await example(h, page);
  const ids = await page.locator(LOG).evaluateAll((els) => els.map((e) => e.dataset.logId));
  const names = await page.locator(LOG).evaluateAll((els) => els.map((e) => e.dataset.name));
  const [id1, id2] = ids;
  const log1 = `${LOG}[data-log-id="${id1}"]`;
  const log2 = `${LOG}[data-log-id="${id2}"]`;

  // The mark.
  const mark = await page.evaluate((sel) => {
    const m = document.querySelector(`${sel} [data-testid=inl-log-swatch]`);
    return m && { tag: m.tagName, role: m.getAttribute('role'), tab: m.tabIndex, hidden: m.getAttribute('aria-hidden'), button: !!m.closest('button') };
  }, log1);
  ok(!!mark && mark.tag === 'SPAN' && !mark.role && mark.tab < 0 && mark.hidden === 'true' && !mark.button, 'W2: the log\'s colour square is a plain mark (span, not focusable, aria-hidden), its test id kept', JSON.stringify(mark));
  const u0 = await undoState(page);

  // A press on the name.
  await page.click(`${log1} [data-testid=inl-log-name]`);
  const a = await untilSection(page, (s) => s.trace === `log:${id1}` && s.focus === 'inl-inspector-toggle-trace', 4000) ?? (await section(page));
  ok(!!a && a.kind === '*' && a.title.includes(names[0]) && a.focus === 'inl-inspector-toggle-trace' && (await selectedLog(page)) === id1, 'W2: a press on a log\'s name selects it and opens its trace (every chart), the heading focused', JSON.stringify(a));
  // × gives the focus back to the row.
  await closeSection(page);
  const f1 = await focusOf(page);
  ok(!(await section(page)) && f1.id === 'inl-log-name' && f1.log === id1, 'W2: × closes the section and gives the focus back to the log\'s name', JSON.stringify(f1));

  // A press on the card's empty space (its padding, top right, the card scrolled into view).
  await page.locator(log2).scrollIntoViewIfNeeded();
  const pt = await page.evaluate((sel) => {
    const r = document.querySelector(sel).getBoundingClientRect();
    const x = r.right - 4;
    const y = r.top + 3;
    return { x, y, own: document.elementFromPoint(x, y)?.dataset?.testid ?? null };
  }, log2);
  await page.mouse.click(pt.x, pt.y);
  const b = await untilSection(page, (s) => s.trace === `log:${id2}` && s.focus === 'inl-inspector-toggle-trace', 4000) ?? (await section(page));
  ok(pt.own === 'inl-log' && !!b && b.title.includes(names[1]) && (await selectedLog(page)) === id2, 'W2: a press on the empty space of a log\'s box opens that log', JSON.stringify({ pt, b }));

  // A press on the mark.
  await page.click(`${log1} [data-testid=inl-log-swatch]`);
  const c = await untilSection(page, (s) => s.trace === `log:${id1}` && s.focus === 'inl-inspector-toggle-trace', 4000) ?? (await section(page));
  ok(!!c && c.kind === '*' && (await selectedLog(page)) === id1, 'W2: a press on the log\'s mark opens it (the heading focused, not the colour field)', JSON.stringify(c));
  await closeSection(page);

  // The ⋯ menu opens nothing.
  await page.click(`${log2} [data-testid=inl-log-menu]`);
  await page.waitForTimeout(300);
  const m = await section(page);
  await page.keyboard.press('Escape');
  ok(!m, 'W2: a press on a log\'s ⋯ menu opens its menu, not the Inspector', JSON.stringify(m));

  // The keyboard: Tab from "Open files…" to the first name, Enter; Space on the second.
  await page.focus('[data-testid=inl-logs-open]');
  let tabs = 0;
  let f = await focusOf(page);
  while (tabs < 30 && !(f.id === 'inl-log-name' && f.log === id1)) {
    await page.keyboard.press('Tab');
    tabs++;
    f = await focusOf(page);
  }
  await page.keyboard.press('Enter');
  const k1 = await untilSection(page, (s) => s.trace === `log:${id1}` && s.focus === 'inl-inspector-toggle-trace', 4000);
  await closeSection(page);
  const fk = await focusOf(page);
  await page.focus(`${log2} [data-testid=inl-log-name]`);
  await page.keyboard.press(' ');
  const k2 = await untilSection(page, (s) => s.trace === `log:${id2}` && s.focus === 'inl-inspector-toggle-trace', 4000);
  ok(f.id === 'inl-log-name' && !!k1 && fk.log === id1 && !!k2, 'W2: Tab reaches the log\'s name, Enter opens it, × gives the focus back; Space opens the next', JSON.stringify({ tabs, f, k1: !!k1, fk, k2: !!k2 }));
  await closeSection(page);

  // The pair's box: the Pair section and the Sweep's A − B.
  await page.click('[data-testid=inl-pair] p');
  const pr = await untilSection(page, (s) => s.trace === 'diff' && s.kind === 'sweep' && s.focus === 'inl-inspector-toggle-trace', 4000) ?? (await section(page));
  const pairOpen = await page.waitForFunction(() => document.querySelector('[data-testid=inl-inspector-toggle-pair]')?.getAttribute('aria-expanded') === 'true', null, { timeout: 4000 }).then(() => true, () => false);
  ok(!!pr && pr.title.includes('−') && pairOpen, 'W2: a press on the pair\'s box opens the Pair section and the Sweep\'s A − B (heading focused)', JSON.stringify({ pr, pairOpen }));
  await closeSection(page);
  const fp = await focusOf(page);
  ok(fp.id === 'inl-pair-open', 'W2: × gives the focus back to the pair\'s heading', JSON.stringify(fp));

  // No undo entry from any of these openings.
  const u1 = await undoState(page);
  ok(u1 === u0, 'W2: no opening made an undo entry (Undo\'s label and state unchanged)', `${u0} → ${u1}`);

  // A double-click still renames.
  await page.dblclick(`${log2} [data-testid=inl-log-name]`);
  const inp = await page.waitForSelector(`${log2} input`, { timeout: 3000 }).then(() => true, () => false);
  await page.waitForTimeout(300);
  const fr = await focusOf(page);
  await page.keyboard.press('Control+A');
  await page.keyboard.type('Renamed W2');
  await page.keyboard.press('Enter');
  const renamed = await page.waitForFunction((sel) => document.querySelector(sel)?.dataset.name === 'Renamed W2', log2, { timeout: 4000 }).then(() => true, () => false);
  const u2 = await undoState(page);
  ok(inp && fr.tag === 'INPUT' && fr.log === id2 && renamed && u2 !== u0 && /Renamed W2/.test(u2), 'W2: a double-click on a name still renames (the field focused, one undo entry)', JSON.stringify({ inp, fr, renamed, u2 }));
  await page.click('[data-testid=inl-undo]');

  // The shot: a log opened by its row.
  await page.click(`${log1} [data-testid=inl-log-name]`);
  await untilSection(page, (s) => s.trace === `log:${id1}` && !!s.title, 4000);
  await page.waitForTimeout(500);
  const file = join(OUT, 'w2-row-open-1440.png');
  await smallShot(browser, page, file);
  console.log(`wrote ${file}`);
  ok(o.rec.errors.length === 0, 'W2: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();

  // A phone: the press in the Data sheet opens the Inspector sheet (W4b-1, D62).
  const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await example(h, ph.page, false);
  await ph.page.click('[data-testid=inl-sheet-left]');
  await ph.page.click(`${LOG} [data-testid=inl-log-name]`);
  const sp = await untilSection(ph.page, (q) => q.trace?.startsWith('log:') && !!q.title, 8000);
  await ph.page.waitForTimeout(400);
  const ov = await ph.page.evaluate((sel) => {
    const e = document.querySelector(sel)?.getBoundingClientRect();
    return { sw: document.documentElement.scrollWidth, w: innerWidth, sheet: document.querySelector('[data-testid=inl-sheet-inspector]')?.getAttribute('aria-expanded'), shown: !!e && e.width > 0 && e.left >= 0 && e.right <= innerWidth + 0.5 };
  }, SEC);
  ok(!!sp && ov.shown && ov.sheet === 'true' && ov.sw <= ov.w, 'W2: phone 390: a press on a log in the Data sheet shows its section in the Inspector sheet, no sideways overflow', JSON.stringify(ov));
  await ph.context.close();
}
