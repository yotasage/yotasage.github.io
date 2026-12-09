# Notes of step P6b-1: Python for the other charts, and P6a's faults (engine)

Step P6b-1 of [milestones-4.md](milestones-4.md) (D55, R22). Engine only: no page, no browser. P6b-2 draws the PNG,
SVG and PDF at a preset; P6c builds the dialog.

## The API for P6b-2 and P6c

- **One door** (`lib/inl/export/pyspec/index.ts`): `figureSpec(k: FigureInput, extra?)` → `PyFigure`, and
  `figureField(k, name)` for a series' `src`. `FigureInput` is a chart input tagged with its family: `results`, `adc`,
  `compare` (Runs, Up/down, Drift, Logs, Pair and Noise), `bits`, `allan`, `drift-model`, `aux`, `sweep`. Every golden
  case's `input()` returns one (goldenCases.ts, goldenCasesB.ts), so P6c can take the same object the chart is drawn
  from. `extra: PyExtras` as in P6a (notes, legend place, `noLegend`, marker unit).
- The builders, on P6a's `SeriesSink` pattern (the chart built once for traces, names, colours and panel limits; the
  input's own arrays in the series): `compareSpec`/`compareField` (pyspec/compare.ts), `noiseSpec`, `bitsSpec`,
  `allanSpec`, `driftModelSpec`, `auxSpec` and their `…Field` (pyspec/more.ts), `sweepSpec`/`sweepField`
  (pyspec/sweep.ts). The Sweep draws a lane from its readings when its finest source holds the whole view (those in
  view and one either side, at most `SWEEP_READINGS` = 200 000; past the writer's 1 MB they go to the CSV beside the
  script), else as the envelope of the view's pixel columns (`composeColumns`, filled, its edges drawn).
- New series kinds: `hspan`, `fill` (min/max envelope), `mesh` (the Runs map: rows of values per code, 17 colours
  binned as the chart's `divergingColour`, a colour bar with its ends). New panel fields: `yCategories` (the map's run
  names), `xTime` (x in ms as `clock`, `clock-utc` or `seconds`: the Drift chart and the Sweep), `title` (Drift,
  Averaging, auxiliary). `PyFigure.grid` lays the pair side by side over its common mode (2 × 3, the strip spanning).
- The writer's Python text other than statements is in `lib/inl/export/pyparts.ts` (helpers only where used: `mesh`,
  `Clock`/`clock`/`seconds`; always the legend helper; the check branch). python.ts stays 26 kB.

## P6a's faults

1. **The Default's text.** The sheet of 18:43 came after P6a's 0.75–1 pt a unit; that still gave 10 pt on a 10 in
   figure. The Default's tick text is now a fortieth of its width, 9–18 pt (18 pt on the 720 pt Default), near the IEEE
   presets' ratio (8 pt on 252 pt). Margins, markers, dashes and lines follow it as before.
2. **The legend over data: the rule.** The script places the legend where the chart has it (its corner, the nearest
   of nine for a dragged place, else matplotlib's `best`) and draws; if its box (plus 1 px) covers a data point, a line
   (vertices and points every 3 px along each segment), a bar's box or a note's box drawn inside a panel, it is moved
   **above the panels** with `fig.legend(loc="outside upper center")` in as many columns (6 down to 1) as fit the
   figure's width; constrained layout takes the room from the panels, so the figure stays the preset's size.
   matplotlib before 3.7 has no `outside` place: the script then anchors the legend over the top panel. A legend
   asked for in a corner moves too when that corner holds data: a figure with a legend over its data is wrong, and the
   site's own legend is a separate overlay the reader can move. On the check run 41 of 78 cases end with the legend
   above (most at IEEE one column, all INL and ADC transitions there).
3. **Notes outside the axes.** The styled ADC notes were at data x 20 while the view starts at 60. A note whose anchor
   (box point, arrow tip, marker) is outside its panel's limits is now left out (`notesOf`), as the chart's clip hides
   it; the notes that stay are drawn with `clip_on=True`, as the chart clips them.
4. **Long legend names** (the hostile one has a newline) no longer push into the plot: the legend moves above, in
   fewer columns. With many entries at IEEE one column it takes much height (BL456).

Also fixed while looking: a y label longer than its panel is high is broken at its middle space (`fit_labels`; the
stacked pair's and the drift model's), the stacked three pair panels label y once (the middle), the side-by-side
panels are not shared so each gets ticks for its own width, a panel title is the axes' left title (a figure title
collided with a legend above).

## The check's new fields (`INL_PY_CHECK=1`)

`figPx` (the figure in display px at its own DPI, origin bottom left), `legend` (`box`, `outside`, `texts`), each
axes' `box`, `title` (the first panel's left title), each data artist's `px` (its points and line vertices drawn inside
its panel, flat x, y, to 0.01 px) and `rects` (bars' boxes clipped to the panel), each text's `box` (its frame
included, clipped to its panel as drawn; null when nothing shows), the mesh's `z`, `xe`, `ye`, `colours`, `bounds`.
check-py.mjs (split into `py-util.mjs` and `py-case.mjs`) fails a case when the legend's box holds any data point or
vertex (every one is tested, no subsampling: about 51 000 points in all), meets a bar's box or a note's box, or when a
note's box or the legend leaves the figure. 78 cases: the 29 golden kinds at both presets, a styled case per kind (17)
with a note placed out of view that must be left out, the CSV form and the 11-bit ADC pair.

## What matplotlib could not express (or was left out)

- The Sweep's visits' colour band and run bars under each lane, the drag and the hover (BL455); the lanes' notes.
- The Drift chart's run names in their bands (the legend names the runs); the Runs map's row names are tick labels
  and its scale a colour bar beside it (its label left out when the map is too low for it).
- Bits' bar widths keep the chart's 36 px cap and 2 px gaps as category units at the chart's own width.
- A clock axis ticks at whole seconds, minutes or hours of the epoch: with a time zone not a whole hour from UTC the
  hour ticks fall on the half hour.
