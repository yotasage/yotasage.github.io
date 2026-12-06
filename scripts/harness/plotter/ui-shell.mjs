// npm run ui, areas "shell" and "shellnb" (U1b, design.md §3): the studio shell. At 1440×900 with no stored layout
// the shell fills the window, the site footer follows below it and the canvas's share of the window is measured
// (milestones-2.md U1: at least 60 %); at 1280 and 1024 nothing is cut off. The left splitter is dragged (the canvas
// is redrawn at its new device size, not stretched), the page is reloaded (same width), double-click collapses and
// restores, the keys move it; a damaged stored layout is ignored; the dock opens from its tabs on the status line and resizes; 1100 px
// overlays the Inspector, 900 px both panels, 390 px is the phone layout (U5a: the plot first, the panels as sheets, ui-phone.mjs); fullscreen hides the title bar and the
// dock and Esc returns. "shellnb" repeats the labels and the start in Norwegian.

import { expect, note, section } from './lib.mjs';
import { CANVAS, LAYOUT_KEY, closeArea, openArea, waitFor, whenIdle } from './ui-lib.mjs';

const SHELL = '[data-testid=plotter-shell]';
const box = (page, sel) => page.evaluate((s) => {
  const e = document.querySelector(s);
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
}, sel);
const stored = (page) => page.evaluate((k) => localStorage.getItem(k), LAYOUT_KEY);
const leftW = async (page) => Math.round((await box(page, '#plotter-left-pane')).w);
const attr = (page, sel, a) => page.locator(sel).getAttribute(a);

/** The canvas's backing store matches its CSS box at the device ratio (the frame is drawn at that size, not scaled). */
async function crisp(page) {
  await whenIdle(page);
  await page.waitForTimeout(150);
  return page.evaluate((sel) => {
    const c = document.querySelector(sel);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = c.getBoundingClientRect();
    const dw = Math.abs(c.width - Math.round(r.width * dpr));
    const dh = Math.abs(c.height - Math.round(r.height * dpr));
    return dw <= 2 && dh <= 2 ? '' : `backing store ${c.width}×${c.height} for a ${r.width.toFixed(0)}×${r.height.toFixed(0)} box`;
  }, CANVAS);
}

/** Nothing cut off at this width: the shell's rows stay inside the window and no row's content overflows it. */
async function notCut(page, w) {
  return page.evaluate((width) => {
    const out = [];
    for (const [name, sel] of [['title bar', '[data-testid=plotter-title-bar]'], ['toolbar', '[data-testid=plotter-toolbar-row]'], ['status line', '[data-testid=plotter-status-line]'], ['canvas', '[data-testid=plotter-canvas]'], ['left', '#plotter-left-pane'], ['right', '#plotter-right-pane']]) {
      const e = document.querySelector(sel);
      if (!e) { out.push(`${name} missing`); continue; }
      const r = e.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) out.push(`${name} has no size`);
      if (r.left < -1 || r.right > width + 1) out.push(`${name} ${r.left.toFixed(0)}–${r.right.toFixed(0)} outside 0–${width}`);
    }
    for (const sel of ['[data-testid=plotter-title-bar]', '[data-testid=plotter-toolbar-row] > *']) {
      const e = document.querySelector(sel);
      if (e && e.scrollWidth > e.clientWidth + 1) out.push(`${sel} overflows by ${e.scrollWidth - e.clientWidth} px`);
    }
    for (const b of document.querySelectorAll('[data-testid=plotter-toolbar-row] button, [data-testid=plotter-title-bar] button')) {
      const r = b.getBoundingClientRect();
      if (r.width > 0 && (r.right > width + 1 || r.left < -1)) out.push(`button "${b.getAttribute('aria-label') || b.textContent.trim().slice(0, 20)}" cut off`);
    }
    return out;
  }, w);
}

async function drag(page, sel, dx, dy = 0) {
  const b = await box(page, sel);
  const x = b.x + b.w / 2;
  const y = b.y + Math.min(b.h / 2, 200);
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(x + (dx * i) / 6, y + (dy * i) / 6);
  await page.mouse.up();
}

export async function runShell(browser, base) {
  section('shell');
  let { context, page } = await openArea(browser, base, 'shell', { layout: null });
  try {
    // --- 1440×900, first visit ---
    const v = { w: 1440, h: 900 };
    const sh = await box(page, SHELL);
    const canvas = await box(page, CANVAS);
    const title = await box(page, '[data-testid=plotter-title-bar]');
    const status = await box(page, '[data-testid=plotter-status-line]');
    const footerTop = await page.evaluate(() => document.querySelector('footer')?.getBoundingClientRect().top ?? -1);
    expect('the shell fills the window at 1440×900; the site footer is below it', [
      Math.abs(sh.x) > 1 || Math.abs(sh.y) > 1 || Math.abs(sh.w - v.w) > 1 || Math.abs(sh.h - v.h) > 1 ? `shell ${sh.x},${sh.y} ${sh.w}×${sh.h}` : '',
      Math.abs(title.h - 36) > 1.5 ? `title bar ${title.h} px high` : '',
      Math.abs(status.h - 24) > 1.5 || Math.abs(status.bottom - v.h) > 1 ? `status line ${status.h} px, bottom ${status.bottom}` : '',
      footerTop < v.h - 1 ? `footer starts at ${footerTop}` : '',
    ], `title bar ${title.h.toFixed(0)} px, status line ${status.h.toFixed(0)} px, footer from ${footerTop.toFixed(0)} px`);
    const share = (canvas.w * canvas.h) / (v.w * v.h);
    const shareText = `canvas ${canvas.w.toFixed(0)}×${canvas.h.toFixed(0)} = ${(share * 100).toFixed(1)} % of the window (S0: 714×520 = 28.6 %)`;
    // F25 (U3b): the one-row toolbar, the status line instead of the readout bar and the dock strip, the 28 px minimap.
    expect('F25: the canvas is at least 60 % of the window at 1440×900 (Inspector closed)', [share >= 0.6 ? '' : shareText], shareText);
    expect('first visit: Data & Layers open, Inspector and dock closed', [
      (await leftW(page)) < 240 ? `left ${await leftW(page)} px` : '',
      (await attr(page, SHELL, 'data-right-open')) !== null ? 'Inspector open' : '',
      (await attr(page, SHELL, 'data-dock-open')) !== null ? 'dock open' : '',
    ]);
    // With the Inspector open design.md's widths leave at most 55 % (notes-U1b.md): measured and noted, not judged.
    await page.click('[data-testid=plotter-toggle-right-drawer]');
    await waitFor(page, async () => ((await attr(page, SHELL, 'data-right-open')) !== null ? true : null), 2000);
    await page.waitForTimeout(300);
    const cvOpen = await box(page, CANVAS);
    note('canvas share at 1440×900 with the Inspector open', `canvas ${cvOpen.w.toFixed(0)}×${cvOpen.h.toFixed(0)} = ${((cvOpen.w * cvOpen.h * 100) / (v.w * v.h)).toFixed(1)} %`);
    await page.click('[data-testid=plotter-toggle-right-drawer]');
    await waitFor(page, async () => ((await attr(page, SHELL, 'data-right-open')) === null ? true : null), 2000);
    await waitFor(page, async () => (Math.abs((await box(page, CANVAS)).w - canvas.w) <= 2 ? true : null), 2000);
    expect('nothing cut off at 1440', await notCut(page, 1440));

    // --- left splitter: drag, a crisp frame, reload ---
    const sp = '[data-testid=plotter-splitter-left]';
    const w0 = await leftW(page);
    const c0 = (await box(page, CANVAS)).w;
    await drag(page, sp, 80);
    await waitFor(page, async () => ((await leftW(page)) >= w0 + 70 ? true : null), 2000);
    const w1 = await leftW(page);
    // The canvas follows through its ResizeObserver and a React render (a frame or two later in WebKit).
    await waitFor(page, async () => (Math.abs(c0 - (await box(page, CANVAS)).w - (w1 - w0)) <= 3 ? true : null), 2000);
    const c1 = (await box(page, CANVAS)).w;
    expect('dragging the left splitter resizes the panel and the canvas', [
      Math.abs(w1 - (w0 + 80)) > 2 ? `left ${w0} → ${w1} px for an 80 px drag` : '',
      Math.abs(c0 - c1 - 80) > 3 ? `canvas ${c0.toFixed(0)} → ${c1.toFixed(0)} px` : '',
    ], `left ${w0} → ${w1} px, canvas ${c0.toFixed(0)} → ${c1.toFixed(0)} px`);
    expect('after the drag the frame is drawn at the canvas\'s new device size', [await crisp(page)]);
    const kept = await stored(page);
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector(CANVAS, { timeout: 20000 });
    await whenIdle(page);
    const w2 = await leftW(page);
    expect('the panel size survives a reload', [Math.abs(w2 - w1) > 1 ? `left ${w1} → ${w2} px after reload` : ''], `${LAYOUT_KEY} = ${kept}`);
    expect('after the reload the frame is crisp', [await crisp(page)]);

    // --- double-click collapses and restores; keys ---
    await page.locator(sp).dblclick();
    const collapsed = await waitFor(page, async () => ((await leftW(page)) <= 40 ? true : null), 2000);
    const cw = await leftW(page);
    await page.locator(sp).dblclick();
    await waitFor(page, async () => ((await leftW(page)) >= w2 - 1 ? true : null), 2000);
    expect('double-click collapses the panel to its rail and restores its size', [
      collapsed ? '' : `left stayed ${cw} px`,
      Math.abs((await leftW(page)) - w2) > 1 ? `restored to ${await leftW(page)} px, was ${w2}` : '',
    ], `${w2} → ${cw} → ${await leftW(page)} px`);
    await page.locator(sp).focus();
    const k0 = Number(await attr(page, sp, 'aria-valuenow'));
    await page.keyboard.press('ArrowRight');
    await waitFor(page, async () => (Number(await attr(page, sp, 'aria-valuenow')) !== k0 ? true : null), 1000);
    const k1 = Number(await attr(page, sp, 'aria-valuenow'));
    const kw1 = await leftW(page);
    await page.keyboard.press('Home');
    await page.waitForTimeout(100);
    const kHome = await leftW(page);
    await page.keyboard.press('End');
    await page.waitForTimeout(100);
    const kEnd = await leftW(page);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    const kClosed = await attr(page, sp, 'aria-expanded');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    expect('the splitter is a separator the keys move (arrows, Home, End, Enter)', [
      (await attr(page, sp, 'role')) !== 'separator' ? 'no role=separator' : '',
      k1 !== Math.min(360, k0 + 16) || kw1 !== k1 ? `ArrowRight: aria-valuenow ${k0} → ${k1}, width ${kw1}` : '',
      kHome !== 240 ? `Home: ${kHome} px` : '',
      kEnd !== 360 ? `End: ${kEnd} px` : '',
      kClosed !== 'false' || (await attr(page, sp, 'aria-expanded')) !== 'true' ? `Enter: aria-expanded ${kClosed} then ${await attr(page, sp, 'aria-expanded')}` : '',
    ], `aria-valuenow ${k0} → ${k1}; Home ${kHome}, End ${kEnd}`);

    // --- the dock ---
    const dockH = async () => (await box(page, '#plotter-dock')).h;
    const d0 = await dockH();
    await page.getByRole('tab', { name: 'Calculator' }).click();
    await waitFor(page, async () => ((await dockH()) > d0 + 100 ? true : null), 2000);
    const d1 = await dockH();
    const calc = await page.locator('[data-testid=plotter-calc-expr]').isVisible().catch(() => false);
    await page.locator('[data-testid=plotter-splitter-dock]').focus();
    await page.keyboard.press('Shift+ArrowUp');
    await waitFor(page, async () => ((await dockH()) > d1 + 20 ? true : null), 1000);
    const d2 = await dockH();
    const cv = await box(page, CANVAS);
    expect('a tab of the closed dock (on the status line, U3b) opens it; the keys resize it', [
      d0 > 0 ? `closed dock ${d0} px high` : '',
      d1 < 150 ? `open dock ${d1} px` : '',
      calc ? '' : 'the Calculator is not visible in the open dock',
      d2 <= d1 + 20 ? `Shift+ArrowUp: ${d1} → ${d2} px` : '',
      cv.h < 120 ? `canvas only ${cv.h} px high` : '',
    ], `closed ${d0.toFixed(0)} px, open ${d1.toFixed(0)} px, +8 % ${d2.toFixed(0)} px`);
    expect('with the dock open the frame is crisp', [await crisp(page)]);
    await page.locator('[data-testid=plotter-splitter-dock]').dblclick();
    await waitFor(page, async () => ((await dockH()) === 0 ? true : null), 2000);
    expect('double-click on the dock splitter closes the dock (no row left)', [(await dockH()) > 0 ? `dock ${await dockH()} px` : '']);

    // --- fullscreen ---
    await page.waitForTimeout(300);
    const cs0 = await box(page, CANVAS);
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.keyboard.press('f');
    await waitFor(page, async () => ((await page.locator('[data-testid=plotter-title-bar]').count()) === 0 ? true : null), 2000);
    const fsTitle = await page.locator('[data-testid=plotter-title-bar]').count();
    const fsDock = await page.locator('#plotter-dock').isVisible();
    const fsCrisp = await crisp(page);
    const fsCanvas = await box(page, CANVAS);
    const fsShell = await box(page, SHELL);
    await page.keyboard.press('Escape');
    await waitFor(page, async () => ((await page.locator('[data-testid=plotter-title-bar]').count()) === 1 ? true : null), 2000);
    expect('fullscreen hides the title bar and the dock; Esc returns', [
      fsTitle ? 'title bar shown in fullscreen' : '',
      fsDock ? 'dock shown in fullscreen' : '',
      fsCanvas.w * fsCanvas.h <= cs0.w * cs0.h ? `the canvas did not grow: ${cs0.w.toFixed(0)}×${cs0.h.toFixed(0)} → ${fsCanvas.w.toFixed(0)}×${fsCanvas.h.toFixed(0)}` : '',
      fsShell.h < 899 ? `fullscreen shell ${fsShell.h} px high` : '',
      fsCrisp,
      (await page.locator('[data-testid=plotter-title-bar]').count()) !== 1 ? 'Esc did not return' : '',
    ], `canvas ${cs0.w.toFixed(0)}×${cs0.h.toFixed(0)} → ${fsCanvas.w.toFixed(0)}×${fsCanvas.h.toFixed(0)}`);

    // --- a damaged stored layout is ignored field by field ---
    await page.evaluate((k) => localStorage.setItem(k, '{"left":9999,"right":"wide","dock":0.4,"leftOpen":"yes"}'), LAYOUT_KEY);
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector(CANVAS, { timeout: 20000 });
    await whenIdle(page);
    const bad = await leftW(page);
    expect('a damaged stored layout is ignored (bad fields take their defaults)', [bad !== 248 ? `left ${bad} px (default 248)` : '']);
    await page.evaluate((k) => localStorage.setItem(k, 'not json'), LAYOUT_KEY);
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector(CANVAS, { timeout: 20000 });
    expect('a stored layout that is not JSON gives the default layout', [(await leftW(page)) !== 248 ? `left ${await leftW(page)} px` : '']);

    // --- widths ---
    for (const [w, h, check] of [
      [1280, 800, async () => [(await attr(page, SHELL, 'data-mode')) !== 'wide' ? 'not the wide layout' : '']],
      [1100, 800, async () => {
        await page.click('[data-testid=plotter-toggle-right-drawer]');
        await waitFor(page, async () => ((await attr(page, SHELL, 'data-right-open')) !== null ? true : null), 2000);
        const r = await box(page, '#plotter-right-pane');
        const c = await box(page, CANVAS);
        return [r.w < 280 ? `Inspector ${r.w} px wide when opened` : '', r.x >= c.right ? 'the Inspector does not overlay the canvas' : ''];
      }],
      [1024, 768, async () => [(await attr(page, SHELL, 'data-right-open')) !== null ? 'the Inspector starts open over the canvas' : '']],
      [900, 800, async () => {
        const startOpen = (await attr(page, SHELL, 'data-left-open')) !== null;
        await page.click('[data-testid=plotter-toggle-left-drawer]');
        await waitFor(page, async () => ((await attr(page, SHELL, 'data-left-open')) !== null ? true : null), 2000);
        const l = await box(page, '#plotter-left-pane');
        const c = await box(page, CANVAS);
        return [startOpen ? 'Data & Layers starts open over the canvas' : '', l.right <= c.x ? 'Data & Layers does not overlay the canvas' : ''];
      }],
    ]) {
      await context.close();
      ({ context, page } = await openArea(browser, base, `shell:${w}`, { viewport: { width: w, height: h }, layout: null }));
      const cut = w >= 1024 ? await notCut(page, w) : [];
      const c = await box(page, CANVAS);
      expect(`at ${w}×${h} nothing is cut off and the shell works`, [...cut, ...(await check())], `mode ${await attr(page, SHELL, 'data-mode')}, canvas ${c.w.toFixed(0)}×${c.h.toFixed(0)}`);
    }

    // --- phone (U5a): the plot first, Data & Layers a sheet from the bottom bar (ui-phone.mjs checks the rest) ---
    await context.close();
    ({ context, page } = await openArea(browser, base, 'shell:390', { viewport: { width: 390, height: 844 }, layout: null }));
    const ph = await page.evaluate(() => {
      const q = (s) => document.querySelector(s)?.getBoundingClientRect();
      document.querySelector('[data-testid=plotter-toggle-left-drawer]')?.click();
      return { canvas: q('[data-testid=plotter-canvas]'), guide: [...document.querySelectorAll('[role=tab]')].find((e) => /Guide/.test(e.textContent))?.getBoundingClientRect(), scroll: document.documentElement.scrollWidth };
    });
    const left = await waitFor(page, () => page.evaluate(() => document.querySelector('#plotter-left-pane')?.getBoundingClientRect().width ?? 0), 3000);
    expect('at 390 px the plot comes first and Data & Layers opens as a sheet', [
      ph.canvas.width < 300 || ph.canvas.height < 400 ? `canvas ${ph.canvas.width}×${ph.canvas.height}` : '',
      left < 380 ? `Data & Layers ${left} px wide` : '',
      !ph.guide || ph.guide.right > 391 ? 'the Guide tab is cut off' : '',
      ph.scroll > 392 ? `the page scrolls sideways (${ph.scroll} px)` : '',
    ], `canvas ${ph.canvas.width.toFixed(0)}×${ph.canvas.height.toFixed(0)}`);
  } finally {
    await closeArea('shell', context, page);
  }
}

export async function runShellNb(browser, base) {
  section('shellnb');
  const { context, page } = await openArea(browser, base, 'shellnb', { layout: null });
  try {
    await page.locator('[data-testid=plotter-title-bar] button[aria-label^="Bytt til norsk"]').click();
    await waitFor(page, async () => ((await attr(page, '[data-testid=plotter-splitter-left]', 'aria-label')) ?? '').startsWith('Endre') ? true : null, 10000);
    const labels = await page.evaluate(() => ({
      left: document.querySelector('[data-testid=plotter-splitter-left]')?.getAttribute('aria-label'),
      dock: document.querySelector('[data-testid=plotter-dock-toggle]')?.getAttribute('aria-label'),
      tabs: [...document.querySelectorAll('[data-testid=plotter-title-bar] [role=tab]')].map((e) => e.textContent.trim()),
      raw: (document.body.innerText.match(/\bplotter\.[a-z]+\.[A-Za-z.]+/g) ?? []).concat([...document.querySelectorAll('[aria-label],[title]')].flatMap((e) => [e.getAttribute('aria-label'), e.getAttribute('title')]).filter((s) => s && /^plotter\.[a-z]+\./.test(s))),
    }));
    expect('the shell in Norwegian: splitters, dock and title bar', [
      labels.left?.startsWith('Endre') ? '' : `left splitter "${labels.left}"`,
      labels.dock === 'Vis analysepanelet' ? '' : `dock toggle "${labels.dock}"`,
      labels.tabs.includes('Arbeidsbenk') ? '' : `tabs ${labels.tabs.join(', ')}`,
      labels.raw.length ? `untranslated keys: ${labels.raw.slice(0, 4).join(', ')}` : '',
    ], `${labels.tabs.join(' · ')}`);
    const cut = await notCut(page, 1440);
    const canvas = await box(page, CANVAS);
    expect('the Norwegian title bar, toolbar and status line fit at 1440', cut, `canvas ${canvas.w.toFixed(0)}×${canvas.h.toFixed(0)}`);
  } finally {
    await closeArea('shellnb', context, page);
  }
}
