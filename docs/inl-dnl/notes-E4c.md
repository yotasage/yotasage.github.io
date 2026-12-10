# INL & DNL analyser: notes of step E4c (layout faults of the exports)

Step E4c of [milestones-7.md](milestones-7.md), fixing what E3 and E4a found ([notes-E3.md](notes-E3.md),
[notes-E4a.md](notes-E4a.md)). Module map: [modules-export-tab.md](modules-export-tab.md) (fitText.ts),
[modules-export.md](modules-export.md), [modules-charts.md](modules-charts.md). No plotter file changed.

## What was fixed

- **One set of rules**: `lib/inl/plot/fitText.ts` (`fitSide`, `carryTexts`, `fitStack`, `twoLines`). The drawn chart
  and TikZ call it with estimated widths; Python runs the same rules in pyparts.ts with matplotlib's own sizes, so a
  text that fits there by a hair may be whole in Python and shortened in the others.
- **Runs colour bar.** Drawn (compareMap.ts): a short bar drops its middle `0` and grows (up to the strip less 56)
  for its two ends, else one `±m`. TikZ: a bar under 3 tick sizes high hangs its labels outside its ends (`extra y
  ticks`, anchors south/north west), and the bar's label is left out when longer than the bar (as Python already
  did). Python's `mesh`: the same outside hang when the bar is under 2.6 label heights.
- **Major carry note.** Forms `major carry 31→32 (bit 5)`, `31→32 (bit 5)`, `31→32` (the legend names the bar);
  each tried on the side away from the plot's middle, then the other. Drawn: estimated at 0.62 em (bold); the spec
  carries `PyText.alt`, TikZ uses it in its old flip, Python's `fit_note` after `fit_labels`.
- **Stacked y labels.** A panel without a label lends its height to the labelled one above (the top ones to the first
  below), so compare-pair's one `INL (LSB)` spans three panels. Each label, centred on its panel, stays in its room:
  one line, two lines, shrunk to the tick size, then shrunk until it fits. TikZ: `ylabel style={align=center,
  font=…}` and a left margin for the lines; Python: `fit_labels(min_size)` replaces the old break-in-two. Drawn
  (frameLook's `fitYLabels`): the builders squeeze a label to its panel, so labels never touched; where one would be
  squeezed and neighbours have the same label, they now share one centred over them. Others keep the squeeze, so
  look.test's "no look fields = today's figure" holds.

## Goldens

The 29 golden hashes are unchanged. look-golden.json: 8 of 48 changed on purpose: dnl-owner-carries at IEEE in all six
looks and `right@thesis-a4` (the note shortened to fit) and compare-runs-diff `right@ieee-single` (the bar).

## Checks

`lib/inl/export/fit.test.ts`: the rules, and per fault the geometry of the drawn lists (text boxes apart and inside
the figure or plot) and of the TikZ plan, at IEEE one column and the thesis page. check-py (py-case.mjs): the JSON
gains `ylabelBox` and `bars`; 162 y labels apart and inside, 17 bars with apart labels, 17 notes inside their panel.
check-tex compiles all 108 documents. Contact images of the three charts in all writers were looked at.

## Found, not fixed (for the coordinator)

All remaining text overlaps at IEEE and thesis are legend placement, not text layout: the Default legend in a corner
over tick labels or a panel header (compare-pair at IEEE over "50"; overview-pair over "A (V)"; overview-logs over
"9 000 readings used"; dnl-owner-carries' legend over the note at IEEE), dragged legends over "Code" and the note,
bits-error's key row over "b1". Also: hist-owner-all at thesis, x tick "−1.0" meets y tick "0" at the corner; the
pair's "median … range" text and DNL's "bit n" names sit on data (builder design).
