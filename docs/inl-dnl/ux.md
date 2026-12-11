# INL & DNL analyser: UX

The analyser follows the plotter's interaction rules ([docs/plotter/ux.md](../plotter/ux.md): principles, keys, undo
and redo, opening data, the start screen, touch, accessibility) inside the studio shell of [design.md](design.md)
(D14, owner, 2026-12-07). This file adds what is specific to the analyser.

## The flow

The work runs **Data → Steps → Levels and codes → Results** without settings: the shell shows the result as soon as
the last stage is done. Every stage's automatic choices are on the status line as **assumption chips** with their
values ("64 levels · dwell 22.5 min · settling 1 reading (auto) · B clock +8 h 02 min 53 s · pair A − B · codes 0–63
by voltage · end-point line"). A chip opens its setting's one home in the Inspector. Nothing is a mode the visitor
cannot leave: every automatic choice has a visible way back to automatic, and undo.

## The first minute

1. The start screen (plotter ux.md §6): drop zone with Open and Paste, "Try an example" (D15), the formats it reads,
   "Files stay on this device".
2. Dropping `A0.CSV` and `B0.CSV` lists two logs, A and B, in the Logs panel; the canvas shows the INL with the
   overview strip above it, the summary chips along the bottom, the per-code table in the dock. Because the two logs
   mirror each other and their edges coincide after a clock offset, the Logs panel suggests the pair (A = P, B = N)
   and the clock chip says "B's clock is 8 h 02 min 53 s ahead of A's (fitted on 145 edges, ±0.4 reading)"; accepting
   the pair makes the differential the shown result (D18, D19).
3. Dropping `A1.CSV` later joins log A (the panel says why: "same name with the next number, starts 1 s after A0
   ends"), and every result updates.
4. The visitor narrows the range by dragging on the overview strip or typing clock times; excluded parts are shaded.

## Interaction rules (analyser-specific)

- **Wheel** (V4b-1, on every chart, the Sweep included): every wheel action needs a modifier, as in the plotter.
  Ctrl (or ⌘)+wheel zooms X about the pointer, Ctrl+Shift+wheel zooms Y, Shift+wheel pans X, Alt+wheel pans Y; over
  an axis, Ctrl+wheel zooms that axis. A plain wheel changes nothing on the chart (the page may scroll) and the status
  line says "Ctrl+wheel to zoom, Shift+wheel to pan" for 2 s.
- **Tools and drags** (V4b-1): the view tools' Select (V, the default: a click picks a code, and on the Sweep a drag sets
  the range and Shift+drag leaves a stretch out, as before), Pan (H) and Zoom box (Z; Alt+drag zooms out, the box's
  inverse). Space held or the middle button pans from any tool. Double-click (a double tap) or R fits, Y fits Y over
  the X in view, B and Shift+B (and the strip's arrows) go back and forward through the views (one entry per wheel
  turn, drag or pinch; at most 50 per chart), + and - zoom about the centre. Touch: one finger is the tool, two fingers
  pan and pinch.
- **Drag zoom** (P4, D51, the plotter's right-drag): a right-button drag zooms to the box on every chart in every tool
  (from the x-axis strip x only, from the y-axis strip y only, across stacked panels such as the transfer's two x only,
  Alt zooms out; on the Sweep the time axis only); in Select a plain left drag on empty plot area does the same on
  every chart but the Sweep, whose plain drag keeps choosing the range (mouse and pen only; a press that moves under
  5 px stays a click and picks its code; the legend and the notes keep their presses). In Select a left drag on an
  axis strip pans that axis (not on the Sweep). One history entry per box; the first drag zoom of a visit shows
  "Drag zooms · right-drag anywhere · double-click fits · B goes back" for 2 s. The browser's menu is suppressed over
  the plot areas and their axis strips only (and after a right-drag let go elsewhere). One finger on touch in Select
  scrolls the page and picks, never zooms or pans. The keys work when the focus is not in a field, a dialog or a menu; arrow keys keep stepping codes and
  F stays the stage's fullscreen. V6c: the charts that show one code (Drift, Averaging, Auxiliary) have a 28 px head
  above the chart that is their title and the code selector in one ("Code ◀ 37 ▶ · the largest run-to-run spread",
  then Largest spread or Mid-scale back to the suggestion); ◀ ▶ step through the codes with data for that chart, a
  typed code without data is refused with the reason under the field (↑/↓ in the field step too, Esc reverts), and
  Page Up / Page Down step while the chart has the focus (key map row `chart-code`). Every change is the page's one
  pick, so INL and DNL follow; the head is not in the strip, which keeps its one row at 1280 px. Each chart (kind and source) keeps its own view while the page is open; views are
  not undone (Ctrl+Z is for settings). Figure exports draw the view as on screen; the report is always fitted.
- **Notes** (V5b, D36, D37): the view tools' Notes ▾ beside V H Z (one menu button, so the strip kept one row at 1280
  px) holds the tools Text (T), Arrow (A) and Marker (M); the keys choose them only on a chart that takes them. Text: a click places a
  box and opens an editor over the chart (Enter keeps, Escape or empty text cancels, leaving the field keeps). Arrow: a
  drag from the tail to the tip (a click: a default arrow up-left of the tip), then the editor for its optional label.
  Marker: a click pins a marker to the nearest code of the shown trace nearest the pointer; its label is the code and
  the value there, and it follows that code when the values change. Its leader is dashed while the label sits in its
  automatic place and solid once the label has been dragged (P7; the rule the FFT and the plotter take in the FFT's
  U8c), also in the figure exports, the report and the Python figure. After placing, the tool goes back to Select;
  Escape also does. With Select (or Pan, Zoom box: a press on a note is the note's) a click selects a note (handles
  drawn, a popover under it with colour, text size, Edit text and Delete), a drag moves it by the handle hit (an
  arrow's tip or tail alone, a marker along its trace snapping to codes, its label freely), a double-click edits its
  text, Delete or Backspace deletes it. Every add, move, edit and delete is one undo entry ("add text", "move arrow",
  …; a drag is one). Notes belong to their chart (kind and source), are saved in the session file, never in the link
  or the kept settings, and are drawn in figure exports and in the report's INL and DNL charts. A marker whose code or
  trace is gone is drawn nowhere and named on a line under the chart with a Delete button. Charts without notes yet
  (BL433) show the note tools off in Notes ▾ with a title saying so; the Sweep's marker is off (its x is time, not codes).
- **Figure for publication…** (P6c-2, D54): the last item of each chart's export button (the Sweep's too) and one per figure in
  Export ▾ open a dialog (loaded on first use, "Loading the figure dialog…" on the status line after 150 ms; the focus
  moves in, Tab stays inside, Escape or Close gives it back to the button that opened it; a bottom sheet on a phone).
  Left: the plotter's setup fields (preset, size and unit, text and line points, DPI, font), shared with the plotter and
  kept; any edit makes the setup Custom, Reset is the Default (No forced modes), and a line under them says the size,
  text size and the PNG's pixels and DPI made. Right: the preview, the PNG's own drawing at 96 DPI, at its printed size
  or shrunk to fit with the percentage said. Under them PNG, SVG, PDF, Python, ZIP of all and Copy Python; each file's
  wait is on the status line and, after 150 ms, in the dialog's status (the ZIP counts its five files), then "Saved …".
  The Default draws the drawn files at the chart's own size, as the one-click exports, which stay as they were.
- **Legend and Traces ▾** (V4b-2, D36, D37): one legend per chart drawn in its canvas over the room of all its panels,
  in the corner with the least data (an occupancy grid of the drawn items) or where it was dragged (kept per chart kind
  as a share of the room left). A click on a name hides or shows the trace (hidden ones stay listed at 35 % opacity), a
  click on its swatch opens the plotter's `ColorSwatchPicker` as a popover at the entry (a colour shows at once and is
  one undo entry once the picking pauses for 350 ms or the picker closes), a drag of 4 px or more moves the legend. A
  press on the legend is never the tools' (no pick, pan or box). Bits, Averaging, Noise and the comparison charts no
  longer draw a legend of their own on the page (their builders still do by default). The left panel's **Traces**
  tab (W5b, D60; opened by the toolbar's Traces button `inl-chart-traces` and the legend's "+ n more") is the
  keyboard's way: the plotter's trace rows for the chart shown (eye with Alt-click solo, the row marked while its trace
  is in the Inspector, name, the pen opening the Inspector), Default looks and Legend back in the corner. Show ▾'s ±0.5 LSB, ±1 LSB and
  polynomials are traces too: unticking hides them (still listed), ticking asks for them and shows them. Every change
  is an entry of the page's one undo stack ("hide B", "colour of B", "move legend").
- **The left panel** (W5a–W5d, D59, D60, D65): tabs **Data · Traces** (arrows, Home, End; the tab kept). Data holds
  Open files (the accent button while nothing is open), Paste and Example in one row, the recent logs while nothing is
  open (once on the page: here while the tab is on screen, else in the start area), the pair block and the log cards.
  **Remove** a log or a file by the card's trash, "Remove log" / "Remove file" in a ⋯ menu or Delete on the focused
  row: one undo entry ("remove log B"), the status line saying what went and that Ctrl+Z brings it back; Undo gives the
  same logs, pair, clocks, selections and headline back. The focus goes to the next row (else the one before), after
  the last log to Open files. A removed part stays in memory until Close all; files opened after a remove group as if
  the removed parts were not open and take the next free names (D65: the example again gives A (2) and B (2)).
- **The trace inspector** (P5b, D52, D53; W4b-1, D61: in the right panel's Inspector tab, which every opening shows, with the head "Log · A", "Pair · A − B" or "Trace · …" and × back to "Analysis"): the Inspector gets a section **Trace** at its top ("Trace · A",
  "Trace · INL (INL chart)"), closable with ×, opened by a press on a log's box in Logs (W2, D58, as the plotter's trace
  rows: the name, the card's empty space or its colour mark, which is a plain mark dimmed while the log's trace is hidden;
  not its ⋯ menus or P/N badge; the name is the row's button for Enter and Space, a double-click renames; it selects the
  log, makes no undo entry, focuses the section's heading and × gives the focus back to the name) or on the pair's box
  (the Pair section and the Sweep's A − B), a double-click on a legend name (a name's single click waits
  280 ms for a second one, so a double-click never hides it), the legend popover's **More…** and **⋯** (Properties…)
  on a Traces ▾ row (which closes the menu and focuses the section's heading); a phone opens the Inspector sheet (W4b-1). It shows
  only what the trace's kind draws: colour (the plotter's ColorSwatchPicker: swatches, the native picker, a typed hex),
  line width 0.5–6 px and line style for lines and guides, markers and their size for lines and points, opacity 10–100 %
  for all, the legend name, "Shown in this chart" (from a chart) and **Reset this trace**. A log's trace (`log:<id>`)
  edits the log's look in every chart (colour in `edit.colours`, the rest under the looks' kind `*`), with "Every chart
  · Only in this chart (…)" when opened from a chart; a chart's own trace is per chart kind. Numbers and the colour are
  committed after 350 ms of quiet or when the field is left: one undo entry each ("line width of INL"), none for a
  value that changes nothing. Traces ▾'s rows show each trace's look in a small sample.
- **The strip and the Sweep** (V6a): each control has one place. Zoom, Show all and the traces of every chart are the
  view tools' (Fit, the Zoom box, + and -, Traces ▾; W1, D57: in the toolbar row, the same place for every chart); the Sweep's own row keeps what only the Sweep does (drag mode, Whole
  log, From and To, flagged readings, fullscreen), and its band colours are in its Show ▾. With an accepted pair the
  Sweep shows A − B alone at first; P, N and the common mode are in its legend and Traces ▾, listed hidden, and a
  click there shows each as a lane of its own (one undo entry, kept with the looks); hidden again, its lane goes. With
  every one hidden, A − B keeps its lane, empty. Below 1280 px the strip wraps rather than scrolling its controls out
  of sight; below 768 px it is one line that scrolls sideways (W1).
- **A long legend** (V6a, BL430) takes at most half the chart's height: the traces past that fold into a last row,
  "+ n more in Traces", whose click opens Traces ▾ with every trace. The hover readout moves under the legend wherever
  it would cover it.
- **Every wait shown** (CLAUDE.md): the running stage, its share done and time left on the status line, and a busy
  note in the place whose result is being recomputed (dimmed, never shown as current); short waits (< 150 ms) show
  nothing; Cancel within 200 ms.
- **Undo/redo** for every setting and manual edit (Ctrl+Z, Ctrl+Shift+Z) with labels on the status line ("Undo: B's
  clock 8 h 02 min 53 s → 8 h 03 min"), not for opening files.
- **Selection links every view:** a click on a code in a chart, the table or the overview selects it everywhere and
  puts it in the Inspector; arrow keys step through codes when the canvas has focus; Enter opens its visits in the dock.
- **Warnings lead somewhere:** a warning chip (non-monotonic code 37, partial run, off-schedule edge, 12 flagged
  readings left out, clock fit residual high) opens the place that shows it.
- **Clock offset:** typed in the Inspector (h, min, s and an optional rate in ppm), nudged by ± 1 reading with keys,
  or reset to the fitted value or to "header clocks only"; the overview of the second log moves live while it changes.
- **Headline strip (H2a, D40):** the stage's first row on every tab and at every width: one tile per figure (label,
  the value's number in large type, one sub-line), each exactly its Results row's value; a press (or Enter) opens the
  rail at its Results tab (its overlay or the phone's Results sheet when closed; W4b-1), unfolds More figures if the row is there, scrolls to the row,
  flashes it and gives it the focus. A figure the source has not is "—" with the reason, not a button. The toolbar's
  headline toggle hides it to 0 px and back (kept, no undo entry: a view). More tiles than fit scroll sideways with a
  fade and a "›" on the side that has more; values are never cut.
- **Configuring the strip (H2b, D41, D43, D44):** Customize… at the strip's end (its name says the preset): presets as
  radios (By source: DAC static on a DAC source and ADC static on an ADC log; DAC static, ADC static, Production
  chosen hold on every source; Custom when edited), every figure of the shown kind with a tick box, the strip's own
  first with a drag handle (also ArrowUp/Down on it) and ↑ ↓ that keep the focus on the figure moved, a unit switch
  where a figure has two, "(not in this source)" where its tile would be "—", Reset. A pin beside a Results row's
  name shows that figure in the strip (pressed while it is there). Each tile's ⋮ (or its context menu): its units,
  Move left, Move right, Remove, Limit… (lo/hi in the unit shown; monotonic "must be monotonic"; INL and DNL edit the
  Inspector's limits: one setting, both ways in), Customize…. A value that rounds onto its limit (0.477 beside "≤ 0.477",
  failing on 0.4771) is compared in the sub-line with the digits that decide it ("Fail · 0.4771 > 0.477 LSB"; the
  whole words "Limit ≤ 0.477 LSB; the value is 0.4771 LSB"), H3. Every change is one undo entry ("Headline: add LSB");
  collapse is not. The tiles live in the session file and the kept settings; the dialogs close on Escape or a press
  outside and give the focus back.
- **Meter view and compare (H2c, D45):** the meter button above Customize… lifts the strip over the whole stage: the
  tiles in near-square cells in the largest type the longest value allows (at least 64 px at 1440×900, 32 px on a
  phone), labels, sub-lines and pass/fail still shown, the shown source named at the top; a tile is still a pointer to
  its row. The button again or Escape (not while typing, not with a menu open) gives the chart back as it was (it stays
  mounted under it); the meter view is kept like collapse (a view, no undo entry). "Compare with" (in Customize… and
  each tile's ⋮) picks a reference among the other sources of the shown kind (the pair and the logs, or the ADC logs);
  each numeric tile then adds "Δ …" after its limit (the value stays its row's), of magnitudes for max |INL| and
  |DNL|; states and the pick have none. The chip "Δ B ✕" before the buttons stops comparing in one click. The
  reference is one undo entry and lives in the session file, never in kept settings; when its source goes away it is
  dropped with a note in the toolbar. The strip's sub-line shows short forms ("Pass · ≤ 0.4 % FS · Δ +0.012 LSB") and
  tiles grow to their text, so nothing is cut (the row scrolls instead); the whole words are in the title and read by
  screen readers.
- **Phone:** the view tools on the toolbar's second line (W1, D57); the headline strip (one row, swiped), then the chart
  full width with its strip (one line that scrolls sideways: tabs, More ▾, Show ▾; the note hidden); the status note keeps two lines beside "Details"; Setup, Results and Dock as sheets from the bottom bar (plotter design.md §9), Theory the top bar's tab (P3); 40 px
  targets; no hover-only controls.

## Words

Plain words first, the standard term next to it: "Step size error (DNL)", "Distance from the straight line (INL)",
"End-point line (terminal based)", "Best-fit line (independently based)", "Differential (P − N)", "Common mode". Numbers
in LSB by default with V and % of full scale one click away (toolbar units control).
