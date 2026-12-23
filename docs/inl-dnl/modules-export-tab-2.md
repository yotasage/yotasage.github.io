# INL & DNL analyser: module map, the Export tab (part 2)

Part of [modules-export-tab.md](modules-export-tab.md): what the backlog sweep's steps added to the Export tab, K18b on.

- K18b: figureInput.ts `sweepRange(options)` (the Sweep's From/To, seconds from its span's start), `settlingOffsets(options)`, `FigureMake.code` on the plain settling figure (its family input for Python, TikZ and CSV; files.ts `FileFigure.code`, `fileSpec` and the jobs use it, saving.ts `codeText`, Outputs.tsx' Copy ▾ no longer drawn-only); inputs/sweep.ts `SweepAsk.range`, `sweepWindow(span, range)` (the view request over the window); FigurePanel.tsx `inl-xt-f-sweep-from|to`, `inl-xt-f-offsets`, a closed source in the Source field as "<name> (closed)"; FiguresPanel.tsx `gone` (ExportView.tsx: not among the entries): the row's `data-gone`, `inl-xt-row-source` in `--pl-danger` italics (`.gone`); catalog.ts settling `formats: 'figure'`, option `offsets` (was `step`); batch.ts `batchStems` also renames a stem that is another's derived name (`derivedOf`: `_matplotlib`, `_matplotlib_data`, `_s<n>`) before the jobs; words in inlExportTab3.ts and Nb.
- K18c (BL452): catalog.ts `session-python` (data, sources dac and adc, ext py);
  [sessionPy.ts](../../components/Inl/export/sessionPy.ts) `saveSessionPython(entry, se, lang)`, `sessionKinds(entry)`
  (loaded by `await import` from DataRows.tsx, only for sources with a chart); files.ts `pythonFile(f, ctx, stem)`;
  saving.ts exports `fileFigure`; DataRows.tsx takes `se`, ExportView passes it. Words `inl.xt.kind.session-python`
  (inlExportTab.ts, Nb).
- K19a (BL488, BL495): catalog.ts `inl-dnl` (group results, `composed: true`, options `letters`, `sharex`; 17 chart
  kinds), `CatalogKind.composed`; figureInput.ts `OWN_SIZE.stack` (760 × 640), `stackOn`, `ownSetup` gives a stack
  `stackPage`, `figureMake` builds the stack from `resultsParts` once; look.ts `chartOf` case `stack`; FigurePanel.tsx
  `inl-xt-f-letters`, `inl-xt-f-sharex`; saving.ts passes a stack's page as `setup`; sessionPy.ts leaves composed kinds
  out. New [ContactSheet.tsx](../../components/Inl/export/ContactSheet.tsx) (`inl-xt-sheet-view` `data-busy`,
  `data-left`; `inl-xt-sheet-wait`; `inl-xt-thumb` `data-id`, `data-kind`, `data-state`
  waiting/drawn/gone/empty/failed, `data-batch`, `aria-current`; `[data-sheet-room]`) and
  [thumbs.ts](../../components/Inl/export/thumbs.ts) (`THUMB_W`, `thumbSig`, `thumbSize`, `drawThumb`); ExportView.tsx
  the toggle `inl-xt-sheet` (aria-pressed), `showSheet` hides Preview and CodeView; styles `.sheet*`, `.thumb*`. Words
  `inl.xt.kind.inl-dnl` (inlExportTab.ts), `inl.xt.f.letters|sharex`, `inl.xt.sheet*`, `inl.xt.notInBatch`,
  `inl.xt.thumb*`, `inl.wait.sheet` (inlExportTab3.ts), each with Nb.
- K19b (BL490, BL494): look.ts `LookExtra.placed(panels, notes)`; Preview.tsx `onNotes(notes, 'move'|'add')`,
  `placing`, `onPlaced`, `newText`: pointer handlers on `inl-xt-canvas` (`data-placing`, `data-notes`; hit, drag, place
  in figure units), the hint `inl-xt-place-hint` (`.placeHint`), Escape cancels; FigurePanel.tsx `placing`, `onPlace`,
  `inl-xt-note-place`, `inl-xt-note-place-arrow` (aria-pressed), the fields `inl-xt-note-x|y`, `-x2|y2` (`data-note`);
  ExportView.tsx `placing`, `onNotes` (a `replace` with its undo label), the pending link (`resolveFigLink`, `linkRest`
  for figures whose source opens later), `autoName` from fileNames.ts `autoNameWith(t)`; ExportTab.tsx
  `PendingExport.link`, `.bad`, `useExportHold` reads `&inlx=` once at mount (figLink.ts loaded only then), the tab
  opens by itself once a link's files are open; saving.ts `CopyKind` `link`, `figuresLink(se)`, `CopyOut.tooLong`;
  Outputs.tsx Copy ▾ `inl-xt-copy-link`. Words `inl.xt.f.place*`, `inl.xt.place*Hint`, `inl.xt.f.note*`,
  `inl.xt.undo.note*`, `inl.xt.copy*.link`, `inl.xt.figLink*`, `inl.xt.undo.figLink` (inlExportTab3.ts, Nb).
- K19c (BL478): doc.ts `SourceKind` `theory`, `THEORY_ID`; catalog.ts group `theory`, `THEORY_IDS`, 21 kinds
  `theory-<id>` (`formats: 'drawn'`: PDF, SVG, PNG, JPG; options `delta`, `pos` for the two slider figures); facts.ts
  `THEORY_ENTRY`; new [theory.ts](../../components/Inl/export/theory.ts) (`theoryLoad`, `theoryReady`, `theoryFigData`,
  `theoryWords`, `theoryMake`, `makeFigure`, `figureSetup`, `figureSize`; Preview.tsx, thumbs.ts and saving.ts ask it,
  to be folded into figureInput.ts when that file is next edited, notes-K19c.md); ExportView.tsx `AddPanel` (groups
  `data-group`, the theory's under every source); FigurePanel.tsx `inl-xt-th-delta`, `inl-xt-th-samples`,
  `inl-xt-th-note` (Axes, Traces, Notes and legend fields hidden for a theory figure); Outputs.tsx Copy ▾'s code items
  off for a `drawn` kind; fileNames.ts `{source}` for the theory; lib/ui/i18nRegister/inlTheoryFigs.ts (the figures'
  words alone). Words `inl.xt.group.theory`, `inl.xt.theory`, `inl.xt.th.*`, `inl.xt.w.theory`,
  `inl.xt.kind.theory-<id>` (inlExportTab.ts, Nb).
- K25a (BL497, BL298; [notes-K25a.md](notes-K25a.md)): facts.ts takes the Sweep's `lanes` from overviewLanes.ts
  `sweepLanes(x, laneMetas(x), FIGURE_LANES, …)` with readings (the figure's default A − B lane, as `SweepRequests`
  asks them), no longer the stand-in. exportRun.ts `saveDrift(x, src)`; saving.ts `drift-csv`; catalog.ts kind
  `drift-csv` (group data, needs `drift`). Words `inl.xt.kind.drift-csv` (inlExportTab.ts, Nb).
- K26a (BL585, BL595): export/inputs/compare.ts: Runs from `pooledRunsSource`; `CompareData.unit`, each line's table, `compareInUnit` for Runs, Up/down, Logs, Pair; `compareInput` → `CompareInput.unit`.
- K26b (BL597, BL596, BL592; [notes-K26b.md](notes-K26b.md)): catalog.ts `model-pn` (group drift, `pairOnly`, `composed`, option `letters`), `FormatFamily` `shapes` (the theory's kinds), options `wpoly` (inl), `ci` (allan), `udBars`, `keepOffset` (updown), `pairNoise`, `ratio` (noise), all off by default; figureInput.ts `stackSize`, `driftPn`, `ARCH_OPTIONS`, `archOptions`, `figureMake(…, lookFields)` with the theory's answers folded in (`ownSetup`, `ownSize` too; theory.ts keeps `theoryLoad`, `theoryReady`, `theoryFigData`, `theoryWords`, `theoryMake(fig, t, look)`), `FigureMake.shapes`; files.ts `FileFigure.shapes` (Python and TikZ of the drawn list); saving.ts `shapes`, `codeText`, `copyOut`; Outputs.tsx Copy ▾ data off for `shapes`; ExportView.tsx `[THEORY_ENTRY]` with no session, `inl-xt-add-nodata`, `addShown` → `model-pn` and `archOptions`, `ShownCopy.options`; FigurePanel.tsx `stackSharesX`, `inl-xt-f-opt-<key>`; sessionPy.ts and reportMore.ts `archOptions`; inputs/results.ts the plain chart's `wpoly`; reportInput.ts `wpoly` from `st.arch`. Words `inl.xt.kind.model-pn`, `inl.xt.noDataTheory`, `inl.xt.f.opt.wpoly|ci|udBars|keepOffset|pairNoise|ratio`, `inl.xt.th.note` reworded (inlExportTab.ts, Nb).
- K27b ([notes-K27b.md](notes-K27b.md)): lib/inl/exportTab/parts.ts (`FigurePart`, `PART_IDS`, `partsOf`, `combineFigures`, `swapParts`); catalog.ts options `half`, `one`, `limit`, kind `combined` (never offered in Add figure). components/Inl/export: inputs/guides.ts, combine.ts, CombineForm.tsx; figureInput.ts `composed`, `FigureMake.panels`; look.ts `legendSpot`, `spotOf`; files.ts `fileSpec(f, look, ctx)`; theory.ts `theoryLookOf`; Preview.tsx `Touch`, `HOLD_MS`, `data-held`. Test ids `inl-xt-f-opt-half|one|limit`, `inl-xt-f-parts`, `inl-xt-f-swap`, `inl-xt-drag-hint`, `inl-xt-th-nolegend`. Words: inlExportTab.ts `inl.xt.f.opt.half|one|limit|noLimit`, `inl.xt.th.noLegend|notesPlace`,
`inl.xt.th.note` reworded; inlExportTab3.ts `inl.xt.kind.transfer-inl|runs-updown|adc-hist-trans|combined`, `inl.xt.cb.*`,
`inl.xt.dragHint`, three hints reworded; inlTheoryFig3.ts `inl.th.fig.lg.*`.
- K27c ([notes-K27c.md](notes-K27c.md)): catalog.ts options `of`, `bandLen`, `atMs`; components/Inl/export: SettlingFields.tsx (test ids `inl-xt-f-settling-of`, `inl-xt-f-visit`, `-visit-prev`, `-visit-next`, `-visit-is` with `data-visit`); inputs/settling.ts `settlingLoad`, `stepProfile`; inputs/facts.ts `runsOf`.
- K23 (ADC script, tables, report, limits, page codes): listed in [modules-adc.md](modules-adc.md).
