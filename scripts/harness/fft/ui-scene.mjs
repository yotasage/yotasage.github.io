// Area `scene` of `npm run ui` (U2a-3a): the plot drawn through the plotter's scene (lib/fft/plot/scene.ts, loaded
// with `await import`). Every view draws a picture with ink in its plot area; the plot's background follows the site
// theme (Light, Dark, High Contrast; P11) and the toolbar's style is a way back; the axes carry the plotter's SI
// prefixes (P12: kHz/MHz on X, dBFS on Y with no prefix); the hover reads the tone's bin on the coherent example; a
// spectrum shown before the scene's chunk says so in words; and on a warm cache the chunk delays the first spectrum by
// no more than 100 ms.
import { check, closeArea, idle, openArea, pick, startExample, stored, waitFor, ROUTE } from './ui-lib.mjs';

const A = 'scene';
const plotData = (page) => page.evaluate(() => ({ ...document.querySelector('[data-testid=fft-plot]').dataset }));
const drawnCount = async (page) => Number((await plotData(page)).drawn ?? 0);

/** Waits until the plot has been drawn again after `before` draws and is quiet; its data. */
async function redrawn(page, before) {
  await waitFor(page, async () => (await drawnCount(page)) > before, 10_000);
  await page.waitForTimeout(120);
  return plotData(page);
}

/** The canvas's corner colour and the share of the plot area's pixels that differ from the plot's background. */
const ink = (page) => page.locator('[data-testid=fft-plot] canvas').evaluate((c) => {
  const g = c.getContext('2d');
  const k = c.width / c.clientWidth;
  const [x, y, w, h] = (c.parentElement.dataset.area || '0,0,0,0').split(',').map(Number);
  const corner = [...g.getImageData(3, 3, 1, 1).data].slice(0, 3);
  const X = Math.round((x + 2) * k), Y = Math.round((y + 2) * k), W = Math.max(1, Math.round((w - 4) * k)), H = Math.max(1, Math.round((h - 4) * k));
  const d = g.getImageData(X, Y, W, H).data;
  // The plot area's own background: the most common colour.
  const counts = new Map();
  for (let i = 0; i < d.length; i += 4 * 7) { const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]; counts.set(key, (counts.get(key) ?? 0) + 1); }
  const bg = [...counts].sort((a, b) => b[1] - a[1])[0][0];
  const [br, bgG, bb] = [bg >> 16, (bg >> 8) & 255, bg & 255];
  let n = 0, inked = 0;
  for (let i = 0; i < d.length; i += 4) {
    n++;
    if (Math.abs(d[i] - br) + Math.abs(d[i + 1] - bgG) + Math.abs(d[i + 2] - bb) > 60) inked++;
  }
  return { corner, share: inked / n, area: [x, y, w, h] };
});
const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Every view draws through the scene: a picture with ink in its plot area, and its traces named. */
async function views(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: { width: 1440, height: 900 } });
  try {
    const steps = [
      ['time', null, 'fft-plot-tab-time'],
      ['harmonics', null, 'fft-plot-tab-harmonics'],
      ['window', 'shape', 'fft-plot-tab-window'],
      ['window', 'response', 'fft-win-response'],
      ['intnoise', null, 'fft-plot-tab-intnoise'],
      ['spectrum', null, 'fft-plot-tab-spectrum'],
    ];
    for (const [tab, sub, id] of steps) {
      const before = await drawnCount(page);
      await page.locator(`[data-testid=${id}]`).click();
      const d = await redrawn(page, before);
      const px = await ink(page);
      const name = sub ? `${tab} (${sub})` : tab;
      check(A, `${name} draws through the scene`, d.scene === 'ready' && d.tab === tab && (!sub || d.view === sub) && !!d.series && px.share > 0.002 && px.share < 0.6,
        `tab ${d.tab}${d.view ? `/${d.view}` : ''}, series ${d.series}, ink ${(px.share * 100).toFixed(2)} % of the plot area ${px.area.join('×')}`);
    }
  } finally {
    await closeArea(A, context, page);
  }
}

/** P11: the plot's background follows Light, Dark and High Contrast; the toolbar's style (MPL Dark) is a way back. */
async function themes(browser, base) {
  const got = {};
  for (const theme of ['light', 'dark', 'hc']) {
    const { context, page } = await openArea(browser, base, A, { init: [stored('site.theme', theme)] });
    try {
      got[theme] = { ...(await ink(page)), ds: await page.evaluate(() => document.documentElement.dataset.dsTheme) };
      if (theme === 'light') {
        const before = await drawnCount(page);
        await pick(page, 'fft-plot-theme', 'mpl-dark');
        await redrawn(page, before);
        got.style = await ink(page);
        const b2 = await drawnCount(page);
        await pick(page, 'fft-plot-theme', 'auto');
        await redrawn(page, b2);
        got.back = await ink(page);
      }
    } finally {
      await closeArea(A, context, page);
    }
  }
  const L = lum(got.light.corner), D = lum(got.dark.corner), H = lum(got.hc.corner);
  check(A, 'the plot background follows the site theme (Light light, Dark dark, High Contrast black)', L > 200 && D < 90 && H < 20,
    `Light (${got.light.ds}) rgb(${got.light.corner}), Dark (${got.dark.ds}) rgb(${got.dark.corner}), HC (${got.hc.ds}) rgb(${got.hc.corner})`);
  check(A, "the toolbar's style MPL Dark draws a dark plot on the Light site; Site theme brings the light one back",
    lum(got.style.corner) < 90 && lum(got.back.corner) > 200, `MPL Dark rgb(${got.style.corner}), Site theme rgb(${got.back.corner})`);
}

/** P12 and the hover: the axes' SI prefixes and units; the readout's frequency is the tone's bin on the coherent example. */
async function axesAndHover(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: { width: 1440, height: 900 } });
  try {
    const d = await plotData(page);
    check(A, 'the spectrum axes read in MHz and dBFS (the plotter ticks and SI prefixes, P12)',
      d.xlabel === 'Frequency [MHz]' && /dBFS/.test(d.ylabel) && !/[mkµ]dBFS/.test(d.ylabel), `X "${d.xlabel}", Y "${d.ylabel}"`);
    const sh = await page.evaluate(() => ({ ...document.querySelector('[data-testid=fft-shell]').dataset }));
    const df = Number(sh.df);
    const k = Math.round(Number(sh.toneHz) / df);
    const f0 = k * df;
    const [x0, x1] = d.xdomain.split(',').map(Number);
    const [ax, ay, aw, ah] = d.area.split(',').map(Number);
    const box = await page.locator('[data-testid=fft-plot] canvas').boundingBox();
    const px = ax + ((f0 - x0) / (x1 - x0)) * aw;
    const readings = [];
    // Mouse events carry whole CSS px: the pointer at the tone's nearest pixel, at three heights.
    for (const fy of [0.2, 0.6, 0.95]) {
      await page.mouse.move(Math.round(box.x + px), box.y + ay + ah * fy);
      const x = await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=fft-readout]')?.dataset.x ?? null), 2000);
      readings.push(Number(x));
    }
    const text = await page.locator('[data-testid=fft-readout]').innerText();
    await page.mouse.move(0, 0);
    check(A, "the hover reads the tone's bin on the coherent example (peak snap in the pointer's pixel column)",
      readings.every((x) => Math.abs(x - f0) <= 1e-6 * df) && /^x = .*Hz\s+y = -?\d+\.\d{2} dBFS\s+· peak bin/.test(text.trim()) /* U2b-2: the snap mode after the level; U4a: dB at two decimals, as the badges */,
      `X ${d.xdomain} (xlim ${d.xlim}); bin ${k} = ${f0} Hz; readings ${readings.join(', ')}; "${text.trim()}"`);
  } finally {
    await closeArea(A, context, page);
  }
}

/** Times from the plot's first appearance to its scene drawing (`window.__sc`), set before the page's scripts. */
function sceneTimes() {
  window.__sc = { appear: 0, ready: 0, busy: '' };
  const look = () => {
    const e = document.querySelector('[data-testid=fft-plot]');
    if (!e) return;
    const t = performance.now();
    if (!window.__sc.appear) window.__sc.appear = t;
    const b = document.querySelector('[data-testid=fft-plot-busy]');
    if (b && !window.__sc.busy) window.__sc.busy = b.textContent;
    if (!window.__sc.ready && e.dataset.scene === 'ready' && e.dataset.drawn) window.__sc.ready = t;
  };
  new MutationObserver(look).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-scene', 'data-drawn'] });
}

/** The first spectrum on a warm cache waits at most 100 ms for the chunk; a spectrum before a slow chunk shows the wait in words. */
async function firstDraw(browser, base) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  try {
    await context.addInitScript(sceneTimes);
    const page = await context.newPage();
    const times = [];
    for (let i = 0; i < 3; i++) {
      if (i === 0) await page.goto(base + ROUTE, { waitUntil: 'load', timeout: 60_000 });
      else await page.reload({ waitUntil: 'load', timeout: 60_000 });
      await idle(page, 30_000);
      // X1b-1a: the first visit shows the start screen; its 12-bit ADC card (the reloads restore that session).
      if (i === 0) await startExample(page);
      times.push(await page.evaluate(() => ({ ...window.__sc })));
    }
    const warm = times.slice(1).map((t) => t.ready - t.appear);
    check(A, 'on a warm cache the scene delays the first spectrum by at most 100 ms',
      warm.every((ms) => ms >= 0 && ms <= 100), `cold ${(times[0].ready - times[0].appear).toFixed(0)} ms; warm ${warm.map((x) => x.toFixed(0)).join(', ')} ms (plot shown → drawn)`);
    await page.close();
  } finally {
    await context.close().catch(() => {});
  }

  // No idle time (the preload never starts) and every chunk asked for after the load held for 1.2 s: the plot's wait.
  const slow = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  try {
    await slow.addInitScript(sceneTimes);
    await slow.addInitScript(() => { window.requestIdleCallback = () => 0; });
    const page = await slow.newPage();
    let loaded = false;
    page.on('load', () => { loaded = true; });
    await page.route('**/_next/static/chunks/**', async (route) => {
      if (loaded) await new Promise((r) => setTimeout(r, 1200));
      await route.continue().catch(() => {});
    });
    await page.goto(base + ROUTE, { waitUntil: 'load', timeout: 60_000 });
    await idle(page, 30_000);
    await startExample(page);
    const t = await page.evaluate(() => ({ ...window.__sc }));
    check(A, 'a spectrum shown before the scene says "Drawing the plot…" until it is drawn',
      t.busy === 'Drawing the plot…' && t.ready > t.appear + 150, `waited ${(t.ready - t.appear).toFixed(0)} ms; words "${t.busy}"`);
    await page.close();
  } finally {
    await slow.close().catch(() => {});
  }
}

export async function runScene(browser, base) {
  await views(browser, base);
  await themes(browser, base);
  await axesAndHover(browser, base);
  await firstDraw(browser, base);
}
