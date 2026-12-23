// BL707: no figure writer turns a character of the tools' own words into "?". The characters are every one outside
// ASCII in the plotter's and the FFT tool's word files (lib/ui/i18n/plotter*.ts, fft*.ts, read as text), the label
// characters of fonts/registry.ts (units, Greek, signs, the tick exponents' superscripts) and the Unicode sub- and
// superscripts the callouts write (2f₁ − f₂, 10⁻¹²). The TikZ writer's `texText` and the PDF writer's `pieces` (with
// the standard fonts of each family and weight, and with every publication font) are asked for each; a compile of
// the TeX and the PDF read back by pdf.js are in the FFT harness (check-exp.mjs, EXP-CHAR).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import * as pdfLib from '@cantoo/pdf-lib';
import { scriptChar, texText } from '../escape';
import { loadPubFont, setFontFileLoader } from '../fonts/load';
import { LABEL_CHARS, PUB_FONT_IDS, pubFontCss } from '../fonts/registry';
import type { DisplayList } from './display';
import { PdfFonts, writeDisplayListPdf } from './pdf';

const ROOT = process.cwd();
setFontFileLoader(async (f) => new Uint8Array(readFileSync(join(ROOT, 'node_modules', ...f.pkg.split('/'), 'files', f.file))));

const SCRIPTS = '₀₁₂₃₄₅₆₇₈₉₊₋⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ˣᵇⁿ';

/** Every character outside ASCII the tools' words and labels use, each once, in code point order. */
function toolChars(): string[] {
  const set = new Set<string>();
  const dir = join(ROOT, 'lib', 'ui', 'i18n');
  let files = 0;
  for (const name of readdirSync(dir)) {
    if (!/^(plotter|fft).*\.ts$/.test(name)) continue;
    files++;
    for (const ch of readFileSync(join(dir, name), 'utf8')) if ((ch.codePointAt(0) as number) > 0x7e) set.add(ch);
  }
  assert.ok(files > 60, `${files} word files read`);
  for (const ch of LABEL_CHARS + SCRIPTS + 'μΩ\u2206') if ((ch.codePointAt(0) as number) > 0x7e) set.add(ch);
  return [...set].sort((a, b) => (a.codePointAt(0) as number) - (b.codePointAt(0) as number));
}

const CHARS = toolChars();
const named = (list: string[]) => list.map((c) => `${c} (U+${(c.codePointAt(0) as number).toString(16).toUpperCase().padStart(4, '0')})`).join(', ');

test('the characters checked include the callouts\' subscripts, the units and the words\' signs', () => {
  for (const ch of '₀₁₂⁻⁴Δδµμ−×°Ω±·≤≥→åøæ') assert.ok(CHARS.includes(ch), ch);
  assert.ok(CHARS.length > 150, `${CHARS.length} characters`);
});

test('TikZ: texText writes none of the tools\' characters as "?"', () => {
  const lost = CHARS.filter((ch) => texText(`a${ch}b`).includes('?'));
  assert.deepEqual(named(lost), '');
  // Each is a command, a character pdflatex's UTF-8 input reads (Latin-1, Latin Extended-A, the typographic
  // punctuation), or a sub- or superscript of its plain character.
  for (const ch of CHARS) {
    const t = texText(ch);
    assert.ok(t.length > 0, named([ch]));
    if (scriptChar(ch) && !'¹²³'.includes(ch)) assert.match(t, /^\\text(sub|super)script\{[^?]+\}$/, named([ch]));
  }
});

test('TikZ: sub- and superscripts are text commands of their plain characters, a run in one command', () => {
  assert.equal(texText('2f₁ − f₂ (9, -80)'), '2f\\textsubscript{1} \\ensuremath{-} f\\textsubscript{2} (9, -80)');
  assert.equal(texText('f₀ ± 5 µV'), 'f\\textsubscript{0} \\ensuremath{\\pm} 5 \\ensuremath{\\mu}V');
  assert.equal(texText('10⁻¹² A'), '10\\textsuperscript{\\ensuremath{-}12} A');
  assert.equal(texText('x₁₀²⁴'), 'x\\textsubscript{10}\\textsuperscript{24}');
  assert.equal(texText('a·bˣ'), 'a\\ensuremath{\\cdot}b\\textsuperscript{x}');
  assert.equal(texText('δf, Δf, ↔'), '\\ensuremath{\\delta}f, \\ensuremath{\\Delta}f, \\ensuremath{\\leftrightarrow}');
  // What was written before BL707 stays as it was: a lone ¹, ² or ³ and a run of only those.
  assert.equal(texText('V²/Hz, m³, x¹, 10²³'), 'V\\ensuremath{^2}/Hz, m\\ensuremath{^3}, x¹, 10\\ensuremath{^2}\\ensuremath{^3}');
  // A hostile body cannot leave the command: only the script characters' own plain characters go inside it.
  assert.equal(texText('₍\\x}₎'), '\\textsubscript{(}\\textbackslash{}x\\}\\textsubscript{)}');
});

const FAMILIES = ['"Inter Variable", sans-serif', '"Times New Roman", serif', '"JetBrains Mono Variable", monospace'];

test('PDF: the standard fonts draw none of the tools\' characters as "?"', async () => {
  const doc = await pdfLib.PDFDocument.create();
  const fonts = new PdfFonts(doc, pdfLib);
  for (const family of FAMILIES) {
    for (const weight of ['400', 'bold']) {
      const font = fonts.font(family, weight);
      const lost: string[] = [];
      for (const ch of CHARS) {
        const pieces = fonts.pieces(ch, font);
        if (pieces.length === 0 || pieces.some((p) => p.text.includes('?') || !(p.em > 0))) lost.push(ch);
        // What is shown is in the font it is shown with (pdf-lib's encodeText throws on any other character).
        for (const p of pieces) p.font.encodeText(p.text);
      }
      assert.deepEqual(named(lost), '', `${font.name}`);
    }
  }
});

test('PDF: every publication font draws none of the tools\' characters as "?" or as its missing glyph', async () => {
  for (const id of PUB_FONT_IDS) {
    const pub = await loadPubFont(id);
    const doc = await pdfLib.PDFDocument.create();
    const fonts = new PdfFonts(doc, pdfLib, pub);
    for (const weight of ['400', 'bold']) {
      const font = fonts.font(pubFontCss(id), weight);
      const lost: string[] = [];
      for (const ch of CHARS) {
        const pieces = fonts.pieces(ch, font);
        if (pieces.length === 0 || pieces.some((p) => p.text.includes('?') || !(p.em > 0) || /<(0000)+>/.test(p.font.encodeText(p.text).toString()))) lost.push(ch);
      }
      assert.deepEqual(named(lost), '', `${id} ${weight}`);
    }
  }
});

/** The text a content stream shows, per `Tj`: its font's size and the text rise in force (standard fonts: WinAnsi hex). */
function shown(content: string): Array<{ text: string; size: number; rise: number; font: string }> {
  const out: Array<{ text: string; size: number; rise: number; font: string }> = [];
  let size = 0;
  let rise = 0;
  let font = '';
  for (const line of content.split('\n')) {
    let m: RegExpExecArray | null;
    if ((m = /^(\/\S+) ([\d.]+) Tf$/.exec(line))) {
      font = m[1];
      size = Number(m[2]);
    } else if ((m = /^(-?[\d.]+) Ts$/.exec(line))) rise = Number(m[1]);
    else if ((m = /^<([0-9A-F]*)> Tj$/.exec(line))) out.push({ text: (m[1].match(/../g) ?? []).map((h) => String.fromCharCode(parseInt(h, 16))).join(''), size, rise, font });
  }
  return out;
}

test('PDF: a callout\'s subscript digits are the font\'s digits, smaller and lowered; the text after them is back on the line', async () => {
  const mono = { weight: 'bold', size: 10, family: '"JetBrains Mono Variable", monospace' };
  const item = (text: string, y: number) => ({ k: 'text' as const, text, x: 20, y, font: mono, color: '#111', align: 'left' as const, baseline: 'top' as const });
  const list: DisplayList = { width: 300, height: 100, items: [item('2f₁ − f₂ (9, -80)', 10), item('10⁻⁴ V', 30), item('plain text', 50)] };
  const doc = await pdfLib.PDFDocument.create();
  const fonts = new PdfFonts(doc, pdfLib);
  const { content } = writeDisplayListPdf(doc, list, fonts);
  const runs = shown(content);
  assert.ok(!runs.some((r) => r.text.includes('?')), JSON.stringify(runs));
  // "2f" at 10, "1" at 6 lowered by 1.5, " " back on the line, the minus from Symbol, " f", "2" lowered, the rest.
  assert.deepEqual(
    runs.slice(0, 7).map((r) => [r.text, r.size, r.rise]),
    [['2f', 10, 0], ['1', 6, -1.5], [' ', 10, 0], ['-', 10, 0], [' f', 10, 0], ['2', 6, -1.5], [' (9, -80)', 10, 0]]
  );
  assert.notEqual(runs[3].font, runs[2].font, 'the minus sign is Symbol\'s');
  assert.deepEqual(runs.slice(7, 10).map((r) => [r.size, r.rise]), [[10, 0], [6, 3.3], [6, 3.3]], '10, then ⁻ and ⁴ raised');
  assert.deepEqual(runs.slice(10).map((r) => [r.text, r.size, r.rise]), [[' V', 10, 0], ['plain text', 10, 0]]);
  // The layout's measure counts the lowered digit at its own size: Courier's 0.6 em a character, 0.36 em lowered.
  const font = fonts.sceneFont(mono);
  assert.ok(Math.abs(fonts.width('f₁', font, 10) - (6 + 3.6)) < 1e-9);
  assert.ok(Math.abs(fonts.width('f1', font, 10) - 12) < 1e-9);
  await doc.save();
});

test('PDF: text without such characters is written as before BL707 (one Tf and Tj a run of a font, no text rise)', async () => {
  const font = { weight: '500', size: 10, family: '"Inter Variable", sans-serif' };
  const list: DisplayList = {
    width: 300,
    height: 100,
    items: [
      { k: 'text', text: 'Amplitude [dBFS]', x: 20, y: 10, font, color: '#111', align: 'left', baseline: 'top' },
      { k: 'text', text: 'ΔY = 5 Ω, 20 µV', x: 20, y: 30, font, color: '#111', align: 'left', baseline: 'top' },
    ],
  };
  const doc = await pdfLib.PDFDocument.create();
  const { content } = writeDisplayListPdf(doc, list, new PdfFonts(doc, pdfLib));
  // The stream the writer gave before BL707 (font names without pdf-lib's own suffix).
  assert.deepEqual(content.replace(/\/([A-Za-z]+)-\d+ /g, '/$1 ').split('\n'), [
    'q 0.75 0 0 -0.75 0 75 cm',
    '0.0667 0.0667 0.0667 rg',
    'BT 1 0 0 -1 20 17.76 Tm',
    '/Helvetica 10 Tf',
    '<416D706C6974756465205B644246535D> Tj',
    'ET',
    'BT 1 0 0 -1 20 37.76 Tm',
    '/Symbol 10 Tf',
    '<44> Tj',
    '/Helvetica 10 Tf',
    '<59203D203520> Tj',
    '/Symbol 10 Tf',
    '<57> Tj',
    '/Helvetica 10 Tf',
    '<2C20323020B556> Tj',
    'ET',
    'Q',
  ]);
  assert.ok(!/ Ts$/m.test(content), 'no text rise');
});
