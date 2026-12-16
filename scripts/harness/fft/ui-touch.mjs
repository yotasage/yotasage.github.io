// Area `touch` of `npm run ui` (U5b-1, docs/fft/ux.md §7 after the plotter's §10, notes-U5b-1.md): touch on the plot at
// 390×844 in a phone's emulation (isMobile, hasTouch, DPR 3) with real touches through CDP `Input.dispatchTouchEvent`
// (the page sees pointer events of type touch, as on a phone; the plotter's ui-touch.mjs method). On the arrival
// example: two fingers whose line is within 20° of horizontal zoom X only and of vertical Y only, at 35° both, by the
// fingers' distance ratio; a two-finger pan within 20° of an axis pans only that axis, at 45° both; each gesture is one
// zoom-history entry (Back gives the view before it and has nothing further). A long press at the tone places cursor
// A on the tone's bin (the hover's peak snap; U8c-2: at a height under no callout, whose long press keeps it), shows the ring, opens no readout and leaves the view alone; it is one
// labelled undo entry (Undo and Redo), and A's numbers in the dock's Cursors tab equal the worker's for that bin; with
// the Pan tool a long press places A and does not pan, while one finger dragged pans. A double tap fits a zoomed view,
// one zoom-history entry. A tap's readout and badges equal the mouse hover's at the same point; one finger dragged
// with the Pointer tool moves the readout and does not pan. The page neither scrolls nor zooms under the plot, and a
// sheet's handle swipe makes it full, half and closed.
// U8d-2b (D43), the notes by touch: a Pointer tap places no note; with Text a tap places "Note" and opens its editor
// (one entry "Add note"); a finger on a note with Pointer moves it (one entry "Move note", the view left alone); a long
// press on a note opens its editor (the ring, no cursor, no entry); with Arrow one finger draws from the press to the
// release (tail within 2 px, one entry "Add arrow"); two fingers, the first on a note, still pinch (the view zooms, the
// note is neither moved nor added to, no entry).
import { check, closeArea, openArea, openMore, openSheet, openSheetId, plot, shell, waitFor } from './ui-lib.mjs';
import { notes as notesOf } from './ui-notes.mjs';

const A = 'touch';
const PHONE = { width: 390, height: 844 };
const DEVICE = { isMobile: true, hasTouch: true, deviceScaleFactor: 3 };
const CANVAS = '[data-testid=fft-plot] canvas';
const HOOK = [() => { window.__fft = { commits: {} }; }, null];
const pair = (s) => (s ? s.split(',').map(Number) : null);
const fmt = (l) => (l ? `${l[0].toPrecision(6)}…${l[1].toPrecision(6)}` : '—');
const span = (l) => l[1] - l[0];
const rad = (deg) => (deg * Math.PI) / 180;
const near = (a, b, rel) => Math.abs(a - b) <= rel * Math.max(Math.abs(b), 1e-300);

/** The plot's shown limits, area (canvas px), page box and draw count. */
async function geom(page) {
  const d = await plot(page);
  const box = await page.locator(CANVAS).boundingBox();
  const [x, y, w, h] = d.area.split(',').map(Number);
  return { x: pair(d.xlim), y: pair(d.ylim), zoomed: d.zoomed, area: { x, y, w, h }, box, drawn: Number(d.drawn ?? 0), tool: d.tool };
}
const pageX = (g, f) => g.box.x + g.area.x + ((f - g.x[0]) / span(g.x)) * g.area.w;
const centre = (g) => ({ x: g.box.x + g.area.x + g.area.w / 2, y: g.box.y + g.area.y + g.area.h / 2 });
const same = (a, b) => a.x.join() === b.x.join() && a.y.join() === b.y.join();
const hoverState = (page) => page.evaluate(() => {
  const o = document.querySelector('[data-testid=fft-hover]');
  const r = document.querySelector('[data-testid=fft-readout]');
  return { shown: !!o && !o.hidden, bin: o?.dataset.bin ?? '', tap: o?.dataset.tap ?? '', badges: o?.dataset.badges ?? '', readout: r?.textContent ?? '' };
});
const cursorA = (page) => page.evaluate(() => document.querySelector('[data-testid=fft-cursors]')?.dataset.a ?? '');
const cueCount = (page) => page.evaluate(() => Number(document.querySelector('[data-testid=fft-press-cue]')?.dataset.count ?? 0));
const undoTitle = (page) => page.evaluate(() => document.querySelector('[data-testid=fft-undo]')?.title ?? '');
const steady = (page) => waitFor(page, () => page.evaluate((sel) => {
  const c = document.querySelector(sel);
  const k = Math.min(devicePixelRatio || 1, 2);
  return !!c && Math.abs(c.width - Math.round(c.clientWidth * k)) <= 1 && Math.abs(c.height - Math.round(c.clientHeight * k)) <= 1;
}, CANVAS), 8000);
/** Waits until React drew a view other than `before`'s; the new geometry. */
async function settled(page, before) {
  await waitFor(page, async () => { const g = await geom(page); return g.drawn > before.drawn && (!same(g, before) || g.zoomed !== before.zoomed); }, 4000);
  await page.waitForTimeout(250);
  return geom(page);
}

/** Real touches (CDP) at page coordinates; `gesture` moves the fingers from `from` to `to` in `n` steps. */
async function toucher(page, context) {
  const cdp = await context.newCDPSession(page);
  const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p.x, y: p.y, id: i + 1 })) });
  const T = {
    start: (pts) => send('touchStart', pts),
    move: (pts) => send('touchMove', pts),
    end: () => send('touchEnd', []),
    close: () => cdp.detach().catch(() => {}),
    async gesture(from, to, n = 10) {
      await T.start(from);
      for (let i = 1; i <= n; i++) {
        await T.move(from.map((p, k) => ({ x: p.x + ((to[k].x - p.x) * i) / n, y: p.y + ((to[k].y - p.y) * i) / n })));
        await page.waitForTimeout(16);
      }
      await T.end();
    },
    async tap(p, hold = 40) {
      await T.start([p]);
      await page.waitForTimeout(hold);
      await T.end();
    },
  };
  return T;
}

/** Two fingers about `c` on a line `deg` from horizontal, `d0` apart, moved to `d1` apart. */
const fingers = (c, deg, d) => [{ x: c.x - (d / 2) * Math.cos(rad(deg)), y: c.y - (d / 2) * Math.sin(rad(deg)) }, { x: c.x + (d / 2) * Math.cos(rad(deg)), y: c.y + (d / 2) * Math.sin(rad(deg)) }];
const shifted = (pts, dx, dy) => pts.map((p) => ({ x: p.x + dx, y: p.y + dy }));

/** The view bar's buttons and tools live in More on a phone: presses one (More closes after a button that acts). */
async function viewButton(page, id) {
  await openMore(page);
  const b = page.locator(`[data-testid=${id}]`);
  const off = await b.isDisabled();
  if (!off) await b.click();
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(150);
  return !off;
}
const backEnabled = async (page) => {
  await openMore(page);
  const on = !(await page.locator('[data-testid=fft-view-back]').isDisabled());
  await page.keyboard.press('Escape');
  await page.waitForTimeout(120);
  return on;
};
/** Back from a gesture's view: the view before it, and Back then has nothing (one entry for the gesture). */
async function backOnce(page, want) {
  const g0 = await geom(page);
  await viewButton(page, 'fft-view-back');
  const g = await settled(page, g0);
  return { ok: same(g, want) && !(await backEnabled(page)), g };
}
async function fitNow(page) {
  const g0 = await geom(page);
  if (g0.zoomed === '1') {
    await viewButton(page, 'fft-view-fit');
    await settled(page, g0);
  }
}

/** The page's own scroll and zoom (window, every scrolling ancestor of the canvas, the visual viewport's scale). */
const pageScroll = (page) => page.evaluate((sel) => {
  let e = document.querySelector(sel);
  let inner = 0;
  while (e) { inner += e.scrollTop + e.scrollLeft; e = e.parentElement; }
  const legend = document.querySelector('[data-testid=fft-legend]');
  return { x: scrollX, y: scrollY, inner, scale: visualViewport?.scale ?? 1, canvas: getComputedStyle(document.querySelector(sel)).touchAction, legend: legend ? getComputedStyle(legend).touchAction : 'none' };
}, CANVAS);

async function gestures(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: PHONE, device: DEVICE, init: [HOOK] });
  const T = await toucher(page, context);
  try {
    await steady(page);
    await page.waitForTimeout(400);
    const sh = await shell(page);
    const scroll0 = await pageScroll(page);
    const g0 = await geom(page);
    const c = centre(g0);

    // Two fingers 10° off horizontal, 80 → 200 px apart: X zooms by the ratio about them, Y keeps its limits.
    await T.gesture(fingers(c, 10, 80), fingers(c, 10, 200));
    const g1 = await settled(page, g0);
    const xMid0 = g0.x[0] + ((c.x - g0.box.x - g0.area.x) / g0.area.w) * span(g0.x);
    const xMid1 = g1.x[0] + ((c.x - g1.box.x - g1.area.x) / g1.area.w) * span(g1.x);
    const b1 = await backOnce(page, g0);
    check(A, 'a pinch 10° off horizontal zooms X only (by the fingers\' distance ratio, about them), one zoom-history entry',
      near(span(g1.x), span(g0.x) * 0.4, 0.01) && Math.abs(xMid1 - xMid0) <= span(g1.x) / g1.area.w && g1.y.join() === g0.y.join() && b1.ok,
      `X ${fmt(g0.x)} → ${fmt(g1.x)} (${(span(g1.x) / span(g0.x)).toFixed(4)} of the span, 0.4 wanted), Y ${fmt(g0.y)} → ${fmt(g1.y)}; Back ${fmt(b1.g.x)}, then nothing ${b1.ok}`);

    // 15° off vertical: Y only.
    await T.gesture(fingers(c, 75, 80), fingers(c, 75, 200));
    const g2 = await settled(page, g0);
    const b2 = await backOnce(page, g0);
    check(A, 'a pinch 15° off vertical zooms Y only, one zoom-history entry',
      near(span(g2.y), span(g0.y) * 0.4, 0.01) && g2.x.join() === g0.x.join() && b2.ok,
      `Y ${fmt(g0.y)} → ${fmt(g2.y)} (${(span(g2.y) / span(g0.y)).toFixed(4)}), X ${fmt(g2.x)}; Back and nothing ${b2.ok}`);

    // 35° (outside both 20° cones): both axes zoom.
    await T.gesture(fingers(c, 35, 80), fingers(c, 35, 200));
    const g3 = await settled(page, g0);
    const b3 = await backOnce(page, g0);
    check(A, 'a pinch at 35° (outside the 20° cones) zooms both axes, one zoom-history entry',
      near(span(g3.x), span(g0.x) * 0.4, 0.01) && near(span(g3.y), span(g0.y) * 0.4, 0.01) && b3.ok,
      `X ${(span(g3.x) / span(g0.x)).toFixed(4)}, Y ${(span(g3.y) / span(g0.y)).toFixed(4)} of the spans (0.4 wanted); Back and nothing ${b3.ok}`);

    // Zoomed in first (X) so a pan has room; then two-finger pans 12° off each axis and at 45°.
    await T.gesture(fingers(c, 0, 60), fingers(c, 0, 180));
    const z = await settled(page, g0);
    const pan = async (dx, dy) => {
      const from = fingers(c, 90, 60);
      const before = await geom(page);
      await T.gesture(from, shifted(from, dx, dy), 12);
      const after = await settled(page, before);
      return { before, after, fx: (after.x[0] - before.x[0]) / (span(before.x) / before.area.w), fy: (after.y[0] - before.y[0]) / (span(before.y) / before.area.h) };
    };
    const t12 = Math.tan(rad(12));
    const ph = await pan(-80, 80 * t12);
    const pv = await pan(80 * t12, 80);
    const pd = await pan(-60, -60);
    check(A, 'a two-finger pan 12° off horizontal pans X only, 12° off vertical Y only (spans kept)',
      Math.abs(ph.fx - 80) <= 1.5 && ph.after.y.join() === ph.before.y.join() && near(span(ph.after.x), span(ph.before.x), 1e-9)
        && Math.abs(pv.fy - 80) <= 1.5 && pv.after.x.join() === pv.before.x.join() && near(span(pv.after.y), span(pv.before.y), 1e-9),
      `horizontal: X by ${ph.fx.toFixed(2)} px (80), Y ${ph.after.y.join() === ph.before.y.join() ? 'kept' : `${fmt(ph.before.y)} → ${fmt(ph.after.y)}`}; vertical: Y by ${pv.fy.toFixed(2)} px (80), X ${pv.after.x.join() === pv.before.x.join() ? 'kept' : 'moved'}`);
    const bd = await backOnce(page, pd.before);
    check(A, 'a two-finger pan at 45° pans both axes, one zoom-history entry each (Back gives the view before it)',
      Math.abs(pd.fx - 60) <= 1.5 && Math.abs(pd.fy + 60) <= 1.5 && bd.g.x.join() === pd.before.x.join() && bd.g.y.join() === pd.before.y.join(),
      `X by ${pd.fx.toFixed(2)} px (60), Y by ${pd.fy.toFixed(2)} px (−60); Back ${fmt(bd.g.x)} / ${fmt(bd.g.y)}`);

    // A double tap fits; Back gives the zoom back.
    const zoomed = await geom(page);
    await T.tap(c);
    await page.waitForTimeout(80);
    await T.tap({ x: c.x + 6, y: c.y + 4 });
    const fitted = await settled(page, zoomed);
    const bf = await viewButton(page, 'fft-view-back') && (await settled(page, fitted));
    check(A, 'a double tap fits a zoomed view (one zoom-history entry: Back gives the zoom back)',
      z.zoomed === '1' && zoomed.zoomed === '1' && fitted.zoomed === '0' && fitted.x.join() === g0.x.join() && !!bf && same(bf, zoomed),
      `zoomed ${fmt(zoomed.x)} → ${fmt(fitted.x)} (zoomed ${fitted.zoomed}; home ${fmt(g0.x)}); Back ${bf ? fmt(bf.x) : 'no change'}`);
    await fitNow(page);

    // A tap's readout and badges are the mouse hover's at the same point.
    const g = await geom(page);
    const at = { x: pageX(g, Number(sh.toneF)) + 2, y: g.box.y + g.area.y + g.area.h * 0.5 };
    await page.waitForTimeout(900); // mouse events this soon after a touch are the browser's own and left out
    await page.mouse.move(at.x, at.y);
    const m = await waitFor(page, async () => { const s = await hoverState(page); return s.shown ? s : null; }, 3000) || (await hoverState(page));
    await page.mouse.move(at.x, g.box.y + g.box.height + 40);
    await waitFor(page, async () => !(await hoverState(page)).shown, 2000);
    await T.tap(at);
    const tp = await waitFor(page, async () => { const s = await hoverState(page); return s.shown ? s : null; }, 3000) || (await hoverState(page));
    check(A, "a tap shows the readout as badges on the axes, the same as the mouse's hover at that point (the tone's peak bin)",
      m.shown && tp.shown && tp.tap === '1' && tp.badges === m.badges && tp.badges.split(';').length === 2 && tp.readout === m.readout && tp.bin === sh.toneBin,
      `mouse: bin ${m.bin}, ${m.badges}; tap: bin ${tp.bin} (tone ${sh.toneBin}), ${tp.badges}; readout "${tp.readout}"`);

    // One finger dragged with the Pointer tool moves the readout and does not pan.
    const gs = await geom(page);
    const from = { x: g.box.x + g.area.x + g.area.w * 0.2, y: at.y };
    await T.gesture([from], [{ x: g.box.x + g.area.x + g.area.w * 0.7, y: at.y + 30 }], 10);
    await page.waitForTimeout(300);
    const sc = await hoverState(page);
    const gs1 = await geom(page);
    check(A, 'one finger dragged with the Pointer tool (the default) moves the readout with it and does not pan',
      gs.tool === 'pointer' && sc.shown && sc.tap === '1' && sc.bin !== tp.bin && same(gs1, gs) && gs1.drawn === gs.drawn,
      `tool ${gs.tool}; readout bin ${tp.bin} → ${sc.bin}; view ${same(gs1, gs) ? 'kept' : `${fmt(gs.x)} → ${fmt(gs1.x)}`}, draws ${gs.drawn} → ${gs1.drawn}`);

    // The page did not scroll or zoom under the plot through all of it.
    const scroll1 = await pageScroll(page);
    check(A, 'the page neither scrolls nor zooms under the plot (touch-action none on the canvas and the legend)',
      scroll1.canvas === 'none' && scroll1.legend === 'none' && scroll1.x === scroll0.x && scroll1.y === scroll0.y && scroll1.inner === scroll0.inner && scroll1.scale === 1,
      `canvas ${scroll1.canvas}, legend ${scroll1.legend}; scroll ${scroll0.x},${scroll0.y} → ${scroll1.x},${scroll1.y}, inner ${scroll0.inner} → ${scroll1.inner}, scale ${scroll1.scale}`);
  } finally {
    await T.close();
    await closeArea(A, context, page);
  }
}

/** A long press at the tone places A there (one labelled undo entry), the ring, no readout, no pan; the worker's numbers. */
async function longPress(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-press`, { viewport: PHONE, device: DEVICE, init: [HOOK] });
  const T = await toucher(page, context);
  try {
    await steady(page);
    await page.waitForTimeout(400);
    const sh = await shell(page);
    const g = await geom(page);
    // U8c-2: a long press on a callout keeps it (no A), so the press is at the tone's frequency under no callout.
    const boxes = await page.evaluate(() => (document.querySelector('[data-testid=fft-plot]')?.dataset.labels ?? '').split(';').filter(Boolean).map((s) => s.split('|').slice(1, 5).map(Number)));
    const x = pageX(g, Number(sh.toneF)) + 2;
    const fy = [0.55, 0.65, 0.75, 0.45, 0.85, 0.35, 0.25].find((f) => !boxes.some(([bx, by, bw, bh]) => {
      const px = x - g.box.x, py = g.area.y + g.area.h * f;
      return px >= bx - 6 && px <= bx + bw + 6 && py >= by - 6 && py <= by + bh + 6;
    })) ?? 0.55;
    const at = { x, y: g.box.y + g.area.y + g.area.h * fy };
    const cue0 = await cueCount(page);
    const undo0 = await undoTitle(page);
    await T.tap(at, 750);
    const a = await waitFor(page, () => cursorA(page), 3000);
    await page.waitForTimeout(250);
    const h = await hoverState(page);
    const g1 = await geom(page);
    const cue1 = await cueCount(page);
    const undo1 = await undoTitle(page);
    check(A, "a long press at the tone places cursor A on the tone's bin (the hover's peak snap) with the ring, no readout and no pan",
      a === sh.toneBin && cue1 === cue0 + 1 && !h.shown && same(g1, g) && g1.zoomed === g.zoomed,
      `A ${a} (tone ${sh.toneBin}); ring shown ${cue1 - cue0}×; readout shown ${h.shown}; view ${same(g1, g) ? 'kept' : `${fmt(g.x)} → ${fmt(g1.x)}`}`);

    // Its numbers in the dock's Cursors tab are the worker's for that bin.
    await openSheet(page, 'dock');
    await page.locator('[data-testid=fft-dock-tab-cursors]').click();
    await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=fft-cursors-tab]')?.dataset.fresh === '1'), 8000);
    const v = await page.evaluate(async () => {
      const t = document.querySelector('[data-testid=fft-cursors-tab]');
      const unit = document.querySelector('[data-testid=fft-y-unit]')?.dataset.value || 'dBFS';
      const scale = document.querySelector('[data-testid=fft-scale]')?.dataset.value || 'tone';
      const d = await window.__fft.cursors(Number(t.dataset.a), null, unit, scale);
      const want = { 'a-f': d.a?.f, 'a-level': d.a?.level, 'a-asd': d.a?.asd, 'a-nsd': d.a?.nsdDb };
      const bad = [];
      const got = [];
      for (const [k, w] of Object.entries(want)) {
        const cell = t.querySelector(`[data-testid=fft-cursor-${k}]`);
        got.push(`${k} ${cell?.textContent?.trim()}`);
        if (w === undefined || !cell || Number(cell.dataset.value) !== w) bad.push(`${k}: ${cell?.dataset.value} vs ${w}`);
      }
      return { a: t.dataset.a, bad, got };
    });
    check(A, "A's frequency, level and densities in the dock's Cursors tab equal the worker's for its bin",
      v.a === sh.toneBin && v.bad.length === 0, `A ${v.a}; ${v.bad.join('; ') || v.got.join(', ')}`);
    await page.locator('[data-testid=fft-sheet-close-dock]').click();
    await waitFor(page, async () => (await openSheetId(page)) === null, 3000);

    // One labelled undo entry: Undo takes A away, Redo puts it back.
    await page.locator('[data-testid=fft-undo]').click();
    const gone = await waitFor(page, async () => (await cursorA(page)) === '', 3000);
    await page.locator('[data-testid=fft-redo]').click();
    const back = await waitFor(page, async () => (await cursorA(page)) === sh.toneBin, 3000);
    check(A, 'the long press is one undo entry named for cursor A: Undo takes it away, Redo puts it back',
      undo0 !== undo1 && /\bA\b/.test(undo1) && !!gone && !!back, `Undo's tooltip "${undo1}" (before "${undo0}"); undone ${!!gone}, redone ${!!back}`);

    // With the Pan tool: a long press places A (Undo took it away first) and does not pan; one finger dragged pans.
    await viewButton(page, 'fft-tool-pan');
    await page.locator('[data-testid=fft-undo]').click();
    await waitFor(page, async () => (await cursorA(page)) === '', 3000);
    const p0 = await geom(page);
    await T.tap(at, 750);
    const a2 = await waitFor(page, () => cursorA(page), 3000);
    await page.waitForTimeout(250);
    const p1 = await geom(page);
    const c = centre(p1);
    await T.gesture([c], [{ x: c.x - 60, y: c.y }], 10);
    const p2 = await settled(page, p1);
    const moved = (p1.x[0] - p2.x[0]) / (span(p1.x) / p1.area.w);
    const bp = await backOnce(page, p1);
    check(A, 'with the Pan tool a long press places A without panning, and one finger dragged pans (one zoom-history entry)',
      p1.tool === 'pan' && a2 === sh.toneBin && same(p1, p0) && Math.abs(moved + 60) <= 1.5 && bp.ok,
      `tool ${p1.tool}; long press: A ${a2} (tone ${sh.toneBin}), view ${same(p1, p0) ? 'kept' : `${fmt(p0.x)} → ${fmt(p1.x)}`}; one finger panned by ${moved.toFixed(2)} px (−60); Back and nothing ${bp.ok}`);
    await viewButton(page, 'fft-tool-pointer');
  } finally {
    await T.close();
    await closeArea(`${A}-press`, context, page);
  }
}

/** A sheet's handle swipe (real touches): up makes it full, down half, down again closes it. */
async function swipe(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-sheet`, { viewport: PHONE, device: DEVICE });
  const T = await toucher(page, context);
  try {
    await openSheet(page, 'left');
    const size = () => page.evaluate(() => document.querySelector('[data-testid=fft-shell]')?.dataset.sheetSize ?? '');
    const go = async (dy) => {
      const t = await page.locator('[data-testid=fft-sheet-head-left] [data-sheet-title]').boundingBox();
      const p = { x: t.x + 10, y: t.y + t.height / 2 };
      await T.gesture([p], [{ x: p.x, y: p.y + dy }], 6);
      await page.waitForTimeout(350);
    };
    const s0 = await size();
    await go(-120);
    const s1 = await size();
    await go(120);
    const s2 = await size();
    await go(160);
    const closed = await waitFor(page, async () => (await openSheetId(page)) === null, 3000);
    check(A, "Data & Setup's handle swipe: up makes the sheet full, down half, down again closes it",
      s0 === 'half' && s1 === 'full' && s2 === 'half' && !!closed, `${s0} → ${s1} → ${s2} → ${closed ? 'closed' : await openSheetId(page)}`);
  } finally {
    await T.close();
    await closeArea(`${A}-sheet`, context, page);
  }
}

/** A tool of the view bar, in More on a phone; More is closed again by its own button (Escape would leave Text). */
async function pickTool(page, id) {
  await openMore(page);
  await page.locator(`[data-testid=fft-tool-${id}]`).click();
  await page.waitForTimeout(120);
  const more = page.locator('[data-testid=fft-phone-more]');
  if ((await more.getAttribute('aria-expanded')) === 'true') await more.click();
  await page.waitForTimeout(150);
}
const editorOpen = (page) => page.evaluate(() => {
  const e = document.querySelector('[data-testid=plotter-item-editor]');
  return e ? { kind: e.dataset.kind, item: e.dataset.item, value: e.value } : null;
});

async function notesByTouch(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-notes`, { viewport: PHONE, device: DEVICE, init: [HOOK] });
  const T = await toucher(page, context);
  const until = async (pred, ms = 5000) => (await waitFor(page, async () => { const n = await notesOf(page); return pred(n) ? n : null; }, ms)) || (await notesOf(page));
  const ids = (n) => Object.keys(n.at);
  const pg = (n, p) => ({ x: n.box.x + p.x, y: n.box.y + p.y });
  const inArea = (n, fx, fy) => ({ x: n.box.x + n.area[0] + n.area[2] * fx, y: n.box.y + n.area[1] + n.area[3] * fy });
  const near = (a, b, px) => !!a && !!b && Math.abs(a.x - b.x) <= px && Math.abs(a.y - b.y) <= px;
  const fmtP = (p) => (p ? `(${p.x.toFixed(1)}, ${p.y.toFixed(1)})` : 'none');
  try {
    await steady(page);
    await page.waitForTimeout(400);
    // The notes part loads at idle (or on a Text press): wait for it, up to 8 s.
    let n = await until((x) => x.part && x.area.length === 4 && x.area[2] > 0, 8000);
    // Pointer: a tap places nothing.
    const p0 = inArea(n, 0.3, 0.3);
    await T.tap(p0);
    await page.waitForTimeout(400);
    n = await notesOf(page);
    const ed0 = await editorOpen(page);
    check(A, 'notes: with Pointer a tap on the plot places no note', ids(n).length === 0 && !ed0, `${ids(n).length} notes, editor ${JSON.stringify(ed0)}`);

    // Text: a tap places "Note" and opens its editor; typing and Enter are one entry. The callouts' grip comes before the
    // notes', so the note goes where no callout is near (the plot's `data-labels`, canvas px).
    const labels = await page.evaluate(() => (document.querySelector('[data-testid=fft-plot]')?.dataset.labels ?? '').split(';').filter(Boolean).map((x) => x.split('|').slice(1, 5).map(Number)));
    const clear = (fx, fy) => {
      const q = inArea(n, fx, fy);
      const px = q.x - n.box.x, py = q.y - n.box.y;
      return !labels.some(([bx, by, bw, bh]) => px + 70 >= bx && px - 10 <= bx + bw && py + 25 >= by && py - 25 <= by + bh);
    };
    const spots = [];
    for (let fy = 0.1; fy <= 0.85; fy += 0.05) for (let fx = 0.05; fx <= 0.6; fx += 0.05) spots.push([fx, fy]);
    const [fx1, fy1] = spots.find(([x, y]) => clear(x, y)) ?? [0.3, 0.35];
    /** A point of a note's box (page px) under no callout (the callouts' grip would take it). */
    const grab = (nn, id) => {
      const b = nn.at[id].box;
      const free = (x, y) => !labels.some(([bx, by, bw, bh]) => x >= bx - 4 && x <= bx + bw + 4 && y >= by - 4 && y <= by + bh + 4);
      for (const fy of [0.5, 0.25, 0.75]) for (const fx of [0.5, 0.2, 0.8, 0.35, 0.65]) if (free(b.x + b.w * fx, b.y + b.h * fy)) return pg(nn, { x: b.x + b.w * fx, y: b.y + b.h * fy });
      return pg(nn, { x: b.x + b.w / 2, y: b.y + b.h / 2 });
    };
    await pickTool(page, 'text');
    const p1 = inArea(n, fx1, fy1);
    await T.tap(p1);
    const ed1 = await waitFor(page, () => editorOpen(page), 4000);
    if (ed1) {
      await page.keyboard.press('Control+A');
      await page.keyboard.type('Tap');
      await page.keyboard.press('Enter');
    }
    n = await until((x) => ids(x).length === 1 && !!Object.values(x.at)[0].box);
    const [id1] = ids(n);
    const t1 = await undoTitle(page);
    check(A, 'notes: with Text a tap places "Note" at the finger and opens its editor; typed and kept, one entry "Add note"',
      ed1?.value === 'Note' && !!id1 && near(pg(n, n.at[id1].tip), p1, 2) && t1 === 'Undo Add note', `editor ${JSON.stringify(ed1)}; ${ids(n).join(',') || 'none'} at ${fmtP(id1 && pg(n, n.at[id1].tip))} vs ${fmtP(p1)}; undo "${t1}"`);

    // Pointer: one finger on the note moves it, the view stays.
    await pickTool(page, 'pointer');
    const g0 = await geom(page);
    const from = grab(n, id1);
    const to = { x: from.x + 60, y: from.y + (fy1 > 0.6 ? -40 : 40) };
    await T.gesture([from], [to], 12);
    const dy = to.y - from.y;
    const moved = await until((x) => x.at[id1] && Math.abs(x.at[id1].tip.x - n.at[id1].tip.x - 60) <= 2);
    const g1 = await geom(page);
    const t2 = await undoTitle(page);
    const d = moved.at[id1] ? { x: moved.at[id1].tip.x - n.at[id1].tip.x, y: moved.at[id1].tip.y - n.at[id1].tip.y } : null;
    check(A, 'notes: one finger on a note (Pointer) moves it with the finger, one entry "Move note", and the view does not pan',
      !!d && Math.abs(d.x - 60) <= 2 && Math.abs(d.y - dy) <= 2 && t2 === 'Undo Move note' && same(g0, g1), `moved by ${d ? `${d.x.toFixed(1)}, ${d.y.toFixed(1)}` : 'none'} (want 60, ${dy}); undo "${t2}"; view same ${same(g0, g1)}; pressed ${fmtP(from)} on box ${JSON.stringify(n.at[id1]?.box)} at ${fmtP(n.box)}; callouts ${JSON.stringify(labels)}; area ${n.area}`);
    n = moved;

    // A long press on the note opens its editor: the ring, no cursor A, no entry.
    // R1a: on a point of the note under no callout (`grab`), as the move above: with the status note's row the plot is
    // 41 px shorter, and the moved note's centre came under a harmonic's callout, whose grip comes first (by design).
    const on = grab(n, id1);
    const cue0 = await cueCount(page);
    await T.tap(on, 750);
    const ed2 = await waitFor(page, () => editorOpen(page), 3000);
    const cue1 = await cueCount(page);
    const a2 = await cursorA(page);
    const t3 = await undoTitle(page);
    check(A, 'notes: a long press on a note opens its editor on its text, with the ring; no cursor placed, no entry',
      ed2?.value === 'Tap' && ed2.item === id1 && cue1 === cue0 + 1 && !a2 && t3 === t2, `editor ${JSON.stringify(ed2)}; ring ${cue0}→${cue1}; A "${a2}"; undo "${t3}"`);
    if (ed2) {
      await page.keyboard.press('Escape');
      await waitFor(page, async () => !(await editorOpen(page)), 3000);
    }

    // Arrow: one finger draws from the press (the tip) to the release (the tail).
    await pickTool(page, 'arrow');
    const tip = inArea(n, 0.55, 0.6);
    const tail = { x: tip.x + 70, y: tip.y - 60 };
    await T.gesture([tip], [tail], 12);
    const ed3 = await waitFor(page, () => editorOpen(page), 4000);
    if (ed3) {
      await page.keyboard.type('A1');
      await page.keyboard.press('Enter');
    }
    n = await until((x) => ids(x).length === 2);
    const id2 = ids(n).find((k) => k !== id1);
    const t4 = await undoTitle(page);
    const ar = id2 && n.at[id2];
    check(A, 'notes: with Arrow one finger draws an arrow from the press to the release (each end within 2 px) and opens its label\'s editor, one entry "Add arrow"',
      ar?.kind === 'arrow' && near(pg(n, ar.tip), tip, 2) && near(pg(n, ar.tail), tail, 2) && ed3?.kind === 'annotation' && t4 === 'Undo Add arrow',
      `${id2 ?? 'none'}: tip ${fmtP(ar && pg(n, ar.tip))} vs ${fmtP(tip)}, tail ${fmtP(ar && ar.tail && pg(n, ar.tail))} vs ${fmtP(tail)}; editor ${JSON.stringify(ed3)}; undo "${t4}"`);

    // Two fingers, the first on a note (with Arrow, which would also draw): still a pinch.
    await pickTool(page, 'pointer');
    // The document's notes (the session flushed): a zoomed view may leave a note outside the plot's places.
    const docNotes = async () => {
      await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
      return page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('ys.fft.session.v1') ?? '{}')?.doc?.notes ?? null));
    };
    const doc0 = await docNotes();
    const g2 = await geom(page);
    const f1 = grab(n, id1);
    const c = { x: f1.x + 40, y: f1.y };
    const start = [f1, { x: c.x + 40, y: c.y }];
    const end = [{ x: f1.x - 40, y: f1.y }, { x: c.x + 80, y: c.y }];
    await T.gesture(start, end, 12);
    const g3 = await settled(page, g2);
    await page.waitForTimeout(200);
    const doc1 = await docNotes();
    const t5 = await undoTitle(page);
    const zoomed = span(g3.x) < span(g2.x) * 0.9;
    check(A, 'notes: two fingers, the first on a note, still pinch: the view zooms in X, the document’s two notes unchanged, no entry',
      zoomed && doc1 === doc0 && (JSON.parse(doc1) ?? []).length === 2 && t5 === t4, `X ${fmt(g2.x)} → ${fmt(g3.x)}; notes same ${doc1 === doc0} (${(JSON.parse(doc1) ?? []).length}); undo "${t5}"`);
  } finally {
    await T.close();
    await closeArea(`${A}-notes`, context, page);
  }
}

export async function runTouch(browser, base) {
  await gestures(browser, base);
  await longPress(browser, base);
  await swipe(browser, base);
  await notesByTouch(browser, base);
}
