// Step W4b-1 of docs/inl-dnl/milestones-5.md (R26, D61, D62), run by area `studio`: the right panel's tabs
// Results · Inspector.
// - rightTabsCheck (at 1440×900 on the studio's page): a log's press shows the Inspector tab with its head "Log · <name>"
//   and the colour dot while the log's card stays on screen in the left panel, the focus in the Inspector; × gives
//   "Analysis" with the analysis-wide sections only and the focus back on the log's name; the pair's press gives
//   "Pair · A − B" with Pair first; a headline tile's press shows Results and flashes its row.
// - areaRightTabs (own pages): the tab kept across a reload in inl.layout.v3; v2's layout read into v3 (its left width,
//   open flags, dock height, its right width only when changed from v2's default); the collapsed right panel is the
//   frame's rail (38 px, vertical label) and opens again from it; a phone's bar Data, Results, Inspector and Tables, a
//   row's press opening the Inspector sheet with the tabs in its head.
// - shots (Dark, ≤ 1000 px wide): out/w4b1-1440.png (log A opened, the Inspector tab), w4b1-1024.png (Results),
//   w4b1-390.png (the Inspector sheet).
// - W4c: rowsCheck and rowsShot of ui-rows.mjs (the fields in the plotter's rows; out/w4d-vs-plotter.png since W4d).
// - W4d: choicesCheck of ui-rows.mjs (the choices as the plotter's PlSelect, the buttons in its toolBtn look).
import { press } from './ui-headline.mjs';
import { showLogs, showResults } from './ui-insp.mjs';
import { smallShot } from './ui-traceinsp.mjs';
import { choicesCheck, rowsCheck, rowsShot } from './ui-rows.mjs';

const headOf = (page) => page.evaluate(() => {
  const i = document.querySelector('[data-testid=inl-inspector]');
  const a = document.activeElement;
  return {
    tab: document.querySelector('[data-testid=inl-results]')?.dataset.tab ?? null,
    target: i?.dataset.target ?? null,
    title: document.querySelector('[data-testid=inl-inspector-title]')?.textContent ?? null,
    dot: !!document.querySelector('[data-testid=inl-inspector-dot]'),
    sections: [...(i?.querySelectorAll('[data-testid^=inl-inspector-section-]') ?? [])].map((d) => d.dataset.testid.slice('inl-inspector-section-'.length)),
    focusIn: !!a && !!i && i.contains(a),
    focus: a?.dataset?.testid ?? a?.tagName ?? null,
  };
});

/** In the page: the ×/close buttons shown under `sel` (those in the Inspector's head) and "Trace · " headings in its body. */
const xCount = (sel) => {
  const root = document.querySelector(sel);
  const i = root?.matches('[data-testid=inl-inspector]') ? root : root?.querySelector('[data-testid=inl-inspector]');
  const head = i?.firstElementChild;
  const body = i?.lastElementChild;
  const xs = [...(root?.querySelectorAll('button') ?? [])].filter((b) => b.getClientRects().length && (/^[×✕]$/.test(b.textContent.trim()) || /close|hide|back|lukk|skjul|tilbake/i.test(b.getAttribute('aria-label') ?? '')));
  return {
    inHead: xs.filter((b) => !!head?.contains(b)).length,
    all: xs.length,
    labels: xs.map((b) => b.getAttribute('aria-label') ?? b.textContent.trim()),
    traceHeads: [...(body?.querySelectorAll('*') ?? [])].filter((e) => e.children.length === 0 && /^(Trace|Spor) · /.test(e.textContent.trim())).length,
  };
};

const ANALYSIS = ['steps', 'levels', 'linearity', 'drift', 'advanced'];
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

async function until(page, pred, ms = 6000) {
  const t0 = Date.now();
  let r = await headOf(page);
  while (!pred(r) && Date.now() - t0 < ms) {
    await page.waitForTimeout(60);
    r = await headOf(page);
  }
  return r;
}

export async function rightTabsCheck(h, p) {
  const { ok } = h;
  await showResults(p);
  await showLogs(p);
  const name = await p.evaluate(() => document.querySelector('[data-testid=inl-log]')?.dataset.name ?? '');
  await p.locator('[data-testid=inl-log-name]').first().click();
  const r = await until(p, (q) => q.target === 'log' && q.focusIn);
  const card = await p.evaluate(() => {
    const c = document.querySelector('[data-testid=inl-log]')?.getBoundingClientRect();
    const l = document.querySelector('[data-testid=inl-left]')?.getBoundingClientRect();
    return c && l ? { on: c.width > 0 && c.top >= 0 && c.bottom <= innerHeight && c.left >= l.left - 0.5 && c.right <= l.right + 0.5, top: Math.round(c.top) } : null;
  });
  ok(r.tab === 'inspector' && r.title === `Log · ${name}` && r.dot && r.focusIn && card?.on && same(r.sections, ['trace', 'data', 'test', 'links', ...ANALYSIS]),
    `1440: a log's press shows the Inspector tab, "Log · ${name}" with its dot, the log's card still on screen, the focus in the Inspector; Trace, Data, Test, Links, then the analysis-wide sections`, JSON.stringify({ ...r, card }));
  // W4b-2: one head. The Inspector's only × is its head's; no second "Trace · …" head in its body.
  const one = await p.evaluate(xCount, '[data-testid=inl-inspector]');
  ok(one.inHead === 1 && one.all === 1 && one.traceHeads === 0, '1440: with a log opened the Inspector has one × (in its head) and no "Trace · " heading in its body', JSON.stringify(one));
  await p.click('[data-testid=inl-inspector-back]');
  const b = await until(p, (q) => q.target === 'analysis');
  ok(b.title === 'Analysis' && !b.dot && same(b.sections, ANALYSIS) && b.focus === 'inl-log-name', '1440: × gives "Analysis" with Steps, Levels and codes, Linearity, Drift and Advanced, the focus back on the log\'s name', JSON.stringify(b));
  if (await p.locator('[data-testid=inl-pair-open]').count()) {
    await p.click('[data-testid=inl-pair-open]');
    const q = await until(p, (x) => x.target === 'pair');
    ok(q.tab === 'inspector' && /^Pair · .+ − .+$/.test(q.title ?? '') && same(q.sections.slice(0, 2), ['pair', 'trace']), '1440: the pair\'s press shows "Pair · A − B" with Pair, then Trace', JSON.stringify(q));
    await p.click('[data-testid=inl-inspector-back]');
  }
  // A headline tile's press: the Results tab, its row flashed (ui-headline.mjs's press).
  const fig = await p.evaluate(() => document.querySelector('button[data-testid=inl-head-tile][data-fig]')?.dataset.fig ?? null);
  await p.click('[data-testid=inl-right-tab-inspector]');
  const f = fig ? await press(p, fig) : null;
  const tab = await p.evaluate(() => document.querySelector('[data-testid=inl-results]')?.dataset.tab);
  ok(!!f && tab === 'results' && f.flashed.length === 1 && f.flashed[0].seen && f.railShown, '1440: a headline tile\'s press from the Inspector tab shows Results and flashes its row', JSON.stringify({ fig, tab, f }));
}

const kept = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('inl.layout.v3') ?? 'null'));

/** A page in Dark at `w`×`hgt` with the example open. */
async function darkExample(h, browser, base, w, hgt) {
  const ctx = w < 500 ? { viewport: { width: w, height: hgt }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: w, height: hgt } };
  const o = await h.openPage(browser, base, ctx);
  await o.page.evaluate(() => localStorage.setItem('site.theme', 'dark'));
  await o.page.reload({ waitUntil: 'load' });
  await o.page.waitForFunction(() => document.documentElement.dataset.dsTheme === 'dark', null, { timeout: 10000 }).catch(() => {});
  await o.page.click('[data-testid=inl-start-example]');
  await h.waitSummary(o.page, { logs: 2, chip: w >= 500 });
  return o;
}

async function shots(browser, base, h) {
  const { ok, OUT, join } = h;
  const made = [];
  for (const [w, hgt] of [[1440, 900], [1024, 768], [390, 844]]) {
    const o = await darkExample(h, browser, base, w, hgt);
    const p = o.page;
    if (w !== 1024) {
      if (w < 500) await p.evaluate(() => document.querySelector('[data-testid=inl-sheet-left]').click());
      await p.locator('[data-testid=inl-log-name]').first().click();
      await until(p, (q) => q.target === 'log' && q.focusIn, 8000);
      // W4b-2: on a phone the right sheet's × and the Inspector head's × are the only two.
      if (w < 500) {
        const two = await p.evaluate(xCount, '[data-testid=inl-results]');
        ok(two.all === 2 && two.inHead === 1 && two.traceHeads === 0, `390: the Inspector sheet has two × (the sheet's and the Inspector head's) and no "Trace · " heading`, JSON.stringify(two));
      }
    } else await showResults(p);
    await p.mouse.move(5, 5);
    await p.waitForTimeout(500);
    const file = join(OUT, `w4b2-${w}.png`);
    await smallShot(browser, p, file);
    made.push(file);
    await o.context.close();
  }
  ok(made.length === 3, 'W4b-2 shots in Dark: out/w4b2-1440.png (a log in the Inspector), w4b2-1024.png (Results), w4b2-390.png (the Inspector sheet)', made.map((f) => f.split(/[\/]/).pop()).join(', '));
}

export async function areaRightTabs(browser, base, h) {
  const { ok, openPage, waitSummary } = h;
  if (h.OUT) await shots(browser, base, h);
  // W4c (BL467): the fields in the plotter's rows at 300 and 240 px, and the side-by-side shot (ui-rows.mjs).
  await rowsCheck(browser, base, h);
  await choicesCheck(browser, base, h);
  if (h.OUT) await rowsShot(browser, base, h);
  console.log('\n--- W4b-1: the right panel\'s tabs (D61, D62)');
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 900 } });
  const p = o.page;
  // v2 → v3: a changed right width carries over, v2's default does not (D62's 300 instead).
  await p.evaluate(() => {
    localStorage.removeItem('inl.layout.v3');
    localStorage.setItem('inl.layout.v2', JSON.stringify({ left: 300, right: 260, dock: 250, leftOpen: true, rightOpen: true, dockOpen: true }));
  });
  await p.reload({ waitUntil: 'load' });
  await p.waitForSelector('[data-testid=inl-shell]');
  await p.waitForTimeout(300);
  const a = await kept(p);
  await p.evaluate(() => {
    localStorage.removeItem('inl.layout.v3');
    localStorage.setItem('inl.layout.v2', JSON.stringify({ left: 280, right: 280, dock: 220, leftOpen: false, rightOpen: true, dockOpen: false }));
  });
  await p.reload({ waitUntil: 'load' });
  await p.waitForSelector('[data-testid=inl-shell]');
  await p.waitForTimeout(300);
  const b = await kept(p);
  ok(a && a.left === 300 && a.right === 260 && a.dock === 250 && a.dockOpen === true && a.rightTab === 'results' && b && b.right === 300 && b.leftOpen === false && b.rightTab === 'results',
    'memory: inl.layout.v2 read into inl.layout.v3 (left, open flags, dock; the right width only when changed), the tab Results', JSON.stringify({ a, b }));
  await p.evaluate(() => {
    localStorage.removeItem('inl.layout.v2');
    localStorage.removeItem('inl.layout.v3');
  });
  await p.reload({ waitUntil: 'load' });
  // The tab kept across a reload.
  await p.click('[data-testid=inl-start-example]');
  await waitSummary(p, { logs: 2 });
  await p.click('[data-testid=inl-right-tab-inspector]');
  await p.waitForTimeout(200);
  await p.reload({ waitUntil: 'load' });
  await p.waitForSelector('[data-testid=inl-right-tab-inspector]');
  await p.waitForTimeout(300);
  const t = await p.evaluate(() => ({ tab: document.querySelector('[data-testid=inl-results]')?.dataset.tab, sel: document.querySelector('[data-testid=inl-right-tab-inspector]')?.getAttribute('aria-selected'), kept: JSON.parse(localStorage.getItem('inl.layout.v3') ?? 'null')?.rightTab }));
  ok(t.tab === 'inspector' && t.sel === 'true' && t.kept === 'inspector', '1440: the Inspector tab is kept across a reload (inl.layout.v3)', JSON.stringify(t));
  // The collapsed right panel: the frame's rail with a vertical label; it opens the panel again.
  await p.click('[data-testid=inl-toggle-right]');
  await p.waitForTimeout(250);
  const rail = await p.evaluate(() => {
    const r = document.querySelector('[data-testid=inl-right-rail]');
    const b = r?.getBoundingClientRect();
    const lab = r?.querySelector('button:last-child');
    return b ? { w: Math.round(b.width), r: Math.round(b.right), label: lab?.textContent ?? '', mode: lab ? getComputedStyle(lab).writingMode : '', panel: document.querySelector('[data-testid=inl-results]')?.hasAttribute('data-shown') } : null;
  });
  ok(rail && rail.w === 38 && rail.r === 1440 && rail.label === 'Inspector' && rail.mode === 'vertical-rl' && !rail.panel, '1440: the closed right panel is a 38 px rail at the right edge with the vertical label "Inspector"', JSON.stringify(rail));
  await p.click('[data-testid=inl-right-rail] button:last-child');
  await p.waitForTimeout(250);
  const back = await p.evaluate(() => ({ panel: document.querySelector('[data-testid=inl-results]')?.hasAttribute('data-shown'), rail: !!document.querySelector('[data-testid=inl-right-rail]') }));
  ok(back.panel && !back.rail, '1440: the rail\'s label opens the right panel again', JSON.stringify(back));
  ok(o.rec.errors.length === 0, 'W4b-1 1440: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();

  // A phone: Data, Results, Inspector, Tables; a row's press opens the Inspector sheet with the tabs in its head.
  const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const q = ph.page;
  await q.click('[data-testid=inl-start-example]');
  await waitSummary(q, { logs: 2, chip: false });
  const bar = await q.evaluate(() => [...document.querySelectorAll('[data-testid=inl-phone-nav] button')].map((e) => e.textContent));
  await q.evaluate(() => document.querySelector('[data-testid=inl-sheet-left]').click());
  await q.locator('[data-testid=inl-log-name]').first().click();
  const s = await until(q, (x) => x.target === 'log');
  const sheet = await q.evaluate(() => ({
    right: document.querySelector('[data-testid=inl-results]')?.hasAttribute('data-shown'),
    insp: document.querySelector('[data-testid=inl-sheet-inspector]')?.getAttribute('aria-expanded'),
    tabsInHead: !!document.querySelector('[data-testid=inl-results] > div:first-child [data-testid=inl-right-tabs]'),
    sw: document.documentElement.scrollWidth,
  }));
  ok(same(bar, ['Data', 'Results', 'Inspector', 'Tables']) && s.tab === 'inspector' && sheet.right && sheet.insp === 'true' && sheet.tabsInHead && sheet.sw <= 390,
    'phone 390: the bar Data, Results, Inspector, Tables; a row\'s press opens the Inspector sheet with the tabs in its head', JSON.stringify({ bar, s, sheet }));
  await q.evaluate(() => document.querySelector('[data-testid=inl-sheet-right]').click());
  await q.waitForTimeout(200);
  const res = await q.evaluate(() => ({ tab: document.querySelector('[data-testid=inl-results]')?.dataset.tab, right: document.querySelector('[data-testid=inl-sheet-right]')?.getAttribute('aria-expanded') }));
  ok(res.tab === 'results' && res.right === 'true', 'phone 390: Results opens the right sheet at the Results tab', JSON.stringify(res));
  ok(ph.rec.errors.length === 0, 'W4b-1 phone: no page error', ph.rec.errors.slice(0, 3).join(' '));
  await ph.context.close();
}
