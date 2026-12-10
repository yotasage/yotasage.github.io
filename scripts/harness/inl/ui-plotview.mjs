// V4b-1: area plotview. Zoom and pan on every chart kind of the stage (usePlotView.ts, plotViews.ts): a plain wheel
// changes nothing and shows the hint; Ctrl+wheel and Shift+wheel zoom and pan X about the pointer (the value under the
// pointer stays within 1 px), Ctrl+Shift+wheel and Alt+wheel Y; Back and Forward step through the views and Fit shows
// everything again; the Zoom box tool gives the boxed domain (within 1 px of the box). On the example (Sweep, Transfer,
// INL, DNL, DNL histogram and every More ▾ kind it offers), the drift fixture (Drift model, Auxiliary), the owner's
// A0/B0 (Bits, Averaging; skipped when not found) and the ADC fixture (code histogram, transition levels). On INL: the
// keys (V H Z R Y B Shift+B + -), Space-drag, middle-drag, the Pan tool, double-click, Alt-box, and a zoomed figure's
// SVG export with the screen's X domain. Each chart box carries `data-view-panels` (written with each frame).
// Called by ui.mjs with its helpers.
import { chartTab, stripKinds, untilOffered } from './ui-strip.mjs';
import { sourceId } from './ui-compare.mjs';
import { grab, text } from './ui-exports.mjs';
import { checkLooks, looksSession } from './ui-plotlooks.mjs';
import { checkLongLegend, checkReadout } from './ui-legendfit.mjs';
import { checkDrag, checkPresses, phoneTouch, sweepDrag } from './ui-dragzoom.mjs';

/** Longer than MERGE_GAP_MS (600 ms), so each gesture is its own history entry. */
const GAP = 700;
const CHART = '[data-testid=inl-chart]';
const ADC = '[data-testid=inl-adc-chart]';
const SWEEP = '[data-testid=inl-overview-canvas]';

/** The panels of a chart box as last drawn, the box's rect on the page and the raw attribute. */
const panelsOf = (page, sel) =>
  page.evaluate((sel) => {
    let e = document.querySelector(sel);
    if (!e) return null;
    if (!e.dataset.viewPanels && e.parentElement?.dataset.viewPanels) e = e.parentElement;
    if (!e.dataset.viewPanels || e.clientWidth < 40) return null;
    const r = e.getBoundingClientRect();
    const panels = e.dataset.viewPanels.split(';').map((s) => {
      const [id, ...n] = s.split(',');
      const [x, y, w, h, x0, x1, y0, y1, xl, yl] = n.map(Number);
      return { id, x, y, w, h, x0, x1, y0, y1, xLog: xl === 1, yLog: yl === 1 };
    });
    return { rect: { x: r.left, y: r.top }, panels, sig: e.dataset.viewPanels };
  }, sel);

/** The panel a check works on: `main` (or a lane), else the largest that takes a y view. */
const mainOf = (S) => S.panels.find((p) => p.id === 'main') ?? [...S.panels].filter((p) => p.id !== 'map').sort((a, b) => b.w * b.h - a.w * a.h)[0];
const panel = (S, id) => S?.panels.find((p) => p.id === id) ?? null;
const lg = (v, log) => (log ? Math.log10(v) : v);
const ex = (v, log) => (log ? Math.pow(10, v) : v);
/** Local px of a value on a panel's axis, and the value at a local px. */
const pxOf = (p, v, axis) =>
  axis === 'x' ? p.x + ((lg(v, p.xLog) - lg(p.x0, p.xLog)) / (lg(p.x1, p.xLog) - lg(p.x0, p.xLog))) * p.w : p.y + p.h - ((lg(v, p.yLog) - lg(p.y0, p.yLog)) / (lg(p.y1, p.yLog) - lg(p.y0, p.yLog))) * p.h;
const valOf = (p, px, axis) =>
  axis === 'x' ? ex(lg(p.x0, p.xLog) + ((px - p.x) / p.w) * (lg(p.x1, p.xLog) - lg(p.x0, p.xLog)), p.xLog) : ex(lg(p.y0, p.yLog) + ((p.y + p.h - px) / p.h) * (lg(p.y1, p.yLog) - lg(p.y0, p.yLog)), p.yLog);
const span = (p, axis) => (axis === 'x' ? lg(p.x1, p.xLog) - lg(p.x0, p.xLog) : lg(p.y1, p.yLog) - lg(p.y0, p.yLog));
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const dom = (p) => (p ? `x ${p.x0.toPrecision(6)}…${p.x1.toPrecision(6)}, y ${p.y0.toPrecision(6)}…${p.y1.toPrecision(6)}` : 'none');

/** Waits until the box's panels differ from `sig` (or, `same` true, equal `sig`); the panels, or null at the limit. */
async function until(page, sel, sig, same = false, ms = 4000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const S = await panelsOf(page, sel);
    if (S && (S.sig === sig) === same) return S;
    await page.waitForTimeout(40);
  }
  return null;
}

/** Waits until the box has panels; null at the limit. */
async function ready(page, sel, ms = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const S = await panelsOf(page, sel);
    if (S && S.panels.length && S.panels.every((p) => p.w > 10 && Number.isFinite(p.x0 + p.x1 + p.y0 + p.y1))) return S;
    await page.waitForTimeout(60);
  }
  return null;
}

async function wheelWith(page, mods, dy) {
  for (const m of mods) await page.keyboard.down(m);
  await page.mouse.wheel(0, dy);
  for (const m of [...mods].reverse()) await page.keyboard.up(m);
}

/** Fits the chart shown (the Fit button) and waits until the frame is drawn; the fitted panels. */
async function fitted(page, sel) {
  await page.click('[data-testid=inl-tool-v]');
  await page.click('[data-testid=inl-fit]');
  await page.waitForTimeout(250);
  return ready(page, sel);
}

/** A wheel gesture over `p` at fractions (fx, fy) of its plot; the panels before and after. */
async function wheelAt(page, sel, id, fx, fy, mods, dy) {
  await page.waitForTimeout(GAP);
  const S = await panelsOf(page, sel);
  const q = panel(S, id);
  const lx = q.x + fx * q.w;
  const ly = q.y + fy * q.h;
  await page.mouse.move(S.rect.x + lx, S.rect.y + ly);
  await wheelWith(page, mods, dy);
  const T = await until(page, sel, S.sig);
  return { S, q, lx, ly, T, q2: panel(T, id) };
}

/** The checks every chart kind gets (see the file's comment). */
async function checkChart(h, page, sel, label) {
  const { ok } = h;
  const A = await fitted(page, sel);
  if (!A) {
    ok(false, `${label}: the chart is drawn with its panels`, 'no data-view-panels');
    return;
  }
  const p0 = mainOf(A);
  const id = p0.id;
  // Plain wheel: nothing changes, the hint shows.
  await page.evaluate(() => document.querySelector('[data-testid=inl-view-hint]')?.remove());
  await page.mouse.move(A.rect.x + p0.x + p0.w * 0.3, A.rect.y + p0.y + p0.h * 0.4);
  await page.mouse.wheel(0, 120);
  const hint = await page.waitForSelector('[data-testid=inl-view-hint]', { timeout: 2000 }).then(() => true, () => false);
  await page.waitForTimeout(200);
  const B = await panelsOf(page, sel);
  ok(hint && B?.sig === A.sig, `${label}: a plain wheel changes nothing and shows "Ctrl+wheel to zoom, Shift+wheel to pan"`, `hint ${hint}, ${B?.sig === A.sig ? 'same view' : `view moved to ${dom(panel(B, id))}`}`);

  // Ctrl+wheel zooms X about the pointer.
  let r = await wheelAt(page, sel, id, 0.3, 0.4, ['Control'], -240);
  let v = valOf(r.q, r.lx, 'x');
  let d = r.q2 ? Math.abs(pxOf(r.q2, v, 'x') - r.lx) : NaN;
  ok(r.q2 && d <= 1 && span(r.q2, 'x') < span(r.q, 'x') * 0.9, `${label}: Ctrl+wheel zooms X about the pointer (the value under it moves ${d.toFixed(2)} px)`, `${dom(r.q)} → ${dom(r.q2)}`);
  // Shift+wheel pans X by 0.12 of the span per 100 px of wheel (the plotter's rule), the span kept.
  r = await wheelAt(page, sel, id, 0.6, 0.5, ['Shift'], 100);
  const sh = r.q2 ? (lg(r.q2.x0, r.q.xLog) - lg(r.q.x0, r.q.xLog)) / span(r.q, 'x') : NaN;
  ok(r.q2 && near(sh, 0.12, 0.12 / r.q.w + 1e-6) && near(span(r.q2, 'x'), span(r.q, 'x'), Math.abs(span(r.q, 'x')) * 1e-9), `${label}: Shift+wheel pans X by 0.12 of the span, the span kept`, `moved ${(sh * 100).toFixed(2)} % of the span; ${dom(r.q2)}`);
  // Ctrl+Shift+wheel zooms Y about the pointer.
  r = await wheelAt(page, sel, id, 0.5, 0.3, ['Control', 'Shift'], -240);
  v = valOf(r.q, r.ly, 'y');
  d = r.q2 ? Math.abs(pxOf(r.q2, v, 'y') - r.ly) : NaN;
  ok(r.q2 && d <= 1 && span(r.q2, 'y') < span(r.q, 'y') * 0.9 && near(r.q2.x0, r.q.x0, 1e-9 * Math.abs(r.q.x0 || 1)), `${label}: Ctrl+Shift+wheel zooms Y about the pointer (the value under it moves ${d.toFixed(2)} px)`, `${dom(r.q)} → ${dom(r.q2)}`);
  const yz = r.T;
  // Alt+wheel pans Y, the span kept.
  r = await wheelAt(page, sel, id, 0.5, 0.5, ['Alt'], 100);
  ok(r.q2 && Math.abs(lg(r.q2.y0, r.q.yLog) - lg(r.q.y0, r.q.yLog)) > span(r.q, 'y') * 0.05 && near(span(r.q2, 'y'), span(r.q, 'y'), Math.abs(span(r.q, 'y')) * 1e-9), `${label}: Alt+wheel pans Y, the span kept`, dom(r.q2));
  const yp = r.T;
  // Back and Forward.
  await page.click('[data-testid=inl-view-back]');
  const bk = await until(page, sel, yz?.sig, true);
  await page.click('[data-testid=inl-view-fwd]');
  const fw = await until(page, sel, yp?.sig, true);
  ok(!!bk && !!fw, `${label}: Back shows the view before the last change and Forward the one after it`, `back ${!!bk}, forward ${!!fw}`);
  // Fit.
  await page.click('[data-testid=inl-fit]');
  const ft = await until(page, sel, A.sig, true);
  ok(!!ft, `${label}: Fit shows everything again (the first view)`, ft ? dom(panel(ft, id)) : dom(panel(await panelsOf(page, sel), id)));

  // Zoom box: the boxed domain within 1 px of the box.
  await page.click('[data-testid=inl-tool-z]');
  await page.waitForTimeout(GAP);
  const S = await panelsOf(page, sel);
  const q = panel(S, id);
  const bx = [q.x + q.w * 0.25, q.x + q.w * 0.6];
  const by = [q.y + q.h * 0.2, q.y + q.h * 0.7];
  await page.mouse.move(S.rect.x + bx[0], S.rect.y + by[0]);
  await page.mouse.down();
  await page.mouse.move(S.rect.x + (bx[0] + bx[1]) / 2, S.rect.y + (by[0] + by[1]) / 2, { steps: 3 });
  await page.mouse.move(S.rect.x + bx[1], S.rect.y + by[1], { steps: 3 });
  await page.mouse.up();
  const Z = await until(page, sel, S.sig);
  const z = panel(Z, id);
  const ex0 = z ? Math.max(Math.abs(pxOf(q, z.x0, 'x') - bx[0]), Math.abs(pxOf(q, z.x1, 'x') - bx[1])) : NaN;
  const ey0 = z ? Math.max(Math.abs(pxOf(q, z.y1, 'y') - by[0]), Math.abs(pxOf(q, z.y0, 'y') - by[1])) : NaN;
  const yFixed = id === 'map';
  ok(z && ex0 <= 1 && (yFixed || ey0 <= 1), `${label}: the Zoom box gives the boxed domain (X within ${ex0.toFixed(2)} px, Y within ${ey0.toFixed(2)} px of the box)`, dom(z));
  await page.click('[data-testid=inl-tool-v]');
  await page.click('[data-testid=inl-fit]');
  await until(page, sel, A.sig, true);
}

/** The INL chart's keys, the other drags, double-click and the zoomed figure's SVG export. */
async function checkKeys(h, page, label) {
  const { ok } = h;
  const sel = CHART;
  const A = await fitted(page, sel);
  const id = mainOf(A).id;
  const p0 = panel(A, id);
  const focusChart = () => page.locator(CHART).focus();
  await focusChart();
  const toolOf = () => page.evaluate(() => document.querySelector('[data-testid=inl-view-tools]')?.dataset.tool);
  await page.keyboard.press('z');
  const tz = await toolOf();
  await page.keyboard.press('h');
  const th = await toolOf();
  await page.keyboard.press('v');
  const tv = await toolOf();
  const radios = await page.evaluate(() => ['v', 'h', 'z'].map((k) => document.querySelector(`[data-testid=inl-tool-${k}]`)?.getAttribute('aria-checked')).join(','));
  ok(tz === 'zoom' && th === 'pan' && tv === 'select' && radios === 'true,false,false', `${label}: Z, H and V choose the Zoom box, Pan and Select tools (a radio group)`, `${tz}, ${th}, ${tv}; ${radios}`);
  // + and - about the centre, R fits.
  await page.keyboard.press('+');
  const P = await until(page, sel, A.sig);
  const pp = panel(P, id);
  const cx = pp ? (pp.x0 + pp.x1) / 2 : NaN;
  ok(pp && span(pp, 'x') < span(p0, 'x') * 0.9 && near(cx, (p0.x0 + p0.x1) / 2, span(p0, 'x') * 1e-6), `${label}: + zooms in about the centre`, dom(pp));
  await page.waitForTimeout(GAP);
  await page.keyboard.press('-');
  const M = await until(page, sel, P?.sig);
  const pm = panel(M, id);
  ok(pm && near(span(pm, 'x'), span(p0, 'x'), span(p0, 'x') * 1e-6), `${label}: - zooms out by the same step`, dom(pm));
  await page.keyboard.press('b');
  const bk = await until(page, sel, P?.sig, true);
  await page.keyboard.press('Shift+B');
  const fw = await until(page, sel, M?.sig, true);
  ok(!!bk && !!fw, `${label}: B and Shift+B go back and forward`, `back ${!!bk}, forward ${!!fw}`);
  await page.keyboard.press('r');
  ok(!!(await until(page, sel, A.sig, true)), `${label}: R fits`);
  // Y fits y over the x in view: after an X zoom and a Y zoom far in, Y widens y again to the data in view (5 % room),
  // no wider than the whole chart's with that room, and leaves x as it is.
  const rz = await wheelAt(page, sel, id, 0.2, 0.5, ['Control'], -480);
  const ry = await wheelAt(page, sel, id, 0.5, 0.5, ['Control', 'Shift'], -900);
  await focusChart();
  await page.keyboard.press('y');
  const Yf = await until(page, sel, ry.T?.sig);
  const py = panel(Yf, id);
  ok(py && ry.q2 && span(py, 'y') > span(ry.q2, 'y') * 1.5 && span(py, 'y') <= span(p0, 'y') * 1.25 && near(py.x0, rz.q2.x0, Math.abs(rz.q2.x0) * 1e-9 + 1e-12), `${label}: Y fits Y over the X in view`, `${dom(ry.q2)} → ${dom(py)}`);
  await page.keyboard.press('r');
  await until(page, sel, A.sig, true);

  // The drags: Space held, the middle button and the Pan tool each move X by the drag (within 1 px).
  const drag = async (how) => {
    await page.waitForTimeout(GAP);
    const S = await panelsOf(page, sel);
    const q = panel(S, id);
    const x0 = S.rect.x + q.x + q.w * 0.5;
    const y0 = S.rect.y + q.y + q.h * 0.5;
    const v0 = valOf(q, q.x + q.w * 0.5, 'x');
    await page.mouse.move(x0, y0);
    if (how === 'space') {
      await focusChart();
      await page.keyboard.down('Space');
    }
    if (how === 'tool') await page.click('[data-testid=inl-tool-h]');
    if (how === 'tool') await page.mouse.move(x0, y0);
    await page.mouse.down({ button: how === 'middle' ? 'middle' : 'left' });
    await page.mouse.move(x0 - 40, y0, { steps: 4 });
    await page.mouse.move(x0 - 80, y0, { steps: 4 });
    await page.mouse.up({ button: how === 'middle' ? 'middle' : 'left' });
    if (how === 'space') await page.keyboard.up('Space');
    if (how === 'tool') await page.click('[data-testid=inl-tool-v]');
    const T = await until(page, sel, S.sig);
    const t = panel(T, id);
    const dpx = t ? pxOf(t, v0, 'x') - (q.x + q.w * 0.5) : NaN;
    const pick = await page.evaluate(() => document.querySelector('[data-testid=inl-chart]')?.dataset.pick ?? '');
    return { ok: !!t && near(dpx, -80, 1), dpx, pick };
  };
  const pick0 = await page.evaluate(() => document.querySelector('[data-testid=inl-chart]')?.dataset.pick ?? '');
  for (const how of ['space', 'middle', 'tool']) {
    const r = await drag(how);
    ok(r.ok && r.pick === pick0, `${label}: ${how === 'space' ? 'Space+drag' : how === 'middle' ? 'middle-drag' : 'a drag with the Pan tool'} pans with the pointer and picks no code`, `moved ${r.dpx.toFixed(2)} px for an 80 px drag; pick ${r.pick || 'none'}`);
  }
  // Double-click fits.
  const S = await panelsOf(page, sel);
  await page.mouse.dblclick(S.rect.x + p0.x + p0.w * 0.5, S.rect.y + p0.y + p0.h * 0.5);
  ok(!!(await until(page, sel, A.sig, true)), `${label}: double-click fits`);
  // Alt-box zooms out (the box's inverse).
  await page.click('[data-testid=inl-tool-z]');
  await page.waitForTimeout(GAP);
  await page.keyboard.down('Alt');
  await page.mouse.move(A.rect.x + p0.x + p0.w * 0.25, A.rect.y + p0.y + p0.h * 0.25);
  await page.mouse.down();
  await page.mouse.move(A.rect.x + p0.x + p0.w * 0.75, A.rect.y + p0.y + p0.h * 0.75, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Alt');
  const O = await until(page, sel, A.sig);
  const po = panel(O, id);
  ok(po && near(span(po, 'x'), span(p0, 'x') * 2, span(p0, 'x') * 0.02), `${label}: Alt+box zooms out (a box over half the plot doubles the span)`, dom(po));
  await page.click('[data-testid=inl-tool-v]');
  await page.click('[data-testid=inl-fit]');
  await until(page, sel, A.sig, true);

  // A zoomed figure's SVG export has the screen's X domain.
  await page.click('[data-testid=inl-tool-z]');
  await page.mouse.move(A.rect.x + p0.x + p0.w * 0.2, A.rect.y + p0.y + p0.h * 0.1);
  await page.mouse.down();
  await page.mouse.move(A.rect.x + p0.x + p0.w * 0.55, A.rect.y + p0.y + p0.h * 0.9, { steps: 4 });
  await page.mouse.up();
  await page.click('[data-testid=inl-tool-v]');
  const Zs = await until(page, sel, A.sig);
  const zs = panel(Zs, id);
  const svg = text(await grab(page, '[data-testid=inl-chart-export-svg]', '[data-testid=inl-chart-export]'));
  const got = svgXDomain(svg);
  // Each x tick label sits where the screen's domain puts its value in the SVG's plot, within the tick snapping
  // (`round(x) + 0.5`, so 0.5 px, plus the SVG's 0.01 rounding).
  const dev = zs && got ? Math.max(...got.row.map(([x, v]) => Math.abs(x - (got.clip[0] + ((v - zs.x0) / (zs.x1 - zs.x0)) * got.clip[2])))) : NaN;
  ok(got && got.row.length >= 3 && dev <= 0.52, `${label}: a zoomed chart's SVG export has the screen's X domain (its ${got?.row.length ?? 0} x ticks within ${dev.toFixed(2)} SVG px of where the screen's domain puts them)`, `screen ${zs?.x0.toFixed(3)}…${zs?.x1.toFixed(3)}; SVG ticks ${got ? got.row.map((q) => q[1]).join(', ') : 'not read'}`);
  await page.click('[data-testid=inl-fit]');
  await until(page, sel, A.sig, true);
}

/** On a zoomed Sweep, a range drag (Select tool) takes the times under the pointer on the zoomed axis. */
async function sweepRange(h, page) {
  const { ok } = h;
  const used = () => page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-ov-used]')].map((u) => ({ kept: +u.dataset.kept, range: +u.dataset.range })));
  const A = await fitted(page, SWEEP);
  const lane = A.panels[0];
  const u0 = await used();
  const r = await wheelAt(page, SWEEP, lane.id, 0.5, 0.5, ['Control'], -900);
  const z = r.q2;
  if (!z) {
    ok(false, 'example Sweep: a range drag on the zoomed axis', 'the zoom did not draw');
    return;
  }
  const S = await panelsOf(page, SWEEP);
  const f0 = 0.3;
  const f1 = 0.6;
  await page.mouse.move(S.rect.x + z.x + z.w * f0, S.rect.y + z.y + z.h * 0.5);
  await page.mouse.down();
  await page.mouse.move(S.rect.x + z.x + z.w * 0.45, S.rect.y + z.y + z.h * 0.5, { steps: 4 });
  await page.mouse.move(S.rect.x + z.x + z.w * f1, S.rect.y + z.y + z.h * 0.5, { steps: 4 });
  await page.mouse.up();
  const t0 = Date.now();
  let u1 = null;
  while (Date.now() - t0 < 20000) {
    u1 = await used();
    if (u1.length && u1.every((u) => u.range > 0)) break;
    await page.waitForTimeout(100);
  }
  await idle(page);
  u1 = await used();
  // The share of each log kept is the dragged time over the log's time (the fitted span holds 1 % room each side).
  const want = ((f1 - f0) * (z.x1 - z.x0)) / ((lane.x1 - lane.x0) / 1.02);
  const got = u1.map((u, i) => u.kept / (u0[i].kept || 1));
  const S2 = await panelsOf(page, SWEEP);
  ok(u1.length > 0 && got.every((g) => Math.abs(g - want) < 0.03) && near(S2.panels[0].x0, z.x0, 1e-6 * Math.abs(z.x1 - z.x0)) && near(S2.panels[0].x1, z.x1, 1e-6 * Math.abs(z.x1 - z.x0)), 'example Sweep: on the zoomed axis a range drag keeps the readings under the dragged span (the zoomed time axis stays)', `kept ${got.map((g) => (g * 100).toFixed(1)).join(', ')} % of the readings, the drag spans ${(want * 100).toFixed(1)} % of the log`);
  await page.keyboard.press('Control+z');
  await idle(page);
  await page.click('[data-testid=inl-fit]');
}

/**
 * The x tick labels of an SVG chart (numbers in the first row under the first clip rect) as [x, value], with x less
 * the 0.5 the charts add to draw crisp 1 px ticks (`round(x) + 0.5`), and that clip rect [x, y, w, h].
 */
export function svgXDomain(svg) {
  const c = /<clipPath[^>]*><rect x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"/.exec(svg);
  if (!c) return null;
  const clip = c.slice(1).map(Number);
  const [cx, cy, cw, ch] = clip;
  const rows = new Map();
  for (const m of svg.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)"[^>]*>([^<]*)<\/text>/g)) {
    const x = +m[1];
    const y = +m[2];
    const t = m[3].replace(/−/g, '-').trim();
    if (!/^-?\d+(\.\d+)?$/.test(t) || y <= cy + ch || x < cx - 1 || x > cx + cw + 1) continue;
    const k = Math.round(y);
    if (!rows.has(k)) rows.set(k, []);
    rows.get(k).push([x - 0.5, +t]);
  }
  const row = [...rows.entries()].filter(([, r]) => r.length >= 3).sort((a, b) => a[0] - b[0])[0]?.[1];
  return row ? { clip, row } : null;
}

const idle = (page, ms = 60000) => page.waitForFunction(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy === 'false', null, { timeout: ms, polling: 100 }).then(() => true, () => false);

export async function areaPlotview(browser, base, flags, h) {
  console.log('\n=== area plotview');
  const { ok, openPage, waitSummary } = h;

  // The example: the Sweep, the results charts and every More ▾ kind offered.
  const o = await openPage(browser, base);
  const page = o.page;
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2, chip: false });
  if (await page.locator('[data-testid=inl-pair-accept]').count()) {
    await page.click('[data-testid=inl-pair-accept]');
    await waitSummary(page, { pair: true, chip: false });
  }
  await idle(page);
  await page.click('[data-testid=inl-chart-tab-sweep]');
  await checkChart(h, page, SWEEP, 'example Sweep');
  await checkLooks(h, page, SWEEP, 'example Sweep');
  await sweepRange(h, page);
  await sweepDrag(h, page);
  const kinds = await stripKinds(page);
  // P4: drag zoom on Transfer, INL, DNL, the histogram and the first More ▾ chart.
  const results = ['transfer', 'inl', 'dnl', 'hist'];
  const dragKinds = [...results, kinds.find((k) => !results.includes(k))].filter(Boolean);
  for (const k of kinds) {
    if (!(await chartTab(page, k))) continue;
    if (!(await ready(page, CHART))) {
      ok(false, `example ${k}: the chart is drawn`, 'no panels');
      continue;
    }
    await checkChart(h, page, CHART, `example ${k}`);
    await checkLooks(h, page, CHART, `example ${k}`);
    if (dragKinds.includes(k)) await checkDrag(h, page, CHART, `example ${k}`, { pick: results.includes(k) });
  }
  ok(dragKinds.length === 5, 'example: drag zoom is checked on Transfer, INL, DNL, the histogram and a More ▾ chart', dragKinds.join(', '));
  await chartTab(page, 'inl');
  await ready(page, CHART);
  await checkKeys(h, page, 'example INL');
  await checkPresses(h, page);
  // V6a: the hover readout clear of the legend.
  await checkReadout(h, page, h.OUT, h.join);
  // Views are kept per chart key while the page is open: a zoomed DNL is still zoomed after a visit to INL.
  await chartTab(page, 'dnl');
  const D = await ready(page, CHART);
  const dm = mainOf(D);
  await page.mouse.move(D.rect.x + dm.x + dm.w * 0.5, D.rect.y + dm.y + dm.h * 0.5);
  await wheelWith(page, ['Control'], -240);
  const Dz = await until(page, CHART, D.sig);
  await chartTab(page, 'inl');
  await ready(page, CHART);
  await chartTab(page, 'dnl');
  const Dk = await until(page, CHART, Dz?.sig, true);
  ok(!!Dz && !!Dk, 'example: each chart keeps its own view (DNL still zoomed after INL)');
  await page.click('[data-testid=inl-fit]');
  ok(o.rec.errors.length === 0, 'example: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
  // V4b-2: Show ▾ and the legend, the session file, a reload, the link, the screenshots.
  await looksSession(h, browser, base);
  // V6a (BL430): a long legend folds into "+ n more".
  await checkLongLegend(h, browser, base, h.OUT, h.join);

  // The drift fixture: Drift model and Auxiliary.
  const df = await openPage(browser, base, {}, '?inlFixture=drift');
  const dp = df.page;
  await dp.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length >= 5, null, { timeout: 30000 });
  await idle(dp);
  const logId = (name) => dp.evaluate((name) => document.querySelector(`[data-testid=inl-log][data-name="${name}"]`)?.dataset.logId ?? null, name);
  await dp.evaluate(() => document.querySelector('[data-testid=inl-log][data-name="D"]')?.querySelector('[data-testid=inl-log-name]')?.click());
  const choose = async (id, value) => {
    const sec = id === 'combine' ? 'linearity' : 'links';
    const open = await dp.evaluate((s) => document.querySelector(`[data-testid=inl-inspector] [data-section=${s}]`)?.open ?? false, sec);
    if (!open) await dp.click(`[data-testid=inl-inspector] [data-section=${sec}] summary`);
    const f = dp.locator(`[data-testid=inl-set-${id}]`);
    await f.scrollIntoViewIfNeeded();
    await f.selectOption(value);
    await dp.waitForTimeout(150);
    await idle(dp);
  };
  await choose('combine', 'drift');
  const srcD = await sourceId(dp, 'D');
  if (srcD && (await dp.locator('[data-testid=inl-chart-source]').count())) await dp.selectOption('[data-testid=inl-chart-source]', srcD);
  if (await untilOffered(dp, 'model', true)) {
    await chartTab(dp, 'model');
    if (await ready(dp, CHART)) {
      await checkChart(h, dp, CHART, 'drift fixture model');
      await checkLooks(h, dp, CHART, 'drift fixture model');
    }
  } else ok(false, 'drift fixture: the Drift model tab is offered');
  await choose('link-auxiliary', await logId('T'));
  if (await untilOffered(dp, 'aux', true)) {
    await chartTab(dp, 'aux');
    if (await ready(dp, CHART)) {
      await checkChart(h, dp, CHART, 'drift fixture aux');
      await checkLooks(h, dp, CHART, 'drift fixture aux');
    } else ok(false, 'drift fixture: the Auxiliary chart is drawn');
  } else ok(false, 'drift fixture: the Auxiliary tab is offered');
  ok(df.rec.errors.length === 0, 'drift fixture: no page error', df.rec.errors.slice(0, 3).join(' '));
  await df.context.close();

  // The owner's logs: Bits and Averaging.
  const a0p = h.join(h.ownerDir, 'A0.CSV');
  const b0p = h.join(h.ownerDir, 'B0.CSV');
  if (h.existsSync(a0p) && h.existsSync(b0p)) {
    const ow = await openPage(browser, base);
    await h.dropFiles(ow.page, [
      { name: 'A0.CSV', b64: h.readFileSync(a0p).toString('base64') },
      { name: 'B0.CSV', b64: h.readFileSync(b0p).toString('base64') },
    ]);
    await waitSummary(ow.page, { logs: 2 });
    const srcA = await sourceId(ow.page, 'A');
    if (srcA) await ow.page.selectOption('[data-testid=inl-chart-source]', srcA);
    for (const k of ['bits', 'allan']) {
      if (!(await untilOffered(ow.page, k, true))) {
        ok(false, `owner A: the ${k} tab is offered`);
        continue;
      }
      await chartTab(ow.page, k);
      if (await ready(ow.page, CHART)) {
        await checkChart(h, ow.page, CHART, `owner A ${k}`);
        await checkLooks(h, ow.page, CHART, `owner A ${k}`);
      } else ok(false, `owner A ${k}: the chart is drawn`);
    }
    ok(ow.rec.errors.length === 0, 'owner: no page error', ow.rec.errors.slice(0, 3).join(' '));
    await ow.context.close();
  } else console.log(`NOTE owner's logs not found at ${h.ownerDir}: Bits and Averaging are skipped`);

  // The ADC fixture: code histogram and transition levels.
  const ad = await openPage(browser, base, {}, '?inlFixture=adc');
  const ap = ad.page;
  await ap.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length >= 3, null, { timeout: 60000 }).catch(() => {});
  await idle(ap, 90000);
  const adcSrc = await ap.evaluate(() => [...document.querySelectorAll('[data-testid=inl-chart-source] option[data-adc]')].find((q) => /sine/.test(q.textContent))?.value ?? document.querySelector('[data-testid=inl-chart-source] option[data-adc]')?.value ?? null);
  if (adcSrc) await ap.selectOption('[data-testid=inl-chart-source]', adcSrc);
  await ap.waitForSelector('[data-testid=inl-adc-tab-hist]', { timeout: 30000 }).catch(() => {});
  for (const k of ['hist', 'trans']) {
    const tb = ap.locator(`[data-testid=inl-adc-tab-${k}]`);
    if (!(await tb.count())) {
      ok(false, `adc ${k}: the tab is there`);
      continue;
    }
    await tb.click();
    await ap.waitForFunction((k) => document.querySelector('[data-testid=inl-adc-chart]')?.dataset.kind === k, k, { timeout: 15000 }).catch(() => {});
    if (await ready(ap, ADC)) {
      await checkChart(h, ap, ADC, `adc ${k}`);
      await checkLooks(h, ap, ADC, `adc ${k}`);
      await checkDrag(h, ap, ADC, `adc ${k}`, { pick: true });
    } else ok(false, `adc ${k}: the chart is drawn`);
  }
  ok(ad.rec.errors.length === 0, 'adc fixture: no page error', ad.rec.errors.slice(0, 3).join(' '));
  await ad.context.close();
  // P4: one finger in Select on a phone neither zooms nor pans; two fingers pan.
  await phoneTouch(h, browser, base);
}

export { dom, fitted, GAP, mainOf, panel, panelsOf, pxOf, ready, until };
