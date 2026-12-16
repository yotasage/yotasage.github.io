# Notes from step U4b-1: the results rail and its chips, the conditions in words (D35; P1, P6, P17)

**Done**: milestones.md U4b-1. Every figure has one row in the results rail, the plot's chips point at those rows,
and the conditions under Results say in words which settings produced the figures. No developer code is shown on the
page any more. P1 and P6 are fixed; P17 is fixed on the page (the exported figure's caption is E1's, D24).

## 1. The decision (D35)

A measurement chip is a pointer to its row in the results rail, not a second home. The chips stay where the eye is
while reading the plot (U3c's five headline chips and the band chips, with their behaviour: a click opens the rail or
the Cursors tab, scrolls to the row and flashes it); the rail is where a figure is explained (sub-line, convention,
"i"). A chip shows exactly its row's value, so the two cannot disagree. The inventory (`onehome`) counts a chip as no
place only when its value equals its rail row's and a click on it opens and flashes that very row; a chip with another
value, a chip whose metric has no rail row, or a metric shown in any third place still fails. Taking the chips away
would lose the glance; showing other figures in them would make a second list.

## 2. What changed on the page

- **Results rail** (`components/Fft/ResultsList.tsx`): one row per metric, `data-metric` the metric's id. The six
  headline figures (`HEADLINE_METRICS`: SNR, SINAD, ENOB, SFDR, THD and f₀, the chips' order with f₀ last) come
  first under "Headline figures" (`data-headline="1"`), the rest under "More figures of merit" ("Flere ytelsestall");
  a headline figure is no longer repeated in the full list (P1). Every row has the metric's own label, value, unit and
  sub-line (`secondary`; the headline rows' second sub-lines went: the window name is in the conditions, SFDR's worst
  spur is in its `secondary`), its "i" (the headline rows had none) and its convention in words as the tooltip. f₀'s
  row keeps the coherence line that opens Coherent setup (P2 and P59 are later steps').
- **Chips** (`PlotChips.tsx`): they flash the rail's row of the same metric (`[data-testid=fft-results-list]
  [data-metric=<id>]`, was `head-<id>`); nothing else changed.
- **Conditions** (`ResultsAndChecks.tsx`, `fft-conditions`): "Measured with" ("Målt med") and a line each from
  `conditionsLines` (`lib/fft/resultsWords.ts`): the data; "Single DFT, N = 8192, fs = 100 MHz" or "Welch: 7 segments
  of 4096 with 50 % overlap (N = …, fs = …)" with the detrend when one is set, and for CZT "Zoom (CZT) from … to … in
  … points, for the plot only" (the figures come from the DFT); "Window: Rectangular, chosen by Auto, ENBW 1 bin";
  "Band: the whole spectrum, up to 50 MHz" or "Band: … to …"; "SNR leaves out H2–H10" / "counts H2–H10 as noise";
  "THD sums H2–H10, as negative dBc" / "positive dB"; ENOB referred to full scale or not (or no full scale set); the
  noise fill; "Power into 50 Ω". Numbers by `lib/fft/format.ts`. Words in the new `lib/ui/i18n/fftResults.ts` and
  `fftResultsNb.ts` (`fft.cond.*`, `fft.conv.*`), registered in `lib/ui/i18nRegister/fft.ts` and `translations.ts`.
- **Conventions in words** (`conventionWords`): each metric's export code (`snr:excl-H2..H10`, `thdn:-SNDR`,
  `enob:fs-corr`, `thd:H2..H10:neg`, `worst:H3`, `bins:a–b`, `band:…`, `R=50Ω`, `offset:k=1`, …) is read into words
  for the row's tooltip and the Theory panel's "Convention" line (which showed the code). A code it does not know
  gives '' (the line is left out), so a new code never reaches the page as it is. The codes stay unchanged in
  `lib/fft/metrics/metricsList.ts` for the results exports (CSV, JSON, LaTeX, Markdown) and nothing else reads them.
- Text the new check found besides the codes: the Harmonics table's title "Harmonics (H2..Hn, folded)" is now
  "Harmonics (H2–Hn, folded)" (NB "Harmoniske (H2–Hn, foldet)"); the SNR and SFDR-NH descriptions (Theory panel) say
  "H2–Hn"; and two padded numbers the `numbers` area had not read before (a tooltip and the Theory text): the ENBW
  tooltip and the Theory's section 3 say "1 bin" ("1 bøtte"; NB had "1,00" and "1,0").

## 3. Checks

- Unit test `lib/fft/resultsWords.test.ts`: seven analyses (default, Welch with detrend, CZT, harmonics as noise with
  THD positive and no full scale, a band with ENOB not referred and no noise fill, two tones with a power, four
  interleaved channels) give every metric's convention words in EN and NB with no code and no unfilled place, the
  codes seen include every kind (SNR both ways, THD positive, ENOB without correction, IMD, IP3, interleave, FoM,
  worst spur), and the conditions' lines are as written above.
- `onehome`: the six P1 rows and the chips' P1 row left `KNOWN` (they pass plainly by the rule of §1);
  `metricsInPage` takes each row by its metric id and a chip as a place only when its value differs from its row's;
  the new row "each measurement chip points at its own row in the results rail" clicks each headline chip with the
  Results pane closed and checks the rail opens and flashes that very row with the same value (PASS, 5 chips).
- `numbers`: the text also takes the visible tooltips and the Theory panel (35 states); new rows "no developer code in
  the page's text or tooltips, the Theory panel included (P6)" (`DEV_CODES`, the same pattern as the unit test; the
  site footer's `sha256:` hash is not a code) and "the conditions under Results say in words …, EN and NB (P17)".
- Moved expectations, each as strict as before: `ui-dock` (Results' fit: six `data-headline` rows first, no metric
  twice, every row a metric with its "i"; the conditions still give "N = … fs = …"), `ui-markers` (the chips' values
  and the SFDR flash read the rail's row `M-…`, was `head-M-…`), `onehome` (the rows' keys).
- Counts: `npm test` 978 tests, 976 pass, 0 fail (2 skipped as before; 3 new); `npm run typecheck` and
  `npm run check:repo` pass; `npm run check` 453 PASS, 0 FAIL, 1 XFAIL (E2); `npm run ui` whole: 203 PASS, 0 FAIL,
  5 XFAIL (200 and 12 before: the seven P1 rows left `KNOWN`, three new PASS rows; the 5 XFAIL are onehome's P2,
  P59 ×3 and P60); `npm run build:export` passes (68 routes).
- `npm run perf -- --budget=B-SETTING,B-HOVER --runs=9`: B-SETTING median 224 ms (PASS; p95 275 ms, worker 119–219 ms,
  the page's share 12.3–22.9 ms, 12.5 ms at the median), B-HOVER p95 1.6 ms at the median (PASS).
- Screenshots (scratchpad only): the rail at 1440×900 with both panels open in EN and NB, the conditions block, the
  chips, the rail after the SFDR chip's click.

## 4. For U4b-2 and U4c

- P59: ENBW is still in the window line of the conditions (`fft.cond.window`) and in the dock's Window figures; the
  cycles M in the f₀ row's coherence line, the "Cycles in record" row and the status summary; HD2/HD3 in the full list
  and the Harmonics table. Their three `KNOWN` rows are untouched. Dropping ENBW from the conditions is one key's
  words and the `/ENBW/` test in `metricsInPage`; `numbers`' conditions check wants "ENBW" in the window line, change
  it with it.
- P2: the f₀ row (now a headline row with its "i") holds `fft-coherence-badge`; the row is built in `ResultsList`'s
  `row()`.
- The metric labels (`metricsList.ts`) are still English in code; "THD (H2–H10)" and "Fundamental (f₀)" put the "i" on
  a second line at 200 px beside a wide value (within ui-dock's two-line rule). U6 translates the labels.
- The checks' ids (`C3`, …) still show in the Checks list (`styles.checkCode`): U4c (P18). `DEV_CODES` does not match
  them; U4c's check can add them.
