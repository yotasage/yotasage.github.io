// Area `keys` of `npm run ui` (X2b-1a, docs/fft/notes-X2b-1a.md): the page's one key router (components/Fft/useFftKeys.ts
// on lib/fft/keys.ts). On the start example's spectrum, with the pointer off the plot: every key moved onto the router
// (V H Z A, T Shift+T B Shift+B R, C Shift+C P N Shift+N, M, Backspace, Mod+Z Mod+Shift+Z Mod+Y, Mod+O) does its effect
// with the focus on the body and on a toolbar button (each round in a fresh context), Backspace deletes as Delete does
// and Mod+Z also works with ⌘ (metaKey). Nothing happens in a text field (and Mod+O opens no file chooser there), in an
// open toolbar menu (plain R and V, the focus on its button and in its panel), in the Coherent setup dialog, with the
// Theory tab shown, or under the meter view (the plot's keys; Mod+Z still undoes there). Delete's order: the selected
// note, then the selected marker, then the active cursor. Space held over the plot still pans and ← → on the focused
// plot still move the active cursor (their parts' own listeners).
// X2b-1b (docs/fft/notes-X2b-1b.md): the new keys in the same rounds: Y fits Y in the zoomed X range (X kept), + and −
// zoom X about its centre as one zoom history entry each (B undoes them), 1–5 pick the five views, 6 turns the meter
// view on and off, Mod+E opens the Export dialog with the focus in it (E1d-1; was the Export menu; E1d-2: plain keys in its
// name field stay there); the new keys do nothing in a text field, with the
// Theory tab shown or (the plot's) under the meter view; every control's aria-keyshortcuts and tooltip equal the key
// table of lib/fft/keys.ts, read here from its source (`SPEC`), with Mod as Control and Ctrl.
// X2b-2 (docs/fft/notes-X2b-2.md): `?` opens the shortcut sheet with the focus inside, its `data-key-id` rows are the
// table's (lib/fft/keys.ts `SPEC` and keySheet.ts `LISTED`, from their sources), each with its words (EN and NB, from
// lib/ui/i18n/fftKeys*.ts) and keys; Escape gives the focus back to where it was, the toolbar's button opens it and its
// close button gives the focus back to the button; at 390 px nothing of it is outside the screen. Ctrl+K lists the
// FFT's group with every row of the table the palette lists, each with its words and keys, and Fit, view 3 and Undo
// run from it do what their keys do.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './lib.mjs';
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
    ylim: p.ylim ?? '', tab: p.tab ?? '', exp: !!document.querySelector('[data-testid=fft-export-dialog]'),
    inExp: !!document.activeElement?.closest('[data-testid=fft-export-dialog]'),
  };
});
/** The parts of the state a key could change (compared as one string). */
const sig = (s) => [s.tool, s.xlim, s.ylim, s.zoomed, s.a, s.b, s.pins, s.notes, s.undo, s.tab, s.meter ? 'meter' : '', s.exp ? 'export' : ''].join(' | ');
const until = async (page, pred, ms = 4000) => (await waitFor(page, async () => { const s = await st(page); return pred(s) ? s : null; }, ms)) || (await st(page));
const blur = (page) => page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));
const chooser = (page, ms) => page.waitForEvent('filechooser', { timeout: ms }).then(() => true, () => false);

/** An X range "lo,hi" as its width and centre. */
const span = (x) => { const [a, b] = x.split(',').map(Number); return { w: b - a, c: (a + b) / 2 }; };
/** X narrower (`shrink`) or wider than before about the same centre (+ and −). */
const about = (s, p, shrink) => { const a = span(s.xlim), b = span(p.xlim); return (shrink ? a.w < b.w * 0.95 : a.w > b.w * 1.05) && Math.abs(a.c - b.c) <= 1e-6 * b.w; };
/** A zoom's history entry is made when the steps pause (250 ms), as a wheel run's. */
const PAUSE = 450;

/** The rows of the round: the key pressed, the change it must make (`s` now, `p` before) and a pause after it (ms). */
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
  // X2b-1b: Y in the tone's zoomed X range, + and − about the centre, B back through both, the views, the meter view.
  ['t', (s) => s.zoomed === '1'], ['y', (s, p) => s.xlim === p.xlim && s.ylim !== p.ylim && s.ylim !== ''],
  ['+', (s, p) => about(s, p, true), PAUSE], ['-', (s, p) => about(s, p, false), PAUSE],
  ['b', (s, p) => about(s, p, true)], ['b', (s, p) => about(s, p, false)],
  ['2', (s) => s.tab === 'time'], ['3', (s) => s.tab === 'harmonics'], ['4', (s) => s.tab === 'window'], ['5', (s) => s.tab === 'intnoise'],
  ['1', (s) => s.tab === 'spectrum'], ['6', (s) => s.meter], ['6', (s) => !s.meter],
  ['Control+e', (s) => s.exp && s.inExp],
];

/** Every row with the focus on `where` (the body, or a toolbar button), in a fresh context; the rows that failed. */
async function round(browser, base, where) {
  const { context, page } = await openArea(browser, base, `${A}-${where}`, { viewport: VIEW, init: [stored('site.theme', 'light')] });
  const bad = [];
  try {
    await page.mouse.move(4, 4);
    const focus = () => (where === 'body' ? blur(page) : page.locator('[data-testid=fft-tool-pointer]').focus());
    for (const [key, ok, pause] of ROWS) {
      await focus();
      const p = await st(page);
      await page.keyboard.press(key);
      const s = await until(page, (x) => ok(x, p));
      if (!ok(s, p)) bad.push(`${key} (${sig(p)} → ${sig(s)})`);
      if (pause) await page.waitForTimeout(pause);
    }
    await page.keyboard.press('Escape');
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
    const typed = await still(page, ['v', 'r', 'c', 'm', 'Delete', 'Control+z', 'y', '+', '-', '2', '6', 'Control+e']);
    const [opened] = await Promise.all([chooser(page, 1500), page.keyboard.press('Control+o')]);
    await page.keyboard.press('Escape');
    await blur(page);
    check(A, 'in a text field the page\'s keys do nothing (V R C M Delete Ctrl+Z, Y + − 2 6 Ctrl+E) and Ctrl+O opens no file chooser', typed.same && !opened, `${typed.detail}; chooser ${opened}`);

    // E1d-2: Ctrl+E puts the focus in the Export dialog; plain keys typed in its name field go into the name and do
    // nothing on the page behind it (the tool, the view, the cursors, the markers, the undo entry, the meter view).
    await page.keyboard.press('Control+e');
    const dlg = await until(page, (x) => x.exp && x.inExp, 30_000);
    const name = page.locator('[data-testid=fft-export-name]');
    await name.focus();
    const before = await name.inputValue();
    const keys = ['v', 'r', 'c', 'm', 'h', 't', 'b', 'y', '+', '-', '2', '6', 'n', 'p'];
    const inName = await still(page, keys);
    const typed2 = await name.inputValue();
    await page.keyboard.press('Escape');
    const shut = await until(page, (x) => !x.exp, 5000);
    check(A, 'Ctrl+E puts the focus in the Export dialog, and plain keys typed in its name field (V R C M H T B Y + − 2 6 N P) go into the name and trigger no page shortcut; Escape closes it',
      dlg.exp && dlg.inExp && inName.same && typed2 === before + keys.join('') && !shut.exp, `open ${dlg.exp}, focus inside ${dlg.inExp}; ${inName.detail}; name "${before}" → "${typed2}"; closed ${!shut.exp}`);
    await blur(page);

    // An open toolbar menu (a disclosure: the focus on its button, then in its panel) keeps plain R and V.
    await openMenu(page, 'fft-show-menu');
    const onBtn = await still(page, ['r', 'v']);
    await page.locator('[data-testid=fft-show-menu-panel]').locator('input, button').first().focus();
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
    const theory = await still(page, ['v', 'r', 'c', 'm', 'Delete', 'Control+z', 'y', '+', '2', '6', 'Control+e']);
    await page.locator('[data-testid=fft-ws-tab-analyzer]').click();
    await waitFor(page, async () => (await page.locator('[data-testid=fft-theory]').count()) === 0, 4000);
    check(A, 'with the Theory tab shown the page\'s keys do nothing (V R C M Delete Ctrl+Z, Y + 2 6 Ctrl+E)', theory.same, theory.detail);

    // The meter view: the plot's keys are off; Ctrl+Z (not a plot key) still undoes, here the meter view itself.
    await page.locator('[data-testid=fft-strip-meter]').click();
    await page.locator('[data-testid=fft-meter]').waitFor();
    const meter = await still(page, ['v', 'r', 'c', 'm', 'Delete', 't', 'y', '+', '-']);
    await page.keyboard.press('Control+z');
    const off = await until(page, (s) => !s.meter);
    check(A, 'under the meter view the plot\'s keys do nothing (V R C M Delete T Y + −); Ctrl+Z still undoes (the meter view goes)', meter.same && !off.meter, `${meter.detail}; meter after Ctrl+Z ${off.meter}`);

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

/** The key table's run rows from lib/fft/keys.ts's source (`SPEC`): id → keys. */
function table() {
  const src = readFileSync(join(ROOT, 'lib', 'fft', 'keys.ts'), 'utf8');
  const spec = /const SPEC =([\s\S]*?);\n/.exec(src)[1].match(/'[^']*'/g).map((q) => q.slice(1, -1)).join('');
  return new Map(spec.split(',').map((r) => { const [head, ...keys] = r.split(' '); return [head.replace(/[!~]/g, ''), keys]; }));
}

/** Each control that names keys, with its row: the tooltip shows them as typed (Mod as Ctrl), aria-keyshortcuts in ARIA's names. */
const TIPS = [
  ['fft-tool-pointer', 'tool.pointer'], ['fft-tool-zoom', 'tool.zoom'], ['fft-tool-pan', 'tool.pan'], ['fft-tool-arrow', 'tool.arrow'],
  ['fft-view-fit', 'view.fit'], ['fft-view-tone', 'view.tone'], ['fft-view-band', 'view.band'], ['fft-view-back', 'view.back'], ['fft-view-forward', 'view.forward'],
  ['fft-plot-tab-spectrum', 'tab.spectrum'], ['fft-plot-tab-time', 'tab.time'], ['fft-plot-tab-harmonics', 'tab.harmonics'], ['fft-plot-tab-window', 'tab.window'],
  ['fft-plot-tab-intnoise', 'tab.intnoise'], ['fft-strip-meter', 'strip.meter'], ['fft-export-open', 'file.export'], ['fft-undo', 'edit.undo'], ['fft-redo', 'edit.redo'],
];

async function tips(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-tips`, { viewport: VIEW, init: [stored('site.theme', 'light')] });
  try {
    const rows = table();
    await page.locator('[data-testid=fft-strip-meter]').waitFor();
    const got = await page.evaluate((ids) => ids.map((id) => {
      const e = document.querySelector(`[data-testid=${id}]`);
      return e ? [e.getAttribute('aria-keyshortcuts'), e.getAttribute('title') ?? ''] : null;
    }), TIPS.map(([id]) => id));
    const bad = [];
    TIPS.forEach(([id, row], i) => {
      const keys = rows.get(row);
      const aria = keys?.map((k) => k.replace('Mod', 'Control')).join(' ');
      const hint = keys?.map((k) => k.replace('Mod', 'Ctrl')).join(' / ');
      const g = got[i];
      // Undo and Redo say the step in their tooltips (as the plotter's); their keys are in aria-keyshortcuts only.
      const tipOk = row.startsWith('edit.') || (g && (g[1].includes(`(${hint})`) || g[1].includes(`(${hint},`)));
      if (!keys || !g || g[0] !== aria || !tipOk) bad.push(`${id}: ${g ? `"${g[0]}", "${g[1]}"` : 'missing'} (table ${aria})`);
    });
    const text = await page.locator('[data-testid=fft-tool-text]').getAttribute('aria-keyshortcuts');
    check(A, `every control's aria-keyshortcuts and tooltip keys equal the key table (${TIPS.length} controls; Text has none)`, bad.length === 0 && text === null, bad.join('; ') || `${TIPS.length} controls`);
  } finally {
    await closeArea(`${A}-tips`, context, page);
  }
}

/** The listed-only rows of lib/fft/keySheet.ts (`LISTED`), from its source: id → keys. */
function listed() {
  const src = readFileSync(join(ROOT, 'lib', 'fft', 'keySheet.ts'), 'utf8');
  return new Map([...src.matchAll(/\{ id: '([^']+)', keys: \[([^\]]*)\]/g)].map((m) => [m[1], m[2].match(/'[^']*'/g).map((q) => q.slice(1, -1))]));
}
/** The key table's words, `fft.keys.<id>` → text, from lib/ui/i18n/fftKeys.ts or fftKeysNb.ts. */
function words(nb) {
  const src = readFileSync(join(ROOT, 'lib', 'ui', 'i18n', nb ? 'fftKeysNb.ts' : 'fftKeys.ts'), 'utf8');
  return new Map([...src.matchAll(/'(fft\.keys\.[^']+)': '((?:[^'\\]|\\.)*)'/g)].map((m) => [m[1], m[2]]));
}
const hintOf = (keys) => keys.map((k) => k.replace('Mod+', 'Ctrl+')).join(' / ');
const SHEET = '[data-testid=fft-key-sheet]';
/** The sheet's rows as drawn: id, words, keys. */
const sheetRows = (page) => page.$$eval(`${SHEET} [data-key-id]`, (rs) => rs.map((r) => [r.dataset.keyId, r.children[0].textContent, r.children[1].textContent]));
const focusIn = (page, sel) => page.evaluate((x) => !!document.activeElement?.closest(x), sel);
const focusTest = (page) => page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName ?? '');

/** The sheet's rows against the table and the words; '' when they agree. */
function rowsBad(got, nb) {
  const want = new Map([...table(), ...listed()]);
  const w = words(nb);
  const bad = [];
  for (const [id, text, keys] of got) {
    if (!want.has(id)) bad.push(`${id} not in the table`);
    else if (keys !== hintOf(want.get(id))) bad.push(`${id} keys "${keys}"`);
    if (text !== w.get(`fft.keys.${id}`)) bad.push(`${id} words "${text}"`);
  }
  for (const id of want.keys()) if (!got.some((r) => r[0] === id)) bad.push(`${id} missing`);
  if (new Set(got.map((r) => r[0])).size !== got.length) bad.push('a row twice');
  return bad.join('; ');
}

async function sheet(browser, base) {
  let name = `${A}-sheet`;
  let { context, page } = await openArea(browser, base, name, { viewport: VIEW, init: [stored('site.theme', 'light')] });
  try {
    await page.locator('[data-testid=fft-strip-meter]').waitFor();
    const btn = page.locator('[data-testid=fft-tool-pointer]');
    await btn.focus();
    await page.keyboard.press('?');
    await page.locator(SHEET).waitFor({ timeout: 10_000 });
    const inside = await focusIn(page, SHEET);
    const got = await sheetRows(page);
    const bad = rowsBad(got, false);
    const groups = await page.$$eval(`${SHEET} h3`, (h) => h.length);
    check(A, `? opens the shortcut sheet with the focus inside; its rows are the key table's, listed-only and mouse rows included, each with its words and keys (${got.length} rows in ${groups} groups)`,
      inside && !bad && groups === 8, bad || `${got.length} rows, focus inside ${inside}`);
    // `?` inside the sheet does nothing more; Escape closes it and the focus is back on the Pointer button.
    await page.keyboard.press('?');
    await page.keyboard.press('Escape');
    await page.locator(SHEET).waitFor({ state: 'detached', timeout: 3000 }).catch(() => {});
    const gone = (await page.locator(SHEET).count()) === 0;
    const back = await focusTest(page);
    // The toolbar's button: its tooltip and aria-keyshortcuts from the table, the close button gives the focus back to it.
    const tb = page.locator('[data-testid=fft-open-shortcuts]');
    const [tip, aria] = [await tb.getAttribute('title'), await tb.getAttribute('aria-keyshortcuts')];
    await tb.click();
    await page.locator(SHEET).waitFor({ timeout: 5000 });
    const inside2 = await focusIn(page, SHEET);
    await page.locator('[data-testid=fft-key-sheet-close]').click();
    await page.locator(SHEET).waitFor({ state: 'detached', timeout: 3000 }).catch(() => {});
    const back2 = await focusTest(page);
    check(A, 'Escape closes the sheet and gives the focus back (the Pointer button); the toolbar\'s Keyboard shortcuts button (tooltip "(?)", aria-keyshortcuts "?") opens it and its close button gives the focus back to the button',
      gone && back === 'fft-tool-pointer' && inside2 && back2 === 'fft-open-shortcuts' && tip === 'Keyboard shortcuts (?)' && aria === '?',
      `closed ${gone}, focus ${back}; button "${tip}" "${aria}", focus inside ${inside2}, then ${back2}`);
    await closeArea(name, context, page);

    // Norwegian: the head and every row's words from fftKeysNb.ts.
    ({ context, page } = await openArea(browser, base, (name = `${A}-sheet-nb`), { viewport: VIEW, init: [stored('site.theme', 'light'), stored('site.lang', 'nb')] }));
    await page.waitForFunction(() => document.documentElement.lang === 'nb');
    await page.locator('[data-testid=fft-strip-meter]').waitFor();
    await blur(page);
    await page.keyboard.press('?');
    await page.locator(SHEET).waitFor({ timeout: 10_000 });
    await page.waitForFunction((s) => document.querySelector(`${s} h2`)?.textContent === 'Hurtigtaster og musebevegelser', SHEET, { timeout: 8000 }).catch(() => {});
    const nbRows = await sheetRows(page);
    const nbBad = rowsBad(nbRows, true);
    const nbHead = await page.locator(`${SHEET} h2`).textContent();
    check(A, `in Norwegian the sheet's head and every row's words are Norwegian (${nbRows.length} rows)`, !nbBad && nbHead === 'Hurtigtaster og musebevegelser', nbBad || nbHead);
    await closeArea(name, context, page);

    // 390 px: the sheet fits the screen; its body scrolls, nothing sticks out sideways; the close button shows.
    ({ context, page } = await openArea(browser, base, (name = `${A}-sheet-390`), { viewport: { width: 390, height: 844 }, init: [stored('site.theme', 'light')], device: { isMobile: true, hasTouch: true } }));
    await blur(page);
    await page.keyboard.press('?');
    await page.locator(SHEET).waitFor({ timeout: 10_000 });
    const fit = await page.evaluate((s) => {
      const d = document.querySelector(s);
      const r = d.getBoundingClientRect();
      const body = d.querySelector('[role=region]');
      const out = [...d.querySelectorAll('[data-key-id], kbd, button')].filter((e) => { const b = e.getBoundingClientRect(); return b.left < r.left - 0.5 || b.right > r.right + 0.5; }).length;
      return { l: r.left, r: r.right, t: r.top, b: r.bottom, out, scroll: body.scrollHeight > body.clientHeight, wide: body.scrollWidth > body.clientWidth + 1 };
    }, SHEET);
    const ok390 = fit.l >= 0 && fit.r <= 390 && fit.t >= 0 && fit.b <= 844 && fit.out === 0 && !fit.wide;
    check(A, 'at 390 px the sheet is inside the screen, its rows scroll in it and none sticks out sideways', ok390, JSON.stringify(fit));
    await page.keyboard.press('Escape');
    const gone390 = await page.locator(SHEET).waitFor({ state: 'detached', timeout: 3000 }).then(() => true, () => false);
    check(A, 'at 390 px Escape closes the sheet', gone390);
  } finally {
    await closeArea(name, context, page);
  }
}

const PALETTE = '[data-testid=site-command-palette]';
/** Opens the site palette until the FFT's group shows (its builder loads when the page is idle). */
async function openPalette(page) {
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press('Control+k');
    const ok = await page.locator(`${PALETTE} [data-section=page]`).waitFor({ timeout: 1000 }).then(() => true, () => false);
    if (ok) return true;
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
  }
  return false;
}
/** The FFT group's label and its rows: title (the text without the keys) and keys. */
const paletteGroup = (page) => page.$eval(`${PALETTE} [data-section=page]`, (g) => ({
  label: g.children[0].textContent,
  rows: [...g.querySelectorAll('[role=option]')].map((b) => { const k = b.querySelector('kbd')?.textContent ?? ''; return [b.textContent.slice(0, b.textContent.length - k.length), k]; }),
}));
/** Runs the palette's row with this title (opened afresh). */
async function runPalette(page, title) {
  if (!(await openPalette(page))) return false;
  const hit = await page.$$eval(`${PALETTE} [data-section=page] [role=option]`, (bs, t) => {
    const b = bs.find((x) => x.textContent.slice(0, x.textContent.length - (x.querySelector('kbd')?.textContent.length ?? 0)) === t);
    b?.click();
    return !!b;
  }, title);
  await page.locator(PALETTE).waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
  return hit;
}

async function palette(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-palette`, { viewport: VIEW, init: [stored('site.theme', 'light')] });
  try {
    await page.mouse.move(4, 4);
    await page.locator('[data-testid=fft-strip-meter]').waitFor();
    await blur(page);
    const opened = await openPalette(page);
    const g = opened ? await paletteGroup(page) : { label: '', rows: [] };
    const w = words(false);
    const bad = [];
    for (const [id, keys] of table()) {
      const row = g.rows.find((r) => r[0] === w.get(`fft.keys.${id}`));
      if (!row) bad.push(`${id} missing`);
      else if (row[1] !== hintOf(keys)) bad.push(`${id} keys "${row[1]}"`);
    }
    for (const t of ['Start screen', 'Open the example: 12-bit ADC (Diff)', 'Show the Theory', 'Copy settings link', 'Customize headline…', 'X-axis: Log']) if (!g.rows.some((r) => r[0] === t)) bad.push(`"${t}" missing`);
    check(A, `Ctrl+K lists the group "FFT & Spectrum Analyzer" with every row of the key table (${table().size}) with its words and keys, and the page's own commands (${g.rows.length} rows)`,
      opened && g.label === 'FFT & Spectrum Analyzer' && bad.length === 0, opened ? bad.join('; ') || g.label : 'the group did not show');
    await page.keyboard.press('Escape');
    await page.locator(PALETTE).waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});

    // Fit: zoom in, Fit by R, zoom in again, Fit from the palette: the same view.
    const out = [];
    await blur(page);
    await page.keyboard.press('+');
    await until(page, (s) => s.zoomed === '1');
    await page.keyboard.press('r');
    const byKey = await until(page, (s) => s.zoomed !== '1');
    await page.keyboard.press('+');
    await until(page, (s) => s.zoomed === '1');
    const ranFit = await runPalette(page, 'Fit');
    const byCmd = await until(page, (s) => s.zoomed !== '1');
    if (!ranFit || byCmd.xlim !== byKey.xlim || byCmd.ylim !== byKey.ylim || byCmd.zoomed !== byKey.zoomed) out.push(`Fit (${sig(byKey)} → ${sig(byCmd)})`);
    // View 3: 3 and the palette's Harmonics give the same tab.
    await blur(page);
    await page.keyboard.press('3');
    const tabKey = (await until(page, (s) => s.tab === 'harmonics')).tab;
    await page.keyboard.press('1');
    await until(page, (s) => s.tab === 'spectrum');
    const ranTab = await runPalette(page, w.get('fft.keys.tab.harmonics'));
    const tabCmd = (await until(page, (s) => s.tab === 'harmonics')).tab;
    if (!ranTab || tabKey !== 'harmonics' || tabCmd !== tabKey) out.push(`view 3 (key ${tabKey}, palette ${tabCmd})`);
    await page.keyboard.press('1');
    await until(page, (s) => s.tab === 'spectrum');
    // Undo: a cursor placed, Ctrl+Z, Ctrl+Y, then Undo from the palette: the same state as after Ctrl+Z.
    await blur(page);
    await page.keyboard.press('c');
    const placed = await until(page, (s) => s.a !== '');
    await page.keyboard.press('Control+z');
    const undoKey = await until(page, (s) => s.a === '');
    await page.keyboard.press('Control+y');
    await until(page, (s) => s.a === placed.a);
    const ranUndo = await runPalette(page, 'Undo');
    const undoCmd = await until(page, (s) => s.a === '');
    if (!ranUndo || placed.a === '' || sig(undoCmd) !== sig(undoKey)) out.push(`Undo (${sig(undoKey)} → ${sig(undoCmd)})`);
    check(A, 'Fit, view 3 (Harmonics) and Undo run from the palette do what R, 3 and Ctrl+Z do', out.length === 0, out.join('; ') || 'same state');
  } finally {
    await closeArea(`${A}-palette`, context, page);
  }
}

export async function runKeys(browser, base) {
  for (const where of ['body', 'button']) {
    const bad = await round(browser, base, where);
    check(A, `every key acts with the focus on the ${where === 'body' ? 'page body' : 'toolbar\'s Pointer button'} (V H Z A, T Shift+T B Shift+B R, C Shift+C P N Shift+N, M, Delete, Backspace, Ctrl+Z, Ctrl+Shift+Z, ⌘Z, Ctrl+Y, Ctrl+O; X2b-1b: Y, + and − with B back through them, 1–5, 6 on and off, Ctrl+E)`,
      bad.length === 0, bad.join('; ') || `${ROWS.length + 1} keys`);
  }
  await guards(browser, base);
  await tips(browser, base);
  await sheet(browser, base);
  await palette(browser, base);
}
