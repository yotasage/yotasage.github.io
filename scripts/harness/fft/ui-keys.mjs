// Area `keys` of `npm run ui` (X2b-1a, docs/fft/notes-X2b-1a.md): the page's one key router (components/Fft/useFftKeys.ts
// on lib/fft/keys.ts). On the start example's spectrum, with the pointer off the plot: every key moved onto the router
// (V H Z A, T Shift+T B Shift+B R, C Shift+C P N Shift+N, M, Backspace, Mod+Z Mod+Shift+Z Mod+Y, Mod+O) does its effect
// with the focus on the body and on a toolbar button (each round in a fresh context), Backspace deletes as Delete does
// and Mod+Z also works with ⌘ (metaKey). Nothing happens in a text field (and Mod+O opens no file chooser there), in an
// open toolbar menu (plain R and V, the focus on its button and in its panel), in the Coherent setup dialog, with the
// Theory tab shown, or under the meter view (the plot's keys; Mod+Z still undoes there). Delete's order: the selected
// note, then the selected marker, then the active cursor. Space held over the plot still pans and ← → on the focused
// plot still move the active cursor (their parts' own listeners).
import { check, closeArea, openArea, openMenu, stored, waitFor } from './ui-lib.mjs';

const A = 'keys';
const VIEW = { width: 1440, height: 900 };
const CANVAS = '[data-testid=fft-plot] canvas';

/** What the keys change: the tool, the view, the cursors, the pinned markers, the notes, the undo entry. */
const st = (page) => page.evaluate(() => {
  const p = document.querySelector('[data-testid=fft-plot]')?.dataset ?? {};
  const c = document.querySelector('[data-testid=fft-cursors]')?.dataset ?? {};
  const o = document.querySelector('[data-testid=fft-pins]')?.dataset ?? {};
  const n = (s) => (s ?? '').split(';').filter(Boolean).length;
  return {
    tool: p.tool ?? '', xlim: p.xlim ?? '', zoomed: p.zoomed ?? '', a: c.a ?? '', b: c.b ?? '', active: c.active ?? '',
    pins: n(o.pins), psel: o.selected ?? '', notes: n(p.notes), nsel: p.noteSel ?? '', notesAt: p.notes ?? '',
    undo: document.querySelector('[data-testid=fft-undo]')?.title ?? '', meter: !!document.querySelector('[data-testid=fft-meter]'),
  };
});
/** The parts of the state a key could change (compared as one string). */
const sig = (s) => [s.tool, s.xlim, s.zoomed, s.a, s.b, s.pins, s.notes, s.undo].join(' | ');
const until = async (page, pred, ms = 4000) => (await waitFor(page, async () => { const s = await st(page); return pred(s) ? s : null; }, ms)) || (await st(page));
const blur = (page) => page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));
const chooser = (page, ms) => page.waitForEvent('filechooser', { timeout: ms }).then(() => true, () => false);

/** The rows of the round: the key pressed and the change it must make (`s` now, `p` before). */
const ROWS = [
  ['h', (s) => s.tool === 'pan'], ['z', (s) => s.tool === 'zoom'], ['a', (s) => s.tool === 'arrow'], ['v', (s) => s.tool === 'pointer'],
  ['t', (s) => s.zoomed === '1'], ['Shift+T', (s) => s.zoomed === '0'], ['b', (s, p) => s.xlim !== p.xlim && s.zoomed === '1'],
  ['Shift+B', (s, p) => s.xlim !== p.xlim && s.zoomed === '0'], ['t', (s) => s.zoomed === '1'], ['r', (s) => s.zoomed === '0'],
  ['c', (s) => s.a !== ''], ['Shift+C', (s) => s.b !== '' && s.active === 'b'], ['p', (s, p) => s.b !== p.b],
  ['n', (s, p) => s.b !== p.b], ['Shift+N', (s, p) => s.b !== p.b],
  ['m', (s, p) => s.pins === p.pins + 1 && s.psel !== ''], ['Delete', (s, p) => s.pins === p.pins - 1],
  ['m', (s, p) => s.pins === p.pins + 1], ['Backspace', (s, p) => s.pins === p.pins - 1],
  ['Control+z', (s, p) => s.pins === p.pins + 1], ['Control+Shift+z', (s, p) => s.pins === p.pins - 1],
  ['Meta+z', (s, p) => s.pins === p.pins + 1], ['Control+y', (s, p) => s.pins === p.pins - 1],
];

/** Every row with the focus on `where` (the body, or a toolbar button), in a fresh context; the rows that failed. */
async function round(browser, base, where) {
  const { context, page } = await openArea(browser, base, `${A}-${where}`, { viewport: VIEW, init: [stored('site.theme', 'light')] });
  const bad = [];
  try {
    await page.mouse.move(4, 4);
    const focus = () => (where === 'body' ? blur(page) : page.locator('[data-testid=fft-tool-pointer]').focus());
    for (const [key, ok] of ROWS) {
      await focus();
      const p = await st(page);
      await page.keyboard.press(key);
      const s = await until(page, (x) => ok(x, p));
      if (!ok(s, p)) bad.push(`${key} (${sig(p)} → ${sig(s)})`);
    }
    await focus();
    const [opened] = await Promise.all([chooser(page, 3000), page.keyboard.press('Control+o')]);
    if (!opened) bad.push('Control+O (no file chooser)');
  } finally {
    await closeArea(`${A}-${where}`, context, page);
  }
  return bad;
}

/** Keys pressed where the page must leave them alone: the state is unchanged. */
async function still(page, keys) {
  const before = await st(page);
  for (const k of keys) await page.keyboard.press(k);
  await page.waitForTimeout(400);
  const after = await st(page);
  return { same: sig(before) === sig(after), detail: sig(before) === sig(after) ? sig(after) : `${sig(before)} → ${sig(after)}` };
}

async function guards(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW, init: [stored('site.theme', 'light')] });
  try {
    await page.mouse.move(4, 4);
    await blur(page);
    await page.keyboard.press('h');
    await page.keyboard.press('t');
    await page.keyboard.press('c');
    await until(page, (s) => s.tool === 'pan' && s.zoomed === '1' && s.a !== '');

    // A text field keeps its keys (Escape puts its text back); Mod+O opens no file chooser there.
    const fs = page.locator('#fft-fs');
    await fs.scrollIntoViewIfNeeded();
    await fs.focus();
    const typed = await still(page, ['v', 'r', 'c', 'm', 'Delete', 'Control+z']);
    const [opened] = await Promise.all([chooser(page, 1500), page.keyboard.press('Control+o')]);
    await page.keyboard.press('Escape');
    await blur(page);
    check(A, 'in a text field the page\'s keys do nothing (V R C M Delete Ctrl+Z) and Ctrl+O opens no file chooser', typed.same && !opened, `${typed.detail}; chooser ${opened}`);

    // An open toolbar menu (a disclosure: the focus on its button, then in its panel) keeps plain R and V.
    await openMenu(page, 'fft-export-menu');
    const onBtn = await still(page, ['r', 'v']);
    await page.locator('[data-testid=fft-export-menu-panel] button').first().focus();
    const inPanel = await still(page, ['r', 'v']);
    await page.keyboard.press('Escape');
    check(A, 'in an open toolbar menu plain R and V do nothing (the focus on its button and in its panel)', onBtn.same && inPanel.same, `button: ${onBtn.detail}; panel: ${inPanel.detail}`);

    // The Coherent setup dialog keeps its plain keys.
    await page.locator('[data-testid=fft-open-coherent]').click();
    await page.locator('[data-testid=fft-coherent]').waitFor();
    await page.waitForTimeout(300);
    const coh = await still(page, ['v', 'r']);
    await page.keyboard.press('Escape');
    const closed = await waitFor(page, async () => (await page.locator('[data-testid=fft-coherent]').count()) === 0, 4000);
    check(A, 'in the Coherent setup dialog plain V and R do nothing', coh.same && !!closed, `${coh.detail}; closed by Escape ${!!closed}`);

    // The Theory tab: the analyzer's keys are off.
    await page.locator('[data-testid=fft-ws-tab-theory]').click();
    await page.locator('[data-testid=fft-theory]').waitFor();
    await blur(page);
    const theory = await still(page, ['v', 'r', 'c', 'm', 'Delete', 'Control+z']);
    await page.locator('[data-testid=fft-ws-tab-analyzer]').click();
    await waitFor(page, async () => (await page.locator('[data-testid=fft-theory]').count()) === 0, 4000);
    check(A, 'with the Theory tab shown the page\'s keys do nothing (V R C M Delete Ctrl+Z)', theory.same, theory.detail);

    // The meter view: the plot's keys are off; Ctrl+Z (not a plot key) still undoes, here the meter view itself.
    await page.locator('[data-testid=fft-strip-meter]').click();
    await page.locator('[data-testid=fft-meter]').waitFor();
    const meter = await still(page, ['v', 'r', 'c', 'm', 'Delete', 't']);
    await page.keyboard.press('Control+z');
    const off = await until(page, (s) => !s.meter);
    check(A, 'under the meter view the plot\'s keys do nothing (V R C M Delete T); Ctrl+Z still undoes (the meter view goes)', meter.same && !off.meter, `${meter.detail}; meter after Ctrl+Z ${off.meter}`);

    // Delete's order: the selected note, then the selected marker, then the active cursor.
    await blur(page);
    await page.keyboard.press('v');
    await page.keyboard.press('r');
    const box = await page.locator(CANVAS).boundingBox();
    const area = ((await page.locator('[data-testid=fft-plot]').getAttribute('data-area')) ?? '').split(',').map(Number);
    const pt = { x: box.x + area[0] + area[2] * 0.3, y: box.y + area[1] + area[3] * 0.3 };
    await page.locator('[data-testid=fft-tool-text]').click();
    await page.mouse.click(pt.x, pt.y);
    await waitFor(page, () => page.locator('[data-testid=plotter-item-editor]').count(), 4000);
    await page.keyboard.type('Key');
    await page.keyboard.press('Enter');
    let s = await until(page, (x) => x.notes === 1);
    await blur(page);
    await page.keyboard.press('v');
    const [, , , , , , bx, by, bw, bh] = s.notesAt.split(';')[0].split('|').map(Number);
    await page.mouse.click(box.x + bx + bw / 2, box.y + by + bh / 2);
    await until(page, (x) => x.nsel !== '');
    await page.mouse.move(4, 4);
    await blur(page);
    await page.keyboard.press('c');
    await until(page, (x) => x.a !== '' && x.active === 'a');
    await page.keyboard.press('m');
    const s0 = await until(page, (x) => x.psel !== '' && x.pins > 0);
    await page.keyboard.press('Delete');
    const s1 = await until(page, (x) => x.notes === 0);
    await page.keyboard.press('Delete');
    const s2 = await until(page, (x) => x.pins === s0.pins - 1);
    await page.keyboard.press('Delete');
    const s3 = await until(page, (x) => x.a === '');
    const fmt = (x) => `notes ${x.notes} (sel ${x.nsel || '–'}), pins ${x.pins} (sel ${x.psel || '–'}), A ${x.a || '–'}`;
    check(A, 'Delete removes the selected note first, then the selected marker, then the active cursor',
      s0.notes === 1 && s0.nsel !== '' && s0.psel !== '' && s0.a !== ''
        && s1.notes === 0 && s1.pins === s0.pins && s1.a === s0.a
        && s2.pins === s0.pins - 1 && s2.a === s0.a
        && s3.a === '',
      [s0, s1, s2, s3].map(fmt).join(' → '));

    // Space held over the plot pans (zoomed in first); ← → on the focused plot move the active cursor.
    await page.keyboard.press('t');
    const z = await until(page, (x) => x.zoomed === '1');
    const mid = { x: box.x + area[0] + area[2] * 0.5, y: box.y + area[1] + area[3] * 0.5 };
    await page.mouse.move(mid.x, mid.y);
    await page.keyboard.down('Space');
    await page.mouse.down();
    await page.mouse.move(mid.x - 120, mid.y, { steps: 10 });
    await page.mouse.up();
    await page.keyboard.up('Space');
    const pan = await until(page, (x) => x.xlim !== z.xlim);
    check(A, 'Space held over the plot and a drag pan the view (the tool stays Pointer)', pan.xlim !== z.xlim && pan.tool === 'pointer', `X ${z.xlim} → ${pan.xlim}, tool ${pan.tool}`);
    await page.mouse.move(4, 4);
    await blur(page);
    await page.keyboard.press('c');
    const c0 = await until(page, (x) => x.a !== '');
    await page.locator(CANVAS).focus();
    await page.keyboard.press('ArrowRight');
    const c1 = await until(page, (x) => x.a !== c0.a);
    await page.keyboard.press('ArrowLeft');
    const c2 = await until(page, (x) => x.a === c0.a);
    check(A, '→ and ← on the focused plot move the active cursor one bin and back', c1.a !== c0.a && c2.a === c0.a, `A ${c0.a} → ${c1.a} → ${c2.a}`);
  } finally {
    await closeArea(A, context, page);
  }
}

export async function runKeys(browser, base) {
  for (const where of ['body', 'button']) {
    const bad = await round(browser, base, where);
    check(A, `every moved key acts with the focus on the ${where === 'body' ? 'page body' : 'toolbar\'s Pointer button'} (V H Z A, T Shift+T B Shift+B R, C Shift+C P N Shift+N, M, Delete, Backspace, Ctrl+Z, Ctrl+Shift+Z, ⌘Z, Ctrl+Y, Ctrl+O)`,
      bad.length === 0, bad.join('; ') || `${ROWS.length + 1} keys`);
  }
  await guards(browser, base);
}
