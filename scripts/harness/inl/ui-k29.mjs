// K29 of the backlog sweep (docs/inl-dnl/notes-K29.md) on the real page, run by the areas it touches (`--area k29`: all):
// - plotview (`fit`, BL727): `Y` with a code picked fits the values as it does with none, and Back takes it back;
// - report (`report`, BL728, BL729): the legend of the report's DAC charts covers no data and no word; an ADC test's input
//   log is named in the setup, not in the summary, in the one page and the longer report, English and Norwegian.
// - drift, settings (`every`, BL725): ui-k29-links.mjs; memory, exports (`asks`, BL723): ui-k29-session.mjs.
// Saves the reports in out/k29/ and out/k29-*.png, at most 1 000 px wide.
import { mkdirSync, writeFileSync } from 'node:fs';
import { grabData, text } from './ui-exports.mjs';
import { chartTab } from './ui-strip.mjs';
import { idle, openFixture } from './ui-k22.mjs';
import { every } from './ui-k29-links.mjs';
import { asks } from './ui-k29-session.mjs';

const CHART = '[data-testid=inl-chart]';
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
async function example(h, browser, base, ctx) {
  const o = await h.openPage(browser, base, ctx ?? {});
  await o.page.click('[data-testid=inl-start-example]');
  await h.waitSummary(o.page, { logs: 2, chip: false, ms: 60000 });
  await o.page.evaluate(() => document.querySelector('[data-testid=inl-pair-accept]')?.click());
  await h.waitSummary(o.page, { pair: true, chip: false });
  await idle(o.page);
  return o;
}

async function fit(h, browser, base) {
  const { ok } = h;
  const { page, context, rec } = await example(h, browser, base);
  const st = () => page.evaluate((c) => {
    const d = document.querySelector(c).dataset;
    return { kind: d.kind, y0: +d.y0, y1: +d.y1, x0: +d.x0, x1: +d.x1, pick: d.pick ?? '' };
  }, CHART);
  // Y with no code picked and the pointer off the chart, then with a code picked and the pointer in the plot: the same.
  const seen = {};
  for (const picked of [false, true]) for (const kind of ['inl', 'dnl']) {
    await chartTab(page, kind);
    const full = await poll(page, st, (q) => q.kind === kind && q.x1 > q.x0);
    await page.click('[data-testid=inl-code-range]');
    await page.fill('[data-testid=inl-code-range-from]', '10');
    await page.fill('[data-testid=inl-code-range-to]', '20');
    await page.press('[data-testid=inl-code-range-to]', 'Enter');
    // Settled: the same view twice in a row (the zoom to the codes moves for some frames).
    let last = '';
    const near = await poll(page, st, (q) => {
      const now = JSON.stringify(q);
      const still = now === last;
      last = now;
      return still && q.x0 > 9 && q.x1 < 21 && (q.y0 !== full.y0 || q.y1 !== full.y1);
    });
    const b = await page.locator(CHART).boundingBox();
    await page.locator(CHART).focus();
    await page.keyboard.press('-');
    const wide = await poll(page, st, (q) => q.y1 - q.y0 > (near.y1 - near.y0) * 1.05);
    if (picked) await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    else await page.mouse.move(2, 2);
    await page.waitForTimeout(300);
    const before = await st();
    await page.locator(CHART).focus();
    await page.keyboard.press('y');
    const y = await poll(page, st, (q) => q.y0 !== before.y0 || q.y1 !== before.y1);
    await page.keyboard.press('b');
    const back = await poll(page, st, (q) => q.y0 === before.y0 && q.y1 === before.y1);
    if (!picked) seen[kind] = y;
    const u = seen[kind];
    const same = Math.abs(y.y0 - u.y0) + Math.abs(y.y1 - u.y1) < 1e-9;
    ok(near.ok && wide.ok && (before.pick !== '') === picked && y.ok && same && back.ok, `BL727: ${kind}: Y fits the values to the codes in view ${picked ? `with code ${before.pick} picked and the pointer in the plot as without` : 'with no code picked'}; B takes it back`, JSON.stringify({ near, wide, y, back: back.ok }));
    await page.keyboard.press('r');
  }
  ok(rec.errors.length === 0, 'K29 fit: no page error', rec.errors.join(' | '));
  await context.close();
}

/** In a page: every chart of a report's HTML whose legend covers a word or a mark, and the words seen. */
const legendsIn = (html) => {
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;left:0;top:0;width:900px;background:#fff';
  host.innerHTML = new DOMParser().parseFromString(html, 'text/html').querySelector('.charts').innerHTML;
  document.body.append(host);
  const out = [];
  for (const fig of host.querySelectorAll('figure')) {
    const svg = fig.querySelector('svg');
    // The legend's box: the last filled rounded path, in the grid's colour.
    const box = [...svg.querySelectorAll('path[fill="#ffffff"][fill-opacity="0.92"]')].pop();
    if (!box) {
      out.push({ title: fig.querySelector('figcaption').textContent, covered: ['no legend'] });
      continue;
    }
    const L = box.getBoundingClientRect();
    const after = (e) => !!(box.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING);
    const covered = [];
    for (const e of svg.querySelectorAll('text')) {
      if (after(e)) continue;
      const r = e.getBoundingClientRect();
      if (r.width && r.left < L.right && L.left < r.right && r.top < L.bottom && L.top < r.bottom) covered.push(e.textContent);
    }
    // Marks with a fill (bars, dots): any point of the legend's box in one.
    const pt = svg.createSVGPoint();
    for (const e of svg.querySelectorAll('path,circle,rect')) {
      if (after(e) || e === box || getComputedStyle(e).fill === 'none' || e.closest('defs,clipPath')) continue;
      const r = e.getBoundingClientRect();
      if (r.width > 0.5 * svg.getBoundingClientRect().width && e.tagName === 'rect') continue;
      const m = e.getScreenCTM()?.inverse();
      if (!m) continue;
      let hit = false;
      for (let x = L.left + 1; !hit && x < L.right; x += 3) for (let y = L.top + 1; !hit && y < L.bottom; y += 3) {
        pt.x = x;
        pt.y = y;
        hit = e.isPointInFill(pt.matrixTransform(m));
      }
      if (hit) covered.push(`<${e.tagName} ${e.getAttribute('fill')}>`);
    }
    const seen = [...svg.querySelectorAll('text')].filter((e) => !after(e)).map((e) => e.textContent);
    out.push({ title: fig.querySelector('figcaption').textContent, covered, major: seen.some((q) => /major carry|største mente/.test(q)) });
  }
  host.remove();
  return out;
};
const body = (page, html) => page.evaluate((s) => {
  const d = new DOMParser().parseFromString(s, 'text/html');
  return { heads: [...d.querySelectorAll('table.sum[data-k=summary] th')].map((q) => q.textContent).filter(Boolean), adc: [...d.querySelectorAll('table.sum[data-k=adc] th')].map((q) => q.textContent).filter(Boolean), text: d.body.textContent };
}, html);

async function report(h, browser, base) {
  const { ok } = h;
  mkdirSync(h.join(h.OUT, 'k29'), { recursive: true });
  const get = async (page, name) => {
    const html = text(await grabData(page, 'report-html', { ms: 120000 }));
    writeFileSync(h.join(h.OUT, 'k29', `${name}.html`), html);
    writeFileSync(h.join(h.OUT, 'k29', `${name}.pdf`), (await grabData(page, 'report-pdf', { ms: 120000 })).bytes);
    return html;
  };
  const o = await example(h, browser, base);
  const dac = await o.page.evaluate(legendsIn, await get(o.page, 'dac'));
  ok(dac.length === 6 && dac.every((c) => !c.covered.length) && dac.some((c) => c.major), 'BL728: no legend of the report\'s INL and DNL charts covers data or a word, "major carry" among them', JSON.stringify(dac));
  ok(o.rec.errors.length === 0, 'K29 report (DAC): no page error', o.rec.errors.join(' | '));
  await o.context.close();

  const a = await openFixture(h, browser, base);
  const en = await body(a.page, await get(a.page, 'adc'));
  const said = en.text.match(/adc-in: a signal with no staircase[^.]*\./)?.[0];
  ok(!!said && !en.heads.includes('adc-in') && en.adc.length > 0 && !/LSB \(\)/.test(en.text), 'BL729: the report of ADC tests names their input log in the setup, and the summary has no column of dashes for it', JSON.stringify({ said, heads: en.heads, adc: en.adc }));
  await a.page.click('[data-testid=inl-lang]');
  await a.page.waitForTimeout(600);
  const nb = await body(a.page, text(await grabData(a.page, 'report-html', { ms: 120000 })));
  ok(/adc-in: et signal uten en trapp/.test(nb.text) && !/inl\.rep2/.test(nb.text), 'BL729: in Norwegian too');
  ok(a.rec.errors.length === 0, 'K29 report (ADC): no page error', a.rec.errors.join(' | '));
  await a.context.close();
}

const PARTS = [[['plotview'], fit], [['report'], report], [['drift', 'settings'], every], [['memory', 'exports'], asks]];

export async function k29Areas(browser, base, flags, h, want, alone) {
  for (const [areas, part] of PARTS) {
    if (!alone && !areas.some((a) => want(a))) continue;
    console.log(`\n--- K29 ${part.name} (areas ${areas.join(', ')})`);
    try {
      await part(h, browser, base, flags);
    } catch (e) {
      h.ok(false, `K29 ${part.name}: ran to its end`, String(e.stack ?? e.message).slice(0, 600));
    }
  }
}
