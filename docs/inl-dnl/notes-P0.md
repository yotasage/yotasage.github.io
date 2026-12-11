# INL & DNL analyser: notes of step P0 (phase 7 research)

Step P0 of [milestones-4.md](milestones-4.md), 2026-12-09, on `inl-dnl-2`. The owner tested phases 5 and 6 and asked
for R18–R22 ([plan.md](plan.md)). This file holds what was found, what was decided (D49–D56 in
[decisions-2.md](decisions-2.md); D33 in [decisions.md](decisions.md) is marked as amended), the owner questions with the defaults taken, and the risks. No code was changed.

## 1. R18: Theory as a tab in the title bar

**Today** (D33, V1d): `TheoryPanel.tsx` is a non-modal dialog over the Results rail (`max(480px, var(--inl-right))`,
Full width, ×), its content `Theory.tsx` loaded by `next/dynamic` on first opening; `useTheoryPanel.ts` catches every
`a[href^="#inl-theory"]` (TermLink, the rail's "i" `inl-rail-info`, the hints' "More on …", the theory's contents) and
the hash on load and `hashchange`; the title bar's `inl-theory-open` toggles it; the phone bar's `inl-sheet-theory`
opens it full screen ([modules-page-theory.md](modules-page-theory.md)).

**The other tools.** The plotter's title bar (`components/Plotter/PlotterTitleBar.tsx`) puts `PillTabs` (Workbench ·
Examples · Guide) in `.titleTabs` after the title (PlotterShell.module.css: tabs 24 px high, `--pl-text-s`). The Smith
chart and the EM simulation use `ToolHeader` with workspaces (Workbench · Learn · Theory; Smith's Theory has PillTabs
Theory · References inside) and keep the workbench mounted with `hidden`. The FFT's D22 kept theory as a panel; the
owner asked the FFT for the same tab, and its coordinator's plan for it (FFT step U7) is **the default here**, so both
studio tools look and behave the same (coordinators, 2026-12-09). Only the label is each tool's own noun.

**Decision (D49), U7's points as taken:**
- **Centred workspace tabs in the studio title bar** by the site's `components/UI/PillTabs.tsx`, imported as
  `ToolHeader` does (nothing shared changes), replacing the Theory button: **"Analyser · Theory"**, NB
  **"Analysator · Teori"**. This page calls itself "INL & DNL analyser" (British spelling, as all its words), so the
  first tab is "Analyser", not the FFT's "Analyzer"; NB "Analysator" is the word its Norwegian texts already use for
  the tool (its NB name "INL- og DNL-analyse" names the analysis, so "Analyse" would read as "Analysis"). Test ids
  `inl-ws-analyser`, `inl-ws-theory`.
- **Theory is a full-width page view** under the title bar: a sticky contents list on the left at ≥ 1024 px (the seven
  topics and References, the topic in view marked), one text column of at most about 760 px, the topics open (their
  `<details>` open by default here, ids `inl-theory-<topic>` kept), equations scrolling sideways on their own, the
  references at the end (`inl-theory-refs`); below 1024 px the contents list is a row of chips at the top.
- **The analyser stays mounted but hidden**, so the worker, state, views, zoom history, undo, selections, scroll and
  the dock are kept. The analyser's document key handlers (`installViewKeys`, `installNoteKeys`, InlTool's keys, `?`)
  do nothing while Theory shows (one flag read by each).
- **In the link and the session:** the address shows `#theory` on the tab and `#inl-theory-<topic>` at a topic; either
  opens the tab on load and on `hashchange`, and a reload keeps it. The session file gains an optional `workspace`
  (and topic), written only when Theory shows, read leniently (old files and the analyser as before, byte for byte).
- **"i" buttons and terms** (TermLink, the rail's "i", the hints' "More on …") open the tab at their section and focus
  its heading. Opened from a link, one history entry is pushed, so the browser's **Back** returns; the **first tab**
  returns too; the focus goes back to the opener, else to `inl-ws-analyser`. Switching with the tabs replaces the entry.
- **The phone shows the same two tabs in its top bar.** The bottom bar's Theory button goes (one home). To fit 360–390
  px the session name hides there (as now) and the title may shorten to "INL & DNL" below about 420 px, the full name
  kept for screen readers; P3 measures it at 360 and 390 px in EN and NB.
- Not an edit: no undo entry. **Removed:** TheoryPanel.tsx, Full width (`inl-theory-full`), `.theoryPanel` and its
  frame CSS; `inl-theory-panel`, `inl-theory-full`, `inl-theory-close`, `inl-theory-open`, `inl-sheet-theory` leave the
  inventory (area `inventory` updated), the new ids join it; `useTheoryPanel.ts` becomes `useTheoryTab.ts` (the same
  document listener, a workspace state instead of a panel).
- **B-JS:** PillTabs (5.6 kB source, about 1.5–2 kB gzip, not in the first load today) does not fit the 1.0 kB left,
  so the tab is built in **P3, after P2 makes room** (§6); `Theory.tsx`, KaTeX and the bibliography stay a chunk loaded
  on first opening with the wait shown (lazyPart's 150 ms rule). Budget for P3: ≤ +2.0 kB net (the panel frame goes).
- D33 is marked amended in decisions.md; design.md's "Theory panel" and ux.md's theory rows change with step P3.

**Where R18 here differs from U7** (for the coordinators to agree before either branch builds):
1. *Label:* "Analyser" / "Analysator" (each tool its own noun: settled by the FFT coordinator).
2. *How "hidden" is done:* the analyser is kept **laid out** under the theory view with `visibility: hidden` and
   `inert`, not `display: none` / `hidden`. Reason: every chart here has a ResizeObserver; at 0 × 0 the canvases are
   reset and the Sweep asks the worker for a new envelope on return; staying laid out keeps the canvases and asks
   nothing. Behaviour is the same; if the FFT uses `hidden`, either is fine to agree on.
3. *Topic hashes:* besides `#theory`, a topic is `#inl-theory-<topic>`, the ids every rail "i", term and the harness
   already use since L14a (renaming them would gain nothing).
4. *Session file:* the workspace is written only when Theory shows; this tool saves sessions from the analyser's
   Export ▾, so in practice a saved session opens the analyser unless saved by a key while on Theory.
5. *Additions not in U7:* Escape (outside a field) also returns, and a "← Back to the analyser" link at the top of the
   text; both small, offered to the FFT, dropped here if the coordinators prefer exactly U7.

## 2. R19: contrast, measured

**Method.** The owner's dev server on port 3000, Edge headless through the plotter harness's `playwright-core`, at
1440 × 900 with the example pair in Light, Dark and High Contrast: each control's computed colour composited over its
real background (every ancestor's background, alpha included), WCAG 2.x ratios; then each toggle flipped and measured
again, and hovered. The script was a scratch file; P1 turns it into a harness area.

**The fault.** The three toolbar toggles that show and hide the panels and the headline (`inl-toggle-left`,
`inl-toggle-right`, `inl-headline-toggle` in HeadlineSlot.tsx) and the Sweep's fullscreen (`OverviewBar.tsx`) use
`PlotterToolbar.module.css`'s `.on`, which sets `color: var(--pl-accent-ink)` on `background: var(--pl-accent-soft)`.
`--ds-accent-ink` is the ink for text **on a solid accent** (white in Light, near-black in Dark, black in HC), so on the
11–16 % tint it nearly vanishes. All three are pressed by default (panels and strip shown), which is what the owner
sees. The border is the plotter's fixed green `--pl-green-line` (#10b98173), not this page's magenta accent.

| Control, state | Theme | Icon on background | Ratio | Background vs toolbar | Border vs toolbar |
|---|---|---|---|---|---|
| panel/headline toggle, pressed (default) | Light | #ffffff on #f5e6f6 | **1.20** | 1.20 | 1.54 (green) |
| same | Dark | #081221 on #35233a | **1.30** | 1.28 | 2.38 |
| same | HC | #000000 on #242000 | **1.28** | 1.28 | 2.31 |
| same, not pressed | Light / Dark / HC | ink-2 on panel | 7.58 / 7.24 / 19.26 | 1.0 | none |
| same, hovered | Light / Dark / HC | ink on well-hover | 14.77 / 14.38 / 15.91 | 1.21 / 1.24 / 1.32 | none |
| view tool checked (`.viewBtn[aria-checked]`, InlResults) | Light | accent on panel-raised (#fff on #fff panel) | 6.32 | 1.0 | 1.19 (`--pl-line`) |

So the pressed icon is invisible (1.2–1.3:1 against 4.5 wanted, 3:1 the minimum for an icon) and pressed differs from
not pressed by colour alone at 1.2:1. The view tools' checked state (Select, Pan, Zoom box) is told apart only by the
icon's hue.

**The headline's figures pass everywhere**, well above the minimum: value 17.85 / 17.77 / 21.0, label, value's rest
and sub-line (ink-2) 7.58 / 7.24 / 19.26, "—" (ink-3) 6.39 / 6.32 / 14.17, Pass verdict 5.91 / 11.24 / 13.84, Fail
verdict 6.59 / 8.05 / 9.19, a failing value (`--pl-bad`, large text) 4.83 / 6.70 / 7.57, Customize… and the meter and
⋮ buttons 7.58 / 7.24 / 19.26 (Light / Dark / HC). The tiles' borders are faint (1.19 / 1.28 / 21) but their text
identifies them. The owner's "the figures headline" is read as **the toggle of the headline** (the sentence lists the
buttons that collapse and show the sidebars and the headline), so the strip's colours are not changed beyond the one
below.

**Fix (D50), all in INL-owned CSS** (a new class in `styles/InlShell.module.css`, used by InlTool.tsx, HeadlineSlot.tsx
and OverviewBar.tsx instead of `tb.on`; `.viewBtn` in InlResults.module.css):

| Control, state | Light | Dark | HC |
|---|---|---|---|
| toggle pressed: icon `--pl-accent` on `--pl-accent-soft` | #a21caf on #f5e6f6 **5.28** | #e879f9 on #35233a **5.87** | #ffe600 on #242000 **12.93** |
| toggle pressed: border 1px `--pl-accent` vs toolbar | **6.32** | **7.54** | **16.57** |
| toggle not pressed: ink-2, no border (unchanged) | 7.58 | 7.24 | 19.26 |
| view tool checked: border `--pl-accent`, background `--pl-accent-soft`, icon `--pl-accent` | 5.28 / border 6.32 | 5.87 / 7.54 | 12.93 / 16.57 |
| failing value (optional, for margin): `color-mix(in srgb, var(--pl-bad) 85%, var(--pl-ink))` | about 6.0 | (keep) | (keep) |

Pressed then differs from not pressed by a border at ≥ 6.3:1 and an icon colour, not by a 1.2:1 tint.
**No shared token is changed.** The same `.on` fault is in the plotter (and the FFT) wherever `PlotterToolbar`'s
`.on` is used on a soft background: for the coordinator to tell the FFT coordinator (BL450); INL does not touch
`PlotterToolbar.module.css`, `PlotterTokens.module.css` or `design-system.css`.

## 3. R20: drag zoom

**The plotter** (`components/Plotter/usePlotCanvasPointer.ts`, `lib/plotter/interaction.ts` `resolveBoxZoomRect`):
a **right-button drag zooms to a box in any tool**; started outside the plot area (on an axis), in a digital lane, or
crossing lanes it zooms X only; a right click without a drag opens its context menu (the canvas's own menu is always
suppressed). The Zoom box tool does the same with the left button (Alt zooms out). In the Cursor tool a left drag on
empty plot does **not** zoom (it selects, moves cursors and traces). An axis-strip drag pans that axis; middle drag
and Space pan; one finger on touch is the tool, two fingers pan and pinch (ux.md §2, §10).

**This tool** (`components/Inl/usePlotView.ts`): Z tool box zoom (Alt out), H tool, Space and middle-button pan,
wheel with modifiers, double-click fit, two-finger pan and pinch; no right-drag. A plain left drag in Select does
nothing on the frame charts (a click picks a code, ResultCharts' `onUp`), and on the Sweep it chooses the analysis
range (Overview.tsx, its modes range / leave out / pan; Shift leaves a stretch out).

**Decision (D51).**
- **Right-drag box zoom on every chart, in every tool** (the plotter's gesture): a box inside a panel zooms x and y;
  started over the x-axis strip zooms x only, over the y-axis strip y only; a drag crossing panels zooms x only (their
  shared x); a side under `BOX_MIN_PX` leaves its axis (as now); Alt zooms out. On the Sweep it zooms the time axis.
  The browser's context menu is suppressed **over the plot areas only** (needed on macOS and Linux, where it opens on
  press); elsewhere it stays.
- **A plain left drag on empty plot area in Select zooms to a box on the frame charts** (Transfer, INL, DNL, histogram,
  the More ▾ charts, the ADC charts): free in Select today, and the direct gesture the owner expects. A press under the
  drag threshold (4–5 px) is still a click that picks a code. The legend, notes and note tools take their presses
  first (their capture listeners and `skip` stay ahead of the view hook), so legend drag and annotation drag are
  unchanged. **The Sweep keeps its plain drag for the range** (its job since L6; R5), with right-drag and Z to zoom.
- **Pan stays easy:** middle drag, Space + drag, H, Shift / Alt + wheel, two fingers, and (new, as the plotter) a drag
  on an axis strip pans that axis. Every wheel action still needs a modifier.
- **Touch:** one finger in Select stays a scroll or a pick (no zoom by accident, the plotter's R7); two fingers pan and
  pinch; the Z tool still box-zooms with one finger. A pen counts as a mouse.
- One entry in the zoom history per box (B / Shift+B back and forward), not in undo (D37). The first drag zoom of a
  visit shows the existing status-line hint for 2 s: "Drag zooms · right-drag anywhere · double-click fits · B goes back".
- Engine: a pure `dragZoomAxes(panels, start, end)` in `lib/inl/plot/view.ts` (which axes from where the drag started
  and whether it crossed panels), checked against the plotter's `resolveBoxZoomRect` in a unit test as D36 asks
  (written out, not imported). Page: `usePlotView.ts` (the left and right buttons), Overview.tsx (right-drag only),
  ViewTools' tooltips, the key map's rows. B-JS ≤ +0.3 kB.

## 4. R21: a trace inspector

**Today.** The Logs panel's swatch **steps the log's colour through `LOG_COLOURS`** on each click
(`LogsPanel.tsx`: `edit.colours[log.id]` is a palette index 0–63, session `int(0, 63)`), which is what the owner
clicked. The canvas legend's swatch and Traces ▾ already open the plotter's `ColorSwatchPicker` (lazy part `colour`,
SwatchPart.tsx), whose popover has a native colour input for any colour; the looks per chart kind are only hidden and
colour (`TraceStyle` in `lib/inl/plot/frame.ts`, `KindLook` in plotState.ts). The display list items already carry what
more looks need: `DLStroke.width` and `dash`, `alpha` on paths, rects and markers, `DLMarkers` (lib/plotter/scene/list.ts).

**The plotter's parts.** `inspector/TraceParts.tsx` imports `PageTrace`, the plotter's sweep parts and
`Plotter.module.css`, so it cannot be used as is. `ColorSwatchPicker.tsx` (swatches plus any colour) is already used;
`inspector/Field.tsx` imports an `InspectorSectionId` type and PlotterInspector.module.css and could be imported, but
the Inspector of this tool has its own section and field look (`SettingFields.tsx`), so INL's own fields are used.

**Decision (D52, D53).**
- **Where:** the left panel's **Inspector** (Logs & Setup) is already contextual to the selected log; it gets a
  section **Trace** at its top (heading "Trace · A", or "Trace · INL (INL chart)"), closable, above Data, Steps, … .
  It opens from: the log's swatch in Logs (selects the log and opens the section, the colour field focused; the
  stepping is gone), a legend entry's swatch (the quick colour popover stays, with "More…" opening the section) or a
  double-click on its name, and a "Properties…" button on each row of Traces ▾. On a phone it opens the Setup sheet.
- **Properties** (only those the trace's kind draws): colour (swatches and any colour by hex or the native picker);
  for `line` and `guide` traces line width (0.5–6 px) and line style (solid, dashed, dotted, dash-dot); markers
  (none, circle, square, triangle, diamond, cross) and their size for `line` and `points`; opacity (10–100 %) for every
  kind; the name shown in the legend; shown in this chart; "Reset this trace". Y axis and draw order are left
  (charts have fixed panels; order is BL451).
- **Scope:** a log's trace (`log:<id>`, the Sweep's lanes, the Logs and Noise comparisons) is **the log's look in
  every chart** by default, with "Only in this chart" as a choice when opened from a chart; a chart's own trace (INL,
  band, DNL bars, limits, …) is per chart kind, as today.
- **Storage (amends D37):** the log's colour stays in `edit.colours[log.id]`, widened to a palette index **or a hex
  colour** (old sessions read as before; `logColour` returns the hex); the other log-wide properties in the looks
  under the kind `*` (every chart), a chart's own in its kind; `TraceStyle` gains `width`, `dash`, `marker`,
  `markerSize`, `opacity`, `label`. In undo (one entry per change, labels `inl.undo.traceWidth|traceDash|traceMarker|
  traceOpacity|traceName|traceReset`; sliders and the colour committed after 350 ms of quiet as today), the session's
  `plots`, kept settings per kind (`looksText`), exports and the report. **The link keeps hidden and colour only**
  (`LINK_PLOTS_MAX`), as D37.
- **Engine:** `TraceSink.put` restyles a trace's items (`restyle(item, style, kind)`: stroke width and dash on its
  lines, alpha multiplied, markers added at a line's points or replacing a points trace's symbol), and the legend's
  swatch draws the same; with no style every list is byte-identical (the 29 goldens hold).
- **Chunk:** the section's body is a lazy part `look` (about 3–4 kB gzip) using SwatchPart; the first load gains only
  the store to open it (≤ 0.3 kB).

## 5. R22: figures, Python code and publication presets

**Today.** Export ▾ and each chart's export button (`FigureButton.tsx`, `inl-chart-export`; ADC `inl-adc-export`)
save the registered figure (`figureRegistry.ts`: slots `overview`, `settling`, `chart`, `adc`; the shown tab at
`CHART_W` × `CHART_H` = 760 × 440 units) as PNG (×2), SVG or PDF through `lib/inl/export/figures.ts` (print look,
STIX Two Text, `PT_PER_UNIT` 0.8, so the 10-unit tick text prints at 8 pt), as on screen (views, looks, notes, V4b-2).
`lib/inl/export/script.ts` writes a numpy script that **recomputes** levels, INL and DNL from the visits CSV (L9b),
not a drawing. D35 noted that TikZ and matplotlib figures were lost by keeping display lists (BL414).

**The plotter's.** `lib/plotter/exportPresets.ts` (framework-free: `EXPORT_PRESETS` Default, IEEE one and two
columns, ACS, Elsevier, Nature, thesis A4, slide 16:9, Custom; `ExportSetup`; `normalizeSetup`, `editSetup`,
`loadSetup`/`saveSetup` under `ys.plotter.exportSetup.v1`; `setupLayout` with text at 11 units) and
`components/Plotter/ExportSetupFields.tsx` (preset, size in pt/in/mm, text, lines, font, DPI; imports only
exportPresets, the font registry, i18n and two plotter CSS modules) can be **imported as they are** in a lazy chunk.
`lib/plotter/escape.ts` (`pyStr`, `pyNum`, `pyColour`) imports only types. `PythonCodePanel.tsx` is tied to the
plotter's host and traces: not reused. The plotter's matplotlib writer reads its scene's semantic figure, which INL's
charts do not have.

**Decision (D54, D55).**
- **A dialog "Figure for publication…"** (lazy part `figExport`), from each chart's export button and Export ▾'s figures:
  the plotter's ExportSetupFields (presets and fields), a live preview that is the PNG's own drawing at 96 DPI × the
  device ratio at its printed size, formats PNG (at the preset's DPI), SVG, PDF, **Python (matplotlib)** and a **ZIP**
  (PDF, SVG, PNG, `.py` and its `_data.csv`), and "Copy Python". The one-click PNG/SVG/PDF items stay (as on screen).
  The setup is **shared with the plotter** (its `loadSetup`/`saveSetup` and key: one setup per site, so a paper's
  figures from both tools match); "Reset to default" as there.
- **Drawn formats at a preset:** the chart is built at the layout's size in figure units with `ptPerUnit = textPt / 10`
  (INL's tick text is 10 units, `TICK_PX`), so ticks print at the preset's text size and labels in proportion; line
  widths scaled so the widest trace is the preset's lines; the preset's font (STIX Two Text or CMU Serif through
  `lib/plotter/fonts`); PNG capped at 8192 px as the plotter. The figure registry's builders take a size
  (`build(theme, size?)`). The Default preset gives today's files exactly.
- **Python: a figure spec per chart kind, one writer.** Each chart family gets a sibling `…Spec(input)` (in
  `lib/inl/export/pyspec/`) returning a `PyFigure`: panels (share of the figure, labels with units, the view's limits,
  log axes, categorical ticks) and series (line, step, bars, errorbar, band, hline/vline, points, text) with their data
  arrays and the trace's looks; notes as `annotate`; the legend at its corner or place. `lib/inl/export/python.ts`
  writes one script: `rcParams` from the preset (`figsize` in inches, font sizes, `lines.linewidth`; STIX as
  `STIXGeneral` with `mathtext.fontset = 'stix'`, CMU as matplotlib's own `cmr10` with mathtext `cm`; both ship with
  matplotlib), the data **embedded** as numpy arrays at full precision (`pyNum`) when the script stays under 1 MB,
  else the ZIP with a CSV beside it that the script reads; `savefig` to PDF and PNG at the preset's DPI. The Sweep
  writes the envelope it draws (min and max per column of the view) and says so in a comment; its readings in view as
  CSV when there are at most 200 000. Per kind rather than from the display list: the code reads as a person would
  write it (`ax.errorbar(code, dnl, yerr=u95)`), not as replayed pixels. Regains matplotlib from BL414 (TikZ stays).
- **Checks** (Python 3.14.4 at `C:\Python314\python.exe` with numpy 2.4.4 and matplotlib 3.10.9 here; nothing to
  install): a harness script `check-py.mjs` writes every golden case's script, runs it (`-I -E`, `MPLBACKEND=Agg`,
  `INL_PY_PYTHON` or that path or PATH; skipped with a note where missing) with `INL_PY_CHECK=1`, under which the script
  prints each artist's data as JSON; those must equal the spec's arrays (relative 1e-12) and the spec's arrays the
  chart's input series; the PNG must exist at the preset's pixel size ± 1 and the figure's size in inches be the
  preset's. A contact sheet of matplotlib's PNG beside the site's PNG per kind is looked at once.

## 6. B-JS

The first load is 119.0 of 120 kB gzip (H3, area `bjs`). Phase 7 adds to the first load only what opens the new parts:
P3 ≤ +2.0 kB (the theory tab with PillTabs, the panel frame out), P4 ≤ 0.3 kB, P5b ≤ 0.3, P6c ≤ 0.2. That does not fit
the 1 kB left, so **step P2 first makes room** by BL440: the notes' code (about 9 kB gzip, useChartNotes.tsx, annotate.ts,
annotateForm.ts, plotNotes.ts, NoteParts.tsx) loaded when a chart first has a note or a note tool is chosen, behind a
thin hook that draws nothing until the part is there (notes in a session or a link load it at once). Target ≤ 114 kB.
Every new part is a `lazyPart` (`look`, `figExport`, the theory as now) with its wait shown; `prefetchParts` fetches
them when the page is idle.

## 7. For the coordinator (and the FFT coordinator)

- **BL450:** `PlotterToolbar.module.css` `.on` (accent-ink on accent-soft) is 1.2–1.3:1 in the plotter and FFT too;
  INL fixes its own buttons in its own CSS and changes no shared file. The FFT's U6b-2a (contrast) may want it.
- Phase 7 **imports, unchanged**, `lib/plotter/exportPresets.ts`, `components/Plotter/ExportSetupFields.tsx` (and its
  words `plotter.export.*` through their i18n register module), `lib/plotter/escape.ts`, `lib/plotter/fonts/*`, and
  shares the localStorage key `ys.plotter.exportSetup.v1`. A change to those on `fft` reaches INL at the merge.
- R18 follows the FFT's U7 (§1 lists the five differences to agree); the shared headline component (BL309) is not
  affected.

## 8. Owner questions (defaults taken; the work does not wait)

| Q | Question | Default taken |
|---|---|---|
| Q1 | The title bar's tabs "Analyser · Theory" (as the FFT's "Analyzer · Theory"), with References at the end of the Theory tab, not a tab of their own? | Yes (D49) |
| Q2 | A plain left drag on a chart zooms to a box (beyond the plotter, whose left drag in the Cursor tool does not), besides the plotter's right-drag? The Sweep keeps its drag for the range | Yes on every chart but the Sweep (D51); a Zoom mode for the Sweep's drag is BL453 |
| Q3 | The log's swatch in Logs opens its properties instead of stepping to the next colour? | Yes (D52) |
| Q4 | One publication setup for the plotter and this tool (the last preset chosen in either is used in both)? | Shared (D54) |
| Q5 | Python: data inside the script up to 1 MB, else a ZIP with a CSV; the Sweep as the envelope drawn? | Yes (D55) |

## 9. Risks

- **Small figures:** an IEEE single column is 252 × 180 pt, so at 8 pt text a chart is 315 × 225 units, far below
  today's 760 × 440. The phone layout (390 px) already draws every chart narrow, but legends, the DNL's carry words and
  the Runs map may crowd; P6b reports each kind at IEEE single and fixes what overlaps or lists it in the backlog.
- **Theory over a kept analyser:** `inert` and `visibility: hidden` must also stop the analyser's own timers and the
  idle prefetch from stealing focus; P3 checks the view (`data-view-panels`), the scroll of the rail and the dock, and
  the open menus before and after a round trip.
- **Left-drag zoom vs a click:** a slow click that moves 5 px would zoom; the threshold and a box under `BOX_MIN_PX`
  on both sides doing nothing keep picks working. The plotview area tests picks after the change.
- **BL440 in P2** touches every chart's draw path; the 29 goldens and the annotate area guard it.
- **Shared setup key:** if the plotter later changes `ExportSetup`, `normalizeSetup` keeps old records readable; INL
  only reads through it.
- **Python on other machines:** the check skips with a note where Python or matplotlib is missing; the scripts use only
  numpy and matplotlib.
