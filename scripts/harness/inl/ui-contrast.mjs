// Step P1 of docs/inl-dnl/milestones-4.md (D50, R19), area `contrast` of npm run ui: the method of notes-P0.md §2 made a
// check. In Light, Dark and High Contrast at 1440×900 on the example pair, every colour composited over its real
// background (each ancestor's background, alpha included; WCAG 2.x ratios):
// - the panel and headline toggles (inl-toggle-left, inl-toggle-right, inl-headline-toggle) and the Sweep's fullscreen
//   (inl-ov-fullscreen), each pressed, not pressed and hovered in both;
// - every visible [aria-pressed=true], [aria-checked=true] and [aria-selected=true] of the toolbar, the chart strip (and
//   the Sweep's own row while it shows) and the title bar;
// - the headline's label, value, value's rest, sub-line, "—", Pass, Fail, a failing value and its buttons;
// - P5b: the trace inspector's heading, labels, notes, fields and buttons (`traceContrast`, ui-traceinsp.mjs).
// Passes when icons and text are ≥ 4.5:1 on their own background and a pressed or checked control is told from the
// surface around it (where a control that is not pressed shows nothing) by a border, an inset ring or its background
// at ≥ 3:1. Prints the table. With --shots (or always: they are small) writes out/p1-toolbar-<theme>.png, the title bar,
// toolbar, headline and chart strip at 1440 downscaled to 1000 px wide.
import { COLOUR_JS } from './ui-a11y.mjs';
import { closePops, setLimit } from './ui-headedit.mjs';
import { traceContrast } from './ui-traceinsp.mjs';

const THEMES = ['light', 'dark', 'hc'];
const THEME_NAME = { light: 'Light', dark: 'Dark', hc: 'HC' };
const TOGGLES = ['inl-toggle-left', 'inl-toggle-right', 'inl-headline-toggle'];
const TEXT_MIN = 4.5;
const TOLD_MIN = 3;

/** In the page: `__contrast(el, kind)` gives the ink, the control's own background, the surface around it and ratios. */
const MEASURE_JS = () => {
  const A = window.__a11y;
  const firstColour = (s) => /(rgba?\([^)]*\)|color\([^)]*\)|oklch\([^)]*\)|oklab\([^)]*\)|lab\([^)]*\)|#[0-9a-f]{3,8})/i.exec(s || '')?.[1] ?? null;
  const hex = (c) => '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const paint = (c) => c && c !== 'none' && !c.startsWith('url') && A.rgba(c)[3] > 0;
  window.__contrast = (el, kind) => {
    const cs = getComputedStyle(el);
    const behind = A.bgOf(el.parentElement);
    const own = A.bgOf(el);
    const svg = kind === 'icon' ? (el.matches('svg') ? el : el.querySelector('svg')) : null;
    let inkCss = cs.color;
    if (svg) {
      const ss = getComputedStyle(svg);
      inkCss = paint(ss.stroke) ? ss.stroke : paint(ss.fill) ? ss.fill : ss.color;
    }
    const inkC = A.rgba(inkCss);
    inkC[3] *= +cs.opacity;
    const ink = A.over(inkC, own);
    const fg = A.ratio(ink, own);
    const bgVs = A.ratio(own, behind);
    let edge = 0;
    const bc = A.rgba(cs.borderTopColor);
    if (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none' && bc[3] > 0) edge = A.ratio(A.over(bc, own), behind);
    if (/inset/.test(cs.boxShadow)) {
      const c = firstColour(cs.boxShadow);
      if (c && A.rgba(c)[3] > 0) edge = Math.max(edge, A.ratio(A.over(A.rgba(c), own), behind));
    }
    return { ink: hex(ink), bg: hex(own), behind: hex(behind), fg: +fg.toFixed(2), told: +Math.max(bgVs, edge).toFixed(2), bgVs: +bgVs.toFixed(2), edge: +edge.toFixed(2) };
  };
  window.__nameOf = (el) => el.dataset.testid || el.getAttribute('aria-label') || el.title || el.textContent.replace(/\s+/g, ' ').trim().slice(0, 30);
  window.__kindOf = (el) => (el.querySelector('svg') && !el.textContent.replace(/\s+/g, '').length ? 'icon' : 'text');
};

/** A fresh context in `theme` (in localStorage before the page's scripts), the example pair accepted, the INL tab shown. */
async function openThemed(h, browser, base, theme) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript((th) => {
    try {
      localStorage.setItem('site.theme', th);
    } catch {
      /* no storage */
    }
  }, theme);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  await page.goto(base + '/inl-dnl/main', { waitUntil: 'load' });
  await page.locator('[data-testid=inl-shell]').waitFor({ timeout: 30000 });
  await page.waitForFunction((th) => document.documentElement.dataset.dsTheme === th, theme, { timeout: 10000 });
  await page.click('[data-testid=inl-start-example]');
  await h.waitSummary(page, { logs: 2, ms: 60000 });
  await page.evaluate(() => document.querySelector('[data-testid=inl-pair-accept]')?.click());
  await h.waitSummary(page, { logs: 2, pair: true, ms: 60000 });
  await page.evaluate(() => document.querySelector('[data-testid=inl-chart-tab-inl]')?.click());
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-chart]')?.dataset.kind === 'inl', null, { timeout: 20000 }).catch(() => {});
  await page.waitForSelector('[data-testid=inl-head-tile]', { timeout: 20000 }).catch(() => {});
  await page.evaluate(COLOUR_JS);
  await page.evaluate(MEASURE_JS);
  await rest(page);
  return { context, page, errors };
}

/** The pointer off every control, transitions finished. */
async function rest(page) {
  await page.mouse.move(720, 600);
  await page.mouse.move(1, 1);
  await page.waitForTimeout(350);
}

const measureId = (page, id) =>
  page.evaluate((id) => {
    const el = document.querySelector(`[data-testid=${id}]`);
    return el ? { pressed: el.getAttribute('aria-pressed'), ...window.__contrast(el, 'icon') } : null;
  }, id);

/** One toggle in its current state, then hovered. */
async function toggleStates(page, id, rows, theme) {
  const m = await measureId(page, id);
  if (!m) return void rows.push({ theme, what: id, state: 'missing', fg: 0, told: 0, need: 'present' });
  const state = m.pressed === 'true' ? 'pressed' : 'not pressed';
  rows.push({ theme, what: id, state, ...m, need: state === 'pressed' ? 'told' : 'fg' });
  await page.hover(`[data-testid=${id}]`);
  await page.waitForTimeout(350);
  const hv = await measureId(page, id);
  rows.push({ theme, what: id, state: `${state}, hovered`, ...hv, need: state === 'pressed' ? 'told' : 'fg' });
  await rest(page);
}

/** Every visible pressed, checked or selected control of the toolbar, chart strip(s) and title bar but the toggles. */
const scanStates = (page, skip) =>
  page.evaluate((skip) => {
    const roots = [document.querySelector('[data-testid=inl-toolbar]'), document.querySelector('[data-testid=inl-title-bar]')];
    for (const t of document.querySelectorAll('[role=tablist]')) if (t.querySelector('[data-testid^=inl-chart-tab-], [data-testid^=inl-adc-tab-]')) roots.push(t.parentElement);
    const ov = document.querySelector('[data-testid=inl-ov-fullscreen]');
    if (ov) roots.push(ov.parentElement);
    const seen = new Set();
    const out = [];
    for (const r of roots.filter(Boolean)) {
      for (const el of r.querySelectorAll('[aria-pressed=true], [aria-checked=true], [aria-selected=true]')) {
        if (seen.has(el) || !el.getClientRects().length || skip.includes(el.dataset.testid)) continue;
        seen.add(el);
        const attr = el.hasAttribute('aria-selected') ? 'selected' : el.hasAttribute('aria-checked') ? 'checked' : 'pressed';
        out.push({ what: window.__nameOf(el), state: attr, ...window.__contrast(el, window.__kindOf(el)) });
      }
    }
    return out;
  }, skip);

/** The headline's parts on the first plain tile, a "—" tile (a tile's copy marked so where none shows), Pass and Fail. */
const headParts = (page) =>
  page.evaluate(() => {
    const C = window.__contrast;
    const out = [];
    const tiles = [...document.querySelectorAll('[data-testid=inl-head-tile]')];
    const plain = tiles.find((t) => !t.dataset.state && !t.hasAttribute('data-dash'));
    if (plain) {
      const v = plain.querySelector('[data-testid=inl-head-value]');
      out.push({ what: 'label', ...C(plain.firstElementChild, 'text') });
      out.push({ what: 'value', ...C(v.firstElementChild, 'text') });
      if (v.children[1]) out.push({ what: "value's rest", ...C(v.children[1], 'text') });
      out.push({ what: 'sub-line', ...C(plain.querySelector('[data-testid=inl-head-sub]'), 'text') });
    }
    let dash = tiles.find((t) => t.hasAttribute('data-dash'));
    let copy = null;
    if (!dash && plain) {
      copy = plain.cloneNode(true);
      copy.setAttribute('data-dash', '');
      copy.removeAttribute('data-testid');
      plain.parentElement.appendChild(copy);
      dash = copy;
    }
    if (dash) out.push({ what: copy ? '"—" (a tile copy marked data-dash)' : '"—"', ...C(dash.querySelector('[data-testid=inl-head-value]').firstElementChild, 'text') });
    copy?.remove();
    for (const st of ['pass', 'fail']) {
      const t = tiles.find((x) => x.dataset.state === st);
      if (!t) continue;
      out.push({ what: st === 'pass' ? 'Pass' : 'Fail', ...C(t.querySelector('[data-testid=inl-head-verdict]'), 'text') });
      if (st === 'fail') out.push({ what: 'failing value', ...C(t.querySelector('[data-testid=inl-head-value]').firstElementChild, 'text') });
    }
    for (const id of ['inl-head-customize', 'inl-headline-meter', 'inl-head-menu']) {
      const b = document.querySelector(`[data-testid=${id}]`);
      if (b && b.getClientRects().length) out.push({ what: id, ...C(b, 'icon') });
    }
    return out;
  });

/** The top of the page (title bar to chart strip) at 1440, downscaled to 1000 px wide in the same browser. */
async function shot(browser, page, theme, OUT, join) {
  const bottom = await page.evaluate(() => {
    const t = document.querySelector('[data-testid=inl-chart-tab-inl]')?.closest('[role=tablist]')?.parentElement;
    return Math.ceil((t ?? document.querySelector('[data-testid=inl-toolbar]')).getBoundingClientRect().bottom) + 6;
  });
  const buf = await page.screenshot({ clip: { x: 0, y: 0, width: 1440, height: bottom } });
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 400 } });
  const p = await ctx.newPage();
  await p.setContent(`<html><body style="margin:0"><img id="i" style="display:block;width:1000px" src="data:image/png;base64,${buf.toString('base64')}"></body></html>`);
  await p.waitForFunction(() => document.getElementById('i').complete);
  const file = join(OUT, `p1-toolbar-${theme}.png`);
  await p.locator('#i').screenshot({ path: file });
  await ctx.close();
  return file;
}

const pad = (s, n) => String(s).padEnd(n);

export async function areaContrast(browser, base, flags, h) {
  const { ok, OUT, join } = h;
  console.log('\n=== area contrast (P1, D50)');
  const all = [];
  const shots = [];
  for (const theme of THEMES) {
    const name = THEME_NAME[theme];
    const o = await openThemed(h, browser, base, theme);
    const page = o.page;
    const rows = [];
    // The toggles as they arrive (pressed: panels and headline shown), then each flipped, then back.
    for (const id of TOGGLES) await toggleStates(page, id, rows, name);
    for (const id of TOGGLES) {
      await page.click(`[data-testid=${id}]`);
      await rest(page);
      await toggleStates(page, id, rows, name);
      await page.click(`[data-testid=${id}]`);
      await rest(page);
    }
    for (const r of await scanStates(page, TOGGLES)) rows.push({ theme: name, ...r, need: 'told' });
    // The headline's parts, with a passing and a failing limit (offset ≤ 1e9, missing codes ≤ −1).
    for (const r of await headParts(page)) rows.push({ theme: name, ...r, state: 'headline', need: 'fg' });
    shots.push(await shot(browser, page, theme, OUT, join));
    await setLimit(page, 'offset', { hi: '1e9' });
    await setLimit(page, 'missing', { hi: '-1' });
    await closePops(page);
    await rest(page);
    for (const r of (await headParts(page)).filter((q) => ['Pass', 'Fail', 'failing value'].includes(q.what))) rows.push({ theme: name, ...r, state: 'headline', need: 'fg' });
    // P5b: the trace inspector's heading, labels, notes, fields and buttons.
    for (const r of await traceContrast(page)) rows.push({ theme: name, ...r, need: r.need ?? 'fg' });
    // The Sweep: its fullscreen not pressed and pressed, hovered in both, and its own row's pressed controls.
    await page.click('[data-testid=inl-chart-tab-sweep]');
    const sweep = await page.waitForSelector('[data-testid=inl-ov-fullscreen]', { timeout: 20000 }).then(() => true, () => false);
    if (!sweep) rows.push({ theme: name, what: 'inl-ov-fullscreen', state: 'missing', fg: 0, told: 0, need: 'present' });
    else {
      await rest(page);
      await toggleStates(page, 'inl-ov-fullscreen', rows, name);
      await page.click('[data-testid=inl-ov-fullscreen]');
      await rest(page);
      await toggleStates(page, 'inl-ov-fullscreen', rows, name);
      for (const r of await scanStates(page, [...TOGGLES, 'inl-ov-fullscreen'])) if (!rows.some((q) => q.what === r.what && q.state === r.state)) rows.push({ theme: name, ...r, need: 'told' });
      await page.click('[data-testid=inl-ov-fullscreen]');
    }
    ok(o.errors.length === 0, `${name}: no page error`, o.errors.slice(0, 3).join(' '));
    await o.context.close();
    all.push(...rows);
  }
  // The table, then one check per row.
  console.log(`\n${pad('Theme', 6)}${pad('Control', 40)}${pad('State', 22)}${pad('Ink on background', 22)}${pad('Ink', 7)}Told from around (bg / edge)`);
  for (const r of all) {
    const told = r.need === 'told' ? `${r.told} (${r.bgVs} / ${r.edge})` : '';
    console.log(`${pad(r.theme, 6)}${pad(r.what, 40)}${pad(r.state, 22)}${pad(r.ink ? `${r.ink} on ${r.bg}` : '', 22)}${pad(r.fg, 7)}${told}`);
  }
  console.log('');
  const bad = all.filter((r) => r.need === 'present' || r.fg < TEXT_MIN || (r.need === 'told' && r.told < TOLD_MIN));
  ok(bad.length === 0, `every icon and text ≥ ${TEXT_MIN}:1 and every pressed, checked or selected control told from its surroundings ≥ ${TOLD_MIN}:1 in Light, Dark and High Contrast (${all.length} rows)`,
    bad.map((r) => `${r.theme} ${r.what} ${r.state}: ${r.fg} / ${r.told}`).join('; '));
  const toggled = all.filter((r) => [...TOGGLES, 'inl-ov-fullscreen'].includes(r.what));
  ok(toggled.filter((r) => r.state.startsWith('pressed')).length === 4 * 2 * 3 && toggled.filter((r) => r.state.startsWith('not')).length === 4 * 2 * 3,
    'each of the four toggles measured pressed, not pressed and hovered in all three themes', `${toggled.length} rows`);
  console.log(`shots: ${shots.join(', ')}`);
}
