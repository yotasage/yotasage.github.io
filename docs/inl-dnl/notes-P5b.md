# Notes of step P5b: the trace inspector (page)

Step P5b of [milestones-4.md](milestones-4.md) (D52, on P5a's engine, D53; R21). The module lines are in
[modules-page-view.md](modules-page-view.md) (TraceInspector.tsx, LegendPopover.tsx, TracesRows.tsx, plotLooks.ts),
[modules-page-parts.md](modules-page-parts.md) (the part `look`) and [modules-harness-ui.md](modules-harness-ui.md)
(ui-traceinsp.mjs).

## What was built

- The Inspector's section **Trace** at its top (`TraceSection` in InlInspector.tsx), its body the lazy part `look`
  (TraceInspector.tsx). Fields only as the trace's kind draws them; a log's trace (`log:<id>`) edits the log's look in
  every chart (colour in `edit.colours`, the rest under the looks' kind `*`), with "Every chart · Only in this chart"
  when opened from a chart; a chart's own trace is per kind. Undo through P5a's setters (now in
  lib/inl/plot/lookSetters.ts), one entry per change; numbers and the colour after 350 ms of quiet or on leaving the
  field. Session and kept settings needed nothing new (P5a's forms).
- Openings: the log's swatch in Logs (no more stepping; `onLook` from InlTool), the legend popover's More…, a
  double-click on a legend name (a single click now waits 280 ms before it hides, so a double-click never hides and
  makes no entry), ⋯ "Properties…" on each Traces ▾ row. InlTool's `setTraceOpener` selects a log trace's log and shows
  the left panel or a phone's Setup sheet. The focus goes to the heading (the colour field from Logs) and back to the
  opener on ×.
- Imported unchanged from the plotter: `ColorSwatchPicker` (now directly in the part `look`; `SwatchPart` stays for the
  notes' popover) and `ToolbarMenu`'s `useCloseMenu`. The plotter's `inspector/TraceParts.tsx` imports its own trace
  model and was mirrored, not used. No shared file changed.
- Traces ▾'s rows show each trace's look in a small sample and carry `data-look`.

## B-JS

**117.5 kB** in 7 chunks (budget 120 kB). HEAD before this step (P5a) already measured **117.2 kB** in 6 chunks
(P5a was not measured; its frame, legend and plotState code is in the first load), so the step's target of 116.6 kB
was not reachable without moving P5a's drawing code. What this step did to keep its own cost down: the section,
Traces ▾'s rows and the legend popover are all in the part `look`; P5a's setters moved to lookSetters.ts (no
tree-shaking of unused exports, checked in the chunk); Traces ▾'s and the popover's words moved to inlLooks2.ts and the
annotations' words (V5a) to inlNotes.ts, registered by their parts. Raw bytes of the first load are 1.5 kB below
HEAD's; the extra 0.3 kB gzip is the bundler splitting one 102 kB chunk in two (as P4 saw), which no reordering tried
here undid. What is left in the first load for P5b: the target store in plotLooks.ts, `kindTraces`, the
double-click wait, the part's loaders and `onLook` (about 0.6 kB raw-gzip).

## For P6–P7

- A look's figure export and the report already draw every look (checked in SVG, PNG, PDF and the report HTML);
  P6's Python must read the same `styleFor`/`kindTraces` merge (`*` under the kind's own).
- A log's colour set in the inspector is a hex in `edit.colours` and is not kept across a reload (kept settings are
  per chart kind); a session file and a recent-logs session carry it, as D53 says.
- B-JS has no room: a page step that adds to the first load must first take something out (candidates: P5a's
  `restyle`/`lineMarkers` loaded only when a look is set; the Export menu's items as a part).
- A new click handler on a legend name must keep the 280 ms single-click wait in mind (`DBL_MS`).
