# Step K22: the ADC page

The page part of the ADC engine built in K21 ([notes-K21.md](notes-K21.md)): BL401–BL406, BL442–BL445, BL448, BL812.
Written 2026-12-23. The export, the report and the numpy script are K23's (BL407; "For K23" below).

## 1. What a visitor sees

- **Test section** (BL404 and the page parts of BL401–BL403, BL444, BL445): only the fields of the chosen test show.

  | test | fields |
  |---|---|
  | both | Bits, Lowest code |
  | stepped | Input column, Code column (when the file has them), New step from, Full scale, Range starts at; under Advanced: Transition level (mean or ½ crossing), Neighbouring levels share readings |
  | histogram, sine | Sine amplitude, then its uncertainty and centre; Fit the sine in time |
  | histogram, ramp | Lowest input, Highest input, then their uncertainty |
  | histogram with its input typed | Full scale, Range starts at |

  Each shows what was found by itself ("auto 8", "assumed 640 mV"), has a way back, and is one undo entry. The session, the
  link and the kept settings carry them (K21's `AdcEdit.more`).
- **Results rail**: the limits' verdict first; the offset error, gain error, LSB and picked code's level in the input's unit;
  under More figures the hysteresis, the fitted sine and the sine's own offset. A figure that cannot be had is "–" with why.
- **Verdict** (BL443, BL448): on the rail, on the INL and DNL tiles and in the Production headline.
- **Warnings** (BL405): each ADC note is a chip on the status line and a line in the dock's Notes. A press shows that log's
  ADC charts, with the first missing, unreached or non-monotonic code picked.
- **Codes ▾** (BL406): the codes an ADC chart shows, typed. It is an ordinary view: Fit, Back and Forward, session, exports.
- **Headline limit on the LSB** (BL442): typed and checked in the input column's unit.
- **Wait** (BL812): "Checking … for an ADC test" and "Calculating the ADC test of …", after 150 ms as every wait.

## 2. Decisions

- **The ADC words and tiles left the first load.** They load with the ADC charts (part `adc`, `adcPart.tsx`); only four
  titles and two wait texts stay. First-load JS went from 113.3 kB to 111.4 kB. Until the part is there the ADC rail group
  is empty and the stage says it is loading.
- **A histogram's typed input is in volts.** Its codes have no unit, and one more field for a unit seemed too much.
- **Full scale and range start are hidden on a histogram until its input is typed**: without it they change nothing.
- **The sine's offset from mid-scale and the offset error are two rows.** With nothing typed a histogram has the same row
  as before (`offset`). Once something is typed, `offset` is the error against the range and the sine's own is `sine-offset`.
- **The headline's Offset has % FS on an ADC only when it is the error against a range** (`unitsHere`), so a strip with the
  offset in % FS still shows the sine's in LSB, as before.
- **Limits, undecided.** When nothing is outside but some values are unknown (transitions not reached, or a limit in volts
  without a typed input) the row says "Not decided" with why, and a tile without a decided value has no colour.
- **Columns before a linked code log**, as the engine has it (K21); the field's tooltip says so.
- **"Automatic" names what Automatic would pick.** With the stepped test chosen, the choice said "Automatic: ADC stepped"
  while Automatic goes by the log's own column alone (D26) and gave another test. It now names that one.
- **A failing setting never turns an ADC log into a DAC log.** After two failures in a row the mode was lost and the log was
  analysed as a DAC's, its fields gone. It now keeps the mode, or asks again without the settings.
- **A superseded run stops** after the request it is in, so quick changes do not queue ADC tests.
- **BL442's unit text** is kept in the limit (`own`, at most 16 characters; absent: V, so older files read as before). SI
  prefixes are converted (10 mV passes ≤ 0.012 V). Two different units are not compared, and the tile says so. A column
  without a unit is compared number against number, as before.
- **The wait has no share.** The core's `adc` runs in one go and counts nothing, so the bar only shows that it works. In my
  timing here half a million readings took under 0.1 s; K21 measured up to 3.6 s at 16 bits with both advanced options.

## 3. Checks

- Unit tests `lib/inl/adc/k22.test.ts` (7), and `headline/view.test.ts` and `config.test.ts` for the new verdict and units.
- `scripts/harness/inl/ui-k22.mjs`, run by the area `adc` (alone: `--area k22`): the engine is compiled and run on the same
  readings, and the page's numbers are compared with it within 1e-9: LSB, offset, gain, V_os, level of a picked code,
  hysteresis, fitted sine, ½ crossing, step tolerance, 9 bits, ramp, and the verdict at three sets of limits. Also undo,
  session, link, the range typed, dragged and refused, the wait, and 390 × 844.
- The fixture's sine is not one evenly sampled sine, so on the page only the reason of the fit was checked, not a fitted
  value. The unit tests of K21 cover the fit itself.
- Final runs: typecheck, `check:repo` and 687 of 687 INL unit tests on Node 22; the areas adc, settings, results, headline,
  headhome, memory, tables, annotate, plotview, toolbar, a11y and bjs on `46e14be2`, 1385 checks, none failed; after
  `9bba7de3` (one line, below) the areas adc and bjs again, 108 checks, first-load JS 111.3 kB. `npm run check` fails only
  where it did before: the ten t-factor differences (3 to 4e-9) and B-SETTING at 108 ms against 100. The runs after
  `9bba7de3` had K24a's uncommitted drift edits in the tree.
- `npm run check` compiles `lib/inl` without JSX, and `lib/inl/export/tables.ts` reaches `adcRuns.ts` through types. So
  `adcRuns.ts` must not import `logLook.ts` or anything else that reaches `lib/ui/i18n.tsx`; `9bba7de3` fixed that slip.

## 4. For K23

What a figure, report or script needs from the page state:

- Everything is in `AdcShown` (`adcView.ts`): `result`, `unit`, `line`, `k` (1.96 or 1) and now `limits`. The typed settings
  are `x.edit.adc[log].more` (`AdcMore`) and, as used, `result.settings`; the columns used `state.payload.columns`.
- `adcTiles(t, a)` gives every row in words with its numbers in `data`. `adcReport.ts` keeps its own list (`KEEP`), so the
  report is as before: the new rows `limits`, `gain`, `sine-offset`, `hysteresis`, `fit` are not in it, and an `offset` that is
  "–" is left out. When an offset error is there, the report's `offset` row shows it in place of the sine's own offset.
- The verdict: `checkAdcLimits(result, 'terminal' | 'bestFit', limits)`; per code `inl[k]`, `dnl[k]`.
- Levels in volts: `result.histogram.known.t` and `tU`. The Codes tab and its CSV (`export/adcTables.ts`) do not have them,
  nor the verdict per code, nor the hysteresis per transition (`stepped.hysteresis.h`, `hU`).
- The limits are not drawn on the ADC charts (a DAC's are guides on INL and DNL).
- A view set by Codes ▾ is in the view store as any other, so the figures have it.
- A numpy script must take: columns, bits, codeMin, groupTol, fullScale, rangeLow, sine or ramp, sineFit, level, correlated.

## 5. For the owner

1. **Should "Neighbouring levels share readings" be on by default?** (K21's question.) It is the truer uncertainty, but it
   changes today's bars and some verdicts. It is off.
2. **Should a file with an input and a code column be tested as ADC stepped by itself?** Today it is read by its measured
   column, and the Test section says it also holds the other one. The risk is a DAC log that also records its code.
3. **Is volts enough for a histogram's typed input**, or do you need a unit field (A, for a current ADC)?

## 6. For the coordinator to merge

**Module map, page** (`modules-page.md`)

- `adcPart.tsx`: the part `adc` (`AdcPart`, `useAdcPart`). `adcModule.ts`: what it loads.
- `adcTiles.ts` (from adcView.ts): the ADC tiles, verdict (`limitsTile`), picked code, notes and `adcWarnings`.
- `adcView.ts`: only the logs shown (`AdcShown` with `limits`, `adcShownAll`, `adcShownOf`).
- `InspectorAdcMore.tsx`: the Test section's fields beyond mode and input; `columnsOf`.
- `AdcRange.tsx`: Codes ▾. `adcRuns.ts`: also the waits and the mode kept after a failure.
- Words: `inlAdc.ts` (first load), `inlAdc2.ts` (the rest; `i18nRegister/inlAdc2.ts`).

**Module map, lib** (`modules-adc.md`, headline): `chart/adcRange.ts` (`codesOfView`, `goodRange`, `rangeView`);
`headline/ownUnit.ts` (`unitPower`, `inUnit`); `headline/view.ts` `unitsHere`; `HeadLimit.own`.

**Harness**: `ui-k22.mjs` (area `adc`, or `k22` alone); `k22.test.ts`.

**Backlog, to close**: BL401, BL402, BL403, BL404, BL405, BL406, BL442, BL443, BL444, BL445, BL448, BL812 (the page says
what it is doing; a share would need counts in the core).

**New, without ids**

- Theory: no paragraph for the hysteresis, the fitted sine or an ADC's offset error. The offset's "i" leads to the DAC's
  paragraph, the other two have none.
- The INL and DNL limits as guides on the ADC charts, and a verdict column in the ADC Codes tab.
- A code range typed on the DAC charts too, as Codes ▾ does for the ADC's.
- A share for the ADC wait: `adc` counts nothing.

**K24a's area**: nothing changed. `lib/inl/worker/` was not touched.
