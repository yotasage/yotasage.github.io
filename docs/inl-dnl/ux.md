# INL & DNL analyser: UX

## The flow

One page, top to bottom (and left to right at desktop width): **Data → Steps → Codes → Results**. Each stage shows
what it found and what it assumed, as chips with the value ("64 levels · dwell 22.5 min · settling 1 reading (auto) · B clock +8 h 02 min 53 s · pair A − B ·
codes 0–63 by voltage · end-point line"). Clicking a chip opens that setting in place. Nothing is a mode the visitor
cannot leave: every automatic choice has a visible way back to automatic and undo.

## The first minute

1. The page opens on a start area: drop zone with Open and Paste, "Try an example" (D15), the formats it reads,
   "Files stay on this device".
2. Dropping `A0.CSV` and `B0.CSV` shows two logs, A and B, each with its overview (the staircase with steps as bands,
   runs marked, flagged readings marked) and immediately the INL and DNL of both, with the summary tiles.
3. Dropping `A1.CSV` later joins log A (the panel says why: "same name with the next number, starts 2 s after A0
   ends"), and every result updates.
4. The visitor narrows the range by dragging on an overview or typing clock times; excluded parts are shaded.

## Interaction rules

- **Wheel:** zoom needs Ctrl (or ⌘), pan needs Shift, as in the plotter (its R7): plain wheel scrolls the page.
- **Every wait shown** (CLAUDE.md): the stage that runs, its share done and time left, in the stage's own place and
  in one status line; short waits (< 150 ms) show nothing. Older results are never shown as if current: a stage that
  is recomputing dims its results and says so.
- **Undo/redo** for every setting and manual edit (Ctrl+Z, Ctrl+Shift+Z), not for opening files.
- **Hover and keys on charts:** hover shows the code, level, INL, DNL and their uncertainty; arrow keys step through
  codes when a chart has focus; Enter on a code opens its visits.
- **Links between views:** a click on a code in any chart or the table selects it everywhere (charts, table, overview
  bands of its visits).
- **Warnings lead somewhere:** a warning chip (non-monotonic code 37, partial run, 12 flagged readings left out) jumps to
  the place that shows it.
- **Phone:** stages stacked, charts full width, settings in bottom sheets, 40 px targets.

## Words

Plain words first, the standard term next to it: "Step size error (DNL)", "Distance from the straight line (INL)",
"End-point line", "Best-fit line". Numbers in LSB by default with V and % of full scale one click away.
