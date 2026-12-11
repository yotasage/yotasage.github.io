# FFT tool: module map, the page (keyboard and screen readers)

Part of the page's module map ([modules-page.md](modules-page.md)), for U6b-1 (ux.md §9, P37–P40,
[notes-U6b-1.md](notes-U6b-1.md)); after the plotter's [modules-page-a11y.md](../plotter/modules-page-a11y.md). The
checks are area `a11y` in [modules-harness-ui.md](modules-harness-ui.md).

## The plot (P37)

- [PlotStage.tsx](../../components/Fft/PlotStage.tsx): the canvas (`fft-canvas`) is one Tab stop, `role=application`,
  named `fft.a11y.plot` ("Plot: <the figure's title>") and described (`aria-describedby`) by the hidden
  `#fft-plot-summary`, whose text `plotSummary` builds in a `useMemo` on the result, the title and the language (never on
  a hover or a cursor move). Beside it the live region `fft-plot-live` (`role=status`, `aria-live=polite`, atomic,
  `.srOnly` in styles/FftPlot.module.css). The plot's box `fft-plot` is the view tabs' panel (`#fft-plot-panel`,
  `role=tabpanel`, labelled by the chosen tab), except on a phone, where the views are a menu.
- [lib/fft/plotSummary.ts](../../lib/fft/plotSummary.ts) (2.7): `plotSummaryParts(result, t, title, keys)` and
  `plotSummary`: the title, "Tone at <f>, <level>" (dBFS, else dBV), "Figures: …" (the rail's `HEADLINE_METRICS` rows
  through `metricText`, exactly as the rail shows them), "Harmonics: …" (H2 on: folded frequency, dBc as the dock's
  table, "≤" under the noise, the overlap's words or "left out"; at most `SUMMARY_HARMONICS` = 9, then "and n more"),
  then the keys (`fft.cursor.canvas`). `HEADLINE_METRICS` lives here now; ResultsList.tsx re-exports it. Words
  `fft.a11y.*` in lib/ui/i18n/fftPlot.ts and fftPlotNb.ts. Unit tests in plotSummary.test.ts.
- [usePlotLive.ts](../../components/Fft/usePlotLive.ts) (2.5): `usePlotLive(liveRef, readoutPlace, idleHint)`: a
  MutationObserver on the status line's readout place (`hosts.readout`) notes whether the cursors' line
  (`fft-status-cursors`, CursorReadout) or the hover readout (`fft-readout`, usePlotHover) changed; a trailing timer
  writes that text into the live region at most once per `LIVE_GAP_MS` (1000 ms), the cursors' line first. Nothing on
  load, not the idle hint, not a hidden cursor line, not the same words twice. The hover's own code is untouched (one
  mutation record per frame; B-HOVER unchanged).
- The arrow keys were there since U3b (usePlotCursors.ts: one bin, Shift ten, while the canvas has the focus).

## Tabs (P38)

- [PlotToolbar.tsx](../../components/Fft/PlotToolbar.tsx): the view tabs (`#fft-plot-tab-<id>`) are WAI-ARIA tabs with
  manual activation: the arrows (Up and Down too, for the phone's column), Home and End move the focus, Enter or Space
  chooses (a view change is an undo entry, and Window opens the dock); a roving Tab stop (the chosen tab; the focused
  one while moving, given back to the chosen one on leaving the list); `aria-controls=fft-plot-panel` off the phone.
- [dock.tsx](../../components/Fft/dock.tsx) (since U1c-2b): the dock's tabs choose as they move (arrows, Home, End);
  [FftShell.tsx](../../components/Fft/FftShell.tsx): the panel `#fft-dock-panel` (`role=tabpanel`) is a Tab stop
  (`tabIndex=0`) so a tab holding only a table scrolls by keys (axe scrollable-region-focusable).

## Names (P40), dialogs and popovers (P39)

- [ResultsAndChecks.tsx](../../components/Fft/ResultsAndChecks.tsx): the setups' name field `fft-setup-name` is named
  `fft.results.setupNameLabel`. The compare checkboxes (CompareDock.tsx) were named since U1c-3a.
- [fftStore.tsx](../../components/Fft/fftStore.tsx) `UndoRedo`: Undo and Redo are named by their text (the arrows
  `aria-hidden`); the step stays their tooltip, which is their description (axe label-content-name-mismatch in
  Norwegian: "Gjør om" against "Ingenting å gjøre om").
- [FftPhone.tsx](../../components/Fft/FftPhone.tsx) `PhoneTopBar` (U7: the tabs first, the rest inert while Theory shows): More, opened, puts the focus on its first control;
  a button in it that acts closes it with the focus back on More (Escape did so before).
- [ToolbarMenu.tsx](../../components/Fft/ToolbarMenu.tsx): with `closeOnPick` (the phone's view menu) the picked item
  closes the panel and the focus goes back to the menu's button.
- [TheoryView.tsx](../../components/Fft/TheoryView.tsx) (U7, was TheoryDrawer.tsx's non-modal dialog): the Theory tab's
  `role=tabpanel` (no name, U7c: BL319, as FftShell.tsx's analyzer panel, so axe's `region` finds nothing outside a
  landmark) with the page's `main` landmark named by its title (U7b, BL315; was a `section`), the analyzer under it `inert`; the tabs are
  the site's PillTabs (arrows, Home, End, roving Tab stop). [TheoryPanel.tsx](../../components/Fft/TheoryPanel.tsx): the formula boxes and
  the window table's scroller are Tab stops (`tabIndex=0`, the table's a labelled group) so they scroll by keys;
  styles/FftShell.module.css `.theory a[href]`: the Theory's links and citations are underlined (axe
  link-in-text-block).
- [StripPopover.tsx](../../components/Fft/StripPopover.tsx): Customize…'s title is an `h2` (axe heading-order).
- Unchanged, checked by area `a11y`: the Coherent setup (`useDialogFocus`: focus in, Tab kept inside, Escape, focus
  back), Customize… and a tile's ⋮ menu (focus in, Escape, focus back), the meter view (the focus stays on its toggle,
  the rest of the stage `inert`, Escape), the phone's sheets (their title takes the focus, Escape, focus back), the
  Show and Export menus (disclosures: the first Tab goes in, Escape gives the focus back).

## Focus order

The Tab order is the DOM order: the skip and home links, the title bar, the toolbar row, Data & Setup, (splitter), the
headline strip, the plot (canvas, legend, chips), (splitter), Results, (dock splitter),
the dock, the status line; then the site footer. U7: the title bar holds the Analyzer · Theory tabs (one Tab stop, the
arrows between them); while Theory shows, the order is the skip and home links, the title bar with the tabs, Back, the
Theory's text (formula boxes, the window table's scroller, citations), then the footer. The strip reads naturally between Data & Setup and the plot: it is the
stage's first row. Every stop shows the site's focus ring (`[data-ds=v2] :focus-visible`) or its own (the canvas, the
fields' ring).
