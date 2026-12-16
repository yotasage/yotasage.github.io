# U8c-2: movable callouts, the interaction (D42)

milestones.md U8, step U8c-2 of [notes-U8c-research.md](notes-U8c-research.md) §7, after U8c-1
([notes-U8c-1.md](notes-U8c-1.md): the model, the placement, the exports). **Done.** U8c is finished; BL332 holds what
is left (the keyboard move, showing hidden callouts).

## Room first: touch's gestures on the first touch

- **components/Fft/usePlotTouch.ts** is now the first load's half (5.0 kB source): it passes mouse and pen to the view
  hook as before and, on the first touch, imports **components/Fft/plotTouch.ts** (6.9 kB, the U5b-1 code as a plain
  factory: the long press for A, the double tap, the ring). The load is a wait of lib/fft/waits.ts, kind `touch`,
  "Loading the touch gestures" / "Laster inn berøringsbevegelsene" (shown by FftWait after 150 ms, like every wait).
- **No gesture is lost while it loads:** until the part is there, every touch event goes to the view hook as it is (a
  pan, a box, a pinch, a cursor's or a callout's drag work from the first touch), and the hook notes the latest finger
  (`EarlyTouch`: where it went down, where it is, when it ended, more fingers). The part adopts it: a held finger's long
  press still counts from its start (its timer is the time left), a finger that moved past the slop gets none, and a
  quick tap it ended can be the first tap of a double tap. A double tap whose two taps both come before the part
  arrives is two taps (on a local server the part arrives in a few ms).
- **The lazy part imports nothing the first load has** (notes-U8b's lesson): the first build imported
  lib/plotter/touch from the part, and the chunk then reached into the main chunk for it (`e.i(24753)`), so the module
  left the page's hoisted module; lib/plotter/touch's four numbers now come from the shim as an argument.
- Measured from the build's script list (15 scripts, gzip 9): with the touch move and everything below, **251,327 B**
  before the touch hold of the callout press (below), **251,369 B** as committed (B-JS 251.4 of 251.5 kB): **0.13 kB
  left for U8d.** U8c-1 ended at 251.3 kB, so U8c-2's interaction fits in what the touch move gave back.

## The callouts' grip

- **lib/fft/plot/labelMarks.ts `labelGrip(host, canvas)`** (scene chunk, re-exported by scene.ts) holds everything:
  `hit(x, y)` (the topmost callout within 3 px on the shown scene; the places cached per scene; null unless the host is
  on: Spectrum or Integrated noise with the Pointer tool), `start(place, p)`, `move(x, y)` (the offset by `dragLabel`,
  clamped 4 px inside the plot; one frame per animation frame through `host.paint(record + this one)`, outside React;
  nothing under 1 px), `end(cancelled)` (one `label` action with "Move label {name}", the marker's own label, on the
  release; a cancel draws the stored places again), `reset(x, y)` (a moved callout there goes back: `at: null`,
  "Reset label {name}"), `dispose`. Escape during a drag cancels it (a window keydown listener while it runs). The
  canvas's `data-label` is `1` over a callout (a `mousemove` listener: the hand, `cursor: grab` in FftPlot.module.css)
  and `drag` while one moves (`grabbing`); `data-label-press` marks a press that began on one.
- **PlotStage** makes the grip with the scene chunk (an effect per chunk) and lends it `labelHost` (renewed every
  render: `on`, the scene, the tab, `baseView.labels`, `paint` with `ViewPainter.paint(limits, labels)`, the store's
  dispatch); `data-labels` on `fft-plot` is `labelsText(scene)` ("id|x|y|w|h|m;…", 0.1 px, m 1 when moved).
- **usePlotPointer:** the press order is cursor line → **callout** → axis strip → box. The callout branch is reached
  only with the Pointer tool and no Space (Pan, Zoom box and Space keep their drags), for mouse and pen button 0 and one
  finger: drag kind `label`, moves and the release or cancel go to the grip. **A finger holds the callout until it
  leaves the 10 px slop** (`held`, as a finger's pan): until then `dragging()` is false, so a tap on a callout is still
  the hover's readout (at phone width the callouts cover much of the plot; the first ui run without the hold failed the
  touch area's tap and pinch rows). **A second finger takes over** from a callout's drag (it goes back, `end(true)`) and
  pinches, for the same reason.
- **usePlotMarkers:** its click after a press on a callout neither pins nor selects (`data-label-press`, cleared by its
  own pointerdown, which runs before React's handler sets it).
- **Double click and tap:** `usePlotView.fitAt(x, y)`: the grip's `reset` puts a moved callout there back (one entry);
  elsewhere, and on an automatic callout, it fits. The double click's handler takes the event's point; plotTouch's
  second tap calls `fit(x, y)` = `fitAt`.
- **Long press:** plotTouch's long press returns for a press of kind `label`, as for a cursor's line or a pinch, so a
  finger held on a callout places no A (the touch area's long press "at the tone" now picks a height under no callout).
- **Show ▾ "Reset label places"** (`fft-labels-reset`, the undo word itself, no new word): slots.tsx's PlotSlot reads
  whether the document has `labels` (absent when none is moved) and passes `labelsMoved` and `onResetLabels` (one
  `labels` action, both tabs); the Show menu now closes on a button (`closeOnPick`) so the focus goes back to its
  button when the item leaves.
- **The Markers tab's ↺** (MarkersTable.tsx, lazy): on a row whose callout (`<id>`, or `pin-<id>` for a pinned marker)
  is moved on either tab, `fft-marker-label-reset-<id>`, titled "Reset label {name}"; one `labels` action with that id
  on both tabs. It reads the store itself and imports no page module.

## Words

One new word pair, the wait's: `fft.wait.touch`. The menu item and ↺ use the undo words of U8c-1
(`fft.undo.labelsReset`, `fft.undo.labelReset`).

## Checks

- `npm test`: 1102 pass, 0 fail (1096 before; 6 new in `lib/fft/plot/labelGrip.test.ts`: a drag stores one entry at the
  dragged offset with one live frame for two moves; the clamp; under 1 px, a cancel and Escape store nothing and draw
  the stored places again; a double click resets a moved callout and leaves an automatic one to Fit; the hand and
  `dispose`; `labelsText`). `npm run verify` passes.
- `scripts/harness/fft` `npm run check`: 487 PASS, 1 XFAIL (E2), 0 FAIL (unchanged).
- `npm run ui` (whole, CPU at 9 % before it): **443 PASS, 0 FAIL**, 11 NOTE (413 + 1 phone timeout before). The new area **`labels`** (scripts/harness/fft/ui-labels.mjs, 27 rows; modules-harness-ui-2.md, split
  out of modules-harness-ui.md, which had reached 40 kB). ui-markers.mjs exports `openWav`, `dockTab`, `download`,
  `pins` and `undoTitle` for it. ui-touch.mjs's long press "at the tone" picks a height under no callout.
- `npm run perf -- --budget=B-JS,B-PAN,B-HOVER,B-PHONE`: all PASS at 0 % load: B-JS 251.4 kB (15 scripts, 789 kB raw),
  B-PAN p95 1.2 ms, B-HOVER p95 1.4 ms, B-PHONE p95 5.1 ms.

## Left

- BL332: moving a callout by the keyboard, and Show ▾ "Show hidden labels" (an automatic callout the placement hides
  cannot be grabbed).
- BL329 (U8c-1): TikZ and matplotlib anchor the box a box height higher than the SVG.
- B-JS has 0.13 kB left: U8d (notes) needs room first (notes-U8c-research §5's candidates: the reducer's checks behind
  an action built in the scene chunk).
