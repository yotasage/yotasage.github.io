// Area `studio` of npm run ui (step V1a of docs/inl-dnl/milestones-2.md, D27–D30): the studio's regions with the
// owner's A0.CSV and B0.CSV paired (read by exact path, skipped with a note when absent; the example otherwise), at
// 1440×900 and 1280×800 on a first visit: the INL chart and its tabs on screen without scrolling the page or the stage,
// the Results rail (`inl-results`) showing the pair's max |INL| and |DNL| without scrolling, Logs & Setup (`inl-left`)
// holding the Logs panel and every Inspector section, which opens there; the kept layout `inl.layout.v2` with D28's
// widths; the Sweep tab showing the overview at the stage's size, its minimap while zoomed (a press on it moves the
// view), F as the stage's fullscreen for the INL chart and Escape leaving it; at 1100×800 (medium) the rail in the
// grid and Logs & Setup over the stage. Prints the chart's size and its share of the screen. V1b: the tab strip is one
// row of at most 32 px at both sizes; at 1280 px in EN and NB every chart kind the strip offers (tabs and More ▾) opens
// from it with the strip still one row; the toolbar's source switch changes the chart and the rail together for the
// pair, A and B, and (on the ADC fixture) for an ADC log and back, with one chart on the stage and no stage scrolling.
// V1c (D32): the pair's common rows (max |INL| and |DNL| with code and bar, missing codes, monotonic, offset, gain,
// LSB, effective resolution) on screen in the Results rail without scrolling at both sizes, the logs folded to one line
// each; at 1440 px each common row's value opens its chart with its code picked and the selected-code block shows; on
// the ADC fixture the ADC log's rows are open in the rail and max |DNL| picks its code on the ADC chart.
// V1d: narrow and phone in ui-studio-narrow.mjs (the headline strip, the chart first on a phone, the four sheets).
// Called by ui.mjs.

import { showSweep } from './ui-overview.mjs';
import { openSection, sectionSel, showResults } from './ui-insp.mjs';
import { areaRightTabs, rightTabsCheck } from './ui-rtabs.mjs';
import { chartTab, stripKinds } from './ui-strip.mjs';
import { stripReach, studioNarrow } from './ui-studio-narrow.mjs';

const SIZES = [
  { w: 1440, h: 900, side: 280, right: 300, dsf: 0.69 },
  { w: 1280, h: 800, side: 260, right: 280, dsf: 0.78 },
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
      layout = JSON.parse(localStorage.getItem('inl.layout.v3') ?? 'null');
    } catch {
      /* none */
    }
    return {
      vw: innerWidth,
      vh: innerHeight,
      scrollY: Math.round(scrollY),
      chart: box(q('[data-testid=inl-chart] canvas')),
      tabs: box(q('[data-testid=inl-charts] [role=tablist]')),
      bar: box(q('[data-testid=inl-charts] > div:first-child')),
      stage: box(stage),
      stageScroll: stage ? stage.scrollHeight - stage.clientHeight : null,
      left: box(q('[data-testid=inl-left]')),
      rail: box(q('[data-testid=inl-results]')),
      railBody: box(railBody),
      railScroll: railBody ? railBody.scrollTop : null,
      inl: box(pair?.querySelector('[data-k=inl]')),
      dnl: box(pair?.querySelector('[data-k=dnl]')),
      inspectorInLeft: !!q('[data-testid=inl-left] [data-testid=inl-inspector]'),
      inspectorInRight: !!q('[data-testid=inl-results] #inl-right-panel-inspector [data-testid=inl-inspector]'),
      tab: q('[data-testid=inl-results]')?.dataset.tab ?? null,
      logsInLeft: !!q('[data-testid=inl-left] [data-testid=inl-logs]'),
      layout,
    };
  });

/** The strip: its height, whether every item sits in one row inside it, and whether anything is cut off. */
const stripRow = (page) =>
  page.evaluate(() => {
    const bar = document.querySelector('[data-testid=inl-charts] > div:first-child');
    if (!bar) return { oneRow: false };
    const b = bar.getBoundingClientRect();
    const items = [...bar.querySelectorAll(':scope > *, :scope [role=tablist] > *')].filter((e) => e.getClientRects().length && e.getAttribute('role') !== 'tablist');
    const out = items.filter((e) => {
      const r = e.getBoundingClientRect();
      return r.top < b.top - 0.5 || r.bottom > b.bottom + 0.5;
    });
    const cut = bar.scrollWidth - bar.clientWidth;
    return { h: Math.round(b.height), items: items.length, out: out.length, cut, oneRow: b.height <= 32.5 && out.length === 0 && cut <= 1 };
  });

/** Every chart kind the strip offers opens from it (the chart then shows that kind) and the strip stays one row. */
async function reachAll(h, p, tag) {
  const kinds = await stripKinds(p);
  const got = [];
  const bad = [];
  for (const k of kinds) {
    const went = await chartTab(p, k);
    const shown = went && (await p.waitForFunction((k) => document.querySelector('[data-testid=inl-chart]')?.dataset.kind === k, k, { timeout: 8000 }).then(() => true, () => false));
    const row = await stripRow(p);
    if (shown && row.oneRow) got.push(k);
    else bad.push(`${k}${shown ? '' : ' not shown'}${row.oneRow ? '' : ` row ${JSON.stringify(row)}`}`);
  }
  const prim = ['transfer', 'inl', 'dnl', 'hist'].every((k) => kinds.includes(k));
  h.ok(prim && kinds.length >= 8 && bad.length === 0, `${tag}: every chart kind opens from the strip, which stays one 32 px row`, `${got.length} of ${kinds.length}: ${got.join(', ')}${bad.length ? `; failed ${bad.join('; ')}` : ''}`);
}

/** The rail's shown group: one, first, and naming `id`. */
const railShown = (page) =>
  page.evaluate(() => {
    const groups = [...document.querySelectorAll('[data-testid=inl-results] :is([data-testid=inl-summary-pair], [data-testid=inl-summary-log], [data-testid=inl-adc-rail])')];
    const shown = groups.filter((g) => g.hasAttribute('data-shown'));
    const top = (g) => g.getBoundingClientRect().top;
    const first = groups.slice().sort((a, b) => top(a) - top(b))[0];
    return { n: shown.length, id: shown[0]?.dataset.source ?? shown[0]?.dataset.log ?? null, first: !!first && first === shown[0] };
  });

const stageNow = (page) =>
  page.evaluate(() => {
    const st = document.querySelector('[data-testid=inl-stage]');
    const charts = document.querySelectorAll('[data-testid=inl-charts]');
    const c = document.querySelector('[data-testid=inl-chart]');
    const a = document.querySelector('[data-testid=inl-charts][data-adc]');
    const sweep = document.querySelector('[data-testid=inl-chart-tab-sweep]')?.getAttribute('aria-selected') === 'true';
    return { charts: charts.length, dac: c?.dataset.source ?? null, adc: a?.dataset.log ?? null, sweep, scroll: st.scrollHeight - st.clientHeight };
  });

/** The source switch on the pair, A and B: the chart and the rail follow together. */
async function switchDac(h, p, tag) {
  const opts = await p.evaluate(() => [...document.querySelectorAll('[data-testid=inl-chart-source] option')].map((o) => ({ v: o.value, t: o.textContent })));
  const done = [];
  for (const o of opts) {
    await p.selectOption('[data-testid=inl-chart-source]', o.v);
    await p.waitForFunction((v) => document.querySelector('[data-testid=inl-chart]')?.dataset.source === v, o.v, { timeout: 8000 }).catch(() => {});
    const st = await stageNow(p);
    const rl = await railShown(p);
    if (st.charts === 1 && st.dac === o.v && rl.n === 1 && rl.id === o.v && rl.first) done.push(o.t);
    else console.log(`  ${o.t}: ${JSON.stringify({ st, rl })}`);
  }
  h.ok(opts.length === 3 && opts[0].v === 'pair' && done.length === 3, `${tag}: the source switch changes the chart and the rail together for the pair, A and B`, done.join(', '));
  await p.selectOption('[data-testid=inl-chart-source]', 'pair');
}

/** On the ADC fixture (ADC logs and a DAC log): an ADC log takes the stage and the rail's top, and back. */
async function switchAdc(h, browser, base) {
  const o = await h.openPage(browser, base, { viewport: { width: 1280, height: 800 } }, '?inlFixture=adc');
  const p = o.page;
  const adc = await p.waitForFunction(() => document.querySelector('[data-testid=inl-chart-source] option[data-adc]')?.value ?? null, null, { timeout: 90000 }).then((x) => x.jsonValue(), () => null);
  const dac = await p.evaluate(() => document.querySelector('[data-testid=inl-chart-source] option:not([data-adc])')?.value ?? null);
  let a = null;
  let ar = null;
  let row = null;
  if (adc) {
    await p.selectOption('[data-testid=inl-chart-source]', adc);
    await p.waitForFunction((v) => document.querySelector('[data-testid=inl-charts][data-adc]')?.dataset.log === v && document.querySelector('[data-testid=inl-adc-chart]'), adc, { timeout: 60000 }).catch(() => {});
    a = await stageNow(p);
    ar = await railShown(p);
    row = await stripRow(p);
  }
  // V1c: the ADC log's own rows, open in the rail; max |DNL|'s value picks its code on the ADC chart.
  let ad = null;
  let adPick = null;
  if (adc) {
    ad = await railRows(p, ['max-dnl', 'max-inl', 'missing', 'rms']);
    const code = await p.evaluate(() => document.querySelector('[data-testid=inl-results] [data-shown] [data-k=max-dnl]')?.dataset.code ?? null);
    if (code !== null) {
      await p.click('[data-testid=inl-results] [data-shown] [data-k=max-dnl] [data-testid=inl-rail-go]');
      adPick = await p.waitForFunction((c) => document.querySelector('[data-testid=inl-adc-chart]')?.dataset.pick === c ? c : null, code, { timeout: 8000 }).then((x) => x.jsonValue(), () => null);
    }
  }
  h.ok(!!ad && ad.id === adc && ad.scroll === 0 && ['max-dnl', 'max-inl', 'missing', 'rms'].every((k) => ad.rows[k]?.on) && adPick !== null,
    'ADC fixture: an ADC log shows its rows (max |DNL|, max |INL|, missing, RMS DNL) open in the rail, and max |DNL| picks its code on the ADC chart', JSON.stringify({ id: ad?.id, rows: ad && Object.fromEntries(Object.entries(ad.rows).map(([k, v]) => [k, v?.text ?? null])), adPick }));
  h.ok(!!adc && a?.charts === 1 && a.adc === adc && a.dac === null && a.scroll <= 1 && ar?.n === 1 && ar.id === adc && ar.first && row?.oneRow,
    'ADC fixture 1280×800: choosing an ADC log shows its charts alone on the stage (no scrolling, one-row strip) and its tiles first in the rail', JSON.stringify({ adc, a, ar, row }));
  let d = null;
  let dr = null;
  if (dac) {
    await p.selectOption('[data-testid=inl-chart-source]', dac);
    await p.waitForFunction(() => !document.querySelector('[data-testid=inl-charts][data-adc]'), null, { timeout: 30000 }).catch(() => {});
    d = await stageNow(p);
    dr = await railShown(p);
  }
  // adc-in alone has one level as a DAC (no fitted line), so its stage is the Sweep tab with its readings.
  h.ok(!!dac && d?.charts === 1 && (d.dac === dac || (d.dac === null && d.sweep)) && d.adc === null && dr?.id === dac && dr.first, 'ADC fixture: choosing the DAC log again shows its chart (here the Sweep tab: one level, no line) and its tiles first', JSON.stringify({ dac, d, dr }));
  h.ok(o.rec.errors.length === 0, 'ADC fixture: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}

/** V1c (D32): the common rows of a DAC source, in the rail's order (the verdict only when limits are typed). */
const COMMON = ['inl', 'dnl', 'missing', 'mono', 'offset', 'gain', 'lsb', 'resolution'];

/** The shown group's common rows: each on screen inside the rail's body without scrolling it, with its text. */
const railRows = (page, keys) =>
  page.evaluate((keys) => {
    const body = document.querySelector('[data-testid=inl-results] aside > div:last-child');
    const g = document.querySelector('[data-testid=inl-results] [data-shown]');
    const bb = body?.getBoundingClientRect();
    const rows = {};
    for (const k of keys) {
      const el = g?.querySelector(`[data-k="${k}"]`);
      if (!el || !el.getClientRects().length || !bb) {
        rows[k] = null;
        continue;
      }
      const r = el.getBoundingClientRect();
      rows[k] = { b: Math.round(r.bottom), on: r.top >= bb.top - 0.5 && r.bottom <= Math.min(bb.bottom, innerHeight) + 0.5, text: [...el.querySelectorAll('dd')].map((d) => d.textContent).join(' | ') };
    }
    return { rows, scroll: body?.scrollTop ?? null, id: g?.dataset.source ?? g?.dataset.log ?? null, folded: [...document.querySelectorAll('[data-testid=inl-results] [data-testid=inl-rail-fold]')].filter((b) => b.getClientRects().length).map((b) => b.textContent) };
  }, keys);

/** Where a DAC row's value leads (notes-V0.md §2), from the row's own data. */
function dacWant(d) {
  const first = (s) => (s ? s.split(',')[0] : '') || null;
  switch (d.k) {
    case 'inl':
    case 'dnl':
      return [d.k, d.code ?? null];
    case 'missing':
      return ['dnl', first(d.codes)];
    case 'mono':
      return ['dnl', d.at ?? null];
    case 'resolution':
      return ['noise', null];
    default:
      return ['transfer', null];
  }
}

/** Each common row's value opens its chart with its code picked (starting from another chart each time). */
async function railClicks(h, p, tag) {
  const rows = await p.evaluate((keys) => keys.map((k) => document.querySelector(`[data-testid=inl-results] [data-shown] [data-k="${k}"]`)).filter(Boolean).map((el) => ({ ...el.dataset })), COMMON);
  const done = [];
  const bad = [];
  for (const d of rows) {
    const [kind, code] = dacWant(d);
    await chartTab(p, kind === 'transfer' ? 'inl' : 'transfer');
    await p.waitForFunction((k) => document.querySelector('[data-testid=inl-chart]')?.dataset.kind === k, kind === 'transfer' ? 'inl' : 'transfer', { timeout: 8000 }).catch(() => {});
    await p.click(`[data-testid=inl-results] [data-shown] [data-k="${d.k}"] [data-testid=inl-rail-go]`);
    const got = await p
      .waitForFunction(([kind, code]) => {
        const c = document.querySelector('[data-testid=inl-chart]');
        return c && c.dataset.kind === kind && (code === null || c.dataset.pick === code) ? `${c.dataset.kind}@${c.dataset.pick}` : null;
      }, [kind, code], { timeout: 8000 })
      .then((x) => x.jsonValue(), () => null);
    if (got) done.push(`${d.k}→${kind}${code !== null ? `@${code}` : ''}`);
    else bad.push(`${d.k} wanted ${kind}@${code}, chart ${await p.evaluate(() => { const c = document.querySelector('[data-testid=inl-chart]'); return `${c?.dataset.kind}@${c?.dataset.pick}`; })}`);
  }
  const block = await p.evaluate(() => document.querySelector('[data-testid=inl-results] [data-shown] [data-testid=inl-rail-pick] [data-k=pick]')?.textContent ?? null);
  h.ok(rows.length === COMMON.length && bad.length === 0, `${tag}: each common row's value opens its chart with its code picked`, `${done.join(', ')}${bad.length ? `; failed ${bad.join('; ')}` : ''}`);
  h.ok(!!block, `${tag}: a picked code shows the selected-code block under the common rows`, block);
}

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
    // V2b (D30): accepting shows the pair's sweep once; the INL tab is the way back.
    ok((await p.getAttribute('[data-testid=inl-chart-tab-sweep]', 'aria-selected')) === 'true', `${tag}: accepting the pair shows the Sweep tab`);
    await p.click('[data-testid=inl-chart-tab-inl]');
    await p.waitForFunction(() => document.querySelector('[data-testid=inl-chart]')?.dataset.kind === 'inl', null, { timeout: 15000 }).catch(() => {});
    const r = await regions(p);
    const screen = { y: 0, x: 0, b: r.vh, r: r.vw };
    const share = r.chart ? (r.chart.w * r.chart.h) / (r.vw * r.vh) : 0;
    console.log(`${tag}: chart ${r.chart?.w}×${r.chart?.h} px, ${(share * 100).toFixed(1)} % of the screen; stage ${r.stage?.w}×${r.stage?.h}; rail ${r.rail?.w}×${r.rail?.h}; left ${r.left?.w}`);
    ok(r.scrollY === 0 && inside(r.chart, screen) && inside(r.tabs, screen) && r.stageScroll !== null && r.stageScroll <= 1 && inside(r.chart, r.stage),
      `${tag}: the INL chart and its tabs are on screen without scrolling the page or the stage`, JSON.stringify({ chart: r.chart, tabs: r.tabs, stage: r.stage, stageScroll: r.stageScroll }));
    ok(r.chart && r.chart.h >= 400 && share >= 0.3, `${tag}: the chart fills the stage`, `${r.chart?.w}×${r.chart?.h}, ${(share * 100).toFixed(1)} %`);
    const row = await stripRow(p);
    ok(row.oneRow, `${tag}: the tab strip is one row of at most 32 px`, JSON.stringify(row));
    if (size.w === 1280) {
      for (const lang of ['EN', 'NB']) {
        if (lang === 'NB') await p.click('[data-testid=inl-lang]');
        await reachAll(h, p, `${tag} ${lang}`);
        if (lang === 'NB') await p.click('[data-testid=inl-lang]');
      }
      await chartTab(p, 'inl');
      await switchDac(h, p, tag);
    }
    ok(r.railScroll === 0 && inside(r.inl, r.railBody) && inside(r.dnl, r.railBody) && inside(r.inl, screen) && inside(r.dnl, screen),
      `${tag}: the Results rail shows the pair's max |INL| and |DNL| without scrolling`, JSON.stringify({ inl: r.inl, dnl: r.dnl, rail: r.railBody }));
    // V1c (D32): every common row of the pair on screen in the rail, the logs folded to one line each.
    const rr = await railRows(p, COMMON);
    const off = COMMON.filter((k) => !rr.rows[k]?.on);
    console.log(`${tag}: rail rows end at ${Math.max(...COMMON.map((k) => rr.rows[k]?.b ?? 0))} px of ${r.vh}`);
    ok(rr.id === 'pair' && rr.scroll === 0 && off.length === 0 && /±/.test(rr.rows.inl?.text ?? '') && /±/.test(rr.rows.dnl?.text ?? '') && rr.folded.length === 2,
      `${tag}: the pair's common rows (max |INL| and |DNL| with code and bar, missing codes, monotonic, offset, gain, LSB, resolution) are on screen in the rail without scrolling; A and B are one line each`,
      off.length ? `not on screen: ${off.join(', ')}` : `${rr.rows.inl.text}; ${rr.rows.dnl.text}; missing ${rr.rows.missing.text}; folded: ${rr.folded.join(' / ')}`);
    if (size.w === 1440) await railClicks(h, p, tag);
    ok(r.left && r.left.x === 0 && r.rail && r.rail.r === r.vw && r.logsInLeft && !r.inspectorInLeft && r.inspectorInRight && r.tab === 'results',
      `${tag}: Logs alone on the left, the right panel with Results (shown first) and the Inspector's tab (W4b-1, D61)`, JSON.stringify({ left: r.left, rail: r.rail, tab: r.tab }));
    ok(r.layout && r.layout.left === size.side && r.layout.right === size.right && r.layout.rightTab === 'results' && Math.abs(r.left.w - size.side) <= 1 && Math.abs(r.rail.w - size.right) <= 1,
      `${tag}: first-visit widths ${size.side}/${size.right} (D62) and the tab Results kept in inl.layout.v3`, JSON.stringify({ kept: r.layout, left: r.left?.w, rail: r.rail?.w }));
    if (flags.shots) await p.screenshot({ path: join(OUT, `ui-studio-${size.w}.png`) });

    if (size.w === 1440) {
      // W4b-1 (D61): every Inspector section opens in the right panel's Inspector tab (a log's and the pair's own
      // sections with them opened), then the tab Results again.
      const opened = [];
      const notOpen = [];
      const ids = ['data', 'test', 'links', 'pair', 'steps', 'levels', 'linearity', 'drift', 'advanced'];
      for (const id of ids) {
        await openSection(p, id);
        const sel = sectionSel(id);
        const st = await p.evaluate((s) => {
          const d = document.querySelector(s);
          const col = d?.closest('[data-testid=inl-results]');
          const a = d?.getBoundingClientRect();
          const c = col?.getBoundingClientRect();
          return { there: !!d, target: document.querySelector('[data-testid=inl-inspector]')?.dataset.target ?? null, head: d?.querySelector(':scope > button')?.dataset.testid ?? null, open: d?.querySelector(':scope > button')?.getAttribute('aria-expanded') === 'true', inRight: !!col && !!a && !!c && a.width > 0 && a.left >= c.left - 0.5 && a.right <= c.right + 0.5 };
        }, sel);
        if (st.open && st.inRight) opened.push(id);
        else notOpen.push({ id, ...st });
      }
      ok(opened.length === ids.length, "every Inspector section opens in the right panel's Inspector tab", `${opened.length} of ${ids.length}: ${opened.join(', ')}${notOpen.length ? `; not: ${JSON.stringify(notOpen)}` : ''}`);
      await rightTabsCheck(h, p);
      await showResults(p);

      // The Sweep tab: the overview at the stage's size, the minimap while zoomed, a press on it moves the view.
      await showSweep(p);
      const sw = await p.waitForFunction(() => {
        const o = document.querySelector('[data-testid=inl-overview]');
        const c = document.querySelector('[data-testid=inl-overview-canvas]')?.getBoundingClientRect();
        const st = document.querySelector('[data-testid=inl-stage]');
        // V2b: the accepted pair's sweep is one lane, A − B.
        return o?.dataset.lanes === '1' && o.dataset.traces === 'diff' && c && c.height > 0 ? { h: Math.round(c.height), w: Math.round(c.width), b: Math.round(c.bottom), vh: innerHeight, scroll: st.scrollHeight - st.clientHeight, chartHidden: !document.querySelector('[data-testid=inl-chart]')?.getClientRects().length } : null;
      }, null, { timeout: 20000 }).then((x) => x.jsonValue(), () => null);
      ok(sw && sw.h >= 300 && sw.b <= sw.vh && sw.scroll <= 1 && sw.chartHidden, 'the Sweep tab shows the overview at the stage\'s size in place of the chart', JSON.stringify(sw));
      ok(!(await p.locator('[data-testid=inl-ov-minimap]').count()), 'no minimap over the whole span');
      const from0 = await p.evaluate(() => +document.querySelector('[data-testid=inl-overview]').dataset.from);
      // V6a: + from the keyboard (the Sweep's own +, − and Show all buttons are the strip's view tools now).
      // H2b: the keys act on the chart shown, which the Sweep becomes when its box is measured (a task after it is
      // drawn); wait for the view tools to name it rather than race it.
      await p.waitForFunction(() => /^sweep/.test(document.querySelector('[data-testid=inl-view-tools]')?.dataset.key ?? ''), null, { timeout: 5000 }).catch(() => {});
      await p.locator('[data-testid=inl-overview-canvas]').focus();
      await p.keyboard.press('+');
      await p.keyboard.press('+');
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
      await p.click('[data-testid=inl-fit]');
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

  await switchAdc(h, browser, base);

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
  // V6a: below 1280 px the strip wraps rather than scrolling its controls out of sight.
  await m.page.evaluate(() => document.querySelector('[data-testid=inl-chart-tab-inl]')?.click());
  await m.page.waitForTimeout(300);
  const ms = await stripReach(m.page);
  ok(!!ms && ms.out.length === 0 && ms.cut <= 1 && ms.tabsIn && ms.show && ms.traces && ms.line === 'inl-toolbar' && ms.toolsOut.length === 0, 'medium 1100×800: every control of the chart strip in sight, the view tools in the toolbar row (W1)', JSON.stringify(ms));
  ok(m.rec.errors.length === 0, 'medium: no page error', m.rec.errors.slice(0, 3).join(' '));
  await m.context.close();

  // V1d (D28): narrow and phone (ui-studio-narrow.mjs).
  await studioNarrow(browser, base, { ...h, flags }, files, label);
  // W4b-1 (D61, D62): the tab kept, v2 → v3, the collapsed rail, the phone's bar and sheet (ui-rtabs.mjs).
  await areaRightTabs(browser, base, h);
}
