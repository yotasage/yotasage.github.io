# INL & DNL analyser: notes of step E5c (files, the clipboard, the code views and the phone)

Step E5c of [milestones-7.md](milestones-7.md) (D81, D88, D90–D92). Module map: [modules-export-tab.md](modules-export-tab.md) "Files, the clipboard, the code views and the phone".

## What was built

- **Files** as the third settings tab (FilesPanel.tsx): formats (one stays checked), DPI (empty: the page's), JPG
  quality, the points inside a Python or TikZ file, the CSV's shape, the name pattern with a live example and its
  unknown tokens, the ZIP's layout. Each change one undo entry.
- **Toolbar**: Save, Save all ▾ (ZIP, One PDF), Copy ▾ (image, SVG, Python, TikZ, data as TSV) in a Files group; the
  mode (Figure · Python · TikZ · CSV) as a menu beside Fit and 100 %; Ctrl+S saves (also from a field).
- **Waits**: the line under the toolbar past 150 ms (the step, a bar, steps and bytes, the time left, Cancel) and the
  status line's wait of kind `export` named by the step, with Cancel. The code views say "Writing the … file" past
  150 ms. After a save or copy the line says what happened (`data-out`).
- **Equal to the preview**: files.ts takes the figure's own page (`ownSetup`), its notes, the canvas legend measure
  (`measureFor`), the clear background (PNG, SVG, PDF; JPG on white) and the Sweep's lanes asked at the figure's size;
  the preview's size line uses the files' DPI (`layoutAtDpi` moved to figures.ts).
- **Data and documents** (DataRows.tsx): each row its own source and Save, through exportRun.ts (new optional
  `LogPick` and report stem); never the Analyser's selection.
- **Phone** (< 768 px): the toolbar in two lines, the figure picker over the preview, then the settings, then the list
  and Data and documents.

## Choices made here

- **Save of one figure** gives its files only (batch.ts `extras: false`: no figures.tex or make_all.py), so one format
  downloads the file itself; several formats, or a script with its CSV beside, make `<stem>.zip`.
- **The runner's yield** is saving.ts' `yieldForPaint` (a macrotask, a frame every ~100 ms): with `scheduler.yield`
  React's updates waited behind the batch, so its wait line and Cancel never showed. batch.ts' default is unchanged.
- **The settling chart** (no figure input) has the drawn formats only: Save with only code formats says so; its Copy
  Python, TikZ and data are disabled and its code views say why.
- **Session-wide rows** (visits, runs, levels, report, numpy script) offer All logs / All sources first, then each
  source; a pair stands for its two logs.

## What E6 and E7 must know

- E6 removes ExportMenu/ExportItems: exportRun.ts stays (the rows use it); `inl.wait.export` is in the first load's
  inlExport.ts, used by the tab's waits: keep it when the menu's words go.
- E7: the Default preset's Python script is 10 in at 300 dpi (P6b-1) while the drawn files are 608 × 352 pt at 180 dpi:
  older than E5c, but visible now that the code view sits beside the preview. Python and TikZ do not draw a figure's
  notes yet (E5b's note). The status line's wait name changes per step through a new handle from the same start.
- A batch of a few figures at 180 dpi takes under 150 ms (no line shown); the harness cancels a 1200 dpi batch.

## Checks

Area `exporttab` part 3 (ui-exporttab-c.mjs; `--area exportfiles` alone), `a11y` (Files and the Python view with
Copy ▾), `inventory`, `bjs`; `npm test` (Node 26: 1491 pass), `npm run typecheck`, `npm run check:repo`. Shots at 1440
(Dark, Files and the Python view) and 390 (Light) looked at: tidy, nothing cut.

## B-JS

118.9 kB with E5c and 118.9 kB for the base built the same way (its tracked changes stashed): E5c adds nothing
to the first load (Save, Copy and the code views are in saving.ts, its own chunk; the panels in the part `exportTab`).
The base's rise from E5b's 117.9 is the E4d merge (976e0441: fitText.ts and the moved texts in the first-load
charts). Over the 118.0 the brief asked; within the 120 kB budget. E6 removes the old menu and dialog hosts (D94).
