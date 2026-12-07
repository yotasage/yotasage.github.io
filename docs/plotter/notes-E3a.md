# Plotter E3a: publication fonts (D40)

Step E3a of [milestones-2.md](milestones-2.md) E3 (fonts only; presets, live preview that equals the file, the
remembered preset and the bundle are E3b). Done 2026-12-07 on the Claude run's branch.

## What the owner should know

- **Two fonts, both SIL OFL 1.1, both on `/licenses`** with their copyright lines and the full OFL text (each fontsource
  package's `LICENSE` has both): STIX Two Text (Times look, as IEEE papers) and CMU Serif (Computer Modern, the LaTeX
  look). The Export dialog has a **Text font** choice: Theme font (the default, as before), STIX Two Text, CMU Serif. It
  sets the text of PNG, SVG, PDF and the dialog's preview.
- **Glyph coverage of the plotter's label characters** (`LABEL_CHARS` in `lib/plotter/fonts/registry.ts`: ASCII,
  Latin-1, Greek, unit signs, the tick exponents' superscripts and the math signs of `escape.ts`), checked from the
  files' own character maps by `fonts.test.ts` and the harness:
  - The fontsource packages are subsets. STIX Two Text ships `latin`, `latin-ext`, `greek`, `cyrillic` and
    `vietnamese` files; **no file has U+2070–209F** (superscripts ⁰ ⁴–⁹ ⁻, subscript ₀), so the log axis's `10⁻³`
    had no glyph. CMU Serif ships one `latin` file per weight (500 and 700 only; it holds 2 276 glyphs, Greek
    included) and also lacks ⁰ ⁴–⁹ ⁻.
  - Fix: the superscripts (and ₀) are made as TrueType composite glyphs of STIX Two Text's own digits and minus, at the
    scale (0.75) and height of its own ², when the font is read (`subset.ts` `augmentFace`); the Ohm sign U+2126 is
    drawn with capital omega and U+2010 with the hyphen. CMU Serif (CFF outlines, no composites) leaves ¹ ² ³ and the
    superscripts to STIX Two Text, so an exponent is set in one design.
  - Still missing in both after that, drawn by the browser's or the PDF's own fallback (Symbol): STIX Two Text
    `† ‡ ‰ ← → ≤ ≥ ≠ ≈ ∞ √ ∑ ∫ ∂ ∠`; CMU Serif (with STIX Two Text behind it) `≤ ≥ ≠ ≈ ∞ ∑ ∫ ∂ ∠`. These are in the
    math fonts (STIX Two Math, Latin Modern Math), not in these packages; rare in plot labels. They are laid out
    0.55 em wide.
- **Decision, default serif:** STIX Two Text is the complete one (every weight the plot uses, Greek, the synthesized
  superscripts) and the fallback of CMU Serif, character by character, in the canvas, the SVG and the PDF alike.
- **Weights:** with a publication font, text up to weight 600 (the plot's 500 and 600 labels) is set in the regular
  face and above 600 in the bold face, as LaTeX sets figure text; files served: STIX Two Text latin + greek at 400 and
  700, CMU Serif latin at 500 (its regular) and 700. No italics (the plot sets none).
- **Licence note:** the files in `public/fonts/` are the packages' own, unmodified. Exports embed subsets (and, for
  STIX Two Text, the composite superscripts) inside the document, which the OFL allows (OFL FAQ: embedding in
  documents); STIX Two Text has no Reserved Font Name, CMU Serif's ("Computer Modern Unicode fonts") is untouched
  because its outlines are only subset, never changed.

## How it works (lib/plotter/fonts/)

- `registry.ts`: the fonts (files, weights, fallback, excluded characters, `missing`), `pubFontCss` (the family list
  the export's text items carry: the page's own names "Plotter STIX Two Text", "Plotter CMU Serif", so a font of the
  same name the worker used before cannot stand in, notes-P3a.md §3), `LABEL_CHARS`. Tiny and without font code, so
  the Export dialog names the fonts without loading anything.
- `sfnt.ts`: WOFF 1.0 / sfnt reader (fflate inflates the tables): cmap 4 and 12, advances, metrics, PostScript name.
  WOFF2 would need Brotli and its table transform, so the `.woff` files are served (STIX 11–21 kB, CMU 191–199 kB).
- `subset.ts`: `plainFont` (the face without GSUB/GPOS/kern: the canvas then sets text by advances alone, exactly as
  the layout measures and the PDF draws), `augmentFace`, `subsetFont` (glyph ids kept; TrueType `glyf` with composite
  parts, CFF CharStrings rebuilt with `endchar` for the rest and the Top DICT offsets moved).
- `load.ts`: `loadPubFont` fetches `/fonts/<file>` once per thread (the data worker or the page), `PubFontSet`
  (`faceFor`, `measureWith`: the layout's measure for every format), `registerCanvasFaces` (FontFace from the plain
  font bytes with weight ranges `1 600` / `601 1000` and the exact unicode-range each face draws), `exportFontSteps`.
- `pdf.ts`: `PdfPubFont`, a Type 0 font (Identity-H) with CIDFontType2 + FontFile2 (STIX) or CIDFontType0 + FontFile3
  /OpenType (CMU), W widths, ToUnicode, subset tag; `scene/pdf.ts` `PdfFonts` draws it like a standard font and
  `finish()` writes it before `save`.
- `svg.ts`: `SvgPubFonts`: the font's own family names in the file and one `@font-face` per face used, a subset font
  in a data URL. **Decision: text stays text** (selectable, editable, about 2–7 kB per STIX face, 75 kB per CMU face
  because its CFF subroutines are kept whole); an editor that ignores `@font-face` (Inkscape) uses an installed font of
  that name, then serif. Glyph paths would be exact there but lose the text; an option for E3b if wanted.
- Exports: `ExportOpts.pubFont` (checked in `worker/checkRequest.ts`), read by `worker/exportRun.ts` (SVG, PDF,
  preview), `exporters.ts` (PNG), `exportPdf.ts`; `scene/export.ts` `fontFamily` replaces the theme's family. The font
  load is a step of the export job, so it is inside the export's existing wait (O3b). The mono readouts keep the
  theme's mono face (Courier in the PDF). TikZ, matplotlib and the bundle are unchanged (E3b).

## Checks

- `lib/plotter/fonts/fonts.test.ts` (7 tests): registry and copy-fonts.mjs agree; coverage equals `missing`; the
  measure equals the files' own advances; the composite ⁴ uses the font's 4 at ²'s scale and the canvas font has no
  GSUB/GPOS; subsets keep used glyphs byte for byte (STIX `glyf`, CMU CFF CharStrings) and empty the rest; PDF exports
  have Type 0 fonts `ABCDEF+STIXTwoText-Regular` / `ABCDEF+CMUSerif-Roman` with ToUnicode, FontFile2 or FontFile3
  /OpenType, programs that read back; SVG exports have `@font-face` rules of the font's name whose fonts hold every
  character of their unicode-range, and no canvas family names.
- Harness area `pubfont` (`ui-pubfont.mjs`), Edge 158: per font the preview changes (theme, STIX, CMU all differ), PNG
  downloads, the SVG placed in the page loads its embedded faces and sets 8 of 8 plain texts within 0.5 % of the
  layout's measure, and pdf.js (pdfjs-dist 6.5, an independent reader) uses valid embedded subsets
  (`…+STIXTwoText-Regular/Bold`, `…+CMUSerif-Roman/Bold`) and extracts 7 of 8 SVG labels through ToUnicode. PDF of the
  preset plot: 21.8 kB with STIX, 112.6 kB with CMU (12.9 kB with the standard fonts).
- `npm run typecheck`, `npm test` (764 + 7 pass), `npm run check:repo` pass; `UI_ONLY=export,pubfont npm run ui`:
  29 PASS, 0 FAIL; the full `PLOTTER_PORT=3046 npm run ui`: 632 PASS, 0 FAIL, 21 NOTE; B-JS 268.2 kB before and after (the font code loads only in the data worker's export jobs and the
  lazy Export dialog).

## Left for E3b

- Presets UI, sizes in points, preview that equals the PNG pixel for pixel (both are canvas with the same faces now),
  remembered preset, the bundle; the font choice belongs in the preset.
- CMU Serif's subset carries its whole CFF subroutines (75 kB per face): subsetting the subroutines would cut it.
- Optional SVG text as paths; the font in TikZ (the `lmodern` or `stix2` package) and matplotlib
  (`font.family`) exports.
