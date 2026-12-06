# Plotter U5: notes

## U5a: the phone layout below 768 px (design.md §9, F26)

Run: Claude (Opus), on the workstation (Windows 11, AMD Ryzen 9 7950X, Edge 158 headless and Playwright's WebKit for
the harness), branch `plotter`, 2026-12-06. U5 is split: U5a (this, the page's layout below 768 px) and U5b (touch
gestures of ux.md §10 and B-PHONE).

### The layout

From top to bottom at 390×844 (mobile emulation: touch, `isMobile`, DPR 3):

| Row | Height | What |
|---|---|---|
| Title bar | 95 px | two rows: home, "Plotter", theme (3), EN/NB; then the workspace tabs, the site palette and settings |
| Top bar (`PhoneTopBar.tsx`) | 49 px | Open, the plot type (menu with its name), Fit, A/B cursors, More |
| Plot | the rest | the canvas stage with the chips and the 28 px minimap |
| Status line | 24 px | one line: the undo status, else ΔX and ΔY with A and B on, else the tool hint |
| Bottom bar (`PhoneNav`) | 48 px | Data, Inspector, Analysis: labelled buttons that open the sheets |

- **The plot's share:** the canvas 380×583 px = **69.1 %** of the height at 390×844, 350×479 = **64.7 %** at 360×740
  (S0: 195 of 437 px on the first screen; U1b's stacked page: 356×437). Below 640 px the canvas viewport had a fixed
  `52vh` from before U1b; it now flexes like the wider layouts.
- **The More panel** (a `kind="dialog"` ToolbarMenu, two columns of 40 px labelled buttons in the desktop toolbar's
  groups) holds every desktop toolbar action not in the top bar: 32 test ids, each once, the same ids as the desktop
  toolbar's (which is not rendered at this width), so the rest of the harness and the shots find them. Toggles keep
  the panel open so their new state shows; actions close it. Snap is three buttons there (`plotter-snap-<mode>`)
  instead of the desktop's menu; the view bookmarks are the desktop's popover content as a section.
- **Sheets** (`PhoneSheet.tsx`): the shell's own panes (`.left`, `.right`, `.dock`) become fixed bottom sheets above
  the bottom bar when open (`data-sheet` on the shell), so no panel mounts again when the width crosses 768 px. Half
  is `55dvh`, full the window less the bottom bar. One at a time (a newly opened one closes the other, before paint).
  The head: a grip, the title (focused on opening), a size button and a close button; a swipe on the head moves the
  sheet with the finger and on release `sheetAfterSwipe` (`lib/plotter/shellLayout.ts`, unit-tested) makes it full
  (up ≥ 48 px), half or closed (down ≥ 48 px; closed from full past 60 % of its height); a shorter travel changes
  nothing. Escape closes the sheet unless a list or menu inside took the key; the focus goes back to what opened it.
  Not modal: the plot above a half sheet stays usable, so an Inspector edit shows at once.
- **Selection:** a trace or an item picked in Data & Layers opens the Inspector sheet (on "Trace · …"). A selection
  on the canvas does not open the sheet over the plot (it does above 768 px): the floating bar gets a Settings button
  (`plotter-float-inspector`, only at phone width, so the desktop bar and `onehome` are unchanged) and the bottom
  bar's Inspector button is outlined in the accent while something is selected. The bar's colour swatch still opens
  the Inspector on the colour list.
- **Touch targets (F26):** below 768 px one rule in `PlotterShell.module.css` gives every button, link, field, tab,
  option and menu item in the shell (title bar, bars, sheets, menus, popovers, dialogs) a minimum of 40×40 px, and a
  check box or radio its label's row. `min-width`/`min-height` win over the components' fixed `height`, so no
  component's CSS changed. Measured by `ui-phone.mjs` in every state below: **no control under 40×40 px, no
  exceptions**. The measurement chips are 40 px tall at this width (still readable), so the floating bar keeps 44 px
  free above the plot's bottom there (`CHIP_ROW_PHONE_PX`; 30 px above 768 px as in U4b).
- **No hover-only controls:** every button in the bars has its name as text (bottom bar, More panel, sheet titles)
  or is one of the five top-bar icons whose actions are also named in the More panel's sections' order; tooltips are
  not needed for anything.
- **768–1023 and up:** unchanged (U1b's overlays; `ui-shell` at 900, 1024, 1100, 1280, 1440 px). Crossing into the
  phone width closes every panel; the dock's open state is not stored from the phone layout.

### Measurements

| Check | Result |
|---|---|
| Plot share 390×844 / 360×740 | 69.1 % / 64.7 % (≥ 60 %) |
| Controls under 40×40 px (bars, type menu, More, each sheet at full height with each tab, Inspector on a trace, floating bar; EN and NB; 390 and 360 px) | none |
| B-JS | 248.8 kB gzip (U4b 246.8; +2.0 kB: PhoneSheet in the first load; PhoneTopBar is lazy) |
| B-START / B-PAN / B-HOVER / B-LONG | 563 ms / p95 2.3 ms / p95 1.4 ms / no long task: all PASS |

### Harness

- `ui-phone.mjs`: areas `phone` and `phonenb` (modules-harness.md). `openArea(…, { mobile: true })` in `ui-lib.mjs`.
- Moved 390 px checks: `ui-shell` (the plot first, Data & Layers as a sheet), `ui-toolbar` (the top bar fits, More
  holds the grid switch), `ui-status` (one 24 px row; the bottom bar opens the dock). `shots.mjs`: `jsClick` opens the
  More panel when an action is not on the bar, and the data and analysis states open their sheets at 390 px.

### Runs

- `npm run ui` (Edge, worker host): 273 PASS, 0 FAIL, 1 XFAIL (F44, open), 9 NOTE. `PLOTTER_BROWSER=webkit` with
  `UI_ONLY=phone,phonenb,status,toolbar,shell`: 60 PASS, 0 FAIL. WebKit does not focus a pressed button, so a closed
  sheet gives the focus to its bottom-bar button when nothing else had it (the first WebKit run failed there).
- Harness `npm run check`: 159 PASS, 0 FAIL. The site's `npm run verify`: passes (431 unit tests).
- `npm run shots U5a`: every state at 390, 1024 and 1440 in three themes; looked at 390 light and dark (the example,
  and the Inspector sheet on a trace). The bottom bar's open sheet button was dim in Dark (accent ink on the accent
  wash): now the ink colour with an accent border.

### Hooks for U5b (touch gestures, ux.md §10)

- The canvas (`.canvasWrap`) already has `touch-action: none`; gestures go through `usePlotCanvasPointer.ts`. The
  default tool is Cursors (D30), so one finger never pans; U5b adds two-finger pan and pinch (axis-locked when the
  fingers line up with an axis), long press for a vertical cursor (with `navigator.vibrate` where it exists) and
  double tap for Fit.
- "Tap on an item: select; the Inspector sheet offers its settings" is done here (floating bar and bottom bar).
- `ui.phoneRef` tells handlers outside React's render that the phone layout is on; the shell's `data-mode="phone"`
  and `data-sheet` are there for CSS and the harness.
- The sheet swipe is pointer events on the head only (`touch-action: none` there); the sheets' bodies scroll natively.
- B-PHONE needs the mobile emulation of `openArea(…, { mobile: true })` and the CDP touch helper of `ui-phone.mjs`
  (`touchSwipe`), which U5b can grow into pinch and two-finger pan (two `touchPoints`).
- `docs/plotter/plan.md` is at 40.7 kB of the 40 KiB budget: the next step that adds to it should split it first.

## U5b: touch on the plot (ux.md §10, D30)

Run: Claude (Opus), same workstation and browsers, branch `plotter`, 2026-12-06.

### What a finger does

| Gesture | Action | Where |
|---|---|---|
| One finger | The active tool (usePlotCanvasPointer.ts as for a mouse); the default tool is Cursor, so it never pans; a cursor line is hit within 20 px (a mouse 9) | `useCanvasTouch.ts` hands it on |
| Two fingers | Pan and pinch from the domains at the gesture's start: the value under the fingers' first centre stays under their centre, the span ÷ the finger-distance ratio; fingers within 20° of horizontal zoom X only, of vertical Y only (the pan stays free); an axis joins once it pans 2 px or zooms 1 %, so an X pinch sets no Y limits; Y is the left axis of the lane under the centre | `drag.view` (the mouse pan's path: the last frame is moved until the core's frame arrives); one view entry when a finger lifts |
| Long press | 500 ms within 10 px: a vertical cursor there (`createCursorAtPointer`, selected), `navigator.vibrate(20)` where it exists; not on a cursor line (that finger is dragging it) | the press ends first (`cancelPress`) |
| Double tap | A second tap within 300 ms and 30 px: the double-click handler at once (Fit with U4b's animation, or an axis's popover; the browser's own `dblclick` after touches is ignored) | |
| Tap on an item | Selects it; the Inspector is offered (U5a's floating-bar button and outlined bottom-bar button) | |

A second finger ends the first finger's press: its drag goes back to where it began and a pending trace hit starts
nothing. Mouse and pen events go to the old handlers unchanged. The old X-only `onTouch*` pinch of the stage (a core
frame per move through `nudge`) is gone. `touch-action: none` stays on the canvas area only (U5a), so the pointer
events come without the browser's delays and the sheets and the page scroll as before.

### Measurements

| Check | Result |
|---|---|
| B-PHONE (two-finger pan, now pointer events of type touch moved in each rAF; Playwright's Pixel 7, 412×839, DPR 2.625 with the canvas at DPR 2; `Emulation.setCPUThrottlingRate` 4 for the pan, as in notes-S1.md) | work p95 11.4 ms (runs 11.2 / 13.9 / 11.4), p50 8.5 ms; the core 0.7 ms a frame: PASS |
| B-JS | 250.2 kB gzip (U5a 248.8; +1.4 kB: useCanvasTouch and touch.ts in the first load) |
| B-START / B-PAN / B-HOVER / B-LONG | 545 ms / p95 2.2 ms / p95 1.4 ms / no long task: all PASS |
| A 12-move pinch in Edge (worker host) | 11 core frames: at most one per move, the moved frame between them |

B-PHONE could not run since U5a (the Data tab is in a sheet at phone width): `openFiles` in ui-lib.mjs now opens
the Data & Layers sheet from the bottom bar when the tab is hidden and closes it after the file is open.

### Runs

- `UI_ONLY=touch` (Edge, worker): 17 PASS, 3 NOTE. `npm run ui` (Edge, worker host): 286 PASS, 0 FAIL, 1 XFAIL (F44,
  open), 11 NOTE; the mouse areas (pan, zoom, undo, keys) unchanged. `PLOTTER_BROWSER=webkit` with
  `UI_ONLY=phone,phonenb,touch,status,toolbar,shell`: 72 PASS, 0 FAIL, 1 SKIP (core frame times on the local host).
- Harness `npm run check`: 159 PASS, 0 FAIL. The site's `npm run verify`: passes (437 unit tests).

### Left

- design.md §7's SPIKE U5 (canvas DPR 3 on phones whose DPR is 3 if B-PHONE holds) was not tried: the cap stays 2.
  B-PHONE has 4.6 ms of room at DPR 2; a DPR 3 canvas has 2.25× the pixels to move per frame.
- WebKit gets no multi-touch from Playwright: `ui-touch` there scripts pointer events of type touch on the canvas
  (the same handlers), so real iOS touch input is checked only by the owner's phone.
