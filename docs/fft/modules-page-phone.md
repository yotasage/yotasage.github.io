# FFT tool: module map, the page (phone layout)

The phone layout below 768 px (U5a, design.md §5, [notes-U5a.md](notes-U5a.md)), split from
[modules-page.md](modules-page.md) so that file stays under 40 kB, after the plotter's
[modules-page-phone.md](../plotter/modules-page-phone.md). The rest of the page is in modules-page.md; the check is area
`phone` (`ui-phone.mjs`) in [modules-harness-ui.md](modules-harness-ui.md). Touch on the plot is U5b-1's (below, area `touch`,
[notes-U5b-1.md](notes-U5b-1.md)); the 40 px targets and the stacked tables are U5b-2's (below,
[notes-U5b-2.md](notes-U5b-2.md)).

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
  settings), the Theory or the Analyzer · Theory tabs (U7: `KEEP` in fftSheets.ts, with `useFftSheets`; these bars and
  heads are lazy, lazy.tsx). `SheetHead` (`fft-sheet-head-<id>`): grip, title `h2`, size button
  `fft-sheet-size-<id>` (full/half), close `fft-sheet-close-<id>`; a swipe on it moves the sheet through the custom
  property `--sheet-dy` and on release asks `sheetAfterSwipe` (±48 px). `PhoneNav` (`fft-phone-nav`): three labelled
  buttons with the desktop toggles' test ids `fft-toggle-left|right|dock`, `aria-expanded`, `aria-controls`.
  `PhoneTopBar({ views, toolbar, exports, tabs, away })` (U7: the Analyzer · Theory tabs first; while Theory shows the
  rest is in a `display: contents` wrapper that is `inert` and hidden): the view menu's place `views`, `UndoRedo`, More `fft-phone-more`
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
  (U7) the Theory view under the top bar over the rest, an open sheet hidden under it, the tabs' well without padding; the old stacked layout (page scroll, `62vh` stage, sticky status) is gone.
- styles/FftPanels.module.css: `.segColumn`; below 768 px the dock's tab strip wraps (`.dockBar`).
- styles/FftPlot.module.css (R5): the legend is at least `min(100% − 20px, 280px)` wide at most (54 % as before on a
  wider plot); below 768 px a name longer than it wraps.
- styles/Fft.module.css: the floating wait (`.waitBar`) above the bottom bar and over the sheets (z 75).
- AutoChips.tsx and styles/FftAuto.module.css (X2d-2, [notes-X2d-2.md](notes-X2d-2.md)): the automatic choices' row
  gives way to one "Auto · n" chip (`fft-auto-phone`) at the plot's lower right whose menu lists every choice as the
  chips' own `fft-auto-chip-<id>`, each opening its menu; the Setup fields' Auto marks are in Data & Setup as above it.
- Words: `fft.sheet.dock`, `fft.phone.more`, `fft.phone.moreTip` in `lib/ui/i18n/fftShell.ts` and `fftShellNb.ts`;
  the sheets' size, close, handle and nav words are the plotter's `plotter.sheet.*`.

## Touch on the plot (U5b-1)

ux.md §7 after the plotter's §10 and its `useCanvasTouch.ts`; the timings and the 20° lock are the plotter's
(`lib/plotter/touch.ts`: `LONG_PRESS_MS` 500, `TOUCH_SLOP_PX` 10, `TAP_MS` 300, `DOUBLE_TAP_PX` 30, `pinchLock`,
`pinchScale`), read only.

- [usePlotTouch.ts](../../components/Fft/usePlotTouch.ts) (5.0, U5b-1; U8c-2: the first-load half): the canvas's
  handlers (PlotStage spreads them instead of usePlotView's). Mouse and pen go to usePlotView's handlers unchanged;
  touch goes to [plotTouch.ts](../../components/Fft/plotTouch.ts) (6.9, U8c-2: imported on the first touch, a wait
  `touch` "Loading the touch gestures" of lib/fft/waits.ts, shown after 150 ms; it imports nothing the first load has,
  lib/plotter/touch's four numbers come as an argument). Until it arrives the view hook has the finger as it is, and
  the hook notes the latest finger (`EarlyTouch`) for the part to adopt: a held finger's long press still counts from
  its start, a tap it ended may start a double tap. In plotTouch.ts, on touch: a second finger goes to the
  view hook's pinch; a long press (500 ms within the slop, one finger, a view with cursors, not on a cursor's line)
  drops the press's pan or box (`press.abort()`), places A through usePlotCursors' `placeAtPx` (the hover's peak snap
  at the press, one undo entry), cancels the tap (`hover.cancelTap()`), and plays the ring `fft-press-cue` once
  (`data-count` counts them; `--cue-x`, `--cue-y`; Web Animations, fade only under reduced motion; no vibration); a
  second tap within 300 ms and 30 px of a tap puts a moved callout there back, else is Fit (usePlotView `fitAt`), and
  the browser's own double click after a touch is left out. A long press on a callout (`press.kind()` 'label') keeps
  dragging it, as on a cursor's line.
  `TouchArgs`, `PlotTouchHandlers`. U8d-2b: a long press on a note opens its editor (`press.hold`, before the cursor's rule), and a second finger lets a note or callout drag the first had taken go with no entry (usePlotPointer).
- usePlotPointer.ts: two fingers use view.ts `touchView` with a `TouchLock` (the pinch's axis from the fingers' line at
  the start, the pan's axis decided once the centre leaves the slop) and show nothing until something moved, so a
  still pinch makes no zoom-history entry; one finger's pan or box is `held` until it leaves the slop (a mouse starts at
  once); `kind()` and `abort()` for the long press.
- usePlotView.ts: `press` (`kind`, `abort`). usePlotCursors.ts: `placeAtPx(which, x, y)`. usePlotHover.ts: a tap is
  shorter than the long press (500 ms); one finger dragged with nothing else dragging (the Pointer tool) moves the
  readout (`pointermove`, `data-tap` 1); `pointAt(x, y)` (the snapped point without showing it) and `cancelTap()`.
- PlotStage.tsx: the cue's element after the zoom box; styles/Fft.module.css `.pressCue` (a 44 px ring in the accent).

## Targets and tables (U5b-2)

design.md §9 and the plotter's F26 rule (P36, BL307, BL308); checked by area `phone` in every state it walks.

- styles/FftShell.module.css, phone part: every button, select, summary, link, tab, option, switch, menu item and
  `tabindex=0` in the shell (title bar, top bar, More and its menus, the plot's chips and legend, the sheets, their
  lists and dialogs, Theory, the status line, the bottom bar) at least 40 × 40 px (`min-width`/`min-height`, which win
  over the components' `height`); fields 40 px high; a check box or radio through its label (`display: flex`, 40 px);
  a link in running text (Theory's citations and DOIs: every `a[href]` but the skip, home and Simulation setup links)
  a 40 px hit area by `padding: 13px` taken back out of the line by `margin: 0 -13px`; the theme switch's well without
  its padding (the title bar's second row stays 40 px); the top bar's controls 40 px (were 36); the bottom bar 3 px
  above its buttons (40 px, were 39).
- Drawn small, hit at 40 px: the plot's chips (FftPlot.module.css: the pill is the chip's `::before`, the row 10 px
  lower so the pills stay put) and Results' "i" (Fft.module.css `.infoBtn`: the 19 px ring is its `::before`, negative
  margins keep the row's layout).
- The dock's Harmonics and Compare tables are stacked below 600 px (`.stackTable`, modules-page-panels.md), so no
  table scrolls sideways at 390 px; the Compare row's show box is a label with its swatch.
- Wider layouts unchanged: everything above is under `[data-mode='phone']` or below 600 px (the 1440×900 and NB
  1280×800 screenshots are byte for byte the same).
