// Area `zoom`, part two (U8b, D41 = the INL & DNL analyser's D51, the plotter's drag zoom; notes-U8b.md): on the
// arrival example at 1440×900 with the Pointer tool, a right drag from the plot area gives the box's X and Y limits
// within a pixel (and the drag hint once, for about 2 s), from the X axis strip X only, from the Y axis strip Y only, on
// Integrated noise from the right Y strip Y only; a box with a side under 5 px keeps that axis; Alt held on the release
// zooms out (the view lands in the box); a plain left drag box-zooms in Pointer; a press that moves under 5 px on a
// pinned marker selects it with no view change and no zoom-history entry; a middle drag pans (its press prevented: no
// autoscroll); a left drag on the X strip pans X only (Pointer) and on the Y strip with the Pan tool Y only; each box is
// one zoom-history entry (B, Shift+B); the context menu is kept off over the plot area and the strips and once after a
// right drag released off the canvas, the browser's elsewhere; V, H and Z pick the tools (and the buttons name them).
import { check, closeArea, openArea, plot, waitFor } from './ui-lib.mjs';
import { fmt, pageX, pageY, settled, state, steady, xAt, yAt } from './ui-zoom.mjs';

const A = 'zoom';
const CANVAS = '[data-testid=fft-plot] canvas';
const ySpan = (s) => s.y[1] - s.y[0];
/** One pixel of each axis on `s`. */
const px1 = (s) => ({ x: (s.x[1] - s.x[0]) / s.area.w, y: ySpan(s) / s.area.h });
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const sameX = (a, b) => a.x.join() === b.x.join();
const sameY = (a, b) => a.y.join() === b.y.join();

/** A drag with `button` from `p0` to `p1` (page px), `alt` held on the release. */
async function dragWith(page, button, p0, p1, { alt = false, steps = 6 } = {}) {
  await page.mouse.move(p0[0], p0[1]);
  await page.mouse.down({ button });
  await page.mouse.move((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, { steps });
  await page.mouse.move(p1[0], p1[1], { steps });
  if (alt) await page.keyboard.down('Alt');
  await page.mouse.up({ button });
  if (alt) await page.keyboard.up('Alt');
}

/** The hint's state: shown, which line, its visible text. */
const hintNow = (page) => page.evaluate(() => {
  const el = document.querySelector('[data-testid=fft-wheel-hint]');
  return { shown: !!el && !el.hidden, kind: el?.dataset.kind ?? '', text: el?.innerText.trim() ?? '' };
});

/** Whether a synthetic contextmenu at page (x, y) on the element there was prevented. */
const menuAt = (page, x, y) => page.evaluate(([cx, cy]) => {
  const el = document.elementFromPoint(cx, cy) ?? document.body;
  const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: cx, clientY: cy, button: 2 });
  el.dispatchEvent(e);
  return e.defaultPrevented;
}, [x, y]);

export async function runDragZoom(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-drag`, { viewport: { width: 1440, height: 900 } });
  try {
    await steady(page);
    await page.waitForTimeout(300);
    // Every contextmenu and pointerdown the page sees, and whether it was prevented (bubbling to the window, last).
    await page.evaluate(() => {
      window.__menus = [];
      window.__downs = [];
      window.addEventListener('contextmenu', (e) => window.__menus.push(e.defaultPrevented));
      window.addEventListener('pointerdown', (e) => window.__downs.push({ button: e.button, prevented: e.defaultPrevented }));
    });
    const s0 = await state(page);

    // 1. A right drag from the plot area: the box's X and Y limits within a pixel; the drag hint shows once.
    const b0 = [pageX(s0, 0.2), pageY(s0, 0.25)];
    const b1 = [pageX(s0, 0.55), pageY(s0, 0.7)];
    const want1 = { x: [xAt(s0, b0[0]), xAt(s0, b1[0])], y: [yAt(s0, b1[1]), yAt(s0, b0[1])] };
    await dragWith(page, 'right', b0, b1);
    const hint1 = await hintNow(page);
    const s1 = await settled(page, s0);
    const t0 = px1(s0);
    check(A, 'a right drag from the plot area zooms to the box (X and Y within a pixel)',
      near(s1.x[0], want1.x[0], t0.x) && near(s1.x[1], want1.x[1], t0.x) && near(s1.y[0], want1.y[0], t0.y) && near(s1.y[1], want1.y[1], t0.y),
      `X ${fmt(s1.x)} for ${fmt(want1.x)}; Y ${fmt(s1.y)} for ${fmt(want1.y)}`);
    const menus1 = await page.evaluate(() => window.__menus.slice());
    check(A, 'its context menu is kept off (every contextmenu the right drag raised was prevented)', menus1.every(Boolean), `contextmenu events ${JSON.stringify(menus1)}`);

    // 2. One zoom-history entry per box: B gives the view before it, Shift+B the box again.
    await page.keyboard.press('b');
    const s1b = await settled(page, s1);
    await page.keyboard.press('Shift+B');
    const s1f = await settled(page, s1b);
    check(A, 'a box is one zoom-history entry (B the view before it, Shift+B the box)', sameX(s1b, s0) && sameY(s1b, s0) && sameX(s1f, s1) && sameY(s1f, s1),
      `B ${fmt(s1b.x)} (before ${fmt(s0.x)}), Shift+B ${fmt(s1f.x)} (box ${fmt(s1.x)})`);

    // 3. From the X axis strip (under the plot): X only; from the Y axis strip (left of it): Y only.
    const a = s1f.area;
    const xs0 = [pageX(s1f, 0.3), s1f.box.y + a.y + a.h + 10];
    const xs1 = [pageX(s1f, 0.6), pageY(s1f, 0.3)];
    const want3 = [xAt(s1f, xs0[0]), xAt(s1f, xs1[0])];
    await dragWith(page, 'right', xs0, xs1);
    const s3 = await settled(page, s1f);
    const t1 = px1(s1f);
    const ys0 = [s1f.box.x + a.x - 20, pageY(s3, 0.2)];
    const ys1 = [pageX(s3, 0.7), pageY(s3, 0.6)];
    const want3y = [yAt(s3, ys1[1]), yAt(s3, ys0[1])];
    await dragWith(page, 'right', ys0, ys1);
    const s3y = await settled(page, s3);
    const t3 = px1(s3);
    check(A, 'a right drag from the X axis strip zooms X only, from the Y axis strip Y only (within a pixel)',
      near(s3.x[0], want3[0], t1.x) && near(s3.x[1], want3[1], t1.x) && sameY(s3, s1f) && near(s3y.y[0], want3y[0], t3.y) && near(s3y.y[1], want3y[1], t3.y) && sameX(s3y, s3),
      `X strip: X ${fmt(s3.x)} for ${fmt(want3)}, Y ${fmt(s1f.y)} → ${fmt(s3.y)}; Y strip: Y ${fmt(s3y.y)} for ${fmt(want3y)}, X ${fmt(s3.x)} → ${fmt(s3y.x)}`);

    // 4. A box 3 px tall keeps Y (X only).
    const th0 = [pageX(s3y, 0.3), pageY(s3y, 0.5)];
    const th1 = [pageX(s3y, 0.5), pageY(s3y, 0.5) + 3];
    const want4 = [xAt(s3y, th0[0]), xAt(s3y, th1[0])];
    await dragWith(page, 'right', th0, th1);
    const s4 = await settled(page, s3y);
    const t4 = px1(s3y);
    check(A, 'a box with a side under 5 px keeps that axis (a flat box zooms X only)', near(s4.x[0], want4[0], t4.x) && near(s4.x[1], want4[1], t4.x) && sameY(s4, s3y),
      `X ${fmt(s4.x)} for ${fmt(want4)}; Y ${fmt(s3y.y)} → ${fmt(s4.y)}`);

    // 5. Alt on the release zooms out: the view before lands in the box.
    const o0 = [pageX(s4, 0.25), pageY(s4, 0.25)];
    const o1 = [pageX(s4, 0.75), pageY(s4, 0.75)];
    await dragWith(page, 'right', o0, o1, { alt: true });
    const s5 = await settled(page, s4);
    const t5 = px1(s5);
    const inBox = near(xAt(s5, o0[0]), s4.x[0], t5.x) && near(xAt(s5, o1[0]), s4.x[1], t5.x) && near(yAt(s5, o1[1]), s4.y[0], t5.y) && near(yAt(s5, o0[1]), s4.y[1], t5.y);
    check(A, 'Alt held on the release zooms out: the view before shows in the box (within a pixel)', inBox && s5.x[1] - s5.x[0] > 1.9 * (s4.x[1] - s4.x[0]),
      `X ${fmt(s4.x)} → ${fmt(s5.x)}; at the box's edges ${fmt([xAt(s5, o0[0]), xAt(s5, o1[0])])}; Y ${fmt(s4.y)} → ${fmt(s5.y)}`);

    // 6. A plain left drag on the plot area with the Pointer tool box-zooms (both axes).
    await page.keyboard.press('r');
    const sf = await settled(page, s5);
    const l0 = [pageX(sf, 0.3), pageY(sf, 0.3)];
    const l1 = [pageX(sf, 0.6), pageY(sf, 0.6)];
    const want6 = { x: [xAt(sf, l0[0]), xAt(sf, l1[0])], y: [yAt(sf, l1[1]), yAt(sf, l0[1])] };
    await dragWith(page, 'left', l0, l1);
    const s6 = await settled(page, sf);
    const t6 = px1(sf);
    const hint6 = await hintNow(page);
    check(A, 'a plain left drag on the plot with the Pointer tool box-zooms (within a pixel)',
      near(s6.x[0], want6.x[0], t6.x) && near(s6.x[1], want6.x[1], t6.x) && near(s6.y[0], want6.y[0], t6.y) && near(s6.y[1], want6.y[1], t6.y),
      `X ${fmt(s6.x)} for ${fmt(want6.x)}; Y ${fmt(s6.y)} for ${fmt(want6.y)}`);
    check(A, 'the drag hint shows on the first drag zoom of the visit only, for about 2 s', hint1.shown && hint1.kind === 'drag' && /right-drag anywhere/.test(hint1.text) && !/wheel/.test(hint1.text) && !hint6.shown,
      `first: ${hint1.shown ? 'shown' : 'hidden'} (${hint1.kind}) "${hint1.text}"; at the sixth drag zoom ${hint6.shown ? 'shown' : 'hidden'}`);

    // 7. A press that moves 3 px on a pinned marker selects it: no view change, no zoom-history entry.
    await page.mouse.move(pageX(s6, 0.5), pageY(s6, 0.5));
    await page.keyboard.press('m');
    const pinNow = () => waitFor(page, () => page.evaluate(() => {
      const o = document.querySelector('[data-testid=fft-pins]');
      const p = (o?.dataset.pins ?? '').split(';').filter(Boolean)[0];
      return p ? { id: p.split('|')[0], x: Number(p.split('|')[1]), y: Number(p.split('|')[2]) } : null;
    }), 4000);
    await pinNow();
    await page.mouse.click(s6.box.x + 4, s6.box.y + 4); // clears the selection (a click off the marker)
    await page.keyboard.press('r');
    const s7a = await settled(page, s6);
    // Where the marker is drawn on the fitted view.
    const pin = await pinNow();
    const pp = [s7a.box.x + pin.x + 2, s7a.box.y + pin.y - 1];
    await page.mouse.move(pp[0], pp[1]);
    await page.mouse.down();
    await page.mouse.move(pp[0] + 3, pp[1], { steps: 3 });
    await page.mouse.up();
    const sel = await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=fft-pins]')?.dataset.selected ?? ''), 2000);
    await page.waitForTimeout(400);
    const s7 = await state(page);
    await page.keyboard.press('b');
    const s7b = await settled(page, s7);
    check(A, 'a press under 5 px on a pinned marker selects it, with no view change and no zoom-history entry',
      sel === pin.id && sameX(s7, s7a) && sameY(s7, s7a) && sameX(s7b, s6) && sameY(s7b, s6),
      `selected "${sel}" (pin ${pin.id}); view ${fmt(s7a.x)} → ${fmt(s7.x)}; B gives ${fmt(s7b.x)} (the zoom before Fit ${fmt(s6.x)})`);

    // 8. A middle drag pans (its press prevented: no autoscroll); the data under the pointer moves with it.
    const m0 = [pageX(s7b, 0.5), pageY(s7b, 0.5)];
    const v8 = [xAt(s7b, m0[0]), yAt(s7b, m0[1])];
    await page.evaluate(() => { window.__downs = []; });
    await dragWith(page, 'middle', m0, [m0[0] + 120, m0[1] + 40]);
    const s8 = await settled(page, s7b);
    const t8 = px1(s7b);
    const downs = await page.evaluate(() => window.__downs.slice());
    check(A, 'a middle drag pans the view (X and Y follow the pointer), its press prevented (no autoscroll)',
      near(xAt(s8, m0[0] + 120), v8[0], 2 * t8.x) && near(yAt(s8, m0[1] + 40), v8[1], 2 * t8.y) && downs.some((d) => d.button === 1 && d.prevented),
      `X ${fmt(s7b.x)} → ${fmt(s8.x)}, Y ${fmt(s7b.y)} → ${fmt(s8.y)}; pointerdown ${JSON.stringify(downs)}`);

    // 9. Axis strips pan their axis: a Pointer left drag on the X strip X only; the Pan tool on the Y strip Y only.
    const sx0 = [pageX(s8, 0.5), s8.box.y + s8.area.y + s8.area.h + 10];
    const vx = xAt(s8, sx0[0]);
    await dragWith(page, 'left', sx0, [sx0[0] - 150, sx0[1] - 60]);
    const s9 = await settled(page, s8);
    await page.locator('[data-testid=fft-tool-pan]').click();
    const sy0 = [s9.box.x + s9.area.x - 20, pageY(s9, 0.5)];
    const vy = yAt(s9, sy0[1]);
    await dragWith(page, 'left', sy0, [sy0[0] + 200, sy0[1] + 50]);
    const s9y = await settled(page, s9);
    await page.locator('[data-testid=fft-tool-pointer]').click();
    const t9 = px1(s8);
    check(A, 'a drag on the X axis strip pans X only (Pointer), on the Y axis strip Y only (Pan tool)',
      near(xAt(s9, sx0[0] - 150), vx, 2 * t9.x) && sameY(s9, s8) && near(s9.x[1] - s9.x[0], s8.x[1] - s8.x[0], 1e-6 * (s8.x[1] - s8.x[0]))
      && sameX(s9y, s9) && near(yAt(s9y, sy0[1] + 50), vy, 2 * px1(s9).y),
      `X strip: X ${fmt(s8.x)} → ${fmt(s9.x)}, Y ${fmt(s8.y)} → ${fmt(s9.y)}; Y strip: Y → ${fmt(s9y.y)}, X ${fmt(s9.x)} → ${fmt(s9y.x)}`);

    // 10. The context menu: off over the plot area and the strips, the browser's elsewhere (the canvas's title, the
    // toolbar); once after a right drag released off the canvas.
    const st = await state(page);
    const inArea = await menuAt(page, pageX(st, 0.5), pageY(st, 0.5));
    const inX = await menuAt(page, pageX(st, 0.5), st.box.y + st.area.y + st.area.h + 10);
    const inY = await menuAt(page, st.box.x + st.area.x - 20, pageY(st, 0.5));
    const onTitle = await menuAt(page, pageX(st, 0.5), st.box.y + Math.max(2, st.area.y / 2));
    const offPlot = await menuAt(page, st.box.x + st.box.width / 2, Math.max(2, st.box.y - 30));
    await page.evaluate(() => { window.__menus = []; });
    await dragWith(page, 'right', [pageX(st, 0.4), pageY(st, 0.4)], [st.box.x + st.box.width / 2, Math.max(2, st.box.y - 30)]);
    await page.waitForTimeout(50);
    // The browser's own contextmenu of the release (Windows sends one) takes the hold; else the next one does.
    const real = await page.evaluate(() => window.__menus.slice());
    const after1 = await menuAt(page, st.box.x + st.box.width / 2, Math.max(2, st.box.y - 30));
    const after2 = await menuAt(page, st.box.x + st.box.width / 2, Math.max(2, st.box.y - 30));
    const once = real.length ? real.every(Boolean) && !after1 : after1 && !after2;
    check(A, 'the context menu is kept off over the plot area and both strips and once after a right drag, the browser\'s elsewhere',
      inArea && inX && inY && !onTitle && !offPlot && once,
      `area ${inArea}, X strip ${inX}, Y strip ${inY}, the plot's title ${onTitle}, above the plot ${offPlot}; a right drag released above the plot: the browser's menu ${JSON.stringify(real)}, then ${after1}, ${after2}`);

    // 11. Integrated noise: its Y axis is on the right; a right drag from the right strip zooms Y only.
    await page.locator('[data-testid=fft-plot-tab-intnoise]').click();
    await waitFor(page, async () => (await plot(page))?.tab === 'intnoise' && (await state(page)).y, 8000);
    await page.waitForTimeout(500);
    const n0 = await state(page);
    const r0 = [n0.box.x + n0.area.x + n0.area.w + 20, pageY(n0, 0.2)];
    const r1 = [pageX(n0, 0.3), pageY(n0, 0.6)];
    const want11 = [yAt(n0, r1[1]), yAt(n0, r0[1])];
    await dragWith(page, 'right', r0, r1);
    const n1 = await settled(page, n0);
    const tn = px1(n0);
    check(A, 'on Integrated noise a right drag from the right Y axis strip zooms Y only (within a pixel)',
      near(n1.y[0], want11[0], tn.y) && near(n1.y[1], want11[1], tn.y) && sameX(n1, n0),
      `Y ${fmt(n0.y)} → ${fmt(n1.y)} for ${fmt(want11)}; X ${fmt(n0.x)} → ${fmt(n1.x)}`);

    // 12. V, H and Z pick Pointer, Pan and Zoom box; the buttons name their keys.
    const tools = [];
    await page.locator(CANVAS).focus();
    for (const k of ['z', 'h', 'v']) {
      await page.keyboard.press(k);
      await page.waitForTimeout(80);
      tools.push((await plot(page)).tool);
    }
    const keys = await page.evaluate(() => ['pointer', 'zoom', 'pan'].map((id) => document.querySelector(`[data-testid=fft-tool-${id}]`)?.getAttribute('aria-keyshortcuts')).join(','));
    check(A, 'V, H and Z pick the Pointer, Pan and Zoom box tools; the tool buttons name their keys', tools.join() === 'zoom,pan,pointer' && keys === 'V,Z,H',
      `Z, H, V gave ${tools.join(', ')}; aria-keyshortcuts ${keys}`);
  } finally {
    await closeArea(`${A}-drag`, context, page);
  }
}
