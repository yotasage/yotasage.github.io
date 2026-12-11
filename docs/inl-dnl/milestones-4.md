# INL & DNL analyser: milestones, part 4 (phase 7)

Part 4 of [milestones.md](milestones.md) (L0–L15 and R1; the rules for every step at its top hold here too),
[milestones-2.md](milestones-2.md) (phase 5) and [milestones-3.md](milestones-3.md) (phase 6).

## Phase 7: the owner's test of phases 5 and 6

The owner tested phases 5 and 6 on 2026-12-09 and asked for R18–R22 ([plan.md](plan.md)): theory as a tab in the
title bar, contrast on the panel and headline toggles, drag zoom as in the plotter, a trace inspector with freely
chosen colours, and figure export with Python code and publication presets. The research, the measured contrast and
the reasons are in [notes-P0.md](notes-P0.md), the decisions D49–D56 in [decisions-2.md](decisions-2.md). Branch
`inl-dnl-2`.

Agreed with the FFT plan: R18 follows the FFT's U7 (placement, component, behaviour; notes-P0.md §1 lists where this
tool differs and why). Plotter files are imported, never changed (`exportPresets.ts`, `ExportSetupFields.tsx`,
`escape.ts`, `fonts/`, `ColorSwatchPicker.tsx`, `components/UI/PillTabs.tsx`); a change to one goes through the
coordinator, who asks the FFT coordinator first. Each step is sized under about 150k tokens; page steps get less than
seems to fit. Every page step keeps the whole of `npm run ui` passing, B-JS (area `bjs`) included, updates the areas
whose selectors it moves, the module maps of the files it touches, its `notes-<step>.md` and its row in plan.md. The
owner sees the cheapest wins first: contrast, then the theory tab (after the room it needs), then drag zoom.

### P0 Research and decisions (done 2026-12-09)
The theory tab against the FFT's U7, the contrast measured in three themes, the plotter's drag zoom, the trace
inspector, figure export with Python and presets, B-JS ([notes-P0.md](notes-P0.md)); D49–D56.

### P1 Contrast of the toggles (page; about 60k tokens; D50)
An INL class in `styles/InlShell.module.css` for a pressed toggle (icon `--pl-accent` on `--pl-accent-soft`, 1px
`--pl-accent` border), used instead of PlotterToolbar's `.on` by `inl-toggle-left`, `inl-toggle-right` (InlTool.tsx),
`inl-headline-toggle` (HeadlineSlot.tsx) and the Sweep's fullscreen (OverviewBar.tsx); `.viewBtn[aria-checked='true']`
in InlResults.module.css the same; a failing headline value in Light `color-mix(in srgb, var(--pl-bad) 85%,
var(--pl-ink))`. A new area `contrast` (`scripts/harness/inl/ui-contrast.mjs`, the method of notes-P0.md §2 made a
check): in Light, Dark and High Contrast at 1440 × 900 on the example pair, every listed toggle pressed, not pressed
and hovered, every `[aria-pressed=true]`, `[aria-checked=true]` and `[aria-selected=true]` of the toolbar, the chart
strip and the title bar, and the headline's label, value, rest, sub-line, "—", Pass, Fail and buttons, each colour
composited over its real background.
**Done when** area `contrast` passes: icons and text ≥ 4.5:1, a pressed or checked control told from its neighbour by
a border or background ≥ 3:1, in all three themes, with the table printed (before: 1.20 / 1.30 / 1.28:1); no shared
file changed (`git diff --stat` shows only Inl files, the harness and docs); areas `studio`, `headline`, `a11y` and
`bjs` pass; one shot per theme of the toolbar looked at.

### P2 Room under B-JS: the notes on first use (page; about 110k tokens; D56, BL440)
The notes' code (useChartNotes.tsx, lib/inl/plot/annotate.ts, annotateForm.ts, plotNotes.ts, NoteParts.tsx; about
9 kB gzip) becomes a `lazyPart` `notes`: every chart calls a thin hook from the first load that draws nothing and takes
no press until the part is there; choosing a note tool (Notes ▾, T, A, M), a chart that has notes, a session file or
link with notes, and `prefetchParts` load it (the wait shown after 150 ms); the report and exports load it before they
draw notes.
**Done when** B-JS ≤ 114 kB (area `bjs`, each chunk listed); the 29 chart goldens unchanged; areas `annotate`,
`plotview`, `plotlooks`, `report`, `exports`, `memory` and `parts` pass (a note made, moved, edited, deleted, undone,
saved and opened again, in the report, with `?inlSlowParts=1500` showing the wait); the whole `npm run ui` passes.

### P3 Theory as a tab (page; about 130k tokens; D49)
InlTitleBar.tsx: centred `PillTabs` (imported) "Analyser · Theory" / "Analysator · Teori" (`inl-ws-analyser`,
`inl-ws-theory`) instead of the Theory button, also on a phone (the bottom bar's Theory goes; the title shortened below
about 420 px if it must). A `TheoryTab` frame (replacing TheoryPanel.tsx): the full-width view with the sticky contents
list (chips below 1024 px), one text column ≤ 760 px, topics open, references at the end; `Theory.tsx` still a chunk
on first use. `useTheoryTab.ts` (from useTheoryPanel.ts): `#theory` and `#inl-theory-<topic>` open the tab on load and
`hashchange`; "i", terms and "More on …" open it at their section (one pushed history entry), Back, the first tab and
Escape return with the focus on the opener; the analyser kept laid out under the view (`visibility: hidden`, `inert`,
its key handlers off); the session file's optional `workspace`. styles/InlTheory.module.css and InlShell.module.css
(the panel's frame removed). Words `inl.ws.*`. design.md, ux.md and modules-page-theory.md.
**Done when** area `theory` is rewritten for the tab and passes: every "i", term, hint link and theory contents entry
opens the tab at its topic with the heading focused, and Back, the first tab and Escape each return with the focus on
the opener; the Sweep's view (`data-view-panels`), the shown chart tab, the rail's and the dock's scroll, a selection
and the undo label are identical before and after a round trip, and the worker gets no request during it; a reload on
`#theory` and on `#inl-theory-bits` opens the tab there; a session saved on the tab opens it, older sessions open the
analyser byte for byte; at 1440, 1024, 390 and 360 px in EN and NB the tabs fit the title bar without wrapping and the
text column is at most 760 px; area `inventory` updated; B-JS ≤ 116 kB; the whole `npm run ui` passes.

### P4 Drag zoom (engine and page; about 110k tokens; D51)
`lib/inl/plot/view.ts`: `dragZoomAxes(panels, start, end)` (from the plot area both axes, from the x-axis strip x
only, from the y-axis strip y only, across panels x only; a side under `BOX_MIN_PX` leaves its axis) with a unit test
against `lib/plotter/interaction.ts` `resolveBoxZoomRect` on random drags. `components/Inl/usePlotView.ts`: right-drag
box zoom in every tool on every chart (Alt out), a plain left drag on empty plot area in Select box-zooms on every chart
but the Sweep (mouse and pen only; a press under the threshold stays a click), an axis-strip drag pans that axis, the
browser's menu suppressed over plot areas only, the first drag zoom's hint; Overview.tsx: right-drag zooms time, its
plain drag keeps the range. ViewTools' tooltips, the key map's rows (`inl.keys.*`), ux.md.
**Done when** area `plotview` adds and passes: on Transfer, INL, DNL, the histogram, a More ▾ chart and an ADC chart a
left drag and a right drag each zoom exactly to the box (`data-view-panels` against the pixels dragged), from each axis
strip one axis only, across the transfer's two panels x only, Alt out, one zoom-history entry each (B returns), a
click still picks its code, a legend drag and a note drag still move them; on the Sweep a plain drag still sets the
range and a right-drag zooms time; one finger in Select on 390 × 844 neither zooms nor pans, two fingers do; the
`npm test` unit test passes; B-JS ≤ 116.3 kB; the whole `npm run ui` passes.

### P5a Trace looks (engine; about 100k tokens; D53)
`lib/inl/plot/frame.ts`: `TraceStyle` gains `width`, `dash`, `marker`, `markerSize`, `opacity`, `label`; `restyle(item,
style, kind)` in `TraceSink.put` (stroke width and dash on a trace's lines, alpha multiplied, markers added at a line's
points or replacing a points trace's symbol); `lib/inl/plot/legend.ts` draws the swatch with the same look and the
legend name from `label`; `plotState.ts`: setters, the kind `*` (every chart) merged under a kind's own look, the forms
(session `plots`, kept `looksText`, caps; the link unchanged), undo labels `inl.undo.traceWidth|traceDash|traceMarker|
traceOpacity|traceName|traceReset` (EN and NB); the session reader takes `colours` as an index or a hex colour.
**Done when** the 29 goldens are unchanged with no style and with explicit defaults; on every golden case and trace
each property changes only that trace's items and exactly in that property (width, dash, alpha, markers counted), and
the legend's swatch matches; a bad stored look loses only its bad fields; an old session and kept record read and write
byte for byte; the link's text is unchanged by the new fields; `npm test`, `npm run typecheck`, `npm run check:repo`,
the harness `npm run check` pass.

### P5b The trace inspector (page; about 140k tokens; D52)
The Inspector's section **Trace** (`inl-trace-inspector`, `data-trace`, `data-scope`) at its top, its body a lazy part
`look` (`TraceInspector.tsx`, styles in InlSettings.module.css): colour (SwatchPart: swatches and any colour),
width, line style, markers and size, opacity, legend name, shown in this chart, scope (every chart / only this chart)
for a log's trace, reset; only the fields its kind draws. Opened by the log's swatch in Logs (stepping removed), the
legend swatch popover's "More…", a double-click on a legend name and "Properties…" on each Traces ▾ row (TracesMenu.tsx,
useChartLegend.tsx, LogsPanel.tsx, plotLooks.ts, InlInspector.tsx); on a phone the Setup sheet. Undo, session, kept
settings as P5a. Words in lib/ui/i18n/inlLooks.ts.
**Done when** area `plotlooks` adds and passes: from each opening the section names its trace; a typed hex colour, a
picked swatch, a width, a dash, a marker and an opacity show on the chart, its legend, Traces ▾, a PNG/SVG/PDF export
and the report; each change is one undo entry with its label (undo and redo restore it); a log's look shows in the
Sweep, the Logs comparison and Noise, and "only in this chart" leaves the others; the looks survive a reload (kept)
and a session file's round trip; keyboard and axe pass in the three themes; B-JS ≤ 116.6 kB (the body loaded on first
use, the wait shown with `?inlSlowParts=1500`); the whole `npm run ui` passes.

### P6a Python figures: the writer and the main charts (engine; about 130k tokens; D55)
`lib/inl/export/pyspec/types.ts` (`PyFigure`: panels with share, labels and units, limits from the view, log and
categorical axes; series kinds line, step, bars, errorbar, band, hline, vline, points, text, each with its data and
the trace's looks; notes; legend place), `pyspec/results.ts` (Transfer with its residual, INL, DNL, histogram, from the
inputs of `lib/inl/chart/results.ts`), `pyspec/adc.ts` (ADC histogram and transitions), `lib/inl/export/python.ts`
(the script: imports, rcParams from an `ExportSetup` of `lib/plotter/exportPresets.ts` (figsize, font sizes, line
widths, STIXGeneral with mathtext `stix` or `cmr10` with `cm`), the data as numpy arrays through
`lib/plotter/escape.ts` `pyNum`/`pyStr`/`pyColour` or read from a CSV beside it over 1 MB, `savefig` PDF and PNG at the
DPI, the `INL_PY_CHECK=1` branch printing each artist's data as JSON). `scripts/harness/inl/check-py.mjs` (run by
`npm run check`): every golden case of these kinds at the Default and IEEE one-column presets, run with
`INL_PY_PYTHON`, else `C:\Python314\python.exe`, else PATH (`-I -E`, `MPLBACKEND=Agg`, a time limit), skipped with a
note where Python or matplotlib is missing.
**Done when** each artist's data equals the spec (relative 1e-12) and the spec's arrays the chart input's series; the
PNG is the preset's pixel size ± 1 and the figure's size in inches the preset's; hidden traces are absent, looks and
views applied (colour, width, dash, marker, alpha, limits checked in the JSON); a hostile name (quotes, `$`, newline)
stays text; the CSV form reads back equal; `npm test`, `npm run typecheck`, `npm run check:repo` and the harness
`npm run check` pass; one contact sheet of matplotlib's PNGs beside the site's PNGs looked at.

### P6b Python for the other charts; drawn formats at a preset (engine; D54, D55)
Split by the coordinator (2026-12-09) into P6b-1 and P6b-2: the two halves share no code, and P6a's faults on its
contact sheet add work to the Python half.

### P6b-1 Python for the other charts, and P6a's faults (engine; about 110k tokens; D55)
`pyspec/compare.ts` (runs with the map, up/down, logs, pair, drift), `pyspec/more.ts` (noise, bits, averaging, drift
model, auxiliary), `pyspec/sweep.ts` (the drawn envelope of the view, its readings as CSV up to 200 000), on P6a's
`SeriesSink` pattern. Fixes of what P6a's contact sheet showed: the Default's text too small to read (check the sheet
was made after P6a's change of the Default's scale), at IEEE one column the legend covering data on busy charts (INL
with polynomials, DNL with carries, the histogram, the ADC transitions), the note boxes of the styled ADC cases drawn
outside the axes, and long legend names pushing into the plot.
**Done when** check-py covers all 29 golden cases at Default and IEEE one column as P6a's bar (artists equal to the
spec at 1e-12, the spec's arrays equal to the input's fields, sizes, looks, limits, hidden traces absent); the check
JSON gives each legend's and note's box in figure pixels, and in every case no legend box covers a data point or line
vertex and every note box lies inside the figure; a contact sheet of all 29 kinds at both presets is looked at; `npm
test`, typecheck, check:repo and `npm run check` pass.

### P6b-2 Drawn formats at a preset (engine; about 90k tokens; D54)
`lib/inl/export/figures.ts`: a figure built at an `ExportSetup`'s layout (`ptPerUnit = textPt / 10`, figure units,
lines scaled so the widest trace is the preset's, STIX Two Text or CMU Serif, PNG at the DPI capped at 8192 px), the
Default preset giving today's files exactly; `components/Inl/figureRegistry.ts` builders take a size.
**Done when** an IEEE one-column PDF of each kind is 252 × 180 pt with its ticks at 8 pt (read back from the file) and
the Default's PDF, SVG and PNG equal today's byte for byte; every kind at IEEE one column is looked at on a contact
sheet and what overlaps is fixed or put in the backlog; `npm test`, typecheck, check:repo and `npm run check` pass.

### P6c-1 Room under B-JS for the dialog (page; about 70k tokens; D56)
Split from P6c by the coordinator (2026-12-09): B-JS is 117.5 of 120 kB and P6c's target is ≤ 116.8 kB, so the room
comes first in a step of its own. Candidates (notes-P5b.md "For P6–P7"): P5a's `restyle`/`lineMarkers` and the legend's
look drawing loaded only when a chart has a look set (a chart with no look draws the same list without them, P5a's
goldens), and the Export menu's items as a lazy part that P6c-2 then extends.
**Done when** B-JS ≤ 116.3 kB (area `bjs`, each chunk listed); the 29 chart goldens unchanged with and without looks;
areas `plotlooks`, `exports`, `report`, `parts` and `bjs` pass, with `?inlSlowParts=1500` showing the wait where a
part now loads; the whole `npm run ui` passes.

### P6c-2 The export dialog (page; about 140k tokens; D54)
`components/Inl/FigureExport.tsx` (lazy part `figExport`): "Figure for publication…" from each chart's export button
(`inl-chart-export`, `inl-adc-export`) and Export ▾'s figures; the plotter's `ExportSetupFields` (with its words'
register module) and setup shared through `loadSetup`/`saveSetup`; a preview that is the PNG's drawing at 96 DPI ×
the device ratio at its printed size; formats PNG, SVG, PDF, Python, ZIP (PDF, SVG, PNG, `.py`, `_data.csv`, through
fflate as the site already has it) and Copy Python; the wait shown with progress for the ZIP. Styles in
InlResults.module.css or a new `InlExport.module.css`; words `inl.fig.*` in a new `lib/ui/i18n/inlFig.ts` (EN, NB).
**Done when** area `exports` adds and passes: for the INL chart, a More ▾ chart, an ADC chart and the Sweep each format
of the IEEE one-column preset downloads (PNG at its pixel size and DPI, SVG 252 pt wide, PDF 252 × 180 pt, the `.py`
running as check-py does, the ZIP's five files), the preview equals the PNG at 96 DPI, Copy Python puts the same script
on the clipboard, the setup survives a reload and is the plotter's (`ys.plotter.exportSetup.v1`), Reset returns to the
Default, Norwegian at 390 px fits; keyboard and axe pass; B-JS ≤ 116.8 kB; the whole `npm run ui` passes.

### P7 Checks (harness and docs; about 100k tokens)
The whole `npm run ui` with its count; area `shots` gains the theory tab, the trace inspector and the export dialog in
Light, Dark and High Contrast at 1440, 1024 and 390 in EN and NB, and its contact sheets are looked at; area `contrast`
over the new parts; B-JS; `npm run verify`; the docs (howto.md, ux.md, design.md, the module maps, the status note at
the top of the page, plan.md's "State at the end of phase 7").
Also (agreed with the FFT coordinator, 2026-12-09): a note marker's leader is **dashed while its label sits in its automatic place and solid once the user has dragged it**, the rule the FFT and the plotter take in the FFT's U8c; flip `lib/inl/plot/annotate.ts` (the `moved ? { dash } : {}` at about line 219) and update the goldens and area `annotate` that the change moves.
**Done when** the whole `npm run ui` passes, `shots` is looked at, B-JS ≤ 120 kB with the number recorded, `npm run
verify` passes, and plan.md's state paragraph names what waits for the owner (the five questions of notes-P0.md §8).
