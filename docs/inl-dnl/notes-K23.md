# K23: an ADC test's script, files, figures, limits and theory

Step K23 of the [backlog sweep](backlog-sweep.md), 2026-12-23, on `inl-dnl-3`, after K21 (engine) and K22 (page).

| Item | Commit | State |
|---|---|---|
| BL407: a numpy script for an ADC test | de6e0e93 | done |
| The files and the report show K21's results | 64cbc4d7 | done |
| Limits on the ADC charts, verdict per code | 2a4a3e00 | done |
| The figures follow the page's codes | 213ff78e | done |
| Theory: offset error, hysteresis, sine fitted in time | 4233cb32 | done |

## 1. The script (BL407)

- "Python script" of an ADC test (`adc-script`), plain numpy. It starts from the file saved beside it and works out the
  transition levels, DNL, INL, gain and offset (with the settings typed on the page), the fitted input and the hysteresis,
  on the line chosen; `--json` prints full numbers.
- **A new file was needed for a stepped test**: "ADC readings per input step" (`adc-steps-csv`), one row per step and code
  with its count. The Codes CSV holds finished levels, so a script reading it would only repeat them. A histogram's script
  reads the histogram CSV that was there.
- It differs from the engine in two ways: it does not cut the correlation band (the engine's note `adc-corr-cut`), and
  it cannot do the sine fit in time, as the CSV has counts and no order. The script says so.

## 2. The results in the files and the report

- "ADC test results" (`adc-results-csv`) is new: each number in full with u and unit, the text as the rail shows it, the
  typed settings and the notes. The Codes CSV gained the levels in volts, the hysteresis and, with limits, the verdict.
- A missing value has the page's own reason, among the report's notes.
- Changed on purpose in the ADC report: cells wrap instead of being cut; the charts' corner words no longer lie under the
  legend; "1 77" is now "1 (77)" and "2 601 12 readings a step" is "2 601 · 12 readings a step".

## 3. The figures' codes

- Option `codes` on `adc-hist`, `adc-trans`, `adc-hist-trans`: `page` (default) or `all`. `pageCodes.ts` `followPage` puts
  the range in the figure just before it is drawn, so preview, thumbnail and every file agree; the list keeps no range.
- Only the codes are followed; the value axes fit them. Axes typed by hand, or copied with "add the chart shown", go first.
- The histogram over the levels follows the histogram's range, else the levels'.
- Not following: two figures combined by hand, the report's own charts, and the session script's charts, unless the
  figure in the list says otherwise. They show all codes.

## 4. Limits

- `chart/adcLimits.ts` gives the lines. The INL's stand at the transitions (code − ½), the DNL's at the codes. A limit in
  volts on a histogram whose input is not typed is not drawn, as it cannot be checked.
- With a limit on the DNL its panel has more room at the top for the corner words. It is enough on the page and in large
  figures; in a figure one column wide the line can still touch "end-point line" (see the leftovers).

## 5. Theory

- Three paragraphs in the ADC topic (`offset`, `hysteresis`, `fit`), 33 in all. The offset's "i" led to the DAC's before.
- Hysteresis is called the tool's own definition, not taken from a standard (IEEE 1241 clause 8.7 is not read in full).
  The fit's paragraph cites nothing: IEEE 1057 is not among the theory's references.
- The paragraphs on gain and LSB were out of date since K21 and are corrected.

## 6. Checks

Run in the shared working tree at 4233cb32 **with K24b's uncommitted edits present** (about 90 changed or new files), so
none of this is a check of the commits alone.

| Check | Result |
|---|---|
| ui: adc, exports, report, exporttab, theory | 419 pass, 0 fail |
| ui: theoryfig, tables, a11y, bjs | 216 pass, 0 fail |
| check-py | pass; the script on 16 ADC tests and both lines within 9.6e-15 of the engine (allowed 1e-9) |
| check-tex | pass |
| check:repo | pass |
| typecheck | fails, in K24b's `linkWander.test.ts` and `linkTicks.test.ts` only |
| INL unit tests, Node 22 | 698 of 701; the three are `driftCsv` (2) and the drift figures' golden SVGs (1), files K24b has changed |
| `npm run check` | **did not run**: it stops at compiling, as K24b's `unitWords.ts` imports a type from `i18n.tsx` |
| B-JS | 111.5 kB against the brief's 111.3; not split between this step and K24b's edits to first-load files |

- The first ui run failed once in K26b's report check: the ADC rows added to Data and documents push the report's row
  below the fold, and the scroll closed its list. The check scrolls first now (`ui-k26b.mjs`, `ui-report.mjs`).
- Looked at: the report with typed settings and of a swept test, before the last change to its two rows; the limits on the
  page, light and dark; the figures following 60 to 90; the seven `k23` cases drawn and in Python, five in TeX; the
  hysteresis and fit paragraphs in English.
- I had made a full copy of the repo in the scratchpad for the final runs. The brief rules that out in spirit, so nothing
  was run in it; it held no links and is deleted, and the repo's `node_modules` was not touched.

**One slip:** I once ran `npx tsc --noEmit` without the lock.

## 7. For the owner

- An ADC figure in the Export tab follows the Analyser's codes until told otherwise, so a zoom made after the figure was
  added changes it. Is that right, or should a new figure keep the codes it was added with?
- The report's charts show all codes, also when the Analyser is zoomed in. Should they follow it?

## 8. For the coordinator to merge

**Module map, lib** (`modules-export.md`, `modules-adc.md`)

- `export/adcScript.ts`, `adcScriptParts.ts`: the numpy script (BL407). `export/adcTables.ts`: also `adcStepsText`,
  `adcResultsText`, `adcExtraOf`, the verdict in `AdcRow.limit`. `AdcStepped.readings` (`adc/types.ts`).
- `chart/adcLimits.ts`: `adcLimitLines`. `chart/adc.ts`: `LIMIT_TRACE`, `adcLimitName`.
- `export/k23Cases.ts`: seven ADC look cases (limits, codes). Tests: `adcScript.test.ts`, `k23.test.ts`.

**Module map, page** (`modules-export-tab*.md`, `modules-page.md`)

- `components/Inl/adcSetWords.ts`: `typedSettings`, `typedLine`, `adcResultRows`.
- `components/Inl/export/pageCodes.ts`: `takesCodes`, `ownView`, `pageCodes`, `followPage`, `adcViewsKey`.
- `theoryTopics.ts`: ADC parts `offset`, `hysteresis`, `fit`.

**Harness** (`modules-harness*.md`): `py-adc.mjs` (the script against the engine), `py-more.mjs` (`batchCheck`,
`theoryChecks`, out of check-py.mjs), `ui-k23.mjs` (parts of the areas adc, exports, report, exporttab and theory; `k23` alone).

**To run again when K24b is in**: `npm run check`, typecheck, the unit tests and B-JS.

**Backlog, to close**: BL407; K22's leftovers on theory, limit guides and the verdict column (they have no ids).

**New, without ids**

- The report's small ADC charts: the legend covers "end-point line" and some of the DNL.
- In narrow ADC figures the DNL limit can run through "end-point line": place the corner words clear of the guides.
- Two ADC figures combined by hand do not follow the page's codes.
- The report's paragraph on the error bars and its Method speak of a DAC's visits and runs, also when it holds ADC tests only.
