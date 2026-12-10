// Step W4c of docs/inl-dnl/milestones-5.md (BL467), run by area `studio` through ui-rtabs.mjs: the Inspector's fields
// in the plotter's rows, label left and control right.
// - rowsCheck: at 1440×900 with a log opened, every field of the sections Trace, Data, Steps and Linearity (opened)
//   has its label left of its control with their boxes' vertical centres within 4 px, in the right panel at its
//   default 300 px and at its least width, 240 px (D62; set through inl.layout.v3). The plotter's Inspector, with a
//   trace inspected and its pane set to 240 px, is measured the same way first: its rows never put a control under its
//   label (a grid of 38 % and the rest), so INL's may not either.
// - with h.OUT: out/w4c-vs-plotter.png, the two Inspectors side by side in Dark at 1440 (INL with log A opened, the
//   plotter with its first trace inspected), 1000 px wide at most.
import { openSection, sectionSel, showInspector, showLogs } from './ui-insp.mjs';

const SECTIONS = ['trace', 'data', 'steps', 'linearity'];

/**
 * In the page: each row's label and control boxes under `roots` (selectors): `label[for]` with its control, the
 * plotter's group fields (a role=group whose first child is the label span, its second the control span) and info rows
 * (`dl > div` with dt and dd); for the plotter's `label` fields (no `for`) the label span and the control span.
 */
function rowsIn(roots) {
  const box = (e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? r : null;
  };
  const out = [];
  const add = (where, name, l, c) => {
    const a = l && box(l);
    const b = c && box(c);
    if (!a || !b) return;
    out.push({ where, name: name.trim().slice(0, 40), dy: Math.round(Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) * 10) / 10, left: a.right <= b.left + 1, under: b.top >= a.bottom - 1 });
  };
  for (const sel of roots) {
    const root = document.querySelector(sel);
    if (!root) continue;
    for (const l of root.querySelectorAll('label[for]')) add(sel, l.textContent ?? '', l, document.getElementById(l.htmlFor));
    for (const l of root.querySelectorAll('label:not([for])')) {
      const k = l.children;
      if (k.length === 2 && k[0].tagName === 'SPAN' && k[1].tagName === 'SPAN') add(sel, k[0].textContent ?? '', k[0], k[1]);
    }
    for (const g of root.querySelectorAll('[role=group]')) {
      const k = g.children;
      if (k.length === 2 && k[0].tagName === 'SPAN' && k[1].tagName === 'SPAN') add(sel, k[0].textContent ?? '', k[0], k[1]);
    }
    for (const d of root.querySelectorAll('dl > div')) add(sel, d.querySelector('dt')?.textContent ?? '', d.querySelector('dt'), d.querySelector('dd'));
  }
  return out;
}

const bad = (rows) => rows.filter((r) => r.dy > 4 || !r.left);

/** The plotter's Inspector with its first trace inspected at 1440×900 in `theme`. */
async function plotterInspecting(browser, base, theme) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript((th) => {
    try { localStorage.setItem('site.theme', th); } catch { /* no storage */ }
  }, theme);
  const page = await context.newPage();
  await page.goto(`${base}/plotter/main`, { waitUntil: 'load' });
  await page.locator('[data-testid=plotter-start-examples] button').first().click({ timeout: 30000 });
  await page.locator('[data-testid=plotter-start]').waitFor({ state: 'detached', timeout: 30000 }).catch(() => {});
  await page.evaluate(() => document.querySelector('[data-testid=sidebar-tab-traces]')?.click());
  await page.locator('[data-testid=plotter-trace-inspect]').first().click({ timeout: 20000 });
  await page.waitForSelector('[data-testid=plotter-right-inspector][data-target=trace] [data-testid^=plotter-inspector-section-]', { timeout: 10000 }).catch(() => {});
  await page.mouse.move(2, 880);
  await page.waitForTimeout(400);
  return { context, page };
}

/** INL at 1440×900 with the example, the right panel `right` px wide, log A opened and `SECTIONS` open. */
async function inlInspecting(h, browser, base, right, theme = null) {
  const o = await h.openPage(browser, base, { viewport: { width: 1440, height: 900 } });
  const p = o.page;
  await p.evaluate(([w, th]) => {
    localStorage.setItem('inl.layout.v3', JSON.stringify({ right: w, rightOpen: true, rightTab: 'inspector' }));
    if (th) localStorage.setItem('site.theme', th);
  }, [right, theme]);
  await p.reload({ waitUntil: 'load' });
  if (theme) await p.waitForFunction((th) => document.documentElement.dataset.dsTheme === th, theme, { timeout: 10000 }).catch(() => {});
  await p.click('[data-testid=inl-start-example]');
  await h.waitSummary(p, { logs: 2 });
  await showLogs(p);
  await p.locator('[data-testid=inl-log-name]').first().click();
  await p.waitForFunction(() => document.querySelector('[data-testid=inl-inspector]')?.dataset.target === 'log', null, { timeout: 8000 }).catch(() => {});
  await showInspector(p);
  return o;
}

export async function rowsCheck(browser, base, h) {
  const { ok } = h;
  console.log('\n--- W4c: the Inspector\'s fields in the plotter\'s rows (BL467)');
  // The plotter's rule at 240 px: measured, not assumed.
  const pl = await plotterInspecting(browser, base, 'light');
  await pl.page.evaluate(() => {
    const pane = document.getElementById('plotter-right-pane');
    if (pane) pane.style.width = '240px';
  });
  await pl.page.waitForTimeout(200);
  const plRows = await pl.page.evaluate(rowsIn, ['[data-testid=plotter-right-inspector]']);
  const plW = await pl.page.evaluate(() => Math.round(document.querySelector('[data-testid=plotter-right-inspector]')?.getBoundingClientRect().width ?? 0));
  const plUnder = plRows.filter((r) => r.under).length;
  ok(plRows.length >= 5 && bad(plRows).length === 0 && plUnder === 0, `the plotter's Inspector at ${plW} px: ${plRows.length} rows, each label left of its control on one line (none under its label)`, JSON.stringify(bad(plRows).slice(0, 4)));
  await pl.context.close();
  for (const right of [300, 240]) {
    const o = await inlInspecting(h, browser, base, right);
    const p = o.page;
    for (const id of SECTIONS) await openSection(p, id);
    await p.waitForSelector('[data-testid=inl-insp-steps]', { timeout: 15000 }).catch(() => {});
    await p.waitForSelector('[data-testid=inl-insp-linearity]', { timeout: 15000 }).catch(() => {});
    await p.waitForTimeout(300);
    const w = await p.evaluate(() => Math.round(document.querySelector('[data-testid=inl-inspector]')?.getBoundingClientRect().width ?? 0));
    const rows = await p.evaluate(rowsIn, SECTIONS.map(sectionSel));
    const per = Object.fromEntries(SECTIONS.map((id) => [id, rows.filter((r) => r.where === sectionSel(id)).length]));
    const worst = Math.max(0, ...rows.map((r) => r.dy));
    ok(SECTIONS.every((id) => per[id] >= 1) && bad(rows).length === 0 && rows.every((r) => !r.under),
      `1440, right panel ${right} px (the Inspector ${w} px): every field of Trace, Data, Steps and Linearity has its label left of its control, centres within 4 px (${rows.length} rows, worst ${worst} px)`,
      JSON.stringify({ per, bad: bad(rows).slice(0, 5) }));
    ok(o.rec.errors.length === 0, `W4c ${right} px: no page error`, o.rec.errors.slice(0, 3).join(' '));
    await o.context.close();
  }
}

/** out/w4c-vs-plotter.png: INL's Inspector (log A) beside the plotter's (a trace), both in Dark at 1440. */
export async function rowsShot(browser, base, h) {
  const { ok, OUT, join } = h;
  const o = await inlInspecting(h, browser, base, 300, 'dark');
  await o.page.mouse.move(5, 5);
  await o.page.waitForTimeout(500);
  const cut = async (page, sel) => {
    const b = await page.evaluate((q) => {
      const r = document.querySelector(q)?.getBoundingClientRect();
      return r ? { x: r.left, y: r.top, width: r.width, height: Math.min(r.bottom, innerHeight) - r.top } : null;
    }, sel);
    return b ? page.screenshot({ clip: b }) : null;
  };
  const a = await cut(o.page, '[data-testid=inl-inspector]');
  await o.context.close();
  const pl = await plotterInspecting(browser, base, 'dark');
  const b = await cut(pl.page, '[data-testid=plotter-right-inspector]');
  await pl.context.close();
  const file = join(OUT, 'w4c-vs-plotter.png');
  if (a && b) {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 400 } });
    const p = await ctx.newPage();
    const img = (x) => `<img style="display:block;width:auto;max-width:480px" src="data:image/png;base64,${x.toString('base64')}">`;
    await p.setContent(`<html><body style="margin:0;background:#888"><div id="w" style="display:inline-flex;gap:8px;align-items:flex-start;padding:4px;max-width:992px">${img(a)}${img(b)}</div></body></html>`);
    await p.waitForFunction(() => [...document.images].every((i) => i.complete));
    await p.locator('#w').screenshot({ path: file });
    await ctx.close();
  }
  ok(!!(a && b), 'W4c shot in Dark: out/w4c-vs-plotter.png (INL\'s Inspector with log A, the plotter\'s with a trace)', file.split(/[\\/]/).pop());
}
