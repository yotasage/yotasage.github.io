# Plotter E3b: publication presets and the live export preview

Step E3b of [milestones-2.md](milestones-2.md) E3 (after [notes-E3a.md](notes-E3a.md), the fonts). Done 2026-12-07 on the
Claude run's branch. With it **E3 is done**.

## What the owner should know

- The Export dialog has a **Preset** list, then Width × Height in pt, in or mm, **Text (pt)**, **Lines (pt)**, the
  **Text font** (E3a) and **DPI** (PNG and bundle). Any edit makes the setup **Custom** (back to the preset when the
  values are a preset's again); **Reset to default** shows whenever the setup is not the default. The setup is
  remembered in `localStorage` (`ys.plotter.exportSetup.v1`, the default by forgetting the key), so it lasts across
  visits for every workspace (ux.md §9 says "per workspace": one setup for all is simpler and a paper's figures share
  one setup; decision).
- **Presets** (text = ticks, axis labels and legend; lines = the widest trace, the others in proportion):

  | Preset | Size | Text | Lines | Font | DPI | Source |
  |---|---|---|---|---|---|---|
  | Default | 10 in × plot's aspect | plot's own | own | theme | 300 | the plotter's 960-unit figure (as before) |
  | IEEE one / two columns | 3.5 in (252 pt) / 7.16 in × 2.5 / 3 in | 8 pt | 1 pt | STIX Two Text | 600 | IEEE Author Center, "Resolution and size" (journals.ieeeauthorcenter.ieee.org/…/resolution-and-size/, read 2026-12-07): one column 3.5 in, two columns 7.16 in; >300 dpi colour, >600 dpi line art. The page gives no text size; 8 pt is the milestone's |
  | ACS one / two columns | 3.25 in / 7 in | 7 pt | 0.75 pt | theme | 600 | ACS "Graphics preparation" (pubs.acs.org/page/4authors/submission/graphics_prep.html): **not read** (HTTP 403 to automated fetches); values from the guide as commonly quoted (3.25 in / 7 in, text ≥ 4.5 pt). Recheck in a browser |
  | Elsevier one / two columns | 90 mm / 190 mm | 7 pt | 0.75 pt | theme | 500 | Elsevier "Artwork sizing" (elsevier.com/…/artwork-sizing, read 2026-12-07): single 90 mm (255 pt), 1.5 column 140 mm, double 190 mm (539 pt); lettering 7 pt printed (≥ 6 pt sub/superscripts); 300/500/1000 DPI halftone/combination/line art |
  | Nature one / two columns | 89 mm / 183 mm | 7 pt | 0.75 pt | theme | 450 | Nature final-submission guide (nature.com/nature/for-authors/final-submission): **not read** (login redirect); 89 / 183 mm and 5–7 pt text as commonly quoted. Recheck in a browser |
  | Thesis, A4 text width | 160 mm × 100 mm | 10 pt | 1 pt | CMU Serif | 300 | A4 (210 mm) with 25 mm margins; LaTeX look |
  | Slide 16:9 | 10 in × 5.625 in | 18 pt | 2.25 pt | theme | 192 | 16:9 figure on a 13.33 in slide; 192 = 2× screen |

- **Layout (decision):** a preset with a text size lays the figure out with its text at 11 figure units and prints
  `textPt / 11` points per unit, so margins, tick gaps and the plot's smaller labels keep their proportion to the text
  at every size (the layout's margins are fixed in units; an 18 pt slide text at 0.75 pt per unit would not fit them).
  The plot's small labels (reference lines 10.5 units, spans 10, the title 1.125 × text) therefore printed at 7.6, 7.3
  and 9 pt in the IEEE preset; **changed at Checkpoint 3** ([notes-CP3.md](notes-CP3.md)): no text of a preset is below
  its size (7.6 pt broke IEEE's 8 pt minimum), only the title is larger. With a publication font the **tick labels are set in it too** (they were the mono face
  in E3a): a paper's numbers are in its text font. The cursor readouts keep the mono face.
- **Preview = file:** the preview is the PNG's own drawing (`plotCanvasSteps`) at 96 DPI × the device pixel ratio,
  shown at its printed size on screen (96 CSS px per inch, narrower where the dialog is). At a ratio of 1 its pixels
  are those of the PNG at 96 DPI: checked byte for byte in the browser. SVG and PDF are made from the same layout
  (same width, height, text size and font measure, E3a).
- **Publication bundle** (format button): one ZIP with `<name>.pdf`, `.svg`, `_<dpi>dpi.png` (the preset's), `.tex`,
  `.py` and `_data.csv`. The TikZ and matplotlib files keep their own default size (their preset size and fonts are
  open, below). The old "Reproducible ZIP" (matplotlib) stays.
- The PDF parity note no longer calls the fonts approximate in SVG and PDF when a publication font is chosen.
- A PNG whose longest side would pass 8192 px is made at a lower DPI, with a note saying so.

## Checks

- `lib/plotter/exportPresets.test.ts` (5 tests): setup checks, edits, storage, sizes, the layout, the PNG cap; an
  IEEE one-column PDF from `exportJob` measured in the file: MediaBox 252 × 180 pt, every Tf size × the content's `cm`
  is 8 pt or a small label's proportion, STIX Two Text resources and no Courier; its SVG `width="252pt"`; the bundle's
  files. `scene/pdf.test.ts` checks every preset's page size.
- Harness areas `presets` (7 PASS) and `presetsnb` (1 PASS), Edge: IEEE preset dims and fields; at 96 DPI the preview
  canvas and the downloaded PNG decoded in the browser are both 336 × 240 and equal in all 322 560 bytes; pdf.js reads
  the PDF as 252 × 180 pt with 12 of 14 text items at 8.00 pt (the others 7.64 and 8.73: a reference-line label and
  one larger label in proportion), in embedded `…+STIXTwoText-Regular/Bold`; the SVG 252 pt wide with STIX Two Text
  `@font-face`; the bundle's six files with the PNG at the preset size; the parity note; the setup remembered across a
  reload, Reset back to the default with the key removed, 10 in shown as 254 mm; Norwegian at 390 px wide (labels,
  the thesis preset 160 × 100 mm in CMU Serif, nothing wider than the dialog). `export` checks the bundle format too.
- `npm run typecheck`, `npm test` (781 pass), `npm run check:repo` pass. `UI_ONLY=presets,presetsnb,export,pubfont,legend`:
  48 PASS, 0 FAIL. Full `npm run ui`: 639 PASS, 2 FAIL, 22 NOTE: `multi` read the SVG's `width` attribute as figure
  units (fixed: the Default keeps its width in CSS pixels, other presets in points) and `readouts` (a dock tile's flash,
  unrelated); `UI_ONLY=multi,readouts,presets` then 24 PASS, 0 FAIL.
- `npm run perf`: B-JS 269.3 kB gzip (budget 282; E3a 268.2: the dialog's code is lazy), B-EXPORT SVG 29 ms, PDF
  73 ms; B-MEM 10.50 MB "OVER" at its limit (3 runs 10.5 / 14.6 / 10.5, the machine drift O3d measured).

## Left open

- TikZ and matplotlib at the preset's size and font (`lmodern`/`stix2`, `font.family`), also in the bundle.
- "SVG text as paths" for editors that ignore `@font-face` (not done; the text stays text, E3a's decision).
- CMU Serif's subset still carries its whole CFF subroutines (75 kB per face): subroutine subsetting needs a
  CharString walker for `callsubr`/`callgsubr`; not cheap, left.
- ACS and Nature values to recheck against their guides in a browser (their pages refuse automated reads).
