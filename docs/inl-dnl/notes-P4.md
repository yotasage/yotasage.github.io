# Notes from step P4: Drag zoom

Step P4 of [milestones-4.md](milestones-4.md) (D51 in [decisions-2.md](decisions-2.md), R20; the plotter's gesture and
this tool's view layer in [notes-P0.md](notes-P0.md) §3). The files are in [modules-page-view.md](modules-page-view.md)
and [modules-charts.md](modules-charts.md); the checks are `lib/inl/plot/dragZoom.test.ts` and area `plotview` of
`npm run ui` (ui-dragzoom.mjs, [modules-harness-ui.md](modules-harness-ui.md)).

## What changed

- **Engine.** lib/inl/plot/drag.ts (beside view.ts, not in it: view.ts growing made the bundler split a first-load
  chunk, 116.6 kB against 115.9 kB) has `dragFrom` (a press in a panel's plot, on its x-axis strip, 44 px under it, or on its y-axis
  strip beside it) and `dragZoomAxes(panels, start, end, { xOnly })`: from the plot both axes clamped to the panel,
  from the x strip x only, from the y strip y only, across panels stacked with the start's (sharing its x range) x only,
  a side under `BOX_MIN_PX` dropped, null when nothing is left. The box it returns is the band drawn and the box
  `boxZoom` applies with `axes`. `DRAG_PX` 5 is the click threshold. The unit test compares it with the plotter's
  `resolveBoxZoomRect` (imported in the test only) on 6000 random drags over 1–3 stacked panels: the same rect, the
  same x-only and crossed answers, and null exactly where the plotter's sides are all under 8 px. The y strip (the
  plotter zooms x from any start outside its axes) and side-by-side panels are tested on their own.
- **Page.** usePlotView.ts: a right drag zooms in every tool (Alt out); the Zoom box tool's drag uses the same rule; in
  Select a plain left drag on the plot (mouse and pen) stays the chart's until it moves 5 px, then is taken (the
  chart's pointerup and click never see it), so a click still picks. A left drag in Select on an axis strip pans that
  axis; Pan, Space and the middle button pan only that axis from a strip. The browser's menu is suppressed where
  `dragFrom` finds a panel or a strip, and once after a right press (Windows opens it on release). The first right or
  plain drag zoom of a visit shows the drag hint (`dragHint`, `inl-view-hint` with `data-kind=drag`); a Zoom box tool
  drag does not.
- **Sweep.** Overview.tsx passes `plainDrag: false`: its plain left drag (on the lanes and the axes) stays the range
  tool; its right drag zooms time only (`xOnly`, as its `axes` lack y). The Zoom box tool on the Sweep still zooms a
  lane's y as before.
- **Words.** ViewTools' Select tooltip names the drag (kept short for B-JS); the key map has rows `view-drag`, `view-right`,
  `view-axis` and `overview-box` (EN and NB, in the key map's lazy words).

## B-JS

**115.9 kB** (115.1 before; budget for the step 116.3 kB), 6 chunks. With `dragZoomAxes` inside view.ts it was 116.6 kB
in 7 chunks: the same modules, but the bundler's size-based grouping split the chunk holding usePlotView.ts and
ViewTools.tsx three ways. Check the chunk count (`node check-bjs.mjs --list`) when B-JS jumps by more than the code
added.

## For P5–P7

- A new press handler on a chart box must either sit before the view hook in the capture phase and be covered by the
  chart's `skip`, or accept that a right press and a plain Select drag on the plot are the view's.
- `ViewHint` must stay without a `key`: the harness removes the hint's element by hand, and a keyed span makes React
  remove a node that is gone (the page breaks).
- The harness waits out the drag hint after the Sweep's first drag zoom so the next chart's plain-wheel check sees
  its own hint.
