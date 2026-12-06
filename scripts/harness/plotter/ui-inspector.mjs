// npm run ui, areas "inspector" and "inspectornb" (U2a, design.md §6): the one Inspector in the right region. With
// nothing selected it shows the Figure; a trace, a marker, a text box and several items show their own sections in the
// fixed order with the header naming the selection; one field per section edits the figure and Ctrl+Z undoes it; a
// collapsed section stays collapsed after a reload; Quick mode shows only Appearance and Axes; the left panel has no
// Inspector tab any more and the right panel no Properties/Figure tabs. Norwegian: the header and section names.

import { expect, section } from './lib.mjs';
import { CANVAS, choose, closeArea, hover, openArea, readState, settle, waitFor, whenIdle } from './ui-lib.mjs';

const INS = '[data-testid=plotter-right-inspector]';
const ORDER = ['appearance', 'data', 'axes', 'mode', 'advanced'];

const blur = (page) => page.evaluate(() => document.activeElement?.blur?.());
const title = (page) => page.locator('[data-testid=plotter-inspector-title]').innerText({ timeout: 5000 }).catch(() => '');
/** The sections shown, in page order. */
const sections = (page) =>
  page.evaluate((sel) => [...document.querySelectorAll(`${sel} [data-testid^=plotter-inspector-section-]`)].map((e) => e.dataset.testid.replace('plotter-inspector-section-', '')), INS);
const has = async (page, sel) => (await page.locator(`${INS} ${sel}`).count()) > 0;
async function waitTarget(page, kind) {
  await page.waitForSelector(`${INS}[data-target=${kind}]`, { timeout: 8000 }).catch(() => {});
  await page.waitForSelector(`${INS} [data-testid^=plotter-inspector-section-]`, { timeout: 8000 }).catch(() => {});
}
/** Clicks the first trace row's Inspect button and returns that trace's label (from the button's name). */
async function inspectFirst(page) {
  await page.evaluate(() => document.querySelector('[data-testid=sidebar-tab-traces]')?.click());
  const btn = page.locator('[data-testid=plotter-trace-inspect]').first();
  const name = (await btn.getAttribute('aria-label')) ?? '';
  await btn.click();
  await waitTarget(page, 'trace');
  return name.replace(/^[^:]*: /, '');
}
async function undo(page, pred) {
  await blur(page);
  const b = await readState(page);
  await page.keyboard.press('Control+z');
  return settle(page, b, pred);
}
function inOrder(got) {
  const idx = got.map((id) => ORDER.indexOf(id));
  return idx.every((v, i) => v >= 0 && (i === 0 || v > idx[i - 1]));
}

export async function runInspector(browser, base) {
  section('inspector');
  const { context, page } = await openArea(browser, base, 'inspector');
  try {
    // The copies U2a removed.
    expect('the left panel has no Inspector tab and the right panel no Properties/Figure tabs (F22)', [
      (await page.locator('[data-testid=sidebar-tab-inspector]').count()) === 0 ? '' : 'sidebar-tab-inspector is still there',
      (await page.locator('[data-testid=plotter-right-tab-style], [data-testid=plotter-right-tab-properties]').count()) === 0 ? '' : 'the right panel still has tabs',
      (await page.locator(INS).count()) === 1 ? '' : `${await page.locator(INS).count()} Inspectors`,
    ]);

    // Nothing selected: the Figure.
    await waitTarget(page, 'figure');
    let got = await sections(page);
    expect('nothing selected: the header says "Figure" and Appearance, Axes, Mode and Advanced show in order', [
      (await title(page)) === 'Figure' ? '' : `header "${await title(page)}"`,
      got.join() === 'appearance,axes,mode,advanced' ? '' : `sections ${got.join()}`,
      (await has(page, '[data-testid=plotter-inspector-dot]')) ? 'a colour dot with nothing selected' : '',
    ], got.join(', '));

    // One field per section, each undone with Ctrl+Z.
    const s0 = await readState(page);
    const fig = s0.figure;
    const titleField = page.locator(`${INS} [data-testid=plotter-inspector-section-appearance] [data-testid=plotter-figure-title]`);
    await titleField.fill('Inspector check');
    await blur(page);
    let st = await settle(page, s0, (s) => s.figure.title === 'Inspector check');
    let un = await undo(page, (s) => s.figure.title === fig.title);
    expect('Figure › Appearance: the title field edits the figure and Ctrl+Z restores it', [st.ok ? '' : `title "${st.state.figure.title}"`, un.ok ? '' : `after Ctrl+Z "${un.state.figure.title}"`]);

    const xTicks = page.locator(`${INS} [data-testid=plotter-inspector-section-axes] [data-testid=plotter-figure-show-xticks]`).first();
    let b = await readState(page);
    await xTicks.click();
    st = await settle(page, b, (s) => s.figure.showXTicks !== b.figure.showXTicks);
    un = await undo(page, (s) => s.figure.showXTicks === b.figure.showXTicks);
    expect('Figure › Axes: "Show X ticks" edits the figure and Ctrl+Z restores it', [st.ok ? '' : 'no change', un.ok ? '' : 'Ctrl+Z did not restore it']);

    b = await readState(page);
    await page.locator(`${INS} [data-testid=plotter-inspector-section-mode] [data-testid=plotter-mini-fft-toggle]`).click();
    st = await settle(page, b, (s) => Boolean(s.figure.miniFft?.enabled) !== Boolean(b.figure.miniFft?.enabled));
    un = await undo(page, (s) => Boolean(s.figure.miniFft?.enabled) === Boolean(b.figure.miniFft?.enabled));
    expect('Figure › Mode: the mini-FFT switch edits the figure and Ctrl+Z restores it', [st.ok ? '' : 'no change', un.ok ? '' : 'Ctrl+Z did not restore it']);

    b = await readState(page);
    const theme0 = b.figure.theme;
    const theme1 = theme0 === 'dark-scope' ? 'ieee-paper' : 'dark-scope';
    // Scrolled to first and left to settle: the list closes when the panel scrolls under it (PlSelect).
    const themeSel = page.locator(`${INS} [data-testid=plotter-theme-select]`);
    await themeSel.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await choose(themeSel, theme1);
    st = await settle(page, b, (s) => s.figure.theme === theme1);
    un = await undo(page, (s) => s.figure.theme === theme0);
    expect('Figure › Appearance: the plot theme (a toolbar list before U3a) edits the figure and Ctrl+Z restores it', [st.ok ? '' : `theme ${st.state.figure.theme}`, un.ok ? '' : 'Ctrl+Z did not restore it']);

    // A collapsed section stays collapsed after a reload (ys.plotter.inspector.v1).
    await page.click('[data-testid=plotter-inspector-toggle-axes]');
    const closed = (await page.locator(`${INS} [data-testid=plotter-inspector-section-axes] label`).count()) === 0;
    await page.reload({ waitUntil: 'load' });
    // The restore after a reload selects the saved trace when it is done: wait for it, as openArea does.
    await page.waitForSelector(CANVAS, { timeout: 20000 });
    await waitFor(page, async () => (await readState(page)) !== null, 6000);
    await waitFor(page, () => page.evaluate(() => window.__plotter?.kind ?? null), 12000);
    await whenIdle(page);
    await waitTarget(page, 'figure');
    const stillClosed = (await page.getAttribute('[data-testid=plotter-inspector-toggle-axes]', 'aria-expanded')) === 'false';
    await page.click('[data-testid=plotter-inspector-toggle-axes]');
    const reopened = (await page.getAttribute('[data-testid=plotter-inspector-toggle-axes]', 'aria-expanded')) === 'true';
    expect('a section collapses, stays collapsed after a reload and opens again', [closed ? '' : 'Axes still shows its fields', stillClosed ? '' : 'Axes open after the reload', reopened ? '' : 'Axes did not open again']);

    // A trace, from the Traces list's Inspect button.
    const label = await inspectFirst(page);
    got = await sections(page);
    const want = ['plotter-inspector-linewidth', 'trace-opacity-input', 'plotter-inspector-marker', 'trace-marker-size-input', 'plotter-inspector-xoffset', 'plotter-inspector-ygain', 'plotter-inspector-yoffset', 'plotter-inspector-fill', 'plotter-inspector-lane', 'plotter-inspector-yaxis', 'plotter-inspector-remove-trace'];
    const missing = [];
    for (const id of want) if (!(await has(page, `[data-testid=${id}]`))) missing.push(id);
    expect('a trace: header "Trace · <label>" with its colour dot; Appearance, Data / Transform, Axes, Advanced in order with the merged fields (F22)', [
      (await title(page)) === `Trace · ${label}` ? '' : `header "${await title(page)}"`,
      (await has(page, '[data-testid=plotter-inspector-dot]')) ? '' : 'no colour dot',
      got.join() === 'appearance,data,axes,advanced' && inOrder(got) ? '' : `sections ${got.join()}`,
      missing.length ? `missing ${missing.join(', ')}` : '',
    ], got.join(', '));
    // The inspected trace is the selected one (found by label: the list's order and the autosave's need not agree).
    b = await readState(page);
    const tid = b.traces.find((x) => x.label === label)?.id;
    const yg = (st0) => st0.traces.find((x) => x.id === tid)?.yGain;
    const gain = page.locator('[data-testid=plotter-inspector-ygain]');
    // Typed as a visitor does (click, select all, type).
    await gain.click();
    await page.waitForTimeout(50);
    await page.keyboard.press('Control+a');
    await page.keyboard.type('2');
    await gain.press('Enter');
    st = await settle(page, b, (s) => yg(s) === 2);
    un = await undo(page, (s) => (yg(s) ?? 1) === (yg(b) ?? 1));
    expect('Trace › Data / Transform: Y gain 2 edits the trace and Ctrl+Z restores it', [st.ok ? '' : `yGain ${yg(st.state)} on ${label}`, un.ok ? '' : 'Ctrl+Z did not restore it']);

    // A marker, placed with the Marker tool and picked from the Traces list.
    await page.click('[data-testid=plotter-tool-marker]');
    const pm = await hover(page, 0.5, 0.5);
    b = await readState(page);
    await page.mouse.click(pm.x, pm.y);
    st = await settle(page, b, (s) => s.figure.markers.length > b.figure.markers.length);
    const marker = st.state.figure.markers[st.state.figure.markers.length - 1];
    await page.click('[data-testid=plotter-tool-cursors]');
    if (!marker) expect('marker: setup, the Marker tool places one', ['no marker added']);
    else {
      await page.evaluate(() => document.querySelector('[data-testid=sidebar-tab-traces]')?.click());
      await page.click(`[data-testid=sidebar-marker-item-${marker.id}]`);
      await waitTarget(page, 'marker');
      got = await sections(page);
      expect('a marker: header "Marker…", Appearance, Data / Transform, Advanced; shape, badge and peak/pit jumps', [
        (await title(page)).startsWith('Marker') ? '' : `header "${await title(page)}"`,
        got.join() === 'appearance,data,advanced' ? '' : `sections ${got.join()}`,
        (await has(page, '[data-testid=plotter-inspector-marker-shape]')) ? '' : 'no shape list',
        (await has(page, '[data-testid=marker-show-label-toggle]')) ? '' : 'no badge switch',
        (await has(page, '[data-testid=plotter-inspector-peak-right]')) ? '' : 'no peak jump',
      ], got.join(', '));
    }

    // A text box, placed with the Text box tool.
    await page.click('[data-testid=plotter-tool-textbox]');
    const pa = await hover(page, 0.3, 0.3);
    b = await readState(page);
    await page.mouse.click(pa.x, pa.y);
    st = await settle(page, b, (s) => s.figure.annotations.length > b.figure.annotations.length);
    const ann = st.state.figure.annotations[st.state.figure.annotations.length - 1];
    await page.keyboard.press('Escape');
    await page.click('[data-testid=plotter-tool-cursors]');
    if (!ann) expect('text box: setup, the Text box tool places one', ['no annotation added']);
    else {
      await page.evaluate(() => document.querySelector('[data-testid=sidebar-tab-traces]')?.click());
      await page.click(`[data-testid=sidebar-annotation-item-${ann.id}]`);
      await waitTarget(page, 'annotation');
      got = await sections(page);
      const area = page.locator(`${INS} [data-testid=textbox-props-textarea]`);
      b = await readState(page);
      await area.fill('Inspected');
      await blur(page);
      st = await settle(page, b, (s) => s.figure.annotations.some((a) => a.id === ann.id && a.text === 'Inspected'));
      expect('a text box: header "Text box…", Appearance and Advanced; its text edits the figure', [
        (await title(page)).startsWith('Text box') ? '' : `header "${await title(page)}"`,
        got.join() === 'appearance,advanced' ? '' : `sections ${got.join()}`,
        st.ok ? '' : 'the text did not change',
      ], got.join(', '));
    }

    // Several items: the marker, then Shift+click on the text box's anchor on the canvas.
    if (marker && ann) {
      await page.click(`[data-testid=sidebar-marker-item-${marker.id}]`);
      await waitTarget(page, 'marker');
      await page.keyboard.down('Shift');
      await page.mouse.click(pa.x + 6, pa.y + 6);
      await page.keyboard.up('Shift');
      await waitTarget(page, 'multi');
      const multi = (await page.locator(`${INS}[data-target=multi]`).count()) === 1;
      if (!multi) expect('several items: setup, Shift+click on the text box adds it to the selection', [`header "${await title(page)}"`]);
      else {
        const s2 = await readState(page);
        const mc = s2.figure.markers.find((m) => m.id === marker.id)?.color;
        const ac = s2.figure.annotations.find((a) => a.id === ann.id)?.color;
        const trig = page.locator(`${INS} [data-testid=plotter-inspector-color]`);
        const before = (await trig.getAttribute('aria-label')) ?? ''; // U6a: the value is drawn by CSS and named "<label>: <value>"
        await trig.click();
        b = await readState(page);
        await page.locator(`${INS} [role=dialog] button[title*="#"]`).nth(3).click();
        st = await settle(page, b, (s) => {
          const m = s.figure.markers.find((x) => x.id === marker.id)?.color;
          const a = s.figure.annotations.find((x) => x.id === ann.id)?.color;
          return Boolean(m) && m === a && m !== mc;
        });
        expect('several items: header "2 items", the colour shows "Mixed" until edited, then one colour for both', [
          (await title(page)) === '2 items' ? '' : `header "${await title(page)}"`,
          (mc || '').toLowerCase() === (ac || '').toLowerCase() || before.includes('Mixed') ? '' : `the colour field showed "${before}" for ${mc} and ${ac}`,
          st.ok ? '' : 'the colours did not become one',
          (await has(page, '[data-testid=plotter-inspector-dot]')) ? '' : 'no shared colour dot after the edit',
        ], `${mc} + ${ac} → ${st.state.figure.markers.find((x) => x.id === marker.id)?.color}`);
      }
    }

    // Escape clears the selection: the Figure again.
    await page.locator('[data-testid=plotter-canvas]').click({ position: { x: 5, y: 5 }, force: true }).catch(() => {});
    await page.keyboard.press('Escape');
    await waitTarget(page, 'figure');
    expect('Escape clears the selection and the Inspector shows the Figure', [(await title(page)) === 'Figure' ? '' : `header "${await title(page)}"`]);
  } finally {
    await closeArea('inspector', context, page);
  }

  // Quick mode (D34): Appearance and Axes only.
  const q = await openArea(browser, base, 'inspector-quick', { prepare: (p) => p.evaluate(() => localStorage.setItem('site.mode', 'quick')) });
  try {
    await waitTarget(q.page, 'figure');
    const got = await sections(q.page);
    expect('Quick mode shows only Appearance and Axes (D34) with a hint', [
      got.join() === 'appearance,axes' ? '' : `sections ${got.join()}`,
      (await q.page.locator(`${INS} p:has-text("Quick mode")`).count()) > 0 ? '' : 'no hint',
    ], got.join(', '));
  } finally {
    await closeArea('inspector-quick', q.context, q.page);
  }
}

export async function runInspectorNb(browser, base) {
  section('inspector');
  const prepare = (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb'));
  const { context, page } = await openArea(browser, base, 'inspectornb', { prepare });
  try {
    await page.waitForFunction((sel) => document.querySelector(`${sel} [data-testid=plotter-inspector-title]`)?.textContent === 'Figur', INS, { timeout: 8000 }).catch(() => {});
    const heads = await page.locator(`${INS} [data-testid^=plotter-inspector-toggle-]`).allInnerTexts();
    expect('Norwegian: the header says "Figur" and the sections Utseende, Akser, Modus, Avansert', [
      (await title(page)) === 'Figur' ? '' : `header "${await title(page)}"`,
      heads.map((h) => h.replace(/^›\s*/, '').trim()).join() === 'Utseende,Akser,Modus,Avansert' ? '' : `sections ${heads.join(' | ')}`,
    ]);
    const label = await inspectFirst(page);
    const t = await title(page);
    const heads2 = (await page.locator(`${INS} [data-testid^=plotter-inspector-toggle-]`).allInnerTexts()).map((h) => h.replace(/^›\s*/, '').trim());
    expect('Norwegian: a trace\'s header "Kurve · <label>" and its sections', [
      t === `Kurve · ${label}` ? '' : `header "${t}"`,
      heads2.join() === 'Utseende,Data / omforming,Akser,Avansert' ? '' : `sections ${heads2.join(' | ')}`,
    ]);
  } finally {
    await closeArea('inspectornb', context, page);
  }
}
