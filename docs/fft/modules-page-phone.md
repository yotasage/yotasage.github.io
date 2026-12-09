# FFT tool: module map, the page (phone layout)

The phone layout below 768 px (U5a, design.md §5, [notes-U5a.md](notes-U5a.md)), split from
[modules-page.md](modules-page.md) so that file stays under 40 kB, after the plotter's
[modules-page-phone.md](../plotter/modules-page-phone.md). The rest of the page is in modules-page.md; the check is area
`phone` (`ui-phone.mjs`) in [modules-harness.md](modules-harness.md). Touch on the plot and the 40 px targets are U5b's.

## Files

- [FftPhone.tsx](../../components/Fft/FftPhone.tsx) (11.7, U5a): the phone's parts, a small copy of the plotter's
  PhoneSheet.tsx and PhoneTopBar.tsx (they name the plotter's panes, words and test ids) on its `sheetAfterSwipe`.
  `useFftSheets({ phone, leftOpen, rightOpen, dockOpen, setOpen })` → `{ open, size, setSize, close, toggle }`: the open
  sheet (`left` Data & Setup, `right` Results, `dock`; null above the phone width) from the panes' own open state
  (FftShell's `leftCollapsed`, `rightCollapsed`, the layout's `dockOpen`), so nothing mounts again across 768 px; before
  paint a newly opened sheet closes the others, starts `half` and focuses its title (`[data-sheet-title]`), remembering
  what had the focus; the last one closed gives it back (to the bottom bar's button when that was inside the sheet or is
  gone); Escape in the sheet (or on the body) closes it unless something inside took the key (`defaultPrevented`); a
  press outside the sheet and the bottom bar closes it, except in a dialog (Coherent setup, the site's palette and
  settings) or the Theory panel. `SheetHead` (`fft-sheet-head-<id>`): grip, title `h2`, size button
  `fft-sheet-size-<id>` (full/half), close `fft-sheet-close-<id>`; a swipe on it moves the sheet through the custom
  property `--sheet-dy` and on release asks `sheetAfterSwipe` (±48 px). `PhoneNav` (`fft-phone-nav`): three labelled
  buttons with the desktop toggles' test ids `fft-toggle-left|right|dock`, `aria-expanded`, `aria-controls`.
  `PhoneTopBar({ views, toolbar, exports })`: the view menu's place `views`, `UndoRedo`, More `fft-phone-more`
  (`aria-expanded`, `aria-controls`) and its panel `fft-phone-more-panel` (`role=group`, `hidden` while closed, so the
  places of the plot's toolbar part and of the view bar and exports inside it stay mounted and the plot does not render
  again when it opens); More closes on Escape inside it (the focus back on More), a press outside, and a press on a
  button that acts (not one with `aria-expanded`/`aria-haspopup`, so Show ▾, Export ▾ and the lists keep it open).

## Changed for the phone

- FftShell.tsx: `phone = L.mode === 'phone'`; `useFftSheets`; `data-sheet` and `data-sheet-size` on `fft-shell`; the
  toolbar row (`data-phone`) renders PhoneTopBar instead of the toggles, the plot's place, the exports and Undo/Redo
  (the same places by the same ref callbacks, so PlotStage's portals move with them); a `SheetHead` in each pane and over
  the dock's tab strip; the status line's dock toggle and tabs only above the phone width; `PhoneNav` after the status
  line; the places gain `views` (in the hosts only on a phone); `dock.shown` is the dock's open state (the stacked
  dock of U1c-3b counted as always shown).
- plotStageTypes.ts: `PlotHosts.views`. PlotStage.tsx passes it to PlotToolbar as `viewsHost`.
- PlotToolbar.tsx: with `viewsHost` the views' tablist goes through a portal into a ToolbarMenu `fft-view-menu` (named
  by the view shown, `closeOnPick`, the tabs a column `.segColumn`); elsewhere the tabs stay in the row.
- styles/FftShell.module.css, phone part (`.shell[data-mode='phone']`, `--sh-nav-h` 48 px, 0 above): the title bar in two
  rows (the dataset's name takes the rest of the first, `.titleRight` the second), the top bar one row of 36 px controls
  (`.phoneViews`, `.phoneMoreWrap`, `.phoneMore`), More's panel the whole width under it (scrolling down only, Show and
  Export open in place: `position: static`), the plot filling the rows, the panes and the dock hidden until opened as
  fixed bottom sheets above the status line and the bottom bar (`55dvh`, full `100dvh` less both; `sheetIn`; a
  transform only while dragged), `.sheetHead`, `.sheetGrip`, `.sheetTitle`, `.sheetBtn`, `.phoneNav`, `.phoneNavBtn`,
  the Theory panel over the sheets (z 80); the old stacked layout (page scroll, `62vh` stage, sticky status) is gone.
- styles/FftPanels.module.css: `.segColumn`; below 768 px the dock's tab strip wraps (`.dockBar`).
- styles/FftPlot.module.css (R5): the legend is at least `min(100% − 20px, 280px)` wide at most (54 % as before on a
  wider plot); below 768 px a name longer than it wraps.
- styles/Fft.module.css: the floating wait (`.waitBar`) above the bottom bar and over the sheets (z 75).
- Words: `fft.sheet.dock`, `fft.phone.more`, `fft.phone.moreTip` in `lib/ui/i18n/fftShell.ts` and `fftShellNb.ts`;
  the sheets' size, close, handle and nav words are the plotter's `plotter.sheet.*`.
