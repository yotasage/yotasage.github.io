// Area `undo` of `npm run ui` (U1b): the store on the page. Undo and Redo of a window change (button, tooltip with the
// entry's label, Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y), one entry per commit (a field's typing adds none until Enter, Tab or
// blur; Ctrl+Z in a field stays the field's), a slider's drag as one entry, and the session restored on reload with an
// opened file (kept in IndexedDB) and the setup.
import { check, closeArea, idle, openArea, waitFor } from './ui-lib.mjs';

const A = 'undo';
const UNDO = '[data-testid=fft-undo]';
const REDO = '[data-testid=fft-redo]';

const state = (page) => page.evaluate(([u, r]) => {
  const a = document.querySelector(u);
  const b = document.querySelector(r);
  return { undo: a ? !a.disabled : null, redo: b ? !b.disabled : null, undoTitle: a?.title ?? '', redoTitle: b?.title ?? '' };
}, [UNDO, REDO]);

/** Clicks Undo until it is disabled; the number of entries undone (at most `max`). */
async function undoAll(page, max = 20) {
  const titles = [];
  while (titles.length < max && (await state(page)).undo) {
    titles.push((await state(page)).undoTitle);
    await page.locator(UNDO).click();
    await idle(page, 30_000);
  }
  return titles;
}

/** A small CSV (4096 rows of a sine, under the worker's 4 MB, so the page keeps its samples). */
function smallCsv(name) {
  const rows = ['t,v'];
  for (let i = 0; i < 4096; i++) rows.push(`${(i * 1e-6).toExponential(6)},${Math.sin((2 * Math.PI * 37 * i) / 4096).toFixed(6)}`);
  return { name, mimeType: 'text/csv', buffer: Buffer.from(`${rows.join('\n')}\n`) };
}

/** Change the window, Undo restores it, Redo re-applies it; one entry; Ctrl+Z and Ctrl+Y on the page. */
async function windowUndo(browser, base) {
  const { context, page } = await openArea(browser, base, A);
  try {
    const s0 = await state(page);
    const before = (await idle(page)).window;
    await page.locator('#fft-window').selectOption('blackman-harris');
    await idle(page, 30_000, (d) => d.window === 'blackman-harris');
    const s1 = await state(page);
    check(A, 'a new page has nothing to undo; a window change is one entry with its label in the tooltip',
      s0.undo === false && s0.redo === false && s1.undo === true && /Undo Window: .* → 4-term Blackman–Harris/.test(s1.undoTitle),
      `before: undo ${s0.undo}, redo ${s0.redo}; after: "${s1.undoTitle}"`);
    await page.locator(UNDO).click();
    const u = await idle(page, 30_000, (d) => d.window === before);
    const s2 = await state(page);
    check(A, 'Undo restores the window; nothing more to undo (one entry per commit), Redo names it', !!u && s2.undo === false && s2.redo === true && /^Redo Window: /.test(s2.redoTitle),
      `window ${u ? u.window : '?'} (was ${before}); undo ${s2.undo}, "${s2.redoTitle}"`);
    await page.locator(REDO).click();
    const r = await idle(page, 30_000, (d) => d.window === 'blackman-harris');
    check(A, 'Redo re-applies the window', !!r, `window ${r ? r.window : '?'}`);
    await page.locator('h1, body').first().click({ position: { x: 2, y: 2 } }).catch(() => {});
    await page.keyboard.press('Control+z');
    const k1 = await idle(page, 30_000, (d) => d.window === before);
    await page.keyboard.press('Control+y');
    const k2 = await idle(page, 30_000, (d) => d.window === 'blackman-harris');
    await page.keyboard.press('Control+z');
    await idle(page, 30_000, (d) => d.window === before);
    await page.keyboard.press('Control+Shift+z');
    const k3 = await idle(page, 30_000, (d) => d.window === 'blackman-harris');
    check(A, 'Ctrl+Z undoes, Ctrl+Y and Ctrl+Shift+Z redo on the page', !!k1 && !!k2 && !!k3, `after Ctrl+Z ${k1 ? k1.window : '?'}, Ctrl+Y ${k2 ? k2.window : '?'}, Ctrl+Shift+Z ${k3 ? k3.window : '?'}`);
  } finally {
    await closeArea(A, context, page);
  }
}

/** Typing in N adds no entry until Tab; Ctrl+Z in the field is the field's; a slider's drag is one entry. */
async function typing(browser, base) {
  const { context, page } = await openArea(browser, base, A);
  try {
    const n0 = (await idle(page)).n;
    await page.locator('#fft-est').selectOption('dft');
    await idle(page, 30_000, (d) => d.estimator === 'dft');
    const est = (await state(page)).undoTitle;
    await page.locator('#fft-n').click();
    await page.keyboard.press('Control+A');
    await page.keyboard.type('1024', { delay: 30 });
    await page.waitForTimeout(300);
    const typingTitle = (await state(page)).undoTitle;
    await page.keyboard.press('Control+z'); // the field's own text undo, not the page's
    await page.waitForTimeout(300);
    const estAfter = (await idle(page)).estimator;
    check(A, 'typing into N adds no entry until it is committed; Ctrl+Z in the field leaves the page alone',
      typingTitle === est && estAfter === 'dft', `tooltip while typing "${typingTitle}" (before "${est}"), estimator after Ctrl+Z in the field: ${estAfter}`);
    await page.locator('#fft-n').click();
    await page.keyboard.press('Control+A');
    await page.keyboard.type('1024', { delay: 30 });
    await page.keyboard.press('Tab');
    const d1 = await idle(page, 30_000, (d) => d.n === '1024');
    const t1 = (await state(page)).undoTitle;
    check(A, 'Tab commits N as one entry labelled "N: … → 1024"', !!d1 && /^Undo N: .* → 1024$/.test(t1), `N ${d1 ? d1.n : '?'}, "${t1}"`);
    await page.locator(UNDO).click();
    const d2 = await idle(page, 30_000, (d) => d.n !== '1024');
    check(A, 'Undo takes N back', !!d2 && (await state(page)).undoTitle === est, `N ${d2 ? d2.n : '?'} (was ${n0} on Welch), tooltip "${(await state(page)).undoTitle}"`);

    // Kaiser's β slider: a drag across it is one entry.
    await page.locator('#fft-window').selectOption('kaiser');
    await idle(page, 30_000, (d) => d.window === 'kaiser');
    await page.locator('#fft-kaiser-beta').scrollIntoViewIfNeeded();
    const box = await page.locator('#fft-kaiser-beta').boundingBox();
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) {
      await page.mouse.move(box.x + box.width * (0.2 + i * 0.1), box.y + box.height / 2);
      await page.waitForTimeout(60);
    }
    await page.mouse.up();
    await idle(page, 30_000);
    const t3 = (await state(page)).undoTitle;
    const entries = await undoAll(page);
    check(A, 'a drag of Kaiser β is one entry labelled with its change', /^Undo Window: Kaiser β [\d.]+ → Kaiser β [\d.]+$/.test(t3) && entries.length === 2,
      `entries (the window, the drag; DFT was already the estimator): ${entries.join(' | ')}`);
  } finally {
    await closeArea(A, context, page);
  }
}

/** P25: a reload restores the opened file (from IndexedDB), the setup and the plot tab; the history starts empty. */
async function reloadFile(browser, base) {
  const { context, page } = await openArea(browser, base, A);
  try {
    await page.locator('[data-testid=fft-file-input]').setInputFiles(smallCsv('kept-tone.csv'));
    const d0 = await idle(page, 30_000, (d) => d.active.includes('kept-tone'));
    await page.locator('#fft-window').selectOption('flattop');
    await idle(page, 30_000, (d) => d.window === 'flattop');
    await page.getByRole('tab', { name: 'Time domain', exact: true }).click();
    await page.waitForTimeout(1500); // the autosave's 500 ms and the IndexedDB write
    await page.reload({ waitUntil: 'load' });
    const d = await idle(page, 30_000, (x) => x.active.includes('kept-tone'));
    const tab = await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=fft-plot]')?.dataset.tab), 5000);
    const s = await state(page);
    check(A, 'a reload restores the opened file (4096 samples, from IndexedDB), the window and the plot tab; nothing to undo',
      !!d0 && !!d && Number(d.full) === 4096 && d.window === 'flattop' && tab === 'time' && s.undo === false,
      d ? `after the reload: ${d.active}, ${d.full} samples, window ${d.window}, tab ${tab}, undo ${s.undo}` : 'the file was not back within 30 s');
  } finally {
    await closeArea(A, context, page);
  }
}

/** Area `undo`. */
export async function runUndo(browser, base) {
  for (const f of [windowUndo, typing, reloadFile]) {
    try {
      await f(browser, base);
    } catch (e) {
      check(A, `${f.name}: ran to the end`, false, `threw ${String(e?.message ?? e).split('\n')[0]}`);
    }
  }
}
