# Notes from step U4a: one number formatter and one vocabulary (P19, P7)

**Done**: milestones.md U4a. Every number the page shows goes through `lib/fft/format.ts`, written by rules instead of
fixed decimals per metric (P19), and the floor and the windows have one name each (P7). Data exports keep full
precision. P7 and P19 are fixed (P19's English table headers are U6's).

## 1. What changed on the page

- `formatSi` (report.ts) is gone; `fmtSi` and the other functions of format.ts replace it and the page's own small
  formatters (`fmtDb` and `hd` in metricsList.ts, `fText`/`dB` in CursorReadout and MarkersTab (now `fmtFreqAt` and
  `fmtDb`), `num`/`groupInt`/`windowName` in WindowFigures, `bytesText`/`countText` in FftWait, `plain`/`shown` in
  NumField, `groupDigits` in layout.ts, `siText` in data/handoff.ts (kept as an alias of `fmtSi(v, unit, 4)` because
  `lib/plotter/sendFft.test.ts` imports it), `fsText` in RecordSection, `leakText` and the table cells of the coherent
  setup, the hover's `toFixed(3)` readout, `levelText` and `hoverYText`, the figure's floor, gain, RMS, ENBW, sidelobe,
  width and δ labels, the check parameters (`fmtParams`, rendered through `checkWords` in ResultsAndChecks), the undo
  labels' numbers (`fftStore` `valueText`, `undoText`), the received note and the read notes' parameters.
- Before → after, as P19 named them: `940.0 mVpk` → `940 mVpk`; `0.0122 %` → `0.0122 %` (three figures, so `0.0100 %`
  can no longer appear); `1753.0000 coherent` → `1753 coherent` (a non-coherent record: `437.37 non-coherent`); DC
  `-596.0 nV` → `-596 nV`; ENBW `1.00 bins` / `2.004 bins` (Results' conditions line had 3 decimals, the Window figures
  2, P59) → four figures in both; the Window figures in Norwegian no longer use a decimal comma (locale-free).
- P7: the floor is **"Mean floor"** / **"Snittgulv"** in the Show menu's switch, its line on the plot ("Mean floor
  (-118.0 dBFS)"; was "Mean bin floor"), the undo label (was "Noise floor" / "Støygulv") and the Results row ("Mean
  floor / NSD", was "Mean noise bin / NSD"; the bench's T2 finds the row by the new name). A window is named by
  `windowShortName` everywhere a label or title names it ("Rectangular", "4-term Blackman–Harris", "Kaiser β 17.2"):
  the conditions line and the SNDR row's sub-line (were the id, "rectangular"), the Compare table, the check sentences
  (C1, C10), the figure's titles and legend names ("Window at f0 (Kaiser)", "Kaiser w[n]"), the Window figures' line,
  the undo labels ("Rectangular", was "Rectangular (Dirichlet)"), the Markdown and LaTeX result exports. The window
  list keeps the catalogue's labels with their aliases ("Rectangular (Dirichlet)") as the choices; Auto shows "Auto
  (Rectangular)". A Welch spectrum is titled `fft.fig.titleSpectrumWelch`: "name — Welch, Kaiser β 16.6, 4 segments of
  1620" (NB "… 4 segmenter à 1620").
- `PlotStage` gives the plot a `data-lines` attribute (the figure's line labels) so the harness can read the floor's
  line, which is drawn on the canvas.

## 2. The formatter's rules (`lib/fft/format.ts`)

| Kind | Function | Rule | Examples |
|---|---|---|---|
| Quantity in V, Hz, s, W, S/s, B, J/step, densities (V/√Hz) | `fmtSi(v, unit, sig = 4)` | SI prefix f…T; `sig` significant figures; padded zeros dropped; a rounding that reaches 1000 moves up a prefix; outside f…T an exponent | `940 mVpk`, `-596 nV`, `1.25 GS/s`, 999.96 mV → `1 V`, `-1e-20 V` |
| Squared units (V²/Hz), %, bits, bins, cycles | `fmtSi` → `fmtSig` | no prefix ((mV)² is not m(V²)) | `2.5e-15 V²/Hz` |
| dB family (dB, dBc, dBFS, dBV, dBm, dB/Hz, dB re …) | `fmtDb(v, decimals, unit)`; `fmtSi` with a dB unit | no prefix; fixed decimals by kind: `DB_DECIMALS.level` 2 (Results, tables, cursors, hover, badges, chips, ENOB in bits), `.note` 1 (figure line labels, sidelobes, NSD sub-line, harmonic list in a row, check and resampling notes, coherent setup's leakage) | `-0.50 dBFS`, `-118.0` |
| Ratios (coherent gain, RMS, OSR, δ, error in cycles) | `fmtSig(v, sig)` | significant figures, no padded zeros; beyond 1e-4…1e9 an exponent `1.5e-7` | `0.3002`, `1`, `0.37` |
| Widths in bins (ENBW, −3/−6 dB, first null, sidelobe place) | `fmtBins` | four figures | `1.5`, `2.004` |
| Percentages | `fmtPct(v, sig = 3)` | three figures and " %" | `0.0122 %`, `0 %` |
| Counts (N, bins, segments, rows, samples, M) | `fmtInt(v, sep = GROUP)` | whole; grouped by three from five digits on (ISO 80000-1) with a thin space U+2009, as the plotter's counts; the figure's text (titles) with a plain space `FIGURE_GROUP`, which the PDF's standard fonts can draw | `1024`, `65 536`, `-12 345` |
| Cycles in the record | `fmtCycles(c, coherent)` | whole when coherent, else six figures | `1753`, `437.37` |
| A frequency read at a bin (Cursors, Markers, undo labels) | `fmtFreqAt(f, df)` | enough figures to tell neighbouring bins apart (6 to 10) | `62.500015 MHz` |
| Numbers in sentences (checks, notes, undo labels) | `fmtNumber`, `fmtParams` | integers by `fmtInt`, others six figures | `12 345`, `0.123457` |
| A field's text | `fmtField` | plain digits that read back (12 figures) | `38`, `0.3` |
| Bytes, counts in waits | `fmtBytes`, `fmtCount` | three figures with a prefix; from 1 M on "2.1 M" | `100 MB`, `2.1 M` |
| Not a finite number | all | `NONE` "—" | |

Locale-free: "." is the decimal point and "-" the minus in English and Norwegian alike (the unit test replaces
`Number.prototype.toLocaleString` with one that throws). Not changed: the marker captions on the plot, which the
plotter's scene draws with its own `formatEng` (shared plotter code; four figures, so dB reads "-0.5375 dBFS" there):
BL305. Data exports (CSV and JSON of the results, the spectrum's CSV) keep full precision; the LaTeX and Markdown
tables use the page's `formatted` strings as before.

## 3. Checks

- Unit tests: `lib/fft/format.test.ts` (every rule: prefixes and figures, a prefix crossed by rounding, zero, -0, NaN,
  ±Infinity, squared units, the dB family, locale-free, percentages, bins, counts, cycles, sentences, fields, bytes,
  frequencies at a bin, window names). Changed expectations: `layout.test.ts` (grouping char, `c=12.34`),
  `marks.test.ts` (`12.3 kHz`, was `12.300 kHz`), `spectrumY.test.ts` (window names, `ENBW 2.004 bins`).
- `lib/fft/plot/figure.golden.json` and the harness's `fixtures/fig-golden.json` written again (`FFT_FIG_GOLDEN=write`,
  `check.mjs --write-fig-golden`); compared before and after: only label strings changed, every number of every series,
  marker, line and limit is the same. The changed entries and why:
  - floors' line "Mean bin floor (…)" → "Mean floor (…)" (P7) in `coh dBFS`, `coh12 spec`, `harm pinned+AB`,
    `nc Auto f0w`, `ideal1M spec`, `welch spec`, `cmp3`, …;
  - legend names with a window id → its name: "Window at f0 (rectangular|kaiser)" → "(Rectangular|Kaiser)",
    "kaiser w[n]" / "kaiser |W(f)|" → "Kaiser …", "rectangular …" → "Rectangular …", "blackman-harris (compare…)" →
    "4-term Blackman–Harris (compare…)", "±w[n]·peak|x| (rectangular)" → "(Rectangular)" (P7);
  - the Window shape's lines "Coherent gain 1.000" → "Coherent gain 1", "0.285" → "0.2849", "RMS 1.000" → "RMS 1",
    "0.451" → "0.4512" (P19: significant figures);
  - the Response's widths "Main lobe ±6.16 bins" → "±6.158 bins", "−3 dB: 2.36" → "2.364", "−6 dB: 3.33" → "3.328",
    and the noise scale's axis "ENBW 1.00 bins" → "ENBW 1 bins" (`fmtBins`).
- Harness expectations moved to the new rule, as strict as before: `ui-window.mjs` (the strip's Hann ENBW `1.5 bins`,
  was `1.50`; Blackman-Harris `2.004 bins`, was `2.00`; the Response title's δ `+0.37`, was `+0.370`), `ui-scene.mjs`
  (the hover readout's level at two decimals, `-0.54 dBFS`, as the badges; it was `toFixed(3)`), `bench/fft-tasks.mjs`
  T2 (the row "Mean floor").
- New area `numbers` (`scripts/harness/fft/ui-numbers.mjs`, modules-harness.md): 33 states, 4 checks (P19's forms,
  P7's old words, the floor's one name in switch and line in EN and NB, the Welch title).
- Counts: `npm test` 975 tests, 973 pass, 0 fail (2 skipped as before); `npm run typecheck` and `npm run check:repo`
  pass; `npm run check` 453 PASS, 0 FAIL, 1 XFAIL (E2); `npm run ui` whole: 200 PASS, 0 FAIL, 12 XFAIL (196 and 12
  before; the 4 new rows are `numbers`'s; the XFAIL rows are onehome's, the same findings); `npm run build:export`
  passes (68 routes).
- `npm run perf -- --budget=B-HOVER,B-SETTING --runs=9`: B-HOVER median p95 1.6 ms (1.6 before; the hover's text
  through `fmtSi` costs nothing measurable). B-SETTING median 284 ms (OVER) in the first run, with the worker's share
  263–316 ms and the page's 12.2–14.5 ms; run again, median 230 ms (PASS), worker 218 ms, page 12.3 ms. The page's
  share is U3c's (12–16 ms); the worker's swings with the machine's load as in U3c (113–251 ms). The formatter runs a
  few dozen times per analysis.

## 4. For U4b and U4c

- The Results rows' sub-lines still show developer codes from `convention` (`enob:fs-corr`, `snr:excl-H2..H10`):
  U4b (P6). The conditions line now names the window and writes N and ENBW by the formatter; U4b rewrites it in words.
- `checkWords` (ResultsAndChecks) is where a check's parameters become words; U4c's checks in words can start there.
- The metric labels in `metricsList.ts` and the table headers of DockTables are still English in code (P19's second
  half, U6).
- The window list's options keep the catalogue's aliases; if U4c moves the window control, keep `windowShortName` for
  every place that names the chosen window.
