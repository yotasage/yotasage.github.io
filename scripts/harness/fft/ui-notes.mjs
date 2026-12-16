// Area `notes` of `npm run ui` (U8d-2a, docs/fft/notes-U8d-2a.md, D43): the notes on the plot, placed with the Text and
// Arrow tools and moved, edited and deleted on the plot. On the start example's spectrum, with the plot's `data-notes`
// ("id|kind|tipX|tipY|tailX|tailY|boxX|boxY|boxW|boxH;…", canvas px; written by the lazy notes part):
// - Text: a click places "Note" and opens the plotter's inline editor (data-kind annotation); typing and Enter are one
//   undo entry "Add note" (Undo and Redo); a new note left empty leaves none; Shift+Enter keeps a second line;
// - Arrow (key A): a drag draws from the tip (the press) to the tail (the release) within 1 px, one entry "Add arrow";
// - Pointer: a drag of a note's body, an arrow's tip and its tail each moves only that part, one entry each; Escape
//   mid-drag leaves none; a click on a note selects it (its dashed box) and pins no marker; Delete removes it (one
//   entry); a double click on a note edits it ("Edit note"), elsewhere it still fits;
// - the unit rule: a spectrum note hides in another Y unit and comes back in its own;
// - a reload keeps the notes, the settings link holds none; a hostile session (100 notes, `__proto__`, NaN, a 200 000
//   character text) loads with its problems named and no page error;
// - the SVG, TikZ and matplotlib exports of a note `"""\ </svg> $x$` are escaped (the SVG parses, the TikZ line has
//   `\$x\$` and no < or >, the Python literal reads back with its dollars escaped);
// - `?fftSlowParts=600`: "Loading the notes" shows after 150 ms (not before) and the part works once it is here; the
//   part's chunk is not among the first load's scripts.
// U8d-2b: the Markers tab's Notes list on a session with four notes (two shown, one kept for another unit, one on the
// Time view): every note listed, this tab's first and the other tab's under its name; the hidden line counts the one
// kept for another unit and its switch shows it; a rename is one entry "Edit note" (undo, redo), Escape puts the text
// back with none; Tab reaches a row's Delete and Enter deletes (one entry); a row's Show switches the plot to its tab;
// Delete all is one entry "Delete all notes" and its undo brings every note back. The list's chunk is off the first load.
// U8d-3: a note's style (./ui-notestyle.mjs).
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { ROUTE, check, closeArea, guard, idle, openArea, pick, plot, stored, waitFor } from './ui-lib.mjs';
import { dockTab, download, pins, undoTitle } from './ui-markers.mjs';
import { runNoteStyle } from './ui-notestyle.mjs';

const A = 'notes';
const VIEW = { width: 1440, height: 900 };
const CANVAS = '[data-testid=fft-plot] canvas';
const SESSION = 'ys.fft.session.v1';
const HOSTILE = '"""\\ </svg> $x$';
const CLIP = [() => {
  window.__copied = '';
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copied = t; } } });
}, null];

/** The notes on the plot (canvas px) by id, the selected one, the canvas's page box and the plot area. */
export const notes = (page) => page.evaluate((sel) => {
  const d = document.querySelector('[data-testid=fft-plot]');
  const b = document.querySelector(sel)?.getBoundingClientRect();
  const at = {};
  for (const s of (d?.dataset.notes ?? '').split(';').filter(Boolean)) {
    const [id, kind, tx, ty, ux, uy, bx, by, bw, bh] = s.split('|');
    const n = (v) => (v === '' ? null : Number(v));
    at[id] = { kind, tip: { x: n(tx), y: n(ty) }, tail: ux === '' ? null : { x: n(ux), y: n(uy) }, box: bx === '' ? null : { x: n(bx), y: n(by), w: n(bw), h: n(bh) } };
  }
  return { at, part: d ? 'notes' in d.dataset : false, sel: d?.dataset.noteSel ?? '', box: b ? { x: b.left, y: b.top } : { x: 0, y: 0 }, area: (d?.dataset.area ?? '').split(',').map(Number) };
}, CANVAS);
const until = async (page, pred, ms = 5000) => (await waitFor(page, async () => { const n = await notes(page); return pred(n) ? n : null; }, ms)) || (await notes(page));
const ids = (n) => Object.keys(n.at);
const pg = (n, p) => ({ x: n.box.x + p.x, y: n.box.y + p.y });
const mid = (n, id) => { const b = n.at[id].box; return pg(n, { x: b.x + b.w / 2, y: b.y + b.h / 2 }); };
/** A point of the plot area at fractions (`fx`, `fy`), in page px. */
const at = (n, fx, fy) => ({ x: n.box.x + n.area[0] + n.area[2] * fx, y: n.box.y + n.area[1] + n.area[3] * fy });
const near = (a, b, px = 1) => !!a && !!b && Math.abs(a.x - b.x) <= px && Math.abs(a.y - b.y) <= px;
const fmt = (p) => (p ? `(${p.x.toFixed(1)}, ${p.y.toFixed(1)})` : 'none');
const editor = (page) => page.evaluate(() => {
  const e = document.querySelector('[data-testid=plotter-item-editor]');
  return e ? { kind: e.dataset.kind, item: e.dataset.item, value: e.value } : null;
});
const flushSave = (page) => page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
const storedNotes = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}')?.doc?.notes ?? null, SESSION);

async function drag(page, from, to, { escape = false, steps = 8 } = {}) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps });
  await page.mouse.move(to.x, to.y, { steps });
  if (escape) await page.keyboard.press('Escape');
  await page.mouse.up();
}

/** Text: a click at `p` (page px), the editor's text replaced by `text` (lines by Shift+Enter), Enter. */
async function textNote(page, p, text) {
  await page.locator('[data-testid=fft-tool-text]').click();
  await page.mouse.click(p.x, p.y);
  const ed = await waitFor(page, () => editor(page), 4000);
  if (!ed) return null;
  await page.keyboard.press('Control+A');
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (i) await page.keyboard.press('Shift+Enter');
    if (lines[i]) await page.keyboard.type(lines[i]);
    else if (!text) await page.keyboard.press('Backspace');
  }
  await page.keyboard.press('Enter');
  await waitFor(page, async () => !(await editor(page)), 3000);
  return ed;
}

async function mouse(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW, init: [stored('site.theme', 'light'), CLIP], downloads: true });
  let saved = null;
  try {
    await page.waitForTimeout(300);
    const t0 = await undoTitle(page);
    let n = await until(page, (x) => x.area.length === 4 && x.area[2] > 0);

    // Text: place, type, Enter.
    const p1 = at(n, 0.3, 0.3);
    const ed = await textNote(page, p1, 'Hello');
    n = await until(page, (x) => ids(x).length === 1);
    const [id1] = ids(n);
    const t1 = await undoTitle(page);
    check(A, 'text: a click with Text opens the plotter\'s inline editor on "Note" (data-kind annotation)', ed?.kind === 'annotation' && ed.value === 'Note', JSON.stringify(ed));
    check(A, 'text: typing and Enter place one note at the click, one undo entry "Add note"',
      !!id1 && near(pg(n, n.at[id1].tip), p1, 1.5) && t1 === 'Undo Add note', `${ids(n).join(', ') || 'none'} tip ${fmt(id1 && pg(n, n.at[id1].tip))} vs ${fmt(p1)}; undo "${t1}"`);
    await page.keyboard.press('Control+Z');
    const u = await until(page, (x) => ids(x).length === 0);
    const tu = await undoTitle(page);
    await page.keyboard.press('Control+Y');
    n = await until(page, (x) => ids(x).length === 1);
    check(A, 'text: Undo takes the note away in one step (placing and typing together), Redo brings it back', ids(u).length === 0 && tu === t0 && ids(n).length === 1, `after undo ${ids(u).length} notes, undo "${tu}" (was "${t0}"); after redo ${ids(n).length}`);

    // An empty new note leaves no entry; Shift+Enter keeps a second line.
    await textNote(page, at(n, 0.55, 0.3), '');
    await page.waitForTimeout(200);
    const e0 = await notes(page);
    check(A, 'text: a new note left empty leaves no note and no undo entry', ids(e0).length === 1 && (await undoTitle(page)) === t1, `${ids(e0).length} notes; undo "${await undoTitle(page)}"`);
    await textNote(page, at(n, 0.55, 0.3), 'one\ntwo');
    n = await until(page, (x) => ids(x).length === 2);
    await flushSave(page);
    const two = ((await storedNotes(page)) ?? []).find((x) => x.text.includes('one'));
    check(A, 'text: Shift+Enter in the editor is a second line (the note keeps "one\\ntwo")', two?.text === 'one\ntwo', JSON.stringify(two?.text));
    const id2 = two?.id;

    // Arrow (key A): tip at the press, tail at the release.
    await page.locator(CANVAS).focus();
    await page.keyboard.press('a');
    const tool = (await plot(page))?.tool;
    const pa = at(n, 0.4, 0.7);
    const qa = { x: pa.x + 90, y: pa.y - 60 };
    await drag(page, pa, qa);
    const ea = await waitFor(page, () => editor(page), 4000);
    await page.keyboard.press('Enter');
    n = await until(page, (x) => Object.values(x.at).some((v) => v.kind === 'arrow'));
    const ida = Object.keys(n.at).find((k) => n.at[k].kind === 'arrow');
    const arrow = ida ? n.at[ida] : null;
    check(A, 'arrow: key A picks Arrow; a drag draws the tip at the press and the tail at the release within 1 px, the editor opens on its label, one entry "Add arrow"',
      tool === 'arrow' && near(arrow && pg(n, arrow.tip), pa) && near(arrow?.tail && pg(n, arrow.tail), qa) && ea?.kind === 'annotation' && (await undoTitle(page)) === 'Undo Add arrow',
      `tool ${tool}; tip ${fmt(arrow && pg(n, arrow.tip))} vs ${fmt(pa)}, tail ${fmt(arrow?.tail && pg(n, arrow.tail))} vs ${fmt(qa)}; editor ${JSON.stringify(ea)}; undo "${await undoTitle(page)}"`);
    await page.keyboard.press('Escape');
    check(A, 'arrow: Escape goes back to Pointer', (await plot(page))?.tool === 'pointer', (await plot(page))?.tool);

    // Pointer: a click on a note selects it and pins nothing; the body, tip and tail drags.
    const before = await pins(page);
    const c1 = mid(n, id1);
    await page.mouse.click(c1.x, c1.y);
    const s1 = await until(page, (x) => x.sel === id1, 2000);
    const after = await pins(page);
    check(A, 'pointer: a click on a note selects it (its dashed box) and neither pins nor selects a marker', s1.sel === id1 && after.list.length === before.list.length && after.selected === before.selected,
      `selected "${s1.sel}", box ${await page.locator('[data-testid=fft-note-sel]').count()}; pins ${before.list.length} → ${after.list.length}`);
    const tb = await undoTitle(page);
    const b0 = n.at[id1].tip;
    await drag(page, c1, { x: c1.x + 50, y: c1.y + 30 });
    n = await until(page, (x) => x.at[id1] && !near(x.at[id1].tip, b0, 0.5));
    const db = { x: n.at[id1].tip.x - b0.x, y: n.at[id1].tip.y - b0.y };
    check(A, 'pointer: a drag of a note\'s body by (50, 30) moves it there within 1 px, one entry "Move note"',
      near(db, { x: 50, y: 30 }) && (await undoTitle(page)) === 'Undo Move note', `moved by ${fmt(db)}; undo "${await undoTitle(page)}" (was "${tb}")`);
    const tip0 = n.at[ida].tip;
    const tail0 = n.at[ida].tail;
    await drag(page, pg(n, tip0), pg(n, { x: tip0.x - 30, y: tip0.y + 20 }));
    n = await until(page, (x) => !near(x.at[ida].tip, tip0, 0.5));
    check(A, 'pointer: a drag of an arrow\'s tip moves only the tip, one entry "Move arrow"',
      near(n.at[ida].tip, { x: tip0.x - 30, y: tip0.y + 20 }) && near(n.at[ida].tail, tail0, 0.5) && (await undoTitle(page)) === 'Undo Move arrow',
      `tip ${fmt(n.at[ida].tip)}, tail ${fmt(n.at[ida].tail)} (was ${fmt(tail0)}); undo "${await undoTitle(page)}"`);
    const tip1 = n.at[ida].tip;
    await drag(page, pg(n, tail0), pg(n, { x: tail0.x + 25, y: tail0.y + 15 }));
    n = await until(page, (x) => !near(x.at[ida].tail, tail0, 0.5));
    check(A, 'pointer: a drag of an arrow\'s tail moves only the tail, one entry "Move arrow"',
      near(n.at[ida].tail, { x: tail0.x + 25, y: tail0.y + 15 }) && near(n.at[ida].tip, tip1, 0.5) && (await undoTitle(page)) === 'Undo Move arrow',
      `tail ${fmt(n.at[ida].tail)}, tip ${fmt(n.at[ida].tip)}`);
    await page.keyboard.press('Control+Z');
    const un = await until(page, (x) => near(x.at[ida].tail, tail0, 0.5));
    check(A, 'pointer: Undo puts the tail back in one step', near(un.at[ida].tail, tail0, 0.5) && near(un.at[ida].tip, tip1, 0.5), `tail ${fmt(un.at[ida].tail)}`);
    await page.keyboard.press('Control+Y');
    n = await until(page, (x) => !near(x.at[ida].tail, tail0, 0.5));
    const te = await undoTitle(page);
    const c2 = mid(n, id1);
    const b1 = n.at[id1].tip;
    await drag(page, c2, { x: c2.x - 70, y: c2.y + 40 }, { escape: true });
    await page.waitForTimeout(300);
    n = await notes(page);
    check(A, 'pointer: Escape during a note\'s drag puts it back and leaves no entry', near(n.at[id1].tip, b1, 0.5) && (await undoTitle(page)) === te, `tip ${fmt(n.at[id1].tip)} vs ${fmt(b1)}; undo "${await undoTitle(page)}"`);

    // Double click: on a note it edits it; elsewhere it still fits.
    const c3 = mid(n, id1);
    await page.mouse.dblclick(c3.x, c3.y);
    const ed2 = await waitFor(page, () => editor(page), 3000);
    await page.keyboard.press('End');
    await page.keyboard.type('!');
    await page.keyboard.press('Enter');
    await waitFor(page, async () => !(await editor(page)), 3000);
    await flushSave(page);
    const edited = ((await storedNotes(page)) ?? []).find((x) => x.id === id1);
    check(A, 'pointer: a double click on a note opens its editor; Enter keeps the edit as one entry "Edit note"',
      ed2?.item === id1 && ed2.value === 'Hello' && edited?.text === 'Hello!' && (await undoTitle(page)) === 'Undo Edit note', `editor ${JSON.stringify(ed2)}; text ${JSON.stringify(edited?.text)}; undo "${await undoTitle(page)}"`);
    await page.locator(CANVAS).focus();
    await page.keyboard.press('t');
    await waitFor(page, async () => (await plot(page))?.zoomed === '1', 3000);
    const z1 = (await plot(page))?.zoomed;
    const free = at(n, 0.85, 0.1);
    await page.mouse.dblclick(free.x, free.y);
    await waitFor(page, async () => (await plot(page))?.zoomed === '0', 3000);
    check(A, 'pointer: a double click beside the notes still fits', z1 === '1' && (await plot(page))?.zoomed === '0' && !(await editor(page)), `zoomed ${z1} → ${(await plot(page))?.zoomed}`);
    n = await until(page, (x) => !!x.at[id2]);

    // Delete removes the selected note.
    const c4 = mid(n, id2);
    await page.mouse.click(c4.x, c4.y);
    await until(page, (x) => x.sel === id2, 2000);
    await page.keyboard.press('Delete');
    n = await until(page, (x) => !x.at[id2]);
    check(A, 'pointer: Delete removes the selected note, one entry "Delete note"', !n.at[id2] && (await undoTitle(page)) === 'Undo Delete note', `${ids(n).join(', ')}; undo "${await undoTitle(page)}"`);
    await page.keyboard.press('Control+Z');
    n = await until(page, (x) => !!x.at[id2]);

    // The unit rule.
    const unit0 = await page.locator('[data-testid=fft-y-unit]').getAttribute('data-value');
    const other = unit0 === 'dBV' ? 'dBFS' : 'dBV';
    await pick(page, 'fft-y-unit', other);
    const hid = await until(page, (x) => ids(x).length === 0);
    await pick(page, 'fft-y-unit', unit0);
    const back = await until(page, (x) => ids(x).length === 3);
    check(A, `unit rule: the spectrum's notes hide in ${other} and come back in ${unit0}`, ids(hid).length === 0 && ids(back).length === 3, `${ids(hid).length} in ${other}, ${ids(back).length} in ${unit0}`);

    // The escaped exports.
    await textNote(page, at(n, 0.2, 0.55), HOSTILE);
    await until(page, (x) => ids(x).length === 4);
    await guard(A, 'export: the hostile note escaped in SVG, TikZ and matplotlib', async () => {
      const svg = (await download(page, 'SVG')).bytes.toString('utf8');
      const parsed = await page.evaluate((s) => new DOMParser().parseFromString(s, 'image/svg+xml').getElementsByTagName('parsererror').length === 0, svg);
      check(A, 'export: the SVG with the note `"""\\ </svg> $x$` parses, its </svg> escaped', parsed && svg.split('</svg>').length === 2 && svg.includes('&lt;/svg&gt;'), `parses ${parsed}, ${svg.split('</svg>').length - 1} </svg>`);
      const tex = (await download(page, 'TikZ (.tex)')).bytes.toString('utf8');
      const line = tex.split('\n').find((l) => l.includes('textbackslash')) ?? '';
      check(A, 'export: the TikZ node escapes the backslash, the dollars and < >', line.includes('\\$x\\$') && !/(^|[^\\])\$x/.test(line) && !/[<>]/.test(line), line.slice(0, 160));
      const zip = unzipSync(new Uint8Array((await download(page, 'Matplotlib (.zip)')).bytes));
      const py = strFromU8(zip[Object.keys(zip).find((k) => k.endsWith('.py'))]);
      const dir = mkdtempSync(join(tmpdir(), 'fft-notes-'));
      writeFileSync(join(dir, 'fig.py'), py);
      const r = spawnSync('python', ['-I', '-c', 'import ast,json,sys\nt=ast.parse(open(sys.argv[1],encoding="utf-8").read())\nprint(json.dumps([n.value for n in ast.walk(t) if isinstance(n,ast.Constant) and isinstance(n.value,str) and "svg" in n.value]))', join(dir, 'fig.py')], { encoding: 'utf8' });
      const lits = r.status === 0 ? JSON.parse(r.stdout) : [];
      check(A, 'export: the matplotlib script parses and its literal reads back as the text with the dollars escaped', lits.includes('"""\\ </svg> \\$x\\$'), r.status === 0 ? JSON.stringify(lits) : `python: ${r.stderr || r.error}`);
    });

    // A reload keeps the notes; the link holds none.
    await page.getByRole('button', { name: 'Copy settings link' }).first().click();
    const link = await waitFor(page, () => page.evaluate(() => window.__copied || null), 4000);
    let linkDoc = null;
    try { linkDoc = JSON.parse(Buffer.from(String(link).split('#s=')[1] ?? '', 'base64url').toString('utf8')); } catch { /* reported below */ }
    const lj = JSON.stringify(linkDoc ?? {});
    check(A, 'link: the settings link holds no notes', !!linkDoc && !lj.includes('"notes"') && !lj.includes('Hello'), linkDoc ? Object.keys(linkDoc).join(', ') : `no link (${String(link).slice(0, 60)})`);
    await flushSave(page);
    saved = await page.evaluate((k) => localStorage.getItem(k), SESSION);
    await page.reload({ waitUntil: 'load' });
    await idle(page, 30_000);
    const r = await until(page, (x) => ids(x).length === 4, 15_000);
    // Where in the plot area (fractions: a note above the plot may change the canvas's size after the reload).
    const frac = (x, id) => (x.at[id] ? { x: (x.at[id].tip.x - x.area[0]) / x.area[2], y: (x.at[id].tip.y - x.area[1]) / x.area[3] } : null);
    const f0 = frac(n, id1);
    const f1 = frac(r, id1);
    check(A, 'reload: the four notes come back where they were (the part loads for a document with notes)', ids(r).length === 4 && near(f0, f1, 0.005), `${ids(r).join(', ')}; ${id1} at ${JSON.stringify(f1)} of the plot (was ${JSON.stringify(f0)})`);
  } finally {
    await closeArea(A, context, page);
  }
  return saved;
}

async function hostile(browser, base, saved) {
  if (!saved) return check(A, 'session: a hostile session\'s notes are dropped and named', false, 'no session was saved by the first flow');
  const rec = JSON.parse(saved);
  const good = rec.doc.notes.find((x) => x.kind === 'textbox');
  const list = Array.from({ length: 100 }, (_, i) => ({ ...good, id: `n${i + 1}`, text: `ok ${i}` }));
  list[3] = { ...good, id: 'n4', x: null };
  list[5] = { ...good, id: 'n6', text: 'x'.repeat(200_000) };
  list[7] = { ...good, id: 'n8', kind: 'circle' };
  rec.doc.notes = list;
  // `__proto__` as a note and as a key, written into the text (JSON.stringify would drop it).
  const text = JSON.stringify(rec).replace('"notes":[', '"notes":[{"__proto__":{"polluted":1},"id":"n999","kind":"textbox"},');
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW, init: [stored(SESSION, text)] });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  try {
    const n = await until(page, (x) => ids(x).length > 0, 30_000);
    const note = await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=fft-session-note]')?.textContent || null), 8000);
    const polluted = await page.evaluate(() => ({}).polluted !== undefined);
    // The session as stored is the hostile one until the next change; the problems and the shown notes say what was kept.
    const named = ['notes.0', 'notes.4', 'notes.6.text', 'notes.8', 'notes.…'].every((k) => (note ?? '').includes(k));
    check(A, 'session: a hostile session (100 notes, __proto__, NaN, a bad kind, 200 000 characters) loads with each problem named (the __proto__ one, NaN, the cut text, the bad kind, the ones past 64), 64 shown',
      named && ids(n).length === 64 && !n.at.n4 && !n.at.n8 && !n.at.n999 && !!n.at.n6 && !polluted && errors.length === 0,
      `${ids(n).length} shown; note "${(note ?? '').slice(0, 140)}"; errors ${errors.join('; ') || 'none'}`);
  } finally {
    await closeArea(A, context, page);
  }
}

async function slowPart(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW, route: `${ROUTE}?fftSlowParts=600` });
  try {
    await idle(page, 30_000);
    await page.waitForTimeout(500);
    const before = await notes(page);
    // The first load's scripts carry none of the part (its own test id).
    const first = await page.evaluate(async () => {
      const srcs = [...document.querySelectorAll('script[src]')].map((s) => s.getAttribute('src')).filter((s) => s.includes('/_next/static/'));
      const texts = await Promise.all(srcs.map((s) => fetch(s).then((r) => r.text())));
      // U8d-2b: the Notes list comes with the Markers table, which is fetched at idle whatever ?fftSlowParts says: it is
      // looked for in the served document's own scripts (the first load).
      const html = await fetch(location.href).then((r) => r.text());
      const own = [...new Set(html.match(/\/_next\/static\/[^"']+\.js/g) ?? [])];
      const ownTexts = await Promise.all(own.map((s) => fetch(s).then((r) => r.text())));
      return { n: srcs.length, hit: texts.filter((t) => t.includes('fft-note-sel')).length + ownTexts.filter((t) => t.includes('fft-notes-remove-all')).length, own: own.length };
    });
    check(A, 'B-JS: the notes part and the Notes list are not among the first load\'s scripts (and not loaded at idle under ?fftSlowParts)', first.n > 0 && first.own > 0 && first.hit === 0 && !before.part, `${first.n} scripts (${first.own} in the document), ${first.hit} with the part or the list; part here ${before.part}`);
    const t0 = Date.now();
    await page.locator('[data-testid=fft-tool-text]').click();
    const wait = () => page.evaluate(() => {
      const w = [...document.querySelectorAll('[data-testid=fft-wait]')].find((e) => e.dataset.kind === 'notes');
      return w ? { shown: w.dataset.shown === 'true', text: w.textContent ?? '' } : null;
    });
    await page.waitForTimeout(60);
    const early = await wait();
    const shown = await waitFor(page, async () => { const w = await wait(); return w?.shown ? { ...w, ms: Date.now() - t0 } : null; }, 3000, 20);
    const gone = await waitFor(page, async () => ((await wait()) ? null : true), 5000);
    const n = await until(page, (x) => x.part, 3000);
    check(A, 'wait: with ?fftSlowParts=600 a Text press shows "Loading the notes" after 150 ms and nothing before, gone when the part is here',
      !early?.shown && !!shown && shown.ms >= 150 && /Loading the notes/.test(shown.text) && !!gone && n.part, `at 60 ms ${JSON.stringify(early)}; shown ${JSON.stringify(shown)}; gone ${!!gone}; part ${n.part}`);
    const p = at(n, 0.35, 0.35);
    await page.mouse.click(p.x, p.y);
    const ed = await waitFor(page, () => editor(page), 3000);
    check(A, 'wait: once the part is here a Text click places a note and opens its editor', ed?.value === 'Note', JSON.stringify(ed));
  } finally {
    await closeArea(A, context, page);
  }
}

/** In the page: the Notes list's rows, groups, hidden line and the plot's tab. */
const listState = (page) => page.evaluate(() => {
  const l = document.querySelector('[data-testid=fft-notes-list]');
  if (!l) return null;
  const rows = [...l.querySelectorAll('[data-testid=fft-note-row]')].map((r) => ({ id: r.dataset.id, tab: r.dataset.tab, shown: r.dataset.shown, text: r.querySelector('textarea')?.value ?? null }));
  const h = l.querySelector('[data-testid=fft-notes-hidden]');
  return {
    rows, ids: rows.map((r) => r.id).join(','), groups: [...l.querySelectorAll('[data-testid=fft-notes-group]')].map((g) => `${g.dataset.tab}:${g.querySelector('h4')?.textContent ?? ''}`),
    hidden: h ? { n: Number(h.dataset.count), text: h.textContent } : null, empty: !!l.querySelector('[data-testid=fft-notes-empty]'),
    tab: document.querySelector('[data-testid=fft-plot]')?.dataset.tab ?? '', plotNotes: (document.querySelector('[data-testid=fft-plot]')?.dataset.notes ?? '').split(';').filter(Boolean).map((x) => x.split('|')[0]).join(','),
  };
});

async function list(browser, base, saved) {
  if (!saved) return check(A, 'list: the Notes list', false, 'no session was saved by the first flow');
  const rec = JSON.parse(saved);
  const box = rec.doc.notes.find((x) => x.kind === 'textbox');
  const arrow = rec.doc.notes.find((x) => x.kind === 'arrow');
  const other = box.unit === 'dBV' ? 'dBFS' : 'dBV';
  const time = { ...box, id: 'n4', tab: 'time', text: 'Delta' };
  delete time.unit;
  delete time.scale;
  rec.doc.notes = [{ ...box, id: 'n1', text: 'Alpha' }, { ...arrow, id: 'n2', text: 'Beta' }, { ...box, id: 'n3', unit: other, scale: 'tone', text: 'Gamma' }, time];
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW, init: [stored(SESSION, JSON.stringify(rec))] });
  const state = async (pred, ms = 5000) => (await waitFor(page, async () => { const s = await listState(page); return s && pred(s) ? s : null; }, ms)) || (await listState(page));
  try {
    await dockTab(page, 'markers');
    // The table and the list are lazy chunks: waited for up to 8 s.
    let s = await state((x) => x.rows.length === 4, 8000);
    check(A, 'list: the Markers tab lists every note, this tab\'s first (Spectrum: two shown, one kept for another unit) and the Time view\'s under its name',
      s?.ids === 'n1,n2,n3,n4' && s.groups.join(' ') === 'spectrum:Spectrum time:Time domain' && s.rows.map((r) => r.shown).join('') === '1100' && s.rows[0].text === 'Alpha',
      s ? `${s.ids}; groups ${s.groups.join(' ')}; shown ${s.rows.map((r) => r.shown).join('')}` : 'no list');

    // The unit rule's line and its switch.
    const h0 = s?.hidden;
    await page.locator('[data-testid=fft-notes-hidden-show]').first().click();
    s = await state((x) => x.plotNotes.split(',').includes('n3'));
    const h1 = s?.hidden;
    await page.locator('[data-testid=fft-notes-hidden-show]').first().click();
    s = await state((x) => x.plotNotes.split(',').includes('n1'));
    check(A, `list: the line under the list counts the note kept for ${other} ("1 note … hidden"), its switch shows it in ${other} (then the other two are counted), and back`,
      h0?.n === 1 && /1 note on this tab is kept for another unit/.test(h0.text) && h1?.n === 2 && s?.plotNotes === 'n1,n2' && s.hidden?.n === 1,
      `before ${JSON.stringify(h0)}; switched ${JSON.stringify(h1)}; back: plot ${s?.plotNotes}, line ${s?.hidden?.n}`);

    // Rename: one entry, undo and redo; Escape puts the text back with none.
    const field = (id) => page.locator(`[data-testid=fft-note-text-${id}]`);
    await field('n1').click();
    await page.keyboard.press('Control+A');
    await page.keyboard.type('Renamed');
    await page.keyboard.press('Enter');
    s = await state((x) => x.rows[0]?.text === 'Renamed');
    const t1 = await undoTitle(page);
    await page.keyboard.press('Control+Z');
    const su = await state((x) => x.rows[0]?.text === 'Alpha');
    await page.keyboard.press('Control+Y');
    const sr = await state((x) => x.rows[0]?.text === 'Renamed');
    check(A, 'list: a note renamed in its field (Enter keeps it) is one undo entry "Edit note"; Undo puts "Alpha" back and Redo "Renamed"',
      t1 === 'Undo Edit note' && su?.rows[0].text === 'Alpha' && sr?.rows[0].text === 'Renamed', `undo "${t1}"; after undo ${su?.rows[0]?.text}; after redo ${sr?.rows[0]?.text}`);
    await field('n2').click();
    await page.keyboard.press('Control+A');
    await page.keyboard.type('zzz');
    await page.keyboard.press('Escape');
    await page.locator('[data-testid=fft-notes-list] h3').click();
    s = await state((x) => x.rows[1]?.text === 'Beta', 1500);
    const t2 = await undoTitle(page);
    check(A, 'list: Escape in a field puts its text back and leaves no entry', s?.rows[1]?.text === 'Beta' && t2 === t1, `n2 "${s?.rows[1]?.text}"; undo "${t2}"`);

    // Keyboard: Tab from a field reaches its row's Style (U8d-3), then its Delete; Enter deletes (one entry).
    await field('n2').focus();
    await page.keyboard.press('Tab');
    const styleStop = await page.evaluate(() => document.activeElement?.dataset?.testid ?? '');
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => document.activeElement?.dataset?.testid ?? '');
    await page.keyboard.press('Enter');
    s = await state((x) => x.rows.length === 3);
    const t3 = await undoTitle(page);
    check(A, 'list: from a note\'s field Tab reaches its Style and then its Delete, and Enter there deletes the note: one entry "Delete arrow", gone from the plot',
      styleStop === 'fft-note-style-n2' && focused === 'fft-note-remove-n2' && s?.ids === 'n1,n3,n4' && t3 === 'Undo Delete arrow' && !s.plotNotes.split(',').includes('n2'), `focus ${styleStop} then ${focused}; ${s?.ids}; undo "${t3}"; plot ${s?.plotNotes}`);

    // A row's Show switches the plot to the note's tab.
    await page.locator('[data-testid=fft-note-show-n4]').click();
    s = await state((x) => x.tab === 'time' && x.rows.find((r) => r.id === 'n4')?.shown === '1');
    const onTime = s?.tab === 'time' && s.rows.find((r) => r.id === 'n4')?.shown === '1' && s.groups[0]?.startsWith('time');
    await page.locator('[data-testid=fft-note-show-n1]').click();
    s = await state((x) => x.tab === 'spectrum' && x.rows[0]?.id === 'n1');
    check(A, 'list: a hidden row\'s Show switches the plot to its tab (the Time view\'s note shown, its group first), and back to Spectrum', !!onTime && s?.tab === 'spectrum',
      `time ${!!onTime}; then ${s?.tab} ${s?.groups.join(' ')}`);

    // Delete all: one entry; its undo brings the three back.
    await page.locator('[data-testid=fft-notes-remove-all]').click();
    s = await state((x) => x.rows.length === 0);
    const t4 = await undoTitle(page);
    const gone = s?.rows.length === 0 && s.empty && s.plotNotes === '';
    await page.keyboard.press('Control+Z');
    s = await state((x) => x.rows.length === 3);
    check(A, 'list: Delete all removes every note (the list says how to add one), one entry "Delete all notes"; Undo brings the three back',
      gone && t4 === 'Undo Delete all notes' && s?.ids === 'n1,n3,n4', `gone ${gone}; undo "${t4}"; after undo ${s?.ids}`);
  } finally {
    await closeArea(A, context, page);
  }
}

export async function runNotes(browser, base) {
  const saved = await mouse(browser, base);
  await hostile(browser, base, saved);
  await list(browser, base, saved);
  await runNoteStyle(browser, base, saved);
  await slowPart(browser, base);
}
