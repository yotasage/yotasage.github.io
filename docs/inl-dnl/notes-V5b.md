# Notes from step V5b: annotations (page)

Step V5b of [milestones-2.md](milestones-2.md) (D36, D37). Module lines in [modules-page-view.md](modules-page-view.md)
("The notes"), the checks in [modules-harness.md](modules-harness.md) (area `annotate`), the rules in [ux.md](ux.md)
and [howto.md](howto.md).

## What V6 must know

- **Where notes work**: Transfer, INL, DNL (markers on their codes), the DNL histogram (text and arrows) and the Sweep
  (text and arrows; its x is time, so the Marker tool is off there with the reason in its title, and M does nothing). The More ▾ charts and
  the ADC charts show the three note tools off ("not available on this chart yet"): BL433.
- **The strip**: three note buttons beside V H Z cut the one-row strip at 1280 px (area studio), so the note tools
  sit in one menu button, Notes ▾ (`inl-tool-notes`), whose icon is the note tool chosen; to fit it, the strip's gap went from 8 to 4 px and the view buttons from 24
  to 22 px. At 1280 the widest strip (NB, Up/down) now just fits: anything new in the strip needs room found first.
  Check 1280 and 1024 in V6's shots.
- **State**: notes are `InlEditState.plots.notes[chartKey]`, each change one undo entry ("add text", "move arrow", "edit
  marker", "delete text"; colour and size are "edit"). Saved in the session file only (D37); the session's chart keys
  hold the source id, so notes come back on the same logs.
- **Hit order on a chart box** (capture listeners): legend, view hook (skips the legend and notes), notes (skips the
  legend), then the chart's own React handlers. A press on a note never picks a code.
- **Orphans**: a marker whose code or trace is gone is drawn nowhere, kept in the state and named on a line under the
  chart (`inl-ann-orphans`) with a Delete button; a report or export without that trace (the report has no faint
  comparison) simply leaves it out.
- **Choices made**: the editor is one line (Enter keeps); a new arrow keeps an empty label on Enter, Escape drops it;
  leaving the editor keeps what was typed; after placing a note the tool returns to Select; the popover's default colour
  is the ink (a marker's: its trace's colour).
- Left for later: BL433 (notes on the other charts), BL434 (keyboard selection and moving of notes, a multi-line
  editor); BL432 (rich text) stays.
