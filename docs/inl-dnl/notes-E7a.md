# INL & DNL analyser: notes of step E7a (the faults left before the check)

Step E7a of phase 10 (plan.md). Module maps: [modules.md](modules.md), [modules-export-tab.md](modules-export-tab.md),
[modules-page-results.md](modules-page-results.md), [modules-page-view.md](modules-page-view.md), the harness maps.

## B-JS: 119.1 → 115.4 kB

Turbopack keeps whole modules (no export-level tree shaking: E7a measured it), so an export-only function in a
first-load module is first-load weight. Found by a static import graph of `pages/inl-dnl/main.tsx` (main's tree
against this one) and, per first-load module, the exported values no first-load module imports.

| Change | B-JS |
|---|---|
| Start (E6m's build) | 119.1 |
| figureRegistry.ts holds names only; the charts' `build`/`py` closures, Overview's `sweepFigure`, `useChartLegend`'s and `useChartNotes`'s `figure`, ChartNotes.tsx's `figureNotes`, InspectorSteps' `SettlingFigure` removed | 118.5 |
| `fitSide`, `carryTexts`, `pastLines` moved to lib/inl/plot/fitSide.ts (fitText.ts left the first load) | 117.9 |
| `overviewLane` (with the plotter's pyramid) moved to lib/inl/overviewLane.ts (the worker's); `checkLimits` to lib/inl/limits.ts (noise.ts left the first load) | **115.4** |

No plotter file changed. What the page shows is the same: the worker made the lanes before, the rail checks the
limits as before; the chart button's slots still enable it and name the ADC chart.

## Notes in Python and TikZ

python.ts and tikz.ts drew notes already (P6c-2, E4a) but the Export tab handed them none. saving.ts' `fileFigure`
now gives `FileFigure.extra` the figure's notes and figureInput.ts' marker words (`unit`, `label`, `placeholder`);
pyspec/common.ts `notesOf` labels a marker as the drawn figure does (`text · code N: value`, the page's words) and an
empty text box with the placeholder.

## One size per figure

python.ts and tikz.ts sized the Default preset as the plotter's page (10 in, 300 dpi, text a fortieth of the width).
figures.ts `codeSetup(setup, own, dpi, tickSize)` turns the drawn layout (the Default's 608 × 352 pt at 180 dpi, or any
preset with the Files tab's DPI) into a Custom setup whose `textPt / tickSize` is the layout's points per unit;
files.ts writes both scripts at it. A preset's own size and text are unchanged by it.

## Checks added

- `lib/inl/export/files.test.ts`: the Python `W_IN, H_IN`, `DPI` and text and the TikZ page at Default, Default at
  600 dpi, IEEE and thesis equal the drawn layout; the notes (box, arrow, marker in the page's words) in both files.
- check-py: `inl-owner-all-styled-tab@screen` run and read back, size, DPI and PNG = the drawn layout's.
  check-tex: `inl-notes-tab@screen` at the drawn page with its three notes, compiled.
- Area `exporttab` part 4 (ui-exporttab-d.mjs): one Save in several formats is one ZIP whose PDF, SVG, PNG, Python and
  TikZ have the preview's size and DPI (Default, IEEE one-column, Files DPI 300 over IEEE's 600); Tab walks over the
  Files tab and the toolbar's Files group with rings. Part 3 already had each format's bytes, Ctrl+S, the ZIP of three
  figures, One PDF, Cancel, Copy and the phone.

Runs: the whole `npm run ui` 1,696 PASS, 0 FAIL (B-JS 115.4 kB); `npm test` 1,493 pass on Node 26 and Node 22;
`npm run check` (check-py, check-tex with the new cases) and `npm run verify` pass.

## For E7

- Python's marker labels now read `peak · 20: …` (was `peak 20: …`), as the drawn chart; check-py reads the texts
  from the spec, so no golden changed.
- B-JS still has room to fall: the static graph lists other export-only values in first-load modules (plotState.ts
  `setNotes`/`legendOf`, headline/config.ts `figOf`/`headUndoLabel`, view.ts `pointsYExtent`), each under 0.5 kB; the
  plotter's ticks.ts `logTicks` is a plotter file (not touched).
