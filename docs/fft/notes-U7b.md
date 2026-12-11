# U7b: three small page fixes (BL312, BL313, BL315)

milestones.md U7b (owner, 2026-12-09). **Done.**

## BL312: the SFDR value and the strip's width

- **The value:** with no spur above the noise the SFDR row's words are "> 126.94" (`fft.m.sfdrBound` is now `> {db}`)
  with "No spur above the noise" / "Ingen spur over støyen" (`fft.m.noSpur`) first in its sub-line, before the dBFS and
  spur parts it had (lib/fft/metrics/metricsList.ts). The tile shows the row's value exactly (D35), "> 126.94 dBc", the
  number large and the unit small (`split` in stripView.ts takes a leading `>`, `<`, `≤` or `≥` with the number).
  The exports keep the engine's English `formatted` ("> 126.94 (no spur above the noise)"): they never read the words.
- **The row's width:** the first run of the new `layout` row showed the strip scrolling at 1024 in every state, not
  only with SFDR's long value: six tiles need 773 px (823 in noncoherent-auto) and the plot column has 623 (641 in NB).
  So on a desk (768 px up) a row that would scroll is **tight** (`data-tight`, set by HeadlineStrip's layout effect
  with the width it needed in `data-need`, cleared when the row has that width again or the tiles change): the values a
  step smaller (1.1rem at the same line height, so the strip keeps its 76 px) and each tile's ⋮ a 24 × 24 px button in
  its top right corner over the label's line (the label keeps 22 px clear) instead of a 22 px column. Six tiles then
  fit 623 px in every state. A phone's row is swiped as before (D38); more tiles than fit tight still scroll.

## BL313: the Shape legend and the coherent-gain note

The notes are the plotter's reference-line labels (lib/plotter/scene/displayPlot.ts: at the plot's right, 18 px above
the line, 15 px high), which the FFT does not change. `sceneLegend` (lib/fft/plot/legend.ts, the scene's chunk) now
gives `notes`, the band from the highest to the lowest of those labels in canvas px, placed by the same rule. PlotLegend's
first place (no stored offset) is the corner when the box fits above the band, else just under it when it fits there
(else the corner); a layout effect places it again once its height is measured. A drag, the arrow keys and a double
click work as before (a double click goes back to this first place). Every tab uses the rule; in the matrix's Shape view
(the Rectangular window, its notes at the top) the legend sits under them at 390, 1024 and 1440.

## BL315: the Theory's `main`

TheoryView's `section` is a `main` (`fft-theory-main`, named by the title) while the Theory shows; the analyzer's
`<main id=main-content>` under it is inert and `visibility: hidden`, so out of the accessibility tree, and axe counts one
main. The skip link already focused the Theory's text (`fft-theory-body`, inside the new main). No first-load code.

## Two additions from the INL & DNL analyser's matching step (coordinator)

- **The chosen Analyzer · Theory tab's contrast:** PillTabs' chosen pill (white fill, line border) measured 1.12 (fill)
  and 1.19 (border) to 1 against its well in Light, 1.09 and 1.32 in Dark (High Contrast 14.78, the accent fill). The
  chosen tab now has an accent border (`.wsTabs [role='tab'][aria-selected='true']` in FftShell.module.css; PillTabs
  unchanged). Area `a11y` measures fill and border against the well with either tab chosen in the three themes.
- **History:** the Theory's citations are plain `<a href="#ref-…">` links (components/Bibliography.tsx), so each pushes
  an entry. The INL bug reproduced in one order: follow a citation, leave by the Analyzer tab, browser Back: Next.js's
  router answered the popstate by writing its own address of the entry ("/fft/main", no hash) over `#theory`, so the
  Theory did not open and the entry was lost (after Escape instead of the tab it happened not to). Fix as INL's:
  `window.next.router.beforePopState` returns false when the entry differs from the route only by its hash, so
  theoryTab.tsx's hashchange handles it; set once by TheoryView on its first mount (the lazy chunk: no hash entry exists
  before the Theory is opened), no next/router import, no first-load bytes. Area `theory` follows a citation, the
  Analyzer tab, Back, a second citation straight away and Back again, the page never loaded again.

## Checks

- `layout`: window-shape's legend against `data-notes` at 390, 1024 and 1440 in EN and NB; the strip's row scrolls
  sideways in no state at 1024 and 1440 (the scroller NOTE lists it at 390 only).
- `a11y`: axe on the Theory tab (every scan of the matrix's `theory` state) has no landmark-one-main,
  landmark-no-duplicate-main or landmark-main-is-top-level.
- `a11y`: the chosen tab's cue at 3:1 or more; `theory`: the history row.
- `npm run check` 461 PASS, 0 FAIL, 1 XFAIL (E2); `npm test` 1038 pass; `tsc` (both configs) and `check:repo` clean.
  `npm run ui` whole, once: **383 PASS, 0 FAIL** (378 + 5 new rows). B-JS **251.3 kB** of 251.5 (was 251.2: PlotLegend's
  first place and `data-notes`; everything else is in the strip's, the scene's and the Theory's chunks).

## Left

BL317 (the plotter draws two reference-line labels at the same height over each other: the Rectangular window's
coherent gain 1 and rms 1), BL318 (SNR's capped value still carries its words, as SFDR's did), BL319 (axe's moderate
`region` on the analyzer's tab panel in every scan, from U7's wrapper; not touched here).
