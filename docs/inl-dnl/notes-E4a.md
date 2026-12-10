# INL & DNL analyser: notes of step E4a (TikZ/pgfplots)

Step E4a of [milestones-7.md](milestones-7.md) (D89). Module map: [modules-export.md](modules-export.md) (tikz.ts,
tikzLayout.ts), [modules-harness.md](modules-harness.md) (check-tex.mjs).

## What was built

- `lib/inl/export/tikz.ts`: `tikzFile(fig, layout, { stem, inlineLimit, title })` from the same `PyFigure` as
  python.ts (with the look: call it on `figureSpec(lookInput(fi, figure, look))`), `layout` =
  `setupLayout(setup, fig.width / fig.height)`. Returns `{ tex, dat, stem, widthPt, heightPt, rows }`.
- `lib/inl/export/tikzLayout.ts`: the panels' rectangles, ticks and the legend's place. pgfplots places labels next
  to its tick labels, but the page is the preset's size, so the margins come from estimated text widths of explicit
  tick lists. The text and line scale is python.ts' (`texScale`), so both code formats print the same sizes.
- No plotter file changed (D95): `texText`, `colourHex6`, `parseColour`, `setupLayout`, `exp10` imported as they are.

## Choices E4b and E5 should know

- **Units**: every length is in bp (the presets' and the PDF's point); `pt` would make the page 0.4 % small. Font
  sizes stay `\fontsize` in pt. The page is fixed by `\useasboundingbox` first in the picture (MediaBox within
  0.005 pt).
- **Fonts left to the paper**: the wrapper loads T1 and Latin Modern; the picture sets sizes only. The thesis font
  problem of Python (notes-E3.md: `±`, `→`, `−` in cmr10) does not exist here: texText writes them as math.
- **Clock axes** (Drift's code chart) are drawn in seconds from the first tick: pgfplots cannot place times in ms
  since 1970 (`Dimension too large`). The tables keep column x in ms and add t; a comment names the origin.
- **Texts and notes** are in a scope clipped to their panel; a builder text that would run out on its side is put on
  the other side of its point (`major carry 31→32 (bit 5)` at IEEE width still does not fit either way: E3's builder
  note). Notes whose point is outside the view are left out with a comment.
- **Legend**: inside a chosen corner, right of or below the panels, or (`best`) the first corner whose box covers no
  data; else above the panels in as many columns as fit. The hostile case's very long names push the panels down.
- **Data**: inline up to 20 000 rows in the whole figure, else every table in `<stem>_<id>.dat` (the largest golden
  case, overview-logs, has 4 658 rows). E4b's batch zips the .dat files beside the .tex.
- `scaled ticks=false` everywhere (else pgfplots adds its own `·10^-2`); `yExp` becomes `scaled y ticks=base 10:-e`
  with the label code empty, as the SI prefix is in the axis label.

## Checks

check-tex.mjs: 108 documents, 465 tables with 112 918 values, 1 680 map cells and 1 086 guide and text points equal
the spec; every document compiles with pdflatex (about 30 s, six at a time) with no overfull box or missing character.
The 10 contact sheets were looked at; fixes made from them: lengths in bp, pgfplots' own tick scaling off (also on
the colour bar), clock axes in seconds, texts clipped and flipped, colours named after line traces.
`lib/inl/export/tikz.test.ts`: numbers, page size and panels inside it at three presets, a line read back with its
breaks, the hostile name and the .dat form, the clock axis. Node 26 and Node 22.

## Found, not fixed

- Stacked panels lower than their rotated y label (compare-pair's common mode under the INL) let the two labels
  touch, as in Python's figure. A shorter label or a taller preset is the way out.
- The Default (720 bp wide, 18 pt text) leaves short panels at the chart's own aspect, as Python's Default does.
