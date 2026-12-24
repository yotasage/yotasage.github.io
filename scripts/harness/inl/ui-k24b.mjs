// K24b (docs/inl-dnl/notes-K24b.md; BL292's page part, BL293, BL295, BL296, BL297), on the page, run by area `drift`:
// - `change` (BL292): "Change per run" in the Inspector's Drift model section. On the linked-logs fixture D "Automatic"
//   says none is needed and the chart keeps its two panels; "Always" gives the third panel, its readout, one undo entry
//   each, the session file and the link. On the owner's A0 "Automatic" finds bit 5 by 0.86 mV and the offset by 0.80 mV.
// - the linked logs (BL293, BL295, BL296, BL297): ui-k24b-links.mjs.
// Saves k24b-*.png (≤ 1 000 px wide).
import { chartTab } from './ui-strip.mjs';
import { openSection, pickChoice, showLogs } from './ui-insp.mjs';
import { grab, grabFigure, SESSION, text } from './ui-exports.mjs';

export const RAW = /\binl\.[a-zA-Z]+\.[a-zA-Z.]+/;

export async function until(page, f, pred = (v) => !!v, ms = 20000) {
  const t0 = Date.now();
  let v = null;
  while (Date.now() - t0 < ms) {
    v = await f().catch(() => null);
    if (v !== null && pred(v)) return v;
    await page.waitForTimeout(80);
  }
  return null;
}
export const idle = async (page) => {
  await page.waitForTimeout(150);
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy === 'false', null, { timeout: 60000, polling: 60 }).catch(() => {});
};
export const guarded = (name, f) => (browser, base, flags, h) => f(browser, base, flags, h).catch((e) => h.ok(false, `K24b ${name} ran to its end`, String(e?.stack ?? e).slice(0, 600)));
export const selectLog = (page, name) => page.evaluate((name) => document.querySelector(`[data-testid=inl-log][data-name="${name}"]`)?.querySelector('[data-testid=inl-log-name]')?.click(), name);
export const logId = (page, name) => page.evaluate((name) => document.querySelector(`[data-testid=inl-log][data-name="${name}"]`)?.dataset.logId ?? null, name);
export async function choose(page, id, value) {
  await page.locator(`[data-testid=inl-set-${id}]`).scrollIntoViewIfNeeded();
  await pickChoice(page, `inl-set-${id}`, value);
  await idle(page);
}
export const textOf = (page, id) => page.evaluate((id) => document.querySelector(`[data-testid=${id}]`)?.textContent ?? '', id);
export const fixture = async (h, browser, base, options = {}, hash = '', query = '?inlFixture=drift') => {
  const o = await h.openPage(browser, base, { viewport: { width: 1440, height: 1100 }, ...options }, query + hash);
  await o.page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length >= 5, null, { timeout: 30000 });
  await idle(o.page);
  return o;
};
const undoTitle = (page) => page.evaluate(() => document.querySelector('[data-testid=inl-undo]')?.getAttribute('title') ?? '');
export const undo = async (page) => {
  await page.click('[data-testid=inl-undo]');
  await idle(page);
};

const chart = (page) => page.evaluate(() => {
  const e = document.querySelector('[data-testid=inl-chart]');
  return e ? { ...e.dataset, note: document.querySelector('[data-testid=inl-charts-note]')?.textContent ?? document.querySelector('[data-testid=inl-charts]')?.textContent ?? '' } : null;
});

/** BL292. */
export const k24bChange = guarded('Change per run', async (browser, base, flags, h) => {
  const { ok, OUT, join, ownerDir, existsSync, readFileSync } = h;
  console.log('\n=== K24b: the change per run in the drift model (BL292)');
  const o = await fixture(h, browser, base);
  const page = o.page;
  await selectLog(page, 'D');
  await openSection(page, 'linearity');
  await choose(page, 'combine', 'drift');
  await chartTab(page, 'model');
  const c0 = await until(page, () => chart(page), (c) => c.kind === 'model' && +c.marks > 0);
  await openSection(page, 'drift');
  const u0 = await undoTitle(page);
  const label = await textOf(page, 'inl-set-drift-runChange');
  // K31: automatic by default, and none needed here.
  ok(c0?.changes === '0' && /Automatic/.test(label) && /none needed/.test(await textOf(page, 'inl-drift-facts')), 'BL292, K31: automatic by default: none needed, two panels', `${label}; changes ${c0?.changes}`);
  const models = await textOf(page, 'inl-drift-models');
  ok(/o 2, g 1: [\d.]+ (µV|mV)( |\.|$)/.test(models) && !/V²/.test(models), 'the best models are listed by the size of their leave-one-out error in volts', models);

  await choose(page, 'drift-runChange', 'none');
  const f1 = await until(page, () => textOf(page, 'inl-drift-facts'), (v) => v && !/none needed/.test(v));
  const c1 = await chart(page);
  ok(!!f1 && c1.changes === '0' && c1.od === '2' && c1.gd === '1' && /Change per run/.test(await undoTitle(page)), 'BL292, K31: None: no fact about it, the same model, one undo entry', `${await undoTitle(page)}; o ${c1.od}, g ${c1.gd}`);

  await choose(page, 'drift-runChange', 'bits');
  const c2 = await until(page, () => chart(page), (c) => +c.changes > 0);
  ok(!!c2 && c2.changes === '24', 'BL292: Always: a third panel with a dot per run for the offset and each of the 5 bits (4 runs)', c2 && `${c2.changes} dots`);
  const box = await page.locator('[data-testid=inl-chart]').boundingBox();
  await page.mouse.move(box.x + 58 + (box.width - 70) * (5.5 / 6), box.y + box.height - 45);
  const read = await until(page, () => page.evaluate(() => { const e = document.querySelector('[data-testid=inl-chart-hover]'); return e?.dataset.change ? { t: e.textContent, v: e.dataset.change.split(' ').map(Number) } : null; }));
  ok(!!read && read.v.length === 4 && Math.abs(read.v.reduce((a, b) => a + b, 0)) < 1e-15 && /^bit 4 · run 1: .*± .*run 4:/.test(read.t), 'BL292: the readout over bit 4 names each run\'s change with its interval; they sum to 0', read?.t);
  await page.mouse.move(5, 5);
  await page.locator('[data-testid=inl-charts]').screenshot({ path: join(OUT, 'k24b-change-fixture.png') });
  const ses = await grab(page, SESSION);
  ok(JSON.parse(text(ses)).edit?.stages?.drift?.runChange === 'bits' || /"runChange":\s*"bits"/.test(text(ses)), 'BL292: the session file holds the setting');
  await page.click('[data-testid=inl-file-menu]');
  await page.click('[data-testid=inl-menu-link]');
  const link = await until(page, () => page.evaluate(() => document.querySelector('[data-testid=inl-export-msg]')?.dataset.link ?? null));
  await undo(page);
  await undo(page);
  const c3 = await until(page, () => chart(page), (c) => c.changes === '0');
  ok(!!c3 && (await undoTitle(page)) === u0, 'BL292: two Undos take both choices back', await undoTitle(page));
  ok(!RAW.test(await textOf(page, 'inl-insp-drift')), 'BL292: no word is missing');
  ok(o.rec.errors.length === 0, 'BL292: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();

  const back = async (what, q) => {
    await selectLog(q.page, 'D');
    await openSection(q.page, 'drift');
    const v = await until(q.page, () => textOf(q.page, 'inl-set-drift-runChange'), (s) => /Always/.test(s));
    ok(!!v && q.rec.errors.length === 0, `BL292: ${what} brings Always back`, v ?? (await textOf(q.page, 'inl-set-drift-runChange')));
    await q.context.close();
  };
  const b1 = await fixture(h, browser, base);
  await b1.page.setInputFiles('[data-testid=inl-session-input]', { name: ses.name, mimeType: 'application/json', buffer: ses.bytes });
  await b1.page.waitForTimeout(600);
  await back('the session file', b1);
  if (link) await back('the link', await fixture(h, browser, base, {}, '#' + link.split('#')[1]));
  else ok(false, 'BL292: the settings link was copied');

  // Phone width: the three panels, no sideways overflow.
  const ph = await fixture(h, browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, link ? '#' + link.split('#')[1] : '');
  await chartTab(ph.page, 'model').catch(() => {});
  const cp = await until(ph.page, () => chart(ph.page), (c) => +c.changes > 0);
  const w = await h.noOverflow(ph.page);
  ok(!!cp && w.sw <= w.w && w.bw <= w.w, 'BL292: phone 390×844: the third panel is drawn without sideways overflow', JSON.stringify(w));
  await ph.page.locator('[data-testid=inl-chart]').screenshot({ path: join(OUT, 'k24b-change-phone.png') }).catch(() => {});
  await ph.context.close();

  const a0 = join(ownerDir, 'A0.CSV');
  if (!existsSync(a0)) return console.log(`NOTE A0.CSV not found at ${ownerDir}: the owner's check is skipped`);
  const w0 = await h.openPage(browser, base, { viewport: { width: 1440, height: 1100 } });
  await h.dropFiles(w0.page, [{ name: 'A0.CSV', b64: readFileSync(a0).toString('base64') }]);
  await h.waitSummary(w0.page, { logs: 1 });
  await selectLog(w0.page, 'A');
  await openSection(w0.page, 'linearity');
  await choose(w0.page, 'combine', 'drift');
  await chartTab(w0.page, 'model');
  await openSection(w0.page, 'drift');
  await choose(w0.page, 'drift-runChange', 'none');
  const try0 = await until(w0.page, () => textOf(w0.page, 'inl-drift-remains'), (v) => /Try Change per run/.test(v));
  ok(!!try0, 'BL292 owner A: with the setting off, the honest line points to it');
  await choose(w0.page, 'drift-runChange', 'auto');
  const fa = await until(w0.page, () => textOf(w0.page, 'inl-drift-facts'), (v) => /bit 5/.test(v));
  const ca = await until(w0.page, () => chart(w0.page), (c) => +c.changes > 0);
  ok(/bit 5 by \+?0?\.?8[56]\d? ?(mV|µV)|bit 5 by \+?0\.8[56]\d? mV/.test(fa ?? '') && /offset by \+?(0\.80\d? mV|80\d µV|79\d µV)/.test(fa ?? ''), 'BL292 owner A: Automatic finds bit 5 by 0.86 mV and the offset by 0.80 mV, as the study', fa);
  ok(!!ca && ca.od === '0' && ca.gd === '0' && +ca.spreadAfter < 20e-6 && !(await textOf(w0.page, 'inl-drift-remains')), 'BL292 owner A: no drift over time beside it, the runs 17 µV apart, and the line about what remains is gone', ca && `o ${ca.od}, g ${ca.gd}, ${(+ca.spreadAfter * 1e6).toFixed(1)} µV`);
  const fig = await grabFigure(w0.page, 'inl-chart-export', 'svg');
  ok(/Change per run/.test(text(fig)), 'BL292 owner A: the exported SVG has the third panel', fig.name);
  await w0.page.locator('[data-testid=inl-charts]').screenshot({ path: join(OUT, 'k24b-change-owner.png') });
  await w0.page.locator('[data-testid=inl-insp-drift]').screenshot({ path: join(OUT, 'k24b-change-inspector.png') });
  ok(w0.rec.errors.length === 0, 'BL292 owner: no page error', w0.rec.errors.slice(0, 3).join(' '));
  await w0.context.close();
});

export async function areaK24b(browser, base, flags, h) {
  await k24bChange(browser, base, flags, h);
  const { k24bUnits, k24bClocks, k24bCodes } = await import('./ui-k24b-links.mjs');
  await k24bUnits(browser, base, flags, h);
  await k24bClocks(browser, base, flags, h);
  await k24bCodes(browser, base, flags, h);
}
