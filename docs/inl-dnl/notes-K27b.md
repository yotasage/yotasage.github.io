# Notes K27b: the Export tab's comparison, stacked and theory figures, and notes by touch

Step K27b of [backlog-sweep.md](backlog-sweep.md), on branch `inl-dnl-3`, 2026-12-21 and 22: BL899, BL802, BL803, BL893
and BL894, one commit each in that order (eb93e782, 911ebe72, 9e023e51, 4a0703b8, 97aa5f99; then 194e496c, one test case's note moved). K27a worked in the same tree at the same time.

## What was built

- **BL899.** Runs, Up/down, Logs and Pair in the Export tab have three check boxes, ±0.5 LSB guides, ±1 LSB guides and
  INL limit, off by default. "Add the chart shown" copies the Analyser's switches. The limit is the one typed in the
  Analyser's settings: one number, per code range or a curve, on every line panel, and the legend names it as the
  Analyser does ("per code range"). With none typed the check box says so.
- **BL802.** An automatic legend of a stacked figure is strictly off the curves: a free corner of any panel, else over
  the panels. The same rule holds for a comparison with a limit per code range or as a curve. The Python and the TikZ
  try the drawn legend's place first, then every panel's corners, then over the panels.
- **BL803.** In Greyscale and Black the theory's figures tell their curves apart by dash and marker, and the figures that
  do not name their curves themselves (Figure ids anatomy, nonMono, visits, blocks, runTerm, drift, lsbDef) get a legend in room of
  its own under the panels. Any look can ask for a legend (below, outside right, a corner, dragged) or none. Notes work on
  every theory figure; X runs 0–340 across a panel and Y 0–220 up it.
- **BL893.** New kinds: Transfer over INL, Runs over Up/down, Histogram over transitions (ADC). "Combine these figures…"
  under the list makes a new figure of two; both stay, it keeps each one's ranges, looks and notes, and Swap (a) and (b)
  turns it round. Two charts against the code share the axis (a check box). A name two charts share in one colour is
  in the legend once, else with its letter. A combined figure goes through the saved list, the link and the batch.
- **BL894.** On the preview a finger held 0.45 s without moving 10 px takes the note under it (14 px beside counts) or
  places the armed one; only then is scrolling held back. A swipe scrolls, also over a note and while placing. A tap
  still places. The fields work as before.

## How

- `inputs/guides.ts` turns the options and `limitsOf(stages)` into the frame's guides and names; `figureInput.ts` hands
  them to `compareInput`.
- `lookFigure(…, strict, above)` in `lib/inl/plot/frameLook.ts`: with `strict` no place that covers data is kept; when
  none is free it draws again with the legend above. `look.ts` `legendSpot`/`spotOf` say where the drawn legend is, and
  `pyspec/common.ts` `withSpot` puts that in the spec (`PyLegend.places`). `STACK_LEGEND_HELPER` is the Python for it.
- `theoryDraw.ts` was split: `theoryLook.ts` (inks, roles, dashes, markers) and `theoryLegend.ts` (entries, room, rows).
- A combined figure is `kind: 'combined'` with `ExportFigure.parts` (`lib/inl/exportTab/parts.ts`). Its traces and panels
  carry the part's id (`a:inl`), which is how looks, ranges and notes stay with their own chart.
- Touch in `Preview.tsx`: a non-passive `touchmove` listener calls `preventDefault` only while a note is held.

## Changes to figures that existed

- **Stacked figures** (INL over DNL, Drift model with P and N): an automatic legend that lay on a curve moves to a free
  corner or over the panels. In Python and TikZ too, where it now follows the drawn figure.
- **Theory figures in Greyscale and Black**: dashes, markers, fills and a legend, so seven of them are taller. In every
  other look all 21 display lists are identical to those before (compared once in a temporary test, five looks).
- **Theory figures' Python**: every shape has a `zorder` in the order drawn; the text differs, the picture does not.
- Python scripts of a stack have one more helper function.

`lib/inl/plot/frameLook.ts` is outside the directories the step was given; only the Export tab imports it. Nothing else of
K27a's area was changed.

## Checks

On the committed state (194e496c, with K27a's commits to b8071be2 under it):

| Check | Result |
|---|---|
| Typecheck, `npm run check:repo` | clean; 9 of 9 |
| INL unit tests, Node 22 | 626 of 626 |
| check-py | 199 cases, 108 026 points none under a legend; 48 theory figures; 17 automatic stack legends, 16 where the drawn figure has them, one in the next free corner (`k27b-transferinl@screen`) |
| check-tex | 181 documents and 48 theory figures compiled, MediaBox within 0.006 pt |
| ui: exporttab, exports, report, theoryfig, theory, drift, compare, a11y, bjs | 541 checks pass, **1 fails: B-JS 114.2 kB, bar 113.5** |

**B-JS** is not from this step. `check-bjs.mjs --modules` lists no file changed by K27b's commits in the first load. It lists
twelve that K27a changed, two of them new or grown for BL881 and BL463 (`timeCorrection.ts` 0.62 kB, `removed.ts`
0.44 kB). It is K27a's or the coordinator's to bring down.

`npm run check` was not run whole, nor the ui areas not listed. Touch was tried in Edge with emulated touch input (CDP),
not on a phone.

Pictures looked at in Default and IEEE one column: the comparison figures with guides and limits, every composed figure
(drawn, Python and TikZ), the drift stack (Publication too), the theory in Greyscale and Black. No legend covers a curve.

The five commits were cut from one finished working tree. The four before the last were typechecked, not built or run. The full checks ran on the last one only.

Test faults found on the way: `ui-exporttab-g.mjs` and `-i.mjs` could read the canvas while the drawing before still stood
(the wait now asks for the new figure's kind or source); `ui-exporttab-i.mjs` expected no notes on a theory figure.

## Left

- `place_legend` (single charts in Python) puts a titled figure's wide legend in the layout, which can squeeze the plot; the
  stacks had the same fault and were fixed.
- The transfer chart's "against the end-point line" text touches the last levels at the top right, on the page as well.
- The Runs map's row names keep the analyser's colours under another palette.
- On the drift model, "reference time" and the run names can lie on a flat curve in the lowest parts.
- Combining takes two single charts. Three, or a chart that is already several, is refused with the reason.

## For the coordinator to merge

**modules-export.md**

- stack.ts (K27b, BL893): `STACKS` `transfer-inl`, `runs-updown`, `adc-hist-trans`; `COMBINED`, `partShare`, `partId`,
  `partFirst`, `stackCharts`, `onCodes`, `legendAs`, `StackPart.first`, `StackInput.own`; stackDraw.ts `keptUnder` (room for
  the Runs map's scale). frameLook.ts `lookFigure(…, strict, above)`, `StackTrace.unlisted`.
- pyspec/common.ts `LegendSpotAt`, `PyExtras.spot`, `withSpot`; types.ts `LegendLoc`, `PyLegend.places`; pyparts.ts
  `STACK_LEGEND_HELPER`; tikzLayout.ts tries `places` in order.
- New theoryLook.ts, theoryLegend.ts (K27b, BL803), split from theoryDraw.ts; theoryDraw.ts `theoryPanels`,
  `TheoryShape.legend`. Tests `k27bGuides`, `k27bTheory`, `k27bStacks`; test support `k27bCases.ts` (`guideCases`,
  `composedCases`).

**modules-export-tab-2.md** (a K27b line)

- lib/inl/exportTab/parts.ts (`FigurePart`, `PART_IDS`, `partsOf`, `combineFigures`, `swapParts`); catalog.ts options
  `half`, `one`, `limit`, kind `combined` (never offered in Add figure). components/Inl/export: inputs/guides.ts, combine.ts,
  CombineForm.tsx; figureInput.ts `composed`, `FigureMake.panels`; look.ts `legendSpot`, `spotOf`; files.ts `fileSpec(f,
  look, ctx)`; theory.ts `theoryLookOf`; Preview.tsx `Touch`, `HOLD_MS`, `data-held`. Test ids `inl-xt-f-opt-half|one|limit`,
  `inl-xt-f-parts`, `inl-xt-f-swap`, `inl-xt-drag-hint`, `inl-xt-th-nolegend`.

**modules-harness*.md**

- New ui-k27b.mjs: `k27bCompare` (area compare), `k27bDrift` (drift), `k27bTheory` (theoryfig), `k27bCombine` and
  `k27bTouch` (exporttab); `--area k27b` runs them alone. New k26b-cases.mjs and py-stack.mjs, split from check-py.mjs
  (39.6 kB: split it before it grows); ui.mjs is 40.3 kB of 40.96.

**Words** (English and Norwegian): inlExportTab.ts `inl.xt.f.opt.half|one|limit|noLimit`, `inl.xt.th.noLegend|notesPlace`,
`inl.xt.th.note` reworded; inlExportTab3.ts `inl.xt.kind.transfer-inl|runs-updown|adc-hist-trans|combined`, `inl.xt.cb.*`,
`inl.xt.dragHint`, three hints reworded; inlTheoryFig3.ts `inl.th.fig.lg.*`.

**howto.md** may want a line on Combine and on holding a note by touch.

**Backlog**: BL899, BL802, BL803, BL893 and BL894 to done-inl.md. New items, without ids: the first three of "Left", and a text
kept off a flat curve on the drift model.
