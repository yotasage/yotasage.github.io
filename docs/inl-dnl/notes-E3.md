# INL & DNL analyser: notes of step E3 (the look on every figure)

Step E3 of [milestones-7.md](milestones-7.md) (D86, D87). Module map: [modules-export-tab.md](modules-export-tab.md).

## What was built

- `FrameInput` (frame.ts) gains `title`, `grid`, `frame`, `ticks`, `labelScale`, `titleScale`, `markerScale`, `labels`,
  `legend` (types only). The builders never read them, so the 29 goldens hold. `lib/inl/plot/frameLook.ts`
  `lookFigure` draws them on a built chart by reading its list (plot rects, grid paths, minor ticks, tick and axis
  labels). The new legend places live there too, not in legend.ts: legend.ts and frame.ts are in the first load.
- `components/Inl/export/look.ts`: `lookInput(fi, figure, look, traces?)`, `lookChart`, `lookSource` (figures.ts'
  `FigureSource`), `paletteLooks`, `chartOf`.
- Python: `withLook` (common.ts, called by `figureSpec` for every family), `PyFigure.look`, the new `PyLegend` places;
  python.ts writes `fig.suptitle`, `ax.grid`, spines, `tick_params`, the legend outside (29.4 kB).
- chart/adc.ts honours `ownLegend: false` (drops its "ideal density" and "missing codes" keys). Today's page never
  passes it to the ADC charts, so nothing on screen changes.

## What E4a, E4b and E5 use

- **Drawing a figure**: `lookSource((theme, w, h) => ({ family, input: <E2 builder>(theme, w, h) }), figure, doc.look,
  ownSize, legendMeasure(theme), legendMore())`, then `figureBlob`/`figureList` as today. The preview:
  `lookChart(lookInput(fi, figure, look), w, h, measure, more)` → `LookFigure` (`panels` and `legend` where they are
  drawn, for hits). Python: `figureSpec(lookInput(fi, figure, look), extra)`.
- **`auto` = left out**: grid `auto`/frame `auto`/ticks `auto`, marker scale 1, the default legend (auto, 1 column, box)
  and a blank title leave the field out. With every field left out the figure is today's export.
- **Grid `both` is `minor`** in `FrameInput` and the spec. Ticks `in` with frame `box` are mirrored on top and right,
  as matplotlib's `top=True, right=True`. A frame that is set draws in `th.ink`, and so do the ticks; spines too.
- **Legend**: `auto` with look fields uses the corner that covers no data. Guides and other lines across the whole
  plot are not counted as data. If no corner is free, or the legend does not fit, it goes above the plots in as many
  columns as fit; it is never folded into "+ n more". Python's `place_legend` does the same with its own check. A
  chosen corner or dragged place is kept in both (`PyLegend.keep`). `below` lowers its columns until the legend fits
  the width.
- **Palette** (`paletteLooks`): data traces are grouped by their own colour, and each group takes the next palette
  entry. Dashes go only on lines drawn solid, markers only where markers are drawn (a line of 4096 codes never gets
  them). Greyscale and Black also draw the guides grey or black. The Runs map's colour scale and the map's run labels
  keep their colours (BL: a greyscale map for Greyscale, E0 §6).
- **Labels**: `labels['main.y']` replaces the whole label, unit included; the ticks keep their SI scaling. An x label
  goes to the lowest panel above it. `labelScale` and `titleScale` are not in `LookFields` yet (E5b): the y label grows
  only as far as its room along the panel.
- **TikZ (E4a)**: take the same fields from `FrameInput` (or `PyFigure.look`/`legend` from `figureSpec`):
  `grid=major|both`, `axis lines=left` for `axes`, `hide axis` for none, `tick align=inside|outside`, the legend's
  `legend pos=outer north east`/below with `legend columns`.

## Checks

`look.test.ts`: the 29 goldens without look fields equal `listWithLegend`. The 48 cases of `lookCases.ts` (4 charts ×
IEEE one column and thesis × 6 looks) equal `look-golden.json`, and each option's items are checked, plus the spec's
look. Node 26 and Node 22. `check-py.mjs`: 126 cases (48 new); `checkLook` finds 222 look options in matplotlib's JSON.
`out/py/look-sheet-1…6.png` shows each drawn figure beside matplotlib's. They were looked at; fixes made from them:
no pick or hover in figures, the auto legend above the plots, legend swatches as the traces draw (a guide of
triangles as markers, error bars solid), the ADC's own keys left out, x labels not pushed into a panel below.

## Found, not fixed (for the coordinator)

- **The thesis preset's Python figures print `±`, `→` and `−` wrongly.** `±` comes out as "ffi", `→` and `−` as a
  box. The cause is matplotlib's `cmr10` (TeX encoding). It happened before E3 too; check-py only ran the thesis
  preset from E3 on. A fix: write those characters as mathtext (`$\pm$`, `$\rightarrow$`, `$-$`) for the cmu font in
  python.ts, or use another serif font for text.
- The Runs chart's colour-bar labels overlap when the chart is narrow (IEEE with a legend to the right: "−0.007940
  +0.00794"). Builders' text at narrow widths (`major carry … (bit 5)`) is clipped at the plot edge. Both are chart
  builder layouts and happen without E3 too.
