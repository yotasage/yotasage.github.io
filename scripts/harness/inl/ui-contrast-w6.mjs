// Step W6 of docs/inl-dnl/milestones-5.md, part of area `contrast` (ui-contrast.mjs calls `layoutContrast` once per
// theme at 1440×900 on the example pair, with its `__contrast` measure in the page): phase 8's layout (D57–D65).
// - the left panel's tabs Data · Traces and the right panel's Results · Inspector, each chosen and not, hovered;
// - the Data tab: its heading, Open files, Paste, Example, the pair block, each log's name, trash (at rest and with the
//   row hovered) and ⋯; with nothing open (every log removed) the same row, "No logs open yet." and the recent logs;
// - the Traces tab: the hint, every row's eye shown and hidden, the names, inspect, the foot's buttons, and the marked
//   row (the trace open in the Inspector) told from the list around it;
// - the Inspector with a trace, a log and the pair opened: its head, every label, note, field, choice (the plotter's
//   PlSelect, whose title must be its whole shown value, W7) and button that is not disabled.
// Rows need text and icons ≥ 4.5:1 on their own background ('fg'); a chosen tab and the marked row also ≥ 3:1 from the
// surface around ('told'); a field's and a choice's boundary (border, inset ring or background) ≥ 3:1 ('edge', WCAG
// 1.4.11) where the control draws one.

const LEFT = ['inl-left-tab-data', 'inl-left-tab-traces'];
const RIGHT = ['inl-right-tab-results', 'inl-right-tab-inspector'];

async function rest(page) {
  await page.mouse.move(720, 600);
  await page.mouse.move(1, 1);
  await page.waitForTimeout(300);
}

const clickId = (page, id) => page.evaluate((id) => document.querySelector(`[data-testid=${id}]`)?.click(), id);

/** Both tabs of a tab list: each chosen and not, at rest and hovered. */
async function tabs(page, ids, theme, rows) {
  for (const pick of ids) {
    await clickId(page, pick);
    await rest(page);
    for (const id of ids) {
      for (const hover of [false, true]) {
        if (hover) {
          await page.hover(`[data-testid=${id}]`);
          await page.waitForTimeout(250);
        }
        const m = await page.evaluate((id) => {
          const el = document.querySelector(`[data-testid=${id}]`);
          return el && el.getClientRects().length ? { sel: el.getAttribute('aria-selected') === 'true', ...window.__contrast(el, 'text') } : null;
        }, id);
        if (!m) rows.push({ theme, what: id, state: 'missing', fg: 0, told: 0, need: 'present' });
        else rows.push({ theme, what: id, state: `${m.sel ? 'chosen' : 'not chosen'}${hover ? ', hovered' : ''}`, ...m, need: m.sel ? 'told' : 'fg' });
        if (hover) await rest(page);
      }
    }
  }
}

/** Every visible text, icon button, field and choice under `sel` (one row per name), as 'fg' rows; fields and choices also 'edge'. */
const scan = (page, sel, state) =>
  page.evaluate(([sel, state]) => {
    const root = document.querySelector(sel);
    if (!root || !root.getClientRects().length) return null;
    const out = [];
    const seen = new Set();
    for (const el of root.querySelectorAll('*')) {
      if (!el.getClientRects().length || el.closest('[aria-hidden=true]') || el.closest('svg')) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) continue;
      const field = el.matches('input[type=number], input[type=text], textarea, select, button[aria-haspopup=listbox]');
      const btn = el.matches('button:not(:disabled), a[href]');
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (!field && !btn && !own) continue;
      if (!btn && !field && el.closest('button:disabled')) continue;
      const kind = (btn || field) && el.querySelector('svg') && !el.textContent.replace(/\s+/g, '').length ? 'icon' : 'text';
      const name = `${el.dataset.testid || el.getAttribute('aria-label') || `${el.tagName.toLowerCase()} "${el.textContent.replace(/\s+/g, ' ').trim().slice(0, 18)}"`}`;
      if (seen.has(name)) continue;
      seen.add(name);
      const m = window.__contrast(el, kind);
      out.push({ what: name.slice(0, 38), state, ...m, need: 'fg' });
      if (field) out.push({ what: name.slice(0, 38), state: `${state}, boundary`, ...m, fg: Math.max(m.fg, 99), need: 'edge' });
      // W7 (BL474): a choice (the plotter's PlSelect) carries its whole shown value as its title, read when it is cut short.
      if (el.matches('button[role=combobox]') && el.title !== (el.firstElementChild?.textContent ?? '')) out.push({ what: name.slice(0, 38), state: `${state}, title "${el.title}"`, fg: 0, told: 0, need: 'present' });
    }
    return out;
  }, [sel, state]);

async function add(page, sel, state, theme, rows) {
  const r = await scan(page, sel, state);
  if (!r) rows.push({ theme, what: sel, state: `${state}: missing`, fg: 0, told: 0, need: 'present' });
  else for (const q of r) rows.push({ theme, ...q });
}

/** Waits until the Inspector shows a section with a heading (any target). */
const section = (page) =>
  page.waitForFunction(() => {
    const e = document.querySelector('#inl-right-panel-inspector');
    return !!e && !e.hidden && !!e.querySelector('[data-testid=inl-inspector-toggle-trace], [data-testid=inl-inspector-toggle-pair]');
  }, null, { timeout: 8000 }).then(() => true, () => false);

/** Phase 8's parts in one theme; returns rows as areaContrast's table takes them. */
export async function layoutContrast(page, theme) {
  const rows = [];
  // Both panels shown (the area may have flipped them).
  if (!(await page.locator('[data-testid=inl-left][data-shown]').count())) await clickId(page, 'inl-toggle-left');
  if (!(await page.locator('[data-testid=inl-results][data-shown]').count())) await clickId(page, 'inl-toggle-right');
  await rest(page);
  await tabs(page, LEFT, theme, rows);
  await tabs(page, RIGHT, theme, rows);

  // The Data tab with the pair open; the first log's trash and ⋯ also with its row hovered.
  await clickId(page, 'inl-left-tab-data');
  await clickId(page, 'inl-right-tab-results');
  await rest(page);
  await add(page, '[data-testid=inl-left-panel-data]', 'Data tab', theme, rows);
  await page.hover('[data-testid=inl-log] [data-testid=inl-log-name]');
  await page.waitForTimeout(250);
  for (const id of ['inl-log-remove', 'inl-log-menu']) {
    const m = await page.evaluate((id) => window.__contrast(document.querySelector(`[data-testid=inl-log] [data-testid=${id}]`), 'icon'), id);
    rows.push({ theme, what: id, state: 'row hovered', ...m, need: 'fg' });
  }
  await page.hover('[data-testid=inl-log] [data-testid=inl-log-remove]');
  await page.waitForTimeout(250);
  rows.push({ theme, what: 'inl-log-remove', state: 'hovered', ...(await page.evaluate(() => window.__contrast(document.querySelector('[data-testid=inl-log] [data-testid=inl-log-remove]'), 'icon'))), need: 'fg' });
  await rest(page);

  // The Traces tab: every eye shown, then the first hidden; the INL trace opened in the Inspector marks its row.
  await clickId(page, 'inl-left-tab-traces');
  await page.waitForSelector('[data-testid=inl-traces-list]', { timeout: 8000 }).catch(() => {});
  await rest(page);
  await add(page, '[data-testid=inl-left-panel-traces]', 'Traces, eyes on', theme, rows);
  const eye = await page.evaluate(() => document.querySelector('[data-testid=inl-trace-row] button[aria-pressed]')?.dataset.testid ?? null);
  if (eye) {
    await clickId(page, eye);
    await rest(page);
    const m = await page.evaluate((id) => {
      const b = document.querySelector(`[data-testid=${id}]`);
      const row = b.closest('[data-testid=inl-trace-row]');
      const name = row.querySelector('[data-testid^=inl-trace-name-]');
      return { b: { pressed: b.getAttribute('aria-pressed'), ...window.__contrast(b, 'icon') }, name: name ? window.__contrast(name, 'text') : null };
    }, eye);
    rows.push({ theme, what: `${eye} (eye)`, state: `off (aria-pressed ${m.b.pressed})`, ...m.b, need: 'fg' });
    if (m.name) rows.push({ theme, what: 'trace name, hidden', state: 'eye off', ...m.name, need: 'fg' });
    await clickId(page, eye);
    await rest(page);
  } else rows.push({ theme, what: 'trace eye', state: 'missing', fg: 0, told: 0, need: 'present' });
  await page.click('[data-testid=inl-trace-props-inl]').catch(() => {});
  const traceOpen = await section(page);
  await rest(page);
  const marked = await page.evaluate(() => {
    const row = document.querySelector('[data-testid=inl-trace-row][data-trace=inl]');
    if (!row) return null;
    const name = row.querySelector('[data-testid^=inl-trace-name-]');
    return { row: window.__contrast(row, 'text'), name: name ? window.__contrast(name, 'text') : null, cls: String(row.className) };
  });
  if (!marked || !/Selected/.test(marked.cls)) rows.push({ theme, what: 'marked trace row', state: 'missing', fg: 0, told: 0, need: 'present' });
  else {
    rows.push({ theme, what: 'marked trace row', state: 'Inspector open', ...marked.row, fg: Math.max(99, marked.row.fg), need: 'told' });
    if (marked.name) rows.push({ theme, what: 'marked row name', state: 'Inspector open', ...marked.name, need: 'fg' });
  }
  if (traceOpen) await add(page, '#inl-right-panel-inspector', 'Inspector, trace', theme, rows);
  else rows.push({ theme, what: 'Inspector, trace', state: 'missing', fg: 0, told: 0, need: 'present' });

  // A log and the pair opened by a row's press (D58).
  await clickId(page, 'inl-left-tab-data');
  await page.click('[data-testid=inl-log] [data-testid=inl-log-name]');
  if (await section(page)) {
    await rest(page);
    await add(page, '#inl-right-panel-inspector', 'Inspector, log', theme, rows);
  } else rows.push({ theme, what: 'Inspector, log', state: 'missing', fg: 0, told: 0, need: 'present' });
  await page.click('[data-testid=inl-pair] p');
  if (await section(page)) {
    await rest(page);
    await add(page, '#inl-right-panel-inspector', 'Inspector, pair', theme, rows);
  } else rows.push({ theme, what: 'Inspector, pair', state: 'missing', fg: 0, told: 0, need: 'present' });

  // The Results tab's rail as the right panel's first tab.
  await clickId(page, 'inl-right-tab-results');
  await rest(page);

  // Nothing open: every log removed by its trash; the Data tab (Open files the accent button, the recent logs).
  for (let i = 0; i < 6 && (await page.locator('[data-testid=inl-log]').count()); i++) {
    await clickId(page, 'inl-log-remove');
    await page.waitForTimeout(400);
  }
  await page.waitForFunction(() => !document.querySelector('[data-testid=inl-log]'), null, { timeout: 8000 }).catch(() => {});
  await rest(page);
  await add(page, '[data-testid=inl-left-panel-data]', 'Data tab, nothing open', theme, rows);
  return rows;
}
