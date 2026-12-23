// Step W4c of docs/inl-dnl/milestones-5.md (BL467), run by area `studio` through ui-rtabs.mjs: the Inspector's fields
// in the plotter's rows, label left and control right.
// - rowsCheck: at 1440×900 with a log opened, every field of the sections Trace, Data, Steps and Linearity (opened)
//   has its label left of its control with their boxes' vertical centres within 4 px, in the right panel at its
//   default 300 px and at its least width, 240 px (D62; set through inl.layout.v3). The plotter's Inspector, with a
//   trace inspected and its pane set to 240 px, is measured the same way first: its rows never put a control under its
//   label (a grid of 38 % and the rest), so INL's may not either.
// - with h.OUT: out/w4d-vs-plotter.png (was w4c-vs-plotter.png), the two Inspectors side by side in Dark at 1440 (INL
//   with log A opened, the plotter with its first trace inspected), 1000 px wide at most.
// Step W4d (BL468), choicesCheck: at 1440 with log A opened and every section open, no native `select` in the
// Inspector; every choice is the plotter's PlSelect (a role=combobox named by its row's `<label for>`) showing the text
// of its chosen option (as the old select did; a few checked against the words); the Inspector's buttons have the
// plotter's toolBtn weight, border width and colour and height (± 1 px; the plotter's measured in its own Inspector);
// a choice made with the keyboard (Down opens, Down moves, Enter chooses) and one with the mouse make one undo entry
// each (one Undo brings the value and the undo button's words back).
import { choiceText, choiceValue, openAllSections, openSection, sectionSel, showInspector, showLogs } from './ui-insp.mjs';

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
  const file = join(OUT, 'w4d-vs-plotter.png');
  if (a && b) {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 400 } });
    const p = await ctx.newPage();
    const img = (x) => `<img style="display:block;width:auto;max-width:480px" src="data:image/png;base64,${x.toString('base64')}">`;
    await p.setContent(`<html><body style="margin:0;background:#888"><div id="w" style="display:inline-flex;gap:8px;align-items:flex-start;padding:4px;max-width:992px">${img(a)}${img(b)}</div></body></html>`);
    await p.waitForFunction(() => [...document.images].every((i) => i.complete));
    await p.locator('#w').screenshot({ path: file });
    await ctx.close();
  }
  ok(!!(a && b), 'W4d shot in Dark: out/w4d-vs-plotter.png (INL\'s Inspector with log A, the plotter\'s with a trace)', file.split(/[\\/]/).pop());
}

/** In the page: the box and computed look of the button `e` (weight, border width and colour, height). */
function btnLook(e) {
  if (!e) return null;
  const c = getComputedStyle(e);
  return { id: e.dataset.testid ?? e.textContent.trim().slice(0, 20), weight: c.fontWeight, border: parseFloat(c.borderTopWidth), colour: c.borderTopColor, radius: c.borderTopLeftRadius, h: Math.round(e.getBoundingClientRect().height * 10) / 10 };
}

/** W4d (BL468): the Inspector's choices are the plotter's PlSelect, its buttons the plotter's toolBtn. */
export async function choicesCheck(browser, base, h) {
  const { ok } = h;
  console.log('\n--- W4d: the Inspector\'s choices and buttons in the plotter\'s look (BL468)');
  const pl = await plotterInspecting(browser, base, 'light');
  const plBtn = await pl.page.evaluate(btnLook.toString().replace(/^function btnLook/, '(function') + ')(document.querySelector("[data-testid=plotter-right-inspector] [data-testid=plotter-inspector-align]") ?? [...document.querySelectorAll("[data-testid=plotter-right-inspector] button")].find((b) => /toolBtn/.test(b.className) && !/Danger|Active|Primary/.test(b.className)))');
  await pl.context.close();
  const o = await inlInspecting(h, browser, base, 300);
  const p = o.page;
  await openAllSections(p);
  await p.waitForSelector('[data-testid=inl-insp-linearity]', { timeout: 15000 }).catch(() => {});
  // K15: the limits' "Per code range, curve, check" is a <details>, closed by default; its choices are checked open.
  await p.evaluate(() => document.querySelectorAll('[data-testid=inl-inspector] details:not([open])').forEach((d) => { d.open = true; }));
  await p.waitForTimeout(300);
  const seen = await p.evaluate(() => {
    const root = document.querySelector('[data-testid=inl-inspector]');
    const boxes = [...root.querySelectorAll('[role=combobox]')].map((b) => {
      const l = b.id ? root.querySelector(`label[for="${b.id}"]`) : null;
      // K15: a companion beside a labelled field (the limit's unit beside its number) is named by its own aria-label.
      let row = b.parentElement;
      for (let i = 0; i < 4 && row && !row.querySelector('label[for]'); i++) row = row.parentElement;
      const mate = row?.querySelector('label[for]');
      const companion = !l && !!b.getAttribute('aria-label') && !!mate && document.getElementById(mate.htmlFor) !== b;
      return { id: b.dataset.testid, value: b.dataset.value, text: b.textContent.trim(), button: b.tagName === 'BUTTON', named: (!!l && document.getElementById(l.htmlFor) === b) || companion, label: b.getAttribute('aria-label') ?? '' };
    });
    return { selects: root.querySelectorAll('select').length, sections: root.querySelectorAll('[data-testid^=inl-inspector-section-]').length, closed: root.querySelectorAll('[data-testid^=inl-inspector-toggle-][aria-expanded=false]').length, boxes };
  });
  // Each list opened: its chosen option (aria-selected) is the button's value and text.
  const lists = [];
  for (const b of seen.boxes) {
    const btn = p.locator(`[data-testid=inl-inspector] [data-testid=${b.id}]`);
    await btn.scrollIntoViewIfNeeded().catch(() => {});
    await btn.click({ timeout: 4000 }).catch(() => {});
    const r = await p.evaluate((id) => {
      const o = document.querySelector(`[data-testid=${id}-list] [role=option][aria-selected=true]`);
      return o ? { value: o.dataset.value, text: o.textContent.trim(), n: document.querySelectorAll(`[data-testid=${id}-list] [role=option]`).length } : null;
    }, b.id);
    await btn.press('Escape').catch(() => {});
    lists.push({ id: b.id, ok: !!r && r.value === b.value && r.text === b.text && r.n >= 2, r });
  }
  const want = { 'inl-set-line': 'end-point line (default)', 'inl-set-interval': '95 % interval (default)', 'inl-set-combine': 'Pooled (default)', 'inl-look-dash': 'Solid' };
  const byId = Object.fromEntries(seen.boxes.map((b) => [b.id, b]));
  const words = Object.entries(want).filter(([id, w]) => byId[id]?.text !== w);
  ok(seen.selects === 0 && seen.closed === 0 && seen.sections >= 8, `1440, log A, every section open (${seen.sections}): no native select in the Inspector`, JSON.stringify({ selects: seen.selects, closed: seen.closed }));
  ok(seen.boxes.length >= 12 && seen.boxes.every((b) => b.button && b.named && b.label) && lists.every((l) => l.ok) && words.length === 0,
    `every choice (${seen.boxes.length}) is the plotter's PlSelect: a role=combobox button named by its row's label, showing its chosen option's text (line, interval, combine, line style as the old words)`,
    JSON.stringify({ bad: seen.boxes.filter((b) => !(b.button && b.named && b.label)).slice(0, 3), lists: lists.filter((l) => !l.ok).slice(0, 3), words }));
  // The buttons: Reset this trace, and Default once Line is chosen with the keyboard.
  const undoTitle = () => p.evaluate(() => document.querySelector('[data-testid=inl-undo]')?.getAttribute('title') ?? '');
  const t0 = await undoTitle();
  const line = p.locator('[data-testid=inl-set-line]');
  await line.scrollIntoViewIfNeeded();
  // A scroll closes an open list (as in the plotter), and its event can come after the key that opened it: let it pass first.
  await p.waitForTimeout(250);
  await line.focus();
  // Each key waits for the one before it to show, as a person's do.
  await p.keyboard.press('ArrowDown');
  await p.waitForSelector('[data-testid=inl-set-line-list] [role=option]', { timeout: 5000 }).catch(() => {});
  await p.waitForTimeout(60);
  await p.keyboard.press('ArrowDown');
  await p.waitForTimeout(60);
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => document.querySelector('[data-testid=inl-set-line]')?.dataset.value === 'best', null, { timeout: 8000 }).catch(() => {});
  const k1 = { value: await p.evaluate(choiceValue, 'inl-set-line'), text: await p.evaluate(choiceText, 'inl-set-line'), undo: await undoTitle() };
  await p.waitForSelector('[data-testid=inl-set-line-reset]', { timeout: 5000 }).catch(() => {});
  const inlBtns = await p.evaluate(`(() => { const f = ${btnLook.toString()}; return ['inl-look-reset', 'inl-set-line-reset'].map((id) => f(document.querySelector('[data-testid=inl-inspector] [data-testid=' + id + ']'))); })()`);
  await p.click('[data-testid=inl-undo]', { timeout: 8000 }).catch(() => {});
  await p.waitForFunction(() => document.querySelector('[data-testid=inl-set-line]')?.dataset.value === 'terminal', null, { timeout: 8000 }).catch(() => {});
  const k2 = { value: await p.evaluate(choiceValue, 'inl-set-line'), undo: await undoTitle() };
  ok(k1.value === 'best' && !!k1.text && !/\(default\)/.test(k1.text) && k1.undo !== t0 && k2.value === 'terminal' && k2.undo === t0,
    'a choice with the keyboard (Line: Down opens, Down moves, Enter chooses) makes one undo entry: one Undo brings the value and the undo button\'s words back',
    JSON.stringify({ t0, k1, k2 }));
  const same = (a, b) => !!a && !!b && a.weight === b.weight && Math.abs(a.border - b.border) <= 1 && a.colour === b.colour && Math.abs(a.h - b.h) <= 1;
  ok(!!plBtn && inlBtns.every((b) => same(b, plBtn)),
    `the Inspector's buttons (Reset this trace, Default) have the plotter's toolBtn look: weight ${plBtn?.weight}, border ${plBtn?.border} px ${plBtn?.colour}, height ${plBtn?.h} px (± 1 px)`,
    JSON.stringify({ plotter: plBtn, inl: inlBtns }));
  // The mouse: Line style of the Trace section, its list opened and an option clicked.
  const m0 = await undoTitle();
  const dash = p.locator('[data-testid=inl-inspector] [data-testid=inl-look-dash]');
  await dash.scrollIntoViewIfNeeded();
  await p.waitForTimeout(250);
  await dash.click();
  await p.locator('[data-testid=inl-look-dash-list] [role=option][data-value=dashed]').click({ timeout: 5000 }).catch(() => {});
  await p.waitForFunction(() => document.querySelector('[data-testid=inl-look-dash]')?.dataset.value === 'dashed', null, { timeout: 8000 }).catch(() => {});
  const m1 = { value: await p.evaluate(choiceValue, 'inl-look-dash'), undo: await undoTitle() };
  await p.click('[data-testid=inl-undo]', { timeout: 8000 }).catch(() => {});
  await p.waitForFunction(() => document.querySelector('[data-testid=inl-look-dash]')?.dataset.value === 'solid', null, { timeout: 8000 }).catch(() => {});
  const m2 = { value: await p.evaluate(choiceValue, 'inl-look-dash'), undo: await undoTitle() };
  ok(m1.value === 'dashed' && m1.undo !== m0 && m2.value === 'solid' && m2.undo === m0,
    'a choice with the mouse (Line style: the list opened, Dashed clicked) makes one undo entry: one Undo brings Solid and the undo button\'s words back',
    JSON.stringify({ m0, m1, m2 }));
  ok(o.rec.errors.length === 0, 'W4d: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}
