// Step E3a of docs/plotter/plan.md: the publication fonts. The registry names files copy-fonts.mjs serves; each
// font's coverage of the plotter's label characters is what `missing` says; the measure is the files' own advance
// widths; subset programs keep the used glyphs byte for byte and empty the rest; the synthesized superscripts are
// composites of the font's digits at the scale of its own ²; PDF exports embed the font (FontFile2 for STIX Two Text,
// FontFile3 /OpenType for CMU Serif, a subset tag, a ToUnicode CMap, programs that read back with the used glyphs);
// SVG exports carry `@font-face` rules whose data are subset fonts and write the fonts' own family names.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import * as pdfLib from '@cantoo/pdf-lib';
import { unzlibSync } from 'fflate';
import { exportPlotPdf } from '../exportPdf';
import { renderFixtures } from '../render/renderFixtures';
import { runStepsAsync } from '../scene/steps';
import { exportJob } from '../worker/exportRun';
import { MISSING_EM, loadPubFont, setFontFileLoader } from './load';
import { LABEL_CHARS, PUB_FONTS, PUB_FONT_IDS, isBoldWeight, pubFontChain, pubFontCss, pubFontFiles, pubFontOf } from './registry';
import { parseFont, readTables } from './sfnt';
import { SYNTH, augmentFace, plainFont, subsetFont } from './subset';

const root = process.cwd();
const fileBytes = (pkg: string, file: string) => new Uint8Array(readFileSync(join(root, 'node_modules', ...pkg.split('/'), 'files', file)));
setFontFileLoader(async (f) => fileBytes(f.pkg, f.file));

const FIXTURE = renderFixtures()[0];

test('the registry: chains, family lists, weights, and every file served by copy-fonts.mjs', () => {
  assert.deepEqual(pubFontChain('cmu').map((d) => d.id), ['cmu', 'stix']);
  assert.deepEqual(pubFontChain('stix').map((d) => d.id), ['stix']);
  assert.equal(pubFontCss('cmu'), '"Plotter CMU Serif", "Plotter STIX Two Text", serif');
  assert.equal(pubFontOf(pubFontCss('stix')), 'stix');
  assert.equal(pubFontOf('"Inter Variable", sans-serif'), null);
  assert.equal(isBoldWeight('600'), false);
  assert.equal(isBoldWeight('500'), false);
  assert.equal(isBoldWeight('700'), true);
  assert.equal(isBoldWeight('bold'), true);
  const copy = readFileSync(join(root, 'scripts', 'copy-fonts.mjs'), 'utf8');
  for (const id of PUB_FONT_IDS) for (const f of pubFontFiles(id)) assert.ok(copy.includes(`'${f.pkg}', 'files/${f.file}'`), f.file);
});

test('coverage of the label characters is what the registry says (per glyph through the fallback)', async () => {
  for (const id of PUB_FONT_IDS) {
    const set = await loadPubFont(id);
    for (const bold of [false, true]) {
      const missing = [...LABEL_CHARS].filter((c) => !set.faceFor(c.codePointAt(0)!, bold)).join('');
      assert.equal(missing, PUB_FONTS[id].missing, `${id} ${bold ? 'bold' : 'regular'}`);
    }
  }
  // CMU Serif leaves ¹ ² ³ to STIX Two Text so an exponent is one design.
  const cmu = await loadPubFont('cmu');
  assert.equal(cmu.faceFor(0xb2, false)!.def.id, 'stix');
  assert.equal(cmu.faceFor(0x207b, false)!.def.id, 'stix');
  assert.equal(cmu.faceFor(0x3a9, false)!.def.id, 'cmu');
});

test('the measure is the files own advance widths (no kerning), the missing width for the rest', async () => {
  const set = await loadPubFont('stix');
  const raw = parseFont(fileBytes('@fontsource/stix-two-text', 'stix-two-text-latin-400-normal.woff'));
  const text = 'Voltage (mV) 1.25';
  let units = 0;
  for (const ch of text) units += raw.advances[raw.cmap.get(ch.codePointAt(0)!)!];
  const m = set.measureWith(() => -1);
  assert.ok(Math.abs(m(text, `600 10px ${set.css}`) - (units / raw.unitsPerEm) * 10) < 1e-9);
  assert.equal(m(text, '600 10px "Inter Variable"'), -1);
  assert.ok(Math.abs(m('∫', `400 10px ${set.css}`) - MISSING_EM * 10) < 1e-9);
  const rawBold = parseFont(fileBytes('@fontsource/stix-two-text', 'stix-two-text-latin-700-normal.woff'));
  assert.ok(Math.abs(m('W', `700 10px ${set.css}`) - (rawBold.advances[rawBold.cmap.get(87)!] / 1000) * 10) < 1e-9);
});

test('superscripts the files lack are composites of the digits at the scale and height of ²', () => {
  const raw = parseFont(fileBytes('@fontsource/stix-two-text', 'stix-two-text-latin-400-normal.woff'));
  assert.ok(!raw.cmap.has(0x2074) && raw.cmap.has(0xb2));
  const aug = augmentFace(raw);
  for (const cp of SYNTH.keys()) assert.ok(aug.cmap.has(cp), cp.toString(16));
  assert.equal(aug.advances[aug.cmap.get(0x2074)!], raw.advances[raw.cmap.get(0xb2)!]);
  // Read back from the rewritten font: ⁴ is one component, the font's 4, scaled like ².
  const back = parseFont(plainFont(aug));
  assert.equal(back.numGlyphs, aug.numGlyphs);
  const { tables } = readTables(plainFont(aug));
  const loca = tables.get('loca')!;
  const glyf = tables.get('glyf')!;
  const g = back.cmap.get(0x2074)!;
  const at = new DataView(loca.buffer, loca.byteOffset).getUint32(4 * g);
  const dv = new DataView(glyf.buffer, glyf.byteOffset + at);
  assert.equal(dv.getInt16(0), -1);
  assert.equal(dv.getUint16(12), raw.cmap.get(0x34));
  const scale = dv.getInt16(18) / 16384;
  assert.ok(scale > 0.5 && scale < 0.8, String(scale));
  assert.ok(!tables.has('GPOS') && !tables.has('GSUB'));
});

test('subset programs keep the used glyphs byte for byte and empty the others', () => {
  for (const [pkg, file] of [
    ['@fontsource/stix-two-text', 'stix-two-text-latin-400-normal.woff'],
    ['@fontsource/cmu-serif', 'cmu-serif-latin-500-normal.woff'],
  ]) {
    const face = parseFont(fileBytes(pkg, file));
    const cps = new Map([...'Hz µs'].map((c) => [c.codePointAt(0)!, face.cmap.get(c.codePointAt(0)!)!]));
    const sub = subsetFont(face, cps.values(), cps);
    const back = parseFont(sub);
    assert.equal(back.numGlyphs, face.numGlyphs, file);
    assert.deepEqual([...back.cmap].sort((a, b) => a[0] - b[0]), [...cps].sort((a, b) => a[0] - b[0]));
    assert.deepEqual([...back.advances], [...face.advances]);
    assert.ok(sub.length < plainFont(face).length / 3, `${file}: ${sub.length}`);
    const glyph = (f: typeof face, gid: number): Uint8Array => {
      const t = f.tables;
      if (!f.cff) {
        const loca = new DataView(t.get('loca')!.buffer, t.get('loca')!.byteOffset);
        const long = new DataView(t.get('head')!.buffer, t.get('head')!.byteOffset).getInt16(50) === 1;
        const a = long ? loca.getUint32(4 * gid) : 2 * loca.getUint16(2 * gid);
        const b = long ? loca.getUint32(4 * gid + 4) : 2 * loca.getUint16(2 * gid + 2);
        return t.get('glyf')!.subarray(a, b);
      }
      // CFF: the CharStrings INDEX found by its operator (17) in the Top DICT.
      const cff = t.get('CFF ')!;
      const idx = (at: number) => {
        const count = (cff[at] << 8) | cff[at + 1];
        const os = cff[at + 2];
        const off = (i: number) => { let v = 0; for (let k = 0; k < os; k++) v = v * 256 + cff[at + 3 + i * os + k]; return v; };
        const base = at + 2 + (count + 1) * os;
        return { count, item: (i: number) => cff.subarray(base + off(i), base + off(i + 1)), end: base + off(count) };
      };
      const names = idx(cff[2]);
      const top = idx(names.end).item(0);
      let csAt = -1;
      const nums: number[] = [];
      for (let o = 0; o < top.length; ) {
        const c = top[o];
        if (c === 29) { nums.push(new DataView(top.buffer, top.byteOffset + o + 1).getInt32(0)); o += 5; }
        else if (c === 28) { nums.push(new DataView(top.buffer, top.byteOffset + o + 1).getInt16(0)); o += 3; }
        else if (c >= 32 && c <= 246) { nums.push(c - 139); o++; }
        else if (c >= 247 && c <= 254) { nums.push(c <= 250 ? (c - 247) * 256 + top[o + 1] + 108 : -(c - 251) * 256 - top[o + 1] - 108); o += 2; }
        else if (c === 30) { o++; while ((top[o] & 15) !== 15 && top[o] >> 4 !== 15) o++; o++; nums.push(NaN); }
        else { if (c === 17) csAt = nums[nums.length - 1]; nums.length = 0; o += c === 12 ? 2 : 1; }
      }
      return idx(csAt).item(gid);
    };
    for (const gid of cps.values()) {
      // TrueType glyphs are padded to four bytes in the subset.
      const orig = glyph(face, gid);
      const got = glyph(back, gid);
      assert.deepEqual(got.subarray(0, orig.length), orig, `${file} glyph ${gid}`);
      assert.ok(got.length - orig.length < 4 && got.subarray(orig.length).every((v) => v === 0));
    }
    const unused = face.cmap.get(0x51)!;
    assert.ok(glyph(face, unused).length > 1);
    assert.ok(glyph(back, unused).length <= 1, `${file}: Q emptied`);
  }
});

test('PDF exports embed the font: FontFile2 or FontFile3 /OpenType, subset tag, ToUnicode, programs with the glyphs', async () => {
  for (const id of PUB_FONT_IDS) {
    const bytes = await exportPlotPdf(FIXTURE.traces, FIXTURE.figure, FIXTURE.cursors, { pdfLib, pubFont: id });
    const doc = await pdfLib.PDFDocument.load(bytes);
    const fonts = doc.context.enumerateIndirectObjects().map(([, o]) => o).filter((o): o is pdfLib.PDFDict => o instanceof pdfLib.PDFDict && o.get(pdfLib.PDFName.of('Subtype')) === pdfLib.PDFName.of('Type0'));
    assert.ok(fonts.length >= 1, id);
    const names = fonts.map((f) => f.get(pdfLib.PDFName.of('BaseFont'))!.toString());
    const own = id === 'cmu' ? /^\/[A-Z]{6}\+CMUSerif-Roman$/ : /^\/[A-Z]{6}\+STIXTwoText-Regular$/;
    assert.ok(names.some((n) => own.test(n)), `${id}: ${names.join(' ')}`);
    for (const f of fonts) assert.ok(f.get(pdfLib.PDFName.of('ToUnicode')));
    const descriptors = doc.context.enumerateIndirectObjects().map(([, o]) => o).filter((o): o is pdfLib.PDFDict => o instanceof pdfLib.PDFDict && o.get(pdfLib.PDFName.of('Type')) === pdfLib.PDFName.of('FontDescriptor'));
    const key = id === 'cmu' ? 'FontFile3' : 'FontFile2';
    const d = descriptors.find((x) => x.get(pdfLib.PDFName.of(key)));
    assert.ok(d, `${id}: ${key}`);
    const stream = doc.context.lookup(d!.get(pdfLib.PDFName.of(key))) as pdfLib.PDFRawStream;
    if (id === 'cmu') assert.equal(stream.dict.get(pdfLib.PDFName.of('Subtype')), pdfLib.PDFName.of('OpenType'));
    const program = parseFont(unzlibSync(stream.contents));
    assert.ok(program.cmap.size > 5 && program.cmap.size < 120, `${id}: ${program.cmap.size} characters`);
    assert.ok(stream.contents.length < (id === 'cmu' ? 90000 : 20000), `${id}: ${stream.contents.length} bytes`);
  }
});

test('SVG exports carry @font-face rules with subset fonts and the fonts own family names', async () => {
  const o = { isSiteDark: false, transparentBg: false };
  const plain = (await runStepsAsync(exportJob(FIXTURE.traces, FIXTURE.figure, FIXTURE.cursors, 'svg', o))).text!;
  assert.ok(!plain.includes('@font-face'));
  for (const id of PUB_FONT_IDS) {
    const svg = (await runStepsAsync(exportJob(FIXTURE.traces, FIXTURE.figure, FIXTURE.cursors, 'svg', { ...o, pubFont: id }))).text!;
    const rules = [...svg.matchAll(/@font-face\{font-family:"([^"]+)";font-weight:([^;]+);unicode-range:([^;]+);src:url\(data:font\/(ttf|otf);base64,([A-Za-z0-9+/=]+)\)/g)];
    assert.ok(rules.length >= 1, id);
    assert.ok(rules.some((r) => r[1] === PUB_FONTS[id].family), id);
    assert.ok(svg.includes(`font-family="&quot;${PUB_FONTS[id].family}&quot;`) || svg.includes(`font-family="\\"${PUB_FONTS[id].family}`) || svg.includes(PUB_FONTS[id].family), id);
    assert.ok(!svg.includes('Plotter '), `${id}: canvas family names left in the file`);
    for (const r of rules) {
      const font = parseFont(new Uint8Array(Buffer.from(r[5], 'base64')));
      assert.equal(font.cff, r[4] === 'otf');
      for (const part of r[3].split(',')) {
        const [a, b] = part.replace('U+', '').split('-').map((h) => Number.parseInt(h, 16));
        for (let cp = a; cp <= (b ?? a); cp++) assert.ok(font.cmap.has(cp), `${id}: U+${cp.toString(16)} in its rule's font`);
      }
    }
  }
});
