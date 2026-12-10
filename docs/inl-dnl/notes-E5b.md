# INL & DNL analyser: notes of step E5b (the settings: Figure and Look, presets, undo, session)

Step E5b of [milestones-7.md](milestones-7.md) (D82, D84–D87). Module map: [modules-export-tab.md](modules-export-tab.md) "The settings".

## What was built

- **Settings on the right** (ExportView.tsx): the tabs Figure · Look over the plotter's `InspectorFrame` (320 px, 280 px
  below 1280 px, its rail when hidden; on a phone after the list, sized by its content). FigurePanel.tsx and
  LookPanel.tsx in the plotter's `Section`, `Field`, `Row`, `PlSelect` (fields.tsx), the INL Inspector's inputs.
- **Undo and Redo**: the tab's own stack (E1's history.ts), buttons at the toolbar's end with the label in the title,
  Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y while the tab shows (not in a text field). `edit(e, { label, also, merge })` makes one
  entry of several edits (a source or chart change with its rename, the notes through `replace`).
- **Kept and session**: `inl.export.v1` after each change (300 ms, and when the tab closes); a reload's figures are
  matched by source kind and name, and again as sources open. The session's `export` (session.ts keeps it as a plain
  object) is read by the tab when it shows (`pending` in the hold), one undo entry. The page setup is written to the
  shared `ys.plotter.exportSetup.v1` when it changes.
- **Look**: look presets and saved presets in one choice ("Custom" after a change), Save look as preset…, Rename,
  Delete; the page through `ExportSetupFields` unchanged. The colour check names pairs per panel; the four sources are
  cited through a Bibliography of the page's references (pages/inl-dnl/main.tsx loads the keys). **Choice made**: the
  warning (`data-state` warn) is for normal vision and the three colour blindnesses; greyscale print is a softer note
  of its own (`inl-xt-l-grey`), since Okabe–Ito's blue and vermilion are ΔE00 ≈ 8 apart in grey and would otherwise
  warn on every two-trace chart.
- **Fixed from E5a**: a drawing done within 150 ms left "Drawing the preview…" up for good (the wait's timer fired
  after it); the preview's session input is keyed on the session's data, not on `x` itself, whose `busy` flips with
  every worker request.
- **Background none** draws the preview with a clear `bg` and `plot` in the theme, over a checker board.
- **Figure**: see the module map. Notes are drawn by `lookSource` (look.ts `LookExtra.notes`): text and arrows; a
  marker note needs its trace's points (no `MarkerSource` here), so it is kept but not drawn yet.

## What E5c and E6 must know

- **Files** is the third settings tab (D81): add `'files'` to `PANES` in ExportView.tsx and its panel; the frame's
  head and `data-pane` follow.
- **files.ts must pass the notes** (`lookSource(…, { notes: figure.notes })`) or the files lose what the preview
  shows; the Python and TikZ specs do not draw notes from a figure yet.
- **Background none**: files.ts must draw with the same clear theme (`bg`, `plot` transparent) for PNG, SVG and PDF;
  figures.ts `figurePng` fills white first today (right for JPG only).
- **The Sweep's lanes** are `sweepTraces(fig.options)`; files.ts must ask its lanes with them as Preview does.
- **Unmatched figures** (a reload or a session without their source) are drawn as "gone" by the preview only; the
  row is not marked yet, and Save all must skip them (E1's note).
- **E6** (from the Analyser): a figure made from the chart copies the chart's looks into `looks`, its view into `view`
  and its notes into `notes`; the Figure panel shows them as here. `edit` with `also` gives one undo entry.
- Settling: its `step` option has no field (settlingInput draws the one profile; BL489's builder will add it).
- The Sweep's `from`/`to` options have no field: the Sweep's time range is its axis range (x of its panels).

## Checks

Area `exporttab` part 2 (ui-exporttab-b.mjs), areas `a11y` and `contrast` (the settings in three themes), `bjs`;
`npm test` (Node 26), `npm run typecheck`, `npm run check:repo`. Shots at 1440 and 390 in Light and Dark looked at.

## B-JS

117.9 kB (E5a: 117.6). The panels, words and fields are in the part `exportTab`; the first load gains the hold's
`pending`, `sessionExport()` and its two callers (useInlMemory.ts, InlTool's session callback), the session's
`export` being written whatever tab shows. Within the 120 kB budget; trimmed once (no effect in `useExportHold`).
