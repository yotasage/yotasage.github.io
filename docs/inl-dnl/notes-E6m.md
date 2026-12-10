# INL & DNL analyser: notes of E6m (E6 merged into `inl-dnl-3` after E5c)

E6 (15850c57, built on E5a) merged into `inl-dnl-3` (E5b, E5c).

## Kept

- **E5c's** Outputs.tsx (Save, Save all ▾, Copy ▾, Ctrl+S, the waits) and DataRows.tsx (each row its own source) as
  the one Save/Copy and Data and documents UI; files.ts, Preview.tsx, FiguresPanel.tsx (`dataRows`) as E5c's.
- **E6's** removals (FigureExport.tsx, ExportItems.tsx, exportMenuPart.ts, the parts `figExport` and `exportMenu`,
  InlExport.module.css, pubFigure.ts, inlFig*/inlExportMenu* words), the toolbar's `inl-export-open`, File ▾'s session
  items (FileSession.tsx), the chart button's hand-over (`shownCopy`, `takeShownAsk`), the root's `data-sel-*`, and the
  `link` prop (`ANALYSER_LINK` without `exportRun`, unread now).
- **Replace**: a like figure from the chart's button (or "Add the chart shown") says `inl.xt.likeShown` and offers
  "Replace with the Analyser's view" (view, looks, legend, notes, code); from Add figure ▾, E5b's Replace (a fresh figure). Both `inl-xt-replace`.
- **Preview's "Drawing…"**: both fixes were the same (`finally` clears the timer); one kept.
- plan.md: phase 9 in plan-done-2.md, E0–E6 done.

## Dropped

- E6's SaveMenu.tsx, DataDocs.tsx, Preview's `onMade`, their words (`inl.xt.dataSource`… `inl.xt.format.*`,
  `inl.xt.dataTip.*`) and styles (`.dataBtns`, `.saveMsg`); E6's a11y `figA11y` import (ui-figexport.mjs is gone).

## Moved or added

- **TSV**: E6's DataDocs gave the Codes and ADC codes tables as TSV too; DataRows now has `inl-xt-data-save-tsv` for
  them (saving.ts `saveData(kind, ref, d, sep)`), so no file of the old Export ▾ is lost.
- **Harness**: ui-exports.mjs `saveSelected` sets the Files tab to the one format and presses Save; `grabData` uses the
  row (`[data-kind]`, its source, Save or `-tsv`); the settling chart's check reads Copy ▾ (image and SVG only).
  ui-inventory.mjs finds the old ids by their rows; ui-annotate.mjs reads the notes in the tab's SVG again; ui-a11y.mjs
  runs E6's scan and E5b's `exportA11y`; ui-adc.mjs picks adc-sine in the rows; ui-exporttab-b.mjs saves the session
  from File ▾.
- **InlTool.tsx** 40.8 → 39.6 kB: `Splitter` and `SheetHead` moved to ShellParts.tsx.

## Notes are drawn

Preview.tsx and files.ts both pass `figure.notes` to look.ts `lookSource` (E5b, E5c), but markers had no source and
were dropped. E6m: figureInput.ts `resultsNotes` gives the INL, DNL and transfer figures their marker source and the
page's label words (`FigureMake.notes` → `LookExtra.noteOpts`, `FileFigure.noteOpts`), so the preview and drawn files show
all three kinds (area `annotate` reads them in the tab's SVG). Python and TikZ still
draw no notes (E7, notes-E5c.md).

## B-JS

119.1 kB (budget 120), over the 118.9 asked. Tried: ShellParts inlined (119.1), `exportRun` back in `ANALYSER_LINK`
(119.4), `styleOf` through `link` (119.1). No first-load chunk holds export-tab code; left for E7.
