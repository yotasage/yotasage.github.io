// Area `headline` of npm run ui (step H2a of docs/inl-dnl/milestones-3.md; D40, D42, D45, D46; notes-H0.md §5, §7):
// the headline strip on the page. On the owner's A0/B0 paired (the example when absent), its logs A and B alone and
// the ADC fixture's sine: every tile's text equals its home row's value in the shown source's group (the one-home
// rule), a "—" tile is no button and says why; a press (and Enter) opens the rail when closed, flashes exactly its row
// and moves the focus there; a figure folded under More figures (a kept strip with RMS DNL and readings) opens it
// first; on a phone the press opens the Results sheet. Collapse hides the strip to 0 px and is kept across a reload;
// with ?inlSlowParts the placeholder holds the strip's height, says what it loads, and the chart does not move when
// the strip arrives. D42: the chart canvas's share of the window at 1440×900 (both panels, note closed: ≥ 45 % shown,
// ≥ 50 % collapsed; one panel closed ≥ 55 %), 1280×800 and 1024×768 (reported) and 390×844 on arrival (≥ 60 %). Writes
// out/h2a-strip-1440.png and out/h2a-strip-phone.png. H2b's Customize…, pins, tile menu and limits: ui-headedit.mjs;
// H2c's meter view and comparison: ui-headmeter.mjs.

import { areaHeadEdit } from './ui-headedit.mjs';
import { areaHeadMeter } from './ui-headmeter.mjs';

const KEY = 'inl.headline.v1';

export const read = (page) =>
  page.evaluate(() => {
    const strip = document.querySelector('[data-testid=inl-headline]');
    if (!strip) return null;
    const norm = (s) => (s ?? '').replace(/\s+/g, ' ').trim();
    const group = document.querySelector('[data-testid=inl-rail] section[data-shown]');
    return {
      preset: strip.dataset.preset, source: strip.dataset.source, kind: strip.dataset.kind, h: Math.round(strip.getBoundingClientRect().height),
      group: group ? group.dataset.source ?? group.dataset.log : null,
      tiles: [...strip.querySelectorAll('[data-testid=inl-head-tile]')].map((e) => {
        const dash = e.hasAttribute('data-dash');
        const row = !dash && group ? [...group.querySelectorAll('div[data-k]')].find((r) => r.dataset.k === e.dataset.home) : null;
        return {
          fig: e.dataset.fig, home: e.dataset.home ?? null, folded: e.hasAttribute('data-folded'), dash, button: e.tagName === 'BUTTON',
          text: norm(e.querySelector('[data-testid=inl-head-value]')?.textContent), row: row ? norm(row.querySelector('dd')?.textContent) : null,
          why: dash ? norm(e.querySelector('[data-testid=inl-head-why]')?.textContent) : null, name: norm(e.getAttribute('aria-label') ?? e.textContent),
        };
      }),
    };
  });

/** Presses a tile (a click, or Enter on it) and reads what was flashed: every `[data-flash]`, whether it is the row in
 *  the shown group, whether the focus is inside it, and whether the rail (or its sheet) shows. */
export async function press(page, fig, how = 'click') {
  await page.evaluate(() => {
    for (const e of document.querySelectorAll('[data-flash]')) e.removeAttribute('data-flash');
  });
  const sel = `[data-testid=inl-head-tile][data-fig=${fig}]`;
  if (how === 'enter') {
    await page.focus(sel);
    await page.keyboard.press('Enter');
  } else await page.evaluate((sel) => document.querySelector(sel).click(), sel);
  const t0 = Date.now();
  let r = null;
  while (Date.now() - t0 < 3000) {
    r = await page.evaluate(() => {
      const f = [...document.querySelectorAll('[data-flash]')];
      if (!f.length) return null;
      const rail = document.querySelector('[data-testid=inl-results]');
      const rb = rail?.getBoundingClientRect();
      return {
        flashed: f.map((e) => ({ k: e.dataset.k, shown: !!e.closest('section[data-shown]'), rail: !!e.closest('[data-testid=inl-rail]'), seen: e.getClientRects().length > 0 })),
        focus: f[0].contains(document.activeElement), railShown: !!rb && rb.width > 0 && rb.height > 0, sheet: document.querySelector('[data-testid=inl-sheet-right]')?.getAttribute('aria-expanded') ?? null,
      };
    });
    if (r) break;
    await page.waitForTimeout(50);
  }
  return r;
}

export const exact = (r, tile) => !!r && r.flashed.length === 1 && r.flashed[0].k === tile.home && r.flashed[0].shown && r.flashed[0].rail && r.flashed[0].seen && r.focus && r.railShown;

/** The chart canvas's share of the window, and the strip's height. */
export const share = (page) =>
  page.evaluate(() => {
    const c = [...document.querySelectorAll('[data-testid=inl-chart] canvas, [data-testid=inl-adc-chart]')].find((e) => e.getClientRects().length);
    const b = c?.getBoundingClientRect();
    const s = document.querySelector('[data-testid=inl-headline], [data-testid=inl-headline-slot]');
    return { w: Math.round(b?.width ?? 0), h: Math.round(b?.height ?? 0), y: Math.round(b?.y ?? 0), pct: b ? (100 * b.width * b.height) / (innerWidth * innerHeight) : 0, strip: s ? Math.round(s.getBoundingClientRect().height) : 0, scrollY: scrollY };
  });

export async function openPair(h, page, files) {
  if (files) await h.dropFiles(page, files);
  else await page.evaluate(() => document.querySelector('[data-testid=inl-start-example]').click());
  await h.waitSummary(page, { logs: 2 });
  await page.evaluate(() => document.querySelector('[data-testid=inl-pair-accept]')?.click());
  await h.waitSummary(page, { logs: 2, pair: true });
  await page.evaluate(() => document.querySelector('[data-testid=inl-chart-tab-inl]')?.click());
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-chart]')?.dataset.kind === 'inl', null, { timeout: 15000 }).catch(() => {});
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-headline]'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(300);
}

export async function showSource(page, id) {
  await page.selectOption('[data-testid=inl-chart-source]', id);
  await page.waitForFunction((id) => document.querySelector('[data-testid=inl-headline]')?.dataset.source === id && document.querySelector('[data-testid=inl-summary]')?.dataset.busy !== 'true', id, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(200);
}

/** The one-home rule on the source shown: values, reasons, and a press on every tile flashing exactly its row. */
async function oneHome(h, page, label, { presses = true } = {}) {
  const { ok } = h;
  const r = await read(page);
  const bad = (r?.tiles ?? []).filter((q) => (q.dash ? q.button || !q.why || q.why === '—' : !q.button || q.text !== q.row || !q.name?.includes(q.text)));
  ok(!!r && r.tiles.length > 0 && r.source === r.group && bad.length === 0,
    `${label}: every tile shows exactly its rail row's value (${r?.tiles.filter((q) => !q.dash).length} tiles), and each "—" tile (${r?.tiles.filter((q) => q.dash).length}) says why and is no button`,
    JSON.stringify({ preset: r?.preset, source: r?.source, group: r?.group, tiles: r?.tiles.map((q) => (q.dash ? `${q.fig} — ${q.why}` : `${q.fig} "${q.text}"${q.text === q.row ? '' : ` ≠ row "${q.row}"`}`)) }));
  if (!presses || !r) return r;
  const wrong = [];
  for (const q of r.tiles.filter((t) => t.button)) {
    const p = await press(page, q.fig);
    if (!exact(p, q)) wrong.push(`${q.fig}: ${JSON.stringify(p)}`);
  }
  ok(wrong.length === 0, `${label}: a press on each tile flashes its own row in the shown group and nothing else, with the focus there`, wrong.slice(0, 3).join('; '));
  return r;
}

export async function areaHeadline(browser, base, flags, h) {
  const { ok, openPage, ownerDir, OUT, join, existsSync, readFileSync } = h;
  console.log('\n=== area headline');
  const a0p = join(ownerDir, 'A0.CSV');
  const b0p = join(ownerDir, 'B0.CSV');
  const owner = existsSync(a0p) && existsSync(b0p);
  const files = owner ? [{ name: 'A0.CSV', b64: readFileSync(a0p).toString('base64') }, { name: 'B0.CSV', b64: readFileSync(b0p).toString('base64') }] : null;
  const label = owner ? 'A0/B0' : 'example (owner logs absent)';

  // 1440×900: the pair, A and B; the rail closed first, so a press opens it.
  const w = await openPage(browser, base, { viewport: { width: 1440, height: 900 } });
  const p = w.page;
  await openPair(h, p, files);
  const first = await read(p);
  ok(!!first && first.preset === 'dac' && first.source === 'pair' && first.h === 76 && first.tiles.map((q) => q.fig).join() === 'inl,dnl,mono,missing,offset,gain',
    `${label} 1440×900: the strip shows DAC static's six tiles of the pair in a 76 px row`, JSON.stringify(first && { preset: first.preset, source: first.source, h: first.h, figs: first.tiles.map((q) => q.fig) }));
  const order = await p.evaluate(() => {
    const s = document.querySelector('[data-testid=inl-headline]')?.getBoundingClientRect();
    const tabs = document.querySelector('[data-testid=inl-chart-tab-inl]')?.getBoundingClientRect();
    return s && tabs ? s.bottom <= tabs.top + 0.5 : false;
  });
  ok(order, `${label} 1440×900: the strip is the stage's first row, above the chart's tabs`);
  // notes-H0.md §5 "Fit": DAC static's six tiles of the pair share one row of the 868 px stage, no value cut.
  const fit = await p.evaluate(() => {
    const r = document.querySelector('[data-testid=inl-headline]').firstElementChild;
    const cut = [...r.querySelectorAll('[data-testid=inl-head-value]')].filter((v) => v.scrollWidth > v.clientWidth + 1).length;
    return { row: r.clientWidth, need: r.scrollWidth, cut, widths: [...r.children].map((e) => Math.round(e.getBoundingClientRect().width)) };
  });
  ok(fit.need <= fit.row + 1 && fit.cut === 0, `${label} 1440×900: the six tiles fit the stage's ${fit.row} px without scrolling, no value cut`, JSON.stringify(fit));
  await p.click('[data-testid=inl-toggle-right]');
  await p.waitForTimeout(200);
  const closed = !(await p.locator('[data-testid=inl-results]').isVisible());
  const fig0 = first?.tiles.find((q) => q.button);
  const opened = fig0 ? await press(p, fig0.fig) : null;
  ok(closed && exact(opened, fig0), `${label} 1440×900: with the rail closed a press on ${fig0?.fig} opens it and flashes its row`, JSON.stringify(opened));
  const enter = fig0 ? await press(p, first.tiles.filter((q) => q.button).at(-1).fig, 'enter') : null;
  ok(exact(enter, first.tiles.filter((q) => q.button).at(-1)), `${label} 1440×900: Enter on a tile does the same`, JSON.stringify(enter));
  await oneHome(h, p, `${label} pair`);
  await p.screenshot({ path: join(OUT, 'h2a-strip-1440.png') });
  const ids = await p.evaluate(() => [...document.querySelectorAll('[data-testid=inl-chart-source] option')].filter((o) => !o.hasAttribute('data-adc')).map((o) => o.value));
  for (const id of ids.filter((q) => q !== 'pair')) {
    await showSource(p, id);
    await oneHome(h, p, `${label} log ${id}`);
  }
  await showSource(p, 'pair');

  // D42 at 1440×900: note closed, both panels open; then collapsed; then one panel closed.
  await p.evaluate(() => document.querySelector('[data-testid=inl-status-note] > button')?.click());
  await p.waitForTimeout(250);
  const both = await share(p);
  await p.click('[data-testid=inl-headline-toggle]');
  await p.waitForTimeout(250);
  const coll = await share(p);
  const gone = await p.evaluate(() => ({ strip: !!document.querySelector('[data-testid=inl-headline], [data-testid=inl-headline-slot]'), pressed: document.querySelector('[data-testid=inl-headline-toggle]')?.getAttribute('aria-pressed'), kept: localStorage.getItem('inl.headline.v1') }));
  ok(!gone.strip && gone.pressed === 'false' && /"collapsed":true/.test(gone.kept ?? ''), `${label} 1440×900: the toggle hides the strip to 0 px, unpressed, kept as collapsed`, JSON.stringify(gone));
  await p.click('[data-testid=inl-headline-toggle]');
  await p.waitForTimeout(250);
  await p.click('[data-testid=inl-toggle-left]');
  await p.waitForTimeout(250);
  const one = await share(p);
  console.log(`D42 1440×900: both panels, strip ${both.w}×${both.h} = ${both.pct.toFixed(1)} %; collapsed ${coll.w}×${coll.h} = ${coll.pct.toFixed(1)} %; Logs & Setup closed ${one.w}×${one.h} = ${one.pct.toFixed(1)} %`);
  ok(both.pct >= 45 && coll.pct >= 50 && one.pct >= 55, `${label} 1440×900 (D42): the chart keeps ≥ 45 % with the strip and both panels, ≥ 50 % collapsed, ≥ 55 % with one panel closed`, `${both.pct.toFixed(1)} %, ${coll.pct.toFixed(1)} %, ${one.pct.toFixed(1)} %`);
  await w.context.close();

  // Collapse survives a reload; the strip comes back with one press.
  const c = await openPage(browser, base, { viewport: { width: 1440, height: 900 } });
  await c.page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ v: 1, tiles: ['inl', 'dnl', 'mono', 'missing', 'offset', 'gain'].map((fig) => ({ fig })), collapsed: true })), KEY);
  await c.page.reload();
  await c.page.click('[data-testid=inl-start-example]');
  await h.waitSummary(c.page, { logs: 2 });
  await c.page.waitForTimeout(600);
  const kept = await c.page.evaluate(() => ({ strip: !!document.querySelector('[data-testid=inl-headline], [data-testid=inl-headline-slot]'), pressed: document.querySelector('[data-testid=inl-headline-toggle]')?.getAttribute('aria-pressed') }));
  await c.page.click('[data-testid=inl-headline-toggle]');
  await c.page.waitForFunction(() => document.querySelector('[data-testid=inl-headline]'), null, { timeout: 8000 }).catch(() => {});
  const back = await c.page.evaluate(() => ({ strip: !!document.querySelector('[data-testid=inl-headline]'), kept: localStorage.getItem('inl.headline.v1') }));
  ok(!kept.strip && kept.pressed === 'false' && back.strip && back.kept === null, 'collapse survives a reload; one press brings the strip back (plain DAC static removes the kept record)', JSON.stringify({ kept, back }));
  // A kept strip with folded figures (RMS DNL, readings): a press opens More figures first.
  await c.page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ v: 1, tiles: [{ fig: 'inl' }, { fig: 'rms' }, { fig: 'readings' }] })), KEY);
  await c.page.reload();
  await c.page.click('[data-testid=inl-start-example]');
  await h.waitSummary(c.page, { logs: 2 });
  await c.page.waitForFunction(() => document.querySelector('[data-testid=inl-headline]'), null, { timeout: 8000 }).catch(() => {});
  const fr = await read(c.page);
  const moreClosed = await c.page.evaluate(() => !document.querySelector('[data-testid=inl-rail] section[data-shown] [data-testid=inl-rail-more]')?.open);
  const rms = fr?.tiles.find((q) => q.fig === 'rms');
  const pr = rms ? await press(c.page, 'rms') : null;
  const moreOpen = await c.page.evaluate(() => !!document.querySelector('[data-testid=inl-rail] section[data-shown] [data-testid=inl-rail-more]')?.open);
  ok(fr?.preset === 'custom' && !!rms?.folded && moreClosed && exact(pr, rms) && moreOpen, 'a kept strip of three: a press on RMS DNL (folded) opens More figures and flashes its row', JSON.stringify({ preset: fr?.preset, rms, moreClosed, pr, moreOpen }));
  await oneHome(h, c.page, 'kept strip with folded figures', { presses: false });
  await c.page.evaluate((k) => localStorage.removeItem(k), KEY);
  await c.context.close();

  // The ADC fixture's sine: ADC static, its tiles and "—"s.
  const a = await openPage(browser, base, {}, '?inlFixture=adc');
  await a.page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length >= 3, null, { timeout: 60000 }).catch(() => {});
  await a.page.waitForFunction(() => document.querySelector('[data-testid=inl-chart-source] option[data-adc]'), null, { timeout: 60000 }).catch(() => {});
  const adcId = await a.page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-chart-source] option[data-adc]')].find((o) => /adc-sine/.test(o.textContent))?.value ?? null);
  if (adcId) await showSource(a.page, adcId);
  await a.page.waitForFunction((id) => document.querySelector('[data-testid=inl-headline]')?.dataset.source === id, adcId, { timeout: 30000 }).catch(() => {});
  const ar = await oneHome(h, a.page, 'ADC fixture (sine)');
  ok(ar?.kind === 'adc' && ar.preset === 'adc' && ar.tiles.map((q) => q.fig).join() === 'dnl,inl,missing,rms,offset,gain' && ar.tiles.find((q) => q.fig === 'gain')?.dash && !ar.tiles.find((q) => q.fig === 'offset')?.dash,
    'ADC fixture (sine): the default strip is ADC static on an ADC log, the offset shown and the gain error "—" with the histogram\'s reason', JSON.stringify(ar && { kind: ar.kind, preset: ar.preset, tiles: ar.tiles.map((q) => `${q.fig}${q.dash ? ` — ${q.why}` : ''}`) }));
  await a.context.close();

  // The chart does not move when the strip's chunk arrives (?inlSlowParts: the placeholder says what it loads).
  const s = await openPage(browser, base, { viewport: { width: 1440, height: 900 } }, '?inlSlowParts=6000');
  await s.page.click('[data-testid=inl-start-example]');
  const before = await s.page.waitForFunction(() => {
    const slot = document.querySelector('[data-testid=inl-headline-slot]');
    const c = [...document.querySelectorAll('[data-testid=inl-chart] canvas')].find((e) => e.getClientRects().length);
    const w = slot?.querySelector('[data-testid=inl-part-loading][data-part=head]');
    if (!slot || !c || !w?.textContent) return null;
    const b = c.getBoundingClientRect();
    return { slot: Math.round(slot.getBoundingClientRect().height), y: b.y, h: b.height, text: w.textContent };
  }, null, { timeout: 30000 }).then((x) => x.jsonValue()).catch(() => null);
  const after = await s.page.waitForFunction(() => {
    const st = document.querySelector('[data-testid=inl-headline]');
    const c = [...document.querySelectorAll('[data-testid=inl-chart] canvas')].find((e) => e.getClientRects().length);
    if (!st || !c) return null;
    const b = c.getBoundingClientRect();
    return { strip: Math.round(st.getBoundingClientRect().height), y: b.y, h: b.height };
  }, null, { timeout: 30000 }).then((x) => x.jsonValue()).catch(() => null);
  ok(!!before && !!after && before.slot === 76 && after.strip === 76 && /Loading the headline/.test(before.text) && Math.abs(before.y - after.y) < 0.5 && Math.abs(before.h - after.h) < 0.5,
    'with ?inlSlowParts the placeholder (76 px) says "Loading the headline…", and the chart does not move when the strip arrives', JSON.stringify({ before, after }));
  await s.context.close();

  // D42 reported at 1280×800 and 1024×768 (note closed; shown and collapsed).
  for (const [vw, vh] of [[1280, 800], [1024, 768]]) {
    const o = await openPage(browser, base, { viewport: { width: vw, height: vh } });
    await openPair(h, o.page, files);
    await o.page.evaluate(() => document.querySelector('[data-testid=inl-status-note] > button')?.click());
    await o.page.waitForTimeout(250);
    const sh = await share(o.page);
    await o.page.click('[data-testid=inl-headline-toggle]');
    await o.page.waitForTimeout(250);
    const co = await share(o.page);
    const r = await read(o.page);
    console.log(`D42 ${vw}×${vh}: strip ${sh.w}×${sh.h} = ${sh.pct.toFixed(1)} % (strip ${sh.strip} px); collapsed ${co.w}×${co.h} = ${co.pct.toFixed(1)} %`);
    ok(sh.strip === 76 && co.strip === 0 && !r && co.pct > sh.pct, `${label} ${vw}×${vh}: the strip is 76 px and collapsing gives its room to the chart (reported)`, `${sh.pct.toFixed(1)} % → ${co.pct.toFixed(1)} %`);
    await o.context.close();
  }

  // Phone: one swiped row with a hint that more follow, ≥ 60 % on arrival, a press through the Results sheet.
  const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const q = ph.page;
  await openPair(h, q, files);
  const arr = await share(q);
  const note = await q.evaluate(() => {
    const p = document.querySelector('[data-testid=inl-status-note] p');
    return p ? Math.round(p.getBoundingClientRect().height) : null;
  });
  const row = await q.evaluate(() => {
    const s = document.querySelector('[data-testid=inl-headline]');
    const r = s?.firstElementChild;
    const t = [...(s?.querySelectorAll('[data-testid=inl-head-tile]') ?? [])].map((e) => e.getBoundingClientRect());
    return r ? { over: r.scrollWidth > r.clientWidth + 1, oneRow: t.every((b) => Math.abs(b.top - t[0].top) < 1), hint: !!s.querySelector('[data-testid=inl-headline-more]'), firstIn: t[0] && t[0].left >= 0 && t[0].right <= innerWidth, top: Math.round(s.getBoundingClientRect().top) } : null;
  });
  console.log(`D42 390×844 on arrival: chart ${arr.w}×${arr.h} at ${arr.y} = ${arr.pct.toFixed(1)} % (strip ${arr.strip} px, status note ${note} px)`);
  ok(arr.pct >= 60 && arr.strip === 73 && arr.scrollY === 0 && note !== null && note <= 48, `${label} 390×844 (D42): the chart keeps ≥ 60 % on arrival with the 73 px strip and the status note clamped to two lines`, `${arr.pct.toFixed(1)} %, note ${note} px`);
  ok(!!row && row.over && row.oneRow && row.hint && row.firstIn, `${label} 390×844: the tiles are one row swiped sideways, with a "›" hint that more follow`, JSON.stringify(row));
  const end = await q.evaluate(async () => {
    const r = document.querySelector('[data-testid=inl-headline]').firstElementChild;
    r.scrollLeft = r.scrollWidth;
    await new Promise((res) => setTimeout(res, 300));
    return !document.querySelector('[data-testid=inl-headline-more]');
  });
  ok(end, `${label} 390×844: at the row's end the hint goes`);
  await q.evaluate(() => {
    document.querySelector('[data-testid=inl-headline]').firstElementChild.scrollLeft = 0;
  });
  await q.screenshot({ path: join(OUT, 'h2a-strip-phone.png') });
  const pt = (await read(q))?.tiles.find((t) => t.button);
  const pp = pt ? await press(q, pt.fig) : null;
  ok(exact(pp, pt) && pp.sheet === 'true', `${label} 390×844: a press on ${pt?.fig} opens the Results sheet and flashes its row`, JSON.stringify(pp));
  ok([w, c, a, s, ph].every((o) => o.rec.errors.length === 0), 'headline: no page error', [w, c, a, s, ph].flatMap((o) => o.rec.errors).slice(0, 3).join(' '));
  await ph.context.close();
  // H2b: Customize…, pins, a tile's menu and limits (ui-headedit.mjs).
  await areaHeadEdit(browser, base, h, openPair, files, label);
  await areaHeadMeter(browser, base, h, { openPair, showSource, oneHome }, files, label);
}
