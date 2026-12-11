# INL & DNL analyser: notes of step L11b (ADC tests, page)

Done 2026-12-08 on `inl-dnl`. Module lines are in [modules-page.md](modules-page.md) (`adcRuns.ts`, `adcView.ts`,
`AdcBox.tsx`, `InspectorAdc.tsx`, `AdcCodes.tsx`), [modules.md](modules.md) (`chart/adc.ts`) and
[modules-harness.md](modules-harness.md) (`ui-adc.mjs`). `core.ts` was not touched (still 39.9 kB).

## What was built

- **Mode per log** (`InlEditState.adc[logId] = { mode, input }`, null = automatic). At the start of every analysis
  `runAdc` asks the core's `adc` request about each log no other log uses (selection as the DAC analysis gets it), one
  after another; a log whose mode (typed, else detected) is an ADC test is left out of `only` and of the pair
  candidates (`settingsFor(edit, logs, adcIds)`). When no DAC log is left, no analysis runs (`x.noDac`) and the DAC
  charts and tiles are hidden. For the owner's A0/B0 both logs stay DAC staircases, so their settings, keys and tiles
  are as before (checked against Checkpoint E's numbers).
- **D26**: a linked code log does not make a log an ADC test by itself. The data cannot tell a DAC's input codes from
  an ADC's output codes, so the automatic mode comes from the log's own column, the code log is sent only when ADC
  stepped is chosen, and the Test section says "A code log is linked … choose ADC stepped". This keeps L12b's drift
  fixture and the owner's code logs DAC. A whole-number log is now detected as an ADC histogram and not analysed as a
  DAC until it is linked or switched; InspectorDrift's "looks like codes" mark therefore also takes detected ADC
  histograms.
- **Inspector › Test** (open by default after Data): the mode with "Automatic: <detected>", the reason in words, a
  "Default" back and one undo entry per change (label "<log>: What the log holds: …"); for a histogram the input
  (Automatic: the guess, assumed, with both RMS values in words; a typed ramp or sine overrides it).
- **ADC box** above the DAC charts: the log choice (shared with InlTool's source, so the Codes tab follows), tabs Code
  histogram (histogram tests) and Transition levels, the chart, the tiles and the notes. A click or ←/→, Home, End
  pick a code; the pick also chooses the ADC log as the Codes tab's source.
- **Charts** (`lib/inl/chart/adc.ts`, display lists like the others): the histogram's bars with the ideal density
  dashed (ramp: H_ideal over the inner codes; sine: the arcsine density of the found amplitude and centre with the
  clipped share in the end codes, which sums to the samples); the transition chart's DNL bars with error bars (from
  3 px a code) above the INL per transition (at code − ½) with its band. Missing codes are shaded with a ▲ in each
  panel and named top left. With more codes than pixels each pixel is one min–max column.
- **Tiles**: input (assumed or typed), max |DNL| and |INL| with code and bar, missing codes with the list, sine
  amplitude and offset (from mid-scale) or the ramp's range, for a stepped test the input range, steps and the line's
  LSB in the input's unit, the ends (both clipped / which end not reached; the sine's overdrive in LSB), RMS DNL,
  β99, samples. Bars use the Linearity section's interval: 95 % is 1.96·u (the counts' normal approximation), else u;
  the line is the Linearity section's (best fit → the best-fit line, anything else → end-point).
- **Codes tab**: an ADC log's rows (code, samples, ideal, transition with u, DNL end-point, INL end-point and best
  fit with bars, state missing / not monotonic / not reached; missing rows marked), TSV with units in the header and
  full precision. The DAC Codes tab's source choice lists the ADC logs after the DAC sources, and back.

## Results

`npm run ui -- --area adc`: all checks pass (fixture: reasons, tiles, both charts with code 77, the hover, the TSV's
256 rows and largest DNL/INL equal to the tiles, the marked row, a typed ramp and undo, adc-in stepped with 651 steps,
LSB 10 mV and code 20 missing, undo back to DAC; owner: A and B detected as DAC staircases, no ADC box, DNL −0.2071 at
31→32 and INL −0.1063 at 32 for A, −0.2043 and −0.1078 for B; 390×844 without overflow). The fixture's sine reads
A = 130.026 ± 0.024 LSB (u) and offset 0.315 ± 0.026 LSB against the synth's 130 and 0.3. Unit tests:
`chart/adc.test.ts` (3); `npm test` 941 passing.

## For L11c (exports, report, session, link)

- **Figures**: AdcBox does not register a figure yet. `adcList({ width: CHART_W, height: CHART_H, kind, data, theme,
  colour, words, pick: null, hover: null }).list` with `adcChartData(result, shown.line, shown.k)` gives the print
  version; `setFigure('chart', …)` is ResultCharts' slot, so the ADC box needs its own slot (or the chart slot when
  no DAC chart is shown) and a FigureButton in its bar.
- **Tables**: `adcRows(shown)` and `adcTsv(rows, unit, hist, k)` in `AdcCodes.tsx` are the CSV's rows and columns
  (move them to `lib/inl/export/` beside `codeRows` when the CSV is added). The histogram table is the `samples` and
  `ideal` columns of the same rows.
- **Report**: the tiles are `adcTiles(t, shown)` (label, value, sub; `data` has the raw numbers); the reasons and
  notes are `adcWords(t, group, reason)`.
- **Session and link**: the state to keep is `InlEditState.adc` (by log id: `mode` an `InlMode` or null, `input`
  `ramp`/`sine` or null) and, for a stepped test, `links[log].codeLog` (already kept since L12b). Sessions and the
  settings link do not carry `adc` yet; `readEdit` drops it, so a session opened today comes back in automatic mode.
- The core's `adc` replies carry the arrays (2^bits Float64Arrays); the payload of every log is kept in `x.adc.logs`.

## Left out

BL404 (bits, lowest code and step tolerance typed on the page), BL405 (ADC notes as status-line warnings and in the
Notes tab), BL406 (zoom on large ADC charts).
