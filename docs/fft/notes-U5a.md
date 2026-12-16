# Notes from step U5a: the phone layout (P34, R5)

Step U5a of [milestones.md](milestones.md) ("U5: Phone layout and touch"), design.md §5 after the plotter's §9. Done
when: the plot takes ≥ 60 % of 390×844 on arrival, every control of the inventory is reachable at 390×844, and nothing
scrolls sideways. Touch gestures, the 40 px targets, B-PHONE and the Compare tab's Checks in words are U5b's.

## 1. What was done

- **The plot first.** Below 768 px (the plotter's breakpoint, `shellModeFor`) the page no longer stacks and scrolls: the
  shell is one screen of a two-row title bar (61 px: home, name and dataset; then Theory, theme, EN/NB, palette,
  settings), the top bar (44 px), the plot filling the rest, the status line and a bottom bar (48 px). At 390×844 the
  plot takes **79.0 %** of the screen on arrival (667 of 844 px, the full width; before: 62 vh starting 309 px down
  under a toolbar of 212 px, and P34's 2065 px before U1c-3b). The site footer stays under the shell, as on every width.
- **The top bar** (FftPhone.tsx `PhoneTopBar`): the plot view menu (`fft-view-menu`, a ToolbarMenu named by the view
  shown; PlotToolbar sends its tablist there through a portal when the shell gives it the `views` place), Undo, Redo and
  More (`fft-phone-more`). More's panel (`fft-phone-more-panel`) holds the rest of the toolbar as it is on a wide screen:
  the view's choices (Y unit, scale, X axis, plot style, Show ▾; Windowed on Time; Shape | Response and Compare with on
  Window), the view bar (Pointer, Zoom box, Pan, Fit, Zoom to tone and band, Back, Forward) and Export ▾. The panel is
  `hidden` while closed, not unmounted, so the plot's portals stay put and opening it renders nothing in the plot. Its
  menus open in place (`position: static`) so the panel only scrolls down. It closes on Escape (the inner menu first),
  a press outside, and a press on a button that acts (a tool, Fit, Shape, an export) so the plot shows the change; lists,
  Show and Export keep it open.
- **Sheets.** Data & Setup, Results and the dock are the shell's own panes styled as bottom sheets (fixed, 55 dvh or full
  height, one at a time), opened from the bottom bar (`fft-toggle-left|right|dock`, the desktop toggles' test ids, which
  are not rendered at this width). They sit above the status line, so the hover readout, the wait and the saved state
  stay in sight and usable while a sheet is open. Opening one moves the focus to its title; Escape, a press outside it
  (on the plot, the title bar, the top bar), its × and its bottom-bar button close it with the focus back on the button
  that opened it; the head's handle grows or shrinks it with a swipe (`sheetAfterSwipe` of the plotter) and its button
  toggles full height. A press inside a dialog (Coherent setup, the site's palette and settings) or the Theory panel
  does not close the sheet under it. The dock's sheet is "Details" (the bottom bar has room for one word); its six tabs
  wrap into two rows. Its content mounts when it is opened (`dock.shown` is the dock's open state; U1c-3b's stacked dock
  counted as always shown). Choosing the Window view opens the dock at Window figures, as on a wide screen.
- **What opens a sheet on its own** keeps doing so: a measurement chip opens Results at its row, the f₀ row's coherence
  line opens Data & Setup at Record (closing Results), the Cursors chip opens the dock at Cursors.
- **R5, the Shape legend at phone width.** The legend was at most 54 % of the plot (211 px at 390), so "4-term
  Blackman–Harris (compare)" was cut with an ellipsis. It may now take `min(100% − 20px, 280px)` on a narrow plot (54 % as
  before on a wide one) and, below 768 px, a longer name wraps instead of being cut; with Flat-Top compared with
  4-term Blackman–Harris it is 280 px wide inside the plot with every name whole, in English and Norwegian. It still
  covers the windows' peak at the top right; it can be dragged.
- **Wide layouts unchanged.** At 1280×800 in Norwegian the page is identical to the pixel before and after (the NB
  toolbar's one row holds); at 1440×900 the only difference is a few anti-aliased pixels in a number field (the caret).
  The phone parts are rendered only below 768 px; above it the toolbar row, the toggles and the status line's dock tabs
  are as before.
- The floating wait sits above the bottom bar and over the sheets (z 75).

## 2. What stays, and why

- **Wide tables scroll inside their own box** in the dock's sheet: the Harmonics table (409 px in 374) and the Compare
  table (898 px); the sheet, its body, More and the page never scroll sideways. Stacked rows for them as for the Figures of
  Merit table (P35, A4b) is BL308.
- **The plotter's PhoneSheet.tsx and PhoneTopBar.tsx are not imported:** they name the plotter's pane ids
  (`plotter-left-pane`…), words (`plotter.sheet.data`, "Inspector", "Analysis") and test ids, and the FFT's top bar
  holds other things. FftPhone.tsx is a small copy on the plotter's `sheetAfterSwipe` and `plotter.sheet.*` words (size,
  close, handle, nav). Making the plotter's sheet hook take its pane ids would be a plotter change (not this step's).
- The sheet's swipe writes `--sheet-dy` with `style.setProperty`, which group `style` allows; the sheet has no transform
  when it is not dragged (a transform would hold PlSelect's fixed lists inside it).
- PlSelect closes its list on any scroll outside it: in a sheet a list opened right after its button was scrolled into
  view (by a script, not a finger) closes at once. The harness scrolls first and waits (`openSheet` waits 250 ms).

## 3. Checks

- **New area `phone`** in `npm run ui` (`scripts/harness/fft/ui-phone.mjs`, 11 checks, 2 notes): arrival (the plot's
  share, all on the first screen; the bars; no sheet; nothing wider than 390 px), each sheet (over the plot and above the
  status line with the line still hit, the focus on its title, no sideways scroll with every section and Paste data open
  and at each dock tab, the four ways to close with the focus back, full height and back), one sheet at a time, More and
  its menus and the view menu (within the screen, Escape, a tap outside, a view chosen), the Shape legend (R5), back at
  1440 px the desktop toolbar; then on a first visit every control of the 1440×900 inventory (`deskInventory`, area
  `onehome`'s walk, 160 controls) reached through the top bar, More, the view menu, each view with More and Export, the
  sheets (each section, Paste data, the settings that ask for fields and Results with the checks they raise, each dock
  tab) and Theory, and no sideways scroll in any of the 42 states walked. The deepest route is one tap after opening its
  sheet or menu (a closed section's header, More's Show or Export, a view in the view menu), so every control is at most
  two taps from it.
- The phone checks of `window`, `coherent`, `dock` and `compare` reach their controls through the sheets, the view menu
  and More now (same criteria); `shots.mjs` sets fields in the Data & Setup sheet at 390 px and closes it before the shot.
- `npm run typecheck`, `npm test` (986 pass, 0 fail), `npm run check:repo` and `npm run build:export` pass.
- `npm run check` (harness): 458 PASS, 0 FAIL, 1 XFAIL (E2).
- `npm run ui` whole: 230 PASS, 0 FAIL, 0 XFAIL (219 and area `phone`'s 11).
- `npm run perf`: B-SETTING median 211 ms, p95 215 ms (page 11.5–12.8 ms; U4c-2: 206 ms); B-HOVER p95 1.4–1.6 ms.
- `npm run shots -- --step=U5a`: 130 of 130 (the 390 px column is the phone layout now).

## 4. Looks

Screenshots at 390×844 (arrival, More open, the view menu, each sheet, the Window view with its legend in English and
Norwegian), 1440×900 and 1280×800 in Norwegian, looked at: the plot fills the screen between the bars; More's panel
drops over the top of the plot in two rows of choices and one of tools and Export; the sheets cover the lower 55 % with
the plot's top and the status line in sight; Data & Setup's starters, Results' rows and the dock's tables read as on a
wide screen. Programmatic focus on a sheet's title shows its focus ring when the sheet was opened by a script (as the
plotter's).

## 5. For U5b

- **Targets under 40 px at 390×844** (buttons, links, fields, tabs and lists in the shell): all 21 on arrival (the title
  bar's 24–28 px buttons and skip link, the top bar's 36 px controls, the bottom bar's buttons about 38 px tall, the
  plot's chips and legend entries at 22 px), all 35 with More open, 74 of 76 in Data & Setup, 42 of 44 in Results, 27 of
  29 in the dock's sheet (only the sheets' 40 px size and close buttons pass). The plotter's U5b rule (every control in
  the shell, menus and popovers at 40 px below 768 px, check boxes through their label) is the model; the top bar's
  36 px and the 48 px bottom bar are set in FftShell.module.css's phone part to grow with it.
- **Gestures:** none added. The plot keeps U2b's touch (pinch and two-finger pan, the tap readout of U2b-2); the long
  press for cursor A, double tap Fit, the 20° axis lock and the readout as badges are U5b's. The sheet's handle swipe is
  in (pointer events, `sheetAfterSwipe`) but unchecked by the harness; B-PHONE in `perf.mjs` (the hover at 390 px, 4× CPU)
  runs on the phone layout unchanged: one run gave p95 5.7 ms (its file opens through the hidden input and its fields
  already hold DFT and N, so it types nothing; a field it must type would be in the Data & Setup sheet).
- With a sheet open the plot's top 45 % stays visible and live; a tap on it closes the sheet (and is also a tap on the
  plot). The More panel covers the plot's top while open.
- BL308: the dock's wide tables (Harmonics 409 px, Compare 898 px) scroll inside their box at 390 px.
