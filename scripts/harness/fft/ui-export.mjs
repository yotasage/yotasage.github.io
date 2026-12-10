// Area `export` of `npm run ui` (E1d-1, docs/fft/notes-E1d-1.md): the FFT tool's Export dialog
// (components/Fft/export/ExportDialog.tsx). On the 12-bit ADC example at 1440×900:
// - B-JS: the dialog is not among the first load's scripts (the served document's own scripts carry none of its words);
// - it opens three ways, the toolbar's Export…, Ctrl+E (the focus on the plot) and the palette's Export, each with the
//   focus moving into the dialog and back to what had it when it closes (Escape, the close button);
// - the IEEE one-column preset: the preview is the printed size (252 pt = 336 CSS px at 96 DPI), the PNG 2100 × 1500
//   px (600 DPI), the PDF 252 × 180 pt (read with pdf.js, pdf-read.mjs, STIX Two embedded) and the SVG 252pt × 180pt;
// - the setup is remembered over a reload (the plotter's shared key `ys.plotter.exportSetup.v1`);
// - every format downloads with its file name (`<data>_<view>` and the format's ending, as the Export menu's were; a
//   typed name too), the Default PNG at the plotter's preset size (3000 × 2250), the ZIPs with their members;
// - the wait: at 20× CPU slowdown the bundle's wait shows in the dialog with its share and Cancel and on the page's
//   floating wait (kind `export`); Cancel stops it with no file and says so.
import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { check, closeArea, closeExport, EXPORT_DIALOG, exportFigure, guard, openArea, openExport, waitFor } from './ui-lib.mjs';
import { readPdf } from './pdf-read.mjs';

const A = 'export';
const VIEW = { width: 1440, height: 900 };
const KEY = 'ys.plotter.exportSetup.v1';
const PALETTE = '[data-testid=site-command-palette]';

const dialog = (page) => page.evaluate((sel) => { const e = document.querySelector(sel); return e ? { ...e.dataset } : null; }, EXPORT_DIALOG);
const focusAt = (page) => page.evaluate((sel) => {
  const a = document.activeElement;
  return { id: a?.dataset?.testid ?? a?.id ?? a?.tagName ?? '', inside: !!a?.closest(sel), tag: a?.tagName ?? '' };
}, EXPORT_DIALOG);
/** Waits until the dialog is open with its figure, then reads where the focus is. */
async function openedFocus(page) {
  await page.waitForSelector(`${EXPORT_DIALOG}[data-figure=ready]`, { timeout: 30_000 });
  await waitFor(page, async () => (await focusAt(page)).inside, 3000);
  return focusAt(page);
}
const gone = (page) => page.waitForSelector(EXPORT_DIALOG, { state: 'detached', timeout: 5000 }).then(() => true, () => false);
const pngSize = (b) => ({ w: b.readUInt32BE(16), h: b.readUInt32BE(20) });
async function saved(dl) {
  const path = await dl.path();
  return { name: dl.suggestedFilename(), bytes: readFileSync(path) };
}

async function firstLoad(page) {
  const r = await page.evaluate(async () => {
    const html = await fetch(location.href).then((x) => x.text());
    const own = [...new Set(html.match(/\/_next\/static\/[^"']+\.js/g) ?? [])];
    const texts = await Promise.all(own.map((s) => fetch(s).then((x) => x.text())));
    return { n: own.length, hit: texts.filter((t) => t.includes('fft-export-dialog') || t.includes('fft.export.waitSave')).length, button: texts.some((t) => t.includes('fft-export-open')) };
  });
  check(A, 'B-JS: the Export dialog and its words are not among the first load\'s scripts; the Export button is', r.n > 0 && r.hit === 0 && r.button, `${r.n} scripts in the document, ${r.hit} with the dialog, button ${r.button}`);
}

async function openings(page) {
  // The toolbar's Export… button.
  await page.locator('[data-testid=fft-export-open]').click();
  const f1 = await openedFocus(page);
  await page.keyboard.press('Escape');
  const g1 = await gone(page);
  const b1 = await focusAt(page);
  // Ctrl+E with the focus on the plot.
  const canvas = page.locator('[data-testid=fft-plot] canvas');
  await canvas.focus();
  await page.keyboard.press('Control+e');
  const f2 = await openedFocus(page);
  await page.locator('[data-testid=fft-export-close]').click();
  const g2 = await gone(page);
  const b2 = await focusAt(page);
  // The palette's Export (the key table's row, running Ctrl+E's action), with the focus on the plot before.
  await canvas.focus();
  let ran = false;
  for (let i = 0; i < 10 && !ran; i++) {
    await page.keyboard.press('Control+k');
    if (!(await page.locator(`${PALETTE} [data-section=page]`).waitFor({ timeout: 1500 }).then(() => true, () => false))) { await page.keyboard.press('Escape'); continue; }
    ran = await page.$$eval(`${PALETTE} [data-section=page] [role=option]`, (bs) => {
      const b = bs.find((x) => x.textContent.slice(0, x.textContent.length - (x.querySelector('kbd')?.textContent.length ?? 0)) === 'Export');
      b?.click();
      return !!b;
    });
  }
  const f3 = ran ? await openedFocus(page) : { inside: false, id: 'no palette row' };
  await page.keyboard.press('Escape');
  const g3 = await gone(page);
  const b3 = await focusAt(page);
  const ok = f1.inside && g1 && b1.id === 'fft-export-open' && f2.inside && g2 && b2.tag === 'CANVAS' && ran && f3.inside && g3 && b3.tag === 'CANVAS';
  check(A, 'the dialog opens from the toolbar\'s Export…, Ctrl+E and the palette\'s Export, the focus moving in and back (to Export, to the plot, to the plot)', ok,
    `button: in ${f1.inside} (${f1.id}), closed ${g1}, back on ${b1.id}; Ctrl+E: in ${f2.inside}, closed ${g2}, back on ${b2.tag}; palette: row ${ran}, in ${f3.inside}, closed ${g3}, back on ${b3.tag} ${b3.id}`);
}

async function ieee(page) {
  await openExport(page);
  await page.locator('#export-size-preset').selectOption('ieee-single');
  await page.waitForSelector(`${EXPORT_DIALOG}[data-preset=ieee-single][data-figure=ready][data-preview=ready]`, { timeout: 30_000 });
  await page.waitForTimeout(200);
  const d = await dialog(page);
  const pv = await page.locator('[data-testid=fft-export-preview]').evaluate((c) => ({ css: c.getBoundingClientRect().width, w: c.width, h: c.height, dpr: devicePixelRatio }));
  const dims = (await page.locator('[data-testid=fft-export-dims]').innerText()).replace(/\s+/g, ' ');
  const pOk = Math.abs(pv.css - 336) <= 1 && Math.abs(pv.w - 336 * pv.dpr) <= 2 && Math.abs(pv.h - 240 * pv.dpr) <= 2 && d['previewCss'] === '336';
  const png = await saved(await exportFigure(page, 'png', { keep: true }));
  const ps = pngSize(png.bytes);
  const pdf = await readPdf(new Uint8Array((await saved(await exportFigure(page, 'pdf', { keep: true }))).bytes));
  const svg = (await saved(await exportFigure(page, 'svg', { keep: true }))).bytes.toString('utf8');
  const svgSize = /<svg[^>]*\swidth="([^"]+)" height="([^"]+)"/.exec(svg)?.slice(1).join(' × ') ?? 'none';
  const stix = pdf.fonts.some((f) => /stix/i.test(f.name) && f.embedded);
  const ok = pOk && ps.w === 2100 && ps.h === 1500 && Math.abs(pdf.w - 252) < 0.01 && Math.abs(pdf.h - 180) < 0.01 && stix && svgSize === '252pt × 180pt' && /2100 × 1500 px at 600 DPI/.test(dims);
  check(A, 'IEEE one column: the preview at its printed size (336 CSS px), the PNG 2100 × 1500 px, the PDF 252 × 180 pt with STIX Two embedded, the SVG 252pt × 180pt', ok,
    `preview ${pv.css.toFixed(1)} CSS px, ${pv.w} × ${pv.h} px at dpr ${pv.dpr}; dims "${dims}"; PNG ${ps.w} × ${ps.h}; PDF ${pdf.w} × ${pdf.h} pt, fonts ${pdf.fonts.map((f) => `${f.name}${f.embedded ? '' : ' (not embedded)'}`).join(', ')}; SVG ${svgSize}; labels hidden ${d.labelsHidden}`);
  await closeExport(page);
}

async function remembered(page) {
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-testid=fft-plot] canvas', { timeout: 60_000 });
  await openExport(page);
  const d = await dialog(page);
  const sel = await page.locator('#export-size-preset').inputValue();
  const stored = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.preset ?? null, KEY);
  check(A, 'the setup is remembered over a reload (the plotter\'s shared key)', d.preset === 'ieee-single' && sel === 'ieee-single' && stored === 'ieee-single', `dialog ${d.preset}, field ${sel}, ${KEY} ${stored}`);
  // Back to the Default for the files below.
  await page.locator('#export-size-preset').selectOption('screen');
  await page.waitForSelector(`${EXPORT_DIALOG}[data-preset=screen][data-figure=ready]`, { timeout: 30_000 });
  await closeExport(page);
}

async function files(page) {
  await openExport(page);
  const base = await page.locator('[data-testid=fft-export-name]').inputValue();
  const want = { png: `${base}.png`, svg: `${base}.svg`, pdf: `${base}.pdf`, bundle: `${base}_bundle.zip`, tikz: `${base}.tex`, mpl: `${base}_matplotlib.zip` };
  const got = [];
  const bad = [];
  for (const [fmt, name] of Object.entries(want)) {
    const f = await saved(await exportFigure(page, fmt, { keep: true }));
    let extra = '';
    if (fmt === 'png') { const s = pngSize(f.bytes); extra = ` ${s.w}×${s.h}`; if (s.w !== 3000 || s.h !== 2250) bad.push(`Default PNG ${s.w}×${s.h}`); }
    if (fmt === 'bundle' || fmt === 'mpl') {
      const members = Object.keys(unzipSync(new Uint8Array(f.bytes)));
      extra = ` [${members.join(', ')}]`;
      const need = fmt === 'bundle' ? ['.pdf', '.svg', '.png', '.tex', '.py'] : ['.py'];
      for (const e of need) if (!members.some((m) => m.endsWith(e))) bad.push(`${fmt} has no ${e}`);
    }
    if (f.name !== name || f.bytes.length < 200) bad.push(`${fmt}: ${f.name} (${f.bytes.length} B), wanted ${name}`);
    got.push(`${f.name} ${f.bytes.length} B${extra}`);
  }
  const status = await page.locator('[data-testid=fft-export-status]').innerText();
  // A typed name.
  await page.locator('[data-testid=fft-export-name]').fill('my fig 1');
  const typed = (await exportFigure(page, 'svg', { keep: true })).suggestedFilename();
  if (typed !== 'my_fig_1.svg') bad.push(`typed name gave ${typed}`);
  check(A, 'every format downloads with its file name (<data>_<view> and the format\'s ending; a typed name too), the Default PNG 3000 × 2250, the ZIPs with their members, and the dialog says what it saved', bad.length === 0 && /Saved/.test(status),
    `${bad.join('; ') || got.join(', ')}; typed ${typed}; status "${status}"`);
  await closeExport(page);
}

async function slow(page) {
  await openExport(page);
  await page.locator('#export-size-preset').selectOption('ieee-single');
  await page.waitForSelector(`${EXPORT_DIALOG}[data-preset=ieee-single][data-figure=ready][data-preview=ready]`, { timeout: 30_000 });
  await page.locator('[data-testid=fft-export-fmt-bundle]').click();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 20 });
  const seen = { row: '', progress: [], page: '', cancel: false };
  try {
    const dl = page.waitForEvent('download', { timeout: 180_000 });
    await page.locator('[data-testid=fft-export-download]').click();
    const t0 = Date.now();
    while (Date.now() - t0 < 120_000) {
      const s = await page.evaluate(() => {
        const r = document.querySelector('[data-testid=fft-export-wait]');
        const w = document.querySelector('[data-testid=fft-wait]');
        return { row: r?.textContent ?? '', p: r?.dataset.progress ?? '', page: w && w.dataset.shown === 'true' && w.dataset.kind === 'export' ? w.textContent : '', cancel: !!document.querySelector('[data-testid=fft-export-cancel]'), busy: !!document.querySelector('[data-testid=fft-export-download]:disabled') };
      });
      if (s.row) seen.row = s.row;
      if (s.p !== '') seen.progress.push(Number(s.p));
      if (s.page) seen.page = s.page;
      if (s.cancel) seen.cancel = true;
      if (!s.busy && Date.now() - t0 > 300) break;
      await page.waitForTimeout(100);
    }
    const f = await dl;
    const name = f.suggestedFilename();
    const rising = seen.progress.length >= 2 && seen.progress[seen.progress.length - 1] > seen.progress[0];
    check(A, 'a slow export (20× CPU, the IEEE bundle) shows its wait in the dialog with its share rising and Cancel, and on the page\'s floating wait', /Saving the figure as Publication bundle/.test(seen.row) && rising && seen.cancel && /Publication bundle/.test(seen.page) && name.endsWith('_bundle.zip'),
      `dialog "${seen.row.slice(0, 80)}", shares ${seen.progress.length ? `${seen.progress[0]}…${seen.progress[seen.progress.length - 1]} %` : 'none'}, Cancel ${seen.cancel}; page "${seen.page.slice(0, 60)}"; saved ${name}`);
    // Cancel: no file, and the dialog says so.
    let saved2 = false;
    const dl2 = page.waitForEvent('download', { timeout: 8000 }).then(() => (saved2 = true), () => {});
    await page.locator('[data-testid=fft-export-download]').click();
    await page.locator('[data-testid=fft-export-cancel]').waitFor({ timeout: 10_000 });
    await page.locator('[data-testid=fft-export-cancel]').click();
    await page.waitForSelector('[data-testid=fft-export-status][data-kind=error]', { timeout: 30_000 });
    const st = await page.locator('[data-testid=fft-export-status]').innerText();
    await dl2;
    check(A, 'Cancel stops the export: no file, and the dialog says it was cancelled', !saved2 && /cancelled/i.test(st), `file ${saved2}, status "${st}"`);
  } finally {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }).catch(() => {});
  }
  await page.locator('#export-size-preset').selectOption('screen');
  await closeExport(page);
}

export async function runExport(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW, downloads: true });
  try {
    await page.waitForSelector('[data-testid=fft-plot] canvas');
    await guard(A, 'first load', () => firstLoad(page));
    await guard(A, 'openings', () => openings(page));
    await guard(A, 'IEEE', () => ieee(page));
    await guard(A, 'remembered', () => remembered(page));
    await guard(A, 'files', () => files(page));
    await guard(A, 'slow', () => slow(page));
  } finally {
    await closeArea(A, context, page);
  }
}
