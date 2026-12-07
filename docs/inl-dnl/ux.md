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

- **Wheel:** zoom needs Ctrl (or ⌘), pan needs Shift, as in the plotter; plain wheel scrolls the panel under it.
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
- **Phone:** the chart first and full width; Logs, Inspector and dock as bottom sheets (plotter design.md §9); 40 px
  targets; no hover-only controls.

## Words

Plain words first, the standard term next to it: "Step size error (DNL)", "Distance from the straight line (INL)",
"End-point line (terminal based)", "Best-fit line (independently based)", "Differential (P − N)", "Common mode". Numbers
in LSB by default with V and % of full scale one click away (toolbar units control).
