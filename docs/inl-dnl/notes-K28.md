# K28: figures, report and code ranges (BL710, BL711, BL715, BL719–BL722)

Step K28 of the backlog sweep, 2026-12-23, on `inl-dnl-3`, beside K24c in the same working tree.

| Item | Commit | What |
|---|---|---|
| BL720, BL719 | d45584af, b9190aee | the ADC charts' "end-point line" stands clear of limits, data and legend; the report's legend off the data |
| BL722 | 29ba2be8, d4215d52 | the report's bars and Method for the tests it holds; charts on a page of their own when the first is full |
| BL721 | b51307b1 | an ADC's charts combined by hand follow the page's codes |
| BL710 | b7e4cc7d | TikZ: a note's label over the data marks |
| BL711 | 6239d34f, 47f2f2be | markers by time in the Export tab follow a time correction |
| BL715 | 28879e73 | codes typed on the DAC charts |

## Decisions

- **Corner words** (`chart/adcWords.ts`): the first free place of the corner's candidates; as before when it was free.
- **Combined ADC charts**: with one x axis both follow the upper chart's codes, else the lower's; with an axis each, each
  its own. "All codes" or a range typed under Axes is the way back. A DAC chart sharing the axis keeps its full y.
- **TikZ**: pgfplots draws marks after everything in the axis; `extra description/.append code` comes after the marks and
  before the legend. Only panels with marks and a note (or a text on a ground) use it, so the other files are unchanged.
- **Markers by time**: `MarkerNote.on` says which correction the time is on, and `figuresOnTimes` moves it to a new one. It
  makes no undo entry: the correction has its own, and undoing that moves the marker back.
- **Report**: a log without a line (an ADC test's input) does not count as a DAC test. A first page that would leave a
  chart row less than 100 units gives every chart the next page, on one page while the rows stay high enough.
- **Codes ▾ on DAC charts**: x, then the values fitted once the chart has drawn those codes, as one step of the zoom. The
  fit leaves out lines from top to foot (a picked code's, a carry's).

## For the owner

- A report of a P/N pair with an ADC test is now two pages, as one could not hold the charts at a readable size. Fine, or
  should the first page drop something (the SHA-256 lines, the assumed-line texts) to stay at one?

## Files

Outside this step's own: `lib/inl/plot/frame.ts`, `frameLook.ts`, `annotateForm.ts`. Shared with K24c, small edits:
`reportInput.ts`, `MoreChart.tsx`, `ResultCharts.tsx`, `ui.mjs`.

**Two commits held lines of K24c's.** 29ba2be8 took parts of `LogCards.tsx`, `useInlSession.ts`, `session.ts` and
`inlLater3(.Nb).ts` (named in 2d9ea7de). 6239d34f took four hunks of `ExportView.tsx` that use `x.pairs`, not committed at
the time, so the commits from 6239d34f to 28879e73 do not stand alone. 47f2f2be took the four out, and K24c's 9680c85e has
them in their place.

No golden was re-recorded.

## Checks

The final runs were on the tree with K24c's commits in it (852f645a and later).

| Check | Result |
|---|---|
| typecheck, check:repo (9 checks) | pass |
| INL unit tests, Node 22 | 767 of 768; the known 16-bit timing test of levels.test.ts failed (2 443 ms) |
| check-py | all pass, after b9190aee |
| check-tex | all pass; not run again after b9190aee, which changes only Python |
| ui: adc, plotview, annotate, exports, exporttab, report, results, a11y, bjs | 1 033 checks, all pass; B-JS 113.1 kB of 113.5; before b9190aee's last change |
| ui: exports, exporttab after it | 2 checks of exporttab failed, a race in the harness; with it mended exporttab passed twice (171 checks each) |

- The first full check-tex and check-py failed on the names over their panel. In TikZ the harness took the text's anchor for
  a data point. In Python it took the text for left out; read rightly, it then showed a real fault: at the screen preset
  the name touched the legend above it. The legend now stands a little higher when there is such a name.
- ui-exporttab-f.mjs read the source list of the session script right after the click, with the row not yet in view. It now
  scrolls to the row and waits for the list, as `saveFor` beside it scrolls.
- Pictures looked at: the hand, note and over cases, the ADC, DAC and combined reports, the Codes menu on INL, Transfer,
  Runs and a phone, the combined figure and a moved marker in the Export tab. DNL, Logs and Pair with codes typed were
  checked by their numbers only.

## Left

- The `Y` key (fit the values to the codes in view: `fitYActive`, `itemsYExtent` in `plot/view.ts`) counts a picked code's
  full-height line, so it does not tighten the axis while a code is picked. Codes ▾ does not have the fault.
- The report's DAC charts: the legend covers data and the words "major carry" (seen on the DAC page; older).
- The report of an ADC test lists its input log in the Summary, with "LSB ()" and dashes (older).

## For the coordinator to merge

**Module map**

- modules.md: `chart/adcWords.ts` (`textsClearOf`: the corner words' free place); `chart/codeRange.ts` (`typesCodes`,
  `codeSpan`, `codesInView`, `codesX`, `fitYs`); `plot/annotateForm.ts` `MarkerNote.on`.
- modules-export.md: `export/figCodes.ts` (`takesCodes`, `codesChoice`, `withoutCodes`, `pageRanges`, `followCodes`),
  `export/figTimes.ts` (`figuresOnTimes`), `report.ts` (`reportPages`: charts apart), tikz.ts `hasMarks`; test support
  `k28Cases.ts`; tests k28Words, k28Report, figCodes, figTimes.
- modules-page.md: `CodeRange.tsx` (the Codes ▾ menu), `AdcRange.tsx` and `DacRange.tsx` (test ids `inl-adc-range`,
  `inl-code-range`), `reportWords.ts`; `export/pageCodes.ts` is a thin wrapper of `figCodes.ts`.
- modules-harness*.md: `ui-k28.mjs`, parts words (adc, plotview), report (report), combine (exporttab), times (annotate,
  exports), codes (results, plotview), all by `--area k28`.

**Words**: the eight `inl.adc.range.*` moved from inlAdc2 to inlLater4 (English and Norwegian).

**Backlog**: BL710, BL711, BL715, BL719, BL720, BL721 and BL722 to done. New items, without ids: the three of "Left".
