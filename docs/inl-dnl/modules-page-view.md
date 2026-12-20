# INL & DNL analyser: module map (the page's chart views)

The chart views of the page (step V4b-1, D36), split from [modules-page.md](modules-page.md) so that file stays under
40 kB. The pure view functions are in [modules-charts.md](modules-charts.md) (`lib/inl/plot/view.ts`); what V4b-2 must
know is in [notes-V4b-1.md](notes-V4b-1.md).

- [plotViews.ts](../../components/Inl/plotViews.ts) (V4b-1): the page's one view store, in memory while the page is
  open (not undone, not saved yet): `Views` (V4a's histories per chart key), the pointer tool (`select`, `pan`,
  `zoom`), Space held, the wheel hint's time and the **active chart** (`ActiveChart`: key, the panels and items last
  drawn, the panel last under the pointer, the axes a drag and `+`/`-` change), registered by the hook of the chart box
  that has a size. `changeView(key, next, gesture?)`, `viewBack`, `viewForward`, `forgetView`, `setTool`, `setSpace`,
  `showHint(kind)` (P4: `hintKind` `wheel` or `drag`; `dragHint` shows the drag hint once per visit); `fitActive`, `fitYActive` (`fitY` with `itemsYExtent(panelItems(items, panel))`), `zoomActive` (`+`/`-`),
  `backActive`, `forwardActive`; `useChartView(key)` and `useViewStrip()` (useSyncExternalStore); `installViewKeys(ready)`
  (V H Z R Y B Shift+B + - and Space held, not in a field, dialog or menu, nor with Ctrl, ⌘ or Alt; Space on a button
  still presses it), installed once by InlTool.tsx.
- [usePlotView.ts](../../components/Inl/usePlotView.ts) (V4b-1): `usePlotInput({ key, wrap, axes? })` listens on the
  chart box in the capture phase (a gesture it takes never reaches the chart's own pick, hover or range drag; the click
  after it is swallowed): the wheel (lib/plotter/wheel.ts' rule: plain = hint once per gesture; Ctrl zooms X,
  Ctrl+Shift Y, Shift pans X, Alt Y, about the pointer, over an axis that axis; tags `wheel:x|y`), the Pan tool, Space
  held and the middle button pan (`pan:<down time>`), the Zoom box tool (a box drawn as a `div` `inl-zoom-box`, Alt
  zooms out), double-click and a double tap fit, two fingers pan and pinch (`pinch:<time>`); cursor and
  `touch-action` follow the tool. It works on `panelsWithView(drawn panels, view)`, so events between two frames add up.
  Returns the stable `drawn(panels, items)` the chart calls after each frame (it writes `data-view-panels`
  `id,x,y,w,h,x0,x1,y0,y1,xLog,yLog;…` on the box for the harness). `usePlotView(opts)` adds `view` (a render when
  this key's view changes).
- K13c (BL454): usePlotView.ts opens the chart menu on a right click without a drag, a long press, Shift+F10 or the
  Menu key (`openChartMenu`); the browser's menu stays off the plot areas. New [menuStore.ts](../../components/Inl/menuStore.ts)
  (`MenuAt`, `openChartMenu`, `closeChartMenu`, `chartMenuOpen`, `useChartMenu`), menuPart.ts / menuParts.ts (the part
  `chartMenu`, PartName in lazyPart.tsx, `inl.part.chartMenu`), [ChartMenu.tsx](../../components/Inl/ChartMenu.tsx)
  (`inl-chart-menu` `data-key`, `data-trace`, `data-keyboard`; items `inl-menu-fit|back|props|hide|note|export`; the
  plotter's menu classes and icons, its own shell: CanvasContextMenu.tsx is tied to the plotter's markers). Words
  `inl.menu.*` in inlMenu.ts / inlMenuNb.ts. FigureButton.tsx `canExportShown`, `exportShown`.
- **P4 (D51), drag zoom** in usePlotView.ts ([notes-P4.md](notes-P4.md)): a right-button drag box-zooms in every tool
  (`dragZoomAxes` of lib/inl/plot/drag.ts: from the plot both axes, from an axis strip that axis, across stacked panels x only; Alt
  out; the Sweep's right-drag time only, `xOnly` when its `axes` lack y); in Select a plain left drag on the plot
  (mouse and pen) is pending until it moves `DRAG_PX` 5, so a click stays the chart's, then box-zooms; a left drag on an
  axis strip pans that axis; Pan tool, Space and middle drag from an axis strip pan that axis only; `contextmenu`
  suppressed where `dragFrom` finds a panel or strip and after a right-drag; option `plainDrag: false` (Overview.tsx)
  leaves the plain left drag, on the plot and the axes, to the chart. The band `inl-zoom-box` is drawn from
  `dragZoomAxes`' box; one `changeView` per box; `dragHint()` after a right or plain drag zoom.
- [ViewTools.tsx](../../components/Inl/ViewTools.tsx) (V4b-1): the view tools (`inl-view-tools` with `data-key`,
  `data-tool`; `display: contents`): Fit (`inl-fit`), Back and Forward (`inl-view-back`, `inl-view-fwd`, disabled with
  nothing to go to), the radio group Select, Pan, Zoom box (`inl-tool-v|h|z`). W1 (D57): rendered once, by InlTool.tsx,
  in the toolbar row after File ▾ and Export (E6: one button opening the Export tab) (on a phone the toolbar's second line `inl-toolbar-view`), the same place
  for every chart; no strip holds them any more. Drawn as the plotter's toolbar (owner, 2026-12-10): its groups and
  order, View (Fit · Back · Forward) | Tools (Select · Pan · Zoom box · Notes ▾) | Traces ▾ · the chart's export
  (`children`: FigureButton, its slot from the tab shown), with PlotterToolbar.module.css's `group`, `btn`, `on`,
  `menuBtn` and 16 px icons; `Group` and `Btn` copy PlotStageToolbar.tsx's markup (importing it would bring the
  plotter's keys, scales and palette into B-JS). `ViewHint` on the status line (`inl-view-hint`, 2 s). Words
  `inl.view.*` (W1: `noFigure`, `noTraces`, `toolbar`, `viewGroup`, `toolsGroup`, `chartGroup`, `endGroup`) and the key
  map's `inl.keys.view-*` in `lib/ui/i18n/inlView.ts`; styles `.viewTools`, `.viewRadios` and `.viewBtn` in
  styles/InlResults.module.css. [OffMenu.tsx](../../components/Inl/OffMenu.tsx) (W1): a toolbar
  menu's button disabled in place with its reason as tooltip (ToolbarMenu's classes and caret), for the export without a
  figure and Traces ▾ without a chart.
- **The charts** (V4b-1): ResultCharts (`chartKey(rkind, source.id)`; the faint comparison widens y only without a y
  view), CompareBox (`chartKey(kind, source.id)`), ArchBox (`bits`/`allan`), DriftBox (`model`/`aux`) and AdcBox
  (`adc-hist`/`adc-trans`, key by log) call `usePlotView` on their `inl-chart` (`inl-adc-chart`) box, pass `view` to
  the builder, its layout for the pointer maths and the `chart` (`adc`) figure, and call `drawn(c.panels, c.list.items)`.
  Overview.tsx (the Sweep, `SWEEP_KEY` = `sweep:lanes`) calls `usePlotInput` on its canvas box with `axes ['x']`,
  subscribes to the store itself (no React render per frame): the view's `time` x is the span it draws (clamped as
  before, `applyView`), each lane's y its own panel's (`laneView` strips `time` and passes the rest to `overviewChart`);
  its own pan mode, minimap and a warning's focus write the store through `setView` (V6a: its +, − and Show all
  buttons are gone: the strip's Fit, the Zoom box and the keys); other logs forget
  the key (fitted, no history). Its old wheel handler is gone.

## The looks (V4b-2)

What V5a/V5b must know is in [notes-V4b-2.md](notes-V4b-2.md).

- [plotLooks.ts](../../components/Inl/plotLooks.ts) (V4b-2): the looks as the charts read them, outside React
  (`subscribeLooks`). The looks live in the page state (`InlEditState.plots`, useInlSession.ts) so each change is an
  entry of the page's undo stack; InlTool.tsx hands them over with `syncLooks(looks, commit)` after each render, its
  `commit` labelling the change with `plotUndoLabel` and going through `commitWith`. `styleFor(kind)` (stable while
  nothing changes, a colour being picked shown as a preview; P6c-1: a new one once `lookDrawn()`), `placeOf`,
  `useKindLook(kind)` (P6c-1: asks for the part `lookDraw` while the style has a look beyond the colours and its drawing
  is not there); changes `hideTrace`,
  `hideTraces` (one entry), `colourTrace` (preview at once, committed after `COLOUR_MS` = 350 ms of quiet or on
  `flushColour`), `ownColour`, `moveLegend`, `resetKind`; `publishTraces(key, kind, traces)` and `useShownTraces(key)`
  for Traces ▾; `traceNames(t)` (the EN/NB `inl.trace.*` words for `band`, `bars`, `half`, `one`, `limit`, `carry`,
  `largest`, `visits`, words in lib/ui/i18n/inlLooks.ts); `sessionPlots(edit)` (the session file's `plots`: the views
  shown now and the edit's looks and notes); `legendMeasure(theme)` (the legend font's widths on a canvas of its own)
  and `reportLegend` (the report's charts: the looks chosen, the legend in its automatic place). V6a: `DEFAULT_HIDDEN`
  (the Sweep's `p`, `n`, `cm`: hidden until shown, kept as `shown`), `traceHidden(kind, id)`, `styleFor` marks them
  hidden; `legendMore()` (the "+ n more" words, `inl.looks.more`, set with `traceNames`). P5b (D52, D53): `styleFor` and
  `reportLegend` merge a log's looks in every chart (`ALL_KINDS`) under the kind's own (`kindTraces(looks, kind)`, also
  used by reportInput.ts and adcReport.ts); the inspector's target store `openTrace(key, kind, id, name, colour?)`
  (`TraceTarget` with a `seq` per opening; the focus is given back on `closeTrace`), `useTraceTarget`, `setTraceOpener`
  (InlTool), `shownTrace(key, id)` (that chart's trace as drawn, else any chart's) and `sendLook(change, next)` (a look's
  change through the page's commit). K12: exports `byDefault`; [plotLooksMore.ts](../../components/Inl/plotLooksMore.ts) (`soloTrace`, `resetKind`, `reportLegend`) and [noteMeasure.ts](../../components/Inl/noteMeasure.ts) moved off the first load.
- [useChartLegend.tsx](../../components/Inl/useChartLegend.tsx) (V4b-2): `useChartLegend({ key, kind, wrap, redraw? })`
  → `style` and `names` for the builder, `place` (the live drag's or the kept one), `draw(c, items, theme)` (the legend's
  items after the chart's list; publishes the traces and writes `data-legend` on the box: box, corner, rows with id,
  label, hidden, colour, kind, swatch and name rects), `figure(c, theme)` (an export's list with the same legend),
  `skip(px, py)` (given to the view hook), `popover` (rendered by the chart beside its box: `inl-legend-pop` with the
  picker `inl-legend-colour`, fixed over the entry, outside the box's `role=img`; closing it commits, scrolling or
  resizing closes it). Its own capture listeners on the box take a press on the legend before the chart's handlers.
  V6a: a press on "+ n more" (BL430) opens Traces ▾; `readout` (the ref every chart's hover readout takes) moves the
  readout under the legend after each render where they would overlap (`data-avoid` on it); `data-legend` gains `more`.
  P5b: a click on a name waits `DBL_MS` (280 ms) for a second; a double-click opens the trace in the Inspector
  (`openTrace`) and neither hides it nor makes an undo entry; the popover is `LegendPop`, which renders the part `look`'s
  `LegendPopover` (nothing until it is there).
- K13c (BL431): useChartLegend.tsx `LegendKeysStore`, `MenuSlot` in `popover`, `Pop.back`; new
  [LegendKeys.tsx](../../components/Inl/LegendKeys.tsx) (one Tab stop after each chart: `inl-legend-keys`,
  `inl-legend-key-<id>` with `data-trace`, `inl-legend-key-more`; arrows, Space hides, Enter the colour, Shift+F10 the
  menu; words `inl.legendKeys.label`, `.more`).
- [TracesButton.tsx](../../components/Inl/TracesButton.tsx) (W5b, D60; TracesMenu.tsx, Traces ▾, until then): the
  toolbar's Traces button (`inl-chart-traces`, the layers icon, the plotter's `tb.btn` without a caret; wrapper
  `inl-chart-traces-wrap` with `data-kind`, `data-count`) at the end of `ViewTools`'s chart group; it calls LeftPanel.tsx'
  `openTracesTab` (the left panel shown, a phone's Data sheet, at Traces, the tab focused); disabled with
  `inl.view.noTraces` as tooltip while no chart with traces shows.
- [TracesRows.tsx](../../components/Inl/TracesRows.tsx) (P5b; W5b: the part `traces`, [tracesPart.ts](../../components/Inl/tracesPart.ts)):
  the Traces tab's list `inl-traces-list` (`data-kind`, `data-count`) in the plotter's Data & Layers look (Plotter.module.css
  `traceList`, `traceRow` + `traceRowCompact`, `traceRowSelected`, `iconBtn`, `traceLabel`, `runMeta`, `dropHint`; the
  plotter's IconEye, IconEyeOff, IconEdit from PlotterIcons.tsx): the solo hint, then per trace a row `inl-trace-row`
  (`data-trace`, `data-hidden`, `data-colour`, `data-look`, `data-current` while it is the Inspector's trace) with the eye
  `inl-trace-<id>` (`aria-pressed` while shown; click `hideTrace`, Alt-click plotLooks.ts' `soloTrace`: only it, or all
  again, one undo entry "show only INL" / "show every trace"), the mark (`Sample`: colour, width, dash, marker, opacity;
  faded while hidden), the name `inl-trace-name-<id>` and the inspect button `inl-trace-props-<id>`; a press on the
  row's box (not a button, not a double-click's second press) opens the trace in the Inspector as the inspect button does
  (`openTrace`). No Delete: a trace is hidden, never removed. Then `inl-traces-reset`, `inl-traces-legend-auto` and the
  legend help. Styles `.tracesTab`, `.traceSample`, `.tracesFoot`, `.tracesHelp`, `.looksBtn` in InlResults.module.css;
  its words in inlLooks2.ts (`inl.looks.eyeOf`, `eyeTip`, `soloHint`, `listOf`).
- [LegendPopover.tsx](../../components/Inl/LegendPopover.tsx) (P5b, part `look`; split from useChartLegend.tsx): the
  legend entry's ColorSwatchPicker opened at once, and **More…** (`inl-legend-more`, acting on the press so the picker's
  outside press does not close it first), which opens the trace in the Inspector.
- [TraceInspector.tsx](../../components/Inl/TraceInspector.tsx) (P5b, D52, D53; the part `look` through
  [lookPart.ts](../../components/Inl/lookPart.ts), which also re-exports `LegendPopover`): the
  Inspector's section **Trace** (`inl-trace-inspector`, `data-trace`, `data-kind` = the looks' kind written, `data-scope`
  `all|chart|kind`; W4b-2: a plain section, the plotter's `Section` `inl-inspector-section-trace` with its head `inl-inspector-toggle-trace` (focused on an opening; no heading or × of its own, the Inspector's head names the trace and `inl-inspector-back` closes it)): colour `inl-look-colour` (the plotter's
  ColorSwatchPicker), width `inl-look-width` and line style `inl-look-dash` (line, guide), markers `inl-look-marker` and
  size `inl-look-markerSize` (line, points; points without `none`), opacity `inl-look-opacity` (%), name `inl-look-label`
  (on Enter or blur), shown `inl-look-shown` (from a chart), scope `inl-look-scope-all|chart` (a log's trace from a
  chart), reset `inl-look-reset`. W4c (BL467): each field in the plotter's row (`LookField` on SettingFields.tsx's `Line`,
  the unit after the control; colour and scope the plotter's `Field` with `group`, reset in its `Row`). W4d (BL468): line style and markers are the plotter's `PlSelect` through SettingFields.tsx's `Pick` (test id on the combobox, its list `-list`), reset in the plotter's `toolBtn` look. Values shown: the style's, else the trace's `drawn`. A log's trace in every chart
  writes `edit.colours[log]` (a hex, after 350 ms of quiet, `inl.undo.traceColour`) and the looks' kind `*`; its reset
  takes both back in one entry. W2: an opening never takes the focus from a text field outside the section (a log's
  rename begun by the double-click whose first click opened it). Numbers are committed 350 ms after the last change or when the field is left
  (`useQuiet`), each through lib/inl/plot/lookSetters.ts and `sendLook`; a value equal to the one set makes no entry.
  Words `inl.look.*` (and Traces ▾'s rows' and the popover's `inl.looks.*`) in lib/ui/i18n/inlLooks2.ts /
  inlLooks2Nb.ts, registered by lib/ui/i18nRegister/inlLooks2.ts; styles `.trace`, `.traceHead`, `.traceTitle`,
  `.traceClose`, `.scope`, `.text` in InlSettings.module.css.
- K13b (BL451): TraceInspector's Order field (`inl-look-order`, `-up`, `-down`, `-front`, `data-at`; undo
  `inl.undo.traceOrder`); plotLooks.ts `styleFor` with the order, `useKindLook` asks for lookDraw on an order,
  `publishTraces` with `z`.
- **The charts** (V4b-2): ResultCharts, CompareBox, ArchBox, DriftBox, AdcBox and Overview call `useChartLegend` with
  the chart key and its kind (the Sweep's kind is `sweep`), pass `skip` to `usePlotView`/`usePlotInput`, `style`,
  `names` and (Bits, Averaging, the comparisons, Noise) `ownLegend: false` to the builders, draw `lg.draw(…)` after the
  list (E7a: `lg.figure` is gone with the figure slots' builders); adcView.ts' `adcFigureBuild(…, view, look)` takes the looks
  (the report's with the automatic place, adcReport.ts), reportInput.ts draws the INL and DNL charts through
  `reportLegend`. Trace ids from the page: the Logs comparison `log:<id>` (the pair `diff`), the Pair chart `p`, `n`,
  `diff`, Noise `p`/`n` or `log:<id>` (export/inputs/compare.ts), the Sweep's lanes `log:<id>` or the pair's `diff`, `p`, `n`,
  `cm`. ResultCharts' Show ▾ reads its ±0.5 LSB, ±1 LSB and polynomial boxes as "asked for and not hidden": unticking
  hides the trace (`hideTraces`), ticking asks for it and shows it.
- **State and its forms** (V4b-2): `InlEditState.plots` (looks and notes; views stay in plotViews.ts), `looksPlots`,
  `onlyPlots` (a change of only the plots draws without a new analysis), `commitWith`, `setBaseLooks` (the kept looks
  when the page opens; Close all keeps the looks); `sessionText` writes them once at the top level (never inside
  `edit`); useSessionFile.ts applies a file's looks and notes with its edits (one undo entry; a file without `plots`
  keeps the page's) and its views with `setViews` (plotViews.ts), and a link's hidden traces and colours with
  `withLinkLooks`; exportRun.ts' `settingsLink` adds the looks; useInlMemory.ts reads `keptLooks()` on open and writes
  `setKeptLooks` 300 ms after a change.

## The notes (V5b)

K14: `annotate.ts` (BL432) `textOf` sets `rich` (the plotter's richText.ts `hasRichFormatting`) and `noteTextWidth(text, font, measure)` measures rich text by its runs; CompareBox.tsx, ArchBox.tsx, DriftBox.tsx and AdcBox.tsx (BL433) call `useChartNotes({ key, wrap, markers: false, legendSkip })`, draw notes between the list and the legend, add `nt.skip` to the view hook's skip and draw `nt.overlay` (text boxes and arrows; code markers only on INL, DNL and Transfer). Words `inl.ann.editorHintLines`, `inl.ann.richHint`, `inl.ann.kbSel`, `inl.ann.kbSelMarker` (inlNotes.ts, part `notes`), `inl.view.noMarker`.

What V6 must know is in [notes-V5b.md](notes-V5b.md); the engine (annotate.ts, annotateForm.ts) is in
[modules-charts.md](modules-charts.md).

- P2 (D56, BL440): the notes' code is the part `notes` ([notesPart.ts](../../components/Inl/notesPart.ts), `NOTES`;
  [modules-page-parts.md](modules-page-parts.md)): ChartNotes.tsx, NoteParts.tsx, noteOps.ts, noteSources.ts with
  annotate.ts; the first load keeps plotNotes.ts' store and the thin useChartNotes.tsx.
- [plotNotes.ts](../../components/Inl/plotNotes.ts) (V5b; first load): the notes as the charts read them, outside React
  (`subscribeNotes`). They live in `InlEditState.plots.notes` per chart key; InlTool hands them over with
  `syncNotes(notes, commit)`; `NoteCommit` = `(label(t), next)`, InlTool's commit puts the label through `commitWith`.
  `useNotes(key)`, `notesFor`, `anyNotes()`, the one selected note (`selectNote`, `useSelectedNote`, `selectedNote`,
  `dropSelected`), `sendNote(label, next)` (the changes themselves are in the part:
  [noteOps.ts](../../components/Inl/noteOps.ts) `addNoteTo`, `putNoteIn(key, note, 'move' | 'edit')`, `deleteNote`,
  `deleteNotes` (one entry), each labelled by `noteUndoLabel`), what each chart takes
  (`setNoteCaps(key, { markers })`, `useNoteCaps`, read by ViewTools), the orphans per key (`setOrphans`, `useOrphans`),
  `noteMeasure()` (canvas widths of a note's font) and `installNoteKeys()` (Delete/Backspace delete the selected note
  through `NOTES.mod.deleteNote`, Escape lets it go; installed by InlTool).
  K13c: plotNotes.ts `askNoteAt`, `noteAsked`, `takeNoteAsk` (the menu's Add a note here); useChartNotes.tsx asks for `notes` on an ask; ChartNotes.tsx `tryAsk`.
- [useChartNotes.tsx](../../components/Inl/useChartNotes.tsx) (V5b; P2 the thin first-load hook): `useChartNotes({ key,
  wrap, markers, redraw?, legendSkip?, quiet? })` → `draw(NoteDraw)` (the items between the chart's list and the legend,
  with the selection's handles; writes `data-notes` on the box), `figure(list, NoteDraw)` (an export's list with the
  notes), `skip` (given to the view hook with the legend's), `overlay` (the part's `ChartNotesHost`: editor, popover,
  orphans line; `quiet` hides them and keeps their state). `NoteDraw` = `{ panels, th, source?, results?, traces?,
  style?, unit? }` (`results`: a results chart's data, its marker source made in the part). Sets the chart's caps and asks
  for the part while a note tool is chosen or the chart has notes; until it is there it draws nothing, and with a note
  tool a press on the box is held (no pick, the tool stays chosen). Then the host hands `draw`/`skip` through a ref
  and `draw` changes with the host's (E7a: `figure` and the part's `figureNotes` removed; the Export tab draws notes). Also `resultsMarkers`, `resultsUnit`, `onControl`.
- [ChartNotes.tsx](../../components/Inl/ChartNotes.tsx) (P2, the part `notes`; the V5b hook moved here):
  `ChartNotesHost` runs `useNotesImpl` and fills the thin hook's ref; re-exports `deleteNote`. Capture
  listeners on the box after the legend's: the note tools create (text, arrow drag, marker via
  `markerAt` over the shown traces of the panel), otherwise a press on a note selects and drags it (`dragNote`, live,
  one `putNoteIn` at the end), a double-click edits. A colour from the popover shows live and is committed after 350 ms
  of quiet. K14 (BL434): keydown/keyup capture, focus and blur on the box: Tab steps through the notes, arrow-key bursts (one `putNoteIn(…, 'move')` each), Enter/F2 edit; `inl-ann-said` (polite live region, InlShell.module.css `srOnly`).
- [plot/noteKeys.ts](../../lib/inl/plot/noteKeys.ts) (K14, BL434): `NOTE_ARROWS`, `noteStep`, `nextNote(ids, current, back, fresh)` (the plotter's `nextCanvasItem` rule), `stepCode(source, trace, code, dir, n)`; used by ChartNotes.tsx.
- [NoteParts.tsx](../../components/Inl/NoteParts.tsx) (V5b): `NoteEditor` (`inl-ann-input`, fixed over the chart),
  `NotePopover` (`inl-ann-pop` with `inl-ann-colour`, `inl-ann-size`, `inl-ann-edit`, `inl-ann-delete`), `NoteOrphans`
  (`inl-ann-orphans`, `inl-ann-orphans-delete`, in flow under the chart). Styles `.noteEditor`, `.notePop`,
  `.notePopName`, `.noteOrphans` in InlResults.module.css. K14: `NoteEditor` is a textarea (`rows` from its lines, Shift+Enter a line except for a marker, title `inl.ann.richHint`).
- [noteSources.ts](../../components/Inl/noteSources.ts) (V5b; in the part `notes` and the exports since P2):
  `resultsSource(kind, series, colour, style, compare)` (INL `inl` and `compare`, DNL `dnl` by step code, Transfer
  `level`); `resultsMarkers` (not on `hist`) and `resultsUnit` moved to useChartNotes.tsx.
- **The charts** (V5b): ResultCharts (markers but on `hist`) and Overview (the Sweep, `markers: false`) call
  `useChartNotes`, draw `nt.draw` between the list and `lg.draw` and render `nt.overlay` (ResultCharts always, `quiet` while a More ▾ chart is shown);
  exportRun.ts' `saveFigure` loads the part first when any note exists; reportInput.ts lays the notes of `chartKey(kind, src.id)` on the
  report's INL and DNL charts. ViewTools has Notes ▾ (`inl-tool-notes`, the plotter's ToolbarMenu, icon of the note tool chosen) with the
  `menuitemradio` items `inl-tool-t|a|m` (disabled with the reason as title where the chart takes no notes or markers); plotViews.ts' `PlotTool` adds `text`, `arrow`,
  `marker` (`noteTool`), the keys T, A, M (only where `noteCapsOf(active key)` allows) and Escape back to Select; usePlotView shows a crosshair for them.
