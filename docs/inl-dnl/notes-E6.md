# INL & DNL analyser: notes of step E6 (out of the Analyser)

Step E6 of [milestones-7.md](milestones-7.md) (D84, D93, D94). Module maps: [modules-page-results.md](modules-page-results.md)
(FileSession.tsx, FigureButton.tsx, figureRegistry.ts), [modules-page-parts.md](modules-page-parts.md),
[modules-export-tab.md](modules-export-tab.md) "The page" (ExportView, SaveMenu, DataDocs).

## What changed

- **Toolbar**: Export ▾ is one button `inl-export-open` (Ctrl+E as before) opening the Export tab. File ▾ ends with Save
  session, Open session and Copy settings link (`inl-menu-session-save`, `-open`, `inl-menu-link`); the session input
  and the message moved with them into FileSession.tsx (ExportMenu.tsx renamed, its menu gone).
- **The chart's button** (FigureButton.tsx, ids unchanged) is a plain button: `askShown()` and the tab opens; ExportView
  takes the ask once the doc and the chart's source are there and adds the chart with the Analyser's view (plotViews.ts
  `getViews()`: the views are not in `x.edit.plots`), looks (`styleOf`, the log-wide `*` merged), legend place, notes
  and code. A like figure is selected; its note offers Replace (`inl-xt-replace`). "Add the chart shown" does the same.
- **Removed**: FigureExport.tsx, ExportItems.tsx, exportMenuPart.ts, the parts `figExport` and `exportMenu`,
  styles/InlExport.module.css, inlFig*.ts, inlExportMenu*.ts and their registers, exportRun.ts' `saveFigure`. Words
  moved: the session items' to inlExport*.ts (first load), the tables' titles to inlExportTab*.ts (`inl.xt.dataTip.*`).
- **Nothing lost before E5c**: Save ▾ (SaveMenu.tsx) saves the selected figure in any of its formats (files.ts jobs,
  made as the preview draws: Preview.tsx `onMade`; files.ts' `FileFigure.plain` for the settling chart), and Data and
  documents (DataDocs.tsx) is a button per item and format, with a source choice for the Codes and ADC tables.
- **Preview fix**: a drawing done before the 150 ms mark no longer leaves "Drawing the preview…" on (the slow timer is
  cleared when the drawing ends). "Add the chart shown"'s accessible name is its visible text (axe
  `label-content-name-mismatch`).

## What later steps must know

- **Notes are copied, not drawn**: the tab's preview and files do not draw a figure's notes yet (E5b/E5c); the report
  still draws the Analyser's. Area `annotate` checks the copied count (`data-sel-notes`) where it read the chart SVG.
- figureRegistry.ts' `build` and `py` closures (seven charts' registrations) have no reader left; only the slot's
  presence and the ADC chart's name are read. Dropping them (with `useChartLegend`'s and `useChartNotes`' figure
  helpers if unused) is a backlog item for the coordinator.
- E5c replaces SaveMenu.tsx and DataDocs.tsx's buttons with its Files settings and Save all; keep their test ids or
  move the harness helpers in ui-exports.mjs (`chartToTab`, `saveSelected`, `grabFigure`, `grabData`).
- InlTool.tsx is at 40.6 kB of 40.96: E5b's additions there must move something out.
- **B-JS lesson**: the part must not import a first-load module the part did not import before (FigureButton.tsx,
  plotViews.ts, FileSession.tsx): Turbopack then splits the first load's chunks and B-JS grew 1.0 kB (119.7) by
  compression alone. ExportTab.tsx hands them in as `ANALYSER_LINK` (prop `link`); with it B-JS is 118.7 kB.

## Checks

The whole `npm run ui` on 3044: 1,663 PASS, 0 FAIL (no test id of the removed parts left in the page or the harness;
ui-figexport.mjs removed; the helpers `chartToTab`, `saveSelected`, `grabFigure`, `grabData` in ui-exports.mjs, whose
`chartButtons` opens every chart kind of the fixture through its button and checks kind, source, zoom, looks, notes,
no twin and Replace). `npm run verify` passes; `npm test` 1,490 of 1,490 on Node 26. B-JS 118.7 kB before and after
(the merge base's 118.7; W6's 116.1 was already passed by the base). Weakened: the notes' text in the chart's SVG/PDF
(now the copied count; the report keeps the text), the dialog's own checks (gone with it), a11y's Tab walk of the dialog.
lib/inl/export/pubFigure.ts, the dialog's file writer, had no importer left and was removed.
