# Notes from step V4b-2: looks on every chart (page)

Step V4b-2 of [milestones-2.md](milestones-2.md) (D36, D37). Module lines in [modules-page-view.md](modules-page-view.md)
("The looks"), legend.ts' additions in [modules-charts.md](modules-charts.md), the checks in
[modules-harness.md](modules-harness.md) (area `plotview`), the rules in [ux.md](ux.md) and [howto.md](howto.md).

## Where the looks live, and the undo path

- **In the page state**: `InlEditState.plots` (useInlSession.ts) holds `looks` per chart kind and V5's `notes` per chart
  key; `views` stay empty there (views live in plotViews.ts and are never undone). So every look change is one entry
  of the page's one undo stack, and undo restores screen and exports alike. A change of only `plots` draws without a
  new analysis (`onlyPlots` in `apply`). Close all keeps the looks; `setBaseLooks` puts the kept ones (`inl.plots.v1`)
  in when the page opens.
- **The path of a change**: legend or Traces ▾ → plotLooks.ts (`hideTrace`, `colourTrace`, `moveLegend`, …) →
  InlTool's `commit` (registered by `syncLooks`) → `x.commitWith(plotUndoLabel(change, t), e => ({ ...e, plots:
  next(e.plots) }))`. `commitWith` works from the edit as it is now, so two changes in one tick (a colour flushed by a
  hide) both land. The looks come back to plotLooks.ts by `syncLooks` after the render, and every chart re-renders
  through `useKindLook`.
- **Choice made**: Bits, Averaging, Noise and the comparison charts draw the frame legend only; their own legend is
  left out on the page with the new `FrameInput.ownLegend: false` (the builders' default still draws it, so the
  chart goldens are unchanged).

## What V5a/V5b must know

- **Annotations hook into the same state**: `InlEditState.plots.notes` per chart key, `setNotes` of plotState.ts,
  changed through a function like plotLooks.ts' `send` (one undo entry each, label from `plotUndoLabel` once V5a adds
  its kinds). The session file already writes `notes` (`sessionPlots`) and useSessionFile.ts applies a file's notes
  with its looks; session.ts still reads them with `plainNote` until V5a passes its checker to `readPlots`.
- **Hit-test order on a chart box**, all capture-phase listeners on the box: useChartLegend.tsx's (a press on the
  legend box is the legend's: it stops the event, so neither the chart's own handlers nor annotations see it), then
  usePlotView.ts' (skips a press for which `skip(px, py)` is true; V5b should extend `skip` with its annotation hit so
  the Pan/Zoom box tools leave a note alone), then the chart's own React handlers (pick, hover, range drag). A
  legend's layout is `laid.current` (the last frame's `LegendLayout`), its box in `data-legend`.
- **Drawing order**: the chart's list, then the legend (`lg.draw`). Annotations should go between the two, so the
  legend stays on top, and through the same `figure` path for exports (`lg.figure` appends the legend to whatever list
  it is given).
- **The automatic corner** is recomputed only when the panels, their domains or the trace list change (not for hover,
  pick or a look), so the legend does not run from the pointer; an export uses the corner the screen chose.
- **Popovers** sit beside the chart box, `position: fixed`, outside its `role=img` (axe's nested-interactive); a
  note editor in V5b can follow `LegendPopover`.

## Checks and numbers

- Area `plotview`: 317 PASS in the whole `npm run ui` (823 PASS, 18 areas; 170 and 673 at V4b-1): on every chart kind of the example, the drift
  fixture, the owner's A0/B0 and the ADC fixture: colour from the swatch on canvas and SVG, hide gone from both, Traces
  ▾ agreeing, undo, legend drag and its undo; on the example's INL: Show ▾ and the legend as one state, session file,
  reload, link, the Sweep's `diff` entry, phone. `plot/legendChart.test.ts` covers the legend on every golden case
  and `ownLegend: false`.
- Left for later: a legend with many entries grows past its room (BL430); the in-canvas legend is pointer-only,
  Traces ▾ being the keyboard's way (BL431); the link names no `log:<id>` trace (BL427).
