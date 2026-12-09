# Notes from step V5a: annotations (engine)

Step V5a of [milestones-2.md](milestones-2.md) (D36, D37). Module lines in [modules-charts.md](modules-charts.md)
(plot/annotate.ts, plot/annotateForm.ts). Engine only: nothing on the page changes until V5b.

## The notes

- `InlNote` = `TextNote | ArrowNote | MarkerNote`. The first two are the plotter's `PlotAnnotation` (type import) with
  `subplot` the chart's panel id (`main`, `res`, `dnl`, …) instead of a number; `yAxis` is kept and ignored (one y per
  panel). `color: ''` means the theme's (ink for text and arrows, the axis colour for a text box's border).
- `MarkerNote` `{ id, kind: 'marker', subplot, trace, code, color, bgColor?, fontSize?, text?, labelDx?, labelDy?,
  showLabel? }`: pinned to `code` of trace `trace` (a trace id of the chart, `inl`, `log:<id>`, …). Its place and
  value are looked up when drawn, so it follows the data when settings change. **The marker rule**: when the source
  has no point for the trace and code (trace gone, code not measured, NaN), the marker is drawn nowhere and listed in
  `layout.orphans`; it stays in the state (an undo or a setting back brings it back). A pin more than 4 px outside its
  panel (zoomed away) draws nothing and is not an orphan.
- Ids `n<k>` from `nextNoteId(list)`, unique per chart key.

## The API V5b calls

- Draw: `const NL = noteLayout(notesOf(plots, key), chart.panels, theme, { measure, source, label, unit, placeholder })`,
  then `withLegend(withNotes(chart.list, NL), legendLayout, theme)`: notes between the chart's list and the legend, on
  screen and in the figure exports and report alike. `measure(text, font)` is the canvas' (the default estimates
  0.6 em a character); `label(code, value)` the page's `t('inl.ann.markerLabel', { code, value: … + unit })`;
  `placeholder` = `t('inl.ann.placeholder')`.
- Source: `seriesSource({ [traceId]: { codes, y, x?, value?, colour? } })` from the data the chart draws (x defaults
  to the code; `value` is what the label shows, default y; a NaN y is a code without a point). Lookups are binary
  searches when codes and x ascend, else scans.
- Hit: `noteHit(NL, px, py)` → `{ id, handle } | null`; `onNote(NL, px, py)` for usePlotView's `skip`, so the Pan and
  Zoom box tools leave a note alone. It goes after the legend's own capture listener (the legend stays on top).
- Drag: keep the note and its `NoteBox` (`NL.boxes`) of the press and call `dragNote(note, handle, box, dx, dy, source)`
  with the whole drag so far on every move; commit one `putNote` at the end (one undo entry).
- Create: `newNote('textbox' | 'arrow', panel, px, py, id, { text, color, tail })` (an arrow's tip at the pointer, its
  tail at `tail` or 48 px left and 36 px up, turned back into the panel); `markerAt(panel, px, py, shownTraceIds,
  source, id)` (the trace whose point at the nearest code is nearest the pointer).
- State: `addNote` (unchanged when the key holds 64 or the id is taken; `canAddNote`), `putNote`, `removeNote`, each
  through the same `commitWith` path as plotLooks.ts' `send`, labelled `noteUndoLabel({ kind: 'add' | 'move' | 'edit'
  | 'delete', note: kind }, t)` ("add text", "move arrow", "edit marker", "delete text"; NB "legg til tekst", …).
  Words: `inl.ann.*` and `inl.undo.*Note` in lib/ui/i18n/inlLooks.ts (`inl.note.*` is the status note's).
- Session: session.ts now passes `readPlotNote` to `readPlots` and `plotsJson`, so a file's notes are checked field
  by field (a bad note dropped, a bad colour or size dropped from a kept note; text ≤ 1000 characters, line breaks
  and tabs only as control characters; ids `[A-Za-z0-9_-]{1,40}`; the plots caps of V4a: 64 notes a key, 4 kB a note).

## Handles and sizes (the plotter's)

| Kind | Drawn | Handles (px) |
|---|---|---|
| Text box | left edge at x, centred on y; padding 8, font 11.5 (600, or 400 with `fontWeight: 'normal'`), line 1.35 em, text ≥ 36 px, border 1.25, background 0.94 | `body`: the box and 4 around it |
| Arrow | tail → tip 1.8 px, filled head 10 px at ±30°; text in a box centred 4 px above the tail (font 11, line 1.32 em, padding 6 × 4) | `tip`, `tail`: 12 around each (tip first); `body`: 8 from the shaft or on its text box (3 around) |
| Marker | ring r 5.5 (1.8 px, a 4 px halo in the plot colour), label box 20 px high, font 11, 10 px right of and 6 px above the ring (left of it near the right edge, never above the panel) or at its dragged offset, a leader (dashed once dragged) | `body`: 12 around the ring (drag: along x, snapped to the nearest code with a point); `label`: the label box and 3 around it (drag: sets `labelDx`, `labelDy`) |

Hits count only inside the note's panel (what the clip shows); the last note drawn is hit first. A drag that would
leave a log axis (a value ≤ 0) keeps the value.

## Checks

`plot/annotate.test.ts` (9 tests): drawing at a zoom on linear and log10 panels (clip = panel, pixels, the plotter's
box sizes, colours, the face measured, nothing for another panel or a value a log axis cannot draw); no notes → every
golden chart's list unchanged, a note on each golden chart's first panel inside its clip; every handle hit and missed
just outside, the last on top, nothing outside the panel; drags and back on linear, zoomed and log panels for every
handle, the marker's snap and label; a marker following new values and orphaned when its code or trace goes; the
source; new notes; the state and undo labels; the session round trip of every kind and bad input dropped. The chart
goldens are unchanged (`npm run check` in scripts/harness/inl). Left for later: rich text in notes (BL432).
