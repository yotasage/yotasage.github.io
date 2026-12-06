# Notes from U2 (One Inspector)

U2 is split in two: **U2a** (this run: the inventory and one contextual Inspector in the right region, replacing the
left panel's Inspector tab and the right Inspector panel) and **U2b** (the remaining copies, mode settings with their
mode, the plotter's own select and swatch picker for every native control, the one-home check).

Run: Claude (Opus), workstation (Windows 11, Edge and Playwright WebKit from the harness), 2026-12-06.

## Inventory (made before any code changed)

Every setting reachable in the plotter at `c10c817`, grouped by what it acts on, with where it lived. The column
"After U2a" ticks each one with its home after the step (checked at the end of the step; "dock" = the second
`StyleAndAxesPanel` in the Analysis dock, which U2b removes, F16).

### Trace (the selected trace)

| Setting | Where before U2a | After U2a |
|---|---|---|
| Label | left Inspector tab (`InspectorTab.tsx`), right Inspector (`RightInspectorPanel.tsx`) | ✓ Inspector › Trace › Appearance |
| Colour | left (swatch picker), right (native colour input) | ✓ Inspector › Trace › Appearance (swatch picker) |
| Line width | left (range 0.8–4.5), right (`plotter-inspector-linewidth`, 0.5–8) | ✓ Inspector › Trace › Appearance (`plotter-inspector-linewidth`, 0.5–8 px) |
| Line style | left, right (selects) | ✓ Inspector › Trace › Appearance |
| Opacity | left only (`trace-opacity-slider`) | ✓ Inspector › Trace › Appearance (`trace-opacity-input`, %) |
| Marker shape | left, right (selects) | ✓ Inspector › Trace › Appearance |
| Marker size | left only (`trace-marker-size-slider`) | ✓ Inspector › Trace › Appearance (`trace-marker-size-input`) |
| Y axis (Y1/Y2) | left, right (selects); toolbar `plotter-toggle-y1y2` (moves the active trace) | ✓ Inspector › Trace › Axes (U2b: the toolbar's `plotter-toggle-y1y2` is the Y-cursor switch, not the trace axis, so nothing moved) |
| Lane (subplot) | left, right (selects) | ✓ Inspector › Trace › Axes (`plotter-inspector-lane`) |
| Formula of a derived trace (edit and Update) | left only | ✓ Inspector › Trace › Data / Transform (`plotter-inspector-formula`, Apply) |
| Radix of a digital bus | left only | ✓ Inspector › Trace › Data / Transform |
| Deskew (`xOffset`) | right only (`plotter-inspector-xoffset`) | ✓ Inspector › Trace › Data / Transform |
| Y gain | right only (`plotter-inspector-ygain`) | ✓ Inspector › Trace › Data / Transform |
| Y offset | right only (`plotter-inspector-yoffset`) | ✓ Inspector › Trace › Data / Transform |
| Fill between | right only | ✓ Inspector › Trace › Data / Transform (`plotter-inspector-fill`) |
| Slice to digital | right only (button) | ✓ Inspector › Trace › Data / Transform |
| Remove trace | left only (button); Data & Layers rows | ✓ Inspector › Trace › Advanced; Data & Layers rows |
| Visible, solo, order | Traces tab rows (eye button, Alt-click, drag) | ✓ unchanged (Traces tab) |
| Active trace | Traces tab row click, footer `readout-active-trace` select, canvas click | ✓ Traces row and canvas; the footer and the Measurements and Stats tabs show it as a readout (U2b: their lists removed) |

### Cursors (the selected cursor)

| Setting | Where before U2a | After U2a |
|---|---|---|
| Label | right (`plotter-cursor-label-input`, `ItemProperties.tsx`) | ✓ Inspector › Cursor › Appearance |
| Colour | right (`plotter-cursor-color-input`), floating bar (`plotter-float-cursor-color`) | ✓ Inspector › Cursor › Appearance (swatch picker); the floating bar's swatch opens it (U2b, no field of its own) |
| Position | right (`plotter-cursor-value-input`) | ✓ Inspector › Cursor › Axes |
| Lane, Y axis (horizontal cursors) | right (`plotter-cursor-subplot-select`, `plotter-cursor-yaxis-select`) | ✓ Inspector › Cursor › Axes |
| Delete | right (`plotter-cursor-delete`), floating bar (`plotter-float-delete`), Delete key | ✓ Inspector › Cursor › Advanced; floating bar, Delete key |

### Markers (the selected marker)

| Setting | Where before U2a | After U2a |
|---|---|---|
| Label | left, right, footer inline bar (`plotter-inline-annot-bar`) | ✓ Inspector › Marker › Appearance; footer copy removed (U2b) |
| Colour | left (swatch), right (native), footer (swatch) | ✓ Inspector › Marker › Appearance (swatch picker); footer copy removed (U2b) |
| Shape | right only | ✓ Inspector › Marker › Appearance |
| Show the coordinate badge | left (`marker-show-label-toggle`), right, footer (`inline-marker-show-label`) | ✓ Inspector › Marker › Appearance; footer copy removed (U2b) |
| Coordinates (read-only) | left only | ✓ Inspector › Marker › Data / Transform |
| Reset label position | left only (after the badge was dragged) | ✓ Inspector › Marker › Appearance |
| Jump to peak/pit left/right | right (`plotter-inspector-peak-left` …), floating bar (`plotter-float-peak-left` …), context menu | ✓ Inspector › Marker › Data / Transform; floating bar and context menu (quick actions) |
| Delete | left, right, floating bar, footer (`inline-annot-delete`) | ✓ Inspector › Marker › Advanced; floating bar and Delete key (footer copy removed, U2b) |

### Annotations (text boxes and arrows)

| Setting | Where before U2a | After U2a |
|---|---|---|
| Text | left (`textbox-props-textarea`), right, footer inline bar | ✓ Inspector › Text box/Arrow › Appearance; footer copy removed (U2b) |
| Text colour | left (swatch), right (native), footer (swatch) | ✓ Inspector › Appearance (swatch picker); footer copy removed (U2b) |
| Font size | left (range), right (`SiNumberInput`) | ✓ Inspector › Appearance (px) |
| Font weight, alignment (text box) | left only | ✓ Inspector › Text box › Appearance |
| Background colour, background opacity, border width, padding (text box) | left only | ✓ Inspector › Text box › Appearance (Fill, Fill opacity, Border, Padding) |
| Delete | left, right, floating bar, footer | ✓ Inspector › Text box/Arrow › Advanced; floating bar and Delete key (footer copy removed, U2b) |

### Shaded spans (the selected span)

| Setting | Where before U2a | After U2a |
|---|---|---|
| Label | left (`span-label-input`, `SpanInspector.tsx`), right, footer | ✓ Inspector › Span › Appearance; footer copy removed (U2b) |
| Show label | left only (`span-show-label-toggle`) | ✓ Inspector › Span › Appearance |
| Follow cursors A–B | left (`span-follow-cursors-toggle`), footer (`inline-span-follow-ab`) | ✓ Inspector › Span › Data / Transform; footer copy removed (U2b) |
| Orientation | left only | ✓ Inspector › Span › Data / Transform |
| Min, max | left, right | ✓ Inspector › Span › Data / Transform (From, To) |
| Colour | left (swatch), right (native), footer (swatch) | ✓ Inspector › Span › Appearance (swatch picker); footer copy removed (U2b) |
| Opacity | left (`span-opacity-slider`), right | ✓ Inspector › Trace › Appearance (`trace-opacity-input`, %) |
| Lane | left only | ✓ Inspector › Span › Axes |
| Delete | left (`span-delete-btn`), right, floating bar, footer | ✓ Inspector › Span › Advanced; floating bar and Delete key (footer copy removed, U2b) |
| Add a span, a reference line (with value and label) | Style panel (right Figure tab and dock) | ✓ Inspector › Figure › Advanced; dock copy removed (U2b) |

### Several items (canvas Shift-click)

| Setting | Where before U2a | After U2a |
|---|---|---|
| Duplicate, delete | floating bar (`plotter-float-duplicate`, `plotter-float-delete`) | ✓ floating bar (quick actions); Inspector › several items › Advanced (delete all) |
| Shared properties | nowhere (the Inspectors showed the last item) | ✓ Inspector › several items › Appearance: colour, "Mixed" until edited (new) |

### Figure and axes (`StyleAndAxesPanel.tsx`, mounted in the right Inspector's Figure tab and in the dock)

| Setting | Where before U2a | After U2a |
|---|---|---|
| Figure title, X label, Y-left label, Y-right label | Style panel ×2 | ✓ Inspector › Figure › Appearance; dock copy removed (U2b) |
| Legend position (`plotter-legend-position`) | Style panel ×2 | ✓ Inspector › Figure › Appearance; dock copy removed (U2b) |
| Aspect, base font size, tick direction, despine, minor grid | Style panel ×2 (minor grid also toolbar) | ✓ Inspector › Figure › Appearance; dock copy removed (U2b) |
| Axis limits X/Y min/max, reset, clear | Style panel ×2; footer limits bar (`plotter-limits-bar`, `quick-reset-limits`, `quick-clear-limits`); axis popover | ✓ Inspector › Figure › Axes; axis popover (double-click); footer limits bar removed (U2b); Reset also in the readout bar and toolbar |
| Show X/Y label, show X/Y ticks | Style panel ×2 | ✓ Inspector › Figure › Axes |
| Tick format X/Y, display remap X/Y | Style panel ×2 | ✓ Inspector › Figure › Axes |
| Per-lane Y limits and labels (stacked) | Style panel ×2 | ✓ Inspector › Figure › Axes |
| Log X/Y, auto range | toolbar; axis popover (`plotter-axis-popover`) | ✓ unchanged (toolbar, axis popover) |
| Custom style presets (save, apply, delete) | Style panel ×2 | ✓ Inspector › Figure › Appearance; dock copy removed (U2b) |
| Shaded spans list, reference lines list | Style panel ×2 | ✓ Inspector › Figure › Advanced |
| Python code preview | dock copy only (`plotter-style-python-code`) | ✓ dock's Python code tab (U2b, `PythonCodePanel.tsx`) |
| Plot theme | toolbar (`plotter-theme-select`) | ✓ unchanged (toolbar) |

### Mode

| Setting | Where before U2a | After U2a |
|---|---|---|
| Mode (time, X-Y, FFT, histogram, eye …) | toolbar (`plotter-mode-select`) | ✓ unchanged (toolbar) |
| Eye: UI, offset, span; trace (`plotter-mode-trace`) | Style panel ×2 | ✓ Inspector › Figure › Mode (eye mode only) |
| Eye render style, palette, mask, mask width/height (`plotter-eye-*`) | Style panel ×2 (`StyleExtrasSection.tsx`) | ✓ Inspector › Figure › Mode (eye mode only) |
| Histogram: bins, density, Gaussian; trace | Style panel ×2 | ✓ Inspector › Figure › Mode (histogram only) |
| X-Y source | Style panel ×2 | ✓ Inspector › Figure › Mode (X-Y only) |
| Mini-FFT on/off, range, waterfall offset (`plotter-mini-fft-toggle`) | Style panel ×2; toolbar (`plotter-toggle-minifft`) | ✓ Inspector › Figure › Mode (time modes only, U2b); toolbar switch (U3) |
| Protocol decoders (add, settings, delete) | Style panel ×2 | ✓ Inspector › Figure › Mode (time modes only, U2b) |
| View bookmarks (save, go, delete) | Style panel ×2 | ✓ Inspector › Figure › Advanced (toolbar popover in U3) |
| Single / stacked, A/B cursors, Y cursors, snap, grid, paper preview | toolbar | ✓ unchanged (toolbar); U2b removed the tool rail's second snap switch (key S stays) |

### Data

| Setting | Where before U2a | After U2a |
|---|---|---|
| Open, paste, quick preset, CSV mapping, channel search, add all, remove run, data table, save/load session | Data tab (`plotter-data-panel` …) | ✓ unchanged (Data tab) |
| Sample precision, max error (`plotter-precision-select`, `dataset-precision`, `dataset-max-error`) | Data tab | ✓ unchanged (Data tab) |
| Calc formula (`plotter-calc-expr`), fit model, quick shade A–B | dock | ✓ unchanged (dock) |

Result at the end of U2a: every row above is still reachable (73 ticks); nothing was dropped. **At the end of U2b** the ticks above name the final homes; checked again row by row: all 73 still reachable, each in one home (the harness area `onehome` counts the copies), nothing dropped. The Inspector also
gained what neither copy had: the several-items colour with "Mixed", the cursor's colour through the swatch picker,
the span's lane next to its from/to, and Quick mode.

## The Inspector (U2a)

- **Where:** `components/Plotter/Inspector.tsx` (eager, 4.1 kB: the collapsed rail, the header and the lazy body) and
  `components/Plotter/inspector/` (`types.ts` eager; `InspectorBody.tsx`, `Field.tsx`, `TraceParts.tsx`,
  `ItemParts.tsx`, `SpanParts.tsx` in the body's chunk). Each file under 10 kB.
- **What it shows** (`resolveTarget`): several existing selected items → "N items"; one item → that cursor, marker,
  annotation or span; else the selected trace once the visitor picked one (`ui.traceInspected`, set by the Traces
  row, its Inspect button, the canvas and the footer's active-trace list; ended by selecting a canvas item, clearing
  the selection or Escape); else the Figure. Before U2a both Inspectors fell back to the first trace, so "no selection"
  never showed the figure; now it does, which is design.md §6. The canvas's trace click clears the items first and
  then selects the trace (usePlotCanvasPointer), so the trace stays inspected.
- **Header:** kind and name with the item's colour dot ("Trace · V(out) — TT", "Marker · …", "Text box · …",
  "2 items" with the dot only when they share one colour, "Figure" without a dot); `data-target` on the aside names
  the target for the harness.
- **Sections:** fixed order Appearance, Data / Transform, Axes, Mode, Advanced; only those with content show (a trace
  has no Mode; a text box only Appearance and Advanced). Each collapses with a button (`aria-expanded`); the collapsed
  set is kept in `ys.plotter.inspector.v1` as `{"collapsed":[ids]}` and anything else (damaged JSON, unknown ids, over
  1000 characters) reads as none (`lib/plotter/inspectorState.ts`, unit tests). **Quick mode** exists site-wide
  (`site.mode`, the settings dialog), so the Inspector honours it now: only Appearance and Axes, with a hint naming
  Standard. The Figure in Quick mode keeps title, legend, fonts and limits.
- **Fields:** label left (`--pl-text-s`, `--pl-ink-2`), control right. Units the engineering field can parse go inside
  it (`SiNumberInput` with the X unit or the trace's unit); px and % are written after the control, because
  `parseEngNumber` reads "3 px" as 3 pico and `formatEng(0.75, 'px')` prints "750 mpx". Sliders of the left Inspector
  became number fields (width, opacity, marker size, font size, fill opacity, border, padding), which commit once
  per edit (one undo entry).
- **Figure:** `StyleAndAxesPanel` gained a `sections` callback: its content is four parts (appearance with the custom
  presets, axes, mode with `StyleExtrasSection part="mode"`, advanced with the span and reference-line lists and
  `part="advanced"`, the bookmarks), handed to the Inspector, which wraps them in its sections; one mounted copy, no
  code preview. Without the callback (the dock) the parts stack as before, the presets now after the publication
  styling instead of after the reference lines.
- **Opening:** the Inspector still starts closed on a first visit (U1b). Selecting a canvas item opens it as before;
  the Traces row's Inspect button opens it on that trace; a plain row click or a canvas trace click only changes
  what an open Inspector shows, so the canvas keeps its width.

## Deleted (design.md §5: code and strings)

`RightInspectorPanel.tsx`, `InspectorTab.tsx`, `ItemProperties.tsx`, `SpanInspector.tsx`; the left panel's Inspector
tab (the file is now `TracesPanel.tsx`, tabs Data and Traces), `ui.rightTab` and the right panel's Properties/Figure
tabs, the lazy entries `InspectorTab` and `ItemProperties`, the CSS `.inspectorScroll`, `.inspectorGrid`, `.fieldFull`,
and 60 EN/NB strings that only the old Inspectors used (`plotter.props.*` but `spanAutoLabel`, `followABShort`,
`showTextbox`, `spanShort`; `plotter.data.label/color/width/…`; `plotter.studio.deskew/yGain/…/cursor*`,
`traceStyle`, `traceTransform`, `inspectorEmpty`, `tabFigure`; `plotter.sidebar.inspector`; `plotter.calc.formula`).
The Inspector's words are `plotter.inspector.*` in `lib/ui/i18n/plotterInspector.ts` and `plotterInspectorNb.ts`.

## For U2b

- The remaining copies of design.md §5: the floating bar keeps quick actions only (its native cursor colour input
  `plotter-float-cursor-color` becomes a swatch that opens the Inspector); the footer's inline bar
  (`plotter-inline-annot-bar`: label/text, colour, badge, follow A–B, delete) and limits bar (`plotter-limits-bar`)
  go; the dock's `StyleAndAxesPanel` (F16) goes, keeping the Python code preview somewhere (the dock's Code tab).
- Mode settings with their mode: today the Figure's Mode section shows the mini-FFT, waterfall and decoders in every
  mode, and eye/histogram/X-Y only in theirs.
- F27: the Inspector still uses native `<select>` (line style, markers, Y axis, lane, fill-to, radix, weight, align,
  orientation, cursor lane and axis) and the Style panel's own selects; `ColorSwatchPicker` is already used for every
  colour in the Inspector. The swatch picker's own custom-colour input is a native `<input type="color">` inside its
  popover.
- The one-home check: count mounted controls by `data-testid` (the Inspector's fields carry `plotter-inspector-*`,
  `plotter-cursor-*`, `trace-*-input`, `span-*`, `marker-show-label-toggle`, `textbox-props-textarea`).
- `TracesPanel.tsx` keeps the item list (markers, annotations, spans); design.md calls the panel Data & Layers.

## Checks (U2a)

- `npm run ui` in Edge (worker host), whole suite once against one build: 210 PASS, 0 FAIL, 2 XFAIL (F44, F25),
  0 XPASS. Areas changed for the one Inspector: `lazy` (the Inspector with the Figure loads with the page in the
  open layout; "Inspector on a trace" replaces "Inspector tab"), `legend`, `undo` (the lane list after
  `inspectSelectedTrace`), `undofields` (the Figure fields in the Inspector with nothing selected), `shots` (the
  stacked state's lane list). New areas `inspector` (16 checks) and `inspectornb` (2), also in WebKit: all PASS
  (three WebKit runs in a row after the fix below).
- WebKit showed a race in the check, not in the Inspector: after the reload of the collapse check, the restore
  selected the saved trace a moment after the check had picked another one, so a typed Y gain landed on the restored
  trace. The area now waits for the restore after a reload as `openArea` does. The same race exists for a visitor who
  picks a trace in the first moment after a reload (older than U2a, rare).
- `npm run perf -- --only B-JS,B-START,B-PAN,B-HOVER,B-LONG`: all PASS. B-JS 240.3 kB gzip (240.1 before; the
  Inspector's body and its words load on first use), B-START drawn 624 ms, B-PAN p95 3.0 ms, B-HOVER p95 1.8 ms,
  B-LONG 0 long tasks.
- `npm run shots U2a`: 99 of 99 shots and 6 full pages. Looked at `inspector-1024-dark` (the Figure: the Style
  panel's fields keep their own stacked layout inside the sections until U2b gives them the field rows) and
  `stacked-1440-light` (Trace · V(out) — FF with all four sections, units beside px and %).
- Harness `npm run check`: 159 PASS, 0 FAIL (Tokens PASS). Unit tests: `lib/plotter/inspectorState.test.ts`.
- The site's `npm run verify` passes (typecheck both configs, 411 unit tests, `check:repo` with the new
  `plotterInspector`/`plotterInspectorNb` pair in `lib/ui/translations.ts`, static export of 68 routes).

## U2b (the rest of U2)

Run: Claude (Opus), workstation (Windows 11, Edge and Playwright WebKit from the harness), 2026-12-06.

- **Removed copies (design.md §5, code and strings deleted):** the floating bar keeps quick actions only — the
  selection's colour as a swatch (`plotter-float-color`) that opens the Inspector's colour list
  (`openInspectorColor`), duplicate and delete; its native cursor colour input and its peak/pit buttons are gone (the
  Inspector › Marker and the keys `[` `]` keep the jumps, the context menu too). The footer's inline annotation bar
  (label/text, colour, badge, follow A–B, delete) and its limits bar (X/Y min/max, clear limits) are gone; the readout
  bar keeps Reset and Send to FFT and shows the active trace as a readout (swatch and name), no longer a list. The
  Measurements and Stats tabs show the active trace as a readout too (its one home is the selection in Data & Layers).
  The dock's second Style panel is gone (F16): `StyleAndAxesPanel.tsx`, `StyleExtrasSection.tsx` and
  `ModeTracePicker.tsx` deleted; the dock's tab is "Python code" (`PythonCodePanel.tsx`, the code preview only). The
  tool rail's snap switch is gone (snap is the toolbar's list and the key S).
- **Not moved, and why:** the toolbar's `plotter-toggle-y1y2` is the Y-cursor switch, not a trace's Y1/Y2 axis (the
  inventory's note was wrong), so the trace axis already had one home. The toolbar's mini-FFT switch and its native
  mode, theme and snap lists stay for U3, which rebuilds the toolbar (F23). View bookmarks stay in Inspector › Figure ›
  Advanced: the toolbar popover belongs with U3's toolbar.
- **The Figure** (`inspector/FigureParts.tsx`, `inspector/FigureMode.tsx`): every field is a `Field` row (label left,
  control right, units inside or after it), with test ids for the harness (`plotter-figure-*`). The base font size
  stays a range (its readout "11.5 pt" after it) so the slider undo checks keep their subject. Mode settings appear
  only in their mode (`modeSettingGroups` in `lib/plotter/inspectorState.ts`, unit test): eye, histogram and X-Y in
  theirs; the mini-FFT, waterfall offset and decoders in the time modes (layout.ts draws the mini-FFT only there and
  render/analog.ts the decoders). The eye/histogram trace list shows the first visible trace when none is chosen, as
  the plot does (the native list did so by falling back to its first option).
- **F27:** `PlSelect.tsx` (the plotter's own select) replaces every native list in the panels: Inspector (trace, cursor,
  marker, text box, span, Figure), the Data tab (quick example, sample precision) and the dock (delay reference, fit
  model, degree). Its list is `position: fixed` and measured against its containing block, so a scrolling panel never
  clips it; an option's click calls `preventDefault` so the Field's wrapping label does not reopen it. Colours were
  already `ColorSwatchPicker` (its custom-colour input stays inside its popover).
- **F28:** the scrub glyph shows only while the field is pointed at, focused or scrubbed.
- **Focus after placing a text box or double-clicking an item** now goes to the Inspector's text field
  (`itemTextRef` on the marker label, the text box text and the span label; `focusItemText` retries for 2 s because the
  Inspector's body loads on first use).
- **The reload race (F53):** `usePlotterSession` wraps `dispatch` and `setDatasets`: from the visitor's first trusted
  key or pointer press until the restore, every session action is kept; the restore loads the saved session and does
  them again, so a trace picked and edited in that moment keeps the pick and the edit. If the visitor changed the data
  in that moment (opened a file or an example, added a derived trace), the restore is left out and the visitor's page
  stays (the next autosave replaces the old one). The page's own start-up changes do not count (no input yet), so they
  are not done twice. The restore is not delayed and nothing blocks input.
- **Strings:** 10 orphaned EN/NB pairs deleted (`plotter.action.clearLimits`, `plotter.annot.textPlaceholder`,
  `plotter.mode.traceHint`, `plotter.props.showTextbox`/`spanAutoLabel`/`spanShort`, `plotter.studio.protocolDecoders`,
  `plotter.style.perSubplot`/`refLines`/`spans`), `plotter.tab.style` became `plotter.tab.code` ("Python code"), 13 new pairs (`plotter.inspector.fig.*` and `value` for the Figure's rows, `openColor` for the floating bar's swatch). Icons `Crosshair` and `Magnet` deleted; CSS of the
  footer bars, the old Inspector sections and the native cursor colour input deleted.

### Checks (U2b)

- `npm run ui` in Edge (worker host), whole suite once against one build: 221 PASS, 0 FAIL, 2 XFAIL (F44, F25),
  0 XPASS (232 checks). After two small fixes found in the screenshots (the aspect list now shows 16:9 for 16/9,
  which the native list had hidden behind its first option; the readout bar's buttons share its row) the areas
  `onehome`, `inspector`, `undofields` and `shell` ran again on a new build: 55 PASS, 0 FAIL, 1 XFAIL (F25).
  Areas changed for U2b: `legend`, `undo` (the legend list in the Inspector's Figure, `showFigure`, `choose`),
  `panels` (the mode trace list in Figure › Mode, `optionsOf`/`valueOf`), `undofields` and `inspector` (the Figure's
  test ids), `load` and `precision` (the precision list is `PlSelect`), `perf.mjs` B-PAN-W (the waterfall field in
  the Inspector) and B-LONG (the dock's "Python code" tab), `shots.mjs` (`choose` opens the plotter's own select).
  New areas `onehome` (10 checks) and `race` (1); `inspector`, `inspectornb`, `onehome` and `race` also in WebKit:
  31 PASS, 0 FAIL.
- One-home check: in all nine states (nothing selected in the line, eye, histogram and X-Y modes; a trace; a marker
  with the floating bar; a text box; a span) no control of design.md §5 is mounted twice, each state's own controls
  once, no mode setting out of its mode, no active-trace picker outside Data & Layers, no native list or colour input
  in the panels.
- `npm run perf -- --only B-JS,B-START,B-PAN,B-HOVER,B-LONG`: all PASS. B-JS 236.7 kB gzip (240.3 before: the Style
  panel's chunk is gone and the footer is smaller), B-START drawn 626 ms, B-PAN p95 2.9 ms, B-HOVER p95 1.8 ms,
  B-LONG 0 long tasks. B-PAN-W (waterfall offset from the Inspector) p95 3.6 ms, PASS.
- `npm run shots U2b`: 99 of 99 shots and 6 full pages. Looked at `inspector-1440-dark`, `inspector-1024-light` (the
  Figure in field rows, themed lists), `selected-1024-light` and `eye-1440-hc` (the Data tab's lists in High Contrast).
- Harness `npm run check`: 159 PASS, 0 FAIL (Tokens PASS; a first run had one stream slice at 10.3 ms over 10 ms,
  timing noise, passed on the rerun). Unit tests: `modeSettingGroups` in `lib/plotter/inspectorState.test.ts`.
- The site's `npm run verify` passes (typecheck both configs, 412 unit tests, `check:repo`, static export of 68 routes).

### Left for U3

The toolbar's native mode, theme and snap lists and its mini-FFT switch (a second way to the Mode setting), the view
bookmarks' toolbar popover, Reset in both the toolbar and the readout bar, one status line for the hints (F24).
