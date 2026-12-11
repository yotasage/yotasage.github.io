# U5b-1: touch gestures on the plot

milestones.md U5b-1 (ux.md §7 after the plotter's ux.md §10 and D30; P13). Done when: each gesture is checked in the
harness with touch events at 390×844 and B-PHONE passes on a pan.

## What the page does

- **Two fingers** (lib/fft/plot/view.ts `touchView`, `touchLockAt`, `touchLockNow`; usePlotPointer): a pinch zooms by
  the fingers' distance now over at the start (the plotter's `pinchScale`, fingers under 24 px apart only pan) about
  their centre, on the axis their line lies within 20° of at the start (the plotter's `pinchLock`, `AXIS_LOCK_DEG`), on
  both outside the two cones. The centre's move pans: once it has left the 10 px slop its path decides the axis the same
  way (within 20° of horizontal X only, of vertical Y only, else both) and keeps it for the gesture; before that it pans
  nothing, so a pinch whose centre wobbles leaves the other axis exactly as it was (the same limits object, not a
  rounded copy). Nothing is shown until something moves, so two still fingers make no zoom-history entry; a gesture
  that moved is one entry when the fingers lift, as before. Log axes zoom and pan in decades; every result is clamped
  as every view (`clampAxis`). The plotter's own way was read, not changed: `lib/plotter/touch.ts` gives the numbers and
  `pinchLock`/`pinchScale`; the FFT keeps its own axis maths (view.ts's `tf`/`itf`).
- **One finger** is the active tool (usePlotTouch → usePlotView's handlers): the Pointer tool (the default) shows the
  readout where it taps and, new, moves it with the finger when dragged (usePlotHover's `pointermove` while nothing else
  drags), so one finger never pans by accident (the plotter's R7; the brief said "pan by default, as the plotter", but
  the plotter's default is Cursor, which never pans, and the FFT's default stays Pointer). Pan pans and Zoom box draws
  its box once the finger leaves the 10 px slop (`held` in usePlotPointer; a mouse starts at once). A finger on a
  cursor's line drags the line (U3b's grip, unchanged).
- **Long press** (usePlotTouch, 500 ms within the slop, one finger, on a view with cursors): drops the press's pan or
  box before it moved (`press.abort()`), places A through usePlotCursors' new `placeAtPx` with the hover's peak snap at
  the press (`hover.pointAt`, as C at the pointer), one undo entry ("Cursor A: — → 21.399 MHz"), cancels the tap
  (`hover.cancelTap()`, and the tap is now shorter than the long press: 500 ms, was 600), and plays a 44 px ring in the
  accent once where it was recognised (`fft-press-cue`, Web Animations 450 ms, fade only under reduced motion, no
  vibration). A press on a cursor's line keeps dragging that line; on Time, Harmonics or Window nothing happens.
- **Double tap** (the second tap within 300 ms and 30 px of a tap, the plotter's numbers): Fit, one zoom-history entry;
  the browser's own double click after touches is left out, the mouse's double click still fits.
- **The readout as badges**: the tap readout of U2b-2 already drew the hover's two axis badges; checked now to equal the
  mouse hover's at the same point (text, place, colour) with the same status-line readout. Nothing differed from ux.md §7.
- **Gesture conflicts**: the canvas and the legend keep `touch-action: none`, so the page neither scrolls nor zooms
  under the plot (checked: window and inner scroll and `visualViewport.scale` unchanged after every gesture). The sheets'
  handle swipe (U5a's `SheetHead`, `touch-action: none` there too) is checked with real touches.

## Checks

- `ui` area `touch` (new, `ui-touch.mjs`, 14 rows, 390×844 with `isMobile`, `hasTouch`, DPR 3 and real CDP touches, the
  plotter's method; ui-lib's `openArea` takes `device` context options): pinch 10° off horizontal (X 0.4000 of the span,
  about the fingers, Y the same limits), 15° off vertical (Y only), 35° (both 0.4000), each with Back giving the view
  before it and then disabled; pans 12° off horizontal (X by 80.00 px, Y kept), 12° off vertical (Y by 80.00 px), 45°
  (both by 60.00 px; Back); double tap Fit with Back giving the zoom back; the tap's badges and readout equal the
  mouse's (bin 1753, the tone); one finger with Pointer moves the readout (bin 1753 → 2913) with no new view drawn; no
  page scroll or zoom; long press at the tone: A = 1753, the ring once, no readout, view kept; A's frequency, level,
  ASD and NSD in the dock sheet's Cursors tab equal the worker's (`window.__fft.cursors`); one undo entry named for A
  (Undo, Redo); with Pan a long press places A without panning and one finger pans −60.00 px (one entry); Data &
  Setup's handle swipe half → full → half → closed.
- view.test.ts: the pinch locks at 15° from each axis and at 45°, the pan locks, nothing inside the slop, the decided
  lock kept, close fingers only pan, log X in decades (replaces the old `pinchView` test; `pinchView` and `PINCH_MIN`
  are gone).
- The existing pinch row of area `zoom` (fingers along X at 1440 px: the frequencies under the fingers stay under them)
  passes unchanged under the new model.

## Numbers

- `npm run typecheck`, `npm test` (988 pass), `npm run check:repo` pass; `npm run build:export` passes (68 routes).
- Harness `npm run check`: 458 PASS, 0 FAIL, 1 XFAIL (E2).
- Harness `npm run ui`, whole: 244 PASS (230 before, 14 new in area `touch`), 0 FAIL, 0 XFAIL.
- `npm run perf` (5 runs): **B-PHONE** now a two-finger pan at 390 px and 4× CPU (`driveTouchPan`, 120 frames, every one
  drawn): median p95 5.3 ms of main-thread work a frame (p95 over the runs 7.9 ms), budget 16 ms; B-SETTING median
  206 ms (worker 193, page 13.1 ms); B-HOVER median 1.3 ms; B-PAN median 1.3 ms (p99 1.7 ms), unchanged.
- The unit test "every analysis job on 10M samples yields within 10 ms …" and the plotter's spectrogram test failed once
  each in one `npm test` run while the machine was busy and passed on the runs before and after (timing, not touched by
  this step).

## For U5b-2

- The touch area opens More for Fit, Back and the tools (`viewButton`); when U5b-2 grows the targets to 40 px, keep the
  test ids. The ring `fft-press-cue` is `pointer-events: none` and no target.
- `ui-touch.mjs`'s `toucher(page, context)` (start, move, end, `gesture(from, to, n)`, `tap(p, hold)`) is the helper to
  reuse for touch checks in U5b-2.
- docs/fft/modules-page.md is over 40 kB (40.5 kB before this step, 40.7 now): U5b-1's page notes went into
  modules-page-phone.md; the file should be split before it grows again.
