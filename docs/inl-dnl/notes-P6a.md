# Notes of step P6a: Python figures, the writer and the main charts (engine)

Step P6a of [milestones-4.md](milestones-4.md) (D55, R22). Engine only: no page, no browser. P6b adds the other chart
kinds and the drawn formats at a preset; P6c the dialog.

## The API for P6b and P6c

- **A spec per chart family** (`lib/inl/export/pyspec/`), from the same input as its display list, returning a
  `PyFigure` (types.ts): `resultsSpec(input: ResultsInput, extra?)` (Transfer with its residual, INL, DNL, histogram)
  and `adcSpec(input: AdcChartInput, extra?)` (ADC histogram and transitions). `extra: PyExtras` carries what the input
  does not: `notes` (the chart's `InlNote`s from `plots.notes[chartKey]`), `legend` (the kind's `LegendPlace`),
  `noLegend`, `unit` (a code marker's label unit). The input's `style` must be the merged one the page draws with
  (`kindTraces`/`styleFor`: `*` under the kind's own), its `view` the chart key's; pass the print theme
  (`LIGHT_THEME`) as the drawn exports do.
- Each builder calls the chart's own builder once (for its traces' names, colours and panels' limits), then puts the
  input's arrays in the series: `src` names the field each array is (`resultsField`, `adcField` read them back), so the
  checks can say the script plots the numbers. P6b's builders (compare, more, sweep) follow the same pattern with
  `SeriesSink` (common.ts): `add(panel, trace, baseLook, series, legend?)` leaves hidden traces out, restyles the base
  look as `restyle` does (`lookOf`) and gives the trace's first series its legend name. `panelOf`, `prefixed`,
  `legendOf`, `notesOf`, `frameOf` do the rest.
- **The writer** `lib/inl/export/python.ts`: `pythonScript(fig, setup, { stem, embedLimit, title })` → `PythonFile`
  (`script`, `csv` and `csvName` when the data go beside it, `stem`, `widthIn`, `heightIn`, `dpi`, `pngW`, `pngH`,
  `ptPerUnit`, `linePt`). For P6c's ZIP: `.py` is `script`, `_data.csv` is `csv` (null when embedded: the ZIP may still
  write the CSV from a second call with `embedLimit: 0`, which is the same script reading it). The stem is cleaned to
  `[A-Za-z0-9._-]`.
- Sizes: the figure is the setup's size (`setupLayout(setup, width / height)`: the Default 720 pt wide at the chart's
  aspect). Text at `ptPerUnit = textPt / 10` (the tick text is 10 units); **the Default has no text size**: the chart is
  scaled to the preset's width, 0.75–1 pt a unit (the plotter's 0.75 alone gave 7.5 pt text on a 10 in figure, which
  read as tiny on the contact sheet). Lines: the widest visible trace's width is the preset's `lineWidthPt`, every
  other width (frame, grid, zero lines) in proportion; without one, units × `ptPerUnit`. Marker sizes, dashes, caps and
  offsets follow the text (`ptPerUnit`). Font: STIXGeneral with mathtext `stix`, or for the thesis preset (CMU)
  matplotlib's own `cmr10` with mathtext `cm`; DejaVu Serif is listed after it so a glyph the font lacks falls back.
  PDF with TrueType text (fonttype 42).

## The check

`scripts/harness/inl/check-py.mjs` (run by `npm run check` as 7f): 35 cases (the 13 results and ADC golden cases at the
Default and IEEE one column, six styled cases at IEEE, the CSV form, an 11-bit ramp ADC drawn as steps). 164 spec
arrays equal the input's fields exactly; every script runs (about 14 s for all, four at a time) and its JSON gives
3185 artists and 48 299 values equal to the spec (relative 1e-12; bars by centre or left edge, error bars by their
segments, bands by their polygon vertices), each look (colour, alpha, width, dash, marker and size), limits (the
view's where set), scales, labels, the legend's texts (the hidden trace's name absent, the hostile name present as
text), the figure's inches (the preset's), the PNG at the preset's pixels and the PDF. The histogram is drawn with
`ax.hist`, so matplotlib's own counts are checked against `dnlBins`.

Python here: `C:\Python314\python.exe` 3.14 with numpy 2.4.4 and matplotlib 3.10.9 in the **user's site-packages**,
which `-I` turns off; the check tries `-I -E` and then `-E -P` (no environment variables and no script folder on the
path, the user's own packages kept), and says which it used.

Contact sheet: `scripts/harness/inl/out/py/sheet.png` (1200 px wide; matplotlib's PNGs only, Default beside IEEE one
column, then the styled, CSV and 11-bit cases). The site's PNGs are drawn only in the browser (canvas), so they are not
on it. Looked at: data, limits, guides, looks, the hostile name and the notes are as on the site; at IEEE one column
the legend often covers data where a chart has many traces (`best` finds no empty place on the INL with polynomials
and guides, or the dense ADC transitions): P6b's contact sheet of every kind at IEEE one column decides that.

## Choices and what matplotlib could not express

- Left out as for a figure: the hover line and the pointer's highlights; the pick stays as a line in the accent (the
  drawn exports keep it too). The INL's pick ring and the histogram's outlined bin are left out.
- Texts the chart draws as names of a trace (the line's name top right, `╌ pooled`, the polynomials' names, `▲ missing
  codes`) are the legend's entries in matplotlib; the carry names, the major carry's words and the ADC's line name stay
  as texts.
- A dragged legend place (`fx`, `fy`: a share of the free room) becomes the nearest of matplotlib's nine `loc`s; a
  corner its `loc`; none `best` (the chart's emptiest corner is its own measure).
- The DNL's bars are 0.7 code wide and the ADC's 0.8 (the chart's widths before its 14 px cap); carry triangles and
  labels sit at the chart's px from the edge as a share of the panel.
- Error bar dashes need `eb.lines[2][0].set_linestyle(…)` (errorbar has no keyword for it); a legend name starting with
  `_` (which matplotlib hides) gets a leading space.
- Every artist carries `gid="s<n>"` (notes `n<n>`) so the check run finds it; harmless in a figure, a little noise in
  the code.
- A band where a bar is NaN leaves a gap in `fill_between` where the chart draws it zero wide.
