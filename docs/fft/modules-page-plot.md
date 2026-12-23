# FFT tool: module map, the page: the plot

Part of the page's module map ([modules-page.md](modules-page.md), the index; split out in U5b-2).

## components/Fft/ — the page (React), continued

- [PlotStage.tsx](../../components/Fft/PlotStage.tsx) (12.4; U4a: `data-lines`, the figure's line labels for the
  harness; U3c: the `fft-pins` overlay, usePlotMarkers, PlotChips over the canvas; U3b: the cursors' overlay `fft-cursors` under the hover's, the canvas focusable with its keys in its label, `cursors.draw` on each drawn scene; U1c-2b: the headline tiles moved to ResultsList, the
  toolbar to PlotToolbar; U2a-3a: the scene; U2b-2, P49: split by concern into the files below): the canvas drawn in a
  layout effect (`drawScene` with the site shade; while a gesture runs its live view), then `hover.refresh()`; the
  `ViewPainter` for the gestures (`paint(limits)` builds and draws a scene outside React and sets `data-drawn`,
  `data-xlim`, `data-ylim`, `data-zoomed`; `targets`: the tone (`tone.freqHz`, `spectrum.df`) and the band on the
  views with a frequency axis), "Drawing the plot…" (`fft-plot-busy`) after 150 ms while a spectrum waits for the
  scene's chunk, PlotToolbar into the toolbar host, PlotViewBar and the Export button (E1d-1: export/ExportButton) into the exports host, the box
  (`fft-zoom-box`), the wheel hint (`fft-wheel-hint`), the hover overlay (`fft-hover`) and PlotLegend over the canvas,
  the readout element (`fft-readout`, written only by the hover) into the readout host, the Window figures in the
  dock's Window figures tab while it is shown (choosing the Window view opens it: `dock.show('window')`). `hosts`
  (`PlotHosts`) put each part in its place through `into`; with hosts the card fills the stage (P10). Test ids
  `fft-plot` (`data-tab`, `data-view`, `data-scene` loading/ready/failed, `data-drawn`, `data-series` (the visible
  series), `data-hidden` (U2b-2), `data-markers`, `data-xlim`, `data-title`, `data-area` (the plot area in CSS px),
  `data-xdomain`, `data-xlabel`, `data-ylabel`). Re-exports the types of plotStageTypes.ts. U8c-2 (D42,
  [notes-U8c-2.md](notes-U8c-2.md)): `paint(limits, labels?)` draws with moved callouts too; the callouts' grip
  (`labelGrip`) is made with the scene chunk (`sceneMod.labelGrip(labelHost, canvas)`, an effect per chunk) and lent
  to usePlotView; `labelHost` (renewed every render): `on` (Spectrum or Integrated noise with the Pointer tool), the
  scene, the tab, the stored record (`baseView.labels`), `paint` and the store's `dispatch`; `data-labels` on
  `fft-plot` ("id|x|y|w|h|m;…", `labelsText`, m 1 when moved).
- [plotStageTypes.ts](../../components/Fft/plotStageTypes.ts) (2.7, U2b-2): `WindowViewId`, `PlotHosts` (X2d-1: `showSetup?`), `PlotStageProps`
  (U8c-2: `labelsMoved`, `onResetLabels` from slots.tsx's PlotSlot, for Show ▾).
- [usePlotScene.ts](../../components/Fft/usePlotScene.ts) (3.6, U2b-2): the figure's view (`FftView` with the hidden
  series from `view.hidden` and `pageLegend`), the scene through `useScene` → `sceneWithView(result, view, stored
  limits, t, w, h, plotStyle(theme), lastArea)` in render (U2b-1: the tab's stored view kept by `keepLimits`), the view
  as shown (the exports draw it), `sceneLegend` for the legend, the site shade. U8c-1 (D42): `view.labels`, the tab's
  moved callouts from `history.present.labels` (Spectrum, Integrated noise; the stored record, so stable), so a
  session or a test store shows them and the exports draw them (the drag is U8c-2's). U8d-1 (D43): `view.notes`, the
  document's notes list (`selectNotes`, every tab's; the figure shows this view's), so a session or a test store shows
  them and the exports draw them; the tools are U8d-2's.
- [usePlotSize.ts](../../components/Fft/usePlotSize.ts) (1.4, U2b-2): the canvas box's size from a ResizeObserver,
  applied in the next frame, or 120 ms after the last change while the shell has `data-dragging`.
- [usePlotHover.ts](../../components/Fft/usePlotHover.ts) (11.7, U2b-2; U3c: the pointer on a shown badge keeps the point, the canvas `data-pin` and a tooltip, `badgeAt(x, y)`; [notes-U2b-2.md](notes-U2b-2.md), P14, P13,
  E28): the hover outside React. Native `mousemove`/`mouseout` on the canvas (mouse events within 800 ms of a touch
  are the browser's and left out), `sceneHover` through the scene chunk (Alt held: the bin under the pointer; Alt over
  the plot is prevented so the browser's menu does not open, and pressing or letting go reads again), and direct DOM
  writes: the crosshair, the point's marker (a ring for the exact bin) and the two axis badges (`hoverBadges`, the
  plotter's look) in the `fft-hover` overlay (`data-badges` `axis|of|text|x|y|w|colour;…`, `data-x`, `data-y`,
  `data-bin`, `data-snap` peak/bin, `data-tap`), the readout's text and `data-x`, `data-bin`, `data-snap`. A tap (one
  finger, ≤ 10 px, < 500 ms, no gesture running; U5b-1: dragged, it moves the readout) keeps it until a tap off the plot. `clear()` (a gesture
  starts, a tab changes), `refresh()` (after a scene is drawn: read again where the pointer is). `HoverSource`,
  `PlotHover`.
- [PlotLegend.tsx](../../components/Fft/PlotLegend.tsx) (8.1, U2b-2, P15): the page's legend over the canvas (the
  figure's own is off on the page, kept in the exports): `fft-legend` (`data-offset`; U4c-2: its place and the plot
  theme's look are custom properties `--lg-right`, `--lg-top`, `--lg-bg`, `--lg-line`, `--lg-ink`, the drag sets the place's
  with `setProperty`, a swatch's colour is `--sw` and its dash `data-dashed`), the grip `fft-legend-grip`
  (drag through window listeners, arrow keys 10 px or 1 px with Shift, double click back to the corner), entries
  `fft-legend-<key>` (`aria-pressed` shown, `data-entry`; a hidden one at 45 % opacity, struck through). The place is
  the store's `view.legend[tab]` (`{ type: 'legend' }`, outside undo, autosaved), kept inside the plot's box; until
  moved (U7b, BL313) the corner when the box fits above the reference lines' labels (`LegendLook.notes`, `data-notes`),
  else just under them when it fits there, placed again once measured (a layout effect). Each
  series hides at its one home: `cmp:<dataset>` entries through `datasets.compareIds` (`{ type: 'compare' }`, as the
  Compare dock), `win-at-f0` through the Show menu's toggle, others through `view.hidden` (`{ type: 'hideSeries' }`);
  one hidden through another home stays listed dimmed while the page is open. Shown when the view has more than one
  series or any is hidden. Styles in `styles/FftPlot.module.css`.
- [export/ExportButton.tsx](../../components/Fft/export/ExportButton.tsx) (4.1, E1d-1, [notes-E1d-1.md](notes-E1d-1.md), E1e;
  in place of U2b-2's PlotExports.tsx, the "Export ▾" menu, deleted): the toolbar's Export… (`fft-export-open`, the
  plotter's primary look: FftPanels' `.menuBtn` with FftExport.module.css `.primary` and the download icon;
  `aria-haspopup=dialog`, its keys from `keyAttrs('file.export')`) in the exports host (on a phone, More). It, Ctrl+E
  (registers `file.export` with `useKeyActions`) and the palette's Export (the key's row, `runKey`) open the dialog:
  the view is taken then (the page's view with `pageLegend: false`, the pinned markers, cursors A and B from the store
  through `marksOn`/`gridOf`, U3c), the file name's default `<data>_<view>` (the menu's), and lazy.tsx `ExportDialog`
  goes through a portal into `fft-shell` (the studio tokens' root; More's panel hides when its button is pressed).
  E1e: `open(format?)` is registered with exportRequest.ts `setExportOpener` (the cards' links), and the dialog opens
  at `initial`: the link's format, else `lastExport.format` (the button, Ctrl+E, the palette).
- [export/exportRequest.ts](../../components/Fft/export/exportRequest.ts) (2.7, E1e, E2c-2, first load): `DataFormat`
  (`report-pdf|html` (E2c-2: `ReportFormat`, `isReportFormat`), `results-csv|json|tex|md`, `compare-csv|tex`), `ExportFormat`, `isDataFormat`, `lastExport` (the format shown last,
  while the page is open), `setExportOpener`/`openExportAt` (the Results card's and the Compare dock's links), and the
  Compare dock's analysed rows (`publishCompare`, `compareResults`, `subscribeCompare`; null while the tab is not shown).
- [export/ExportData.tsx](../../components/Fft/export/ExportData.tsx) (5.0, E1e, E2c-1, the dialog's chunk): the Data group's
  `DATA_FORMATS`, `dataFile(format, result, view, t, compare, at, language)` (E2c-1: lib/fft/export/resultsText.ts's
  writers over `resultsModel`/`compareModel`, the files' own words `fft.export.subHead` for the metric table's
  sub-line column and `fft.export.compareTitle` for the Compare caption; E1e's names `<data>_results.<ext>` and
  `fft_compare.<ext>`; a Compare file only with two or more rows; registers the `fftCompare` and `fftCheckText` words,
  which the model asks for), `compareOff(t, rows)`
  (`fft.export.compareClosed` while the tab is not shown, `compareFew` under two rows), `DataPreview`
  (`fft-export-data` with `data-file`, `data-lines`, `data-bytes`: the name and size `fft-export-data-file`, the first
  24 lines `fft-export-data-text`, a focusable well that scrolls inside, and how many lines more). E2c-2: the report
  formats first in `DATA_FORMATS`; `dataFile` gives none for them.
- [export/ExportReport.tsx](../../components/Fft/export/ExportReport.tsx) (12.2, E2c-2, a chunk of its own: the dialog loads
  it with next/dynamic when a report is chosen, with lib/fft/export/report*.ts and the words of
  lib/ui/i18nRegister/fftReport): `fft-export-report` (`data-format`, `data-paper` a4|letter, `data-file` the file's
  name once made, `data-preview` drawing|ready, `data-cut` "harmonics,spurs,checks" the PDF's fit left out) in the
  preview column: the paper (`fft-export-paper-a4|letter`, `aria-pressed`, the plotter's `.segmented`; stored as
  `ys.fft.reportPaper.v1`), `fft-export-report-about`, `fft-export-report-cut` (the rows the fit left out), then the
  preview: for the PDF a canvas `fft-export-report-preview` (the layout's display list by the plotter's
  `drawDisplayListSteps` at the PDF's measure, the figure's `figurePreviewSteps` in its rectangle, drawn off screen,
  the whole page in view, never past its printed size), for the HTML an `<iframe sandbox="" srcdoc>`
  `fft-export-report-frame`. The file is made a turn after the format, paper, result or setup changes, as a wait of
  kind `export` (cancellable; its share from ./reportSteps.ts), named `<data>_report.pdf|html`, handed to the dialog by
  `onFile` (`again` from the dialog makes it again after a cancel). The hook `window.__fft.exportReport` (`fmt`,
  `paper`, `at`, `cut`, `figure`, `filename`) when the harness set `window.__fft`.
- [export/reportSteps.ts](../../components/Fft/export/reportSteps.ts) (4.9, E2c-2, the report's chunk): `reportPdfShared`
  (E2b's `reportPdfSteps` with notes-E2b's share: 5 % pdf-lib and the font, 60 % the figure's PDF, 80 % the page's items,
  the embed and save the rest; parts told apart by what each step yields), `reportLayoutSteps` (the layout at the PDF's
  own measure), `reportHtmlShared` (that layout to 10 %, then `reportHtmlSteps` with BL339's `print`: the PDF's cut and
  figure height).
- [export/waited.ts](../../components/Fft/export/waited.ts) (1.3, E2c-2, moved from ExportDialog.tsx): `waited(steps, wait)`
  (the steps' `reportProgress` to the wait; throws `Cancelled` once cancelled), shared by the dialog and the report.
- lib/fft/plot/figureExport.ts, BL713, BL742: `ExportFigure.code` (`tikz()`, `python()`) is the same figure laid out at the size each code file is drawn at, `TIKZ_UNITS` (600) and `MPL_UNITS` (960) wide at the layout's aspect ratio without a text floor, each built at its first call and kept (the script's is the figure itself at the Default setup); `figureFileSteps` hands them to the plotter's `exportJob`, so the TikZ document and the matplotlib script (alone, in the bundle, and the SVG in the script's ZIP) have their callouts, short names and legend placed for the plot they draw, while the SVG, PNG and PDF keep the figure at the layout's size.
- [export/ExportDialog.tsx](../../components/Fft/export/ExportDialog.tsx) (32.5, E1d-1, E1d-2, E1e, E2c-2; its chunk with lib/fft/plot/figureExport.ts,
  the plotter's writers, pdf-lib, fflate, fonts, ExportSetupFields and the words `fft.export.*` of lib/ui/i18n/fftExport.ts
  and `plotter.export.*`, both registered here): `fft-export-dialog` (`role=dialog`, `aria-modal`; `data-format`,
  `data-preset`, `data-figure` building|ready, `data-preview` drawing|ready, `data-preview-css` the preview's printed
  width in CSS px, `data-labels-hidden` "n/m" marker labels without room) in styles/Plotter.module.css's modal,
  field and format-grid classes (unchanged) plus FftExport.module.css (`.dialog`, `.wait`): the name `fft-export-name`;
  the formats `fft-export-fmt-png|svg|pdf|bundle|tikz|mpl` (`aria-pressed`); the plotter's ExportSetupFields (imported
  unchanged; `loadSetup`/`saveSetup` under `ys.plotter.exportSetup.v1`, shared with the plotter and the INL & DNL
  analyser) for PNG, SVG, PDF and the bundle, a note `fft-export-code-note` for TikZ and Matplotlib (their own size);
  the preview `fft-export-preview` (useHostExport.ts `useLatest` over `figurePreviewSteps(fig, setup, 96·dpr·ptPerUnit/72)`,
  at most 2400 px a side, drawn at the printed width), `fft-export-dims` (size, text, `fft-export-png-size`),
  `fft-export-dpi-capped`, `fft-export-short-labels` (F4: callouts drawn as their name alone) and `fft-export-no-room`
  (labels left out), both from `labelRoom(figure)` (lib/fft/plot/figureLabels.ts; `data-labels-short`,
  `data-labels-hidden` as `n/of`); the wait row `fft-export-wait` (`data-progress`, `data-left`, Cancel `fft-export-cancel`),
  the status `fft-export-status` (`data-kind` ok|error); Copy PNG `fft-export-copy` (the promise in the
  `ClipboardItem`), Download `fft-export-download`, close `fft-export-close`. The figure is `exportFigureOf(…,
  exportLayout(setup))` a turn after the dialog is drawn and again only when the layout's size, text size or points per
  unit change (`keyOf`); a DPI or line-width edit gives the same scene a new `layout`. Files are `figureFileSteps(fig,
  fmt, name, setup)` through `runSliced` (8 ms slices), one at a time; each file and preview is a `fftWaits` wait (kind
  `export`, the words as its `name`, FftWait.tsx shows them) with the writers' `reportProgress` share (`waited` points
  `setProgressSink` at it around each step, at most one report per percent; a file's wait is cancellable).
  useDialogFocus: focus in, Tab kept inside, Escape, back to what had it. E1d-2 ([notes-E1d-2.md](notes-E1d-2.md)): the
  caption part (ExportCaption below) under the setup; the figure built with `exportFigureOf(…, layout, { caption: t })`
  while the switch is on (`t` holds `fft.cond.*`, first load, and `fft.cap.*`, this chunk), again when the switch
  changes, and `figOk` only while the built figure's caption matches the switch (`data-figure` building meanwhile);
  `data-caption` on|off, `data-build-ms` (the last build), `data-features` (the figure's parity features, sorted). The
  cut: `captionLayout` at the figure's text size (as exportFigureOf lays it out) keeps fewer lines than `wrapCaption`
  makes, for PNG, SVG, PDF and the bundle (TikZ and Matplotlib wrap at their own size, which `fft.export.codeSize`
  says). The parity note `fft-export-parity` (`data-format` the matrix column; one `li` per cell with `data-parity`
  "feature:level"): `parityNotes(PARITY[format], figureFeatures(fig.figure, fig.traces, fig.cursors, false))`, the
  bundle as `pdf`, the Matplotlib ZIP as `python`, `fonts` deleted for SVG and PDF with `setup.pubFont`, in the
  plotter's words (`plotter.export.parity`, `feat.*`, `why.*`), as ExportModal. The figure's wait: a build expected over
  150 ms (`msPerPoint`, the last build's time per spectrum point, × the points) begins a `fftWaits` wait "Preparing the
  figure" and shows the row at once (`fft-export-wait[data-what=figure]`), then builds two frames later (the row
  painted first); measured: a 2^20-point DFT's figure builds in about 1 ms (the plot's cached units), so no wait shows.
  At phone width (under 768 px) the backdrop (`.backdrop`) and dialog are a bottom sheet (FftExport.module.css).
  E1e ([notes-E1e.md](notes-E1e.md), P4): the title "Export"; the formats in two groups `fft-export-group-figure` and
  `fft-export-group-data` (FftExport `.group`, `.groupHead`), the Data group's buttons `fft-export-fmt-<DataFormat>`,
  the Compare ones `aria-disabled` (still reached by the keyboard; FftExport `.off`, a dashed edge) with `aria-describedby` the reason `fft-export-compare-why` unless the dock publishes two
  or more rows (`useSyncExternalStore` over exportRequest.ts); `data-kind` figure|data, `data-compare` on|off,
  `data-caption-choice` default|stored. `figFmt` is the figure's format (the last figure format while a Data format is
  chosen). For a Data format the name field, setup, caption and parity note are left out and the preview's frame and
  dims hidden (kept mounted, so the canvas keeps its drawing); the file is made a turn after the choice as a `fftWaits`
  wait ("Preparing …"), shown by `DataPreview`; Download saves it as its own wait ("Saving <file>"), Copy (`Copy text`)
  writes the text. `lastExport.format` follows the choice. BL336: `captionOn = stored choice ?? !(SET.has(figFmt) &&
  cutAt !== null)`; a press is stored (`saveCaptionChoice`). The harness's hook: with `window.__fft` set, `__fft.exportData`
  holds `{ result, compare, view, language, at }` (E2c-1: `at` the shown file's time, ISO), what the Data files are written from.- [export/ExportCaption.tsx](../../components/Fft/export/ExportCaption.tsx) (3.5, E1d-2, E1e): the caption part
  `fft-export-caption-part` (`data-on`, `data-cut` the lines kept when cut): the switch `fft-export-caption` (a check
  box in the plotter's `.checkLabel`), the cut note `fft-export-caption-cut` (`fft.export.captionCut`, only when on and
  cut), the whole text `fft-export-caption-text` (shown with the switch off too), Copy `fft-export-caption-copy`
  (`navigator.clipboard.writeText(texRich(text))`, lib/fft/export/escape.ts, E2c-1: the whole text for a LaTeX
  `\caption{…}`; "Copied", or a status line when the browser cannot copy). E1e (BL336): `offByDefault`, the note
  `fft-export-caption-off` (`fft.export.captionOffCut`) while the switch is off because nothing is stored and the size
  would cut the caption.
- [export/captionSetting.ts](../../components/Fft/export/captionSetting.ts) (1.5, E1d-2, E1e): `FFT_EXPORT_CAPTION_KEY`
  `ys.fft.exportCaption.v1` (`{"on":true}`), `loadCaptionChoice` (the stored press, or null: E1d-2's `{"on":…}` counts,
  anything else is no choice; BL336), `saveCaptionChoice` (only a press stores). Never in `ys.plotter.exportSetup.v1`, ExportSetup or ExportSetupFields (E1b's
  condition with the INL session).
- [commitCount.ts](../../components/Fft/commitCount.ts) (0.6, U2b-2): `useCommitCount(name)`, a test-only counter of
  React commits when the harness sets `window.__fft = { commits: {} }` (PlotStage, PlotLegend, FftTool count).
- [usePlotView.ts](../../components/Fft/usePlotView.ts) (12.6, U2b-1, [notes-U2b-1.md](notes-U2b-1.md)): zoom and pan
  of the plot, calling only lib/fft/plot/view.ts: the tool (`pointer` | `zoom` | `pan`), the wheel as a non-passive
  listener on `fft-plot` (a plain wheel is not prevented and shows the hint once per visit of the pointer), double
  click (Fit), U2b-2: `tone()` and `band()` (`toneLimits`, `bandLimits`; one history entry each, `canTarget` on the
  views with a frequency axis). Each step asks for one animation frame that paints its limits through the
  `ViewPainter`; the store gets the view (`{ type: 'view', tab, limits }`) when the gesture ends (release, or 250 ms
  after the last wheel step) and the tab's `ViewHistory` one entry; no React render per move. `ViewPainter`,
  `PlotViewApi` (U5b-1: `press`); re-exports `PlotTool`. U8b (D41): `ViewPainter.geo` (the scene chunk's drag.ts) and
  `current()`'s `right` (the Y axis on the right) for the pointer; `onContextMenu`; the hint element `fft-wheel-hint`
  holds two lines (`data-kind` wheel|drag, no React `key`): the wheel's once per visit of the pointer (1.8 s), the drag
  hint "Drag zooms · right-drag anywhere · double-click fits · B goes back" once per page visit (2 s, `dragHint`).
  U8c-2: the last argument `labels` (the callouts' grip) goes to usePlotPointer; `fitAt(x, y)` (a double click or tap:
  `labels.reset` puts a moved callout there back, one entry, else Fit) is `handlers.onDoubleClick`'s. U8d-2a: the last
  argument is `grips` (`[labelGrip, noteGrip]`, `PressGrip`s); `fitAt` asks each grip's `reset` in turn (a note opens
  its editor) before Fit.
- [usePlotPointer.ts](../../components/Fft/usePlotPointer.ts) (14.5, U2b-2, split from usePlotView): the canvas's
  pointer handlers (Pan tool or Space held: drag; Zoom box: the box; two touch pointers: pinch and pan;
  `touch-action: none`), `dragging()`; U5b-1's touch changes in [modules-page-phone.md](modules-page-phone.md). U4c-2: the hand is `data-hand` (`grab`, `grabbing`) on the canvas, read by
  Fft.module.css (also set by usePlotKeys and usePlotView), not `style.cursor`. U3b: a press on a cursor's line (`PointerContext.grip`) drags that cursor
  with any tool, before a pan or a box. `PlotTool`, `PointerContext`, `PlotPointer`. U8b (D41, [notes-U8b.md](notes-U8b.md)):
  a right drag box-zooms with every tool (from the area X and Y, the X strip X, the Y strip Y; `dragZoomFrom` of the
  scene chunk, `DragGeo`), Alt on release zooms out (`boxOutView`); in Pointer a mouse or pen left drag on the area is
  a pending box until 5 px (`DRAG_PX`; before that ./usePlotMarkers' click, not prevented or captured), on a strip it
  pans that axis; the middle button pans (prevented), a strip press with Pan, Space or middle that axis only. Press
  order: cursor line → callout (U8c-2: Pointer only, mouse and pen button 0 or one finger; `PointerContext.labels`,
  drag kind `label`, moves and the release or cancel to the grip; a second finger is ignored while it runs) → note
  (U8d-2a: `PointerContext.grips` is `[labels, notes]`, each a `PressGrip` (`hit`, `start`, `move`, `end`, `reset`);
  the drag kind `label` carries its grip `g`; with Text or Arrow the notes' grip also takes the plot area to place one,
  and with no grip yet (the part loading) such a press does nothing and marks `data-label-press`, so no click) → strip →
  box. `PlotTool` adds `'text' | 'arrow'`. `onContextMenu` prevents the menu over the area and the strips; a right press holds
  the next `contextmenu` off (a window capture listener, 600 ms after the release). Each box one `endGesture`.
- [usePlotCursors.ts](../../components/Fft/usePlotCursors.ts) (10.3, U3b, [notes-U3b.md](notes-U3b.md)): cursors A and B
  outside React: the overlay `fft-cursors` (`data-a`, `data-b` bins drawn, `data-pa`, `data-pb` their px, `data-active`,
  `data-band`, `data-badges` as the hover's) with the band, two lines, two points and four badges, drawn by
  `cursorMarks` (scene chunk) on every scene PlotStage draws (`draw(scene)`, also each gesture frame) and on every change
  of the store's cursors (a subscription); `marksOn` puts the document's bins on the result's grid (`gridOf(result)`).
  Keys (X2b-1a: actions of the page's router, ./useFftKeys.ts, only on a view with cursors): C / Shift+C at
  `hover.point()` (else the view's middle; Alt+C and Shift+Alt+C, rows of the table, at the exact bin), P / N / Shift+N through `peakAsync` (newest
  wins), `del` (PlotStage's Delete after a selected note and a selected marker); its own document listener keeps only ← → (Shift
  ten) while the canvas (`tabIndex` 0) has the focus, `begin` … `commit` around a held key. `grip` (`CursorGrip`: `hit`, `start` = `begin` and the cursor made active,
  `move` = the bin under the pointer, `end` = `commit` or `cancel`) for usePlotPointer; `data-grip` on the canvas shows
  `ew-resize`. `CursorSource`, `PlotCursors` (U5b-1: `placeAtPx`), `gridOf`.
- [usePlotMarkers.ts](../../components/Fft/usePlotMarkers.ts) (6.9, U3c, [notes-U3c.md](notes-U3c.md)): pinned markers outside
  React: M pins at `hover.point()` (else the active cursor), a click on a hover badge (`hover.badgeAt`) pins there, each
  the store's `pinMarker` (one entry) and the new marker selected; a click on a pinned marker (`pinnedAt`) selects it,
  elsewhere clears; Delete removes the selected one. X2b-1a: M and Shift+M are a router action (./useFftKeys.ts),
  `del` is Delete's part (PlotStage); the controller has no key listener. The overlay `fft-pins`
  (`data-pins` `id|px|py;…`, `data-selected`) with the ring `fft-marker-sel`, drawn on every scene (`draw`). The figure
  draws the markers themselves (`view.pinned` from usePlotScene, `markerName`: the name or "M<n>"). U8c-2: a click
  after a press on a callout (`data-label-press`, set by the grip after this hook's own pointerdown clears it) neither
  pins nor selects.
- [pageMarks.ts](../../components/Fft/pageMarks.ts) (1.4, U3c): per store, the selected marker and the band chips' text
  (`BandChips`, set by CursorReadout) as signals; `useSignal`. Not saved, not undone.
- [MarkersTab.tsx](../../components/Fft/MarkersTab.tsx) (3.5, U3c; U8b: the first load's part) keeps the re-bin note and
  passes the markers on the grid, the selection and `markerName` to [MarkersTable.tsx](../../components/Fft/MarkersTable.tsx)
  (10.0, U8b: `next/dynamic` in ./lazy as `MarkersTable`, "Loading…" after 150 ms, fetched at idle by `preloadMarkersTable`;
  it imports no page module, which would split them out of the page's hoisted first-load module), which draws the dock's
  sixth tab `fft-markers-tab` (`data-count`,
  `data-selected`): rows `fft-marker-row` (`data-kind` auto|pinned, `data-id`, `data-bin`, `data-selected`, `data-dropped`)
  with `fft-marker-f|level|dbc` (`data-value`); the automatic markers read-only first, then the pinned ones with the name
  field `fft-marker-name-<id>` (Enter or blur: one `renameMarker`; Escape reverts) and `fft-marker-remove-<id>`; U8c-2:
  ↺ `fft-marker-label-reset-<id>` on a row whose callout (`<id>` or `pin-<id>`) is moved on either tab (the store's
  `labels` read here), one `labels` action for both tabs worded "Reset label {name}"; the
  re-bin note `fft-marker-note` on the status line once per grid. Levels by `plotLevel` per bin, dBc re f₀'s bin. U7g: on two tones the dBc column's head names the stronger tone (`fft-marker-dbc-head`, "dBc to f₂").
- [AutoChips.tsx](../../components/Fft/AutoChips.tsx) (10.3, X2d-1, lazy through lazy.tsx `AutoChips`,
  [notes-X2d-1.md](notes-X2d-1.md)): `fft-auto` (`data-ids`, `data-lift`) at the plot area's lower right, in the plotter's
  ClockChip look (styles/PlotterClock.module.css imported unchanged, plus styles/FftAuto.module.css for the row, the
  reason and the phone): at most three `fft-auto-chip-<id>` (`data-value`) for autoChoices' `chip` choices, more as
  `fft-auto-more`; lifted a chip's height when the band chips would meet it (on a phone measured from its one chip).
  X2d-2: on a phone (`[data-mode='phone']`) the row is hidden and one `fft-auto-phone` "Auto · n" shows; its menu
  (`fft-auto-menu` `data-id` all) lists every choice as `fft-auto-chip-<id>` items, each opening that choice's menu
  (`menuOf`); 40 px targets from the shell's phone rule; keys from lib/fft/autoText.ts `menuKey`. A click opens
  `fft-auto-menu` (`data-id`): the head, `fft-auto-reason`, `fft-auto-keep` (keepAction), `fft-auto-back` (autoAction,
  only while Back to Auto changes something), `fft-auto-show` (`hosts.showSetup`, `expandSetupSection`, the field
  flashed and focused); ↑ ↓ Home End, Escape gives the focus back to the chip (or "+n", or the phone's chip), after
  Keep it goes to the next chip shown, else the plot.
- [PlotChips.tsx](../../components/Fft/PlotChips.tsx) (2.9, U3c, after the plotter's MeasureChips): `fft-chips` at the plot
  area's bottom left (U4c-2: the area's `--area-l`, `--area-b`, `--area-w`; FftPlot.module.css places the strip). U4d-1
  (D38): only the band chips are left, `fft-chip-band-power|band-snr` (`data-band`, `data-value`) with A and B placed, on
  Spectrum and Integrated noise; a click opens the Cursors tab and flashes the row (flashRow.ts: `flashWhen`,
  `data-flash` 1, or `still` with reduced motion). The five metric chips went: the headline strip
  ([HeadlineStrip.tsx](../../components/Fft/HeadlineStrip.tsx), modules-page-panels.md) shows those figures above the plot.
  D35: a chip is a pointer to its row, with exactly its value; it is not a second home.
- [CursorReadout.tsx](../../components/Fft/CursorReadout.tsx) (14.6, U3b; U3c: publishes the band chips' text): the cursors' numbers (FftTool mounts it in
  the stage region with the result): `cursorsAsync` for the shown bins, unit and scale (newest wins, an answer for
  other cursors never shown, "Reading the cursors…" after 150 ms); on the status line `fft-status-cursors` (`data-fresh`;
  A and B with f and level, Δf, ΔdB, band, noise, mean ASD, SNR) or once per new grid the re-bin note
  `fft-cursor-note` ("Cursor B is beyond the new range and is hidden"); while the dock shows its Cursors tab
  `fft-cursors-tab` (`data-a`, `data-b`, `data-fresh`, `data-waiting`) with the table at A and B
  (`fft-cursor-{a,b}-{f,level,asd,nsd}`) and between them (`fft-cursor-{df,dlevel,power,noise-rms,mean-asd,mean-nsd,snr}`,
  each with `data-value`), the noise note (`fft-cursors-note`: claimed bins filled or left out, clipped, harmonics in
  the SNR), the CZT line (`fft-cursors-czt`), the empty line and the keys. Sets `window.__fft.cursors` for the harness
  when `window.__fft` exists.
- [usePlotKeys.ts](../../components/Fft/usePlotKeys.ts) (2.7, U2b-2, split from usePlotView): R Fit, B and Shift+B
  Back and Forward, T Zoom to tone and Shift+T Zoom to band, U8b: V, H and Z pick Pointer, Pan and Zoom box
  (`setTool`; PlotViewBar's buttons name them in the tooltip and `aria-keyshortcuts`), U8d-2a: A picks Arrow; X2b-1a:
  all of them router actions (./useFftKeys.ts `useKeyActions`, each once the plot has a scene). Its own document
  listener keeps only Space held over the plot, which pans (not in a text field or with Ctrl/Alt/Meta). X2b-1b: Y
  (`fitY`), + and − (`zoomIn`, `zoomOut`) from usePlotView, each false when it did nothing.
- [useFftKeys.ts](../../components/Fft/useFftKeys.ts) (2.3, X2b-1a, [notes-X2b-1a.md](notes-X2b-1a.md)): the page's one
  key router: `useFftKeys(store)` (FftTool) adds one window `keydown` listener that calls lib/fft/keys.ts `routeKey(e,
  { away: keysOff(), meter: strip.meter })` and runs the action registered for the row (`preventDefault` unless it
  returns false); a row with none does nothing; a Mod+O the guard leaves alone is still `preventDefault`ed (never the
  browser's Open file). `useKeyActions(acts)` registers a part's actions (the ids of its first render, one part per id,
  the latest functions) while it is mounted; `KeyAction` (`(e) => boolean | void`). Delete is one action in PlotStage:
  the notes part's `del`, else usePlotMarkers' `del`, else usePlotCursors' `del`. X2b-1b
  ([notes-X2b-1b.md](notes-X2b-1b.md)): `useMac()` (`useSyncExternalStore`, false while hydrating) and `keyAttrs(id,
  mac)` → `{ hint, aria }`: a row's keys for a tooltip (`keyHint`) and for `aria-keyshortcuts` (Mod as Control or Meta),
  read by PlotViewBar, PlotToolbar, ToolbarMenu, fftStore's UndoRedo, FftTool (the meter toggle's, given to HeadlineStrip)
  and FftShell (the Keyboard shortcuts button's). X2b-2 ([notes-X2b-2.md](notes-X2b-2.md)): `runKey(id)` runs a row's
  registered action as its key does (FftTool gives it to the palette's builder, ./fftCommands.ts).
- [PlotViewBar.tsx](../../components/Fft/PlotViewBar.tsx) (3.0, U2b-1, U2b-2): the toolbar's icon group Pointer, Zoom
  box, Pan, Text, Arrow (`fft-tool-pointer|zoom|pan|text|arrow`, `aria-pressed`; U8d-2a: Text has no key and no
  `aria-keyshortcuts`, Arrow is A; the plotter's IconType and IconArrowUpRight) and Fit, Zoom to tone, Zoom to band, Back, Forward
  (`fft-view-fit|tone|band|back|forward`; tone and band only on the views with a frequency axis, Back and Forward disabled at the
  history's ends), the plotter's icons, the keys in the tooltips and `aria-keyshortcuts` (X2b-1b: from the key table
  through `keyAttrs`, the words' `{key}`); styles `.viewBar`,
  `.iconItem` in FftPanels.module.css, `.zoomBox`, `.wheelHint` in Fft.module.css.
- [useScene.ts](../../components/Fft/useScene.ts) (2.3, U2a-3a): `loadScene()` (the `await import` of
  lib/fft/plot/scene.ts, once; a failure is tried again), `preloadSceneWhenIdle()` (FftTool: `requestIdleCallback`
  after the first frame, at the latest 1.5 s; `setTimeout` 200 ms without it), `useScene()` → `{ scene, failed }`.
- [PlotToolbar.tsx](../../components/Fft/PlotToolbar.tsx) (7.2, U1c-2b; U5a: the view menu on a phone): the plot's part of the toolbar row, one row
  from 1280 px in English and Norwegian: the views as segmented tabs (`role=tab`, `fft-plot-tab-<id>`; X2b-1b: keys 1–5,
  the router's `tab.*` actions registered here, false on the view shown; tooltip "Spectrum (1)" and `aria-keyshortcuts`
  from the key table), the plotter's
  `PlSelect` for Y unit `fft-y-unit`, scale `fft-scale` (hidden for ASD and NSD, D6), X axis `fft-x-scale` (Spectrum)
  and style `fft-plot-theme`; on Spectrum "Show ▾" (`fft-show-menu`: `fft-markers`, `fft-ideal-floor`,
  `fft-noise-floor`, `fft-win-at-f0` hidden for CZT; U8c-2: the button `fft-labels-reset` "Reset label places" while
  a callout is moved, one `labels` action for both tabs, and the menu closes on it, `closeOnPick`); on Time `fft-windowed`; on Window Shape | Response
  (`fft-win-shape`, `fft-win-response`) and "Compare with" `fft-win-compare`. `PlotToolbarProps`, default.
- [notes/NotesLayer.tsx](../../components/Fft/notes/NotesLayer.tsx) (11; U8d-2a, D43, [notes-U8d-2a.md](notes-U8d-2a.md)):
  the lazy notes part (./lazy.tsx `notesPart(now, got)`: at once on a Text or Arrow tool or a document with notes,
  with the wait `notes` "Loading the notes"; else at idle; `?fftSlowParts=<ms>` ≤ 10 s delays it and skips the idle
  load), mounted by PlotStage inside `fft-plot` with every page value as a prop (it imports no first-load module;
  X2b-1a: its Delete is the `del` prop, the first part of PlotStage's one `edit.delete` action). The
  notes' `PressGrip` (`hit`: a note by `noteAt` with Pointer, Text or Arrow, else with Text or Arrow the plot area as a
  new note's place; `start`: `begin` with "Add/Move note/arrow", `noteAdd` for a new one; `move`: `noteMove` with `at`
  from `dragNote` of the note at the press, one per animation frame; `end`: `commit`/`cancel`, or for a new note the
  editor, which ends the gesture; `reset`: a double click on a note edits it). The editor is
  components/Plotter/ItemTextEditor.tsx unchanged, mounted once the note is in `scene.figure.annotations`, its sinks
  mapped to `noteEdit`/`begin`/`commit`/`cancel`; a capture `pointerdown` on the wrap commits an open edit first. Keys
  (document, capture): Escape ends a drag with no entry; Delete removes the selected note; Enter or F2 on the plot edits
  it; Escape with Text or Arrow goes back to Pointer. The selection is the dashed `fft-note-sel`; `data-note` on the
  canvas (the pointer over a note, `cursor: move` in FftPlot.module.css); for the harness `data-notes`
  ("id|kind|tipX|tipY|tailX|tailY|boxX|boxY|boxW|boxH;…") and `data-note-sel` on `fft-plot`. U8d-2b: the grip's `hold`
  (a long press on a note, from plotTouch.ts through usePlotPointer's `press.hold`: the drag dropped with no entry,
  the editor opened).
- [notes/NotesList.tsx](../../components/Fft/notes/NotesList.tsx) (7.5; U8d-2b, D43, [notes-U8d-2b.md](notes-U8d-2b.md)):
  the Markers tab's Notes list `fft-notes-list`, a chunk of its own (MarkersTable.tsx's own loader `loadNotesList`
  with a local 150 ms wait, fetched when MarkersTable's chunk loads). Props `r` (the FftPanels styles: importing the
  CSS module here split a first-load chunk, B-JS +0.9 kB), `store`, `t`, `notes`, `plot` (MarkersTable reads them);
  imports only lib/fft/state/notes.ts and i18nRegister/fftFigure (its words `fft.notes.*` in fftFigure*.ts). Groups
  `fft-notes-group` (`data-tab`, this tab first, `h4` the tab's name), rows `fft-note-row` (`data-id`, `data-tab`,
  `data-kind`, `data-shown`): the name ("Note 3", "Arrow 2"), the place, the text field `fft-note-text-<id>` (Enter or
  blur keeps it: `noteEdit`, one entry; Shift+Enter a line; Escape back; a text box not emptied), Show
  `fft-note-show-<id>` for a note not shown (a `plot` patch to its tab and unit/scale or view), Delete
  `fft-note-remove-<id>` (`noteDelete`); `fft-notes-remove-all` (`notesDelete()`, "Delete all notes"); the line
  `fft-notes-hidden` (`data-count`, `notesHidden`) with a `fft-notes-hidden-show` switch per place; `fft-notes-empty`.
  Styles `.notes*`, `.note*` in FftPanels.module.css (40 px targets under 768 px). U8d-3: a Style button per row
  `fft-note-style-<id>` (`aria-expanded`, `data-note-style-for`; hover or focus prefetches) opens ./NoteStyle under the
  row (its own loader `loadNoteStyle`, `fft-note-style-wait` "Loading…" after 150 ms); `closeStyle(focusBack)`.
- [notes/NoteStyle.tsx](../../components/Fft/notes/NoteStyle.tsx) (U8d-3, D43, [notes-U8d-3.md](notes-U8d-3.md)): a note's
  style popover `fft-note-style-panel` (`role=dialog`, `h4` title, `data-id`), a chunk of its own; imports
  ColorSwatchPicker (registers its `plotter.swatch.*` words from plotterShell.ts, Norwegian through an NB loader) and
  PlSelect unchanged, lib/fft/state/noteStyle.ts, lib/plotter/contrast.ts and its own styles/FftNoteStyle.module.css
  (no first-load module). Fields `fft-note-style-<color|bgColor|fontSize|fontWeight|textAlign|bgOpacity|borderWidth|
  padding>` (an arrow: the first four), `-color-theme`/`-bgColor-theme` (clear), `fft-note-style-contrast`
  (`data-ratios` Light, Dark, HC; `noteContrast(note, shade)`), `-reset`, `-close`. Each change dispatches
  `noteStyleEdit`. Escape when no `[aria-expanded=true]` inside; a press outside closes.
