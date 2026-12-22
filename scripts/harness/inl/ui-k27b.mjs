// K27b (docs/inl-dnl/backlog-sweep.md; BL599, BL702), the Export tab's items on the real page:
// - compare (`k27bCompare`, BL599): with a limit per code range typed, Logs' figure offers ±0.5 and ±1 LSB and the
//   limit; each is in the saved SVG, the limit named as the Analyser names it; Python has it too; Undo takes it off.
// - drift (`k27bDrift`, BL702): the legend of "Drift model with P and N" covers no curve in the saved SVG, at the
//   Default page and at IEEE one column.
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

/** ui.mjs' one call: each check in the area it belongs to, all of them in `k27b`. */
export async function k27bAreas(browser, base, flags, h, want, alone) {
  for (const [a, f] of [['compare', k27bCompare], ['drift', k27bDrift]]) if (alone || want(a)) await f(browser, base, flags, h);
}
