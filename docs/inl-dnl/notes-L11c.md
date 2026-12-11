# INL & DNL analyser: notes of step L11c (ADC tests, exports)

Done 2026-12-08 on `inl-dnl`. Module lines are in [modules.md](modules.md) (`export/adcTables.ts`, `export/session.ts`,
`export/report.ts`, `memory/prefs.ts`), [modules-page.md](modules-page.md) (`ExportMenu.tsx`, `exportRun.ts`,
`FigureButton.tsx`, `adcView.ts`, `adcReport.ts`, `AdcBox.tsx`, `AdcCodes.tsx`) and
[modules-harness.md](modules-harness.md) (`ui-adc.mjs`). `core.ts` was not touched (still 39.9 kB).

## What was built

- **Tables.** L11b's `adcRows` and `adcTsv` moved from `AdcCodes.tsx` to `lib/inl/export/adcTables.ts` (framework-free,
  `adcRows(result, k)`), beside `codeRows`. The Export menu has, for the ADC log the ADC box shows, "ADC codes of …"
  as CSV and TSV (the Codes tab's columns: code, samples and ideal count for a histogram, transition and u, DNL
  end-point, INL end-point and best fit with k·u bars, state) and, for a histogram test, "Code histogram of …" (code,
  samples, ideal samples, state). Files use the other tables' cell rule and CRLF lines (`joined`, now exported from
  `tables.ts`); the Codes tab's clipboard text is unchanged (LF, the harness of L11b reads it).
- **Figures.** A fourth figure slot `adc` in `figureRegistry.ts`: the ADC box registers the chart it shows (code
  histogram or transition levels, `adcFigureBuild` in `adcView.ts` with no pick or hover, 760 × 440 units like the chart
  tabs) under `<log>_code_histogram` or `<log>_transition_levels`, and removes it when the box goes. The box's bar has
  its own FigureButton (`inl-adc-export`; FigureButton takes a `testId` now), and the Export menu lists the slot as
  "ADC chart: …" in PNG, SVG and PDF through the same `figureBlob` as every other chart. The chart words moved to
  `adcChartWords` so the box, the figure and the report say the same.
- **Report.** `ReportInput.adc` holds one `ReportSource` per ADC log with a result (`adcReport.ts`): a Test row (mode,
  "chosen by hand" or "detected"), then the page's own tiles (input with "assumed", max |DNL| and |INL| with code and
  bar, missing codes, the sine's amplitude and offset or the ramp's or steps' range, steps and LSB of a stepped test,
  the ends' overdrive, RMS DNL; β99 and the sample count stay on the page), its notes in words and its charts. The PDF
  and HTML show an "ADC tests" table under the DAC summary (the DAC summary is left out when only ADC tests have
  results), the notes below it, and the ADC charts in the chart rows after the DAC sources (two per row; rows shrink
  to fit the page as before). The report is enabled when only ADC results exist.
- **Session, link and kept settings.** `readEdit` reads `edit.adc` (mode one of the three or null, input ramp, sine or
  null; anything else refused with the field named) and `sessionText` writes typed entries only (`typedAdc`). The
  session's view keeps an ADC log as its source, and its pick goes to that log. The settings link carries the typed
  tests keyed by `logKey(id)`, an FNV-1a hash of the log id in base 36, so the link still names no file or log (the
  link's promise in S3 and the menu's tooltip); `adcFromLink` puts them on the opened logs whose id hashes the same and
  keeps the other logs' own. The kept settings (`inl.settings.v1`) carry them by log id (local only), so logs of the
  same name opened later start with them; `setBase` takes them into the edit new files start with.

## Decisions

- Typed tests are per log, which the link and the kept settings did not hold before. Keying the link by a hash of the
  id keeps log names out of a shared link and still finds the same logs; a log of another name is left automatic, so
  a link or kept settings never force a mode on unrelated files.
- Only the chart shown is a figure (as for the chart tabs); the harness switches the tab to export the other.

## Results

`npm run ui -- --area adc`: 47 checks pass, `--area exports` 47 and `--area report` 10 (unchanged), `npm run check` and
`npm run verify` pass (946 unit tests). In the fixture adc-code, while not linked, is an ADC histogram too and comes
first in the box, so exportsFlow chooses adc-sine and reads the report's adc-sine column. On the fixture: the Codes CSV has 257 lines and its largest |DNL| equals the
tile; the histogram CSV's samples sum to the samples tile with code 77 missing; SVGs of both charts have text and
shapes; the menu's PDF embeds the font and the PNG has ink; the report HTML's ADC table matches the tiles and draws
both ADC charts, and the report PDF is one page; with ADC histogram and a ramp input typed, the session file holds
them, the link does not contain the log name, and the kept settings, the session and the link each give back the
typed test and the same tiles. Unit tests: `export/adcTables.test.ts` (2) and three new in `export/session.test.ts`.

## Left out

BL407 (a numpy script for an ADC test, like the DAC's script export).
