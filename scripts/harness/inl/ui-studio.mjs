// Area `studio` of npm run ui (step V1a of docs/inl-dnl/milestones-2.md, D27–D30): the studio's regions with the
// owner's A0.CSV and B0.CSV paired (read by exact path, skipped with a note when absent; the example otherwise), at
// 1440×900 and 1280×800 on a first visit: the INL chart and its tabs on screen without scrolling the page or the stage,
// the Results rail (`inl-results`) showing the pair's max |INL| and |DNL| without scrolling, Logs & Setup (`inl-left`)
// holding the Logs panel and every Inspector section, which opens there; the kept layout `inl.layout.v2` with D28's
// widths; the Sweep tab showing the overview at the stage's size, its minimap while zoomed (a press on it moves the
// view), F as the stage's fullscreen for the INL chart and Escape leaving it; at 1100×800 (medium) the rail in the
// grid and Logs & Setup over the stage. Prints the chart's size and its share of the screen. Called by ui.mjs.

import { showSweep } from './ui-overview.mjs';

const SIZES = [
  { w: 1440, h: 900, side: 280, dsf: 0.69 },
  { w: 1280, h: 800, side: 260, dsf: 0.78 },
];

/** Where the stage's regions are on a page that has not been scrolled. */
const regions = (page) =>
  page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const box = (el) => {
      if (!el || !el.getClientRects().length) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), b: Math.round(r.bottom), r: Math.round(r.right) };
    };
    const stage = q('[data-testid=inl-stage]');
    const railBody = q('[data-testid=inl-results] aside > div:last-child');
    const pair = q('[data-testid=inl-summary-pair]');
    let layout = null;
    try {
      layout = JSON.parse(localStorage.getItem('inl.layout.v2') ?? 'null');
    } catch {
      /* none */
    }
    return {
      vw: innerWidth,
      vh: innerHeight,
      scrollY: Math.round(scrollY),
      chart: box(q('[data-testid=inl-chart] canvas')),
      tabs: box(q('[data-testid=inl-charts] [role=tablist]')),
      stage: box(stage),
      stageScroll: stage ? stage.scrollHeight - stage.clientHeight : null,
      left: box(q('[data-testid=inl-left]')),
      rail: box(q('[data-testid=inl-results]')),
      railBody: box(railBody),
      railScroll: railBody ? railBody.scrollTop : null,
      inl: box(pair?.querySelector('[data-k=inl]')),
      dnl: box(pair?.querySelector('[data-k=dnl]')),
      inspectorInLeft: !!q('[data-testid=inl-left] [data-testid=inl-inspector]'),
      logsInLeft: !!q('[data-testid=inl-left] [data-testid=inl-logs]'),
      layout,
    };
  });

const inside = (a, b) => !!a && !!b && a.y >= b.y - 0.5 && a.b <= b.b + 0.5 && a.x >= b.x - 0.5 && a.r <= b.r + 0.5;

export async function areaStudio(browser, base, flags, h) {
  const { ok, openPage, waitSummary, dropFiles, ownerDir, OUT, join, existsSync, readFileSync } = h;
  console.log('\n=== area studio');
  const a0p = join(ownerDir, 'A0.CSV');
  const b0p = join(ownerDir, 'B0.CSV');
  const owner = existsSync(a0p) && existsSync(b0p);
  if (!owner) console.log(`NOTE studio: ${a0p} or ${b0p} not found, the example is used`);
  const files = owner ? [{ name: 'A0.CSV', b64: readFileSync(a0p).toString('base64') }, { name: 'B0.CSV', b64: readFileSync(b0p).toString('base64') }] : null;
  const label = owner ? 'owner' : 'example';

  for (const size of SIZES) {
    const tag = `${label} ${size.w}×${size.h}`;
    const o = await openPage(browser, base, { viewport: { width: size.w, height: size.h }, deviceScaleFactor: flags.shots ? size.dsf : 1 });
    const p = o.page;
    if (files) await dropFiles(p, files);
    else await p.click('[data-testid=inl-start-example]');
    ok((await waitSummary(p, { logs: 2 })) !== null, `${tag}: opens to the summary`);
    await p.click('[data-testid=inl-pair-accept]');
    ok((await waitSummary(p, { logs: 2, pair: true })) !== null, `${tag}: the pair accepted`);
    await p.waitForFunction(() => document.querySelector('[data-testid=inl-chart]')?.dataset.kind === 'inl', null, { timeout: 15000 }).catch(() => {});
    const r = await regions(p);
    const screen = { y: 0, x: 0, b: r.vh, r: r.vw };
    const share = r.chart ? (r.chart.w * r.chart.h) / (r.vw * r.vh) : 0;
    console.log(`${tag}: chart ${r.chart?.w}×${r.chart?.h} px, ${(share * 100).toFixed(1)} % of the screen; stage ${r.stage?.w}×${r.stage?.h}; rail ${r.rail?.w}×${r.rail?.h}; left ${r.left?.w}`);
    ok(r.scrollY === 0 && inside(r.chart, screen) && inside(r.tabs, screen) && r.stageScroll !== null && r.stageScroll <= 1 && inside(r.chart, r.stage),
      `${tag}: the INL chart and its tabs are on screen without scrolling the page or the stage`, JSON.stringify({ chart: r.chart, tabs: r.tabs, stage: r.stage, stageScroll: r.stageScroll }));
    ok(r.chart && r.chart.h >= 400 && share >= 0.3, `${tag}: the chart fills the stage`, `${r.chart?.w}×${r.chart?.h}, ${(share * 100).toFixed(1)} %`);
    ok(r.railScroll === 0 && inside(r.inl, r.railBody) && inside(r.dnl, r.railBody) && inside(r.inl, screen) && inside(r.dnl, screen),
      `${tag}: the Results rail shows the pair's max |INL| and |DNL| without scrolling`, JSON.stringify({ inl: r.inl, dnl: r.dnl, rail: r.railBody }));
    ok(r.left && r.left.x === 0 && r.rail && r.rail.r === r.vw && r.logsInLeft && r.inspectorInLeft,
      `${tag}: Logs & Setup on the left (Logs and Inspector), the rail on the right`, JSON.stringify({ left: r.left, rail: r.rail }));
    ok(r.layout && r.layout.left === size.side && r.layout.right === size.side && Math.abs(r.left.w - size.side) <= 1 && Math.abs(r.rail.w - size.side) <= 1,
      `${tag}: first-visit widths ${size.side}/${size.side} kept in inl.layout.v2`, JSON.stringify({ kept: r.layout, left: r.left?.w, rail: r.rail?.w }));
    if (flags.shots) await p.screenshot({ path: join(OUT, `ui-studio-${size.w}.png`) });

    if (size.w === 1440) {
      // Every Inspector section opens in the left column.
      const ids = await p.evaluate(() => [...document.querySelectorAll('[data-testid=inl-inspector] details[data-section]')].map((d) => d.dataset.section));
      const opened = [];
      for (const id of ids) {
        const sel = `[data-testid=inl-left] [data-testid=inl-inspector] [data-section=${id}]`;
        if (!(await p.evaluate((s) => document.querySelector(s)?.open, sel))) await p.click(`${sel} > summary`);
        const st = await p.evaluate((s) => {
          const d = document.querySelector(s);
          const col = d?.closest('[data-testid=inl-left]');
          const a = d?.getBoundingClientRect();
          const c = col?.getBoundingClientRect();
          return { open: !!d?.open, inLeft: !!col && !!a && !!c && a.left >= c.left - 0.5 && a.right <= c.right + 0.5 };
        }, sel);
        if (st.open && st.inLeft) opened.push(id);
      }
      ok(ids.length === 9 && opened.length === ids.length, 'every Inspector section opens in the left column', `${opened.length} of ${ids.length}: ${ids.join(', ')}`);

      // The Sweep tab: the overview at the stage's size, the minimap while zoomed, a press on it moves the view.
      await showSweep(p);
      const sw = await p.waitForFunction(() => {
        const o = document.querySelector('[data-testid=inl-overview]');
        const c = document.querySelector('[data-testid=inl-overview-canvas]')?.getBoundingClientRect();
        const st = document.querySelector('[data-testid=inl-stage]');
        return o?.dataset.lanes === '2' && c && c.height > 0 ? { h: Math.round(c.height), w: Math.round(c.width), b: Math.round(c.bottom), vh: innerHeight, scroll: st.scrollHeight - st.clientHeight, chartHidden: !document.querySelector('[data-testid=inl-chart]')?.getClientRects().length } : null;
      }, null, { timeout: 20000 }).then((x) => x.jsonValue(), () => null);
      ok(sw && sw.h >= 300 && sw.b <= sw.vh && sw.scroll <= 1 && sw.chartHidden, 'the Sweep tab shows the overview at the stage\'s size in place of the chart', JSON.stringify(sw));
      ok(!(await p.locator('[data-testid=inl-ov-minimap]').count()), 'no minimap over the whole span');
      const from0 = await p.evaluate(() => +document.querySelector('[data-testid=inl-overview]').dataset.from);
      await p.click('[data-testid=inl-ov-zoom-in]');
      await p.click('[data-testid=inl-ov-zoom-in]');
      const mini = await p.locator('[data-testid=inl-ov-minimap]').waitFor({ timeout: 5000 }).then(() => true, () => false);
      const before = await p.evaluate(() => ({ from: +document.querySelector('[data-testid=inl-overview]').dataset.from, to: +document.querySelector('[data-testid=inl-overview]').dataset.to }));
      const mb = await p.locator('[data-testid=inl-ov-minimap]').boundingBox();
      if (mb) await p.mouse.click(mb.x + mb.width * 0.9, mb.y + mb.height / 2);
      const after = await p.waitForFunction((f) => {
        const v = +document.querySelector('[data-testid=inl-overview]').dataset.from;
        return Math.abs(v - f) > 1 ? v : null;
      }, before.from, { timeout: 5000 }).then((x) => x.jsonValue(), () => null);
      ok(mini && mb && mb.height >= 27 && mb.height <= 29 && before.from > from0 && after !== null && after > before.from,
        'zoomed: the 28 px minimap shows, and a press near its right end moves the view right', JSON.stringify({ mini: mb && Math.round(mb.height), from0, before: before.from, after }));
      await p.click('[data-testid=inl-ov-fit]');
      const gone = await p.waitForFunction(() => !document.querySelector('[data-testid=inl-ov-minimap]'), null, { timeout: 5000 }).then(() => true, () => false);
      ok(gone, 'Show all: the minimap goes');

      // F on the INL chart: the stage's fullscreen; Escape leaves.
      await p.click('[data-testid=inl-chart-tab-inl]');
      await p.locator('[data-testid=inl-chart]').waitFor({ timeout: 5000 });
      const w0 = (await p.locator('[data-testid=inl-chart]').boundingBox())?.width ?? 0;
      await p.locator('body').focus();
      await p.keyboard.press('f');
      const fs = await p.waitForFunction(() => {
        const sh = document.querySelector('[data-testid=inl-shell]');
        const c = document.querySelector('[data-testid=inl-chart]')?.getBoundingClientRect();
        return sh.hasAttribute('data-fullscreen') && c ? { w: Math.round(c.width), left: !!document.querySelector('[data-testid=inl-left]')?.getClientRects().length, rail: !!document.querySelector('[data-testid=inl-results]')?.getClientRects().length } : null;
      }, null, { timeout: 5000 }).then((x) => x.jsonValue(), () => null);
      await p.keyboard.press('Escape');
      const off = await p.evaluate(() => !document.querySelector('[data-testid=inl-shell]').hasAttribute('data-fullscreen'));
      ok(fs && !fs.left && !fs.rail && fs.w > w0 + 400 && off, 'F: the INL chart fills the width without the side panels; Escape leaves', JSON.stringify({ fs, w0, off }));
    }
    ok(o.rec.outside.length === 0 && o.rec.errors.length === 0, `${tag}: no outside request, no page error`, [...o.rec.outside, ...o.rec.errors].slice(0, 3).join(' '));
    await o.context.close();
  }

  // Medium (1024–1279): the rail stays in the grid; Logs & Setup is closed and opens over the stage.
  const m = await openPage(browser, base, { viewport: { width: 1100, height: 800 } });
  await m.page.click('[data-testid=inl-start-example]');
  await waitSummary(m.page, { logs: 2 });
  const md = await regions(m.page);
  await m.page.click('[data-testid=inl-toggle-left]');
  const over = await m.page.evaluate(() => {
    const l = document.querySelector('[data-testid=inl-left]');
    const cs = l && getComputedStyle(l);
    return cs ? { pos: cs.position, shown: l.getClientRects().length > 0, x: Math.round(l.getBoundingClientRect().x) } : null;
  });
  ok(md.rail && md.rail.r === md.vw && !md.left && over && over.shown && over.pos === 'absolute' && over.x === 0,
    'medium 1100×800: the rail in the grid, Logs & Setup closed, then over the stage', JSON.stringify({ rail: md.rail, left: md.left, over }));
  ok(m.rec.errors.length === 0, 'medium: no page error', m.rec.errors.slice(0, 3).join(' '));
  await m.context.close();
}
