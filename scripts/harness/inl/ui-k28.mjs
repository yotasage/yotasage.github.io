// K28 of the backlog sweep (docs/inl-dnl/notes-K28.md) on the real page, run by the areas it touches (`--area k28`: all):
// - adc, plotview (`words`, BL720): the ADC chart's "end-point line" stays off the DNL limits, the legend and the data;
// - report (`report`, BL722): the report's error bars and method for an ADC alone, a DAC alone and both; its PDFs;
// - exporttab (`combine`, BL721): an ADC's two charts combined by hand follow the page's codes, all codes and back, undo;
// - annotate, exports (`times`, BL711, BL710): a Drift marker in the Export tab follows a time factor typed later and its
//   undo; its label is over the marks in the TikZ;
// - results, plotview (`codes`, BL715): codes typed on Transfer, INL, DNL, Runs, Logs and Pair, with Back, Forward, Fit, a
//   refused range, the session, the keyboard and a phone.
// Saves out/k28-*.png, at most 1 000 px wide, and the reports in out/k28/.
import { mkdirSync, writeFileSync } from 'node:fs';
import { chartToTab, grab, grabData, saveSelected, SESSION, text, toAnalyser, toExport } from './ui-exports.mjs';
import { openSection, pickChoice, showLogs } from './ui-insp.mjs';
import { chartTab, untilOffered } from './ui-strip.mjs';
import { idle, logId, openFixture, selectLog, setHeadLimit, sweepCsv, type } from './ui-k22.mjs';

const CHART = '[data-testid=inl-chart]';
const pic = (page, h, name, x = 440) => page.screenshot({ path: h.join(h.OUT, `k28-${name}.png`), clip: { x, y: 0, width: 1000, height: 900 } });
const poll = async (page, get, pred, ms = 8000) => {
  const t0 = Date.now();
  let v;
  do {
    v = await get().catch(() => null);
    if (v && pred(v)) return { ...v, ok: true };
    await page.waitForTimeout(60);
  } while (Date.now() - t0 < ms);
  return { ...v, ok: false };
};
async function example(h, browser, base, ctx, pair = true) {
  const o = await h.openPage(browser, base, ctx ?? {});
  await o.page.click('[data-testid=inl-start-example]');
  await h.waitSummary(o.page, { logs: 2, chip: false, ms: 60000 });
  if (pair && (await o.page.locator('[data-testid=inl-pair-accept]').count())) {
    await o.page.evaluate(() => document.querySelector('[data-testid=inl-pair-accept]')?.click());
    await h.waitSummary(o.page, { pair: true, chip: false });
  }
  await idle(o.page);
  return o;
}
const typeCodes = async (page, id, a, b) => {
  await page.click(`[data-testid=${id}]`);
  await page.fill(`[data-testid=${id}-from]`, String(a));
  await page.fill(`[data-testid=${id}-to]`, String(b));
  await page.press(`[data-testid=${id}-to]`, 'Enter');
};

async function words(h, browser, base) {
  const { ok } = h;
  const { page, context, rec } = await openFixture(h, browser, base);
  await selectLog(page, 'adc-sine');
  await page.click('[data-testid=inl-adc-tab-trans]');
  const at = () => page.evaluate(() => {
    const c = document.querySelector('[data-testid=inl-adc-chart]');
    const cv = c.querySelector('canvas');
    const [x, y, align, base] = JSON.parse(c.dataset.lineAt || 'null') ?? [];
    if (x === undefined) return null;
    // The pixels of the name's box that are the limits' red: none may be there.
    const k = cv.width / c.clientWidth;
    const w = 86;
    const x0 = align === 'right' ? x - w : x;
    const y0 = base === 'top' ? y : base === 'middle' ? y - 7 : y - 12;
    const d = cv.getContext('2d').getImageData(Math.round(x0 * k), Math.round(y0 * k), Math.round(w * k), Math.round(14 * k)).data;
    let red = 0;
    let ink = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] > 150 && d[i] - d[i + 1] > 70 && d[i] - d[i + 2] > 70) red++;
      if (d[i] < 160 && Math.abs(d[i] - d[i + 1]) < 50) ink++;
    }
    return { x, y, align, base, red, ink };
  });
  const seen = [];
  for (const dnl of ['', '0.2', '0.35', '0.5', '0.7', '0.9', '1.1']) {
    await setHeadLimit(page, 'dnl', dnl);
    await page.waitForTimeout(250);
    seen.push({ dnl, ...(await at()) });
  }
  ok(seen.every((q) => q.ink > 20 && q.red === 0), 'BL720: "end-point line" stands clear of the DNL limits at every limit typed', JSON.stringify(seen));
  await setHeadLimit(page, 'dnl', '0.5');
  await page.waitForTimeout(250);
  await pic(page, h, 'words');
  ok(rec.errors.length === 0, 'K28 words: no page error', rec.errors.join(' | '));
  await context.close();
}

async function report(h, browser, base) {
  const { ok } = h;
  mkdirSync(h.join(h.OUT, 'k28'), { recursive: true });
  const read = async (page, name) => {
    const html = text(await grabData(page, 'report-html', { ms: 120000 }));
    writeFileSync(h.join(h.OUT, 'k28', `${name}.pdf`), (await grabData(page, 'report-pdf', { ms: 120000 })).bytes);
    const body = await page.evaluate((s) => new DOMParser().parseFromString(s, 'text/html').body.textContent, html);
    return { adc: /scatter of the counts in the codes|scatter of the share of readings/.test(body), both: /DAC: /.test(body) && /ADC tests: /.test(body), body };
  };
  const a = await openFixture(h, browser, base);
  const r1 = await read(a.page, 'adc');
  ok(r1.adc && !r1.both && !/DAC: /.test(r1.body), 'BL722: a report of ADC tests alone describes their own bars and method', r1.body.match(/Error bars.{0,300}/)?.[0]);
  ok(a.rec.errors.length === 0, 'K28 report (ADC): no page error', a.rec.errors.join(' | '));
  await a.context.close();
  const o = await example(h, browser, base);
  const r2 = await read(o.page, 'dac');
  ok(!r2.adc && !r2.both, 'BL722: a DAC\'s says nothing of an ADC\'s', r2.body.match(/Error bars.{0,300}/)?.[0]);
  await h.dropFiles(o.page, [{ name: 'sweep.csv', b64: Buffer.from(sweepCsv()).toString('base64') }]);
  await o.page.waitForFunction(() => [...document.querySelectorAll('[data-testid=inl-log]')].some((q) => q.dataset.name === 'sweep'), null, { timeout: 60000 });
  await idle(o.page);
  await selectLog(o.page, 'sweep');
  await openSection(o.page, 'test');
  await pickChoice(o.page, 'inl-set-adc-mode', 'adc-stepped');
  await o.page.waitForTimeout(500);
  await idle(o.page);
  const r3 = await read(o.page, 'both');
  ok(r3.adc && r3.both, 'BL722: a report of both has a paragraph for each', r3.body.match(/DAC: .{0,700}/)?.[0]);
  ok(o.rec.errors.length === 0, 'K28 report: no page error', o.rec.errors.join(' | '));
  await o.context.close();
}

async function combine(h, browser, base) {
  const { ok } = h;
  const { page, context, rec } = await openFixture(h, browser, base);
  await selectLog(page, 'adc-sine');
  await page.click('[data-testid=inl-adc-tab-hist]');
  await typeCodes(page, 'inl-adc-range', 60, 90);
  await page.waitForTimeout(250);
  await chartToTab(page, 'inl-adc-export');
  await toAnalyser(page);
  await page.click('[data-testid=inl-adc-tab-trans]');
  await typeCodes(page, 'inl-adc-range', 120, 160);
  await page.waitForTimeout(250);
  await chartToTab(page, 'inl-adc-export');
  // The two as they came have the chart's own axes: back to the Analyser's codes, then combined.
  const F = '[data-testid=inl-xt-figure-panel]';
  const panel = async () => {
    if (!(await page.locator(F).count())) await page.click('[data-testid=inl-xt-tab-figure]');
    await page.waitForSelector('[data-testid=inl-xt-f-codes]', { timeout: 10000 });
  };
  const rows = page.locator('[data-testid=inl-xt-row]');
  for (let i = 0; i < (await rows.count()); i++) {
    await rows.nth(i).locator('[data-testid=inl-xt-name]').click();
    await panel();
    await pickChoice(page, 'inl-xt-f-codes', 'page');
    await page.waitForTimeout(200);
  }
  // The upper chart is the chosen figure's: the histogram.
  await page.locator('[data-testid=inl-xt-row][data-kind="adc-hist"] [data-testid=inl-xt-name]').first().click();
  await page.click('[data-testid=inl-xt-combine]');
  await page.click('[data-testid=inl-xt-combine-go]');
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-xt]')?.dataset.selKind === 'combined', null, { timeout: 15000 });
  const state = async (pred) => {
    await panel();
    return poll(page, () => page.evaluate(() => {
      const c = document.querySelector('[data-testid=inl-xt-f-codes]');
      const x = [...document.querySelectorAll('[data-testid=inl-xt-f-range][data-axis=x]')].map((q) => (q.matches('input') ? q : q.querySelector('input')));
      return { codes: c.dataset.value ?? c.querySelector('[data-value]')?.dataset.value, text: c.textContent, x: x.map((q) => Number((q.value || q.placeholder).replace('−', '-'))) };
    }), pred);
  };
  const is = (codes, ...xs) => (q) => q.codes === codes && q.x.length === xs.length && xs.every((v, i) => Math.abs(q.x[i] - v) < 0.3);
  const shared = await state(is('page', 59.25, 90.75));
  ok(shared.ok, 'BL721: combined on one x axis, both follow the upper chart\'s codes on the page', JSON.stringify(shared));
  await page.locator('[data-testid=inl-xt-f-sharex]').click();
  const apart = await state(is('page', 59.25, 90.75, 119.25, 160.75));
  ok(apart.ok && /60 to 90/.test(apart.text) && /120 to 160/.test(apart.text), 'BL721: with an axis each, each follows its own chart, and the field names both', JSON.stringify(apart));
  await page.waitForTimeout(500);
  await pic(page, h, 'combine');
  await pickChoice(page, 'inl-xt-f-codes', 'all');
  const all = await state((q) => q.codes === 'all' && q.x[1] > 250 && q.x[3] > 250);
  await page.click('[data-testid=inl-export-view] [data-testid=inl-xt-undo]');
  const back = await state(is('page', 59.25, 90.75, 119.25, 160.75));
  ok(all.ok && back.ok, 'BL721: All codes shows them all on both, undo takes it back', JSON.stringify({ all, back }));
  const py = text(await saveSelected(page, 'python'));
  const tz = text(await saveSelected(page, 'tikz'));
  ok(/59\.25, 90\.75/.test(py) && /119\.25, 160\.75/.test(py) && /xmin\s*=\s*59\.25/.test(tz) && /xmin\s*=\s*119\.25/.test(tz), 'BL721: its Python and TikZ have both ranges');
  await toAnalyser(page);
  await typeCodes(page, 'inl-adc-range', 100, 140);
  await toExport(page);
  const later = await state(is('page', 59.25, 90.75, 99.25, 140.75));
  ok(later.ok, 'BL721: it follows a range changed in the Analyser later', JSON.stringify(later));
  ok(rec.errors.length === 0, 'K28 combine: no page error', rec.errors.join(' | '));
  await context.close();
}

async function times(h, browser, base) {
  const { ok } = h;
  const { page, context, rec } = await h.openPage(browser, base, {}, '?inlFixture=drift');
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length >= 5, null, { timeout: 30000 });
  await idle(page);
  await selectLog(page, 'D');
  const D = await logId(page, 'D');
  await pickChoice(page, 'inl-chart-source', D).catch(() => {});
  await untilOffered(page, 'drift', true);
  await chartTab(page, 'drift');
  const notes = () => page.evaluate((s) => {
    const e = document.querySelector(s);
    if (e?.dataset.kind !== 'drift' || !e.dataset.notes) return null;
    const r = e.getBoundingClientRect();
    const [, x, y, w, hh] = (e.dataset.viewPanels ?? '').split(';')[0].split(',');
    const N = JSON.parse(e.dataset.notes);
    return { x: r.left + +x + +w * 0.45, y: r.top + +y + +hh * 0.5, traces: e.dataset.markerTraces ?? '', m: N.notes.filter((n) => n.kind === 'marker'), drawn: N.boxes.length };
  }, CHART);
  await page.keyboard.press('m');
  const g = await poll(page, notes, (q) => q.traces !== '', 15000);
  await page.mouse.click(g.x, g.y);
  const one = await poll(page, notes, (q) => q.m.length === 1);
  await page.keyboard.press('v');
  await chartToTab(page, 'inl-chart-export');
  // BL710: the label over the data marks: an axis description, which pgfplots draws after them.
  const tex = text(await saveSelected(page, 'tikz'));
  ok(/extra description\/\.append code=\{[\s\S]*visit at/.test(tex), 'BL710: the marker\'s label in the TikZ is drawn over the data marks', tex.match(/extra description.*/)?.[0]);
  const kept = async () => {
    const j = JSON.parse(text(await grab(page, SESSION)));
    return j.export?.figures?.flatMap((f) => f.notes).find((n) => n.kind === 'marker') ?? null;
  };
  await toAnalyser(page);
  const m0 = await kept();
  await showLogs(page);
  await selectLog(page, 'D');
  await openSection(page, 'data');
  const file = async (name) => {
    await toExport(page);
    await page.waitForTimeout(600);
    const svg = text(await saveSelected(page, 'svg')).replace(/&#(\d+);/g, (_, c) => String.fromCharCode(+c));
    await pic(page, h, name);
    await toAnalyser(page);
    return svg.match(/visit at [^<]*/)?.[0] ?? null;
  };
  const w0 = await file('times-before');
  await openSection(page, 'data');
  await type(page, 'timeFactor', '1.5');
  const chart = await poll(page, notes, (q) => q.m.length === 1 && q.m[0].code !== one.m[0]?.code);
  const w1 = await file('times-after');
  const m1 = await kept();
  ok(m0?.code === one.m[0]?.code && m1?.code === chart.m[0]?.code && m1.code !== m0.code && !!w0 && !!w1, 'BL711: the figure\'s marker moves with the time factor to where the chart\'s own is, and is drawn', JSON.stringify({ m0, m1, chart: chart.m?.[0]?.code, w0, w1 }));
  await page.click('[data-testid=inl-undo]');
  await idle(page);
  const w2 = await file('times-undone');
  const m2 = await kept();
  ok(m2?.code === m0?.code && w2 === w0, 'BL711: the correction undone, the marker is back', JSON.stringify({ m2, w2 }));
  ok(rec.errors.length === 0, 'K28 times: no page error', rec.errors.join(' | '));
  await context.close();
}

async function codes(h, browser, base) {
  const { ok } = h;
  const o = await example(h, browser, base);
  const { page } = o;
  const R = 'inl-code-range';
  const st = () => page.evaluate(([c, r]) => {
    const d = document.querySelector(c).dataset;
    const b = document.querySelector(`[data-testid=${r}]`);
    return { kind: d.kind, x0: +d.x0, x1: +d.x1, y0: +d.y0, y1: +d.y1, range: b?.dataset.value ?? null, text: b?.getAttribute('aria-label') ?? null };
  }, [CHART, R]);
  await chartTab(page, 'inl');
  await pic(page, h, 'codes-start');
  await page.waitForSelector(`[data-testid=${R}]`, { timeout: 20000 });
  const seen = {};
  for (const kind of ['inl', 'transfer', 'dnl', 'runs', 'logs', 'pair']) {
    await untilOffered(page, kind, true).catch(() => {});
    await chartTab(page, kind);
    const s0 = await poll(page, st, (q) => q.kind === kind && /^\d+-\d+$/.test(q.range ?? '') && q.x1 > q.x0);
    const [lo, hi] = s0.range.split('-').map(Number);
    const [a, b] = [lo + 10, lo + 20];
    await typeCodes(page, R, a, b);
    const s1 = await poll(page, st, (q) => q.range === `${a}-${b}` && Math.abs(q.x0 - a + 0.75) < 1e-9 && Math.abs(q.x1 - b - 0.75) < 1e-9 && (q.y0 !== s0.y0 || q.y1 !== s0.y1));
    await page.click('[data-testid=inl-view-back]');
    const s2 = await poll(page, st, (q) => q.range === s0.range && q.y0 === s0.y0 && q.y1 === s0.y1);
    await page.click('[data-testid=inl-view-fwd]');
    const s3 = await poll(page, st, (q) => q.range === s1.range && q.y0 === s1.y0 && q.y1 === s1.y1);
    seen[kind] = { lo, hi, y: [s0.y0, s0.y1, s1.y0, s1.y1] };
    ok(s0.ok && s1.ok && s2.ok && s3.ok && s1.text.includes(`${a}–${b}`) && s1.y1 - s1.y0 <= (s0.y1 - s0.y0) * 1.1, `BL715: ${kind}: codes ${a} to ${b} typed fit both axes; one Back shows all again, Forward the range`, JSON.stringify({ s0, s1, s2: s2.ok, s3: s3.ok }));
    if (kind === 'inl' || kind === 'runs' || kind === 'transfer') await pic(page, h, `codes-${kind}`);
  }
  // On the INL (still at its range): refused, All codes, Fit; a code picked does not hold the value axis.
  await chartTab(page, 'inl');
  await poll(page, st, (q) => q.kind === 'inl');
  await typeCodes(page, R, 5, 9000);
  const bad = await page.locator(`[data-testid=${R}-bad]`).textContent({ timeout: 3000 }).catch(() => null);
  await page.click(`[data-testid=${R}-all]`);
  const full = await poll(page, st, (q) => q.range === `${seen.inl.lo}-${seen.inl.hi}`);
  ok(new RegExp(`${seen.inl.lo} to ${seen.inl.hi}`).test(bad ?? '') && full.ok, 'BL715: a range outside the codes is refused with those there are; All codes shows them all', bad);
  await typeCodes(page, R, 30, 40);
  const z = await poll(page, st, (q) => q.range === '30-40');
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  const json = JSON.parse(text(await grab(page, SESSION)));
  const kept = Object.entries(json.plots?.views ?? {}).find(([k, v]) => k.startsWith('inl:') && JSON.stringify(v).includes('29.25'));
  ok(z.ok && !!kept, 'BL715: the session file keeps the range as any zoom', kept?.[0]);
  await page.locator(CHART).focus();
  await page.keyboard.press('r');
  ok((await poll(page, st, (q) => q.range === `${seen.inl.lo}-${seen.inl.hi}`)).ok, 'BL715: Fit takes it away');
  await chartTab(page, 'hist');
  await page.waitForTimeout(200);
  const gone = await page.locator(`[data-testid=${R}]`).count();
  ok(gone === 0, 'BL715: the DNL histogram, which has no code axis, has no Codes menu');
  await page.click('[data-testid=inl-lang]');
  await chartTab(page, 'inl');
  await page.waitForTimeout(500);
  const nb = await page.locator(`[data-testid=${R}]`).getAttribute('aria-label');
  ok(/Koder/.test(nb), 'BL715: in Norwegian it is "Koder"', nb);
  ok(o.rec.errors.length === 0, 'K28 codes: no page error', o.rec.errors.join(' | '));
  await o.context.close();
  const p = await example(h, browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, false);
  await p.page.waitForSelector(`[data-testid=${R}]`, { timeout: 20000 });
  await p.page.locator(`[data-testid=${R}]`).scrollIntoViewIfNeeded();
  await p.page.click(`[data-testid=${R}]`);
  const box = await p.page.locator(`[data-testid=${R}-to]`).boundingBox();
  await p.page.screenshot({ path: h.join(h.OUT, 'k28-codes-phone.png') });
  const w = await h.noOverflow(p.page);
  ok(!!box && box.x >= 0 && box.x + box.width <= 390 && w.sw <= w.w, 'BL715: on a phone the menu fits', JSON.stringify({ box, w }));
  await p.context.close();
}

const PARTS = [[['adc', 'plotview'], words], [['report'], report], [['exporttab'], combine], [['annotate', 'exports'], times], [['results', 'plotview'], codes]];

export async function k28Areas(browser, base, flags, h, want, alone) {
  for (const [areas, part] of PARTS) {
    if (!alone && !areas.some((a) => want(a))) continue;
    console.log(`\n--- K28 ${part.name} (areas ${areas.join(', ')})`);
    try {
      await part(h, browser, base, flags);
    } catch (e) {
      h.ok(false, `K28 ${part.name}: ran to its end`, String(e.stack ?? e.message).slice(0, 600));
    }
  }
}
