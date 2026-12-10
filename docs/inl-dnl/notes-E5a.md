# INL & DNL analyser: notes of step E5a (the tab, the Figures list and the preview)

Step E5a of [milestones-7.md](milestones-7.md) (D80, D81, D92, D94). Module map: [modules-export-tab.md](modules-export-tab.md) "The page".

## What was built

- **Three workspaces** in useTheoryTab.ts (the file keeps its name): `export` with `#export` (replaced, never pushed),
  Ctrl+E (not in a dialog; Edge's own Ctrl+E is prevented), a session's `workspace: 'export'` (session.ts, useInlMemory.ts'
  `onExport`, exportRun.ts through `sessionWorkspace()`). `analyserOff()` replaces `theoryShown()` in the analyser's key
  handlers (InlTool.tsx, plotNotes.ts, HeadlineStrip.tsx). The Export tab has no Escape and no Back: its menus and fields
  use Escape; the Analyser tab returns.
- **Title bar**: the third tab; below 420 px the title is the home icon alone (the short "INL & DNL" removed: "Analysator ·
  Teori · Eksport" did not fit beside it at 390 px).
- **ExportTab.tsx** (main chunk, types only) with `useExportHold` in InlTool; the part `exportTab`: ExportView.tsx,
  FiguresPanel.tsx, Preview.tsx, figureInput.ts; styles InlExportTab.module.css; words inlExportTab.ts + Nb.
- **Area `exporttab`** (ui-exporttab.mjs): see modules-harness-ui.md.

## What E5b and E5c must know

- **Edits**: `edit(e)` in ExportView.tsx already records history (labels from `editLabel`, raw keys until E5b adds
  `inl.exp.undo.*`). E5b adds Undo and Redo (buttons in the toolbar's end group, Ctrl+Z/Y while `exportShown()`; the
  analyser's key handler returns early on `analyserOff()`, so the tab's own handler does not fight it).
- **Settings panel**: the body grid is `280px minmax(0, 1fr)`; E5b adds a third column of 320 px (280 below 1280 px) for
  `InspectorFrame` with Figure · Look · Files. The preview takes what is left.
- **Preview = file**: the preview measures legends with `legendMeasure(theme)` (the canvas, after
  `registerCanvasFaces(set)`) and draws `figureList(lookSource(...), printTheme, figureLayout(setup, ownSize(fig)))`.
  E4b's `files.ts` (and E5c's Save) must make the file the same way (same measure, same own size from
  `figureInput.ts` `ownSize`, same setup with the figure's own size as a Custom setup), or the two will differ.
  `figureMake` is the provider's figure → input mapping; files.ts should use it rather than a second one.
- **Not yet in the figure**: guides (none), the Pair's diff view, the Sweep's traces (A − B's lane only) and its range,
  the settling chart's step. They come with E5b's kind options (`fig.options`, `fig.code`).
- **Waits**: the status line's kind is `preview` (`inl.wait.preview`); `export` already means writing a file
  (inlExport.ts) and is E5c's for Save.
- **Data and documents** lists the catalogue's file items, available or not, without buttons; E5c makes each a button
  that saves through exportRun.ts with its own source.
- **Phone**: one column, the preview first, then the list and the data; E5c adds the figure picker above the preview
  and the two toolbar lines.
- **Like figures** (D84): adding one already in the list selects it with a note; offering Replace is E5b's.
- The ⋯ of a row is the plotter's `ToolbarMenu` (with its caret), made 24 px by `.row .rowMenu.rowMenu`.

## Checks

Area `exporttab` against the dev server and the build; areas `theory`, `a11y`, `parts`, `bjs` (see the commit);
`npm test` (Node 26), `npm run typecheck`, `npm run check:repo`. Shots at 1440 and 390 in Light and Dark, with the Add
figure panel, looked at: tidy, nothing cut. In headless Edge a row the selection just left can show its old tint in a
screenshot (the row's background transition is not run without frames); in the page it fades.

## B-JS

117.6 kB measured on this branch (117.7 with the base built the same way beside it: +0.5 kB over the base's 117.2).
The base is already above W6's 116.1: the export engine's merge (E2a/E2b's moved builders) and phase 9 together. The
gain is the ExportTab frame and its part stub, the third tab's words and useTheoryTab's third workspace; the frame's
three classes live in InlShell.module.css so the first load carries no second class map (−0.3 kB). E6 takes
ExportMenu.tsx and the dialog's host out (D94).
