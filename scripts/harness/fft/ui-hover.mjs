// Area `hover` of `npm run ui` (U2b-2): the hover outside React, Zoom to tone and to band, the legend and the tap
// readout (ux.md §4, P13, P14, P15, E28). On the 2^20-point DFT of the coherent 16-bit tone (perf fixture
// perf-tone-coh-16-1M.wav, 2^19 bins in about 1000 px) a pointer anywhere within ±3 px of the tone reads exactly the
// tone's peak bin; with Alt held it reads the bin under the pointer (a neighbour, about two pixels' worth of bins away)
// and says so; the badges show the frequency under the plot and the level on the Y axis; 40 pointer moves make no
// React commit (a test-only `window.__fft.commits` counter). On the example: T gives f0 ± 32 bins, the band button the
// analysis band (Fit when none is set), Back walks back; the legend (Integrated noise) moves by its grip and keeps its
// place over a reload, an entry hides its series (gone from the plot, dimmed in the legend) and shows it again; a
// Compare overlay hidden from the legend is hidden in the Compare dock too (one home) and stays listed dimmed; a tap
// (CDP touch) shows the readout and badges until a tap off the plot. UI_SHOTS keeps a hover on the tone in Light and HC.
import { check, closeArea, idle, openArea, pick, plot, shell, shot, stored, waitFor } from './ui-lib.mjs';
import { perfFixtures } from './fixtures/perf.mjs';

const A = 'hover';
const VIEW = { width: 1440, height: 900 };
const CANVAS = '[data-testid=fft-plot] canvas';
const N1M = 1 << 20;
const COUNT = [() => { window.__fft = { commits: {} }; }, null];

/** The plot's area, X domain, limits and the canvas's page box. */
async function geom(page) {
  const d = await plot(page);
  const box = await page.locator(CANVAS).boundingBox();
  const [x, y, w, h] = d.area.split(',').map(Number);
  const [x0, x1] = d.xdomain.split(',').map(Number);
  const pair = (s) => (s ? s.split(',').map(Number) : null);
  return { area: { x, y, w, h }, dom: [x0, x1], box, xlim: pair(d.xlim), zoomed: d.zoomed, drawn: Number(d.drawn ?? 0), series: (d.series ?? '').split(' ').filter(Boolean), hidden: d.hidden ?? '' };
}
const pageXOf = (g, f) => g.box.x + g.area.x + ((f - g.dom[0]) / (g.dom[1] - g.dom[0])) * g.area.w;
const pageYAt = (g, k) => g.box.y + g.area.y + k * g.area.h;
const hoverState = (page) => page.evaluate(() => {
  const o = document.querySelector('[data-testid=fft-hover]');
  const r = document.querySelector('[data-testid=fft-readout]');
  return { shown: !!o && !o.hidden, bin: o?.dataset.bin ?? '', x: o?.dataset.x ?? '', y: o?.dataset.y ?? '', snap: o?.dataset.snap ?? '', tap: o?.dataset.tap ?? '', badges: o?.dataset.badges ?? '', readout: r?.textContent ?? '', rbin: r?.dataset.bin ?? '' };
});
const commits = (page) => page.evaluate(() => Object.values(window.__fft?.commits ?? {}).reduce((a, b) => a + b, 0));
/** Waits until the view changed from `before` and React drew it. */
async function settled(page, before) {
  await waitFor(page, async () => { const g = await geom(page); return g.drawn > before.drawn && (g.xlim?.join() !== before.xlim?.join() || g.zoomed !== before.zoomed); }, 4000);
  await page.waitForTimeout(300);
  return geom(page);
}
const steady = (page) => waitFor(page, () => page.evaluate((sel) => {
  const c = document.querySelector(sel);
  const k = Math.min(devicePixelRatio || 1, 2);
  return !!c && Math.abs(c.width - Math.round(c.clientWidth * k)) <= 1 && Math.abs(c.height - Math.round(c.clientHeight * k)) <= 1;
}, CANVAS), 8000);
async function retype(page, sel, text) {
  await page.locator(sel).click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type(text, { delay: 20 });
  await page.keyboard.press('Tab');
}

/** The 2^20-point DFT of the tone: the peak snap, Alt, the badges and no React commit on a move. */
async function peak(browser, base) {
  const F = perfFixtures({ log: () => {} });
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW, init: [COUNT] });
  try {
    await page.locator('input[type=file]').first().setInputFiles(F.tone1M.file);
    await idle(page, 120_000, (d) => d.full === String(N1M));
    await pick(page, 'fft-est', 'dft');
    await idle(page, 60_000, (d) => d.estimator === 'dft');
    if ((await shell(page)).n !== String(N1M)) {
      await retype(page, '#fft-n', String(N1M));
      await idle(page, 60_000, (d) => d.n === String(N1M));
    }
    await steady(page);
    await page.waitForTimeout(300);
    const sh = await shell(page);
    const bin = sh.toneBin;
    const f0 = Number(sh.toneF);
    const g = await geom(page);
    const binsPerPx = N1M / 2 / g.area.w;
    const tx = pageXOf(g, f0);
    const y = pageYAt(g, 0.6);
    const read = [];
    for (const dx of [-3, -2.5, -2, -1, 0, 1, 2, 2.5, 3]) {
      await page.mouse.move(tx + dx, y);
      const h = await waitFor(page, async () => { const s = await hoverState(page); return s.shown ? s : null; }, 2000) || (await hoverState(page));
      read.push([dx, h.bin, h.snap, h.rbin]);
    }
    check(A, `on the 2^20-point DFT (${(N1M / 2).toLocaleString('en')} bins, ${binsPerPx.toFixed(0)} a pixel) the hover reads the tone's peak bin from anywhere within ±3 px`,
      read.every(([, b, s, rb]) => b === bin && rb === bin && s === 'peak'), `tone bin ${bin}; read ${read.map(([dx, b]) => `${dx}: ${b}`).join(', ')}`);

    // Alt held: the bin under the pointer (not snapped), shown as such; let go: the peak again.
    await page.keyboard.down('Alt');
    await page.mouse.move(tx + 2, y);
    const alt = await waitFor(page, async () => { const s = await hoverState(page); return s.snap === 'bin' ? s : null; }, 2000) || (await hoverState(page));
    await page.keyboard.up('Alt');
    const back = await waitFor(page, async () => { const s = await hoverState(page); return s.snap === 'peak' ? s : null; }, 2000) || (await hoverState(page));
    const want = Number(bin) + 2 * binsPerPx;
    check(A, 'with Alt held the hover reads the bin under the pointer (2 px from the tone), says so, and snaps again when Alt is let go',
      alt.snap === 'bin' && alt.bin !== bin && Math.abs(Number(alt.bin) - want) <= binsPerPx && /Alt/.test(alt.readout) && back.bin === bin,
      `Alt: bin ${alt.bin} (≈ ${want.toFixed(0)} wanted), "${alt.readout}"; after: bin ${back.bin}, "${back.readout}"`);

    // The badges: the frequency under the plot at the point, the level on the left Y axis in the trace's colour.
    await page.mouse.move(tx, y);
    const h = await hoverState(page);
    const [bx, by] = h.badges.split(';').map((b) => b.split('|'));
    const hx = Number(h.x);
    const num = (s) => { const m = /^(-?[\d.]+)\s*([kMGm]?)Hz$/.exec(s); return m ? Number(m[1]) * ({ k: 1e3, M: 1e6, G: 1e9, m: 1e-3 }[m[2]] ?? 1) : NaN; };
    const ok = bx && by && bx[0] === 'x' && Math.abs(num(bx[2]) - hx) <= 1e-4 * hx && Math.abs(Number(bx[3]) + Number(bx[5]) / 2 - (tx - g.box.x)) <= 1.5 && Number(bx[4]) >= g.area.y + g.area.h
      && by[0] === 'yl' && by[2].startsWith(`${Number(h.y).toFixed(2)} dB`) && Number(by[3]) + Number(by[5]) <= g.area.x + 0.5;
    check(A, 'the badges show the hovered frequency under the plot at the point and its level on the Y axis', !!ok, `badges ${h.badges}; x ${hx}, y ${h.y}`);
    await shot(page, 'fft-U2b-2-hover-light.png');

    // No React commit on pointer moves (the hover writes the DOM itself).
    const c0 = await commits(page);
    const x0 = h.x;
    await page.mouse.move(g.box.x + g.area.x + 0.1 * g.area.w, pageYAt(g, 0.5), { steps: 40 });
    const c1 = await commits(page);
    const moved = (await hoverState(page)).x !== x0;
    const counted = await page.evaluate(() => Object.keys(window.__fft?.commits ?? {}).join(', '));
    check(A, 'pointer moves make no React commit (40 moves; PlotStage, PlotLegend and FftTool counted)', c1 === c0 && moved && c0 > 0,
      `commits ${c0} → ${c1} over the moves (${counted}); the readout moved ${moved}`);
  } finally {
    await closeArea(A, context, page);
  }
}

/** Zoom to tone (T), Zoom to band, Back. */
async function zoomTo(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-zoom`, { viewport: VIEW });
  try {
    await steady(page);
    await page.waitForTimeout(300);
    const sh = await shell(page);
    const f0 = Number(sh.toneF);
    const df = Number(sh.df);
    const g0 = await geom(page);
    await page.mouse.move(pageXOf(g0, f0) + 50, pageYAt(g0, 0.5));
    await page.keyboard.press('t');
    const g1 = await settled(page, g0);
    const near = (a, b) => Math.abs(a - b) <= 1e-6 * df;
    check(A, 'T zooms to the tone: f0 ± 32 bins', !!g1.xlim && near(g1.xlim[0], f0 - 32 * df) && near(g1.xlim[1], f0 + 32 * df) && g1.zoomed === '1',
      `X ${g1.xlim?.join(' … ')} for ${f0 - 32 * df} … ${f0 + 32 * df}`);
    await page.locator('[data-testid=fft-view-band]').click();
    const g2 = await settled(page, g1);
    const home = g0.xlim;
    check(A, 'Zoom to band with no band set shows everything (Fit)', g2.zoomed === '0' && g2.xlim?.join() === home?.join(), `X ${g2.xlim?.join(' … ')}, home ${home?.join(' … ')}`);

    // A band set in the setup: the button zooms to it; Back returns to the view before, and again to the tone.
    const nyq = g0.dom[1];
    const lo = Math.round(nyq * 0.1);
    const hi = Math.round(nyq * 0.4);
    const toggle = page.locator('[data-testid=fft-setup-toggle-band][aria-expanded=false]');
    if (await toggle.count()) await toggle.click();
    await retype(page, '#fft-band-lo', String(lo));
    await idle(page, 30_000);
    await retype(page, '#fft-band-hi', String(hi));
    await idle(page, 30_000);
    await page.waitForTimeout(300);
    const g3 = await geom(page);
    await page.locator('[data-testid=fft-view-band]').click();
    const g4 = await settled(page, g3);
    check(A, 'Zoom to band shows the analysis band', !!g4.xlim && Math.abs(g4.xlim[0] - lo) < 1e-6 * nyq && Math.abs(g4.xlim[1] - hi) < 1e-6 * nyq, `X ${g4.xlim?.join(' … ')} for ${lo} … ${hi}`);
    await page.locator('[data-testid=fft-view-back]').click();
    const g5 = await settled(page, g4);
    await page.locator('[data-testid=fft-view-back]').click();
    const g6 = await settled(page, g5);
    check(A, 'Back returns: the view before the band (Fit), then the tone', g5.zoomed === '0' && !!g6.xlim && near(g6.xlim[0], f0 - 32 * df),
      `after one Back X ${g5.xlim?.join(' … ')} (zoomed ${g5.zoomed}); after two ${g6.xlim?.join(' … ')}`);
  } finally {
    await closeArea(`${A}-zoom`, context, page);
  }
}

const legendBox = (page) => page.locator('[data-testid=fft-legend]').boundingBox();
const entry = (page, key) => page.locator(`[data-testid="fft-legend-${key}"]`);

/** The legend: drag and reload, hide and show, a Compare overlay through its one home. */
async function legend(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-legend`, { viewport: VIEW });
  try {
    await page.locator('[data-testid=fft-plot-tab-intnoise]').click();
    await idle(page);
    await page.locator('[data-testid=fft-legend]').waitFor({ timeout: 8000 });
    const b0 = await legendBox(page);
    const grip = await page.locator('[data-testid=fft-legend-grip]').boundingBox();
    const gx = grip.x + grip.width / 2;
    const gy = grip.y + grip.height / 2;
    await page.mouse.move(gx, gy);
    await page.mouse.down();
    await page.mouse.move(gx - 100, gy + 40, { steps: 5 });
    await page.mouse.move(gx - 200, gy + 80, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(800); // the autosave writes 500 ms after the change
    const b1 = await legendBox(page);
    const off = await page.locator('[data-testid=fft-legend]').getAttribute('data-offset');
    await page.reload({ waitUntil: 'load' });
    await idle(page, 30_000);
    await page.locator('[data-testid=fft-legend]').waitFor({ timeout: 8000 });
    await page.waitForTimeout(300);
    const b2 = await legendBox(page);
    const off2 = await page.locator('[data-testid=fft-legend]').getAttribute('data-offset');
    check(A, 'the legend moves by its grip and keeps its place over a reload',
      Math.abs(b1.x - (b0.x - 200)) <= 2 && Math.abs(b1.y - (b0.y + 80)) <= 2 && off === off2 && Math.abs(b2.x - b1.x) <= 1 && Math.abs(b2.y - b1.y) <= 1,
      `box (${b0.x.toFixed(0)}, ${b0.y.toFixed(0)}) → (${b1.x.toFixed(0)}, ${b1.y.toFixed(0)}), after the reload (${b2.x.toFixed(0)}, ${b2.y.toFixed(0)}); offset ${off} / ${off2}`);

    // An entry hides its series: gone from the plot, dimmed in the legend; a second click shows it.
    const g0 = await geom(page);
    await entry(page, 'density').click();
    const g1 = await waitFor(page, async () => { const g = await geom(page); return !g.series.includes('density') ? g : null; }, 4000) || (await geom(page));
    const dim = await entry(page, 'density').evaluate((e) => ({ pressed: e.getAttribute('aria-pressed'), opacity: Number(getComputedStyle(e).opacity) }));
    await entry(page, 'density').click();
    const g2 = await waitFor(page, async () => { const g = await geom(page); return g.series.includes('density') ? g : null; }, 4000) || (await geom(page));
    check(A, 'a legend entry hides its series (gone from the plot, dimmed in the legend) and shows it again',
      g0.series.includes('density') && !g1.series.includes('density') && g1.hidden === 'density' && dim.pressed === 'false' && dim.opacity < 0.6 && g2.series.includes('density') && g2.hidden === '',
      `series ${g0.series.join(' ')} → ${g1.series.join(' ')} (hidden "${g1.hidden}", entry pressed ${dim.pressed}, opacity ${dim.opacity}) → ${g2.series.join(' ')}`);

    // A Compare overlay: hidden from the legend is hidden in the Compare dock (one home), listed dimmed, shown again.
    await page.locator('[data-testid=fft-plot-tab-spectrum]').click();
    await page.locator('[data-testid=fft-left-pane]').getByRole('button', { name: 'Two-Tone IMD3', exact: true }).click();
    await idle(page, 30_000);
    const status = page.locator('[data-testid=fft-status-tab-compare]');
    if (await status.count()) await status.click();
    else await page.locator('[data-testid=fft-dock-tab-compare]').click();
    await page.locator('[data-testid=fft-compare-overlay]').check();
    const c0 = await waitFor(page, async () => { const g = await geom(page); return g.series.some((s) => s.startsWith('cmp-')) ? g : null; }, 30_000) || (await geom(page));
    const key = await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid^="fft-legend-cmp:"]')?.dataset.entry ?? null), 10_000);
    if (!key) {
      check(A, "a Compare overlay hidden from the legend is hidden in the Compare dock (its one home), stays listed dimmed, and comes back", false,
        `no Compare entry in the legend; series ${c0.series.join(' ')}`);
      return;
    }
    const shownRows = () => page.evaluate(() => [...document.querySelectorAll('[data-testid=fft-compare-row]')].filter((r) => r.dataset.shown === '1').length);
    const r0 = await shownRows();
    await entry(page, key).click();
    const c1 = await waitFor(page, async () => { const g = await geom(page); return !g.series.some((s) => s.startsWith('cmp-')) ? g : null; }, 8000) || (await geom(page));
    const r1 = await shownRows();
    const dimmed = await entry(page, key).getAttribute('aria-pressed');
    await entry(page, key).click();
    const c2 = await waitFor(page, async () => { const g = await geom(page); return g.series.some((s) => s.startsWith('cmp-')) ? g : null; }, 30_000) || (await geom(page));
    check(A, "a Compare overlay hidden from the legend is hidden in the Compare dock (its one home), stays listed dimmed, and comes back",
      c0.series.some((s) => s.startsWith('cmp-')) && r0 === 1 && r1 === 0 && !c1.series.some((s) => s.startsWith('cmp-')) && dimmed === 'false' && c2.series.some((s) => s.startsWith('cmp-')) && (await shownRows()) === 1,
      `series ${c0.series.join(' ')} → ${c1.series.join(' ')} → ${c2.series.join(' ')}; dock rows shown ${r0} → ${r1}; entry ${key} pressed ${dimmed}`);
  } finally {
    await closeArea(`${A}-legend`, context, page);
  }
}

/** A tap (CDP touch) shows the readout and badges until a tap off the plot; a hover in High Contrast for the shots. */
async function tap(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-tap`, { viewport: VIEW, init: [stored('site.theme', 'hc')] });
  try {
    const cdp = await context.newCDPSession(page);
    await steady(page);
    await page.waitForTimeout(300);
    const sh = await shell(page);
    const g = await geom(page);
    const at = { x: pageXOf(g, Number(sh.toneF)) + 2, y: pageYAt(g, 0.5) };
    const touch = async (p) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y, id: 1 }] });
      await page.waitForTimeout(40);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await touch(at);
    const s1 = await waitFor(page, async () => { const s = await hoverState(page); return s.shown ? s : null; }, 3000) || (await hoverState(page));
    await page.waitForTimeout(1200); // longer than the quiet time after a touch: the readout stays
    const s2 = await hoverState(page);
    const status = await page.locator('[data-testid=fft-status-line]').boundingBox();
    await touch({ x: status.x + 40, y: status.y + status.height / 2 });
    const s3 = await waitFor(page, async () => { const s = await hoverState(page); return !s.shown ? s : null; }, 3000) || (await hoverState(page));
    check(A, "a tap on the plot shows the snapped readout and badges (the tone's bin) until a tap off the plot",
      s1.shown && s1.tap === '1' && s1.bin === sh.toneBin && s1.badges.split(';').length === 2 && /^x = /.test(s1.readout) && s2.shown && !s3.shown,
      `after the tap: shown ${s1.shown}, bin ${s1.bin} (tone ${sh.toneBin}), badges ${s1.badges}; 1.2 s later shown ${s2.shown}; after a tap off the plot shown ${s3.shown}`);
    if (process.env.UI_SHOTS) {
      await page.waitForTimeout(900); // mouse events this soon after a touch are the browser's own and left out
      await page.mouse.move(at.x - 2, at.y);
      await page.waitForTimeout(200);
      await shot(page, 'fft-U2b-2-hover-hc.png');
    }
  } finally {
    await closeArea(`${A}-tap`, context, page);
  }
}

export async function runHover(browser, base) {
  await peak(browser, base);
  await zoomTo(browser, base);
  await legend(browser, base);
  await tap(browser, base);
}
