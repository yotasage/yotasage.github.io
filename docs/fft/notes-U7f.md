# U7f: stacked labels in the code exports (BL322)

milestones.md U7f (owner, 2026-12-09). **Done.**

## What changed (shared plotter code)

`refLabelPlaces(fig, s)` beside `stackLabel` in lib/plotter/scene/displayPlot.ts returns, per reference line of a
lane, its label's width and its `stackLabel` shift (figure units, + down; 0 with no label). `refLineItems` (the
display list) and the two code writers all use it, so there is one rule:

- scene/tikz.ts: the label's `yshift` is `L(2 − shift)` (horizontal lines) or `L(−10 − shift)` (vertical), in the
  TikZ figure's units (600 at 0.75 pt).
- scene/matplotlib.ts: a shifted label is `ax.annotate(label, (x, y), xycoords=<the same blended transform>,
  xytext=(0, pt(−shift)), textcoords="offset points", …)`; an unshifted one stays the plain `ax.text(…)`.

A label with shift 0 is written byte for byte as before: every FIG golden and code test unchanged. The files INL's
P6 imports (presets, setup fields, escape.ts, fonts, list/canvas/SVG/PDF writers) are untouched.

## Checked

- code.test.ts "reference-line labels at one height are stacked in both code exports": a lone label's `yshift` 1.5pt
  and plain `text`; with two at one height the first is the lone one's, the second 12.75 pt (17 units) away and an
  `annotate` at ∓12.24 pt; labels apart in value keep their places; vertical lines' labels stack down (TikZ −7.5,
  −21 pt; matplotlib −12.96 pt).
- The Shape view with Rectangular (coherent gain and rms both 1) built by `buildFftFigure`: the TikZ compiles with
  TeX Live 2026 pdflatex without errors, "RMS 1" one label under "Coherent gain 1 (0.00 dB)"; the matplotlib 3.10
  script runs (`python -E -P`, Agg), label boxes 1403–1448 and 1352–1397 px at 300 dpi, apart.
- Seen there, not this step's: the exported legend (the scene's box, in every format) sits over
  "RMS 1" at the plot's top right; the page's legend keeps clear of the band, the export's does not.
- npm test 1051 pass, 0 fail; the plotter's check 257 PASS; the FFT's check 474 PASS, 0 FAIL, 1 XFAIL; both tsc
  configs and check:repo clean. No first-load change (the writers load on first export).
