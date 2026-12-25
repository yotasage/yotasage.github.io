# Notes K27c: markers on every chart with points, the settling figure of one step, and labels in figures

Step K27c of [backlog-sweep.md](backlog-sweep.md), on branch `inl-dnl-3`, 2026-12-22 and 23: the split of ui.mjs, BL898,
BL891, BL805, BL806–BL809 and howto.md. K27d (DNL bars, the pair's clock fit) worked in the same tree at the same time.

## What was built

- **ui.mjs split.** ui-site.mjs has the build, the server, the browser and the page helpers, ui-shell.mjs the area shell
  and the Open Graph image, ui.mjs the list of areas. Edge started by ui.mjs and check-py.mjs has
  `--disable-sync --disable-features=msImplicitSignin`.
- **BL898.** M works on Noise, Bits, Drift, Averaging, Drift model and Auxiliary. A marker's `code` is then a key: the
  code (Noise, the residual of Bits), the visit's middle time (Drift, Auxiliary), a time (Drift model), the bit, or the
  averaging time. The spec's panels hold the points a marker can take (`marks`, by trace), so the page, the drawn figures,
  the Python and the TikZ follow one rule and use the same words. A typed time correction moves the markers kept by a time
  (`withTimes`). The Sweep and the DNL histogram have no points to pin to, and the button there says so.
- **BL891.** The Export tab's settling figure has **Settling of**: every visit or each band, and One step with ‹ ›. A band is
  kept by its length and a step by its middle time as stamped, so both survive a new split and a time correction. One step
  is asked of the core, so the preview, thumbnails and saves wait for it (`settlingLoad`). Another source drops the choice.
- **BL805.** Add figure ▾ offers Runs, Up/down, Runs over Up/down and the Runs CSV for a pair pooled separately, from the same
  `pooledRunsSource` as the page's charts.
- **howto.md** follows the tool again: the markers, Settling of, Times, Units, figures of two charts, notes by touch and the
  longer report; "Not done yet" is gone, and the limits that still hold are in its place.

## Changes to figures that existed

- **Markers' labels in Python and TikZ** (BL898): a label placed by the tool that was cut off at the panel's right or top edge
  goes to the left of its point, or lower.
- **BL806.** Python: the legend above a titled single chart is measured outside the layout, against its panel, as in the
  stacks (`legend_above`, shared by `place_legend` and `place_stack_legend`). It can take more rows. A legend larger than its panel no longer counts as
  fitting in a corner of it (`clear`), since the layout shrank the panel for it. Of 223 pictures compared before and after
  that last change, one differs, this step's own flat drift model.
- **BL807.** Transfer: the line's name is at the bottom right under rising levels, at the top right above falling ones. On
  the page and in the drawn figures; Python and TikZ name the line in the legend only.
- **BL808.** The Runs map: a row's name has the colour its run's line is drawn in, under a palette and also when a run's
  colour is changed in the Analyser. In Python and TikZ the row names are in ink, as before.
- **BL809.** Drift model: a run's name goes to the panel's top, else its foot, else where it is free; the word at the reference
  time has four places. With no free place the legend has it. In Python and TikZ that word is left out when no place is
  free, unless there is no legend.

Recorded again on purpose: golden-charts.json (transfer-owner, transfer-3bit-missing), look-golden.json (the ten
`compare-runs-diff` figures), inputs-svg.json (the twelve transfer figures). golden.test.ts and looks.test.ts now expect the
map's names to follow a trace's colour; textPlace.test.ts takes a dropped text as well as a backed one.

## Outside the step's own files

- `lib/inl/reference.ts`: `AuxCode.points` have `atMs` and `halfMs`; `lib/inl/timeCorrection.ts`: `withTimes` moves markers.
- **First load.** The words of the clock chip and the log cards' file menu (20) moved from inlPage.ts to inlLater3.ts, which
  LogCards.tsx registers. B-JS went from just over 113.5 kB, with K27d's changes in the tree, to 113.3 kB.

## Checks

On the committed state, the ui areas from bdde8897 with K27d's work in the tree, the rest from 82a58757:

| Check | Result |
|---|---|
| Typecheck, `npm run check:repo` | clean; 9 of 9 |
| INL unit tests, Node 22 | 652 of 653; the one is levels.test.ts' 16-bit timing (2.5 s), known |
| check-py | 229 scripts, 114 663 points none under a legend; all passed |
| check-tex | 211 documents compiled; all passed |
| ui: shell, exporttab, exports, report, results, drift, noise | all pass |
| ui: annotate, memory, compare, overview, bjs | all pass; B-JS 113.3 kB |
| ui: a11y | all pass after the harness fix below |

Two harness lines changed after the first run: ui-annotate.mjs expected the old words of the Marker button on the Sweep;
ui-a11y.mjs now waits for CSS transitions to end before axe looks (it had measured the title bar's tab in high contrast
half way through its 0.14 s colour change, 2.72:1; at rest it passes).

Pictures looked at: every new or changed figure as drawn, from matplotlib and, for the markers, the settling step and
the flat drift model, from TikZ. `npm run check`, perf and bench were not run.

## Left

- TikZ: pgfplots draws data marks over a note's label when the label lies on them (seen, an older fault, not fixed).
- Markers in figures already in the Export tab are not moved by a time correction typed later; the chart's own are.
- Drift model with P and N has no source of notes of its own on the page.
- In the Export tab a change of a saved format is an undo step of its own, so Undo after a save takes that back first.

- Drift model: a run's name at the top or foot can still lie on the zero line, as before; only the curve is kept clear.

## For the coordinator to merge

**Module map**

- modules-export.md: pyspec/marks.ts (K27c, BL898): the points of each kind a marker can take; types.ts `PyPanel.marks`;
  pyparts.ts `fit_mark`, `legend_above`, `clear`; tikz.ts `markPlace`. settlingOf.ts (BL891): `settlingOf`, `settlingShown`,
  `bandsOf`, `mainBand`, `visitAt`, `stepOptions`, `bandOptions`, `allOptions`, `firstStep`. Test support k27cCases.ts
  (`markerCases`, `textCases`, `flatModel`, `fallingTransfer`), settlingCases.ts `stepProfileCase`. Tests marks, settlingOf,
  facts, k27cTexts.
- modules-export-tab-2.md: catalog.ts options `of`, `bandLen`, `atMs`; components/Inl/export: SettlingFields.tsx (test ids
  `inl-xt-f-settling-of`, `inl-xt-f-visit`, `-visit-prev`, `-visit-next`, `-visit-is` with `data-visit`); inputs/settling.ts
  `settlingLoad`, `stepProfile`; inputs/facts.ts `runsOf`.
- modules.md: chart/driftfit.ts `driftWords`; plot/annotate.ts and noteKeys.ts: a marker's `code` is a key.
- modules-harness*.md: ui-site.mjs, ui-shell.mjs (split from ui.mjs); ui-k27c.mjs: `k27cMarks` (annotate), `k27cSettling`
  and `k27cPooled` (exporttab), `k27cTransfer` (results), all by `--area k27c`. check-py.mjs is at 39.8 kB of 40.96: split it
  before the next case.

**Words** (English and Norwegian): inlNotes.ts, inlView.ts, inlLater2.ts and inlPage.ts say "point" where they said "code" for a
marker; 20 keys moved from inlPage.ts to inlLater3.ts.

**Backlog**: BL898, BL891, BL805, BL806, BL807, BL808 and BL809 to done-inl.md. New items, without ids: the first two of "Left".
