// Area `shell` of `npm run ui` (U1c-1): the studio shell of docs/fft/design.md §3. At 1440×900 on a first visit the
// shell fills the window with the title bar, toolbar row, both panels, the plot and the status line; the canvas's
// share of the window with both panels open (D39: ≥ 55 % with the headline strip shown, ≥ 60 % with it collapsed) and
// closed (≥ 75 %); the status line's analysis summary,
// hover readout and saved state; a splitter dragged by the pointer (the canvas keeps its picture during the drag and
// takes the new size after it, its backing store matching its box) and by the keys (arrows, Enter collapses and
// restores), both kept across a reload in ys.fft.layout.v1; a damaged stored layout gives the defaults; the dock opens
// with the Harmonics table (U1c-2b; its tabs are area `dock`); at 1100 px Results starts closed and overlays the plot when opened.
import { check, closeArea, idle, openArea, pick, shot, stored, waitFor } from './ui-lib.mjs';

const A = 'shell';
const VIEW = { width: 1440, height: 900 };
const KEY = 'ys.fft.layout.v1';

/** The canvas's box, its share of the window, the panes' widths, the shell's flags and the status line's words. */
const measure = (page) => page.evaluate(() => {
  const q = (s) => document.querySelector(s);
  const c = q('[data-testid=fft-plot] canvas');
  const r = c?.getBoundingClientRect();
  const sh = q('[data-testid=fft-shell]');
  const w = (s) => Math.round(q(s)?.getBoundingClientRect().width ?? -1);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  return {
    share: r ? (r.width * r.height) / (innerWidth * innerHeight) : 0,
    box: r ? [Math.round(r.width), Math.round(r.height)] : null,
    store: c ? [c.width, c.height] : null,
    crisp: c && r ? Math.abs(c.width - Math.round(r.width * dpr)) <= 2 && Math.abs(c.height - Math.round(r.height * dpr)) <= 2 : false,
    left: w('[data-testid=fft-left-pane]'),
    right: w('[data-testid=fft-right-pane]'),
    shellH: Math.round(sh?.getBoundingClientRect().height ?? 0),
    winH: innerHeight,
    mode: sh?.dataset.mode,
    leftOpen: sh?.hasAttribute('data-left-open'),
    rightOpen: sh?.hasAttribute('data-right-open'),
    dockOpen: sh?.hasAttribute('data-dock-open'),
    summary: q('[data-testid=fft-status-summary]')?.textContent ?? '',
    strip: Math.round(q('[data-testid=fft-strip]')?.getBoundingClientRect().height ?? -1),
    stored: localStorage.getItem('ys.fft.layout.v1'),
  };
});

const pct = (x) => `${(x * 100).toFixed(1)} %`;

async function firstVisit(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW });
  try {
    await page.waitForSelector('[data-testid=fft-plot] canvas');
    await page.waitForSelector('[data-testid=fft-strip-row]');
    await page.waitForTimeout(300);
    let m = await measure(page);
    const regions = await page.evaluate(() => ['fft-title-bar', 'fft-toolbar-row', 'fft-left-pane', 'fft-stage', 'fft-right-pane', 'fft-status-line'].filter((id) => !document.querySelector(`[data-testid=${id}]`)));
    check(A, 'first visit at 1440×900: the shell fills the window, every region there, both panels open', m.shellH === m.winH && regions.length === 0 && m.mode === 'wide' && m.leftOpen && m.rightOpen && !m.dockOpen,
      `shell ${m.shellH}/${m.winH} px, mode ${m.mode}, missing [${regions}], left ${m.left}, right ${m.right}`);
    // design.md §1: the plot's share of 1440×900 with both panels open (P10; U1c-2b: Results as a 200 px list, the
    // toolbar in one row, the plot edge to edge); D39 (U4d-2a): ≥ 55 % with the headline strip shown, ≥ 60 % with it
    // collapsed (one click on its ▴; ▾ on the bar's tab brings it back).
    check(A, 'canvas ≥ 55 % of the window with both panels open and the headline strip shown (D39)', m.share >= 0.55 && m.left >= 240 && m.right >= 200 && m.strip >= 60,
      `${pct(m.share)} (canvas ${m.box}, panels ${m.left} + ${m.right} px, strip ${m.strip} px)`);
    await page.locator('[data-testid=fft-strip-collapse]').click();
    await waitFor(page, async () => { const x = await measure(page); return x.strip < 20 && x.crisp; }, 3000);
    const folded = await measure(page);
    check(A, 'canvas ≥ 60 % of the window with both panels open and the headline strip collapsed (D39)', folded.share >= 0.6 && folded.left >= 240 && folded.right >= 200 && folded.strip < 20,
      `${pct(folded.share)} (canvas ${folded.box}, panels ${folded.left} + ${folded.right} px, bar ${folded.strip} px)`);
    await page.locator('[data-testid=fft-strip-expand]').click();
    await page.waitForSelector('[data-testid=fft-strip-row]');
    check(A, 'status line: the analysis in short', /^(DFT · N|Welch · |CZT · N)[\s\S]* · /.test(m.summary), m.summary);
    await shot(page, 'shell-1440-open.png');

    await page.locator('[data-testid=fft-toggle-left]').click();
    await page.locator('[data-testid=fft-toggle-right]').click();
    await waitFor(page, async () => { const x = await measure(page); return x.share >= 0.75 && x.crisp; }, 3000);
    m = await measure(page);
    check(A, 'canvas ≥ 75 % of the window with both panels closed', m.share >= 0.75 && !m.leftOpen && !m.rightOpen, `${pct(m.share)} (canvas ${m.box})`);
    check(A, 'the canvas follows the stage, crisp (backing store = box × ratio)', m.crisp, `box ${m.box}, store ${m.store}`);
    await page.locator('[data-testid=fft-toggle-left]').click();
    await page.locator('[data-testid=fft-toggle-right]').click();
    await waitFor(page, async () => { const x = await measure(page); return x.leftOpen && x.rightOpen; }, 3000);

    // The hover readout on the status line, the saved state after an edit.
    const box = await page.locator('[data-testid=fft-plot] canvas').boundingBox();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    const readout = await waitFor(page, () => page.evaluate(() => {
      const r = document.querySelector('[data-testid=fft-status-line] [data-testid=fft-readout]');
      return r && /^x = /.test(r.textContent.trim()) ? r.textContent.trim() : null;
    }), 2000);
    check(A, 'hover readout on the status line', !!readout, readout || 'no x = … in the status line');
    await page.mouse.move(0, 0);
    await pick(page, 'fft-window', 'blackman-harris');
    await idle(page, 30_000, (d) => d.window === 'blackman-harris');
    const saved = await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=fft-save-state]')?.dataset.state === 'saved'), 3000);
    check(A, 'saved state on the status line after an edit', !!saved, String(await page.evaluate(() => document.querySelector('[data-testid=fft-save-state]')?.textContent ?? 'none')));
  } finally {
    await closeArea(A, context, page);
  }
}

async function splitters(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-split`, { viewport: VIEW });
  try {
    await page.waitForSelector('[data-testid=fft-plot] canvas');
    await page.waitForTimeout(300);
    const m0 = await measure(page);
    // Pointer drag of the left splitter by +80 px in small steps; the canvas's backing store does not change while the
    // pointer moves (no new picture per pixel), and follows within a moment of the release.
    const s = await page.locator('[data-testid=fft-splitter-left]').boundingBox();
    const x0 = s.x + s.width / 2;
    const y0 = s.y + s.height / 2;
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    for (let i = 1; i <= 16; i++) await page.mouse.move(x0 + i * 5, y0);
    const mid = await measure(page);
    await page.mouse.up();
    const m1 = await waitFor(page, async () => { const x = await measure(page); return x.crisp && x.box[0] < m0.box[0] - 60 ? x : null; }, 3000) || (await measure(page));
    check(A, 'left splitter drag +80 px: panel and canvas follow, crisp after the release', Math.abs(m1.left - m0.left - 80) <= 2 && m1.box[0] <= m0.box[0] - 76 && m1.crisp,
      `left ${m0.left} → ${m1.left}, canvas ${m0.box} → ${m1.box}, store ${m1.store}`);
    check(A, 'no new picture while the splitter moves', mid.store[0] === m0.store[0], `store during the drag ${mid.store}, before ${m0.store}`);

    // Keys on the right splitter: ArrowLeft +16, Shift+ArrowLeft +64, Enter collapses and restores.
    const right = page.locator('[data-testid=fft-splitter-right]');
    await right.focus();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Shift+ArrowLeft');
    let m2 = await waitFor(page, async () => { const x = await measure(page); return x.right === m0.right + 80 ? x : null; }, 2000) || (await measure(page));
    const aria = await right.getAttribute('aria-valuenow');
    check(A, 'right splitter keys: ArrowLeft +16, Shift+ArrowLeft +64 (aria-valuenow)', m2.right === m0.right + 80 && Number(aria) === m0.right + 80, `right ${m0.right} → ${m2.right}, aria-valuenow ${aria}`);
    await page.keyboard.press('Enter');
    const closed = await waitFor(page, async () => !(await measure(page)).rightOpen, 2000);
    await page.keyboard.press('Enter');
    const back = await waitFor(page, async () => { const x = await measure(page); return x.rightOpen && x.right === m0.right + 80 ? x : null; }, 2000);
    check(A, 'Enter on the splitter collapses Results and restores it at its size', !!closed && !!back, `closed ${!!closed}, back ${back ? back.right : 'no'}`);

    // The dock: opens from the status line at its chosen tab (U1c-2b: Harmonics table on a first visit).
    await page.locator('[data-testid=fft-toggle-dock]').click();
    const dock = await waitFor(page, () => page.evaluate(() => {
      const d = document.querySelector('[data-testid=fft-dock]');
      const rows = d?.querySelectorAll('[data-testid=fft-dock-panel] [data-testid=fft-harmonics-table] tbody tr').length ?? 0;
      return d && d.getBoundingClientRect().height > 80 && d.dataset.tab === 'harmonics' && rows >= 1 ? rows : null;
    }), 3000);
    check(A, 'the dock opens from the status line with the Harmonics table', !!dock, `${dock || 0} harmonics rows in the dock`);

    // Reload: sizes, the open dock and the open panels come back from ys.fft.layout.v1.
    m2 = await measure(page);
    await page.reload({ waitUntil: 'load' });
    await idle(page, 30_000);
    await page.waitForSelector('[data-testid=fft-plot] canvas');
    const m3 = await measure(page);
    check(A, 'reload keeps the panel sizes and the open dock (ys.fft.layout.v1)', m3.left === m1.left && m3.right === m0.right + 80 && m3.dockOpen && m3.leftOpen && m3.rightOpen,
      `left ${m3.left} (${m1.left}), right ${m3.right} (${m0.right + 80}), dock ${m3.dockOpen}; stored ${m2.stored}`);
    await shot(page, 'shell-1440-dock.png');
  } finally {
    await closeArea(`${A}-split`, context, page);
  }
}

async function damaged(browser, base) {
  // A damaged and a hostile stored layout give the defaults (each field checked on its own).
  for (const [label, raw] of [['not JSON', '{left:'], ['out of range', JSON.stringify({ left: 5, right: 1e9, dock: 'x', leftOpen: 'yes' })]]) {
    const { context, page } = await openArea(browser, base, `${A}-stored`, { viewport: VIEW, init: [stored(KEY, raw)] });
    try {
      await page.waitForSelector('[data-testid=fft-plot] canvas');
      const m = await measure(page);
      check(A, `a stored layout ${label} gives the defaults`, m.left === 240 && m.right === 200 && m.leftOpen && m.rightOpen && !m.dockOpen, `left ${m.left}, right ${m.right}, open ${m.leftOpen}/${m.rightOpen}, dock ${m.dockOpen}`);
    } finally {
      await closeArea(`${A}-stored`, context, page);
    }
  }
}

async function medium(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-1100`, { viewport: { width: 1100, height: 800 } });
  try {
    await page.waitForSelector('[data-testid=fft-plot] canvas');
    const m = await measure(page);
    await page.locator('[data-testid=fft-toggle-right]').click();
    const over = await waitFor(page, () => page.evaluate(() => {
      const r = document.querySelector('[data-testid=fft-right-pane]');
      return r && getComputedStyle(r).position === 'absolute' && r.getBoundingClientRect().width >= 180;
    }), 2000);
    const m2 = await measure(page);
    check(A, '1100 px: Results starts closed and overlays the plot when opened', m.mode === 'medium' && !m.rightOpen && m.leftOpen && !!over && m2.box[0] === m.box[0],
      `mode ${m.mode}, right open ${m.rightOpen} → ${m2.rightOpen}, overlay ${!!over}, canvas ${m.box} → ${m2.box}`);
  } finally {
    await closeArea(`${A}-1100`, context, page);
  }
}

/** Area `shell`. */
export async function runShell(browser, base) {
  for (const f of [firstVisit, splitters, damaged, medium]) {
    try {
      await f(browser, base);
    } catch (e) {
      check(A, `${f.name}: ran to the end`, false, `threw ${String(e?.message ?? e).split('\n')[0]}`);
    }
  }
}
