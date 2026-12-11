// Area `markers` of `npm run ui` (U3c, docs/fft/notes-U3c.md): the visitor's pinned markers and the measurement chips.
// On `tone-harm` (DFT, f0 at bin 2011, H3 at 6033, the spur at 5000): M over H3 pins a marker there and a click on the
// hover's frequency badge over the spur pins one there, each one undo entry (Undo and Redo); the Markers tab lists the
// automatic markers read-only above the pinned ones with frequency, level and dBc; a rename in the tab and a remove
// are one entry each and undo; a click on a pinned marker selects it and Delete removes it (not the active cursor); a
// reload restores the markers and their names; a new fs keeps a marker's frequency (re-binned) and lists the ones beyond
// the new spectrum as hidden with the note on the status line, and undoing it gives them back. With A and B placed,
// the SVG and the PDF export hold both pinned markers' captions and A and B (pills and badges) once each, and the band
// between them; the headline strip's tiles (U4d-1, D38; the five metric chips went) show the results rail's numbers
// and the band chips the Cursors tab's band power and SNR exactly, a tile or chip opens its row and flashes it, the
// chips stay above the X axis and its badges, and they are not shown on the Time, Window and Harmonics views. UI_SHOTS: two pinned markers with A and B and the chips in Light and in High contrast, and the
// exported PNG.
import { inflateSync } from 'node:zlib';
import { readFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { check, closeArea, exportFigure, idle, openArea, pick, plot, shell, shot, stored, waitFor } from './ui-lib.mjs';
import { wavFixture } from './fixtures/wav.mjs';
import { HARM } from './fixtures/families.mjs';

const A = 'markers';
const VIEW = { width: 1440, height: 900 };
const CANVAS = '[data-testid=fft-plot] canvas';

async function geom(page) {
  const d = await plot(page);
  const box = await page.locator(CANVAS).boundingBox();
  const [x, y, w, h] = d.area.split(',').map(Number);
  const [x0, x1] = d.xdomain.split(',').map(Number);
  return { area: { x, y, w, h }, dom: [x0, x1], box };
}
const pageXOf = (g, f) => g.box.x + g.area.x + ((f - g.dom[0]) / (g.dom[1] - g.dom[0])) * g.area.w;
const pageY = (g, k) => g.box.y + g.area.y + k * g.area.h;
export const undoTitle = (page) => page.evaluate(() => document.querySelector('[data-testid=fft-undo]')?.title ?? '');
const steady = (page) => waitFor(page, () => page.evaluate((sel) => {
  const c = document.querySelector(sel);
  const k = Math.min(devicePixelRatio || 1, 2);
  return !!c && Math.abs(c.width - Math.round(c.clientWidth * k)) <= 1 && Math.abs(c.height - Math.round(c.clientHeight * k)) <= 1;
}, CANVAS), 8000);

/** The pinned markers as the page shows them: the plot's count, the pins overlay and the document (through the tab when open). */
export const pins = (page) => page.evaluate(() => {
  const o = document.querySelector('[data-testid=fft-pins]');
  const list = (o?.dataset.pins ?? '').split(';').filter(Boolean).map((s) => { const [id, x, y] = s.split('|'); return { id, x: Number(x), y: Number(y) }; });
  const tab = document.querySelector('[data-testid=fft-markers-tab]');
  const rows = tab ? [...tab.querySelectorAll('[data-testid=fft-marker-row][data-kind=pinned]')].map((r) => ({
    id: r.dataset.id, bin: r.dataset.bin === undefined ? null : Number(r.dataset.bin), dropped: r.dataset.dropped === '1', selected: r.dataset.selected === '1',
    name: r.querySelector('input')?.value ?? r.querySelector('th')?.textContent ?? '', f: Number(r.querySelector('[data-testid=fft-marker-f]')?.dataset.value ?? NaN),
  })) : null;
  return { list, ids: list.map((p) => p.id).join(','), selected: o?.dataset.selected ?? '', ring: !!o && !o.querySelector('[data-testid=fft-marker-sel]').hidden, rows,
    plotMarkers: Number(document.querySelector('[data-testid=fft-plot]')?.dataset.markers ?? 0),
    note: document.querySelector('[data-testid=fft-marker-note]')?.textContent ?? '' };
});
const until = async (page, pred, ms = 5000) => (await waitFor(page, async () => { const p = await pins(page); return pred(p) ? p : null; }, ms)) || (await pins(page));

export async function openWav(page, name) {
  const w = wavFixture(name);
  await page.locator('input[type=file]').first().setInputFiles(w.file);
  await idle(page, 120_000, (d) => d.full === String(w.n));
  await steady(page);
  await page.waitForTimeout(300);
  return w;
}
export async function dockTab(page, tab) {
  const st = page.locator(`[data-testid=fft-status-tab-${tab}]`);
  if (await st.count()) await st.click();
  else await page.locator(`[data-testid=fft-dock-tab-${tab}]`).click();
  await waitFor(page, () => page.evaluate((t) => document.querySelector('[data-testid=fft-dock-panel]')?.dataset.tab === t, tab), 4000);
}
async function retype(page, sel, text) {
  await page.locator(sel).click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type(text, { delay: 20 });
  await page.keyboard.press('Tab');
}
async function undoButton(page) {
  await page.locator('[data-testid=fft-undo]').click();
}

// --- the exports' texts ---------------------------------------------------------------------------------------
const unxml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
function svgTexts(svg) {
  const out = [];
  for (const m of svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)) out.push(unxml(m[1].replace(/<[^>]+>/g, '')).trim());
  return out;
}
/** The text shown by a PDF: each content stream inflated, its hex strings (`<…> Tj`, X4) decoded. */
function pdfTexts(bytes) {
  const out = [];
  const s = bytes.toString('latin1');
  for (const m of s.matchAll(/stream\r?\n/g)) {
    const start = m.index + m[0].length;
    const end = s.indexOf('endstream', start);
    if (end < 0) continue;
    let body;
    try { body = inflateSync(bytes.subarray(start, end)).toString('latin1'); } catch { continue; }
    for (const t of body.matchAll(/<([0-9A-Fa-f\s]*)>\s*Tj/g)) {
      const hex = t[1].replace(/\s+/g, '');
      let str = '';
      for (let i = 0; i + 1 < hex.length; i += 2) str += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
      out.push(str.trim());
    }
  }
  return out;
}
export async function download(page, label) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), exportFigure(page, label)]);
  const path = await dl.path();
  return { path, name: dl.suggestedFilename(), bytes: readFileSync(path) };
}
/**
 * The marks in a file's texts: captions starting with each name, A and B's pills, and the X badges under the plot (the
 * plotter's: the frequency alone, so they are the only texts with a unit; the ticks are bare numbers) at A's and B's
 * frequencies `fa`, `fb`.
 */
function marksIn(texts, names, fa, fb) {
  const n = (re) => texts.filter((t) => re.test(t)).length;
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const SCALE = { k: 1e3, M: 1e6, G: 1e9, m: 1e-3 };
  const hz = [];
  for (const t of texts) {
    const m = /^(-?\d[\d.]*)\s?([kMGm]?)Hz$/.exec(t);
    if (m) hz.push(Number(m[1]) * (SCALE[m[2]] ?? 1));
  }
  const near = (f) => hz.filter((v) => Math.abs(v - f) <= Math.max(2e-3 * f, 1)).length;
  return {
    captions: names.map((nm) => n(new RegExp(`^${esc(nm)} \\(`))),
    pillA: n(/^A$/), pillB: n(/^B$/), badgeA: near(fa), badgeB: near(fb), badges: hz.length,
  };
}

/** tone-harm: pin, list, rename, remove, select, Delete, reload, fs, exports, chips. */
async function harm(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW, init: [stored('site.theme', 'light')], downloads: true });
  try {
    await openWav(page, 'tone-harm');
    await pick(page, 'fft-est', 'dft');
    await idle(page, 30_000, (d) => d.estimator === 'dft');
    await page.waitForTimeout(300);
    const sh = await shell(page);
    const k0 = Number(sh.toneBin);
    const df = Number(sh.df);
    const h3 = 3 * k0;
    const spur = HARM.spurBin;
    let g = await geom(page);
    const p0 = await pins(page);

    // 1. M over H3: one marker there, one undo entry; Undo and Redo.
    await page.mouse.move(pageXOf(g, h3 * df) + 2, pageY(g, 0.6));
    await page.waitForTimeout(120);
    await page.keyboard.press('m');
    let p = await until(page, (x) => x.list.length === 1 && x.ring);
    const t1 = await undoTitle(page);
    await page.keyboard.press('Control+z');
    const pu = await until(page, (x) => x.list.length === 0);
    await page.keyboard.press('Control+Shift+z');
    const pr = await until(page, (x) => x.list.length === 1);
    await dockTab(page, 'markers');
    let q = await until(page, (x) => x.rows && x.rows.length === 1);
    check(A, `M over H3 pins a marker at its bin (${h3}) as one undo entry, selected; Undo and Redo give it back`,
      p0.list.length === 0 && p.list.length === 1 && q.rows[0].bin === h3 && /^Undo Pin marker at /.test(t1) && pu.list.length === 0 && pr.list.length === 1 && p.selected === p.list[0].id && p.ring,
      `pins ${p0.list.length} → ${p.list.length}, row bin ${q.rows?.[0]?.bin}, undo "${t1}", after Undo ${pu.list.length}, after Redo ${pr.list.length}, selected after the pin ${p.selected} (ring ${p.ring})`);

    // The dock is open now: the plot is shorter.
    await steady(page);
    await page.waitForTimeout(300);
    g = await geom(page);

    // 2. A click on the hover's frequency badge over the spur pins there (one entry).
    await page.mouse.move(pageXOf(g, spur * df) + 1, pageY(g, 0.7));
    await page.waitForTimeout(150);
    const hb = await page.evaluate(() => {
      const o = document.querySelector('[data-testid=fft-hover]');
      const c = document.querySelector('[data-testid=fft-plot] canvas').getBoundingClientRect();
      const x = (o?.dataset.badges ?? '').split(';').map((s) => s.split('|')).find((b) => b[0] === 'x');
      return x ? { bin: Number(o.dataset.bin), text: x[2], cx: c.left + Number(x[3]) + Number(x[5]) / 2, cy: c.top + Number(x[4]) + 9 } : null;
    });
    if (hb) {
      await page.mouse.move(hb.cx, pageY(g, 1) + 3, { steps: 4 });
      await page.mouse.move(hb.cx, hb.cy, { steps: 3 });
      await page.waitForTimeout(100);
    }
    const onBadge = await page.evaluate((sel) => document.querySelector(sel).dataset.pin ?? '', CANVAS);
    if (hb) await page.mouse.click(hb.cx, hb.cy);
    q = await until(page, (x) => x.rows && x.rows.length === 2);
    const t2 = await undoTitle(page);
    check(A, `a click on the hover's frequency badge over the spur (bin ${spur}) pins a marker there as one undo entry`,
      !!hb && hb.bin === spur && onBadge === '1' && q.rows.length === 2 && q.rows.some((r) => r.bin === spur) && /^Undo Pin marker at /.test(t2),
      `badge ${hb ? `"${hb.text}" at bin ${hb.bin}` : 'none'}, the canvas on it ${onBadge}; rows ${q.rows?.map((r) => `${r.id}@${r.bin}`).join(', ')}; undo "${t2}"`);

    // 3. The tab: automatic markers read-only above the pinned ones, with frequency, level and dBc.
    const tab = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('[data-testid=fft-markers-tab] [data-testid=fft-marker-row]')];
      const v = (r, k) => Number(r.querySelector(`[data-testid=fft-marker-${k}]`)?.dataset.value);
      return rows.map((r) => ({ kind: r.dataset.kind, id: r.dataset.id, bin: Number(r.dataset.bin), f: v(r, 'f'), level: v(r, 'level'), dbc: v(r, 'dbc'), inputs: r.querySelectorAll('input, button').length }));
    });
    const autos = tab.filter((r) => r.kind === 'auto');
    const firstPinned = tab.findIndex((r) => r.kind === 'pinned');
    const h3row = tab.find((r) => r.kind === 'pinned' && r.bin === h3);
    const harmRow = autos.find((r) => r.id === 'H3');
    check(A, 'the Markers tab lists the automatic markers read-only above the pinned ones, each with frequency, level and dBc to f₀',
      autos.length >= 3 && autos[0].id === 'f0' && autos.every((r) => r.inputs === 0) && firstPinned === autos.length && !!h3row && !!harmRow &&
        Math.abs(h3row.f - h3 * df) < 1e-6 && Math.abs(h3row.dbc - harmRow.dbc) < 1e-9 && Math.abs(h3row.dbc - HARM.levels[1]) < 0.5 && Math.abs(autos[0].dbc) < 1e-12,
      `auto ${autos.map((r) => r.id).join(' ')}; pinned from row ${firstPinned}; at H3 f ${h3row?.f} Hz, level ${h3row?.level?.toFixed(2)}, ${h3row?.dbc?.toFixed(2)} dBc (the H3 row ${harmRow?.dbc?.toFixed(2)}, truth ${HARM.levels[1]})`);

    // 4. Rename in the tab: one entry; Undo gives the old name back.
    const id3 = (await pins(page)).rows.find((r) => r.bin === h3).id;
    const field = page.locator(`[data-testid=fft-marker-name-${id3}]`);
    await field.click();
    await page.keyboard.type('third', { delay: 15 });
    await page.keyboard.press('Enter');
    q = await until(page, (x) => x.rows?.find((r) => r.id === id3)?.name === 'third');
    const t3 = await undoTitle(page);
    await undoButton(page);
    const qu = await until(page, (x) => x.rows?.find((r) => r.id === id3)?.name === '');
    await page.locator('[data-testid=fft-redo]').click();
    const qr = await until(page, (x) => x.rows?.find((r) => r.id === id3)?.name === 'third');
    check(A, 'a rename in the Markers tab is one undo entry; Undo and Redo', q.rows.find((r) => r.id === id3)?.name === 'third' && /^Undo Rename marker/.test(t3) &&
      qu.rows.find((r) => r.id === id3)?.name === '' && qr.rows.find((r) => r.id === id3)?.name === 'third', `"${t3}"; after Undo "${qu.rows.find((r) => r.id === id3)?.name}", after Redo "${qr.rows.find((r) => r.id === id3)?.name}"`);

    // 5. Remove with the row's button, then Undo; a click on a pinned marker selects it and Delete removes it (the cursors stay).
    const idSpur = q.rows.find((r) => r.bin === spur).id;
    await page.locator(`[data-testid=fft-marker-remove-${idSpur}]`).click();
    const removed = await until(page, (x) => x.rows?.length === 1);
    const t4 = await undoTitle(page);
    await undoButton(page);
    const back = await until(page, (x) => x.rows?.length === 2);
    // cursors A and B around the tone and H2 for what follows
    await page.mouse.move(pageXOf(g, (k0 - 300) * df), pageY(g, 0.5));
    await page.keyboard.down('Alt');
    await page.mouse.move(pageXOf(g, (k0 - 300) * df) + 1, pageY(g, 0.5));
    await page.keyboard.press('c');
    await page.mouse.move(pageXOf(g, (2 * k0 + 300) * df), pageY(g, 0.5));
    await page.keyboard.press('Shift+C');
    await page.keyboard.up('Alt');
    await waitFor(page, () => page.evaluate(() => { const o = document.querySelector('[data-testid=fft-cursors]'); return o && o.dataset.a !== '' && o.dataset.b !== ''; }), 4000);
    g = await geom(page);
    const pl = (await pins(page)).list.find((x) => x.id === idSpur);
    await page.mouse.click(g.box.x + pl.x + 2, g.box.y + pl.y - 1);
    const sel = await until(page, (x) => x.selected === idSpur);
    await page.keyboard.press('Delete');
    const del = await until(page, (x) => x.list.length === 1);
    const curAfter = await page.evaluate(() => { const o = document.querySelector('[data-testid=fft-cursors]'); return `${o.dataset.a},${o.dataset.b}`; });
    const t5 = await undoTitle(page);
    await page.keyboard.press('Control+z');
    const back2 = await until(page, (x) => x.list.length === 2);
    check(A, 'the remove button and Delete on a marker selected by a click each remove it as one undo entry (the cursors stay); Undo brings it back',
      removed.rows.length === 1 && /^Undo Remove marker/.test(t4) && back.rows.length === 2 && sel.selected === idSpur && sel.ring && sel.rows.find((r) => r.id === idSpur)?.selected &&
        del.list.length === 1 && !del.ids.includes(idSpur) && /^Undo Remove marker/.test(t5) && !/,$|^,/.test(curAfter) && back2.list.length === 2,
      `button: ${removed.rows.length} left ("${t4}"), Undo ${back.rows.length}; click selected ${sel.selected} (ring ${sel.ring}); Delete ${del.list.length} left ("${t5}"), cursors ${curAfter}; Undo ${back2.list.length}`);

    // 6. A reload restores the markers and the name.
    await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=fft-save-state]')?.dataset.state === 'saved'), 8000);
    const kept = (await pins(page)).rows.map((r) => `${r.id}@${r.bin}:${r.name}`).sort().join(' ');
    await page.reload({ waitUntil: 'load' });
    await idle(page, 60_000);
    await steady(page);
    await dockTab(page, 'markers');
    const re = await until(page, (x) => x.rows && x.rows.length === 2 && x.list.length === 2, 8000);
    const after = (re.rows ?? []).map((r) => `${r.id}@${r.bin}:${r.name}`).sort().join(' ');
    check(A, 'a reload restores the pinned markers with their names', after === kept && re.list.length === 2, `before ${kept}; after ${after}`);
    g = await geom(page);

    // 7. The exports: SVG and PDF hold both pinned markers and A and B (by text and count) and the band.
    const names = (re.rows ?? []).map((r) => r.name || r.id.toUpperCase());
    const fab = await page.evaluate(() => { const o = document.querySelector('[data-testid=fft-cursors]'); return [Number(o.dataset.a), Number(o.dataset.b)]; });
    const fa = fab[0] * df;
    const fb = fab[1] * df;
    const svg = await download(page, 'SVG');
    const svgText = svg.bytes.toString('utf8');
    const sm = marksIn(svgTexts(svgText), names, fa, fb);
    const bandSvg = (svgText.match(/fill-opacity="0\.12"|opacity="0\.12"/g) ?? []).length;
    check(A, 'the SVG export holds both pinned markers (a caption each), A and B (a pill and a badge each) and the band between them',
      sm.captions.every((c) => c === 1) && sm.pillA === 1 && sm.pillB === 1 && sm.badgeA === 1 && sm.badgeB === 1 && sm.badges === 2 && bandSvg >= 1,
      `${svg.name}: captions ${names.map((nm, i) => `"${nm}" ×${sm.captions[i]}`).join(', ')}; pills A ×${sm.pillA} B ×${sm.pillB}; badges A ×${sm.badgeA} B ×${sm.badgeB}; band fills ${bandSvg}`);
    const pdf = await download(page, 'Vector PDF');
    const pm = marksIn(pdfTexts(pdf.bytes), names, fa, fb);
    check(A, 'the PDF export holds both pinned markers (a caption each) and A and B (a pill and a badge each)',
      pm.captions.every((c) => c === 1) && pm.pillA === 1 && pm.pillB === 1 && pm.badgeA === 1 && pm.badgeB === 1 && pm.badges === 2,
      `${pdf.name}: captions ${names.map((nm, i) => `"${nm}" ×${pm.captions[i]}`).join(', ')}; pills A ×${pm.pillA} B ×${pm.pillB}; badges A ×${pm.badgeA} B ×${pm.badgeB}`);
    if (process.env.UI_SHOTS) {
      const png = await download(page, 'PNG (300 dpi)');
      copyFileSync(png.path, join(process.env.UI_SHOTS, 'fft-U3c-export.png'));
    }

    // 8. U4d-1 (D38): the headline figures are the strip's tiles above the plot (the five metric chips went): the
    // results rail's numbers exactly; the band chips stay, as the Cursors tab words them.
    await dockTab(page, 'cursors');
    await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=fft-cursors-tab]')?.dataset.fresh === '1'), 8000);
    await waitFor(page, () => page.evaluate(() => !!document.querySelector('[data-testid=fft-chip-band-power]')), 4000);
    const chips = await page.evaluate(() => {
      const norm = (s) => (s ?? '').replace(/\s+/g, '');
      const out = [];
      for (const c of document.querySelectorAll('[data-testid=fft-strip-row] button[data-figure], [data-testid=fft-chips] button')) {
        let want = null;
        if (c.dataset.figure) want = document.querySelector(`[data-testid=fft-results-list] [data-testid=fft-result-row][data-metric="${c.dataset.figure}"] [data-part=value]`)?.textContent ?? null;
        else if (c.dataset.testid === 'fft-chip-band-power') want = (document.querySelector('[data-testid=fft-cursor-power]')?.textContent ?? '').split(' (')[0];
        else if (c.dataset.testid === 'fft-chip-band-snr') want = document.querySelector('[data-testid=fft-cursor-snr]')?.textContent ?? null;
        out.push({ id: c.dataset.figure ?? c.dataset.testid.slice(9), value: c.dataset.value, want, same: want !== null && norm(want) === norm(c.dataset.value) });
      }
      return out;
    });
    const ids = chips.map((c) => c.id).join(' ');
    check(A, "the headline strip's tiles show SNR, SINAD, ENOB, SFDR, THD and f₀ exactly as the results rail does, and the band chips the band power and SNR as the Cursors tab does (U4d-1: no metric chip left)",
      ids === 'M-SNR M-SNDR M-ENOB M-SFDR M-THD M-FUND band-power band-snr' && chips.every((c) => c.same), chips.map((c) => `${c.id} "${c.value}"${c.same ? '' : ` vs "${c.want}"`}`).join('; '));

    // 9. A tile or chip opens its row and flashes it: the SFDR tile in Results (the pane closed first), the band power
    // chip in the Cursors tab.
    const rightOpen = () => page.evaluate(() => document.querySelector('[data-testid=fft-shell]').hasAttribute('data-right-open'));
    if (await rightOpen()) await page.locator('[data-testid=fft-toggle-right]').click();
    const closed = !(await rightOpen());
    await dockTab(page, 'harmonics');
    await page.locator('[data-testid=fft-tile-M-SFDR]').click();
    const fl1 = await waitFor(page, () => page.waitForTimeout(350).then(() => page.evaluate(() => {
      const r = document.querySelector('[data-testid=fft-results-list] [data-testid=fft-result-row][data-metric="M-SFDR"]');
      if (!r || r.dataset.flash !== '1') return null;
      const b = r.getBoundingClientRect();
      return { inView: b.top >= 0 && b.bottom <= innerHeight && b.width > 0, rect: [b.left, b.top, b.right, b.bottom].map(Math.round).join(','), vh: innerHeight };
    })), 3000);
    const open1 = await rightOpen();
    await page.locator('[data-testid=fft-chip-band-power]').click();
    const fl2 = await waitFor(page, () => page.evaluate(() => {
      const tr = document.querySelector('[data-testid=fft-cursor-power]')?.closest('tr');
      return tr && tr.dataset.flash === '1' && document.querySelector('[data-testid=fft-dock-panel]')?.dataset.tab === 'cursors' ? true : null;
    }), 3000);
    check(A, 'a tile or chip opens its row (the SFDR tile: the closed Results pane; the band power chip: the dock at Cursors), scrolls to it and flashes it',
      closed && open1 && !!fl1 && fl1.inView && !!fl2, `Results closed ${closed} → open ${open1}, SFDR row flash ${fl1 ? `in view ${fl1.inView} (${fl1.rect} of ${fl1.vh})` : 'none'}; band row flash ${!!fl2}`);

    // 10. The chips sit above the X axis and its badges, inside the plot area; none on Time, Window and Harmonics (the
    // band chips never were; U4d-1 took the metric chips that showed there).
    const box = await page.evaluate(() => {
      const c = document.querySelector('[data-testid=fft-plot] canvas').getBoundingClientRect();
      const [x, y, w, h] = document.querySelector('[data-testid=fft-plot]').dataset.area.split(',').map(Number);
      const chips = document.querySelector('[data-testid=fft-chips]').getBoundingClientRect();
      const legend = document.querySelector('[data-testid=fft-legend]');
      const lb = legend && legend.getClientRects().length ? legend.getBoundingClientRect() : null;
      const over = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      return { bottom: chips.bottom, top: chips.top, left: chips.left, right: chips.right, axis: c.top + y + h, areaTop: c.top + y, areaLeft: c.left + x, areaRight: c.left + x + w, legend: lb ? over(chips, lb) : false };
    });
    const hidden = {};
    for (const v of ['time', 'window', 'harmonics']) {
      await page.locator(`[data-testid=fft-plot-tab-${v}]`).click();
      await page.waitForTimeout(400);
      hidden[v] = await page.evaluate(() => !document.querySelector('[data-testid=fft-chips]'));
    }
    await page.locator('[data-testid=fft-plot-tab-spectrum]').click();
    await page.waitForTimeout(300);
    check(A, 'the chips lie inside the plot area above the X axis (bounding boxes), off the legend, and are not shown on Time, Window and Harmonics',
      box.bottom <= box.axis + 0.5 && box.top >= box.areaTop && box.left >= box.areaLeft && box.right <= box.areaRight + 0.5 && !box.legend && hidden.time && hidden.window && hidden.harmonics,
      `chips ${box.top.toFixed(1)}–${box.bottom.toFixed(1)} px, x ${box.left.toFixed(0)}–${box.right.toFixed(0)}; the X axis at ${box.axis.toFixed(1)}, area ${box.areaLeft.toFixed(0)}–${box.areaRight.toFixed(0)}; over the legend ${box.legend}; hidden on Time ${hidden.time}, Window ${hidden.window}, Harmonics ${hidden.harmonics}`);

    // 11. A new fs: a marker keeps its frequency (re-binned), those beyond are listed hidden with the note; Undo gives them back.
    await dockTab(page, 'markers');
    const before = (await pins(page)).rows;
    await page.mouse.move(pageXOf(g, k0 * df) + 1, pageY(g, 0.6));
    await page.waitForTimeout(120);
    await page.keyboard.press('m');
    await until(page, (x) => x.rows?.length === 3);
    const fsNew = 400_000;
    await retype(page, '#fft-fs', String(fsNew));
    await idle(page, 30_000, (d) => Number(d.df) !== df);
    const moved = await until(page, (x) => x.rows?.some((r) => r.dropped) && /beyond the new range/.test(x.note), 6000);
    const dfNew = Number((await shell(page)).df);
    const tone = moved.rows.find((r) => !r.dropped);
    await undoButton(page);
    await idle(page, 30_000, (d) => Number(d.df) === df);
    const restored = await until(page, (x) => x.rows?.length === 3 && x.rows.every((r) => !r.dropped), 6000);
    check(A, 'a new fs keeps a marker at its frequency (re-binned), lists those beyond the spectrum as hidden with the note on the status line; Undo gives them back',
      before.length === 2 && !!tone && tone.bin === Math.round((k0 * df) / dfNew) && Math.abs(tone.f - k0 * df) <= dfNew / 2 && moved.rows.filter((r) => r.dropped).length === 2 && restored.rows.length === 3 && !restored.note,
      `at ${fsNew} Hz: kept ${tone ? `${tone.id} bin ${tone.bin} (${tone.f.toFixed(1)} Hz, was ${(k0 * df).toFixed(1)})` : 'none'}, hidden ${moved.rows.filter((r) => r.dropped).map((r) => r.id).join(', ')}, "${moved.note}"; after Undo ${restored.rows?.length} shown, note "${restored.note}"`);
  } finally {
    await closeArea(A, context, page);
  }
}

/** The shots: two pinned markers, A and B with the band, the chips, in Light and then High contrast. */
async function shots(browser, base) {
  if (!process.env.UI_SHOTS) return;
  const { context, page } = await openArea(browser, base, `${A}-shots`, { viewport: VIEW, init: [stored('site.theme', 'light')] });
  try {
    await openWav(page, 'tone-harm');
    await pick(page, 'fft-est', 'dft');
    await idle(page, 30_000, (d) => d.estimator === 'dft');
    await page.waitForTimeout(300);
    const sh = await shell(page);
    const k0 = Number(sh.toneBin);
    const df = Number(sh.df);
    const g = await geom(page);
    for (const k of [3 * k0, HARM.spurBin]) {
      await page.mouse.move(pageXOf(g, k * df) + 1, pageY(g, 0.6));
      await page.waitForTimeout(120);
      await page.keyboard.press('m');
    }
    await page.keyboard.down('Alt');
    await page.mouse.move(pageXOf(g, (k0 - 300) * df), pageY(g, 0.5));
    await page.keyboard.press('c');
    await page.mouse.move(pageXOf(g, (2 * k0 + 300) * df), pageY(g, 0.5));
    await page.keyboard.press('Shift+C');
    await page.keyboard.up('Alt');
    await dockTab(page, 'markers');
    await page.mouse.move(10, 10);
    await waitFor(page, () => page.evaluate(() => !!document.querySelector('[data-testid=fft-chip-band-power]')), 6000);
    await page.waitForTimeout(400);
    await shot(page, 'fft-U3c-markers-light.png');
    await page.locator('[data-testid=fft-title-bar] button[aria-label="High contrast"]').click();
    await page.waitForTimeout(800);
    await shot(page, 'fft-U3c-markers-hc.png');
  } finally {
    await closeArea(`${A}-shots`, context, page);
  }
}

export async function runMarkers(browser, base) {
  await harm(browser, base);
  await shots(browser, base);
}
