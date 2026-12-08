# FFT tool: module map, the page (`components/Fft/`, styles, words)

Part of the [module map](modules.md) (split out in U1c-1). One line per file with what it does and its main exports
(sizes in kB of source); read the part you need rather than the code.

## components/Fft/ — the page (React)

- [FftTool.tsx](../../components/Fft/FftTool.tsx) (36.4, U1b; U1c-1 renders FftShell with its regions, the autosave's
  `onState` into a `Signal` the status line reads, the summary from `lib/fft/layout.ts`): the store's page: `FftWorkspaceId`, `FftToolProps`,
  default `FftTool`. One store (`createFftStore`, the 12-bit example open); reads setup, signal, datasets and the fs/N
  chips; keeps the samples by id (`dataRef`) while `referencedDatasetIds` holds them (else `dropDataset`). Every edit is
  an action: `openDataset` (files, paste, examples, sends with the budget's `drop`), `selectDataset`, `removeDataset`
  (the last stays), `compare`, `setup` (only the changed fields: D18's `owned`), `signal`, `followBack`, Snap
  (`fft.undo.snap`), a saved setup (`apply`, `fft.undo.preset`), Coherent setup a gesture (Done commits, Cancel
  cancels). On mount: `restoreSession` (session note, workspace), the link and the `?fs=&f0=&n=` bridge (one entry, then
  off the address: P51), `startAutosave` with `flush` on `pagehide`; the analysis waits for that (`data-analysing` 1).
  The analysis through `runAnalysisAsync`, the worker-lost notice (`fft-worker-lost`: a `load` without the lost files),
  the plotter handoff (after the restore), Compare's panels `compare:<id>`, notes `fft-session-note`, `fft-link-note`,
  `fft-not-kept`, `fft-storage-full`. The shell `fft-shell` carries `data-active`, `data-n`, `data-df`, `data-ms`,
  `data-estimator`, `data-window`, `data-analysing`, `data-kind`, `data-cm`, `data-received`, `data-sends` (the
  plotter's sendfft and realfiles areas read them).
- [FftShell.tsx](../../components/Fft/FftShell.tsx) (9.1, U1c-1, design.md §3): the studio shell on the plotter's
  `useShellLayout(panels, FFT_SHELL)`: `fft-shell` (the analysis `data-*` FftTool passes as `data`, plus `data-mode`
  wide/medium/narrow/phone, `data-workspace`, `data-left-open`, `data-right-open`, `data-dock-open`), FftTitleBar, the
  notes row, the toolbar row `fft-toolbar-row` (`fft-toggle-left`, the plot's tabs and choices and the figure exports
  through portals, `UndoRedo`, `fft-toggle-right`), `<main id=main-content>` with `fft-left-pane`, `fft-splitter-left`,
  `fft-stage`, `fft-splitter-right`, `fft-right-pane` (the headline tiles' host on top), `fft-splitter-dock` and
  `fft-dock` (closed it takes no row), the status line `fft-status-line` (`fft-status-hint` holding the readout,
  `fft-status-wait`, `fft-received`, `fft-status-summary`, `fft-save-state` with `data-state` pending/saved/failed,
  `fft-toggle-dock`). Compare, Examples and Theory render as `page` in a `<main>` under the title bar. Exports
  `ShellHosts`, `Signal`, `createSignal`, `FftShellProps`, default `FftShell`; `regions(hosts)` gives the left, stage
  and right content once the places exist.
- [FftTitleBar.tsx](../../components/Fft/FftTitleBar.tsx) (5.1, U1c-1): `fft-title-bar`, as the plotter's: skip link,
  home link, `h1`, the dataset name, the workspace tabs (`PillTabs`), theme, EN/NB, command palette, settings.
- [FftNotes.tsx](../../components/Fft/FftNotes.tsx) (3.5, U1c-1): `ReceivedNote`, `receivedText`, `ReceivedStatus`
  (`fft-received` on the status line, P24), `LostNotice` (`fft-worker-lost`, `fft-open-again`), out of FftTool.
- [portal.ts](../../components/Fft/portal.ts) (0.5, U1c-1): `into(host, node)`: a part into its place in the shell
  through a portal, or where it is.
- [fftStore.tsx](../../components/Fft/fftStore.tsx) (7.6, U1b): `FftStoreContext`, `useStore`, `useFft(selector)`,
  `useFftDispatch`, `usePanel(id)` (a `<details>` open in `ui.panels`), `undoText(label, t)` (keys and field names
  worded, windows by catalogue name), `isTextEntry`, `useUndoKeys` (Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y; not in text fields
  or the Coherent panel), `useSliderGestures` (a range's drag is one gesture), `UndoRedo` (`fft-undo`, `fft-redo`).
- [slots.tsx](../../components/Fft/slots.tsx) (3.8, U1b, P48): `PlotSlot` (memo; PlotStage with the plot choices from
  the store and the shell's `hosts`; Undo/Redo moved to the shell's toolbar row in U1c-1), `CompareSlot`, `Note`.
- [session.ts](../../components/Fft/session.ts) (6.3, U1b): `presetMeta`, `restoredDoc` (kept files and examples into
  the samples map; none left → the example), `restoredNote`, `linkDoc` (a link's example opened, chosen fields owned,
  the data said), `clearAddress`, `pageHolds`, `useKeptFiles` (`rememberDataset` when the page holds the samples, with
  the database open copied at once; else `notKept` once per file; `storageFull`).
- [SetupPanel.tsx](../../components/Fft/SetupPanel.tsx) (26.4): fs, N, Start, snap to integer cycles, "Coherent
  setup…", estimator, window and its parameter, full scale, band, interleaving, two-tone, resampling, conventions, the
  `/simsetup/main` link: `FollowedValue` (doc.ts's), `SetupPanelProps` (`followed`, `onUseOwn`, `presetNote`), default
  `SetupPanel`. Every number field is a `NumField` (D19: a draft committed on Enter, Tab, blur or − + and the arrow
  keys; `parseSiNumber`; a bad value's message with its limit, the last good value kept; E39's cut notes under N,
  Welch segments, band and CZT f1/f2; `beside` puts "Coherent setup…" beside N, P42), the fs and N chips (`fft-chip-fs`, `fft-chip-n`) and the preset note
  (`fft-preset-note`).
- [DataPanel.tsx](../../components/Fft/DataPanel.tsx) (14.5): drop zone (formats line `fft.data.formats`), file picker
  (`multiple`, `OPEN_ACCEPT`, `data-testid="fft-file-input"`), paste, starter waveforms, the loaded datasets with the
  active one's read notes (`fft-read-note`), each failed read (`fft-read-error` with `data-key`, `data-line`,
  `data-column`, the fixes as `button[data-fix]`; A3, P23), signal mode, columns, gain and offset (`DraftNumber`: on
  Enter or blur, U1b): `ReadProblemView`,
  `DataPanelProps`, default `DataPanel`.
- [PlotStage.tsx](../../components/Fft/PlotStage.tsx) (19.1): the KPI strip (the f₀ sub-line wraps and carries its full text: P16), the plot tabs, the toolbar (Y unit, the
  scale switch "Tone level / Power per bin" beside it, hidden for ASD and NSD (D6, `fft-scale`; the axis words through
  `t`), X scale, theme, markers, floors; FW2: Window tab's Shape | Response and "Compare with", the Time tab's "Windowed", the
  Spectrum tab's "Window at f₀", hidden for CZT), the canvas (`buildPlotSpec` → `renderPlotToCanvas`, height
  `max(320, min(540, w·0.62))`: P10; P1b: the spectrum from the worker's reduced series through `seriesNow`/`seriesFor`, the
  last picture kept while a new one is asked for, `columnsRef` telling FftTool its width), the hover readout (React state per move: P14; on the spectrum the peak bin of the
  pointer's pixel column), the figure export row (every bin, built when a figure is saved; P2: `loadExporters()` loads
  lib/fft/plot/exporters.ts and fflate at the first save; the Window tab's `WindowFigures` through ./lazy.tsx):
  U1c-1: `hosts` (`PlotHosts`: toolbar, kpi, readout, exports) put the tabs and choices and the exports in the shell's
  toolbar row, the tiles atop Results and the readout on the status line through `into`; with hosts the card fills the
  stage (`.stageCard`, `.canvasFill`) and the canvas takes the stage's width and height (no 540 px cap, P10) from a
  ResizeObserver, applied in the next frame, or 120 ms after the last change while the shell has `data-dragging`.
  `WindowViewId`, `PlotHosts`, `PlotStageProps`, default `PlotStage`. Test ids `fft-plot` (`data-tab`, `data-view`, `data-series`,
  `data-markers`, `data-xlim`, `data-title`) and `fft-readout`.
- [ResultsAndChecks.tsx](../../components/Fft/ResultsAndChecks.tsx) (13.2): diagnostics C1–C12, the grouped figures
  of merit with KaTeX info dialogs (`MetricInfoDialog`, through `useDialogFocus`: P39), stacked rows below 600 px
  (`.metricTable`, P35), harmonics and top spurs tables, result exports (P2: `loadResults()` loads
  lib/fft/export/results.ts at the first save; the dialog's formula through ./lazy.tsx's `KatexSpan`), settings link, saved presets:
  `ResultsAndChecksProps` (U1c-1: `tablesHost`, the dock, where the Harmonics and Spurs tables go as `.dockTables`),
  default `ResultsAndChecks`.
- [CoherentSetup.tsx](../../components/Fft/CoherentSetup.tsx) (21.5, BL227): the "Coherent setup…" panel (opened
  beside N and from the coherence badge; locks M, N, bin width or span with ◀ ▶, prime M only, largest N, live
  preview, Cancel restores; the search gets `setup.bits`, E18): `CoherentLock`, `CoherentSetupProps`, `parseSi(text)`, default `CoherentSetup`. Test ids
  `fft-coherent`, `fft-coh-*`.
- [useDialogFocus.ts](../../components/Fft/useDialogFocus.ts) (2.4, A4b): the modal dialogs' focus (P39): the dialog
  takes the focus on mount, Tab and Shift+Tab wrap inside it, Escape calls `onClose`, and the focus goes back to what
  had it on unmount: `useDialogFocus(onClose, focusable?)` → `{ ref, onKeyDown }`, `DIALOG_FOCUSABLE`, `DialogFocus`.
  Used by `CoherentSetup` and the metric info dialog.
- [CompareWorkspace.tsx](../../components/Fft/CompareWorkspace.tsx) (7.1): overlaid spectra (P1b: each from its panel's
  reduced series, `panels`), the side-by-side table,
  batch export, "+ preset" chips: `CompareWorkspaceProps`, default `CompareWorkspace`.
- [TheoryWorkspace.tsx](../../components/Fft/TheoryWorkspace.tsx) (6.5): the theory and references (KaTeX MathML,
  IEEE `Bibliography`): `TheoryWorkspaceProps`, default `TheoryWorkspace`; section 3 points to the Window tab.
- [WindowFigures.tsx](../../components/Fft/WindowFigures.tsx) (4.9, FW2): the figure strip under the Window tab (10
  tiles, 11 with Welch's overlap, each with a tooltip), the window-and-length line, the Harris (1978) reference:
  `WindowFiguresProps`, `windowName(kind)`, default `WindowFigures`.
- [lazy.tsx](../../components/Fft/lazy.tsx) (3.3, P2): `next/dynamic` parts loaded on first use: Compare, Theory,
  Coherent setup, Window figures, `ExamplesGallery`, `KatexSpan`; `FftLazyLoading` after 150 ms (`fft-lazy-loading`).
- [FftWait.tsx](../../components/Fft/FftWait.tsx) (6.6, O3c): `useFftWaits`, `bytesText`, `countText`,
  `fftWaitText`, `fftCountText`, `fftLeftText` (lib/waits/timeLeft.ts), `useWaitNow`, `FftWaitBar` (the floating
  pill `fft-wait` with `data-kind`, `data-shown`, `data-progress`, `data-left`, `data-count-text`, × `fft-wait-cancel`).

## Styles and words

- [styles/Fft.module.css](../../styles/Fft.module.css) (16.9): the page, panels, KPI tiles, tabs, buttons, `.wait*`,
  `.lazy*` (P2).
- [styles/FftShell.module.css](../../styles/FftShell.module.css) (12.4, U1c-1): the shell after PlotterShell.module.css:
  title bar, toolbar row, grid with `--sh-left`/`--sh-right`/`--sh-dock`, splitters, dock, status line, the medium and
  narrow overlays and the stacked phone layout.
- [styles/StudioTokens.module.css](../../styles/StudioTokens.module.css) (U1c-1): the studios' `--pl-*` tokens on
  `.studioRoot` (moved from PlotterTokens.module.css, now a shim; `--pl-scrim-faint` added for Coherent setup). Every
  FFT style module uses only these (`scripts/harness/plotter/check-tokens.mjs`, in `check:repo`).
- [styles/FftCoherent.module.css](../../styles/FftCoherent.module.css) (5.0): the Coherent setup panel.
- [styles/FftWindow.module.css](../../styles/FftWindow.module.css) (1.2): the window strip, on the KPI tiles.
- [lib/ui/i18n/fft.ts](../../lib/ui/i18n/fft.ts) (15.9): `en`, 456 keys `fft.*` (page, workspaces, panels, plot,
  results, checks, received, `fft.coh.*`, `fft.win.*`, theory). New words go into new part files; split in U6.
- [lib/ui/i18n/fftWaits.ts](../../lib/ui/i18n/fftWaits.ts) (1.7): `en` with `fft.wait.*`.
- [lib/ui/i18n/fftShell.ts](../../lib/ui/i18n/fftShell.ts) (U1c-1): `fft.shell.*` (panels, toggles, splitters, status).
- [lib/ui/i18n/fftData.ts](../../lib/ui/i18n/fftData.ts) (5.2, A3): `en` with `fft.data.*`, `fft.checks.C14`, `C15`.
- [lib/ui/i18n/fftUndo.ts](../../lib/ui/i18n/fftUndo.ts) (U1b): `fft.undo.*` (buttons, labels, `fft.undo.f.<field>`),
  `fft.session.*`, `fft.link.*`, `fft.results.linkCopiedWithout`.
- P2: each one's `nb` is in its `*Nb.ts` twin; [lib/ui/i18nRegister/fft.ts](../../lib/ui/i18nRegister/fft.ts) (1.0)
  registers the English and loads the twins with `registerI18nNbLoader` when Norwegian is chosen (the plotter's P5).
