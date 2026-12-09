// Area `studio`, part 2 (step V1d of docs/inl-dnl/milestones-2.md, D28): narrow and phone. With the owner's A0/B0
// paired (the example when absent): at 1000×800 the headline strip (`inl-headline`: max |INL|, max |DNL|, missing
// codes, monotonic) sits under the chart and a tap opens the Results rail; at 1440 there is none. At 390×844 the chart
// comes first (at least 300 px of canvas), then the strip with its four figures, both on screen without scrolling the
// page or the stage; the Setup, Results, Dock and Theory sheets each open and close. Called by ui-studio.mjs.

const FOUR = ['inl', 'dnl', 'missing', 'mono'];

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
      items: head ? [...head.querySelectorAll('[data-k]')].map((e) => ({ k: e.dataset.k, ...box(e), text: e.textContent.trim().slice(0, 40) })) : [],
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

/** V6a: the chart strip's controls (tabs apart) outside the strip or the screen, the strip's own overflow, its rows, and whether the tabs sit inside the screen. */
export const stripReach = (page) =>
  page.evaluate(() => {
    const bar = document.querySelector('[data-testid=inl-charts] > div:first-child');
    if (!bar) return null;
    const b = bar.getBoundingClientRect();
    const tabs = bar.querySelector('[role=tablist]');
    const items = [...bar.querySelectorAll(':scope > *, [data-testid=inl-view-tools] button, [data-testid=inl-view-tools] [data-testid$=-wrap]')]
      .filter((e) => e !== tabs && e.dataset.testid !== 'inl-chart-note' && e.dataset.testid !== 'inl-view-tools' && e.getClientRects().length);
    const out = items.filter((e) => {
      const r = e.getBoundingClientRect();
      return r.left < Math.max(0, b.left) - 0.5 || r.right > Math.min(innerWidth, b.right) + 0.5 || r.top < b.top - 0.5 || r.bottom > b.bottom + 0.5;
    }).map((e) => e.dataset.testid || e.getAttribute('aria-label') || e.className);
    const t = tabs?.getBoundingClientRect();
    const has = (id) => !!bar.querySelector(`[data-testid=${id}]`)?.getClientRects().length;
    return {
      vw: innerWidth, h: Math.round(b.height), items: items.length, out, cut: bar.scrollWidth - bar.clientWidth,
      tabsIn: !!t && t.left >= -0.5 && t.right <= innerWidth + 0.5, tabsScroll: tabs ? tabs.scrollWidth - tabs.clientWidth : 0,
      show: has('inl-chart-show'), traces: has('inl-chart-traces'), notes: has('inl-tool-notes'), fit: has('inl-fit'),
    };
  });

export async function studioNarrow(browser, base, h, files, label) {
  const { ok, openPage } = h;
  // Narrow: the strip under the chart; a tap opens the rail.
  const n = await openPage(browser, base, { viewport: { width: 1000, height: 800 } });
  await open(h, n.page, files);
  let r = await look(n.page);
  ok(r.head && r.chart && r.head.y >= r.chart.b - 1 && r.head.b <= r.floor && FOUR.every((k) => r.items.some((i) => i.k === k)),
    `${label} 1000×800: the headline strip (max |INL|, max |DNL|, missing codes, monotonic) sits under the chart`, JSON.stringify({ head: r.head, chart: r.chart, items: r.items.map((i) => `${i.k} ${i.text}`) }));
  await n.page.click('[data-testid=inl-headline]');
  const rail = await n.page.locator('[data-testid=inl-results]').isVisible();
  ok(rail, `${label} 1000×800: a tap on the strip opens the Results rail`);
  await n.context.close();
  const w = await openPage(browser, base, { viewport: { width: 1440, height: 900 } });
  await w.page.click('[data-testid=inl-start-example]');
  await h.waitSummary(w.page, { logs: 2 });
  ok(!(await w.page.locator('[data-testid=inl-headline]').count()), '1440×900: no headline strip (the rail is beside the chart)');
  await w.context.close();

  // Phone: the chart first, then the strip, without scrolling; every sheet opens.
  const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const p = ph.page;
  await open(h, p, files);
  r = await look(p);
  const allIn = r.items.length === 4 && r.items.every((i) => i.y >= 0 && i.b <= r.floor && i.x >= 0 && i.r <= r.vw);
  console.log(`${label} 390×844: chart ${r.chart?.w}×${r.chart?.h} at ${r.chart?.y}–${r.chart?.b}, strip ${r.head?.y}–${r.head?.b}, status line at ${r.floor}`);
  ok(r.scrollY === 0 && r.stageTop === 0 && r.chart && r.chart.h >= 290 && r.chart.y >= 0 && r.chart.b <= r.floor && r.head && r.head.y >= r.chart.b - 1 && allIn && FOUR.every((k) => r.items.some((i) => i.k === k)),
    `${label} 390×844: the chart (≥ 290 px) and then the four headline figures are on screen without scrolling`, JSON.stringify({ chart: r.chart, head: r.head, floor: r.floor, items: r.items.map((i) => `${i.k} ${i.text}`) }));
  const sheets = {};
  for (const sheet of ['left', 'right', 'dock', 'theory']) {
    await p.evaluate((q) => document.querySelector(q).click(), `[data-testid=inl-sheet-${sheet}]`);
    await p.waitForTimeout(300);
    sheets[sheet] = await p.evaluate((sheet) => {
      const sel = { left: '[data-testid=inl-left]', right: '[data-testid=inl-results]', dock: '[data-testid=inl-dock]', theory: '[data-testid=inl-theory-panel]' }[sheet];
      const el = document.querySelector(sel);
      if (!el || !el.getClientRects().length) return null;
      const b = el.getBoundingClientRect();
      return b.height > 100 && b.top >= 0 && b.bottom <= innerHeight + 1 && b.width >= innerWidth - 2;
    }, sheet);
    if (sheet === 'theory') await p.click('[data-testid=inl-theory-close]');
    else await p.evaluate((q) => document.querySelector(q).click(), `[data-testid=inl-sheet-${sheet}]`);
    await p.waitForTimeout(200);
  }
  ok(Object.values(sheets).every(Boolean), `${label} 390×844: the Setup, Results, Dock and Theory sheets each open over the screen's width`, JSON.stringify(sheets));
  await p.click('[data-testid=inl-headline]');
  const res = await p.evaluate(() => document.querySelector('[data-testid=inl-sheet-right]')?.getAttribute('aria-expanded'));
  ok(res === 'true', `${label} 390×844: a tap on the strip opens the Results sheet`, String(res));
  // The Results sheet is open now (the tap): the phone shot shows it over the chart.
  if (h.flags?.shots) {
    await p.waitForTimeout(200);
    await p.screenshot({ path: h.join(h.OUT, 'ui-studio-phone.png') });
  }
  // V6a: the chart strip at phone width on the INL chart: every menu and view tool inside the strip and the screen
  // (they wrap to a row under the tabs), the tabs inside the screen (scrolling sideways in their own row), the strip
  // itself never wider than the screen; Show ▾ and Traces ▾ open on screen.
  await p.evaluate(() => document.querySelector('[data-testid=inl-sheet-right]')?.click());
  await p.waitForTimeout(200);
  await p.evaluate(() => document.querySelector('[data-testid=inl-chart-tab-inl]')?.click());
  await p.waitForFunction(() => document.querySelector('[data-testid=inl-chart]')?.dataset.kind === 'inl', null, { timeout: 8000 }).catch(() => null);
  await p.waitForTimeout(300);
  const sr = await stripReach(p);
  const pops = {};
  for (const id of ['inl-chart-show', 'inl-chart-traces']) {
    await p.click(`[data-testid=${id}]`);
    pops[id] = await p.evaluate((id) => {
      const el = document.querySelector(`[data-testid=${id}-pop]`);
      const b = el?.getBoundingClientRect();
      return !!b && b.width > 0 && b.left >= -0.5 && b.right <= innerWidth + 0.5 && b.top >= 0;
    }, id);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(150);
  }
  ok(!!sr && sr.out.length === 0 && sr.cut <= 1 && sr.tabsIn && sr.show && sr.traces && sr.notes && sr.fit && Object.values(pops).every(Boolean),
    `${label} 390×844: every control of the chart strip is on screen (the menus and view tools under the tabs), and Show ▾ and Traces ▾ open on screen`, JSON.stringify({ ...sr, pops }));
  await p.screenshot({ path: h.join(h.OUT, 'v6a-phone-strip.png'), clip: { x: 0, y: 0, width: 390, height: 560 } });
  ok(ph.rec.errors.length === 0 && n.rec.errors.length === 0, `${label} narrow and phone: no page error`, [...ph.rec.errors, ...n.rec.errors].slice(0, 3).join(' '));
  await ph.context.close();
}
