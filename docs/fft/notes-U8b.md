# U8b: drag zoom as the plotter's (D41 = the INL & DNL analyser's D51)

milestones.md U8, step U8b of [notes-U8a.md](notes-U8a.md) §7. **Done.** No shared plotter, waveforms or DSP file
changed; the plotter's `resolveBoxZoomRect` and `wheelRule` are imported by the unit tests only.

## What was built

- **Engine.** [lib/fft/plot/drag.ts](../../lib/fft/plot/drag.ts), in the scene chunk (scene.ts re-exports it, as
  `sceneHover`; not in view.ts, which is on the first load: inside view.ts the INL's bundler split a first-load chunk):
  `axisStripAt(area, px, py, right)` (the plot area; the X strip 24 px under it; the Y strip 48 px beside it, on the
  right on Integrated noise), `dragZoomAxes(area, start, end, strips)` / `dragZoomFrom(area, from, …)` (from the area
  both axes clamped to it, from a strip that axis, a side under `BOX_MIN` 5 px dropped, null when none),
  `dragZoomView` (the box's ranges; an axis left out keeps its range object) and `boxOutView` (Alt: the view now shown
  fitted into the box, linear and log). `drag.test.ts`: equal to the plotter's `resolveBoxZoomRect` on 6000 random
  drags from the area and the X strip (rects, axes, null where both sides are under 5 px), the Y strips alone (left,
  right), the box values and the zoom out as the inverse of the zoom.
- **Wheel** (view.ts `fftWheelRule`, the owner's question 2 of notes-U8a §6): the plotter's rule over its plot,
  Ctrl zoom X, Ctrl+Shift zoom Y, Shift pan X (also with Alt), Alt pan Y; view.test.ts checks it against the plotter's
  `wheelRule` for all 16 modifier sets. The wheel hint reads "Ctrl + wheel to zoom (with Shift: Y), Shift + wheel to
  pan, Alt + wheel to pan Y" (NB the same).
- **Pointer** (usePlotPointer.ts): a right press on the area or a strip starts a box with every tool; in Pointer a mouse
  or pen left press on the area is a pending box that stays usePlotMarkers' click (neither prevented nor captured)
  until it moves `DRAG_PX` 5 px, then is captured; a left press on a strip pans that axis; the middle button pans
  (prevented, so no autoscroll), from a strip that axis; the Pan tool and Space pan that axis from a strip, both
  elsewhere. A finger never starts a Pointer box (U5b-1 unchanged). The Zoom box tool uses the same rule (a press
  outside the area and the strips counts as the area, as before). Press order: a cursor's line, an axis strip, the
  box (U8c's labels and U8d's notes go before the strips). Alt held on the release zooms out. Each box is one
  `endGesture`, so one zoom-history entry. The FFT has no chart "skip list" (the INL's): its press handlers are all
  on the canvas in this one hook, and the legend and chips are DOM over it, so they never reach it.
- **Context menu.** `onContextMenu` on the canvas prevents it over the area and the strips; a right press also holds
  the next `contextmenu` anywhere (a window capture listener, dropped 600 ms after the release), because Windows opens
  the menu on the release, possibly off the canvas. Elsewhere (the plot's title, the toolbar) the browser's menu shows.
- **Hint.** `fft-wheel-hint` holds two lines (`data-kind` wheel|drag; React renders both, the hook only toggles
  `hidden`, and there is no `key`): the drag hint "Drag zooms · right-drag anywhere · double-click fits · B goes back"
  ("Dra for å zoome · høyredra hvor som helst · dobbeltklikk tilpasser · B går tilbake") for 2 s on the first right
  or Pointer drag zoom of the page visit (not the Zoom box tool's, as the INL).
- **Keys.** V, H and Z pick Pointer, Pan and Zoom box (usePlotKeys; no clash: Ctrl+Z stays undo, the keys skip
  Ctrl/Alt/Meta and text fields); the tool buttons' tooltips and `aria-keyshortcuts` name them; ux.md §8's table.

## B-JS

Room was made first: **MarkersTab.tsx** keeps only the re-bin note on the first load, and the tab's table is
**MarkersTable.tsx**, `next/dynamic` in lazy.tsx ("Loading…" after 150 ms), fetched when the page is idle
(`preloadMarkersTable`), so the tab does not normally wait. A first version imported `gridOf`, `markerName`,
`pageMarks` and `marksOn` in MarkersTable: the first load went **up** 0.3 kB (250.9 kB) though 2.4 kB raw went out,
because modules shared with a lazy chunk leave the page's scope-hoisted module (the main chunk is one 148 kB module)
and lose its compression. Passing them as props from MarkersTab fixed it. Measured from the script list
(15 scripts, as before):

| | gzip | raw |
|---|---|---|
| f74b4521 (before) | 250.63 kB | 787.0 kB |
| MarkersTable lazy, page modules imported | 250.93 kB | 784.6 kB |
| U8b as committed | **249.94 kB** | 784.4 kB |

So 1.56 kB of the 251.5 kB budget is left for U8c and U8d; usePlotTouch on the first touch (0.8 kB, U5c §3) was not
needed and stays a candidate. **For U8c/U8d:** a lazy part must not import page modules (hooks under
components/Fft/ that the first load also imports); pass what it needs as props.

## Checks

- Root `npm test` 1065 pass (1060 before: drag.test.ts 4, view.test.ts 1 more); `npm run verify` passes.
- `npm run check` 474 PASS, 0 FAIL, 1 XFAIL (E2), as before.
- `npm run ui`: area `zoom` 26 checks (was 12; ui-dragzoom.mjs adds 14 and the Alt row became the Ctrl+Shift and Alt
  row); the whole run 410 PASS, 0 FAIL (396 before), 11 NOTE.
- `npm run perf -- --budget=B-JS,B-PAN,B-HOVER,B-PHONE`: all PASS, B-JS 249.9 kB (15 scripts), B-PAN p95 1.5 ms,
  B-HOVER p95 1.9 ms, B-PHONE p95 9.1 ms. A first run under 90–100 % load from other sessions gave B-HOVER 4.5 ms and
  B-PHONE 50.5 ms (OVER); run again alone with the load at 26 % they passed as above.

## Left

- Middle-button autoscroll is checked by the press being prevented (headless Edge shows no autoscroll).
- BL413 (INL) folds the two drag.ts files into one later; the FFT's takes an `Area` and the INL's panels.
