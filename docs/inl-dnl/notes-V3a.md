# Notes from step V3a: charts on a frame, first part (engine)

Step V3a of [milestones-2.md](milestones-2.md) (D35). Module lines in [modules-charts.md](modules-charts.md), split
from modules.md in this step.

## The contract as built

- [lib/inl/plot/frame.ts](../../lib/inl/plot/frame.ts): every builder's input extends `FrameInput` (`view`,
  `style`, `names`, all optional) and its result `FrameOutput` (`traces`, `panels`). `ChartView` is
  `{ panels: { [id]: { x?, y? } } }`, domains `[lo, hi]` in data units (seconds and volts on the log–log Averaging
  chart; zooming there is linear in log10). A domain counts only when finite and increasing (and positive on a log
  axis); otherwise the panel fits its data as before. `ChartStyle` is `{ traces: { [id]: { hidden?, colour? } } }`.
- A panel that shares its x axis names the panel it reads x from (`xFrom`): the transfer's `res` reads `main`, the
  ADC transitions' `inl` reads `dnl`. Bits' `res` strip has its own code axis and its own x domain.
- `TraceSink` is how a builder tags items: `add` lists a trace whenever the input asks for it (a limit typed, a
  polynomial chosen, carries given), drawn in the domain or not, so a zoom never makes a legend entry vanish; `put`
  drops a hidden trace's items and recolours a styled one (`recolour`: fill, stroke, marker and text colour). Without
  a style `put` is a plain `push`, so the default list is the old one object for object.
- Trace ids per kind are listed in modules-charts.md. Labels come from the chart's words where it has them; the rest
  (`band`, `bars`, `half`, `one`, `limit`, `carry`, `largest`, `visits`) have short English fallbacks that **V4b must
  replace through `names`** with the page's EN/NB words.
- Not traces: axes, grid, zero lines, the pick and hover marks, the ADC trans chart's line name. A trace's name
  printed in the chart (the transfer's line name, the comparison's and the polynomials' names, the ideal density's,
  the missing codes' ▲, Bits' and Averaging's own legend lines) belongs to its trace: hidden with it, recoloured with
  it.
- The ticks, `codeAt`, `binAt`, `adcCodeAt`, `bitsCatAt` and `allanIndexAt` work from the layout, which takes the
  view (`resultsLayout(…, view)`, `adcLayout(…, view)`, `bitsLayout(…, view)`, `allanLayout(…, view)`), so they follow
  the drawn domain. The page still calls them without a view and compiles unchanged.

## The clip rule

Every chart kind of V3a already drew its data inside a `DLClip` of each panel's plot rect, so the clip is always
there and nothing had to be added conditionally. Items that sit outside the clip and depend on the x domain (Bits'
category labels) are left out when their centre is outside the plot; with the default domain every one is inside.
With a set x domain the ADC charts skip codes outside it (one either side kept) and size their bars from the domain's
width (`codesShown`); the Bits slots and hover shade follow the domain only when it is set (`xSet`), because the
default formulas differ from the zoom ones in the last bit. The results, Bits strip and Averaging charts still emit
every point and let the clip hide those outside (BL425).

## The goldens

- `lib/inl/plot/goldenCases.ts` builds 16 cases (transfer ×2, inl ×2, dnl ×2, hist ×2, adc hist ×3, adc trans ×2,
  bits ×2, allan ×1) with picks, hovers, guides, limits, carries, polynomials, a comparison and narrow ADC charts.
- `scripts/harness/inl/golden-charts.mjs --save r1` was run at eddc590c before any chart change; after the change
  `--against r1` reported every case **identical, line for line** (16 of 16). The SHA-256 of each case is in
  `lib/inl/plot/golden-charts.json`; `npm test` (`plot/golden.test.ts`) and `npm run check` (step 7e) compare
  against it. A hash that breaks: run `node golden-charts.mjs --against r1` (if `out/golden/r1` is still there) or
  check out the last good commit, `--save good`, come back and `--against good` for the first differing item.
- The figure exports (`export/figures.ts`, the report) call the same builders through the page's `build` closures
  with no view or style, so the goldens cover them: their output is unchanged.
- **V3b**: add cases for compare (runs, updown, drift, logs, pair), noise, the drift model and aux charts and the
  overview to `goldenCases()`, run `--save r1b` **before** changing those builders, then `--write-hashes` once to add
  their hashes (the V3a hashes must stay the same), and the golden test's trace checks cover them with no change.

## For V3b and V4a/V4b

- compare.ts (31 kB) must split before it takes the frame; the helpers to reuse are `TraceSink`, `linearPanel`,
  `viewDomain`, `hlineItem`/`vlineItem` (results.ts). Lane traces as planned: `log:<id>`, `diff`, `cm`.
- V4a's `view.ts` works on `ChartPanel`s: `panelX`/`panelXValue` (and Y) already invert linear and log10 axes; a
  view for a shared axis is written to the panel named by `xFrom`.
- V4b: the canvas legend (`legend.ts`: `legendEntries`, `legendLayout` with `panelItems` of the list,
  `legendHit`, `legendItems`) is not drawn by default yet; when it is, Bits' and Averaging's own legend lines (and
  Noise's) should give way to it, which changes those lists on purpose (new hashes, said in the notes).
