// K27b (docs/inl-dnl/backlog-sweep.md; BL599, BL702, BL703, BL593, BL594), the Export tab's items on the real page:
// - compare (`k27bCompare`, BL599): with a limit per code range typed, Logs' figure offers ±0.5 and ±1 LSB and the
//   limit; each is in the saved SVG, the limit named as the Analyser names it; Python has it too; Undo takes it off.
// - drift (`k27bDrift`, BL702): the legend of "Drift model with P and N" covers no curve in the saved SVG, at the
//   Default page and at IEEE one column.
// - theoryfig (`k27bTheory`, BL703): Figure 11 in Black has dashes and a legend under it on a page that grew; a legend
//   placed below in the analyser's colours; none; a note typed onto it; Python runs.
// - exporttab (`k27bCombine`, BL593): the composed kinds added; two figures of the list combined, swapped, undone; the
//   saved Python runs and its TikZ has both parts.
// - exporttab (`k27bTouch`, BL594): on a phone, with real touch input (CDP): a swipe over the preview scrolls the page
//   with a note under the finger and while placing, a hold places a note, a hold and a move drags it without scrolling.
// Called from ui.mjs by `k27bAreas`; the area `k27b` runs them alone. Saves out/k27b-*.png (≤ 1 000 px wide).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chartToTab } from './ui-exports.mjs';
import { chartTab } from './ui-strip.mjs';
import { closeAdd, openAdd, openExport } from './ui-exporttab.mjs';
import { download, setFormats, waitDrawn } from './ui-exporttab-c.mjs';
import { openSection, pickChoice } from './ui-insp.mjs';
import { findPython, runPy } from './py-util.mjs';

const text = (b) => Buffer.from(b).toString('utf8').replace(/^\uFEFF/, '');
const canvas = '[data-testid=inl-xt-canvas]';

async function example(h, page) {
  await page.click('[data-testid=inl-start-example]');
  await h.waitSummary(page, { logs: 2, chip: false });
  if (await page.locator('[data-testid=inl-pair-accept]').count()) {
    await page.evaluate(() => document.querySelector('[data-testid=inl-pair-accept]')?.click());
    await h.waitSummary(page, { pair: true, chip: false });
  }
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy === 'false', null, { timeout: 60000, polling: 100 }).catch(() => {});
}

async function add(page, key, kind) {
  await openAdd(page, key);
  const btn = page.locator(`[data-testid=inl-xt-kind][data-kind="${kind}"]`).first();
  if (!(await btn.count()) || (await btn.getAttribute('data-available')) === 'false') {
    await closeAdd(page);
    return false;
  }
  await btn.click();
  await page.waitForFunction((k) => document.querySelector('[data-testid=inl-xt]')?.dataset.selKind === k, kind, { timeout: 10000 }).catch(() => {});
  await waitDrawn(page, 90000);
  await page.waitForFunction((k) => document.querySelector('[data-testid=inl-xt-canvas]')?.dataset.kind === k, kind, { timeout: 20000 }).catch(() => {});
  return true;
}

const seen = (page) =>
  page.evaluate(() => {
    const c = document.querySelector('[data-testid=inl-xt-canvas]');
    const num = (id) => [...document.querySelectorAll(`[data-testid=${id}]`)].map((e) => Number(e.value));
    return { kind: c?.dataset.kind ?? '', sig: c?.dataset.sig ?? '', w: +(c?.dataset.widthPt ?? 0), h: +(c?.dataset.heightPt ?? 0), notes: +(c?.dataset.notes ?? -1), placing: c?.dataset.placing ?? '', held: c?.dataset.held ?? '', x: num('inl-xt-note-x'), y: num('inl-xt-note-y'), undo: document.querySelector('[data-testid=inl-xt-undo]')?.dataset.label ?? '', rows: document.querySelectorAll('[data-testid=inl-xt-row]').length };
  });
const settle = (page, sig) =>
  page.waitForFunction((s) => document.querySelector('[data-testid=inl-xt-canvas]')?.dataset.sig !== s && document.querySelector('[data-testid=inl-xt-preview]')?.dataset.state === 'drawn', sig, { timeout: 20000, polling: 50 }).then(() => true, () => false);
async function change(page, act) {
  const s = await seen(page);
  await act();
  return settle(page, s.sig);
}
const shot = async (page, OUT, name) => void (await page.locator(canvas).screenshot({ path: join(OUT, name) }).catch(() => {}));

async function saveAs(page, fmt) {
  await setFormats(page, [fmt]);
  await waitDrawn(page, 60000);
  return download(page, () => page.click('[data-testid=inl-xt-save]'));
}
async function runSaved(dir, f) {
  const python = findPython();
  if (!f || !python) return { code: f ? 0 : -1, skipped: !python, J: null };
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, f.name), f.bytes);
  const r = await runPy(python, join(dir, f.name), dir, { INL_PY_CHECK: '1' });
  const line = r.out.split(/\r?\n/).find((l) => l.startsWith('INL_PY_CHECK '));
  return { code: r.code, err: r.err, J: line ? JSON.parse(line.slice('INL_PY_CHECK '.length)) : null };
}

/** BL599: the comparison figures' guides and limit. */
export async function k27bCompare(browser, base, flags, h) {
  const { ok, OUT } = h;
  console.log('\n=== K27b: the comparison figures\' guides and limits (BL599)');
  const o = await h.openPage(browser, base, { viewport: { width: 1440, height: 1000 }, colorScheme: 'light' });
  const page = o.page;
  await example(h, page);
  await openExport(page);
  await add(page, 'dac:pair', 'logs').then((r) => r || add(page, null, 'logs'));
  await page.click('[data-testid=inl-xt-tab-figure]');
  const hint = await page.evaluate(() => document.querySelector('[data-testid=inl-xt-f-opt-limit]')?.closest('div')?.textContent ?? '');
  ok(/limit/i.test(hint) && (await page.locator('[data-testid=inl-xt-f-opt-half]').count()) === 1, 'K27b (BL599): Logs offers ±0.5 LSB, ±1 LSB and the limit, and says when no limit is typed', hint.slice(0, 160));
  await page.click('[data-testid=inl-ws-analyser]');
  await openSection(page, 'linearity');
  const more = page.locator('[data-testid=inl-limits-more]');
  if (!(await more.evaluate((e) => e.open).catch(() => true))) await more.locator('summary').click();
  await pickChoice(page, 'inl-set-limit-inl-form', 'ranges');
  const rows = page.locator('[data-testid=inl-set-limit-inl-rows]');
  await rows.fill('0-31 0.5\n32-63 1');
  await rows.press('Tab');
  await page.waitForTimeout(500);
  for (const [chart, name] of [['logs', 'Logs'], ['runs', 'Runs'], ['pair', 'Pair']]) {
    await page.evaluate(() => document.querySelector('[data-testid=inl-ws-analyser]')?.click());
    if (!(await chartTab(page, chart).catch(() => false))) {
      ok(false, `K27b (BL599): the example has the ${name} chart`);
      continue;
    }
    await page.waitForTimeout(400);
    await chartToTab(page, 'inl-chart-export');
    await page.click('[data-testid=inl-xt-tab-figure]');
    const set = async (k, on) => {
      const b = page.locator(`[data-testid=inl-xt-f-opt-${k}]`);
      if ((await b.isChecked()) !== on) await change(page, () => b.click());
    };
    for (const k of ['half', 'one', 'limit']) await set(k, false);
    const off = text((await saveAs(page, 'svg'))?.bytes ?? '');
    await page.click('[data-testid=inl-xt-tab-figure]');
    for (const k of ['half', 'one', 'limit']) await set(k, true);
    const st = await seen(page);
    await shot(page, OUT, `k27b-${chart}-limit.png`);
    if (chart === 'logs') {
      await change(page, () => page.click('[data-testid=inl-xt-undo]'));
      const gone = !(await page.locator('[data-testid=inl-xt-f-opt-limit]').isChecked());
      await change(page, () => page.click('[data-testid=inl-xt-redo]'));
      ok(gone && (await page.locator('[data-testid=inl-xt-f-opt-limit]').isChecked()), 'K27b (BL599): Undo takes the limit off again, Redo puts it back');
    }
    const on = text((await saveAs(page, 'svg'))?.bytes ?? '');
    const has = (s) => /±1 LSB/.test(s) && /±0\.5 LSB/.test(s) && /[Ll]imit per code range/.test(s);
    ok(st.kind.length > 0 && !/±1 LSB/.test(off) && !/per code range/.test(off) && has(on), `K27b (BL599): ${name}: the guides and the limit per code range are drawn when ticked, named as on screen`, `${st.kind}: off ${off.length}, on ${on.length} bytes`);
    if (chart === 'logs') {
      const py = await saveAs(page, 'python');
      const run = await runSaved(join(OUT, 'k27b-logs'), py);
      ok(!!py && /per code range/.test(text(py.bytes)) && run.code === 0, 'K27b (BL599): the saved Python has the limit and runs', run.err?.split('\n').slice(-3).join(' | ') ?? '');
    }
  }
  ok(o.rec.errors.length === 0, 'K27b compare: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}

/** The labels of a legend in a saved SVG as boxes, and the points of its curves (stroked paths of many points) under
 *  one: the SVG's own coordinates (the writer uses no transforms on paths or unturned texts). */
const underLegend = (page, svg, names) =>
  page.evaluate(([src, want]) => {
    const d = document.createElement('div');
    d.style.cssText = 'position:absolute;left:0;top:0;opacity:0;pointer-events:none';
    d.innerHTML = src.slice(src.indexOf('<svg'));
    document.body.appendChild(d);
    const root = d.querySelector('svg');
    const labels = [...root.querySelectorAll('text')].filter((t) => want.some((w) => t.textContent.includes(w)) && !/^\(/.test(t.textContent.trim())).map((t) => t.getBoundingClientRect());
    let under = 0;
    let points = 0;
    for (const p of root.querySelectorAll('path[stroke]')) {
      const L = p.getTotalLength?.() ?? 0;
      const n = (p.getAttribute('d')?.match(/[-\d.]+/g) ?? []).length / 2;
      if (n < 12) continue;
      const m = p.getScreenCTM();
      for (let i = 0; i <= 400; i++) {
        const q = p.getPointAtLength((L * i) / 400).matrixTransform(m);
        points++;
        if (labels.some((b) => q.x > b.left - 1 && q.x < b.right + 1 && q.y > b.top && q.y < b.bottom)) under++;
      }
    }
    d.remove();
    return { labels: labels.length, points, under };
  }, [svg, names]);

/** BL702: the legend of the pair's Drift model with P and N. */
export async function k27bDrift(browser, base, flags, h) {
  const { ok, OUT } = h;
  console.log('\n=== K27b: the legend of Drift model with P and N (BL702)');
  const o = await h.openPage(browser, base, { viewport: { width: 1440, height: 1000 }, colorScheme: 'light' });
  const page = o.page;
  await example(h, page);
  await openExport(page);
  ok(await add(page, 'dac:pair', 'model-pn'), 'K27b (BL702): Drift model with P and N added for the pair');
  for (const preset of ['default', 'publication']) {
    await page.click('[data-testid=inl-xt-tab-look]');
    if (preset !== 'default') await change(page, () => pickChoice(page, 'inl-xt-l-preset', preset));
    await waitDrawn(page);
    await page.waitForTimeout(400);
    await shot(page, OUT, `k27b-drift-pn-${preset}.png`);
    const svg = text((await saveAs(page, 'svg'))?.bytes ?? '');
    const u = await underLegend(page, svg, ['±']);
    ok(u.labels > 0 && u.points > 1000 && u.under === 0, `K27b (BL702): at ${preset} no point of a curve lies under the legend's names`, JSON.stringify(u));
  }
  ok(o.rec.errors.length === 0, 'K27b drift: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}

/** BL703: a theory figure in Black, its legend, its notes. */
export async function k27bTheory(browser, base, flags, h) {
  const { ok, OUT } = h;
  console.log('\n=== K27b: the theory\'s figures in Black, with a legend and notes (BL703)');
  const o = await h.openPage(browser, base, { viewport: { width: 1440, height: 1000 }, colorScheme: 'light' });
  const page = o.page;
  await openExport(page);
  await add(page, null, 'theory-drift');
  const own = await seen(page);
  await page.click('[data-testid=inl-xt-tab-look]');
  const redrawn = await change(page, () => pickChoice(page, 'inl-xt-l-palette', 'black'));
  const black = await seen(page);
  ok(redrawn && black.h / black.w > own.h / own.w * 1.02, 'K27b (BL703): Black gives Figure 11 a legend in room of its own under it (the page grows)', `${own.w} × ${own.h} → ${black.w} × ${black.h} pt`);
  await shot(page, OUT, 'k27b-theory-drift-black.png');
  const svg = text((await saveAs(page, 'svg'))?.bytes ?? '');
  ok(/Run 4/.test(svg) && /Drift model/.test(svg) && !/#(?:1f77b4|d55e00|0072b2|e69f00)/i.test(svg), 'K27b (BL703): its SVG names the runs and the model, with no colour left', `${svg.length} bytes`);
  // The figure's own legend: none takes it away, below brings it back in the analyser's colours too.
  await page.click('[data-testid=inl-xt-tab-figure]');
  await page.click('[data-testid=inl-xt-f-legend-own]');
  // (The switch to a legend of its own redraws too, so the page's height is what is waited for.)
  const tall = (want) => page.waitForFunction(([h, w]) => { const c = document.querySelector('[data-testid=inl-xt-canvas]'); return Number(c?.dataset.heightPt) > h === w && document.querySelector('[data-testid=inl-xt-preview]')?.dataset.state === 'drawn'; }, [(own.h + black.h) / 2, want], { timeout: 20000, polling: 50 }).catch(() => {});
  await pickChoice(page, 'inl-xt-f-legend-place', 'none');
  await tall(false);
  const none = await seen(page);
  await pickChoice(page, 'inl-xt-f-legend-place', 'below');
  await tall(true);
  const below = await seen(page);
  ok(Math.abs(none.h / none.w - own.h / own.w) < 0.01 && below.h / below.w > none.h / none.w, 'K27b (BL703): the figure\'s own legend: None takes it and its room away, Below gives them back', `${none.h}, ${below.h} pt`);
  // A note: added by its button, moved by its field, dragged with the mouse.
  await change(page, () => page.click('[data-testid=inl-xt-note-add]'));
  const n1 = await seen(page);
  const x = page.locator('[data-testid=inl-xt-note-x]').first();
  await x.fill('120');
  await change(page, () => x.press('Tab'));
  const n2 = await seen(page);
  ok(n1.notes === 1 && n2.x[0] === 120 && n2.sig !== n1.sig, 'K27b (BL703): a note is added to a theory figure and moved by its field', JSON.stringify({ x: n2.x, y: n2.y }));
  await change(page, () => pickNote(page, 0.3, 0.45));
  const n3 = await seen(page);
  ok(n3.notes === 2, 'K27b (BL703): and one is placed by a click on the drawing', JSON.stringify({ x: n3.x, y: n3.y }));
  await shot(page, OUT, 'k27b-theory-notes.png');
  const py = await saveAs(page, 'python');
  const run = await runSaved(join(OUT, 'k27b-theory'), py);
  ok(!!py && run.code === 0 && (run.skipped || run.J.texts.some((s) => /Run 4/.test(s))), 'K27b (BL703): its Python runs, with the legend\'s names', run.err?.split('\n').slice(-3).join(' | ') ?? '');
  // A figure whose marks are named beside them says it has no legend.
  await add(page, null, 'theory-carry');
  await page.click('[data-testid=inl-xt-tab-figure]');
  ok((await page.locator('[data-testid=inl-xt-th-nolegend]').count()) === 1, 'K27b (BL703): a figure with nothing to name says so in place of the legend\'s fields');
  ok(o.rec.errors.length === 0, 'K27b theory: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}
/** Arms a text note and clicks the preview at a share of its width and height. */
async function pickNote(page, fx, fy) {
  await page.click('[data-testid=inl-xt-note-place]');
  const b = await page.locator(canvas).boundingBox();
  await page.mouse.click(b.x + b.width * fx, b.y + b.height * fy);
}

/** BL593: the composed kinds and Combine these figures. */
export async function k27bCombine(browser, base, flags, h) {
  const { ok, OUT } = h;
  console.log('\n=== K27b: composed figures and "Combine these figures" (BL593)');
  const o = await h.openPage(browser, base, { viewport: { width: 1440, height: 1000 }, colorScheme: 'light' });
  const page = o.page;
  await example(h, page);
  await openExport(page);
  for (const kind of ['transfer-inl', 'runs-updown']) {
    const r = await add(page, 'dac:pair', kind);
    const s = await seen(page);
    ok(r && s.kind === kind && s.h > 0.9 * s.w * 0.8, `K27b (BL593): Add figure ▾ has ${kind} for the pair, drawn as two charts over each other`, `${s.w} × ${s.h} pt`);
    await shot(page, OUT, `k27b-${kind}.png`);
  }
  // Two more figures of the list, combined.
  await add(page, 'dac:pair', 'dnl');
  await add(page, 'dac:pair', 'noise').catch(() => {});
  const list = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-xt-row]')].map((r) => ({ kind: r.dataset.kind, name: r.querySelector('[data-testid=inl-xt-name]')?.textContent?.trim() ?? '' })));
  await page.click('[data-testid=inl-xt-combine]');
  const form = await page.evaluate(() => ({ no: [...document.querySelectorAll('[data-testid=inl-xt-combine-no]')].map((e) => e.textContent), a: document.querySelector('[data-testid=inl-xt-combine-a]')?.dataset.value, b: document.querySelector('[data-testid=inl-xt-combine-b]')?.dataset.value }));
  ok(form.no.length >= 2 && !!form.a && !!form.b && form.a !== form.b, 'K27b (BL593): Combine these figures offers two of the list, and says why a composed one cannot be a part', JSON.stringify(form));
  const before = await seen(page);
  await page.click('[data-testid=inl-xt-combine-go]');
  await settle(page, before.sig);
  const c = await seen(page);
  ok(c.kind === 'combined' && c.rows === list.length + 1 && c.h > before.h, 'K27b (BL593): the two are one new figure, the parts still in the list', JSON.stringify(c));
  await shot(page, OUT, 'k27b-combined.png');
  await page.click('[data-testid=inl-xt-tab-figure]');
  const parts = () => page.evaluate(() => document.querySelector('[data-testid=inl-xt-f-parts]')?.textContent ?? '');
  const p1 = await parts();
  await change(page, () => page.click('[data-testid=inl-xt-f-swap]'));
  const p2 = await parts();
  await change(page, () => page.click('[data-testid=inl-xt-undo]'));
  const p3 = await parts();
  ok(p1 && p1 !== p2 && p3 === p1, 'K27b (BL593): Swap puts the lower on top, and Undo puts it back', `${p1} | ${p2}`);
  const py = await saveAs(page, 'python');
  const run = await runSaved(join(OUT, 'k27b-combined'), py);
  ok(!!py && run.code === 0 && (run.skipped || run.J.axes.length >= 2), 'K27b (BL593): the combined figure\'s Python runs, with the axes of both', run.err?.split('\n').slice(-3).join(' | ') ?? '');
  const tz = text((await saveAs(page, 'tikz'))?.bytes ?? '');
  ok((tz.match(/\\begin\{axis\}/g) ?? []).length >= 2, 'K27b (BL593): and its TikZ', `${(tz.match(/\\begin\{axis\}/g) ?? []).length} axes`);
  for (let i = 0; i < 1; i++) await page.click('[data-testid=inl-xt-undo]');
  ok(o.rec.errors.length === 0, 'K27b combine: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
  // The ADC's histogram over its transitions.
  const a = await h.openPage(browser, base, { viewport: { width: 1440, height: 1000 }, colorScheme: 'light' }, '?inlFixture=adc');
  await a.page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length >= 3 && document.querySelector('[data-testid=inl-summary]')?.dataset.busy === 'false', null, { timeout: 90000 }).catch(() => {});
  await a.page.waitForTimeout(500);
  await openExport(a.page);
  await openAdd(a.page, null);
  await a.page.click('[data-testid=inl-xt-add-source]');
  const key = await a.page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-xt-add-source-list] [role=option]')].map((q) => q.dataset.value).find((v) => v?.startsWith('adc:')) ?? null);
  await a.page.keyboard.press('Escape');
  await closeAdd(a.page);
  const got = !!key && (await add(a.page, key, 'adc-hist-trans').catch(() => false));
  const s = await seen(a.page);
  ok(got && s.kind === 'adc-hist-trans', 'K27b (BL593): an ADC record offers Histogram over transitions, drawn', JSON.stringify(s));
  await shot(a.page, OUT, 'k27b-adc-hist-trans.png');
  ok(a.rec.errors.length === 0, 'K27b combine (ADC): no page error', a.rec.errors.slice(0, 3).join(' '));
  await a.context.close();
}

/** BL594: a phone, real touch input. */
export async function k27bTouch(browser, base, flags, h) {
  const { ok, OUT } = h;
  console.log('\n=== K27b: notes by touch, with a hold (BL594)');
  const o = await h.openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: 'light' });
  const page = o.page;
  await page.evaluate(() => document.querySelector('[data-testid=inl-start-example]')?.click());
  await h.waitSummary(page, { logs: 2, chip: false });
  await openExport(page);
  await add(page, 'dac:log:A', 'inl');
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
  const click = (id) => page.evaluate((q) => document.querySelector(`[data-testid=${q}]`)?.click(), id);
  await click('inl-xt-tab-figure');
  // The scroll offset of everything that scrolls around the preview.
  const scrolled = () => page.evaluate(() => { let y = window.scrollY; for (let e = document.querySelector('[data-testid=inl-xt-canvas]')?.parentElement; e; e = e.parentElement) if (e !== document.scrollingElement) y += e.scrollTop; return y; });
  const mid = async (fx, fy) => {
    await page.evaluate(() => document.querySelector('[data-testid=inl-xt-canvas]')?.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(250);
    const b = await page.locator(canvas).boundingBox();
    return { x: b.x + b.width * fx, y: b.y + b.height * fy, b };
  };
  const swipe = async (p, dy) => {
    await touch('touchStart', p);
    for (let i = 1; i <= 10; i++) {
      await touch('touchMove', { x: p.x, y: p.y + (dy * i) / 10 });
      await page.waitForTimeout(16);
    }
    await touch('touchEnd');
    await page.waitForTimeout(500);
  };
  const hold = async (p, move) => {
    await touch('touchStart', p);
    await page.waitForTimeout(650);
    const held = (await seen(page)).held;
    const y0 = await scrolled();
    if (move) for (let i = 1; i <= 10; i++) {
      await touch('touchMove', { x: p.x + (move.x * i) / 10, y: p.y + (move.y * i) / 10 });
      await page.waitForTimeout(16);
    }
    await touch('touchEnd');
    await page.waitForTimeout(500);
    return { held, scroll: (await scrolled()) - y0 };
  };
  // A swipe while a note waits to be placed scrolls and places nothing.
  await click('inl-xt-note-place');
  let p = await mid(0.45, 0.5);
  const y0 = await scrolled();
  await swipe(p, -150);
  let s = await seen(page);
  const y1 = await scrolled();
  ok(Math.abs(y1 - y0) > 60 && s.notes === 0 && s.placing === 'textbox', 'K27b (BL594): while placing, a swipe over the preview scrolls the page and places nothing', `scrolled ${(y1 - y0).toFixed(0)} px, ${s.notes} notes, placing "${s.placing}"`);
  // A hold places it.
  p = await mid(0.45, 0.5);
  const h1 = await hold(p);
  s = await seen(page);
  ok(s.notes === 1 && s.placing === '' && h1.held === 'place', 'K27b (BL594): a hold places the note under the finger', JSON.stringify({ notes: s.notes, held: h1.held, x: s.x, y: s.y }));
  const at = { x: s.x[0], y: s.y[0] };
  // A swipe that starts on the note scrolls, and the note stays.
  p = await mid(0.45, 0.5);
  const y2 = await scrolled();
  await swipe(p, -150);
  const y3 = await scrolled();
  s = await seen(page);
  ok(Math.abs(y3 - y2) > 60 && s.x[0] === at.x && s.y[0] === at.y, 'K27b (BL594): a swipe that starts on the note scrolls the page and leaves the note', `scrolled ${(y3 - y2).toFixed(0)} px`);
  // A hold and a move drags it, and the page stays.
  p = await mid(0.45, 0.5);
  const h2 = await hold(p, { x: 50, y: 40 });
  s = await seen(page);
  ok(h2.held === 'drag' && Math.abs(h2.scroll) < 1 && s.x[0] > at.x && s.y[0] < at.y && /move/i.test(s.undo), 'K27b (BL594): a hold and a move drags the note, its fields follow, the page does not scroll', JSON.stringify({ held: h2.held, scroll: h2.scroll, from: at, to: { x: s.x[0], y: s.y[0] }, undo: s.undo }));
  await page.screenshot({ path: join(OUT, 'k27b-touch-390.png') });
  await click('inl-xt-undo');
  await page.waitForTimeout(500);
  s = await seen(page);
  ok(s.x[0] === at.x && s.y[0] === at.y, 'K27b (BL594): one Undo puts it back');
  // The fields still work, and a tap places an arrow.
  const x = page.locator('[data-testid=inl-xt-note-x]').first();
  await x.fill('10');
  await x.press('Tab');
  await page.waitForTimeout(400);
  await click('inl-xt-note-place-arrow');
  p = await mid(0.6, 0.35);
  await page.touchscreen.tap(p.x, p.y);
  await page.waitForTimeout(600);
  s = await seen(page);
  ok(s.x[0] === 10 && s.notes === 2, 'K27b (BL594): the field still moves the note, and a tap still places one', JSON.stringify({ x: s.x, notes: s.notes }));
  ok(o.rec.errors.length === 0, 'K27b touch: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}

/** ui.mjs' one call: each check in the area it belongs to, all of them in `k27b`. */
export async function k27bAreas(browser, base, flags, h, want, alone) {
  for (const [a, f] of [['compare', k27bCompare], ['drift', k27bDrift], ['theoryfig', k27bTheory], ['exporttab', k27bCombine], ['exporttab', k27bTouch]]) if (alone || want(a)) await f(browser, base, flags, h);
}
