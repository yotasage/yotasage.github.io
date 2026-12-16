# FFT tool: module map, the page: Results, the dock's tabs, Theory and the waits

Part of the page's module map ([modules-page.md](modules-page.md), the index; split out in U5b-2).

## components/Fft/ — the page (React), continued

- [ResultsAndChecks.tsx](../../components/Fft/ResultsAndChecks.tsx) (3.8; U1c-2b, E1e): Results in the right pane:
  `fft-results` (ResultsList and the conditions `fft-conditions`; U4b-1, P17: "Measured with" (`fft.cond.title`) and a
  `<li>` per line of `conditionsLines` (lib/fft/resultsWords.ts): data, estimator with N and fs, the window and whether Auto chose it (U4b-2, D36: its ENBW is the Window figures'),
  band, harmonics and conventions in words; U4a: numbers by lib/fft/format.ts, the window by its one name, a check's parameters through `checkWords`), then the
  checks (ChecksList); E1e (P4): under the conditions one "Export…" link `fft-results-export` (FftPanels `.exportLink`)
  that opens the Export dialog at Results CSV (export/exportRequest.ts `openExportAt`); the four results buttons, the
  settings link and the saved setups went (the Data group of export/ExportDialog.tsx; the Setup panel's head); DockTables
  into the dock while its Harmonics table or Spurs tab is shown. U1c-3b: a metric's "i" calls `onInfo(metricId, opener)` (the Theory at its part, U7: the
  Theory tab; the metric info dialog went). `ResultsAndChecksProps` (`dock`, `onShowCoherence`, `onSnap`, `onInfo`; the saved setups' props, optional and unused since E1e until FftTool drops them, BL337), default `ResultsAndChecks`.
- [ResultsList.tsx](../../components/Fft/ResultsList.tsx) (4.2, U1c-2b, design.md §3): `fft-results-list`, one list of
  rows `fft-result-row` (U4b-1, D35, P1: one row per metric, `data-metric` the metric's id; `HEADLINE_METRICS`, SNR,
  SINAD, ENOB, SFDR, THD and f₀ (`M-FUND`), first with `data-headline="1"` under "Headline figures", the rest under
  "More figures of merit"; parts `data-part=label|value`): label, value at the analysis's own formatting, unit, the
  sub-line (the metric's `secondary`), the convention in words as the row's tooltip (`conventionWords`) and the "i"
  of every row (U4d-1, D38: and its pin `fft-pin-<metric>`, `aria-pressed` while the figure is on the headline strip, beside
  the "i" in `.rowBtns`, one undo entry through lib/fft/strip.ts `editStrip`; the sub-line is `data-part=sub`); f₀'s coherence line is the button `fft-coherence-badge`, a pointer to the coherence home (U4c-1, D37: its words, a click opens and flashes the home; U4b-2, D36: "Coherent" or "Non-coherent" only; M is the "Cycles in record (M)" row's, first under "More figures of merit"); `NOT_IN_RAIL` leaves out `M-HD2` (HD2/HD3 are the Harmonics table's, D36; the exports keep it). A label wraps at its spaces, a value
  that does not fit beside it goes under it; at 200 px nothing is cut in English or Norwegian. `ResultsListProps`.
  U7g: a two-tone record's `M-FUND2`, `M-IMD` and `M-IP3` follow f₁ under the heading (`HEAD_IDS`).
- [ChecksList.tsx](../../components/Fft/ChecksList.tsx) (U4c-1, D37, P18): `fft-checks`, the count `fft-checks-count` in words, each
  `fft-check` (`data-check` id, `data-level`) with its level and finding in words, then `fft-check-fix` (`data-fix`,
  worded as its undo entry; lib/fft/checkFixes.ts `checkFixes`, two for C16 (U7e); C1/C10's coherent N through `onSnap`) or `fft-check-look`; `fft-check-applied`.
  U7e (B-JS): the sentences, fixes and looks (`lib/ui/i18n/fftCheckText.ts`, registered by `lib/ui/i18nRegister/fftCheckText.ts`) load after the first paint (`useCheckWords`; `FftLazyLoading` until then); CompareDock imports the register.
  E2c-1: a check's level, sentence and look from lib/fft/resultsWords.ts `checkText` (its `checkParams` was this file's
  `checkWords`), as the results files and CompareDock word it; the look only where the words have one. U7g: a check's `words` key, when set, is its
  sentence (C1 on Welch: `fft.checks.C1seg`); the band's edges in a fix or undo text by `fmtBandLabel` (fftStore.tsx).
- [AppliedNote.tsx](../../components/Fft/AppliedNote.tsx) (U4c-1): `useApplied()` (`mark()` after a dispatch; `shown` while that
  entry is the last) and the line "Changed: …" (`fft.fix.applied`).
- [DockTables.tsx](../../components/Fft/DockTables.tsx) (3.3, U1c-2b): the Harmonics table (`fft-harmonics-table`, the one home of HD2, HD3 and every harmonic, D36; U4d-1: rows `data-order`, the level cell `data-part=value`, the home of the strip's HD2 and HD3 tiles) and
  the top spurs (`fft-spurs-table`, or a line saying there are none) for the dock's tabs; `show` harmonics, spurs or both.
  E2c-1: the cells from lib/fft/resultsWords.ts `harmonicCells` and `spurCells`, the results files' functions.
  U5b-2 (BL308): the Harmonics table is a `.stackTable` (Fft.module.css): below 600 px stacked rows, the order across
  (`data-head`), each value under its column's name (`data-label`). U7h-2 (D45): on two tones "Distortion products
  (orders 2–{n}, folded)", each row a product by `harmonicName` ("2f₁ − f₂") with an Order column, rows `data-m`,
  `data-n`, the table `data-products`.
- [CoherentSetup.tsx](../../components/Fft/CoherentSetup.tsx) (21.5, BL227): the "Coherent setup…" panel (opened
  beside N and from the coherence badge; locks M, N, bin width or span with ◀ ▶, prime M only, largest N, live
  preview, Cancel restores; the search gets `setup.bits`, E18): `CoherentLock`, `CoherentSetupProps`, `parseSi(text)`, default `CoherentSetup`. Test ids
  `fft-coherent`, `fft-coh-*`.
- [useDialogFocus.ts](../../components/Fft/useDialogFocus.ts) (2.4, A4b): the modal dialogs' focus (P39): the dialog
  takes the focus on mount, Tab and Shift+Tab wrap inside it, Escape calls `onClose`, and the focus goes back to what
  had it on unmount: `useDialogFocus(onClose, focusable?)` → `{ ref, onKeyDown }`, `DIALOG_FOCUSABLE`, `DialogFocus`.
  Used by `CoherentSetup` (the metric info dialog it served went in U1c-3b).
- [CompareDock.tsx](../../components/Fft/CompareDock.tsx) (9.9, U1c-3a, D22, E1e, E2c-1; replaces CompareWorkspace.tsx; E2c-1: a row's
  cells from lib/fft/resultsWords.ts `compareCells` (`COMPARE_METRICS`; each figure as the Results rail shows it, in
  the page's language, `data-metric` on its cell) and its checks from `checkText`, as the Compare files): the dock's
  Compare tab `fft-compare` (`data-on`, `data-rows`, `data-pending`): the toggle `fft-compare-overlay` ("Show on the
  plot", `plot.compare`, one undo entry; a line when the view is not Spectrum), the wait line `fft-compare-pending`, E1e (P4): one "Export…" link `fft-compare-export` that opens the Export dialog at Compare CSV (the comparison's CSV and LaTeX are the dialog's Data group), the analysed rows published while the tab is shown (export/exportRequest.ts `publishCompare`, null on unmount), and the table `fft-compare-table` (U4c-2: the swatch's colour is `--sw`): a row `fft-compare-row` per listed
  dataset (`data-name`, `data-active`, `data-shown`, `data-state` pending/done) with its colour on the plot (U2a-3a: the scene's, `ROLE.primary` or `COMPARE_COLOURS` as `shownColor` draws them in the shown theme), name, fs,
  N, window, SNDR, ENOB, SNR, THD, SFDR, checks, a "Show … on the plot" box (`compare` action; U5b-2: in a label
  `.compareShowLabel` with the swatch, a 40 px target on a phone); U5b-2 (BL307): the Checks cell `fft-compare-checks`
  (`data-checks` count) in Results' words: the count ("All clear", "1 to look at", `fft.checks.*`), then a `<li>` per
  check (`data-check` id, `data-level`) with its level and finding (`checkWords`), no id shown; (BL308) the table is a
  `.stackTable` (below 600 px the colour and box with the name across, `data-lead`/`data-head`, then each value under
  its column's name, Checks across, `data-wide`); U4b-2 (D36, P60): no remove button, a
  dataset is removed in the Datasets section, which the line `fft-compare-remove-note` under the table names
  (`fft.compare.removeWhere`); U6b-2b (BL310): the show column's header is words for a screen reader only
  (`fft.compare.overlay` in FftPlot.module.css's `.srOnly`): `CompareDockProps`, default `CompareDock`.
- [TheoryView.tsx](../../components/Fft/TheoryView.tsx) (U7, D40, design.md §3; lazy with its content): the Theory
  tab's panel `fft-theory` (`id=fft-ws-panel-theory`, `role=tabpanel`, no name since U7c (BL319, as the analyzer's), `data-at` the metric
  or empty), the page's `main` while it shows (U7b, BL315: `fft-theory-main`, named by the title; the analyzer's
  `main` under it is inert and hidden): the head with "Back to the analyzer" `fft-theory-back` (a link;
  the focus goes back as Escape's), the scrolling body `fft-theory-body` (to the top on each opening without a part)
  with the title `fft-theory-title` and TheoryPanel. U7b: on its first mount it sets `window.next.router.beforePopState`
  to leave entries that differ from the route by their hash only (a citation's `#ref-…`, `#theory`) to theoryTab.tsx's
  hashchange, so the router never writes "/fft/main" over them. `TheoryViewProps`, default `TheoryView`. (TheoryDrawer.tsx, the
  drawer with Full width and ×, went in U7.)
- [TheoryPanel.tsx](../../components/Fft/TheoryPanel.tsx) (8.4, was TheoryWorkspace.tsx; U1c-3b): the theory and
  references (KaTeX MathML, IEEE `Bibliography` from getStaticProps) as the panel's content `fft-theory-content`;
  section 2 has a part per metric of the analysis shown (`fft-theory-m-<id>`: heading, description, formula,
  convention in words by `conventionWords` (U4b-1; never the export code), source cited when it is in references.bib): a metric's "i" scrolls its part into view and focuses its
  heading (the metric info dialog went: one home); section 3 points to the Window tab. U6a-2 (P41): every word from fftTheory.ts and
  fftTheoryMetrics.ts (a metric's heading by `metricText`, its description by `metricDescription`); `fill(text, parts)` puts
  inline formulas and citations into a sentence's `{name}` places, the citations made in the code's order so they are
  numbered the same in EN and NB. U6b-2b: section 3's window table (`fft-theory-windows`) is a `.stackTable` with
  `data-wrap` (column names on two lines when narrow; below 600 px each window a block of four labelled values, `data-head`
  and `data-label`, real `th`/`td`), so it never scrolls sideways. U7: a part asked for before the first analysis is
  found once the figures are in; `theoryPartId` is theoryTab.tsx's. `TheoryPanelProps`, default `TheoryPanel`.
- [WindowFigures.tsx](../../components/Fft/WindowFigures.tsx) (4.9, FW2): the figure strip (U4b-2, D36: the one home of ENBW; a width of one bin reads "1 bin"; U1c-2b: in the dock's
  Window figures tab; 10 tiles, 11 with Welch's overlap, each with a tooltip), the window-and-length line, the Harris
  (1978) reference: `WindowFiguresProps`, default `WindowFigures` (U4a: numbers by lib/fft/format.ts, locale-free, the
  window by `windowShortName`; its own `windowName` and the Norwegian decimal comma went).
- [lazy.tsx](../../components/Fft/lazy.tsx) (2.6, P2): `next/dynamic` parts loaded on first use: CompareDock (U1c-3a),
  TheoryView with TheoryPanel (U1c-3b, U7; `ExamplesGallery` and the info dialog's `KatexSpan` went), Coherent setup, Window figures;
  U7 (B-JS): PhoneTopBar, PhoneNav and SheetHead (below 768 px only) and LostNotice; `FftLazyLoading` after 150 ms (`fft-lazy-loading`).
  E1d-1: `ExportDialog` (./export/ExportDialog.tsx, at its first opening; "Loading…" floating after 150 ms).
  U4d-1: `HeadlineStrip` (fetched at start by `preloadHeadlineStrip`, drawn with the first result; an empty `.hold` band of
  the strip's height until then) and `StripPopover` (on first use). U4d-2a: `StripSlot` (no box of its own; FftTool marks it
  `data-collapsed` so the `.hold` is the thin bar's height when the stored strip is collapsed). X1c: `ReadErrorCard`
  (no loading line). X1b-1a: `StartScreen`
  (./start/StartScreen.tsx) and `preloadStartScreen` (FftTool, at mount when no session is stored). X2b-2: `KeySheet`
  (FftShell, while open) and `preloadFftCommands` (FftTool, when idle) with `fftCommands()`, the palette's builder
  module once loaded, else null. X2d-1: `AutoChips` (PlotStage, with a scene; no loading line).
- [KeySheet.tsx](../../components/Fft/KeySheet.tsx) (2.8, X2b-2, ux.md §8, [notes-X2b-2.md](notes-X2b-2.md)): the
  shortcut sheet `fft-key-sheet` (`role=dialog`, `aria-modal`, ./useDialogFocus.ts; close `fft-key-sheet-close`; a press
  outside closes it): lib/fft/keySheet.ts `KEY_GROUPS` and `rowsOf`, each group `fft-keys-<group>`, each row
  `data-key-id` with `keyLabel`'s words and `keyText` per key (`mac` from FftShell, so the chunk imports no page module);
  registers lib/ui/i18nRegister/fftKeys. Styles styles/FftKeySheet.module.css (the plotter's ShortcutsModal look from the
  studio tokens).
- [fftCommands.ts](../../components/Fft/fftCommands.ts) (6.0, X2b-2; X2d-1 adds at the end, with a result, `auto-keep-<id>` "Keep …: value" for each automatic choice and `auto-back-<id>` "… back to Auto" for each `backChoices` one, run through `FftCommandPage.dispatch`, autoChoices reading `shown`): the palette's builder, `fftCommandGroup(page:
  FftCommandPage)` → the group "FFT & Spectrum Analyzer" (`fft.title`): lib/fft/keySheet.ts `paletteRows()` (not while
  Theory shows; the plot's rows not under the meter view), each `run(id)` (./useFftKeys.ts `runKey`) with `keyHint`;
  then Start screen, the examples, Theory or Analyzer, and with a result Copy settings link, Customize headline… (the
  strip's button) and on the Spectrum the other Y units (`yUnits`, PlotToolbar's `Y_UNITS`), scale and X-axis (a
  `plot` action each). Everything it runs comes in `FftCommandPage`: it imports no module of components/Fft (else its
  chunk splits the page's first load, notes-X2b-2.md). X2c and X2d add their commands at its end.
- [HeadlineStrip.tsx](../../components/Fft/HeadlineStrip.tsx) (U4d-1, D38, [notes-U4d-1.md](notes-U4d-1.md)): the headline
  strip `fft-strip` (`data-preset`) at the top of the stage above the plot (FftTool's stage region): the row
  `fft-strip-row` (`data-many` from seven tiles: smaller values; U7b: `data-tight` with `data-need` on a desk when the
  row would scroll, the values a step smaller and each ⋮ in its tile's corner until the row has `data-need` px again;
  `data-more` start/end when it still scrolls, a fade at that side) of tiles `li[data-tile]`, each a button `fft-tile-<figure>` (`data-figure`, `data-value`, `data-home` the home's
  selector by `homeSelector`, `data-match` value|part) with label, value (`main` and the smaller `unit`) and sub-line, or
  a `div` with `data-empty` showing "—" and the reason; a click opens and flashes the home (rail row, Harmonics row,
  Cursors cell); its ⋮ `fft-tile-menu-<figure>`; `fft-strip-customize` (Customize… and the preset's name
  `fft-strip-preset`). Writes the strip to `ys.fft.strip.v1` on every change. Imports lib/ui/i18nRegister/fftStripView.ts (the
  strip's own words, lib/ui/i18n/fftStripView.ts, registered with its chunk). `figName`, `homeSelector`. Styles `styles/FftStrip.module.css`.
  U4d-2a ([notes-U4d-2a.md](notes-U4d-2a.md)): a tile with a limit has `li[data-verdict]` pass|fail|na (the status colour
  as its border, a 3 px stripe and a tint), its sub-line the mark `fft-tile-verdict-<figure>` ("✓ Pass" / "✗ Fail", the
  symbol coloured, the word in the ink) and the limit (`limitWords`; "Limit … : not in this unit" for na), its own
  sub-line moving to the title; the button carries `data-exact` and `data-limit-unit`. ▴ `fft-strip-collapse` at the
  strip's end collapses it (`data-collapsed`): a 6 px bar with the tab `fft-strip-expand` hanging over the corner of the
  plot's title band ("▾ Headline figures", and `fft-strip-summary` "Limits: 1 of 3 fail" with `data-verdict`); on a
  phone a bar of its own with a 40 px tab. Each one undo entry; the focus goes to the control that brings it back.
  U4d-2b ([notes-U4d-2b.md](notes-U4d-2b.md)): ▣ `fft-strip-meter` (`aria-pressed`) after Customize… opens the meter view:
  `fft-strip` gets `data-meter` and covers the stage (absolute, the plot and the stage's other children `inert`
  underneath, so the plot's zoom and cursors stay), a head line `fft-meter-name` ("Meter view of …", "· vs …"),
  Customize…, ▣ and "Back to plot" `fft-strip-plot`, and the grid `fft-meter` of the same tiles without their ⋮
  (`--cols`, `--mf` and `data-font` from `meterLayout`, set outside React on resize); Escape closes it unless a
  dialog, menu, listbox or sheet has the focus; one undo entry each way. Prop `rows` (FftTool's Compare rows): with
  `strip.reference` listed, each tile with an exact number shows its difference `fft-tile-delta-<figure>`
  (`data-delta` the text, "—", `self` or `wait`; `data-delta-exact`) on its label's line (in the meter view under its
  sub-line with "vs …"), and Customize… names the reference `fft-strip-vs`. FftTool's `selectStripRef` adds a reference
  to what makes `useCompareResults` analyse the other datasets.
- [StripPopover.tsx](../../components/Fft/StripPopover.tsx) (U4d-1, lazy; U7g: figures named by `tileName`, f₁ and f₂ on two tones): Customize… `fft-strip-panel` (role dialog: the
  presets `fft-strip-preset-<id>` as radios, "Custom" when edited; the figures `fft-strip-figures`, the strip's first
  with their handle `fft-strip-handle-<figure>` (a pointer drag, or ↑ ↓ with the focus kept), tick `fft-strip-tick-<figure>`
  and units `fft-strip-unit-<figure>-own|pct`, then the rest, "(not in this analysis)" where the figure would show "—";
  Done `fft-strip-done`) and a tile's menu `fft-tile-menu-panel` (`fft-tile-unit-own|pct`, `fft-tile-move-left|right`,
  `fft-tile-remove`), fixed under their button (`--pop-x|y|r`, `data-end`); Escape and a press outside close with the
  focus back. Every change one undo entry (`editStrip`). Styles `styles/FftStripPop.module.css`. U4d-2a: `LimitEditor`
  `fft-limit-<figure>` at the top of a tile's menu and under a figure's row in Customize… (opened by its "Limit…" button
  `fft-strip-limit-<figure>`, which shows the limit once set): ≥ ≤ `fft-limit-dir-ge|le` (the figure's side first), the
  value `fft-limit-value` in the tile's unit (Enter or Set `fft-limit-set`; a bad number says so), Remove the limit
  `fft-limit-clear`; a "—" tile says a limit is set while it has a value. A preset keeps the limits of the figures it
  shares. The focus goes in once the panel is placed (it was lost while the panel was hidden, so Escape in a tile's menu
  did nothing).
  U4d-2b: the one place the reference dataset is chosen: "Differences to" `fft-strip-ref` (the plotter's PlSelect, P50) under the presets (None, or
  each listed dataset, the analysed one "(shown)"; disabled with one dataset, which a line says), one undo entry naming
  the dataset (`fft.undo.stripRef`, its name passed through fftStore's `{ ...p }`).
- [FftWait.tsx](../../components/Fft/FftWait.tsx) (6.6, O3c): `useFftWaits`, `bytesText`, `countText` (U4a: format.ts's `fmtBytes`, `fmtCount`),
  `fftWaitText`, `fftCountText`, `fftLeftText` (lib/waits/timeLeft.ts), `useWaitNow`, `FftWaitBar` (the floating
  pill `fft-wait` with `data-kind`, `data-shown`, `data-progress`, `data-left`, `data-count-text`, × `fft-wait-cancel`).
