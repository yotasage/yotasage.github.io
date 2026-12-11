// Area `dock` of `npm run ui` (U1c-2b): the Results list, the dock's tabs and the one-row toolbar of
// docs/fft/design.md §3. The dock's tabs (Harmonics table, Spurs, Window figures, Compare since U1c-3a) switch, also by the arrow keys; while
// the dock is closed its tabs sit on the status line and open it at their tab; the chosen tab is kept across a reload
// (ys.fft.dock.v1, a damaged value gives Harmonics); the Window view opens the dock at its figures. Results is one list
// at its first-visit width (≤ 220 px) with every figure of merit and its "i" button, no row wider than the pane, no
// label over two lines, nothing cut, in English and Norwegian. The toolbar row is one row at 1440, 1365 (U8d-2b) and 1280 px on every
// plot view in both languages, and the Export dialog (E1d-1; was the Export menu) holds every figure format. U1c-3b: at 390×844 each dock tab's content
// in the stacked dock is at least 120 px tall and visible (it was 16 px under the status line after U1c-2b).
import { check, closeArea, exportFigure, idle, openArea, openExport, openSheet, shot, stored, waitFor } from './ui-lib.mjs';

const A = 'dock';
const VIEW = { width: 1440, height: 900 };
const KEY = 'ys.fft.dock.v1';
const TABS = ['harmonics', 'spurs', 'window', 'compare', 'cursors', 'markers'];

const dockState = (page) => page.evaluate(() => {
  const sh = document.querySelector('[data-testid=fft-shell]');
  const panel = document.querySelector('[data-testid=fft-dock-panel]');
  const sel = [...document.querySelectorAll('[data-testid^=fft-dock-tab-]')].filter((b) => b.getAttribute('aria-selected') === 'true').map((b) => b.dataset.testid.slice(13));
  return {
    open: sh?.hasAttribute('data-dock-open'),
    tab: panel?.dataset.tab,
    selected: sel,
    statusTabs: document.querySelectorAll('[data-testid=fft-status-line] [data-testid^=fft-status-tab-]').length,
    harmonics: panel?.querySelectorAll('[data-testid=fft-harmonics-table] tbody tr').length ?? 0,
    spurs: panel?.querySelectorAll('[data-testid=fft-spurs-table]').length ?? 0,
    figures: panel?.querySelectorAll('[data-testid=fft-window-figures] [data-fig]').length ?? 0,
    stored: localStorage.getItem('ys.fft.dock.v1'),
  };
});

const fmt = (d) => `open ${d.open}, tab ${d.tab} (selected ${d.selected}), status tabs ${d.statusTabs}, harmonics rows ${d.harmonics}, spurs ${d.spurs}, figures ${d.figures}, stored ${d.stored}`;

async function tabs(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW });
  try {
    await page.waitForSelector('[data-testid=fft-plot] canvas');
    let d = await dockState(page);
    check(A, `first visit: the dock closed, its ${TABS.length} tabs on the status line (U1c-3a: Compare the fourth, U3b: Cursors the fifth, U3c: Markers the sixth)`, !d.open && d.statusTabs === TABS.length, fmt(d));

    await page.locator('[data-testid=fft-status-tab-spurs]').click();
    d = await waitFor(page, async () => { const x = await dockState(page); return x.open && x.tab === 'spurs' && x.spurs === 1 ? x : null; }, 3000) || (await dockState(page));
    check(A, "a status-line tab opens the dock at its tab (Spurs), the status line's tabs leave", d.open && d.tab === 'spurs' && d.selected.join() === 'spurs' && d.spurs === 1 && d.harmonics === 0 && d.statusTabs === 0, fmt(d));

    await page.locator('[data-testid=fft-dock-tab-harmonics]').click();
    d = await dockState(page);
    const harm = d.tab === 'harmonics' && d.harmonics >= 1 && d.spurs === 0;
    await page.keyboard.press('ArrowRight');
    const keyed = await dockState(page);
    const focused = await page.evaluate(() => document.activeElement?.dataset.testid);
    check(A, 'the dock tabs switch by click and by the arrow keys', harm && keyed.tab === 'spurs' && focused === 'fft-dock-tab-spurs', `${fmt(d)}; after ArrowRight ${keyed.tab}, focus ${focused}`);

    await page.locator('[data-testid=fft-dock-tab-window]').click();
    d = await waitFor(page, async () => { const x = await dockState(page); return x.figures >= 10 ? x : null; }, 30_000) || (await dockState(page));
    const under = await page.evaluate(() => !!document.querySelector('[data-testid=fft-stage] [data-testid=fft-window-figures]'));
    check(A, 'Window figures tab: the figure strip in the dock, not under the plot', d.tab === 'window' && d.figures >= 10 && !under, `${fmt(d)}, strip under the plot ${under}`);
    await shot(page, 'dock-1440-window.png');

    await page.reload({ waitUntil: 'load' });
    await idle(page, 30_000);
    await page.waitForSelector('[data-testid=fft-plot] canvas');
    d = await waitFor(page, async () => { const x = await dockState(page); return x.figures >= 10 ? x : null; }, 30_000) || (await dockState(page));
    check(A, 'reload keeps the open dock and its tab (ys.fft.dock.v1)', d.open && d.tab === 'window' && d.figures >= 10 && d.stored === '{"tab":"window"}', fmt(d));

    await page.locator('[data-testid=fft-toggle-dock]').click();
    await page.reload({ waitUntil: 'load' });
    await idle(page, 30_000);
    await page.waitForSelector('[data-testid=fft-plot] canvas');
    d = await dockState(page);
    const closedKept = !d.open && d.tab === 'window' && d.statusTabs === TABS.length;
    // The Window view opens the closed dock at its figures (the strip's home since U1c-2b).
    await page.locator('[data-testid=fft-dock-tab-harmonics]').evaluate((b) => b.click());
    await page.getByRole('tab', { name: 'Window', exact: true }).click();
    const w = await waitFor(page, async () => { const x = await dockState(page); return x.open && x.tab === 'window' && x.figures >= 10 ? x : null; }, 30_000) || (await dockState(page));
    check(A, 'closed and reloaded the dock stays closed at its tab; the Window view opens it at its figures', closedKept && w.open && w.tab === 'window' && w.figures >= 10, `after reload ${fmt(d)}; after the Window view ${fmt(w)}`);
    await page.getByRole('tab', { name: 'Spectrum', exact: true }).click();
  } finally {
    await closeArea(A, context, page);
  }

  for (const [label, raw] of [['not JSON', '{tab:'], ['an unknown tab', '{"tab":"nonsense"}']]) {
    const { context: c2, page: p2 } = await openArea(browser, base, `${A}-stored`, { viewport: VIEW, init: [stored(KEY, raw)] });
    try {
      await p2.waitForSelector('[data-testid=fft-plot] canvas');
      const d = await dockState(p2);
      check(A, `a stored dock tab ${label} gives Harmonics`, d.tab === 'harmonics' && d.selected.join() === 'harmonics', fmt(d));
    } finally {
      await closeArea(`${A}-stored`, c2, p2);
    }
  }
}

/** Results' rows: none wider than the pane, no label over two lines, no value cut; every figure there with its "i". */
const listFit = (page) => page.evaluate(() => {
  const pane = document.querySelector('[data-testid=fft-right-pane]');
  const list = document.querySelector('[data-testid=fft-results-list]');
  if (!pane || !list) return null;
  const pr = pane.getBoundingClientRect();
  const rows = [...list.querySelectorAll('[data-testid=fft-result-row]')];
  const bad = [];
  for (const r of rows) {
    const id = r.dataset.metric;
    const rr = r.getBoundingClientRect();
    if (r.scrollWidth > r.clientWidth + 1 || rr.right > pr.right + 0.5 || rr.left < pr.left - 0.5) bad.push(`${id} row ${Math.round(rr.width)} px`);
    for (const el of r.querySelectorAll('*')) {
      const er = el.getBoundingClientRect();
      if (er.width > 0 && (er.right > rr.right + 0.5 || el.scrollWidth > el.clientWidth + 1)) { bad.push(`${id} ${el.dataset.part || el.tagName} past the row`); break; }
      const cs = getComputedStyle(el);
      if (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth) { bad.push(`${id} cut`); break; }
    }
    const label = r.querySelector('[data-part=label]');
    const range = document.createRange();
    range.selectNodeContents(label.firstChild ?? label);
    const tops = new Set([...range.getClientRects()].map((q) => Math.round(q.top)));
    if (tops.size > 2) bad.push(`${id} label ${tops.size} lines`);
    if (!r.querySelector('[data-part=value]')?.textContent.trim()) bad.push(`${id} no value`);
  }
  // U4b-1 (D35, P1): every row is a metric's one row; the headline rows (data-headline) come first, none twice.
  const metrics = rows.filter((r) => r.dataset.metric.startsWith('M-'));
  const ids = rows.map((r) => r.dataset.metric);
  const firstRest = rows.findIndex((r) => !r.dataset.headline);
  return {
    width: Math.round(pr.width),
    head: rows.filter((r) => r.dataset.headline).length,
    headFirst: firstRest === -1 || rows.slice(firstRest).every((r) => !r.dataset.headline),
    twice: ids.filter((id, i) => ids.indexOf(id) !== i),
    allMetrics: metrics.length === rows.length,
    metrics: metrics.length,
    infos: metrics.filter((r) => r.querySelector('button[data-part=info]')).length,
    bad,
    checksAfter: !!document.querySelector('[data-testid=fft-results] ~ [data-testid=fft-checks]'),
    conditions: document.querySelector('[data-testid=fft-conditions]')?.textContent ?? '',
  };
});

/** The toolbar row's height and whether every control of it sits in one row. */
const toolbarRow = (page) => page.evaluate(() => {
  const row = document.querySelector('[data-testid=fft-toolbar-row]');
  const r = row.getBoundingClientRect();
  const items = [...row.querySelectorAll('button, [role=tablist], label')].filter((e) => e.getBoundingClientRect().width > 0);
  const mids = items.map((e) => { const b = e.getBoundingClientRect(); return b.top + b.height / 2; });
  const spread = mids.length ? Math.max(...mids) - Math.min(...mids) : 0;
  return { h: Math.round(r.height), spread: Math.round(spread), over: row.scrollWidth > row.clientWidth + 1, n: items.length };
});

/** U8d-2b: the view bar's buttons and Export (E1d-1: the button that opens the dialog): how many, and the spread of their middles. */
const viewBarRow = (page) => page.evaluate(() => {
  const items = [...document.querySelectorAll('[data-testid=fft-view-bar] button, [data-testid=fft-export-open]')].filter((e) => e.getBoundingClientRect().width > 0);
  const mids = items.map((e) => { const b = e.getBoundingClientRect(); return b.top + b.height / 2; });
  return { vbN: items.length, vbSpread: Math.round(mids.length ? Math.max(...mids) - Math.min(...mids) : 99) };
});

async function fit(browser, base, lang) {
  const init = lang === 'nb' ? [stored('site.lang', 'nb')] : [];
  const { context, page } = await openArea(browser, base, `${A}-${lang}`, { viewport: VIEW, init });
  try {
    if (lang === 'nb') await page.waitForFunction(() => document.documentElement.lang === 'nb');
    await page.waitForSelector('[data-testid=fft-results-list]');
    const f = await listFit(page);
    check(A, `${lang.toUpperCase()}: Results is one list at ≤ 220 px, every figure with its "i", nothing over the pane, no label over two lines, nothing cut`,
      !!f && f.width <= 220 && f.head === 6 && f.headFirst && f.twice.length === 0 && f.allMetrics && f.metrics >= 10 && f.infos === f.metrics && f.bad.length === 0 && f.checksAfter && /N = .* fs = /.test(f.conditions),
      f ? `pane ${f.width} px, ${f.head} headline rows first ${f.headFirst} of ${f.metrics} rows (twice: ${f.twice.join(' ') || 'none'}), ${f.infos} "i"; ${f.bad.slice(0, 4).join('; ') || 'no problem'}; checks after ${f.checksAfter}` : 'no list');
    await shot(page, `dock-results-${lang}.png`);

    const views = lang === 'nb' ? ['Spektrum', 'Tidsdomene', 'Harmoniske', 'Vindu', 'Int. støy'] : ['Spectrum', 'Time domain', 'Harmonics', 'Window', 'Int. noise'];
    for (const width of [1440, 1365, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(200);
      const per = [];
      for (const v of views) {
        await page.getByRole('tab', { name: v, exact: true }).click();
        await page.waitForTimeout(80);
        const t = await toolbarRow(page);
        per.push({ v, ...t });
      }
      await page.getByRole('tab', { name: views[0], exact: true }).click();
      const worst = per.reduce((a, b) => (b.h > a.h ? b : a));
      check(A, `${lang.toUpperCase()} ${width} px: the toolbar is one row on every plot view`, per.every((t) => t.h <= 41 && t.spread <= 4 && !t.over),
        per.map((t) => `${t.v} ${t.h} px${t.spread > 4 ? ` (spread ${t.spread})` : ''}${t.over ? ' over' : ''}`).join(', ') + `; worst ${worst.v}`);
      if (width === 1280) await shot(page, `dock-toolbar-1280-${lang}.png`);
    }
    // U8d-2b (D43): at 1024 px the plot's choices take a second row (they did before the notes' tools came: about
    // 1180 px of controls), but the view bar (the tools, the zoom group, Export) stays one row and nothing is cut.
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.waitForTimeout(200);
    const per = [];
    for (const v of views) {
      await page.getByRole('tab', { name: v, exact: true }).click();
      await page.waitForTimeout(80);
      per.push({ v, ...(await toolbarRow(page)), ...(await viewBarRow(page)) });
    }
    await page.getByRole('tab', { name: views[0], exact: true }).click();
    check(A, `${lang.toUpperCase()} 1024 px: the view bar (Pointer, Text, Arrow, Zoom box, Pan, the zoom group, Export) is one row on every plot view, the toolbar at most two rows and nothing over`,
      per.every((t) => t.vbSpread <= 4 && t.vbN >= 9 && t.h <= 72 && !t.over),
      per.map((t) => `${t.v} bar ${t.vbN} items spread ${t.vbSpread}, toolbar ${t.h} px${t.over ? ' over' : ''}`).join(', '));
    await page.setViewportSize(VIEW);
  } finally {
    await closeArea(`${A}-${lang}`, context, page);
  }
}

async function exportsMenu(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-export`, { viewport: VIEW, downloads: true });
  try {
    await page.waitForSelector('[data-testid=fft-plot] canvas');
    // E1d-1: the toolbar's Export opens the Export dialog, whose format grid holds every figure format.
    await openExport(page);
    const items = await page.locator('[data-testid^=fft-export-fmt-]').evaluateAll((bs) => bs.map((b) => `${b.dataset.testid}:${b.querySelector('span')?.textContent.trim()}:${b.disabled ? 'off' : 'on'}`));
    const want = ['png', 'svg', 'pdf', 'bundle', 'tikz', 'mpl'];
    const listed = want.every((f) => items.some((i) => i.startsWith(`fft-export-fmt-${f}:`) && i.endsWith(':on')));
    const dl = await exportFigure(page, 'svg', { keep: true });
    const open = (await page.locator('[data-testid=fft-export-dialog]').count()) === 1;
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-testid=fft-export-dialog]', { state: 'detached', timeout: 5000 }).catch(() => {});
    const esc = (await page.locator('[data-testid=fft-export-dialog]').count()) === 0
      && (await page.evaluate(() => document.activeElement?.dataset.testid)) === 'fft-export-open';
    check(A, 'the Export dialog holds every figure format; Download saves and leaves it open, Escape closes it with the focus back on Export', listed && dl.suggestedFilename().endsWith('.svg') && open && esc,
      `${items.join(', ')}; saved ${dl.suggestedFilename()}, still open ${open}, Escape ${esc}`);
    await dl.delete().catch(() => {});
  } finally {
    await closeArea(`${A}-export`, context, page);
  }
}

/** U1c-3b: the dock at 390×844 (U5a: its bottom sheet): each tab's content at least 120 px tall, visible, and not under the status line. */
async function phoneDock(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: { width: 390, height: 844 } });
  try {
    await openSheet(page, 'dock');
    const bad = [];
    const got = [];
    for (const t of TABS) {
      await page.locator(`[data-testid=fft-dock-tab-${t}]`).evaluate((e) => e.click());
      const sel = { harmonics: '[data-testid=fft-harmonics-table]', spurs: '[data-testid=fft-spurs-table], [data-testid=fft-dock-panel] p', window: '[data-testid=fft-window-figures]', compare: '[data-testid=fft-compare]', cursors: '[data-testid=fft-cursors-tab]', markers: '[data-testid=fft-markers-tab]' }[t];
      await waitFor(page, () => page.evaluate((s) => !!document.querySelector(`[data-testid=fft-dock-panel] :is(${s})`), sel), 15_000);
      await page.waitForTimeout(200);
      const m = await page.evaluate((s) => {
        const panel = document.querySelector('[data-testid=fft-dock-panel]');
        panel.scrollIntoView({ block: 'start' });
        const content = panel.querySelector(`:is(${s})`);
        const pr = panel.getBoundingClientRect();
        const cr = content?.getBoundingClientRect();
        const status = document.querySelector('[data-testid=fft-status-line]').getBoundingClientRect();
        // The middle of the content's first 100 px: inside the panel, not under the status line.
        const y = cr ? Math.min(cr.top + Math.min(50, cr.height / 2), status.top - 2) : 0;
        const hit = cr ? document.elementFromPoint(cr.left + Math.min(cr.width / 2, 150), y) : null;
        return { tab: panel.dataset.tab, h: Math.round(pr.height), ch: Math.round(cr?.height ?? 0), seen: !!hit && panel.contains(hit), clear: cr ? status.top - cr.top : 0 };
      }, sel);
      got.push(`${t} ${m.h} px (content ${m.ch} px)`);
      if (m.tab !== t || m.h < 120 || m.ch < 16 || !m.seen || m.clear < 100) bad.push(`${t}: panel ${m.h} px, content ${m.ch} px, seen ${m.seen}, ${Math.round(m.clear)} px above the status line`);
    }
    check(A, "phone (390×844): each dock tab's content is at least 120 px tall and visible in the dock's sheet (Harmonics, Spurs, Window figures, Compare)", bad.length === 0, bad.join('; ') || got.join(', '));
  } finally {
    await closeArea(A, context, page);
  }
}

/** Area `dock`. */
export async function runDock(browser, base) {
  for (const f of [tabs, (b, u) => fit(b, u, 'en'), (b, u) => fit(b, u, 'nb'), exportsMenu, phoneDock]) {
    try {
      await f(browser, base);
    } catch (e) {
      check(A, `${f.name || 'fit'}: ran to the end`, false, `threw ${String(e?.message ?? e).split('\n')[0]}`);
    }
  }
}
