// Area `zoom` of `npm run ui` (U2b-1): zoom and pan of the plot (ux.md §4, D17). A plain wheel over the plot changes
// nothing and is not taken from the page (R8) and shows its hint; Ctrl+wheel narrows X about the pointer's frequency
// (within one bin); Shift+wheel pans X; Ctrl+Shift+wheel zooms Y and Alt+wheel pans Y (U8b, D41: the plotter's rule);
// the Zoom box tool's box gives the box's limits; the Pan tool and Space drag move the view; double click and R fit;
// Back and Forward (buttons and B, Shift+B) walk the zoom history; a two-finger pinch (CDP touch events) zooms X; a
// reload keeps the view; a settings change keeps it. U8b: drag zoom (right drag, strips, Alt, Pointer drag, middle
// drag, the context menu, the hint, V/H/Z) in ./ui-dragzoom.mjs.
import { check, closeArea, idle, openArea, pick, plot, shell, waitFor } from './ui-lib.mjs';
import { runDragZoom } from './ui-dragzoom.mjs';

const A = 'zoom';
const CANVAS = '[data-testid=fft-plot] canvas';
const pair = (s) => (s ? s.split(',').map(Number) : null);
export const fmt = (l) => (l ? `${l[0].toPrecision(6)}…${l[1].toPrecision(6)}` : '—');

/** The plot's limits and area (CSS px on the canvas) and the canvas's page box. */
export async function state(page) {
  const d = await plot(page);
  const box = await page.locator(CANVAS).boundingBox();
  const [x, y, w, h] = d.area.split(',').map(Number);
  return { x: pair(d.xlim), y: pair(d.ylim), zoomed: d.zoomed, area: { x, y, w, h }, box, drawn: Number(d.drawn ?? 0), tool: d.tool };
}

/** Waits until the view is in the store (the gesture ended) and drawn by React: the stored limits on the plot. */
export async function settled(page, before) {
  await waitFor(page, async () => {
    const s = await state(page);
    return s.drawn > before.drawn && (s.x?.join() !== before.x?.join() || s.y?.join() !== before.y?.join() || s.zoomed !== before.zoomed);
  }, 4000);
  await page.waitForTimeout(400);
  return state(page);
}

/** The X value at a page x on the plot. */
export const xAt = (s, pageX) => s.x[0] + ((pageX - s.box.x - s.area.x) / s.area.w) * (s.x[1] - s.x[0]);
export const yAt = (s, pageY) => s.y[1] - ((pageY - s.box.y - s.area.y) / s.area.h) * (s.y[1] - s.y[0]);
export const pageX = (s, f) => s.box.x + s.area.x + f * s.area.w;
export const pageY = (s, f) => s.box.y + s.area.y + f * s.area.h;

/** Waits until the canvas has its box's size (the stage's layout settles after the first spectrum). */
export const steady = (page) => waitFor(page, () => page.evaluate((sel) => {
  const c = document.querySelector(sel);
  const k = Math.min(devicePixelRatio || 1, 2);
  return !!c && Math.abs(c.width - Math.round(c.clientWidth * k)) <= 1 && Math.abs(c.height - Math.round(c.clientHeight * k)) <= 1;
}, CANVAS), 8000);

async function wheelWith(page, key, dy, at) {
  await page.mouse.move(at[0], at[1]);
  if (key) await page.keyboard.down(key);
  await page.mouse.wheel(0, dy);
  if (key) await page.keyboard.up(key);
}

async function gestures(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: { width: 1440, height: 900 } });
  try {
    const df = Number((await shell(page)).df);
    await steady(page);
    await page.waitForTimeout(300);
    const s0 = await state(page);
    const home = s0.x;

    // A plain wheel: nothing changes, the event is the page's (not prevented), the hint shows.
    await page.evaluate(() => { window.__wheelTaken = null; window.addEventListener('wheel', (e) => { window.__wheelTaken = e.defaultPrevented; }); });
    await wheelWith(page, null, 240, [pageX(s0, 0.5), pageY(s0, 0.5)]);
    await page.waitForTimeout(400);
    const s1 = await state(page);
    const taken = await page.evaluate(() => window.__wheelTaken);
    const hint = await page.locator('[data-testid=fft-wheel-hint]').isVisible();
    check(A, 'a plain wheel over the plot changes no limit, leaves the scroll to the page and shows the hint', s1.x.join() === s0.x.join() && s1.y.join() === s0.y.join() && taken === false && hint,
      `X ${fmt(s1.x)}, Y ${fmt(s1.y)}; defaultPrevented ${taken}; hint ${hint ? 'shown' : 'not shown'}`);

    // Ctrl+wheel about the pointer: the frequency under it stays within one bin.
    const px = pageX(s0, 0.3);
    const f0 = xAt(s0, px);
    await wheelWith(page, 'Control', -300, [px, pageY(s0, 0.5)]);
    const s2 = await settled(page, s0);
    const f1 = xAt(s2, px);
    check(A, 'Ctrl+wheel narrows X about the pointer\'s frequency (within one bin)', s2.x[1] - s2.x[0] < 0.8 * (s0.x[1] - s0.x[0]) && Math.abs(f1 - f0) <= df && s2.zoomed === '1',
      `X ${fmt(s0.x)} → ${fmt(s2.x)}; under the pointer ${f0.toFixed(1)} → ${f1.toFixed(1)} Hz (bin ${df.toFixed(2)} Hz)`);

    // Shift+wheel pans X: the span stays, both ends move up.
    await wheelWith(page, 'Shift', 200, [pageX(s2, 0.5), pageY(s2, 0.5)]);
    const s3 = await settled(page, s2);
    const span2 = s2.x[1] - s2.x[0];
    check(A, 'Shift+wheel pans X (the span kept)', s3.x[0] > s2.x[0] && Math.abs((s3.x[1] - s3.x[0]) - span2) < 1e-6 * span2,
      `X ${fmt(s2.x)} → ${fmt(s3.x)}`);

    // Ctrl+Shift+wheel zooms Y about the pointer, X kept; Alt+wheel pans Y, its span kept (U8b, D41: the plotter's).
    const py = pageY(s3, 0.25);
    const y0 = yAt(s3, py);
    await page.keyboard.down('Control');
    await wheelWith(page, 'Shift', -300, [pageX(s3, 0.5), py]);
    await page.keyboard.up('Control');
    const s3b = await settled(page, s3);
    const ySpan = (s) => s.y[1] - s.y[0];
    await wheelWith(page, 'Alt', 200, [pageX(s3b, 0.5), py]);
    const s4 = await settled(page, s3b);
    check(A, 'Ctrl+Shift+wheel zooms Y about the pointer (X kept); Alt+wheel pans Y (span and X kept)', ySpan(s3b) < 0.8 * ySpan(s3) && s3b.x.join() === s3.x.join() && Math.abs(yAt(s3b, py) - y0) < 0.01 * ySpan(s3)
      && s4.y[0] < s3b.y[0] && Math.abs(ySpan(s4) - ySpan(s3b)) < 1e-6 * ySpan(s3b) && s4.x.join() === s3b.x.join(),
      `Ctrl+Shift: Y ${fmt(s3.y)} → ${fmt(s3b.y)}; under the pointer ${y0.toFixed(2)} → ${yAt(s3b, py).toFixed(2)}; Alt: Y → ${fmt(s4.y)}`);

    // The Zoom box tool: the box's own limits.
    await page.locator('[data-testid=fft-tool-zoom]').click();
    // The click can scroll the page (the plain wheel above scrolled it): the canvas's box is read again.
    s4.box = await page.locator(CANVAS).boundingBox();
    const b0 = [pageX(s4, 0.2), pageY(s4, 0.3)];
    const b1 = [pageX(s4, 0.6), pageY(s4, 0.7)];
    const want = { x: [xAt(s4, b0[0]), xAt(s4, b1[0])], y: [yAt(s4, b1[1]), yAt(s4, b0[1])] };
    await page.mouse.move(b0[0], b0[1]);
    await page.mouse.down();
    await page.mouse.move((b0[0] + b1[0]) / 2, (b0[1] + b1[1]) / 2, { steps: 4 });
    const boxShown = await page.locator('[data-testid=fft-zoom-box]').isVisible();
    await page.mouse.move(b1[0], b1[1], { steps: 4 });
    await page.mouse.up();
    const s5 = await settled(page, s4);
    const px1 = (s4.x[1] - s4.x[0]) / s4.area.w;
    const py1 = ySpan(s4) / s4.area.h;
    const boxOk = Math.abs(s5.x[0] - want.x[0]) <= px1 && Math.abs(s5.x[1] - want.x[1]) <= px1 && Math.abs(s5.y[0] - want.y[0]) <= py1 && Math.abs(s5.y[1] - want.y[1]) <= py1;
    check(A, 'a box zoom gives the box\'s limits (within a pixel), the box shown while dragged', boxOk && boxShown,
      `X ${fmt(s5.x)} for ${fmt(want.x)}; Y ${fmt(s5.y)} for ${fmt(want.y)}; box ${boxShown ? 'shown' : 'not shown'}; area ${Object.values(s4.area)} → ${Object.values(s5.area)}`);

    // The Pan tool: the data follows the pointer.
    await page.locator('[data-testid=fft-tool-pan]').click();
    s5.box = await page.locator(CANVAS).boundingBox();
    const p0 = [pageX(s5, 0.5), pageY(s5, 0.5)];
    const vx = xAt(s5, p0[0]);
    await page.mouse.move(p0[0], p0[1]);
    await page.mouse.down();
    await page.mouse.move(p0[0] + 150, p0[1], { steps: 6 });
    await page.mouse.up();
    const s6 = await settled(page, s5);
    check(A, 'the Pan tool drags the view: the frequency under the pointer moves with it', Math.abs(xAt(s6, p0[0] + 150) - vx) <= 2 * px1,
      `X ${fmt(s5.x)} → ${fmt(s6.x)}; ${vx.toFixed(1)} Hz now at ${xAt(s6, p0[0] + 150).toFixed(1)} Hz`);

    // Space held with the Pointer tool pans too.
    await page.locator('[data-testid=fft-tool-pointer]').click();
    s6.box = await page.locator(CANVAS).boundingBox();
    await page.mouse.move(p0[0], p0[1]);
    await page.keyboard.down('Space');
    await page.mouse.down();
    await page.mouse.move(p0[0] - 100, p0[1], { steps: 5 });
    await page.mouse.up();
    await page.keyboard.up('Space');
    const s7 = await settled(page, s6);
    check(A, 'Space + drag pans with the Pointer tool', s7.x[0] > s6.x[0] && Math.abs((s7.x[1] - s7.x[0]) - (s6.x[1] - s6.x[0])) < 1e-6 * (s6.x[1] - s6.x[0]),
      `X ${fmt(s6.x)} → ${fmt(s7.x)}`);

    // Back and Forward walk the zoom history (buttons, then keys).
    await page.locator('[data-testid=fft-view-back]').click();
    const h1 = await settled(page, s7);
    await page.locator('[data-testid=fft-view-back]').click();
    const h2 = await settled(page, h1);
    await page.locator('[data-testid=fft-view-forward]').click();
    const h3 = await settled(page, h2);
    await page.keyboard.press('b');
    const h4 = await settled(page, h3);
    await page.keyboard.press('Shift+B');
    const h5 = await settled(page, h4);
    const same = (a, b) => a.x.join() === b.x.join() && a.y.join() === b.y.join();
    check(A, 'Back and Forward (buttons, B and Shift+B) walk the zoom history', same(h1, s6) && same(h2, s5) && same(h3, s6) && same(h4, s5) && same(h5, s6),
      `back ${fmt(h1.x)}, back ${fmt(h2.x)}, forward ${fmt(h3.x)}, B ${fmt(h4.x)}, Shift+B ${fmt(h5.x)}`);

    // Double click fits; then a zoom and R fits.
    await page.mouse.dblclick(pageX(h5, 0.5), pageY(h5, 0.5));
    const d1 = await settled(page, h5);
    await wheelWith(page, 'Control', -300, [pageX(d1, 0.4), pageY(d1, 0.5)]);
    const d2 = await settled(page, d1);
    await page.mouse.move(pageX(d2, 0.5), pageY(d2, 0.5));
    await page.keyboard.press('r');
    const d3 = await settled(page, d2);
    check(A, 'double click and R fit (the whole span, nothing stored)', d1.x.join() === home.join() && d1.zoomed === '0' && d2.zoomed === '1' && d3.x.join() === home.join() && d3.zoomed === '0',
      `double click ${fmt(d1.x)} (${d1.zoomed}), zoomed ${fmt(d2.x)}, R ${fmt(d3.x)} (${d3.zoomed}); home ${fmt(home)}`);

    // A settings change keeps the view; a reload keeps it.
    await wheelWith(page, 'Control', -400, [pageX(d3, 0.25), pageY(d3, 0.5)]);
    const z = await settled(page, d3);
    const drawn = z.drawn;
    await pick(page, 'fft-window', 'blackman-harris');
    await idle(page, 30_000, (d) => d.window === 'blackman-harris');
    await waitFor(page, async () => (await state(page)).drawn > drawn, 8000);
    const z2 = await state(page);
    check(A, 'a settings change (the window) keeps the view', z2.x.join() === z.x.join() && z2.zoomed === '1', `X ${fmt(z.x)} → ${fmt(z2.x)} after Blackman-Harris`);
    await page.waitForTimeout(1500);
    await page.reload({ waitUntil: 'load' });
    await idle(page, 30_000, (d) => d.window === 'blackman-harris');
    await waitFor(page, async () => (await plot(page))?.xlim === z.x.join(), 8000);
    const z3 = await state(page);
    check(A, 'a reload keeps the view', z3.x.join() === z.x.join() && z3.y.join() === z2.y.join(), `X ${fmt(z.x)} → after the reload ${fmt(z3.x)}`);
  } finally {
    await closeArea(A, context, page);
  }
}

/** Two fingers move apart over the plot (CDP touch events): X zooms in about them. */
async function pinch(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-touch`, { viewport: { width: 1440, height: 900 } });
  try {
    const cdp = await context.newCDPSession(page);
    await steady(page);
    await page.waitForTimeout(300);
    const s0 = await state(page);
    const cy = pageY(s0, 0.5);
    const c = pageX(s0, 0.5);
    const touch = (type, d) => cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x: c - d, y: cy, id: 1 }, { x: c + d, y: cy, id: 2 }],
    });
    const v0 = [xAt(s0, c - 60), xAt(s0, c + 60)];
    await touch('touchStart', 60);
    for (let d = 70; d <= 180; d += 10) {
      await touch('touchMove', d);
      await page.waitForTimeout(16);
    }
    await touch('touchEnd', 0);
    const s1 = await settled(page, s0);
    const under = [xAt(s1, c - 180), xAt(s1, c + 180)];
    const tol = (s0.x[1] - s0.x[0]) / s0.area.w;
    check(A, 'a two-finger pinch zooms X: the frequencies under the fingers stay under them', s1.x[1] - s1.x[0] < 0.5 * (s0.x[1] - s0.x[0]) && Math.abs(under[0] - v0[0]) <= 2 * tol && Math.abs(under[1] - v0[1]) <= 2 * tol,
      `X ${fmt(s0.x)} → ${fmt(s1.x)}; under the fingers ${v0.map((v) => v.toFixed(0)).join(', ')} → ${under.map((v) => v.toFixed(0)).join(', ')} Hz`);
  } finally {
    await closeArea(`${A}-touch`, context, page);
  }
}

export async function runZoom(browser, base) {
  await gestures(browser, base);
  await pinch(browser, base);
  await runDragZoom(browser, base);
}
