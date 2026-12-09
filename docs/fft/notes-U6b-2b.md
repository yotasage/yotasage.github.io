# Notes from step U6b-2b: the NB matrix, the Theory's window table at 390 px, BL310

The second half of U6b-2 (milestones.md): the screenshot matrix in Norwegian shows nothing cut off or overlapping.
With U6b-2a this finishes U6b, and U6.

## 1. The check (area `layout`, scripts/harness/fft/ui-layout.mjs)

Every built state of the matrix (13, `shots-states.mjs`) in NB and EN at 390×844, 1024×768 and 1440×900 in Light (the
themes do not change the layout): 78 shots in six lanes side by side, about 45 s. In each, `probe` finds

- text cut by a box that hides its overflow: each text node's box against every ancestor with overflow hidden or clip
  up to the first scroller (a box of 2 px or less is visually hidden on purpose; text wholly out of a box is hidden on
  purpose), and against the viewport's right edge when no scroller holds it;
- text-overflow ellipsis that cuts its text (a text node past its box, or an element's scrollWidth past its width);
- in-flow siblings whose line boxes overlap (`getClientRects`, so a link that wraps is two boxes), one with text;
- sideways page scroll.

A finding fails its state's row unless `ALLOW` covers it (kind, selector, reason). Sideways scrollers inside the page
are a NOTE. Everything is written whole to `out/layout.json`.

## 2. What it found, and what became of it

| Finding (first run) | Where | Now |
|---|---|---|
| The status line's hint "Move pointer over plot for cursor readout" / "Beveg pekeren over plottet for avlesning" cut by an ellipsis | 390, every state, EN and NB | **Fixed in the words**: "Point at the plot for a readout" / "Pek på plottet for avlesning" (fits, and says nothing of a pointer on a touch screen) |
| The title bar's dataset name ends in an ellipsis | 390, EN and NB | **Allowed**: a file name; its whole name is in the Datasets list |
| A strip tile's sub-line ends in an ellipsis ("Ideal 12-bit: 74.01 dB", "Noise and distortion", "Not referred to full scale", NB longer) | 1024 mostly, SNDR also at 1440 in Welch and noncoherent | **Allowed** (D38): the strip is one row; a sub-line or label ends in an ellipsis with its whole text in the tile's tooltip and in Results |
| Citations and DOIs "overlap" their neighbours in the Theory's running text | 390, EN and NB | **Allowed** (P36): on a phone a text link has a 40 px hit area by padding that a negative margin takes back; the boxes overlap, the text does not (the pictures agree) |
| The Theory's window table scrolls sideways | 390, EN and NB | **Fixed** (§3) |
| Compare's show column header has no words | compare-3 | **Fixed** (BL310, §4) |

No sideways page scroll and no clipped text was left in any state. The scroller NOTE lists what scrolls inside the page:
the strip's row (by D38 at 390; at 1024 with the six default tiles; at 1440 in noncoherent-auto and welch-1M, because
the SFDR value carries "(no spur above the noise)", BL312), the Theory's formula boxes (as U6a-2 left them), and the
Compare table at 1024 (a table meant to scroll; at 390 it is stacked).

Pictures looked through (downscaled, scratchpad only): noncoherent-auto 1024 NB, window-shape 390 NB, compare-3 390
NB, the Theory at 390 in EN and NB and at 1024 in NB. One thing seen that the probe cannot reach: at 390 the Shape
view's legend covers the plot's coherent-gain note (BL313).

## 3. The Theory's window table

The table itself changes (its markup and its classes only; the coordinator's note: the drawer is to become a Theory
tab in U7, so nothing of the drawer was touched): it takes the dock's `.stackTable` (below 600 px each window is a block,
its name across (`data-head`), then the four figures under their column's name (`data-label`), two to a line, the
header row kept for screen readers) and `data-wrap` on the table (`.table[data-wrap] th` in Fft.module.css, an attribute rather than a class so the first load's class map does not grow; column names may take two lines, so in the 480 px drawer at
1024 and 1440 the table fits without scrolling). It stays a real table with `th` and `td`. The scroller has the test id
`fft-theory-windows`; the harness row checks at 390 that it does not scroll, that the table ends inside its box and the
screen, with 5 `th` and its `td`, in EN and NB.

## 4. BL310

The Compare table's first header holds "Show on the plot" / "Vis i plottet" (`fft.compare.overlay`) in a `.srOnly` span
(FftPlot.module.css, the class the plot's live region uses) instead of an `aria-label` on an empty `th`; axe's empty-table-header is gone from area `a11y`'s
minor NOTE. BL310 moved to done.md; its remark that NVDA was never tried by hand is BL314.

## 5. Counts

- `npm run check`: 461 PASS, 0 FAIL, 1 XFAIL (E2), as before.
- `npm run ui`, whole, once: 373 PASS, 1 FAIL, 11 NOTE in 408 s (346 before + 28 new `layout` rows, less the one FAIL).
  The FAIL was area `hover`'s "the legend moves by its grip and keeps its place over a reload" (735, 288 before the
  reload, 735, 280 after); nothing of this step touches the legend or the plot, and the area alone passes (15 PASS, 0
  FAIL). CPU load read 7 % after the run. Area `layout` alone after the last change: 31 PASS, 0 FAIL, 3 NOTE in 46 s.
- Area `a11y`'s moderate and minor NOTE: none (empty-table-header gone).
- B-JS 250.8 kB (≤ 251.5): the Compare header uses FftPlot.module.css's existing `.srOnly` and the table an attribute,
  so no class map of the first load grows (a new `.srOnly` and `.wrapHead` had made it 250.9).
- `npx tsc --noEmit` clean.

## 6. For later

- BL312: the SFDR tile's value and its sub-line say the same words; the long value makes the strip scroll at 1440.
- BL313: the Shape legend over the coherent-gain note at 390.
- BL314: a screen reader tried by hand.
- U7 (the Theory as a tab): the window table holds at 390 in any container narrower than 600 px viewport-wise; in a
  wider viewport its columns wrap their names. Area `layout`'s rows open the Theory from SNDR's "i" (`STATES.theory`)
  and read only `fft-theory-windows`, so they follow the Theory wherever it goes if that state is kept working.
