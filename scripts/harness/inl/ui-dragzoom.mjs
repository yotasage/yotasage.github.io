// P4 (D51): drag zoom, called by area plotview (ui-plotview.mjs) on Transfer, INL, DNL, the DNL histogram, a More ▾
// chart, the ADC charts and the Sweep. On each frame chart: in Select a plain left drag and a right drag zoom exactly
// to the box (`data-view-panels` against the px dragged, 1 px), a right drag from the x-axis strip changes x only and
// from the y-axis strip y only, an Alt right drag zooms out (the old domain lands on the box), a left drag on the
// x-axis strip pans x, each one history entry (B returns to the view before). On Transfer a drag across its two panels
// changes x only. Where the chart picks a code, a click (with a 3 px wobble) still picks it and changes no view. On INL
// the legend drag and a note drag still move them and zoom nothing. On the Sweep a plain drag still sets the range and
// a right drag zooms time only. On a phone (390 × 844) one finger in Select neither zooms nor pans; two fingers do.
import { dom, fitted, GAP, mainOf, panel, panelsOf, pxOf, ready, until } from './ui-plotview.mjs';
import { legendOf } from './ui-plotlooks.mjs';

const CHART = '[data-testid=inl-chart]';
const SWEEP = '[data-testid=inl-overview-canvas]';
const same = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b), 1e-300);
const sameX = (a, b) => !!a && !!b && same(a.x0, b.x0) && same(a.x1, b.x1);
const sameY = (a, b) => !!a && !!b && same(a.y0, b.y0) && same(a.y1, b.y1);

/** A mouse drag in local px of the box (`S.rect`), with the button and Alt held as asked. */
async function dragLocal(page, S, from, to, { button = 'left', alt = false, steps = 6 } = {}) {
  await page.waitForTimeout(GAP);
  await page.mouse.move(S.rect.x + from.x, S.rect.y + from.y);
  if (alt) await page.keyboard.down('Alt');
  await page.mouse.down({ button });
  for (let i = 1; i <= steps; i++) await page.mouse.move(S.rect.x + from.x + ((to.x - from.x) * i) / steps, S.rect.y + from.y + ((to.y - from.y) * i) / steps);
  await page.mouse.up({ button });
  if (alt) await page.keyboard.up('Alt');
}

/** The view keys act on the chart shown; B steps back one entry. True when the panels are `sig` again. */
async function back(page, sel, sig) {
  await page.keyboard.press('b');
  return !!(await until(page, sel, sig, true));
}

/** Errors in px of the drawn domains of `z` against a box on the panel `q` as it was. */
const errX = (q, z, x0, x1) => Math.max(Math.abs(pxOf(q, z.x0, 'x') - Math.min(x0, x1)), Math.abs(pxOf(q, z.x1, 'x') - Math.max(x0, x1)));
const errY = (q, z, y0, y1) => Math.max(Math.abs(pxOf(q, z.y1, 'y') - Math.min(y0, y1)), Math.abs(pxOf(q, z.y0, 'y') - Math.max(y0, y1)));

/** Every frame chart's drag zoom checks (see the file's comment); `pick` true where a click picks a code. */
export async function checkDrag(h, page, sel, label, { pick = false } = {}) {
  const { ok } = h;
  const A = await fitted(page, sel);
  if (!A) {
    ok(false, `${label}: drag zoom, the chart is drawn`);
    return;
  }
  const q = mainOf(A);
  const id = q.id;
  const yFixed = id === 'map';
  const bx = [q.x + q.w * 0.25, q.x + q.w * 0.6];
  const by = [q.y + q.h * 0.2, q.y + q.h * 0.7];
  for (const button of ['left', 'right']) {
    await dragLocal(page, A, { x: bx[0], y: by[0] }, { x: bx[1], y: by[1] }, { button });
    const Z = await until(page, sel, A.sig);
    const z = panel(Z, id);
    const ex = z ? errX(q, z, bx[0], bx[1]) : NaN;
    const ey = z ? errY(q, z, by[0], by[1]) : NaN;
    const box = await page.locator('[data-testid=inl-zoom-box]').count();
    const b = Z ? await back(page, sel, A.sig) : false;
    ok(z && ex <= 1 && (yFixed || ey <= 1) && box === 0 && b, `${label}: a ${button} drag in Select zooms to the box (X within ${ex.toFixed(2)} px, Y within ${ey.toFixed(2)} px), one history entry (B returns)`, dom(z));
  }
  // From the x-axis strip (under the lowest panel stacked with this one): x only; from the y-axis strip: y only.
  const low = A.panels.filter((p) => p.id !== 'map' && Math.abs(p.x - q.x) < 1 && Math.abs(p.w - q.w) < 1).reduce((a, p) => (p.y + p.h > a.y + a.h ? p : a), q);
  const stripY = low.y + low.h + 12;
  await dragLocal(page, A, { x: bx[0], y: stripY }, { x: bx[1], y: by[0] }, { button: 'right' });
  let Z = await until(page, sel, A.sig);
  let z = panel(Z, id);
  let ex = z ? errX(q, z, bx[0], bx[1]) : NaN;
  let b = Z ? await back(page, sel, A.sig) : false;
  ok(z && ex <= 1 && sameY(q, z) && b, `${label}: a right drag from the x-axis strip zooms x only (X within ${ex.toFixed(2)} px, Y as it was)`, dom(z));
  const stripX = Math.max(2, q.x - Math.min(14, q.x / 2));
  if (!yFixed) {
    await dragLocal(page, A, { x: stripX, y: by[0] }, { x: bx[1], y: by[1] }, { button: 'right' });
    Z = await until(page, sel, A.sig);
    z = panel(Z, id);
    const ey = z ? errY(q, z, by[0], by[1]) : NaN;
    b = Z ? await back(page, sel, A.sig) : false;
    ok(z && ey <= 1 && sameX(q, z) && b, `${label}: a right drag from the y-axis strip zooms y only (Y within ${ey.toFixed(2)} px, X as it was)`, dom(z));
  }
  // Alt: out, the domain shown lands on the box.
  await dragLocal(page, A, { x: bx[0], y: by[0] }, { x: bx[1], y: by[1] }, { button: 'right', alt: true });
  Z = await until(page, sel, A.sig);
  z = panel(Z, id);
  const ox = z ? Math.max(Math.abs(pxOf(z, q.x0, 'x') - bx[0]), Math.abs(pxOf(z, q.x1, 'x') - bx[1])) : NaN;
  const oy = z ? Math.max(Math.abs(pxOf(z, q.y1, 'y') - by[0]), Math.abs(pxOf(z, q.y0, 'y') - by[1])) : NaN;
  b = Z ? await back(page, sel, A.sig) : false;
  ok(z && ox <= 1 && (yFixed || oy <= 1) && b, `${label}: Alt with a right drag zooms out (the view before lands on the box: X ${ox.toFixed(2)} px, Y ${oy.toFixed(2)} px)`, dom(z));
  // A left drag on the x-axis strip in Select pans x by the drag.
  await dragLocal(page, A, { x: q.x + q.w * 0.3, y: stripY }, { x: q.x + q.w * 0.3 + 60, y: stripY });
  Z = await until(page, sel, A.sig);
  z = panel(Z, id);
  const px = z ? Math.abs(pxOf(z, q.x0, 'x') - (q.x + 60)) : NaN;
  b = Z ? await back(page, sel, A.sig) : false;
  ok(z && px <= 1 && sameY(q, z) && b, `${label}: a drag on the x-axis strip pans x by the drag (${px.toFixed(2)} px off), y as it was`, dom(z));

  // Transfer: a drag across its two panels zooms x only.
  const other = A.panels.find((p) => p.id !== id && p.id !== 'map' && Math.abs(p.x - q.x) < 1 && Math.abs(p.w - q.w) < 1 && p.y > q.y + q.h);
  if (other) {
    await dragLocal(page, A, { x: bx[0], y: q.y + q.h * 0.5 }, { x: bx[1], y: other.y + other.h * 0.5 }, { button: 'right' });
    Z = await until(page, sel, A.sig);
    z = panel(Z, id);
    const zo = panel(Z, other.id);
    ex = z ? errX(q, z, bx[0], bx[1]) : NaN;
    b = Z ? await back(page, sel, A.sig) : false;
    ok(z && zo && ex <= 1 && sameX(z, zo) && sameY(q, z) && sameY(other, zo) && b, `${label}: a right drag across its two panels zooms x only, on both (X within ${ex.toFixed(2)} px)`, `${dom(z)}; ${dom(zo)}`);
  }

  if (pick) {
    // A click (a 3 px wobble, under the drag threshold) still picks its code and changes no view.
    const picks = [];
    // On a histogram most bins can be empty (a click there picks nothing new): ten places; two codes picked at least.
    const fs = /hist/.test(label) ? [0.05, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95] : [0.3, 0.7];
    for (const f of fs) {
      await page.waitForTimeout(GAP);
      const x = A.rect.x + q.x + q.w * f;
      const y = A.rect.y + q.y + q.h * 0.5;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 3, y + 1);
      await page.mouse.up();
      await page.waitForTimeout(200);
      picks.push(await page.locator(sel).getAttribute('data-pick'));
    }
    const S = await panelsOf(page, sel);
    ok(picks.every((p) => p !== null && p !== '') && new Set(picks).size >= 2 && S?.sig === A.sig, `${label}: a click still picks its code and zooms nothing`, `picks ${picks.join(', ')}`);
  }
}

/** On INL: the legend drag and a note drag still move them, and zoom nothing. */
export async function checkPresses(h, page) {
  const { ok } = h;
  const A = await fitted(page, CHART);
  const g = await legendOf(page, CHART);
  if (!A || !g) {
    ok(false, 'example INL: the legend is drawn for the drag check');
    return;
  }
  const L0 = g.L;
  const from = { x: g.rect.x + L0.x + L0.w - 4, y: g.rect.y + L0.y + 3 };
  const dx = L0.corner?.[1] === 'l' ? 90 : -90;
  const dy = L0.corner?.[0] === 't' ? 40 : -40;
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(from.x + (dx * i) / 6, from.y + (dy * i) / 6);
  await page.mouse.up();
  await page.waitForTimeout(300);
  const g2 = await legendOf(page, CHART);
  const moved = g2 ? Math.hypot(g2.L.x - L0.x, g2.L.y - L0.y) : 0;
  const S = await panelsOf(page, CHART);
  ok(moved > 20 && S?.sig === A.sig, 'example INL: in Select a legend drag still moves the legend and zooms nothing', `moved ${moved.toFixed(1)} px, view ${S?.sig === A.sig ? 'as it was' : 'changed'}`);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(200);

  // A text note placed with T, then dragged in Select.
  const notes = () => page.evaluate(() => JSON.parse(document.querySelector('[data-testid=inl-chart]')?.dataset.notes || 'null'));
  const q = mainOf(A);
  await page.keyboard.press('t');
  await page.waitForFunction((s) => document.querySelector(s)?.dataset.notes !== undefined, CHART, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(200);
  await page.mouse.click(A.rect.x + q.x + q.w * 0.3, A.rect.y + q.y + q.h * 0.35);
  const input = page.locator('[data-testid=inl-ann-input]');
  const wrote = await input.waitFor({ timeout: 5000 }).then(() => true, () => false);
  if (wrote) {
    await input.fill('P4');
    await input.press('Enter');
  }
  let N = null;
  const t0 = Date.now();
  while (Date.now() - t0 < 5000) {
    N = await notes();
    if (N?.boxes?.some((b) => b.kind === 'textbox')) break;
    await page.waitForTimeout(60);
  }
  const tb = N?.boxes?.find((b) => b.kind === 'textbox');
  if (!tb) {
    ok(false, 'example INL: a text note is placed for the drag check', `editor ${wrote}`);
    return;
  }
  const S0 = await panelsOf(page, CHART);
  const c = { x: A.rect.x + tb.rect.x + tb.rect.w / 2, y: A.rect.y + tb.rect.y + tb.rect.h / 2 };
  await page.waitForTimeout(GAP);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(c.x + (40 * i) / 6, c.y + (24 * i) / 6);
  await page.mouse.up();
  let r = null;
  const t1 = Date.now();
  while (Date.now() - t1 < 5000) {
    r = (await notes())?.boxes?.find((b) => b.id === tb.id)?.rect ?? null;
    if (r && Math.abs(r.x - tb.rect.x - 40) < 2 && Math.abs(r.y - tb.rect.y - 24) < 2) break;
    await page.waitForTimeout(60);
  }
  const S1 = await panelsOf(page, CHART);
  ok(!!r && Math.abs(r.x - tb.rect.x - 40) < 2 && Math.abs(r.y - tb.rect.y - 24) < 2 && S1?.sig === S0?.sig, 'example INL: in Select a note drag still moves the note by the drag and zooms nothing', r ? `moved ${(r.x - tb.rect.x).toFixed(1)}, ${(r.y - tb.rect.y).toFixed(1)} px` : 'not found');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(200);
}

/** The Sweep: a right drag zooms time only (the lanes' y as they were); its plain drag is checked by sweepRange. */
export async function sweepDrag(h, page) {
  const { ok } = h;
  // K16 (BL254): a zoomed Sweep fits its lanes' value axes by default; off here, so "the lanes' y as they were" checks
  // that the right drag sets no y view of its own.
  await fitValues(page, false);
  const A = await fitted(page, SWEEP);
  if (!A) {
    ok(false, 'example Sweep: drag zoom, the Sweep is drawn');
    return;
  }
  const q = A.panels[0];
  const last = A.panels[A.panels.length - 1];
  const x0 = q.x + q.w * 0.3;
  const x1 = q.x + q.w * 0.55;
  await dragLocal(page, A, { x: x0, y: q.y + q.h * 0.3 }, { x: x1, y: last.y + last.h * 0.6 }, { button: 'right' });
  const Z = await until(page, SWEEP, A.sig);
  // The first drag zoom of the visit says how drag zoom works (2 s; waited out so the next wheel check sees its own).
  const hint = await page.waitForSelector('[data-testid=inl-view-hint][data-kind=drag]', { timeout: 2000 }).then((e) => e.textContent(), () => null);
  ok(!!hint && /right-drag/.test(hint), 'example: the first drag zoom of the visit shows the drag hint on the status line', hint ?? 'not shown');
  await page.waitForSelector('[data-testid=inl-view-hint]', { state: 'detached', timeout: 4000 }).catch(() => {});
  const ex = Z ? Math.max(...A.panels.map((p) => errX(p, panel(Z, p.id), x0, x1))) : NaN;
  const ys = Z ? A.panels.every((p) => sameY(p, panel(Z, p.id))) : false;
  const b = Z ? await back(page, SWEEP, A.sig) : false;
  ok(Z && ex <= 1 && ys && b, `example Sweep: a right drag zooms the time axis to the span dragged (within ${ex.toFixed(2)} px on every lane), the lanes' y as they were, B returns`, Z ? dom(panel(Z, q.id)) : 'no zoom');
  await fitValues(page, true);
}

/** K16: the Sweep's Show ▾ "Values fitted to the view" set on or off. */
async function fitValues(page, on) {
  await page.click('[data-testid=inl-chart-show]').catch(() => {});
  const box = page.locator('[data-testid=inl-ov-fit-values]');
  if (await box.isVisible().catch(() => false)) await (on ? box.check() : box.uncheck());
  await page.keyboard.press('Escape');
}

/** A phone: one finger in Select neither zooms nor pans; two fingers pan (CDP touch events). */
export async function phoneTouch(h, browser, base) {
  const { ok, openPage, waitSummary } = h;
  const o = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = o.page;
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2, chip: false });
  const tab = page.locator('[data-testid=inl-chart-tab-inl]');
  if (await tab.isVisible().catch(() => false)) await tab.click();
  await page.locator(CHART).scrollIntoViewIfNeeded();
  const A = await ready(page, CHART);
  if (!A) {
    ok(false, 'phone: a chart is drawn');
    await o.context.close();
    return;
  }
  const S = await panelsOf(page, CHART);
  const q = mainOf(S);
  console.log(`phone: the chart shown is ${await page.locator(CHART).getAttribute('data-kind')}`);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p.x, y: p.y, id: i + 1 })) });
  const cx = S.rect.x + q.x + q.w * 0.3;
  const cy = S.rect.y + q.y + q.h * 0.5;
  await touch('touchStart', [{ x: cx, y: cy }]);
  for (let i = 1; i <= 6; i++) await touch('touchMove', [{ x: cx + i * 15, y: cy + i * 3 }]);
  await touch('touchEnd', []);
  await page.waitForTimeout(400);
  const S1 = await panelsOf(page, CHART);
  const box = await page.locator('[data-testid=inl-zoom-box]').count();
  ok(S1 && sameX(q, panel(S1, q.id)) && sameY(q, panel(S1, q.id)) && box === 0, 'phone 390 × 844: one finger dragged in Select neither zooms nor pans', dom(panel(S1, q.id)));
  const S2 = await panelsOf(page, CHART);
  const q2 = panel(S2, q.id);
  const bx = S2.rect.x + q2.x + q2.w * 0.3;
  const by = S2.rect.y + q2.y + q2.h * 0.5;
  await page.waitForTimeout(GAP);
  await touch('touchStart', [{ x: bx, y: by }, { x: bx + 60, y: by }]);
  for (let i = 1; i <= 6; i++) await touch('touchMove', [{ x: bx + i * 8, y: by }, { x: bx + 60 + i * 8, y: by }]);
  await touch('touchEnd', []);
  const S3 = await until(page, CHART, S2.sig);
  const z = panel(S3, q.id);
  const moved = z ? pxOf(z, q2.x0, 'x') - q2.x : NaN;
  ok(z && Math.abs(moved - 48) <= 2, `phone 390 × 844: two fingers pan (the data follow by ${moved.toFixed(1)} px of 48)`, dom(z));
  ok(o.rec.errors.length === 0, 'phone: no page error', o.rec.errors.slice(0, 3).join(' '));
  await cdp.detach().catch(() => {});
  await o.context.close();
}
