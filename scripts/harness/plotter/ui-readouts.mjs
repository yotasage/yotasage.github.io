// npm run ui, areas "readouts" and "readoutsnb" (U4b, design.md §7 Readouts D18 and Minimap F20, §8 Motion D19): the
// crosshair shows its X value in a badge on the X axis and one badge per visible trace on its Y axis in the trace's
// colour, with the core's hover answer's values (`window.__plotter.hover`); A and B get their X badges and the status
// line keeps only the deltas; the measurement chips of the active trace sit along the plot's bottom and a click opens
// that measurement in the dock; the floating bar of a selection never covers the minimap or the chips at 1024 and
// 1440 px, also dragged to the bottom; the minimap's shaded and unshaded parts differ by ≥ 1.5:1 in Dark; Fit lands
// with no animation frames under reduced motion and takes about 150 ms without, and a wheel during it ends it at once.
// The badges are drawn on the overlay canvas; the page writes their values and boxes to its `data-badges` attribute.
// "readoutsnb" repeats the badges and the chips in Norwegian.

import { expect, note, section } from './lib.mjs';
import { CANVAS, HOST, closeArea, frames, openArea, readState, waitFor, whenIdle } from './ui-lib.mjs';

const OVERLAY = CANVAS; // the overlay canvas, which carries `data-badges`
const CHIPS = '[data-testid=plotter-meas-chips]';
const BAR = '[data-testid=plotter-floating-selection-bar]';
const MINIMAP = '[data-testid=plotter-overview-minimap]';

const PREFIX = { p: 1e-12, n: 1e-9, 'µ': 1e-6, u: 1e-6, m: 1e-3, '': 1, k: 1e3, M: 1e6, G: 1e9 };
/** A number from formatEng's text ("12.34 µs", "-1.5 V", "0.25"); NaN when it is not one. */
function parseEng(text) {
  const m = /^(-?[\d.]+(?:e[-+]?\d+)?)\s*([pnµumkMG]?)/.exec(text.trim().replace('−', '-'));
  if (!m) return Number.NaN;
  const rest = text.trim().slice(m[0].length);
  // A lone prefix letter that is the unit itself (e.g. "m" for metres) is rare here; "s", "V", "A", "Hz" follow it.
  const scale = m[2] && (rest.length > 0 || text.trim().endsWith(m[2])) ? PREFIX[m[2]] : 1;
  return Number(m[1]) * scale;
}
const near = (a, b) => Math.abs(a - b) <= Math.max(1e-12, Math.abs(b) * 6e-4);

async function badges(page) {
  const said = await page.locator(OVERLAY).getAttribute('data-badges').catch(() => null);
  if (!said) return [];
  return said.split(';').map((s) => {
    const [axis, of, text, x, y, w, bg] = s.split('|');
    return { axis, of, text, x: +x, y: +y, w: +w, h: 16, bg };
  });
}
const rect = (page, sel) => page.evaluate((s) => {
  const r = document.querySelector(s)?.getBoundingClientRect();
  return r && r.width > 0 ? { x: r.x, y: r.y, w: r.width, h: r.height } : null;
}, sel);
const meets = (a, b) => !!a && !!b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

async function hoverBadges(page, L) {
  const box = await page.locator(CANVAS).boundingBox();
  const fx = 0.47;
  const fy = 0.4;
  // The point the page received (WebKit rounds the mouse to whole pixels), for asking the core the same question.
  await page.evaluate((sel) => document.querySelector(sel).addEventListener('pointermove', (e) => { window.__u4bLast = [e.offsetX, e.offsetY]; }), OVERLAY);
  await page.mouse.move(box.x + box.width * fx, box.y + box.height * fy);
  const got = await waitFor(page, async () => {
    const b = await badges(page);
    return b.some((x) => x.of === 'hover' && x.axis === 'x') && b.some((x) => x.axis !== 'x' && !['a', 'b', 'hover'].includes(x.of)) ? b : null;
  }, 4000);
  const [px, py] = await page.evaluate(() => window.__u4bLast);
  const reply = await page.evaluate(([x, y]) => window.__plotter.hover(x, y), [px, py]);
  const st = await readState(page);
  const visible = (st?.traces ?? []).filter((t) => t.visible !== false);
  const samples = (reply?.samples ?? []).filter((s) => s.digitalValue === undefined && Number.isFinite(s.y));
  const b = got || [];
  const xb = b.find((x) => x.of === 'hover' && x.axis === 'x');
  const ys = b.filter((x) => x.axis !== 'x' && x.of !== 'a' && x.of !== 'b');
  const problems = [
    got ? '' : 'no X and Y badges within 4 s of the hover',
    xb && near(parseEng(xb.text), reply.x) ? '' : `X badge "${xb?.text}" against the core's ${reply?.x}`,
    ys.length === samples.length ? '' : `${ys.length} Y badges for ${samples.length} samples`,
  ];
  for (const s of samples) {
    const yb = ys.find((x) => x.of === s.traceId);
    const tr = visible.find((t) => t.id === s.traceId);
    if (!yb) problems.push(`no badge for ${s.traceId}`);
    else {
      if (!near(parseEng(yb.text), s.y)) problems.push(`${s.traceId}: badge "${yb.text}" against the core's ${s.y}`);
      if (tr && tr.color && yb.bg.toLowerCase() !== tr.color.toLowerCase()) problems.push(`${s.traceId}: badge colour ${yb.bg}, trace ${tr.color}`);
    }
  }
  for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) if (meets(b[i], b[j])) problems.push(`badges ${b[i].of}/${b[i].axis} and ${b[j].of}/${b[j].axis} overlap`);
  expect(`${L.tag}hover: an X badge with the core's X and one Y badge per visible trace with its value, in its colour, none overlapping`, problems, `X ${xb?.text}; ${ys.map((y) => y.text).join(', ')}`);
  return { px, py };
}

async function chipsCheck(page, L) {
  const chips = await waitFor(page, async () => {
    const n = await page.locator(`${CHIPS} button`).count();
    return n > 0 ? n : null;
  }, 8000);
  const labels = chips ? await page.locator(`${CHIPS} button`).allTextContents() : [];
  const trace = await page.locator(CHIPS).getAttribute('data-trace').catch(() => null);
  const st = await readState(page);
  const active = st?.selectedTraceId ?? (st?.traces ?? []).find((t) => t.visible !== false)?.id;
  const chipBox = await rect(page, CHIPS);
  const canvasBox = await rect(page, CANVAS);
  const first = page.locator(`${CHIPS} button`).first();
  const id = chips ? await first.getAttribute('data-meas') : null;
  const value = chips ? ((await first.locator('span').last().textContent()) ?? '').trim() : '';
  if (chips) await first.click();
  const tile = id ? await waitFor(page, async () => {
    const t = page.locator(`#plotter-dock [data-meas="${id}"]`);
    return (await t.count()) ? t : null;
  }, 5000) : null;
  const open = await page.locator('[data-testid=plotter-shell]').getAttribute('data-dock-open');
  const tileText = tile ? ((await tile.textContent()) ?? '') : '';
  const flashed = tile ? (await tile.getAttribute('data-flash')) !== null : false;
  expect(`${L.tag}measurement chips of the active trace along the plot's bottom; a click opens that measurement in the dock`, [
    chips ? '' : 'no chips within 8 s',
    labels.some((l) => l.startsWith(L.freq) || l.startsWith(L.amp)) ? '' : `chip labels ${JSON.stringify(labels)}`,
    trace && trace === active ? '' : `chips for ${trace}, active ${active}`,
    chipBox && canvasBox && chipBox.y + chipBox.h <= canvasBox.y + canvasBox.h && chipBox.y > canvasBox.y + canvasBox.h / 2 ? '' : 'the chips are not in the plot\'s lower part',
    open !== null ? '' : 'the dock did not open',
    tile && tileText.includes(value) ? '' : `tile "${tileText.slice(0, 60)}" lacks the chip's "${value}"`,
    flashed ? '' : 'the tile was not marked',
  ], labels.join(' · '));
  await page.locator('#plotter-dock [data-testid=plotter-dock-toggle]').click().catch(() => {});
}

async function abBadges(page, L) {
  const on = (await page.locator('[data-testid=plotter-toggle-ab]').getAttribute('aria-pressed')) === 'true';
  if (!on) await page.click('[data-testid=plotter-toggle-ab]');
  await page.mouse.move(5, 5);
  const b = await waitFor(page, async () => {
    const x = await badges(page);
    return x.some((y) => y.of === 'a' && y.axis === 'x') && x.some((y) => y.of === 'b' && y.axis === 'x') ? x : null;
  }, 4000);
  await page.waitForTimeout(900);
  const st = await readState(page);
  const a = (b || []).find((y) => y.of === 'a' && y.axis === 'x');
  const bb = (b || []).find((y) => y.of === 'b' && y.axis === 'x');
  const status = await page.locator('[data-testid=plotter-status-cursors]').textContent().catch(() => '');
  expect(`${L.tag}A and B: X badges with their values; the status line keeps ΔX, ΔY, ΔY/ΔX, 1/ΔX only`, [
    b ? '' : 'no A and B badges within 4 s',
    a && st && near(parseEng(a.text), st.cursors.a) ? '' : `A "${a?.text}" against ${st?.cursors?.a}`,
    bb && st && near(parseEng(bb.text), st.cursors.b) ? '' : `B "${bb?.text}" against ${st?.cursors?.b}`,
    /ΔX/.test(status ?? '') && !/^\s*A\s/.test(status ?? '') ? '' : `status "${status}"`,
  ], `A ${a?.text}, B ${bb?.text}`);
  return { a, b: bb };
}

async function floatingBar(page, ab) {
  const out = [];
  for (const width of [1440, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await frames(page);
    // Zoom in a little so the minimap shows its window, then select cursor A by its line.
    const box = await page.locator(CANVAS).boundingBox();
    const b = await badges(page);
    const a = b.find((y) => y.of === 'a' && y.axis === 'x') ?? ab.a;
    if (!a) { out.push(`${width}: no A badge`); continue; }
    const ov = await page.locator(OVERLAY).boundingBox();
    await page.mouse.click(ov.x + a.x + a.w / 2, box.y + box.height * 0.3);
    const bar = await waitFor(page, () => rect(page, BAR), 3000);
    if (!bar) { out.push(`${width}: no floating bar after selecting A`); continue; }
    const check = async (how) => {
      const r = await rect(page, BAR);
      const mm = await rect(page, MINIMAP);
      const ch = await rect(page, CHIPS);
      if (meets(r, mm)) out.push(`${width} ${how}: the bar covers the minimap`);
      if (meets(r, ch)) out.push(`${width} ${how}: the bar covers the chips`);
    };
    await check('placed');
    // Dragged by its handle to the canvas's bottom: it stops above the chips.
    const h = await page.locator('[data-testid=plotter-floating-bar-handle]').boundingBox();
    if (h) {
      await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
      await page.mouse.down();
      await page.mouse.move(h.x + h.width / 2, box.y + box.height + 120, { steps: 6 });
      await page.mouse.up();
      await check('dragged down');
    }
    await page.keyboard.press('Escape');
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  expect('the floating bar never covers the minimap or the chips (1440 and 1024 px, placed and dragged down)', out);
}

async function zoomIn(page) {
  const box = await page.locator(CANVAS).boundingBox();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -480);
  await page.keyboard.up('Control');
  await page.waitForTimeout(700);
  await whenIdle(page);
}

async function minimapContrast(page) {
  await zoomIn(page);
  await waitFor(page, async () => (await page.locator(MINIMAP).isVisible()) || null, 3000);
  const r = await page.evaluate(() => {
    const wrap = document.querySelector('[data-testid=plotter-overview-minimap]:not([hidden])');
    if (!wrap) return null;
    const parse = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
    const over = (top, base) => ({ r: top.r * top.a + base.r * (1 - top.a), g: top.g * top.a + base.g * (1 - top.a), b: top.b * top.a + base.b * (1 - top.a), a: 1 });
    const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
    const base = parse(getComputedStyle(wrap).backgroundColor);
    const kids = [...wrap.children];
    const shade = kids.find((k) => k.className.includes('minimapShadeLeft'));
    const win = kids.find((k) => k.className.includes('minimapWindow'));
    if (!base || !shade || !win) return null;
    const s = over(parse(getComputedStyle(shade).backgroundColor), base);
    const w = over(parse(getComputedStyle(win).backgroundColor), base);
    const [hi, lo] = [lum(s), lum(w)].sort((x, y) => y - x);
    const handle = win.firstElementChild;
    return { ratio: (hi + 0.05) / (lo + 0.05), handleW: handle ? handle.getBoundingClientRect().width : 0, grip: handle ? getComputedStyle(handle).backgroundImage : '' };
  });
  expect('Dark: the minimap\'s shaded and unshaded parts differ by at least 1.5:1 (F20); handles 8 px wide with a grip', [
    r ? '' : 'no minimap with its shade and window',
    r && r.ratio >= 1.5 ? '' : `contrast ${r?.ratio?.toFixed(2)}:1`,
    r && Math.abs(r.handleW - 8) < 0.5 ? '' : `handle ${r?.handleW} px`,
    r && /gradient/.test(r.grip) ? '' : 'no grip',
  ], r ? `${r.ratio.toFixed(2)}:1, handle ${r.handleW} px` : '');
}

async function fitAnim(page) {
  const fit = async () => {
    await page.evaluate(() => window.__plotter.anim()); // read before
    const t0 = await page.evaluate(() => performance.now());
    await page.click('[data-testid=plotter-reset-view]');
    await page.waitForTimeout(450);
    await whenIdle(page);
    return { t0, ...(await page.evaluate(() => window.__plotter.anim())) };
  };
  if (HOST !== 'worker') {
    note('motion: the view animation runs on the worker host only (the local host draws every frame on one canvas); not judged here');
    return;
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await zoomIn(page);
  const r = await fit();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await zoomIn(page);
  const n = await fit();
  // A wheel 40 ms into the animation ends it at once.
  await zoomIn(page);
  const box = await page.locator(CANVAS).boundingBox();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  const t0 = await page.evaluate(() => performance.now());
  await page.keyboard.press('r'); // Fit by its key, so the pointer stays over the plot for the wheel
  await page.waitForTimeout(40);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -120);
  await page.keyboard.up('Control');
  await page.waitForTimeout(300);
  const c = await page.evaluate(() => window.__plotter.anim());
  expect('motion: Fit lands with no animation frames under reduced motion, takes about 150 ms without, a wheel during it ends it at once', [
    r.started < r.t0 || r.ticks === 0 ? '' : `reduced motion: ${r.ticks} animation frames`,
    n.started > n.t0 && n.ticks >= 3 && n.ms >= 120 && n.ms <= 260 && !n.cancelled ? '' : `animation: ${n.ticks} frames over ${n.ms.toFixed(0)} ms${n.started > n.t0 ? '' : ' (none started)'}`,
    c.started > t0 && c.cancelled && c.ms < 110 ? '' : `the wheel: cancelled ${c.cancelled} after ${c.ms.toFixed(0)} ms${c.started > t0 ? '' : ' (none started)'}`,
  ], `${n.ticks} frames over ${n.ms.toFixed(0)} ms; cancelled after ${c.ms.toFixed(0)} ms`);
}

async function run(browser, base, area, L) {
  section(area);
  const prepare = L.nb ? null : async (page) => page.evaluate(() => localStorage.setItem('site.theme', 'dark'));
  const { context, page } = await openArea(browser, base, area, { layout: null, prepare });
  try {
    if (L.nb) {
      await page.locator('[data-testid=plotter-title-bar] button[aria-label^="Bytt til norsk"]').click();
      await waitFor(page, async () => ((await page.locator('html').getAttribute('lang')) === 'nb' ? true : null), 5000);
    }
    await frames(page);
    await hoverBadges(page, L);
    const ab = await abBadges(page, L);
    await chipsCheck(page, L);
    if (L.nb) return;
    await floatingBar(page, ab);
    await minimapContrast(page);
    await fitAnim(page);
  } finally {
    await closeArea(area, context, page);
  }
}

export const runReadouts = (browser, base) => run(browser, base, 'readouts', { tag: '', freq: 'Frequency', amp: 'Amplitude' });
export const runReadoutsNb = (browser, base) => run(browser, base, 'readoutsnb', { tag: 'nb: ', nb: true, freq: 'Frekvens', amp: 'Amplitude' });
