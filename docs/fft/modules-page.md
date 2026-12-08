# FFT tool: module map, the page (`components/Fft/`, styles, words)

Part of the [module map](modules.md) (split out in U1c-1). One line per file with what it does and its main exports
(sizes in kB of source); read the part you need rather than the code.

## components/Fft/ — the page (React)

- [FftTool.tsx](../../components/Fft/FftTool.tsx) (10.2, U1b; U1c-1 renders FftShell; U1c-2c split it, P48): the store's
  page as a thin composition: `FftWorkspaceId`, `FftToolProps`, default `FftTool`. One store (`createFftStore`, the
  12-bit example open); reads only the datasets (through `useFftData`) and the signal's kind; starts the plot's scene chunk at idle (U2a-3a, `preloadSceneWhenIdle`); holds the result and
  `analysing` (set by `AnalysisRunner`), the plot's column count for the worker, and passes the hooks' parts to the
  shell: the notes (`fft-session-note`, `fft-link-note`, `fft-not-kept`, `fft-storage-full`, the worker-lost notice),
  the overlays (`CoherentOverlay`, the wait bar), the regions (SetupPanel, PlotSlot or `fft-first`, ResultsAndChecks)
  and the Theory panel (U1c-3b: `theory` {at, nonce} or null, `openTheory(at, opener)` from the title bar's button and
  each metric's "i", `closeTheory` giving the focus back to the opener, `theoryWide`; the Examples page went, the
  examples are the Datasets section's; FftToolProps is `references` only) (U1c-3a: Compare is no workspace; it reads `plot.compare` and whether the Compare
  dock tab is seen, `useCompareResults` while either holds, passes its overlays to PlotSlot and its rows to CompareSlot,
  and keeps the shell's `hosts.dock` so an old session or link in Compare opens that tab). The shell `fft-shell` carries `data-active`, `data-n`, `data-df`,
  `data-ms`, `data-estimator`, `data-window`, `data-analysing`, `data-kind`, `data-cm`, `data-received`, `data-sends`
  (the plotter's sendfft and realfiles areas read them). Hooks are called in the order the effects ran before the split.
- [useFftData.ts](../../components/Fft/useFftData.ts) (4.4, U1c-2c): `useFftData(store, initialDs)`: the samples by id
  (`dataRef`; the store holds metadata only) kept while `referencedDatasetIds` holds them (else `dropDataset`), `keep`,
  `bump`, `listNow`, the listed `datasets`, `activeDs`, `compareIds`; reads only the datasets slice.
  `useWorkerLost(store, listNow, keep)`: the worker-lost notice (`lost`) and the `load` without the lost files (E37, P1b).
- [useFftSession.ts](../../components/Fft/useFftSession.ts) (5.2, U1c-2c; U1c-3a: `onOpenCompare` for a restored session's or a link's `openCompare`; U1c-3b: `onOpenTheory` for `openTheory`, the workspace sync gone): `useFftSession(deps)`: on mount
  `restoreSession` (session note), the `#s=` link and the `?fs=&f0=&n=` bridge (one entry, then off the
  address: P51), `startAutosave` with `flush` on `pagehide`; gives `ready`, `restored` (the promise files and sends wait
  for), `saved` (the status line's signal) and the two notes.
- [useSavedSetups.ts](../../components/Fft/useSavedSetups.ts) (3.1, U1c-2c): `useSavedSetups(store, t)`: the saved
  setups (`fft:presets`, read after mount), Copy settings link (copied only, P51), save, load (`apply`,
  `fft.undo.preset`, the E38 note) and delete.
- [useFftOpen.ts](../../components/Fft/useFftOpen.ts) (6.0, U1c-2c): `useFftOpen(deps)`: `parseError`, `readProblems`
  (A3, P23), files through the readers in the worker with their wait and Cancel, pasted text, the built-in examples and
  choosing a dataset; each one undo entry (`openDataset`, `selectDataset`); an opened dataset is a shown Compare row
  (U1c-3a: `onAddPresetToCompare` and Compare's "+ preset" chips are gone, P3).
- [useFftReceive.ts](../../components/Fft/useFftReceive.ts) (7.2, U1c-2c): `useFftReceive(deps)`: the plotter's sends
  (the stored send under `?handoff=`, then the channel; in the worker, or on the page without one or once it stopped),
  the receive wait, the byte budget's `drop` in the same entry; gives `received` (the status line's note) and `sends`.
- [useFftAnalysis.tsx](../../components/Fft/useFftAnalysis.tsx) (7.5, U1c-2c): `AnalysisRunner` (memo, draws nothing):
  the one reader of the setup and signal that starts the worker's jobs (`runAnalysisAsync` on panel `main`; U2a-3b: no
  plot hint, the page draws every bin; the analysis wait, newest request wins), so a setting renders it rather than the page;
  `useCompareResults(want, datasets, compareIds, activeId, result)` (U1c-3a): while `want` (the overlays on or the
  Compare dock tab seen) every listed dataset but the analysed one is analysed with its own defaults on its panel
  `compare:<id>` with its wait (`fftWaits`, the status line and the wait bar); gives `rows` (`CompareRow`: dataset,
  result or null, active, shown, colour index) and `overlays` (`CompareOverlays`: the shown others' results and panels,
  the same object while they do not change; `NO_OVERLAYS` otherwise).
- [useCoherent.tsx](../../components/Fft/useCoherent.tsx) (3.5, U1c-2c): `useCoherent(store, result, activeDs)`: Snap
  (`fft.undo.snap`), Coherent setup as a gesture (`begin` on open, Done `commit`, Cancel `cancel`), `useUndoKeys` and
  `useSliderGestures` (blocked while it is open; `onPointerDownCapture` for the shell); `CoherentOverlay`: the lazy
  CoherentSetup with the setup and signal read from the store.
- [FftShell.tsx](../../components/Fft/FftShell.tsx) (10.6, U1c-1, design.md §3): the studio shell on the plotter's
  `useShellLayout(panels, FFT_SHELL)`: `fft-shell` (the analysis `data-*` FftTool passes as `data`, plus `data-mode`
  wide/medium/narrow/phone, `data-left-open`, `data-right-open`, `data-dock-open`), FftTitleBar, the
  notes row, the toolbar row `fft-toolbar-row` (`fft-toggle-left`, the plot's part (PlotToolbar) and the Export menu
  through portals, `UndoRedo`, `fft-toggle-right`; one row of 40 px from 1280 px, U1c-2b), `<main id=main-content>` with
  `fft-left-pane`, `fft-splitter-left`, `fft-stage`, `fft-splitter-right`, `fft-right-pane` (`fft-results-pane` holding
  Results), `fft-splitter-dock` and `fft-dock` (`data-tab`; U1c-2b: the tab strip `DockTabStrip` and the chosen tab's
  panel `fft-dock-panel`, `role=tabpanel`, which the panels fill through portals; closed it takes no row), the status
  line `fft-status-line` (`fft-status-hint` holding the readout, `fft-status-wait`, `fft-received`,
  `fft-status-summary`, `fft-save-state` with `data-state` pending/saved/failed, while the dock is closed its tabs
  `fft-status-tab-<id>`, `fft-toggle-dock`). U1c-3b (D22): no workspaces and no `page`; `panel` (the Theory drawer)
  is drawn in `fft-stage-row` over the Results pane, `theoryOpen` and `onTheory` go to the title bar's Theory button. Exports `ShellHosts` (the toolbar, readout and exports places and `dock: DockHost`, one object while nothing in
  it changes so the memoised plot does not re-render), `Signal`, `createSignal`, `FftShellProps`, default `FftShell`;
  `regions(hosts)` gives the left, stage and right content once the places exist.
- [dock.tsx](../../components/Fft/dock.tsx) (4.5, U1c-2b, after the plotter's dockTabs.tsx; U1c-3a adds the Compare tab): `DockHost` (`el`, `tab`,
  `shown`: open or stacked on a phone, `show(tab)`: choose and open), `DOCK_TABS` (harmonics, spurs, window, compare with
  their icons), `useDockTab()` (`ys.fft.dock.v1` read in a layout effect before the first paint, written on each choice),
  `DockTabStrip` (`role=tablist`, tabs `fft-dock-tab-<id>`, arrows, Home and End), `StatusDockTabs` (the closed dock's
  buttons `fft-status-tab-<id>`, each opening the dock at its tab).
- [ToolbarMenu.tsx](../../components/Fft/ToolbarMenu.tsx) (2.3, U1c-2b): a toolbar button with a panel under it (a
  disclosure, so its items stay buttons and checkboxes): `aria-expanded`, the panel `<testId>-panel`, closes on Escape
  (focus back on the button), a press outside, and with `closeOnPick` after an item's button; `alignEnd`.
- [FftTitleBar.tsx](../../components/Fft/FftTitleBar.tsx) (5.0, U1c-1; U1c-3b: the workspace tabs went, the Theory button `fft-theory-open` with `aria-expanded` opens and closes the Theory panel): `fft-title-bar`, as the plotter's: skip link,
  home link, `h1`, the dataset name, the workspace tabs (`PillTabs`), theme, EN/NB, command palette, settings.
- [FftNotes.tsx](../../components/Fft/FftNotes.tsx) (3.5, U1c-1): `ReceivedNote`, `receivedText`, `ReceivedStatus`
  (`fft-received` on the status line, P24), `LostNotice` (`fft-worker-lost`, `fft-open-again`), out of FftTool.
- [portal.ts](../../components/Fft/portal.ts) (0.5, U1c-1): `into(host, node)`: a part into its place in the shell
  through a portal, or where it is.
- [fftStore.tsx](../../components/Fft/fftStore.tsx) (7.6, U1b): `FftStoreContext`, `useStore`, `useFft(selector)`,
  `useFftDispatch`, `usePanel(id)` (a `<details>` open in `ui.panels`), `undoText(label, t)` (keys and field names
  worded, windows by catalogue name), `isTextEntry`, `useUndoKeys` (Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y; not in text fields
  or the Coherent panel), `useSliderGestures` (a range's drag is one gesture), `UndoRedo` (`fft-undo`, `fft-redo`).
- [slots.tsx](../../components/Fft/slots.tsx) (4.0, U1b, P48): `PlotSlot` (memo; PlotStage with the plot choices from
  the store and the shell's `hosts`, the dock among them; Undo/Redo moved to the shell's toolbar row in U1c-1; U1c-2b:
  Coherent setup is opened from Results' f₀ row; U1c-3a: `overlays` passed on while `plot.compare` is on),
  `CompareSlot` (U1c-3a: says whether the dock's Compare tab is seen and portals the lazy CompareDock into it), `Note`.
- [session.ts](../../components/Fft/session.ts) (6.3, U1b): `presetMeta`, `restoredDoc` (kept files and examples into
  the samples map; none left → the example), `restoredNote`, `linkDoc` (a link's example opened, chosen fields owned,
  the data said), `clearAddress`, `pageHolds`, `useKeptFiles` (`rememberDataset` when the page holds the samples, with
  the database open copied at once; else `notKept` once per file; `storageFull`).
- [setup/](../../components/Fft/setup/) (U1c-2a, design.md §3; P48, P49, P50): Data & Setup as one column of
  collapsible sections, each reading and changing the store itself (`useFft`, `useStore`), no file over 8.1 kB.
  `SetupPanel.tsx` (4.1): `fft-setup`, the notes for the whole setup (`fft-preset-note`, the resampled grid), the seven
  sections in order, the `/simsetup/main` link; `SetupPanelProps` (only what the page has: the samples, the analysis,
  the readers' messages, open/paste/preset/select, Snap, Coherent setup, the preset note), `ReadProblemView`.
  `Section.tsx` (5.4): `SetupSection` (`fft-setup-section-<id>` with `data-collapsed`, header button
  `fft-setup-toggle-<id>` with `aria-expanded`; collapsed bodies are not rendered; the collapsed list is read once
  from `ys.fft.setup.v1` through `lib/fft/setupView.ts` with `useSyncExternalStore`, open while pre-rendered; a view
  setting, never an undo entry), `Row` (label left, control right on the section's subgrid, `data-setup-row`, a unit
  after the control), `CheckRow` (a setting in words with its checkbox inline, P6), `Hint`, `useSetupPatch` (`patch`,
  `patchConv`, `patchWin`: `setup` actions with only the given fields, D18). `NumField.tsx` (6.6): the setup's number
  field (D19: a draft committed on Enter, Tab, blur or − + and the arrow keys; `parseSiNumber`; a bad value's message
  with its limit, the last good value kept; E39's notes; `after` for what goes under it), `plain`, `shown`, `by1`,
  `byPow2`; the plotter's `SiNumberInput` is not used (it scrubs, prints SI prefixes and clamps without saying so).
  `DatasetsSection.tsx` (8.1): drop zone and file input `fft-file-input` (`OPEN_ACCEPT`, formats line), Paste data,
  each failed read (`fft-read-error` with `data-key`, `data-line`, `data-column`, fixes as `button[data-fix]`), the
  starter waveforms (`aria-pressed`, `fft-example-<id>`, the description as the tooltip; U1c-3b: the examples' one
  home, P3), the open datasets (choose, remove through the store; the last stays; U1c-3a: the
  Compare box moved to the Compare dock tab's rows) and the active one's read notes (`fft-read-note`). `SignalSection.tsx` (5.1): signal mode,
  time column, channels A/B or unit (`PlSelect` with test ids `fft-sig-mode`, `fft-time-col`, `fft-col-a`,
  `fft-col-b`, `fft-unit`), gain (not 0) and offset as `NumField`s, input gain, full scale, bits, interleave M.
  `RecordSection.tsx` (4.7): fs (Hz) with its chip `fft-chip-fs`, N with `fft-chip-n` and "Snap to integer cycles"
  and "Coherent setup…" (`fft-open-coherent`) under it (P42), Start, the resampling method (`fft-rs-method`) when the
  grid needs it; Δf in the header. `EstimatorSection.tsx` (3.6): `fft-est`, Welch segments and overlap (`fft-w-ov`),
  CZT from/to. `WindowSection.tsx` (3.3): `fft-window` ("Auto (<chosen window>)" and the catalogue) and the
  parameter's slider (`fft-kaiser-beta`, `fft-cheb-db`, `fft-gauss-sigma`, `fft-tukey-alpha`; a drag is one entry
  through the shell's `useSliderGestures`). `BandSection.tsx` (2.3): band from f1 / to f2, two-tone IMD.
  `ConventionsSection.tsx` (2.4): "Harmonics counted" with "H2 to H10 (MATLAB uses 6)", the four switches as sentences
  ("SNR leaves out H2–H10 (IEEE 1241); off, they count as noise"), reference impedance (Ω), power for FoM (W). Number
  fields keep their ids (`fft-fs`, `fft-n`, `fft-start`, `fft-w-seg`, `fft-band-lo`, …), so `#id` selectors still work;
  lists are `PlSelect` buttons with `data-value`, chosen in the harness with `pick` (ui-lib.mjs).
- [PlotStage.tsx](../../components/Fft/PlotStage.tsx) (18.6; U1c-2b: the headline tiles moved to ResultsList, the
  toolbar to PlotToolbar; U2a-3a: the scene): the canvas drawn through the plotter's scene (`useScene` →
  `sceneFigure(result, view, t, w, h, plotStyle(theme), lastArea)` in render, `drawScene` in a layout effect with the
  site shade from `useTheme`; every bin, the plotter's pyramid reduces; the Compare overlays, `overlays.results`, on the
  Spectrum view), "Drawing the plot…" (`fft-plot-busy`) after 150 ms while a spectrum waits for the scene's chunk (or
  the load's failure in words), U2b-1: the tab's stored view (`useFft` of `view.limits[tab]`) through `sceneWithView`
  (the exports draw the view shown), `usePlotView` for the gestures with a `ViewPainter` (`paint(limits)` builds and
  draws a scene outside React and sets `data-drawn`, `data-xlim`, `data-ylim`, `data-zoomed`; the layout effect paints
  the gesture's live view while one runs), PlotViewBar into the exports host, the box (`fft-zoom-box`) and the wheel
  hint (`fft-wheel-hint`) over the canvas; the hover readout (React state per move until U2b-2, skipped while a gesture runs: `sceneHover` on the scene's layout,
  the spectrum's peak bin in the pointer's pixel column; the crosshair and dot as DOM lines over the canvas, so a move
  never redraws it), the figures' "Export ▾" menu (`fft-export-menu`, items `fft-export-png|svg|pdf|tikz|mpl` with
  their old names and file names; U2a-3b: the figure the page shows through the plotter's exporters,
  lib/fft/plot/figureExport.ts loaded at the first save, 960 × 720 figure units in the chosen look, 'auto' as MPL Grid,
  written in 8 ms slices on the page; E1 brings the Export dialog), the Window figures (`WindowFigures` through ./lazy.tsx) in the dock's
  Window figures tab while it is shown (choosing the Window view opens it there: `dock.show('window')`; without a dock
  under the canvas on the Window tab). `hosts` (`PlotHosts`: toolbar, readout, exports, `dock?`) put each part in its
  place through `into`; with hosts the card fills the stage edge to edge (`.stageCard` padding 0, `.canvasFill` without
  a border: P10) and the canvas takes the stage's width and height from a ResizeObserver, applied in the next frame, or
  120 ms after the last change while the shell has `data-dragging`. `WindowViewId`, `PlotHosts`, `PlotStageProps`,
  default `PlotStage`. Test ids `fft-plot` (`data-tab`, `data-view`, `data-scene` loading/ready/failed, `data-drawn`
  (draws so far), `data-series`, `data-markers`, `data-xlim`, `data-title`, `data-area` (the plot area in CSS px),
  `data-xdomain`, `data-xlabel`, `data-ylabel` (the layout's, with the SI prefix)) and `fft-readout` (`data-x`: the
  snapped X).
- [usePlotView.ts](../../components/Fft/usePlotView.ts) (16.2, U2b-1, [notes-U2b-1.md](notes-U2b-1.md)): zoom and pan
  of the plot, calling only lib/fft/plot/view.ts: the tool (`pointer` | `zoom` | `pan`), the wheel as a non-passive
  listener on `fft-plot` (a plain wheel is not prevented and shows the hint once per visit of the pointer), pointer
  handlers on the canvas (Pan tool or Space held: drag; Zoom box: the box; two touch pointers: pinch and pan;
  `touch-action: none`), double click and R (Fit), B and Shift+B (Back, Forward; not in a text field or with
  Ctrl/Alt/Meta). Each step asks for one animation frame that paints its limits through the `ViewPainter`; the store
  gets the view (`{ type: 'view', tab, limits }`) when the gesture ends (release, or 250 ms after the last wheel step)
  and the tab's `ViewHistory` one entry; no React render per move. `PlotTool`, `ViewPainter`, `PlotViewApi`.
- [PlotViewBar.tsx](../../components/Fft/PlotViewBar.tsx) (2.5, U2b-1): the toolbar's icon group Pointer, Zoom box,
  Pan (`fft-tool-pointer|zoom|pan`, `aria-pressed`) and Fit, Back, Forward (`fft-view-fit|back|forward`, disabled at
  the history's ends), the plotter's icons, the keys in the tooltips and `aria-keyshortcuts`; styles `.viewBar`,
  `.iconItem` in FftPanels.module.css, `.zoomBox`, `.wheelHint` in Fft.module.css.
- [useScene.ts](../../components/Fft/useScene.ts) (2.3, U2a-3a): `loadScene()` (the `await import` of
  lib/fft/plot/scene.ts, once; a failure is tried again), `preloadSceneWhenIdle()` (FftTool: `requestIdleCallback`
  after the first frame, at the latest 1.5 s; `setTimeout` 200 ms without it), `useScene()` → `{ scene, failed }`.
- [PlotToolbar.tsx](../../components/Fft/PlotToolbar.tsx) (6.6, U1c-2b): the plot's part of the toolbar row, one row
  from 1280 px in English and Norwegian: the views as segmented tabs (`role=tab`, `fft-plot-tab-<id>`), the plotter's
  `PlSelect` for Y unit `fft-y-unit`, scale `fft-scale` (hidden for ASD and NSD, D6), X axis `fft-x-scale` (Spectrum)
  and style `fft-plot-theme`; on Spectrum "Show ▾" (`fft-show-menu`: `fft-markers`, `fft-ideal-floor`,
  `fft-noise-floor`, `fft-win-at-f0` hidden for CZT); on Time `fft-windowed`; on Window Shape | Response
  (`fft-win-shape`, `fft-win-response`) and "Compare with" `fft-win-compare`. `PlotToolbarProps`, default.
- [ResultsAndChecks.tsx](../../components/Fft/ResultsAndChecks.tsx) (10.2; U1c-2b): Results in the right pane:
  `fft-results` (ResultsList and the conditions line `fft-conditions`: dataset, N, fs, window, ENBW), then the
  diagnostics C1–C12 `fft-checks`, then the settings link, the results exports (P2: `loadResults()` loads
  lib/fft/export/results.ts at the first save) and saved presets; DockTables into the dock while its Harmonics table or
  Spurs tab is shown. U1c-3b: a metric's "i" calls `onInfo(metricId, opener)` (the Theory panel at its part; the
  metric info dialog went). `ResultsAndChecksProps` (`dock`, `onOpenCoherent`, `onInfo`), default `ResultsAndChecks`.
- [ResultsList.tsx](../../components/Fft/ResultsList.tsx) (4.2, U1c-2b, design.md §3): `fft-results-list`, one list of
  rows `fft-result-row` (`data-metric`: `head-M-SNDR` … `head-f0` for the six headline rows, the metric's id for the
  rest; parts `data-part=label|value`): label, value at the analysis's own formatting, unit, the sub-line (window,
  convention, worst spur, secondary) and the "i" button of every metric (the convention as the row's tooltip); f₀'s
  coherence line is the button `fft-coherence-badge` that opens Coherent setup. A label wraps at its spaces, a value
  that does not fit beside it goes under it; at 200 px nothing is cut in English or Norwegian. `ResultsListProps`.
- [DockTables.tsx](../../components/Fft/DockTables.tsx) (3.3, U1c-2b): the Harmonics table (`fft-harmonics-table`) and
  the top spurs (`fft-spurs-table`, or a line saying there are none) for the dock's tabs; `show` harmonics, spurs or both.
- [CoherentSetup.tsx](../../components/Fft/CoherentSetup.tsx) (21.5, BL227): the "Coherent setup…" panel (opened
  beside N and from the coherence badge; locks M, N, bin width or span with ◀ ▶, prime M only, largest N, live
  preview, Cancel restores; the search gets `setup.bits`, E18): `CoherentLock`, `CoherentSetupProps`, `parseSi(text)`, default `CoherentSetup`. Test ids
  `fft-coherent`, `fft-coh-*`.
- [useDialogFocus.ts](../../components/Fft/useDialogFocus.ts) (2.4, A4b): the modal dialogs' focus (P39): the dialog
  takes the focus on mount, Tab and Shift+Tab wrap inside it, Escape calls `onClose`, and the focus goes back to what
  had it on unmount: `useDialogFocus(onClose, focusable?)` → `{ ref, onKeyDown }`, `DIALOG_FOCUSABLE`, `DialogFocus`.
  Used by `CoherentSetup` (the metric info dialog it served went in U1c-3b).
- [CompareDock.tsx](../../components/Fft/CompareDock.tsx) (7.8, U1c-3a, D22; replaces CompareWorkspace.tsx): the dock's
  Compare tab `fft-compare` (`data-on`, `data-rows`, `data-pending`): the toggle `fft-compare-overlay` ("Show on the
  plot", `plot.compare`, one undo entry; a line when the view is not Spectrum), the wait line `fft-compare-pending`, the
  comparison CSV and LaTeX of the analysed rows, and the table `fft-compare-table`: a row `fft-compare-row` per listed
  dataset (`data-name`, `data-active`, `data-shown`, `data-state` pending/done) with its colour on the plot (U2a-3a: the scene's, `ROLE.primary` or `COMPARE_COLOURS` as `shownColor` draws them in the shown theme), name, fs,
  N, window, SNDR, ENOB, SNR, THD, SFDR, checks, a "Show … on the plot" box (`compare` action) and remove
  (`removeDataset`; the last stays): `CompareDockProps`, default `CompareDock`.
- [TheoryDrawer.tsx](../../components/Fft/TheoryDrawer.tsx) (3.1, U1c-3b, D22, design.md §3): the Theory panel's frame,
  in the main chunk: `fft-theory` (`id=fft-theory`, `role=dialog`, `aria-modal=false`: not modal, no focus trap;
  `data-at` the metric or empty, `data-wide`), the title `fft-theory-title` (focused when opened from the title bar),
  "Full width" `fft-theory-wide` (`aria-pressed`), × `fft-theory-close`, Escape inside it closes; the scrolling body
  `fft-theory-body` with the lazy TheoryPanel: `TheoryDrawerProps`, default `TheoryDrawer`.
- [TheoryPanel.tsx](../../components/Fft/TheoryPanel.tsx) (7.2, was TheoryWorkspace.tsx; U1c-3b): the theory and
  references (KaTeX MathML, IEEE `Bibliography` from getStaticProps) as the panel's content `fft-theory-content`;
  section 2 has a part per metric of the analysis shown (`fft-theory-m-<id>`: heading, description, formula,
  convention, source cited when it is in references.bib): a metric's "i" scrolls its part into view and focuses its
  heading (the metric info dialog went: one home); section 3 points to the Window tab. `TheoryPanelProps`,
  `theoryPartId(id)`, default `TheoryPanel`.
- [WindowFigures.tsx](../../components/Fft/WindowFigures.tsx) (4.9, FW2): the figure strip (U1c-2b: in the dock's
  Window figures tab; 10 tiles, 11 with Welch's overlap, each with a tooltip), the window-and-length line, the Harris
  (1978) reference: `WindowFiguresProps`, `windowName(kind)`, default `WindowFigures`.
- [lazy.tsx](../../components/Fft/lazy.tsx) (2.6, P2): `next/dynamic` parts loaded on first use: CompareDock (U1c-3a),
  TheoryPanel (U1c-3b; `ExamplesGallery` and the info dialog's `KatexSpan` went), Coherent setup, Window figures; `FftLazyLoading` after 150 ms (`fft-lazy-loading`).
- [FftWait.tsx](../../components/Fft/FftWait.tsx) (6.6, O3c): `useFftWaits`, `bytesText`, `countText`,
  `fftWaitText`, `fftCountText`, `fftLeftText` (lib/waits/timeLeft.ts), `useWaitNow`, `FftWaitBar` (the floating
  pill `fft-wait` with `data-kind`, `data-shown`, `data-progress`, `data-left`, `data-count-text`, × `fft-wait-cancel`).

## Styles and words

- [styles/Fft.module.css](../../styles/Fft.module.css) (10.9; U1c-2a removed the old panels' rules, U1c-2b the KPI
  strip's, the old plot toolbar's, the metric table's and the dock tables' wrapper): the page, the KPI tile classes the
  window strip uses, buttons, tables, checks, `.stageCard`/`.canvasFill` (edge to edge), `.wait*`, `.lazy*` (P2).
- [styles/FftPanels.module.css](../../styles/FftPanels.module.css) (7.6, U1c-2b): the Results list (`.section`,
  `.secHead`, `.row` wrapping its value under the label when needed, `.label`, `.value`, `.unit`, `.sub`, `.subBtn`,
  `.conditions`, `.actions`), the dock's tab strip and captions, the toolbar's `.bar`, `.seg`/`.segItem`, `.compact`
  PlSelect, `.toggle`, the menus (`.menuWrap`, `.menuBtn`, `.menuPanel`, `.menuItem`); `--pl-*` tokens only.
- [styles/FftSetup.module.css](../../styles/FftSetup.module.css) (10.0, U1c-2a): the Data & Setup column: sections
  edge to edge, each a grid with a `fit-content(48%)` label column and subgrid rows (a section's controls line up,
  label words are never broken), fields at `--pl-ctrl-h`, chips, the datasets list; `--pl-*` tokens only.
- [styles/FftShell.module.css](../../styles/FftShell.module.css) (12.3, U1c-1): the shell after PlotterShell.module.css:
  title bar, toolbar row (above the stage for its menus; the plot's part takes what is left, basis 0, so below 1280 px it
  wraps inside itself), grid with `--sh-left`/`--sh-right`/`--sh-dock`, splitters, dock (a flex column: tab strip, then
  `.dockPanel` scrolling), status line, the medium and narrow overlays and the stacked phone layout (U1c-3b: there the
  dock's panel takes its content's height, at least 120 px), the Theory drawer (`.theory` over the Results pane, at
  least 480 px, `[data-wide]` the whole row, fixed over the screen on a phone; `.theoryHead`, `.theoryTitle`,
  `.theoryBody`, `.theoryMeasure` at most 880 px wide).
- [styles/StudioTokens.module.css](../../styles/StudioTokens.module.css) (U1c-1): the studios' `--pl-*` tokens on
  `.studioRoot` (moved from PlotterTokens.module.css, now a shim; `--pl-scrim-faint` added for Coherent setup). Every
  FFT style module uses only these (`scripts/harness/plotter/check-tokens.mjs`, in `check:repo`).
- [styles/FftCoherent.module.css](../../styles/FftCoherent.module.css) (5.0): the Coherent setup panel.
- [styles/FftWindow.module.css](../../styles/FftWindow.module.css) (1.2): the window strip, on the KPI tiles.
- [lib/ui/i18n/fft.ts](../../lib/ui/i18n/fft.ts) (15.9): `en`, 456 keys `fft.*` (page, workspaces, panels, plot,
  results, checks, received, `fft.coh.*`, `fft.win.*`, theory). New words go into new part files; split in U6.
- [lib/ui/i18n/fftWaits.ts](../../lib/ui/i18n/fftWaits.ts) (1.7): `en` with `fft.wait.*`.
- [lib/ui/i18n/fftFigure.ts](../../lib/ui/i18n/fftFigure.ts) (3.3, U2a-2): `fft.fig.*`, the figure builder's titles, axis
  labels (units in brackets), legend names and the labels of floors, spans and markers (D25). U2a-3b: registered in English
  by [lib/ui/i18nRegister/fftFigure.ts](../../lib/ui/i18nRegister/fftFigure.ts), which the scene's chunk imports, so
  they are not in the first load.
- [lib/ui/i18n/fftShell.ts](../../lib/ui/i18n/fftShell.ts) (U1c-1): `fft.shell.*` (panels, toggles, splitters, status);
  U1c-2b: `fft.dock.*` (tabs, open, no spurs), `fft.toolbar.*` (views, Show, Export), `fft.results.headline`/`all`.
- [lib/ui/i18n/fftSetup.ts](../../lib/ui/i18n/fftSetup.ts) (U1c-2a): `fft.setup.sec.*` (the sections' names) and the
  column's new field words; the older field words (`fft.setup.*`, `fft.data.*`) stay in fft.ts and fftData.ts, some
  shortened for the 240 px column.
- [lib/ui/i18n/fftData.ts](../../lib/ui/i18n/fftData.ts) (5.2, A3): `en` with `fft.data.*`, `fft.checks.C14`, `C15`.
- [lib/ui/i18n/fftUndo.ts](../../lib/ui/i18n/fftUndo.ts) (U1b): `fft.undo.*` (buttons, labels, `fft.undo.f.<field>`),
  `fft.session.*`, `fft.link.*`, `fft.results.linkCopiedWithout`.
- P2: each one's `nb` is in its `*Nb.ts` twin; [lib/ui/i18nRegister/fft.ts](../../lib/ui/i18nRegister/fft.ts) (1.0)
  registers the English (the figure's with the scene, above) and loads the twins with `registerI18nNbLoader` when Norwegian is chosen (the plotter's P5).
