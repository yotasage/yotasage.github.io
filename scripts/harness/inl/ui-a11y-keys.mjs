// Area `a11y` of npm run ui, part 2 (step L14b): keys and phone. The key map opens from its toolbar button and from
// `?`, lists the page's keys by group, keeps the focus inside and gives it back on Escape; `?` typed in a field does not
// open it. Tab from the top of the page with the example open reaches the toolbar, the Export button, the key map button,
// the Logs, the Inspector, the chart tabs and the chart, the dock's table and the Theory panel (opened), ends in the site footer (no
// trap), and every stop shows a focus ring (outline or box-shadow) of at least 3:1 against what is behind it, in Light,
// Dark and High Contrast. K16 (BL411): a stop's ring counts only when it is the focus's own: after the walk each stop
// is read again with nothing focused, and its outline or box-shadow must differ from the focused one (a card's own
// shadow is no focus ring). At 390×844: the shell, the Logs, Inspector and dock sheets, every dock and chart tab, the
// File menu, the Export tab (E6), the key map, the theory and the ADC box without sideways overflow. Called by ui-a11y.mjs.

import { showSweep } from './ui-overview.mjs';
import { chartTab, stripKinds } from './ui-strip.mjs';
import { closeTheory, openTheory } from './ui-theory.mjs';
import { openAllInPage, openAllSections, pickChoice } from './ui-insp.mjs';
import { toAnalyser, toExport } from './ui-exports.mjs';

/** Every focus stop from the top of the page, pressing Tab until the footer's last link or `max` presses. */
async function tabWalk(page, max = 600) {
  await page.evaluate(() => {
    document.activeElement?.blur();
    window.scrollTo(0, 0);
  });
  await page.mouse.click(2, 2);
  await page.evaluate(() => (window.__tabEls = []));
  const stops = [];
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const s = await page.evaluate(() => {
      const A = window.__a11y;
      const el = document.activeElement;
      if (!el || el === document.body) return { id: 'body' };
      const cs = getComputedStyle(el);
      const ow = parseFloat(cs.outlineWidth) || 0;
      const outline = cs.outlineStyle !== 'none' && ow >= 1;
      const shadow = cs.boxShadow && cs.boxShadow !== 'none';
      window.__tabEls.push({ el, outline: outline ? `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}` : 'none', shadow: shadow ? cs.boxShadow : 'none' });
      const bg = A.bgOf(el.parentElement ?? el);
      let ring = 0;
      if (outline) ring = A.ratio(A.over(A.rgba(cs.outlineColor), bg), bg);
      else if (shadow) {
        const m = /(rgba?\([^)]*\)|#[0-9a-f]{3,8}|oklch\([^)]*\)|color\([^)]*\))/i.exec(cs.boxShadow);
        ring = m ? A.ratio(A.over(A.rgba(m[1]), bg), bg) : 0;
      }
      const where = el.closest('[data-testid=inl-inspector]') ? 'inspector'
        : el.closest('[data-testid=inl-dock-body]') ? 'dock'
        : el.closest('[data-testid=inl-charts]') ? 'charts'
        : el.closest('[data-testid=inl-toolbar]') ? 'toolbar'
        : el.closest('[data-testid=inl-theory-view]') ? 'theory'
        : el.closest('[data-testid=inl-analyser]') ? 'analyser'
        : el.closest('footer') ? 'footer'
        : el.closest('[data-testid=inl-title-bar]') ? 'title'
        : el.closest('[data-testid=inl-status-line]') ? 'status'
        : el.closest('[data-testid=inl-overview]') ? 'overview'
        : 'other';
      const tid = el.dataset.testid ?? el.closest('[data-testid]')?.dataset.testid ?? '';
      const desc = `${el.tagName.toLowerCase()}${tid ? `[${tid}]` : ''}${el.getAttribute('aria-label') ? ` "${el.getAttribute('aria-label').slice(0, 30)}"` : el.textContent ? ` "${el.textContent.trim().slice(0, 30)}"` : ''}`;
      const lastFooter = [...document.querySelectorAll('footer a, footer button')].filter((e) => e.offsetParent).pop();
      return { id: desc, where, tid, visible: outline || shadow, ring: Number(ring.toFixed(2)), last: el === lastFooter, el: el.getBoundingClientRect().width > 0 };
    });
    stops.push(s);
    if (s.last) break;
  }
  // BL411: each stop again with nothing focused; `own` when its outline or box-shadow differs from the focused one.
  await page.evaluate(() => document.activeElement?.blur());
  const own = await page.evaluate(() =>
    window.__tabEls.map(({ el, outline, shadow }) => {
      if (!el.isConnected) return null;
      const cs = getComputedStyle(el);
      const o = cs.outlineStyle !== 'none' && (parseFloat(cs.outlineWidth) || 0) >= 1 ? `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}` : 'none';
      const sh = cs.boxShadow && cs.boxShadow !== 'none' ? cs.boxShadow : 'none';
      return (outline !== 'none' && outline !== o) || (shadow !== 'none' && shadow !== sh);
    }),
  );
  stops.forEach((s, i) => (s.own = own[i] ?? null));
  return stops;
}

/** V1c: the ADC fixture shows its DAC log first and folds the ADC groups in the rail; this shows the first ADC log. */
async function showFirstAdc(page) {
  const v = await page.waitForFunction(() => (document.querySelector('[data-testid=inl-source-switch]')?.dataset.adc ?? '').split(' ').filter(Boolean)[0] ?? null, null, { timeout: 90000 }).then((x) => x.jsonValue(), () => null);
  if (v) await pickChoice(page, 'inl-chart-source', v);
}

export async function areaA11yKeys(browser, base, flags, h) {
  const { ok, openThemed, noOverflow, waitSummary } = h;

  // The key map: the button, `?`, focus kept inside and given back, `?` in a field.
  const k = await openThemed(h, browser, base, 'light');
  const p = k.page;
  await p.click('[data-testid=inl-start-example]');
  await waitSummary(p, { logs: 2 });
  await p.focus('[data-testid=inl-keys-open]').catch(() => {});
  await p.keyboard.press('Enter');
  const opened = await p.waitForSelector('[data-testid=inl-keys]', { timeout: 3000 }).then(() => true, () => false);
  const map = await p.evaluate(() => {
    const d = document.querySelector('[data-testid=inl-keys]');
    if (!d) return null;
    return {
      role: d.getAttribute('role'),
      modal: d.getAttribute('aria-modal'),
      name: d.getAttribute('aria-label') ?? d.getAttribute('aria-labelledby'),
      groups: [...d.querySelectorAll('[data-key-group]')].map((g) => g.dataset.keyGroup),
      keys: [...d.querySelectorAll('[data-key-id]')].map((r) => r.dataset.keyId),
      focusIn: d.contains(document.activeElement),
      raw: (d.textContent.match(/inl\.keys\.[\w.-]+/g) ?? []).length,
    };
  });
  const need = ['undo', 'redo', 'open', 'paste', 'keys', 'escape', 'chart-step', 'chart-ends', 'overview-step', 'overview-visits', 'overview-zoom', 'overview-pan', 'overview-leave', 'table-rows', 'table-page', 'splitter', 'field-apply', 'view-zoom-x', 'view-zoom-y', 'view-pan-x', 'view-pan-y', 'view-select', 'view-pan', 'view-box', 'view-space', 'view-middle', 'view-fit', 'view-fity', 'view-back', 'view-step', 'view-touch', 'view-text', 'view-arrow', 'view-marker', 'view-tool-esc', 'view-note-edit', 'view-note-delete'];
  ok(opened && map && map.role === 'dialog' && map.modal === 'true' && map.name && map.focusIn, 'the key map button opens a modal dialog with a name and the focus inside', JSON.stringify(map && { role: map.role, modal: map.modal, name: map.name, focusIn: map.focusIn }));
  ok(map && need.every((n) => map.keys.includes(n)) && map.raw === 0, 'the key map lists every key the page uses, in words', map ? `${map.keys.length} keys in ${map.groups.length} groups; missing ${need.filter((n) => !map.keys.includes(n)).join(', ') || 'none'}; ${map.raw} untranslated` : 'not open');
  for (let i = 0; i < 12; i++) await p.keyboard.press('Tab');
  const trapped = await p.evaluate(() => document.querySelector('[data-testid=inl-keys]')?.contains(document.activeElement) ?? false);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(150);
  const back = await p.evaluate(() => ({ open: !!document.querySelector('[data-testid=inl-keys]'), focus: document.activeElement?.dataset.testid ?? '' }));
  ok(trapped && !back.open && back.focus === 'inl-keys-open', 'Tab stays in the key map; Escape closes it and gives the focus back to its button', JSON.stringify({ trapped, ...back }));
  await p.mouse.click(600, 300);
  await p.keyboard.press('Shift+Slash');
  const byKey = await p.waitForSelector('[data-testid=inl-keys]', { timeout: 3000 }).then(() => true, () => false);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(150);
  // V1a: the overview's From/To fields are on the Sweep tab.
  await showSweep(p, 3000).catch((e) => console.log(`NOTE a11y-keys: no Sweep tab: ${String(e).slice(0, 160)}`));
  // `?` typed into a field types it (the first visible text field of the shell).
  const before = await p.locator('[data-testid=inl-keys]').count();
  const focused = await p.evaluate(() => {
    const el = [...document.querySelectorAll('[data-testid=inl-shell] input')].find((i) => /^(text|search|)$/.test(i.getAttribute('type') ?? '') && i.getClientRects().length > 0 && !i.disabled && !i.closest('details:not([open])'));
    el?.focus();
    return document.activeElement === el && el ? el.tagName + (el.dataset.testid ? `[${el.dataset.testid}]` : '') : null;
  });
  let typed = 'no field';
  if (focused) {
    await p.keyboard.press('Shift+Slash');
    typed = (await p.locator('[data-testid=inl-keys]').count()) ? 'opened' : 'typed';
    await p.keyboard.press('Escape');
  }
  ok(before === 0 && byKey && typed === 'typed', '`?` opens the key map, but not while typing in a field', JSON.stringify({ byKey, before, focused, typed }));
  if (flags.shots) {
    await p.click('[data-testid=inl-keys-open]');
    await p.waitForSelector('[data-testid=inl-keys]');
    await p.screenshot({ path: `${h.OUT}/a11y-keys.png`, clip: { x: 0, y: 0, width: 1000, height: 900 } });
    await p.keyboard.press('Escape');
  }
  await k.context.close();

  // Tab order and visible focus in every theme.
  for (const theme of ['light', 'dark', 'hc']) {
    const o = await openThemed(h, browser, base, theme, '', { viewport: { width: 1440, height: 900 } });
    await o.page.click('[data-testid=inl-start-example]');
    await waitSummary(o.page, { logs: 2 });
    await openAllSections(o.page);
    if (!(await o.page.locator('[data-testid=inl-dock-body]').count())) await o.page.click('[data-testid=inl-toggle-dock]');
    await o.page.click('[data-testid=inl-dock-tab-codes]');
    const stops = await tabWalk(o.page);
    const reached = new Set(stops.map((s) => s.where));
    const tids = new Set(stops.map((s) => s.tid));
    const want = ['title', 'toolbar', 'inspector', 'charts', 'dock', 'footer'];
    const end = stops.at(-1)?.last === true;
    ok(end && want.every((w) => reached.has(w)) && tids.has('inl-ws-analyser') && tids.has('inl-export-open') && tids.has('inl-keys-open') && [...tids].some((t) => t.startsWith('inl-chart-tab-')) && tids.has('inl-chart'), `${theme}: Tab reaches the workspace tabs, the toolbar, the Export button, the key map button, the Inspector, the chart tabs and the chart and the table and ends in the footer (no trap)`, `${stops.length} stops; reached ${[...reached].join(', ')}`);
    // W4b-1 (D61): the right panel's tabs are a WAI-ARIA tab list: the walk stops on the shown tab only, the arrows,
    // Home and End move the choice and the focus.
    ok(tids.has('inl-right-tab-inspector') && !tids.has('inl-right-tab-results'), `${theme}: Tab stops on the right panel's shown tab (Inspector) only`, [...tids].filter((t) => t.startsWith('inl-right-tab')).join(', '));
    if (theme === 'light') {
      const keys = [];
      await o.page.focus('[data-testid=inl-right-tab-inspector]');
      for (const k of ['ArrowLeft', 'ArrowLeft', 'End', 'Home', 'ArrowRight']) {
        await o.page.keyboard.press(k);
        keys.push(await o.page.evaluate(() => `${document.activeElement?.dataset.testid?.slice(14)}:${document.querySelector('[data-testid=inl-results]')?.dataset.tab}`));
      }
      ok(keys.join(' ') === 'results:results inspector:inspector inspector:inspector results:results inspector:inspector', `${theme}: the right panel's tabs follow ←, →, Home and End (focus and panel)`, keys.join(' '));
    }
    // P3 (D49): on the Theory tab the walk goes title bar → the view (Back, contents, topics, citations) → footer, never
    // into the analyser under it (inert).
    await openTheory(o.page);
    await o.page.waitForTimeout(300);
    const tstops = await tabWalk(o.page);
    const treached = new Set(tstops.map((s) => s.where));
    const ttids = new Set(tstops.map((s) => s.tid));
    ok(tstops.at(-1)?.last === true && treached.has('theory') && treached.has('title') && !['analyser', 'toolbar', 'inspector', 'charts', 'dock'].some((w) => treached.has(w)) && ttids.has('inl-theory-back') && ttids.has('inl-theory-toc'), `${theme}: on the Theory tab, Tab goes from the title bar through "← Back", the contents and the topics to the footer and never into the hidden analyser`, `${tstops.length} stops; reached ${[...treached].join(', ')}`);
    await closeTheory(o.page);
    const bad = [...stops, ...tstops].filter((s) => s.id !== 'body' && s.el && (!s.visible || s.ring < 3));
    ok(bad.length === 0, `${theme}: every focus stop shows a focus ring of at least 3:1`, bad.length ? `${bad.length} without: ${bad.slice(0, 6).map((s) => `${s.id} (${s.ring}:1)`).join('; ')}` : `${stops.length + tstops.length} stops`);
    // K16 (BL411): the ring is the focus's own: the stop unfocused has another outline or box-shadow.
    const notOwn = [...stops, ...tstops].filter((s) => s.id !== 'body' && s.el && s.own === false);
    const gone = [...stops, ...tstops].filter((s) => s.id !== 'body' && s.own === null).length;
    ok(notOwn.length === 0, `${theme}: every stop's ring is its focus's own (unfocused, its outline or box-shadow differs; BL411)`, notOwn.length ? `${notOwn.length} the same unfocused: ${[...new Set(notOwn.map((s) => s.id))].slice(0, 6).join('; ')}` : `${stops.length + tstops.length - gone} stops compared (${gone} gone from the page)`);
    await o.context.close();
  }

  // Phone 390×844: every area without sideways overflow.
  const ph = await openThemed(h, browser, base, 'light', '', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const pp = ph.page;
  await pp.click('[data-testid=inl-start-example]');
  await waitSummary(pp, { logs: 2 });
  const wide = [];
  const check = async (what) => {
    await pp.waitForTimeout(250);
    const w = await noOverflow(pp);
    if (w.sw > w.w || w.bw > w.w) wide.push(`${what} ${w.sw}/${w.bw} > ${w.w}`);
    return w;
  };
  await check('shell');
  for (const sheet of ['left', 'right', 'inspector', 'dock']) {
    if (!(await pp.locator(`[data-testid=inl-sheet-${sheet}]`).count())) continue;
    await pp.evaluate((q) => document.querySelector(q).click(), `[data-testid=inl-sheet-${sheet}]`);
    if (sheet === 'inspector') {
      await pp.waitForSelector('[data-testid=inl-inspector]', { state: 'attached', timeout: 8000 }).catch(() => {});
      await pp.evaluate(openAllInPage);
    }
    await check(`sheet ${sheet}`);
    if (sheet === 'dock') {
      for (const tab of ['codes', 'visits', 'runs', 'levels', 'notes']) {
        await pp.click(`[data-testid=inl-dock-tab-${tab}]`);
        await check(`dock ${tab}`);
      }
    }
    await pp.evaluate((q) => document.querySelector(q).click(), `[data-testid=inl-sheet-${sheet}]`);
  }
  const tabs = ['sweep', ...(await stripKinds(pp))];
  for (const tab of tabs) {
    await chartTab(pp, tab);
    await check(tab);
  }
  // E6: File ▾ (now with the session items) and the Export tab the toolbar's Export opens.
  await pp.click('[data-testid=inl-file-menu]');
  await check('File menu');
  await pp.keyboard.press('Escape');
  await toExport(pp);
  await check('Export tab');
  await toAnalyser(pp);
  if (await pp.locator('[data-testid=inl-keys-open]').count()) {
    await pp.click('[data-testid=inl-keys-open]');
    await check('key map');
    await pp.keyboard.press('Escape');
  }
  await openTheory(pp);
  await pp.evaluate(() => document.querySelectorAll('#inl-theory details').forEach((d) => (d.open = true)));
  await check('theory');
  await closeTheory(pp);
  await ph.context.close();
  const ad = await openThemed(h, browser, base, 'hc', '?inlFixture=adc', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await showFirstAdc(ad.page);
  await ad.page.waitForSelector('[data-testid=inl-adc-tiles]', { state: 'attached', timeout: 30000 }).catch(() => {});
  const aw = await noOverflow(ad.page);
  if (aw.sw > aw.w || aw.bw > aw.w) wide.push(`ADC box ${aw.sw}/${aw.bw} > ${aw.w}`);
  await ad.context.close();
  ok(wide.length === 0, 'phone 390×844: the shell, the three sheets, every dock and chart tab, File ▾, the Export tab, the key map, the theory and the ADC box without sideways overflow', wide.join('; ') || `${tabs.length} chart tabs`);
}
