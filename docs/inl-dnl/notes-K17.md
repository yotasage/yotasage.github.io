# Step K17: report and script (BL418, BL288, BL278, BL279, BL298; BL280 left for K17b)

Done 2026-12-19 on `inl-dnl-3`, beside step K9 (charts) in the same worktree. Module lines:
[modules-export.md](modules-export.md) (report.ts, script.ts, figures.ts), [modules-page-results.md](modules-page-results.md)
(reportInput.ts, reportMore.ts), [modules-export-tab.md](modules-export-tab.md) (DataRows.tsx),
[modules-harness-ui.md](modules-harness-ui.md) (ui-report.mjs).

## What the visitor gets

- **BL418.** The report's summary table has the Results rail's missing-codes row (before Monotonic), in the PDF and
  the HTML.
- **BL278, BL288.** The Export tab's report rows (PDF and HTML) have a choice: **One page** (the default, the report
  as before) or **Longer report**. The longer one adds pages after the first ("Page n of N" at the foot) with, per
  source: what stands out (the hints' sentences), the drift model, reference and auxiliary fit, the noise fit, every
  other chart that has data (Transfer, DNL histogram, Runs, Up/down, Drift, Noise, Pair, Logs, Bits, Averaging, Drift
  model, Auxiliary, drawn as the Export tab draws them with its default look), the runs (counted, full sweep, codes,
  the change from the run before) and the Codes table of the line shown (the first 256 codes; the Codes CSV has them
  all). An ADC test gets its two charts. On A0/B0 it is 9 pages (310 kB). The file is `<stem>_report_long.pdf|html`.
  Not in it: the Sweep and the Settling chart (they need the worker's lanes; a later step could ask for them).
- **BL298 (report and script halves).** The first page's setup says, per source, the drift model when its corrected
  table is the one shown, the reference (its chip, how many readings matched, its median and range) and the auxiliary
  slope. The Python script carries `ANALYSER_LINKS` (per log: the drift model's degrees and whether it was shown, the
  reference log and mode, the auxiliary log; names only as Python string literals) and prints a `NOTE` when its numbers
  are the pooled table of a log the analyser showed drift-corrected. Left open in BL298: the o(t)/g(t) CSV and P and N
  drift charts.
- **BL279.** STIX Two Text's files (the fontsource subsets the site ships) have no → and no √, so PDF figures and the
  report left them to the reader's Symbol font (not embedded). Every PDF the analyser writes now writes a step's arrow
  as an en dash (`31–32`, as the report already did in its own text) and the averaging chart's `σ/√m` as `σ/m^½`, only
  when the font lacks them (CMU Serif keeps its arrow). pdffonts lists only embedded STIX subsets for the one-page and
  the longer report.

## Checks

- `npm run ui -- --area report,exports,exporttab,bjs` (owner's A0/B0): every check passes (123), with the new K17
  checks: the missing-codes row in PDF and HTML, pdffonts on both reports (every font embedded; TeX Live's pdffonts is
  on PATH here), the longer report's pages and contents and HTML blocks, back to one page, the script's
  `ANALYSER_LINKS`; the script still prints the tiles' max |DNL| and |INL| exactly (Python 3.11, numpy).
- Unit tests: report.test.ts (pages, a table's head repeated, every row kept, the PDF's fonts, the HTML blocks, the
  script's links as literals), figures.test.ts (the Default PDF equals the legacy writer but for `pdfGlyphs`; the
  carry chart's PDF only STIX subsets). All `lib/inl/export`, `pyspec` and `exportTab` tests pass on Node 22 (127).
- `check:repo` passes; both typechecks clean.
- **B-JS 118.6 kB**, over the bar's 118.5: K17 adds one dynamic import line to the first load (the Norwegian words'
  loader); a build without it measured 118.6 kB too, so the growth from K12's 118.0 kB is K9's chart work, not this step.

## For the owner

- The proper fix for → and √ in figures is a glyph source that has them: the full STIX Two Text (SIL OFL 1.1, the same
  licence) has both, but the site ships only fontsource's latin and greek subsets, and no other fontsource subset has
  them. Adding a font file needs your word; until then the substitutes above keep every PDF self-contained.
- The PNG and SVG figures are unchanged (the browser draws → and √ with a system font).

## Left for K17b

- **BL280**: the script's bars (now the run model's, K6c, with D23's kept as `inlUD23`; Student t without scipy) and the
  pair's differential (needs a CSV of the matched visits). ref.py's `run_model`/`rm_var` are the reference to port.
