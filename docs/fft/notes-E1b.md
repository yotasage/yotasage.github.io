# E1b: the conditions caption drawn in the figure (engine, plotter seam)

Step E1b of [notes-E1-research.md](notes-E1-research.md) §6, on the seam the INL & DNL coordinator (`-9b`) agreed to
([coordinator.md](coordinator.md), "E1b's caption seam"), with the three display.ts lines it agreed to afterwards.

## What was done

- **Plotter seam (shared files, additions only).**
  - `lib/plotter/types.ts`: `FigureConfig.caption?: string`. Only the FFT tool sets it.
  - `lib/plotter/scene/caption.ts` (new): `captionLayout(caption, fontSize, width, height)` wraps the caption into
    lines at the tick labels' size (`tickFontPx(fontSize)`, a preset's text size, so the CP3 floor holds), 10 units
    in from each side, line pitch 1.3 × size, 4 units under the last line; at most 40 % of the height (the last line
    then ends in "…"). The layout has no text measure, so `wrapCaption` uses `captionWidth`, per-character em widths
    at or above DejaVu Sans' (the widest face an export uses); each drawn line also has `maxWidth`. `captionItems`
    (display list), `captionTikz` (a node with `align=left`) and `captionPy` (`fig.text`) draw the same lines at the
    same place; the code writers take their escapers as parameters, so the layout does not load escape.ts.
  - `lib/plotter/layout.ts`: `PlotLayout.caption` and the room added to `marginBottom`, only with a caption.
  - `lib/plotter/scene/display.ts` (agreed by `-9b`, three lines): the import, the X label lifted by
    `fig.layout.caption?.room ?? 0` in `xAxisItems`, and `captionItems(fig, out)` after the overlay, before `raiseText`.
  - `lib/plotter/scene/tikz.ts`, `scene/matplotlib.ts`: one import and one call each. matplotlib.ts is 40 598 B
    (budget 40 960).
  - `lib/plotter/scene/parity.ts`: feature `caption`, `full` in PNG, SVG, PDF, TikZ and Python; the caption's
    characters count for `unicode`. Its name in `lib/ui/i18n/plotterExport.ts` (EN "Caption", NB "Bildetekst").
  - Not changed: `ExportSetup`, `ExportSetupFields`, `exportPresets.ts`, the stored `ys.plotter.exportSetup.v1`,
    `ExportOpts`, any component. Without a caption every format is byte for byte as before.
- **FFT.** `lib/fft/plot/figureExport.ts`: `exportFigureOf(…, layout?, extras?)` with `FigureExtras.caption` (the
  caption's `Words`); when given, the figure's `caption` is `captionText(result, view, words)` and the FFT scene is
  laid out `room` units less high, so the plot area its callouts and legend are placed in is exactly the one the
  plotter draws with the caption at the full height. Off by default; `exportFigureFile` passes `extras` through.
- **"ENBW 1 bins" fixed** (allowed by the coordinator): `fft.cond.windowEnbwOne` ("{line}, ENBW 1 bin ({hz})", EN
  and NB) when the ENBW prints as 1 (the rectangular window).

## Checks

- `npm test`: 1210 tests, 1207 pass, 2 skipped, 1 fail: `lib/plotter/worker/sliced.test.ts` "every analysis job on
  10M samples yields within 10 ms" (slice 20.5 ms), also alone (12–22 ms), with the CPU at 90–100 % from other
  sessions (24 node processes); the test runs stats, measurements, fits and eye slices, none of which this step
  touches. `npm run typecheck` passes; `check:repo` 9 checks pass (file budget, EN/NB parity); `build:export`
  passes (68 routes).
- New tests: scene.test.ts (layout room, wrap, cap and ellipsis, blank = none with an identical list; display items
  at their place, plain text, X label lifted by the room), parity.test.ts (the `caption` row: PNG items, SVG text,
  PDF `Tj`, TikZ `% Caption`, Python `# Caption`; features), pdf.test.ts (IEEE one column and ACS two columns: every
  line a `Tj` in the content, at the preset's size, under the X label, readable by pdf-lib), figureExport.test.ts
  (Default and IEEE: the figure's caption, the scene's plot area equal to the drawn one, SVG, TikZ, Default PDF text,
  no IEEE text under 8 pt), caption.test.ts (one bin in both languages). E1a's Default byte-for-byte test passes.
- Plotter harness `npm run check`: 257 PASS, 0 FAIL. `npm run ui` areas export, presets, presetsnb, pubfont: 38 PASS,
  0 FAIL in one run (port 3026, stopped by the harness).
- FFT `npm run check`: 487 PASS, 1 FAIL, 1 XFAIL: the FAIL is FIG-T "ideal1M first of unit" (max of 5 builds
  34.6 ms for 30, median 24.3 ms) at 90–100 % CPU; the page's build only gains one `captionLayout(undefined)` call.
- With a caption, by hand (captioned FFT spectrum at Default and IEEE one column, and the plotter's line fixture with
  a hostile caption: `[`, `%`, `$`, `_`, `^`, `~`, braces, a tab, `#`, `&`, Ω, µ, ≈, CJK): every TikZ compiles with
  `pdflatex -no-shell-escape -halt-on-error` (no overfull box), every script runs with `python -E -P` (Agg); the
  matplotlib caption's box ends at x 882–886 of 960 and 14 px under the X label.

## Numbers

- Default (960 × 720 units, text 11.5): the FFT spectrum's caption is 3 lines, room 46.9 units.
- IEEE one column (346.5 × 247.5 units, text 11 units = 8 pt): the full caption needs more than 40 % of the height, so
  it is cut at 6 lines with "…". TikZ and matplotlib keep their own sizes (600 and 960 units wide), so they wrap
  for those.

## For the INL session (the seam's diff)

types.ts +6 (the optional field), layout.ts +8/−1 (import, `PlotLayout.caption`, the room term, the key in both
returns only with a caption), display.ts +3/−1 (the three agreed lines), tikz.ts +2, matplotlib.ts +2, parity.ts +3/−1,
plotterExport.ts +2, scene/caption.ts new; tests in scene, parity and pdf tests. No change to the export setup,
its fields, its stored key or any component; INL gets the field unused.

## For the next steps

- **E1c**: the parity matrix has the `caption` row (`full` everywhere); the FFT matrix can assert it with
  `exportFigureOf(…, { caption: t })`. At IEEE one column the caption is cut (see Numbers).
- **E1d-1/E1d-2**: build the figure with `exportFigureOf(result, view, words, theme, exportLayout(setup), { caption: t })`
  when the switch is on (`t` with the `fft.cond.*` and `fft.cap.*` words). At one-column presets the in-figure caption
  is cut at 40 % of the height; the dialog's Copy (a LaTeX `\caption`) carries the whole text, and the preview shows
  the cut. Whether the switch defaults to on at narrow presets is E1d-2's choice.
