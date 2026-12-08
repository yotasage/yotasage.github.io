# V1c The Results rail (page): notes

Step V1c of phase 5 ([milestones-2.md](milestones-2.md)), on D32 and [notes-V0.md](notes-V0.md) §2.

## The rail as built

`ResultsRail.tsx` draws a group per source: the source the toolbar's switch shows is first and open (`data-shown`),
every other source is one line ("A · max |INL| 0.11 · max |DNL| 0.21 LSB", `inl-rail-fold`) whose click shows it. A
folded group keeps its rows in the page, hidden, so every figure of every source is still there (and the harness and
the report read them as before). The rows come from `railRows.ts` (pure, `lib/inl/railRows.test.ts`).

| Source | Common rows, in this order | More figures ▸ (open state kept as `more` in `inl.view.v1`) |
|---|---|---|
| Pair A − B, or one DAC log | limits verdict (only with typed limits), max \|INL\| and max \|DNL\| (value ± bar, code), missing codes, monotonic, offset error, gain error, LSB, effective resolution | zero (line at code 0), RMS DNL, runs used, readings, levels, common mode (pair), what the bars are (95 % or u) |
| ADC log | max \|DNL\|, max \|INL\|, missing, the scale (LSB when stepped, amplitude for a sine, range for a ramp), offset (sine), RMS DNL, input | overdrive, range and steps (stepped), β, samples, the ADC notes |

A row a source does not have is left out; a key the rail does not name goes to the folded rows, so nothing new is
lost later. Under the common rows: the selected code's block (`inl-rail-pick`, the `pick` tile of before), then More
figures, then **What stands out**.

- **Missing codes** (new row for DAC sources): `missingCodes` merges the codes inside steps that span codes absent from
  the data (`StepInfo.gap`) with the levels stage's `gap` and `not-measured` reports (both logs' for the pair; `shared`
  is not a missing code), as ranges, so a wide gap is counted, not listed. A `gap` report without codes is shown as
  "n gap(s) of unknown width". The owner's A0/B0 pair: none.
- **Links**: each value is a button (`inl-rail-go`) that picks its code and asks `chartLink.ts` for its chart: max |INL|
  → INL at its code, max |DNL| → DNL at the step's upper code, missing → DNL at the first, monotonic → DNL at the first
  code against the line (`data-at`), the verdict → INL or DNL at the first failing code (`data-chart`), offset, gain,
  LSB, zero and levels → Transfer, resolution → Noise, RMS DNL → DNL histogram, runs → Runs, common mode → Pair;
  readings have no chart. An extra chart asked for becomes the strip's sixth tab. ADC rows lead to Code histogram
  (DNL, missing, the sine's figures) or Transition levels (INL, the stepped test's scale): AdcBox now listens for
  `adc-hist` and `adc-trans`. Each label is a TermLink and each row has an "i" (`inl-rail-info`) to the same topic;
  V1d turns the "i" into the Theory panel.
- **Warnings**: the count (`inl-rail-warns`, "6 warnings") sits in the rail's head and opens the dock's Notes; the
  warnings stay on the status line and in Notes.

## What moved

- From the dock's Notes: **What stands out** (HintList), now one list per source inside its group: the first three,
  then "All (n)" (`inl-hints-all`) unfolds the rest in place. The Notes tab keeps the stages' notes.
- From AdcBox: `AdcTiles` is gone; every ADC log has a group (the shown one, else the first, leads the ADC groups).
- ResultTiles.tsx only builds the tiles (`summaryTiles`, still used by the report).
- The file is `railRows.ts`, not the milestone's `resultsRail.ts`: next to `ResultsRail.tsx` the two names differ only
  in case, which TypeScript refuses on Windows.

## Measured (area `studio`, the owner's A0/B0 paired, first visit)

The pair's common rows end at 526 px at both 1440×900 and 1280×800 (rail body from 149 px), with the selected-code
block, More figures and the first hints below them; nothing in the rail scrolls. The chart keeps its V1b size.

## Checks

Area `studio` (both sizes: the common rows on screen, A and B one line each; at 1440 every common row's value opens
its chart with its code picked and the selected-code block shows; on the ADC fixture the ADC log's rows and max |DNL|'s
pick on the ADC chart). Areas arch and theory read the hints in the rail; theory checks the "i" links; adc reads the
shown ADC group.

## Left for later

BL418 (the missing-codes row in the report), BL419 (a selected-code block for an ADC log).
