// Area `exporttab`, part 2 (step E5b of docs/inl-dnl/milestones-7.md; D82, D84–D87): the Export tab's settings. On the
// example pair: every field of Figure (source, chart, the pair's layout, a one-code chart's code and Largest spread, the
// Sweep's lanes, the axis ranges, Fit all, an axis label, a trace's shown, width, line style and colour, the title, its
// own legend, place, columns and box, a note added and its text, the own size, width and height) and Look (the look
// preset, the page preset, text and line size, the palette, grid, frame, ticks, marker size, background, the legend's
// place, columns and box, Save look as preset…) is changed once: the preview draws again (`data-sig`, and its picture
// or its size line change), Undo names the change and brings the preview back, Redo applies it again. Ctrl+Z on the
// tab leaves the Analyser's history alone and the Analyser's Ctrl+Z the tab's. The saved session holds the figures,
// the look and the saved presets and brings them back in a fresh browser; a reload brings the look and the figures
// back by source name. The colour check warns for a red and a green trace and not for Okabe–Ito. `exportA11y` and
// `exportContrast` are called by areas `a11y` and `contrast` in every theme.

import { acceptPair, analyserState, openAdd, openExport, previewInfo } from './ui-exporttab.mjs';
import { grab, text } from './ui-exports.mjs';

const UNDO = '[data-testid=inl-xt-undo]';
const REDO = '[data-testid=inl-xt-redo]';
const sigOf = (page) => page.evaluate(() => document.querySelector('[data-testid=inl-xt-canvas]')?.dataset.sig ?? '');
const label = (page, sel) => page.getAttribute(sel, 'data-label');
const rowsOf = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-xt-row]')].map((e) => `${e.dataset.kind}@${e.dataset.source}`).join());

/** The preview drawn with a signature other than `old` (or `want` when given); its info, or null on time-out. */
async function drawn(page, old, want = null, ms = 30000) {
  const okd = await page
    .waitForFunction(
      ({ old, want }) => {
        const p = document.querySelector('[data-testid=inl-xt-preview]');
        const s = document.querySelector('[data-testid=inl-xt-canvas]')?.dataset.sig;
        return p?.dataset.state === 'drawn' && (want ? s === want : s && s !== old);
      },
      { old, want },
      { timeout: ms, polling: 50 },
    )
    .then(() => true, () => false);
  if (!okd) return null;
  return { ...(await page.evaluate(previewInfo)), sig: await sigOf(page) };
}

/** The preview of a figure of `kind` drawn (after adding one, while the last figure's drawing is still up). */
const drawnKind = (page, kind, ms = 60000) =>
  page
    .waitForFunction((k) => document.querySelector('[data-testid=inl-xt-preview]')?.dataset.state === 'drawn' && document.querySelector('[data-testid=inl-xt-canvas]')?.dataset.kind === k, kind, { timeout: ms, polling: 50 })
    .then(() => true, () => false);

/** A PlSelect's first option other than the chosen one (or `value`). */
async function choose(page, testId, value = null) {
  // The list closes when anything around it scrolls: the button is brought into view first, the option clicked in place.
  const btn = page.locator(`[data-testid=${testId}]`).first();
  await btn.scrollIntoViewIfNeeded();
  await btn.click();
  const list = `[data-testid=${testId}-list]`;
  await page.waitForSelector(list, { timeout: 5000 });
  const opt = value ? `${list} [role=option][data-value="${value}"]` : `${list} [role=option]:not([aria-selected=true])`;
  if (!(await page.evaluate((sel) => !!document.querySelector(sel)?.click() || !!document.querySelector(sel), opt))) throw new Error(`no option ${opt}`);
}

async function fill(page, sel, v) {
  const l = page.locator(sel).first();
  await l.fill(String(v));
  await l.press('Enter');
}

const num = (page, sel) => page.evaluate((s) => parseFloat(document.querySelector(s)?.value || document.querySelector(s)?.placeholder || 'NaN'), sel).then((v) => (Number.isFinite(v) ? v : 0));

async function colour(page, hex) {
  await page.click('[data-testid=inl-xt-t-colour]');
  const hexIn = page.locator('[role=dialog] input[type=text]').first();
  await hexIn.fill(hex);
  await page.keyboard.press('Escape');
}

/** Each field changed once, with undo and redo; failures as text. */
async function fieldSteps(page, steps) {
  const bad = [];
  let done = 0;
  for (const [name, act, same] of steps) {
    const s0 = await sigOf(page);
    const p0 = await page.evaluate(previewInfo);
    try {
      await act();
    } catch (e) {
      bad.push(`${name}: ${String(e.message).split('\n')[0]}`);
      continue;
    }
    const a = await drawn(page, s0);
    if (!a) {
      bad.push(`${name}: no new drawing`);
      continue;
    }
    const lab = await label(page, UNDO);
    if (!same && a.sum === p0.sum && a.size === p0.size && a.w === p0.w) bad.push(`${name}: the picture and the size line are unchanged`);
    if (!lab) bad.push(`${name}: no undo label`);
    await page.click(UNDO);
    const u = await drawn(page, a.sig, s0);
    if (!u || (await label(page, REDO)) !== lab) bad.push(`${name}: undo did not bring the preview back (${u ? 'redo label ' + (await label(page, REDO)) : 'no drawing'})`);
    await page.click(REDO);
    const r = await drawn(page, s0, a.sig);
    if (!r || (await label(page, UNDO)) !== lab) bad.push(`${name}: redo did not apply it again`);
    done++;
  }
  return { bad, done };
}

export async function exportSettingsChecks(browser, base, h) {
  const { ok, openPage, waitSummary } = h;
  console.log('  -- settings (E5b)');
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 900 } });
  const page = o.page;
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2 });
  await acceptPair(page, waitSummary);
  const a0 = await page.evaluate(analyserState);
  await openExport(page);
  await page.click('[data-testid=inl-xt-add-shown]');
  await drawn(page, '');
  const right = await page.evaluate(() => ({ tabs: [...document.querySelectorAll('[data-testid=inl-xt-tabs] [role=tab]')].map((t) => `${t.dataset.testid}:${t.getAttribute('aria-selected')}`).join(), frame: !!document.querySelector('[data-testid=inl-xt-settings]'), head: document.querySelector('[data-testid=inl-xt-settings-title]')?.textContent ?? '' }));
  ok(right.frame && right.tabs === 'inl-xt-tab-figure:true,inl-xt-tab-look:false,inl-xt-tab-files:false' && /·/.test(right.head), 'the settings show on the right in the plotter\'s Inspector frame, tabs Figure (chosen), Look and Files (E5c), the head naming the figure', JSON.stringify(right));

  const fig = [
    ['layout', () => choose(page, 'inl-xt-f-layout', 'side')],
    ['range', async () => {
      const sel = '[data-testid=inl-xt-f-range][data-axis=y]';
      const y0 = await num(page, `${sel}[data-end="0"]`);
      const y1 = await num(page, `${sel}[data-end="1"]`);
      await fill(page, `${sel}[data-end="1"]`, (y1 + (y1 - y0)).toPrecision(4));
    }],
    ['fit all', () => page.click('[data-testid=inl-xt-f-fitall]')],
    ['axis label', () => fill(page, '[data-testid=inl-xt-f-label][data-axis$=".y"]', 'Error (LSB)')],
    ['trace shown', () => page.locator('[data-testid=inl-xt-t-shown]').last().click()],
    ['trace width', async () => {
      await page.locator('[data-testid=inl-xt-trace][data-kind=line] [data-testid=inl-xt-t-open]').first().click();
      await fill(page, '[data-testid=inl-xt-t-width]', 3);
    }],
    ['trace style', () => choose(page, 'inl-xt-t-dash', 'dashed')],
    ['trace colour', () => colour(page, '#ff0000')],
    ['title', () => fill(page, '[data-testid=inl-xt-f-title]', 'A test figure')],
    // Its own legend starts as the look's: the same picture, a new doc.
    ['own legend', () => page.click('[data-testid=inl-xt-f-legend-own]'), true],
    ['legend place', () => choose(page, 'inl-xt-f-legend-place', 'below')],
    ['legend columns', () => fill(page, '[data-testid=inl-xt-f-legend-cols]', 2)],
    ['legend box', () => page.click('[data-testid=inl-xt-f-legend-frame]')],
    ['note added', () => page.click('[data-testid=inl-xt-note-add]')],
    ['note text', () => fill(page, '[data-testid=inl-xt-note-text]', 'Hello')],
    ['own size', () => page.click('[data-testid=inl-xt-f-size-own]')],
    ['width', () => fill(page, '[data-testid=inl-xt-f-width]', 300)],
    ['height', () => fill(page, '[data-testid=inl-xt-f-height]', 180)],
    ['chart', () => choose(page, 'inl-xt-f-kind', 'dnl')],
    ['source', () => choose(page, 'inl-xt-f-source')],
  ];
  const f = await fieldSteps(page, fig);
  const renamed = await page.evaluate(() => document.querySelector('[data-testid=inl-xt-row][data-selected=true] [data-testid=inl-xt-name]')?.textContent ?? '');
  ok(f.bad.length === 0, `Figure: ${fig.length} fields each draw the preview again, with an undo label; Undo brings the preview back, Redo applies it again`, f.bad.slice(0, 6).join('; ') || `${f.done} fields; the figure now "${renamed}"`);

  await page.click('[data-testid=inl-xt-tab-look]');
  const look = [
    ['look preset', () => choose(page, 'inl-xt-l-preset', 'publication')],
    ['page preset', async () => {
      // The thesis page: its own text size and font (the figure has its own size by now, so a page of another size
      // and the same text would draw the same picture).
      const cur = await page.inputValue('#export-size-preset');
      await page.selectOption('#export-size-preset', cur === 'thesis-a4' ? 'ieee-single' : 'thesis-a4');
    }],
    // A page with the chart's own text and lines has empty fields: 8 pt and 1 pt then.
    ['text size', async () => fill(page, '#export-text-pt', ((await num(page, '#export-text-pt')) || 8) + 2)],
    ['line width', async () => fill(page, '#export-line-pt', ((await num(page, '#export-line-pt')) || 1) + 0.5)],
    ['palette', () => choose(page, 'inl-xt-l-palette', 'okabe-ito')],
    ['grid', () => choose(page, 'inl-xt-l-grid')],
    ['frame', () => choose(page, 'inl-xt-l-frame')],
    ['ticks', () => choose(page, 'inl-xt-l-ticks')],
    // The INL chart's lines draw no markers: the same picture, a new doc.
    ['marker size', () => fill(page, '[data-testid=inl-xt-l-markers]', 2.5), true],
    ['background', () => choose(page, 'inl-xt-l-background', 'none')],
    ['figure legend back to the look’s', async () => {
      await page.click('[data-testid=inl-xt-tab-figure]');
      await page.click('[data-testid=inl-xt-f-legend-own]');
      await page.click('[data-testid=inl-xt-tab-look]');
    }],
    ['look legend place', () => choose(page, 'inl-xt-l-legend-place', 'tl')],
    ['look legend columns', () => fill(page, '[data-testid=inl-xt-l-legend-cols]', 2)],
    ['look legend box', () => page.click('[data-testid=inl-xt-l-legend-frame]')],
    ['save as preset', async () => {
      await page.click('[data-testid=inl-xt-l-save]');
      await page.fill('[data-testid=inl-xt-l-name]', 'My thesis');
      await page.click('[data-testid=inl-xt-l-name-ok]');
    }],
  ];
  // Save as preset changes the choice only: its preview is the same picture, so it is checked on its own below.
  const l = await fieldSteps(page, look.slice(0, -1));
  ok(l.bad.length === 0, `Look: ${look.length - 2} fields each draw the preview again, with an undo label; Undo brings the preview back, Redo applies it again`, l.bad.slice(0, 6).join('; ') || `${l.done} fields`);
  await look[look.length - 1][1]();
  await page.waitForTimeout(200);
  const sv = await page.evaluate(() => ({ choice: document.querySelector('[data-testid=inl-xt-look-panel]')?.dataset.choice, undo: document.querySelector('[data-testid=inl-xt-undo]')?.dataset.label }));
  ok(/^saved:p\d+$/.test(sv.choice ?? '') && /My thesis/.test(sv.undo ?? ''), 'Save look as preset… keeps the look under its name, chosen, with an undo label', JSON.stringify(sv));

  // A one-code chart's code and Largest spread; the Sweep's lanes.
  await page.click('[data-testid=inl-xt-tab-figure]');
  await openAdd(page, 'dac:pair');
  await page.click('[data-testid=inl-xt-kind][data-kind="drift"]');
  await drawnKind(page, 'drift');
  const c = await fieldSteps(page, [
    ['code', () => fill(page, '[data-testid=inl-xt-f-code]', 3)],
    ['largest spread', () => page.click('[data-testid=inl-xt-f-spread]')],
  ]);
  await openAdd(page, 'sweep:sweep');
  await page.click('[data-testid=inl-xt-kind][data-kind="sweep"]');
  await drawnKind(page, 'sweep');
  const sw = await fieldSteps(page, [['sweep lanes', () => page.click('[data-testid=inl-xt-f-lane-p]')]]);
  ok(c.bad.length === 0 && sw.bad.length === 0, 'a one-code chart\'s code and Largest spread and the Sweep\'s lanes draw again, with undo and redo', [...c.bad, ...sw.bad].join('; ') || 'code, largest spread, lanes');

  // Two histories: Ctrl+Z on the tab leaves the Analyser's alone, and the Analyser's Ctrl+Z the tab's.
  const t0 = await label(page, UNDO);
  const an0 = await page.evaluate(analyserState);
  await page.locator('[data-testid=inl-xt-preview]').click({ position: { x: 4, y: 4 } });
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(300);
  const t1 = await label(page, UNDO);
  const an1 = await page.evaluate(analyserState);
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(300);
  const t2 = await label(page, UNDO);
  await page.click('[data-testid=inl-ws-analyser]');
  await page.waitForTimeout(300);
  await page.locator('body').click({ position: { x: 700, y: 5 } }).catch(() => {});
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(500);
  const an2 = await page.evaluate(analyserState);
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(500);
  await openExport(page);
  const t3 = await label(page, UNDO);
  ok(an0.undo === a0.undo && an1.undo === a0.undo && t1 !== t0 && t2 === t0 && an2.undo !== a0.undo && t3 === t0,
    'the tab\'s edits and its Ctrl+Z and Ctrl+Y leave the Analyser\'s history alone; the Analyser\'s Ctrl+Z leaves the tab\'s', JSON.stringify({ analyser: [a0.undo, an1.undo, an2.undo], tab: [t0, t1, t2, t3] }));

  // The session file holds the figures, the look and the saved presets.
  const rows = await rowsOf(page);
  const palette = 'okabe-ito';
  await page.click('[data-testid=inl-ws-analyser]');
  await page.waitForTimeout(200);
  const ses = await grab(page, '[data-testid=inl-menu-session-save]');
  const json = JSON.parse(text(ses));
  const ex = json.export ?? {};
  ok(ex.v === 1 && ex.figures?.length === rows.split(',').length && ex.presets?.some((p) => p.name === 'My thesis') && ex.look?.palette === palette, 'the session file holds the Export tab: its figures, look and saved presets', JSON.stringify({ v: ex.v, figures: ex.figures?.length, presets: ex.presets?.map((p) => p.name), palette: ex.look?.palette }));

  // A reload brings the look and the figures back by source name.
  await page.waitForTimeout(500);
  await page.reload();
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2 });
  await acceptPair(page, waitSummary);
  await openExport(page);
  await page.waitForTimeout(300);
  const back = await rowsOf(page);
  await page.click('[data-testid=inl-xt-tab-look]');
  const kept = await page.evaluate(() => ({ choice: document.querySelector('[data-testid=inl-xt-look-panel]')?.dataset.choice, palette: document.querySelector('[data-testid=inl-xt-l-palette]')?.textContent }));
  ok(back === rows && /^saved:/.test(kept.choice ?? '') && /Okabe/.test(kept.palette ?? ''), 'a reload brings the figures back by source name and the look with its saved preset', JSON.stringify({ rows: back === rows ? 'same' : [rows, back], ...kept }));
  ok(o.rec.errors.length === 0 && o.rec.console.length === 0 && o.rec.outside.length === 0, 'settings: no page or console error, no request outside the site', JSON.stringify({ e: o.rec.errors.slice(0, 2), c: o.rec.console.slice(0, 2), o: o.rec.outside.slice(0, 2) }));
  await o.context.close();

  // The session in a fresh browser: figures, look and presets back.
  const b = await openPage(browser, base, { viewport: { width: 1440, height: 900 } });
  await b.page.click('[data-testid=inl-start-example]');
  await waitSummary(b.page, { logs: 2 });
  await b.page.setInputFiles('[data-testid=inl-session-input]', { name: ses.name, mimeType: 'application/json', buffer: ses.bytes });
  await b.page.waitForTimeout(1500);
  await openExport(b.page);
  await b.page.waitForFunction((n) => document.querySelectorAll('[data-testid=inl-xt-row]').length === n, rows.split(',').length, { timeout: 20000 }).catch(() => {});
  const r2 = await rowsOf(b.page);
  await b.page.click('[data-testid=inl-xt-tab-look]');
  const l2 = await b.page.evaluate(() => ({ choice: document.querySelector('[data-testid=inl-xt-look-panel]')?.dataset.choice, palette: document.querySelector('[data-testid=inl-xt-l-palette]')?.textContent, presets: [...document.querySelectorAll('[data-testid=inl-xt-l-preset]')].length }));
  await b.page.click('[data-testid=inl-xt-l-preset]');
  const opts = await b.page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-xt-l-preset-list] [role=option]')].map((q) => q.textContent));
  await b.page.keyboard.press('Escape');
  ok(r2 === rows && /^saved:/.test(l2.choice ?? '') && /Okabe/.test(l2.palette ?? '') && opts.some((q) => /My thesis/.test(q)), 'a saved session opened in a fresh browser brings the figures, the look and the saved presets back', JSON.stringify({ rows: r2 === rows ? 'same' : [rows, r2], ...l2, opts }));

  // The colour check: a red and a green trace are named; Okabe–Ito is not.
  await openAdd(b.page, 'dac:pair');
  await b.page.click('[data-testid=inl-xt-kind][data-kind="logs"]');
  await drawnKind(b.page, 'logs');
  await b.page.click('[data-testid=inl-xt-tab-look]');
  await choose(b.page, 'inl-xt-l-palette', 'analyser');
  await b.page.click('[data-testid=inl-xt-tab-figure]');
  const data = await b.page.evaluate(() => {
    const rs = [...document.querySelectorAll('[data-testid=inl-xt-trace]')].filter((r) => r.dataset.kind !== 'guide');
    const panel = rs[0]?.dataset.panel;
    return rs.filter((r) => r.dataset.panel === panel).slice(0, 2).map((r) => r.dataset.trace);
  });
  for (const [i, id] of data.entries()) {
    await b.page.click(`[data-testid=inl-xt-trace][data-trace="${id}"] [data-testid=inl-xt-t-open]`);
    await colour(b.page, i === 0 ? '#d62728' : '#2ca02c');
    await drawn(b.page, await sigOf(b.page)).catch(() => {});
  }
  await b.page.click('[data-testid=inl-xt-tab-look]');
  await b.page.waitForTimeout(300);
  const warn = await b.page.evaluate(() => ({ state: document.querySelector('[data-testid=inl-xt-l-cvd]')?.dataset.state, text: document.querySelector('[data-testid=inl-xt-l-cvd]')?.textContent ?? '' }));
  await b.page.click('[data-testid=inl-xt-tab-figure]');
  for (const id of data) {
    await b.page.click(`[data-testid=inl-xt-trace][data-trace="${id}"] [data-testid=inl-xt-t-open]`);
    await b.page.click('[data-testid=inl-xt-t-reset]');
  }
  await b.page.click('[data-testid=inl-xt-tab-look]');
  await choose(b.page, 'inl-xt-l-palette', 'okabe-ito');
  await b.page.waitForTimeout(300);
  const calm = await b.page.evaluate(() => document.querySelector('[data-testid=inl-xt-l-cvd]')?.dataset.state);
  const cites = await b.page.evaluate(() => document.querySelectorAll('[data-testid=inl-xt-l-sources] a').length);
  ok(data.length === 2 && warn.state === 'warn' && calm === 'ok' && cites === 4, 'the colour check names a red and a green trace of one panel and is quiet for Okabe–Ito; the palettes\' and the check\'s four sources are cited', JSON.stringify({ traces: data, warn: warn.state, text: warn.text.slice(0, 120), okabe: calm, cites }));
  await b.context.close();
}

/** Area `a11y`: the Export tab's settings (Figure with a trace's look open, and Look) through axe, and a Tab walk
 *  from the settings' tabs with a focus ring on each stop. Back on the Analyser at the end. */
export async function exportA11y(page, theme, scan) {
  await page.click('[data-testid=inl-ws-export]');
  await page.waitForSelector('[data-testid=inl-xt]', { timeout: 20000 });
  if (!(await page.locator('[data-testid=inl-xt-row]').count())) await page.click('[data-testid=inl-xt-add-shown]');
  await page.waitForSelector('[data-testid=inl-xt-figure-panel]', { timeout: 10000 }).catch(() => {});
  await page.locator('[data-testid=inl-xt-t-open]').first().click().catch(() => {});
  await page.waitForTimeout(300);
  let hard = await scan(page, theme, 'Export tab, Figure');
  const walk = await page.evaluate(async () => {
    document.querySelector('[data-testid=inl-xt-tab-figure]')?.focus();
    return true;
  });
  const stops = [];
  for (let i = 0; i < 14 && walk; i++) {
    stops.push(
      await page.evaluate(() => {
        const e = document.activeElement;
        const cs = getComputedStyle(e);
        const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow !== 'none' && cs.boxShadow !== '');
        return { id: e.dataset.testid || e.getAttribute('aria-label') || e.tagName, ring, inRight: !!e.closest('[data-testid=inl-xt-right]') };
      }),
    );
    await page.keyboard.press('Tab');
  }
  await page.click('[data-testid=inl-xt-tab-look]');
  await page.waitForTimeout(200);
  hard += await scan(page, theme, 'Export tab, Look');
  // E5c: the Files tab, and the Python view with Copy ▾ open.
  await page.click('[data-testid=inl-xt-tab-files]');
  await page.waitForTimeout(200);
  hard += await scan(page, theme, 'Export tab, Files');
  await page.click('[data-testid=inl-xt-mode]');
  await page.click('[data-testid=inl-xt-mode-python]');
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-xt-code]')?.dataset.state === 'text', null, { timeout: 60000 }).catch(() => {});
  await page.click('[data-testid=inl-xt-copy]');
  await page.waitForTimeout(150);
  hard += await scan(page, theme, 'Export tab, Python view and Copy');
  await page.keyboard.press('Escape');
  await page.click('[data-testid=inl-xt-mode]');
  await page.click('[data-testid=inl-xt-mode-figure]');
  await page.click('[data-testid=inl-xt-tab-figure]');
  await page.click('[data-testid=inl-ws-analyser]');
  await page.waitForTimeout(300);
  const inside = stops.filter((s) => s.inRight);
  return { hard, stops: inside.length, rings: inside.every((s) => s.ring), reached: ['inl-xt-tab-figure', 'inl-xt-f-source', 'inl-xt-f-kind'].every((id) => inside.some((s) => s.id === id)), missing: inside.filter((s) => !s.ring).map((s) => s.id) };
}

/** Area `contrast`: the settings' text (≥ 4.5:1), fields and buttons (text, and their edge ≥ 3:1 against the panel)
 *  and the chosen tab (told ≥ 3:1), on Figure with a trace's look open and on Look. Back on the Analyser at the end. */
export async function exportContrast(page, theme) {
  await page.click('[data-testid=inl-ws-export]');
  await page.waitForSelector('[data-testid=inl-xt]', { timeout: 20000 });
  if (!(await page.locator('[data-testid=inl-xt-row]').count())) await page.click('[data-testid=inl-xt-add-shown]');
  await page.waitForSelector('[data-testid=inl-xt-figure-panel]', { timeout: 10000 }).catch(() => {});
  await page.locator('[data-testid=inl-xt-t-open]').first().click().catch(() => {});
  await page.waitForTimeout(300);
  const rows = [];
  const grabRows = (pane) =>
    page.evaluate((pane) => {
      const out = [];
      const root = document.querySelector('[data-testid=inl-xt-right]');
      if (!root) return out;
      const seen = new Set();
      for (const el of root.querySelectorAll('[role=tab], label > span:first-child, p, h4, button:not(:disabled), input[type=text]:not(:disabled)')) {
        if (!el.getClientRects().length) continue;
        const control = el.matches('input, button:not([role=tab])');
        const name = `${pane} ${el.dataset.testid || window.__nameOf(el)}`;
        if (seen.has(name)) continue;
        seen.add(name);
        const tab = el.matches('[role=tab]');
        const m = window.__contrast(el, window.__kindOf(el));
        // A control drawn without an edge of its own (a text button in a row) is told by its text alone.
        const edged = control && (m.edge > 0 || m.bgVs > 1.05);
        out.push({ what: name, state: 'export settings', ...m, need: tab && el.getAttribute('aria-selected') === 'true' ? 'told' : edged ? 'edge' : 'fg' });
      }
      return out;
    }, pane);
  rows.push(...(await grabRows('figure')));
  await page.click('[data-testid=inl-xt-tab-look]');
  await page.waitForTimeout(200);
  rows.push(...(await grabRows('look')));
  // E7: the Files tab and the preview's Python view (its text, file name and buttons over the code's background).
  await page.click('[data-testid=inl-xt-tab-files]');
  await page.waitForTimeout(200);
  rows.push(...(await grabRows('files')));
  await page.click('[data-testid=inl-xt-mode]');
  await page.click('[data-testid=inl-xt-mode-python]');
  const code = await page.waitForFunction(() => document.querySelector('[data-testid=inl-xt-code]')?.dataset.state === 'text', null, { timeout: 60000, polling: 50 }).then(() => true, () => false);
  if (!code) rows.push({ what: 'inl-xt-code', state: 'missing', fg: 0, told: 0, need: 'present' });
  else
    rows.push(
      ...(await page.evaluate(() => {
        const out = [];
        const root = document.querySelector('[data-testid=inl-xt-code]');
        for (const el of [root.querySelector('[data-testid=inl-xt-code-text]'), ...root.querySelectorAll('p, h4, span, button:not(:disabled)')]) {
          if (!el || !el.getClientRects().length || !el.textContent.trim()) continue;
          const m = window.__contrast(el, window.__kindOf(el));
          out.push({ what: `code ${el.dataset.testid || window.__nameOf(el)}`, state: 'python view', ...m, need: 'fg' });
          if (out.length > 12) break;
        }
        return out;
      })),
    );
  await page.click('[data-testid=inl-xt-mode]');
  await page.click('[data-testid=inl-xt-mode-figure]');
  await page.click('[data-testid=inl-xt-tab-figure]');
  await page.click('[data-testid=inl-ws-analyser]');
  await page.waitForTimeout(300);
  if (!rows.length) rows.push({ what: 'inl-xt-right', state: 'missing', fg: 0, told: 0, need: 'present' });
  return rows.map((r) => ({ theme, ...r }));
}
