// Part of area `notes` (U8d-3, docs/fft/notes-U8d-3.md, D43): a note's style. On a session with a text box n1 "Styled"
// and an arrow n2 "Pointer" (the first flow's notes), from the Markers tab's Notes list:
// - a row's Style button opens the popover under the row (its chunk off the first load), the focus inside it; an
//   arrow's has the colour, fill, size and weight only;
// - each field set through the plotter's swatch picker and selects (colour Vermilion, fill Sky blue #4794c0, 16 px, Normal,
//   Centre, 50 %, 2 px, 12 px) is one undo entry "Style note", stored in the session as the plotter's annotation field,
//   and the note's box on the plot grows with the size; Undo takes back the last one and Redo puts it back;
// - the contrast line names the three themes; Escape closes the popover with the focus back on the Style button;
// - the arrow's colour is one entry "Style arrow";
// - a reload keeps the style, and the session copied into a fresh browser brings it back (the round trip);
// - SVG (parsed), PNG (its pixels), PDF (the fill colours), TikZ (.tex) and matplotlib (.py) carry each field;
// - Reset style clears every field (one entry); a hostile style (a colour `url(x)`, size 999, a text box's field on an
//   arrow) loses only those fields, each named in the session note.
import { unzipSync, strFromU8 } from 'fflate';
import { inflateSync } from 'node:zlib';
import { check, closeArea, guard, idle, openArea, stored, waitFor } from './ui-lib.mjs';
import { dockTab, download, undoTitle } from './ui-markers.mjs';

const A = 'notes';
const VIEW = { width: 1440, height: 900 };
const SESSION = 'ys.fft.session.v1';
const STYLE = { color: '#d55e00', bgColor: '#4794c0', fontSize: 16, fontWeight: 'normal', textAlign: 'center', bgOpacity: 0.5, borderWidth: 2, padding: 12 };

const storedNotes = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}')?.doc?.notes ?? null, SESSION);
const flushSave = (page) => page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
const panel = '[data-testid=fft-note-style-panel]';
/** The box of note `id` on the plot (canvas px) from the plot's `data-notes`. */
const boxOf = (page, id) => page.evaluate((nid) => {
  const s = (document.querySelector('[data-testid=fft-plot]')?.dataset.notes ?? '').split(';').find((x) => x.startsWith(`${nid}|`));
  if (!s) return null;
  const v = s.split('|');
  return v[6] === '' ? null : { w: Number(v[8]), h: Number(v[9]) };
}, id);

/** A control of the popover brought into view first (a scroll after a select opened closes it, as PlSelect does). */
async function inView(page, sel) {
  await page.locator(sel).scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
}
async function pickSwatch(page, key, name) {
  await inView(page, `${panel} [data-testid=fft-note-style-${key}]`);
  await page.locator(`${panel} [data-testid=fft-note-style-${key}]`).click();
  await page.locator(`${panel} [role=dialog] button[aria-label="${name}"]`).first().click();
}
async function pickOption(page, key, label) {
  await inView(page, `${panel} [data-testid=fft-note-style-${key}]`);
  await page.locator(`${panel} [data-testid=fft-note-style-${key}]`).click();
  await page.getByRole('option', { name: label, exact: true }).click();
}

/** The stored session's note `id` once `pred` holds (up to 5 s; the autosave is flushed each try). */
async function noteWhen(page, id, pred) {
  const get = async () => {
    await flushSave(page);
    return (await storedNotes(page))?.find((n) => n.id === id) ?? null;
  };
  return (await waitFor(page, async () => { const n = await get(); return n && pred(n) ? n : null; }, 5000)) || (await get());
}
const styleOf = (n) => Object.fromEntries(Object.keys(STYLE).filter((k) => n && k in n).map((k) => [k, n[k]]));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** The pixels of a PNG near `rgb` (each channel within 24), counted in the page. */
const pngCount = (page, bytes, rgbs) => page.evaluate(async ([b64, cols]) => {
  const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
  const bmp = await createImageBitmap(blob);
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const cx = c.getContext('2d');
  cx.drawImage(bmp, 0, 0);
  const d = cx.getImageData(0, 0, bmp.width, bmp.height).data;
  return cols.map(([r, g, bl]) => {
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - r) <= 24 && Math.abs(d[i + 1] - g) <= 24 && Math.abs(d[i + 2] - bl) <= 24) n++;
    return n;
  });
}, [Buffer.from(bytes).toString('base64'), rgbs]);

/** The fill colours (`r g b rg`) of the PDF's content streams. */
function pdfFills(bytes) {
  const s = bytes.toString('latin1');
  const out = new Set();
  for (const m of s.matchAll(/stream\r?\n/g)) {
    const start = m.index + m[0].length;
    const end = s.indexOf('endstream', start);
    if (end < 0) continue;
    let body;
    try { body = inflateSync(bytes.subarray(start, end)).toString('latin1'); } catch { continue; }
    for (const f of body.matchAll(/([\d.]+) ([\d.]+) ([\d.]+) rg/g)) out.add([1, 2, 3].map((i) => Math.round(Number(f[i]) * 255)).join(','));
  }
  return out;
}

export async function runNoteStyle(browser, base, saved) {
  if (!saved) return check(A, 'style: a note\'s style', false, 'no session was saved by the first flow');
  const rec = JSON.parse(saved);
  const box = rec.doc.notes.find((x) => x.kind === 'textbox');
  const arrow = rec.doc.notes.find((x) => x.kind === 'arrow');
  rec.doc.notes = [{ ...box, id: 'n1', text: 'Styled' }, { ...arrow, id: 'n2', text: 'Pointer' }];
  // Seeded once per tab (a plain init script would put the unstyled session back on the reload).
  const seedOnce = [([k, v]) => { try { if (!sessionStorage.getItem('fft.harness.seeded')) { localStorage.setItem(k, v); sessionStorage.setItem('fft.harness.seeded', '1'); } } catch { /* about:blank */ } }, [SESSION, JSON.stringify(rec)]];
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW, init: [stored('site.theme', 'light'), seedOnce], downloads: true });
  let styled = null;
  try {
    await dockTab(page, 'markers');
    await page.waitForSelector('[data-testid=fft-note-style-n1]', { timeout: 8000 });
    const box0 = await boxOf(page, 'n1');
    await page.locator('[data-testid=fft-note-style-n1]').click();
    await page.waitForSelector(panel, { timeout: 8000 });
    const focusIn = await page.evaluate((p) => !!document.querySelector(p)?.contains(document.activeElement), panel);
    const fields = await page.evaluate((p) => [...document.querySelectorAll(`${p} [data-testid^=fft-note-style-]`)].map((e) => e.dataset.testid.replace('fft-note-style-', '')).filter((k) => !/theme|contrast|close|reset|wait/.test(k)), panel);
    check(A, 'style: a row\'s Style opens the popover under it with the focus inside, eight fields for a text box', focusIn && fields.join(',') === 'color,bgColor,fontSize,fontWeight,textAlign,bgOpacity,borderWidth,padding', `focus inside ${focusIn}; fields ${fields.join(',')}`);

    // Each field: one entry "Style note", stored as the annotation's field.
    const steps = [
      ['color', () => pickSwatch(page, 'color', 'Vermilion'), (n) => n.color === '#d55e00'],
      ['bgColor', () => pickSwatch(page, 'bgColor', 'Sky blue'), (n) => n.bgColor === '#4794c0'],
      ['fontSize', () => pickOption(page, 'fontSize', '16 px'), (n) => n.fontSize === 16],
      ['fontWeight', () => pickOption(page, 'fontWeight', 'Normal'), (n) => n.fontWeight === 'normal'],
      ['textAlign', () => pickOption(page, 'textAlign', 'Centre'), (n) => n.textAlign === 'center'],
      ['bgOpacity', () => pickOption(page, 'bgOpacity', '50 %'), (n) => n.bgOpacity === 0.5],
      ['borderWidth', () => pickOption(page, 'borderWidth', '2 px'), (n) => n.borderWidth === 2],
      ['padding', () => pickOption(page, 'padding', '12 px'), (n) => n.padding === 12],
    ];
    for (const [key, act, ok] of steps) {
      await guard(A, `style: ${key}`, async () => {
        await act();
        const n = await noteWhen(page, 'n1', ok);
        const title = await undoTitle(page);
        check(A, `style: ${key} set from the popover is stored and one entry "Style note"`, !!n && ok(n) && title === 'Undo Style note', `${JSON.stringify(styleOf(n))}; "${title}"`);
      });
    }
    const box1 = (await waitFor(page, async () => { const b = await boxOf(page, 'n1'); return b && box0 && b.h >= box0.h + 11 ? b : null; }, 4000)) || (await boxOf(page, 'n1'));
    // 11.5 → 16 px: lines 16 → 22 px apart; padding 8 → 12: 8 px wider and 6 px taller (the drawing's box, noteMarks.ts).
    check(A, 'style: the note\'s box on the plot (its hit area) grows with 16 px text and 12 px padding: 12 px taller', !!box0 && !!box1 && Math.abs(box1.h - box0.h - 12) <= 0.5 && box1.w > box0.w + 8, `${JSON.stringify(box0)} → ${JSON.stringify(box1)}`);

    // Undo the padding, redo it.
    await page.locator('[data-testid=fft-undo]').click();
    const u = await noteWhen(page, 'n1', (n) => n.padding === undefined);
    await page.locator('[data-testid=fft-redo]').click();
    const rd = await noteWhen(page, 'n1', (n) => n.padding === 12);
    // Undo and Redo are presses outside: the popover closed; opened again.
    const closed = await page.evaluate((p) => !document.querySelector(p), panel);
    await page.locator('[data-testid=fft-note-style-n1]').click();
    await page.waitForSelector(panel, { timeout: 5000 });
    check(A, 'style: Undo takes back the last field only (padding back to its default, the rest kept), Redo puts it back; the press on Undo closed the popover',
      closed && u?.padding === undefined && u?.borderWidth === 2 && rd?.padding === 12, `undo ${JSON.stringify(styleOf(u))}; redo ${rd?.padding}`);

    const contrast = await page.evaluate(() => {
      const p = document.querySelector('[data-testid=fft-note-style-contrast]');
      return p ? { text: p.textContent, ratios: p.dataset.ratios.split(',').map(Number) } : null;
    });
    check(A, 'style: the contrast line gives the text\'s contrast on its box in Light, Dark and High contrast', !!contrast && /Light [\d.]+:1/.test(contrast.text) && /Dark [\d.]+:1/.test(contrast.text) && /High contrast [\d.]+:1/.test(contrast.text) && contrast.ratios.length === 3 && contrast.ratios.every((r) => r >= 1 && r <= 21),
      contrast ? contrast.text : 'no line');

    // Escape closes; focus back on the Style button.
    await page.locator(`${panel} [data-testid=fft-note-style-fontSize]`).focus();
    await page.keyboard.press('Escape');
    await page.waitForSelector(panel, { state: 'detached', timeout: 3000 }).catch(() => {});
    const back = await page.evaluate((p) => ({ gone: !document.querySelector(p), focus: document.activeElement?.dataset?.testid ?? '' }), panel);
    check(A, 'style: Escape closes the popover and gives the focus back to the row\'s Style button', back.gone && back.focus === 'fft-note-style-n1', JSON.stringify(back));

    // The arrow: four fields, its colour "Style arrow".
    await page.locator('[data-testid=fft-note-style-n2]').click();
    await page.waitForSelector(panel, { timeout: 5000 });
    const af = await page.evaluate((p) => [...document.querySelectorAll(`${p} [data-testid^=fft-note-style-]`)].map((e) => e.dataset.testid.replace('fft-note-style-', '')).filter((k) => !/theme|contrast|close|reset|wait/.test(k)), panel);
    await pickSwatch(page, 'color', 'Blue');
    const an = await noteWhen(page, 'n2', (n) => !!n.color);
    const at = await undoTitle(page);
    check(A, 'style: an arrow\'s popover has its colour, fill, size and weight only; its colour is one entry "Style arrow"', af.join(',') === 'color,bgColor,fontSize,fontWeight' && an?.color === '#0072b2' && at === 'Undo Style arrow', `${af.join(',')}; ${an?.color}; "${at}"`);
    await page.locator(`${panel} [data-testid=fft-note-style-close]`).click();

    // Reload; then the session copied into a fresh browser.
    await flushSave(page);
    const savedNow = await page.evaluate((k) => localStorage.getItem(k), SESSION);
    await page.reload({ waitUntil: 'load' });
    await idle(page, 30_000);
    const r = await noteWhen(page, 'n1', (n) => n.fontSize === 16);
    check(A, 'style: a reload keeps every field', same(styleOf(r), STYLE), JSON.stringify(styleOf(r)));
    styled = savedNow;

    // Every export carries the style.
    await guard(A, 'style: exports', async () => {
      const svg = (await download(page, 'SVG')).bytes.toString('utf8');
      const doc = await page.evaluate((src) => {
        const d = new DOMParser().parseFromString(src, 'image/svg+xml');
        if (d.getElementsByTagName('parsererror').length) return null;
        const t = [...d.getElementsByTagName('text')].find((e) => e.textContent === 'Styled');
        if (!t) return { text: null };
        const at = (e, k) => e.closest(`[${k}]`)?.getAttribute(k) ?? '';
        const font = `${at(t, 'font-size')} ${at(t, 'font-weight')}`;
        // The rounded box is drawn as paths: its fill, then its border.
        const rects = [...d.querySelectorAll('rect, path')].map((e) => ({ fill: (e.getAttribute('fill') ?? '').toLowerCase(), op: e.getAttribute('fill-opacity') ?? e.getAttribute('opacity') ?? '', stroke: (e.getAttribute('stroke') ?? '').toLowerCase(), sw: e.getAttribute('stroke-width') ?? '' }));
        return { text: { fill: at(t, 'fill').toLowerCase(), anchor: at(t, 'text-anchor'), font }, rects };
      }, svg);
      const fillRect = doc?.rects?.find((x) => x.fill === '#4794c0');
      // A callout's box may be vermilion too (1.1 px): the note's border is the one at 2 px.
      const border = doc?.rects?.find((x) => x.stroke === '#d55e00' && Number(x.sw) === 2);
      check(A, 'export: the SVG (parsed) has the text in vermilion, 16 px, weight 400, centred; the box filled sky blue at 50 %, its border vermilion at 2 px',
        !!doc?.text && doc.text.fill === '#d55e00' && doc.text.anchor === 'middle' && doc.text.font === '16 400' && Number(fillRect?.op) === 0.5 && Number(border?.sw) === 2,
        JSON.stringify({ text: doc?.text, fill: fillRect, border }));
      const png = (await download(page, 'PNG (300 dpi)')).bytes;
      // Sky blue (the light palette's #4794c0) at 50 % over the white plot: (163, 202, 224).
      const [ver, sky] = await pngCount(page, png, [[213, 94, 0], [163, 202, 224]]);
      check(A, 'export: the PNG has the vermilion text and border and the half sky-blue fill', ver > 200 && sky > 2000, `vermilion ${ver} px, fill ${sky} px`);
      const fills = pdfFills((await download(page, 'Vector PDF')).bytes);
      check(A, 'export: the PDF fills the text vermilion and the box sky blue', fills.has('213,94,0') && fills.has('71,148,192'), [...fills].join(' '));
      const tex = (await download(page, 'TikZ (.tex)')).bytes.toString('utf8');
      const line = tex.split('\n').find((l) => l.includes('{Styled}')) ?? '';
      check(A, 'export: the TikZ node is centred with the fill at 0.5, the border, the padding and no bold, the colours defined',
        line.includes('align=center') && /fill opacity=0\.5\b/.test(line) && /line width=/.test(line) && /inner sep=/.test(line) && !line.includes('bfseries') && /213,\s*94,\s*0|D55E00/i.test(tex) && /71,\s*148,\s*192|4794C0/i.test(tex), line.slice(0, 220));
      const zip = unzipSync(new Uint8Array((await download(page, 'Matplotlib (.zip)')).bytes));
      const py = strFromU8(zip[Object.keys(zip).find((k) => k.endsWith('.py'))]);
      const pl = py.split('\n').find((l) => l.includes('"Styled"')) ?? '';
      check(A, 'export: the matplotlib line has fontsize 11.52 (16 px), fontweight normal, multialignment center, the colours, the fill at 0.5 and lw 1.44 (2 px)',
        /fontsize=11\.52\b/.test(pl) && /fontweight="normal"/.test(pl) && /multialignment="center"/.test(pl) && /color="#d55e00"/i.test(pl) && /"#4794c0", 0\.5/i.test(pl) && /lw=1\.44\b/.test(pl), pl.slice(0, 260));
    });

    // Reset style: one entry, every field gone.
    await dockTab(page, 'markers');
    await page.waitForSelector('[data-testid=fft-note-style-n1]', { timeout: 8000 });
    await page.locator('[data-testid=fft-note-style-n1]').click();
    await page.waitForSelector(panel, { timeout: 5000 });
    await page.locator(`${panel} [data-testid=fft-note-style-reset]`).click();
    const z = await noteWhen(page, 'n1', (n) => n.fontSize === undefined);
    const zt = await undoTitle(page);
    check(A, 'style: Reset style clears every field in one entry "Style note"', !!z && Object.keys(styleOf(z)).length === 0 && zt === 'Undo Style note', `${JSON.stringify(styleOf(z))}; "${zt}"`);
  } finally {
    await closeArea(A, context, page);
  }
  if (!styled) return;

  // The round trip: the stored session in a fresh browser.
  {
    const { context: c2, page: p2 } = await openArea(browser, base, A, { viewport: VIEW, init: [stored(SESSION, styled)] });
    try {
      const n = await noteWhen(p2, 'n1', (x) => x.fontSize === 16);
      const box1 = await waitFor(p2, () => boxOf(p2, 'n1'), 15_000);
      check(A, 'style: the session in a fresh browser brings back every field, the note drawn', same(styleOf(n), STYLE) && !!box1, `${JSON.stringify(styleOf(n))}; box ${JSON.stringify(box1)}`);
    } finally {
      await closeArea(A, c2, p2);
    }
  }

  // A hostile style: only the bad fields go, each named.
  {
    const h = JSON.parse(styled);
    h.doc.notes = h.doc.notes.map((x) => (x.id === 'n1' ? { ...x, color: 'url(x)', fontSize: 999 } : { ...x, textAlign: 'center', bgColor: '#ffffff' }));
    const { context: c3, page: p3 } = await openArea(browser, base, A, { viewport: VIEW, init: [stored(SESSION, JSON.stringify(h))] });
    try {
      const note = await waitFor(p3, () => p3.evaluate(() => document.querySelector('[data-testid=fft-session-note]')?.textContent || null), 15_000);
      await waitFor(p3, () => boxOf(p3, 'n1'), 15_000);
      await flushSave(p3);
      // The stored session stays the hostile one until the next change; the note names what was dropped.
      const named = ['notes.0.color', 'notes.0.fontSize', 'notes.1.textAlign'].every((k) => (note ?? '').includes(k)) && !(note ?? '').includes('notes.1.bgColor') && !(note ?? '').includes('notes.0.padding');
      check(A, 'style: a hostile style (a colour url(x), size 999, alignment on an arrow) loses only those fields, each named', named, (note ?? 'no note').slice(0, 200));
    } finally {
      await closeArea(A, c3, p3);
    }
  }
}
