// Area `studio`, part 2 (step V1d of docs/inl-dnl/milestones-2.md, D28): narrow and phone. With the owner's A0/B0
// paired (the example when absent). H2a (D40): the headline strip (`inl-headline`, DAC static's six tiles) is the
// stage's first row at every width: above the chart at 1000×800, where a press on a tile opens the Results rail, and
// at 1440. At 390×844 the strip, then the chart (at least 300 px of canvas), both on screen without scrolling the page
// or the stage; the Data, Results, Inspector and Tables sheets each open and close (P3: Theory is a tab in the top bar). Called by ui-studio.mjs (the strip's
// own checks are area headline). V6b: the chart fills the stage below the headline, whose values are never cut; no
// status chip is cut mid-word; the status note's × and an on More ▾ (its chart shown) read at 4.5:1 in Light.

import { chartTab } from './ui-strip.mjs';

const SIX = ['inl', 'dnl', 'mono', 'missing', 'offset', 'gain'];

const look = (page) =>
  page.evaluate(() => {
    const box = (el) => {
      if (!el || !el.getClientRects().length) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), b: Math.round(r.bottom), r: Math.round(r.right) };
    };
    const stage = document.querySelector('[data-testid=inl-stage]');
    const head = document.querySelector('[data-testid=inl-headline]');
    const status = document.querySelector('[data-testid=inl-status-line]');
    return {
      vw: innerWidth,
      vh: innerHeight,
      scrollY: Math.round(scrollY),
      stageTop: stage ? Math.round(stage.scrollTop) : null,
      chart: box(document.querySelector('[data-testid=inl-chart] canvas')),
      head: box(head),
      floor: Math.round(status?.getBoundingClientRect().top ?? innerHeight),
      items: head ? [...head.querySelectorAll('[data-testid=inl-head-tile]')].map((e) => ({ k: e.dataset.fig, ...box(e), text: e.textContent.trim().slice(0, 40) })) : [],
    };
  });

async function open(h, page, files) {
  if (files) await h.dropFiles(page, files);
  else await page.evaluate(() => document.querySelector('[data-testid=inl-start-example]').click());
  await h.waitSummary(page, { logs: 2 });
  await page.evaluate(() => document.querySelector('[data-testid=inl-pair-accept]')?.click());
  await h.waitSummary(page, { logs: 2, pair: true });
  // V2b (D30): accepting shows the pair's sweep once; the INL tab is the way back.
  await page.evaluate(() => document.querySelector('[data-testid=inl-chart-tab-inl]')?.click());
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-chart]')?.dataset.kind === 'inl', null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(300);
}

/** V6a: the chart strip's controls (tabs apart) outside the strip or the screen, the strip's own overflow, its rows, and
 *  whether the tabs sit inside the screen. W1 (D57): the view tools are the toolbar's (`toolsOut`: those outside the
 *  screen or their toolbar line); on a phone the strip is one line that scrolls sideways (`scrolls`), so a control
 *  past its edge is in reach by scrolling and only one above or below it counts as out. */
export const stripReach = (page) =>
  page.evaluate(() => {
    const bar = document.querySelector('[data-testid=inl-charts] > div:first-child');
    if (!bar) return null;
    const b = bar.getBoundingClientRect();
    const scrolls = /auto|scroll/.test(getComputedStyle(bar).overflowX);
    const tabs = bar.querySelector('[role=tablist]');
    const items = [...bar.querySelectorAll(':scope > *')].filter((e) => e !== tabs && e.dataset.testid !== 'inl-chart-note' && e.dataset.testid !== 'inl-adc-note' && e.getClientRects().length);
    const out = items.filter((e) => {
      const r = e.getBoundingClientRect();
      const side = r.left < Math.max(0, b.left) - 0.5 || r.right > Math.min(innerWidth, b.right) + 0.5;
      return (side && !scrolls) || r.top < b.top - 0.5 || r.bottom > b.bottom + 0.5;
    }).map((e) => e.dataset.testid || e.getAttribute('aria-label') || e.className);
    const group = document.querySelector('[data-testid=inl-view-tools]');
    const line = group?.closest('[role=toolbar]');
    const lb = line?.getBoundingClientRect();
    const tools = group ? [...group.querySelectorAll('button, [data-testid$=-wrap]')].filter((e) => e.getClientRects().length) : [];
    const toolsOut = tools.filter((e) => {
      const r = e.getBoundingClientRect();
      return !lb || r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < lb.top - 0.5 || r.bottom > lb.bottom + 0.5;
    }).map((e) => e.dataset.testid || e.getAttribute('aria-label'));
    const t = tabs?.getBoundingClientRect();
    const has = (id) => !!document.querySelector(`[data-testid=${id}]`)?.getClientRects().length;
    return {
      vw: innerWidth, h: Math.round(b.height), items: items.length, out, cut: bar.scrollWidth - bar.clientWidth, scrolls,
      tabsIn: !!t && t.left >= -0.5 && (scrolls || t.right <= innerWidth + 0.5), tabsScroll: tabs ? tabs.scrollWidth - tabs.clientWidth : 0,
      line: line?.dataset.testid ?? null, toolsOut,
      show: has('inl-chart-show'), traces: has('inl-chart-traces'), notes: has('inl-tool-notes'), fit: has('inl-fit'),
    };
  });

/** V6b at phone width: the chart canvas's height and its gap below the headline (H2a: above it), headline values cut,
 *  whether the values share a line, status chips cut without an ellipsis. */
const phoneFit = (page) =>
  page.evaluate(() => {
    const c = [...document.querySelectorAll('[data-testid=inl-chart] canvas')].find((e) => e.getClientRects().length);
    const head = document.querySelector('[data-testid=inl-headline]');
    const cb = c?.closest('[data-fill]')?.getBoundingClientRect();
    const hb = head?.getBoundingClientRect();
    const values = head ? [...head.querySelectorAll('[data-testid=inl-head-value]')] : [];
    const labelsCut = values.filter((l) => l.scrollWidth > l.clientWidth + 1).map((l) => l.textContent);
    const vals = values.map((v) => Math.round(v.getBoundingClientRect().bottom));
    const rowsAligned = vals.length === 6 && vals.every((v) => v === vals[0]);
    const box = document.querySelector('[data-testid=inl-chips]')?.getBoundingClientRect();
    const chipsCut = [...document.querySelectorAll('[data-testid=inl-chips] > span')].filter((s) => {
      const r = s.getBoundingClientRect();
      const cs = getComputedStyle(s);
      const ellipsis = cs.textOverflow === 'ellipsis' && s.title === s.textContent;
      const clipped = r.right > box.right + 0.5 || s.scrollWidth > s.clientWidth + 1;
      return r.left < box.right && clipped && !ellipsis;
    }).map((s) => s.textContent);
    return { chartH: Math.round(c?.getBoundingClientRect().height ?? 0), gap: cb && hb ? Math.round(cb.top - hb.bottom) : null, labelsCut, rowsAligned, vals, chipsCut };
  });

/** V6b: the contrast of an element's text colour against the first opaque background behind it (colours read by
 *  painting them, so any CSS colour form works). */
export const textContrast = (page, sel) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const cv = document.createElement('canvas');
    cv.width = cv.height = 1;
    const g = cv.getContext('2d', { willReadFrequently: true });
    const rgba = (c) => {
      g.clearRect(0, 0, 1, 1);
      g.fillStyle = '#000';
      g.fillStyle = c;
      g.fillRect(0, 0, 1, 1);
      return [...g.getImageData(0, 0, 1, 1).data];
    };
    // The backgrounds up to the first opaque one, painted over each other from the back.
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const c = getComputedStyle(e).backgroundColor;
      if (!c || c === 'transparent') continue;
      layers.push(c);
      if (rgba(c)[3] === 255) break;
    }
    g.clearRect(0, 0, 1, 1);
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 1, 1);
    for (const c of layers.reverse()) {
      g.fillStyle = c;
      g.fillRect(0, 0, 1, 1);
    }
    const bg = [...g.getImageData(0, 0, 1, 1).data];
    const fg = rgba(getComputedStyle(el).color);
    const lum = ([r, gg, b]) => [r, gg, b].map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
    const [l1, l2] = [lum(fg), lum(bg ?? [255, 255, 255])].sort((a, b) => b - a);
    return Math.round(((l1 + 0.05) / (l2 + 0.05)) * 100) / 100;
  }, sel);

export async function studioNarrow(browser, base, h, files, label) {
  const { ok, openPage } = h;
  // Narrow: the strip above the chart; a press on a tile opens the rail.
  const n = await openPage(browser, base, { viewport: { width: 1000, height: 800 } });
  await open(h, n.page, files);
  let r = await look(n.page);
  ok(r.head && r.chart && r.head.b <= r.chart.y + 1 && r.head.y >= 0 && SIX.every((k) => r.items.some((i) => i.k === k)),
    `${label} 1000×800: the headline strip (DAC static's six tiles) sits above the chart`, JSON.stringify({ head: r.head, chart: r.chart, items: r.items.map((i) => `${i.k} ${i.text}`) }));
  await n.page.click('[data-testid=inl-head-tile][data-fig=inl]');
  await n.page.waitForTimeout(300);
  const rail = await n.page.locator('[data-testid=inl-results]').isVisible();
  ok(rail, `${label} 1000×800: a press on a tile opens the Results rail`);
  await n.context.close();
  const w = await openPage(browser, base, { viewport: { width: 1440, height: 900 } });
  await w.page.click('[data-testid=inl-start-example]');
  await h.waitSummary(w.page, { logs: 2 });
  await w.page.waitForFunction(() => document.querySelector('[data-testid=inl-headline]'), null, { timeout: 8000 }).catch(() => {});
  const wl = await look(w.page);
  ok(!!wl.head && !!wl.chart && wl.head.b <= wl.chart.y + 1, '1440×900: the headline strip is above the chart there too (H2a: at every width)', JSON.stringify({ head: wl.head, chart: wl.chart }));
  await w.context.close();

  // Phone: the strip, then the chart, without scrolling; every sheet opens.
  const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const p = ph.page;
  await open(h, p, files);
  r = await look(p);
  const allIn = r.items.length === 6 && r.items.every((i) => i.y >= 0 && i.b <= r.floor) && r.items[0].x >= 0 && r.items[0].r <= r.vw && r.head.r <= r.vw;
  console.log(`${label} 390×844: chart ${r.chart?.w}×${r.chart?.h} at ${r.chart?.y}–${r.chart?.b}, strip ${r.head?.y}–${r.head?.b}, status line at ${r.floor}`);
  ok(r.scrollY === 0 && r.stageTop === 0 && r.chart && r.chart.h >= 290 && r.chart.y >= 0 && r.chart.b <= r.floor && r.head && r.head.b <= r.chart.y + 1 && allIn && SIX.every((k) => r.items.some((i) => i.k === k)),
    `${label} 390×844: the headline strip (one swiped row of six) and then the chart (≥ 290 px) are on screen without scrolling`, JSON.stringify({ chart: r.chart, head: r.head, floor: r.floor, items: r.items.map((i) => `${i.k} ${i.text}`) }));
  // V6b: the chart takes the stage's room left below the headline (its least height counts the chart strip's two rows),
  // no headline value cut, the values on one line, no status chip cut mid-word (a long one ends in an ellipsis with its
  // text in its title).
  const v6b = await phoneFit(p);
  ok(v6b.chartH >= 330 && v6b.gap <= 2 && v6b.labelsCut.length === 0 && v6b.rowsAligned && v6b.chipsCut.length === 0,
    `${label} 390×844: the chart fills the stage below the headline (≥ 330 px), whose values are whole and in line, and no status chip is cut mid-word`, JSON.stringify(v6b));
  const sheets = {};
  for (const sheet of ['left', 'right', 'inspector', 'dock']) {
    await p.evaluate((q) => document.querySelector(q).click(), `[data-testid=inl-sheet-${sheet}]`);
    await p.waitForTimeout(300);
    sheets[sheet] = await p.evaluate((sheet) => {
      const sel = { left: '[data-testid=inl-left]', right: '[data-testid=inl-results]', inspector: '[data-testid=inl-results]', dock: '[data-testid=inl-dock]' }[sheet];
      const el = document.querySelector(sel);
      if (!el || !el.getClientRects().length) return null;
      const b = el.getBoundingClientRect();
      return b.height > 100 && b.top >= 0 && b.bottom <= innerHeight + 1 && b.width >= innerWidth - 2;
    }, sheet);
    await p.evaluate((q) => document.querySelector(q).click(), `[data-testid=inl-sheet-${sheet}]`);
    await p.waitForTimeout(200);
  }
  ok(Object.values(sheets).every(Boolean), `${label} 390×844: the Data, Results, Inspector and Tables sheets each open over the screen's width (P3: the theory is a tab in the top bar)`, JSON.stringify(sheets));
  await p.click('[data-testid=inl-head-tile][data-fig=inl]');
  await p.waitForTimeout(300);
  const res = await p.evaluate(() => document.querySelector('[data-testid=inl-sheet-right]')?.getAttribute('aria-expanded'));
  ok(res === 'true', `${label} 390×844: a press on a tile opens the Results sheet`, String(res));
  // The Results sheet is open now (the tap): the phone shot shows it over the chart.
  if (h.flags?.shots) {
    await p.waitForTimeout(200);
    await p.screenshot({ path: h.join(h.OUT, 'ui-studio-phone.png') });
  }
  // V6a, W1 (D57): the chart strip at phone width on the INL chart: one line that scrolls sideways (tabs, More ▾, Show ▾),
  // its note hidden; the view tools on the toolbar's second line, every one on screen; Show ▾ opens on screen and (W5b) the
  // Traces button opens the Data sheet at Traces.
  await p.evaluate(() => document.querySelector('[data-testid=inl-sheet-right]')?.click());
  await p.waitForTimeout(200);
  await p.evaluate(() => document.querySelector('[data-testid=inl-chart-tab-inl]')?.click());
  await p.waitForFunction(() => document.querySelector('[data-testid=inl-chart]')?.dataset.kind === 'inl', null, { timeout: 8000 }).catch(() => null);
  await p.waitForTimeout(300);
  const sr = await stripReach(p);
  const pops = {};
  for (const id of ['inl-chart-show', 'inl-chart-traces']) {
    await p.click(`[data-testid=${id}]`);
    if (id === 'inl-chart-traces') {
      // W5b (D60): on a phone the Traces button opens the Data sheet at Traces, the tab focused and its list on screen.
      pops[id] = await p.waitForFunction(() => {
        const el = document.querySelector('[data-testid=inl-left-panel-traces]:not([hidden]) [data-testid=inl-traces-list]');
        const b = el?.getBoundingClientRect();
        return document.querySelector('[data-testid=inl-sheet-left]')?.getAttribute('aria-expanded') === 'true' && document.activeElement?.getAttribute('data-testid') === 'inl-left-tab-traces' && !!b && b.width > 0 && b.left >= -0.5 && b.right <= innerWidth + 0.5;
      }, null, { timeout: 6000 }).then(() => true, () => false);
      await p.evaluate(() => document.querySelector('[data-testid=inl-sheet-left]')?.click());
      await p.waitForTimeout(250);
      continue;
    }
    pops[id] = await p.evaluate((id) => {
      const el = document.querySelector(`[data-testid=${id}-pop]`);
      const b = el?.getBoundingClientRect();
      return !!b && b.width > 0 && b.left >= -0.5 && b.right <= innerWidth + 0.5 && b.top >= 0;
    }, id);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(150);
  }
  ok(!!sr && sr.out.length === 0 && sr.scrolls && sr.h <= 34 && sr.tabsIn && sr.line === 'inl-toolbar-view' && sr.toolsOut.length === 0 && sr.show && sr.traces && sr.notes && sr.fit && Object.values(pops).every(Boolean),
    `${label} 390×844: the chart strip one line scrolling sideways, the view tools all on screen in the toolbar's second line (W1), Show ▾ opens on screen and the Traces button opens the Data sheet at Traces, focused (W5b)`, JSON.stringify({ ...sr, pops }));
  await p.screenshot({ path: h.join(h.OUT, 'v6a-phone-strip.png'), clip: { x: 0, y: 0, width: 390, height: 560 } });
  // V6b: More ▾ on (a chart from it shown) writes in the accent, not the plotter's white accent ink on the light tint;
  // the status note's × in the ink.
  const moreKind = await p.evaluate(() => (document.querySelector('[data-testid=inl-chart-more-wrap]')?.dataset.kinds ?? '').split(' ').filter(Boolean)[0] ?? null);
  if (moreKind) await chartTab(p, moreKind);
  await p.waitForTimeout(200);
  const moreOn = moreKind ? await textContrast(p, '[data-testid=inl-chart-more]') : null;
  const noteX = await textContrast(p, '[data-testid=inl-status-note] > button');
  ok(moreOn !== null && moreOn >= 4.5 && noteX !== null && noteX >= 4.5, `${label} 390×844 Light: More ▾ on (${moreKind}) and the status note's × read at 4.5:1 or more`, `More ▾ ${moreOn}:1, × ${noteX}:1`);
  ok(ph.rec.errors.length === 0 && n.rec.errors.length === 0, `${label} narrow and phone: no page error`, [...ph.rec.errors, ...n.rec.errors].slice(0, 3).join(' '));
  await ph.context.close();
}
