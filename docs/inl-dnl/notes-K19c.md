# Step K19c: the theory's figures in the Export tab (BL478)

Done 2026-12-20 on `inl-dnl-3`, beside step K15 in the same worktree. One commit for the feature, its unit tests and
harness part; this file is the other.

## What the visitor gets

- **Add figure ▾ has a group Theory** under every source (after the source's own groups; at 390 px too): the 21
  figures in reading order, each "Figure n · <title>" ("Figur n · …" in Norwegian), always available, no log needed
  beyond the open session. The theory is one fixed source (`theory`, named "Theory"/"Teori"); it is not in the
  menu's source list, since its figures are the same for every source. A theory figure is named by its number and
  title, its files `<session>_theory-<id>.<ext>` (`{source}` is empty for it, as for the Sweep).
- **Drawn as the Theory tab draws it, from its own data** (lib/inl/theory/), not from the page's DOM: the converter
  turns a figure's `FigData` into the plotter's display list with every one of Kit.tsx's classes resolved for print
  (stroke widths, dashes, fills, the band's 18 % opacity, Inter/JetBrains roles mapped to the export's fonts, the
  light data colours `--fig-c0…7`, the theme's ink, ink-2, grid and axis, the accent, red for faults). So figures.ts'
  PDF (vector, the publication font embedded), SVG, PNG and JPG, the preview, the contact sheet and Copy ▾'s PNG and
  SVG take it unchanged. Panel titles above the panels, each panel clipped to its view box as on the page; the
  figure's own title (the Figure tab's Title field), when typed, on top.
- **What the look changes, and what not** (the Figure tab says so in one line): the page's width, the text size (the
  view box's tick text is the preset's text size: 10 units, so 8 pt at IEEE), the publication font, the line width
  (the data lines' 1.75 units become the preset's line width, the rest in proportion) and the background (none: no
  paper, no plot fill) apply. The palette, grid, frame, ticks, legend, trace looks and notes do not: the figures keep
  the Theory tab's colours and marks (their meaning is in the caption's words, e.g. "the accent marks code 4").
- **The page:** the Default preset draws a figure at its own size (panels side by side at the view box's scale: one
  panel 278 × 182 pt, two 560 × 198 pt). A preset with a height keeps its width and is made as high as the figure
  needs there: panels side by side unless over each other draws them more than 1.25 times larger, never above the
  view box's scale (so the text is at most the preset's). Figure 3 on IEEE one column: 252 × 362 pt, its panels over
  each other; on IEEE two columns: side by side. The Figure tab's own size works as for any figure.
- **The two interactive figures** export at a position of their own, a field in the Figure tab (one undo entry,
  kept in the session, the kept doc and the figures link): Figure 4 (sum) "Code 4's level moved by" in LSB (−1.6 …
  1, step 0.05, 0 first, as the slider), Figure 17 (ramp) "Samples" 1 000 … 1 000 000 (10 000 first). Not the Theory
  tab's slider position: that is the view's own state (D71), not kept anywhere.
- **Formats:** drawn only (catalogue family `drawn`): PDF, SVG, PNG, JPG. Python, TikZ and CSV are left out (each
  figure's own data and marks would need a writer of their own); a batch with only code formats says so (the
  existing `plain` note), and Copy ▾'s Python, TikZ and data are off for a theory figure.
- **Every wait shown:** the data and words load inside the preview's wait ("Drawing the preview…" past 150 ms), the
  sheet's ("Drawing the thumbnails: n of m"), and a save's ("Getting the theory's figures ready" on the status line
  before the batch when a module is not loaded yet). Each data module loads once per page (the same lazy chunks the
  Theory tab's figure groups use: `lib/inl/theory/<mod>.ts`), the figures' words with it
  (lib/ui/i18nRegister/inlTheoryFigs.ts, about 54 kB of words, never in the part `exportTab` itself).

## How it is built

- lib/inl/export/theoryDraw.ts (framework-free): `theoryKind(id)` (`theory-<id>` in lower case: the catalogue's kinds
  are), `theoryIdOf`, `isTheoryKind`, `theoryData(module, id, options)` (`<id>Fig()`, the sum at `delta`, the ramp at
  `pos`), `theoryShape`, `theoryBox`, `theoryArrange` (row or column, whichever is larger in a given box, centred),
  `theoryOwnSize`, `theoryFigSize`, `theoryPage(setup, id, title)` (`ROW_RATHER` 0.8), `pathPolys(d)` (M, L, H, V, Q,
  C, Z, relative too; curves in 8 steps), `rolePaint(role, k, ink)` (the CSS of each class), `theoryInk(theme)`,
  `markColour`, `theoryList(fig, words, theme, w, h, { title, xGrid })` → `DisplayList`, `theoryTexts(list)`,
  `THEORY_COLOURS`, `THEORY_XGRID` (allan), `SUM_RANGE`, `RAMP_POSITIONS`, `RAMP_COUNTS`.
- components/Inl/export/theory.ts (the part): `theoryLoad(kinds)` (data modules and words, once; a failure tried
  again), `theoryReady`, `theoryFigData`, `theoryWords(id, t)` (`inl.xt.th.loc` gives the language for frame.ts'
  numbers), `theoryMake(fig, t)` → `{ look: false, size, build }` or `empty`; and the pipeline's three questions with
  the theory answered: `makeFigure(fig, env, lanes)`, `figureSetup(setup, fig)`, `figureSize(fig)`, which Preview.tsx,
  thumbs.ts and saving.ts now ask instead of figureInput.ts' `figureMake`, `ownSetup`, `ownSize` (those answer every
  other figure, unchanged). Why there and not in figureInput.ts: K15 had uncommitted changes in figureInput.ts for the
  whole step; a theory figure needs nothing of the session, so its dispatch beside the pipeline is sound. Folding it
  into figureInput.ts later is a three-line change (a `case 'theory'` in `figureMake`, a line each in `ownSetup` and
  `ownSize`); the script is in "Left".
- doc.ts: `SourceKind` `theory`, `SOURCE_KINDS`, `THEORY_ID`. catalog.ts: group `theory`, `THEORY_IDS` (a unit test
  holds them to THEORY_FIGS), 21 kinds `theory-<id>` (`sources: ['theory']`, `needs: []`, `formats: 'drawn'`; options
  `delta` on theory-sum, `pos` on theory-ramp). facts.ts: `THEORY_ENTRY`, last in `sourceFacts`. figLink.ts: the
  source letter `h`. fileNames.ts: the theory's figures named by their kind's words, `{source}` empty.
  ExportView.tsx: `AddPanel` lists the source's groups and then the theory's (`[role=group][data-group=<group>]`),
  the source list without the theory; `label` names it. FigurePanel.tsx: for a theory figure the Chart section (source,
  chart, `inl-xt-th-delta` or `inl-xt-th-samples`, the note `inl-xt-th-note`), Title, Size; no Axes, Traces, legend
  fields or Notes. Outputs.tsx: Copy ▾'s Python, TikZ and data off for a `drawn` kind. Preview.tsx, thumbs.ts,
  saving.ts: `theoryLoad` before the figure is made (saving.ts in `lanesOf`, so Save, Save all, One PDF, Copy and the
  code views all get it), the page through `figureSetup` (saving.ts passes it as the file figure's `setup`).

## Checks

- **Unit tests**: lib/inl/export/theoryDraw.test.ts (6): the catalogue's 21 in reading order with their words (EN
  "Figure n · ", NB "Figur n · " with THEORY_FIGS' numbers), kinds, options, `RAMP_COUNTS` = adcFig.ts' `RAMP_SAMPLES`;
  paths; the arrangement and `theoryPage` (IEEE one column: column; two columns: row; no height: unchanged); **every one
  of the 21 ids converts in English and Norwegian**, every colour of its list a plain colour, every point finite, a
  clip per panel, every word its panels show (panel titles, axis words, labels, filled with the figure's numbers) among
  its list's texts, none unfound or unfilled; its SVG (figures.ts `figureSvg`, the STIX set) has **no `var(`**, no
  `NaN`/`undefined`/`currentColor`, every fill and stroke a plain colour or `none`; its PDF starts `%PDF-`; the sum and
  the ramp at other positions, a title, a clear background. `INL_THEORY_OUT=<folder>` writes the 21 SVGs and PDFs. With
  inputs.test.ts (the session's sources end with `theory:Theory`), catalog, doc, forms and figLink tests: all pass.
- **Whole suite on Node 22** (v22.24.0, `scripts/run-unit-tests.mjs`, K15's work in the tree): 2 362 tests, 2 356
  pass, 3 skipped, 3 fail: the known plotter timing budgets (ticks.test.ts F52 and exportRun.test.ts pass when run
  alone; sliced.test.ts' eye opening 15.1 ms against 10 ms fails alone too, as in K19a's run; none of K19c's files).
- **UI** (`npm run ui -- --area exporttab,exports,exportfiles,theoryfig,bjs`): **248 PASS, no FAIL**, with the new
  part 9 (scripts/harness/inl/ui-exporttab-i.mjs, `INL_XT_ONLY=k19c` runs it alone: 19 checks): the group Theory with
  the 21 in order under log A and log B, not a source; each of the 21 added and drawn (21 in 2.9 s; canvas at its page,
  ink on it); named "Figure 11 · …"; the Figure tab (note, position, title, size; no axes, traces, notes); Copy ▾ (PNG
  and SVG on, Python, TikZ and data off); the sum at −1.2 LSB and the ramp at 1 000 samples redraw; Figures 3, 4, 11
  and 17 saved as PDF, SVG and PNG in one ZIP each and read back (PDF 560 × 198.4 pt = the preview, PNG 1400 × 496,
  the SVG without `var(` and with the figure's words, e.g. "The levels and two lines", "Offset o(t)"); Figure 3 on IEEE
  one column 252 × 362.07 pt; the contact sheet with the 21, all drawn at a 6 times slower CPU in 3.2 s with "Drawing
  the thumbnails" shown; at 390 px the group in Add figure ▾ within the screen and Figure 11 drawn, the page 390 px
  wide; no page error. The existing parts' kind lists (ui-exporttab.mjs `sourcesAndKinds`) leave the theory's group
  out (part 9 checks it), so they are unchanged.
- **B-JS 113.0 kB** (budget ≤ 113; 111.6 before): none of K19c's files is in the first load (`check-bjs.mjs
  --modules`: doc.ts, catalog.ts, facts.ts and the rest are in the part `exportTab` and its chunks); the growth is
  K15's uncommitted work in the tree (lib/inl/chart/results.ts 6.1 kB, ResultCharts.tsx, ResultTiles.tsx at the top of
  the list).
- `npm run typecheck` (both configs) clean. `npm run check:repo`: 9 of 9 pass (translation parity with the 28 new
  words in each language).
- **Looked at** (light): the saved PDFs of Figures 3 (two panels), 4 (interactive, moved to −1.2 LSB), 11 (the drift
  model) and 17 (the ramp) rasterised by pdftoppm, their PNGs, the SVGs of Figures 3, 4, 11, 15, 7 and 17 in Edge,
  Add figure ▾ at 1440 and 390 px, the contact sheet, Figure 3 on IEEE one column, the phone page with Figure 11:
  the same marks, colours and words as the Theory tab, the publication font, nothing clipped.

## Left

- **figureInput.ts**: fold the theory's three answers into `figureMake`, `ownSetup`, `ownSize` once K15 has committed
  (if wanted; nothing needs it now): `case 'theory': return theoryMake(fig, t);` before `case 'dac'`;
  `const th = fig.kind ? theoryIdOf(fig.kind) : null; if (th) return theoryPage(setup, th, !!fig.title?.trim());` after
  `ownSetup`'s size line (its `fig` also `Partial<Pick<ExportFigure, 'title'>>`); `const th = theoryFigSize(fig); if (th)
  return th;` after `ownSize`'s settling line; then Preview, thumbs and saving can call figureInput.ts' three again and
  theory.ts drops `makeFigure`, `figureSetup`, `figureSize`.
- Python and TikZ for the theory's figures: not cheap (each figure's own marks); a writer from the display list (paths,
  texts) would give a TikZ of drawn shapes, not a pgfplots plot. New backlog item if wanted.
- The look's palette (Greyscale, Okabe–Ito …) on the theory's figures: their data colours could map through
  `paletteOf(look.palette, 8)`, but the plain build has no look; it would need the look handed to `FigureMake.build`.
  Together with grid/frame/ticks it is a new backlog item if wanted.
- The theory's figures need an open session (the tab's sources come from it); with no logs the Export tab still says
  to open some. Offering them with no logs would need the tab's empty state reworked.
- The caption ("Figure n. …") is not drawn in the figure (a paper sets its own); BL491's caption seam could add it.

## For the coordinator to merge

- **modules-export.md**: new [theoryDraw.ts](../../lib/inl/export/theoryDraw.ts) (K19c, BL478): the exports listed in
  "How it is built" above; test `theoryDraw.test.ts` (6; `INL_THEORY_OUT`). figLink.ts: source letter `h` (theory).
- **modules-export-tab.md** (a K19c line): doc.ts `SourceKind` `theory`, `THEORY_ID`; catalog.ts group `theory`,
  `THEORY_IDS`, 21 kinds `theory-<id>` (`formats: 'drawn'`, options `delta`, `pos`); facts.ts `THEORY_ENTRY` (last);
  new [theory.ts](../../components/Inl/export/theory.ts) (`theoryLoad`, `theoryReady`, `theoryFigData`, `theoryWords`,
  `theoryMake`, `makeFigure`, `figureSetup`, `figureSize`); Preview.tsx, thumbs.ts, saving.ts ask those three and load
  first (saving.ts `lanesOf`; the progress label `inl.xt.w.theory`); ExportView.tsx `AddPanel` (groups `data-group`,
  the theory's under every source, not in the source list), `label`; FigurePanel.tsx `inl-xt-th-delta`,
  `inl-xt-th-samples`, `inl-xt-th-note`, Axes/Traces/Notes and the legend fields hidden for a theory figure;
  Outputs.tsx Copy ▾'s code items off for a `drawn` kind; fileNames.ts `autoNameWith` and `{source}` for the theory.
  New lib/ui/i18nRegister/inlTheoryFigs.ts (the figures' words alone, loaded by theory.ts).
- **modules-page-theory.md** (one line under "The theory's figures"): the Export tab draws the same `FigData` through
  lib/inl/export/theoryDraw.ts (Kit.tsx's classes as print paints); a change to Kit.tsx's or InlTheoryFig.module.css'
  look should be mirrored in `rolePaint`/`axesItems` there.
- **modules-harness-ui*.md**: new `ui-exporttab-i.mjs` (area exporttab part 9, `exportK19cChecks`), called at the end
  of ui-exporttab.mjs and alone with `INL_XT_ONLY=k19c`; `sourcesAndKinds` reads kinds outside the theory's group.
- **Words** (added, inlExportTab.ts and Nb): `inl.xt.group.theory`, `inl.xt.theory`, `inl.xt.th.loc`, `inl.xt.th.note`,
  `inl.xt.th.delta`, `inl.xt.th.samples`, `inl.xt.w.theory`, and `inl.xt.kind.theory-<id>` for the 21 (lower-case ids:
  dacadc, anatomy, lines, sum, offsetgain, nonmono, visits, blocks, runterm, normalise, drift, topbit, weights, carry,
  allan, resolution, ramp, sine, stepped, bit0, lsbdef).
- **Backlog**: BL478 done (done-inl.md). New items if wanted (see Left): Python/TikZ of the theory's figures; the look's
  palette, grid and frame on them; the theory's figures with no logs open. The figureInput.ts fold-in is a small
  follow-up for whoever next edits that file.
- **howto.md** (a line for visitors, if wanted): the Export tab's Add figure ▾ has the Theory tab's 21 figures, for
  PDF, SVG, PNG and JPG at a journal's page.
