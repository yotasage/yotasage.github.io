# Plotter step F1: notes (two leftovers fixed, 2026-12-07)

Two known problems left by N7b and N5 (notes-N7.md "Kept small", notes-N5.md "Left"). Module maps:
[modules-page-spec.md](modules-page-spec.md) and [modules-page-eye.md](modules-page-eye.md), "F1".

## 1. Spectrogram mode no longer leaves the time plot in log scale

- **Decision:** the frequency axis has a scale of its own, `figure.spectrogram.freqScale` (`'linear' | 'log'`, absent:
  linear). `yLeftScale` is only ever the time plot's, so "Back to the time plot" (or any other way out) shows the time
  plot as it was, and Spectrogram mode shows its own scale again when it comes back (ux.md §1, no forced modes). A log
  time plot does not make the spectrogram log either.
- `lib/plotter/specScale.ts`: `specFreqLog`, `yLeftLogShown`, `yLeftScalePatch` (the Y axis's log switches act on the
  axis shown: the dock's and Inspector's Frequency axis, the toolbar's and phone menu's Log Y, the axis popover),
  `crossesSpectrogram`, `withSpectrogramMode`. layout.ts reads `freqScale` in Spectrogram mode; parity.ts likewise.
- Entering or leaving the mode (session.ts `applyChange`, so every way: toolbar, phone, palette, the Back chip) also
  drops the left Y zoom, in the same undo entry: a volt zoom on the frequency axis (or a frequency zoom on the time
  plot) was the same problem in another field. Entering writes `freqScale` down (`'linear'` when unset).
- **Old saves:** a figure saved before F1 in Spectrogram mode with `yLeftScale: 'log'` and no `freqScale` opens with
  `freqScale: 'log'` and a linear time plot (validateFigure.ts; no repair counted). Because entering the mode always
  writes `freqScale`, a figure saved after F1 is never read that way (a log time plot under a linear spectrogram stays
  so). Undo is one entry per change, as before.

## 2. Eye lanes on their own axes, a legend per lane

- **Decision:** the figure's X values (zoom, A/B and V cursors, markers, spans) stay in the first lane's units, as N5's
  zoom already was; each lane shows them at the same share of its own range. `SubplotRect.xPer` (eyeLanes.ts, in
  snapshots) is a lane's X per figure X; layoutMap.ts `figureXToPx` / `pxToFigureX` / `laneValueX` replaced every
  `layout.xDomain` mapping in the pointer, wheel, cursor, marker, annotation, packet and overlay code and the scene's
  overlay (identity outside eye lanes: `xPer` is set only there).
- Readouts: the hover X badge shows the lane's own time under that lane (render/badges.ts); the Y badge was already the
  lane's. The core's hover takes the lane under both px and py (side by side lanes share rows).
- Cursors: a V cursor is drawn and hit in every lane at its share (engine.ts, displayOverlay.ts, cursors.ts); an H
  cursor placed or dragged in a lane stays in it with that lane's values (`findNearestAnalogSubplotAtY(py, layout, px)`;
  before, a drag in lane 2 moved it to lane 1).
- Y zoom and pan: each lane takes `subplotConfigs[k].yLeftLim` (lane 1 also the figure's `yLeftLim`), which the wheel,
  drag pan and box zoom already wrote; before, eyeLanes.ts read only the figure's on lane 1.
- **Legend: one per lane**, in its own lane, naming its trace (`eyeLegendLanes`, `computeLegendBox(…, only)`,
  `SceneFigure.laneLegends`), on the canvas, SVG/PDF/PNG, TikZ and matplotlib; each lane's mask badge keeps clear of
  its own lane's legend. Position and offset are the figure's (one setting); dragging the first lane's legend moves
  all; the others are not drag targets (kept simple).

## 3. usePlotHost.ts split

40 946 B (14 B under the budget) → 36 880 B: its types went to `components/Plotter/hostTypes.ts` (re-exported, so no
importer changed) and `window.__plotter` with its `Window` declaration to `hostHarness.ts` (`exposeHarness`). The only
code F1 added there is `domains().xs` (each eye lane's X range, for the harness).

## Checks

- Unit tests: `lib/plotter/specScale.test.ts` (4: own scale, old saves, zoom dropped in one undo entry, `freqScale`
  written on entering) and `lib/plotter/eyeLaneAxes.test.ts` (4: X share and inverse, per-lane Y zoom, hover badge and
  cursor hit in lane b, a legend per lane). `npm test` 753 pass; `npm run typecheck`; `npm run check:repo` (9 checks).
- Harness `ui-f1.mjs` (areas `specscale`, `eyelanes`): see the file's header. `UI_ONLY=specscale,eyelanes,spec,specnb,multi,multinb,eyeui,eyeuinb,readouts,legend` 63 PASS 0 FAIL; full `npm run ui` 619 PASS, 0 FAIL (639 checks, 1170 s; no earlier expectation changed).
