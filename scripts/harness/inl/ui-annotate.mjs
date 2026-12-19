// V5b: area `annotate` of npm run ui: the notes on the charts (components/Inl/useChartNotes.tsx, NoteParts.tsx,
// plotNotes.ts). On the example's INL and DNL and on the Sweep: the tools Text (T), Arrow (A) and Marker (M) place each
// kind (the marker is off on the Sweep, with its reason in the title), the inline editor writes and edits the text, a
// drag moves a note, Delete deletes it, the popover sets colour and size, and each action is one undo entry. The notes
// are carried by the Export tab's figure each chart button opens (E6: `data-sel-notes`; the tab draws them from E5b, its SVG checked in E6m), drawn in the report's HTML and kept in a saved
// session file that brings them back in a fresh browser; a marker follows its code when the line kind changes the INL.
// The box carries `data-notes` (boxes, notes, orphans, selection as JSON). Saves v5b-inl-notes.png and v5b-sweep-notes.png.
import { writeFileSync } from 'node:fs';
import { chartToTab, grab, grabData, saveSelected, text, toAnalyser } from './ui-exports.mjs';
import { chartTab } from './ui-strip.mjs';
import { openSection, pickChoice } from './ui-insp.mjs';
import { areaAnnotateK14 } from './ui-k14.mjs';

const CHART = '[data-testid=inl-chart]';
const SWEEP = '[data-testid=inl-overview-canvas]';
const MAGENTA = '#ff00ff';

/** The notes as last drawn on a chart box, its rect and its panels (`data-view-panels`). */
const notesOf = (page, sel) =>
  page.evaluate((sel) => {
    let e = document.querySelector(sel);
    if (!e) return null;
    if (e.dataset.notes === undefined && e.parentElement?.dataset.notes !== undefined) e = e.parentElement;
    if (!e.dataset.notes) return null;
    const r = e.getBoundingClientRect();
    const panels = (e.dataset.viewPanels ?? '').split(';').filter(Boolean).map((s) => {
      const [id, x, y, w, h] = s.split(',');
      return { id, x: +x, y: +y, w: +w, h: +h };
    });
    return { rect: { x: r.left, y: r.top }, panels, N: JSON.parse(e.dataset.notes) };
  }, sel);

async function untilNotes(page, sel, pred, ms = 5000) {
  const t0 = Date.now();
  let g = null;
  while (Date.now() - t0 < ms) {
    g = await notesOf(page, sel);
    if (g && pred(g.N)) return g;
    await page.waitForTimeout(60);
  }
  return null;
}

const ofKind = (N, kind) => N.boxes.filter((b) => b.kind === kind);
const count = (N) => N.boxes.length;
const noteOf = (N, id) => N.notes.find((n) => n.id === id);
/** A point of a panel in page px, at fractions of its width and height. */
const at = (g, fx, fy, panel = null) => {
  const p = (panel && g.panels.find((q) => q.id === panel)) || g.panels[0];
  return { x: g.rect.x + p.x + p.w * fx, y: g.rect.y + p.y + p.h * fy };
};
const centre = (g, r) => ({ x: g.rect.x + r.x + r.w / 2, y: g.rect.y + r.y + r.h / 2 });

async function undo(page) {
  await page.click('[data-testid=inl-undo]');
}
async function redo(page) {
  await page.click('[data-testid=inl-redo]');
}
const undoLabel = (page) => page.locator('[data-testid=inl-undo]').getAttribute('title');

async function drag(page, a, b, steps = 6) {
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) await page.mouse.move(a.x + ((b.x - a.x) * i) / steps, a.y + ((b.y - a.y) * i) / steps);
  await page.mouse.up();
}

/** Types into the inline editor and keeps it (Enter); false when no editor opened. */
async function write(page, s) {
  const input = page.locator('[data-testid=inl-ann-input]');
  if (!(await input.waitFor({ timeout: 3000 }).then(() => true, () => false))) return false;
  await input.fill(s);
  await input.press('Enter');
  return true;
}

const idle = (page, ms = 60000) => page.waitForFunction(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy === 'false', null, { timeout: ms, polling: 100 }).then(() => true, () => false);

async function example(h, page) {
  await page.click('[data-testid=inl-start-example]');
  await h.waitSummary(page, { logs: 2, chip: false });
  await idle(page);
}

/** E6: the chart's button opens the Export tab on its figure (Replace pressed when one is there); with `svg`, the
 *  figure saved as SVG (E6m: its text); back to the Analyser. */
async function tabFigure(page, button, svg = false) {
  const f = await chartToTab(page, button);
  const file = svg ? text(await saveSelected(page, 'svg')) : '';
  await toAnalyser(page);
  return { ...f, svg: file };
}

/**
 * Places, edits, moves and deletes each kind on one chart (`markers`: whether the marker tool works there), with undo
 * after each; leaves one text ("<label> note"), one arrow ("<label> arrow") and, with markers, one marker.
 */
async function placeEach(h, page, sel, label, markers) {
  const { ok } = h;
  let g = await untilNotes(page, sel, () => true, 8000);
  if (!g || !g.panels.length) {
    ok(false, `${label}: the chart box carries data-notes and its panels`);
    return null;
  }
  const n0 = count(g.N);

  // Notes ▾ lists the three tools; Text from it, then T, a click, the editor; undo takes it away, redo brings it back.
  await page.click('[data-testid=inl-tool-notes]');
  const listed = await page.locator('[data-testid=inl-tool-notes-pop] [role=menuitemradio]').count();
  await page.click('[data-testid=inl-tool-t]');
  const fromMenu = await page.locator('[data-testid=inl-view-tools]').getAttribute('data-tool');
  await page.keyboard.press('v');
  ok(listed === 3 && fromMenu === 'text', `${label}: Notes ▾ lists Text, Arrow and Marker and chooses one`, `${listed} items, tool ${fromMenu}`);
  await page.keyboard.press('t');
  const toolT = await page.locator('[data-testid=inl-view-tools]').getAttribute('data-tool');
  const p = at(g, 0.22, 0.3);
  await page.mouse.click(p.x, p.y);
  const wrote = await write(page, `${label} note`);
  g = await untilNotes(page, sel, (N) => ofKind(N, 'textbox').length === 1 && count(N) === n0 + 1);
  const ul = await undoLabel(page);
  const toolAfter = await page.locator('[data-testid=inl-view-tools]').getAttribute('data-tool');
  ok(toolT === 'text' && wrote && !!g && /add text|legg til tekst/.test(ul ?? '') && toolAfter === 'select', `${label}: T, a click and the editor place a text box (undo "add text"), and the tool goes back to Select`, `tool ${toolT}→${toolAfter}, editor ${wrote}, undo "${ul}"`);
  await undo(page);
  const gu = await untilNotes(page, sel, (N) => count(N) === n0);
  await redo(page);
  const gr = await untilNotes(page, sel, (N) => count(N) === n0 + 1);
  ok(!!gu && !!gr, `${label}: undo takes the text box away and redo brings it back`);

  // An empty text is no note; Escape cancels.
  await page.keyboard.press('t');
  const q = at(g ?? gr, 0.5, 0.75);
  await page.mouse.click(q.x, q.y);
  const esc = await page.locator('[data-testid=inl-ann-input]').waitFor({ timeout: 3000 }).then(() => true, () => false);
  if (esc) await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  const gEsc = await notesOf(page, sel);
  ok(esc && count(gEsc.N) === n0 + 1, `${label}: Escape in the editor places nothing`);
  await page.keyboard.press('Escape');

  // Arrow: A, a drag from the tail to the tip, then its label.
  await page.keyboard.press('a');
  const tail = at(gr, 0.55, 0.2);
  const tip = at(gr, 0.68, 0.5);
  await drag(page, tail, tip);
  const wa = await write(page, `${label} arrow`);
  const ga = await untilNotes(page, sel, (N) => ofKind(N, 'arrow').length === 1 && N.notes.some((n) => n.kind === 'arrow' && n.text === `${label} arrow`));
  const ab = ga && ofKind(ga.N, 'arrow')[0];
  const tipOk = ab && Math.abs(ga.rect.x + ab.ax - tip.x) < 3 && Math.abs(ga.rect.y + ab.ay - tip.y) < 3 && Math.abs(ga.rect.x + ab.bx - tail.x) < 3;
  ok(wa && !!tipOk && /add arrow|legg til pil/.test((await undoLabel(page)) ?? ''), `${label}: A and a drag draw an arrow from the tail to the tip with its label`, ab ? `tip ${Math.round(ga.rect.x + ab.ax)},${Math.round(ga.rect.y + ab.ay)} tail ${Math.round(ga.rect.x + ab.bx)},${Math.round(ga.rect.y + ab.by)} (dragged ${Math.round(tail.x)},${Math.round(tail.y)} → ${Math.round(tip.x)},${Math.round(tip.y)}), label ${wa}` : 'none');

  // Marker: M and a click pin one to a code (or the tool is off, saying why).
  const mBtn = page.locator('[data-testid=inl-tool-m]');
  if (markers) {
    await page.keyboard.press('m');
    const c = at(ga ?? gr, 0.4, 0.5);
    await page.mouse.click(c.x, c.y);
    const gm = await untilNotes(page, sel, (N) => ofKind(N, 'marker').length === 1);
    const mk = gm && gm.N.notes.find((n) => n.kind === 'marker');
    ok(!!mk && Number.isFinite(mk.code) && !!mk.trace && /add marker|legg til markør/.test((await undoLabel(page)) ?? ''), `${label}: M and a click pin a marker to a code of a trace`, mk ? `${mk.trace} code ${mk.code}` : 'none');
    await page.keyboard.press('Escape');
  } else {
    await page.click('[data-testid=inl-tool-notes]');
    const off = await mBtn.isDisabled({ timeout: 3000 }).catch(() => false);
    const title = (await mBtn.getAttribute('title').catch(() => '')) ?? '';
    await page.keyboard.press('Escape');
    await page.keyboard.press('m');
    const tool = await page.locator('[data-testid=inl-view-tools]').getAttribute('data-tool');
    const c = at(ga ?? gr, 0.4, 0.5);
    await page.mouse.click(c.x, c.y);
    await page.waitForTimeout(200);
    const none = ofKind((await notesOf(page, sel)).N, 'marker').length === 0;
    await page.keyboard.press('Escape');
    ok(off && /INL, DNL/.test(title) && none && tool !== 'marker', `${label}: the Marker tool is off here (Notes ▾ says why) and M with a click pins nothing`, `${title} (tool ${tool})`);
  }

  // Edit: a double-click on the text box opens the editor with its text.
  let g1 = await notesOf(page, sel);
  const tb = ofKind(g1.N, 'textbox')[0];
  const tc = centre(g1, tb.rect);
  await page.mouse.dblclick(tc.x, tc.y);
  const ev = await page.locator('[data-testid=inl-ann-input]').inputValue({ timeout: 3000 }).catch(() => null);
  const we = await write(page, `${label} edited`);
  g1 = await untilNotes(page, sel, (N) => noteOf(N, tb.id)?.text === `${label} edited`);
  ok(ev === `${label} note` && we && !!g1 && /edit text|rediger tekst/.test((await undoLabel(page)) ?? ''), `${label}: a double-click edits the text box's text (undo "edit text")`, `editor had "${ev}"`);

  // Move: a drag of the box moves it by the drag; undo puts it back.
  const b0 = ofKind(g1.N, 'textbox')[0].rect;
  const from = centre(g1, b0);
  await drag(page, from, { x: from.x + 40, y: from.y + 24 });
  const gmv = await untilNotes(page, sel, (N) => {
    const r = N.boxes.find((b) => b.id === tb.id)?.rect;
    return !!r && Math.abs(r.x - b0.x - 40) < 2 && Math.abs(r.y - b0.y - 24) < 2;
  });
  const ml = await undoLabel(page);
  await undo(page);
  const gback = await untilNotes(page, sel, (N) => {
    const r = N.boxes.find((b) => b.id === tb.id)?.rect;
    return !!r && Math.abs(r.x - b0.x) < 1 && Math.abs(r.y - b0.y) < 1;
  });
  ok(!!gmv && /move text|flytt tekst/.test(ml ?? '') && !!gback, `${label}: a drag moves the text box (one entry "move text") and undo puts it back`);
  await redo(page);

  // The arrow's tip handle moves only the tip.
  let g2 = await untilNotes(page, sel, (N) => count(N) >= 2);
  const ar = ofKind(g2.N, 'arrow')[0];
  const tp = { x: g2.rect.x + ar.ax, y: g2.rect.y + ar.ay };
  await drag(page, tp, { x: tp.x - 30, y: tp.y + 12 });
  g2 = await untilNotes(page, sel, (N) => {
    const a = N.boxes.find((b) => b.id === ar.id);
    return !!a && Math.abs(a.ax - ar.ax + 30) < 2 && Math.abs(a.bx - ar.bx) < 1;
  });
  ok(!!g2, `${label}: dragging the arrow's tip moves the tip and leaves the tail`);

  // Popover: colour and size of the text box; Delete with the key, and undo.
  const g3 = await notesOf(page, sel);
  const c3 = centre(g3, ofKind(g3.N, 'textbox')[0].rect);
  await page.mouse.click(c3.x, c3.y);
  const pop = await page.locator('[data-testid=inl-ann-pop]').waitFor({ timeout: 3000 }).then(() => true, () => false);
  let coloured = false;
  if (pop) {
    await page.click('[data-testid=inl-ann-colour]');
    const input = page.locator('[data-testid=inl-ann-pop] input[type=text]');
    if (await input.waitFor({ timeout: 3000 }).then(() => true, () => false)) {
      await input.fill(MAGENTA);
      await page.keyboard.press('Escape');
    }
    coloured = !!(await untilNotes(page, sel, (N) => noteOf(N, tb.id)?.color?.toLowerCase() === MAGENTA, 3000));
    await page.waitForTimeout(450);
    await page.selectOption('[data-testid=inl-ann-size]', '16');
  }
  const sized = await untilNotes(page, sel, (N) => noteOf(N, tb.id)?.fontSize === 16 && noteOf(N, tb.id)?.color?.toLowerCase() === MAGENTA);
  ok(pop && coloured && !!sized && /edit text|rediger tekst/.test((await undoLabel(page)) ?? ''), `${label}: the popover of a selected note sets its colour and text size (undo "edit text")`);
  await undo(page);
  const unsized = await untilNotes(page, sel, (N) => noteOf(N, tb.id)?.fontSize === null);
  await redo(page);
  ok(!!unsized, `${label}: undo takes the size back`);

  // Delete: the arrow selected and the Delete key; undo brings it back.
  const g4 = await notesOf(page, sel);
  const a4 = ofKind(g4.N, 'arrow')[0];
  const mid = { x: g4.rect.x + (a4.ax + a4.bx) / 2, y: g4.rect.y + (a4.ay + a4.by) / 2 };
  await page.mouse.click(mid.x, mid.y);
  await untilNotes(page, sel, (N) => N.selected === a4.id, 2000);
  await page.keyboard.press('Delete');
  const gd = await untilNotes(page, sel, (N) => ofKind(N, 'arrow').length === 0);
  const dl = await undoLabel(page);
  await undo(page);
  const gdu = await untilNotes(page, sel, (N) => ofKind(N, 'arrow').length === 1);
  ok(!!gd && /delete arrow|slett pil/.test(dl ?? '') && !!gdu, `${label}: Delete deletes the selected arrow (undo "delete arrow") and undo brings it back`);
  // The popover's Delete as well (on the text box), undone.
  await page.mouse.click(c3.x, c3.y);
  if (await page.locator('[data-testid=inl-ann-delete]').waitFor({ timeout: 2000 }).then(() => true, () => false)) await page.click('[data-testid=inl-ann-delete]');
  const gpd = await untilNotes(page, sel, (N) => ofKind(N, 'textbox').length === 0);
  await undo(page);
  const gpu = await untilNotes(page, sel, (N) => ofKind(N, 'textbox').length === 1);
  ok(!!gpd && !!gpu, `${label}: the popover's Delete deletes the text box and undo brings it back`);
  await page.keyboard.press('Escape');
  return notesOf(page, sel);
}

export async function areaAnnotate(browser, base, flags, h) {
  console.log('\n=== area annotate');
  const { ok, openPage, OUT, join } = h;
  const o = await openPage(browser, base);
  const page = o.page;
  await example(h, page);

  // INL: each kind, then the exports.
  await chartTab(page, 'inl');
  const inl = await placeEach(h, page, CHART, 'INL', true);
  // E6: the Export tab's figures carry the notes; E6m: its SVG draws them (as the preview, E5b), the report too (below).
  const fi = await tabFigure(page, 'inl-chart-export', true);
  ok(fi.kind === 'inl' && fi.notes >= 3, 'INL: the chart button opens the Export tab on an INL figure carrying its three notes (text box, arrow, marker)', `${fi.kind}, ${fi.notes} notes`);
  ok(fi.svg.includes('INL edited') && fi.svg.includes('INL arrow') && /code \d+:/.test(fi.svg) && /#ff00ff/i.test(fi.svg), "INL: the Export tab's SVG of that figure draws the text box (its colour), the arrow's label and the marker's label", `${fi.svg.length} chars; edited ${fi.svg.includes('INL edited')}, arrow ${fi.svg.includes('INL arrow')}, marker ${/code \d+:/.test(fi.svg)}, colour ${/#ff00ff/i.test(fi.svg)}`);
  writeFileSync(join(OUT, 'annotate-xt-inl.svg'), fi.svg);

  // The marker follows its code when the line kind changes the INL.
  const m0 = inl && ofKind(inl.N, 'marker')[0];
  const mk0 = inl && inl.N.notes.find((n) => n.kind === 'marker');
  await openSection(page, 'linearity');
  await pickChoice(page, 'inl-set-line', 'best');
  await idle(page);
  const moved = await untilNotes(page, CHART, (N) => {
    const b = N.boxes.find((q) => q.id === m0?.id);
    const n = N.notes.find((q) => q.id === m0?.id);
    return !!b && !!n && n.code === mk0.code && Math.abs(b.ay - m0.ay) > 0.5;
  }, 20000);
  ok(!!m0 && !!moved, 'INL: the marker stays on its code and moves with the INL when the line kind goes from end-point to best fit', m0 && moved ? `y ${m0.ay.toFixed(1)} → ${moved.N.boxes.find((q) => q.id === m0.id).ay.toFixed(1)} px, code ${mk0.code}` : 'not moved');
  await undo(page);
  await idle(page);

  // The coordinator's screenshot: INL with one of each, the marker selected with its popover open.
  const gs = await untilNotes(page, CHART, (N) => ofKind(N, 'marker').length === 1, 10000);
  if (gs) {
    const mb = ofKind(gs.N, 'marker')[0];
    await page.mouse.click(gs.rect.x + mb.ax, gs.rect.y + mb.ay);
    await page.locator('[data-testid=inl-ann-pop]').waitFor({ timeout: 3000 }).catch(() => {});
    await page.screenshot({ path: join(OUT, 'v5b-inl-notes.png') });
    await page.keyboard.press('Escape');
  }

  // DNL.
  await chartTab(page, 'dnl');
  await placeEach(h, page, CHART, 'DNL', true);
  const fd = await tabFigure(page, 'inl-chart-export');
  ok(fd.kind === 'dnl' && fd.notes >= 3, 'DNL: the chart button opens the Export tab on a DNL figure carrying its notes', `${fd.kind}, ${fd.notes} notes`);

  // The report: the INL and DNL charts carry their notes.
  const html = text(await grabData(page, 'report-html'));
  ok(html.includes('INL edited') && html.includes('DNL edited') && html.includes('INL arrow'), 'report HTML: the INL and DNL charts show their notes');

  // Sweep: text and arrow, the marker off.
  await chartTab(page, 'sweep');
  await page.waitForTimeout(600);
  await placeEach(h, page, SWEEP, 'Sweep', false);
  const fs = await tabFigure(page, 'inl-sweep-export');
  ok(fs.kind === 'sweep' && fs.notes >= 2, 'Sweep: its button opens the Export tab on the Sweep figure carrying its notes (text, arrow)', `${fs.kind}, ${fs.notes} notes`);
  await page.screenshot({ path: join(OUT, 'v5b-sweep-notes.png') });

  // The session file holds the notes per chart key, and brings them back in a fresh browser.
  const ses = await grab(page, '[data-testid=inl-menu-session-save]');
  const json = JSON.parse(text(ses));
  const nk = json.plots?.notes ?? {};
  const kinds = (pre) => Object.entries(nk).filter(([k]) => k.startsWith(pre)).flatMap(([, l]) => l.map((n) => n.kind)).sort().join(',');
  ok(kinds('inl:') === 'arrow,marker,textbox' && kinds('dnl:') === 'arrow,marker,textbox' && kinds('sweep:') === 'arrow,textbox' && json.edit.plots === undefined,
    'session file: plots.notes holds each chart\'s notes (INL and DNL three kinds, the Sweep text and arrow)', `inl ${kinds('inl:')} | dnl ${kinds('dnl:')} | sweep ${kinds('sweep:')}`);
  const link = await page.evaluate(() => location.hash);
  ok(!/notes|edited/i.test(decodeURIComponent(link)), 'the page link carries no notes');
  ok(o.rec.errors.length === 0, 'annotate: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();

  const b = await openPage(browser, base);
  await example(h, b.page);
  await b.page.setInputFiles('[data-testid=inl-session-input]', { name: ses.name, mimeType: 'application/json', buffer: ses.bytes });
  await idle(b.page);
  await chartTab(b.page, 'inl');
  const back = await untilNotes(b.page, CHART, (N) => ofKind(N, 'textbox').length === 1 && ofKind(N, 'arrow').length === 1 && ofKind(N, 'marker').length === 1 && N.notes.some((n) => n.text === 'INL edited'), 15000);
  await chartTab(b.page, 'sweep');
  const sback = await untilNotes(b.page, SWEEP, (N) => N.notes.some((n) => n.text === 'Sweep edited'), 15000);
  ok(!!back && !!sback, 'session file opened in a fresh browser: the INL and Sweep notes are back');
  await undo(b.page);
  await chartTab(b.page, 'inl');
  const gone = await untilNotes(b.page, CHART, (N) => count(N) === 0, 8000);
  ok(!!gone, 'session file: one undo takes its notes back out');
  // An orphan: a marker whose code is gone is named, not drawn, and can be deleted.
  const orphan = { ...JSON.parse(text(ses)) };
  const ik = Object.keys(orphan.plots.notes).find((k) => k.startsWith('inl:'));
  orphan.plots.notes[ik] = [{ id: 'n9', kind: 'marker', subplot: 'main', trace: 'inl', code: 999999, color: '' }];
  await b.page.setInputFiles('[data-testid=inl-session-input]', { name: 'orphan.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(orphan)) });
  await idle(b.page);
  await chartTab(b.page, 'inl');
  const line = await b.page.locator('[data-testid=inl-ann-orphans]').waitFor({ timeout: 10000 }).then(() => true, () => false);
  const og = await notesOf(b.page, CHART);
  if (line) await b.page.click('[data-testid=inl-ann-orphans-delete]');
  const cleared = await b.page.locator('[data-testid=inl-ann-orphans]').waitFor({ state: 'detached', timeout: 5000 }).then(() => true, () => false);
  ok(line && !!og && og.N.orphans.includes('n9') && count(og.N) === 0 && cleared, 'a marker whose code is gone is drawn nowhere, named under the chart, and its Delete removes it');
  ok(b.rec.errors.length === 0, 'annotate (session): no page error', b.rec.errors.slice(0, 3).join(' '));
  await b.context.close();
  // K14: rich text, several lines, the keyboard, notes on the More ▾ and ADC charts (ui-k14.mjs).
  await areaAnnotateK14(browser, base, flags, h);
}
