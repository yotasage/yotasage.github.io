# Plotter N3: linked cursors across lanes (2026-12-07)

Step N3 of [milestones-2.md](milestones-2.md) (ux.md §7): with two or more analog lanes stacked on one X axis, the A
and B cursors (already one line over every lane) show each lane's values, and the dock gives each lane's deltas.
Branch `wt-n3` from `plotter`.

## What the visitor sees

- **On the plot:** in every linked lane, a tag at A and at B for each visible analog trace of the lane, in the trace's
  colour (badge font, white or dark ink as `inkOn` picks), beside the cursor line at the trace's height, with a dot
  where the line crosses the trace. A's tags sit on A's outer side (away from B), B's on B's; a tag that would leave
  the plot flips to the inner side. Tags of one lane at one cursor are spread apart (never overlapping, kept inside the
  lane; the first lane keeps its top 18 px for the A/B pills).
- **Dock, Measurements tab:** the cursor table (now `components/Plotter/CursorTable.tsx`, moved out of
  AnalysisPanel.tsx) groups its rows by lane under a head row "Lane n · ΔX … · 1 / ΔX …", each row with Y(A), Y(B),
  ΔY and ΔY/ΔX. Above it the checkbox **Values in every lane** (`cursors.laneValues`, default on) hides or shows the
  tags on the plot and in exports; the palette has the same switch ("Show/Hide cursor values in every lane").
- **Exports:** PNG, SVG and PDF draw the same tags and dots (one placement function for both), when the cursors are
  included in the export (`exportShowCursors`).

## Decisions

- **When lanes are linked:** two or more analog lanes of a time plot (`linkedLanes(layout)`: subplots of kind
  `analog` with a visible analog trace, no eye lanes). One lane keeps today's behaviour (the snap dot and Y badge of the
  snapped trace); Histogram, X-Y and Spectrogram have no lanes to link; the Digital layout has one analog lane.
- **Eye lanes are not linked:** each eye lane already shows the cursors at its own share of its own X range (F1), and
  a folded eye has many values at one X, so a value per lane does not apply.
- **Crowded lanes:** a lane shows every visible analog trace while its height holds the tags (16 px + 2 px each);
  a lane too low for all of them shows its **first visible trace** only (the lane's order, as the legend lists it).
  Not the current trace (F2): the data core and the exports know no selection, and the export must show what the
  canvas shows (the same reason F2 left Histogram/Eye on the first visible trace). The dock always lists every trace,
  and says so under the table.
- **ΔX and 1/ΔX per lane:** all linked lanes share one X axis, so they are equal in every lane; each lane's head shows
  them anyway, as asked, so a lane's row group reads on its own.
- **Not undoable:** `laneValues` is a cursor setting like `yEnabled`, `lockDeltaX` and `bodeMargins`; cursor state is
  view state (ux.md §4 "Cursor positions"), so the switch is no undo entry (the checkbox and the palette switch it back).
  Recorded here because the brief said "undo/palette rules as elsewhere": elsewhere for cursors means no undo entry.
- **No unlink mode:** ux.md does not ask for one; the cursors were already one line over every lane. The tags can be
  hidden (the checkbox), so nothing is forced.
- **Values:** the data core's `cursors` query rows (`cursorRowsOf`: `traceSampleAt` per visible analog trace, the same
  linear interpolation as `sampleAtX` on the materialised samples, without copies), asked by the overlay with
  `rows: true` only when the page's traces and figure give linked lanes (`linkedLanesOf`). The page groups them by
  lane at draw time from the frame's layout, so a stale lane index never comes back from the core. The export scene
  (`buildFigure`) computes the same rows over the export's traces (`SceneFigure.cursorRows`).
- **The dock's lanes without a layout:** `lib/plotter/laneGroups.ts` is the grouping `computePlotLayout` used inline
  (moved out, layout.ts calls it), so the dock names a trace's lane exactly as the plot draws it (unit test).

## Files

- `lib/plotter/linkedCursors.ts` (new): `cursorRowsOf`, `linkedLanes`, `linkedLanesOf`, `cursorDeltaX`,
  `layoutLaneTags`, `laneTagsText` (the overlay's `data-lanetags`: lane|cursor|trace|value|text|x|y|w).
- `lib/plotter/laneGroups.ts` (new): `laneGroups`, `orderedLanes`; `layout.ts` uses it.
- `lib/plotter/engine.ts`: `drawLaneTags` (dots, then boxes and text), drawn after the snap dots from
  `CanvasOverlayState.laneTags`.
- `lib/plotter/scene/figure.ts` (`SceneFigure.cursorRows`), `scene/displayOverlay.ts` (`laneTagItems` after the snap
  dots, only with A and B shown in the export).
- `lib/plotter/worker/core.ts`: `answerCursors` takes its rows from `cursorRowsOf` (core.ts 40 924 → 40 463 B).
- `lib/plotter/types.ts` (`CursorState.laneValues`), `validateFigure.ts` (checked as an optional boolean).
- `components/Plotter/PlotCanvasStage.tsx` (rows asked when linked, tags placed with the badge font, `data-lanetags`),
  `CursorTable.tsx` (new), `AnalysisPanel.tsx` (uses it; 35.5 → 34.8 kB), `usePlotterCommands.ts` (palette switch).
- `lib/ui/i18n/plotterLinked.ts` (English and Norwegian together, registered at first load with the palette's words).

## Checks

- `lib/plotter/linkedCursors.test.ts` (5 tests): rows equal `sampleAtX` exactly (`assert.equal`) on the stacked
  fixture; every linked lane gets a tag per trace at A and B inside its lane, apart, A's left of A's line and B's right
  of B's; a 120 px figure crowds a two-trace lane to its first trace; one lane or Histogram links nothing; the dock's
  lanes equal the layout's; the display list (PNG, SVG, PDF) carries every tag, none with `laneValues` off.
- `npm run typecheck`, `npm test` (784 pass), `npm run check:repo` (9 PASS).
- Harness `scripts/harness/plotter/ui-linked.mjs`, areas `linked` and `linkednb` (5 + 3 checks): a five-column CSV in
  the Stacked layout (lanes 1–3 one trace, lane 4 two); every tag's value against `sampleAtX` of the CSV's own numbers
  run in Node (worst 2.6e-15 of the trace's range: the time axis is stored as a uniform axis), each in its lane; the
  dock's rows equal the tags and its heads carry ΔX = B − A and 1/ΔX; the checkbox hides and shows the tags; the SVG
  export contains every tag's text; at 390 px the tags stay inside the plot without overlaps. Norwegian: "Felt n",
  "Verdier i hvert felt".
- `PLOTTER_PORT=3056 UI_ONLY=linked,linkednb,readouts,eyelanes,multi,current,export npm run ui`: 48 PASS, 0 FAIL, 3 NOTE.
- Full `npm run ui` (port 3056): 654 PASS, 0 FAIL, 0 XFAIL, 21 NOTE (675 checks, 1217 s). `npm test` once failed the F52 timing test (worst pyramid step 3.9 ms) while the full harness ran alongside; it passed alone.

## Left

- The code exports (TikZ, matplotlib) draw the cursors but not the lane tags (BL236).
- In a crowded lane the tag shows the lane's first trace, not the current one (see Decisions).
