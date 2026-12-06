// npm run ui, area "keys" (X3a, ux.md §2–§3, D28, D38): every key of the key table (lib/plotter/keys.ts) pressed with
// the pointer outside the plot and over it, each time checked for the same action (tools from the tool rail's
// aria-pressed, cursors, markers, grid, snap and limits from the page's autosave and the shown frame, dialogs by their
// test ids); Space-drag pans with the Cursor tool; plain wheel over the plot and each axis changes no limits and shows
// the hint; Ctrl, Ctrl+Shift, Shift and Alt wheel do what ux.md §2 says; Ctrl+K opens the site palette with the
// Plotter group, and running a command from it works.

import { expect, section, skip } from './lib.mjs';
import { BROWSER, CANVAS, STAGE, activeTool, canvasBox, choose, closeArea, hover, openArea, readState, settle, toasts, valueOf, waitFor } from './ui-lib.mjs';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const close = (a, b) => a && b && a.every((v, i) => Math.abs(v - b[i]) <= 1e-9 * Math.max(1, Math.abs(v)));

export async function runKeys(browser, base) {
  section('keys');
  const { context, page } = await openArea(browser, base, 'keys');
  try {
    const blur = () => page.evaluate(() => document.activeElement?.blur?.());
    const outside = () => page.mouse.move(5, 5);
    const inside = () => hover(page, 0.5, 0.5);
    const places = [['outside', outside], ['over the plot', inside]];
    const dom = () => page.evaluate(() => window.__plotter?.domains() ?? null);
    const press = async (k, pred, ms) => { await blur(); const b = await readState(page); await page.keyboard.press(k); return settle(page, b, pred, ms); };

    // Tools: every key and alias, from another tool, with the pointer outside and over the plot.
    const tools = [['v', 'cursors'], ['1', 'cursors'], ['h', 'pan'], ['3', 'pan'], ['z', 'zoom'], ['2', 'zoom'], ['m', 'marker'], ['4', 'marker'],
      ['t', 'textbox'], ['5', 'textbox'], ['a', 'arrow'], ['6', 'arrow'], ['x', 'span'], ['7', 'span']];
    for (const [k, want] of tools) {
      const got = [];
      for (const [, go] of places) {
        await page.click(`[data-testid=plotter-tool-${want === 'zoom' ? 'pan' : 'zoom'}]`);
        await go();
        await blur();
        await page.keyboard.press(k);
        got.push(await waitFor(page, async () => ((await activeTool(page)) === want ? want : null), 2000) || await activeTool(page));
      }
      expect(`${k.toUpperCase()}: ${want} tool, pointer outside and over the plot`, [got.every((g) => g === want) ? '' : `tools ${got.join(' / ')}`]);
    }
    await page.click('[data-testid=plotter-tool-cursors]');

    // Toggles: C, G (once from each place, so the second press undoes the first), S cycles from each place.
    const st0 = await readState(page);
    for (const [k, label, get] of [['c', 'A/B cursors on/off', (s) => s.cursors.enabled], ['g', 'grid on/off', (s) => s.figure.showGrid]]) {
      const res = [];
      for (const [, go] of places) {
        await go();
        const b = await readState(page);
        const r = await press(k, (s) => get(s) === !get(b));
        res.push(r.ok);
      }
      expect(`${k.toUpperCase()}: ${label}, outside then over the plot`, [res.every(Boolean) ? '' : `toggled: ${res.join(' / ')}`]);
      void st0;
    }
    const snapSel = page.locator('[data-testid=plotter-snap-select]');
    const snaps = [];
    for (const [, go] of places) {
      const s0 = await valueOf(snapSel);
      await go();
      await blur();
      await page.keyboard.press('s');
      snaps.push(await waitFor(page, async () => { const v = await valueOf(snapSel); return v !== s0 ? `${s0} → ${v}` : null; }, 2000));
    }
    expect('S: cycle snap, outside and over the plot', [snaps.every(Boolean) ? '' : 'snap stayed'], snaps.join(', '));

    const stage = page.locator(STAGE);
    const w0 = (await stage.boundingBox()).width;
    const fulls = [];
    for (const [, go] of places) {
      await go();
      await blur();
      await page.keyboard.press('f');
      fulls.push(await waitFor(page, async () => ((await stage.boundingBox()).width > w0 + 100 ? true : null), 2000));
      await page.keyboard.press('f');
      await waitFor(page, async () => ((await stage.boundingBox()).width < w0 + 2 ? true : null), 2000);
    }
    expect('F: fullscreen, outside and over the plot', [fulls.every(Boolean) ? '' : `stage stayed ${w0} px wide`]);

    for (const [k, sel, label] of [['?', 'plotter-shortcuts-modal', 'shortcuts sheet'], ['Control+e', 'plotter-export-modal', 'export dialog']]) {
      const res = [];
      for (const [, go] of places) {
        await go();
        await blur();
        await page.keyboard.press(k);
        res.push(await page.locator(`[data-testid=${sel}]`).waitFor({ timeout: 4000 }).then(() => true, () => false));
        await page.keyboard.press('Escape');
        await page.locator(`[data-testid=${sel}]`).waitFor({ state: 'detached', timeout: 2000 }).catch(() => {});
      }
      expect(`${k.replace('Control', 'Ctrl')}: ${label}, outside and over the plot`, [res.every(Boolean) ? '' : `opened: ${res.join(' / ')}`]);
    }
    const choosers = [];
    for (const [, go] of places) {
      await go();
      await blur();
      const fc = page.waitForEvent('filechooser', { timeout: 3000 }).then(() => true, () => false);
      await page.keyboard.press('Control+o');
      choosers.push(await fc);
    }
    expect('Ctrl+O: the open-file chooser, outside and over the plot', [choosers.every(Boolean) ? '' : `chooser: ${choosers.join(' / ')}`]);
    const saves = [];
    for (const [, go] of places) {
      await go();
      await blur();
      const dl = page.waitForEvent('download', { timeout: 4000 }).then((d) => d.suggestedFilename(), () => '');
      await page.keyboard.press('Control+s');
      saves.push(await dl);
    }
    expect('Ctrl+S: saves the workspace, outside and over the plot', [saves.every((n) => /\.json$|ysplot/i.test(n)) ? '' : `downloads: ${saves.join(' / ') || 'none'}`], saves.join(', '));

    if (BROWSER === 'webkit') {
      skip('Ctrl+Shift+C: copy PNG toast', 'Playwright\'s WebKit grants no clipboard permission (P3d)');
    } else {
      const copies = [];
      for (const [, go] of places) {
        await go();
        await waitFor(page, async () => (!(await toasts(page)).includes('Copied') ? true : null), 8000);
        await blur();
        await page.keyboard.press('Control+Shift+C');
        copies.push(await waitFor(page, async () => ((await toasts(page)).includes('Copied') ? true : null), 4000));
      }
      expect('Ctrl+Shift+C: copy PNG, outside and over the plot', [copies.every(Boolean) ? '' : `toasts: ${copies.join(' / ')}`]);
    }

    // Undo and redo on the grid key, outside and over the plot.
    for (const [where, go] of places) {
      await go();
      const g = (await readState(page)).figure.showGrid;
      await press('g', (s) => s.figure.showGrid === !g);
      const u = await press('Control+z', (s) => s.figure.showGrid === g);
      const r1 = await press('Control+Shift+z', (s) => s.figure.showGrid === !g);
      await press('Control+z', (s) => s.figure.showGrid === g);
      const r2 = await press('Control+y', (s) => s.figure.showGrid === !g);
      expect(`Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y: undo and redo (pointer ${where})`, [u.ok && r1.ok && r2.ok ? '' : `undo ${u.ok}, redo ${r1.ok}, Ctrl+Y ${r2.ok}`]);
    }

    // + and - zoom X around the centre, B and Shift+B walk the zoom history, R fits: the same limits from both places.
    await press('r', () => true);
    const home = (await dom()).x;
    const viewKeys = {};
    for (const [where, go] of places) {
      await go();
      await press('r', () => true);
      await waitFor(page, async () => (close((await dom()).x, home) ? true : null), 2000);
      const seq = [];
      // Each key waits out the zoom history's pause, so every press is its own entry (B2b).
      for (const k of ['+', '+', '-', 'b', 'Shift+B', 'r']) {
        const before = (await dom()).x;
        await blur();
        await page.keyboard.press(k);
        await waitFor(page, async () => (!close((await dom()).x, before) ? true : null), 1500);
        await page.waitForTimeout(900);
        seq.push((await dom()).x);
      }
      viewKeys[where] = seq;
    }
    const [vo, vi] = [viewKeys.outside, viewKeys['over the plot']];
    const span = (x) => x[1] - x[0];
    const hs = span(home);
    expect('+ / -: zoom X around the centre, the same outside and over the plot', [
      span(vo[0]) < hs * 0.85 && span(vo[1]) < span(vo[0]) && span(vo[2]) > span(vo[1]) ? '' : `spans ${vo.slice(0, 3).map(span).join(', ')} of ${hs}`,
      Math.abs((vo[0][0] + vo[0][1]) / 2 - (home[0] + home[1]) / 2) < hs * 1e-6 ? '' : 'not around the centre',
      vo.slice(0, 3).every((x, i) => close(x, vi[i])) ? '' : 'differs over the plot',
    ]);
    expect('B / Shift+B: zoom back and forward, the same outside and over the plot', [close(vo[3], vo[1]) && close(vo[4], vo[2]) ? '' : `back ${JSON.stringify(vo[3])}, forward ${JSON.stringify(vo[4])}`, close(vi[3], vi[1]) && close(vi[4], vi[2]) ? '' : 'differs over the plot']);
    expect('R: fit the view, outside and over the plot', [close(vo[5], home) && close(vi[5], home) ? '' : `${JSON.stringify(vo[5])} / ${JSON.stringify(vi[5])}, home ${JSON.stringify(home)}`]);

    // Shift+V, Shift+H, Shift+M place a cursor or marker: at the pointer over the plot, at the plot's centre outside it.
    await choose(page.locator('[data-testid=plotter-snap-select]'), 'closest');
    for (const [k, label, count] of [['Shift+V', 'a vertical cursor', (s) => (s.cursors.extraCursors ?? []).length], ['Shift+H', 'a horizontal cursor', (s) => (s.cursors.extraCursors ?? []).length], ['Shift+M', 'a marker', (s) => s.figure.markers.length]]) {
      const res = [];
      for (const [, go] of places) {
        await page.click('[data-testid=plotter-tool-zoom]');
        await go();
        const b = await readState(page);
        const r = await press(k, (s) => count(s) !== count(b) || !same(s.cursors, b.cursors));
        res.push(r.ok && (await activeTool(page)) === 'zoom');
      }
      expect(`${k}: ${label} at the pointer (outside: the centre), tool unchanged`, [res.every(Boolean) ? '' : `placed: ${res.join(' / ')}`]);
    }

    // Marker keys with a marker selected (Shift+M over the plot selects the new one).
    await page.click('[data-testid=plotter-tool-cursors]');
    await hover(page, 0.3, 0.5);
    const m = await press('Shift+M', (s) => s.figure.markers.length > 0);
    const markerX = () => readState(page).then((s) => s.figure.markers[s.figure.markers.length - 1]?.x);
    for (const k of ['BracketRight', 'BracketLeft', 'Shift+BracketRight', 'Shift+BracketLeft']) {
      const x = await markerX();
      const tBefore = await toasts(page);
      await blur();
      await page.keyboard.press(k);
      const moved = await waitFor(page, async () => ((await markerX()) !== x ? true : null), 2500);
      const label = { BracketRight: '] peak right', BracketLeft: '[ peak left', 'Shift+BracketRight': 'Shift+] pit right', 'Shift+BracketLeft': 'Shift+[ pit left' }[k];
      const t = await toasts(page);
      const handled = moved || (/No peak or pit/.test(t) && !/No peak or pit/.test(tBefore));
      expect(`${label}: marker jumps (or says there is none that way)`, [handled ? '' : `marker x stayed ${x}`]);
    }
    let n = (await readState(page)).figure.markers.length;
    let r = await press('Delete', (s) => s.figure.markers.length === n - 1);
    expect('Delete: delete selection', [m.ok && r.ok ? '' : `markers ${n} → ${r.state.figure.markers.length}`]);
    await outside();
    await press('Shift+M', (s) => s.figure.markers.length === n);
    n = (await readState(page)).figure.markers.length;
    r = await press('Backspace', (s) => s.figure.markers.length === n - 1);
    expect('Backspace: delete selection (marker placed with the pointer outside)', [r.ok ? '' : `markers ${n} → ${r.state.figure.markers.length}`]);
    for (const [where, go] of places) {
      await page.click('[data-testid=plotter-tool-zoom]');
      await go();
      await blur();
      await page.keyboard.press('Escape');
      const esc = await waitFor(page, async () => ((await activeTool(page)) === 'cursors' ? true : null), 2000);
      expect(`Escape: Cursors tool, deselect (pointer ${where})`, [esc ? '' : `tool ${await activeTool(page)}`]);
    }

    // Space held: Pan from the Cursor tool, grab pointer, the drag pans, the tool comes back on release.
    await page.click('[data-testid=plotter-tool-cursors]');
    await press('r', () => true);
    const p = await hover(page, 0.4, 0.4); // off the cursors placed at the centre above
    const x0 = (await dom()).x;
    await blur();
    await page.keyboard.down('Space');
    const panTool = await waitFor(page, async () => ((await activeTool(page)) === 'pan' ? true : null), 1500);
    const grab = await page.evaluate((sel) => getComputedStyle(document.querySelector(sel)).cursor, CANVAS);
    await page.mouse.down();
    await page.mouse.move(p.x - 120, p.y, { steps: 6 });
    await page.mouse.up();
    await page.keyboard.up('Space');
    const panned = await waitFor(page, async () => (!close((await dom()).x, x0) ? true : null), 2000);
    const back = await waitFor(page, async () => ((await activeTool(page)) === 'cursors' ? true : null), 1500);
    expect('Space held + drag: pans with the Cursor tool, grab pointer, tool back on release', [panTool ? '' : 'tool not Pan while held', /grab/.test(grab) ? '' : `pointer ${grab}`, panned ? '' : 'limits unchanged', back ? '' : `tool ${await activeTool(page)}`]);

    // The wheel (D38): plain wheel over the plot and each axis changes nothing and shows the hint.
    await press('r', () => true);
    const box = await canvasBox(page);
    const d0 = await dom();
    const [bx, by, bw, bh] = d0.boxes[0];
    const at = {
      plot: [box.x + bx + bw * 0.5, box.y + by + bh * 0.5],
      'X axis': [box.x + bx + bw * 0.5, box.y + by + bh + 12],
      'Y axis': [box.x + bx - 14, box.y + by + bh * 0.5],
    };
    for (const [where, [x, y]] of Object.entries(at)) {
      await page.mouse.move(x, y);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(700); // a new gesture
      const before = await dom();
      await page.mouse.wheel(0, 120);
      const hint = await page.locator('[data-testid=plotter-status-notice]').waitFor({ timeout: 1500 }).then(() => page.locator('[data-testid=plotter-status-notice]').textContent(), () => '');
      await page.mouse.wheel(0, -120);
      await page.waitForTimeout(300);
      const after = await dom();
      expect(`plain wheel over the ${where}: no limit changes, the hint shows`, [same(after.x, before.x) && same(after.y, before.y) ? '' : 'limits changed', /Ctrl\+wheel/.test(hint) ? '' : `hint "${hint}"`], hint);
    }
    // Modifier wheels (ux.md §2).
    const wheel = async (mods, [x, y], dy = -120) => {
      await press('r', () => true);
      await page.mouse.move(x, y);
      const before = await dom();
      for (const k of mods) await page.keyboard.down(k);
      await page.mouse.wheel(0, dy);
      for (const k of mods.slice().reverse()) await page.keyboard.up(k);
      await waitFor(page, async () => (!same(await dom(), before) ? true : null), 1500);
      await page.waitForTimeout(150);
      const after = await dom();
      return { xs: span(after.x) / span(before.x), xm: (after.x[0] + after.x[1]) / 2 - (before.x[0] + before.x[1]) / 2, ys: (after.y[0][1] - after.y[0][0]) / (before.y[0][1] - before.y[0][0]), ym: (after.y[0][0] + after.y[0][1]) / 2 - (before.y[0][0] + before.y[0][1]) / 2, sx: span(before.x), sy: before.y[0][1] - before.y[0][0] };
    };
    const off = at.plot.slice();
    off[0] -= bw * 0.25;
    const cases = [
      ['Ctrl+wheel over the plot: zoom X around the pointer', ['Control'], off, (v) => v.xs < 0.95 && Math.abs(v.ys - 1) < 1e-9 && v.xm < 0],
      ['Ctrl+Shift+wheel over the plot: zoom Y', ['Control', 'Shift'], at.plot, (v) => v.ys < 0.95 && Math.abs(v.xs - 1) < 1e-9],
      ['Shift+wheel over the plot: pan X', ['Shift'], at.plot, (v) => Math.abs(v.xs - 1) < 1e-6 && Math.abs(v.xm) > v.sx * 0.05 && Math.abs(v.ys - 1) < 1e-9],
      ['Alt+wheel over the plot: pan Y', ['Alt'], at.plot, (v) => Math.abs(v.ys - 1) < 1e-6 && Math.abs(v.ym) > v.sy * 0.05 && Math.abs(v.xs - 1) < 1e-9],
      ['Ctrl+wheel over the X axis: zoom X', ['Control'], at['X axis'], (v) => v.xs < 0.95 && Math.abs(v.ys - 1) < 1e-9],
      ['Ctrl+wheel over the Y axis: zoom that Y axis', ['Control'], at['Y axis'], (v) => v.ys < 0.95 && Math.abs(v.xs - 1) < 1e-9],
      ['Shift+wheel over the Y axis: pan that Y axis', ['Shift'], at['Y axis'], (v) => Math.abs(v.ym) > v.sy * 0.05 && Math.abs(v.xs - 1) < 1e-9],
    ];
    for (const [label, mods, pt, ok] of cases) {
      const v = await wheel(mods, pt);
      expect(label, [ok(v) ? '' : `X span ×${v.xs.toFixed(3)}, X mid +${v.xm.toPrecision(3)}, Y span ×${v.ys.toFixed(3)}, Y mid +${v.ym.toPrecision(3)}`]);
    }
    // A touchpad pinch arrives as Ctrl+wheel with small deltas: it zooms smoothly.
    await press('r', () => true);
    await page.mouse.move(...at.plot);
    const pb = await dom();
    await page.evaluate(([x, y, sel]) => {
      const c = document.querySelector(sel);
      for (let i = 0; i < 5; i++) c.dispatchEvent(new WheelEvent('wheel', { deltaY: -4, ctrlKey: true, clientX: x, clientY: y, bubbles: true, cancelable: true }));
    }, [...at.plot, CANVAS]);
    await waitFor(page, async () => (!same((await dom()).x, pb.x) ? true : null), 1500);
    await page.waitForTimeout(500);
    const pz = span((await dom()).x) / span(pb.x);
    expect('pinch (Ctrl+wheel, small deltas): zooms X a little', [pz < 0.995 && pz > 0.9 ? '' : `span ×${pz}`], `×${pz.toFixed(3)}`);

    // Ctrl+K: the site palette with the Plotter group; typing and Enter runs a command (grid).
    await press('r', () => true);
    for (const [where, go] of places) {
      await go();
      await blur();
      await page.keyboard.press('Control+k');
      const group = page.locator('[data-section=page]');
      const shown = await group.waitFor({ timeout: 3000 }).then(() => true, () => false);
      // The palette clears the last search as it opens: wait for the full list.
      const items = shown ? await waitFor(page, async () => { const c = await group.locator('[role=option]').count(); return c >= 25 ? c : null; }, 2000) || await group.locator('[role=option]').count() : 0;
      const kbds = shown ? await group.locator('kbd').allTextContents() : [];
      const g = (await readState(page)).figure.showGrid;
      const label = shown ? await group.locator(':scope > div').first().textContent() : '';
      await page.keyboard.type('grid');
      await page.keyboard.press('Enter');
      const ran = await settle(page, null, (s) => s.figure.showGrid === !g, 3000);
      expect(`Ctrl+K: site palette with the ${label} group, a command runs (pointer ${where})`, [shown ? '' : 'no Plotter group', items >= 25 ? '' : `${items} commands`, kbds.includes('Shift+V') && kbds.includes('Ctrl+Z') ? '' : `keys ${kbds.slice(0, 6).join(', ')}`, ran.ok ? '' : 'grid did not toggle'], `${items} commands`);
    }
  } finally {
    await closeArea('keys', context, page);
  }
}

/** Norwegian once (X3a): the wheel's hint, the palette's Plotter group with translated commands and keys, one run. */
export async function runKeysNb(browser, base) {
  section('keysnb');
  const { context, page } = await openArea(browser, base, 'keysnb', { prepare: async (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) });
  try {
    await hover(page, 0.5, 0.5);
    await page.waitForTimeout(700);
    await page.mouse.wheel(0, 120);
    const hint = await page.locator('[data-testid=plotter-status-notice]').waitFor({ timeout: 1500 }).then(() => page.locator('[data-testid=plotter-status-notice]').textContent(), () => '');
    expect('plain wheel: the hint in Norwegian', [/Ctrl\+hjul for å zoome/.test(hint) ? '' : `hint "${hint}"`], hint);
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.keyboard.press('Control+k');
    const group = page.locator('[data-section=page]');
    const shown = await group.waitFor({ timeout: 3000 }).then(() => true, () => false);
    const texts = shown ? (await group.locator('[role=option]').allTextContents()).join(' | ') : '';
    const g = (await readState(page)).figure.showGrid;
    await page.keyboard.type('rutenett');
    await page.keyboard.press('Enter');
    const ran = await settle(page, null, (s) => s.figure.showGrid === !g, 3000);
    expect('Ctrl+K: the Plotter group in Norwegian, a command runs', [shown ? '' : 'no Plotter group', /Angre/.test(texts) && /Plottype: /.test(texts) ? '' : `texts ${texts.slice(0, 120)}`, ran.ok ? '' : 'grid did not toggle']);
  } finally {
    await closeArea('keysnb', context, page);
  }
}
