# INL & DNL analyser: milestones, part 2 (phase 5)

Part 2 of [milestones.md](milestones.md) (L0–L15 and R1 are there; the rules for every step at its top hold here too). Phase 6 is in [milestones-3.md](milestones-3.md).

## Phase 5: studio rework (owner's test, 2026-12-08)

The owner tested R1 on the dev server and asked for R13–R16 (plan.md). At 1440×900 with A0 and B0 paired, the stage
showed the two raw sweeps (A and B apart) over half the height, the INL chart cut off below them, the tiles and FoMs
only after scrolling, the Inspector (settings) on the right, the theory below the whole tool, and charts without zoom,
pan, legends or colours. Model: the FFT tool's studio (branch `fft`, its U1c: title bar, toolbar row, Data & Setup |
plot | Results, dock, Theory as a panel over Results from the title bar and each number's "i") and its U2a (every plot
drawn through the plotter's scene as a figure; this tool keeps its own display lists instead, D35).

Agreed with the FFT plan: phase 5 adds and changes nothing under `lib/plotter/`; it builds on what is on this branch
(display-list types and writers, `ColorSwatchPicker`, the `PlotAnnotation` type, the wheel and key rules) and never
imports or copies the `fft` branch's code. BL413 unifies `lib/inl/plot/view.ts` with the FFT's after both merges.

The research and the reasons are in [notes-V0.md](notes-V0.md) and D27–D37 in [decisions.md](decisions.md). Each step
below is sized under about 150k tokens; page steps get less than seems to fit. Every page step updates the `npm run
ui` areas whose selectors it moves (notes-V0.md §7 lists the test ids) and keeps the whole of `npm run ui` passing.

### V0 Research (done 2026-12-08)
Read the plotter's figure, scene, pointer helpers, annotation, legend and colour parts, the FFT branch's shell and
figure notes, and this tool's page and charts. Wrote notes-V0.md (layout spec with sizes at 1440×900, 1280×800 and
phone; the rail's FoMs per source; the Theory panel; the differential sweep; each chart kind against the figure model;
the interaction layer and its state; this split) and D27–D37.

### V1a Studio regions (page)
Logs & Setup on the left (`inl-left`: LogsPanel, then InlInspector's sections in one column; `inl-inspector` kept),
the Results rail on the right (`inl-results`, today's ResultTiles groups and the ADC tiles moved as they are), the
stage holding one chart with the overview moved into it as the **Sweep** tab (`inl-chart-tab-sweep`, its `inl-ov-*`
ids kept, the minimap of D29), today's chart tabs above the charts for now; `inl.layout.v2` with D28's widths and the
medium mode keeping the rail in the grid; `inl-toggle-right` opens the rail, `inl-toggle-left` the left column; stage
fullscreen (`F`, `inl-ov-fullscreen`).
**Done when** at 1440×900 and 1280×800 with A0 and B0 paired the chart and its tabs are on screen without scrolling the
page or the stage, the rail shows max |INL| and |DNL| without scrolling, every Inspector section opens in the left
column, the Sweep tab does what the overview did; areas shell, overview, settings, tables and memory pass with their
selectors moved; `npm run verify` passes.

### V1b Tab strip and source switch (page)
The strip: Sweep, Transfer, INL, DNL, Histogram (ADC: Sweep, Histogram, Transitions with `inl-adc-tab-*` and
`inl-adc-chart` kept), More ▾ (`inl-chart-more`, items `inl-chart-tab-<k>`, the chosen extra shown as a tab), Show ▾
(`inl-chart-show`, the chart's checkboxes with their ids), the figure export at the end. The source switch in the
toolbar row (`inl-chart-source`, D31) drives the chart and the rail; `inl-adc-log` and the ADC box frame go. A harness
helper `chartTab(page, k)`.
**Done when** every chart kind is reachable from the strip at 1280 px in EN and NB on one 32 px row, the source switch
changes chart and rail together for the pair, A, B and an ADC log, and areas results, compare, noise, arch, drift, adc
and exports pass.

### V1c The Results rail (page)
`components/Inl/resultsRail.ts` (pure, unit-tested: rows per source, common and folded, the missing-codes row from the
table's steps and the levels' `missing` reports) and `ResultsRail.tsx`: groups per source with today's ids and `data-k`
(the shown one open, the others one line each), the limits verdict, the selected-code block, "More figures ▸" (open
state kept), What stands out (hints moved from the dock's Notes, first three, "All (n)"), the warnings count opening
Notes; each value opens its chart at its code (`chartLink.ts`), each label a TermLink, each "i" a Theory link.
**Done when** at 1280×800 and 1440×900 with A0 and B0 paired the common FoMs of D32 (max |INL| and |DNL| with code and
bar, missing codes, monotonic, offset, gain, LSB, effective resolution) are visible without scrolling; each row's
click opens its chart with its code picked (checked for every common row); an ADC log shows its rows; areas results,
theory, adc and arch pass.

### V1d Theory panel, narrow and phone, inventory (page)
`TheoryPanel` (frame in the main chunk, `Theory.tsx` lazy; `inl-theory-open`, `-close`, `-full`) over the rail as
D33, opened by the title bar, every "i", every TermLink and `#inl-theory-<topic>`; the `<details>` under the tool
gone. Below 1024 px the headline strip (`inl-headline`); on a phone the chart first (300 px), the strip, sheets for
Setup, Results, Dock and Theory (`inl-sheet-theory`). A new area `inventory` lists every control and readout of R1's
page (notes-V0.md §2 and §7) and finds each in its new place.
**Done when** the Theory panel opens at the right topic from every "i" and TermLink with the focus in it and back on
Escape, the chart stays in view beside it at 1440 px; at 390×844 the chart and the four headline FoMs show without
scrolling and every sheet opens; area inventory finds everything; areas theory, a11y and a11y-keys pass (axe in all
three themes).

### V2a Differential sweep (engine)
`lib/inl/pairSweep.ts` (D34: `pair:diff`, `pair:cm` log views on P's times, nearest N reading within `pairWithin`,
NaN elsewhere, flags joined), `lib/inl/worker/coreOverview.ts` (the overview serving moved out of `core.ts`, the sweep
cache), the `pair:*` lane ids accepted by the overview request.
**Done when** unit tests show, on `synth-owner`, every paired visit's mean of `pair:diff` over its P range equal to
`PairedVisit.diff` within 10⁻¹² relative (visits without clipping) or within its `diffSe` (with clipping); the cache is
rebuilt when the clock or `pairWithin` changes and not otherwise; B-SWEEP ≤ 300 ms at 10 M readings per side (`npm run
check -- --perf`); `core.ts` under 40 kB; `npm run check` and `npm test` pass.

### V2b Differential sweep (page)
With a pair, the Sweep tab draws A − B as its main lane, with P, N and CM as traces that can be shown (a lane each,
hidden by default but P and N listed); run bands, range drag, exclusions, flags and the tip work on it; accepting a
pair switches the stage once to the Sweep tab (D30). Without a pair, as today.
**Done when** the harness compares the drawn diff lane (at a zoom drawing points) with the core's `pair:diff` values
for A0 and B0, a range dragged on the diff lane gives the same selection as on A, the run bands line up with P's runs,
and areas overview and shell pass.

### V3a Charts on a frame, first part (engine)
`lib/inl/plot/frame.ts` (`ChartView`, `ChartStyle`, `ChartTrace`, `ChartPanel`, the plot-area clip) and `legend.ts`
(legend items and their hit rects, the corner with least data); `results.ts`, `adc.ts` and `arch.ts` take a view and a
style and return their traces and panels (D35).
**Done when** with the default view and style each chart's display list is identical to R1's (a golden of every kind
on the fixtures, compared item by item); a hidden trace removes exactly its items, a colour changes exactly its items,
a domain shows only that range inside the clip; the figure exports unchanged; `npm test` and `npm run check` pass; no
file over 40 kB.

### V3b Charts on a frame, second part (engine)
`compare.ts` split first (31 kB; the heat map and the panels' layout in their own modules), then `compare`, `noise.ts`,
`driftfit.ts` and `overview.ts` (lanes as traces `log:<id>`, `diff`, `cm`) on the frame.
**Done when** as V3a for these kinds.

### V4a Views and plot state (engine)
`lib/inl/plot/view.ts` (zoom around a point per axis, pan by pixels, box zoom and Alt-zoom-out, fit, Y fit over the X
in view, back and forward at most 50 per chart key; linear and log axes) and `plotState.ts` (the `plots` state of
D37: views, styles, legend places, annotations; its session-file form with old files read without it, the link's
short form, kept settings beside `prefs.ts`'s view prefs, undo labels).
**Done when** unit tests show the pan and zoom maths equal to the plotter's `panDomainByPixels` and
`zoomDomainAroundPx` over random linear and log domains (within 10⁻¹² relative), box zoom and history round trips,
and the session, link and prefs forms read back what they wrote; `npm test` passes.

### V4b Zoom, pan, legend and colours (page)
`usePlotView` on every chart canvas (Sweep included): the wheel map, the tools (`inl-tool-v|h|z`), Space and
middle-drag pan, double-click and `R` fit, `Y`, `B`/`Shift+B`, `+`/`-`, the Fit/Back/Forward buttons (`inl-fit`,
`inl-view-back`, `inl-view-fwd`), touch pan and pinch; the legend in the canvas (click hides, swatch opens
`ColorSwatchPicker`, drag moves it) and Traces ▾ (`inl-chart-traces`); hidden traces, colours and legend place undoable
and kept; the key map lists the new keys; exports as on screen.
Split by the coordinator (2026-12-08) into **V4b-1** (views: `usePlotView` on every chart canvas, Sweep included with
the worker's envelopes over the zoomed span, the wheel map and hint, the tools `V`/`H`/`Z`, Space and middle-drag pan,
fit, `Y`, Back/Forward and their buttons, `+`/`-`, touch, the key map; exports as on screen; area `plotview` for those
parts; B-PAN) and **V4b-2** (looks: the page passes stable trace ids and EN/NB `names`, the legend in the canvas with
hide, colour and drag, Traces ▾, the look undo, the session file, link and kept settings of D37; exports and area
`plotview` extended for the looks). Each is done when its share of the list below holds.
**Done when** a new area `plotview` shows on every chart kind: plain wheel changes nothing and shows the hint,
Ctrl+wheel and Shift+wheel zoom and pan around the pointer, box zoom gives the boxed domain, Back and Forward and fit
work, a hidden trace is gone from the chart and its SVG export, a colour shows in both, undo brings both back, a
session file and a reload keep what D37 says; B-PAN (p95 frame ≤ 16 ms) holds at 10 M on the Sweep tab; areas exports
and a11y-keys pass.

### V5a Annotations (engine)
`lib/inl/plot/annotate.ts`: the plotter's `PlotAnnotation` (text box, arrow) and a code marker (pinned to a code of a
trace, its label the code and the value there), their display items in the plot area, hit tests with the plotter's
handles (body, tip, tail) and sizes, in `plots` per chart key.
**Done when** unit tests cover drawing at a zoom, hit tests on every handle, a code marker following its trace when the
values change, and the session round trip; `npm test` passes.

### V5b Annotations (page)
Tools Text `T`, Arrow `A`, Marker `M` (`inl-tool-t|a|m`), the inline editor, drag by handle, Delete, colour and size in
a small popover, undo for each; in figure exports and the report on their charts.
**Done when** a new area `annotate` places, edits, moves and deletes each kind on INL, DNL and Sweep, finds them in the
SVG and PDF exports and the report, undoes each, and reads them back from a session file; areas exports and report
pass.

### V6 Checks and polish
Split by the coordinator (2026-12-09) into **V6a** (polish and docs: the faults the coordinator saw in the V4b-2 and
V5b screenshots: at 390 px the tab strip runs off screen with Show ▾ cut; the Sweep has a "Traces" checkbox row and
Traces ▾, two controls of one name; without a pair the Sweep's zoom row (+, −, Show all, fullscreen) wraps to a
second line at 1440 px; the hover readout covers the legend in the top right; long legends overflow (BL430); then
the docs below) and **V6b** (the final run, the shots looked at through contact sheets, the budgets and the R14
check). V6a's areas pass and the whole `npm run ui` passes; V6b is done when the list below holds.
Every area of `npm run ui` passes on the new layout; shots in Light, Dark and High Contrast at 1440, 1280, 1024 and 390,
EN and NB, looked at; the module maps (modules.md, modules-page.md, modules-harness.md), design.md and ux.md (the new
regions, the rail, the tools and keys), howto.md and the status note updated; B-JS ≤ 120 kB and B-OWNER held.
**Done when** all of that, with the R14 no-scroll check and the inventory area in the final run.

### V6c One-code charts (page; owner, 2026-12-09)
The owner: on the Drift chart "only a single code is shown but it is not clear and easy to change which code is
plotted". Drift (the picked code, else the largest run-to-run spread), Averaging (the picked code, else mid-scale) and
Auxiliary (the same) show one code, and only a pick on another chart changes it. A code selector in each one's chart
head (`inl-code-prev`, `inl-code-next`, `inl-code-field`, Drift's `inl-code-spread`): steps through the codes with data,
a typed code, back to the suggested code; the chart's title says which code and why; Page Up/Down step while the chart
has focus (key map). It sets the page's one pick (undo and session as a pick is today), so INL and DNL follow.
**Done when** an area checks on each of the three charts that ◀, ▶, a typed code and Page Up/Down change the shown code
(the chart's `data-drift-code` or equivalent and its title), that a code without data is refused with a reason, that
INL's pick follows, and at 390 px the selector fits; the whole `npm run ui` passes.

### V6d B-JS (page; BL438)
The page's first-load JS was 200.7 kB gzip at V6b against B-JS ≤ 120 kB (112.8 kB at L10, not measured since). Load on
first use what the first view does not need (the More ▾ charts and their data, notes, the legend's colour picker,
Customize-style dialogs, exports, the theory panel's frame if heavy), and make the measurement part of `npm run ui` (or
`check:repo`) so passing the budget fails a check.
**Done when** B-JS ≤ 120 kB measured as performance.md says, every chart still opens (with a wait shown when its chunk
loads longer than 150 ms), B-OWNER holds, and the whole `npm run ui` passes.
