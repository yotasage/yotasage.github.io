# Notes from step V3b: charts on a frame, second part (engine)

Step V3b of [milestones-2.md](milestones-2.md) (D35), done as V3a ([notes-V3a.md](notes-V3a.md)). Module lines and
trace ids in [modules-charts.md](modules-charts.md).

## What was split

compare.ts (31 kB) is now five files: `compareData.ts` (lines, runs, up/down, drift data), `compareLayout.ts` (input,
words, layout, panels, pointer maths), `compareMap.ts` (the Runs map), `compareDrift.ts` (the Drift chart) and
compare.ts itself (the line panels, the common mode strip, `compareList`), which re-exports the data, the layout and
`divergingColour`, so CompareBox.tsx and compareMore.ts compile unchanged. After the split alone the 29 goldens were
identical to `r1b`.

## On the frame

- compare (runs, updown, drift, logs, pair), noise, the drift model, aux and the overview take `view`, `style` and
  `names` and return `traces` and `panels`; the overview through the new `overviewChart` (`overviewList` returns its
  list). Every chart already drew its data in a clip of each plot rect; the one item outside a clip that depends on x,
  the drift model's tRef word, is left out when a set x domain does not hold it.
- Trace ids come from the data where the page knows them: `CodeLine.id`, `NoiseSeries.id`, `LaneInput.id` (all
  optional). The engine sets them itself for the runs (`run:<k>`, `pooled`) and up/down (`up`, `down`, `diff`); for
  Logs, Pair, Noise and the overview **the page does not pass them yet**, so those traces are `line:<i>`,
  `series:<i>` and `lane:<k>` until V4b passes `log:<id>`, `diff`, `p`, `n`, `cm` (CompareBox.tsx lines 107–120,
  overviewLanes.ts' `LaneMeta.id`/`trace`, the noise series in compareMore.ts).
- Not traces: the Runs map (a heat map has no single colour) and its row names, the overview's visits band, run bars
  and names, gaps, part starts, range, exclusions, drag and hover; as before the axes, zero lines and pick and hover
  marks. A pick ring stays when its line is hidden (as V3a's).
- Counters (`marks`, `points`, `bands`) count only shown traces; with no style they are as before.

## The overview: range against view

`OverviewInput.fromMs/toMs` is the span the page asks for today; the frame's `view.panels.time.x` (every lane panel
has `xFrom: 'time'`; there is no panel with that id) **wins when it is set** (`overviewSpan(input)`). Each lane's y is
`view.panels[<lane id>].y`, else `laneRange`. For V4b: drive the Sweep's zoom through the view (V4a's view state under
the chart key, written to `time`), pass the log span as `fromMs`/`toMs` (the fit), ask the worker for envelopes over
`overviewSpan(...)` rather than the old `v[0..1]`, and give `xOfTime`/`timeOfX` that span (or use `panelX`/
`panelXValue` on `chart.panels`). The range drag, exclusions and the tip need no change once their pixels are read on
the drawn span.

## The goldens

`goldenCasesB.ts` adds 13 cases (compare ×8, noise, drift model, aux, overview ×2). `golden-charts.mjs --save r1b`
ran at 713b4d85 before any builder change (only a pass-through `overviewChart` existed then); after each change
`--against r1b` reported all 29 cases identical, line for line; `--write-hashes` added the 13 new hashes and left V3a's
16 as they were. The golden test's trace checks cover the new cases with no change (hidden = default minus exactly the
recoloured items).

## For V4a/V4b

- Panel ids: compare `main`, `panel:1`, `panel:2`, `map`, `cm`; drift model `o`, `g`; the overview's lanes by trace
  id with x in `time`. A view for a shared x goes to the panel named by `xFrom` (`main`, `o`, `time`).
- The Runs map ignores a y view (its rows are fixed); the pair's panels each take their own y.
- Lines on the comparison charts draw markers only when the whole line has at most 300 points, also when zoomed in
  (BL426).
