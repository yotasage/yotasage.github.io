// Step U5b of docs/plotter/milestones-2.md: touch on the plot (ux.md §10, D30) in the harness's mobile emulation
// (390×844, touch, isMobile, DPR 3). Chromium: real touches through CDP `Input.dispatchTouchEvent` (the page sees
// them as pointer events of type touch, as on a phone). WebKit: Playwright cannot send more than a tap there, so the
// gestures are scripted pointer events of type touch on the canvas (the same handlers; noted).
// Checked: the default tool is Cursor; a pinch whose fingers lie along X zooms X only, a free pinch zooms both axes
// about the fingers; a two-finger drag pans and keeps the spans; the view moves without a core frame per touch move;
// one finger on a cursor line drags the cursor and does not pan, one finger on the empty plot does not pan; with the
// Pan tool one finger pans; a long press places a vertical cursor; a double tap fits; a tap on a cursor selects it
// and the floating bar offers the Inspector (also in Norwegian); only the canvas stops the browser's own touch
// handling. Mouse gestures are the other areas' (pan, zoom, undo).

import { expect, note, record, section } from './lib.mjs';
import { BROWSER, CANVAS, HOST, closeArea, frames, openArea, readState, settle, waitFor, whenIdle } from './ui-lib.mjs';

const domains = (page) => page.evaluate(() => window.__plotter.domains());
const span = (d) => d[1] - d[0];
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);

/** Touches at page coordinates: CDP in Chromium, pointer events of type touch on the canvas in WebKit. */
export async function toucher(page, context) {
  if (BROWSER !== 'webkit') {
    const cdp = await context.newCDPSession(page);
    const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p.x, y: p.y, id: i + 1 })) });
    return { start: (pts) => send('touchStart', pts), move: (pts) => send('touchMove', pts), end: () => send('touchEnd', []), close: () => cdp.detach().catch(() => {}) };
  }
  // Scripted pointers are not active pointers, so capturing one throws (NotFoundError): ignored here, in the test only.
  await page.evaluate(() => {
    const cap = Element.prototype.setPointerCapture;
    Element.prototype.setPointerCapture = function (id) { try { cap.call(this, id); } catch { /* a scripted pointer */ } };
  });
  let last = [];
  const fire = (type, pts) => page.evaluate(([type, pts]) => {
    const el = document.querySelector('[data-testid=plotter-canvas]');
    pts.forEach((p, i) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 61 + i, pointerType: 'touch', isPrimary: i === 0, clientX: p.x, clientY: p.y })));
  }, [type, pts]);
  return {
    start: async (pts) => { last = pts; await fire('pointerdown', pts); },
    move: async (pts) => { last = pts; await fire('pointermove', pts); },
    end: async () => { await fire('pointerup', last); },
    close: async () => {},
  };
}

/** Moves the fingers from `from` to `to` (arrays of points) in `n` steps. */
async function gesture(T, from, to, n = 8) {
  await T.start(from);
  for (let i = 1; i <= n; i++) await T.move(from.map((p, k) => ({ x: p.x + ((to[k].x - p.x) * i) / n, y: p.y + ((to[k].y - p.y) * i) / n })));
  await T.end();
}

async function cursorA(page) {
  return waitFor(page, async () => {
    const said = await page.locator(CANVAS).getAttribute('data-badges').catch(() => null);
    const b = (said || '').split(';').map((x) => x.split('|')).find((x) => x[0] === 'x' && x[1] === 'a');
    return b ? +b[3] + +b[5] / 2 : null;
  }, 4000);
}

async function fit(page) {
  await page.locator('[data-testid=plotter-reset-view]').first().click();
  await page.waitForTimeout(400);
  await frames(page);
}

async function pinches(page, T, box) {
  const c = { x: box.x + box.width * 0.5, y: box.y + box.height * 0.45 };
  await fit(page);
  const d0 = await domains(page);
  const st0 = await readState(page);
  await page.evaluate(() => window.__plotter.frameTimes());
  // Along X (0°): the fingers spread from 80 to 240 px apart, a factor of 3.
  await gesture(T, [{ x: c.x - 40, y: c.y }, { x: c.x + 40, y: c.y }], [{ x: c.x - 120, y: c.y }, { x: c.x + 120, y: c.y }], 12);
  const coreFrames = (await page.evaluate(() => window.__plotter.frameTimes())).length;
  await frames(page);
  const d1 = await domains(page);
  const st1 = (await settle(page, st0, (s) => !!s.figure.xLim)).state;
  const yLims = (s) => JSON.stringify([s.figure.yLeftLim ?? null, s.figure.subplotConfigs?.[0]?.yLeftLim ?? null]);
  // Y stays automatic (it may follow the data in the new X range): the gesture set no Y limits.
  expect('a pinch along X zooms X only (span ÷ 3, no Y limits set)', [
    rel(span(d1.x), span(d0.x) / 3) < 0.03 ? '' : `X span ${span(d1.x)} (was ${span(d0.x)})`,
    yLims(st1) === yLims(st0) ? '' : `Y limits ${yLims(st0)} → ${yLims(st1)}`,
  ]);
  note('touch: core frames during a 12-move pinch (the moved frame shows the rest)', `${coreFrames}`);
  if (HOST === 'local') record('SKIP', 'a pinch asks the core for at most one frame per touch move (the last frame is moved meanwhile, as for a mouse pan)', 'the local host reports no core frame times');
  else expect('a pinch asks the core for at most one frame per touch move (the last frame is moved meanwhile, as for a mouse pan)', [coreFrames <= 12 ? '' : `${coreFrames} core frames for 12 moves`]);
  // Free (45°): both axes zoom by the finger distance ratio (2).
  await fit(page);
  const e0 = await domains(page);
  await gesture(T, [{ x: c.x - 30, y: c.y - 30 }, { x: c.x + 30, y: c.y + 30 }], [{ x: c.x - 60, y: c.y - 60 }, { x: c.x + 60, y: c.y + 60 }]);
  await frames(page);
  const e1 = await domains(page);
  expect('a free pinch zooms X and Y about the fingers (both spans ÷ 2)', [
    rel(span(e1.x), span(e0.x) / 2) < 0.03 ? '' : `X span ${span(e1.x)} (was ${span(e0.x)})`,
    rel(span(e1.y[0]), span(e0.y[0]) / 2) < 0.03 ? '' : `Y span ${span(e1.y[0])} (was ${span(e0.y[0])})`,
  ]);
  // Two-finger drag: 100 px to the right and 40 px down: earlier X and larger Y values come into view, spans kept.
  const before = await readState(page);
  await gesture(T, [{ x: c.x - 60, y: c.y }, { x: c.x + 60, y: c.y }], [{ x: c.x + 40, y: c.y + 40 }, { x: c.x + 160, y: c.y + 40 }]);
  const after = await settle(page, before, (s) => !!s.figure.xLim);
  await frames(page);
  const e2 = await domains(page);
  const shift = (e1.x[0] - e2.x[0]) / span(e1.x);
  expect('a two-finger drag pans X and Y and keeps both spans (one view entry, saved)', [
    rel(span(e2.x), span(e1.x)) < 1e-6 ? '' : `X span ${span(e1.x)} → ${span(e2.x)}`,
    rel(span(e2.y[0]), span(e1.y[0])) < 1e-6 ? '' : `Y span ${span(e1.y[0])} → ${span(e2.y[0])}`,
    shift > 100 / box.width && shift < 100 / (box.width * 0.5) ? '' : `X moved by ${shift.toFixed(3)} of its span for 100 px of ${box.width.toFixed(0)}`,
    e2.y[0][0] > e1.y[0][0] ? '' : 'Y did not move up',
    after.ok ? '' : 'the autosave holds no X limits',
  ]);
  // Double tap: Fit (with U4b's animation).
  const p = { x: box.x + box.width * 0.62, y: box.y + box.height * 0.55 };
  await T.start([p]); await T.end();
  await page.waitForTimeout(60);
  await T.start([p]); await T.end();
  await page.waitForTimeout(400);
  await frames(page);
  const f = await domains(page);
  const anim = await page.evaluate(() => window.__plotter.anim());
  expect('a double tap fits the view', [
    rel(span(f.x), span(e0.x)) < 1e-6 && rel(f.x[0], e0.x[0]) < 1e-6 ? '' : `X ${f.x} (fit ${e0.x})`,
    rel(span(f.y[0]), span(e0.y[0])) < 1e-6 ? '' : `Y ${f.y[0]} (fit ${e0.y[0]})`,
  ]);
  note('touch: the double tap\'s Fit animation', `${anim.ticks} ticks over ${Math.round(anim.ms)} ms${anim.skipped ? `, skipped: ${anim.skipped}` : ''}`);
}

async function oneFinger(page, T, box) {
  // The default tool on a phone is Cursor (D30): the More panel shows it pressed.
  await page.locator('[data-testid=plotter-tb-more]').click();
  const pressed = await waitFor(page, () => page.locator('[data-testid=plotter-tool-cursors]').getAttribute('aria-pressed'), 3000);
  await page.keyboard.press('Escape');
  expect('the default tool on a phone is Cursor', [pressed === 'true' ? '' : `Cursor pressed: ${pressed}`]);
  const on = (await page.locator('[data-testid=plotter-toggle-ab]').getAttribute('aria-pressed')) === 'true';
  if (!on) await page.locator('[data-testid=plotter-toggle-ab]').click();
  await frames(page);
  const ax = await cursorA(page);
  if (ax === false || ax === null) return expect('one finger drags cursor A', ['no A badge']);
  const d0 = await domains(page);
  const s0 = await readState(page);
  const y = box.y + box.height * 0.3;
  // 5 px beside the line: a finger is wider than a mouse pointer (20 px).
  await gesture(T, [{ x: box.x + ax + 5, y }], [{ x: box.x + ax + 90, y }]);
  const s1 = await settle(page, s0, (s) => s.cursors.a !== s0.cursors.a);
  await frames(page);
  const d1 = await domains(page);
  const ax1 = await cursorA(page);
  expect('one finger on cursor A drags it and does not pan', [
    s1.ok ? '' : 'cursor A did not move',
    ax1 - ax > 70 && ax1 - ax < 100 ? '' : `the A badge moved ${(ax1 - ax).toFixed(1)} px for 85`,
    rel(d1.x[0], d0.x[0]) < 1e-12 && rel(span(d1.x), span(d0.x)) < 1e-12 ? '' : `X moved: ${d0.x} → ${d1.x}`,
  ]);
  // One finger on the empty plot with Cursor: nothing pans.
  const e = { x: box.x + box.width * 0.2, y: box.y + box.height * 0.7 };
  await gesture(T, [e], [{ x: e.x + 120, y: e.y - 60 }]);
  await frames(page);
  const d2 = await domains(page);
  expect('one finger dragged across the plot with Cursor does not pan or zoom', [
    rel(d2.x[0], d1.x[0]) < 1e-12 && rel(d2.y[0][0], d1.y[0][0]) < 1e-12 ? '' : `moved: X ${d1.x} → ${d2.x}, Y ${d1.y[0]} → ${d2.y[0]}`,
  ]);
  // Long press: a vertical cursor where the finger is.
  const n0 = (await readState(page)).cursors.extraCursors?.length ?? 0;
  const lp = { x: box.x + box.width * 0.75, y: box.y + box.height * 0.6 };
  const s2 = await readState(page);
  await T.start([lp]);
  await page.waitForTimeout(700);
  await T.end();
  const s3 = await settle(page, s2, (s) => (s.cursors.extraCursors?.length ?? 0) === n0 + 1);
  const added = s3.state.cursors.extraCursors?.at(-1);
  expect('a long press places a vertical cursor', [
    s3.ok ? '' : `extra cursors ${s3.state.cursors.extraCursors?.length ?? 0} (was ${n0})`,
    added?.orientation === 'v' ? '' : `orientation ${added?.orientation}`,
    added && added.value > d2.x[0] + 0.5 * span(d2.x) && added.value < d2.x[1] ? '' : `value ${added?.value} not at 75 % of ${d2.x}`,
  ]);
  // Pan can still be chosen: then one finger pans.
  await page.locator('[data-testid=plotter-tb-more]').click();
  // The tool buttons close the panel (Escape would also put the Cursor tool back).
  await page.locator('[data-testid=plotter-tool-pan]').click();
  await frames(page);
  // Zoomed in first (a fitted view has no room to pan into).
  const c = { x: box.x + box.width * 0.5, y: box.y + box.height * 0.45 };
  await gesture(T, [{ x: c.x - 40, y: c.y }, { x: c.x + 40, y: c.y }], [{ x: c.x - 80, y: c.y }, { x: c.x + 80, y: c.y }]);
  await frames(page);
  const z = await domains(page);
  await gesture(T, [e], [{ x: e.x + 100, y: e.y }]);
  await frames(page);
  const d3 = await domains(page);
  expect('with the Pan tool one finger pans', [d3.x[0] < z.x[0] && rel(span(d3.x), span(z.x)) < 1e-6 ? '' : `X ${z.x} → ${d3.x}`]);
  await page.locator('[data-testid=plotter-tb-more]').click();
  await page.locator('[data-testid=plotter-tool-cursors]').click();
}

/** A tap on cursor A selects it; the floating bar offers its settings (`name`: the offer's label). */
async function tapSelects(page, T, box, tag, name) {
  await page.keyboard.press('Escape').catch(() => {});
  await frames(page);
  const ax = await cursorA(page);
  if (ax === false || ax === null) return expect(`${tag}a tap on cursor A selects it`, ['no A badge']);
  const p = { x: box.x + ax + 4, y: box.y + box.height * 0.35 };
  await T.start([p]); await T.end();
  const offer = page.locator('[data-testid=plotter-float-inspector]');
  const shown = await waitFor(page, () => offer.isVisible(), 3000);
  const label = shown ? await offer.getAttribute('aria-label') : null;
  expect(`${tag}a tap on cursor A selects it; the floating bar offers "${name}"`, [shown ? '' : 'no offer', !shown || label === name ? '' : `label "${label}"`]);
  await page.waitForTimeout(350); // not a double tap with the next one
}

export async function runTouch(browser, base) {
  section('touch');
  const { context, page } = await openArea(browser, base, 'touch', { viewport: { width: 390, height: 844 }, layout: null, mobile: true });
  const T = await toucher(page, context);
  try {
    if (BROWSER === 'webkit') note('touch: WebKit', 'Playwright sends no multi-touch to WebKit: the gestures are pointer events of type touch on the canvas');
    const box = await page.locator(CANVAS).boundingBox();
    const ta = await page.evaluate(() => {
      const c = document.querySelector('[data-testid=plotter-canvas]');
      const own = [];
      for (let el = c; el; el = el.parentElement) if (getComputedStyle(el).touchAction === 'none') own.push(el.className || el.tagName);
      return { own, body: getComputedStyle(document.body).touchAction, sheet: getComputedStyle(document.querySelector('#plotter-left-pane') ?? document.body).touchAction };
    });
    expect('only the canvas area stops the browser\'s touch handling (the page and sheets still scroll)', [
      ta.own.length >= 1 && ta.own.length <= 2 ? '' : `touch-action none on ${ta.own.join(', ')}`,
      ta.body !== 'none' && ta.sheet !== 'none' ? '' : `body ${ta.body}, sheet ${ta.sheet}`,
    ]);
    await pinches(page, T, box);
    await oneFinger(page, T, box);
    await tapSelects(page, T, box, '', 'Settings of the selection');
    await page.locator('[data-testid=plotter-title-bar] button[aria-label^="Bytt til norsk"]').click();
    await waitFor(page, () => page.locator('[data-testid=plotter-toggle-right-drawer]').filter({ hasText: 'Inspektør' }).count(), 10000);
    await whenIdle(page);
    await tapSelects(page, T, box, 'nb: ', 'Innstillinger for utvalget');
  } catch (e) {
    note('touch: stopped', String(e.message).slice(0, 200));
    throw e;
  } finally {
    await T.close();
    await closeArea('touch', context, page);
  }
}
