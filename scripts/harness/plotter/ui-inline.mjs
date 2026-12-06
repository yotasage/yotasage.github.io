// Inline editing on the canvas (X3b, milestones-2.md X3, ux.md §1): text boxes, arrow labels and marker labels are
// edited in a field laid over the item. Each edit is one undo entry (Undo restores it and leaves the Undo title as it
// was before the edit, Redo applies it again); placing a text box or an arrow and typing its text is one entry; Esc
// cancels with no entry; a new text box left empty disappears with no entry; Tab selects and F2 or Enter edits by
// keyboard; a touch double tap on an item edits it; the field is named in Norwegian too.
import { expect, section } from './lib.mjs';
import { CANVAS, closeArea, hover, openArea, readState, settle, waitFor } from './ui-lib.mjs';
import { toucher } from './ui-touch.mjs';

const EDITOR = '[data-testid=plotter-item-editor]';

export async function runInline(browser, base) {
  section('inline');
  const { context, page } = await openArea(browser, base, 'inline', { viewport: { width: 1440, height: 1800 } });
  try {
    const undoTitle = () => page.getAttribute('[data-testid=plotter-undo]', 'title');
    const editor = async (ms = 3000) => {
      try { await page.locator(EDITOR).waitFor({ timeout: ms }); } catch { return null; }
      return page.evaluate((sel) => {
        const el = document.querySelector(sel);
        return { kind: el.dataset.kind, item: el.dataset.item, focused: document.activeElement === el, value: el.value, label: el.getAttribute('aria-label') };
      }, EDITOR);
    };
    const gone = () => waitFor(page, async () => (await page.locator(EDITOR).count()) === 0, 3000);
    /** Ctrl+Z or Ctrl+Y with the focus outside any field, then the state once `pred` holds. */
    const key = async (k, pred) => {
      await page.evaluate(() => document.activeElement?.blur?.());
      const b = await readState(page);
      await page.keyboard.press(k);
      return settle(page, b, pred);
    };
    const ann = (s, id) => s.figure.annotations.find((a) => a.id === id);
    const tool = (name) => page.click(`[data-testid=plotter-tool-${name}]`);

    // 1. A new text box: placing it opens the field with "Note" selected; typing (Shift+Enter a new line) and Enter
    //    give one undo entry for placing and typing together.
    await tool('textbox');
    const a = await hover(page, 0.3, 0.35);
    let title0 = await undoTitle();
    let b = await readState(page);
    await page.mouse.click(a.x, a.y);
    let ed = await editor();
    await page.keyboard.type('Hello');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('World');
    await page.keyboard.press('Enter');
    let st = await settle(page, b, (s) => s.figure.annotations.some((x) => x.text === 'Hello\nWorld'));
    const box = st.state?.figure.annotations.find((x) => x.text === 'Hello\nWorld');
    const closed = await gone();
    const back = box ? await key('Control+z', (s) => !ann(s, box.id)) : { ok: false };
    const titleAfterUndo = await undoTitle();
    const again = box ? await key('Control+y', (s) => ann(s, box.id)?.text === 'Hello\nWorld') : { ok: false };
    expect('a new text box opens the inline editor; typing with Shift+Enter and Enter is one undo entry with placing it', [
      ed && ed.kind === 'annotation' && ed.focused && ed.value === 'Note' ? '' : `editor ${JSON.stringify(ed)}`,
      box ? '' : 'the text box does not hold the typed text',
      closed ? '' : 'the editor stayed open after Enter',
      back.ok ? '' : 'Undo did not remove the new text box',
      titleAfterUndo === title0 ? '' : `Undo title "${titleAfterUndo}" (before: "${title0}"): more than one entry`,
      again.ok ? '' : 'Redo did not bring the text box back with its text',
    ]);
    await tool('cursors');

    // 2. Double click on the text box edits it in place: one entry; Undo restores the text, Redo applies it again.
    if (box) {
      title0 = await undoTitle();
      b = await readState(page);
      await page.mouse.dblclick(a.x + 14, a.y);
      ed = await editor();
      await page.keyboard.type('Edited');
      await page.keyboard.press('Enter');
      st = await settle(page, b, (s) => ann(s, box.id)?.text === 'Edited');
      const u = await key('Control+z', (s) => ann(s, box.id)?.text === 'Hello\nWorld');
      const t1 = await undoTitle();
      const r = await key('Control+y', (s) => ann(s, box.id)?.text === 'Edited');
      expect('a double click on a text box edits its text in place; the edit is one undo entry', [
        ed && ed.item === box.id && ed.value === 'Hello\nWorld' ? '' : `editor ${JSON.stringify(ed)}`,
        st.ok ? '' : 'the text did not change',
        u.ok && t1 === title0 ? '' : `Undo: restored ${u.ok}, title "${t1}" (before "${title0}")`,
        r.ok ? '' : 'Redo did not apply the edit again',
      ]);

      // 3. Esc cancels: the text stays and no entry is added.
      title0 = await undoTitle();
      await page.mouse.dblclick(a.x + 14, a.y);
      ed = await editor();
      await page.keyboard.type('Thrown away');
      await page.keyboard.press('Escape');
      const shut = await gone();
      await page.waitForTimeout(900);
      st = { state: await readState(page) };
      expect('Esc in the inline editor cancels the edit with no undo entry', [
        ed ? '' : 'no editor',
        shut ? '' : 'the editor stayed open',
        ann(st.state, box.id)?.text === 'Edited' ? '' : `text "${ann(st.state, box.id)?.text}"`,
        (await undoTitle()) === title0 ? '' : `Undo title "${await undoTitle()}" (before "${title0}")`,
      ]);
    }

    // 4. A new text box left empty disappears with no entry.
    await tool('textbox');
    const e0 = await hover(page, 0.3, 0.6);
    title0 = await undoTitle();
    b = await readState(page);
    await page.mouse.click(e0.x, e0.y);
    ed = await editor();
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Enter');
    await gone();
    await page.waitForTimeout(900);
    st = { state: await readState(page) };
    expect('a new text box committed empty disappears and adds no undo entry', [
      ed ? '' : 'no editor',
      st.state.figure.annotations.length === b.figure.annotations.length ? '' : `${b.figure.annotations.length} → ${st.state.figure.annotations.length} annotations`,
      (await undoTitle()) === title0 ? '' : `Undo title "${await undoTitle()}" (before "${title0}")`,
    ]);

    // 5. An arrow: drawing it opens its label's editor (one entry with the arrow); a double click on it edits the label.
    await tool('arrow');
    const s0 = await hover(page, 0.6, 0.25);
    const s1 = { x: s0.x + 160, y: s0.y + 120 };
    title0 = await undoTitle();
    b = await readState(page);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(s0.x + ((s1.x - s0.x) * i) / 8, s0.y + ((s1.y - s0.y) * i) / 8);
    await page.mouse.up();
    ed = await editor();
    await page.keyboard.type('Peak');
    await page.keyboard.press('Enter');
    st = await settle(page, b, (s) => s.figure.annotations.some((x) => x.kind === 'arrow' && x.text === 'Peak'));
    const arrow = st.state?.figure.annotations.find((x) => x.kind === 'arrow' && x.text === 'Peak');
    let u = arrow ? await key('Control+z', (s) => !ann(s, arrow.id)) : { ok: false };
    let t1 = await undoTitle();
    let r = arrow ? await key('Control+y', (s) => ann(s, arrow.id)?.text === 'Peak') : { ok: false };
    expect('a new arrow opens its label\'s inline editor; drawing and labelling it is one undo entry', [
      ed && ed.kind === 'annotation' && ed.value === 'Callout' ? '' : `editor ${JSON.stringify(ed)}`,
      arrow ? '' : 'no arrow with the typed label',
      u.ok && t1 === title0 ? '' : `Undo: removed ${u.ok}, title "${t1}" (before "${title0}")`,
      r.ok ? '' : 'Redo did not bring the arrow back',
    ]);
    await tool('cursors');
    if (arrow) {
      title0 = await undoTitle();
      b = await readState(page);
      await page.mouse.dblclick((s0.x + s1.x) / 2, (s0.y + s1.y) / 2);
      ed = await editor();
      await page.keyboard.type('Peak 2');
      await page.keyboard.press('Enter');
      st = await settle(page, b, (s) => ann(s, arrow.id)?.text === 'Peak 2');
      u = await key('Control+z', (s) => ann(s, arrow.id)?.text === 'Peak');
      t1 = await undoTitle();
      r = await key('Control+y', (s) => ann(s, arrow.id)?.text === 'Peak 2');
      expect('a double click on an arrow edits its label in place; one undo entry', [
        ed && ed.item === arrow.id ? '' : `editor ${JSON.stringify(ed)}`,
        st.ok ? '' : 'the label did not change',
        u.ok && t1 === title0 ? '' : `Undo: restored ${u.ok}, title "${t1}" (before "${title0}")`,
        r.ok ? '' : 'Redo did not apply the edit again',
      ]);
    }

    // 6. A marker's label: placed with the Marker tool (selected), Enter on the plot edits its label.
    await tool('marker');
    const m0 = await hover(page, 0.45, 0.5);
    b = await readState(page);
    await page.mouse.click(m0.x, m0.y);
    st = await settle(page, b, (s) => s.figure.markers.length > b.figure.markers.length);
    const marker = st.state?.figure.markers[st.state.figure.markers.length - 1];
    await tool('cursors');
    if (!marker) expect('marker: setup, the Marker tool places one', ['no marker added']);
    else {
      await page.focus(CANVAS);
      title0 = await undoTitle();
      b = await readState(page);
      await page.keyboard.press('Enter');
      ed = await editor();
      await page.keyboard.type('Peak M');
      await page.keyboard.press('Enter');
      st = await settle(page, b, (s) => s.figure.markers.find((m) => m.id === marker.id)?.label === 'Peak M');
      const refocused = await page.evaluate((sel) => document.activeElement === document.querySelector(sel), CANVAS);
      u = await key('Control+z', (s) => (s.figure.markers.find((m) => m.id === marker.id)?.label ?? '') === (marker.label ?? ''));
      t1 = await undoTitle();
      r = await key('Control+y', (s) => s.figure.markers.find((m) => m.id === marker.id)?.label === 'Peak M');
      expect('Enter on a selected marker edits its label in place (the plot gets the focus back); one undo entry', [
        ed && ed.kind === 'marker' && ed.item === marker.id ? '' : `editor ${JSON.stringify(ed)}`,
        st.ok ? '' : 'the label did not change',
        refocused ? '' : 'the focus did not return to the plot',
        u.ok && t1 === title0 ? '' : `Undo: restored ${u.ok}, title "${t1}" (before "${title0}")`,
        r.ok ? '' : 'Redo did not apply the edit again',
      ]);
    }

    // 7. Keyboard only: Tab walks the plot's items; F2 opens the editor on the first one with text.
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.focus(CANVAS);
    let found = null;
    for (let i = 0; i < 12 && !found; i++) {
      await page.keyboard.press('Tab');
      await page.keyboard.press('F2');
      found = await editor(400);
    }
    if (found) {
      b = await readState(page);
      title0 = await undoTitle();
      await page.keyboard.type('Keyboard');
      await page.keyboard.press('Enter');
      const has = (s) => s.figure.annotations.some((x) => x.id === found.item && x.text === 'Keyboard') || s.figure.markers.some((m) => m.id === found.item && m.label === 'Keyboard');
      st = await settle(page, b, has);
      u = await key('Control+z', (s) => !has(s));
      t1 = await undoTitle();
      expect('by keyboard: Tab selects an item, F2 edits its text, Enter commits one undo entry', [
        st.ok ? '' : 'the text did not change',
        u.ok && t1 === title0 ? '' : `Undo: restored ${u.ok}, title "${t1}" (before "${title0}")`,
      ], `${found.kind} ${found.item} after Tab`);
    } else expect('by keyboard: Tab selects an item, F2 edits its text, Enter commits one undo entry', ['no editor after Tab and F2']);

    // 8. Touch: a double tap on the text box opens its editor (a double tap on empty plot still fits: ui-touch.mjs).
    if (box) {
      const T = await toucher(page, context);
      try {
        await page.evaluate(() => document.activeElement?.blur?.());
        const p = { x: a.x + 14, y: a.y };
        await T.start([p]); await T.end();
        await page.waitForTimeout(60);
        await T.start([p]); await T.end();
        ed = await editor();
        await page.waitForTimeout(500);
        const still = await page.evaluate((sel) => document.activeElement === document.querySelector(sel), EDITOR);
        expect('a touch double tap on a text box opens its inline editor (and keeps the focus)', [
          ed && ed.item === box.id ? '' : `editor ${JSON.stringify(ed)}`,
          still ? '' : 'the editor lost the focus after the tap',
        ]);
        if (ed) await page.keyboard.press('Escape');
      } finally {
        await T.close();
      }
    }

    // 9. Norwegian: the field is named in Norwegian.
    await page.locator('[data-testid=plotter-title-bar] button[aria-label^="Bytt til norsk"]').click();
    await waitFor(page, () => page.locator('[data-testid=plotter-toggle-right-drawer]').filter({ hasText: 'Inspektør' }).count(), 10000);
    if (box) {
      await page.mouse.dblclick(a.x + 14, a.y);
      ed = await editor();
      expect('nb: the inline editor of a text box is named in Norwegian', [ed?.label?.startsWith('Tekst i tekstboksen') ? '' : `label "${ed?.label}"`]);
      if (ed) await page.keyboard.press('Escape');
    }
  } finally {
    await closeArea('inline', context, page);
  }
}
