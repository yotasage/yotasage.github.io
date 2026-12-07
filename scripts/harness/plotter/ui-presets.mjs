// npm run ui, areas "presets" and "presetsnb" (E3b): the Export dialog's publication presets. On the preset plot:
// IEEE one column at 96 DPI, the preview canvas's pixels equal the downloaded PNG's decoded pixels (both decoded in the
// browser, compared byte for byte); the PDF read by pdf.js (an independent reader) is 252 pt wide and its text is 8 pt
// (each text item's size from its transform, which includes the content's `cm`), in embedded STIX Two Text; the SVG is
// 252 pt wide with @font-face rules; the publication bundle ZIP holds the PDF, SVG, PNG, TikZ, script and data; the
// setup is remembered across a reload and Reset goes back to the default (and forgets it); the PDF parity note does
// not call the fonts approximate with a publication font. In Norwegian at phone width: the words, the thesis preset's
// size in mm, and nothing wider than the dialog.

import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { HERE, expect, note, section } from './lib.mjs';
import { closeArea, openArea } from './ui-lib.mjs';

const DIR = join(HERE, 'out', 'ui-downloads', 'presets');
const MODAL = '[data-testid=plotter-export-modal]';
const KEY = 'ys.plotter.exportSetup.v1';

async function download(page, fmt) {
  await page.click(`[data-testid=export-fmt-${fmt}]`);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-testid=export-download-btn]')]);
  const file = join(DIR, `${Date.now()}-${dl.suggestedFilename()}`);
  await dl.saveAs(file);
  return { bytes: readFileSync(file), name: dl.suggestedFilename() };
}

/** Waits until the preview canvas is `w` × `h` and its pixels stopped changing (at most 15 s); its size. */
async function previewSettled(page, w, h) {
  let last = '';
  for (let i = 0; i < 60; i++) {
    const s = await page.evaluate(() => {
      const c = document.querySelector('[data-testid=plotter-export-modal] canvas');
      if (!c || !c.width) return '';
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let x = 2166136261;
      for (let k = 0; k < d.length; k += 5) x = Math.imul(x ^ d[k], 16777619) >>> 0;
      return `${c.width}x${c.height}:${x}`;
    });
    if (s && s.startsWith(`${w}x${h}:`) && s === last) return s;
    last = s;
    await page.waitForTimeout(250);
  }
  return last;
}

/** The PNG decoded in the browser against the preview canvas's pixels: sizes and the number of differing bytes. */
function comparePng(page, png) {
  return page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    const cx = c.getContext('2d');
    cx.drawImage(bmp, 0, 0);
    const a = cx.getImageData(0, 0, c.width, c.height).data;
    const pv = document.querySelector('[data-testid=plotter-export-modal] canvas');
    const b = pv.getContext('2d').getImageData(0, 0, pv.width, pv.height).data;
    let diff = 0;
    let max = 0;
    if (a.length === b.length) for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { diff++; max = Math.max(max, Math.abs(a[i] - b[i])); }
    return { png: `${bmp.width}x${bmp.height}`, preview: `${pv.width}x${pv.height}`, bytes: a.length, diff, max, dpr: devicePixelRatio };
  }, png.toString('base64'));
}

/** pdf.js's view of a PDF: page size, each text item's size in points, the fonts its text uses. */
async function readPdf(bytes) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), disableFontFace: true, useSystemFonts: false, verbosity: 0, isEvalSupported: false, fontExtraProperties: true });
  const doc = await task.promise;
  const pg = await doc.getPage(1);
  const [x0, y0, x1, y1] = pg.view;
  const items = (await pg.getTextContent()).items.filter((it) => it.str.trim());
  const sizes = items.map((it) => Math.hypot(it.transform[0], it.transform[1]));
  const ops = await pg.getOperatorList();
  const ids = new Set();
  for (let i = 0; i < ops.fnArray.length; i++) if (ops.fnArray[i] === pdfjs.OPS.setFont) ids.add(ops.argsArray[i][0]);
  const fonts = [...ids].map((id) => { const f = pg.commonObjs.get(id); return { name: f.name, missing: !!f.missingFile || !!f.isInvalidPDFjsFont }; });
  await task.destroy();
  return { w: x1 - x0, h: y1 - y0, sizes, fonts };
}

async function openExport(page) {
  // At phone width the Export button is in the More panel: Ctrl+E opens the dialog there too.
  if (await page.locator('[data-testid=plotter-open-export]').isVisible().catch(() => false)) await page.click('[data-testid=plotter-open-export]');
  else await page.keyboard.press('Control+e');
  await page.locator(MODAL).waitFor({ timeout: 10000 });
}

async function setField(page, id, value) {
  await page.fill(id, value);
  await page.press(id, 'Enter');
}

export async function runPresets(browser, base) {
  section('presets');
  rmSync(DIR, { recursive: true, force: true });
  mkdirSync(DIR, { recursive: true });
  const { context, page } = await openArea(browser, base, 'presets');
  try {
    await openExport(page);
    await page.click('[data-testid=export-fmt-png]');
    const reset0 = await page.locator('[data-testid=export-setup-reset]').count();
    await page.selectOption('#export-size-preset', 'ieee-single');
    const dims = await page.locator('[data-testid=export-dims]').innerText();
    expect('IEEE one column: 3.5 × 2.5 in (252 × 180 pt), text 8 pt, STIX Two Text, Reset offered', [
      /3\.5 × 2\.5 in \(252 × 180 pt\)/.test(dims) ? '' : `dims "${dims}"`,
      /text 8 pt/.test(dims) ? '' : 'no "text 8 pt"',
      (await page.inputValue('#export-width')) === '3.5' ? '' : `width field ${await page.inputValue('#export-width')}`,
      (await page.inputValue('#export-pub-font')) === 'stix' ? '' : 'font not STIX Two Text',
      reset0 === 0 ? '' : 'Reset shown for the default',
      (await page.locator('[data-testid=export-setup-reset]').count()) === 1 ? '' : 'no Reset',
    ], dims.replace(/\s+/g, ' '));

    // The preview equals the PNG at 1× (96 DPI at a device pixel ratio of 1).
    await setField(page, '#export-dpi', '96');
    const preset = await page.inputValue('#export-size-preset');
    const k = 8 / 11;
    const w = Math.round((252 / k) * ((96 * k) / 72));
    const h = Math.round((180 / k) * ((96 * k) / 72));
    const settled = await previewSettled(page, w, h);
    const png = await download(page, 'png');
    const cmp = await comparePng(page, png.bytes);
    expect('the preview canvas and the exported PNG at 96 DPI have the same pixels, byte for byte', [
      cmp.dpr === 1 ? '' : `device pixel ratio ${cmp.dpr}`,
      cmp.png === `${w}x${h}` ? '' : `PNG ${cmp.png}, expected ${w}x${h}`,
      cmp.preview === cmp.png ? '' : `preview ${cmp.preview} (settled ${settled})`,
      cmp.diff === 0 ? '' : `${cmp.diff} of ${cmp.bytes} bytes differ (max ${cmp.max})`,
      preset === 'custom' ? '' : `the DPI edit left the preset "${preset}"`,
      /_96dpi\.png$/.test(png.name) ? '' : `name ${png.name}`,
    ], `${cmp.png}, ${cmp.bytes} bytes equal`);

    const pdf = await download(page, 'pdf');
    const r = await readPdf(pdf.bytes);
    const eight = r.sizes.filter((s) => Math.abs(s - 8) < 0.01).length;
    const hist = {};
    for (const s of r.sizes) hist[s.toFixed(2)] = (hist[s.toFixed(2)] ?? 0) + 1;
    expect('IEEE PDF read by pdf.js: 252 × 180 pt, every text 8 pt (reference lines and small labels too; only the title larger, ≤ 9 pt), set in embedded STIX Two Text', [
      Math.abs(r.w - 252) < 0.01 && Math.abs(r.h - 180) < 0.01 ? '' : `page ${r.w} × ${r.h}`,
      eight >= 8 && eight >= r.sizes.length * 0.75 ? '' : `sizes ${JSON.stringify(hist)}`,
      // CP3: no text below the preset's 8 pt (IEEE's minimum); only the title is larger.
      r.sizes.every((s) => s > 7.995 && s < 9.01) && r.sizes.filter((s) => Math.abs(s - 8) >= 0.01).length <= 1 ? '' : `sizes ${JSON.stringify(hist)}`,
      r.fonts.some((f) => /^[A-Z]{6}\+STIXTwoText-Regular$/.test(f.name)) ? '' : `fonts ${r.fonts.map((f) => f.name).join(', ')}`,
      r.fonts.some((f) => f.missing) ? 'a font without its file' : '',
    ], `${r.w} × ${r.h} pt; text sizes (pt: count) ${JSON.stringify(hist)}; ${r.fonts.map((f) => f.name).join(', ')}`);

    // E3a's note: with a publication font the PDF's fonts are not "approximately"; with the theme font they are.
    const parityStix = await page.locator('[data-parity^="fonts:"]').count();
    const svg = (await download(page, 'svg')).bytes.toString('utf8');
    expect('the SVG is 252 pt wide and embeds STIX Two Text', [
      /<svg [^>]*width="252pt" height="180pt"/.test(svg) ? '' : `head ${svg.slice(0, 160)}`,
      /@font-face\{font-family:"STIX Two Text"/.test(svg) ? '' : 'no @font-face of STIX Two Text',
    ], `${svg.length} characters`);

    const zip = await download(page, 'bundle');
    const files = unzipSync(new Uint8Array(zip.bytes));
    const names = Object.keys(files).sort();
    const want = ['waveform_figure.pdf', 'waveform_figure.py', 'waveform_figure.svg', 'waveform_figure.tex', 'waveform_figure_96dpi.png', 'waveform_figure_data.csv'];
    const ihdr = files['waveform_figure_96dpi.png'] ? new DataView(files['waveform_figure_96dpi.png'].buffer, files['waveform_figure_96dpi.png'].byteOffset) : null;
    expect('the publication bundle holds the PDF, SVG, PNG, TikZ, script and data of the preset', [
      JSON.stringify(names) === JSON.stringify(want) ? '' : `files ${names.join(', ')}`,
      zip.name === 'waveform_figure_publication.zip' ? '' : `name ${zip.name}`,
      ihdr && ihdr.getUint32(16) === w && ihdr.getUint32(20) === h ? '' : 'the PNG is not the preset size',
      files['waveform_figure.pdf'] && Buffer.from(files['waveform_figure.pdf'].subarray(0, 5)).toString() === '%PDF-' ? '' : 'no PDF',
      /width="252pt"/.test(Buffer.from(files['waveform_figure.svg'] ?? []).toString()) ? '' : 'the SVG is not the preset size',
    ], `${names.length} files, ${zip.bytes.length} bytes`);

    await page.selectOption('#export-pub-font', '');
    await page.click('[data-testid=export-fmt-pdf]');
    const parityTheme = await page.locator('[data-parity^="fonts:"]').count();
    await page.click('[data-testid=export-fmt-pdf]');
    expect('the PDF parity note lists the fonts as approximate with the theme font only', [parityStix === 0 ? '' : 'listed with STIX Two Text', parityTheme === 1 ? '' : 'not listed with the theme font']);

    // Remembered across a reload; Reset goes back to the default and forgets it.
    await setField(page, '#export-width', '3.6');
    await page.keyboard.press('Escape');
    const stored = await page.evaluate((k) => localStorage.getItem(k), KEY);
    await page.reload({ waitUntil: 'load' });
    await page.locator('[data-testid=plotter-open-export]').waitFor({ timeout: 20000 });
    await openExport(page);
    await page.click('[data-testid=export-fmt-png]');
    const back = { preset: await page.inputValue('#export-size-preset'), width: await page.inputValue('#export-width'), dpi: await page.inputValue('#export-dpi'), font: await page.inputValue('#export-pub-font') };
    await page.click('[data-testid=export-setup-reset]');
    const after = { preset: await page.inputValue('#export-size-preset'), width: await page.inputValue('#export-width'), stored: await page.evaluate((k) => localStorage.getItem(k), KEY), reset: await page.locator('[data-testid=export-setup-reset]').count() };
    await page.selectOption('#export-unit', 'mm');
    const mm = await page.inputValue('#export-width');
    expect('the setup is remembered across a reload; Reset restores the default and forgets it; sizes in mm', [
      stored && JSON.parse(stored).preset === 'custom' ? '' : `stored ${stored}`,
      back.preset === 'custom' && back.width === '3.6' && back.dpi === '96' && back.font === '' ? '' : `after reload ${JSON.stringify(back)}`,
      after.preset === 'screen' && after.width === '10' && after.stored === null && after.reset === 0 ? '' : `after Reset ${JSON.stringify(after)}`,
      mm === '254' ? '' : `10 in shown as ${mm} mm`,
    ], `reloaded ${JSON.stringify(back)}`);
    await page.selectOption('#export-unit', 'in');
    note('presets', 'files in out/ui-downloads/presets');
  } finally {
    await closeArea('presets', context, page);
  }
}

export async function runPresetsNb(browser, base) {
  section('presetsnb: the publication presets in Norwegian at phone width (E3b)');
  const prepare = (page) => page.evaluate(() => localStorage.setItem('site.lang', 'nb'));
  const { context, page } = await openArea(browser, base, 'presetsnb', { prepare, viewport: { width: 390, height: 844 } });
  try {
    await openExport(page);
    await page.click('[data-testid=export-fmt-pdf]');
    await page.selectOption('#export-size-preset', 'thesis-a4');
    await page.waitForTimeout(300);
    const text = await page.locator(MODAL).innerText();
    const dims = await page.locator('[data-testid=export-dims]').innerText();
    const options = await page.locator('#export-size-preset option').allInnerTexts();
    const wide = await page.evaluate(() => {
      const m = document.querySelector('[data-testid=plotter-export-modal]');
      const r = m.getBoundingClientRect();
      const out = [...m.querySelectorAll('[data-testid=export-setup] *')].filter((el) => el.getBoundingClientRect().right > r.right + 1).map((el) => el.id || el.tagName);
      return { out, modal: r.width, vw: innerWidth, scroll: document.documentElement.scrollWidth };
    });
    expect('presetsnb: Norwegian words, the thesis preset 160 × 100 mm in CMU Serif, nothing wider than the dialog at 390 px', [
      /Forhåndsvalg/.test(text) && /Tekst \(pt\)/.test(text) && /Tilbake til standard/.test(text) ? '' : 'Norwegian labels missing',
      options.some((o) => /Avhandling, A4-tekstbredde/.test(o)) && options.includes('Egendefinert') ? '' : `options ${options.join(' | ')}`,
      /160 × 100 mm/.test(dims) && /tekst 10 pt/.test(dims) ? '' : `dims "${dims}"`,
      (await page.inputValue('#export-pub-font')) === 'cmu' ? '' : 'font not CMU Serif',
      wide.out.length === 0 && wide.modal <= wide.vw && wide.scroll <= wide.vw ? '' : `overflow ${JSON.stringify(wide)}`,
    ], dims.replace(/\s+/g, ' '));
    await page.click('[data-testid=export-setup-reset]');
  } finally {
    await closeArea('presetsnb', context, page);
  }
}
