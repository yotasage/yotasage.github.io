// npm run ui, area "undofields": one undo entry per field commit (BL224, step B2c). A title typed letter by letter
// and blurred is one Ctrl+Z; Ctrl+Y types it again; focusing and blurring without a change adds no entry; moving
// straight from one field to the next commits the first; Escape while typing restores the value from before;
// a slider moved with keys (Ctrl+Z while it still has the focus) or dragged with the mouse is one entry.

import { expect, section } from './lib.mjs';
import { closeArea, openArea, readState, settle } from './ui-lib.mjs';

const PANEL = '[data-testid=plotter-right-inspector]';

export async function runUndoFields(browser, base) {
  section('undo');
  const { context, page } = await openArea(browser, base, 'undo-fields');
  try {
    // U2a: with nothing selected the Inspector shows the Figure (the Style panel's parts in its sections).
    const title = page.locator(`${PANEL} label:text-is("Figure title") + input`);
    const xLabel = page.locator(`${PANEL} label:text-is("X-axis label") + input`);
    const slider = page.locator(`${PANEL} label:has-text("Base font size") + input[type=range]`);
    await title.first().waitFor({ timeout: 8000 }).catch(() => {}); // the Style panel loads on first use (P5)
    if ((await title.count()) !== 1 || (await slider.count()) !== 1) {
      expect('undo fields setup: the Figure tab shows the title field and the font size slider', [`title ${await title.count()}, slider ${await slider.count()}`]);
      return;
    }
    const undoTitle = () => page.getAttribute('[data-testid=plotter-undo]', 'title');
    const blur = () => page.evaluate(() => document.activeElement?.blur?.());
    const key = async (k, pred) => {
      await blur();
      const b = await readState(page);
      await page.keyboard.press(k);
      return settle(page, b, pred);
    };

    // A 10-character title typed key by key, then blurred: one entry.
    const s0 = await readState(page);
    const t0 = s0.figure.title;
    await title.click();
    await page.keyboard.press('Control+a');
    await page.keyboard.type('Ten chars!', { delay: 20 });
    await blur();
    const typed = await settle(page, s0, (s) => s.figure.title === 'Ten chars!');
    if (!typed.ok) { expect('undo fields setup: typing sets the title', [`title "${typed.state.figure.title}"`]); return; }
    const u1 = await key('Control+z', (s) => s.figure.title === t0);
    expect('a title of 10 characters typed and blurred: one Ctrl+Z restores the old title (BL224)', [
      u1.ok ? '' : `after one Ctrl+Z the title is "${u1.state.figure.title}" (before "${t0}")`,
    ], `"${t0}"`);
    const r1 = await key('Control+y', (s) => s.figure.title === 'Ten chars!');
    expect('then one Ctrl+Y types the whole title again', [r1.ok ? '' : `after Ctrl+Y the title is "${r1.state.figure.title}"`]);

    // Focus and blur without a change: no entry.
    const tipBefore = await undoTitle();
    await title.click();
    await blur();
    await page.waitForTimeout(300);
    expect('a field focused and blurred without a change adds no entry', [
      (await undoTitle()) === tipBefore ? '' : `Undo tooltip changed from "${tipBefore}" to "${await undoTitle()}"`,
    ]);

    // From one field straight into the next: two entries, undone one at a time.
    const x0 = (await readState(page)).figure.xLabel;
    let b = await readState(page);
    await title.click();
    await page.keyboard.press('End');
    await page.keyboard.type(' A');
    await xLabel.click();
    await page.keyboard.press('End');
    await page.keyboard.type(' B');
    await blur();
    const both = await settle(page, b, (s) => s.figure.title === 'Ten chars! A' && s.figure.xLabel === `${x0} B`);
    const ux = await key('Control+z', (s) => s.figure.xLabel === x0);
    const ut = await key('Control+z', (s) => s.figure.title === 'Ten chars!');
    expect('moving from one field straight to the next commits the first (two entries, Ctrl+Z undoes them in turn)', [
      both.ok ? '' : `after typing: title "${both.state.figure.title}", x label "${both.state.figure.xLabel}"`,
      ux.ok && ux.state.figure.title === 'Ten chars! A' ? '' : `after one Ctrl+Z: title "${ux.state.figure.title}", x label "${ux.state.figure.xLabel}"`,
      ut.ok ? '' : `after two: title "${ut.state.figure.title}"`,
    ]);

    // Escape while typing: the value from before editing, no entry.
    const tipEsc = await undoTitle();
    b = await readState(page);
    await title.click();
    await page.keyboard.type('xyz');
    await settle(page, b, (s) => s.figure.title.endsWith('xyz'));
    b = await readState(page);
    await page.keyboard.press('Escape');
    const esc = await settle(page, b, (s) => s.figure.title === 'Ten chars!');
    await blur();
    await page.waitForTimeout(300);
    expect('Escape while typing restores the value from before editing, without an entry', [
      esc.ok ? '' : `title "${esc.state.figure.title}" after Escape`,
      (await title.inputValue()) === 'Ten chars!' ? '' : `the field shows "${await title.inputValue()}"`,
      (await undoTitle()) === tipEsc ? '' : `Undo tooltip changed from "${tipEsc}" to "${await undoTitle()}"`,
    ]);

    // A slider moved with three arrow keys, then Ctrl+Z while it still has the focus: back in one step.
    const f0 = (await readState(page)).figure.fontSize ?? 11.5;
    b = await readState(page);
    await slider.focus();
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
    const moved = await settle(page, b, (s) => s.figure.fontSize === f0 + 1.5);
    b = await readState(page);
    await page.keyboard.press('Control+z');
    const uk = await settle(page, b, (s) => (s.figure.fontSize ?? 11.5) === f0);
    expect('a slider moved with 3 arrow keys: one Ctrl+Z (pressed on the slider) restores it', [
      moved.ok ? '' : `font size ${moved.state.figure.fontSize} after 3 steps (from ${f0})`,
      uk.ok ? '' : `font size ${uk.state.figure.fontSize} after one Ctrl+Z (from ${f0})`,
    ]);

    // A slider dragged with the mouse through several values and released: one entry.
    await blur();
    const box = await slider.boundingBox();
    b = await readState(page);
    await page.mouse.move(box.x + box.width * 0.35, box.y + box.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(box.x + box.width * (0.35 + (0.6 * i) / 8), box.y + box.height / 2);
    await page.mouse.up();
    const dragged = await settle(page, b, (s) => (s.figure.fontSize ?? 11.5) >= 15);
    const ud = await key('Control+z', (s) => (s.figure.fontSize ?? 11.5) === f0);
    expect('a slider dragged through several values and released: one Ctrl+Z restores it', [
      dragged.ok ? '' : `font size ${dragged.state.figure.fontSize} after the drag`,
      ud.ok ? '' : `font size ${ud.state.figure.fontSize} after one Ctrl+Z (from ${f0})`,
    ]);
  } finally {
    await closeArea('undo-fields', context, page);
  }
}
