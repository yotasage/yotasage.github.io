# FFT tool: module map, the page: Results, the dock's tabs, Theory and the waits

Part of the page's module map ([modules-page.md](modules-page.md), the index; split out in U5b-2).

## components/Fft/ — the page (React), continued

- [ResultsAndChecks.tsx](../../components/Fft/ResultsAndChecks.tsx) (10.2; U1c-2b): Results in the right pane:
  `fft-results` (ResultsList and the conditions `fft-conditions`; U4b-1, P17: "Measured with" (`fft.cond.title`) and a
  `<li>` per line of `conditionsLines` (lib/fft/resultsWords.ts): data, estimator with N and fs, the window and whether Auto chose it (U4b-2, D36: its ENBW is the Window figures'),
  band, harmonics and conventions in words; U4a: numbers by lib/fft/format.ts, the window by its one name, a check's parameters through `checkWords`), then the
  checks (ChecksList), then the settings link, the results exports (P2: `loadResults()` loads
  lib/fft/export/results.ts at the first save) and saved presets; DockTables into the dock while its Harmonics table or
  Spurs tab is shown. U1c-3b: a metric's "i" calls `onInfo(metricId, opener)` (the Theory panel at its part; the
  metric info dialog went). `ResultsAndChecksProps` (`dock`, `onShowCoherence`, `onSnap`, `onInfo`), default `ResultsAndChecks`.
- [ResultsList.tsx](../../components/Fft/ResultsList.tsx) (4.2, U1c-2b, design.md §3): `fft-results-list`, one list of
  rows `fft-result-row` (U4b-1, D35, P1: one row per metric, `data-metric` the metric's id; `HEADLINE_METRICS`, SNR,
  SINAD, ENOB, SFDR, THD and f₀ (`M-FUND`), first with `data-headline="1"` under "Headline figures", the rest under
  "More figures of merit"; parts `data-part=label|value`): label, value at the analysis's own formatting, unit, the
  sub-line (the metric's `secondary`), the convention in words as the row's tooltip (`conventionWords`) and the "i"
  of every row; f₀'s coherence line is the button `fft-coherence-badge`, a pointer to the coherence home (U4c-1, D37: its words, a click opens and flashes the home; U4b-2, D36: "Coherent" or "Non-coherent" only; M is the "Cycles in record (M)" row's, first under "More figures of merit"); `NOT_IN_RAIL` leaves out `M-HD2` (HD2/HD3 are the Harmonics table's, D36; the exports keep it). A label wraps at its spaces, a value
  that does not fit beside it goes under it; at 200 px nothing is cut in English or Norwegian. `ResultsListProps`.
- [ChecksList.tsx](../../components/Fft/ChecksList.tsx) (U4c-1, D37, P18): `fft-checks`, the count `fft-checks-count` in words, each
  `fft-check` (`data-check` id, `data-level`) with its level and finding in words, then `fft-check-fix` (`data-fix`,
  worded as its undo entry; lib/fft/checkFixes.ts; C1/C10's coherent N through `onSnap`) or `fft-check-look`; `fft-check-applied`.
  `checkWords(params)` (exported in U5b-2 for CompareDock's Checks column).
- [AppliedNote.tsx](../../components/Fft/AppliedNote.tsx) (U4c-1): `useApplied()` (`mark()` after a dispatch; `shown` while that
  entry is the last) and the line "Changed: …" (`fft.fix.applied`).
- [DockTables.tsx](../../components/Fft/DockTables.tsx) (3.3, U1c-2b): the Harmonics table (`fft-harmonics-table`, the one home of HD2, HD3 and every harmonic, D36) and
  the top spurs (`fft-spurs-table`, or a line saying there are none) for the dock's tabs; `show` harmonics, spurs or both.
  U5b-2 (BL308): the Harmonics table is a `.stackTable` (Fft.module.css): below 600 px stacked rows, the order across
  (`data-head`), each value under its column's name (`data-label`).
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
  plot", `plot.compare`, one undo entry; a line when the view is not Spectrum), the wait line `fft-compare-pending`, the comparison CSV and LaTeX of the analysed rows, and the table `fft-compare-table` (U4c-2: the swatch's colour is `--sw`): a row `fft-compare-row` per listed
  dataset (`data-name`, `data-active`, `data-shown`, `data-state` pending/done) with its colour on the plot (U2a-3a: the scene's, `ROLE.primary` or `COMPARE_COLOURS` as `shownColor` draws them in the shown theme), name, fs,
  N, window, SNDR, ENOB, SNR, THD, SFDR, checks, a "Show … on the plot" box (`compare` action; U5b-2: in a label
  `.compareShowLabel` with the swatch, a 40 px target on a phone); U5b-2 (BL307): the Checks cell `fft-compare-checks`
  (`data-checks` count) in Results' words: the count ("All clear", "1 to look at", `fft.checks.*`), then a `<li>` per
  check (`data-check` id, `data-level`) with its level and finding (`checkWords`), no id shown; (BL308) the table is a
  `.stackTable` (below 600 px the colour and box with the name across, `data-lead`/`data-head`, then each value under
  its column's name, Checks across, `data-wide`); U4b-2 (D36, P60): no remove button, a
  dataset is removed in the Datasets section, which the line `fft-compare-remove-note` under the table names
  (`fft.compare.removeWhere`): `CompareDockProps`, default `CompareDock`.
- [TheoryDrawer.tsx](../../components/Fft/TheoryDrawer.tsx) (3.1, U1c-3b, D22, design.md §3): the Theory panel's frame,
  in the main chunk: `fft-theory` (`id=fft-theory`, `role=dialog`, `aria-modal=false`: not modal, no focus trap;
  `data-at` the metric or empty, `data-wide`), the title `fft-theory-title` (focused when opened from the title bar),
  "Full width" `fft-theory-wide` (`aria-pressed`), × `fft-theory-close`, Escape inside it closes; the scrolling body
  `fft-theory-body` with the lazy TheoryPanel: `TheoryDrawerProps`, default `TheoryDrawer`.
- [TheoryPanel.tsx](../../components/Fft/TheoryPanel.tsx) (7.2, was TheoryWorkspace.tsx; U1c-3b): the theory and
  references (KaTeX MathML, IEEE `Bibliography` from getStaticProps) as the panel's content `fft-theory-content`;
  section 2 has a part per metric of the analysis shown (`fft-theory-m-<id>`: heading, description, formula,
  convention in words by `conventionWords` (U4b-1; never the export code), source cited when it is in references.bib): a metric's "i" scrolls its part into view and focuses its
  heading (the metric info dialog went: one home); section 3 points to the Window tab. `TheoryPanelProps`,
  `theoryPartId(id)`, default `TheoryPanel`.
- [WindowFigures.tsx](../../components/Fft/WindowFigures.tsx) (4.9, FW2): the figure strip (U4b-2, D36: the one home of ENBW; a width of one bin reads "1 bin"; U1c-2b: in the dock's
  Window figures tab; 10 tiles, 11 with Welch's overlap, each with a tooltip), the window-and-length line, the Harris
  (1978) reference: `WindowFiguresProps`, default `WindowFigures` (U4a: numbers by lib/fft/format.ts, locale-free, the
  window by `windowShortName`; its own `windowName` and the Norwegian decimal comma went).
- [lazy.tsx](../../components/Fft/lazy.tsx) (2.6, P2): `next/dynamic` parts loaded on first use: CompareDock (U1c-3a),
  TheoryPanel (U1c-3b; `ExamplesGallery` and the info dialog's `KatexSpan` went), Coherent setup, Window figures; `FftLazyLoading` after 150 ms (`fft-lazy-loading`).
- [FftWait.tsx](../../components/Fft/FftWait.tsx) (6.6, O3c): `useFftWaits`, `bytesText`, `countText` (U4a: format.ts's `fmtBytes`, `fmtCount`),
  `fftWaitText`, `fftCountText`, `fftLeftText` (lib/waits/timeLeft.ts), `useWaitNow`, `FftWaitBar` (the floating
  pill `fft-wait` with `data-kind`, `data-shown`, `data-progress`, `data-left`, `data-count-text`, × `fft-wait-cancel`).
