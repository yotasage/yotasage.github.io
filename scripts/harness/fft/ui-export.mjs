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
// E1d-2 (docs/fft/notes-E1d-2.md):
// - the caption, on by default: its whole text (the dialog's `fft-export-caption-text`) found in the SVG's text, the
//   PDF's text (pdf.js), the TikZ file's caption node and the matplotlib script's `fig.text` (and in the bundle's SVG,
//   TikZ and script), compared as their letters and digits (each format escapes in its own way); the PNG larger with it
//   than without; with the switch off none of it in any format; the switch remembered over a reload in the FFT's own
//   key (`ys.fft.exportCaption.v1`) and never in the shared setup;
// - at IEEE one column the note that the figure cuts the caption (6 lines) and Copy carrying the whole text, escaped
//   for LaTeX (read back through the escapes of lib/fft/export/escape.ts); no such note at the Default size;
// - the parity note: for every format its lines equal the plotter's `parityNotes` of the figure's features (read from
//   lib/plotter/scene/parity.ts's source: the bundle as PDF, the Matplotlib ZIP as python, `fonts` left out for SVG and
//   PDF with a publication font) in the plotter's words (lib/ui/i18n/plotterExport.ts's source).
// E1e (docs/fft/notes-E1e.md, P4, BL336):
// - the caption's default: with nothing stored it is on at the Default size and off at IEEE one column (which would
//   cut it) with the note that says why, nothing stored; a press is stored and wins at both sizes;
// - the Data group: the Results card's one "Export…" link opens the dialog at Results CSV with the figure's parts
//   hidden; each results format's file has today's name and the text of lib/fft/export/results.ts's writer called here
//   on the page's own result (through the harness's `window.__fft.exportData` hook); Copy carries the same text; the
//   toolbar's Export opens at the format chosen last;
// - the Compare formats: disabled with the reason while the dock's Compare tab is closed and while it has one dataset;
//   with a second dataset the Compare dock's link opens the dialog at Compare CSV, and both files equal the writer's.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { ROOT } from './lib.mjs';
import { tsImport } from 'tsx/esm/api';
import { check, closeArea, closeExport, EXPORT_DIALOG, exportData, exportFigure, guard, idle, openArea, openExport, openExportFrom, waitFor } from './ui-lib.mjs';
import { readPdf } from './pdf-read.mjs';

const A = 'export';
const VIEW = { width: 1440, height: 900 };
const KEY = 'ys.plotter.exportSetup.v1';
const PALETTE = '[data-testid=site-command-palette]';
const CAPTION_KEY = 'ys.fft.exportCaption.v1';

/** A text's letters and digits only (after LaTeX commands and Python escapes are taken out): each format escapes the
 *  caption its own way, and this is what every format must keep. NFKD makes f₀ an f0 (TikZ writes it `$_0$`). */
const skel = (s) => s.normalize('NFKD').replace(/\\(u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|N\{[^}]*\})/g, ' ').replace(/\\[a-zA-Z]+/g, ' ').replace(/[^A-Za-z0-9]/g, '');
const decodeXml = (s) => s.replace(/<[^>]+>/g, '').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
/** The SVG's drawn text, every `<text>` in document order. */
const svgText = (svg) => [...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map((m) => decodeXml(m[1])).join(' ');
/** The TikZ file's caption node's text (its lines joined), or null without one. */
const tikzCaption = (tex) => { const m = /% Caption\r?\n\\node\[[^\n]*?\] at \([^)]*\) \{(.*)\};/.exec(tex); return m ? m[1].replace(/ \\\\\{\} /g, ' ') : null; };
/** The matplotlib script's caption string (`fig.text` after `# Caption`), or null without one. */
const pyCaption = (py) => { const m = /# Caption\r?\nfig\.text\([^,]+, [^,]+, (.*), ha="left"/.exec(py); return m ? m[1].replace(/\\n/g, ' ') : null; };
/** Copy's LaTeX read back to text (lib/fft/export/escape.ts `escapeLatex` in reverse). */
const unLatex = (s) => s.replace(/\$\\delta\$/g, 'δ').replace(/\$\\pm\$/g, '±').replace(/\$\\cdot\$/g, '·').replace(/\$\\Omega\$/g, 'Ω').replace(/\$\\surd\$/g, '√').replace(/\$\\mu\$/g, 'µ').replace(/\$_0\$/g, '₀')
  .replace(/\\textasciicircum\{\}/g, '^').replace(/\\textasciitilde\{\}/g, '~').replace(/\\textbackslash\{\}/g, '\\').replace(/\\([{}$%&#_])/g, '$1');
const plain = (s) => s.replace(/\s+/g, ' ').replace(/−/g, '-').replace(/μ/g, 'µ').trim();

/** The plotter's parity matrix and its English words, read from their sources (the harness runs on plain Node). */
export function parityTable() {
  const src = readFileSync(join(ROOT, 'lib', 'plotter', 'scene', 'parity.ts'), 'utf8');
  const f0 = src.indexOf('PARITY_FEATURES = [');
  const feats = [...src.slice(f0, src.indexOf('] as const', f0)).matchAll(/'([A-Za-z]+)'/g)].map((m) => m[1]);
  const c0 = src.indexOf('const CELLS');
  const cells = {};
  for (const m of src.slice(c0, src.indexOf('\n};', c0)).matchAll(/^\s+([A-Za-z]+): \{([^}]*)\}/gm)) cells[m[1]] = Object.fromEntries([...m[2].matchAll(/([a-z]+): '(approx|none)'/g)].map((x) => [x[1], x[2]]));
  const w = readFileSync(join(ROOT, 'lib', 'ui', 'i18n', 'plotterExport.ts'), 'utf8');
  const enSrc = w.slice(w.indexOf('export const en'), w.indexOf('export const nb'));
  const unq = (v) => v.replace(/\\(.)/g, '$1');
  // Shared reasons are constants at the file's head (`const SERIES_EN = '…';`), used by name in the table.
  const consts = Object.fromEntries([...w.matchAll(/^const ([A-Z_]+) = '((?:[^'\\]|\\.)*)';$/gm)].map((m) => [m[1], unq(m[2])]));
  const words = Object.fromEntries([...enSrc.matchAll(/^\s+'([^']+)': (?:'((?:[^'\\]|\\.)*)'|([A-Z_]+)),$/gm)].map((m) => [m[1], m[3] ? consts[m[3]] : unq(m[2])]));
  /** `parityNotes(format, features)`: the cells that are not full, in the matrix's order, as the dialog words them. */
  const notes = (fmt, features) => feats.filter((f) => features.has(f) && cells[f]?.[fmt]).map((f) => ({
    parity: `${f}:${cells[f][fmt]}`,
    text: `${words[`plotter.export.feat.${f}`]} (${words[cells[f][fmt] === 'none' ? 'plotter.export.parityNone' : 'plotter.export.parityApprox']}): ${words[`plotter.export.why.${fmt}.${f}`]}`,
  }));
  return { feats, notes, words };
}
const PARITY_OF = { png: 'png', svg: 'svg', pdf: 'pdf', bundle: 'pdf', tikz: 'tikz', mpl: 'python' };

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
  await closeExport(page);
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

/** Every format's file at the dialog's present setup: the PNG's bytes, the SVG's and PDF's text, the TikZ file, the
 *  script, and the bundle's SVG, TikZ and script. */
async function allFormats(page) {
  const out = {};
  out.png = (await saved(await exportFigure(page, 'png', { keep: true }))).bytes;
  out.svg = svgText((await saved(await exportFigure(page, 'svg', { keep: true }))).bytes.toString('utf8'));
  out.pdf = (await readPdf(new Uint8Array((await saved(await exportFigure(page, 'pdf', { keep: true }))).bytes))).text;
  out.tikz = (await saved(await exportFigure(page, 'tikz', { keep: true }))).bytes.toString('utf8');
  const zip = unzipSync(new Uint8Array((await saved(await exportFigure(page, 'mpl', { keep: true }))).bytes));
  out.py = strFromU8(zip[Object.keys(zip).find((m) => m.endsWith('.py'))] ?? new Uint8Array());
  const b = unzipSync(new Uint8Array((await saved(await exportFigure(page, 'bundle', { keep: true }))).bytes));
  const member = (end) => strFromU8(b[Object.keys(b).find((m) => m.endsWith(end))] ?? new Uint8Array());
  out.bundle = { svg: svgText(member('.svg')), tikz: member('.tex'), py: member('.py') };
  return out;
}
/** Where `want` (a caption's letters and digits) is found in `f`'s formats. */
function found(f, want) {
  const has = (t) => t !== null && skel(t).includes(want);
  return {
    svg: has(f.svg), pdf: has(f.pdf), tikz: has(tikzCaption(f.tikz)), py: has(pyCaption(f.py)),
    bundleSvg: has(f.bundle.svg), bundleTikz: has(tikzCaption(f.bundle.tikz)), bundlePy: has(pyCaption(f.bundle.py)),
    tikzNode: f.tikz.includes('% Caption'), pyText: f.py.includes('# Caption'),
  };
}
const setCaption = async (page, on) => {
  const box = page.locator('[data-testid=fft-export-caption]');
  if ((await box.isChecked()) !== on) await box.click();
  await page.waitForSelector(`${EXPORT_DIALOG}[data-caption=${on ? 'on' : 'off'}][data-figure=ready]`, { timeout: 30_000 });
};

async function captions(page) {
  await openExport(page);
  const d = await dialog(page);
  const text = plain(await page.locator('[data-testid=fft-export-caption-text]').innerText());
  const want = skel(text);
  const noCut = await page.locator('[data-testid=fft-export-caption-cut]').count();
  const on = await allFormats(page);
  const fOn = found(on, want);
  const allOn = Object.values(fOn).every(Boolean);
  check(A, 'the caption is on by default, and its whole text is in every format: the SVG\'s and PDF\'s text, the TikZ caption node and the script\'s fig.text (the bundle\'s SVG, TikZ and script too); no cut note at the Default size',
    d.caption === 'on' && allOn && noCut === 0 && want.length > 40, `switch ${d.caption}, cut notes ${noCut}; found ${Object.entries(fOn).map(([k, v]) => `${k} ${v ? 'yes' : 'NO'}`).join(', ')}; caption "${text.slice(0, 120)}…" (${text.length} chars)`);
  await setCaption(page, false);
  const off = await allFormats(page);
  const fOff = found(off, want);
  const noneOff = Object.values(fOff).every((v) => !v);
  const grew = on.png.length > off.png.length;
  check(A, 'with the switch off no format holds the caption (no TikZ node, no fig.text, none of its text in the SVG or PDF); the PNG with the caption is larger than without',
    noneOff && grew && (await page.locator('[data-testid=fft-export-caption-text]').isVisible()), `found ${Object.entries(fOff).filter(([, v]) => v).map(([k]) => k).join(', ') || 'none'}; PNG ${on.png.length} B with, ${off.png.length} B without`);
  await closeExport(page);
  // Remembered over a reload, in the FFT's own key only.
  const reloadOpen = async () => {
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('[data-testid=fft-plot] canvas', { timeout: 60_000 });
    await openExport(page);
    return { d: (await dialog(page)).caption, box: await page.locator('[data-testid=fft-export-caption]').isChecked(), ...(await page.evaluate(([a, b]) => ({ mine: localStorage.getItem(a), shared: localStorage.getItem(b) }), [CAPTION_KEY, KEY])) };
  };
  const r1 = await reloadOpen();
  await setCaption(page, true);
  const r2 = await reloadOpen();
  check(A, 'the caption switch is remembered over a reload in the FFT\'s own key (off, then on again), never in the shared setup',
    r1.d === 'off' && !r1.box && r1.mine === '{"on":false}' && r2.d === 'on' && r2.box && r2.mine === '{"on":true}' && !/caption/i.test(`${r1.shared}${r2.shared}`),
    `after off: ${r1.d}, box ${r1.box}, ${CAPTION_KEY} ${r1.mine}; after on: ${r2.d}, box ${r2.box}, ${r2.mine}; ${KEY} ${String(r2.shared).slice(0, 80)}`);
  await closeExport(page);
}

async function cutAndCopy(page) {
  await openExport(page);
  await page.locator('#export-size-preset').selectOption('ieee-single');
  await page.waitForSelector(`${EXPORT_DIALOG}[data-preset=ieee-single][data-figure=ready]`, { timeout: 30_000 });
  const part = await page.locator('[data-testid=fft-export-caption-part]').evaluate((e) => ({ ...e.dataset }));
  const note = await page.locator('[data-testid=fft-export-caption-cut]').innerText().catch(() => '');
  const text = plain(await page.locator('[data-testid=fft-export-caption-text]').innerText());
  await page.evaluate(() => { navigator.clipboard.writeText = async (s) => { window.__copied = s; }; });
  await page.locator('[data-testid=fft-export-caption-copy]').click();
  const copied = await waitFor(page, () => page.evaluate(() => window.__copied ?? null), 3000);
  const back = typeof copied === 'string' ? plain(unLatex(copied)) : '';
  const svg = svgText((await saved(await exportFigure(page, 'svg', { keep: true }))).bytes.toString('utf8'));
  const cutInFile = svg.includes('…') && !skel(svg).includes(skel(text));
  check(A, 'IEEE one column: a note beside the switch says the figure cuts the caption (6 lines, ending in …) and Copy has all of it; Copy carries the whole text escaped for LaTeX',
    part.cut === '6' && /6/.test(note) && /Copy/.test(note) && cutInFile && back === text && !text.endsWith('…') && typeof copied === 'string' && copied !== text,
    `cut ${part.cut}, note "${note}"; the SVG cut ${cutInFile}; copied ${typeof copied === 'string' ? `${copied.length} chars, read back ${back === text ? 'equal to' : 'NOT equal to'} the shown ${text.length}` : 'nothing'}`);
  await page.locator('#export-size-preset').selectOption('screen');
  await page.waitForSelector(`${EXPORT_DIALOG}[data-preset=screen][data-figure=ready]`, { timeout: 30_000 });
  await closeExport(page);
}

async function parity(page) {
  const P = parityTable();
  await openExport(page);
  const bad = [];
  const seen = [];
  const one = async (preset) => {
    const pub = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.pubFont ?? null, KEY);
    for (const fmt of Object.keys(PARITY_OF)) {
      await page.locator(`[data-testid=fft-export-fmt-${fmt}]`).click();
      await page.waitForSelector(`${EXPORT_DIALOG}[data-format=${fmt}][data-figure=ready]`, { timeout: 30_000 });
      const feats = new Set(((await dialog(page)).features ?? '').split(' ').filter(Boolean));
      const pf = PARITY_OF[fmt];
      if (pub && (pf === 'svg' || pf === 'pdf')) feats.delete('fonts');
      const want = P.notes(pf, feats);
      const got = await page.locator('[data-testid=fft-export-parity] li').evaluateAll((ls) => ls.map((l) => ({ parity: l.dataset.parity, text: l.textContent.replace(/\s+/g, ' ').trim() })));
      const head = await page.evaluate(() => document.querySelector('[data-testid=fft-export-parity]')?.firstChild?.textContent ?? '');
      const label = await page.locator(`[data-testid=fft-export-fmt-${fmt}] span`).first().innerText();
      const headOk = want.length === 0 ? head === '' : head === P.words['plotter.export.parity'].replace('{format}', label);
      if (JSON.stringify(got) !== JSON.stringify(want) || !headOk) bad.push(`${preset} ${fmt}: ${got.map((g) => g.parity).join(',') || 'none'} (wanted ${want.map((g) => g.parity).join(',') || 'none'}; head "${head}")`);
      seen.push(`${preset} ${fmt} ${got.map((g) => g.parity.replace(':approx', '~').replace(':none', '×')).join(' ') || '—'}`);
      if (!feats.has('caption') && fmt === 'png') bad.push(`${preset}: the features lack caption (${[...feats].join(' ')})`);
    }
  };
  await one('Default');
  // The setup's fields are shown for the drawn formats only.
  await page.locator('[data-testid=fft-export-fmt-png]').click();
  await page.locator('#export-size-preset').selectOption('ieee-single');
  await page.waitForSelector(`${EXPORT_DIALOG}[data-preset=ieee-single][data-figure=ready]`, { timeout: 30_000 });
  await one('IEEE');
  check(A, 'the parity note: for every format its lines equal the plotter\'s parityNotes of the figure\'s features in its words (bundle as PDF, Matplotlib ZIP as python, fonts left out of SVG and PDF with IEEE\'s publication font)',
    bad.length === 0 && seen.length === 12, bad.join('; ') || seen.join('; '));
  await page.locator('[data-testid=fft-export-fmt-png]').click();
  await page.locator('#export-size-preset').selectOption('screen');
  await page.waitForSelector(`${EXPORT_DIALOG}[data-preset=screen][data-figure=ready]`, { timeout: 30_000 });
  await closeExport(page);
}

const DIALOG_HOOK = [() => { window.__fft = { commits: {} }; }, null];

async function captionDefault(page) {
  const state = async () => ({ ...(await dialog(page)), off: await page.locator('[data-testid=fft-export-caption-off]').innerText().catch(() => ''), cut: await page.locator('[data-testid=fft-export-caption-cut]').count(), mine: await page.evaluate((k) => localStorage.getItem(k), CAPTION_KEY) });
  const preset = async (p) => {
    await page.locator('#export-size-preset').selectOption(p);
    await page.waitForSelector(`${EXPORT_DIALOG}[data-preset=${p}][data-figure=ready]`, { timeout: 30_000 });
  };
  await page.evaluate((k) => localStorage.removeItem(k), CAPTION_KEY);
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-testid=fft-plot] canvas', { timeout: 60_000 });
  await openExport(page);
  await page.locator('[data-testid=fft-export-fmt-png]').click();
  await preset('screen');
  const atDefault = await state();
  await preset('ieee-single');
  const atIeee = await state();
  check(A, 'BL336: with no choice stored the caption is on at the Default size and off at IEEE one column, which would cut it, with a note saying why; nothing is stored',
    atDefault.caption === 'on' && atDefault.captionChoice === 'default' && atIeee.caption === 'off' && atIeee.captionChoice === 'default' && /Off at this size/.test(atIeee.off) && /Copy has the whole text/.test(atIeee.off) && atIeee.mine === null && atDefault.off === '',
    `Default: ${atDefault.caption} (${atDefault.captionChoice}); IEEE: ${atIeee.caption} (${atIeee.captionChoice}), note "${atIeee.off}"; ${CAPTION_KEY} ${atIeee.mine}`);
  await setCaption(page, true);
  const onIeee = await state();
  await preset('screen');
  const onDefault = await state();
  await setCaption(page, false);
  const offDefault = await state();
  await preset('ieee-single');
  const offIeee = await state();
  check(A, 'BL336: a press of the switch is stored and wins at every size (on: on at IEEE with the cut note and at the Default; off: off at both, no "off at this size" note)',
    onIeee.caption === 'on' && onIeee.cut === 1 && onIeee.mine === '{"on":true}' && onDefault.caption === 'on' && offDefault.caption === 'off' && offDefault.mine === '{"on":false}' && offIeee.caption === 'off' && offIeee.captionChoice === 'stored' && offIeee.off === '',
    `on: IEEE ${onIeee.caption} (cut notes ${onIeee.cut}), Default ${onDefault.caption}, ${onIeee.mine}; off: Default ${offDefault.caption}, IEEE ${offIeee.caption}, note "${offIeee.off}", ${offDefault.mine}`);
  await preset('screen');
  await closeExport(page);
  // The Default size and no stored choice again, as the area found them.
  await page.evaluate((k) => localStorage.removeItem(k), CAPTION_KEY);
}

/** The page's result and Compare rows the dialog writes from (the hook), typed arrays left out (the writers read none). */
const hookData = (page) => page.evaluate(() => {
  const strip = (v, d = 0) => {
    if (v === null || typeof v !== 'object') return v;
    if (ArrayBuffer.isView(v) || d > 12) return null;
    if (Array.isArray(v)) return v.map((x) => strip(x, d + 1));
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, strip(x, d + 1)]));
  };
  return strip(window.__fft?.exportData ?? null);
});

const DATA_NAMES = { 'results-csv': '_results.csv', 'results-json': '_results.json', 'results-tex': '_results.tex', 'results-md': '_results.md' };

async function dataFiles(page) {
  const RES = await tsImport('../../../lib/fft/export/results.ts', import.meta.url);
  const writer = { 'results-csv': RES.exportResultsCsv, 'results-json': RES.exportResultsJson, 'results-tex': RES.exportResultsLatex, 'results-md': RES.exportResultsMarkdown, 'compare-csv': RES.exportBatchCompareCsv, 'compare-tex': RES.exportBatchCompareLatex };
  // The Results card's one link: the dialog at Results CSV, its figure parts hidden.
  const oldButtons = await page.locator('[data-testid=fft-right-pane]').getByRole('button', { name: /^(CSV|JSON|LaTeX|Markdown)$/ }).count();
  await openExportFrom(page, 'results');
  const d = await dialog(page);
  const parts = await page.evaluate(() => ({
    name: !!document.querySelector('[data-testid=fft-export-name]'), caption: !!document.querySelector('[data-testid=fft-export-caption-part]'),
    preview: document.querySelector('[data-testid=fft-export-preview]')?.checkVisibility() ?? false, setup: !!document.querySelector('#export-size-preset'),
    file: document.querySelector('[data-testid=fft-export-data]')?.dataset.file ?? '', head: document.querySelector('[data-testid=fft-export-data-text]')?.textContent ?? '',
  }));
  const data = await hookData(page);
  const slug = (data?.result?.datasetName ?? '').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32) || 'fft';
  const csvLines = String(writer['results-csv'](data.result)).split(/\r?\n/);
  if (csvLines[csvLines.length - 1] === '') csvLines.pop();
  const firstLines = csvLines.slice(0, 24).join('\n');
  check(A, 'E1e (P4): the Results card has one "Export…" link and no CSV, JSON, LaTeX or Markdown button; it opens the dialog at Results CSV with the file\'s name and first lines in place of the preview, setup, caption and name field',
    oldButtons === 0 && d.format === 'results-csv' && d.kind === 'data' && !parts.name && !parts.caption && !parts.preview && !parts.setup && parts.file === `${slug}_results.csv` && parts.head === firstLines,
    `old buttons ${oldButtons}; format ${d.format} (${d.kind}); name field ${parts.name}, caption ${parts.caption}, preview shown ${parts.preview}, setup ${parts.setup}; file ${parts.file}; first lines ${parts.head === firstLines ? 'equal to' : 'NOT equal to'} the writer's`);
  // Every results format: today's file name, the writer's text.
  const bad = [];
  const got = [];
  for (const [fmt, end] of Object.entries(DATA_NAMES)) {
    const dl = await exportData(page, fmt, { keep: true });
    const name = dl.suggestedFilename();
    const text = readFileSync(await dl.path(), 'utf8');
    const want = writer[fmt](data.result);
    if (name !== `${slug}${end}`) bad.push(`${fmt}: ${name}`);
    if (text !== want) bad.push(`${fmt}: the file (${text.length} chars) is not the writer's (${want.length})`);
    got.push(`${name} ${text.length} chars`);
    await dl.delete().catch(() => {});
  }
  const status = await page.locator('[data-testid=fft-export-status]').innerText();
  // Copy: the text itself.
  await page.evaluate(() => { window.__copied = null; navigator.clipboard.writeText = async (x) => { window.__copied = x; }; });
  await page.locator('[data-testid=fft-export-copy]').click();
  const copied = await waitFor(page, () => page.evaluate(() => window.__copied), 3000);
  const copyOk = copied === writer['results-md'](data.result);
  await closeExport(page);
  // The toolbar's Export opens at the format chosen last.
  await openExport(page);
  const last = (await dialog(page)).format;
  await page.locator('[data-testid=fft-export-fmt-png]').click();
  await closeExport(page);
  check(A, 'E1e: every results format downloads with today\'s name (<data>_results.csv, .json, .tex, .md) and exactly the text of lib/fft/export/results.ts\'s writer on the page\'s result; Copy copies that text; the toolbar\'s Export opens at the format chosen last',
    bad.length === 0 && copyOk && last === 'results-md' && /Saved/.test(status), `${bad.join('; ') || got.join(', ')}; Copy ${copyOk ? 'equal' : `NOT equal (${String(copied).length} chars)`}; reopened at ${last}; status "${status}"`);
}

async function compareFormats(page) {
  const RES = await tsImport('../../../lib/fft/export/results.ts', import.meta.url);
  const why = async () => {
    const r = await page.evaluate(() => {
      const b = ['compare-csv', 'compare-tex'].map((f) => document.querySelector(`[data-testid=fft-export-fmt-${f}]`));
      return { shown: b.every((x) => x?.checkVisibility()), disabled: b.every((x) => x?.getAttribute('aria-disabled') === 'true' && !x.disabled), described: b.every((x) => x?.getAttribute('aria-describedby') === 'fft-export-compare-why'), why: document.querySelector('[data-testid=fft-export-compare-why]')?.textContent ?? '', compare: document.querySelector('[data-testid=fft-export-dialog]')?.dataset.compare };
    });
    await closeExport(page);
    return r;
  };
  // The dock's Compare tab closed.
  await openExport(page);
  const closed = await why();
  // Open with one dataset.
  if (!(await page.evaluate(() => document.querySelector('[data-testid=fft-shell]').hasAttribute('data-dock-open')))) await page.locator('[data-testid=fft-toggle-dock]').click();
  await page.locator('[data-testid=fft-dock-tab-compare]').click();
  await page.waitForSelector('[data-testid=fft-compare] [data-testid=fft-compare-row][data-state=done]', { timeout: 30_000 });
  const oldDock = await page.locator('[data-testid=fft-compare]').getByRole('button', { name: /comparison/i }).count();
  await openExport(page);
  const one = await why();
  check(A, 'E1e: the Compare formats are shown but disabled with their reason while the dock\'s Compare tab is closed and while it has one dataset; the dock has its one link and no CSV or LaTeX button',
    closed.shown && closed.disabled && closed.described && /Compare tab/.test(closed.why) && closed.compare === 'off' && one.shown && one.disabled && /two or more/.test(one.why) && oldDock === 0,
    `closed: shown ${closed.shown}, disabled ${closed.disabled}, "${closed.why}"; one dataset: disabled ${one.disabled}, "${one.why}"; old buttons in the dock ${oldDock}`);
  // A second dataset: the dock's link opens the dialog at Compare CSV.
  await page.locator('[data-testid=fft-left-pane]').getByRole('button', { name: 'Two-Tone IMD3', exact: true }).click();
  await idle(page, 30_000);
  await waitFor(page, () => page.evaluate(() => { const r = [...document.querySelectorAll('[data-testid=fft-compare-row]')]; return r.length === 2 && r.every((x) => x.dataset.state === 'done'); }), 30_000);
  await openExportFrom(page, 'compare');
  const d = await dialog(page);
  const data = await hookData(page);
  const bad = [];
  const got = [];
  for (const [fmt, name, w] of [['compare-csv', 'fft_compare.csv', RES.exportBatchCompareCsv], ['compare-tex', 'fft_compare.tex', RES.exportBatchCompareLatex]]) {
    const dl = await exportData(page, fmt, { keep: true });
    const text = readFileSync(await dl.path(), 'utf8');
    const want = w(data.compare);
    if (dl.suggestedFilename() !== name) bad.push(`${fmt}: ${dl.suggestedFilename()}`);
    if (text !== want) bad.push(`${fmt}: the file (${text.length} chars) is not the writer's (${want.length})`);
    got.push(`${dl.suggestedFilename()} ${text.split('\n').length} lines`);
    await dl.delete().catch(() => {});
  }
  await page.locator('[data-testid=fft-export-fmt-png]').click();
  await closeExport(page);
  check(A, 'E1e: with two datasets the Compare dock\'s link opens the dialog at Compare CSV; fft_compare.csv and fft_compare.tex are exactly the writer\'s text on the dock\'s two analysed rows',
    d.format === 'compare-csv' && d.compare === 'on' && data?.compare?.length === 2 && bad.length === 0, `format ${d.format}, compare ${d.compare}, rows ${data?.compare?.length}; ${bad.join('; ') || got.join(', ')}`);
}

export async function runExport(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW, downloads: true, init: [DIALOG_HOOK] });
  try {
    await page.waitForSelector('[data-testid=fft-plot] canvas');
    await guard(A, 'first load', () => firstLoad(page));
    await guard(A, 'openings', () => openings(page));
    await guard(A, 'IEEE', () => ieee(page));
    await guard(A, 'remembered', () => remembered(page));
    await guard(A, 'files', () => files(page));
    await guard(A, 'caption', () => captions(page));
    await guard(A, 'caption cut and Copy', () => cutAndCopy(page));
    await guard(A, 'parity', () => parity(page));
    await guard(A, 'slow', () => slow(page));
    await guard(A, 'caption default', () => captionDefault(page));
    await guard(A, 'data files', () => dataFiles(page));
    await guard(A, 'compare formats', () => compareFormats(page));
  } finally {
    await closeArea(A, context, page);
  }
}
