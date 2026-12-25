# Step K19a: Export tab features, part 1 (BL488, BL495)

Done 2026-12-20 on `inl-dnl-3`, beside step K13c in the same worktree. Commits: c09f5bcd (the export harness areas
on K13b's PlSelect, asked by the coordinator), 796ab044 (BL488), b416d251 (BL495) and this file.

## What the visitor gets

- **BL488, INL over DNL as one figure.** Add figure ▾ lists "INL over DNL" under Results for each log and the pair
  (needs two codes, as INL and DNL). It is one figure: the INL as (a) over the DNL as (b), one code axis (the x tick
  labels and the x label only under (b); a zoom set on the top panel moves both), in every format the tab writes:
  PDF, SVG, PNG, JPG, the Python script (`plt.subplots(2, 1, sharex=True)`, `set_title("(a)", loc="left")`), TikZ
  (two axes, `title={(a)}`) and the CSV (long form, a panel column, as for any figure with two x). The look, the trace
  looks (one per trace name: INL's and DNL's lines are separate traces, a name in both is one), axis labels per panel,
  notes, title and legend work as on any figure. Its page: the look's preset with the height 1.8 times (IEEE one column
  252 × 324 pt, two columns 515 × 389 pt); the Default draws it at its own 760 × 640 units; its own size works as for any
  figure. The Figure tab has two boxes, "Panel letters (a), (b)" and "One code axis for both" (on by default; each a
  plain option with Undo), so neither is forced.
- **Which compositions, and how they are made.** Offered: INL over DNL for a DAC log and for the pair. Not offered:
  the ADC (its Transition levels chart already draws DNL over INL on one code axis), the transfer (it already has its
  residual strip below), other pairs of charts (each would need its own decision of shared axes). Made as a kind in Add
  figure ▾, not by combining two figures of the list: a kind keeps the doc model (one source, one kind, its options),
  so names, batch, undo, the kept doc, the session file, Copy and every writer take it unchanged. The machinery is
  general (`lib/inl/export/stack.ts`: any charts as parts, shared x or not, letters), so a later pair is one line in
  `STACKS` and one case in figureInput.ts. It is left out of the session's Python script (its two charts are there).
- **BL495, the contact sheet.** "Sheet" in the toolbar's view group (Norwegian "Ark", pressed while shown; off without
  figures) puts every figure of the list in the stage as thumbnails, in the list's order, each drawn as its file
  (thumbs.ts follows Preview.tsx: own page, publication font, the look, the notes; a Sweep figure asks the worker for
  its lanes). Out of the batch: dimmed, "not in the batch". The chosen figure is marked (`aria-current`) and focused when
  the sheet opens. A thumbnail pressed or Enter selects that figure and shows it in the preview (the sheet closes, the
  focus goes back to Sheet); Escape closes without choosing. Keys: one Tab stop, ← → between thumbnails, ↑ ↓ a row, Home
  and End. Fit and 100 % are off while it shows. Thumbnails are drawn when they come within 200 px of the sheet's view
  (an IntersectionObserver on the sheet's scroller), one at a time with a macrotask between them, and drawn again only
  when the figure, the look or the session changes. Past 150 ms the sheet's head says "Drawing the thumbnails: n of m"
  with a bar, and the status line has the wait (kind `sheet`, its share). At 390 px two to a row in a sheet scrolled
  inside 70 % of the screen's height.

## Checks

- **check-py**: 164 cases (159 + 5 stacked), all pass: the stacked cases (stackCases.ts: plain at IEEE one and two
  columns, the publication look at the thesis page, the greyscale look with the legend below, apart without letters)
  are run as look cases (spec arrays against the inputs, every artist and value, the look in the JSON, the drawn
  sheet beside matplotlib in out/py/look-sheet-7.png) and checked for the axes in order, the titles (a), (b) and the
  shared x (one xlim, no x tick labels or label on the top axes). 1 043 spec arrays equal the inputs' fields; K18c's
  text checks pass on them (the DNL's carry labels clear of the data once the stack's page is taller).
- **check-tex**: 146 documents (141 + 5), all compile with pdflatex and read back; looked at plain@ieee-single and
  pub@thesis-a4.
- **Unit tests**: `lib/inl/export/stack.test.ts` (6: helpers, the drawn stack's panels, gap, letters, upper x labels
  left out, one background, trace ids; the view and a look per part, apart; the spec's panels, shares, titles, labels
  once, every `src` field read back through `figureField`, the CSV; the five cases drawn as SVG and PDF at their presets;
  the catalogue and `stackPage`). Whole suite on Node 22: 2 341 tests, 2 336 pass, 3 skipped, 2 fail: the two
  10M-sample timing tests (exportRun.test.ts passes alone; sliced.test.ts' eye opening 15.45 ms against 10 ms alone
  too, with K13c's agent working: the known plotter timing budgets, none of K19a's files).
- **UI**: `npm run ui -- --area exporttab,exports,exportfiles,bjs`: 138 PASS, every check (the areas exports, exportfiles
  and exporttab again pass on K13b's PlSelect; an earlier run's two FAILs were the phone check's own measure, fixed);
  `--area k19a` (part 7 alone): 26 PASS, no FAIL: INL over DNL offered, drawn 608 × 512 pt, its Figure tab, Python,
  TikZ, CSV, saved in all seven formats (PDF 608 × 512 pt, PNG 1520 × 1280), the saved Python script run, letters off
  and Undo, the pair's drawn; the sheet with 5 figures all drawn, marked and focused, one Tab stop, Home/→/Enter/Escape;
  at a 20 times slower CPU the wait line with its bar and the status line's wait shown and gone after 366 ms; at
  390 px 25 figures, the 14 far from the view waiting, drawn once scrolled to; screenshots looked at:
  out/exporttab-sheet-{1440,390}-{light,dark}.png and the saved out/k19a-stack.png.
- **B-JS 111.4 kB** in the last run (111.8 kB the run before; bar ≤ 112). `check-bjs.mjs --modules` lists none of K19a's files in the first load (ContactSheet
  and thumbs are in the part `exportTab`, stack.ts and stackDraw.ts in it and in saving.ts' chunk); the 0.6 kB over
  K13b's 110.8 kB is K13c's uncommitted chart-menu work in the tree at the time (menuStore.ts, menuKeys.ts,
  lazyPart.tsx, useChartLegend.tsx are in the list).
- `npm run typecheck` (both configs) clean. `npm run check:repo`: 8 of 9 pass; the translation parity fails on
  K13c's uncommitted `inl.part.menu` in lib/ui/i18n/inl.ts, none of K19a's words.

## Left

- Python and TikZ place a stack's legend by their own rules, as for every figure: at IEEE one column matplotlib puts
  it above the panels where the drawn figure finds a free corner in (b).
- The thumbnails are drawn on the page's thread (one at a time, about 10 ms each); a list of 64 figures at a slow CPU
  takes a few seconds, shown as above.
- More compositions (transfer over INL, Runs over Up/down, the ADC's histogram over its transitions) and a "Combine
  these figures" action over two figures of the list: new backlog item if wanted.

## For the coordinator to merge

- **modules-export.md**: new [stack.ts](../../lib/inl/export/stack.ts) (K19a, BL488): `StackPart` (`id`, `letter`,
  `share`, `make(w, h)`), `StackInput` (FrameInput + `kind`, `theme`, `width`, `height`, `parts`, `shareX`,
  `letters`), `STACKS` (`inl-dnl`: inl, dnl), `isStackKind`, `STACK_GAP`, `LETTER_PX`, `LETTER_ROOM`, `STACK_TALLER`,
  `stackPage(setup, n)`, `stackPanelId` (`main` → the part's id, else `<part>-<panel>`), `letterOf`, `viewX`,
  `partView`, `partStyle` (`<part>:<id>` looks over the shared ones), `partInput` (the stack's theme and frame fields),
  `unionX`, `traceIdIn`, `stackSpec(s, extra, spec)`, `stackField`. New [stackDraw.ts](../../lib/inl/export/stackDraw.ts):
  `stackBuilt(s, chart)`. Test support [stackCases.ts](../../lib/inl/export/stackCases.ts): `STACK_SIZE`, `ownerParts`,
  `ownerStack`, `stackCases()` (LookCase-shaped). pyspec/index.ts: family `stack`. python.ts: every panel's `title`
  (was the first only). pyparts.ts: the check JSON's `axes[].title`; a text clipped out of its axes is `shown: false`.
  Test `stack.test.ts`.
- **modules-export-tab.md** (a K19a line): catalog.ts `inl-dnl` (group results, `composed: true`, options `letters`,
  `sharex` on/off; 17 chart kinds), `CatalogKind.composed`; figureInput.ts `OWN_SIZE.stack` (760 × 640), `stackOn`,
  `ownSetup` gives a stack `stackPage`, `figureMake` builds the stack from `resultsParts` once; look.ts `chartOf` case
  `stack`; FigurePanel.tsx `inl-xt-f-letters`, `inl-xt-f-sharex`; saving.ts passes a stack's page as `setup`;
  sessionPy.ts `sessionKinds` leaves composed kinds out. New [ContactSheet.tsx](../../components/Inl/export/ContactSheet.tsx)
  (`inl-xt-sheet-view` `data-busy`, `data-left`; `inl-xt-sheet-wait`; `inl-xt-thumb` `data-id`, `data-kind`,
  `data-state` waiting/drawn/gone/empty/failed, `data-batch`, `aria-current`; `[data-sheet-room]` the scroller) and
  [thumbs.ts](../../components/Inl/export/thumbs.ts) (`THUMB_W`, `thumbSig`, `thumbSize`, `drawThumb`); ExportView.tsx
  the toggle `inl-xt-sheet` (aria-pressed) in the view group, `showSheet` hides Preview and CodeView; styles
  `.sheet*`, `.thumb*` in InlExportTab.module.css.
- **modules-harness*.md**: check-py and check-tex run stackCases.ts (`k.stack`; check-py's K19a line: axes in order,
  letters, shared x; both use `stackPage` for the page); new `ui-exporttab-g.mjs` (area exporttab part 7,
  `exportK19aChecks`; `--area k19a` runs it alone); ui-exports.mjs, ui-exporttab.mjs and ui-exporttab-c.mjs read and
  choose the source switch, the dock's log and the ADC source through `pickChoice`, `choiceOptions`, `firstAdcSource`
  and the button's `data-value` (K13b's "Left" item done).
- **Words** (added): `inl.xt.kind.inl-dnl` in inlExportTab.ts and Nb; `inl.xt.f.letters`, `inl.xt.f.sharex`,
  `inl.xt.sheet`, `-Tip`, `-Title`, `-Count`, `-Keys`, `-Wait`, `-None`, `-Pick`, `inl.xt.notInBatch`,
  `inl.xt.thumbWaiting|Gone|Empty|Failed`, `inl.wait.sheet` in inlExportTab3.ts and Nb.
- **Backlog**: BL488 and BL495 done (done-inl.md). New item if wanted: more compositions and a "Combine these figures"
  action (see Left). notes-K13b.md's "Left" item on ui-export*.mjs' native selects is done (c09f5bcd).
