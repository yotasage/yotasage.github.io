# INL & DNL analyser: milestones, part 7 (phase 10)

Part 7 of [milestones.md](milestones.md) (L0–L15 and R1; the rules for every step at its top hold here too), after
[milestones-5.md](milestones-5.md) (phase 8) and [milestones-6.md](milestones-6.md) (phase 9).

## Phase 10: the Export tab

The owner asked on 2026-12-10 for R28: an **Export** tab beside Analyser and Theory, with a preview, customisation and
presets, SVG, PNG, JPG, PDF, Python and TikZ, where the visitor chooses which plot and data to work with, independent
of the Analyser; today's exports move out of the Analyser ([plan.md](plan.md); it answers R24). The research is in
[notes-E0.md](notes-E0.md), the decisions D80–D95 in [decisions-3.md](decisions-3.md), backlog BL485–BL495. Branch
`inl-dnl-export` in the worktree `E:/repos/yotasage-inl-export` (harness port 3044, `INL_UI_PORT=3044`), merged into `inl-dnl-3` by the
coordinator.

Rules for the phase: **no plotter file changes** (D95): the plotter's presets, setup fields, inspector parts, escapes,
fonts and scene writers are imported unchanged; a step that finds it needs one stops and reports, and the coordinator
asks the FFT coordinator first. Engine steps (models, builders, writers, unit tests, the Python and TeX checks) are
apart from page steps; page steps get less than seems to fit. Each step stays under about 200k tokens (code steps
1,000–3,000 lines). Every page step keeps the whole of `npm run ui` passing, B-JS (area `bjs`) included, updates the
areas whose selectors it moves, the module maps of the files it touches (a new `modules-export-tab.md` for
`lib/inl/exportTab/` and `components/Inl/export/`), its `notes-<step>.md` and its row in plan.md. Every engine step
passes `npm run verify` and `npm run check` in `scripts/harness/inl/`. Unit tests must agree on Node 22 (CLAUDE.md).

### E0 Research and decisions (done 2026-12-10)
The tab's layout, catalogue, presets, formats, state and undo, the bridges from the Analyser, what is removed, waits,
the shared studio kit and B-JS ([notes-E0.md](notes-E0.md)); D80–D95; this file.

### E1 The Export model (engine; about 120k tokens; D82, D85, D87, D90, D95)
New `lib/inl/exportTab/` (framework-free; the *shell* of D95, importing nothing of the rest of `lib/inl/`):
`doc.ts` (`ExportDoc`, `ExportFigure`, `ExportLook`, `ExportFiles`, the source reference by id with name and SHA-256,
limits: 64 figures, 32 saved presets, names 160 characters; pure edits: add, duplicate, remove, move, rename,
set kind options, code, view, trace look, title, labels, legend, size override, in-batch, look fields, files fields,
select; each edit's undo label through a words function, as plotState.ts' `plotUndoLabel`), `history.ts` (a labelled
undo stack of 100, generic), `presets.ts` (look presets Publication, Print in greyscale, Slides 16:9, Poster, As on
screen, each a page `ExportSetup` from lib/plotter/exportPresets.ts plus a look; saved presets: save, rename, delete;
a later edit makes the choice Custom), `palettes.ts` (As in the Analyser, Okabe–Ito, Greyscale with a dash and marker
per trace, Tol bright, Tol muted, Black; `paletteOf(id, n)`; the colour-blind check: protanopia, deuteranopia and
tritanopia by Machado et al. 2009, greyscale by luminance, ΔE00, `closePairs(colours, limit 10)`), `names.ts` (the
file name pattern with `{session}`, `{source}`, `{chart}`, `{code}`, `{preset}`, `{date}`, safe and unique within a
set), `forms.ts` (the session's `export` field and the kept `inl.export.v1`: write, read with every field checked and
bad entries dropped, the figure list matched by kind and source name on a later visit), `catalog.ts` (the chart kinds
of each source type as data, with the availability rules taking a small `SourceFacts` the provider fills: runs, codes,
drift model, auxiliary, ADC mode, pair; a reason key for each disabled kind). The Machado matrices and the Tol schemes
cited in `references.bib` (keys only; the page cites them in E5b).
**Done when** unit tests cover every edit and its label, undo and redo through 100 entries, the forms' round trip and
their refusal of damaged input (fields too long, unknown kinds, 65 figures), the palettes' colours against their
published values, the colour-blind simulation against the paper's worked values (or colour-science's, computed once
by numpy in the harness and stored), ΔE00 against Sharma's test pairs (1e-4), the name pattern on hostile names, the
catalogue on a synth pair, a synth ADC log and a log without runs; a unit test reads every import of
`lib/inl/exportTab/` and finds none from the rest of `lib/inl/`; `npm run verify` passes; B-JS unchanged.

### E2a Chart inputs from the session: results, ADC and the report (engine and page wiring; about 120k tokens; D83)
New `components/Inl/export/inputs/` (plain TypeScript, no React): `results.ts` (`resultsInput(src, kind, opts, words)`
from ResultCharts.tsx's input code: series, guides, carries, polynomials, the comparison, at a size), `adc.ts` (from
adcFigure.ts `adcFigureInput`), `facts.ts` (`sourceFacts(x, sources, adc)` for E1's catalogue), `words.ts` (the chart
words from `t`, shared with the components). ResultCharts.tsx, adcFigure.ts and reportInput.ts call these instead of
their own copies; the screen draws the same lists.
**Done when** a unit test builds every results and ADC kind for every source of a synth pair and a synth ADC log from
a session object filled by the worker core in Node, and its Default SVG equals the one figures.ts wrote before the
move (byte for byte, dates aside); the 29 golden display lists, `pyspec.test.ts`, check-py.mjs and areas `exports`,
`plotview`, `plotlooks`, `adc` and `bjs` of `npm run ui` pass unchanged; B-JS within +0.1 kB.

### E2b Chart inputs from the session: comparisons, architecture, drift and the Sweep (engine and page wiring; about 130k tokens; D83)
`components/Inl/export/inputs/compare.ts` (the bodies of CompareBox.tsx `useCompare`, compareMore.ts `noiseOf` and
`updownOf` as pure functions with the code chosen, not the Analyser's pick), `arch.ts` (ArchBox `useArch`), `drift.ts`
(DriftBox `useDriftView`), `sweep.ts` (a Sweep figure's lanes asked of the worker through the session's `overview`
with a request id and generation of its own, so a reply never reaches the Analyser's Sweep; progress passed on),
`settling.ts` (InspectorSteps' chart for a chosen log and step). The hooks become thin `useMemo`s over them.
**Done when** the unit test of E2a covers every kind of the catalogue (Runs, Up/down, Drift with a code given and with
"Largest spread", Noise, Pair overlaid, side by side and stacked, Logs, Bits, Averaging, Drift model, Auxiliary, the
Sweep from a core request at 315 and 760 units, the settling chart) with the same before-and-after SVG equality;
goldens, check-py.mjs and areas `exports`, `compare`, `noise`, `arch`, `drift`, `codesel`, `overview`, `plotview` and `bjs` pass unchanged; Overview.tsx
and InlTool.tsx stay under 40 kB.

### E3 The look on every figure (engine; about 140k tokens; D86, D87)
lib/inl/plot/frame.ts and legend.ts: optional `FrameInput` fields `title`, `grid` (`none`, `major`, `minor`), `frame`
(`box`, `axes`), `ticks` (`in`, `out`), `labelScale`, `titleScale`, legend places `outside-right`, `below`, `none` and
`columns`; absent fields give today's lists. `components/Inl/export/look.ts` (the provider's side): `lookInput(input,
figure, look)` puts a figure's trace looks, palette, view, labels and the look's frame fields on a family's input;
greyscale adds dashes and markers by trace order. lib/inl/export/pyspec/types.ts and common.ts carry title, grid,
frame, ticks, scales and the new legend places; python.ts writes them (`fig.suptitle` or the axes' title, `ax.grid`,
spines, `tick_params`, the legend outside), staying under 40 kB (split `pyparts.ts` further if needed).
**Done when** the 29 goldens are unchanged without the new fields; a new golden set draws INL, DNL, Runs and the ADC
histogram with every option at IEEE one column and the thesis preset (title, grid major and minor, axes frame, ticks
out, each legend place, each palette) and the unit test checks each option's items (a title text item above the
panels, grid lines in the plot clip only, no frame's top line in `axes`, tick marks outside); check-py.mjs runs the new
cases and finds the same options in matplotlib's JSON (title text, grid visible, spines, tick direction, the legend's
box outside the axes); a contact sheet of the new cases (drawn PNG beside matplotlib's) is looked at; `npm run verify`
passes; B-JS unchanged.

### E4a TikZ/pgfplots (engine; about 130k tokens; D89)
New `lib/inl/export/tikz.ts` (`tikzFile(fig, layout, { stem, inlineLimit })` → `{ tex, dat: { name, text }[] }`):
a `standalone` document, each panel an `axis` at its rectangle with `scale only axis`, the figure's bounding box,
every series kind of `PyFigure` (lines with breaks, steps, bars, histogram, error bars, bands, h/v lines and spans,
points, text and arrows in axis coordinates, the Runs map as `matrix plot*`), looks (colours, widths, dashes, markers,
opacity), legends, log axes, the look's title, grid, frame and ticks; text through lib/plotter/escape.ts `texText`;
data inline up to 20 000 points, else `.dat` files. New harness `scripts/harness/inl/check-tex.mjs` (run by
`npm run check` as its own line): TeX Live found as emsim's check-figure.mjs finds it (PATH, then `C:\texlive\<year>`),
skipped with a note without it.
**Done when** for all 29 golden cases at the Default and IEEE one column, E3's look cases and the hostile-name case:
every coordinate written equals the spec's array (parsed back, relative 1e-12), every document compiles with
`pdflatex -halt-on-error -interaction=nonstopmode -no-shell-escape` with no overfull box or missing character, the
MediaBox is the preset's size within 0.5 pt, the largest case with `.dat` files compiles; a contact sheet of the TikZ
PDFs (rendered by the harness's PDF reader) beside the drawn PNGs is looked at; tikz.ts under 40 kB; `npm run verify`
passes.

### E4b JPG, CSV of the plotted data, one PDF and the batch (engine; about 110k tokens; D88, D90, D91, D92)
New `lib/inl/export/jpgDpi.ts` (a JFIF APP0 density in dpi, read back), `figCsv.ts` (`figureCsv(fig)`: wide when every
series of a panel shares its x, else long; `csvCell`, full precision, hidden traces left out), `pdfBook.ts` (pages
copied into one document with `@cantoo/pdf-lib`, each at its figure's size), `lib/inl/exportTab/batch.ts` (the shell's
runner: a list of file jobs in steps with progress in files and bytes, time left from the rate, cancel that drops
everything; the ZIP by fflate with folders per format or flat, unique names from names.ts, `figures.tex` and
`make_all.py` when those formats are in it), `components/Inl/export/files.ts` (the provider's jobs per format on E2's
inputs with E3's look: figures.ts for PDF, SVG, PNG and the JPG's canvas; python.ts; tikz.ts; figCsv.ts).
**Done when** unit tests: the JPG density read back; the CSV of every golden case read by the plotter's
`parseWaveformText` and equal to the spec's arrays; a three-figure PDF book with three page sizes read back by pdf-lib;
a batch of 12 figures × 7 formats gives the expected names and folders, counts its steps, and a cancel at step 5 gives
nothing; check-py.mjs runs `make_all.py` from an unpacked batch; check-tex.mjs compiles `figures.tex`; `npm run verify`
passes.

### E5a The tab, the Figures list and the preview (page; about 110k tokens; D80, D81, D92, D94)
useTheoryTab.ts generalised to the workspaces `analyser`, `theory`, `export` (`#export`, `exportShown()`, the session's
`workspace: 'export'` in session.ts), InlTitleBar.tsx's third tab (`inl-ws-export`), the frame ExportTab.tsx in the
main chunk (as TheoryTab.tsx) and the part `exportTab` (prefetched at idle after the first result) holding
`components/Inl/export/ExportView.tsx` (the toolbar row in the plotter's markup, the Figures panel with its rows, ⋯
menu, Delete, Data and documents, Add figure ▾ from E1's catalogue with disabled kinds and their reasons, "Add the
chart shown in the Analyser"), `Preview.tsx` (the selected figure at printed size at 96 DPI × the device ratio, Fit and
100 %, the size line, "Drawing the preview…" past 150 ms over the dimmed old drawing, the Sweep's wait with progress, a
figure whose source is gone), the doc held by InlTool (one hook, so it survives tab switches), styles
`styles/InlExportTab.module.css`, words `lib/ui/i18n/inlExportTab*.ts` (EN and NB, registered by the part). Ctrl+E opens
the tab. The Analyser's buttons are not changed yet.
**Done when** a new area `exporttab` (ui-exporttab.mjs) opens the tab by its tab, by `#export` on load and by Ctrl+E,
adds a figure of every catalogue kind on the example pair and an ADC log, sees each preview drawn (canvas size equal to
the layout's pixels at the device ratio, `data-kind`, `data-source`), sees disabled kinds with their reasons, changes
the Analyser's source, tab and zoom and finds the tab's figures unchanged, returns to the Analyser with its state kept
(as area `theory` checks); the three tabs fit the title bar at 390 px in EN and NB; areas `theory`, `a11y`, `parts` and
`bjs` pass; B-JS ≤ +0.6 kB; shots at 1440 and 390 looked at.

### E5b The settings: Figure and Look, presets, undo, session (page; about 110k tokens; D82, D84, D85, D86, D87)
`components/Inl/export/FigurePanel.tsx` (source, kind, kind options, code, lanes and range, axis ranges per panel with
Fit and "Copy the Analyser's zoom", the traces in the plotter's trace rows with a row's press opening its look fields
as TraceInspector.tsx's, title, axis labels with the chart's words as placeholders, legend, notes kept or added as
text, the size override) and `LookPanel.tsx` (the preset choice grouped as page presets through the plotter's
`ExportSetupFields` imported unchanged and look presets and saved presets, text, lines, markers, palette with the
colour-blind check's warning naming the traces, grid, frame, ticks, legend default, background, Save look as preset…),
both in the plotter's `InspectorFrame`, `Section`, `Field`, `Row` and `PlSelect`; the tab's Undo and Redo (its own
stack; Ctrl+Z and Ctrl+Y on the workspace shown); the doc in the session file and in `inl.export.v1`; the shared page
setup read on first use and written on change. The palettes' and the check's sources cited on the tab.
**Done when** area `exporttab` changes every field once and sees the preview change (a data attribute per option), undo
and redo of each with its label, the Analyser's undo untouched by a tab edit and the tab's by an Analyser edit; a saved
session reopened brings the figures, look and saved presets back; a reload brings the look and the batch back by
source name; the colour-blind warning appears for a red and green pair and not for Okabe–Ito; areas `a11y` (the panels'
labels and focus), `contrast` (the new controls ≥ 3:1, text ≥ 4.5:1 in three themes) and `bjs` pass.

### E5c Files, the clipboard, the code views and the phone (page; about 100k tokens; D81, D88, D90, D91, D92)
`FilesPanel.tsx` (formats, DPI, JPG quality, embed and inline limits, the name pattern with a live example, ZIP
layout), the toolbar's Save, Save all ▾ (ZIP, One PDF), Copy ▾ (image, SVG, Python, TikZ, data), the preview's code
modes (Python, TikZ, CSV: read-only text, the first 2 000 lines, Copy), the waits (status line kind `export` and the
tab's own: the step, a bar, time left, Cancel for a batch), Ctrl+S; the data and documents rows saving through
exportRun.ts with their own source picks; the phone layout of D81 (one column, two toolbar lines, the figure picker).
**Done when** area `exporttab` saves each format of one figure and checks the bytes (PDF and SVG size in points, PNG
and JPG pixels and dpi, the Python and TikZ text's first line and data length, the CSV's header), a batch ZIP of three
figures in seven formats with the expected names, One PDF with three pages, Cancel in the middle of a batch with no
download, the copy items (the clipboard read back where Edge allows it, else the status note), every data and document
row with a source other than the Analyser's; at 390 px in EN and NB nothing overflows sideways and every control is
reachable; areas `a11y`, `inventory` and `bjs` pass.

### E6 Out of the Analyser (page; about 90k tokens; D84, D93, D94)
InlTool.tsx: Export ▾ replaced by one **Export** button opening the tab (`inl-export-open`); the view group's export
button (FigureButton.tsx) opens the tab with its chart through E5's "Add the chart shown" path (select instead of a
twin, "Replace with the Analyser's view" offered); File ▾ gains Save session, Open session and Copy settings link
(ExportMenu.tsx's session input and message move with them). Removed: FigureExport.tsx, the part `figExport`,
`FigExportHost`, `openFigExport`, `FigureItems`, ExportMenu.tsx's menu, ExportItems.tsx and the part `exportMenu`,
styles/InlExport.module.css, the words `inl.fig.*` and the moved `inl.exp.*` (EN and NB parity kept); figureRegistry.ts
kept only for which chart the button hands over. The harness's areas `exports`, `inventory`, `parts`, `a11y` and the
shots moved off the old menu and dialog.
**Done when** the whole `npm run ui` passes with no test id of the removed parts left in the harness or the page; the
chart button on every chart kind opens the tab on a figure of that kind and source with the chart's zoom, looks and
notes; File ▾'s session items and link work as before (area `inventory`); B-JS at or under 116.1 kB (W6's); `npm run
verify` passes.

### E7 Checks and docs (about 80k tokens)
The whole `npm run ui`, `npm run check` (check-py.mjs and check-tex.mjs), area `shots` with new sheets of the Export
tab (Figures, each settings tab, a code view, a wait, a figure whose source is gone) in Light, Dark and High Contrast
at 1440, 1024 and 390 in EN and NB, looked at; area `contrast` over the tab; B-JS; `npm run verify`; howto.md's export
section rewritten for the tab; the status note's words; modules maps; the state of phase 10 in plan.md and what is
left in the backlog.
**Done when** every check passes (timing tests that fail under load rerun alone), the sheets are looked at with their
faults fixed or in the backlog, plan.md has "State at the end of phase 10".
