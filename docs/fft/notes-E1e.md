# E1e: P4's other rows, the Data group, the Setup head, BL336 and the dialog in `layout` (page)

Step E1e of the FFT plan (research [notes-E1-research.md](notes-E1-research.md) §1.4, §6 "E1e", §7 item 8; the
coordinator's brief and its decision on BL336 in coordinator.md) finishes finding P4 and with it E1. No plotter file,
nothing in lib/fft/plot/ and not lib/fft/export/results.ts changed (E2 rewrites the results' content).

## What was done, and where

- **The Data group** (components/Fft/export/ExportData.tsx, in the dialog's chunk; ExportDialog.tsx): the dialog's
  formats are two groups, **Figure** (PNG, SVG, Vector PDF, Publication bundle, TikZ, Matplotlib ZIP) and **Data**:
  Results CSV, JSON, LaTeX and Markdown and Compare CSV and LaTeX, written by today's `exportResults*` and
  `exportBatchCompare*` unchanged, with today's file names (`<data>_results.<ext>`, `fft_compare.<ext>`). For a Data
  format the name field, setup, caption part and parity note are left out and the preview's frame is hidden (kept
  mounted, so the canvas keeps its drawing); in its place the file's name, its lines and size, and its first 24 lines in
  a well that scrolls inside (`fft-export-data`). Download saves the file and Copy ("Copy text") copies its text. Each
  file is a `fftWaits` wait of kind `export`: made a turn after the format is chosen ("Preparing Results CSV") and
  saved as its own wait ("Saving x_results.csv"), so either shows after 150 ms as a figure file's would; the results'
  files are a few kB and take well under 1 ms, so none shows today.
- **The Compare formats** are there only while the Compare dock has two or more analysed datasets: CompareDock
  publishes its analysed rows while its tab is shown (export/exportRequest.ts `publishCompare`, null when it unmounts),
  and the dialog reads them (`useSyncExternalStore`). Otherwise both buttons are shown disabled (`aria-disabled` with
  a dashed edge, not `disabled`, so the keyboard still reaches them and a screen reader their reason: the whole run's
  keyboard walk found the `disabled` ones unreachable), described by the reason under the group: "open the dock's Compare tab with two or more datasets" while the tab is closed, "need two or
  more analysed datasets: open another in the Datasets section" while it has one. A Compare format asked for then opens
  the Data group at Results CSV with the reason shown.
- **One link per card**: the Results card has one "Export…" link under the conditions (`fft-results-export`), the
  Compare dock one beside its toggle (`fft-compare-export`); each opens the dialog at Results CSV or Compare CSV
  (exportRequest.ts `openExportAt` → ExportButton's opener). Their old buttons (CSV, JSON, LaTeX, Markdown; "Export
  comparison CSV/LaTeX") are gone, with their words. The toolbar's Export…, Ctrl+E and the palette open the dialog at
  the format chosen last (`lastExport`, kept while the page is open). The dialog's title is now "Export" ("Eksporter").
- **The Setup head** (components/Fft/setup/SetupPanel.tsx `SetupHead`, FftSetup.module.css `.setupHead`): Copy
  settings link (`fft-copy-link`, its words, "Link copied" and what the link left out as before), the setup's name
  (`fft-setup-name`, as before) with Save setup (`fft-save-setup`), and the saved setups with load and × moved from
  the Results card to the top of the Setup column, shown while there is a result. On a phone it is the Setup sheet's
  first row, under its handle (the sheet's head itself is FftShell's, outside this step's files). The actions come from
  useSavedSetups.ts, which publishes them while mounted (`useSetupActions`), since SetupPanel's props come from
  FftTool.tsx, which this step could not change; FftTool still hands the old props to ResultsAndChecks, now optional
  and unused (BL337). The palette's Copy settings link is unchanged.
- **BL336, the coordinator's decision** (captionSetting.ts, ExportDialog.tsx, ExportCaption.tsx): with no choice
  stored the caption is on where it fits whole and off at a size that would cut it in PNG, SVG, PDF and the bundle
  (IEEE one column on the 12-bit example), with "Off at this size: the caption would be cut. Copy has the whole text."
  beside the switch (`fft-export-caption-off`, EN and NB). Only a press is stored (`ys.fft.exportCaption.v1`,
  `{"on":…}`, which E1d-2 wrote and which counts as a choice) and it wins at every preset; TikZ and Matplotlib keep
  their own size, so their default is on.
- **Words** (EN and NB): lib/ui/i18n/fftExport.ts (the groups, the six Data formats with their lines, the Compare
  reasons, the file's size and more lines, the waits, Copy text, the caption's default note, `subData`, the title
  "Export"); fftResults(Nb).ts `fft.results.export`, `exportTip`, `setupHead` in place of `exportLabel`;
  fftCompare(Nb).ts `fft.compare.export`, `exportTip` in place of `exportCsv` and `exportLatex`. Removed CSS:
  Fft.module.css `.exportRow`, `.exportLabel`; FftPanels.module.css `.actions` (now `.exportLink`).

## The harness

- Area `export` (ui-export.mjs, 5 new checks): `caption default` (on at the Default size and off at IEEE one column
  with the note, nothing stored; a press stored and winning at both); `data files` (the Results card's link opens the
  dialog at Results CSV with the figure's parts hidden and the first lines equal to the writer's; every results format's
  file named as before and equal to lib/fft/export/results.ts's writer called in Node (`tsx/esm/api` `tsImport`) on the
  page's own result, read through the test hook `window.__fft.exportData`; Copy carrying the same text; the toolbar
  opening at the last format); `compare formats` (disabled with the reason while the tab is closed and with one
  dataset; with a second the dock's link opens at Compare CSV and both files equal the writer's on the dock's rows).
- Area `compare`: the dock's one link and no CSV or LaTeX button; it opens the dialog at Compare CSV
  (`fft_compare.csv`, a line per dataset). Area `numbers` (ui-twotone.mjs): the Two-Tone results CSV through the
  Results card's link and the dialog. Area `link`: Copy settings link pressed in the Setup head.
- Area `onehome`: three new rows (P4): the results' link in Results only, the Compare link in the dock only, Copy
  settings link, the name and Save setup in Setup only; the dialog's controls (now with the Data group) in the dialog
  only.
- Area `layout`: the states `export-dialog` (PNG, the Default setup) and `export-data` (Results CSV through the card's
  link) of the screenshot matrix (shots-states.mjs, no longer "later: E1"), at 390, 1024 and 1440 in EN and NB; area
  `a11y` scans them in every lane (its own E1d-2 state of the same name went into the matrix). `phone`: the sheet's
  title is now "Export"/"Eksporter". ui-lib.mjs: `openExportFrom(page, card)` and `exportData(page, format)`.

## Numbers

- npm test 1216 of 1218 pass, 2 skipped (as before). Under 94–99 % CPU from another session's tests, one run had a
  plotter worker timing test fail and verify's first run sliced.test.ts (case 962, the brief's known flake); both
  passed on a rerun at 9 % load. FFT `npm run check` 609 PASS, 0 FAIL, 1 XFAIL (step E2); under the same load one run
  had FIG-T over, the rerun passed. `npm run verify` passes (typecheck, tests, check:repo with the 40 KiB budget and
  EN/NB parity, build:export with 68 routes).
- Area runs (two): run 1 (`export`, `numbers`, `compare`, `link`, `onehome`, `layout` with
  `LAYOUT_STATES=export-dialog,export-data`) 92 PASS, 2 FAIL, both the harness's own (the status line read after Copy
  had cleared it; the Compare names guessed from the starter buttons' words); run 2 (`export`, `compare`) 36 PASS,
  0 FAIL. The whole `npm run ui`: 690 PASS, 1 FAIL (702 rows, 1200 s): a11y's keyboard walk did not reach the
  disabled Compare formats; fixed with `aria-disabled` (above) and the area `export` check reading it; then `a11y` and
  `export` again: 89 PASS, 0 FAIL.
- Readings: the 12-bit example's results files are 1790 (CSV), 8639 (JSON), 1029 (LaTeX) and 963 (Markdown)
  characters, each equal to the writer's; the Compare CSV of three datasets 4 lines; onehome lists 216 controls, each
  in one place; axe clean in the 10 scans of each of `export-dialog` and `export-data`; `layout` finds nothing cut,
  overlapping or sideways in either at 390, 1024 and 1440 in EN and NB (the Data well scrolls inside at 390, a NOTE).
- **B-JS 250.5 kB** of 251.475 (was 250.4): the links, exportRequest.ts and the Setup head cost a little more than the
  six buttons and the Results card's lazy writer import saved; the Data group and its words are in the dialog's chunk.
- Screenshots (not kept): at 1440 px the dialog opened by the Results card's link at Results CSV, the Figure and Data
  groups, the Compare formats dashed with their reason, the file's name, "39 lines, 1.8 kB" and its first 24 lines;
  at 390 px in Norwegian the Setup sheet with "Kopier oppsettlenke", "Navn på oppsettet…" and "Lagre oppsett" above
  Datasett.

## For E2

- E2 rewrites the results' content (lib/fft/export/results.ts) and adds the report: the Data group shows whatever the
  writers return, so new formats are a `DataFormat`, a line in `dataFile` and two words.
- The Data preview shows the first 24 lines as text; a report (HTML or PDF) would want a preview of its own.
- BL337: drop the unused props of ResultsAndChecks from FftTool.tsx.
- docs/BACKLOG.md still says the FFT's next id is BL336; BL337 is taken now (the coordinator updates the index).
