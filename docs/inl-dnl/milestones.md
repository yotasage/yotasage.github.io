# INL & DNL analyser: milestones

Every step: one agent (or a research/code/check split), one commit on `inl-dnl`, a `notes-<step>.md`, the module map
updated, the plan's status row set, `npm run verify` and the tool's harness passing. "Done when" is the bar; do not
chase more than it asks.

## L0 Research

Scope: no site code. Writes [research.md](research.md), [architecture.md](architecture.md) (survey and target) and
completes [test-files.md](test-files.md).

- Standards and methods (sources named, one line each on what they may be cited for): IEEE Std 1658 (DAC terms and
  test methods), IEEE Std 1241 (ADC: code density/histogram, sine and ramp, transition levels), IEEE Std 1057;
  end-point and best-fit lines; DNL and INL in LSB; gain, offset, monotonicity, missing codes; uncertainty of
  stepped DMM measurements (autocorrelation, n_eff); drift handling in long stepped tests; bit-weight (superposition)
  models of binary and segmented DACs. Which of these may go into `references.bib` (only sources actually read).
- Step detection: compare the D7 method with PELT/binary segmentation/CUSUM for logs of 1e5–1e7 samples (cost,
  robustness to drift, noise and settling); recommend one with its parameters and automatic defaults.
- Other tools' workflows (Python scripts, MATLAB, Excel, TI ADCPro/HSDC Pro, ADI's tools, Keysight BenchVue and
  similar) and what they show; the features list for R8 with where each is planned.
- The owner's files: per file the count, interval, start and end, flags, the levels per run, the dwell, settling as
  seen, runs and partial runs, step sizes and the biggest DNL, drift of a level between runs. Read by exact path
  (`E:\OneDrive - NTNU\MEAS\A0.CSV`, `B0.CSV`) with a script in the scratchpad; print numbers only.
- Code to reuse (read the module maps `docs/plotter/modules*.md`, not the code): `lib/waveforms/` readers and
  `loadDataset`/stream API, `hmcLog.ts`, `timestamp.ts`, `limits.ts`; `lib/plotter/ticks.ts` and whether it is
  framework-free; the plotter's handoff (can the plotter receive data from another tool?); `lib/waits/`; the site's
  PDF export path; `components/UI/`; how a tool registers (toolCatalog, ToolIcon, OG, storageManager, i18n).

Done when: research.md and architecture.md answer every Proposed decision (D7, D10, D12) with a recommendation, the
owner's files are summarised in test-files.md, and the plan's later steps need no change or are changed in this step.

## L1 Logs (engine)

- `lib/inl/types.ts`: Part, Log, Selection, settings types (versioned).
- `lib/inl/logs.ts`: datasets from `lib/waveforms` (`streamWaveform` with `precision: 'f64'`, D3) → parts (values Float64Array, absolute times,
  flag mask, source info); grouping into logs by D5 with the reasons kept for the page; editing the grouping; joining
  parts into one log view without copying more than once; gaps; a clock offset (and rate) per log (D19), applied to
  its times for display and pairing only.
- `lib/inl/selection.ts`: the chosen range (by time, by run number later), exclusion ranges, flag filter → a sample
  mask (bitset or run list).
- `lib/inl/synth.ts`: deterministic synthetic staircases (seeded): N codes with a known DNL/INL pattern (binary
  weights with a major-carry error, random), noise, 1/f-like drift, temperature drift, settling exponential,
  occasional outliers and flagged readings, dwell, runs up and down, partial runs, split into files; writes HMC8012
  text exactly as the owner's instrument does (`hmcText`), and returns the truth. Also what L0 measured
  (test-files.md "Generated fixtures"): a P/N pair with mirrored levels, correlated noise and a clock offset, a fast
  trial run, an all-flagged warm-up visit, transitional readings at edges, noise proportional to the level.
- Tests: grouping (A0, A1, B0; out-of-order names; a time gap; no date), times across midnight and across files,
  selection masks, synth's truth.
- `scripts/harness/inl/` with `package.json` (`tsx` only), `npm run check` (unit-free checks of the engine on synth
  and on the owner's files when present).

Done when: the owner's A0 and B0 open as two logs with the right start, end and counts; a synth log split into three
files joins back sample for sample.

## L2 Steps (engine)

- `lib/inl/steps.ts`: the detector of D7 as specified in research-steps.md §3 (noise scale per block, w automatic,
  k = 8, minimum step, non-maximum suppression, confirmation, transitional segments, flags as hints, gaps and part
  boundaries), sliced; the schedule fit (D21); settling (auto and fixed), lead and trail trim, 5σ clipping; per visit:
  start, end, settled range, robust mean, σ, n, batch-means SE, n_eff, lag-1 ρ, integrated τ, slope (drift within the
  visit), quality flags, flags left out.
- `lib/inl/settling.ts`: the average step response (edges aligned, normalised) and the suggested settling time.
- Tests on synth: every edge found within one sample, no false edge at noise 0.2 LSB, settled means within 3 standard
  errors of the truth, settling time suggestion within 20 % of the synth's time constant × ln(1/tolerance).

Done when: the owner's A0 and B0 give the edge counts, visit lengths (1349–1350 readings), schedule (1350 s) and
lead/trail trims (1 and 1 reading) of test-files.md, and the harness prints the settling suggestion.

## L3a Levels, runs and codes (engine)

- `lib/inl/levels.ts`: clustering the long visits' means into levels (natural break, short visits matched after,
  run-position fallback when ambiguous; research-steps.md §6), the runs of the staircase (direction, full or partial
  with the reason, dwell classes D20, unassigned visits with reasons), code assignment (D6: value order checked
  against run order, first code, step, direction, typed), non-monotonic and missing-code reports.
- Tests on synth: up and down runs, partial runs, dwell classes, a non-monotonic code, a missing code, 4-bit to
  16-bit code counts (with coarse stepping of a fine DAC), drift of half a step between runs.

Done when: the owner's A0 and B0 give 64 levels and the runs of test-files.md (fast partial, full, partial; dwell
classes).

## L3b Pairs and clocks (engine)

- `lib/inl/pairs.ts` (D18, D19): the clock offset between logs by voting on edge time differences and the median of
  matched edges (with a rate), the pair suggestion (coinciding edges, mirrored levels), P/N visit pairs by time,
  per paired visit the matched differential and common mode from paired readings (research-steps.md §9).
- Tests on synth: a pair with a known clock offset (found within one reading interval) and its known differential.

Done when: B's clock offset 28 973 ± 1 s, the pairing k ↔ 63 − k, and the common mode −3.0299 V median.

## L4a Linearity (engine)

- `lib/inl/linearity.ts`: per code pooled and per run: level, uncertainty (D8, with degrees of freedom); the line
  (terminal based, independently based, ideal: D10 and research-methods.md §2), LSB, offset and gain error (in LSB,
  V and % of full scale), DNL and INL with uncertainty, INL in % FS, max |DNL| and |INL| with their codes, RMS DNL,
  monotonic / inverting / non-monotonic; "combine runs" (D9); run differences and per-code spread. For a pair
  (D18): the same for P, N and the differential (matched in time by default, pooled separately as the alternative),
  and the common mode against code.
- Harness: an independent numpy script (`scripts/harness/inl/ref.py`) computes the same numbers from the same visit
  table; the check compares within 1e-9 relative (skipped with a note without Python).
- Tests on synth: INL and DNL within 3 standard errors of the truth; end-point line through the end codes exactly.

Done when: the harness prints A0's, B0's and the differential's INL/DNL summary (max, at which code) matching
test-files.md and agrees with numpy.

## L4b Bit weights and error-bar coverage (engine)

- `lib/inl/bitweights.ts`: least-squares bit weights for a binary DAC (and segmented: thermometer MSBs typed), the
  residual INL that weights cannot explain.
- A coverage study: on synth with drift and 1/f noise (truth including the drift at visit time), the share of codes
  whose true INL/DNL falls within the reported ±2 SE; target 90–98 %; fix the uncertainty model if it is below.
- Harness: the numpy reference (`ref.py`) also fits the bit weights from the same table and agrees within 1e-9 relative.

Done when: the bit weights of A0 and B0 match test-files.md's fit, and the coverage study meets its target.

## L5 Worker (engine)

- `lib/inl/worker/`: protocol (versioned, checked), the analysis core (logs → steps → levels → linearity, each stage
  cached by its settings' key so a later stage's change does not rerun an earlier one), sliced with progress and
  cancel; the page's client with the in-page fallback; waits in a registry of the tool's own (`lib/waits/registry.ts`
  pattern, words in the tool's i18n).
- Tests: the same results in the worker and in page mode; cancel; a stage change reruns only that stage.

Done when: 10 M synth samples run with progress and no task over 50 ms on the page (performance.md).

## Checkpoint E

The coordinator runs the engine on A0/B0 and writes notes-CPE.md with the numbers (levels, runs, INL/DNL of P, N and
the differential, the clock offset, the common mode, drift between runs) and any decision changed. The work does not wait for the owner.

## L6 Page shell and data

Split on 2026-12-08 into L6a (the shell and the data path) and L6b (the overview and the range); both together are
the L6 of the plan's first version.

### L6a Page shell and data (first half)

Route, `PageHead`, home link, home card and icon, OG image (`public/og/inl-dnl.png`), status note at the top (honest,
kind, brief), EN/NB words, the plotter's studio shell and tokens (D14, design.md: `styles/PlotterTokens.module.css`
imported as it is, the reused and copied shell parts of architecture.md §1, the token check extended to `Inl*`),
everything architecture.md §6 lists for check:repo. Open (picker, drop anywhere, paste), the example (D15), the logs
panel (parts in order, continuation reasons, move/split/join, rename, colour, the clock offset chip of D19 with typed,
nudged, fitted and header-only values, the P/N pair of D18: suggested, accept, swap, unpair), a text readout of the
results in the canvas region until L8 (per log and for the pair: levels, runs, LSB, max |DNL| and |INL| with codes
and 95 % intervals), undo/redo of the grouping, clock and pair edits, the Inspector's sections and the dock's tabs
ready for L7/L8, waits on the status line, phone width. Harness `npm run ui` (Edge through the plotter harness's
`playwright-core`, `next start` on 3028), area `shell`.

Done when: the example and the owner's A0 and B0 (dropped) show two logs, the pair, the clock chip and the summary
within B-OWNER, a synth `A1` dropped later joins log A, 390 px has no horizontal overflow, and `npm run ui` passes.

### L6b Overview and range (second half)

Moves `fontCss`/`SceneFont` from `lib/plotter/scene/figure.ts` to `scene/font.ts` (D12; the plotter's unit tests
run). The overview chart (the worker's `overview` request: envelope of the whole log as Float32Array min/max per
pixel, steps as bands, runs marked, flagged readings marked; the pair's N on P's clock), the range (drag on the
overview, typed clock times, whole log), exclusion ranges, the flags filter, each with undo; fullscreen. Harness area
`overview`.

Done when: dropping A0 and B0 shows their overviews with bands in under the budget, the range drag changes the
selection and the results, and `npm run ui` passes both areas.

## L7 Steps and codes on the page

Split on 2026-12-08 into L7a (the stage settings in the Inspector) and L7b (the dock's tables and the warnings); both
together are the L7 of the plan's first version: detection settings with the automatic values shown and each override
undoable; the schedule (D21) and its off-schedule edges; the settling view; the visits table; runs with their dwell
classes (D20); the code panel (D6); the pair panel; warnings as chips that lead to the place.

### L7a Stage settings in the Inspector (first half)

The Inspector's Steps section (window, threshold k, smallest step, clipping, settling automatic or fixed with the lead
and trail times, the noise scale, edges, visits and dwell shown; the schedule with its period and off-schedule edges,
placing the missing edges), the settling chart (`lib/inl/chart/settling.ts`: the aligned responses, the suggested and
the used trims), Levels and codes (D6 order, first code, code step, direction, typed codes, fill gaps), Pair (D18
matched or pooled separately, the clock's home in the Logs panel, swap), Linearity (line kind with the ideal line's
bits and full scale, D9 combining, which runs count, the 95 % interval or u with the degrees of freedom in the
tooltip), Advanced; each setting automatic until typed, with a visible way back, one undo entry, sent as the core's
settings (it reruns only the affected stages). Harness area `settings`.

Done when: on the example and the owner's A0 and B0 a typed k reruns and shows the new edge count, "Automatic"
restores it, the line kind changes the summary, the ideal line with 6 bits and a full scale shows a gain error, undo
and redo go through the settings, the settling chart draws, 390×844 has no sideways overflow, and the `shell` and
`overview` areas still pass.

### L7b Tables and warnings (second half)

The dock: the visits table (virtualised; exclude a visit, split, merge, each undoable), the runs table with the dwell
classes (D20), the warnings (non-monotonic, missing, partial run, off schedule) as chips that lead to the place, and
selecting a code from the overview (BL252) marked everywhere.

Done when: on the example and the owner's A0 and B0 the visits table lists the core's visits; leaving a visit out
changes that code's readings used and the summary and undo restores them; a split and a merge change the visit count
and undo restores it; a run's counts box matches L7a's runs setting; each warning chip leads to its place; a click on
a band picks a code shown in the table and the summary; 390×844 has no sideways overflow; the `shell`, `overview` and
`settings` areas still pass.

## L8 Results

Split on 2026-12-08 into L8a (tiles, the main charts and the per-code table), L8b (runs and logs compared) and L8c
(noise, direction and limits); together they are the L8 of the plan's first version:

Summary tiles (LSB, offset, gain error, max |DNL|, max |INL|, monotonic, runs used); charts: transfer with the line,
INL (error bars or bands), DNL (bars with error), histogram of DNL; the per-code table (virtualised, sortable, copy as
TSV); runs compared (INL per run overlaid, difference to the pooled INL, the code × run map); one code's level over
time (drift); logs compared (A and B on one INL chart); for a pair, P, N and the differential side by side and the
common mode against code; noise against level with its fitted a + b·|V| (F20); up against down runs (F24); limit
lines from a datasheet with pass/fail per code (F26). Hover and keyboard reading of every chart.

### L8a Tiles, the main charts and the per-code table (first part)

Summary tiles in place of the L6a readout (LSB, offset, gain error against a typed ideal line, max |DNL| and max |INL|
with their code and 95 % interval or u, RMS DNL, monotonic, runs used, readings used; for a pair the differential
first, then P and N); the charts as tabs of the canvas below the overview, display lists of `lib/inl/chart/` drawn by
the plotter's canvas writer (so L9 exports the same lists): transfer with the chosen line and its residual, INL with
its 95 % band and ±0.5/±1 LSB guides, DNL bars with error bars, the DNL histogram; hover reading code, level, INL, DNL
and their interval, ←/→ stepping codes on a focused chart, the pick marked on every chart and a click picking a code;
the dock's Codes tab (per-code table, sortable, copy as TSV with a header row and units). Harness area `results`.

Done when: on the example and the owner's A0 and B0 the tiles' max |DNL| and |INL| and their codes equal the core's;
each chart tab draws for P, N and the differential; hover at code 32 on the INL chart reads the table's INL; the arrow
keys move the pick; the Codes TSV has 65 lines for 64 codes; the line kind changes the INL chart; 390×844 has no
sideways overflow; the earlier areas still pass.

### L8b Runs and logs compared (second part)

INL per run overlaid with the difference to the pooled INL and the code × run map; one code's level over time; A and B
on one INL chart; for a pair P, N and the differential side by side and the common mode against code.

### L8c Noise, direction and limits (third part)

Noise against level with its fitted a + b·|V| (F20); up against down runs (F24); limit lines from a datasheet with
pass/fail per code (F26).

## L9 Exports and sharing

Split in two steps (2026-12-08).

### L9a Tables, figures, session and link (done)

CSV/TSV per code (every column of the Codes table, the limits' pass or fail), per visit (ISO 8601 times on the log's own
clock and on the reference clock, the clock in words) and per run, at full precision with a header of units and file
names made safe (S5); a CSV of the levels over time that the plotter opens (L0: the plotter cannot receive data and is
frozen until its U6, so a direct "Open in Plotter" stays BL238); every chart (overview, settling, every chart tab) as
PNG (2×), SVG and PDF from its display list in the publication look with STIX Two Text embedded; a session file
(`.inl.json`: settings, hand edits, file and log names, never data; S3) and a settings link (`#inl=`, under 4 kB);
the Export menu and an export button on the chart tabs; harness area `exports`.

### L9b Report and script

A one-page report (PDF and HTML) with the summary, the settings, the charts and the source files' names and SHA-256
hashes, and a Python/numpy script that recomputes the per-code table from the exported visit CSV (F31).

## L10 Memory

Settings kept per browser (`inl.*` keys, D17); recent logs in IndexedDB with "Continue where you left off"; the storage manager group;
clearing it.

Phase 3 runs in the order L13 → L12 → L11 (D24).

## L13a DAC architecture view, engine

Done 2026-12-08 ([notes-L13a.md](notes-L13a.md)). In `lib/inl/arch.ts` and `lib/inl/hints.ts`, fed from the core's
results and run in its linearity stage: the major-carry steps of a binary DAC (bit k carries, …0111 → …1000) with
their DNL, interval and the bit weight that explains them, the segment boundaries of typed thermometer MSBs; σ per
code and the effective resolution; the overlapping Allan deviation and batch-means standard error of a code's longest
visits against averaging time (F21), bounded in cost; 2nd- and 3rd-order polynomial INL (F27) with its share; hints as
keys with the numbers they rest on (facts, never verdicts). Done when: unit tests, numpy (`ref.py arch`) within 1e-9
relative in `check-arch.mjs`, and the owner's A0/B0 and differential printed.

## L13b DAC architecture view, page

A Bits tab with the weights ± and their change between runs; the major-carry steps marked on the DNL chart; the residual
INL; the averaging-time chart (Allan deviation and batch means with the white-noise line); the polynomial INL; the hints
in English and Norwegian words from their keys (with care: observations, not verdicts).

## L12a Drift and reference, engine

Done 2026-12-08 ([notes-L12a.md](notes-L12a.md)). The joint drift model level(code, t) = L(code) + o(t) + g(t)·(code − c0)
(`lib/inl/drift.ts`): o and g polynomials in time fixed at 0 in the middle of the visits' span, degrees chosen by
leave-one-visit-out cross-validation, fitted by weighted least squares on every visit (u per visit with the run-to-run
τ the model leaves), o(t) and g(t) with their uncertainty, L(code) and the corrected visits through the pooled path's
own linearity functions (D23 bars), the run-to-run spread before and after; in the core's linearity stage for every log
and the matched differential. A second log as reference by clock time (`lib/inl/reference.ts`, the core's `reference`
stage: ratio or difference, interpolated or nearest, an error when it does not cover the kept readings); a time → code
file (D6, `lib/inl/codelog.ts`, in the `levels` stage); an auxiliary log (temperature) with the level against it per code
and shared (in the linearity stage). The run difference fitted with bit weights (which bit's weight moved, F19) was
already done in L4b (`bitWeights.changes`) and L13a (`bitMoved`). Done when: unit tests, numpy (`ref.py drift`) within
1e-9 relative in `check-drift.mjs`, the synth drift recovered, and the owner's A0/B0 and differential printed.

## L12b Drift and reference, page

A Drift model section in the Inspector ("Combine runs: drift model", the degrees, the reference time); INL before and
after drift correction on the INL chart; the fitted o(t) and g(t) over time as a chart with their bands; the reference
log choice (ratio or difference, clock) and its effect; the code log file; the auxiliary column with a chart of level
against temperature per code and the slopes.

## L13c Assumed full scale (D25)

The owner does not know the DAC's full scale and asked for a value assumed from the data (2026-12-08). A guess in the
engine (`lib/inl/fullscale.ts`, run in the linearity stage for every log and the differential): bits from the code count
(log2 when a power of two, else the next whole number), the ideal LSB as the median of the steps that change bit 0 only
(even → odd code, no carry; the best-fit LSB when fewer than two such steps exist), full scale = 2^bits × that LSB
snapped to the nearest common full-scale value within 0.5 % (1, 1.024, 1.2, 1.25, 1.5, 1.8, 2, 2.048, 2.4, 2.5, 3, 3.3,
3.6, 4, 4.096, 4.5, 5, 6, 6.25, 6.4, 8, 8.192, each × 10^k), else rounded to 3 significant digits; the end code whose
level is within 1 % FS of 0 V anchored at 0 V, else code 0 anchored at its measured level (offset error 0 by
construction, said so); divisor 2^n; a pair's differential full scale twice the outputs' with the zero from P's ideal
and the mirror or follow relation (D22). Each guess carries its reason as a key with numbers. The page: the ideal line's
fields show the guess as their automatic value, marked "assumed from the data" with the reason; a typed value overrides,
"Automatic" and undo go back; the ideal line, its gain and offset errors (tiles, Codes table, report, exports) say
"assumed" while a guessed value is used; sessions keep typed values only; the headline line stays terminal. Done when:
unit tests (synth logs with a known full scale and zero recovered; non-power-of-two code counts; no 0 V end), the
owner's A0/B0 give 6 bits, 6.25 V, code 63 at 0 V and the differential 12.5 V (printed in `npm run check`), an area of
`npm run ui` checks the automatic values, a typed override and undo, and `npm run verify` passes.

## L11a ADC tests, engine

`lib/inl/adc/`: code density (IEEE 1241) with ramp input (uniform density, the end bins left out) and sine input (the
arcsine correction, amplitude and offset from the histogram's end bins as IEEE 1241's sine histogram takes them, an
overdrive check that says when the ends are not clipped); stepped input with an input column and a code column
(transition levels by interpolation of each code's share at every input step); transition levels → DNL and INL with
the terminal and best-fit lines and their uncertainty (counts are binomial), missing codes; synth ADC fixtures with a
known INL/DNL (ramp, sine, stepped, a missing code); `detect.ts` guesses the mode of a part from its columns (a code
column of whole numbers, an input column) with the reason, and the owner's A0/B0 are detected as a DAC staircase; the
core's protocol carries the ADC request and result. `lib/dsp/` of the FFT branch is not used (D24). Done when: unit
tests, numpy (`ref.py adc`) within 1e-9 relative in `check-adc.mjs`, the synth truths recovered within their
uncertainty, and `npm run verify` passes.

## L11b ADC tests, page

`core.ts` is at its 40 kB budget after L11a: move helpers out before adding anything. A mode switch (DAC staircase /
ADC histogram / ADC stepped), automatic from `detect.ts` with its reason and an easy way back (undo); the input kind
(ramp or sine, assumed, typed overrides); the histogram chart with the ideal density, the transition-level chart (DNL
and INL with their bars), missing codes marked; ADC tiles (max |DNL|, max |INL|, missing codes, the sine's amplitude
and offset or the ramp's range, the overdrive note); the Codes table for transition levels with TSV; English and
Norwegian words; `?inlFixture=adc` and an area `adc` of `npm run ui`.

## L11c ADC tests, exports

The ADC result in the exports: the Codes and histogram tables as CSV/TSV, the histogram and transition-level charts as
PNG/SVG/PDF, the one-page report (PDF and HTML) with the ADC summary, sessions and the settings link keeping the mode and
the input kind; checks added to the `adc` area of `npm run ui`.

## L14a Theory and how-to

A theory section on the page, folded by default, with citations from `references.bib`: the entries are loaded in
`getStaticProps` of `pages/inl-dnl/main.tsx` with `loadReferences()` and cited with the `Bibliography` class, IEEE style.
The topics:
- INL and DNL for a DAC and an ADC, with the LSB, the terminal, best-fit and ideal lines, and offset and gain error;
- why every visit of a code is pooled, and the uncertainty (D8, D23);
- runs and drift (D9, the drift model);
- bit weights and major-carry steps;
- the Allan deviation;
- the ADC histogram tests;
- the assumed full scale (D25).
Each claim has its source, from the S-list of research.md, and `docs/inl-dnl/claims.md` lists them. The equations are
rendered by `components/KatexSpan.tsx`. Every term in a short line on the page links to its topic.
`docs/inl-dnl/howto.md` is for visitors. The page's English and Norwegian words go in new `lib/ui/i18n/inl*.ts` files.

## L14b Accessibility, High Contrast, keys and phone

- axe-core finds no serious or critical issue. It is loaded by path from the repo's `node_modules/axe-core`, as the
  plotter harness does; nothing is installed.
- The issues are checked on the shell with the owner's logs, on the open Inspector, on every chart tab and on the
  ADC box.
- High Contrast is checked on the charts and tiles: colours from `--pl-*`, and the marks visible.
- A key map dialog lists every key, and every control is reachable by keyboard with a visible focus.
- Phone width is checked at 390×844 on every area, with no sideways overflow.
- An area `a11y` of `npm run ui` checks all of this.

## L15 Benchmark and full harness

The owner's files analysed in the tool and with a Python/numpy script, Excel and MATLAB (as installed): actions,
time, agreement of numbers; the UI harness covers every area. Notes in notes-L15.md.

## R1 Release

Status note final, `docs/inl-dnl/howto.md`, README, CLAUDE.md entry, `/licenses` if anything new, backlog rows for
what is left, `npm run verify` and the harness green.

## Phase 5: studio rework (owner's test, 2026-12-08)

The owner tested R1 on the dev server and asked for R13–R16 (plan.md). At 1440×900 with A0 and B0 paired, the stage
showed the two raw sweeps (A and B apart) over half the height, the INL chart cut off below them, the tiles and FoMs
only after scrolling, the Inspector (settings) on the right, the theory below the whole tool, and charts without zoom,
pan, legends or colours. Model: the FFT tool's studio (branch `fft`, its U1c: title bar, toolbar row, Data & Setup |
plot | Results, dock, Theory as a panel over Results from the title bar and each number's "i") and its U2a (every plot
drawn through the plotter's scene as a figure).

### V0 Research
Reads the plotter's figure and scene (`lib/plotter/scene/`), its pure pointer helpers
(`components/Plotter/canvasPointerHelpers.ts`), its annotation, legend and colour parts, the FFT branch's shell and
figure builder (read-only in `E:\repos\yotasage-fft`: notes-U1c-*.md, notes-U2a-*.md, `FftShell.tsx`,
`lib/fft/plot/figure.ts`), and this tool's page and charts. Writes notes-V0.md: the layout spec with sizes at
1440×900, 1280×800 and phone; the Results rail's FoMs per source (pair, log, ADC) and their order; the Theory panel; the
differential sweep's engine need; each chart kind mapped to a figure (what the scene draws, what it lacks: error bands,
bars, histograms, heat maps); the interaction layer and its state (viewport per chart, visibility and colour per
trace, annotations) in sessions and undo; the split of V1–V6 into steps under 150k tokens. Decisions as D27 and on.

### V1 Studio layout
Done when at 1440×900 and 1280×800, with the owner's A0 and B0 paired, the plot, the chart tabs and the Results rail's
common FoMs (max |INL| and |DNL| with their codes and bars, LSB, offset and gain error, monotonic, missing codes,
effective resolution) are all visible without scrolling; Theory opens as a panel from the title bar and every FoM's
"i"; nothing is lost from the old layout (an inventory check); phone width works.

### V2 Differential sweep
Done when with a pair the main plot draws A − B over time (readings matched in time as the pair's analysis does), P and N
as further traces, the run bands and the range selection working on it, and the harness compares the drawn series with the
core's paired readings.

### V3–V5 Interactive plots
V3: the charts as figures with named traces (engine, unit tests, the exports unchanged or better). V4: zoom, pan, fit,
history, modifier wheel and box zoom as the plotter (ux.md: every wheel action needs a modifier), the legend with
visibility and colour per trace, kept in sessions and undo. V5: annotations as the plotter's, in exports, sessions and
undo.

### V6 Checks and polish
Every area of `npm run ui` passes on the new layout; screenshots in Light, Dark and High Contrast; phone; module maps,
howto.md and the status note updated.

