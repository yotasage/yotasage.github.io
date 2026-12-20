# INL & DNL analyser: module map (the parts loaded on first use)

Step V6d (B-JS ≤ 120 kB gzip, BL438) split from the page's first load what a first look does not need. This file
lists the parts and how they load; the files' own lines are in [modules-page.md](modules-page.md) and its other parts.
The numbers are in [notes-V6d.md](notes-V6d.md), the check in [performance.md](performance.md) "How measured".

## How a part loads

- [lazyPart.tsx](../../components/Inl/lazyPart.tsx): `part(name, load)` keeps one promise per part (loaded once, kept;
  a failed load may be tried again); `usePart(part, on)` asks for it while `on` and returns `{ mod, failed }`; while a
  visitor waits, the wait is in `inlWaits` with kind `part` (the status line's `InlWait` says "Loading the chart…"
  after 150 ms, words `inl.wait.part` and `inl.part.<name>`), and `PartLoading` (`inl-part-loading`, `data-part`) says
  `inl.part.loading` in the part's place after 150 ms, or `inl.part.failed`; one status-line wait per part however many
  components ask for it (P2, `beginWait`). `prefetchParts()` loads every part on
  idle once the first files are opened (InlTool's effect on `phase !== 'empty'`), without a wait, so a first opening
  seldom waits; a part made with `part(name, load, false)` is left out of it (P3: `theory`, which brings KaTeX). `?inlSlowParts=<ms>` (at most 10 s) delays each load and turns the prefetch off, for area `parts`.
- K13b: lazyPart.tsx `PartName` `pick` (`inl.part.pick`; LazyPick.tsx, pickPart.tsx).
- A dynamic import of our own file needs `// @ts-expect-error` (TS2835, CLAUDE.md "tsconfig uses module node16").

## The parts

| Part | Loaded by | What it holds | Wait shown |
|---|---|---|---|
| `logs` | [LogsPanel.tsx](../../components/Inl/LogsPanel.tsx) (W5a), as soon as files start opening (phase not `empty`, or parts held), and on idle | [LogCards.tsx](../../components/Inl/LogCards.tsx): the pair block (with the clock chip's use) and the log cards with their menus, remove (LogRemove.tsx's `removeLog`/`removeFile`) and the row's press; LogsPanel keeps the head, the empty and failed lines and `swapPair` (W5a moved them out of the first load: B-JS 117.7 → 114.3 kB) | in the cards' place ("Loading the logs…") and on the status line |
| `more` | ResultCharts.tsx, when a More ▾ chart is chosen | [MoreChart.tsx](../../components/Inl/MoreChart.tsx): `useCompare`/CompareBox, `useArch`/ArchBox, `useDriftView`/DriftBox with their chart builders (compare*.ts, noise.ts chart, arch.ts, driftfit.ts) and export/inputs/compare.ts, arch.ts, drift.ts and choice.ts (E2b); it hands the chart's note and one-code choice back through `onInfo` (`MoreInfo`, tagged with the kind) | in the chart's place |
| `adc` | InlTool.tsx, when an ADC log is shown | AdcBox.tsx with lib/inl/chart/adc.ts and [adcFigure.ts](../../components/Inl/adcFigure.ts) (`adcFigureBuild`, `adcFigureName`, split from adcView.ts) and export/inputs/adc.ts (`adcChartWords`, `adcInput`, `AdcLook`, E2a) | in the stage |
| `dock` | InlTool.tsx, when the dock opens | InlDock.tsx and its tabs (DockCodes, DockVisits, DockRuns, AdcCodes, InlTable, lib/inl/export/tables.ts); the tab ids are in [dockTabs.ts](../../components/Inl/dockTabs.ts) | in the dock |
| `inspector` | [inspectorPart.tsx](../../components/Inl/inspectorPart.tsx) (W4b-2, D64): `InspectorPart` in the right panel's Inspector tab while it shows, InlTool.tsx' trace opener (a row's press, the pair's box, the legend, Traces ▾) at once; the idle prefetch | [InlInspector.tsx](../../components/Inl/InlInspector.tsx) with its Data section, the Trace section's frame and the Inspector's words (inlLater2.ts); [chartName.ts](../../components/Inl/chartName.ts) | in the tab, in the plotter's InspectorFrame (`inl.part.inspector`), and on the status line |
| `setup` | declared in inspectorPart.tsx (W4b-2, so the idle prefetch knows it before the Inspector loads); InlInspector.tsx, when a section it holds is open and shown (W4b-1: a log's Test and Links and the pair's Pair only with their target opened) | [InspectorParts.ts](../../components/Inl/InspectorParts.ts): the Test (W4b-1, B-JS: InspectorAdc.tsx with SettingFields), Links, Steps (with the settling chart), Levels and codes, Pair, Linearity, Drift and Advanced sections; Data stays | in each open section |
| `keys` | InlTool.tsx, when the key map opens | KeyMap.tsx | status line only |
| `head` | [HeadlineSlot.tsx](../../components/Inl/HeadlineSlot.tsx), fetched at page start (`prefetchHead`, not on idle) and asked for while the strip is shown (H2a, D46); W5a: `useHeadDoc` reads `x.view.head`, so a reference naming a removed log is left out, never dropped by H2c's effect, and Undo of the remove brings it back | [HeadlineStrip.tsx](../../components/Inl/HeadlineStrip.tsx) with lib/inl/headline/view.ts, its words (inlHeadView.ts) and styles/InlHeadMeter.module.css (H2c: the meter view, the tools, the chip; its class map stays out of the first load) | a placeholder of the strip's height ("Loading the headline…") and the status line |
| `headEdit` | [HeadlineStrip.tsx](../../components/Inl/HeadlineStrip.tsx) (in the chunk `head`), when Customize… or a tile's ⋮ opens (H2b, D46) | [HeadlineEdit.tsx](../../components/Inl/HeadlineEdit.tsx) (Customize…, the tile menu, Limit…) with styles/InlHeadEdit.module.css and the later words (`inlLater.ts`, for the Inspector's limit words) | under the strip's end ("Loading the headline's settings…") and the status line |
| `notes` | [notesPart.ts](../../components/Inl/notesPart.ts) (P2, D56, BL440): every chart's thin [useChartNotes.tsx](../../components/Inl/useChartNotes.tsx) while a note tool is chosen (Notes ▾, T, A, M) or the chart has notes; InlTool while the page holds any note (a session file, an undo); exportRun.ts' `saveFigure` before it draws (the report's reportInput.ts imports annotate.ts itself); the idle prefetch | [ChartNotes.tsx](../../components/Inl/ChartNotes.tsx) (`ChartNotesHost`, `figureNotes`), NoteParts.tsx, noteOps.ts, noteSources.ts, lib/inl/plot/annotate.ts and annotateForm.ts (8.4 kB gzip); until it is there a chart draws no notes and a press with a note tool does nothing, the tool staying chosen | status line only |
| `colour` | [SwatchPart.tsx](../../components/Inl/SwatchPart.tsx), in a note's popover (P5b: the legend's popover and the trace inspector import ColorSwatchPicker in the part `look`) | the plotter's ColorSwatchPicker with lib/plotter/types.ts (`CURATED_SWATCHES`) and Plotter.module.css; a dashed box of the trigger's size holds the place | status line only |
| `look` | [lookPart.ts](../../components/Inl/lookPart.ts) (P5b, D52): InlInspector.tsx while a trace is opened, the legend's popover; the idle prefetch | [TraceInspector.tsx](../../components/Inl/TraceInspector.tsx) (the section Trace) with LegendPopover.tsx, lib/inl/plot/lookSetters.ts, the plotter's ColorSwatchPicker and the words inlLooks2.ts | in the section (`inl.part.look`); the legend's popover waits on the status line |
| `traces` | [tracesPart.ts](../../components/Inl/tracesPart.ts) (W5b, D60): LeftPanel.tsx' `TracesTab` while the Traces tab is chosen; the idle prefetch | [TracesRows.tsx](../../components/Inl/TracesRows.tsx), the Traces tab's rows, with chartName.ts, the plotter's PlotterIcons.tsx and Plotter.module.css and the words inlLooks2.ts | in the tab (`inl.part.traces`, "Loading the traces…") and on the status line |
| `exportMenu` | Removed in E6 (D93): ExportItems.tsx, exportMenuPart.ts and the words inlExportMenu*.ts went; File ▾'s session items are in the first load (FileSession.tsx), the tables and documents in the Export tab (part `exportTab`, export/DataRows.tsx) | | |
| `lookDraw` | [lookDrawPart.ts](../../components/Inl/lookDrawPart.ts) (P6c-1, D56): plotLooks.ts' `useKindLook` while a chart's style has a look beyond the colours (width, dash, markers, opacity) and the drawing is not there (kept settings, a session, a link, the inspector); the idle prefetch | lib/inl/plot/restyle.ts (`restyle`, `lineMarkers`, `putLook`, set into frame.ts' `TraceSink.put` on import); the chart draws the colours alone until it is there, then again (styleFor's style changes with `lookDrawn`); exportRun.ts imports it, so figures and the report never wait | status line only (`inl.part.lookDraw`) |
| `figExport` | Removed in E6 (D93): FigureExport.tsx, `FigExportHost`, `openFigExport`, styles/InlExport.module.css, inlFig*.ts; the Export tab's preview and Save ▾ (part `exportTab`) replace the dialog | | |
| `theory` | [TheoryTab.tsx](../../components/Inl/TheoryTab.tsx) (P3, D49), while the Theory tab shows; never on idle (`idle` false) | Theory.tsx with KaTeX, the Bibliography and the theory's words (lib/ui/i18nRegister/inlTheory.ts) | the frame's head and `PartLoading` in the view, and the status line (`inl.part.theory`) |
| `exportTab` | [ExportTab.tsx](../../components/Inl/ExportTab.tsx) (E5a, D94), while the Export tab shows; the idle prefetch after the first result | export/ExportView.tsx with FiguresPanel.tsx, Preview.tsx, figureInput.ts, look.ts and the inputs' builders, E1's shell (lib/inl/exportTab/), the words inlExportTab.ts + Nb (lib/ui/i18nRegister/inlExportTab.ts); figures.ts with the fonts is loaded by Preview.tsx with `await import` on its first drawing | `PartLoading` in the view and the status line (`inl.part.exportTab`) |
| `sweep` | InlTool.tsx (`SweepPart`, K16), while the Sweep tab shows; fetched by `prefetchPart` as soon as the first files are read | [Overview.tsx](../../components/Inl/Overview.tsx) with OverviewBar.tsx, [sweepEdits.ts](../../components/Inl/sweepEdits.ts) and lib/inl/chart/overview.ts (`SWEEP_KEY` and the fit store stay in overviewLanes.ts, on the first load); B-JS 118.8 → 110.0 kB | `PartLoading` "Loading the Sweep…" (`inl.part.sweep`) in its place after 150 ms |

Loaded on first use before V6d and unchanged: the worker and its client (useInlSession.ts), the exports and report
(exportRun.ts), the theory (TheoryPanel.tsx → Theory.tsx, which now also registers its words; P3: the part `theory` below).

## Icons and words

- [InlIcons.tsx](../../components/Inl/InlIcons.tsx): the 28 icons the analyser draws (W5a: IconTrash), copied from
  components/Plotter/PlotterIcons.tsx (69), because the bundler keeps a module whole; a new icon is copied in here.
- Words: English at once and Norwegian only when Norwegian is chosen, as the plotter's (P5): every `inl*.ts` keeps
  `en` and its `inl*Nb.ts` the `nb` (lib/ui/i18nRegister/inl.ts registers the English and an NB loader; check:repo's
  parity check pairs the twins). The words only the parts show are in lib/ui/i18n/inlLater.ts (stage settings, dock
  tables) and inlLater2.ts (More ▾ charts, exports, key map, view rows), registered in English by
  lib/ui/i18nRegister/inlLater.ts, which every part imports. The theory's words (inlTheory.ts, inlTheory2.ts, both
  languages) are registered by lib/ui/i18nRegister/inlTheory.ts, imported by Theory.tsx; the theory's title and topic
  names, shown before, are in inlRail.ts. A new key goes in the file of the part that shows it; one shown before any
  part loads goes in the first-load files, never in inlLater*.ts. P5b: the part `look`'s words are in inlLooks2.ts
  (lib/ui/i18nRegister/inlLooks2.ts), the annotations' in inlNotes.ts (lib/ui/i18nRegister/inlNotes.ts, imported by
  ChartNotes.tsx and reportInput.ts), both out of the first load. Later words of the parts: inlLater3.ts (K10's fields, K16's file move `inl.part.grabTitle`, `inl.part.moving`) and inlLater4.ts (K7p's Show ▾ items of the More ▾ charts), each with its `*Nb.ts`, registered by lib/ui/i18nRegister/inlLater.ts and the Norwegian loader; K16's `inl.undo.moveEdge` is in inlLater*, and `inl.part.sweep`, `inl.ov.fit`, `inl.ov.fitTitle` and the longer `inl.ov.help` in the first-load inl*/inlPage* files.
