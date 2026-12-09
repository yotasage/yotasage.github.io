# Notes from step P6c-2: the dialog "Figure for publication…"

Step P6c-2 of [milestones-4.md](milestones-4.md) (D54, D55 in [decisions-2.md](decisions-2.md)). Done 2026-12-09 on
`inl-dnl-2`. No plotter file and no file shared with the FFT plan changed: `ExportSetupFields`, `exportPresets`
(`loadSetup`/`saveSetup`, `ys.plotter.exportSetup.v1`), `useDialogFocus`, the fonts and the scene writers are imported.

## What was built

- **The dialog** [FigureExport.tsx](../../components/Inl/FigureExport.tsx), the part `figExport`: the plotter's setup
  fields on the shared setup (Reset is theirs, back to the Default), a size line from figures.ts `figureLayout`, the
  preview (the PNG's list at 96 DPI × devicePixelRatio, CSS-shrunk to fit with the percentage said), PNG / SVG / PDF /
  Python / ZIP of all / Copy Python; every file's wait on the status line (kind `export`) and after 150 ms in the
  dialog, the ZIP counting its five files. Styles styles/InlExport.module.css; words inlFig.ts + inlFigNb.ts, both
  registered by the part (as the theory's), so the first load holds no loader for them.
- **The files** [lib/inl/export/pubFigure.ts](../../lib/inl/export/pubFigure.ts): one list per ZIP; the PNG gets a pHYs
  chunk ([pngDpi.ts](../../lib/inl/export/pngDpi.ts); the one-click PNGs still have none, so the Default files stay byte
  for byte). The ZIP's script is `<stem>_matplotlib.py` reading `<stem>_matplotlib_data.csv` (`embedLimit: 0`), so
  running it does not overwrite the drawn `<stem>.pdf`/`.png`. A lone Python past the 1 MB embedding limit saves
  `<stem>_python.zip` (script and CSV); Copy Python then says the script needs the ZIP's CSV.
- **Python from the page**: figureRegistry's `Figure.py(theme, size)` gives `[FigureInput, PyExtras]` from the same
  input the chart builds from (ResultCharts, Overview through one `sweepFigure`, CompareBox, ArchBox, DriftBox, AdcBox
  with adcFigure.ts `adcFigureInput`), at the layout's size, with the chart's notes and legend place. The settling chart
  has no Python family: its Python button is off and its ZIP holds three files.
- **Openings**: each chart button's last item (`<testId>-pub`; the Sweep now has a button, `inl-sweep-export`) and one
  item per figure in Export ▾ (`inl-exp-fig-<slot>-pub`). `openFigExport` and `FigExportHost` live in FigureButton.tsx. With these items Export ▾ grew past a 900 px window under a scrolled toolbar (area inventory could not reach Copy settings link): ExportItems' `useLate` now gives a popup taller than the room under its button a `maxHeight` to the window's bottom (it scrolls; ToolbarMenu, a plotter file, unchanged).

## B-JS

| | B-JS |
|---|---|
| Before (P6c-1) | 116.08 kB |
| First try (host module, items in FigureButton, two overview builders) | 116.66 kB |
| After (see below) | **116.45 kB** (+0.37) |

Room taken back: the chart buttons' items (PNG/SVG/PDF and the new one, with `inl.exp.saved`/`failed`/`pub`) moved
into the part `exportMenu` (`FigureItems`, through ExportMenu's shared `MenuPart`), the host merged into
FigureButton.tsx, the Overview's two figure registrations made one `sweepFigure`, the dialog's Norwegian registered by
the part. Of the +0.37 kB about half is the new code (host, py hooks, the Sweep's button, one word); the rest is the
bundler: pyspec/sweep.ts imports lib/inl/chart/overview.ts in the part, so that module is no longer merged into the
first-load words module and costs about 0.1–0.2 kB of compression. The milestone's 116.8 kB holds; the brief's "+0.3"
is passed by 0.07 kB.

## Seen and left

- The Default preset: the plotter's fields say 10 in at 300 DPI, but the drawn files keep the chart's own size (608 ×
  352 pt, 180 DPI), as P6b-2 chose so the one-click files do not change; the size line and a note (`inl-fig-default`)
  say so, and the Python script takes the setup's 10 in. Whether the Default should follow the fields is for P7 or the
  owner.
- The IEEE preview shows BL459 (the legend over data at small presets) on INL.
- The plotter's height placeholder ("4.89 (from the figure)") is cut in its field at 1440 px; the plotter's own.

## Checks

Area `exports` (with ui-figexport.mjs), `parts`, `a11y` and `bjs` pass; screenshots looked at (1440 Light with IEEE,
390 NB Dark, 1440 High Contrast). `npm test` (1060; in two of four runs the plotter's timing check "slices stay short (50 ms)" of
lib/plotter/worker/specFrame.test.ts failed under load and passed alone and on the other runs), `npm run typecheck`, `npm run check:repo` pass. The whole
`npm run ui`: first run 1499 PASS, 1 FAIL (area inventory: Copy settings link out of reach below a 900 px window, fixed as
above); after the fix **1501 PASS, 0 FAIL** (B-JS 116.5 kB).
