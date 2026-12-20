// Area `toolbar` (step W1 of docs/inl-dnl/milestones-5.md, D57): the chart's view tools and its export are one fixed
// group of the toolbar row. On the empty page, the example before its first result (two logs, the pair not yet
// accepted), the accepted pair and the ADC fixture (`?inlFixture=adc`), on every tab (Sweep, the strip's tabs, each
// More ▾ chart; Sweep, Code histogram and Transition levels on the ADC box), at 1440, 1280 and 1024 px in English and
// Norwegian: every tool's rectangle (`inl-tool-v|h|z`, `inl-tool-notes`, `inl-view-back|fwd`, `inl-fit`,
// `inl-chart-traces`, the export) the same within 0.5 px, in the plotter's order Fit · Back · Forward | Select · Pan ·
// Zoom box · Notes ▾ | Traces · export, in the toolbar row, the row not scrolling at 1024 (the source switch gives way),
// the export named after the tab (`inl-sweep-export`, `inl-chart-export`, `inl-adc-export`) and, where its slot holds
// no figure, disabled with its reason as tooltip (E6: a plain button, enabled with 'Open this chart in the Export tab…'). At 390 the same group in the same order on a toolbar line of its own
// (`inl-toolbar-view`), one row, nothing of the page overflowing sideways, the stage's strip one line. Writes the shots
// out/w1-toolbar-<light|dark|hc>-1440.png (the top of the page, downscaled to 1000 px wide) and out/w1-toolbar-390.png.
// The owner's word (2026-12-10): the toolbar equal to the plotter's. At 1440 in each theme, against /plotter/main with its
// first example, through getComputedStyle: a tool button's box, the gaps in and between groups, the group's hairline,
// a pressed button's look (equal, or D50's accent ink where the plotter still has its accent-ink: then marked, not
// failed), a disabled button's opacity, and the shared icons' SVG (viewBox and paths); a pressed button's icon contrast
// on its tint in both tools (and the plotter's with --pl-accent-ink, BL450's before). Prints the table; writes
// out/w1-vs-plotter-1440.png (both toolbars, one above the other, 1000 px wide).

import { chartTab, stripKinds } from './ui-strip.mjs';
import { pickChoice } from './ui-insp.mjs';

// The plotter's order (owner, 2026-12-10): View (Fit, Back, Forward), Tools (Select, Pan, Zoom box, Notes ▾), then Traces and the export.
const IDS = ['inl-fit', 'inl-view-back', 'inl-view-fwd', 'inl-tool-v', 'inl-tool-h', 'inl-tool-z', 'inl-tool-notes', 'inl-chart-traces', 'export'];
const WIDTHS = [1440, 1280, 1024, 390];
const LANGS = ['en', 'nb'];
const THEMES = ['light', 'dark', 'hc'];
const OPEN_TAB = { en: 'Open this chart in the Export tab, with its zoom, looks and notes', nb: 'Åpne denne grafen i Eksport-fanen, med zoom, utseende og notater' };
const NO_FIGURE = { en: 'Export chart: nothing to export until this chart has a result', nb: 'Eksporter graf: ingenting å eksportere før denne grafen har et resultat' };

/** A fresh context in `lang` and `theme` (in localStorage before the page's scripts) at 1440×900. */
async function openCtx(browser, base, { lang = 'en', theme = null } = {}, query = '') {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(({ lang, theme }) => {
    try {
      localStorage.setItem('site.lang', lang);
      if (theme) localStorage.setItem('site.theme', theme);
    } catch {
      /* no storage */
    }
  }, { lang, theme });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  await page.goto(`${base}/inl-dnl/main${query}`, { waitUntil: 'load' });
  await page.locator('[data-testid=inl-shell]').waitFor({ timeout: 30000 });
  return { context, page, errors };
}

/** The group's measures: each tool's rectangle, the export's name and state, the line it is on, the overflows. */
const measure = (page) =>
  page.evaluate((ids) => {
    const box = (el) => {
      if (!el || !el.getClientRects().length) return null;
      const b = el.getBoundingClientRect();
      return [b.x, b.y, b.width, b.height];
    };
    const group = document.querySelector('[data-testid=inl-view-tools]');
    const ex = group?.querySelector('[data-testid$=-export]') ?? null;
    const rects = {};
    for (const id of ids) rects[id] = id === 'export' ? box(ex) : box(group?.querySelector(`[data-testid=${id}]`));
    const line = group?.closest('[role=toolbar]') ?? null;
    const row = document.querySelector('[data-testid=inl-toolbar]');
    const bar = document.querySelector('[data-testid=inl-charts] > div:first-child');
    const sel = document.querySelector('[data-testid=inl-chart-source]');
    const undo = document.querySelector('[data-testid=inl-undo]');
    return {
      rects,
      // E6: a plain button; its tooltip is its wrap's (the reason while disabled, else 'Open this chart in the Export tab…').
      ex: ex ? { id: ex.dataset.testid, off: ex.disabled, title: ex.title || ex.closest('[data-testid$=-wrap]')?.title || '', menu: ex.hasAttribute('aria-haspopup') } : null,
      line: line?.dataset.testid ?? null,
      lineCut: line ? line.scrollWidth - line.clientWidth : null,
      rowCut: row ? row.scrollWidth - row.clientWidth : null,
      sourceBeforeUndo: sel && undo ? sel.getBoundingClientRect().right <= undo.getBoundingClientRect().left + 0.5 : null,
      pageCut: document.documentElement.scrollWidth - innerWidth,
      strip: bar ? Math.round(bar.getBoundingClientRect().height) : null,
    };
  }, IDS);

const delta = (a, b) => {
  let d = 0;
  for (const id of IDS) {
    if (!a[id] || !b[id]) return Infinity;
    for (let i = 0; i < 4; i++) d = Math.max(d, Math.abs(a[id][i] - b[id][i]));
  }
  return d;
};

/** In order along one row: each tool to the right of the one before, every top the same within 0.5 px. */
const inOrder = (r) => IDS.every((id, i) => r[id] && (i === 0 || (r[id][0] >= r[IDS[i - 1]][0] + r[IDS[i - 1]][2] - 0.5 && Math.abs(r[id][1] - r[IDS[0]][1]) <= 0.5)));

async function until(page, fn, arg, ms) {
  return page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
}

/** Shows a tab and waits for the export to be named after it. */
async function show(page, tab, exportId) {
  if (tab === 'sweep') await page.click('[data-testid=inl-chart-tab-sweep]');
  else if (tab.startsWith('adc-')) await page.click(`[data-testid=inl-adc-tab-${tab.slice(4)}]`);
  else if (!(await chartTab(page, tab))) return false;
  const named = await until(page, (id) => !!document.querySelector(`[data-testid=inl-view-tools] [data-testid=${id}]`), exportId, 8000);
  await page.waitForTimeout(150);
  return named;
}

/** Every tab of the state shown, with the export each should name. */
async function tabsOf(page, adc) {
  if (adc) {
    const k = await page.evaluate(() => [...document.querySelectorAll('[data-testid^=inl-adc-tab-]')].map((b) => b.dataset.testid.slice('inl-adc-tab-'.length)));
    return [['sweep', 'inl-sweep-export'], ...k.map((x) => [`adc-${x}`, 'inl-adc-export'])];
  }
  const has = await page.locator('[data-testid=inl-chart-tab-sweep]').count();
  return [...(has ? [['sweep', 'inl-sweep-export']] : []), ...(await stripKinds(page)).map((k) => [k, 'inl-chart-export'])];
}

/** One state at every width: every tab measured into `all[width]`; the 390 checks on its own line. */
async function state(h, page, label, lang, all, { adc = false } = {}) {
  const { ok } = h;
  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w, height: w === 390 ? 844 : 900 });
    await page.waitForTimeout(350);
    const tabs = await tabsOf(page, adc);
    const runs = tabs.length ? tabs : [[null, null]];
    const seen = [];
    for (const [tab, exportId] of runs) {
      const named = tab ? await show(page, tab, exportId) : true;
      const m = await measure(page);
      (all[w] ??= []).push({ label: `${label} ${tab ?? 'start'}`, m });
      seen.push(tab ?? 'start');
      if (!named || !inOrder(m.rects)) ok(false, `${lang} ${w}: ${label} on ${tab}: the export named ${exportId}, the tools in order`, JSON.stringify({ ex: m.ex, rects: m.rects }));
      if (w === 390) {
        if (!(m.line === 'inl-toolbar-view' && m.lineCut <= 1 && m.pageCut <= 0 && (m.strip ?? 0) <= 34)) {
          ok(false, `${lang} 390: ${label} on ${tab}: the group on its own toolbar line, nothing overflowing, the strip one line`, JSON.stringify({ line: m.line, lineCut: m.lineCut, pageCut: m.pageCut, strip: m.strip }));
        }
      } else if (!(m.line === 'inl-toolbar' && m.rowCut <= 1 && m.sourceBeforeUndo !== false)) {
        ok(false, `${lang} ${w}: ${label} on ${tab}: the group in the toolbar row, the row not scrolling`, JSON.stringify({ line: m.line, rowCut: m.rowCut, src: m.sourceBeforeUndo }));
      }
    }
    if (h.flags.verbose) console.log(`  ${lang} ${w} ${label}: ${seen.join(' ')}`);
  }
}

/** The top of the page (title bar to the stage's strip) at the width shown; downscaled to 1000 px when wider. */
async function shot(browser, page, file) {
  const { w, bottom } = await page.evaluate(() => {
    const bar = document.querySelector('[data-testid=inl-charts] > div:first-child') ?? document.querySelector('[data-testid=inl-toolbar]');
    return { w: innerWidth, bottom: Math.ceil(bar.getBoundingClientRect().bottom) + 6 };
  });
  const buf = await page.screenshot({ clip: { x: 0, y: 0, width: w, height: bottom } });
  if (w <= 1000) {
    const { writeFileSync } = await import('node:fs');
    writeFileSync(file, buf);
    return;
  }
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 400 } });
  const p = await ctx.newPage();
  await p.setContent(`<html><body style="margin:0"><img id="i" style="display:block;width:1000px" src="data:image/png;base64,${buf.toString('base64')}"></body></html>`);
  await p.waitForFunction(() => document.getElementById('i').complete);
  await p.locator('#i').screenshot({ path: file });
  await ctx.close();
}

// ── Against the plotter ────────────────────────────────────────────────────────────────────────────────────────────
/** INL's test id → the plotter's for the same control (the shared icons are compared on these). */
const PAIRS = {
  btn: ['inl-tool-h', 'plotter-tool-pan'],
  gapIn: [['inl-view-back', 'inl-view-fwd'], ['plotter-zoom-back', 'plotter-zoom-forward']],
  gapOut: [['inl-view-fwd', 'inl-tool-v'], ['plotter-bookmarks', 'plotter-tool-cursors']],
  group: ['inl-tool-v', 'plotter-tool-cursors'],
  on: ['inl-tool-v', 'plotter-tool-cursors'],
  off: ['inl-view-fwd', 'plotter-zoom-forward'],
  icons: [['inl-tool-v', 'plotter-tool-cursors'], ['inl-tool-h', 'plotter-tool-pan'], ['inl-tool-z', 'plotter-tool-zoom'], ['inl-view-back', 'plotter-zoom-back'], ['inl-view-fwd', 'plotter-zoom-forward'], ['inl-fit', 'plotter-reset-view'], ['inl-undo', 'plotter-undo'], ['inl-redo', 'plotter-redo'], ['inl-toggle-left', 'plotter-toggle-left-drawer']],
};

/** In the page: the measures of one tool's toolbar, by its own test ids. */
function looksIn(p) {
  const q = (id) => document.querySelector(`[data-testid=${id}]`);
  const cs = (id) => getComputedStyle(q(id));
  const rect = (id) => q(id).getBoundingClientRect();
  const parse = (c) => { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 }; };
  const over = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 });
  const lum = (c) => { const l = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * l(c.r) + 0.7152 * l(c.g) + 0.0722 * l(c.b); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const behind = (el) => { let bg = { r: 255, g: 255, b: 255, a: 1 }; const chain = []; for (let e = el; e; e = e.parentElement) chain.unshift(e); for (const e of chain) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a > 0) bg = over(c, bg); } return bg; };
  const b = cs(p.btn);
  const g = getComputedStyle(q(p.group).closest('[role=group]:not([role=radiogroup])') ?? q(p.group).parentElement.closest('[role=group]'));
  const on = q(p.on);
  const onCs = getComputedStyle(on);
  const bg = behind(on);
  const probe = document.createElement('span');
  probe.style.color = 'var(--pl-accent-ink)';
  on.appendChild(probe);
  const inkColor = getComputedStyle(probe).color;
  probe.remove();
  // A pressed button's colours by the token they resolve to (each tool has its own accent: the same token is the same look).
  const tok = (prop, value) => {
    for (const name of ['--pl-accent', '--pl-accent-soft', '--pl-accent-ink', '--pl-green-line', '--pl-ink', '--pl-ink-2', '--pl-line']) {
      const e = document.createElement('span');
      e.style.setProperty(prop, `var(${name})`);
      on.appendChild(e);
      const v = getComputedStyle(e).getPropertyValue(prop);
      e.remove();
      if (v === value) return name;
    }
    return value;
  };
  const svg = (id) => { const el = q(id)?.querySelector('svg'); return el ? { box: el.getAttribute('viewBox'), w: el.getAttribute('width'), sw: el.getAttribute('stroke-width'), inner: el.innerHTML.replace(/\s+/g, ' ').trim() } : null; };
  return {
    height: b.height, padding: b.padding, radius: b.borderRadius, border: `${b.borderTopWidth} ${b.borderTopStyle}`, minWidth: b.minWidth, font: `${b.fontWeight} ${b.fontSize}`,
    gapIn: (rect(p.gapIn[1]).left - rect(p.gapIn[0]).right).toFixed(1),
    gapOut: (rect(p.gapOut[1]).left - rect(p.gapOut[0]).right).toFixed(1),
    sep: `${g.borderLeftWidth} ${g.borderLeftStyle} ${g.borderLeftColor}, margin ${g.marginLeft}, padding ${g.paddingLeft}, gap ${g.columnGap}`,
    onBg: tok('background-color', onCs.backgroundColor), onInk: tok('color', onCs.color), onBorder: tok('border-top-color', onCs.borderTopColor),
    onRatio: +ratio(parse(onCs.color), over(parse(onCs.backgroundColor), bg)).toFixed(2),
    inkRatio: +ratio(parse(inkColor), over(parse(onCs.backgroundColor), bg)).toFixed(2),
    offOpacity: cs(p.off).opacity,
    icons: p.icons.map((id) => svg(id)),
  };
}

/** The plotter page with its first example, in `theme`, at 1440×900. */
async function plotterPage(browser, base, theme) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript((th) => {
    try { localStorage.setItem('site.theme', th); } catch { /* no storage */ }
  }, theme);
  const page = await context.newPage();
  await page.goto(`${base}/plotter/main`, { waitUntil: 'load' });
  await page.locator('[data-testid=plotter-start-examples] button').first().click({ timeout: 30000 });
  await page.locator('[data-testid=plotter-start]').waitFor({ state: 'detached', timeout: 30000 }).catch(() => {});
  await page.locator('[data-testid=plotter-tool-cursors][aria-pressed=true]').waitFor({ timeout: 20000 }).catch(() => {});
  await page.mouse.move(2, 880);
  await page.waitForTimeout(400);
  return { context, page };
}

async function versusPlotter(h, browser, base, inl, theme, rows) {
  const { ok } = h;
  await inl.mouse.move(2, 880);
  await inl.waitForTimeout(200);
  const pl = await plotterPage(browser, base, theme);
  const side = (k) => ({ btn: PAIRS.btn[k], gapIn: PAIRS.gapIn[k], gapOut: PAIRS.gapOut[k], group: PAIRS.group[k], on: PAIRS.on[k], off: PAIRS.off[k], icons: PAIRS.icons.map((x) => x[k]) });
  const a = await inl.evaluate(looksIn, side(0));
  const b = await pl.page.evaluate(looksIn, side(1));
  const row = (what, x, y, mark = '') => {
    const same = String(x) === String(y);
    rows.push({ theme, what, inl: String(x), plotter: String(y), verdict: same ? 'equal' : mark || 'DIFF' });
    if (!same && !mark) ok(false, `${theme}: ${what} equal to the plotter's`, `${x} vs ${y}`);
  };
  for (const k of ['height', 'padding', 'radius', 'border', 'minWidth', 'font', 'gapIn', 'gapOut', 'sep', 'onBg', 'offOpacity']) row(k, a[k], b[k]);
  // The pressed ink and border: equal, or D50's accent where the plotter still draws --pl-accent-ink (BL450 not fixed).
  const d50 = (x, y, was) => (x !== y && x === '--pl-accent' && y === was ? 'D50 (BL450 open)' : '');
  row('onInk', a.onInk, b.onInk, d50(a.onInk, b.onInk, '--pl-accent-ink'));
  row('onBorder', a.onBorder, b.onBorder, d50(a.onBorder, b.onBorder, '--pl-green-line'));
  PAIRS.icons.forEach(([i, p], n) => row(`icon ${i} = ${p}`, JSON.stringify(a.icons[n]), JSON.stringify(b.icons[n])));
  ok(a.onRatio >= 3 && b.onRatio >= 3, `${theme}: a pressed tool button's icon on its tint at 3:1 or more in both tools`, `INL ${a.onRatio}:1, plotter ${b.onRatio}:1 (with --pl-accent-ink, BL450's before: ${b.inkRatio}:1)`);
  rows.push({ theme, what: 'pressed icon contrast', inl: `${a.onRatio}:1`, plotter: `${b.onRatio}:1 (before BL450's fix ${b.inkRatio}:1)`, verdict: a.onRatio >= 3 && b.onRatio >= 3 ? '≥ 3:1' : 'LOW' });
  const shotOf = async (page, sel) => {
    const r = await page.evaluate((s) => { const e = document.querySelector(s).getBoundingClientRect(); return { x: 0, y: Math.floor(e.top), width: 1440, height: Math.ceil(e.height) }; }, sel);
    return page.screenshot({ clip: r });
  };
  const pair = theme === 'light' ? [await shotOf(inl, '[data-testid=inl-toolbar]'), await shotOf(pl.page, '[data-testid=plotter-toolbar-row]')] : null;
  await pl.context.close();
  return pair;
}

async function sideBySide(browser, pngs, file) {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 200 } });
  const p = await ctx.newPage();
  const img = (b) => `<img style="display:block;width:1000px;margin-bottom:6px" src="data:image/png;base64,${b.toString('base64')}">`;
  await p.setContent(`<html><body style="margin:0;background:#888"><div id="w" style="width:1000px">${pngs.map(img).join('')}</div></body></html>`);
  await p.waitForFunction(() => [...document.images].every((i) => i.complete));
  await p.locator('#w').screenshot({ path: file });
  await ctx.close();
}

async function openPair(h, page) {
  await page.click('[data-testid=inl-start-example]');
  await h.waitSummary(page, { logs: 2, ms: 60000 });
  await page.click('[data-testid=inl-pair-accept]');
  return (await h.waitSummary(page, { logs: 2, pair: true, ms: 60000 })) !== null;
}

export async function areaToolbar(browser, base, flags, h) {
  const { ok, OUT, join } = h;
  h = { ...h, flags };
  console.log('\n=== area toolbar');
  for (const lang of LANGS) {
    const all = {};
    // The empty page: the group is there, the export disabled with its reason.
    const d = await openCtx(browser, base, { lang });
    const page = d.page;
    const e0 = await measure(page);
    ok(e0.ex?.id === 'inl-sweep-export' && e0.ex.off && e0.ex.title === NO_FIGURE[lang] && inOrder(e0.rects) && e0.line === 'inl-toolbar',
      `${lang}: with nothing open the group is in the toolbar row in order, the export there, disabled, its reason as tooltip`, JSON.stringify(e0.ex));
    await state(h, page, 'empty', lang, all);
    // The example before its first result, then the accepted pair.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.click('[data-testid=inl-start-example]');
    ok((await h.waitSummary(page, { logs: 2, ms: 60000 })) !== null, `${lang}: the example open (two logs)`);
    await state(h, page, 'before', lang, all);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.click('[data-testid=inl-pair-accept]');
    ok((await h.waitSummary(page, { logs: 2, pair: true, ms: 60000 })) !== null, `${lang}: the pair accepted`);
    await state(h, page, 'pair', lang, all);
    if (lang === 'en') {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(300);
      await page.click('[data-testid=inl-chart-tab-inl]');
      await page.waitForTimeout(400);
      await shot(browser, page, join(OUT, 'w1-toolbar-390.png'));
    }
    ok(d.errors.length === 0, `${lang}: the pair's page without a page error`, d.errors.slice(0, 3).join(' '));
    await d.context.close();

    // The ADC fixture: the export before the box's first figure (when the wait lets it be seen) and on its tabs.
    const a = await openCtx(browser, base, { lang }, '?inlFixture=adc');
    // The fixture's first ADC log through the source switch, then its first chart tab.
    await a.page.waitForSelector('[data-testid=inl-source-switch][data-adc]', { state: 'attached', timeout: 90000 });
    await pickChoice(a.page, 'inl-chart-source', await a.page.evaluate(() => document.querySelector('[data-testid=inl-source-switch]').dataset.adc.split(' ')[0]));
    const box = await until(a.page, () => !!document.querySelector('[data-testid=inl-charts][data-adc] [data-testid^=inl-adc-tab-]'), null, 90000);
    if (box) await a.page.click('[data-testid=inl-charts][data-adc] [data-testid^=inl-adc-tab-]');
    const early = await measure(a.page);
    if (early.ex?.id === 'inl-adc-export' && early.ex.off) ok(early.ex.title === NO_FIGURE[lang], `${lang}: the ADC export before a result is there, disabled, its reason as tooltip`, early.ex.title);
    else console.log(`NOTE ${lang}: the ADC box had its figure before it could be seen without one (${JSON.stringify(early.ex)})`);
    const fig = await until(a.page, () => document.querySelector('[data-testid=inl-adc-export]')?.disabled === false, null, 90000);
    const on = await measure(a.page);
    ok(box && fig && on.ex?.title === OPEN_TAB[lang] && on.ex.menu === false, `${lang}: the ADC box shown with its figure, the export enabled, a plain button (E6) with 'Open this chart in the Export tab…' as tooltip`, JSON.stringify(on.ex));
    await state(h, a.page, 'adc', lang, all, { adc: true });
    ok(a.errors.length === 0, `${lang}: the ADC page without a page error`, a.errors.slice(0, 3).join(' '));
    await a.context.close();

    for (const w of WIDTHS) {
      const list = all[w] ?? [];
      const ref = list.find((x) => x.label.startsWith('pair')) ?? list[0];
      let worst = 0;
      let at = '';
      for (const x of list) {
        const dd = delta(ref.m.rects, x.m.rects);
        if (dd > worst) [worst, at] = [dd, x.label];
      }
      const r = ref?.m.rects ?? {};
      ok(list.length > 0 && worst <= 0.5,
        `${lang} ${w}: every tool's rectangle the same within 0.5 px on ${list.length} tabs (empty, before the first result, the pair, the ADC box)`,
        `worst ${worst === Infinity ? 'missing' : worst.toFixed(2)} px${at ? ` at ${at}` : ''}; x ${IDS.map((id) => (r[id] ? Math.round(r[id][0]) : '–')).join(' ')}, y ${r[IDS[0]] ? Math.round(r[IDS[0]][1]) : '–'}`);
    }
  }

  // The shots: the top of the page at 1440 in Light, Dark and High Contrast (the 390 one is above), and the plotter's
  // toolbar against INL's in each theme.
  const rows = [];
  for (const theme of THEMES) {
    const t = await openCtx(browser, base, { theme });
    await t.page.waitForFunction((th) => document.documentElement.dataset.dsTheme === th, theme, { timeout: 10000 }).catch(() => {});
    if (await openPair(h, t.page)) {
      await t.page.click('[data-testid=inl-chart-tab-inl]');
      await t.page.waitForTimeout(500);
      await shot(browser, t.page, join(OUT, `w1-toolbar-${theme}-1440.png`));
      const pngs = await versusPlotter(h, browser, base, t.page, theme, rows);
      if (pngs) await sideBySide(browser, pngs, join(OUT, 'w1-vs-plotter-1440.png'));
    } else ok(false, `${theme}: the example pair opened for the shots`);
    await t.context.close();
  }
  console.log('\nINL toolbar against the plotter\'s (1440):');
  for (const r of rows) console.log(`  ${r.theme.padEnd(5)} ${r.what.padEnd(40).slice(0, 40)} ${r.verdict.padEnd(16)} INL ${r.inl.slice(0, 90)}${r.verdict === 'equal' ? '' : ` | plotter ${r.plotter.slice(0, 90)}`}`);
  const diff = rows.filter((r) => r.verdict === 'DIFF');
  ok(rows.length > 0 && diff.length === 0, `the toolbar equal to the plotter's in ${rows.length} rows over three themes (${rows.filter((r) => r.verdict.startsWith('D50')).length} marked D50)`, diff.map((r) => `${r.theme} ${r.what}`).join('; '));
  console.log(`wrote out/w1-toolbar-{${THEMES.join(',')}}-1440.png, out/w1-toolbar-390.png and out/w1-vs-plotter-1440.png`);
}
