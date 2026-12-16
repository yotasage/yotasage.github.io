# U2b-1: zoom and pan (the view and its gestures)

milestones.md U2b-1. The plot zooms and pans (P8 fixed); hover, Zoom to tone and to band, the legend and the
`PlotStage.tsx` split are U2b-2.

## What the page does

- **The view** is the store's `view.limits[tab]` (outside undo, D17), `{ x, y }` with null on an axis for its home
  (Fit). `sceneWithView` (scene.ts) builds the figure with them as the axes' limits (log X included); a change of view
  only builds the figure again for the new limits (the shown spectrum and its pyramid are cached), never a new
  analysis. The figure exports draw the view shown.
- **The view model** is framework-free in `lib/fft/plot/view.ts` (coordinator, 2026-12-08): limits, zoom about a point
  on linear and log axes, pan, drag, box, pinch, Fit, clamping, the zoom history and the keep rule, with unit tests
  (`view.test.ts`). It reads only `ViewLimits`, and takes the zoom and pan factors from the plotter's `wheel.ts`, so it
  can move into `lib/plotter/` when the INL & DNL analyser's same interactions are unified with it. The React side
  (`components/Fft/usePlotView.ts`) only calls it.
- **Gestures** (ux.md §4): Ctrl+wheel zooms X about the pointer (a touchpad pinch arrives as Ctrl+wheel), Shift+wheel
  pans X, Alt+wheel zooms Y (Ctrl+Shift+wheel too, the plotter's rule; Alt+Shift pans Y). A plain wheel is never
  prevented: the page or panel scrolls, and over the plot the hint "Ctrl + wheel to zoom, …" shows for 1.8 s once per
  visit of the pointer (R8). Tools in the toolbar (Pointer, the default, for hover as before; Zoom box; Pan), Space
  held over the plot pans with any tool, double click and R fit, Back and Forward (B, Shift+B) walk the zoom history,
  with Fit, Back and Forward as icon buttons beside Export (the plotter's icons). Two fingers pan and pinch (the value
  under each finger stays under it; fingers closer than 40 px along an axis only pan it); the canvas has
  `touch-action: none` as the plotter's. A view never gets narrower than two data steps (bins) or wider than 100 times
  the home span, and a tenth of it always stays over the data.
- **Drawing**: each step asks for one animation frame, which builds the scene for the new limits and draws it outside
  React; the store gets the view once the gesture ends (release, or 250 ms after the last wheel step), as one entry of
  the zoom history. A redraw of the 2^20-bin spectrum is cheap enough that moving the last frame (the plotter's way)
  was not needed: B-PAN p95 1.5 ms of main-thread work a frame with every one of the 120 frames drawn.

## Decision: the view's persistence rule

The view is autosaved with the session (`ys.fft.session.v1`) and restored on reload. For a new analysis (another fs,
N, window, unit, log X, dataset) each axis of the stored view is **kept when it still makes sense** for the new
figure, else that axis shows its home: it must be finite and increasing (positive on log X), at least two data steps
wide on X, at most 100 times the home span, and overlap the home range by at least 5 % of its span (`keepAxis`, half
the 10 % the gestures keep). The store is not rewritten: the view the visitor chose stays stored, so going back to
the old N shows it again; Fit or any gesture replaces it.

## Checks

- `npm run verify` passes (925 tests; `view.test.ts`: the wheel rule, zoom about the pointer on linear and log X,
  pan, drag, box, pinch, clamping, Fit, the history, the keep rule and `sceneWithView` with N changed).
- `scripts/harness/fft`: `npm run check` 434 PASS, 0 FAIL, 1 XFAIL (E2). `npm run ui` whole: 159 PASS, 0 FAIL, 11
  XFAIL (146 and 12 before): the new area `zoom` (12 checks) and `today`'s P8 passes.
- `npm run perf -- --budget=B-SETTING,B-PAN,B-HOVER --runs=9`: B-PAN PASS, p95 1.5 ms (p99 2.1, 120 draws in 120
  frames; it was XFAIL with no measurement); B-HOVER p95 1.6 ms (1.3–1.6 before); B-SETTING median 138 ms, page
  share 14.2 ms. An A/B on the same machine at the same hour with the step stashed gave B-SETTING 163 ms, page share
  14.4 ms: the worker's share swung 120–236 ms between runs (the machine was busy), the page's share is unchanged.
- Shots of the 1 M-sample tone (perf fixture `perf-tone-coh-16-1M.wav`, Welch) zoomed by an X-only box to 57–420 kHz,
  Light and Dark, 1000 px wide, looked at: the tone, H2–H8 with their callouts and the floor, the view bar in the
  toolbar.

## For U2b-2

- The hover is still React state per move (skipped while a gesture runs); move it outside React with axis badges and
  peak snap on the reduced columns (P14, E28). `sceneFrame` and `pxToValue` give the mapping.
- Zoom to tone (T, ±32 bins around f₀) and Zoom to band: set the view through `usePlotView`'s `setView` path with a
  history entry (add an action to the hook), clamped by `clampAxis`.
- The tap readout on touch (P13's rest); legend drag and hide (P15); the `PlotStage.tsx` split (P49), which can take
  the painter and the view bar's wiring with it.
- U5 (phone): `touch-action: none` on the canvas means one finger does not scroll the page over the plot; decide there
  whether a phone layout needs one-finger scroll over it.
