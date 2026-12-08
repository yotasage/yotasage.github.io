# INL & DNL analyser: notes of step L12b (Drift and reference, page)

Done 2026-12-08 on `inl-dnl`. Module lines are in [modules.md](modules.md), [modules-page.md](modules-page.md) and
[modules-harness.md](modules-harness.md).

## What was built

- **Combine runs: drift model** is the third choice of the Linearity section's Combine runs (`StageEdit.drift.use`; the
  core is sent the pooled combination, since the drift model fits on the pooled records). The tiles, charts and Codes
  table then take `drift.linearity` (`resultSources.ts`: `driftShown`), the summary says "drift-corrected" and the INL
  chart draws the pooled INL faint; with the pooled table shown, "After drift correction" draws the corrected INL faint.
- Inspector **Drift model** section: the offset and gain degrees (automatic shows the cross-validated ones; typed 0–6;
  back to automatic), the reference time, the o and g ranges, τ none → model, the spread before → after, the best models
  by PRESS, and the honest note when most of the largest spread remains (after > ½ before, RMS or largest).
- Chart tab **Drift model**: o(t) in V and g(t) in µV per code over hours since the first visit, each with its k·u band,
  the runs shaded and numbered, tRef dashed; the caption gives the degrees and the spread. Tab **Auxiliary**: the picked
  code's (else mid-scale) visit means against the auxiliary value with the fitted line and slope ± u; the Codes table
  has the slope ± u per code in µV per unit.
- Inspector **Linked logs** section (for the selected log): a reference log as ratio or difference with a clock offset
  in seconds (same clock by default), its chip "A ÷ R" or "A − R" in the summary, the core's report and its error; a
  code log, with a suggestion when an open log's levels are all whole numbers; an auxiliary log. A linked log is
  left out of the analysis (`settings.only`) and of the pair candidates. Each choice is one undo entry, kept in
  sessions (`InlEditState.links`, read back by `readEdit`).
- The code log's conflicts are a warning (`codeLog`) whose link opens the Codes tab at the code.
- `?inlFixture=drift` adds D (32 codes, 4 runs, o = 2 mV/h − 0.6 mV/h², g = 8 µV/code/h), R, C (codes + 100), C2 (one
  visit of code 5 as 106) and T (25 °C ± 2 °C) made in the core (`linkedFixtureParts`).
- `shownSource` now prefers a source with two codes or more, so a temperature or code log opened first does not hide the
  charts.

## Numbers as the page shows them

Fixture D: degrees 2 and 1, spread 604 → 0.45 µV RMS (683 → 0.87 µV largest; the dominant runs, where L12a's 546.6 µV
counted all runs of its own synth); R as ratio: LSB 20.0532 → 10.0259 mV. Owner's A: degrees 4 and 0, 267 → 113 µV RMS,
648 → 376 µV largest, "most of the largest spread remains (not a smooth drift)"; max |INL| 0.104 LSB drift-corrected.

## Leftovers

BL296 (reference clock fit, code log recognised on opening, links across sessions on other files), BL297 (units in
ratio mode and of the auxiliary slope), BL298 (drift model in the report, script and CSV; P and N drift charts). Still
open from L12a: BL291–BL295.

## Harness

`npm run ui`: area `drift` passes in full (fixture, owner's A, phone). The full run (327 PASS) had 3 failures outside
it: the `tables` area's "a split adds a visit (table and overview)" (the overview's band count stays one behind; it
fails the same way with this step's changes stashed, so it predates L12b) and twice `results`' "the best-fit line
changes the INL chart" (the y range compared before the redraw; the area passes when run alone).

## Fixes after L12b

Both failures were the harness reading one frame early, not missing updates. `results`: ResultCharts set
`data-line` in the render but drew the canvas and wrote `data-y0`/`data-y1` in the effect after it, so the check could
see the new line with the old range; `data-line` is now written with the drawing (every INL series on the chart, the
polynomial fits and the faint pooled or drift-corrected INL, is against the chosen line). `tables`: the overview
draws, and writes `data-bands`, in the animation frame after the render that updates the Visits table (about 8 ms
later on the owner's A), so the split check now waits for both the table's count and the band.
