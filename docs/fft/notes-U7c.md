# U7c: three more small fixes (BL317, BL318, BL319)

milestones.md U7c (owner, 2026-12-09). **Done.**

## BL317: reference-line labels at one height (shared plotter code)

`stackLabel(taken, x0, x1, y, h, lo, hi)` beside `refLineItems` in lib/plotter/scene/displayPlot.ts returns how far a
label box moves: 0 when it overlaps no earlier box of its kind (horizontal lines' labels at the plot's right, vertical
lines' at its top, each its own list), else its height + 2 px at a time away from the nearer of the plot's top and
bottom edges to the first free place (0 when none fits). A label that overlaps nothing keeps exactly its old place,
so existing plotter figures do not change; display-list types and writers are unchanged (canvas, SVG, PDF and PNG
follow). Cleared with the INL & DNL coordinator (INL does not draw reference lines). The FFT's `sceneLegend`
(plot/legend.ts, the `notes` band PlotLegend keeps clear of) and the callouts' blocked boxes (plot/figureLabels.ts) use
the same helper, so the band is the stacked labels'. The Shape view with Rectangular: "Coherent gain 1 (0.00 dB)" at
its place, "RMS 1" under it (band 32 px, was 15). The TikZ and matplotlib writers still draw them over each other:
BL322.

## BL318: SNR's capped value

As SFDR's in U7b: `fft.m.snrCapped` is "> 250" and `fft.m.noNoise` "No noise in the record" / "Ingen støy i
opptaket" goes first in the row's sub-line (then OSR's part when there is one); the tile's sub-line is
`fft.strip.sub.noNoise`. The tile shows the row's value, "> 250 dB" (D35). The exports keep the engine's English
`formatted`.

## BL319: axe's `region` on the tab panels

axe 4.14's region rule (`findRegionlessElms`) stops at a landmark, and otherwise reports the first element that has
content, where an accessible name counts as content (`hasContentVirtual`: `labelVirtual`). The analyzer's
`display: contents` panel, named by its tab through `aria-labelledby`, was therefore content outside a landmark in
every scan, and on the Theory tab the Theory's panel too. Both panels now carry no name (ARIA does not require one for
a tabpanel); every part inside them is a named landmark (the toolbar's region, `main`, the Theory's `main`), so axe
finds nothing outside a landmark. No first-load bytes.

## Checks

- `npm test`: scene.test.ts "reference-line labels (BL317)" (two at one height apart by 17 px, the first and lone
  labels unchanged, vertical lines' labels stack down); strip.test.ts "U7c (BL318)" (a pure tone: row and tile
  "> 250 dB", the sub-line's words, EN and NB).
- `layout`: window-shape's notes band two notes tall at 390, 1024 and 1440 in EN and NB (BL317).
- `a11y`: no `region` violation in any scan (BL319).
- `npm run check` 461 PASS, 0 FAIL, 1 XFAIL (E2); `npm test` 1040 pass, 0 fail; the plotter's `npm run check` 257 PASS,
  0 FAIL (unchanged); `tsc` (both configs) and `check:repo` clean (milestones.md, at 41.2 kB from the plan's last
  commit, split: phases 4 to 6 and the release in milestones-2.md). `npm run ui` whole, once: **385 PASS, 0 FAIL**
  (383 + 2 new rows). B-JS **251.3 kB** of 251.5 (unchanged).
