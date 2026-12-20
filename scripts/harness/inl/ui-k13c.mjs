// K13c (docs/inl-dnl/notes-K13c.md): the legend's keys and the charts' context menu.
// - plotlooks (BL431): Tab from the chart reaches the legend (one Tab stop, a toolbar named in EN and NB), ↓ ↑ move
//   over the drawn entries, Space hides and shows (one undo entry), Enter opens the colour (focus back after Escape),
//   Shift+Tab back to the chart; the buttons sit on the drawn entries; seen only when focused.
// - plotview (BL454): a right click without a drag opens the menu (the browser's prevented), a right drag zooms with no
//   menu, outside the plot areas the browser's menu stays; keys in the menu (↓ skips the disabled Back, End, Home,
//   Escape gives the focus back); Back and Fit; the trace's properties and hide; Shift+F10 and the Menu key on a focused
//   chart; the Sweep's menu; a long press (touch) at phone width, the menu inside the window.
// - annotate (BL454): Add a note here opens the editor at the point; the note is one undo entry.
// - toolbar (BL454): Export the figure… opens the Export tab with the chart, as the toolbar's button.
// - a11y: axe with the legend's keys focused and the menu open, Light, Dark and High Contrast, English and Norwegian.
import { openAs } from './ui-shots.mjs';
import { showSweep, waitOverview } from './ui-overview.mjs';
import { chartTab } from './ui-strip.mjs';
import { AXE_PATH, axeScan } from './ui-a11y.mjs';
import { existsSync, readFileSync } from 'node:fs';

async function example(h, page) {
  await page.click('[data-testid=inl-start-example]');
  await h.waitSummary(page, { logs: 2, chip: false });
  if (await page.locator('[data-testid=inl-pair-accept]').count()) {
    await page.evaluate(() => document.querySelector('[data-testid=inl-pair-accept]')?.click());
    await h.waitSummary(page, { pair: true, chip: false });
  }
  await page.waitForTimeout(400);
}

/** The INL chart shown, its legend drawn and the part `menu` (the legend's keys) there. */
async function inlChart(page) {
  await chartTab(page, 'inl');
  await page.waitForSelector('[data-testid=inl-chart][data-kind=inl]', { timeout: 20000 });
  await page.waitForSelector('[data-testid=inl-legend-keys]', { state: 'attached', timeout: 20000 });
  await page.waitForTimeout(300);
}

/** A point of a chart box's first panel (fractions of its plot rect) in the viewport, and the box's panels. */
const plotPoint = (page, sel, fx, fy) => page.evaluate(([sel, fx, fy]) => {
  const el = document.querySelector(sel);
  const p = (el?.dataset.viewPanels ?? '').split(';')[0]?.split(',').map(Number);
  if (!el || !p || p.length < 5) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + p[1] + fx * p[3], y: r.top + p[2] + fy * p[4], panels: el.dataset.viewPanels, left: r.left, top: r.top };
}, [sel, fx, fy]);

const menuNow = (page) => page.evaluate(() => {
  const m = document.querySelector('[data-testid=inl-chart-menu]');
  if (!m) return null;
  const r = m.getBoundingClientRect();
  const items = [...m.querySelectorAll('[role=menuitem]')].map((b) => ({ id: b.dataset.testid.replace('inl-menu-', ''), text: b.textContent, off: b.disabled }));
  return {
    key: m.dataset.key, trace: m.dataset.trace, keyboard: m.dataset.keyboard !== undefined, label: m.getAttribute('aria-label'), items,
    focus: document.activeElement?.dataset?.testid ?? document.activeElement?.tagName ?? null,
    inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, w: Math.round(r.width), h: Math.round(r.height),
  };
});

const keysNow = (page) => page.evaluate(() => {
  const k = document.querySelector('[data-testid=inl-legend-keys]');
  const box = document.querySelector('[data-testid=inl-chart]');
  const a = document.activeElement;
  if (!k || !box) return null;
  const L = JSON.parse(box.dataset.legend || 'null');
  const b = box.getBoundingClientRect();
  const btns = [...k.querySelectorAll(':scope > button')];
  // Each button over its drawn entry (swatch and name together), in px of the viewport.
  const off = L ? L.rows.map((r) => {
    const btn = k.querySelector(`[data-trace="${r.id}"]`);
    if (!btn) return 99;
    const q = btn.getBoundingClientRect();
    const x0 = b.left + Math.min(r.swatch.x, r.name.x);
    const y0 = b.top + Math.min(r.swatch.y, r.name.y);
    return Math.max(Math.abs(q.left - x0), Math.abs(q.top - y0));
  }) : [];
  return {
    label: k.getAttribute('aria-label'), role: k.getAttribute('role'), n: btns.length, zero: btns.filter((x) => x.tabIndex === 0).length,
    at: btns.indexOf(a), trace: a?.dataset?.trace ?? null, pressed: a?.getAttribute('aria-pressed') ?? null, name: a?.getAttribute('aria-label') ?? null,
    off: Math.max(0, ...off), rows: L ? L.rows.map((r) => `${r.id}${r.hidden ? '(hidden)' : ''}`) : [], undo: document.querySelector('[data-testid=inl-undo]')?.getAttribute('title') ?? '',
    seen: getComputedStyle(btns[0] ?? k).backgroundColor,
  };
});

/** The `contextmenu` events that reached the window since the last call, with whether the page prevented them. */
const menuEvents = (page) => page.evaluate(() => {
  if (!window.__k13cCtx) {
    window.__k13cCtx = [];
    window.addEventListener('contextmenu', (e) => window.__k13cCtx.push(e.defaultPrevented));
  }
  const out = window.__k13cCtx.slice();
  window.__k13cCtx.length = 0;
  return out;
});

async function rightClick(page, x, y, drag = 0) {
  await page.mouse.move(x, y);
  await page.mouse.down({ button: 'right' });
  if (drag) await page.mouse.move(x + drag, y + drag * 0.6, { steps: 6 });
  await page.mouse.up({ button: 'right' });
  await page.waitForTimeout(350);
}

// ── plotlooks: the legend's keys (BL431) ─────────────────────────────────────────────────────────────────────────
export async function k13cLegend(browser, base, flags, h) {
  const { ok, OUT, join } = h;
  console.log('\n=== K13c: the legend\'s keys in the chart (BL431)');
  for (const [w, ht, theme, lang] of [[1440, 900, 'light', 'en'], [1440, 900, 'dark', 'nb'], [390, 844, 'hc', 'en']]) {
    const o = await openAs(h, browser, base, { w, h: ht }, theme, lang);
    const page = o.page;
    const tag = `${w}×${ht} ${theme} ${lang}`;
    await example(h, page);
    await inlChart(page);
    await page.focus('[data-testid=inl-chart]');
    await page.keyboard.press('Tab');
    await page.waitForTimeout(150);
    const k0 = await keysNow(page);
    ok(!!k0 && k0.role === 'toolbar' && k0.zero === 1 && k0.at === 0 && k0.n >= 2 && (lang === 'nb' ? /^Forklaringen til/.test(k0.label) : /^Legend of/.test(k0.label)),
      `BL431 ${tag}: Tab from the chart reaches its legend, one Tab stop, a toolbar named in the page's language`, JSON.stringify(k0));
    ok(!!k0 && k0.off <= 1.5, `BL431 ${tag}: each key sits on its drawn entry (within 1.5 px)`, `${k0?.off} px over ${k0?.rows.join(' ')}`);
    await page.locator('[data-testid=inl-charts]').screenshot({ path: join(OUT, `k13c-legend-${w}-${theme}.png`) }).catch(() => {});
    if (w === 390) {
      await o.context.close();
      continue;
    }
    await page.keyboard.press('ArrowDown');
    const k1 = await keysNow(page);
    await page.keyboard.press('End');
    const kEnd = await keysNow(page);
    await page.keyboard.press('Home');
    const kHome = await keysNow(page);
    ok(k1?.at === 1 && kEnd?.at === k0.n - 1 && kHome?.at === 0 && k1.zero === 1, `BL431 ${tag}: ↓ End Home move over the entries, one Tab stop kept`, `${k1?.at} ${kEnd?.at} ${kHome?.at} of ${k0?.n}`);
    if (lang === 'nb') {
      await o.context.close();
      continue;
    }
    const first = kHome.trace;
    await page.keyboard.press(' ');
    await page.waitForTimeout(400);
    const k2 = await keysNow(page);
    ok(!!k2 && k2.rows.includes(`${first}(hidden)`) && k2.pressed === 'false' && /hide/i.test(k2.undo) && k2.at === 0,
      `BL431 ${tag}: Space hides the trace (one undo entry, aria-pressed false, the focus stays)`, JSON.stringify({ rows: k2?.rows, pressed: k2?.pressed, undo: k2?.undo }));
    await page.keyboard.press(' ');
    await page.waitForTimeout(400);
    const k3 = await keysNow(page);
    ok(!!k3 && k3.rows.includes(first) && k3.pressed === 'true', `BL431 ${tag}: Space again shows it`, JSON.stringify(k3?.rows));
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-testid=inl-legend-pop]', { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(250);
    const pop = await page.evaluate(() => ({ open: !!document.querySelector('[data-testid=inl-legend-pop]'), trace: document.querySelector('[data-testid=inl-legend-pop]')?.dataset.trace, inPop: !!document.querySelector('[data-testid=inl-legend-pop]')?.contains(document.activeElement) }));
    ok(pop.open && pop.trace === first && pop.inPop, `BL431 ${tag}: Enter opens the entry's colour with the focus in the picker`, JSON.stringify(pop));
    await page.locator('[data-testid=inl-charts]').screenshot({ path: join(OUT, `k13c-legend-colour-${theme}.png`) }).catch(() => {});
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    const k4 = await keysNow(page);
    const popGone = await page.locator('[data-testid=inl-legend-pop]').count();
    ok(popGone === 0 && k4?.at === 0, `BL431 ${tag}: Escape closes the colour and gives the focus back to the entry`, JSON.stringify({ popGone, at: k4?.at }));
    await page.keyboard.press('Shift+Tab');
    const back = await page.evaluate(() => document.activeElement?.dataset?.testid ?? null);
    ok(back === 'inl-chart', `BL431 ${tag}: Shift+Tab goes back to the chart`, back);
    // A press on the drawn legend still works with the keys over it (they let the pointer through).
    const L = await page.evaluate(() => JSON.parse(document.querySelector('[data-testid=inl-chart]').dataset.legend));
    const bx = await page.locator('[data-testid=inl-chart]').boundingBox();
    const row = L.rows[0];
    await page.mouse.click(bx.x + row.name.x + 4, bx.y + row.name.y + row.name.h / 2);
    await page.waitForTimeout(700);
    const k5 = await keysNow(page);
    ok(!!k5 && k5.rows.includes(`${row.id}(hidden)`), `BL431 ${tag}: a click on the drawn name still hides the trace (the keys let the pointer through)`, JSON.stringify(k5?.rows));
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(300);
    ok(o.errors.length === 0, `BL431 ${tag}: no page errors`, o.errors.join(' | '));
    await o.context.close();
  }
}

// ── plotview: the context menu (BL454) ───────────────────────────────────────────────────────────────────────────
export async function k13cMenu(browser, base, flags, h) {
  const { ok, OUT, join } = h;
  console.log('\n=== K13c: the charts\' context menu (BL454)');
  for (const [w, ht, theme] of [[1440, 900, 'light'], [1440, 900, 'dark'], [1440, 900, 'hc']]) {
    const o = await openAs(h, browser, base, { w, h: ht }, theme, 'en');
    const page = o.page;
    const tag = `${theme}`;
    await example(h, page);
    await inlChart(page);
    await menuEvents(page);
    const c = await plotPoint(page, '[data-testid=inl-chart]', 0.5, 0.5);
    await rightClick(page, c.x, c.y);
    const m0 = await menuNow(page);
    const ev0 = await menuEvents(page);
    ok(!!m0 && m0.key.startsWith('inl:') && m0.items.map((i) => i.id).join(' ') === 'fit back props hide note export' && m0.inside && ev0.every((x) => x),
      `BL454 ${tag}: a right click on the plot opens the chart menu (fit, back, properties, hide, note, export), the browser's menu prevented`, JSON.stringify({ ...m0, ev0 }));
    await page.screenshot({ path: join(OUT, `k13c-menu-${theme}.png`), clip: { x: Math.max(0, c.x - 420), y: Math.max(0, c.y - 200), width: 840, height: 480 } }).catch(() => {});
    if (theme !== 'light') {
      await page.keyboard.press('Escape');
      await o.context.close();
      continue;
    }
    ok(m0.focus === 'inl-menu-fit' && m0.items.find((i) => i.id === 'back').off === true && /Properties of INL/.test(m0.items.find((i) => i.id === 'props').text) && /^Chart menu: INL · /.test(m0.label),
      `BL454 ${tag}: the first item focused, Back disabled with no earlier view, the trace under the point named (header and properties)`, JSON.stringify({ focus: m0.focus, label: m0.label, props: m0.items[2]?.text }));
    await page.keyboard.press('ArrowDown');
    const f1 = (await menuNow(page))?.focus;
    await page.keyboard.press('End');
    const f2 = (await menuNow(page))?.focus;
    await page.keyboard.press('ArrowDown');
    const f3 = (await menuNow(page))?.focus;
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Home');
    const f4 = (await menuNow(page))?.focus;
    ok(f1 === 'inl-menu-props' && f2 === 'inl-menu-export' && f3 === 'inl-menu-fit' && f4 === 'inl-menu-fit', `BL454 ${tag}: ↓ skips the disabled Back, End, ↓ wraps, Home`, [f1, f2, f3, f4].join(' '));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const esc = await page.evaluate(() => ({ open: !!document.querySelector('[data-testid=inl-chart-menu]'), focus: document.activeElement?.dataset?.testid ?? null }));
    ok(!esc.open && esc.focus === 'inl-chart', `BL454 ${tag}: Escape closes the menu and the focus is on the chart`, JSON.stringify(esc));
    // A right drag still zooms, with no menu.
    const v0 = (await plotPoint(page, '[data-testid=inl-chart]', 0, 0)).panels;
    const a = await plotPoint(page, '[data-testid=inl-chart]', 0.3, 0.3);
    await rightClick(page, a.x, a.y, 120);
    const v1 = (await plotPoint(page, '[data-testid=inl-chart]', 0, 0)).panels;
    const noMenu = !(await menuNow(page));
    const ev1 = await menuEvents(page);
    ok(v1 !== v0 && noMenu && ev1.every((x) => x), `BL454 ${tag}: a right drag zooms and opens no menu (the browser's prevented)`, JSON.stringify({ zoomed: v1 !== v0, noMenu, ev1 }));
    // Outside the plot areas and their strips: the browser's menu stays.
    const bx = await page.locator('[data-testid=inl-chart]').boundingBox();
    await rightClick(page, bx.x + 3, bx.y + 3);
    const ev2 = await menuEvents(page);
    ok(!(await menuNow(page)) && ev2.length > 0 && ev2.every((x) => !x), `BL454 ${tag}: outside the plot areas no chart menu, the browser's own not prevented`, JSON.stringify(ev2));
    // Back after the zoom, then Fit.
    await rightClick(page, c.x, c.y);
    const m1 = await menuNow(page);
    ok(m1?.items.find((i) => i.id === 'back').off === false, `BL454 ${tag}: after a zoom, Back is enabled`, JSON.stringify(m1?.items));
    await page.click('[data-testid=inl-menu-back]');
    await page.waitForTimeout(300);
    const v2 = (await plotPoint(page, '[data-testid=inl-chart]', 0, 0)).panels;
    ok(v2 === v0, `BL454 ${tag}: Back gives the view before the zoom`, `${v0} → ${v2}`);
    await rightClick(page, a.x, a.y, 120);
    await rightClick(page, c.x, c.y);
    await page.click('[data-testid=inl-menu-fit]');
    await page.waitForTimeout(300);
    const v3 = (await plotPoint(page, '[data-testid=inl-chart]', 0, 0)).panels;
    ok(v3 === v0, `BL454 ${tag}: Fit shows everything again`, v3);
    // The keyboard: Shift+F10 and the Menu key on the focused chart.
    await page.focus('[data-testid=inl-chart]');
    await page.keyboard.press('Shift+F10');
    await page.waitForTimeout(250);
    const m2 = await menuNow(page);
    const ev3 = await menuEvents(page);
    ok(!!m2 && m2.keyboard && m2.focus === 'inl-menu-fit' && ev3.every((x) => x), `BL454 ${tag}: Shift+F10 on the focused chart opens the menu, its first item focused`, JSON.stringify({ m2, ev3 }));
    await page.keyboard.press('Escape');
    await page.keyboard.press('ContextMenu');
    await page.waitForTimeout(250);
    const m3 = await menuNow(page);
    ok(!!m3 && m3.keyboard, 'BL454: the Menu key opens it too', JSON.stringify(m3?.focus));
    await page.keyboard.press('Escape');
    // Properties of the trace, then hide it (one undo entry).
    await rightClick(page, c.x, c.y);
    await page.click('[data-testid=inl-menu-props]');
    await page.waitForSelector('[data-testid=inl-trace-inspector]', { timeout: 10000 }).catch(() => {});
    const insp = await page.evaluate(() => document.querySelector('[data-testid=inl-trace-inspector]')?.dataset.trace ?? null);
    ok(insp === m0.trace, `BL454 ${tag}: Properties of … opens the trace in the Inspector's section Trace`, `${insp} (${m0.trace})`);
    await rightClick(page, c.x, c.y);
    await page.click('[data-testid=inl-menu-hide]');
    await page.waitForTimeout(400);
    const hid = await page.evaluate(() => ({ rows: JSON.parse(document.querySelector('[data-testid=inl-chart]').dataset.legend).rows.filter((r) => r.hidden).map((r) => r.id), undo: document.querySelector('[data-testid=inl-undo]')?.getAttribute('title') ?? '' }));
    ok(hid.rows.includes(m0.trace) && /hide/i.test(hid.undo), `BL454 ${tag}: Hide … hides the trace, one undo entry`, JSON.stringify(hid));
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(300);
    // On a legend entry: the menu acts on that entry.
    const L = await page.evaluate(() => JSON.parse(document.querySelector('[data-testid=inl-chart]').dataset.legend));
    const r2 = L.rows[1] ?? L.rows[0];
    await rightClick(page, bx.x + r2.name.x + 4, bx.y + r2.name.y + r2.name.h / 2);
    const m4 = await menuNow(page);
    ok(m4?.trace === r2.id, `BL454 ${tag}: a right click on a legend entry opens the menu for that trace`, `${m4?.trace} (${r2.id})`);
    await page.keyboard.press('Escape');
    // The Sweep.
    await showSweep(page);
    await waitOverview(page, 2);
    await page.waitForTimeout(400);
    const sb = await page.locator('[data-testid=inl-overview-canvas]').boundingBox();
    await rightClick(page, sb.x + sb.width * 0.5, sb.y + sb.height * 0.4);
    const m5 = await menuNow(page);
    ok(!!m5 && m5.key === 'sweep:lanes' && m5.inside, `BL454 ${tag}: the Sweep has the menu too`, JSON.stringify({ key: m5?.key, items: m5?.items.map((i) => `${i.id}${i.off ? '(off)' : ''}`) }));
    await page.keyboard.press('Escape');
    ok(o.errors.length === 0, `BL454 ${tag}: no page errors`, o.errors.join(' | '));
    await o.context.close();
  }
  // Phone width: a long press (the browser's menu event from a touch) opens it in Select, inside the window.
  const ph = await openAs(h, browser, base, { w: 390, h: 844 }, 'dark', 'en');
  {
    const page = ph.page;
    await example(h, page);
    await inlChart(page);
    const c = await plotPoint(page, '[data-testid=inl-chart]', 0.85, 0.5);
    await page.evaluate(([x, y]) => {
      const t = document.elementFromPoint(x, y);
      t.dispatchEvent(new PointerEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerType: 'touch', button: -1 }));
    }, [c.x, c.y]);
    await page.waitForTimeout(400);
    const m = await menuNow(page);
    ok(!!m && m.inside && m.w <= 390 - 16, 'BL454 390×844: a long press opens the menu, inside the window', JSON.stringify(m && { inside: m.inside, w: m.w, h: m.h, trace: m.trace }));
    await page.screenshot({ path: join(OUT, 'k13c-menu-phone-dark.png') }).catch(() => {});
    // A tap outside closes it.
    await page.mouse.click(5, 5);
    await page.waitForTimeout(200);
    ok(!(await menuNow(page)), 'BL454 390×844: a press outside closes it');
    ok(ph.errors.length === 0, 'BL454 390×844: no page errors', ph.errors.join(' | '));
  }
  await ph.context.close();
}

// ── annotate: Add a note here (BL454) ────────────────────────────────────────────────────────────────────────────
export async function k13cNote(browser, base, flags, h) {
  const { ok, OUT, join } = h;
  console.log('\n=== K13c: Add a note here from the chart menu (BL454)');
  const o = await openAs(h, browser, base, { w: 1440, h: 900 }, 'light', 'en');
  const page = o.page;
  await example(h, page);
  await inlChart(page);
  const c = await plotPoint(page, '[data-testid=inl-chart]', 0.4, 0.35);
  await rightClick(page, c.x, c.y);
  await page.click('[data-testid=inl-menu-note]');
  await page.waitForSelector('[data-testid=inl-ann-input]', { timeout: 15000 }).catch(() => {});
  const ed = await page.evaluate(() => ({ input: !!document.querySelector('[data-testid=inl-ann-input]'), focus: document.activeElement?.dataset?.testid ?? null }));
  ok(ed.input && ed.focus === 'inl-ann-input', 'BL454: Add a note here opens the note editor at the point, focused', JSON.stringify(ed));
  await page.keyboard.type('menu note');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  const n = await page.evaluate(() => {
    const el = document.querySelector('[data-testid=inl-chart]');
    const d = JSON.parse(el.dataset.notes || '{"notes":[],"boxes":[]}');
    const r = el.getBoundingClientRect();
    return { notes: d.notes.map((q) => `${q.kind}:${q.text}`), box: d.boxes[0]?.rect ?? null, left: r.left, top: r.top, undo: document.querySelector('[data-testid=inl-undo]')?.getAttribute('title') ?? '' };
  });
  const near = n.box && Math.abs(n.left + n.box.x - c.x) < 30 && Math.abs(n.top + n.box.y + n.box.h / 2 - c.y) < 30;
  ok(n.notes.includes('textbox:menu note') && near && /add text/i.test(n.undo), 'BL454: the note is placed where the menu opened, one undo entry', JSON.stringify(n));
  await page.locator('[data-testid=inl-charts]').screenshot({ path: join(OUT, 'k13c-note.png') }).catch(() => {});
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(400);
  const gone = await page.evaluate(() => JSON.parse(document.querySelector('[data-testid=inl-chart]').dataset.notes || '{"notes":[]}').notes.length);
  ok(gone === 0, 'BL454: undo takes the note away', String(gone));
  ok(o.errors.length === 0, 'BL454 note: no page errors', o.errors.join(' | '));
  await o.context.close();
}

// ── toolbar: Export the figure… (BL454) ──────────────────────────────────────────────────────────────────────────
export async function k13cExport(browser, base, flags, h) {
  const { ok } = h;
  console.log('\n=== K13c: Export the figure… from the chart menu (BL454)');
  const o = await openAs(h, browser, base, { w: 1440, h: 900 }, 'light', 'en');
  const page = o.page;
  await example(h, page);
  await chartTab(page, 'dnl');
  await page.waitForSelector('[data-testid=inl-chart][data-kind=dnl]', { timeout: 20000 });
  await page.waitForTimeout(500);
  const c = await plotPoint(page, '[data-testid=inl-chart]', 0.5, 0.5);
  await rightClick(page, c.x, c.y);
  await page.click('[data-testid=inl-menu-export]');
  const xt = await page.waitForSelector('[data-testid=inl-export-view] [data-testid=inl-xt]', { timeout: 60000 }).then(() => true, () => false);
  await page.waitForTimeout(800);
  const sel = await page.evaluate(() => document.querySelector('[data-testid=inl-xt]')?.dataset.selKind ?? null);
  ok(xt && sel === 'dnl', 'BL454: Export the figure… opens the Export tab with the chart shown (as the toolbar\'s button)', `${xt} ${sel}`);
  ok(o.errors.length === 0, 'BL454 export: no page errors', o.errors.join(' | '));
  await o.context.close();
}

// ── a11y: axe with the legend's keys focused and the menu open ───────────────────────────────────────────────────
export async function k13cA11y(browser, base, flags, h) {
  const { ok } = h;
  console.log('\n=== K13c: axe with the legend\'s keys and the chart menu');
  if (!existsSync(AXE_PATH)) {
    ok(false, 'K13c: axe-core found', AXE_PATH);
    return;
  }
  const AXE = readFileSync(AXE_PATH, 'utf8');
  for (const [theme, lang] of [['light', 'en'], ['dark', 'nb'], ['hc', 'en']]) {
    const o = await openAs(h, browser, base, { w: 1440, h: 900 }, theme, lang);
    const page = o.page;
    await example(h, page);
    await inlChart(page);
    await page.focus('[data-testid=inl-chart]');
    await page.keyboard.press('Tab');
    const keys = await axeScan(page, AXE);
    await page.focus('[data-testid=inl-chart]');
    await page.keyboard.press('Shift+F10');
    await page.waitForSelector('[data-testid=inl-chart-menu]', { timeout: 10000 }).catch(() => {});
    const m = await menuNow(page);
    const menu = await axeScan(page, AXE);
    const hard = [...keys, ...menu].filter((v) => v.impact === 'serious' || v.impact === 'critical');
    const named = lang === 'nb' ? /^Diagrammeny/.test(m?.label ?? '') && m.items.some((i) => /Tilpass/.test(i.text)) : /^Chart menu/.test(m?.label ?? '');
    ok(hard.length === 0 && named, `K13c ${theme} ${lang}: axe finds no serious or critical violation with the legend's keys focused and the menu open; names in the page's language`,
      hard.map((v) => `${v.id} (${v.n}): ${v.where.join(' | ')}`).join('; ') || `${keys.length + menu.length} lesser; ${m?.label}`);
    await o.context.close();
  }
}
