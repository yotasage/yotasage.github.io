// npm run ui, area "pubfont" (E3a): the Export dialog's text font. For STIX Two Text and CMU Serif, on the preset
// plot: the preview changes with the font; the PNG downloads; the SVG carries @font-face rules of the font's own family
// name and, placed in the page, the browser loads those embedded faces and sets every plain <text> as wide as the
// layout measured it (lib/plotter/fonts/load.ts over the package's own files, read here in Node); the PDF read by
// pdf.js (pdfjs-dist, an independent reader) has its text set in embedded fonts of the chosen font (a subset name
// `ABCDEF+…`, the font file found and valid; the mono readouts keep the standard Courier), and its text extracts through the ToUnicode maps to the SVG's labels.

import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import * as loadMod from '../../../lib/plotter/fonts/load.ts';
import * as regMod from '../../../lib/plotter/fonts/registry.ts';
import { HERE, expect, note, section } from './lib.mjs';
import { closeArea, openArea } from './ui-lib.mjs';

const L = loadMod.default ?? loadMod;
const R = regMod.default ?? regMod;
const ROOT = join(HERE, '..', '..', '..');
const DIR = join(HERE, 'out', 'ui-downloads', 'pubfont');
L.setFontFileLoader(async (f) => new Uint8Array(readFileSync(join(ROOT, 'node_modules', ...f.pkg.split('/'), 'files', f.file))));

const PS = { stix: /^[A-Z]{6}\+STIXTwoText-(Regular|Bold)$/, cmu: /^[A-Z]{6}\+(CMUSerif-Roman|CMUSerif-Bold|STIXTwoText-Regular|STIXTwoText-Bold)$/ };

async function download(page, fmt) {
  await page.click(`[data-testid=export-fmt-${fmt}]`);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('[data-testid=export-download-btn]')]);
  const file = join(DIR, `${Date.now()}-${dl.suggestedFilename()}`);
  await dl.saveAs(file);
  return readFileSync(file);
}

/** A hash of the preview canvas's pixels, once it has stopped changing (at most 10 s). */
async function previewHash(page) {
  let last = '';
  for (let i = 0; i < 40; i++) {
    const h = await page.evaluate(() => {
      const c = document.querySelector('[data-testid=plotter-export-modal] canvas');
      if (!c || !c.width) return '';
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let x = 2166136261;
      for (let k = 0; k < d.length; k += 7) x = Math.imul(x ^ d[k], 16777619) >>> 0;
      return `${c.width}x${c.height}:${x}`;
    });
    if (h && h === last) return h;
    last = h;
    await page.waitForTimeout(250);
  }
  return last;
}

/** pdf.js's view of a PDF: the fonts its text uses (name, embedded file found) and the text it extracts. */
async function readPdf(bytes) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), disableFontFace: true, useSystemFonts: false, verbosity: 0, isEvalSupported: false, fontExtraProperties: true });
  const doc = await task.promise;
  const pg = await doc.getPage(1);
  const ops = await pg.getOperatorList();
  const ids = new Set();
  for (let i = 0; i < ops.fnArray.length; i++) if (ops.fnArray[i] === pdfjs.OPS.setFont) ids.add(ops.argsArray[i][0]);
  // The mono readouts stay in the theme's mono face (the standard Courier), not the publication font.
  const fonts = [...ids].map((id) => { const f = pg.commonObjs.get(id); return { name: f.name, missing: !!f.missingFile || !!f.isInvalidPDFjsFont }; }).filter((f) => !/^(Courier|Helvetica|Times|Symbol)/.test(f.name));
  const text = (await pg.getTextContent()).items.map((it) => it.str).join(' ');
  await task.destroy();
  return { fonts, text };
}

export async function runPubfont(browser, base) {
  section('pubfont');
  rmSync(DIR, { recursive: true, force: true });
  mkdirSync(DIR, { recursive: true });
  const { context, page } = await openArea(browser, base, 'pubfont');
  try {
    await page.click('[data-testid=plotter-open-export]');
    await page.locator('[data-testid=plotter-export-modal]').waitFor({ timeout: 5000 });
    await page.click('[data-testid=export-fmt-png]');
    const hashes = { theme: await previewHash(page) };
    for (const id of R.PUB_FONT_IDS) {
      const def = R.PUB_FONTS[id];
      await page.selectOption('#export-pub-font', id);
      await page.click('[data-testid=export-fmt-png]');
      hashes[id] = await previewHash(page);
      const png = await download(page, 'png');
      expect(`${id}: the PNG downloads`, [png.subarray(1, 4).toString('latin1') === 'PNG' ? '' : 'no PNG signature'], `${png.length} bytes`);

      const svg = (await download(page, 'svg')).toString('utf8');
      const rules = [...svg.matchAll(/@font-face\{font-family:"([^"]+)"/g)].map((m) => m[1]);
      expect(`${id}: the SVG embeds @font-face rules of "${def.family}" and names no canvas family`, [rules.includes(def.family) ? '' : `rules ${rules.join(', ') || 'none'}`, /Plotter /.test(svg) ? 'a "Plotter …" family name is in the file' : ''], `${rules.length} rules (${[...new Set(rules)].join(', ')}), ${svg.length} characters`);
      // Placed in the page: the embedded faces load and every plain text is as wide as the layout measured it.
      const got = await page.evaluate(async ({ svg, family }) => {
        const host = document.createElement('div');
        host.style.cssText = 'position:fixed;left:0;top:0;opacity:0;pointer-events:none';
        host.innerHTML = svg;
        document.body.appendChild(host);
        await document.fonts.ready;
        await new Promise((r) => setTimeout(r, 300));
        const loaded = [...document.fonts].filter((f) => f.family.replace(/"/g, '') === family && f.status === 'loaded').length;
        const texts = [...host.querySelectorAll('text')].filter((t) => !t.querySelector('tspan') && !t.getAttribute('textLength') && t.textContent.trim()).map((t) => {
          const cs = getComputedStyle(t);
          return { text: t.textContent, size: parseFloat(cs.fontSize), weight: cs.fontWeight, family: cs.fontFamily, w: t.getComputedTextLength() };
        });
        host.remove();
        return { loaded, texts };
      }, { svg, family: def.family });
      const set = await L.loadPubFont(id);
      const measure = set.measureWith(() => NaN);
      const off = [];
      let n = 0;
      for (const t of got.texts) {
        if (!t.family.includes(def.family)) continue;
        if ([...t.text].some((c) => !set.faceFor(c.codePointAt(0), R.isBoldWeight(t.weight)))) continue;
        n++;
        const want = measure(t.text, `${t.weight} ${t.size}px ${set.css}`);
        if (Math.abs(t.w - want) > Math.max(0.3, 0.005 * want)) off.push(`${JSON.stringify(t.text)} ${t.weight} ${t.size}px: ${t.w.toFixed(2)} drawn, ${want.toFixed(2)} measured`);
      }
      expect(`${id}: in the browser the SVG's embedded faces load and set its text as wide as the layout measured`, [got.loaded ? '' : 'no embedded face loaded', n >= 5 ? '' : `only ${n} texts compared`, ...off.slice(0, 6)], `${got.loaded} faces loaded, ${n} texts within 0.5 %`);

      const pdf = await download(page, 'pdf');
      const { fonts, text } = await readPdf(pdf);
      const labels = [...svg.matchAll(/<text[^>]*>([^<]{3,})<\/text>/g)].map((m) => m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")).slice(0, 12);
      const lost = labels.filter((l) => !text.replace(/\s+/g, ' ').includes(l.replace(/\s+/g, ' ')));
      expect(`${id}: pdf.js reads the PDF's text in embedded subsets of the font, and extracts the SVG's labels`, [
        fonts.length ? '' : 'no font used',
        ...fonts.filter((f) => !PS[id].test(f.name)).map((f) => `font ${f.name}`),
        ...fonts.filter((f) => f.missing).map((f) => `font ${f.name} has no embedded file`),
        lost.length <= 1 ? '' : `labels not extracted: ${lost.slice(0, 4).map((l) => JSON.stringify(l)).join(', ')}`,
      ], `${fonts.map((f) => f.name).join(', ')}; ${labels.length - lost.length}/${labels.length} labels extracted; ${pdf.length} bytes`);
    }
    expect('the preview changes with the font (theme, STIX Two Text, CMU Serif all differ)', [hashes.theme && hashes.stix && hashes.cmu && new Set([hashes.theme, hashes.stix, hashes.cmu]).size === 3 ? '' : JSON.stringify(hashes)]);
    await page.selectOption('#export-pub-font', '');
    note('pubfont', 'files in out/ui-downloads/pubfont');
  } finally {
    await closeArea('pubfont', context, page);
  }
}
