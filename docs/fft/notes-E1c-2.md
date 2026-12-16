# E1c-2: E50 and E51 fixed in the plotter's look (engine, plotter seam)

Step E1c-2 of the FFT plan fixes the two drawing faults E1c's IEEE one-column check found (findings E50, E51), in
the places the INL & DNL session (`yotasage-github-io-9b`) agreed to, and shortens the spectrum's Y label when the
caption is drawn. `resolveBoxZoomRect` in lib/plotter/interaction.ts is untouched (INL's dragZoom.test.ts checks it).

## What changed

- **E50, the long Y label** (lib/plotter/scene/display.ts `yAxisItems`): a label longer than its room is drawn as two
  rotated text items at the same font, side by side. The room is the label's lane to halfway into the gap to the
  next lane above and below that draws a label on the same side (2 units short of the page's edge past the last).
  The lane's own height would have wrapped labels that are drawn whole today (the plotter's `digital` and
  `digital-zoomed` fixtures: "V(dac_out) [Analog] [V]" runs 7 units past its lane, into the free space beside the
  digital lane above), so the room is the one the label already had. `yLabelLines` picks the break (a space outside
  `{}`) that makes the longer line shortest, first with both lines in the lane, then within the room; only when no
  break fits is the second line cut with "…". The first line stays where the one line was drawn (its glyphs' tops
  face out), the second is a line pitch (1.2 em) inwards; both move out, as far as the page allows, when the second
  would meet the widest tick label. Lines carry `maxWidth` (the larger of lane and room) as a guard only. No font
  goes under the 8 pt floor: the lines use the label's font, and `raiseText` still runs after.
- A label within `labelBound` (caption.ts's per-character widths, at least the 0.6 em of a monospace, 1 em for CJK)
  of its room is not measured at all, so the canvas records exactly the operations it did (the plotter's
  golden.json counts the `measureText` saves and restores).
- **layout.ts is unchanged**: the second line fits in the left margin the layout already gives (74 units with label
  and ticks; at IEEE one column the second line ends at 31 units, the tick labels start at about 42), and the
  layout has no text measure of its own, so a guess there would have widened margins of figures whose label fits.
  The display list moves the pair out when the tick labels are wide.
- **E51, the legend** (lib/plotter/interaction.ts `computeLegendBox`): when the widest entry does not fit
  `min(0.54 × width, widest + 44)`, the box first grows to `widest + 44` up to the subplot's width less 20; an entry
  still too wide is wrapped at spaces by `wrapLegendText` (a word over 1.1 × the room is broken by characters), the
  box is the widest line + 44, and the entry's row is `rowH + (lines − 1) × lineH` high (`lineH = round(1.2 ×
  fontSize)`), with `itemY` its centre. `LegendBoxRect` gains `lines?` (per entry, `undefined` for one line) and
  `lineH?`, both absent when no entry wraps. lib/plotter/scene/displayPlot.ts `legendBoxItems` draws a wrapped
  entry's lines as text items a `lineH` apart around the row's centre, each with the same `maxWidth` as before (the
  last-resort guard, ≤ 10 % squeeze).
- **FFT** (lib/fft/plot/figureExport.ts): with `extras.caption` the scene gets `captionedWords(words)`, which turns
  `fft.plot.yTone`, `fft.plot.yBin` and `fft.plot.yDensity` into the new `fft.plot.yToneShort`, `yBinShort` and
  `yDensityShort` ("Tone level, {unit}"; EN in lib/ui/i18n/fftPlot.ts, NB in fftPlotNb.ts): the caption says the
  calibration, the window and the ENBW. Without the caption the label is whole and the plotter's wrap fits it.

## For the INL session (the seam's diff)

- `lib/plotter/scene/display.ts` (+96 −3): the import of `./figure` is a value import for `fontCss` (it was
  type-only; displayPlot.ts already imports it at run time) and `captionWidth` joins the `./caption` import;
  `yAxisItems`' label block (was :153–156) computes the room and draws one item exactly as before, or two lines;
  new `labelBound` (private) and exported `yLabelLines(label, room, measure, most?)`.
- `lib/plotter/interaction.ts` (+70 −4): `LegendBoxRect` gains `lines?` and `lineH?`; new exported
  `wrapLegendText(text, room, measure)`; `computeLegendBox` measures each label once (as before, now kept in
  `widths` before the rows), grows and wraps as above, spreads `{ lines, lineH }` only when something wraps. The
  outside-top branch, `hitTestLegend` and every other function are unchanged.
- `lib/plotter/scene/displayPlot.ts` (+8 −1): `legendBoxItems` draws `box.lines[idx]` when present; the one-line
  item is built with the same fields in the same order as before.
- `lib/plotter/scene/scene.test.ts` (+86 −1): three tests (below). `lib/plotter/scene/list.ts`, `layout.ts` and
  every other plotter file are unchanged.

## Checks

- Byte for byte: lib/plotter/render/golden.json unchanged and passing (every fixture's operations and hash); the
  plotter's tests unchanged; E1a's "Default: SVG, TikZ and the PDF's content byte for byte" passes.
- New tests: scene.test.ts "Y label (FFT E1c-2, E50)" (at 346.5 × 247.5 units, IEEE one column, the Kaiser label is
  two rotated items in the label's font whose words join to the label, inside the page, side by side and clear of
  the tick labels; a short label and the long one in a tall figure stay one item without `maxWidth`); "Y label (E50):
  yLabelLines" (balanced break, past the lane only within `most`, "…" last, braces never split); "legend (FFT
  E1c-2, E51)" (a long entry wraps, every line ≥ 0.9 of its width, the row taller by its lines and the box by the
  same; a medium entry grows the box without wrapping; the line fixture's box keeps the old rule and has no `lines`).
  figureExport.test.ts "E1c-2 (E50)" (with the caption the tone, dBm and ASD labels are short, without it whole;
  the Window view's label and other words unchanged).
- FFT check group `exp`: "IEEE axis labels whole" PASS (every label of 10 views read whole by pdf.js, every rotated
  line inside the page by its position, from pdf-read.mjs's new `x`, `y`, `width`, `dx`, `dy`, and none cut with
  "…"); "IEEE legend squeeze" PASS (the narrowest of the legend's texts 1.00 of its width, truth ≥ 0.9; the narrowest
  other text is the Window response title at 0.60, the plotter's title rule, listed in the row for reference).
- Looked at (the IEEE one-column SVG through Edge): the Kaiser spectrum's label is "Tone level, dBFS
  (peak-calibrated," / "window: Kaiser β 14)", whole, left of the tick labels; the window-compare legend has
  "4-term Blackman–Harris (compare," / "sidelobe -92.0 dB)" at full width in a box about 0.9 of the plot wide.

## Counts

- `npm test`: 1218 tests, 1216 pass, 2 skipped, 0 fail (4 new); `npm run typecheck` passes; `npm run verify` passes
  (check:repo after trimming docs/fft/modules.md to 40 953 B; build:export: 68 HTML routes).
- FFT `npm run check`: 609 PASS, 0 FAIL, 1 XFAIL (step E2), 642 rows; group `exp` 121 PASS, 0 XFAIL (E50, E51 now PASS).
- Plotter harness `npm run check`: 257 PASS, 0 FAIL; `UI_ONLY=export,presets,pubfont,legend npm run ui`: 47 PASS,
  0 FAIL (legend 10, export 17, pubfont 9, presets 7, session 4), one run.

## Found (not fixed, outside the step)

- In the Window response with a compare at IEEE one column, the orange dots of the response (drawn after the legend)
  lie over the legend card, and the legend, now wider, covers more of the plot and the "Main lobe" span's label. The
  narrow box sat in the same corner and was crossed by the same dots. For E1d-1's preview, or a later look step.
- The Window response title is condensed to 0.60 at IEEE one column by the title's `maxWidth` (display.ts), as before.

## For the next steps

- E1d-1: nothing to add for E50; the short label words exist (`captionedWords`). The dialog's preview shows the two
  line label when the caption is off.
- E1d-2: the caption switch's default at narrow presets is still its choice; with it on, the label is one line.
