// K13b (docs/inl-dnl/notes-K13b.md): the studio controls.
// - toolbar (BL469): the selects outside the Inspector are the plotter's PlSelect: no native <select> left in the
//   analyser (toolbar, dock, Sweep's Show ▾); the source switch by keys (↓ opens, End, Enter) switches the chart;
//   the Sweep's band colour through its list.
// - headline (BL446): the tiles' row is one toolbar: one Tab stop, ← → Home End move, Tab leaves, Shift+Tab comes back
//   to the button last focused. (BL447): the preset's name under Customize… only while the tiles fit with it (never
//   a tile behind the fade), at 1920×1080, 1440×900 and 390×844, light and dark.
// - plotlooks (BL451): the trace inspector's order (Up, Down, To the front) moves a trace in the legend and drawing,
//   one undo entry each, kept in the looks (localStorage).
// - overview (BL453): the Sweep's Zoom mode: a plain drag zooms the view to the stretch, no edit, Back gives it back.
import { openAs } from './ui-shots.mjs';
import { choiceOptions, pickChoice } from './ui-insp.mjs';
import { showSweep, waitOverview } from './ui-overview.mjs';
import { chartTab } from './ui-strip.mjs';

async function example(h, page) {
  await page.click('[data-testid=inl-start-example]');
  await h.waitSummary(page, { logs: 2, chip: false });
  // As ui-shots.mjs: the Data panel may be closed at this size, so the press is the button's own click.
  if (await page.locator('[data-testid=inl-pair-accept]').count()) {
    await page.evaluate(() => document.querySelector('[data-testid=inl-pair-accept]')?.click());
    await h.waitSummary(page, { pair: true, chip: false });
  }
  await page.waitForTimeout(400);
}

const active = (page) => page.evaluate(() => {
  const a = document.activeElement;
  const row = document.querySelector('[data-testid=inl-head-row]');
  const items = row ? [...row.querySelectorAll(':scope > div > button')] : [];
  return { i: items.indexOf(a), n: items.length, inRow: !!row?.contains(a), id: a?.dataset?.testid ?? a?.tagName ?? null, zero: items.filter((b) => b.tabIndex === 0).length };
});

const stripNow = (page) => page.evaluate(() => {
  const s = document.querySelector('[data-testid=inl-headline]');
  const row = document.querySelector('[data-testid=inl-head-row]');
  const name = document.querySelector('[data-testid=inl-head-preset]');
  const cz = document.querySelector('[data-testid=inl-head-customize]');
  return s && row ? {
    named: name ? name.textContent : null, more: s.dataset.more ?? '', over: row.scrollWidth > row.clientWidth + 1, role: row.getAttribute('role'),
    label: row.getAttribute('aria-label'), cz: cz?.getAttribute('aria-label') ?? '', nameBox: name ? Math.round(name.getBoundingClientRect().width) : 0,
    inStrip: name ? name.getBoundingClientRect().bottom <= s.getBoundingClientRect().bottom + 0.5 : true,
  } : null;
});

export async function k13bHeadline(browser, base, flags, h) {
  const { ok, OUT, join } = h;
  console.log('\n=== K13b: the headline strip as one toolbar (BL446) and the preset name under Customize… (BL447)');
  for (const [w, ht, theme] of [[1440, 900, 'light'], [1440, 900, 'dark'], [1920, 1080, 'light'], [390, 844, 'light'], [390, 844, 'dark']]) {
    const o = await openAs(h, browser, base, { w, h: ht }, theme, 'en');
    const page = o.page;
    await example(h, page);
    await page.locator('[data-testid=inl-head-row]').waitFor({ timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(300);
    const s = await stripNow(page);
    const tag = `${w}×${ht} ${theme}`;
    ok(!!s && (s.named === null || (!s.over && !s.more.includes('end') && s.inStrip)), `BL447 ${tag}: the preset's name shows only while every tile fits the row (no tile behind the fade)`, JSON.stringify(s));
    ok(!!s && /DAC static|By source|Custom/.test(s.cz), `BL447 ${tag}: Customize… names the preset in its name and tooltip`, s?.cz);
    if (w === 1920) ok(!!s && s.named !== null, `BL447 ${tag}: with room, the preset's name shows under Customize…`, JSON.stringify(s));
    if (w === 390) ok(!!s && s.named === null, `BL447 ${tag}: on a phone the tiles scroll, so the name stays in Customize…'s name only`, JSON.stringify(s));
    await page.locator('[data-testid=inl-headline]').screenshot({ path: join(OUT, `k13b-strip-${w}-${theme}.png`) }).catch(() => {});
    if (w === 1440 && theme === 'light') {
      // BL446: one Tab stop; arrows, Home and End; Tab leaves and Shift+Tab comes back to the button last focused.
      ok(!!s && s.role === 'toolbar' && !!s.label, 'BL446: the tiles\' row is a named toolbar', JSON.stringify(s && { role: s.role, label: s.label }));
      await page.locator('[data-testid=inl-head-row] > div > button[tabindex="0"]').first().focus();
      const a0 = await active(page);
      await page.keyboard.press('ArrowRight');
      const a1 = await active(page);
      await page.keyboard.press('End');
      const a2 = await active(page);
      await page.keyboard.press('ArrowRight');
      const a3 = await active(page);
      await page.keyboard.press('Home');
      const a4 = await active(page);
      await page.keyboard.press('ArrowLeft');
      const a5 = await active(page);
      ok(a0.n >= 6 && a0.zero === 1 && a0.i === 0 && a1.i === 1 && a2.i === a0.n - 1 && a3.i === a0.n - 1 && a4.i === 0 && a5.i === 0 && a1.zero === 1,
        'BL446: one Tab stop in the row; → moves one button, End and Home to the ends, no wrap-around', JSON.stringify([a0, a1, a2, a3, a4, a5].map((a) => a.i)) + ` of ${a0.n}`);
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Tab');
      const out = await active(page);
      await page.keyboard.press('Shift+Tab');
      const back = await active(page);
      ok(!out.inRow && back.inRow && back.i === 2 && back.zero === 1, 'BL446: Tab leaves the row at once; Shift+Tab comes back to the button last focused', JSON.stringify({ out: out.id, back: back.i }));
      // Enter on a tile still opens its row in the rail.
      await page.keyboard.press('Home');
      await page.keyboard.press('Enter');
      const went = await page.waitForFunction(() => !!document.activeElement?.closest('[data-testid=inl-rail]'), null, { timeout: 4000 }).then(() => true, () => false);
      ok(went, 'BL446: Enter on a tile still opens its row in the Results rail');
    }
    await o.context.close();
  }
}

const sweepNow = (page) => page.evaluate(() => {
  const o = document.querySelector('[data-testid=inl-overview]');
  const c = document.querySelector('[data-testid=inl-overview-canvas]');
  const bar = o?.querySelector('[role=toolbar]');
  return o && c ? { from: +o.dataset.from, to: +o.dataset.to, mode: c.dataset.mode, from0: document.querySelector('[data-testid=inl-ov-from]')?.value ?? '', undo: document.querySelector('[data-testid=inl-undo]')?.getAttribute('title') ?? '', barOver: bar ? bar.scrollWidth > bar.clientWidth + 1 : null } : null;
});

export async function k13bOverview(browser, base, flags, h) {
  const { ok, OUT, join } = h;
  console.log('\n=== K13b: the Sweep\'s Zoom mode (BL453)');
  for (const [w, ht, theme] of [[1440, 900, 'light'], [390, 844, 'dark']]) {
    const o = await openAs(h, browser, base, { w, h: ht }, theme, 'en');
    const page = o.page;
    await example(h, page);
    await showSweep(page);
    await waitOverview(page, 2);
    await page.waitForTimeout(400);
    const tag = `${w}×${ht} ${theme}`;
    await page.click('[data-testid=inl-ov-mode-zoom]');
    const pressed = await page.getAttribute('[data-testid=inl-ov-mode-zoom]', 'aria-pressed');
    const s0 = await sweepNow(page);
    ok(pressed === 'true' && s0?.mode === 'zoom', `BL453 ${tag}: Zoom is a fourth drag mode, pressed when chosen`, JSON.stringify({ pressed, mode: s0?.mode }));
    await page.locator('[data-testid=inl-overview]').locator('[role=toolbar]').first().screenshot({ path: join(OUT, `k13b-sweep-modes-${w}-${theme}.png`) }).catch(() => {});
    if (w === 390) {
      ok(!!s0 && s0.barOver === false, `BL453 ${tag}: the Sweep's row of modes fits a phone`, JSON.stringify(s0));
      await o.context.close();
      continue;
    }
    const box = await page.locator('[data-testid=inl-overview-canvas]').boundingBox();
    const y = box.y + box.height * 0.3;
    await page.mouse.move(box.x + box.width * 0.35, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.45, y, { steps: 4 });
    await page.mouse.move(box.x + box.width * 0.55, y, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    const s1 = await sweepNow(page);
    const span0 = s0.to - s0.from;
    const span1 = s1.to - s1.from;
    ok(!!s1 && span1 < span0 * 0.4 && span1 > span0 * 0.05 && s1.from > s0.from && s1.from0 === s0.from0 && s1.undo === s0.undo,
      `BL453 ${tag}: a plain drag in Zoom zooms the view to the stretch dragged, with no edit (range and undo as before)`, `span ${(span0 / 1000).toFixed(0)} → ${(span1 / 1000).toFixed(0)} s, undo "${s1?.undo}"`);
    await page.locator('[data-testid=inl-overview]').screenshot({ path: join(OUT, `k13b-sweep-zoomed-${theme}.png`) }).catch(() => {});
    await o.context.close();
  }
}

const traceOrder = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-traces-list] [data-trace]')].map((r) => r.dataset.trace));
const orderNow = (page) => page.evaluate(() => {
  const g = document.querySelector('[data-testid=inl-look-order]');
  const b = (k) => document.querySelector(`[data-testid=inl-look-order-${k}]`)?.disabled ?? null;
  return g ? { at: +g.dataset.at, up: b('up'), down: b('down'), front: b('front'), label: g.getAttribute('aria-label'), undo: document.querySelector('[data-testid=inl-undo]')?.getAttribute('title') ?? '' } : null;
});

export async function k13bLooks(browser, base, flags, h) {
  const { ok, OUT, join } = h;
  console.log('\n=== K13b: a trace\'s order in the trace inspector (BL451)');
  for (const theme of ['light', 'dark']) {
    const o = await openAs(h, browser, base, { w: 1440, h: 900 }, theme, 'en');
    const page = o.page;
    await example(h, page);
    await chartTab(page, 'inl');
    await page.click('[data-testid=inl-chart-traces]');
    await page.locator('[data-testid=inl-left-panel-traces] [data-testid=inl-traces-list]').waitFor({ timeout: 8000 }).catch(() => {});
    const before = await traceOrder(page);
    await page.click('[data-testid=inl-trace-props-band]');
    await page.locator('[data-testid=inl-look-order]').waitFor({ timeout: 8000 }).catch(() => {});
    const r0 = await orderNow(page);
    ok(!!r0 && r0.label?.includes(`of ${before.length}`), `BL451 ${theme}: the trace inspector shows the trace's place in its chart's order`, JSON.stringify(r0));
    await page.locator('[data-testid=inl-trace-inspector]').screenshot({ path: join(OUT, `k13b-order-${theme}.png`) }).catch(() => {});
    if (theme === 'dark') {
      await o.context.close();
      continue;
    }
    await page.click('[data-testid=inl-look-order-front]');
    await page.waitForTimeout(400);
    const r1 = await orderNow(page);
    const after = await traceOrder(page);
    ok(!!r1 && r1.at === before.length - 1 && r1.front === true && r1.down === true && r1.up === false && after.at(-1) === 'band' && /order of/i.test(r1.undo),
      'BL451: To the front puts the trace last in the legend (drawn over the others), one undo entry', `${before.join(' ')} → ${after.join(' ')}; ${JSON.stringify(r1)}`);
    await page.click('[data-testid=inl-look-order-up]');
    await page.waitForTimeout(300);
    const r2 = await orderNow(page);
    ok(!!r2 && r2.at === before.length - 2, 'BL451: Up moves it one place back', JSON.stringify(r2));
    const kept = await page.evaluate(() => Object.keys(localStorage).filter((k) => /^inl\.plots/.test(k)).map((k) => localStorage.getItem(k)).join(' '));
    ok(/"order"/.test(kept) && /band/.test(kept), 'BL451: the order is kept with the looks (localStorage)', kept.slice(0, 160));
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(400);
    const undone = await traceOrder(page);
    ok(JSON.stringify(undone) === JSON.stringify(before), 'BL451: two undos give the chart\'s own order back', undone.join(' '));
    await o.context.close();
  }
}

export async function k13bToolbar(browser, base, flags, h) {
  const { ok, OUT, join } = h;
  console.log('\n=== K13b: the selects outside the Inspector are the plotter\'s PlSelect (BL469)');
  for (const theme of ['light', 'dark']) {
    const o = await openAs(h, browser, base, { w: 1440, h: 900 }, theme, 'en');
    const page = o.page;
    await example(h, page);
    const src = page.locator('[data-testid=inl-chart-source]');
    await src.waitFor({ timeout: 15000 }).catch(() => {});
    const role = await src.getAttribute('role').catch(() => null);
    const opts = await choiceOptions(page, 'inl-chart-source');
    ok(role === 'combobox' && opts.length === 3, `BL469 ${theme}: the source switch is the plotter's PlSelect (${opts.length} sources)`, opts.map((q) => q.text).join(' | '));
    await src.click();
    await page.waitForTimeout(200);
    await page.screenshot({ path: join(OUT, `k13b-source-open-${theme}.png`), clip: { x: 0, y: 0, width: 1000, height: 260 } }).catch(() => {});
    await page.keyboard.press('Escape');
    if (theme === 'dark') {
      await o.context.close();
      continue;
    }
    // By keys: ↓ opens, End, Enter chooses; the chart follows.
    await src.focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    const want = opts.at(-1)?.value;
    const shown = await page.waitForFunction((v) => document.querySelector('[data-testid=inl-chart]')?.dataset.source === v || document.querySelector('[data-testid=inl-headline]')?.dataset.source === v, want, { timeout: 8000 }).then(() => true, () => false);
    ok(shown && (await src.getAttribute('data-value')) === want, 'BL469: by keys (↓, End, Enter) the source switch changes the chart', want);
    await pickChoice(page, 'inl-chart-source', 'pair');
    // The dock's codes and visits, the Sweep's Show ▾: no native select left in the analyser.
    if (!(await page.locator('[data-testid=inl-dock-body]').count())) await page.click('[data-testid=inl-toggle-dock]');
    await page.click('[data-testid=inl-dock-tab-codes]').catch(() => {});
    const codes = await choiceOptions(page, 'inl-codes-source');
    await page.click('[data-testid=inl-dock-tab-visits]').catch(() => {});
    const logs = await choiceOptions(page, 'inl-dock-log');
    await showSweep(page);
    await page.click('[data-testid=inl-chart-show]');
    const col = await pickChoice(page, 'inl-ov-colour', 'run').catch(() => null);
    const natives = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-analyser] select')].map((s) => s.dataset.testid ?? s.className));
    ok(codes.length >= 2 && logs.length >= 2 && col === 'run' && natives.length === 0, 'BL469: the dock\'s source and log and the Sweep\'s band colour are PlSelects; no native select left in the analyser',
      JSON.stringify({ codes: codes.length, logs: logs.length, col, natives }));
    await pickChoice(page, 'inl-ov-colour', 'code').catch(() => {});
    await page.keyboard.press('Escape');
    await o.context.close();
  }
}
