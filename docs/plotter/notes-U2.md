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
| Y axis (Y1/Y2) | left, right (selects); toolbar `plotter-toggle-y1y2` (moves the active trace) | ✓ Inspector › Trace › Axes; toolbar unchanged (U3) |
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
| Active trace | Traces tab row click, footer `readout-active-trace` select, canvas click | ✓ unchanged (Traces row, footer select (U3), canvas); the row's Inspect button also opens the Inspector |

### Cursors (the selected cursor)

| Setting | Where before U2a | After U2a |
|---|---|---|
| Label | right (`plotter-cursor-label-input`, `ItemProperties.tsx`) | ✓ Inspector › Cursor › Appearance |
| Colour | right (`plotter-cursor-color-input`), floating bar (`plotter-float-cursor-color`) | ✓ Inspector › Cursor › Appearance (swatch picker); floating bar swatch (U2b) |
| Position | right (`plotter-cursor-value-input`) | ✓ Inspector › Cursor › Axes |
| Lane, Y axis (horizontal cursors) | right (`plotter-cursor-subplot-select`, `plotter-cursor-yaxis-select`) | ✓ Inspector › Cursor › Axes |
| Delete | right (`plotter-cursor-delete`), floating bar (`plotter-float-delete`), Delete key | ✓ Inspector › Cursor › Advanced; floating bar, Delete key |

### Markers (the selected marker)

| Setting | Where before U2a | After U2a |
|---|---|---|
| Label | left, right, footer inline bar (`plotter-inline-annot-bar`) | ✓ Inspector › Marker › Appearance; footer copy (U2b) |
| Colour | left (swatch), right (native), footer (swatch) | ✓ Inspector › Marker › Appearance (swatch picker); footer copy (U2b) |
| Shape | right only | ✓ Inspector › Marker › Appearance |
| Show the coordinate badge | left (`marker-show-label-toggle`), right, footer (`inline-marker-show-label`) | ✓ Inspector › Marker › Appearance; footer copy (U2b) |
| Coordinates (read-only) | left only | ✓ Inspector › Marker › Data / Transform |
| Reset label position | left only (after the badge was dragged) | ✓ Inspector › Marker › Appearance |
| Jump to peak/pit left/right | right (`plotter-inspector-peak-left` …), floating bar (`plotter-float-peak-left` …), context menu | ✓ Inspector › Marker › Data / Transform; floating bar and context menu (quick actions) |
| Delete | left, right, floating bar, footer (`inline-annot-delete`) | ✓ Inspector › Marker › Advanced; floating bar, Delete key, footer (U2b) |

### Annotations (text boxes and arrows)

| Setting | Where before U2a | After U2a |
|---|---|---|
| Text | left (`textbox-props-textarea`), right, footer inline bar | ✓ Inspector › Text box/Arrow › Appearance; footer copy (U2b) |
| Text colour | left (swatch), right (native), footer (swatch) | ✓ Inspector › Appearance (swatch picker); footer copy (U2b) |
| Font size | left (range), right (`SiNumberInput`) | ✓ Inspector › Appearance (px) |
| Font weight, alignment (text box) | left only | ✓ Inspector › Text box › Appearance |
| Background colour, background opacity, border width, padding (text box) | left only | ✓ Inspector › Text box › Appearance (Fill, Fill opacity, Border, Padding) |
| Delete | left, right, floating bar, footer | ✓ Inspector › Text box/Arrow › Advanced; floating bar, Delete key, footer (U2b) |

### Shaded spans (the selected span)

| Setting | Where before U2a | After U2a |
|---|---|---|
| Label | left (`span-label-input`, `SpanInspector.tsx`), right, footer | ✓ Inspector › Span › Appearance; footer copy (U2b) |
| Show label | left only (`span-show-label-toggle`) | ✓ Inspector › Span › Appearance |
| Follow cursors A–B | left (`span-follow-cursors-toggle`), footer (`inline-span-follow-ab`) | ✓ Inspector › Span › Data / Transform; footer copy (U2b) |
| Orientation | left only | ✓ Inspector › Span › Data / Transform |
| Min, max | left, right | ✓ Inspector › Span › Data / Transform (From, To) |
| Colour | left (swatch), right (native), footer (swatch) | ✓ Inspector › Span › Appearance (swatch picker); footer copy (U2b) |
| Opacity | left (`span-opacity-slider`), right | ✓ Inspector › Trace › Appearance (`trace-opacity-input`, %) |
| Lane | left only | ✓ Inspector › Span › Axes |
| Delete | left (`span-delete-btn`), right, floating bar, footer | ✓ Inspector › Span › Advanced; floating bar, Delete key, footer (U2b) |
| Add a span, a reference line (with value and label) | Style panel (right Figure tab and dock) | ✓ Inspector › Figure › Advanced; dock copy (U2b) |

### Several items (canvas Shift-click)

| Setting | Where before U2a | After U2a |
|---|---|---|
| Duplicate, delete | floating bar (`plotter-float-duplicate`, `plotter-float-delete`) | ✓ floating bar (quick actions); Inspector › several items › Advanced (delete all) |
| Shared properties | nowhere (the Inspectors showed the last item) | ✓ Inspector › several items › Appearance: colour, "Mixed" until edited (new) |

### Figure and axes (`StyleAndAxesPanel.tsx`, mounted in the right Inspector's Figure tab and in the dock)

| Setting | Where before U2a | After U2a |
|---|---|---|
| Figure title, X label, Y-left label, Y-right label | Style panel ×2 | ✓ Inspector › Figure › Appearance; dock copy (U2b) |
| Legend position (`plotter-legend-position`) | Style panel ×2 | ✓ Inspector › Figure › Appearance; dock copy (U2b) |
| Aspect, base font size, tick direction, despine, minor grid | Style panel ×2 (minor grid also toolbar) | ✓ Inspector › Figure › Appearance; dock copy (U2b) |
| Axis limits X/Y min/max, reset, clear | Style panel ×2; footer limits bar (`plotter-limits-bar`, `quick-reset-limits`, `quick-clear-limits`); axis popover | ✓ Inspector › Figure › Axes; footer limits bar and axis popover (U2b/U3) |
| Show X/Y label, show X/Y ticks | Style panel ×2 | ✓ Inspector › Figure › Axes |
| Tick format X/Y, display remap X/Y | Style panel ×2 | ✓ Inspector › Figure › Axes |
| Per-lane Y limits and labels (stacked) | Style panel ×2 | ✓ Inspector › Figure › Axes |
| Log X/Y, auto range | toolbar; axis popover (`plotter-axis-popover`) | ✓ unchanged (toolbar, axis popover) |
| Custom style presets (save, apply, delete) | Style panel ×2 | ✓ Inspector › Figure › Appearance; dock copy (U2b) |
| Shaded spans list, reference lines list | Style panel ×2 | ✓ Inspector › Figure › Advanced |
| Python code preview | dock copy only (`plotter-style-python-code`) | ✓ unchanged (dock) |
| Plot theme | toolbar (`plotter-theme-select`) | ✓ unchanged (toolbar) |

### Mode

| Setting | Where before U2a | After U2a |
|---|---|---|
| Mode (time, X-Y, FFT, histogram, eye …) | toolbar (`plotter-mode-select`) | ✓ unchanged (toolbar) |
| Eye: UI, offset, span; trace (`plotter-mode-trace`) | Style panel ×2 | ✓ Inspector › Figure › Mode (eye mode only) |
| Eye render style, palette, mask, mask width/height (`plotter-eye-*`) | Style panel ×2 (`StyleExtrasSection.tsx`) | ✓ Inspector › Figure › Mode (eye mode only) |
| Histogram: bins, density, Gaussian; trace | Style panel ×2 | ✓ Inspector › Figure › Mode (histogram only) |
| X-Y source | Style panel ×2 | ✓ Inspector › Figure › Mode (X-Y only) |
| Mini-FFT on/off, range, waterfall offset (`plotter-mini-fft-toggle`) | Style panel ×2; toolbar (`plotter-toggle-minifft`) | ✓ Inspector › Figure › Mode; toolbar |
| Protocol decoders (add, settings, delete) | Style panel ×2 | ✓ Inspector › Figure › Mode |
| View bookmarks (save, go, delete) | Style panel ×2 | ✓ Inspector › Figure › Advanced (toolbar popover in U3) |
| Single / stacked, A/B cursors, Y cursors, snap, grid, paper preview | toolbar | ✓ unchanged (toolbar) |

### Data

| Setting | Where before U2a | After U2a |
|---|---|---|
| Open, paste, quick preset, CSV mapping, channel search, add all, remove run, data table, save/load session | Data tab (`plotter-data-panel` …) | ✓ unchanged (Data tab) |
| Sample precision, max error (`plotter-precision-select`, `dataset-precision`, `dataset-max-error`) | Data tab | ✓ unchanged (Data tab) |
| Calc formula (`plotter-calc-expr`), fit model, quick shade A–B | dock | ✓ unchanged (dock) |

Result at the end of U2a: every row above is still reachable (73 ticks); nothing was dropped. The Inspector also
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
